import { createServerClient } from "@supabase/ssr";

export function authConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const siteUrl = process.env.SITE_URL;
  return url && key && siteUrl ? { url, key, siteUrl } : null;
}

export function authClient(config, cookies) {
  return createServerClient(config.url, config.key, {
    cookies,
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: new URL(config.siteUrl).protocol === "https:" },
  });
}
