import { cookies } from "next/headers";
import { getAccess } from "@/lib/access";
import { authClient, authConfig } from "@/lib/auth";

export async function getOwner({ writable = false } = {}) {
  const access = await getAccess();
  if (access.state !== "approved") return { state: access.state };

  const config = authConfig();
  const store = await cookies();
  const supabase = authClient(config, {
    getAll: () => store.getAll(),
    ...(writable && {
      setAll: (items) => items.forEach(({ name, value, options }) => store.set(name, value, options)),
    }),
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user || user.id !== access.userId) {
    console.error("Could not verify the owner session.", authError?.code);
    return { state: "unavailable" };
  }
  const { data: owner, error: ownerError } = await supabase
    .from("site_owner")
    .select("user_id")
    .eq("user_id", user.id)
    .maybeSingle();
  if (ownerError) {
    console.error("Could not check the owner account.", ownerError.code);
    return { state: "unavailable" };
  }
  if (!owner) return { state: "forbidden" };
  if (user.identities?.length !== 1 || user.identities[0].provider !== "discord") {
    return { state: "discord-only" };
  }

  const { data: verified, error: verificationError } = await supabase.rpc("is_verified_owner");
  if (verificationError || typeof verified !== "boolean") {
    console.error("Could not verify owner authorization.", verificationError?.code);
    return { state: "unavailable" };
  }
  return { state: verified ? "ready" : "mfa", supabase, userId: user.id };
}

export function validOwnerOrigin(request) {
  const config = authConfig();
  return Boolean(config && request.headers.get("origin") === new URL(config.siteUrl).origin);
}
