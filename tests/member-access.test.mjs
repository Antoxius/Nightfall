import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, test } from "node:test";

let server;
let next;
let site;
let supabase;
let output = "";
let membership = null;
let lookupError = false;
let requestedUser;
let lookups = 0;

const user = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated", identities: [{ provider: "discord" }] };
const token = [
  Buffer.from(JSON.stringify({ alg: "test" })).toString("base64url"),
  Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url"),
  "test-signature",
].join(".");
const session = `sb-127-auth-token=base64-${Buffer.from(JSON.stringify({
  access_token: token,
  refresh_token: "test-refresh-token",
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  expires_in: 3600,
  token_type: "bearer",
  user,
})).toString("base64url")}`;

before(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url, supabase);
    response.setHeader("Content-Type", "application/json");
    if (request.headers.authorization !== `Bearer ${token}`) {
      response.writeHead(401).end(JSON.stringify({ message: "Invalid session" }));
    } else if (url.pathname === "/auth/v1/user") {
      response.end(JSON.stringify(user));
    } else if (url.pathname === "/rest/v1/access_requests" && request.method === "GET") {
      lookups++;
      if (url.searchParams.get("user_id") !== `eq.${user.id}`) {
        response.writeHead(400).end(JSON.stringify({ message: "Unexpected user" }));
      } else if (lookupError) {
        response.writeHead(503).end(JSON.stringify({ code: "unavailable", message: "Unavailable" }));
      } else {
        response.end(JSON.stringify(membership ? [{ status: membership }] : []));
      }
    } else if (url.pathname === "/rest/v1/access_requests" && request.method === "POST") {
      let body = "";
      for await (const chunk of request) body += chunk;
      const requestData = JSON.parse(body);
      if (Object.keys(requestData).join(",") !== "user_id" || requestData.user_id !== user.id) {
        response.writeHead(400).end(JSON.stringify({ message: "Unexpected request" }));
      } else {
        requestedUser = requestData.user_id;
        membership = "pending";
        response.writeHead(201).end();
      }
    } else {
      response.writeHead(404).end(JSON.stringify({ message: "Not found" }));
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  supabase = `http://127.0.0.1:${server.address().port}`;

  const reservation = createServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve) => reservation.close(resolve));
  site = `http://127.0.0.1:${port}`;
  next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...process.env, NEXT_PUBLIC_SUPABASE_URL: supabase, NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-anon-key", SITE_URL: site, NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  next.stdout.on("data", (chunk) => { output += chunk; });
  next.stderr.on("data", (chunk) => { output += chunk; });
  for (let attempt = 0; attempt < 120; attempt++) {
    if (next.exitCode !== null) throw new Error(`Next.js exited during startup:\n${output}`);
    try {
      if ((await fetch(site)).ok) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Next.js did not start:\n${output}`);
});

after(async () => {
  if (next && next.exitCode === null) {
    next.kill("SIGTERM");
    await once(next, "exit");
  }
  if (server?.listening) await new Promise((resolve) => server.close(resolve));
});

async function assertDenied(path, cookie, destination) {
  const response = await fetch(`${site}${path}`, {
    headers: cookie ? { Cookie: cookie } : {},
    redirect: "manual",
  });
  const body = await response.text();
  assert.ok(response.status === 307 || response.status === 200, `unexpected status: ${response.status}`);
  assert.ok(response.headers.get("location") === destination || body.includes(`url=${destination}`));
  assert.ok(!body.includes("Your alliance, all in one place"));
}

test("member pages require a verified account and fresh approval", async () => {
  for (const path of ["/dashboard", "/events", "/results", "/tools", "/leader", "/owner"]) {
    await assertDenied(path, null, "/login");
  }
  membership = null;
  await assertDenied("/dashboard", session, "/access");
  membership = "pending";
  await assertDenied("/dashboard", session, "/access");
  membership = "approved";
  const approved = await fetch(`${site}/dashboard`, { headers: { Cookie: session } });
  assert.equal(approved.status, 200);
  assert.match(await approved.text(), /Your alliance, all in one place/);
  assert.match(approved.headers.get("cache-control"), /no-store/);

  const previousLookups = lookups;
  membership = "suspended";
  await assertDenied("/dashboard", session, "/access");
  assert.ok(lookups > previousLookups, "membership must be rechecked after suspension");
  membership = "rejected";
  await assertDenied("/dashboard", session, "/access");

  lookupError = true;
  const unavailable = await fetch(`${site}/dashboard`, { headers: { Cookie: session } });
  const message = await unavailable.text();
  assert.match(message, /access could not be verified/i);
  assert.ok(!message.includes("Your alliance, all in one place"));
  lookupError = false;
});

test("a signed-in user can request access only for their own account", async () => {
  membership = null;
  const access = await fetch(`${site}/access`, { headers: { Cookie: session } });
  assert.match(await access.text(), /An owner must verify and approve/);
  const rejected = await fetch(`${site}/auth/request-access`, {
    method: "POST",
    headers: { Cookie: session, Origin: "https://other.example" },
    redirect: "manual",
  });
  assert.equal(rejected.status, 403);
  const result = await fetch(`${site}/auth/request-access`, {
    method: "POST",
    headers: { Cookie: session, Origin: site, "Content-Type": "application/x-www-form-urlencoded" },
    body: "user_id=another-user&status=approved",
    redirect: "manual",
  });
  assert.equal(result.status, 303);
  assert.equal(requestedUser, user.id);
  assert.equal(membership, "pending");
  const pending = await fetch(`${site}/access`, { headers: { Cookie: session } });
  assert.match(await pending.text(), /Your request is pending/);
});
