import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import ResultTable from "@/components/ResultTable";
import { getAccess } from "@/lib/access";
import { authConfig } from "@/lib/auth";
import { atlantisTools, eventTypes, sampleResults } from "@/lib/fixtures";

const trustCopy = "You’ll sign in on Discord’s own website. Discord shares your basic profile and email for sign-in. Nightfall never receives your Discord password, can’t read your messages, and can’t post as you. Signing in alone does not grant member or staff access.";

export const dynamic = "force-dynamic";

const memberSections = new Set(["dashboard", "events", "results", "tools", "leader", "owner"]);

function Heading({ eyebrow, title, description, children }) {
  return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{children}</div>;
}

function Dashboard() {
  return <>
    <Heading eyebrow="YOUR ALLIANCE HQ" title={<>Welcome to <span>Nightfall.</span></>} description="Your alliance, all in one place. Here’s the latest at a glance."><span className="tag">✦ &nbsp; SYNTHETIC PREVIEW</span></Heading>
    <div className="stats">
      <div className="card stat"><span className="stat-label">Upcoming events</span><span className="stat-icon">▦</span><span className="stat-value">—</span><small>No confirmed events connected</small></div>
      <div className="card stat"><span className="stat-label">Latest results</span><span className="stat-icon">▤</span><span className="stat-value">03</span><small>Fictional examples</small></div>
      <div className="card stat"><span className="stat-label">Your participation</span><span className="stat-icon">✧</span><span className="stat-value">—</span><small>Roster linking not connected</small></div>
    </div>
    <div className="dashboard-grid">
      <section><div className="section-heading"><h2>Upcoming events</h2><Link href="/events" prefetch={false}>View events →</Link></div><div className="card empty"><div className="empty-symbol">▦</div><h3>No confirmed events yet</h3><p>When an event is confirmed, it will appear here. No schedule has been connected.</p></div></section>
      <section><div className="section-heading"><h2>Latest results</h2><Link href="/results" prefetch={false}>View all →</Link></div><div className="card panel">{sampleResults.map((row) => <div className="result-row" key={row.event}><span className="result-badge">✦</span><span className="result-name">{row.event}<small>{row.date} · Example</small></span><span className="result-score">{row.score}<small>{row.status}</small></span></div>)}</div></section>
    </div>
    <section className="wide-section"><div className="section-heading"><h2>Your participation</h2><span className="subtle">PERSONAL HISTORY</span></div><div className="card empty"><h3>Your history belongs here</h3><p>Personal history will be available after secure sign-in and roster linking are implemented.</p></div></section>
  </>;
}

function Auth({ signup, error }) {
  const configured = Boolean(authConfig());
  return <div className="card auth-card"><div className="eyebrow">NTFL · NIGHTFALL</div><h1>{signup ? "Join the alliance." : "Welcome back."}</h1><p>Sign in with Discord. New accounts can request access, which must be approved by an owner.</p>{error && <p role="alert">Sign-in or sign-out could not be completed. Please try again.</p>}<form action="/auth/start" method="post"><button className="button primary" disabled={!configured}>Continue with Discord</button></form>{!configured && <p>Discord sign-in is not configured for this deployment.</p>}<div className="trust-copy">{trustCopy}</div></div>;
}

function Events() {
  return <><Heading eyebrow="ALLIANCE CALENDAR" title="Events" description="Confirmed alliance events will appear here, with game-server and local times." /><div className="card empty"><div className="empty-symbol">▦</div><h3>No confirmed events connected</h3><p>There is no event schedule in this preview. Event times will not be guessed.</p></div><section className="wide-section"><div className="section-heading"><h2>Event categories</h2></div><div className="card panel">{eventTypes.map((event) => <div className="result-row" key={event}><span className="result-name">{event}</span><span className="subtle">Not connected</span></div>)}</div></section></>;
}

function Results() {
  return <><Heading eyebrow="ALLIANCE PERFORMANCE" title="Results" description="Explore fictional example results by event and game-server date." /><ResultTable /><p style={{ marginTop: 18, fontSize: 12 }}>Examples only. These rows are not verified results and are not linked to any member or Sheet.</p></>;
}

function Tools() {
  return <><Heading eyebrow="THE NIGHTFALL TOOLKIT" title="Tools & resources" description="A few useful places to plan your next move." /><div className="section-heading"><h2>Made by Atlantis</h2><span className="subtle">EXTERNAL LINKS ↗</span></div><p>These tools are created and maintained by Atlantis. Links open Atlantis directly; Nightfall does not send member data.</p><div className="tool-grid">{atlantisTools.map((tool) => <div className="card tool-card" key={tool.name}><div className="tool-type">{tool.category}</div><h3>{tool.name}</h3><p>{tool.description}</p><a href={tool.url} target="_blank" rel="noopener noreferrer">Open on Atlantis ↗</a></div>)}</div><p style={{ marginTop: 20, fontSize: 12 }}>No Atlantis data feed or embedded calculator is connected.</p></>;
}

function Staff({ owner }) {
  return <><Heading eyebrow={owner ? "OWNER AREA" : "LEADER AREA"} title={owner ? "Alliance settings" : "Leader workspace"} description="Staff features are not connected in this preview." /><div className="card notice-card"><h2>Not available yet</h2><p style={{ marginTop: 14 }}>{owner ? "Approvals, roster linking, role management, and integration settings will require an approved owner account and verified authenticator-app MFA." : "Roster, event setup, imports, draft review, sync status, and exports will require an approved leader or owner account and verified authenticator-app MFA."}</p><p>No staff data or actions are available from this page.</p></div></>;
}

export default async function SectionPage({ params, searchParams }) {
  const { section } = await params;
  if (memberSections.has(section)) {
    const access = await getAccess();
    if (access.state === "signed-out") redirect("/login");
    if (access.state === "unavailable") {
      return <div className="card notice-card"><h1>Access unavailable</h1><p role="alert">Your access could not be verified. Please try again later.</p></div>;
    }
    if (access.state !== "approved") redirect("/access");
  }
  switch (section) {
    case "dashboard": return <Dashboard />;
    case "login": return <Auth signup={false} error={(await searchParams).error} />;
    case "signup": return <Auth signup error={(await searchParams).error} />;
    case "events": return <Events />;
    case "results": return <Results />;
    case "tools": return <Tools />;
    case "leader": return <Staff owner={false} />;
    case "owner": return <Staff owner />;
    default: notFound();
  }
}
