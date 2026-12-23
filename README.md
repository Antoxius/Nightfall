# NTFL – Nightfall Alliance HQ

## Status: synthetic preview only

This is a **synthetic preview**, not a working private member portal. The pages contain only fictional, hard-coded examples. Discord sign-in and owner-approved member-page access are live, but signing in alone does not grant access. There is no roster database, leader access, Sheets connection, OCR, upload, export, or real member data. Do **not** enter real roster or participation data or treat the preview as a private data system. No live Sheets writes are enabled.

The access-request SQL passed isolated PostgreSQL checks and staging Supabase tests with both simulated claims and real signed-in sessions. The production migration and deployment are complete; live sign-in, approval, suspension, and restored access were verified.

The fallback purple palette is used because no scorecard was present in the repository. Supply an NTFL FINAL scorecard to refine the visual match.

### Try it locally

Install Node.js 20.9 or later, then:

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Without environment variables the home page works, but sign-in and member pages remain unavailable. `npm run lint` checks the code and `npm run build` makes a production build. Use `npm start` after building.

### Security checks

The CodeQL workflow analyzes JavaScript on changes to `main`, pull requests to `main`, and weekly. The security-tests workflow checks production dependency advisories and runs application and disposable PostgreSQL authorization tests. These checks do not replace server-side authorization, database row-level security, or real-session staging tests. Update the pinned GitHub Actions regularly.

Before enabling the CodeQL workflow, check **Settings > Advanced Security > CodeQL analysis**. If GitHub's default CodeQL setup is enabled, keep it and remove the separate CodeQL workflow, or deliberately switch to advanced setup; do not run both. Workflows take effect after they are merged into the relevant branch and require GitHub Actions and code scanning to be available. Review results in GitHub's Security and Actions tabs.

### Discord sign-in configuration

Configure Discord as a provider in Supabase using its [Discord guide](https://supabase.com/docs/guides/auth/social-login/auth-discord). In Discord, add the Supabase provider callback (`https://<project-ref>.supabase.co/auth/v1/callback`) as a redirect. In Supabase URL Configuration, set the site URL to the deployment origin and allow that origin's `/auth/callback`; add `http://localhost:3000/auth/callback` if testing locally.

Set `NEXT_PUBLIC_SUPABASE_URL` to the Supabase project URL, `NEXT_PUBLIC_SUPABASE_ANON_KEY` to its **publishable or legacy anon key**, and `SITE_URL` to the exact site origin (for example `https://nightfall-lovat-eta.vercel.app`). Set these in Vercel's project environment variables and redeploy; for local development copy `.env.example` to `.env.local` and use `SITE_URL=http://localhost:3000`. Never use the secret/service-role key, Discord client secret, or database password in these variables or commit them. Store the Discord client secret only in Supabase's provider settings.

Test the actual Discord consent screen and sign-in/sign-out yourself before inviting anyone. Signing in creates an authentication account; it does not by itself grant access or link a roster entry. The callback keeps Discord provider tokens out of the stored session.

### Member approval rollout

`db/access-requests.sql` is the manually applied production migration, deliberately outside the automatically deployed migrations directory. `tests/access-requests-rls.sql` checks the grants and policies on disposable PostgreSQL using simulated Supabase roles and identity claims. `tests/supabase-access-rls.sql` performs rollback-only checks in a disposable Supabase project's SQL Editor using its roles and `auth.uid()`. `tests/staging-api-check.mjs` tests access through real authenticated staging sessions using two temporary, confirmed test users. A staging run also verified Discord sign-in, requesting access, approval, rejection, suspension and signed-out behavior. Repeat these checks in staging when the schema or authorization code changes, and never run the test script against production.

To repeat the isolated PostgreSQL check, start a Docker daemon and run the following from the repository root. Wait until `pg_isready` reports that the server accepts connections before continuing; use a container name that is not already in use.

```sh
docker run --rm --detach --network none --name nightfall-rls-test -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17
docker exec nightfall-rls-test pg_isready -U postgres
docker exec nightfall-rls-test createdb -U postgres nightfall_rls_test
docker cp db/access-requests.sql nightfall-rls-test:/tmp/nightfall-access-requests.sql
docker exec -i -e PGOPTIONS='-c nightfall.disposable_test=yes' nightfall-rls-test psql -U postgres -d nightfall_rls_test < tests/access-requests-rls.sql
docker stop nightfall-rls-test
```

A member signs in with Discord, submits the request on `/access`, and shares the displayed request ID with the owner. Until the owner dashboard is rolled out, the owner verifies the matching Auth user UUID and its Discord-linked identity through a trusted channel, then changes that exact `access_requests` row from `pending` to `approved` in the Supabase dashboard. Use `rejected` to reject or `suspended` to revoke access. Protect the Supabase dashboard with MFA and never share its credentials or a service-role key. The app checks the status on each protected server request; it cannot erase information already delivered to a browser.

### Owner dashboard rollout

The owner dashboard and `db/owner-approvals.sql` require a separate, tested rollout. Do not apply this migration to production or deploy the dashboard until staging checks pass. The migration allows exactly one trusted owner record. RLS permits that account to read requests and decide pending requests only when its approved Discord-only account has a current OAuth and authenticator-app MFA session and exactly one verified authenticator factor. Other accounts, suspended owners, and sessions without authenticator verification cannot perform owner actions, including through the Supabase API.

First apply `db/owner-approvals.sql` to the disposable staging project, then run `tests/supabase-owner-rls.sql` in its SQL Editor **before assigning an owner**. The test rolls back its synthetic users and requests. Verify the staging owner's Auth UUID and Discord identity privately, confirm the account is already approved and has no other linked identities, and assign it from the trusted SQL Editor:

```sql
insert into public.site_owner (user_id, discord_id)
select identity.user_id, identity.provider_id
from auth.identities as identity
join public.access_requests as request on request.user_id = identity.user_id
where identity.user_id = 'REPLACE_WITH_VERIFIED_OWNER_AUTH_UUID'::uuid
  and identity.provider = 'discord'
  and request.status = 'approved'
  and not exists (
    select 1 from auth.identities as other
    where other.user_id = identity.user_id and other.id <> identity.id
  );
```

Confirm exactly one row was inserted. Only the trusted Supabase dashboard or another privileged database administrator can change the owner record; ordinary users cannot assign or change it. Then open `/owner` with that Discord account and enroll a new authenticator-app factor. Keep the QR code, setup key, and verification codes private. Test enrollment, sign-out and a fresh MFA challenge, pending approvals and rejections, another account, missing MFA, suspension, and direct API attempts in staging before production. If the owner loses the authenticator, recover the account through the separately protected Supabase dashboard; do not disable MFA or grant a client a service-role key.

Once deployed and configured, `/owner` lists pending request IDs. Verify each ID with the member through a trusted channel, then approve or reject it. These decisions cannot be changed through the site; a trusted Supabase dashboard administrator can handle corrections and suspensions.

## Static assets

Place website images in `public/images/` and icons in `public/icons/`. Reference them from the site with root-relative paths, without the `public` prefix (for example, `/images/alliance-banner.webp` or `/icons/discord.svg`). Prefer WebP or AVIF for photos and SVG for icons.

The shared background uses `public/images/NTFL-BG.jpg`, and the browser icon uses `public/icons/NTFL-favicon.ico`.

| Route | Current behavior |
| --- | --- |
| `/` | Public home |
| `/signup`, `/login` | Discord sign-in when configured |
| `/access` | Request and approval status page when the access schema is configured |
| `/dashboard` | Fictional examples and empty event/history states; approved members only |
| `/events` | Event categories; no invented schedule |
| `/results` | Filter fictional examples by event and game date |
| `/tools` | Direct links to Atlantis tools |
| `/leader` | Placeholder only; no staff data or actions |
| `/owner` | Owner-only approval dashboard after the owner migration and MFA setup |

Game dates in the examples are date-only strings, not timestamps. No Atlantis API, feed, or embedding has been approved or connected.

## Planned access and data

These are **design goals for a private data system**. The member gate checks approval on the server. The owner dashboard requires its dedicated owner record and authenticator verification, but leader roles and private-data policies do not exist yet. Every protected read and write must check current approval, role, and (for staff) verified MFA on the server and in Postgres RLS. A session alone must not grant access. Demotion or suspension must take effect on the next protected request. Avoid shared caches for private responses.

| Level | Intended access |
| --- | --- |
| Logged out | Public home and auth pages only |
| Pending | Own request status; no member or staff data |
| Member | Own detailed participation and published alliance summaries |
| Leader | Staff roster, event setup, imports, draft review, sync and approved export, with MFA |
| Owner | Leader access plus approvals, role management and integration settings, with MFA |

Planned tables include accounts/access requests (linked to Supabase Auth and a stable Discord ID), roster members and approved aliases (stable roster IDs), events (game dates separately from confirmed instants and server time zone), draft/review rows, published results and rule snapshots, audit entries, and durable sync jobs. Deny by default in RLS; account linking and roles are owner-controlled, never inferred from typed names or Discord roles. Do not copy email into the roster, Sheets, or analytics. The access-request SQL was validated in staging and manually applied in production; future changes must be validated before use.

The Sheet will remain the source of truth for roster and finalized participation; Supabase will own account/roster links, aliases, drafts, event metadata, audit records, and sync jobs. Published summaries must be explicitly approved. Raw screenshots remain on the device; notes, absence lists, and individual records remain staff-only unless explicitly published.

## Next phases and actions for the owner

1. **Identity and authorization.** Extend the existing approval system with stable roster linking, deny-by-default RLS for private data, and leader roles with authenticator-app MFA. Add server checks for every private read and mutation; validate writes with Zod and use ordinary user sessions, not a privileged database client. Do not store Discord access tokens or log OAuth codes, credentials, or sessions.
   - Configure the Discord provider and exact callback URLs as described above. Keep the application separate from bots.
   - Request only the basic profile and email required for sign-in. No bot installation, server access, messages, joining, or posting. Inspect the actual staging consent screen before inviting anyone. Publish the exact trusted website URL in Nightfall's Discord.
   - Before adding private data or leader features, test direct requests as logged-out, pending, member, leader, and owner users; test access to another member's data, staff calls without MFA, and immediate suspension/demotion using existing sessions. Leader roles are not implemented in this preview.
2. **Tracker.** Create a separate read-only test copy and dedicated staging credentials. Enable the Google Sheets API, grant the app identity access only to that copy, and put the document ID and credentials in server-only host secrets. Never make the Sheet public. Inventory tabs and verify headers and formula ranges with the owner before mapping. Derived and unmapped tabs stay read-only; unmapped previews are staff-only. After mapping approval, test writes on a staging copy; first-release writes must be limited to approved Event Log entries, preserving headers, formulas, dates, validation and existing data. Add durable, serialized, idempotent jobs and reconciliation for ambiguous failures and manual edits before proposing live writes. Keep production credentials and configuration separate, with writes off by default. The current app has **no Sheets adapter or writes**.
3. **Import and results.** Add local Tesseract.js worker processing, cancellation, crop, manual/CSV entry, editable review, and explicit approval. Test overlapping pages, pinned personal ranks, accents, G/M units, partial evidence and mobile uploads. Never infer absence or exact scores from incomplete evidence. Store rule snapshots and audit changes; only a successfully synced approved result is final. Add accessible charts with table equivalents and approved PNG export. No automatic Discord posts.
4. **Launch review.** Complete all staging checks above, including the actual Discord consent screen and Sheet retry/reconciliation tests. Share the results with the owner and get explicit approval before inviting members or enabling live writes.

## Free hosting and setup

For deployment, use a Supabase Free project and a Vercel Hobby project; do not upgrade or enable paid add-ons. Review current [Supabase limits](https://supabase.com/pricing) and [Vercel Hobby limits](https://vercel.com/docs/plans/hobby), since quotas and inactivity rules can change. If a free Supabase project is paused for inactivity, open its project in the Supabase dashboard and use the restore/resume option if available; check the current dashboard and [pause/restore guidance](https://supabase.com/docs/guides/platform/going-into-prod) for retention deadlines. Keep separate backups and do not assume a paused project can be restored indefinitely.

For a Vercel deployment, configure the environment and callback URLs above. Keep preview deployments on synthetic data. Private member data and live writes require a separate owner review and approval.

`.env.example` also lists placeholders for the future Sheets integration. Never commit real values or put Sheet credentials or IDs in client-side environment variables.
