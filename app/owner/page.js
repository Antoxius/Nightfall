import { notFound, redirect } from "next/navigation";
import { getOwner } from "@/lib/owner";
import OwnerMfa from "./owner-mfa";

export const dynamic = "force-dynamic";

export default async function OwnerPage({ searchParams }) {
  const owner = await getOwner();
  if (owner.state === "signed-out") redirect("/login");
  if (["not-requested", "pending", "rejected", "suspended", "discord-required"].includes(owner.state)) {
    redirect("/access");
  }
  if (owner.state === "forbidden") notFound();
  if (owner.state === "discord-only") {
    return <div className="card notice-card"><h1>Owner access unavailable</h1><p role="alert">The owner account must have only its designated Discord identity linked. Review its linked identities in Supabase.</p></div>;
  }
  if (owner.state === "unavailable") {
    return <div className="card notice-card"><h1>Owner access unavailable</h1><p role="alert">Your access could not be verified. Please try again later.</p></div>;
  }

  if (owner.state === "mfa") {
    const { data, error } = await owner.supabase.auth.mfa.listFactors();
    if (error) {
      console.error("Could not check owner MFA factors.", error.code);
      return <div className="card notice-card"><h1>Verification unavailable</h1><p role="alert">Authenticator verification is temporarily unavailable.</p></div>;
    }
    const verifiedFactors = data.all.filter((factor) => factor.status === "verified");
    const needsRecovery = verifiedFactors.length > 1 || (verifiedFactors.length === 1 && verifiedFactors[0].factor_type !== "totp");
    return <OwnerMfa factorId={needsRecovery ? undefined : data.totp[0]?.id} needsRecovery={needsRecovery} />;
  }

  const { data: requests, error } = await owner.supabase
    .from("access_requests")
    .select("user_id,requested_at")
    .eq("status", "pending")
    .order("requested_at", { ascending: true });
  if (error) {
    console.error("Could not load access requests.", error.code);
    return <div className="card notice-card"><h1>Requests unavailable</h1><p role="alert">Access requests could not be loaded. Please try again later.</p></div>;
  }
  const query = await searchParams;
  return (
    <div className="card notice-card owner-card">
      <div className="eyebrow">NIGHTFALL · OWNER</div>
      <h1>Access requests</h1>
      <p>Verify each request ID with the member through a trusted channel before approving it.</p>
      {query.error && <p role="alert">The request could not be changed. It may already have been decided.</p>}
      {requests.length === 0 ? <p>No pending requests.</p> : <div className="table-wrap">
        <table>
          <thead><tr><th>Request ID</th><th>Requested (UTC)</th><th>Decision</th></tr></thead>
          <tbody>{requests.map((request) => <tr key={request.user_id}>
            <td><code>{request.user_id}</code></td>
            <td>{new Date(request.requested_at).toISOString().replace("T", " ").replace(".000Z", " UTC")}</td>
            <td><form action="/owner/decision" method="post" className="owner-actions">
              <input type="hidden" name="user_id" value={request.user_id} />
              <button className="button primary" name="decision" value="approved" aria-label={`Approve ${request.user_id}`}>Approve</button>
              <button className="button secondary" name="decision" value="rejected" aria-label={`Reject ${request.user_id}`}>Reject</button>
            </form></td>
          </tr>)}</tbody>
        </table>
      </div>}
    </div>
  );
}
