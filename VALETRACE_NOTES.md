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

`valetrace/phase-2` adds the build log, the signed GitHub webhook, optional repo provisioning, and the staging approval gate. The portal has a Build log tab (the old Live tab still opens it) and hides the marketing footer and public chat. The approval room, mobile readiness screen, and admin workspace sub-tabs are still to come. Phase 3 (concierge drafts, triage, capacity, referrals, homepage rebuild) is not in this branch yet.

## Questions

None yet. Contradictions between this spec and the code will be marked `// VT-QUESTION:` here.
