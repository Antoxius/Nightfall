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
let exchanged = false;
let signedOut = false;
let refreshed = false;

const user = { id: "00000000-0000-4000-8000-000000000001", aud: "authenticated", role: "authenticated" };
const token = [
  Buffer.from(JSON.stringify({ alg: "test" })).toString("base64url"),
  Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) + 3600 })).toString("base64url"),
  "test-signature",
].join(".");

function cookiesFrom(response, jar) {
  for (const cookie of response.headers.getSetCookie()) {
    const [pair, ...attributes] = cookie.split(";");
    const equals = pair.indexOf("=");
    const name = pair.slice(0, equals);
    if (!pair.slice(equals + 1) || attributes.some((attribute) => attribute.trim().toLowerCase() === "max-age=0")) jar.delete(name);
    else jar.set(name, pair.slice(equals + 1));
  }
}

function cookieHeader(jar) {
  return Array.from(jar, ([name, value]) => `${name}=${value}`).join("; ");
}

before(async () => {
  server = createServer(async (request, response) => {
    const url = new URL(request.url, supabase);
    response.setHeader("Content-Type", "application/json");
    if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "pkce") {
      let body = "";
      for await (const chunk of request) body += chunk;
      const { auth_code: code, code_verifier: verifier } = JSON.parse(body);
      if (code !== "test-code" || !verifier) {
        response.writeHead(400).end(JSON.stringify({ error: "invalid_request" }));
        return;
      }
      exchanged = true;
      response.end(JSON.stringify({
        access_token: token,
        refresh_token: "test-refresh-token",
        provider_token: "test-discord-provider-token",
        provider_refresh_token: "test-discord-provider-refresh-token",
        token_type: "bearer",
        expires_in: 3600,
        user,
      }));
    } else if (url.pathname === "/auth/v1/token" && url.searchParams.get("grant_type") === "refresh_token") {
      refreshed = true;
      response.end(JSON.stringify({
        access_token: token,
        refresh_token: "test-refreshed-token",
        token_type: "bearer",
        expires_in: 3600,
        user,
      }));
    } else if (url.pathname === "/auth/v1/user") {
      response.end(JSON.stringify(user));
    } else if (url.pathname === "/auth/v1/logout") {
      signedOut = true;
      response.writeHead(204).end();
    } else {
      response.writeHead(404).end(JSON.stringify({ error: "not_found" }));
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

test("Discord sign-in persists only the Supabase session and supports sign-out", async () => {
  const jar = new Map();
  const crossOrigin = await fetch(`${site}/auth/start`, { method: "POST", headers: { Origin: "https://other.example" }, redirect: "manual" });
  assert.equal(crossOrigin.status, 403);

  const start = await fetch(`${site}/auth/start`, { method: "POST", headers: { Origin: site }, redirect: "manual" });
  assert.equal(start.status, 303);
  assert.ok(start.headers.getSetCookie().some((cookie) => /httponly/i.test(cookie)));
  cookiesFrom(start, jar);
  assert.ok(Array.from(jar.keys()).some((name) => name.includes("code-verifier")));
  const authorize = new URL(start.headers.get("location"));
  assert.equal(authorize.origin, supabase);
  assert.equal(authorize.searchParams.get("provider"), "discord");
  assert.equal(authorize.searchParams.get("redirect_to"), `${site}/auth/callback`);

  const callback = await fetch(`${site}/auth/callback?code=test-code`, { headers: { Cookie: cookieHeader(jar) }, redirect: "manual" });
  assert.equal(callback.status, 303);
  assert.equal(callback.headers.get("location"), `${site}/dashboard`);
  assert.ok(exchanged);
  cookiesFrom(callback, jar);
  assert.ok(!Array.from(jar.keys()).some((name) => name.includes("code-verifier")));
  const cookieValues = Array.from(jar.values()).join("");
  const decoded = cookieValues.startsWith("base64-") ? Buffer.from(cookieValues.slice(7), "base64url").toString() : cookieValues;
  assert.ok(decoded.includes("test-refresh-token"));
  assert.ok(!decoded.includes("test-discord-provider-token"));
  assert.ok(!decoded.includes("test-discord-provider-refresh-token"));

  const dashboard = await fetch(`${site}/dashboard`, { headers: { Cookie: cookieHeader(jar) } });
  assert.equal(dashboard.status, 200);
  assert.match(dashboard.headers.get("cache-control"), /no-store/);
  assert.match(await dashboard.text(), /Sign out/);
  const sessionName = Array.from(jar.keys()).find((name) => name.endsWith("-auth-token"));
  assert.ok(sessionName);
  const session = JSON.parse(decoded);
  session.access_token = [
    Buffer.from(JSON.stringify({ alg: "test" })).toString("base64url"),
    Buffer.from(JSON.stringify({ sub: user.id, exp: Math.floor(Date.now() / 1000) - 60 })).toString("base64url"),
    "test-signature",
  ].join(".");
  session.expires_at = Math.floor(Date.now() / 1000) - 60;
  jar.set(sessionName, `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`);
  const refreshedDashboard = await fetch(`${site}/dashboard`, { headers: { Cookie: cookieHeader(jar) } });
  assert.equal(refreshedDashboard.status, 200);
  assert.ok(refreshed);
  cookiesFrom(refreshedDashboard, jar);
  assert.match(await refreshedDashboard.text(), /Sign out/);
  const crossOriginSignout = await fetch(`${site}/auth/signout`, { method: "POST", headers: { Origin: "https://other.example", Cookie: cookieHeader(jar) }, redirect: "manual" });
  assert.equal(crossOriginSignout.status, 403);
  const signout = await fetch(`${site}/auth/signout`, { method: "POST", headers: { Origin: site, Cookie: cookieHeader(jar) }, redirect: "manual" });
  assert.equal(signout.status, 303);
  assert.ok(signedOut);
  cookiesFrom(signout, jar);
  const home = await fetch(site, { headers: { Cookie: cookieHeader(jar) } });
  assert.match(await home.text(), /Sign in/);
});

test("callback rejects missing and invalid codes", async () => {
  const missing = await fetch(`${site}/auth/callback`, { redirect: "manual" });
  assert.equal(missing.status, 303);
  assert.equal(missing.headers.get("location"), `${site}/login?error=callback`);
  const jar = new Map();
  const start = await fetch(`${site}/auth/start`, { method: "POST", headers: { Origin: site }, redirect: "manual" });
  cookiesFrom(start, jar);
  const invalid = await fetch(`${site}/auth/callback?code=invalid`, { headers: { Cookie: cookieHeader(jar) }, redirect: "manual" });
  assert.equal(invalid.status, 303);
  assert.equal(invalid.headers.get("location"), `${site}/login?error=callback`);
});
