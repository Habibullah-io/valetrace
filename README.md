# Valetrace website (Astro + Tailwind)

## Current state

Astro on Cloudflare Pages, with Pages Functions in `functions/`, D1 binding `DB`, optional demo binding `DEMO_DB`, KV, Workers AI, and optional R2 binding `FILES`. Do not rewrite this to Next.js. The Pages project and database names stay `verishipped`.

A Blueprint is a `proposals` row with `kind = 'blueprint'`. Projects are created only by `provisionWorkspace()`. Apply `migrations/0010_valetrace.sql` by hand to both databases. Do not run `wrangler d1 migrations apply`.

```bash
npx wrangler d1 execute verishipped-db   --remote --file migrations/0010_valetrace.sql
npx wrangler d1 execute verishipped-demo --remote --file migrations/0010_valetrace.sql
```

The app still runs if 0010 is missing. Optional env vars: `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `GITHUB_TOKEN`, `GITHUB_ORG`, `GITHUB_WEBHOOK_SECRET`, `GITHUB_APP_ID`, `GITHUB_PRIVATE_KEY`, `GITHUB_INSTALLATION_ID`.

GitHub sends push, check, and deploy events to `https://<domain>/api/vt/github/webhook`. Without those secrets, a new workspace still provisions and the admin sees `github_status = not_configured`. Manual build-log entries still show in the client room.

Money is whole US dollars from `src/data/site.ts` (`packages`, `rates`, `paymentPlans`, `referral`, `usd()`, `rangeText()`, `pkg()`, `paymentTerms`). Six packages: launch site, business site, ecommerce, MVP, AI product, mobile app. The homepage, mega-menu and pricing grid all read that list.

Lead stages are `new`, `qualified`, `proposal_sent`, `accepted`, `deposit_paid`, `design`, `build`, `verify`, `accepted_final`, `final_paid`, `launched`, `handover`, `warranty`, `care`, `lost`. Older values (`contacted`, `call`, `proposal`, `won`) are display aliases until migration `migrations/0009_v17.sql` remaps them.

Migration `0009` adds `proposals.version`, `proposals.locked`, and the tables `project_members`, `proposal_versions`, `approvals`, `audit_events` and `payments`. Apply it with `npx wrangler d1 execute verishipped-db --remote --file migrations/0009_v17.sql` if it is not already on the database. The code still runs if those tables are missing.

Public forms trim text on the server. Names go through `cleanName`. One submit creates one `leads` row; a retry with the same `idem_key` does not insert again or send a second admin email. Admin AI is read-only. The public assistant may create a lead and must not invent a price, timeline or guarantee.

Contact is available through `/start`, `/quote`, Alex text or voice, and `/book` for a scheduled AI meeting. Buttons use the v6 accent `#ff5a1f`. The theme is dark.

`npm test` runs the name, lead-capture, platform, Alex concierge, realtime booking, phase 4, handover and meeting suites. `npm run build` writes `dist/`. `npm run check:lighthouse` fails closed unless mobile reports in `reports/lighthouse` meet 95, or `LH_ALLOW_EMPTY=1` is set. Production is whatever is on `main` through the GitHub–Cloudflare connection. Ship on a feature branch. Do not merge until a preview pass of the real site is clean.

Phase 4 adds the client pipeline, client-visible build log, approval comments, draft change requests, and a daily digest. Admin → Setup shows which of Stripe, Resend, R2, OpenAI, xAI and `SITE_URL` are configured, and can ping Stripe, Resend, OpenAI and xAI without revealing the keys. Apply `migrations/0013_phase4.sql` by hand to both databases. R2 stays commented out in `wrangler.toml` until the bucket exists. Alex answers price, timeline and trust questions from `site.ts` and live rows only, and does not offer a booking on the first reply.

Launch marks a project `ready_for_handover`. The client can start a voice walkthrough at `/portal/[project]/handover`, which redirects to `/portal/handover/?project=ID`. Alex uses the blueprint, build log, and the feature map stored on the project. Apply `migrations/0014_handover.sql` by hand to both databases. The app still runs if that file has not been applied.

The sections below are the older build log. Where they disagree with this section, this section is the one to trust.

Static site, 17 pages: home, pricing (live estimator), quote (3-step form), process, guarantee, work, about, legal, 4 service pages, blog + 3 posts, 404. Includes dark/light theme, sitemap, robots, OG image, JSON-LD schema, and a chat placeholder.

## Local
```bash
npm install
cp .env.example .env     # fill values
npm run dev              # http://localhost:4321
npm run build            # output -> dist/
npm run preview
```

## Environment
| Var | Purpose |
|---|---|
| `SITE_URL` | Canonical domain (default https://valetrace.com) |
| `PUBLIC_FORMSPREE_ID` | If set, the quote form posts to Formspree |
| `FORM_FORWARD_URL` (Cloudflare secret) | If Formspree isn't used, `/api/quote` forwards JSON here (Make/Zapier/n8n webhook). Returns 503 until it's set. |

## Deploy: Cloudflare Pages (recommended)
```bash
npm run build
CLOUDFLARE_ACCOUNT_ID=<your account id> npx wrangler pages deploy dist --project-name verishipped --branch main
```
For `functions/api/quote.js` to deploy, run that from the project root. Set secrets in the dashboard under Pages → verishipped → Settings → Variables.
Git option: connect the repo in Pages, use build command `npm run build` and output `dist`.

## Other hosts
Vercel or Netlify: build `npm run build`, output `dist`. (On those hosts `/api/quote` won't exist, so use Formspree.)

## Custom domain
Buy valetrace.com, then go to Pages → Custom domains → add it. If the DNS is on Cloudflare, records are created automatically. Rebuild with `SITE_URL` set.

## Backend (v3): Cloudflare free tier
Pages Functions in `functions/`, bindings declared in `wrangler.toml`:

| Endpoint | What it does |
|---|---|
| `POST /api/chat` | Workers AI (`@cf/meta/llama-3.1-8b-instruct-fast`) with streamed SSE and a system prompt grounded in `src/data/site.ts`. Logs both sides to D1 `chats`. Rate limited to 6/min and 30/hour per IP (KV). |
| `POST /api/quote` | Validates input and a honeypot, rate limited to 5/hour per IP, optional Turnstile. Inserts into D1 `quotes` and sends an optional Resend email. |
| `POST /api/lead` | Email capture from chat, saved to D1 `leads` (10/hour per IP). |
| `GET /api/admin/data` | Bearer `ADMIN_PASSWORD`, compared with a constant-time hash. |
| `/admin` | Password-gated dashboard for quotes, leads and chat transcripts. |

**Resources**
- D1 `verishipped-db` (migration `migrations/0001_init.sql`)
- KV namespace `RL`, used for rate limits
- the `AI` binding

**Secrets** (`npx wrangler pages secret put NAME --project-name verishipped`)
- `ADMIN_PASSWORD`: already set. The value is in the local `.admin-password` file, which is git-ignored and never committed.
- `RESEND_API_KEY` (optional): enables email notifications. Without it, emails are skipped and records are still saved. Change `NOTIFY_FROM` to your verified domain.
- `TURNSTILE_SECRET` (optional): enforces Turnstile on the quote form and the first chat message. Add the site key to the forms when you enable it.

**Commands**
- Migrate: `CLOUDFLARE_ACCOUNT_ID=<id> npx wrangler d1 execute verishipped-db --remote --file migrations/0010_valetrace.sql`
- Deploy: `npm run build && CLOUDFLARE_ACCOUNT_ID=<id> npx wrangler pages deploy --project-name verishipped --branch main`

**Free-tier limits** (Cloudflare docs; verify current values)
- Workers/Pages Functions: 100k requests/day
- Workers AI: 10k neurons/day. That is roughly 500–1,000 short chat replies; each reply here used about 7–10 neurons.
- D1: 5M rows read, 100k rows written per day, 5 GB storage
- KV: 100k reads, 1k writes per day. The rate limiter writes once per request, so about 1k chat or quote requests a day is the practical cap. Switch to D1 counters if you exceed it.

## Images & concept work
- Every image in `public/img/` is AI-generated for Valetrace (editorial still lifes). There are no stock photos and no third-party licences.
- `src/pages/_internal/demos/*` contains internal concept references only and is not published as a public route. The public site does not present fictional client projects as portfolio work.

## Placeholders to replace before launch
- Founder photo: `public/img/hameed.webp` (square, at least 800px). `src/components/Founder.astro` shows a placeholder until it exists.
- `contact.whatsapp` and `contact.phone` in `src/data/site.ts` (empty values render as "coming soon" placeholders)
- Real case studies: add them to `cases` in `src/data/site.ts` and remove the concept notice for those entries
- `src/pages/privacy.astro` and `src/pages/terms.astro`: have them reviewed by a lawyer before taking payments
- Sample PDFs in `public/docs/` are fictional. Regenerate with `python3 /workspace/docsgen/gen.py`.

---

## v4 — "Proof of Shipment" platform (Oct 2026)

**Live:** https://verishipped.pages.dev · Cloudflare account: *Hu.habib.ullah.33@gmail.com's Account* (deploy with `CLOUDFLARE_ACCOUNT_ID=cf364cc8e68270621613e16a4c17cc0f`).

**Art direction:** ink + safety-orange technical manifest, Geist-only giant type, raw WebGL contour shader (paused offscreen, single frame for reduced-motion), 12-col grid, mono labels, square buttons. AI stock images retired — the public site uses product-interface details and abstract editorial visuals; fictional demo-project pages are not published.

**Features (all on the free tier):**
| Area | Route | Notes |
|---|---|---|
| AI assistant | widget, `/api/chat` | Workers AI llama-3.1-8b, streamed, transcripts in admin |
| Hero brief → quote | `/` → `/quote?d=` | B12-style "describe what you need" prompt box |
| USD/PKR toggle | header | indicative Rs 280/USD; auto-PKR for Asia/Karachi timezone |
| Booking | `/book` | Availability-driven slots, configured timezone/duration, unique D1 reservation and private voice-room link |
| Client portal | `/portal` | magic link (30 min, single use, hashed), proposals accept/decline, project progress, milestones, files, messages, invoices |
| Payments | `/api/invoices/:id/pay` | Stripe Checkout when `STRIPE_SECRET_KEY` set; otherwise an honest "not configured" message (no fake payments). Webhook `/api/stripe/webhook` verifies the signature |
| Admin CRM | `/admin` | pipeline kanban (drag), quotes → proposal, projects, invoices, bookings, chats, blog CMS, subscribers CSV, analytics, setup/dev links |
| Blog CMS | `/blog`, `/blog/post/?s=` | D1 posts merged with static Markdown |
| Newsletter + analytics | footer, `/api/track` | cookieless first-party page views |

**Security:** hashed session cookies (HttpOnly/Secure/SameSite=Lax), CSRF token header on all client writes, D1-backed rate limits, size-limited JSON bodies, input clipping/validation, constant-time admin auth, honeypots, optional Turnstile.

**Keys/actions you need to provide (Pages → Settings → Variables, as secrets):**
- `STRIPE_SECRET_KEY` (start with `sk_test_…`) and `STRIPE_WEBHOOK_SECRET`, with the webhook pointed at `https://<domain>/api/stripe/webhook` for `checkout.session.completed`
- `RESEND_API_KEY` + `NOTIFY_FROM` (e.g. `Valetrace <hello@yourdomain>`) on a Resend-verified domain. Until then, sign-in links appear in Admin → Setup (dev mode)
- Enable R2 in the dashboard, create the bucket `verishipped-files`, and add `[[r2_buckets]] binding="FILES"`. Until then, files are stored in D1 (max 1.5MB)
- Optional: `TURNSTILE_SECRET` and the site key; a custom domain

**Tests:** `python3 /workspace/e2e4.py` runs 16 live end-to-end checks (see `screenshots/v4/e2e-results.json`). Lighthouse results are in `screenshots/v4/lighthouse.txt`.


## v5: full overhaul (Oct 2026)
- **Design:** calm light theme by default plus a refined dark theme (system-aware, persisted). Geist type, a two-tone headline, a real product frame under the hero, and a "built on" stack row instead of fake logos.
- **Reality:** concept work is labelled, plus a founder section, privacy and terms (`/legal` redirects with a 301 to `/terms`), a contact page and downloadable sample audit/spec/handover documents (`/process#documents`).
- **Pages:** `/contact`, `/privacy`, `/terms`, `/meet`, `/book`, branded `404` and `500`, blog search, and skeleton, empty and error states on the portal, blog, booking and quote pages.
- **Chat** (`src/scripts/chat.ts`, `src/styles/chat.css`, `functions/api/chat.js`): lazy-loaded on click or hover, or with Ctrl/Cmd+K. Streaming markdown, package/booking/lead/estimate cards from `[[card:…]]` markers, follow-ups from `[[s:…]]`, client-side fallbacks when the model forgets markers, `localStorage` persistence (`vs_chat_v5`), retry, Esc, a focus trap and a full-screen sheet on mobile.
- **Emails:** `emailHtml()` in `functions/_lib/util.js` builds a branded HTML+text template. Quotes send a client confirmation with the next-step links. Nothing sends until `RESEND_API_KEY` and `NOTIFY_FROM` are set.
- **Consent:** the cookie banner stores `consent=yes|no`. `/api/track` only fires after "Accept".
- **Performance** (live, Lighthouse 12, mobile): 100/100/100/100 on home, pricing, services and blog. Home LCP median 1.2 s, CLS 0, about 3.5 KB of JS on first load. Reports are in `screenshots/v5/lighthouse/`.
- **Tests:** `python3 /workspace/e2e5.py` covers 22 checks on live, including UI quote and contact forms, the admin CRM, portal, booking, blog CMS and search, and chat cards and persistence. Wipe the test data afterwards with `wrangler d1 execute verishipped-db --remote --file wipe.sql`.
- **Deploy:** `npm run build && CLOUDFLARE_ACCOUNT_ID=cf364cc8e68270621613e16a4c17cc0f npx wrangler pages deploy dist --project-name verishipped --branch main`

### Keys still needed
| Secret / setting | Unlocks |
|---|---|
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Real invoice payments (today the portal shows an honest "not configured" message) |
| `RESEND_API_KEY`, `NOTIFY_FROM`, `NOTIFY_TO` + a verified domain | Notification and confirmation emails, and magic-link emails (shown in admin until then) |
| `OPENAI_API_KEY` | Alex realtime voice and private scheduled meeting rooms |
| R2 bucket bound as `FILES` | Larger file uploads |
| Custom domain (and `SITE_URL`) | Credibility, canonical URLs, email sending domain |
| Turnstile site + secret keys | Bot protection on forms |
| WhatsApp number and phone | Local trust cues (placeholders today) |
| Founder photo | `/img/hameed.webp` |

## v6: premium studio site + SaaS admin (Oct 2026)
**Site.** Dark-first. WebGL contour-flow hero (`src/scripts/gl6.ts`) with a CSS aurora fallback on software/low-memory GPUs (force with `?gl=1`). Glass pill nav, 3D product stack, dual marquee, count-up stats, a bento of live mini-UIs (test terminal, Lighthouse rings, chat, chart, kanban, portal, invoice), a sticky 5-step scroll story, platform showcase tabs, a comparison table and a big-wordmark footer. Styles live in `src/styles/v6.css`; icons are Lucide (`src/lib/icon.ts` at build time, `src/lib/icon-client.ts` in the admin).
**Tracking.** `track` records a session id, persisted UTM params and conversions (`conv:quote|booking|lead|subscribe`). It is consent-gated.
**Admin (`/admin`).** Sidebar SaaS shell with these views:
- **Overview:** KPIs, revenue, pipeline donut, leads/traffic, funnel, agenda, to-dos and activity.
- **AI assistant:** Workers AI over whitelisted read-only SELECT tools, logged in `ai_log`.
- **Calendar.**
- **Tasks:** includes suggested follow-ups.
- **Pipeline, quotes, projects, invoices, bookings and chats.**
- **Analytics:** UTM and funnel.
- **SEO audit:** crawls the sitemap and checks titles, meta, H1s, schema and links.
- **Marketing:** keyword tracker, content calendar, UTM builder, a copy-ready asset library and an AI content helper.
- **Blog and subscribers.**
- **Ready to start:** a 21-item launch checklist.

The backend is in `functions/_lib/admin6.js` and the schema in `migrations/0003_v6.sql`.
**Verified on live (29 Oct 2026):**
- E2E: 41/41 (`e2e6.py`).
- Lighthouse home: perf 91–97, a11y/BP/SEO 100.
- Lighthouse pricing: 99/100/100/100.
- Test data was wiped afterwards.
- Screenshots are in `screenshots/v6/`.

## v7: established IT company structure (Oct 2026)
- **IA** modelled on 10Pearls, ScienceSoft, Systems Ltd, Itransition and Netguru. Mega-menu in `src/layouts/Base.astro` (mobile accordion).
- **Data:** `src/data/services.ts` (11 services in 4 practices, each with overview, process, stack, deliverables, `from` price and FAQs; no maintenance), `industries.ts` (6), `tech.ts` (Simple Icons logos), `photos.ts` (Unsplash credits).
- **Pages:** `/services`, `/services/[slug]`, `/industries`, `/industries/[slug]`, `/technologies`, `/engagement-models`, `/careers`, `/resources`, `/credits`, plus rewritten `/about`, `/contact` and home. Old slugs 301 via `public/_redirects`.
- **Photos:** `public/img/photos/*-{800,1600}.webp`, 20 Unsplash License images, credited on `/credits`.
- **No invented proof:** team, client and testimonial areas are dashed placeholder slots (`src/components/Slots.astro`). They fill from `GET /api/content` once you publish real entries in Admin → Company → Team & clients.
- **Backend:** `migrations/0004_v7.sql` (applications, site_content) and `functions/_lib/v7.js`:
  - public: `POST /api/apply`, `GET /api/content`
  - admin: `GET v7`, `POST application/:id`, `POST site[/:id][/delete]`
- **Tests:** `/workspace/e2e7.py`, 54/54 on live. Wipe SQL also clears `applications` and `site_content`.

## v8 — client acquisition & attachments
- Attachments (D1 BLOB, 1.5 MB, whitelist) on /start brief, contact, AI chat and portal threads; admin view/download/delete. Set up R2 + a FILES binding for bigger files.
- /start 5-step brief wizard + instant estimate (`src/lib/estimate.ts`), /calculator, /tools/website-audit (18 checks, report download/email), exit-intent newsletter, WhatsApp/call buttons (set `contact.whatsapp`/`contact.phone` in `src/data/site.ts`).
- Booking slots from D1 availability (Admin → Availability).
- Portal: timeline, deliverable approvals, two-way files, quotes, invoices, threaded messages, notifications, reviews → testimonials (consent + admin approval).
- Migration: `migrations/0005_v8.sql`. Tests: `/workspace/e2e8.py` (27 checks).

## v9: project-first experience
- No people: team, founder, careers, photo credits, avatars and the dedicated-team service removed. Imagery is generated project renders in `public/img/v9/` (`/workspace/mock9/gen.py`).
- Portfolio: the former public showcase is removed. Fictional concept pages are retained under `src/pages/_internal/demos/` for internal reference and are not published. The public site does not present sample clients as portfolio work.
- Voice and booking: `/meet` provides instant realtime voice, while `/book` reads Admin Studio availability and creates a private scheduled meeting room. `/api/slots` and `/api/book` are active and require `OPENAI_API_KEY` before confirming a booking.
- Tests: `/workspace/e2e9.py` (34 checks). Screenshots: `screenshots/v9/`.

## v10 — design leap
Editorial art direction: paper, ink and one cobalt signal, with an Instrument Serif display face. The home page is down to 8 sections (interactive project reel, sticky scroll story, capabilities trail, method, packages and FAQ, ask box). Each project has a tinted backdrop, and the chat UI was redesigned. Live E2E 37/37 passed. Lighthouse mobile: / 99/97/100/100, /work 100/99/100/100, /work/ledgerly 100/100/100/100.

## v11 — v9 look, better UX
The v9 visual design is restored unchanged (the v10 source is kept in /tmp/src-v10). The new UX layer lives in `src/styles/v11.css` and `src/scripts/ux11.ts`, with small edits to Base, Showcase, the case, service and start pages, and chat.ts. Changes: active nav states, breadcrumbs, case prev/next and quick-jump with scroll-spy, sticky contextual CTAs, portfolio search with URL state and an empty state, brief wizard autosave, inline validation and clickable steps, a chat typing state, a kept draft and swipe-to-minimise, a mobile thumb bar with tap targets of at least 44px, and a navigation progress bar. Live E2E 45/45 passed.


## Alex concierge and live voice
- Public text concierge: `src/scripts/chat.ts` + `functions/api/chat.js`. Alex can guide visitors through services, pricing and the client portal; carry visitor-approved conversation context into `/start`; open the portal; and direct visitors to the instant voice room or scheduled booking page.
- Instant voice: `/meet` uses browser WebRTC and `POST /api/realtime/session`. Apply `migrations/0011_meeting_join_tokens.sql` to the production D1 database (`verishipped-db`) and demo D1 database (`verishipped-demo`), then configure `OPENAI_API_KEY` as a Cloudflare Pages secret. Use Node.js 22.19 or newer for local install/build. The standard key remains server-side; the server creates the Realtime call and returns only the SDP answer.
- Realtime tool actions are restricted to five allowlisted navigation actions: open the project brief, client portal overview/section, services, or scheduled booking page. Each action requires a visible confirmation in the meeting UI. The brief is not submitted automatically.
- Scheduled discovery: `/book` reads live availability from Admin Studio, reserves a unique slot in D1, stores only a SHA-256 hash of the private room token, and emails a unique `/meet?token=...` join link. The room is joinable from 15 minutes before until 15 minutes after the configured meeting duration; cancelled or completed bookings cannot join.
- Live voice uses the Realtime API model `gpt-realtime-2.1` and voice `marin`. A real API key and a browser with microphone support are required. The browser does not store the transcript; it is rendered in the current page only.
- Verify voice manually after adding the secret: check microphone permission, two-way audio, interruption, mute, end-session cleanup, tool confirmation, and failed-connection recovery.

## Public-site design update
- The homepage hero now presents the delivery method rather than a fictional named client project.
- The public navigation and footer no longer promote a sample-project gallery. Concept demo sources are retained under `_internal` for internal reference and are not published as public routes.
- Added reduced-motion-aware micro-interactions and an editorial delivery-system visual.
