import { getOwner, validOwnerOrigin } from "@/lib/owner";

const headers = { "Cache-Control": "private, no-store" };

export async function POST(request) {
  if (!validOwnerOrigin(request)) return Response.json({ error: "Invalid request origin." }, { status: 403, headers });
  const owner = await getOwner({ writable: true });
  if (owner.state !== "mfa") return Response.json({ error: "Owner verification required." }, { status: 403, headers });

  const { data: factors, error: listError } = await owner.supabase.auth.mfa.listFactors();
  if (listError) {
    console.error("Could not check owner MFA factors.", listError.code);
    return Response.json({ error: "Authenticator setup is unavailable." }, { status: 503, headers });
  }
  if (factors.all.some((factor) => factor.status === "verified")) {
    return Response.json({ error: "An authenticator is already configured." }, { status: 409, headers });
  }
  for (const factor of factors.all.filter((item) => item.factor_type === "totp" && item.status === "unverified")) {
    const { error } = await owner.supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (error) {
      console.error("Could not clear an incomplete authenticator setup.", error.code);
      return Response.json({ error: "Authenticator setup is unavailable." }, { status: 503, headers });
    }
  }
  const { data, error } = await owner.supabase.auth.mfa.enroll({ factorType: "totp", issuer: "Nightfall" });
  if (error) {
    console.error("Could not enroll an owner authenticator.", error.code);
    return Response.json({ error: "Authenticator setup is unavailable." }, { status: 503, headers });
  }
  return Response.json({ factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret }, { headers });
}
