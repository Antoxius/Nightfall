import { getOwner, validOwnerOrigin } from "@/lib/owner";

const headers = { "Cache-Control": "private, no-store" };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request) {
  if (!validOwnerOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  const owner = await getOwner({ writable: true });
  if (owner.state !== "mfa") return Response.json({ error: "Owner verification required." }, { status: 403, headers });

  let input;
  try {
    input = await request.json();
  } catch {
    return Response.json({ error: "Invalid request." }, { status: 400, headers });
  }
  if (typeof input?.factorId !== "string" || !uuid.test(input.factorId) || typeof input.code !== "string" || !/^\d{6}$/.test(input.code)) {
    return Response.json({ error: "Enter the six-digit authenticator code." }, { status: 400, headers });
  }
  const { data: factors, error: listError } = await owner.supabase.auth.mfa.listFactors();
  if (listError) {
    console.error("Could not check owner MFA factors.", listError.code);
    return Response.json({ error: "Authenticator verification is unavailable." }, { status: 503, headers });
  }
  const factor = factors.all.find((item) => item.id === input.factorId && item.factor_type === "totp");
  if (!factor) {
    return Response.json({ error: "Authenticator not found." }, { status: 400, headers });
  }
  if (factor.status !== "verified" && factors.all.some((item) => item.status === "verified")) {
    return Response.json({ error: "An authenticator is already configured." }, { status: 403, headers });
  }
  const { error } = await owner.supabase.auth.mfa.challengeAndVerify({ factorId: input.factorId, code: input.code });
  if (error) {
    console.error("Could not verify owner MFA.", error.code);
    return Response.json({ error: "Could not verify the code. Please try again." }, { status: 400, headers });
  }
  return Response.json({ verified: true }, { headers });
}
