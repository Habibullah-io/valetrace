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

## Questions

None yet. Contradictions between this spec and the code will be marked `// VT-QUESTION:` here.
