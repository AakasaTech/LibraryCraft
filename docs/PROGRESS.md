# LibraryCraft — Progress

Claude Code: read this file at the start of every session and update it at the end.

## Phases

- [x] Phase 1 — Foundation (scaffold, auth, workspaces, tenancy)
- [x] Phase 2 — Catalogue (ISBN lookup, shelves, books, browse)
- [x] Phase 3 — Scanning + PWA
- [x] Phase 4 — Lending (borrowers, loans, reminders cron)
- [x] Phase 5 — Billing (Stripe, plan limits, members)
- [x] Phase 6 — Launch (marketing site, hardening, Docker, CI, deploy)

## Current status

All six phases are built (Phase 6 not yet committed). Next: follow `docs/DEPLOY.md` to go live. lint, typecheck, 121 unit/integration tests and 21 Playwright tests pass; the Docker image builds, migrates a fresh database and serves `/api/health`. Billing has never run against a real Stripe account (see "Testing Stripe locally" below), and the CI workflow has never run on GitHub.

## Testing Stripe locally

Needs a Stripe account in **test mode** and the [Stripe CLI](https://docs.stripe.com/stripe-cli). Nothing here has been run yet.

1. In the Stripe dashboard (test mode) create three products (Pro, Family, Organisation), each with a monthly and a yearly recurring price. Put the price ids in `.env`: `STRIPE_PRICE_PRO_MONTHLY`, `STRIPE_PRICE_PRO_YEARLY`, `STRIPE_PRICE_FAMILY_*`, `STRIPE_PRICE_ORG_*`. A button stays disabled until its price is set.
2. Put your test secret key in `STRIPE_SECRET_KEY`. Turn on the Customer Portal in test mode (Settings → Billing → Customer portal) and allow plan changes and cancellation.
3. Forward webhooks to the dev server:

   ```powershell
   stripe listen --forward-to localhost:3000/api/webhooks/stripe
   ```

   Copy the `whsec_…` it prints into `STRIPE_WEBHOOK_SECRET` and restart `pnpm dev`.
4. Sign in, open `/<workspace>/billing` as the OWNER, pick Monthly or Yearly on a plan and pay with the test card `4242 4242 4242 4242` (any future date, any CVC). The page should flip to the new plan once the webhook arrives. A failing card: `4000 0000 0000 0341`.
5. Open **Manage billing** and cancel: the library should fall back to Free (cancelling at period end keeps the plan until then). Books and members are never deleted.
6. Replay an event to check idempotency: `stripe events resend evt_…`. The response says `duplicate` and nothing changes.
7. `stripe trigger customer.subscription.created` sends a subscription with no `workspaceId` metadata, so the handler logs "no workspace" and returns 200: that is expected. Real flows come from Checkout.

Unit tests cover the handler with fixtures (`tests/fixtures/stripe.ts`), and `e2e/billing.spec.ts` posts a correctly signed event to the running server. Neither talks to Stripe.

## Decisions log

| Date | Decision |
| --- | --- |
| 2026-11-26 | Name: LibraryCraft. Domain: librarycraft.aakasa.dev |
| 2026-11-26 | Multi-tenant SaaS modelled on BillCraft AI; Stripe billing |
| 2026-11-26 | Host on Vercel initially (Pro before charging); Neon Postgres in production; keep Dockerfile for a later VPS move |
| 2026-11-27 | Next.js 16.4 with `cacheComponents` and `partialPrefetching` off: nearly every route reads the session, so each would need a Suspense boundary for little gain. Dev indicator off because it covers the mobile bottom nav. |
| 2026-11-27 | Auth.js v5 (`next-auth@5.0.0-beta.32`) with database sessions. Google is enabled only when its env vars are set. Without `RESEND_API_KEY` in dev, magic links are printed to the server console. |
| 2026-11-27 | Prisma pinned to 7.10.1 (npm `latest` for `prisma` is an 8.0 RC). Prisma 7 setup: `prisma.config.ts`, `prisma-client` generator → `prisma/generated` (gitignored, built on postinstall), `@prisma/adapter-pg`. Package is `"type": "module"`. |
| 2026-11-27 | Schema staged: only the Phase 1 models are migrated. Later models live in `prisma/schema-later.prisma.txt`. Move them in per phase, restore the Workspace back-relation, and add each tenant model to `TENANT_MODELS` in `lib/db/tenant.ts`. |
| 2026-11-27 | Tenancy: `getTenantDb` is a Prisma `$extends` query extension that injects `workspaceId` into where/data. Callers must use scalar FKs (not relation `connect`). Global models throw through it. |
| 2026-11-27 | Tests use the separate `librarycraft_test` DB (`DATABASE_URL_TEST`), prepared with `migrate deploy` + seed. Not reset: tests use unique random data. E2E "mocks the provider" by inserting User + Session rows and setting the `authjs.session-token` cookie. |
| 2026-11-27 | Pro plan maxMembers set to 2 (spec only says Family has 6); Free includes the `coverScan` feature since it gets 10 scans/month. Revisit in Phase 5. |
| 2026-11-27 | CopyTag has `workspaceId` (rule 1). Edition has `authorsText` (lower-cased joined authors) for partial author search. |
| 2026-11-27 | Google Books' keyless quota is 0 (429), so the fallback runs only when `GOOGLE_BOOKS_API_KEY` is set. |
| 2026-11-27 | Shared-catalogue rule: a manual entry with an ISBN first tries the catalogues; a MANUAL Edition claims an ISBN only when both miss. Users edit their Copy, never an Edition. Seed demo books have no ISBN, so they never shadow real lookups. |
| 2026-11-27 | Parent IDs sent by clients (shelfId, roomId, bookcaseId) are always resolved through `getTenantDb` before use (`resolveShelfId` in lib/catalogue/copies.ts). A foreign ID becomes "not found". |
| 2026-11-27 | Covers are hot-linked with plain `<img>` (Open Library covers redirect across hosts). Reorder is ↑/↓ buttons, not drag. Deleting a room or bookcase is blocked while any of its shelves hold books. |
| 2026-11-27 | Prisma 7 `migrate dev` no longer runs `generate`: run `pnpm prisma generate` after every migration. |
| 2026-11-27 | E2E runs against `next build && next start` (cold dev routes timed out), with 3 workers, a 60 s test timeout and a 15 s expect timeout, because this Windows machine is slow under load. `AUTH_EMAIL_TO_CONSOLE=1` makes production-mode e2e log magic links instead of calling Resend. |
| 2026-11-27 | Edits on the confirmation card are per-copy overrides on `Copy` (`title`, `subtitle`, `authors`, `publisher`, `year`); only fields that differ from the Edition are stored, and `displayBook()` (lib/catalogue/display.ts) merges them. Search matches an override title by substring but an override author only by exact name (shortcut). |
| 2026-11-27 | Scanning: BarcodeDetector (EAN-13) when supported, else `@zxing/browser` 0.2.1 loaded on demand. The camera starts only on a tap. Repeat reads of a code are ignored until it has been out of view for 3 s. USB "keyboard wedge" scanners are detected by key timing (≤50 ms between keys, then Enter, valid ISBN) and never while a form field has focus. |
| 2026-11-27 | The last shelf saved to is kept in an httpOnly `lc-last-shelf-{slug}` cookie and pre-selected on /scan and /books/new. "Scan onto this shelf" moves the oldest copy not already there; books the library doesn't own go to the add card. |
| 2026-11-27 | PWA: `app/manifest.ts`, placeholder "LC" icons generated by `next/og` (`app/icon.tsx` → /icon/192, /icon/512; `app/apple-icon.tsx`), hand-written `public/sw.js` registered in production only. The SW caches only content-hashed `/_next/static`, icons and `/offline`; pages and server actions always go to the network, so no library data is cached on devices. No offline scan queue. |
| 2026-11-27 | Workspace slugs can't take top-level route names (`api`, `onboarding`, `sign-in`, `verify`, `offline`, `icon`, `apple-icon`); they get `-2`. |
| 2026-11-29 | One open loan per copy: an app check (friendly "on loan to X") plus the partial unique index `loan_one_open_per_copy` (hand-added SQL in the `lending` migration; `migrate diff` shows no drift). |
| 2026-11-29 | Due dates are calendar days stored as UTC midnight; a loan is overdue from the next UTC day (`lib/lending/overdue.ts`). Shortcut: no per-workspace timezone yet. Empty due date = no due date. |
| 2026-11-29 | The reminders cron reads overdue loans for all workspaces in one raw-Prisma query (`overdueDigests` in `lib/lending/reminders.ts`), the one deliberate cross-tenant read. Only `app/api/cron/reminders` calls it. The route fails closed without `CRON_SECRET`. Sends aren't idempotent (a Vercel retry can send two digests). |
| 2026-11-29 | Email: `resend` 6.41 + `@react-email/components` 1.0; `lib/email/resend.ts` renders HTML + text itself, and logs instead of sending without `RESEND_API_KEY` or with `AUTH_EMAIL_TO_CONSOLE=1`. |
| 2026-11-29 | Borrower messages are links the owner taps (`wa.me` when there's a phone number, else `mailto:`); nothing is sent to borrowers automatically. wa.me needs the international number, so the phone field asks for the country code. |
| 2026-11-29 | Scan-to-lend and scan-to-return live on `/loans` (mode toggle, same `Scanner`). Lend mode opens the first copy that's in at `?lend=1#lend`. Return with several copies out asks which one. Borrowers can't be deleted (it would cascade the loan history). |
| 2026-12-02 | Plan definitions live once in `lib/billing/plans.ts`; `prisma/seed.ts` imports them and a test checks the seeded rows match. Stripe price ids come from env (`STRIPE_PRICE_*`), not from the unused `Plan.stripePrice*` columns. |
| 2026-12-02 | Stripe: `stripe` 23.2.0 with the SDK's pinned API version. Since the Basil API version a subscription's period end is on its items, so `currentPeriodEnd` is read from `items.data[0]`. Checkout (subscription mode) carries the workspace id in `client_reference_id`, session metadata and `subscription_data.metadata`. Only OWNERs start Checkout or open the Portal; paid workspaces change plan in the Portal (no second subscription). |
| 2026-12-02 | Webhook (`lib/billing/webhook.ts`) is the only writer of `Subscription` and uses the raw Prisma client with an explicit workspaceId (no user session), like the reminders cron. One transaction: insert `StripeEvent` (`createMany skipDuplicates`, since a unique error would abort the Postgres transaction) → ignore if `event.created < Subscription.stripeEventAt` → upsert Subscription → set `Workspace.planId`. Any failure rolls back everything, so Stripe's retry reprocesses it. Checkout and invoice events re-fetch the subscription from Stripe instead of trusting the event body. |
| 2026-12-02 | Status → plan: active, trialing and past_due keep the paid plan (grace while Stripe retries); canceled, unpaid, incomplete_expired and paused go to Free; incomplete changes nothing. An unmapped price id is logged and never downgrades a paying workspace. Downgrading keeps all books and members; the limits only block adding more. A late "ended" event for an older subscription can't end the newer one. |
| 2026-12-02 | `assertWithinPlan` already read the plan live from the database (an upgrade applies at once); it gained a `coverScan` kind (this month's `UsageEvent` rows, UTC) and `recordCoverScan`. `requireFeature` / `workspaceHasFeature` gate by feature. Only `borrowerReminders` has UI today: the "Message borrower" link is now Pro and above (it was open to Free in Phase 4). `bulkScan`, `csv` and cover scanning aren't built yet, so nothing calls their gates. |
| 2026-12-02 | Members: ADMIN and above manage members; only an OWNER can grant ADMIN; the OWNER row can't be changed or removed; no ownership transfer. Invites store a SHA-256 of the token (the raw token is only in the email), expire after 7 days, and only work for the invited email address (case-insensitive). Accepting is a button (POST), not the link (GET), so mail scanners can't join anyone. The seat limit is checked when inviting and again when accepting; pending invites don't count toward it (shortcut). |
| 2026-12-02 | Sign-in accepts `?next=` (same-site paths only, `lib/auth/next-url.ts`) so an invite link survives signing in. `invite` is a reserved workspace slug. |
| 2026-12-02 | Viewers: the Scan tab is hidden, and `app/(app)/[workspace]/error.tsx` handles a viewer typing a page they can't use. Next.js hides server error messages in production, so the page can't tell "no permission" from other failures and says both. |
| 2026-12-02 | Rate limiting (`lib/rate-limit.ts`): a fixed-window counter in the global `RateLimit` table, one atomic upsert on the database clock, keys are SHA-256 hashes (no raw emails or IPs), fails open with a logged error. Limits: sign-in email 10 per 10 min per IP and 5 per hour per address (sign-in action and a wrapper around `POST /api/auth/signin/resend`, which returns 429); ISBN lookup 120 per min per user; invites 20 per hour per workspace. The daily cron deletes rows older than a day. The client IP is the first `x-forwarded-for` hop, which is only trustworthy behind Vercel or a proxy that sets it. |
| 2026-12-02 | `AUTH_URL` is required in production (not on Vercel, and not during `next build`). `trustHost` stays `true`: with it `false` Auth.js rejects every request, and next-auth already replaces the request URL with `AUTH_URL` when set, so a forged Host header can't change magic links. |
| 2026-12-02 | Marketing pages are in `app/(marketing)`; `/` shows the landing page to signed-out visitors and redirects signed-in ones to their library. `/pricing` is generated from `PLANS` and shows limits only (no prices; paid plans say "Pricing shown at checkout"). `/terms` and `/privacy` are marked drafts and need legal review. Slugs `pricing`, `terms`, `privacy` and the metadata file names are reserved. |
| 2026-12-02 | Security headers and CSP in `next.config.ts`. The CSP allows `'unsafe-inline'` scripts because a nonce policy would force every page dynamic; `img-src https:` (covers are hot-linked); `form-action` allows Stripe's checkout and billing hosts; no framing. Dev adds `'unsafe-eval'` and websockets. |
| 2026-12-02 | Sentry is server-side only (`instrumentation.ts`, `@sentry/nextjs` 11.22.0, no `withSentryConfig`, no browser SDK, no source maps), and does nothing without `SENTRY_DSN`. `lib/log.ts` writes one JSON line per event and sends errors to Sentry; it never logs emails or bodies. Dev-only magic-link and email logs still use `console`. |
| 2026-12-02 | `output: "standalone"`. The Docker image has `runner` (non-root, HEALTHCHECK on `/api/health`) and `migrate` targets; the build uses dummy env values. `next start` prints a warning under standalone but the e2e suite still runs on it. Migrations use `DATABASE_URL`, so give it the Neon direct URL when migrating. |

## Session notes

<!-- Newest first. One short entry per session: what was done, what's next, blockers. -->

### 2026-12-02 — Phase 5 committed, Phase 6 (Launch)

- **Phase 5:** committed as `40e95dd`.
- **Done:**
  - Marketing site: landing (hero, CSS-only scan demo, features, pricing teaser, FAQ), `/pricing`, `/terms`, `/privacy`, metadata, OG image, `sitemap.xml`, `robots.txt`.
  - Hardening: root, global and workspace error and not-found pages, rate limiting, security headers, Sentry, JSON logging (the 18 `console` calls moved), `/api/health`.
  - `Dockerfile` and `.dockerignore`; `.github/workflows/ci.yml` (check, e2e and docker jobs); `docs/DEPLOY.md`.
  - Audit items closed: `AUTH_URL`, and rate-limited magic-link and invite emails.
- **Tests:** unit for the limiter (limit, window reset, separate keys, atomic under 20 concurrent calls, hashed keys, fail-open, cleanup, sign-in IP and email limits, `clientIp`). E2E (`e2e/marketing.spec.ts`): landing at 375 px, pricing from `PLANS`, footer links, 404, security headers, health, sitemap and robots, 429 on a sign-in flood. The old "signed-out visitors are sent to sign-in" test now uses `/onboarding`, since `/` is the landing page.
- **Verified here:** the Docker image builds, `migrate` applies every migration to an empty database, and the container served `/api/health` (healthy), `/`, `/pricing`, `/sign-in` and the icons with the security headers.
- **Not verified:** the GitHub Actions workflow (I ran each of its commands locally, but it has not run on GitHub), Sentry receiving an event, Vercel, Neon, live Stripe, Resend and Google OAuth, and anything on a real phone.
- **Known flake:** under load a few e2e tests have timed out on `page.goto`; they pass on rerun.
- **Next:** work through `docs/DEPLOY.md`, then have the Terms and Privacy drafts reviewed.
- **Not done (not in the prompt):** a nonce-based CSP, browser-side error reporting, prices on `/pricing`, real legal text.

### 2026-12-02 — Phase 4 committed, Phase 5 (Billing)

- **Phase 4:** committed as `76e8753`.
- **Done:**
  - `billing` migration: Invite, UsageEvent, StripeEvent, `Subscription.stripeEventAt`. Invite and UsageEvent are tenant models.
  - `lib/billing/plans.ts` (single plan definition, price ids from env, status → plan), `stripe.ts`, `webhook.ts`, and `app/api/webhooks/stripe`.
  - `/[workspace]/billing`: plan, usage against limits, Checkout buttons per plan and interval (OWNER only), Manage billing (Portal).
  - Limits and features: the `coverScan` limit, `requireFeature`, and the "Message borrower" link now needs Pro.
  - Members in Settings: invite by email, pending invites with Revoke, role changes, remove. Accept page at `/invite/<token>`, sign-in `?next=`.
  - Audit item closed: viewers lose the Scan tab, and a workspace `error.tsx` exists.
- **Tests:** unit for the webhook (new, checkout, duplicate, out of order, cancel keeps data, payment failed, unmapped price, unknown workspace, rollback, signature on the route), limits (live plan, month window, downgrade), features, plan/seed match, role rules, the invite lifecycle (hash, email match, expiry, limit at accept, double submit), `safeNext`, and tenancy for Invite and UsageEvent. E2E: usage and upgrade buttons, invite → accept → member, wrong-email invite, signed and forged webhooks, viewer without Scan.
- **Not verified:** everything against a real Stripe account (Checkout, Portal, real signed webhooks, `current_period_end` on live data, the Portal's cancel flow), and real invite emails through Resend.
- **Next:** Phase 6 (Launch). Still open from the audit: `AUTH_URL` and no `trustHost` off Vercel; rate-limit magic-link and invite emails.
- **Not done (not in the prompt):** ownership transfer, a member leaving by themselves, prices on the billing page (Stripe shows them), counting pending invites toward seats, UI for bulk scan / CSV / cover scan.

### 2026-11-29 — Phase 3 committed, Phase 4 (Lending)

- **Phase 3:** applied audit fixes 1–3 and committed it as `8384f00`.
- **Done:**
  - `lending` migration (Borrower, Loan, partial unique index); both models added to `TENANT_MODELS`.
  - Borrowers list/add/edit and a detail page with loan history.
  - The book page shows either the open loan (borrower, due, Overdue, Returned, Message) or a Lend form (pick a borrower or add one inline; due date defaults to +14 days), plus the book's loan history.
  - `/loans`: scan or type to return or lend, an on-loan list sorted by due date with overdue loans in red, and the latest 50 returns. A return says which shelf the book goes back to.
  - "On loan" badges on /books (list and grid), gaps on the shelf page, an "on loan" count on the dashboard.
  - Daily owner digest at `app/api/cron/reminders` + `vercel.json` cron (07:00 UTC).
- **Tests:**
  - Unit: overdue edge cases, message links, one-open-loan (app check and DB index), lend with a new borrower, scan to return/lend, digest grouping, cron auth, email render, tenancy for Borrower and Loan.
  - E2E: lend to a new borrower → badges → overdue via time travel → Returned shows the shelf → lend again → return by typed ISBN → borrower history.
- **Not verified:** a real Resend send (no key here: the digest is only logged), the cron on Vercel, and WhatsApp opening on a phone.
- **Next:** Phase 5 (Billing).
- **Not done (not in the prompt):** deleting borrowers, an "on loan" filter and search by borrower on /books, automatic reminders to borrowers.

### 2026-11-27 — Phase 3 (Scanning + PWA)

- **Done:** `/scan` with camera scanning (BarcodeDetector → ZXing fallback, torch where supported, beep and vibrate, plain-English camera errors), USB wedge input and typed ISBN on the same screen. Lookup → editable confirmation card (shared with `/books/new`) → save, then the scanner stays open with a "Saved …" note. Last shelf pre-selected. "Scan onto this shelf" from a shelf page. Installable PWA (manifest, icons, app-shell service worker, `/offline`).
- **Tests:** unit tests for the repeat filter, wedge detection, display/overrides, shelf-scan outcomes (moved, already here, unknown, invalid) and tenancy (can't target another library's shelf or move its copy), plus reserved slugs. E2E: typed ISBN with an edited title and last-shelf pre-select, a simulated USB scan, shelf-mode move and unknown-book add, manifest/icons/sw.js/offline served.
- **Not verified:** real camera decoding (headless Chromium has no camera), installing on a real Android phone or iPhone, and the torch. Phones need HTTPS for the camera: use `next dev --experimental-https` or a tunnel to test.
- **Known flake:** the "requesting a magic link" e2e occasionally fails under heavy machine load (the sign-in POST never returns); it passes on rerun. Seen in Phase 2 too.
- **Audit fixes before commit (2026-11-29):** the service worker matches icons exactly (`/icon/…`, `/apple-icon`), so a slug like `icon-2` is never cached; out-of-order lookups no longer overwrite the latest scan's card; leaving `/scan` while the camera is starting now turns it off.
- **Open audit items (later):** `AUTH_URL` + no `trustHost` off Vercel; rate-limit magic-link emails (Phase 6); clearing an override field does nothing; SW cache never pruned; shelf-scan "moved from" message; drop hidden title field and `sw.js` reserved slug.
- **Next:** Phase 4 (Lending).

### 2026-11-27 — Phase 2 (Catalogue)
- `catalogue` migration: Edition, Copy, Room, Bookcase, Shelf, Tag, CopyTag; all tenant models added to `TENANT_MODELS`.
- `lib/isbn/isbn.ts` (normalize, validate, convert, parse) and `lib/isbn/lookup.ts` (DB → Open Library → Google → upsert; 5 s timeouts; failures count as a miss). A live lookup of 9780261103573 works.
- `assertWithinPlan` now covers `copy`; the limit message links to settings.
- Shelves page (tree, create/rename/↑↓/delete, move-books-then-delete) and a shelf page. Books: add by ISBN (confirmation card plus duplicate warning), manual entry, detail/edit/move/delete, browse (search, shelf and status filters, grid/list, 24 per page). The dashboard shows counts.
- Seed: a demo workspace at `/demo` (sign in as demo@librarycraft.local).
- Tests: ISBN, lookup (mocked fetch), copy limit, tenancy for every catalogue model plus the foreign-shelf check; e2e for add by ISBN → search → shelf, and move-books-then-delete.
- Next: Phase 3. The confirmation card becomes editable there, and the last-used shelf gets pre-selected.
- Not done: a tags UI (the models and tenancy are done), bulk move, stats.

### 2026-11-27 — Phase 1 (Foundation)
- Scaffolded Next 16 + TS strict + Tailwind 4 + ESLint 9 + Vitest 5 + Playwright 1.65 (pnpm).
- Prisma 7 config, `init` migration (User, Account, Session, VerificationToken, Workspace, WorkspaceMember, Plan, Subscription) and a seed of the four plans.
- `lib/env.ts` (zod), `lib/db/{client,tenant,workspaces}.ts`, `lib/auth/{config,guards}.ts`, `lib/billing/limits.ts` (`member` kind only for now).
- Pages: sign-in (Google + magic link), verify, onboarding (name → slug, Free plan, OWNER membership), `/[workspace]` shell with switcher and bottom nav, plus placeholder Books/Scan/Loans/Settings pages (Settings has sign out).
- Tests: tenancy isolation, guards, slugify/createWorkspace, plan member limit; e2e for the sign-in redirect, magic-link request, onboarding → dashboard at 375 px with 44 px nav targets, and a 404 on a foreign workspace.
- Next: Phase 2. Add `'copy'` to `assertWithinPlan`, add the demo workspace to the seed, and move the catalogue models in from `schema-later.prisma.txt`.
- Not done: Dockerfile/CI (Phase 6). No git commit made yet.
