import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getAccess } from "@/lib/access";
import { authClient, authConfig } from "@/lib/auth";

export async function POST(request) {
  const config = authConfig();
  if (!config) return new Response("Access requests are not configured.", { status: 503 });
  if (request.headers.get("origin") !== new URL(config.siteUrl).origin) {
    return new Response("Invalid request origin.", { status: 403 });
  }

  const access = await getAccess();
  if (access.state === "signed-out") {
    return NextResponse.redirect(new URL("/login", config.siteUrl), 303);
  }
  if (access.state === "unavailable") {
    return NextResponse.redirect(new URL("/access?error=request", config.siteUrl), 303);
  }
  if (access.state !== "not-requested") {
    return NextResponse.redirect(new URL("/access", config.siteUrl), 303);
  }

  const store = await cookies();
  const supabase = authClient(config, {
    getAll: () => store.getAll(),
    setAll: (items) => items.forEach(({ name, value, options }) => store.set(name, value, options)),
  });
  const { error } = await supabase.from("access_requests").insert({ user_id: access.userId });
  if (error && error.code !== "23505") {
    console.error("Could not submit the access request.", error.code);
    return NextResponse.redirect(new URL("/access?error=request", config.siteUrl), 303);
  }
  return NextResponse.redirect(new URL("/access", config.siteUrl), 303);
}
