import Link from "next/link";

export default function Home() {
  return (
    <div className="landing">
      <div className="eyebrow"><span className="dot" /> DARK WAR: SURVIVAL · ALLIANCE HQ</div>
      <h1>Stronger together.<br /><span>After nightfall.</span></h1>
      <p className="landing-copy">A home for the people behind the scores. Keep up with your alliance, celebrate the wins, and get ready for what comes next.</p>
      <div className="actions">
        <Link className="button primary" href="/signup">Try Discord sign-in <span>↗</span></Link>
        <Link className="button secondary" href="/login">Member login <span>→</span></Link>
      </div>
      <div className="landing-note"><span>✦</span> One alliance. One team. <strong>NTFL – NIGHTFALL</strong></div>
      <div className="landing-grid">
        <div><span className="feature-icon">01</span><h3>Stay in the loop</h3><p>Events, results, and the details that matter to your team.</p></div>
        <div><span className="feature-icon">02</span><h3>See your progress</h3><p>A place for your participation history and alliance milestones.</p></div>
        <div><span className="feature-icon">03</span><h3>Find your tools</h3><p>Useful Dark War resources, collected in one place.</p></div>
      </div>
    </div>
  );
}
