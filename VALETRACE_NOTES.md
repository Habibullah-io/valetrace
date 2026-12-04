# Valetrace notes

Working branch: `valetrace/phase-1` (then `valetrace/phase-2`, `valetrace/phase-3`).
Baseline commit: `053db54` ("Phase H: fix the pricing estimator and the headline accessibility check.").

## Decisions

- A Blueprint is a `proposals` row with `kind = 'blueprint'`. There is no `blueprints` table.
- Projects are created only by `provisionWorkspace()`. Legacy `acceptProposal()` calls that function with `{ legacy: true }`.
- Money stays whole USD. Payment splits and the referral credit live in `src/data/site.ts` (`paymentPlans`, `referral`). Callers pass `plans` into workflow code so tests do not import `site.ts`.
- `VT-CONFIRM` defaults until Hameed says otherwise: 40/30/30 at $3,000, referral credit $50, capacity warning at 10 active projects, client GitHub permission `pull`.
- Paid model ids are not hard-coded. Anthropic and OpenAI run only when both the API key and the model env var are set. Otherwise Workers AI is used.
- New SQL is wrapped so the app still runs before migration `0010` is applied. Do not run `wrangler d1 migrations apply`. Do not deploy from this repo session.

## Phase 1

Foundation is on `valetrace/phase-1`: brand, migration `0010`, blueprint lifecycle, `provisionWorkspace()`, admin blueprint drafting, the portal discovery card, and the public rebrand. Legacy proposals still accept the old way.

## Phase 2

`valetrace/phase-2` has the build log, the signed GitHub webhook, optional repo provisioning, the staging approval gate, the approval room, mobile readiness, and the admin project drawer (Blueprint through GitHub). Demo sample rows live in `migrations/demo/0010_valetrace_demo_seed.sql` and are for the demo database only.

## Phase 3

The concierge drafts change requests and never sends them. A sent draft becomes one message and one change request. Triage, capacity, and referrals are in admin. Launching a project asks for one review. The homepage opens with the sample room, the numbered service stack, the workflow switcher, and the fairness rules. `/demo` redirects to the read-only portal.

## Phase 4

Client pipeline, build log, approval comments, draft change requests and the digest live in `functions/_lib/phase4.js`. Go-live checks live in `functions/_lib/golive.js`. Alex's objection and readiness rules live in `functions/_lib/alex4.js`. Apply `migrations/0013_phase4.sql` by hand. The app still runs if that file has not been applied.

## Handover walkthrough

`getHandoverContext()` in `functions/_lib/handover.js` loads the blueprint, the client-visible build log, approved scope changes, and `projects.feature_map`. The map is generated once at handover and can be corrected in Admin → Projects. Launch calls `markReadyForHandover()`. The client room links to `/portal/[project]/handover`, which 302s to `/portal/handover/?project=ID`. Apply `migrations/0014_handover.sql` by hand. The app still runs if it has not been applied.

## Questions

- Home keeps its own header markup because `v6.landing.css` and the inner-page stylesheets set different `body` rules. Tokens and the accent `#ff5a1f` are shared through `src/styles/system.css`. Deleting `chrome.css`, `v11.css`, `v13.css` and `v15.css` would unstyle the inner pages, so they stay until those rules are folded into the system file.
- Alex voice uses the xAI ephemeral token in the browser (`wss://api.x.ai/v1/realtime`). Tool calls are checked again on `POST /api/meet/tool`. A server-side audio relay would need a Durable Object, which this Pages project does not have.
- `0011_ai_employee.sql` is not in this folder. New files are `0012_meeting_tokens`, `0013_phase4`, `0014_handover` and `0015_meetings_v2`. Run `node scripts/apply-guarded-migration.mjs --local` to prove they apply twice. Do not run `wrangler d1 migrations apply`.
- R2 `FILES` is commented out in `wrangler.toml` until the bucket exists. Uploads stay on the D1 path.
- GitHub was not updated. This folder is the saved copy.
