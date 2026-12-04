# Gaza Light — Platform

English-language humanitarian platform for **Gaza Light**, a Wyoming public benefit
nonprofit corporation (filed Nov 19, 2026 · Wyoming ID `2026-002138182`).

> **Legal state encoded in this codebase:** donations are **not open**. The EIN letter is pending,
> the 501(c)(3) application (Form 1023) is in preparation, and no bank account exists yet. The
> platform refuses every donation path until all of these are recorded **and** two separate
> switches are turned on (see [Donation gate](#donation-gate)).

Design system: [`DESIGN.md`](./DESIGN.md) · Organizational facts: [`src/lib/org.ts`](./src/lib/org.ts)

---

## 1. Architecture

```
Browser ──► one Cloudflare Worker (OpenNext)
              │
              ├─ static assets ........ JS, CSS, fonts (Workers Static Assets, edge CDN)
              ├─ middleware.ts ......... / → /en, retired /ar/* → /en/* (301), CSP nonce, security headers
              ├─ /[locale]/* (RSC) ..... Next.js App Router pages, server-rendered ─┐
              └─ /api/* ............... Hono app, same Worker ───────────────────┤
                                                                               ▼
                                             services/* (shared domain layer)
                                     ┌──────────────┼──────────────────┐
                              KV (L1 cache)   Upstash Redis (L2)    D1 via Drizzle
                              public reads    rate limits,          source of truth
                              explicit        sessions, nonces      (+ append-only,
                              invalidation                           hash-chained audit)
```

- **Hosting: Cloudflare Workers via OpenNext** (`@opennextjs/cloudflare`). Frontend and backend are one
  Worker: Workers Static Assets serves the files, and the same Worker renders pages and runs the API.
  This is Cloudflare's recommended setup for full-stack apps. It replaced Pages + `@cloudflare/next-on-pages`
  (deprecated) on 2026-12-02, at the owner's request.
- **Why Hono lives in `src/app/api/[[...route]]/route.ts`:** mounting it as a Next route puts it in the same
  Worker as the pages, and `getCloudflareContext()` provides the D1/KV bindings, secrets and `waitUntil`.
- Server components call the **same services** as the API directly, with no HTTP hop. The cache and
  fallback rules are therefore identical.
- **Versions:** Next **15.5.29** (patched for the December 2025 React Server Components fixes) with
  `@opennextjs/cloudflare` 1.20, which supports `>=15.5.29 <16` and `>=16.4.5`. No npm overrides are needed.
  Upgrading to Next 16 is a separate, later step.
- **Rendering:** every page is dynamic (`force-dynamic` in the locale layout): pages read live D1 data and a
  per-request CSP nonce, so nothing is prerendered and no incremental cache is configured.
- **Bundle:** about 1.15 MiB gzipped (`wrangler deploy --dry-run`), under the 3 MiB Workers Free limit.

### Folder structure

```
src/
  app/
    [locale]/            pages: home, pillars, projects, updates, reports, verification,
                         donate (+thank-you), contact, privacy, waitlist/unsubscribe, admin
    api/[[...route]]/    Hono mount (same Worker)
    globals.css          design tokens (logical properties only)
  components/            Blocks, Icons, SiteHeader, Reveal, WaitlistForm, DonationFlow, admin/AdminApp
  i18n/                  config, dictionaries/en.ts, admin/en.ts (UI strings)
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
public/brand/            logo files (SVG + PNG); see DESIGN.md §2 "Logo"
migrations/              0000_init (generated), 0001 audit triggers + verified seed, … 0006 drops the Arabic columns, 0007 social links, 0008 board and contact details
scripts/create-admin.mjs bootstrap the first admin (no default credentials)
scripts/create-admin.html the same without a terminal: hashes in the browser, prints one INSERT line
scripts/d1-setup-sql.mjs  one SQL file that sets up an empty D1 database (npm run db:setup-sql)
src/fonts/               self-hosted Newsreader and IBM Plex (SIL OFL 1.1)
tests/                   Vitest + Miniflare (real local D1/KV)
```

### Data model (D1)

| Table | Purpose |
|---|---|
| `organization_status` | Singleton holding the legal milestones (EIN, 501(c)(3), bank), the board's donation toggle, and the public contact details and social accounts (edited in the admin Status tab; changing these does not change the legal-status date) |
| `board_members` | The public board list (admin Board tab, super admins only; seeded from the vetting packet) |
| `pillars` | The six pillars; `is_flagship` marks Orphan Sponsorship |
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

1. `DONATIONS_ENABLED="true"` in the deployment (the legal ceiling, set in `wrangler.toml` `[vars]`)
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
cp .dev.vars.example .dev.vars                 # keeps ENVIRONMENT=development + localhost SITE_URL; Upstash optional in dev
npm run db:migrate:local                       # wrangler d1 migrations apply --local
GL_ADMIN_PASSWORD='choose-a-long-passphrase' \
  npm run admin:create -- --email you@gazalight.org --name "Your Name" --role super_admin

# First sign-in at /en/admin walks you through two-step verification setup.

npm run dev                                    # next dev with D1/KV bindings via initOpenNextCloudflareForDev
# or, closest to production (the real Worker in workerd):
npm run preview                                # opennextjs-cloudflare build + preview (:8787)

npm test                                       # 102 tests: unit + API integration on Miniflare D1/KV
npm run typecheck
```

Without Upstash credentials, local development uses an in-memory Redis stand-in. Production
**refuses to start** without Upstash, so rate limits and sessions can't silently weaken.

## 4. Deploying to Cloudflare Workers

### 4.1 Automatic deploys from GitHub (Workers Builds), the setup in use

The Worker **`gaza-light-platform`** is connected to this repository in the Cloudflare dashboard. Every push
to the connected branch builds and deploys by itself; nothing is run by hand.

| Dashboard setting (Worker → Settings → Build) | Value |
|---|---|
| Build command | `npm run build` (the default). It runs `opennextjs-cloudflare build`, which runs `next build` itself (`buildCommand` in `open-next.config.ts`, so there is no loop) and writes `.open-next/` |
| Deploy command | `npx wrangler deploy` (the default). Wrangler sees the OpenNext project and calls `opennextjs-cloudflare deploy` |
| Branch | the branch to publish (production: `main`) |

Things that must stay true for this to work:
- **Worker name** in `wrangler.toml` (`name = "gaza-light-platform"`) matches the Worker in the dashboard;
  otherwise Workers Builds overrides it and opens a pull request to rename it.
- **Fonts are self-hosted** (`src/fonts`, SIL OFL 1.1, via `next/font/local`), so the build never downloads
  from Google Fonts (that download failed on the build servers).
- **Resource IDs** in `wrangler.toml` are the real ones: D1 `gaza-light-db`, KV `CACHE`, R2 `gaza-light-media`
  (created in Eastern Europe, the closest region to uploads from the field). A missing resource fails the deploy.
- **Secrets** are set once in Worker → Settings → Variables and Secrets (type **Secret**): `HASH_PEPPER`,
  `MFA_ENCRYPTION_KEY`, `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. They survive every deploy.
  Plain settings stay in `wrangler.toml` `[vars]` (see below).
- **Database migrations are not run by the build.** Apply new ones yourself before or right after the
  deploy that needs them: `npm run db:migrate:remote` (back up first; check what a migration drops).

**First setup without a terminal** (how this deployment was set up):
1. Create the D1 database, the KV namespace and the R2 bucket in the dashboard; put the D1 and KV IDs in
   `wrangler.toml` and push.
2. Tables: `npm run db:setup-sql > setup.sql` makes one SQL file of all migrations, which also fills
   Wrangler's `d1_migrations` table, so later `db:migrate:remote` runs continue normally. Run it **once** on
   the empty database (D1 console, or Cloudflare's agent if the console refuses a long file).
3. Secrets: add the four above. Random values come from `openssl rand -hex 32` and `openssl rand -base64 32`,
   or in a browser console: `[...crypto.getRandomValues(new Uint8Array(32))].map(b=>b.toString(16).padStart(2,'0')).join('')`
   and `btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))`.
4. First admin: open `scripts/create-admin.html` in a browser (works offline). It hashes the password in the
   browser and prints one `INSERT INTO admin_users …` line holding only the hash; run that once on the
   database, then sign in at `/en/admin` and set up the authenticator app. Change the password later in the
   portal ("Change password").
5. Check `https://<worker>.workers.dev/api/health` shows `"secretsConfigured": true`, then attach the domain.

### 4.2 Deploying from a terminal (Wrangler)

```bash
wrangler d1 create gaza-light-db               # copy database_id into wrangler.toml
wrangler kv namespace create CACHE             # copy id into wrangler.toml
wrangler r2 bucket create gaza-light-media     # photos and video (R2 must be enabled on the account)
npm run db:migrate:remote                     # if a migration changes public content, bump CACHE_VERSION in src/server/cache/kv.ts
wrangler secret put HASH_PEPPER          # openssl rand -hex 32
wrangler secret put MFA_ENCRYPTION_KEY   # openssl rand -base64 32 (encrypts TOTP secrets)
#   ↑ required BEFORE the first admin signs in. Enforced: in production the admin portal and waitlist
#     return 503 INSECURE_CONFIG if HASH_PEPPER / MFA_ENCRYPTION_KEY are missing, malformed or any
#     example value from this repo. /api/health reports "secretsConfigured": true once both are real.
#   Changing MFA_ENCRYPTION_KEY later invalidates every enrolled authenticator.
wrangler secret put UPSTASH_REDIS_REST_URL
wrangler secret put UPSTASH_REDIS_REST_TOKEN
# bot challenge: set TURNSTILE_SITE_KEY in wrangler.toml [vars], then: wrangler secret put TURNSTILE_SECRET_KEY
# later, when giving opens: STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, EVM_RPC_*, SOLANA_RPC_URL
npm run admin:create -- --email … --name "…" --role super_admin --remote
npm run deploy
```

After deploying, check `curl https://gazalight.org/api/health` shows `"secretsConfigured": true`.

**Plain settings live in `wrangler.toml` `[vars]`, not the dashboard.** `wrangler deploy` uploads them and
replaces values edited in the dashboard. The committed values are production-safe
(`ENVIRONMENT=production`, `SITE_URL=https://gazalight.org`, `DONATIONS_ENABLED=false`). Local development
overrides them in `.dev.vars`. Secrets set with `wrangler secret put` are kept across deploys.

Attach the domain in the dashboard (**Workers & Pages → gaza-light-platform → Settings → Domains & Routes →
Custom domain: gazalight.org**). Point the Stripe webhook at `/api/webhooks/stripe`.

---

## 5. Photos and video

Editors attach photos and video to **projects** and **field updates** in the portal (edit a saved item →
"Photos and video").
- **Photos:** resized in the browser to at most 2000 px and saved as JPEG (plus a 640 px thumbnail), then
  sanitized again on the server. Up to 8 MB.
- **Video:** MP4 or MOV, up to 200 MB, uploaded in 8 MB parts (R2 multipart), sanitized on the server
  without re-encoding. A preview frame is captured in the browser after upload.
- **Display:** a project can have one cover photo, shown on its page and in the project list. Other files
  form a gallery. Video loads nothing until the visitor presses play.
- **Storage:** Cloudflare R2. Stream was considered, but R2 is cheaper, needs no extra service and works in
  local tests. Videos are served as uploaded, not transcoded, so ask field staff for 720p/1080p H.264 MP4.
  iPhone HEVC video may not play in some browsers.
- **Phone video:** tested with ffmpeg-made MP4/MOV files (including 25 MB and 142 MB multi-part uploads), not
  yet with files straight from phones. iPhone videos often carry timed-metadata tracks, which are refused for
  safety; then re-export the clip as a plain MP4 (an editor's export, or share it through a messaging app) and
  upload that.
- **Workers plan:** the Free plan allows 10 ms of CPU per request. Photo cleaning takes about 0.1 ms and
  video copying is piped natively, but server-rendered pages and video finalizing can exceed 10 ms. Plan on
  Workers Paid ($5/month) for production. R2's free tier covers 10 GB of storage.
- **Captions:** there are no caption tracks yet (axe lists `video-caption` for review). Describe each video
  in its alt text and caption.

## 6. Security & privacy checklist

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
- [x] Self-service password change ("Change password" in the portal header): current password plus a fresh
      authenticator code; a wrong current password counts towards the lockout; 5 tries per 15 minutes; signs out
      every other device; audited without the password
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
- [x] Media (photos/video): sanitized on the server, not only in the browser. JPEG uses an allowlist of
      segments: EXIF/GPS/XMP, ICC, IPTC, comments and anything after the image end (motion photos) are dropped.
      MP4/MOV metadata boxes (`udta`, `meta`, `uuid`) are blanked in place, so no sample offsets move, and
      leftover bytes in padding boxes (`free`, `skip`, `wide`) are zeroed. Files with timed-metadata, GPS or
      subtitle tracks, fragmented files and unknown top-level, `moov`, `trak` or `mdia` boxes are refused. An
      uploaded file is never replaced in place, and a new thumbnail or poster clears the privacy confirmation. A
      file is public only when an editor confirms the privacy checklist with alt text AND
      its parent is public, including the field-update delay; this is re-checked against D1 on every
      request. The bucket is private, and files are served with `sandbox` CSP, `nosniff` and byte ranges.
      Uploads, edits, confirmations, rejections and deletions are audited; deleting a project or update
      deletes its files.
- [x] Confidential records: Form SS-4 is never handled; the incorporator's personal email and phone from
      the filing are deliberately excluded

## 7. Next steps

- **First deploy checks on the real Worker:** `/api/health` shows `secretsConfigured: true`, pages
  render, `/ar/…` redirects to `/en/…`, an unknown URL returns 404, admin sign-in with 2FA works, and Turnstile works on the waitlist.
  Verified so far only in the local Worker preview (2026-12-02), using dev secrets and Cloudflare's Turnstile
  test keys. With the committed production `[vars]` and example secrets, the preview served public pages and
  returned 503 `INSECURE_CONFIG` for the waitlist and admin login, as intended. Real secrets and
  `secretsConfigured: true` can only be confirmed after deploying.
- **Workers Logs (observability) is off.** Turning it on stores request URLs and logs in Cloudflare. Decide
  this deliberately, because waitlist unsubscribe links carry a token in the URL.
- **Next 16 upgrade** (OpenNext supports `>=16.4.5`), as its own change with a full retest.
- **Counsel review.** Covers the compliance copy, whether the waitlist counts as solicitation before the IRS
  letter, state charitable-solicitation registration (consider a sixth gate condition), and the wording
  of the donations-open email.
- **Live checks that need real accounts:** a real Resend send (only tested with a faked provider), Stripe,
  and the blockchain RPCs.
- `/jury` blind critique (juliobsz/skills) was not run; impeccable and axe were (DESIGN.md §12).
