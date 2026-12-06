# CURSOR_REPORT

## Checklist

### Hard rules
- No `npm run deploy`, `wrangler pages deploy`, or `wrangler d1 … --remote` was run. No secret was uploaded or committed.
- Local `npm test` and `npm run build` only.
- `functions/_lib/ai/identity.js` was not edited. `ALEX_IDENTITY` and `ALEX_DISCLOSURE` are unchanged. Discovery text is a separate export in `functions/_lib/ai/discovery.js` and is appended after the identity block.
- Header, footer, type, and color still come from `src/styles/tokens.css`, `src/components/SiteHeader.astro`, `src/components/SiteFooter.astro`, and `src/layouts/Base.astro`. No per-page copies were added.
- Prices and timelines still come from `src/data/site.ts` and `src/data/services.ts`. The estimator uses the same package min/max, feature weights, and add-on amounts as before.
- Every previous test still passes. One test was added. No existing assertion was deleted or loosened.

### Design
- Shared focus rings and a 44px minimum on `.btn`, `.btn-p`, and `.btn-g` are in `src/styles/system.css`. Choice cards for the estimator reuse that file’s `.choice` pattern. The brief wizard keeps `.opt8`.
- About, work, technologies, guarantee, refer, and resources now use the same numbered editorial sections as the inner pages that already matched the homepage. Book’s form uses the ember surfaces instead of the old accent tokens.
- Service and subcategory pages show the existing process, outcomes, deliverables, fit, stack, and FAQ from `src/data/services.ts`. A “Sample shape” block is labelled as a shape, not a client result.
- The pricing estimator is five steps (type, size, features, add-ons, result) with a progress bar, a breakdown of what moved the range, both CTAs, and the existing “indicative only” line. Step motion uses GSAP and is skipped when reduced motion is on.
- Portal message rows, the milestone timeline, deliverable cards, the progress bar, and the invoice table have hierarchy in `src/pages/portal.astro`. The template logic, demo banner, and read-only demo rules were not changed.

## Fixes
- Alex discovery is now a fixed sequence: goal, must-have versus nice-to-have, users and integrations, a candidate package from the published list, then a summary whose empty lines say “not stated”. It is included in the public chat prompt, the meeting session config, the realtime instructions, and the signed-in project question prompt.
- A project question about invoices or the current milestone is answered from the project record passed into `clientReply`. Amounts are the invoice amounts on that record. A missing approval says nothing is waiting.
- Subcategory “Start a project” links pass `package` and `service` into `/start`.

## Not finished in this pass
- Process, contact, quote, and start already had a real section or wizard. They received the shared focus ring and touch-target rules. They were not redrawn from scratch.
- Industries, legal, privacy, terms, and blog posts were not redrawn.
- Admin received a focus ring on top of the ember surfaces from the earlier pass. It was not rebuilt screen by screen.
- The signed-in portal was not opened against a live D1. The new portal styles are in the markup classes; the data states were not screenshotted.
- Playwright, Lighthouse, and AudioWorklet capture are still not built.
- `npx astro check` was not run. `@astrojs/check` is not installed.

## Commands

- `npm test` — 66 passed, 0 failed. The new test is `discovery stays structured and project answers use the record` in `tests/emberFinish.test.mjs`. No earlier assertion was changed.
- `npm run build` — completed, 72 pages.

## SQL for the reviewer

Unchanged from the previous report. Back up first, once per database, and do not run `migrations/seed/seed_example_project.sql` on production.

## Env vars

Unchanged. See the previous table in git history if a name is needed. No new variable was added.

## Decisions

- Discovery copy lives beside the identity module so the identity strings stay byte-for-byte. Prompts concatenate `ALEX_IDENTITY` and then `ALEX_DISCOVERY`.
- The estimator math is the same size curve, feature weights, add-on min/max, and 20% rush multiplier. The result list is a breakdown of those inputs, not a second price table.
- “Sample shape” on a service page repeats that service’s own outcomes and tagline and says it is not a client result.

## Changed areas

- Pages: `src/pages/about.astro`, `src/pages/work.astro`, `src/pages/technologies.astro`, `src/pages/guarantee.astro`, `src/pages/refer.astro`, `src/pages/resources.astro`, `src/pages/book.astro`, `src/pages/pricing.astro`, `src/pages/portal.astro`
- Services: `src/components/ServiceOffer.astro`, `src/components/CategoryView.astro`, `src/components/SubView.astro`
- Styles: `src/styles/system.css`, `src/styles/admin.css`
- Alex: `functions/_lib/ai/discovery.js`, `functions/_lib/ai/providers.js`, `functions/api/chat.js`, `functions/api/realtime/session.js`, `functions/_lib/phases.js`, `functions/_lib/workflow.js`
- Tests: `tests/emberFinish.test.mjs`
