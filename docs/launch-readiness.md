# Valetrace launch readiness

Site: https://verishipped.pages.dev (Cloudflare Pages project `verishipped`, account cf364cc8e68270621613e16a4c17cc0f). Repo: Habibullah-io/valetrace, branch master.
Updated: Thu 17 Dec 2026 (PKT, UTC+5).

Status key: **Done** (with commit) · **Fixed now** (this pass, commit given) · **Needs Habib** (exact steps in the last section) · **Later** (after launch or needs a decision).

Commits in this pass (all checks green, `test` + `deploy`):
- `d0882b2` Launch auth: dev login gate, magic-link sign-up, `next` in the link, server-side /meet + /api/meet/start session check, tests
- `f318ecd` Security headers, media caching, noindex for private pages, sitemap/robots, home FAQ structured data, Meet Alex / Google conversion events, admin logo A
- `cc50e16` Admin brute-force lockout (20 failed attempts per IP per hour), test

---

## 1. Security

| Item | Status |
|---|---|
| Base headers: nosniff, Referrer-Policy, X-Frame-Options | Done (earlier) |
| HSTS (1 year, no includeSubDomains so other subdomains are not affected), Permissions-Policy (camera/geo/payment/usb off, mic only for this site), CSP `frame-ancestors 'self'; base-uri 'self'; object-src 'none'; upgrade-insecure-requests` | Fixed now `f318ecd` (verified live) |
| Full script-src CSP | Later. The site uses many inline scripts (Astro, theme no-flash, JSON-LD). A strict script CSP needs nonces/hashes and a report-only trial first, or it will break pages. |
| Session cookie `vs_sess`: HttpOnly, Secure, SameSite=Lax, random 32-byte token, only its SHA-256 stored | Done (earlier) |
| CSRF: every client write needs the `X-CSRF` header that matches the session; admin is Bearer-header only (not CSRF-able) | Done (earlier) |
| Rate limits: sign-in request (5/IP + 3/email per 15 min), dev login, brief (5/h), lead, chat, subscribe, track, presale, meeting start (8/h + 20/day per IP), realtime voice | Done (earlier) |
| Admin brute force: 20 failed admin requests per IP per hour locks that IP for the hour, even with the right password (also on /api/admin/data) | Fixed now `cc50e16` |
| Admin 2FA (TOTP) | Exists in code. Needs Habib: turn it on in Admin > Settings. |
| Input validation: email regex, name check, length clipping, JSON body size caps, file size cap, filename sanitising | Done (earlier) |
| Turnstile bot check | Code supports `TURNSTILE_SECRET`, but the forms do not send a Turnstile token yet. Later (needs a site key + widget; setting the secret alone would block forms). |
| Secrets: none in the repo; `.env`, `.dev.vars`, `.admin-password`, `.dev-credentials.txt` are git-ignored | Done |
| Dependency audit (`npm audit`) | Needs Habib / Later: the build box cannot reach npm right now. Run `npm audit --omit=dev` on your laptop once. |

## 2. Sign-in fixes that were deferred until launch

| Item | Status |
|---|---|
| `DEV_EMAIL_LOGIN=1` (email-only sign-in, no link): code now refuses it on production hosts (`valetrace.com`, `www.valetrace.com`, plus any host in `PRODUCTION_HOST`) even if the flag is on. It still works on localhost and on verishipped.pages.dev, so you are not locked out before email sending works. | Fixed now `d0882b2` |
| Turn the flag off on production | Needs Habib (step 2 below), after email sending works |
| New-user sign-up: the sign-in email now goes to new addresses too ("Open your Valetrace client room"); the account is created when the link is opened. Same rate limits. | Fixed now `d0882b2` |
| `next` across devices: it now rides inside the magic link (`/api/auth/verify?t=…&next=/meet`), only /meet, /start or /book allowed. Verify sends people to `/portal?next=/meet` so the name step still runs, then on to /meet. | Fixed now `d0882b2` |
| Server-side session check: `/meet` redirects to `/portal?next=%2Fmeet` without a valid session (Pages middleware `functions/meet/_middleware.js`); booking tokens and project invites still open it. `POST /api/meet/start` returns 401 without a session unless it carries an invite/booking token. | Fixed now `d0882b2` (verified live: /meet → 302, /meet/?invite → 200, start → 401) |
| Email link scanners (Outlook Safe Links etc.) can open a single-use link before the client does | Later: add a "Confirm sign-in" button page so a GET never uses up the token. |
| Tests for all of the above (`tests/launchAuth.test.mjs`, `tests/adminGuard.test.mjs`) | Fixed now. npm test: 82 pass. |

## 3. Reliability

| Item | Status |
|---|---|
| 404 and 500 pages (noindex) | Done (earlier) |
| API errors return JSON with a plain message; meetings fail to "temporarily unavailable"; storage missing columns fall back (try/catch on every newer column) | Done (earlier) |
| Workers AI / voice failure: meetings fall back to text when voice is unavailable or the daily allowance is used; KV fallback when meeting tables are missing | Done (earlier) |
| Logging: `console.error` on meeting failures | Done. Needs Habib (optional): Pages > verishipped > Settings > Functions > enable Logpush/real-time logs to see errors after launch. |
| Health self-tests in admin (Resend, Stripe, OpenAI, xAI) | Done (earlier) |

## 4. Performance

| Item | Status |
|---|---|
| Images: AVIF + WebP at 1280/1920 widths with `<picture>` | Done (earlier) |
| Largest image: `media/v2/ind-construction-1920.webp` 760 KB / AVIF 637 KB | Later: re-encode at lower quality (target < 300 KB) |
| Caching: `/_astro/*` immutable 1 year; `/media`, `/img`, `/alex-pics` now 7 days + stale-while-revalidate; `/og.png` 1 day | Fixed now `f318ecd` |
| Fonts: self-hosted (Fontsource), main sans preloaded | Done (earlier) |
| JS weight: GSAP + Lenis only on the landing/showcase pages; Lenis off on app pages | Done (earlier) |
| Lighthouse budget script exists (`npm run check:lighthouse`) | Later: run it once after launch on the custom domain |

## 5. SEO

| Item | Status |
|---|---|
| Unique title + description on every page, canonical URL, Open Graph + Twitter card, og.png | Done (earlier) |
| Organization JSON-LD on every page; Service + FAQPage JSON-LD on service pages | Done (earlier) |
| FAQPage JSON-LD on the home page (same questions/answers shown on the page) | Fixed now `f318ecd` |
| sitemap (`/sitemap-index.xml`): now excludes /meet and /alex-options as well as admin/portal | Fixed now `f318ecd` (66 URLs) |
| robots.txt: also disallows /meet and /api/ | Fixed now `f318ecd` |
| X-Robots-Tag noindex on /portal, /admin, /meet | Fixed now `f318ecd` |
| 301s for old URLs (`public/_redirects`) | Done (earlier) |
| Move to custom domain: 301 every pages.dev URL to the same path on the new domain; change canonical/sitemap base | Needs Habib (step 5) + one code change I make on the day (`astro.config.mjs` site, `robots.txt` sitemap line) |
| Google Search Console: verify domain, submit sitemap | Needs Habib (step 5) |

## 6. Accessibility

| Item | Status |
|---|---|
| Skip link, visible focus styles, labelled form fields, alt text on photos, aria labels on icon buttons | Done (earlier) |
| Contrast in light and dark dashboard themes | Done (earlier redesign) |
| Full screen-reader pass | Later |

## 7. Legal and trust

| Item | Status |
|---|---|
| Privacy, Terms, Legal pages; cookie/analytics consent card; contact page (email only, no phone/WhatsApp) | Done (earlier) |
| Privacy page should name processors once live: Cloudflare (hosting, analytics), Resend (email), Google (sign-in), Stripe (payments if on) | Later: I can add this once you confirm which ones you use |
| No fake stats, testimonials or logos; USD only; Alex described as a virtual guide; human team builds | Done |

## 8. Analytics and conversion tracking

| Item | Status |
|---|---|
| First-party page views + conversions in D1 (`/api/track`), only after the visitor accepts the consent card; admin shows them | Done (earlier) |
| Conversion events: brief sent (`conv:brief`), every Meet Alex click (`conv:meet`), Google sign-in click (`conv:google`) | Fixed now `f318ecd` |
| Cloudflare Web Analytics (cookie-free, no consent needed) | Needs Habib (step 6, one toggle) |

## 9. Email deliverability (magic links and notifications)

Provider: **Resend** (already wired: `functions/_lib/util.js` notify()). Today `NOTIFY_FROM` is `onboarding@resend.dev`, which can only deliver to the Resend account owner, so magic links will not reach clients until a domain is verified. Needs Habib (step 1).

## 10. Custom domain + Google sign-in

Needs Habib (steps 3 and 5). Google redirect URIs to register:
- `https://verishipped.pages.dev/api/auth/google/callback`
- `https://valetrace.com/api/auth/google/callback` (and `https://www.valetrace.com/api/auth/google/callback` if www is used)

## 11. Backups

Needs Habib (step 7) before launch and before any migration.

## 12. Pending migrations 0012–0016 (not applied; your decision)

All are additive and idempotent (`CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`). Column adds are written as comments and must only run when the column is missing. Nothing drops, updates or deletes data. The code already works without them (fallbacks), but these features need them to be fully on:

| File | Adds | Feature |
|---|---|---|
| 0012_meeting_tokens | table `booking_join` (+unique index); columns `bookings.join_token_hash`, `bookings.duration` | Private join links for booked meetings |
| 0013_phase4 | tables `approval_comments`, `digest_sends`, `followups`, `lead_scores`, `build_log_flags`, `event_variants`; columns `build_log.internal`, `events.variant` | Approval comments, email digests, follow-ups, lead scoring, A/B variant tracking |
| 0014_handover | tables `project_handover`, `handover_sessions`; columns `projects.feature_map`, `projects.handover_state`, `projects.production_url` | Project handover walkthrough |
| 0015_meetings_v2 | tables `ai_meeting_meta`, `meeting_transcript`, `meeting_invites`, `meeting_notes`, `meeting_actions`, `kb_entries`, `demo_playbooks`, `followup_queue`; columns on `ai_meeting_meta`, `meeting_notes.client_flag` | Alex meetings stored in D1 (today they fall back to KV) and invite links |
| 0016_meetings_v3 | table `followup_events` (+index) | Follow-up history |

Safe way (step 8): backup first, then `wrangler d1 execute --file` one file at a time. Never `wrangler d1 migrations apply`.

## 13. Admin pages

| Item | Status |
|---|---|
| Admin sign-in screen and sidebar now use logo A (`Mark.astro`) instead of the old inline V | Fixed now `f318ecd` (verified live: 3 logo A marks) |

---

## Needs Habib: step by step

**1. Email sending (Resend) — do this first**
1. Sign in at resend.com > Domains > Add domain > `valetrace.com` (or a subdomain such as `mail.valetrace.com`).
2. Add the DNS records Resend shows, in the DNS of the domain: SPF (TXT on the `send` subdomain), DKIM (TXT `resend._domainkey`), the MX record for the `send` subdomain. Also add DMARC: TXT `_dmarc` = `v=DMARC1; p=none; rua=mailto:hello@valetrace.com`.
3. Wait until Resend shows **Verified**. Create an API key (Sending access).
4. Cloudflare dashboard > Workers & Pages > verishipped > Settings > Variables and Secrets > Production: add secret `RESEND_API_KEY`.
5. Tell me, and I change `NOTIFY_FROM` in `wrangler.toml` to `Valetrace <hello@valetrace.com>` (it is a code-level var) and redeploy. Then send yourself a sign-in link to test.

**2. Turn off dev email login (after step 1 works)**
- Same page: delete `DEV_EMAIL_LOGIN` from Production. Redeploy (or tell me).
- If you want it off on verishipped.pages.dev before then, add `PRODUCTION_HOST` = `verishipped.pages.dev` instead. Note: without step 1, nobody can sign in by email after that.

**3. Google sign-in**
1. console.cloud.google.com > create/select a project > APIs & Services > OAuth consent screen: External, app name Valetrace, support email, scopes `openid`, `email`, `profile`. Publish the app (not "Testing"), or only test users can sign in.
2. Credentials > Create credentials > OAuth client ID > Web application.
3. Authorized JavaScript origins: `https://verishipped.pages.dev` (later also `https://valetrace.com`).
4. Authorized redirect URIs: `https://verishipped.pages.dev/api/auth/google/callback` (later also `https://valetrace.com/api/auth/google/callback`).
5. Cloudflare > verishipped > Variables and Secrets > Production: add secrets `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. Redeploy (or tell me).

**4. Admin security**
- Admin > Settings: turn on two-factor (TOTP). Make sure `ADMIN_PASSWORD` is long and random and `ADMIN_EMAIL` is set.

**5. Custom domain**
1. Add `valetrace.com` to Cloudflare (if it is not already there) and switch the nameservers at your registrar.
2. Workers & Pages > verishipped > Custom domains > Set up a custom domain: `valetrace.com`, then `www.valetrace.com`.
3. Redirect old URLs: Cloudflare > Bulk Redirects: `verishipped.pages.dev` → `https://valetrace.com`, 301, keep path and query string, include subdomains off. Also `www.valetrace.com` → `https://valetrace.com` 301.
4. Tell me; I change the site URL in `astro.config.mjs` and the sitemap line in `robots.txt` to valetrace.com so canonicals and the sitemap match.
5. Add the valetrace.com Google redirect URI and origin (step 3).
6. Google Search Console: add the domain property, verify by DNS TXT, submit `https://valetrace.com/sitemap-index.xml`.

**6. Cloudflare Web Analytics**
- Workers & Pages > verishipped > Metrics > Web Analytics > Enable. It is cookie-free, so no consent is needed.

**7. D1 backup (before launch and before step 8)**
On your laptop, in the project folder:
```
npx wrangler whoami            # must show account cf364cc8e68270621613e16a4c17cc0f (hu.habib.ullah), never Pmtracks
CLOUDFLARE_ACCOUNT_ID=cf364cc8e68270621613e16a4c17cc0f npx wrangler d1 export verishipped-db --remote --output backup-verishipped-db-2026-12-17.sql
CLOUDFLARE_ACCOUNT_ID=cf364cc8e68270621613e16a4c17cc0f npx wrangler d1 time-travel info verishipped-db
```
Keep the .sql file and note the bookmark from time-travel (you can restore to it).

**8. Migrations 0012–0016 (your decision)**
Reply "apply migrations" if you want them. With your OK and after step 7, they are applied one file at a time with `npx wrangler d1 execute verishipped-db --remote --file migrations/0012_meeting_tokens.sql` (then 0013 … 0016). The commented column adds run one by one only after `pragma_table_info` shows the column is missing. Never `wrangler d1 migrations apply`.

**9. Dependency audit**
- On your laptop: `npm audit --omit=dev` and send me the summary.
