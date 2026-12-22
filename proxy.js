import { NextResponse } from "next/server";
import { authClient, authConfig } from "@/lib/auth";

export async function proxy(request) {
  const config = authConfig();
  let response = NextResponse.next({ request });
  if (!config) return response;
  const supabase = authClient(config, {
    getAll: () => request.cookies.getAll(),
    setAll: (items) => {
      items.forEach(({ name, value }) => request.cookies.set(name, value));
      response = NextResponse.next({ request });
      items.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
    },
  });
  const { error } = await supabase.auth.getUser();
  if (error && error.name !== "AuthSessionMissingError") {
    console.error("Could not verify the sign-in session.", error.code);
  }
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|images/|icons/|favicon.ico).*)"],
};
