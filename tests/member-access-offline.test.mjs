import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const { transformSync } = require("next/dist/build/swc");

async function setup() {
  const state = {
    configured: true,
    user: { id: "verified-user", identities: [{ provider: "discord" }] },
    authError: null,
    row: null,
    readError: null,
    insertError: null,
    inserts: [],
    queries: [],
  };
  const client = {
    auth: { getUser: async () => ({ data: { user: state.user }, error: state.authError }) },
    from(table) {
      assert.equal(table, "access_requests");
      return {
        select(column) {
          assert.equal(column, "status");
          return {
            eq(name, value) {
              state.queries.push([name, value]);
              return { maybeSingle: async () => ({ data: state.row, error: state.readError }) };
            },
          };
        },
        async insert(value) {
          state.inserts.push(JSON.parse(JSON.stringify(value)));
          return { error: state.insertError };
        },
      };
    },
  };
  const context = vm.createContext({ Request, Response, URL, console });
  const moduleFor = (values) => new vm.SyntheticModule(Object.keys(values), function () {
    for (const [key, value] of Object.entries(values)) this.setExport(key, value);
  }, { context });
  const redirect = (path) => { throw new Error(`redirect:${path}`); };
  const jsx = (type, props) => ({ type, props });
  const dependencies = {
    "next/headers": moduleFor({ cookies: async () => ({ getAll: () => [], set() {} }) }),
    "next/server": moduleFor({ NextResponse: { redirect: (url, status) => Response.redirect(url, status) } }),
    "next/navigation": moduleFor({ redirect, notFound: () => { throw new Error("not-found"); } }),
    "next/link": moduleFor({ default: () => null }),
    "react/jsx-runtime": moduleFor({ jsx, jsxs: jsx, Fragment: Symbol("Fragment") }),
    "@/components/ResultTable": moduleFor({ default: () => null }),
    "@/lib/fixtures": moduleFor({ atlantisTools: [], eventTypes: [], sampleResults: [] }),
    "@/lib/auth": moduleFor({
      authConfig: () => state.configured ? { siteUrl: "https://example.test" } : null,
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
  const access = await load("lib/access.js");
  dependencies["@/lib/access"] = access;
  const route = await load("app/auth/request-access/route.js");
  const page = await load("app/[section]/page.js", true);
  return { state, getAccess: access.namespace.getAccess, request: route.namespace.POST, page: page.namespace.default };
}

test("access decisions require verified Discord identity and current approval", async () => {
  const { state, getAccess } = await setup();
  state.configured = false;
  assert.equal((await getAccess()).state, "unavailable");
  state.configured = true;
  state.user = null;
  assert.equal((await getAccess()).state, "signed-out");
  state.authError = { name: "AuthApiError", code: "unavailable" };
  assert.equal((await getAccess()).state, "unavailable");
  state.authError = null;
  state.user = { id: "verified-user", identities: [] };
  assert.equal((await getAccess()).state, "discord-required");
  assert.equal(state.queries.length, 0);
  state.user.identities = [{ provider: "discord" }];
  assert.equal((await getAccess()).state, "not-requested");
  assert.deepEqual(state.queries.at(-1), ["user_id", "verified-user"]);
  for (const status of ["pending", "approved", "rejected", "suspended"]) {
    state.row = { status };
    assert.equal((await getAccess()).state, status);
  }
  state.row = { status: "unknown" };
  assert.equal((await getAccess()).state, "unavailable");
  state.readError = { code: "unavailable" };
  assert.equal((await getAccess()).state, "unavailable");
});

test("every member page fails closed, including after a revocation", async () => {
  const { state, page } = await setup();
  const render = (section) => page({ params: Promise.resolve({ section }), searchParams: Promise.resolve({}) });
  state.user = null;
  for (const section of ["dashboard", "events", "results", "tools", "leader", "owner"]) {
    await assert.rejects(render(section), /redirect:\/login/);
  }
  state.user = { id: "verified-user", identities: [{ provider: "discord" }] };
  for (const status of [null, "pending", "rejected", "suspended"]) {
    state.row = status ? { status } : null;
    await assert.rejects(render("dashboard"), /redirect:\/access/);
  }
  state.row = { status: "approved" };
  assert.equal((await render("dashboard")).type.name, "Dashboard");
  const previousQueries = state.queries.length;
  state.row = { status: "suspended" };
  await assert.rejects(render("dashboard"), /redirect:\/access/);
  assert.ok(state.queries.length > previousQueries);
  state.readError = { code: "unavailable" };
  assert.equal((await render("dashboard")).type, "div");
});

test("request submission checks the origin and uses only the verified user ID", async () => {
  const { state, request } = await setup();
  const submit = (origin, body = "") => request(new Request("https://example.test/auth/request-access", {
    method: "POST",
    headers: origin ? { Origin: origin } : {},
    body,
  }));
  assert.equal((await submit("https://elsewhere.test")).status, 403);
  assert.equal((await submit(null)).status, 403);
  state.user = null;
  assert.equal((await submit("https://example.test")).headers.get("location"), "https://example.test/login");
  state.user = { id: "verified-user", identities: [] };
  assert.equal((await submit("https://example.test")).headers.get("location"), "https://example.test/access");
  assert.equal(state.inserts.length, 0);
  state.user.identities = [{ provider: "discord" }];
  const response = await submit("https://example.test", "user_id=attacker&status=approved");
  assert.equal(response.status, 303);
  assert.deepEqual(state.inserts, [{ user_id: "verified-user" }]);
  state.row = { status: "pending" };
  await submit("https://example.test");
  assert.equal(state.inserts.length, 1);
  state.row = null;
  state.insertError = { code: "unavailable" };
  assert.equal((await submit("https://example.test")).headers.get("location"), "https://example.test/access?error=request");
});
