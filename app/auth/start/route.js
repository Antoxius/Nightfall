import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authClient, authConfig } from "@/lib/auth";

export async function POST(request) {
  const config = authConfig();
  if (!config) return new Response("Sign-in is not configured.", { status: 503 });
  if (request.headers.get("origin") !== new URL(config.siteUrl).origin) {
    return new Response("Invalid request origin.", { status: 403 });
  }
  const store = await cookies();
  const supabase = authClient(config, {
    getAll: () => store.getAll(),
    setAll: (items) => items.forEach(({ name, value, options }) => store.set(name, value, options)),
  });
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "discord",
    options: { redirectTo: new URL("/auth/callback", config.siteUrl).toString(), scopes: "identify email" },
  });
  if (error || !data.url) {
    console.error("Could not start Discord sign-in.", error?.code);
    return NextResponse.redirect(new URL("/login?error=start", config.siteUrl), 303);
  }
  return NextResponse.redirect(data.url, 303);
}
