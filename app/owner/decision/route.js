import { NextResponse } from "next/server";
import { getOwner, validOwnerOrigin } from "@/lib/owner";
import { authConfig } from "@/lib/auth";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  if (!validOwnerOrigin(request)) return new Response("Invalid request origin.", { status: 403 });
  const owner = await getOwner({ writable: true });
  if (owner.state !== "ready") return new Response("Owner verification required.", { status: 403 });

  const form = await request.formData();
  const userId = form.get("user_id");
  const decision = form.get("decision");
  if (typeof userId !== "string" || !uuid.test(userId) || !["approved", "rejected"].includes(decision) || userId === owner.userId) {
    return new Response("Invalid request.", { status: 400 });
  }
  const { data, error } = await owner.supabase
    .from("access_requests")
    .update({ status: decision })
    .eq("user_id", userId)
    .eq("status", "pending")
    .select("user_id")
    .maybeSingle();
  if (error) console.error("Could not decide the access request.", error.code);
  const path = error || !data ? "/owner?error=decision" : "/owner";
  return NextResponse.redirect(new URL(path, authConfig().siteUrl), 303);
}
