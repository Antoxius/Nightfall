# NTFL – Nightfall Alliance HQ

## Status: synthetic preview only

This is the **first slice**, not a working private member portal. The pages are public and contain only fictional, hard-coded examples. Discord sign-in is disabled; there is no database, access control, MFA, Sheets connection, OCR, upload, export, or real member data. Do **not** enter real roster or participation data, invite members, or treat the preview as private. No live writes are enabled. No deployment or external settings have been changed.

The fallback purple palette is used because no scorecard was present in the repository. Supply an NTFL FINAL scorecard to refine the visual match.

### Try it locally

Install Node.js 20.9 or later, then:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. No environment variables or external accounts are needed for this slice. `npm run lint` checks the code and `npm run build` makes a production build. Use `npm start` after building.

## Static assets

Place website images in `public/images/` and icons in `public/icons/`. Reference them from the site with root-relative paths, without the `public` prefix (for example, `/images/alliance-banner.webp` or `/icons/discord.svg`). Prefer WebP or AVIF for photos and SVG for icons.

The shared background uses `public/images/NTFL-BG.jpg`, and the browser icon uses `public/icons/NTFL-favicon.ico`.

| Route | Current behavior |
| --- | --- |
| `/` | Public home |
| `/signup`, `/login` | Trust notice and disabled Discord button |
| `/dashboard` | Fictional examples and empty event/history states |
| `/events` | Event categories; no invented schedule |
| `/results` | Filter fictional examples by event and game date |
| `/tools` | Direct links to Atlantis tools |
| `/leader`, `/owner` | Public placeholders; no private data or actions |

Game dates in the examples are date-only strings, not timestamps. No Atlantis API, feed, or embedding has been approved or connected.

## Planned access and data

These are **design goals, not implemented permissions**. Every protected read and write must check current approval, role, and (for staff) verified MFA on the server and in Postgres RLS. A session alone must not grant access. Demotion or suspension must take effect on the next protected request. Avoid shared caches for private responses.

| Level | Intended access |
| --- | --- |
| Logged out | Public home and auth pages only |
| Pending | Own request status; no member or staff data |
| Member | Own detailed participation and published alliance summaries |
| Leader | Staff roster, event setup, imports, draft review, sync and approved export, with MFA |
| Owner | Leader access plus approvals, role management and integration settings, with MFA |

Planned tables include accounts/access requests (linked to Supabase Auth and a stable Discord ID), roster members and approved aliases (stable roster IDs), events (game dates separately from confirmed instants and server time zone), draft/review rows, published results and rule snapshots, audit entries, and durable sync jobs. Deny by default in RLS; account linking and roles are owner-controlled, never inferred from typed names or Discord roles. Do not copy email into the roster, Sheets, or analytics. No migrations are included yet: the model and policies must be implemented and tested together in the authentication phase, not applied as permissive placeholders.

The Sheet will remain the source of truth for roster and finalized participation; Supabase will own account/roster links, aliases, drafts, event metadata, audit records, and sync jobs. Published summaries must be explicitly approved. Raw screenshots remain on the device; notes, absence lists, and individual records remain staff-only unless explicitly published.

## Next phases and actions for the owner

1. **Identity and authorization.** Implement Supabase's [Next.js SSR flow](https://supabase.com/docs/guides/auth/server-side/nextjs), SQL migrations, deny-by-default RLS, approval and stable roster linking, and authenticator-app MFA for staff. Add server checks for every private read and mutation; validate writes with Zod and use ordinary user sessions, not a privileged database client. Do not store Discord access tokens or log OAuth codes, credentials, or sessions.
   - Create a dedicated Discord application named **NTFL – Nightfall** with the alliance icon, separate from bots. Configure the Discord provider in Supabase following [its Discord guide](https://supabase.com/docs/guides/auth/social-login/auth-discord); set Discord's redirect URI to `https://<project-ref>.supabase.co/auth/v1/callback`. Configure the Supabase site URL and exact allowed application callback URLs for local development and the eventual HTTPS staging/production origins. The application callback route must be implemented first and must reject open redirects.
   - Request only the basic profile and email required for sign-in. No bot installation, server access, messages, joining, or posting. Inspect the actual staging consent screen before inviting anyone. Publish the exact trusted website URL in Nightfall's Discord.
   - Test direct requests as logged-out, pending, member, leader, and owner users; test access to another member's data, staff calls without MFA, and immediate suspension/demotion using existing sessions. Neither the consent screen nor these tests can be verified in this preview.
2. **Tracker.** Create a separate read-only test copy and dedicated staging credentials. Enable the Google Sheets API, grant the app identity access only to that copy, and put the document ID and credentials in server-only host secrets. Never make the Sheet public. Inventory tabs and verify headers and formula ranges with the owner before mapping. Derived and unmapped tabs stay read-only; unmapped previews are staff-only. After mapping approval, test writes on a staging copy; first-release writes must be limited to approved Event Log entries, preserving headers, formulas, dates, validation and existing data. Add durable, serialized, idempotent jobs and reconciliation for ambiguous failures and manual edits before proposing live writes. Keep production credentials and configuration separate, with writes off by default. The current app has **no Sheets adapter or writes**.
3. **Import and results.** Add local Tesseract.js worker processing, cancellation, crop, manual/CSV entry, editable review, and explicit approval. Test overlapping pages, pinned personal ranks, accents, G/M units, partial evidence and mobile uploads. Never infer absence or exact scores from incomplete evidence. Store rule snapshots and audit changes; only a successfully synced approved result is final. Add accessible charts with table equivalents and approved PNG export. No automatic Discord posts.
4. **Launch review.** Complete all staging checks above, including the actual Discord consent screen and Sheet retry/reconciliation tests. Share the results with the owner and get explicit approval before inviting members or enabling live writes.

## Free hosting and setup

For the eventual deployment, create a Supabase Free project and a Vercel Hobby project; do not upgrade or enable paid add-ons. Review current [Supabase limits](https://supabase.com/pricing) and [Vercel Hobby limits](https://vercel.com/docs/plans/hobby), since quotas and inactivity rules can change. If a free Supabase project is paused for inactivity, open its project in the Supabase dashboard and use the restore/resume option if available; check the current dashboard and [pause/restore guidance](https://supabase.com/docs/guides/platform/going-into-prod) for retention deadlines. Keep separate backups and do not assume a paused project can be restored indefinitely.

When approved for staging, import the repository into Vercel, keep the Free/Hobby options, set the staging server secrets in the project settings, and deploy. Use the included `*.vercel.app` address; `ntfl-nightfall.vercel.app` is only a desired name and availability has not been checked. Add the exact HTTPS callback URLs to Discord and Supabase after the real callback is implemented. Keep preview deployments on synthetic data. Production setup and live writes require a separate owner review and approval.

`.env.example` lists placeholder names for the future integration only; none are read by this slice. Never commit real values or put Sheet credentials or IDs in client-side environment variables.
