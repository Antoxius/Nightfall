import Link from "next/link";
import { cookies } from "next/headers";
import { authClient, authConfig } from "@/lib/auth";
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

export default async function RootLayout({ children }) {
  const config = authConfig();
  let signedIn = false;
  let authError = false;
  if (config) {
    const store = await cookies();
    const supabase = authClient(config, { getAll: () => store.getAll() });
    const { data, error } = await supabase.auth.getUser();
    signedIn = Boolean(data.user);
    if (error && error.name !== "AuthSessionMissingError") {
      console.error("Could not verify the sign-in session.", error.code);
      authError = true;
    }
  }
  return (
    <html lang="en">
      <body>
        <div className="app-shell">
          <aside className="sidebar">
            <Link href="/" className="brand"><span className="brand-mark">N<span>✦</span></span><span>NTFL <small>NIGHTFALL</small></span></Link>
            <div className="side-label">ALLIANCE HQ</div>
            <nav aria-label="Main navigation">
              {navigation.map(([href, icon, label]) => <Link key={href} href={href} prefetch={false}><span aria-hidden="true">{icon}</span>{label}</Link>)}
            </nav>
            <div className="side-label side-label-spaced">THE ALLIANCE</div>
            <nav aria-label="Alliance information">
              <Link href="/leader" prefetch={false}><span aria-hidden="true">♢</span>Leader area</Link>
              <Link href="/owner" prefetch={false}><span aria-hidden="true">♧</span>Owner area</Link>
            </nav>
            <div className="sidebar-bottom"><span className="mini-mark">N</span><span>Nightfall HQ<small>Preview build</small></span><span className="sidebar-more">···</span></div>
          </aside>
          <div className="main-shell">
            <header className="topbar"><Link href="/" className="mobile-brand">✦ NTFL <span>NIGHTFALL</span></Link><span className="topbar-title">ALLIANCE HEADQUARTERS <span>/</span> NIGHTFALL</span><div className="topbar-right"><span className="preview-pill"><span className="dot" /> PREVIEW MODE</span>{authError ? <span>Sign-in unavailable</span> : signedIn ? <form action="/auth/signout" method="post"><button className="signout-button">Sign out</button></form> : <Link href="/login">Sign in <span aria-hidden="true">↗</span></Link>}</div></header>
            <nav className="mobile-nav" aria-label="Mobile navigation">{navigation.map(([href, , label]) => <Link key={href} href={href} prefetch={false}>{label}</Link>)}<Link href="/leader" prefetch={false}>Staff</Link></nav>
            <div className="preview-notice">Preview only · Member pages require approval and contain fictional data.</div>
            <main>{children}</main>
            <footer><span>NTFL <b>✦</b> NIGHTFALL</span><span>Built for the alliance, by the alliance.</span><span>PRIVATE ALLIANCE HQ</span></footer>
          </div>
        </div>
      </body>
    </html>
  );
}
