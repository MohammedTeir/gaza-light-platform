# Gaza Light — Platform

Bilingual (`ar` RTL / `en` LTR) humanitarian platform for **Gaza Light**, a Wyoming public benefit
nonprofit corporation (filed Nov 19, 2026 · Wyoming ID `2026-002138182`).

> **Legal state encoded in this codebase:** donations are **not open**. The EIN letter is pending,
> the 501(c)(3) application (Form 1023) is in preparation, and no bank account exists yet. The
> platform refuses every donation path until all of these are recorded **and** two separate
> switches are turned on (see [Donation gate](#donation-gate)).

Design system: [`DESIGN.md`](./DESIGN.md) · Organizational facts: [`src/lib/org.ts`](./src/lib/org.ts)

---

## 1. Architecture

```
Browser ──► Cloudflare Pages (edge CDN: static assets, fonts)
              │
              ├─ middleware.ts ......... locale routing, CSP nonce, security headers
              ├─ /[locale]/* (RSC) ..... Next.js App Router pages, edge runtime ─┐
              └─ /api/* ............... Hono app (Pages Functions / Workers) ──┤
                                                                               ▼
                                             services/* (shared domain layer)
                                     ┌──────────────┼──────────────────┐
                              KV (L1 cache)   Upstash Redis (L2)    D1 via Drizzle
                              public reads    rate limits,          source of truth
                              explicit        sessions, nonces      (+ append-only,
                              invalidation                           hash-chained audit)
```

- **Why Hono lives in `src/app/api/[[...route]]/route.ts`:** `@cloudflare/next-on-pages` emits a
  `_worker.js`, and Pages ignores a separate `/functions` directory once that file exists. Mounting Hono
  as an edge route compiles it into the same Pages Functions worker, and `getRequestContext()`
  provides the D1/KV bindings and secrets.
- Server components call the **same services** as the API directly, with no HTTP hop. The cache and
  fallback rules are therefore identical.
- **Versions:** `next-on-pages@1.13.16` declares `next <= 15.5.2`. We pin **Next 15.5.29** (a patched
  15.5.x) through an npm `overrides` entry, because 15.5.2 predates the December 2025 React Server
  Components security fixes. The adapter build was verified with this version. Cloudflare has
  deprecated `next-on-pages` in favor of OpenNext on Workers, so plan that migration (see §6).

### Folder structure

```
src/
  app/
    [locale]/            pages: home, pillars, projects, updates, reports, verification,
                         donate (+thank-you), contact, privacy, waitlist/unsubscribe, admin
    api/[[...route]]/    Hono mount (edge)
    globals.css          design tokens (logical properties only)
  components/            Blocks, Icons, SiteHeader, Reveal, WaitlistForm, DonationFlow, admin/AdminApp
  i18n/                  config, dictionaries/{en,ar}.ts (ar is type-checked against en)
  lib/                   org.ts (ground truth), data.ts (RSC loaders + safe fallbacks), format.ts
  middleware.ts
  server/
    api/                 Hono app, routes/{public,waitlist,donations,webhooks,admin}
    cache/               kv.ts (L1), redis.ts (L2 + in-memory dev fallback)
    db/                  schema.ts (Drizzle), client.ts
    security/            password (PBKDF2), hash, rbac, ratelimit, pii
    services/            status (gate), content, waitlist, donations, auth, audit, stripe,
                         crypto/{registry,validate,verify}
    validation.ts        Zod schemas for every input
migrations/              0000_init (generated), 0001 audit triggers + verified seed
scripts/create-admin.mjs bootstrap the first admin (no default credentials)
tests/                   Vitest + Miniflare (real local D1/KV)
```

### Data model (D1)

| Table | Purpose |
|---|---|
| `organization_status` | Singleton holding the legal milestones (EIN, 501(c)(3), bank) and the board's donation toggle |
| `pillars` | The six pillars, bilingual; `is_flagship` marks Orphan Sponsorship |
| `projects`, `project_milestones` | Verified projects with funding goal/allocated/spent (cents), objectives, milestones |
| `field_updates` | Dispatches and distribution reports: aggregate counts, governorate-level region only, PII flags |
| `financial_reports` | Received / program / admin / fundraising (must sum) |
| `donation_intents` | Fiat and crypto intents; only Stripe session ids are stored, never card data |
| `crypto_networks` | Admin config per network (enabled, receiving address, confirmations) |
| `crypto_transactions` | `txHash`, network, asset, amount, designation, verification status; unique on (network, hash) |
| `waitlist_subscribers` | Email plus a peppered hash for dedupe, versioned consent, hashed unsubscribe token |
| `admin_users` | RBAC roles: `super_admin`, `editor`, `finance`, `viewer` |
| `audit_log` | Append-only (SQL triggers) and SHA-256 hash-chained; `prev_hash` is UNIQUE so the chain cannot fork |

---

## 2. Donation gate

Donations open **only** when all five conditions hold. This is enforced server-side, and the live D1
row is re-read before any money-moving request, so a stale cache can never open the gate:

1. `DONATIONS_ENABLED="true"` in the deployment (the legal ceiling, set in `wrangler.toml` / Pages env)
2. A `super_admin` toggles donations on in the portal, typing a confirmation phrase
3. EIN recorded as issued (date + number)
4. 501(c)(3) recorded as **approved**, with the IRS determination letter date
5. Bank account recorded as open (refused unless the EIN is issued, matching the packet's order)

If any prerequisite later regresses, donations **close automatically** and the event is audited. While
the gate is closed, the site shows the exact compliance copy from `DESIGN.md §11`, the legal timeline,
a scam warning, and the "Notify me when donations open" waitlist. No payment UI, amounts or crypto
addresses render.

**When the legal milestones are met:**
1. A super admin records them in **Portal → Legal status & giving**.
2. Finance configures multisig receiving addresses in **Portal → Crypto**. Each address is validated
   against its network.
3. Set the Stripe secrets, then set `DONATIONS_ENABLED=true` and redeploy (the env var is the ceiling).
4. A super admin types the confirmation phrase and opens donations.
5. **Notify the waitlist** (Portal → Legal status & giving). This sends the single email subscribers consented
   to, in their language, with one-click unsubscribe. The server allows it only while the gate is open and
   sends to each person at most once, in batches of 50. Before this step, verify the sending domain with
   the email provider (SPF + DKIM) and publish a DMARC record for gazalight.org. Set `RESEND_API_KEY` as a
   secret, plus `EMAIL_FROM` and `EMAIL_REPLY_TO` in `[vars]`.

---

## 3. Running locally

```bash
npm install
cp .dev.vars.example .dev.vars                 # set HASH_PEPPER; Upstash optional in dev
npm run db:migrate:local                       # wrangler d1 migrations apply --local
GL_ADMIN_PASSWORD='choose-a-long-passphrase' \
  npm run admin:create -- --email you@gazalight.org --name "Your Name" --role super_admin

# First sign-in at /en/admin walks you through two-step verification setup.

npm run dev                                    # next dev with D1/KV bindings via setupDevPlatform
# or, closest to production:
npm run preview                                # next-on-pages build + wrangler pages dev (:8788)

npm test                                       # 63 tests: unit + API integration on Miniflare D1/KV
npm run typecheck
```

Without Upstash credentials, local development uses an in-memory Redis stand-in. Production
**refuses to start** without Upstash, so rate limits and sessions can't silently weaken.

## 4. Deploying to Cloudflare Pages

```bash
wrangler d1 create gaza-light-db               # copy database_id into wrangler.toml
wrangler kv namespace create CACHE             # copy id into wrangler.toml
npm run db:migrate:remote                     # if a migration changes public content, bump CACHE_VERSION in src/server/cache/kv.ts
wrangler pages secret put HASH_PEPPER          # openssl rand -hex 32
wrangler pages secret put MFA_ENCRYPTION_KEY   # openssl rand -base64 32 (encrypts TOTP secrets)
#   ↑ required BEFORE the first admin signs in. Enforced: in production the admin portal and waitlist
#     return 503 INSECURE_CONFIG if HASH_PEPPER / MFA_ENCRYPTION_KEY are missing, malformed or any
#     example value from this repo. /api/health reports "secretsConfigured": true once both are real.
#   Changing MFA_ENCRYPTION_KEY later invalidates every enrolled authenticator.
wrangler pages secret put UPSTASH_REDIS_REST_URL
wrangler pages secret put UPSTASH_REDIS_REST_TOKEN
# bot challenge: set TURNSTILE_SITE_KEY in Pages env vars, then: wrangler pages secret put TURNSTILE_SECRET_KEY
# later, when giving opens: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, EVM_RPC_*, SOLANA_RPC_URL
npm run admin:create -- --email … --name "…" --role super_admin --remote
npm run deploy
```

After deploying, check `curl https://gazalight.org/api/health` shows `"secretsConfigured": true`.

In the Pages dashboard, set `ENVIRONMENT=production`, `SITE_URL=https://gazalight.org` and
`DONATIONS_ENABLED=false`. Point the Stripe webhook at `/api/webhooks/stripe`.

---

## 5. Security & privacy checklist

- [x] Strict Zod validation on every input (unknown keys rejected)
- [x] CSRF: `SameSite=Strict` session cookie plus an Origin/Host check on all unsafe methods
- [x] Nonce-based CSP, HSTS, `frame-ancestors 'none'`, nosniff, COOP, Permissions-Policy
- [x] **Mandatory two-step verification (TOTP, RFC 6238)** for every admin role: a password alone yields only an
      enrolment-only session; secrets are AES-256-GCM encrypted (`MFA_ENCRYPTION_KEY`); codes are single-use
      within their step (±1 step window); 5 attempts per challenge; 10 single-use hashed recovery codes;
      super-admin reset and break-glass `npm run admin:reset-mfa -- --email … [--remote]`; MFA enable/reset,
      deactivation and role changes revoke all of that user's sessions
- [x] Sessions: 256-bit opaque tokens; Redis stores only their SHA-256; revocable; role re-checked per request
- [x] Passwords: PBKDF2-SHA256 at 100k iterations (Workers maximum), constant-time compare, timing-equalized
      unknown users, 5-strike lockout, per-IP and per-email login rate limits (fail closed in production)
- [x] RBAC on every admin route; the UI only hides controls
- [x] Audit log: append-only via triggers, hash-chained, `prev_hash` unique, secrets redacted, verify endpoint
- [x] Email: one message only (the donations-open notice), server-enforced: gate must be open, at-most-once per
      subscriber via an atomic claim, fresh unsubscribe token per email, RFC 8058 one-click unsubscribe, no
      signup confirmations and no campaign tool
- [x] Waitlist: explicit versioned consent, non-enumerating responses, honeypot, Cloudflare Turnstile (enforced only when both the site key and
      secret are set, matching when the widget renders; tokens reset after every submit),
      rate limits, masked emails by default, audited reveal/export, CSV formula-injection guard, hard erasure
- [x] No raw IPs stored; only daily-rotating peppered hashes
- [x] Field data: PII scanner (emails, phones, coordinates, ID numbers incl. Arabic-Indic digits, named
      persons, street addresses) blocks publishing; governorate-level regions only; 72h publish delay
      enforced at read time; internal fields stripped from public responses
- [x] Crypto: network-specific address validation (Base58Check, bech32/bech32m, EIP-55), tx-hash format
      checks, asset/network matching, duplicate detection, on-chain verification (EVM receipts and
      ERC-20 logs, Bitcoin outputs, Solana balances), Tron and RPC-less networks go to finance review
- [x] Stripe: Checkout-hosted (no card data on our servers), webhook signature + 5-minute tolerance, idempotency keys
- [x] Secrets guard: production refuses admin/waitlist with missing, weak or example secrets (names only reported)
- [x] Unknown URLs: middleware serves a server-rendered localized 404 (HTTP 404) instead of Next's empty
      `notFound()` shell; unknown pillar/project slugs render the same page with `noindex`
- [x] Confidential records: Form SS-4 is never handled; the incorporator's personal email and phone from
      the filing are deliberately excluded

## 6. Next steps

- **Hosting adapter decision.** `next-on-pages` is deprecated and runs here with an override of its Next.js
  version cap. Cloudflare's supported path is OpenNext, which deploys to **Workers, not Pages**. Moving
  would change the locked "Pages + Pages Functions" stack, so it needs a board/owner decision.
- **Native-speaker review of all Arabic** (first pass and open board decisions: [docs/ARABIC_REVIEW.md](docs/ARABIC_REVIEW.md)). This covers the public copy, the admin portal, the donations-open
  email, and the Arabic confirmation phrase («أؤكد استيفاء المتطلبات القانونية»). Also confirm the
  rendering of the legal name («غزة لايت»).
- **Counsel review.** Covers the compliance copy, whether the waitlist counts as solicitation before the IRS
  letter, state charitable-solicitation registration (consider a sixth gate condition), and the wording
  of the donations-open email.
- **Live checks that need real accounts:** a real Resend send (only tested with a faked provider), Stripe,
  and the blockchain RPCs.
- `/jury` blind critique (juliobsz/skills) was not run; impeccable and axe were (DESIGN.md §12).
