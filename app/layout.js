import Link from "next/link";
import "./globals.css";

export const metadata = {
  title: "NTFL – Nightfall Alliance HQ",
  description: "A home for the Nightfall alliance.",
  icons: { icon: "/icons/NTFL-favicon.ico" },
};

const navigation = [
  ["/dashboard", "◈", "Overview"],
  ["/events", "▦", "Events"],
  ["/results", "▤", "Results"],
  ["/tools", "✧", "Tools"],
];

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <aside className="sidebar">
            <Link href="/" className="brand"><span className="brand-mark">N<span>✦</span></span><span>NTFL <small>NIGHTFALL</small></span></Link>
            <div className="side-label">ALLIANCE HQ</div>
            <nav aria-label="Main navigation">
              {navigation.map(([href, icon, label]) => <Link key={href} href={href}><span aria-hidden="true">{icon}</span>{label}</Link>)}
            </nav>
            <div className="side-label side-label-spaced">THE ALLIANCE</div>
            <nav aria-label="Alliance information">
              <Link href="/leader"><span aria-hidden="true">♢</span>Leader area</Link>
              <Link href="/owner"><span aria-hidden="true">♧</span>Owner area</Link>
            </nav>
            <div className="sidebar-bottom"><span className="mini-mark">N</span><span>Nightfall HQ<small>Preview build</small></span><span className="sidebar-more">···</span></div>
          </aside>
          <div className="main-shell">
            <header className="topbar"><Link href="/" className="mobile-brand">✦ NTFL <span>NIGHTFALL</span></Link><span className="topbar-title">ALLIANCE HEADQUARTERS <span>/</span> NIGHTFALL</span><div className="topbar-right"><span className="preview-pill"><span className="dot" /> PREVIEW MODE</span><Link href="/login">Sign in <span aria-hidden="true">↗</span></Link></div></header>
            <nav className="mobile-nav" aria-label="Mobile navigation">{navigation.map(([href, , label]) => <Link key={href} href={href}>{label}</Link>)}<Link href="/leader">Staff</Link></nav>
            <div className="preview-notice">Synthetic preview only · No real member data or sign-in is connected.</div>
            <main>{children}</main>
            <footer><span>NTFL <b>✦</b> NIGHTFALL</span><span>Built for the alliance, by the alliance.</span><span>PRIVATE ALLIANCE HQ</span></footer>
          </div>
        </div>
      </body>
    </html>
  );
}
