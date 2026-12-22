import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const { transformSync } = require("next/dist/build/swc");
const ownerId = "00000000-0000-4000-8000-000000000001";
const memberId = "00000000-0000-4000-8000-000000000002";
const factorId = "00000000-0000-4000-8000-000000000003";

async function setup() {
  const state = {
    access: { state: "approved", userId: ownerId },
    user: { id: ownerId, identities: [{ provider: "discord" }] },
    isOwner: true,
    verified: false,
    ownerError: null,
    rpcError: null,
    factors: [],
    factorError: null,
    verifyError: null,
    decisionResult: { user_id: memberId },
    decisionError: null,
    updates: [],
    unenrolled: [],
    challenges: [],
  };
  const client = {
    auth: {
      getUser: async () => ({ data: { user: state.user }, error: null }),
      mfa: {
        listFactors: async () => ({
          data: { all: state.factors, totp: state.factors.filter((factor) => factor.factor_type === "totp" && factor.status === "verified") },
          error: state.factorError,
        }),
        unenroll: async ({ factorId: id }) => { state.unenrolled.push(id); return { error: null }; },
        enroll: async () => ({ data: { id: factorId, totp: { qr_code: "data:image/svg+xml;utf-8,<svg/>", secret: "test-secret" } }, error: null }),
        challengeAndVerify: async (params) => { state.challenges.push(params); return { error: state.verifyError }; },
      },
    },
    from(table) {
      if (table === "site_owner") return {
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: state.isOwner ? { user_id: ownerId } : null, error: state.ownerError }) }) }),
      };
      assert.equal(table, "access_requests");
      return {
        update(value) {
          const entry = { value: JSON.parse(JSON.stringify(value)), filters: [] };
          state.updates.push(entry);
          const chain = {
            eq(name, value) { entry.filters.push([name, value]); return chain; },
            select() { return { maybeSingle: async () => ({ data: state.decisionResult, error: state.decisionError }) }; },
          };
          return chain;
        },
        select: () => ({ eq: () => ({ order: async () => ({ data: [], error: null }) }) }),
      };
    },
    rpc: async () => ({ data: state.verified, error: state.rpcError }),
  };
  const context = vm.createContext({ Request, Response, URL, console });
  const moduleFor = (values) => new vm.SyntheticModule(Object.keys(values), function () {
    for (const [key, value] of Object.entries(values)) this.setExport(key, value);
  }, { context });
  const jsx = (type, props) => ({ type, props });
  const dependencies = {
    "next/headers": moduleFor({ cookies: async () => ({ getAll: () => [], set() {} }) }),
    "next/server": moduleFor({ NextResponse: { redirect: (url, status) => Response.redirect(url, status) } }),
    "next/navigation": moduleFor({
      redirect: (path) => { throw new Error(`redirect:${path}`); },
      notFound: () => { throw new Error("not-found"); },
    }),
    "react/jsx-runtime": moduleFor({ jsx, jsxs: jsx, Fragment: Symbol("Fragment") }),
    "./owner-mfa": moduleFor({ default: function OwnerMfa() {} }),
    "@/lib/access": moduleFor({ getAccess: async () => state.access }),
    "@/lib/auth": moduleFor({
      authConfig: () => ({ siteUrl: "https://example.test" }),
      authClient: () => client,
    }),
  };
  async function load(file, withJsx = false) {
    let source = await readFile(file, "utf8");
    if (withJsx) {
      source = transformSync(source, {
        jsc: { parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
        module: { type: "es6" },
      }).code;
    }
    const sourceModule = new vm.SourceTextModule(source, { context, identifier: file });
    await sourceModule.link((specifier) => {
      assert.ok(dependencies[specifier], `Unexpected dependency: ${specifier}`);
      return dependencies[specifier];
    });
    await sourceModule.evaluate();
    return sourceModule;
  }
  const owner = await load("lib/owner.js");
  dependencies["@/lib/owner"] = owner;
  return {
    state,
    getOwner: owner.namespace.getOwner,
    page: (await load("app/owner/page.js", true)).namespace.default,
    decide: (await load("app/owner/decision/route.js")).namespace.POST,
    enroll: (await load("app/owner/mfa/enroll/route.js")).namespace.POST,
    verify: (await load("app/owner/mfa/verify/route.js")).namespace.POST,
  };
}

function post(path, { origin = "https://example.test", body, json = false } = {}) {
  return new Request(`https://example.test${path}`, {
    method: "POST",
    headers: { Origin: origin, ...(body !== undefined ? { "Content-Type": json ? "application/json" : "application/x-www-form-urlencoded" } : {}) },
    ...(body !== undefined ? { body: json ? JSON.stringify(body) : body } : {}),
  });
}

test("owner access requires a verified Discord-only owner and MFA", async () => {
  const { state, getOwner, page } = await setup();
  state.access = { state: "signed-out" };
  assert.equal((await getOwner()).state, "signed-out");
  await assert.rejects(page({ searchParams: Promise.resolve({}) }), /redirect:\/login/);
  state.access = { state: "approved", userId: ownerId };
  state.isOwner = false;
  assert.equal((await getOwner()).state, "forbidden");
  await assert.rejects(page({ searchParams: Promise.resolve({}) }), /not-found/);
  state.isOwner = true;
  state.user.identities.push({ provider: "email" });
  assert.equal((await getOwner()).state, "discord-only");
  state.user.identities.pop();
  assert.equal((await getOwner()).state, "mfa");
  assert.equal((await page({ searchParams: Promise.resolve({}) })).type.name, "OwnerMfa");
  state.rpcError = { code: "unavailable" };
  assert.equal((await getOwner()).state, "unavailable");
  state.rpcError = null;
  state.verified = true;
  assert.equal((await getOwner()).state, "ready");
  assert.equal((await page({ searchParams: Promise.resolve({}) })).type, "div");
});

test("decisions reject cross-origin, non-owner, unverified, invalid and stale requests", async () => {
  const { state, decide } = await setup();
  const body = `user_id=${memberId}&decision=approved`;
  assert.equal((await decide(post("/owner/decision", { origin: "https://elsewhere.test", body }))).status, 403);
  state.isOwner = false;
  assert.equal((await decide(post("/owner/decision", { body }))).status, 403);
  state.isOwner = true;
  assert.equal((await decide(post("/owner/decision", { body }))).status, 403);
  state.verified = true;
  assert.equal((await decide(post("/owner/decision", { body: `user_id=${ownerId}&decision=approved` }))).status, 400);
  assert.equal((await decide(post("/owner/decision", { body: `user_id=${memberId}&decision=suspended` }))).status, 400);
  const response = await decide(post("/owner/decision", { body }));
  assert.equal(response.status, 303);
  assert.deepEqual(state.updates[0], { value: { status: "approved" }, filters: [["user_id", memberId], ["status", "pending"]] });
  state.decisionResult = null;
  assert.equal((await decide(post("/owner/decision", { body }))).headers.get("location"), "https://example.test/owner?error=decision");
});

test("MFA setup and verification are owner-only and fail closed", async () => {
  const { state, enroll, verify } = await setup();
  assert.equal((await enroll(post("/owner/mfa/enroll", { origin: "https://elsewhere.test" }))).status, 403);
  state.isOwner = false;
  assert.equal((await enroll(post("/owner/mfa/enroll"))).status, 403);
  state.isOwner = true;
  state.factors = [{ id: factorId, factor_type: "totp", status: "verified" }];
  assert.equal((await enroll(post("/owner/mfa/enroll"))).status, 409);
  state.factors[0].status = "unverified";
  const response = await enroll(post("/owner/mfa/enroll"));
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  assert.deepEqual(state.unenrolled, [factorId]);
  assert.equal((await response.json()).factorId, factorId);
  assert.equal((await verify(post("/owner/mfa/verify", { json: true, body: { factorId: memberId, code: "123456" } }))).status, 400);
  assert.equal((await verify(post("/owner/mfa/verify", { json: true, body: { factorId, code: "bad" } }))).status, 400);
  state.factors.push({ id: memberId, factor_type: "totp", status: "verified" });
  assert.equal((await verify(post("/owner/mfa/verify", { json: true, body: { factorId, code: "123456" } }))).status, 403);
  state.factors.pop();
  const verified = await verify(post("/owner/mfa/verify", { json: true, body: { factorId, code: "123456" } }));
  assert.equal(verified.status, 200);
  assert.equal(state.challenges.length, 1);
  state.verifyError = { code: "invalid_code" };
  assert.equal((await verify(post("/owner/mfa/verify", { json: true, body: { factorId, code: "123456" } }))).status, 400);
});
