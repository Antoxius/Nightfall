import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import vm from "node:vm";

test("auth routes reject missing configuration without contacting Supabase", async () => {
  const env = {};
  const context = vm.createContext({ process: { env }, Request, Response, URL, console });
  const forbidden = () => { throw new Error("Unconfigured auth must not access cookies or Supabase"); };
  const dependencies = {
    "@supabase/ssr": new vm.SyntheticModule(["createServerClient"], function () {
      this.setExport("createServerClient", forbidden);
    }, { context }),
    "next/headers": new vm.SyntheticModule(["cookies"], function () {
      this.setExport("cookies", forbidden);
    }, { context }),
    "next/server": new vm.SyntheticModule(["NextResponse"], function () {
      this.setExport("NextResponse", { redirect: forbidden });
    }, { context }),
  };
  const auth = new vm.SourceTextModule(await readFile("lib/auth.js", "utf8"), { context });
  await auth.link((specifier) => dependencies[specifier]);
  await auth.evaluate();
  dependencies["@/lib/auth"] = auth;

  const routes = [];
  for (const [file, method] of [
    ["app/auth/start/route.js", "POST"],
    ["app/auth/callback/route.js", "GET"],
    ["app/auth/signout/route.js", "POST"],
  ]) {
    const route = new vm.SourceTextModule(await readFile(file, "utf8"), { context });
    await route.link((specifier) => dependencies[specifier]);
    await route.evaluate();
    routes.push([route.namespace[method], method]);
  }

  for (const missing of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "SITE_URL"]) {
    Object.assign(env, {
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "test-key",
      SITE_URL: "https://example.test",
    });
    delete env[missing];
    for (const [handler, method] of routes) {
      const response = await handler(new Request("https://example.test/", { method }));
      assert.equal(response.status, 503, `${method} must reject missing ${missing}`);
      assert.equal(await response.text(), "Sign-in is not configured.");
    }
  }
});
