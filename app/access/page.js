import Link from "next/link";
import { redirect } from "next/navigation";
import { getAccess } from "@/lib/access";

export const dynamic = "force-dynamic";

const supportMessage = "Please contact me directly in-game or on Discord so we can resolve your issue. - Antoxius";

export default async function AccessPage({ searchParams }) {
  const access = await getAccess();
  const { error } = await searchParams;
  if (access.state === "signed-out") redirect("/login");

  return (
    <div className="card notice-card">
      <div className="eyebrow">NIGHTFALL · ACCESS</div>
      <h1>Member access</h1>
      {error && <p role="alert">Your request could not be submitted. Please try again later.</p>}
      {access.state === "unavailable" && <p role="alert">Access status is temporarily unavailable. Please try again later.</p>}
      {access.state === "discord-required" && <p>A Discord-linked account is required. Sign out and sign in with Discord.</p>}
      {access.state === "not-requested" && <>
        <p>Request access to the alliance HQ. An owner must verify and approve your account before you can enter.</p>
        <form action="/auth/request-access" method="post"><button className="button primary">Request access</button></form>
      </>}
      {access.state === "pending" && <p>Your request is pending. An owner must verify your account and approve it.</p>}
      {access.state === "approved" && <p>Your account is approved. <Link className="muted-link" href="/dashboard" prefetch={false}>Open the dashboard</Link>.</p>}
      {access.state === "rejected" && <p>Your request was not approved. {supportMessage}</p>}
      {access.state === "suspended" && <p>Your access is suspended. {supportMessage}</p>}
      {access.userId && <p>Your request ID: <code>{access.userId}</code></p>}
    </div>
  );
}
