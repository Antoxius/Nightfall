import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authClient, authConfig } from "@/lib/auth";

export async function GET(request) {
  const config = authConfig();
  if (!config) return new Response("Sign-in is not configured.", { status: 503 });
  const code = new URL(request.url).searchParams.get("code");
  if (!code) return NextResponse.redirect(new URL("/login?error=callback", config.siteUrl), 303);

  const store = await cookies();
  const pending = new Map(store.getAll().map(({ name, value }) => [name, value]));
  const temporary = authClient(config, {
    getAll: () => Array.from(pending, ([name, value]) => ({ name, value })),
    setAll: (items) => items.forEach(({ name, value, options }) => {
      if (options?.maxAge === 0) pending.delete(name);
      else pending.set(name, value);
    }),
  });
  const { data, error } = await temporary.auth.exchangeCodeForSession(code);
  if (error || !data.session) {
    console.error("Could not complete Discord sign-in.", error?.code);
    return NextResponse.redirect(new URL("/login?error=callback", config.siteUrl), 303);
  }

  // Persist only the Supabase session, not Discord's provider tokens.
  const supabase = authClient(config, {
    getAll: () => store.getAll(),
    setAll: (items) => items.forEach(({ name, value, options }) => store.set(name, value, options)),
  });
  const { data: saved, error: sessionError } = await supabase.auth.setSession({
    access_token: data.session.access_token,
    refresh_token: data.session.refresh_token,
  });
  if (sessionError || !saved.session) {
    console.error("Could not save the sign-in session.", sessionError?.code);
    return NextResponse.redirect(new URL("/login?error=callback", config.siteUrl), 303);
  }
  for (const { name } of store.getAll()) {
    if (/-auth-token-code-verifier(?:\.\d+)?$/.test(name)) store.delete(name);
  }
  return NextResponse.redirect(new URL("/dashboard", config.siteUrl), 303);
}
