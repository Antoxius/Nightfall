import { cookies } from "next/headers";
import { authClient, authConfig } from "@/lib/auth";

export async function getAccess() {
  const config = authConfig();
  if (!config) return { state: "unavailable" };

  const store = await cookies();
  const supabase = authClient(config, { getAll: () => store.getAll() });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError && authError.name !== "AuthSessionMissingError") {
    console.error("Could not verify the access session.", authError.code);
    return { state: "unavailable" };
  }
  if (!user) return { state: "signed-out" };
  if (!user.identities?.some((identity) => identity.provider === "discord")) {
    return { state: "discord-required" };
  }

  const { data, error } = await supabase
    .from("access_requests")
    .select("status")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) {
    console.error("Could not check the access request.", error.code);
    return { state: "unavailable" };
  }
  if (!data) return { state: "not-requested", userId: user.id };
  if (!["pending", "approved", "rejected", "suspended"].includes(data.status)) {
    console.error("Access request has an invalid status.");
    return { state: "unavailable" };
  }
  return { state: data.status, userId: user.id };
}
