# Deploying LibraryCraft

Target: Vercel (Pro) + Neon Postgres, at **https://librarycraft.aakasa.dev**. A Docker image is also kept working for a VPS (see the end).

Tick each box as you go. Do them in this order: the later steps need values from the earlier ones.

## 1. Neon (database)
- [ ] Create a Neon project and a `librarycraft` database (production branch).
- [ ] Copy two connection strings: the **pooled** one (host contains `-pooler`) and the **direct** one.
- [ ] Apply the migrations with the **direct** URL (the pooler doesn't suit migrations):
  ```powershell
  $env:DATABASE_URL = "<direct url>"; pnpm prisma migrate deploy; pnpm prisma db seed
  ```
  The seed writes the four plans (and a demo workspace: delete it in production, or skip the seed and insert the plans only).
- [ ] After every release that changes `prisma/schema.prisma`, run `migrate deploy` **before** the new code goes live.

## 2. Vercel
- [ ] Create the project from the GitHub repo. Upgrade the team to **Pro**: Hobby forbids commercial use and limits cron to once a day.
- [ ] Framework: Next.js. Package manager is picked up from `packageManager` in `package.json`.
- [ ] Add the domain `librarycraft.aakasa.dev` and create the DNS record Vercel shows (CNAME on `aakasa.dev`'s DNS).
- [ ] Set the environment variables below (Production scope).
- [ ] **Cron:** `vercel.json` already schedules `/api/cron/reminders` daily at 07:00 UTC. Vercel sends `Authorization: Bearer $CRON_SECRET`, so `CRON_SECRET` must be set. The same job also deletes expired rate-limit rows.

### Environment variables
| Variable | Production value |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | `https://librarycraft.aakasa.dev` |
| `AUTH_URL` | `https://librarycraft.aakasa.dev` (**required**: sign-in links are built from it, not from the Host header) |
| `DATABASE_URL` | Neon **pooled** URL |
| `AUTH_SECRET` | `openssl rand -base64 32` |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET` | from step 5 |
| `RESEND_API_KEY`, `EMAIL_FROM` | from step 4 |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY` | from step 3 (live keys) |
| `STRIPE_PRICE_PRO_MONTHLY` / `_YEARLY`, `STRIPE_PRICE_FAMILY_MONTHLY` / `_YEARLY`, `STRIPE_PRICE_ORG_MONTHLY` / `_YEARLY` | live price ids; a plan with no price id simply has no upgrade button |
| `CRON_SECRET` | `openssl rand -hex 32` |
| `SENTRY_DSN` | from your Sentry project (optional: errors are only reported when set) |
| `GOOGLE_BOOKS_API_KEY` | optional, raises Google Books rate limits |

Never set `AUTH_EMAIL_TO_CONSOLE` in production.

## 3. Stripe (live mode)
- [ ] Activate the account (business details, bank account).
- [ ] Create the products and recurring prices for Pro, Family and Organisation (monthly and yearly). Copy the price ids into the variables above.
- [ ] Add a webhook endpoint: `https://librarycraft.aakasa.dev/api/webhooks/stripe`, with these events:
  `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.payment_failed`.
  Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.
- [ ] Customer Portal (Settings → Billing → Customer portal): enable cancel, plan switching between the three products, and payment-method update. Set the return URL to the app.
- [ ] Redeploy after the variables change.

## 4. Resend (email)
- [ ] Add the domain `aakasa.dev` (or a subdomain) in Resend and add the SPF and DKIM DNS records it shows. Wait for "Verified".
- [ ] Create an API key. `EMAIL_FROM` must use the verified domain, e.g. `LibraryCraft <hello@librarycraft.aakasa.dev>`.

## 5. Google OAuth
- [ ] In Google Cloud Console → OAuth consent screen: publish the app (otherwise only test users can sign in).
- [ ] Credentials → OAuth client (Web). Authorised JavaScript origin: `https://librarycraft.aakasa.dev`. Authorised redirect URI:
  `https://librarycraft.aakasa.dev/api/auth/callback/google`
- [ ] Put the client id and secret in `AUTH_GOOGLE_ID` and `AUTH_GOOGLE_SECRET`.

## 6. Before the public launch
- [ ] Have a lawyer review `/terms` and `/privacy` (they are marked as drafts) and remove the draft notices.
- [ ] Set up an uptime monitor on `https://librarycraft.aakasa.dev/api/health` (200 means the app and database are up).
- [ ] Sentry: trigger a test error and confirm it arrives.
- [ ] GitHub: require the **CI** workflow to pass before merging to `main`.

## 7. Smoke test after each deploy
- [ ] `/` and `/pricing` load; `curl -I` shows the security headers (CSP, HSTS, X-Frame-Options).
- [ ] Sign in with an email link and with Google.
- [ ] Create a library, add a book by ISBN, scan on a phone (camera permission prompt appears).
- [ ] Upgrade with a real card in live mode (then refund and cancel), and confirm the plan changes after the webhook.
- [ ] Trigger the cron once: `curl -H "Authorization: Bearer $CRON_SECRET" https://librarycraft.aakasa.dev/api/cron/reminders`.

## Self-hosting with Docker (VPS)
```powershell
docker build -t librarycraft .
docker build --target migrate -t librarycraft-migrate .
docker run --rm -e DATABASE_URL=<url> librarycraft-migrate
docker run -d -p 3000:3000 --env-file .env.production librarycraft
```
- Put a reverse proxy with HTTPS (Caddy, nginx) in front. **It must set `X-Forwarded-For`**: rate limiting uses the first address in that header, so without it every visitor shares one limit. Make sure clients cannot supply their own value past the proxy.
- Run the cron yourself (system cron or a timer), calling `/api/cron/reminders` once a day with the `Authorization: Bearer` header.
- The container has a `HEALTHCHECK` on `/api/health`.

## Known limits
- The Content-Security-Policy allows inline scripts (`'unsafe-inline'`), because a nonce-based policy would make every page render dynamically. Tightening it is future work.
- Error tracking is server-side only; browser errors are shown by the error pages but not reported.
