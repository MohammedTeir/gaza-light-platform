# Gaza Light — DESIGN.md

> How Gaza Light should look, read and feel. Structure follows the
> Stitch-style DESIGN.md format used by `VoltAgent/awesome-design-md`
> (9 sections). Guardrails in §7 adopt the floor rules of `Nutlope/hallmark`,
> the banned-pattern list of `pbakaus/impeccable`, and the "no invented
> facts" principle of `juliobsz/skills` (/awwwards, /jury).

---

## 1. Visual Theme & Atmosphere

**Concept: "First light."** The organization's name and its vision —
*Hope • Relief • Restoration* — describe a sequence, not a slogan: night,
then the first light on the horizon, then day. The interface carries that
idea with restraint:

- A calm **limestone** page (the pale stone of Gaza's old buildings) carries
  most content. It reads as paper: honest, printable, quiet.
- A single **horizon line** of warm dawn light is the signature element. It
  appears once in the hero and as a hairline under section headings, never
  as a full-bleed gradient.
- Deep **night-olive ink** is used for text and for the few dark bands
  (hero, footer), so the page "opens" from night into day as you scroll.

**Tone:** dignified, plain-spoken, warm, exact. We are a new organization
that tells the truth about where it stands. The design must never look like
it is raising money before it is allowed to.

**What we never show:** photographs of suffering, children's faces, ruins
as aesthetic, or stock imagery. There are no field photos yet, and we will
not fake any. Typography, structure and a few custom line icons carry the
page.

## 2. Color Palette & Roles

Taken from the Gaza Light logo (2026-12-03): navy lighthouse, teal sea and leaves, gold light.
The logo's own teal and gold are too light for text on a light page, so text uses darker
variants of the same hues. Contrast measured against `--paper`.

| Token | Hex | Role | Contrast notes |
|---|---|---|---|
| `--ink` | `#0B1C2D` | Logo navy: primary text, dark bands | 16.0:1 on `--paper` |
| `--ink-soft` | `#3A4B5C` | Secondary text | 8.3:1 |
| `--paper` | `#F8F6F1` | Page background (warm off-white, softens the cool navy and teal) | — |
| `--paper-raised` | `#FDFCF9` | Raised surfaces, inputs | — |
| `--sand` | `#ECE7DC` | Quiet panels, table stripes | — |
| `--line` | `#D8D1C3` | Hairlines, borders | Decorative only |
| `--teal` | `#0E6B5F` | Primary actions, focus ring | 5.9:1 on `--paper`; white text 6.4:1 |
| `--teal-deep` | `#0A5249` | Primary hover | — |
| `--teal-brand` | `#138677` | Logo teal: icons and graphics | 4.1:1, **graphics only** on paper |
| `--teal-light` | `#4FC9A8` | Logo teal on navy (reversed logo, icons) | 9.4:1 on `--ink` |
| `--dawn` | `#FBBD16` | Logo gold: horizon line, accents | **Decorative only on paper** (1.6:1); 10.2:1 on `--ink` |
| `--dawn-text` | `#8A5C00` | Gold as text on light grounds | 5.4:1 (4.7:1 on `--sand`) |
| `--sea` | `#0F6E62` | Links | 5.7:1 (5.0:1 on `--sand`) |
| `--clay` | `#9A3A22` | Warnings, irreversible actions | 6.5:1 |
| `--on-ink` | `#EEF2F6` | Text on `--ink` | 15.3:1 |
| `--on-ink-soft` | `#B4C2CF` | Secondary text on `--ink` | 9.5:1 |

Icons use `--icon-ink`, `--icon-accent` and `--icon-gold`; `.on-ink` switches them to
`--on-ink`, `--teal-light` and `--dawn`.

Rules: one gold accent per viewport. Status chips use text + shape, not
color alone. No national-flag palettes: the organization is humanitarian and
non-partisan (Articles of Incorporation, Art. VII).

### Logo

Source: the owner's brand PNG set (lighthouse emblem, wordmark, seven icons), traced to SVG
on 2026-12-03 (98.9% shape overlap with the source) and snapped to the three brand colours.
Files live in `public/brand/`:

| File | Use |
|---|---|
| `logo-horizontal.svg` / `-reverse.svg` | Site header (light) / footer and dark grounds |
| `logo-stacked.svg` / `-reverse.svg` | Narrow or centred placements (admin sign-in) |
| `emblem.svg` / `-reverse.svg` | The lighthouse alone (share image) |
| `avatar.svg`, `avatar-1024.png` | Social profile picture (navy circle) |
| `*-1600.png`, `emblem-1024.png` | Transparent PNGs for documents and partners |
| `/favicon.svg`, `/favicon.ico`, `/apple-touch-icon.png`, `/icon-192.png`, `/icon-512.png` | Browser and phone icons |

The full emblem does not read below about 40 px, so the browser-tab icon is a simplified
drawing of it (lighthouse, gold arc, one wave) that stays legible at 16 px. On dark grounds
always use a `-reverse` file: the navy lighthouse disappears on navy. Keep clear space of at
least the lantern's height around the logo, and never recolour, stretch or add effects.

## 3. Typography Rules

The site is English only (the Arabic edition was removed on 2026-12-03; old `/ar/…` links redirect to `/en/…`).

| Use | Face |
|---|---|
| Display / headings | **Newsreader** (editorial serif with optical sizes; replaced Fraunces, which impeccable flags as overused) |
| Body / UI | **IBM Plex Sans** |
| Figures, IDs, hashes | IBM Plex Mono |

- Scale (fluid, `clamp`): 14 · 16 · 18 · 22 · 28 · 36 · 48 · 64.
- Body 18px/1.65.
- Small labels may use +0.02em, but **no tracked-capital eyebrows above
  headings**.
- Legal identifiers (Wyoming ID, EIN, phone, tx hashes) use tabular mono
  figures, written exactly as in the legal documents.

## 4. Component Stylings

- **Buttons:** solid teal (primary), ink outline (secondary), text link
  (tertiary). 44px minimum hit area, 6px radius. No gradients, no glow.
- **Status notice ("Donations are not open yet"):** a full-width paper panel
  with a hairline border and a short 2px horizontal dawn rule above the
  heading (the horizon motif). It is informational, not alarming. Never red.
  No side bars: a bar down one edge of a rounded box is a listed AI tell.
- **Legal timeline:** vertical list with filled (done), ringed (in progress)
  and hollow (not started) markers. Each state has a text label as well.
- **Pillar index:** a numbered editorial list (01–06), not a card grid.
  The flagship gets its own wide feature block above the list.
- **Icons:** the brand set redrawn as two-tone strokes (`src/components/Icons.tsx`):
  hands holding a heart (orphan sponsorship), water drop, bowl, heart with a cross
  (medical), house, open book. The "hope" sprout marks pages still waiting for content
  (empty lists, the 404 page). On hover a pillar row's teal accents warm to gold.
- **Data tables (reports, transactions):** hairline rules, right-aligned
  figures, sticky header on scroll.
- **Forms:** labels above inputs, helper text below, errors in clay with an
  icon and text. Consent checkboxes are never pre-checked.
- **Crypto address block:** mono address, network name repeated in the
  label, copy button, explicit mismatch warning in a clay-ruled panel.
- **Photos and video:** real field media only, never stock or generated. A project
  has at most one cover photo: full width under the page header (6px radius, sand
  placeholder while loading, at most 34rem tall) and a 16rem 4:3 thumbnail beside the
  entry in lists. Other files sit in a gallery: an auto-fill grid of 17rem 4:3 tiles,
  with captions in ink-soft below. Video is letterboxed on ink with a poster frame and
  loads nothing until played. Width and height are always set (no layout shift). Alt
  text is required. The privacy rules (no recognisable faces of the
  people we serve, never children, no names, documents or locating landmarks) match
  the public privacy promise on the updates page.
- **Footer:** reversed logo with the legal status, then Contact (phone "answered around the
  clock", email, waitlist link while closed), Follow (social icons, only for accounts the board
  has saved in the admin Status tab; https links on the network's own host only), Explore and
  Transparency link lists, and a copyright line. The donate slot shows a gold "Donate" button
  only while the legal gate is open; until then it is a text link explaining why giving is
  closed. On phones the two link lists sit side by side.
- **"Support this project":** while donations are closed, the project page shows an
  info notice with a link to the waitlist, never a disabled button. When the gate
  opens, a primary button opens the donate page with that project preselected.

## 5. Layout Principles

- 12-column fluid grid, max content width 72rem; prose max 38rem.
- Logical properties (`margin-inline-start`, `padding-inline`,
  `inset-inline-end`, `text-align: start`) are kept as the house style.
- Text measure: 36rem for body text, 34rem for large intro text and 30rem for
  small text, which keeps lines at roughly 60–75 characters.
- Vertical rhythm on an 8px base; section spacing `clamp(4rem, 10vw, 8rem)`.
- Asymmetric hero: vision words set large at inline-start, the facts column
  (who we are, where we stand) at inline-end. No centered hero cliché.

## 6. Depth & Elevation

Flat, paper-like. Depth comes from tone (paper → sand → ink), not shadows.
A single soft shadow (`0 1px 2px rgb(28 38 32 / .08)`) is allowed on
floating UI (menus, toasts). No glassmorphism, no nested cards.

## 7. Do's and Don'ts

**Floor rules (never ship):**
- WCAG 2.2 AA contrast everywhere; visible 3px focus ring (`--olive` with a
  paper offset).
- `prefers-reduced-motion: reduce` disables every non-essential animation.
- No invented facts: no fake project counts, no "families helped", no
  testimonials, no partner logos, no awards. Empty states say "none yet"
  and explain why.
- No solicitation while the legal gate is closed: no "Donate" button styled
  as a call to action, no amount pickers, no crypto addresses.
- Layout must hold at 320px wide and at 200% zoom in both scripts.

**Banned patterns** (impeccable / hallmark / jury lists):
Inter for everything · purple-to-blue gradients · cards nested in cards ·
gray text on colored backgrounds · an icon tile above every heading · an
eyebrow above every heading · one colored word in a headline · three-card
feature grids · email sign-up appended to every page · a form that says
"thanks" without sending anything · glassmorphism · stock photos.

**Do:** state legal status plainly and early. Use full sentences. Name the
people responsible. Show the date of every claim.

## 8. Responsive Behavior

| Breakpoint | Behavior |
|---|---|
| < 640px | Single column; nav collapses to a disclosure menu; tables become stacked definition lists |
| 640–1024px | Two columns for facts/governance; pillar list stays single column |
| > 1024px | Asymmetric hero; sticky in-page nav on long pages |

Low-bandwidth first: no autoplaying video (the one explainer loads nothing until play), no 3D, fonts subset and `display: swap`,
JS only for the menu, forms and the admin. Core pages work with
JS disabled.

## 9. Agent Prompt Guide

When generating UI for Gaza Light:
1. Read `src/app/globals.css` tokens; never introduce raw hex values.
2. Use logical CSS properties.
3. Pull every legal or organizational fact from `src/lib/org.ts` or the
   `organization_status` row. Never type a fact from memory.
4. Copy lives in `src/i18n/dictionaries/en.ts` (admin: `src/i18n/admin/en.ts`).
5. While `donations.open === false`, no component may render payment UI.
6. Before merging visual work, run a critique pass (see §10).

---

## 10. Repository adoption (status 2026-12-03)

"Used" means the tool ran on this build or its output ships, with the evidence named here.

| Repo | Status | Evidence |
|---|---|---|
| `VoltAgent/awesome-design-md` | Used | This file follows its section structure (9 sections + agent guide). |
| `Nutlope/hallmark` | Used | `sloplint --render` on 7 pages after the rebrand: 0 FAIL, 0 WARN, 16 REFLEX (link wraps). Fixed: footer at 1024 px (four columns only from 75rem), "Projects by pillar" labels on small phones; wraps at 320 px dismissed. |
| `Leonxlnx/taste-skill` | Used (its checkers) | `copy-lint.mjs` on 8 pages: 0 FAIL, 0 WARN. `perf.mjs` home at 1440 and 390: no long tasks, CLS 0, LCP ~0.17 s (CPU); WARN font bytes 179 KB (Newsreader with optical sizing, kept), footer logo now lazy. Its build rules were not adopted where they conflict with ours: rule 9 bans register numbers and real phone formats (the verification page needs both), and stand-in photographs would break "never fabricate photos". |
| `pbakaus/impeccable` | Used | `impeccable detect` on 5 pages: only `cream-palette` (the warm #F8F6F1 ground, chosen with the owner; dismissed, not nudged under the threshold). |
| `juliobsz/skills` (`/jury`, `/awwwards` scripts) | Used | Five blind rounds with `shoot.mjs` and `audit.mjs` (§12). |
| `DavidHDev/react-bits` | Used | `SpotlightCard` vendored verbatim (`src/components/vendor/`, licence kept): a gold beam that follows the pointer or keyboard focus on the home flagship card. No dependencies, ~3 KB. |
| `cth9191/site-clone` | Used (analysis only) | `--analyze-only` teardown of givedirectly.org (the owner's choice of reference): `surfaceMap`, `motionProbe`, `tokensProbe` at 1440/768/390 and a sweep. A pure DOM page (no GPU surfaces, sliders only). Adopted, in our own design and words: a closing invitation band before the footer (home). Not adopted: big numbers, stories, map, a donation widget, press logos (none exist yet; no invented metrics). Probe files and screenshots stay local; nothing of theirs is copied. |
| `oil-oil/oil-motion` | Used, without its AI-video step | `motion_budget.py` (baked-video + frame-scrub, PASS) and `compile_scroll_video.py` (baked route) on frames rendered in Blender; its `createFrameAnimator` vendored verbatim (MIT) and driven by the home page's scroll. No paid service, no brand assets sent anywhere. |
| `cth9191/animate` | Used | A 40 s explainer, "The order we are following" (verification page), made through all of the skill's gates with the owner: intake, story check (F2, fixed stage), look check (a new `gazalight` style from the brand), storyboard (9 panels), build, export, `review.mjs`. Review: text, cuts, stage, silence before the payoff, payoff loudest, dead beats PASS; -14.7 LUFS, peak -1 dBFS; F2 morph-bridge and counter checks FAIL by design (one fixed stage) and are recorded in `design/animate/pieces/order/LOG.md`. Facts come from the primary documents; the skill's web search was skipped on purpose. Source in `design/animate/`. |
| `cth9191/blender-by-parts`, `blender-to-web`, `apekshik/anymachine` | Used | The logo's lighthouse built headless in Blender 5.3 (`bpy`) by the blender-by-parts method: a numbers file (`parts.json`, three versions recorded), one file per section, envelope checks all OK. The lens and beams are one moving part on one pivot, keyed per frame (anymachine's machine-part rule). blender-to-web: the owner chose its "film hero" route (playback of a fixed animation) over a live three.js model, so its GLB export steps were not needed. Source in `design/lighthouse/`. |
| `Nyxera0x/blueprint` | Not applicable now | It builds a house from a real plan or sketch; none exists, and a house would imply shelter projects that do not exist. Ready when the board has a real building plan to show. |


---

## 11. Exact compliance copy — donations closed (pending EIN / 501(c)(3))

Rendered from `src/i18n/dictionaries/en.ts` (`donate.closed.*`). Edit there.

> **Donations are not open yet.**
> Gaza Light is a newly formed public benefit nonprofit corporation in the
> State of Wyoming (filed November 19, 2026; Wyoming ID 2026-002138182).
> We do not accept donations of any kind until the IRS issues our 501(c)(3)
> determination letter, and nothing given to Gaza Light before then is
> tax-deductible. No one is authorized to solicit funds in Gaza Light's name
> before then.
>
> **The order we're following, on purpose:**
> 1. Incorporated in Wyoming. *Done, November 19, 2026.*
> 2. EIN (U.S. federal tax ID). *Applied for November 19, 2026. IRS letter pending.*
> 3. Bank account. *Opens as soon as the EIN is issued.*
> 4. 501(c)(3) application (full Form 1023). *In preparation. Gaza Light is not yet an IRS-approved tax-exempt organization.*
> 5. Programs begin once the legal and banking foundation is complete.
>
> If anyone asks you for money on Gaza Light's behalf today, please do not
> pay. Report it to contact@gazalight.org or +1 (307) 288-2389.

---

## 12. Design review record (2026-12-02)

> Historical record. Arabic items below refer to the Arabic edition, which was removed on 2026-12-03.

**Method:** axe-core (WCAG 2.0/2.1/2.2 A+AA, plus best practices) on every public page in both languages at
390 and 1366 px, and on every admin tab after sign-in. Horizontal-overflow checks at 320, 390, 768, 1024 and
1366 px in both languages, plus 200% zoom. `npx impeccable detect` on `src/` and on the live pages.

| Finding | Source | Decision |
|---|---|---|
| Heading order h1→h3 on /pillars | axe, impeccable | Fixed: list items are h2 |
| Unknown URLs rendered outside the layout (no `lang`, no landmarks) | axe | Fixed: `[locale]/[...rest]` calls `notFound()` |
| Side-bar notices (`side-tab`) | impeccable | Fixed: hairline border plus a horizontal dawn rule |
| Fraunces is on the overused-font list | impeccable | Fixed: Newsreader |
| ~92-character lines on /verification | impeccable | Fixed: rem-based measure per text size (60–75 characters) |
| One-word last lines (advisory) | impeccable | Fixed: `text-wrap: pretty` on p, li, dd |
| `501(c)(3)` parentheses scrambled in Arabic | manual screenshot review | Fixed: Unicode isolates (U+2066/U+2069) |
| Cream page background (`cream-palette`) | impeccable | **Kept.** It is the deliberate limestone surface of the "first light" concept (§1), paired with night-olive ink, not a default |
| Arial in the HTML email | impeccable | **Kept.** Email clients need web-safe fonts |
| Horizontal overflow | overflow check | None at any width, either language, or 200% zoom |
| Stale pillar copy served from KV after a content migration | manual screenshot review | Fixed: versioned KV keys (`CACHE_VERSION`), bumped with content migrations |

**Result after fixes:** 0 axe violations (all public pages ×2 languages ×2 widths, plus every admin tab), no overflow, and
impeccable reports only the deliberately kept limestone background.

**404 handling (resolved after review):** Next.js 15 answers `notFound()` thrown before the first byte with an empty
`<html id="__next_error__">` shell, because React error boundaries don't run during server rendering. The page
appears only after JavaScript loads. Middleware now matches the fixed route list and serves `/[locale]/page-not-found`
(fully server-rendered, `lang`/`dir`, landmarks) with HTTP 404. Unknown pillar/project slugs render the same view
with `noindex`, since middleware can't know which slugs exist in D1.

*Update 2026-12-02 (move to Workers/OpenNext):* middleware now uses `NextResponse.rewrite(…, { status: 404 })`,
which OpenNext honors, instead of fetching the 404 page with a sub-request (a deployed Worker may not be able to
fetch its own hostname). With a 404 status Next skips the page's own metadata, so middleware sets an internal
`x-gl-not-found` header (removed from client requests) and the locale layout supplies the localized 404 title and
`noindex`.

### Second review pass (2026-12-03): hallmark audit, impeccable, axe

Tools: Hallmark `sloplint.mjs` (commit 04977e1), static on `src/` and rendered on 13 live pages
(both languages) at 1280, 1440, 1920 and 375 px; `npx impeccable detect` on `src/` and 10 live pages;
axe on 8 pages × 2 widths. Run on the local Worker build, including a placeholder demo project with media.

| Finding | Tool / gate | Decision |
|---|---|---|
| `#fff` on buttons, print, QR backing | hallmark 7a/48 | Fixed: `--on-accent` token; print uses no background |
| Raw spacing values where a token exists | hallmark 24a | Fixed: fluid tokens `--space-hero`, `--space-head`, `--space-panel`, `--space-half` |
| Invalid input changed border width (layout shift) | hallmark 39a | Fixed: inset box-shadow, constant border |
| No `:active` states | hallmark 26b | Fixed: pressed state on all buttons |
| Inputs 57 px tall | hallmark 39b | Fixed: input line-height 1.4 (about 50 px) |
| Em/en dashes in visible copy | hallmark 19 | Fixed in public and portal copy. The `—` empty-cell marker in tables stays |
| Middle-dot meta strings (links, contacts, figures, roles) | hallmark 63 (judged) | Fixed: inline lists, commas, "and". Title template and a few portal table headers keep it |
| Status/pillar line above page and entry titles | hallmark 54 (eyebrow) | Fixed: title first, then meta, on project, list and update entries |
| "✓" and "—" as select group labels | judged | Fixed: real labels ("Pillars", "Verified projects") |
| Entries as h3 directly under h1 | axe heading-order | Fixed: h2 on list pages |
| No Hallmark stamp in CSS | hallmark 20 | **Not applicable**: the stamp marks sites built with Hallmark |
| `.reveal` hidden at rest | hallmark 62 | **Dismissed**: the script adds the class, so content is visible with scripting off |
| `<svg>` without aria-hidden | hallmark 33 | **Dismissed**: set by the shared icon helper (TypeScript rejects a second one) |
| No `overflow-x: clip` on html/body | hallmark 34 | **Dismissed**: present in `globals.css`; the linter does not link the `[locale]` layout to it, and the rendered tier finds no overflow |
| Same frame on all media images | hallmark F7 (finish) | **Answered**: one consistent frame for real photos is intentional |
| Long link text wraps at 320 px | hallmark 49b (reflex) | **Waived**: nowrap would overflow at 320 px, which breaks our floor rule |
| Cream background | impeccable | **Kept** (see above) |
| Arial in email | impeccable | **Kept** (see above) |

**Result:** hallmark rendered tier 0 FAIL on 13 pages; static tier 0 real FAIL (5 dismissed or not applicable,
reasons above); axe 0 violations; no horizontal overflow; impeccable reports only the kept background.

### Jury pass (2026-12-03): blind critic, juliobsz/skills `/jury` (commit 65131d3)

Evidence from the jury's own scripts (`shoot.mjs` on 6 key pages, `audit.mjs` crawling 20 pages) on the
local Worker build, scored by a fresh subagent that saw only screenshots, report fields and the audit.
The crawl mode was replaced by one page at a time after it followed a video URL as a page.

**First score:** critic 6.7 (Design 6.5, Usability 7, Creativity 6.5, Content 7). The jury estimate (critic + 1.1,
calibrated on only two sites) is about 7.8. The critic read the idea as intended: a pre-launch nonprofit whose
design is radical transparency.

| Critic finding | Decision |
|---|---|
| Board role and location ran together ("Registered AgentRiverton") | Fixed: each on its own line; Latin names follow the RTL alignment |
| Primary targets with no hover (Verify us, flagship, photos, logo); nav hover faint | Fixed: buttons flood, arrows travel with reading direction, flagship border turns ochre and lifts, photos zoom 3%, logo sun turns ochre, nav draws an ochre underline |
| Page changes are hard cuts | Fixed: content rises in over 280 ms on navigation (`template.tsx`), off under reduced motion |
| Language pill lost its bottom border | Fixed |
| Tap targets under 24 px (footer, pillar, status links) | Fixed: at least 24 px |
| No canonical, hreflang, og:image, favicon link, sitemap, JSON-LD; one long description everywhere | Fixed: per-page canonical and hreflang, `og.png` (rendered from the site's own fonts), favicon, sitemap from live data, NGO JSON-LD (verified facts only, no tax-exempt claim), a description under 160 characters per page |
| Mobile CLS on Arabic pages (0.19 to 0.36) | Fixed: status-strip link on its own line on phones; Arabic fonts `display: optional` and preloaded. Measured CLS now 0 to 0.025. On a slow first visit Arabic text may stay in the system font |
| Projects list LCP 2.5 s on a lazy image | Fixed: first cover loads eagerly with high fetch priority |
| Placeholder content | Applies only to the local demo project used for previews; not in the code or deployment |
| Arabic display face "generic" | Kept: Noto Naskh is the Arabic display face; reconsider with a native designer |
| Skip link covers the top bar when focused | Kept: it is a solid overlay shown only on keyboard focus |

**Re-score (fresh blind critic, after the fixes above, with the local demo content unpublished):** critic 7.0
(Design 7, Usability 7, Creativity 7, Content 7; WPO 9, Accessibility 8, Semantics/SEO 8, Markup 8, Responsive 7,
Animations 5). The audit went from 76 warnings to 5. Open items from this pass:
- whole-card link and hover on the flagship pillar;
- stronger hover on "See why", the logo and "Back" links;
- the page entrance was not visible in the captured frames, so check it;
- a few 22 px tap targets;
- shorter pillar rows on phones;
- using the empty right column on pillar and empty-state pages;
- the repeated IRS sentence;
- an amber focus ring on the skip link.

**Fixes after the re-score (2026-12-03):**
- **Flagship card:** the whole card is now the link. On hover the title underline draws in, the arrow moves and the border turns ochre.
- **Links:** "See why", "Back", the registry link and the transparency links draw an ochre underline over the resting one.
- **Logo:** the sun's rays lift.
- **Page entrance:** it ran but was too faint (opacity from 0.35). It now runs from opacity 0 and 14 px below, over 320 ms, and only on in-app navigation, so the first load is never delayed. Full-page navigations, such as the language switch, use a cross-document view transition.
- **Tap targets:** every listed link is now at least 24 px tall (33 px measured on phones).
- **Pillar rows on phones:** number, title and icon share one line, and the summary runs full width.
- **Empty right column:** the status ledger is now a shared component. It shows "Where this pillar stands" beside the pillar header and sits next to the empty states on projects and field updates.
- **IRS sentence:** the status row and the 501(c)(3) facts are worded differently from the timeline, so no page repeats a sentence. The mailing address moved out of the footer; it stays on contact and verification.
- **Skip link:** ochre focus ring.

**Third score (fresh blind critic, 2026-12-03):** critic 6.9 (Design 7, Usability 7, Creativity 6, Content 8;
WPO 9, Accessibility 8, Semantics/SEO 8, Markup 8, Responsive 7, Animations 5). Audit: 0 FAIL, 0 WARN.

The score is flat across three critics (6.7, 7.0, 6.9), which is within the variation between critics. Notes:
- **Tap target:** the status-strip link still measured 23 px, because a more specific rule overrode `.link-draw`. Fixed: it now measures 34 px on desktop and 36 px on phones.
- **"Hard cut" page transitions:** this is a timing limit of the capture tool, not a missing effect. `shoot.mjs` takes its first frame 300 ms after the click, and the entrance (320 ms) has finished by then. In a browser, opacity measures 0.19, 0.53, 0.81, then 1.0 after a click. We did not lengthen the motion to suit the tool.
- **Open, design choices (not defects):**
  - hover on the plain pillar rows;
  - a compact one-line status strip instead of the full ledger on inner pages and phones;
  - a sticky ledger, and an in-page index on verification;
  - a larger mobile hero;
  - a contrast check on muted text over the dark hero (axe reports no violations).

**After the third score (owner's choice, 2026-12-03):**
- **Pillar rows** (home and the pillars page) are now one link each. On hover or focus the row tints cream, the number and icon turn ochre, the icon moves 4 px toward the text, and an arrow appears after the title.
- **Phones:** inner pages (pillar, projects and field updates) show a compact line of the six legal steps instead of the full ledger. Each step has a state mark and a text label, plus a screen-reader state, and the line links to the verification page. Desktop keeps the full ledger, and the home page keeps it on every size.
- The Arabic heading font comparison is set aside for now.

**Remaining design items (owner's choice, 2026-12-03):**
- **Sticky ledger:** on desktop the status ledger stays in view while you scroll. On the pillar page its column now runs the full length of the article, so it holds beside the projects list as well.
- **Verification contents:** a pinned "On this page" list on wide screens (sized to its longest entry, one line per item). It becomes an inline list under the page heading on smaller screens. Section headings leave room for the sticky header when you jump to them.
- **Phone hero:** the headline is sized from the content width (about 5.3 em of "Restoration"), so it fills the column (66 px at 390 px) and never spills. A glyph-level check from 320 to 1440 px, in both languages, finds no text outside the viewport. This check matters because `overflow-x: clip` hides spills instead of scrolling.
- **Contrast check:** muted text on the dark hero is 8.7:1, body text there 13.4:1, muted text on cream 8.3:1, and ochre text 5.6:1. All pass WCAG AA (4.5:1).

**Fourth score (fresh blind critic, 2026-12-03):** critic 7.0 (Design 7, Usability 7, Creativity 7, Content 7;
WPO 9, Accessibility 8, Semantics/SEO 8, Markup 8, Responsive 7, Animations 5). Audit: 0 FAIL, 0 WARN.
Scores across the four rounds: 6.7, 7.0, 6.9, 7.0. The scorecard's misses were real ones; all fixed after this round:
- **"See why…" at 23 px with no hover:** this was a second link, in the home page's "Donations are not open yet" card, not the status-bar link fixed earlier. It now has the underline draw and an arrow that moves with the reading direction, and measures 46 px.
- **Email and phone links on donate and contact (22–23 px):** now at least 24 px. The jury's own small-target probe now finds none on 15 pages at either width.
- **Animated underline:** the ochre line is now a pseudo-element that scales in from the reading-direction start, and the resting text underline fades out. This clears impeccable's false "1.0:1 contrast" reading of the old gradient background.
- **Still judged a hard cut:** page transitions, for the capture-timing reason noted above.
- **Open suggestions:**
  - replace empty boxes with the last two timeline steps;
  - a shared-element transition for the ledger.

**Arabic edition removed (owner's decision, 2026-12-03):** the site is English only. `/ar/…` links redirect
(301) to the same `/en/…` page; the language switch, Arabic fonts, RTL rules, Arabic dictionaries and the
Arabic content columns (migration 0006) are gone. Media alt text is required in English only. The privacy
scanner still recognises Arabic-script names and Arabic-Indic digits, because it protects people, not the UI.

**Brand identity applied (owner's assets, 2026-12-03):** the logo set was traced to SVG, the palette moved from
green-black and ochre to the logo's navy, teal and gold, and the icons were redrawn from the brand set. The
admin page now reserves the viewport while the client portal loads (measured CLS 0.29 → 0).

**What is fixed and what the board edits (2026-12-03):** fixed in code on purpose: the legal facts (legal name,
Wyoming ID, filing date, registered agent), the compliance and page copy, and the crypto network rules. Edited
in the admin by super admins, each change audited: the legal milestones and donation gate, the board list
(`board_members`), the public contact details, and the social accounts. The vetting packet's board and contact
details remain in code only as the fallback when the database cannot be read.

**Fifth score (fresh blind critic, 2026-12-03, after the English-only change, brand identity, warm grounds,
new footer and admin-edited board/contact):** critic 7.0 (Design 7, Usability 7, Creativity 7, Content 7;
WPO 9, Accessibility 8, Semantics/SEO 8, Markup 8, Responsive 7, Animations 5). Audit: 15 pages, 0 FAIL, 0 WARN.
Pages: home, verification, pillar, projects, updates, donate (the two Arabic pages of earlier rounds no longer exist).
Scores across five rounds: 6.7, 7.0, 6.9, 7.0, 7.0. Ranked fixes the critic named, not yet applied:
- page transitions still read as a hard cut (capture-timing caveat noted above);
- the header logo has no hover state;
- inline links in body text recolour their underline only; "Notify me" only darkens;
- the same status card repeats on inner pages; make it page-specific there;
- the sticky header lets content show through; make it near-opaque;
- mobile gaps on the pillar and updates pages; the home flagship arrow sits apart from its title on phones;
- verification: blank bands beside the timeline and before the board.

**After the fifth score (all seven fixes, 2026-12-03):**
- **Page transitions:** in-app links now run inside the browser's View Transitions API (`NavTransitions.tsx`):
  the old page fades up and out, the new one rises in, and the status strip and header hold still. Next's
  `<Link>` skips its own navigation when the click is already default-prevented, so no experimental React is
  needed. Off under reduced motion; browsers without the API keep the CSS entrance.
- **Logo hover:** the mark lifts 2 px and a gold horizon line draws in beneath it.
- **Links:** inline links in running text turn their underline gold, thicken it and pull it closer, and darken
  the text (gold on dark grounds); `.link-draw` links also change colour. Primary buttons flood to navy.
- **Inner pages no longer repeat the home ledger:** projects show "Projects by pillar" (live counts), field
  updates show the five publishing rules (with the configured delay), and a pillar shows its own project count
  and what the organization is still waiting on. The phone-only compact steps strip was removed with them.
- **Header** is 98% opaque with a stronger blur, so headlines no longer show through.
- **Phones:** stacked columns sit closer, a column's last section adds no bottom padding, the empty card is
  shorter, and the flagship arrow follows the last word of its title.
- **Verification:** the "how to verify" column stays pinned beside the timeline; sections sit closer.

**Sixth score (fresh blind critic, 2026-12-03, after those seven fixes, the scroll lighthouse, the explainer
video and the flagship spotlight):** critic **7.1** (Design 7, Usability 7, Creativity 7, Content 8; WPO 9,
Accessibility 8, Semantics/SEO 8, Markup 8, Responsive 8, Animations 6). Audit: 15 pages, 0 FAIL, 0 WARN.
Tool checks before it: hallmark 0 FAIL / 0 WARN (5 reflex notes at 320 px), impeccable cream only, copy-lint
0/0, perf 0 FAIL, axe 0 serious. Scores across six rounds: 6.7, 7.0, 6.9, 7.0, 7.0, 7.1.
Ranked fixes the critic named, not yet applied:
- projects, updates and pillar share one empty layout (flower in a dashed box); show a dimmed timeline with
  "Programs begin" highlighted instead;
- colour-only hovers remain: donate "Notify me" lacks the home arrow/translate, and Back, inline primary links
  on verification/projects/pillar only recolour; reuse the nav's gold wipe or an arrow nudge;
- the h1 ("Hope / Relief / Restoration") does not state the idea; bring "every step in public view" into the
  first screen;
- compression blocks in the lighthouse band's dark gradient (draw it in CSS); a ~125 px dead band under the
  header in the reduced-motion shot;
- the page transition reads as a quick fade; give `<main>` a 12–16 px rise over ~300 ms;
- phones: pillar "Back" sits above the status card; the home record card starts at the bottom of the first screen;
- native video controls on /verification; style them in navy and gold;
- `contrastNeedsReview` flags (amber "Flagship program" label, lighthouse caption).

**Navigation on phones (2026-12-04, owner report: the menu stayed open and taps felt frozen):** the View
Transitions version (`NavTransitions.tsx`) held the old page on screen until the server answered, up to 2.5 s
on a phone connection, with the menu still open. Replaced by `NavProgress.tsx`: navigation is left to Next's
`<Link>`, a gold line runs along the top from the tap until the new page renders, and the page still rises in
(`template.tsx`). The header links close the menu on tap and no longer prefetch (opening the menu had fetched
all seven pages). Measured on a throttled phone: menu closed and line showing 86 ms after the tap; 0
background requests on opening the menu (was 7).

### Governance portal redesign (2026-12-04)

The `/admin` portal is now a full-screen app with its own stylesheet, `src/components/admin/admin.css`.
Every rule is scoped under `.admin-app`, and the file is imported only by the admin route, so public
pages never load it. While the portal is open, `body:has(.admin-app)` hides the public status strip,
header and footer.

- **Shell:** a navy sidebar with the sections in four groups (Organization, Content, Giving, Oversight),
  using lucide icons (ISC). Sections are `#hash` links with `aria-current`, so Back and reload keep the
  section. The account card at the foot holds Change password, New recovery codes, View the public site
  and Sign out. Below 64rem the sidebar is a drawer: Escape closes it, focus goes back to the menu button,
  and the page behind it is `inert` while it is open.
- **Parts:**
  - white cards with an icon, a title and an optional action;
  - fields with a teal focus ring, and borders at 3:1 or more against the surface;
  - switches, which are styled native checkboxes that save with their form, never on their own;
  - badges in ok, warn, danger, info and neutral tones;
  - tables that become labelled cards below 48rem;
  - empty states;
  - a sticky Save bar on long editors.
- **Dialogs:** all nine browser `alert` / `confirm` / `prompt` calls now go through one native `<dialog>`
  (`useDialog`). Destructive actions are red. Escape and Cancel both cancel. The typed phrase that opens
  donations is unchanged.
- **Behaviour kept:** field `name`s, auth field ids and autocomplete, `can()` role filtering, and all
  API calls are as before.
- **Checks:**
  - axe and overflow, signed in, on every section at 320, 390, 768 and 1366 px, plus the editor, the
    drawer, both dialog kinds, and a viewer account: 58 of 58 clean;
  - password change end to end (desktop and phone);
  - password change end to end on the final build;
  - new recovery codes;
  - MFA reset (cancel and confirm);
  - media upload, privacy switch and delete (cancel and confirm) on a local placeholder project;
  - hallmark static on `admin.css`: 0 FAIL apart from the shared stamp rule (20) that every CSS file in
    the repo fails;
  - hallmark rendered on 8 URLs, impeccable, copy-lint, jury audit and perf: these only see the signed-out
    sign-in screen of the portal;
  - tests: 102 passed.

  Not exercised locally (no data): waitlist erase, the donations-open notice, the crypto reason prompt and
  the few-recovery-codes alert. All of them use the same `useDialog` path as the tested dialogs.

## Functional brand glyphs (2026-12-04)

`UiIcon` in `src/components/Icons.tsx` extends the brand icon set (pillars, hope, arrow, social) with six functional glyphs drawn on the same 24 px grid at a 1.7 stroke. Each carries one "lighthouse light" accent from the icon tokens, and the line takes the text colour:

- `phone`: handset with a gold beam
- `mail`: envelope with a teal fold
- `post`: post box with a gold flag
- `globe`: teal meridians
- `external`: teal arrow leaving the frame
- `shield`: gold warning light

They are used where they speed scanning, not as decoration: the contact list, the footer contact links, the "asks for money in our name" warning on the giving page, and external links on verification and reports. `ExternalLabel` keeps the last word and the glyph together on one line. The governance portal keeps lucide icons for its standard actions (save, delete, upload), where recognition matters more than brand voice.

## Loading skeletons (2026-12-04)

Every public route streams a skeleton first (`loading.tsx` → `PageSkeleton` in `src/components/Skeleton.tsx`) while its D1 data loads, on full page loads and in-app navigation. There are five shapes, each built from the real layout classes so content lands where its placeholder stood:

- `home`: navy hero
- `list`: projects and updates entries with a cover
- `index`: the pillars rows
- `detail`: a project or pillar page
- `page`: everything else

The home shape is picked from the path in the fallback `[locale]/loading.tsx` (a client component). Do not use route groups: Cloudflare's asset handler loops on chunk paths with parentheses. The skeleton is at least a screen tall, and the footer is hidden while a skeleton shows (`body:has(.skeleton)`), so it appears below the content instead of being pushed down by it, even when a visitor scrolls early.

Blocks use `--sk-*` tokens with a slow sweep, which is off under prefers-reduced-motion. The block is announced once as "Loading" (role status), and its shapes are hidden from assistive tech.

The governance portal has its own skeletons: the outline of the shell during the session check (`BootSkeleton`), and placeholder cards while a panel's first load runs (`PanelSkeleton`, gated by `useLoad`). Reloads after a save keep the current rows rather than flashing back to a skeleton.

## Form errors and feedback (2026-12-04)

A message appears where the problem is, never in a shared box at the top of the page. In the governance portal (`src/components/admin/AdminApp.tsx`):

- **Field errors** go under the field (`useFieldError`). The input gets `aria-invalid` and `aria-describedby` pointing to the message, and a clay border. Client checks (`checkForm`) use our own wording from `shell.v`, not the browser's bubbles (forms are `noValidate`). An empty field says only "This field is required."
- **Server validation issues** map to their field by the first path segment (`splitErrors`). Issues that match no field go into the form message.
- **Focus moves** to the first invalid field after a failed submit: it is scrolled to the centre and focused, so the error is on screen on a phone too. If there is no field to blame, the form message gets focus.
- **Form-level messages** sit directly above the submit buttons (`FormMessage`, role alert or status). These cover rate limits, an expired session, an expired MFA setup, and the generic sign-in error, which stays generic on purpose.
- **Row and table actions** (delete, role or status change, MFA reset, donation toggle, media save) report through toasts at the bottom of the screen (`useToast`). Successes close after 6 s, errors stay until dismissed, at most three show, and the animation is off under reduced motion. A save with PII findings stays open (sticky).
- **Busy buttons** use `aria-disabled` and a busy guard, not `disabled`, so keyboard focus is not lost while a request runs.
- An error clears as soon as its field is edited.

New forms use `useFormErrors()`: `check()` before sending, `fail(response)` on an error, `<FormMessage>` before the buttons. The public waitlist form follows the same rule: it focuses the first invalid field.
