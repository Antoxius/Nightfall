"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function OwnerMfa({ factorId: existingFactorId, needsRecovery }) {
  const router = useRouter();
  const [factorId, setFactorId] = useState(existingFactorId || "");
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function enroll() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/owner/mfa/enroll", { method: "POST" });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || "Authenticator setup failed.");
      } else if (typeof result.qrCode !== "string" || !result.qrCode.startsWith("data:image/svg+xml;utf-8,") || !result.factorId || !result.secret) {
        setError("Authenticator setup returned an invalid response.");
      } else {
        setSetup(result);
        setFactorId(result.factorId);
      }
    } catch {
      setError("Authenticator setup could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  async function verify(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/owner/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factorId, code }),
      });
      const result = await response.json();
      if (!response.ok || !result.verified) {
        setError(result.error || "Authenticator verification failed.");
      } else {
        router.refresh();
      }
    } catch {
      setError("Authenticator verification could not be reached.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card notice-card owner-card">
      <div className="eyebrow">NIGHTFALL · OWNER</div>
      <h1>Authenticator verification</h1>
      <p>Owner access requires your Discord sign-in and an authenticator app. Never share your setup key or verification codes.</p>
      {needsRecovery && <p role="alert">The owner account must have exactly one verified authenticator-app factor. Use the protected Supabase dashboard for secure recovery.</p>}
      {!factorId && !needsRecovery && <button className="button primary" onClick={enroll} disabled={busy}>Set up authenticator</button>}
      {setup && <div className="owner-mfa-setup">
        <p>Scan this code in your authenticator app, or enter the setup key manually.</p>
        {/* The QR code is a temporary data URL returned by Supabase, not a remote image. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={setup.qrCode} alt="Authenticator setup QR code" width="220" height="220" />
        <p>Setup key: <code>{setup.secret}</code></p>
      </div>}
      {factorId && <form onSubmit={verify} className="owner-mfa-form">
        <label htmlFor="owner-code">Six-digit code</label>
        <input id="owner-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required value={code} onChange={(event) => setCode(event.target.value)} />
        <button className="button primary" disabled={busy}>Verify</button>
      </form>}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
