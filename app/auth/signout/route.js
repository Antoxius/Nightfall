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
  const { error } = await supabase.auth.signOut({ scope: "local" });
  if (error) {
    console.error("Could not sign out.", error.code);
    return NextResponse.redirect(new URL("/login?error=signout", config.siteUrl), 303);
  }
  return NextResponse.redirect(new URL("/", config.siteUrl), 303);
}
