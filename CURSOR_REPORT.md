# CURSOR_REPORT

## Checklist

### Hard rules
- No push, deploy, remote D1 command, or secret upload was run. Local `npm test` and `npm run build` only.
- Meeting starts insert into `ai_meeting_meta` (`functions/_lib/meetings.js`, `openMeeting`). `migrations/0015_meetings_v2.sql` no longer creates `ai_meetings` or `ai_meeting_messages`.
- `.gitignore` already lists `.env`, `.dev.vars`, `.dev-credentials.txt`, `.admin-password`, and `.wrangler`.
- Banned-phrase coverage: existing `tests/alexMeeting.test.mjs` plus `tests/emberFinish.test.mjs` (`every Alex prompt carries the shared identity`, `deleted stylesheets are not imported`).
- Home prices and timelines come from `src/data/site.ts` and `src/data/landing.ts`. The hero pill is labelled "Sample project".
- "PM Track" appears only in `migrations/seed/seed_example_project.sql`.

### Design
- Ember tokens: `src/styles/tokens.css`. Components and the home system: `src/styles/system.css`.
- One header and footer: `src/components/SiteHeader.astro`, `src/components/SiteFooter.astro`, used from `src/layouts/Base.astro`. Home is `src/pages/index.astro` with the nine sections in section 2.D order.
- System map: `src/scripts/system-map.ts`. Motion: `src/scripts/motion.ts` (GSAP, ScrollTrigger, Lenis, reduced-motion and low-core fallback).
- FAQ copy, including "Who actually builds my project?" and "Is Alex a real person?", is in `src/data/landing.ts`.
- Alex identity: `functions/_lib/ai/identity.js`, included by chat, realtime session, providers, handover, and phases.
- Retired stylesheets deleted: `chrome.css`, `v6.css`, `v11.css`, `v13.css`, `v15.css`, `landing.css`, `blueprint.css`, `v6.landing.css`, `global.css`. `Slots.astro` deleted. About uses a "How we prove it" block.
- Inner pages inherit the Ember tokens through `Base.astro`. They were not redrawn one by one to the reference HTML.

### Fixes
- Meeting secret, ignored client `project` id, server-computed minutes, text `/api/meet/reply`, studio-wide KB `project_id` default 0, price-guard shorthand, and generic 503s are in `functions/_lib/meetings.js`, `functions/_lib/ai/guard.js`, and `migrations/0015_meetings_v2.sql`.
- `/start` inline script no longer contains TypeScript `as` (`src/pages/start.astro`).
- `sample-demo.astro` moved under `src/pages/_internal/` so Astro does not publish it.

### Not finished in this pass
- Playwright e2e, Lighthouse 95, AudioWorklet capture/playback, the full call-style `/meet` room, admin Alex screens, and the Browser Run screenshot fallback are not built. CI runs `npm test` and `npm run build` on `master` and `main`. It does not run e2e or Lighthouse yet.
- `npx astro check` was not run. `@astrojs/check` is not installed.

## Commands

- `npm test` — 65 passed, 0 failed.
- `npm run build` — completed, 51 pages. After `sample-demo.astro` was moved, that route is no longer generated. Rebuild before deploy.

## SQL for the reviewer

Back up first, once per database:

```
npx wrangler d1 export verishipped-demo --remote --output backup-demo.sql
npx wrangler d1 export verishipped-db --remote --output backup-db.sql
```

Then, demo database first, then production:

```
npx wrangler d1 execute verishipped-demo --remote --file migrations/0012_meeting_tokens.sql
npx wrangler d1 execute verishipped-demo --remote --file migrations/0013_phase4.sql
npx wrangler d1 execute verishipped-demo --remote --file migrations/0014_handover.sql
npx wrangler d1 execute verishipped-demo --remote --file migrations/0015_meetings_v2.sql
npx wrangler d1 execute verishipped-demo --remote --file migrations/0016_meetings_v3.sql
npx wrangler d1 execute verishipped-db --remote --file migrations/0012_meeting_tokens.sql
npx wrangler d1 execute verishipped-db --remote --file migrations/0013_phase4.sql
npx wrangler d1 execute verishipped-db --remote --file migrations/0014_handover.sql
npx wrangler d1 execute verishipped-db --remote --file migrations/0015_meetings_v2.sql
npx wrangler d1 execute verishipped-db --remote --file migrations/0016_meetings_v3.sql
```

Do not run `migrations/seed/seed_example_project.sql` on production. It is a local example only.

## Env vars

| Name | Required | Purpose | Default |
|---|---|---|---|
| XAI_API_KEY | Required for xAI voice and text | xAI API key | none |
| AI_VOICE_PROVIDER | Optional | `xai`, `openai`, `mock`, or `none` | xAI when the key exists |
| AI_TEXT_PROVIDER | Optional | `xai`, `openai`, `anthropic`, `workers`, `mock` | provider order in `providers.js` |
| XAI_TEXT_MODEL | Optional | Text model | `grok-4.7` |
| XAI_VOICE_MODEL | Optional | Voice model | `grok-voice-latest` |
| XAI_VOICE | Optional | Voice name | `eve` |
| MEET_DAILY_CENTS | Optional | Daily voice spend cap | 5000 |
| MEET_MONTHLY_CENTS | Optional | Named for a monthly cap. Not enforced yet | none |
| MEET_IP_SALT | Optional | Hashing material for rate limits | none |
| ADMIN_PASSWORD | Required for admin | Admin bearer password | none |
| ADMIN_EMAIL | Optional | Must match `x-admin-email` when set | none |
| RESEND_API_KEY | Optional | Sends approved follow-ups | skipped when empty |
| NOTIFY_FROM | Optional | From address | none |
| NOTIFY_TO | Optional | Default recipient | none |
| SITE_URL | Optional | Canonical origin | `https://valetrace.com` |
| OPENAI_API_KEY / OPENAI_MODEL | Optional | OpenAI text or voice | none |
| ANTHROPIC_API_KEY / ANTHROPIC_MODEL | Optional | Anthropic text | none |
| BROWSER | Optional binding | Not wired | commented out |
| Stripe, Turnstile, Twilio | Unchanged | Payments, bot check, SMS | none |

## Bindings

R2 `FILES` and Browser Run `BROWSER` stay commented out in `wrangler.toml`.

## Decisions

- The approved HTML is in `docs/design/final-ember/`. The home page follows that section order. Inner pages keep their existing markup and pick up Ember tokens, type, buttons, and the shared header and footer.
- The existing homepage test was updated because it required the removed "THE DELIVERY SYSTEM" block. Portal and admin demo-button assertions were kept.
- `crypto.subtle.timingSafeEqual` is not available in this Node test runtime, so the meeting secret compare is a fixed-length XOR loop.
- Real xAI voice, barge-in, echo cancellation, and iOS Safari were not exercised. There is no live key in this workspace.

## Changed areas

- Design: `src/styles/tokens.css`, `src/styles/system.css`, `src/components/SiteHeader.astro`, `src/components/SiteFooter.astro`, `src/layouts/Base.astro`, `src/pages/index.astro`, `src/scripts/motion.ts`, `src/scripts/system-map.ts`
- Copy: `src/data/landing.ts`, `src/data/site.ts`, `src/data/services.ts`, `src/pages/about.astro`, `src/pages/book.astro`, `src/pages/privacy.astro`, `src/pages/quote.astro`, `src/pages/meet.astro`, marketing and admin draft labels
- Meetings: `functions/_lib/meetings.js`, `functions/_lib/ai/identity.js`, `functions/_lib/ai/providers.js`, `functions/_lib/ai/tools.js`, `functions/_lib/ai/guard.js`, `functions/api/chat.js`, `functions/api/realtime/session.js`, `functions/_lib/handover.js`, `functions/_lib/phases.js`, `migrations/0015_meetings_v2.sql`, `migrations/0016_meetings_v3.sql`, `migrations/seed/seed_example_project.sql`
- Tests and CI: `tests/emberFinish.test.mjs`, `tests/alexExperience.test.mjs`, `tests/alexMeeting.test.mjs`, `.github/workflows/quality.yml`, `.env.example`
