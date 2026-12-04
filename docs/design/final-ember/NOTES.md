# final-ember: landing page audit

Open `index.html` in a browser. It loads `../_assets/`, so keep both folders side by side under `docs/design/`.

## Final section order
Hero with the live system map → 01 Why us → 02 What we build → 03 AI development → 04 How it works → 05 Pricing → 06 Meet Alex (virtual employee for client meetings) → 07 FAQ → 08 Start → footer.

## Added (what a buyer needs that was missing)
- **Live system map in the hero.** In one interactive picture it shows the whole delivery path, run by our team: Your idea → Discovery → Blueprint → Design → Build → QA & tests → Launch → Support, with a "You get" output for each step. Alex appears only as a small optional satellite next to Discovery, labelled "Virtual employee · optional".
- **"You get …" on every process step.** The concrete deliverable for each stage, taken from `site.ts` `receives`.
- **"Every package includes" box under pricing.** The handover checklist: Blueprint, design preview, staging link, tests and QA, your own accounts, code, logins and docs.
- **Proof line under Why us.** Links to the live concept demos, the guarantee and a sample client room: verifiable proof without fake logos or reviews.
- **FAQ "Is Alex a real person?"** Answers honestly: Alex is our virtual employee for client meetings, an AI assistant that hands everything to the team and does not build or write code.
- **FAQ "Who actually builds my project?"** Our engineering team: designers, developers and QA, with one person accountable for delivery.
- **Provider-neutral AI-models answer.** The FAQ answer no longer names specific vendors.
- **One clear CTA path.** Primary "Start a project" (to `/start`), secondary "Meet Alex · Virtual employee" (to `/meet`), and a final one-line prompt form plus email.
- **Accessibility.** Skip link, visible focus ring, keyboard-focusable map nodes with tooltips, and `aria-live` on the map log and Alex captions.

## Removed (redundant or filler)
- **Hero delivery panel.** The system map replaces it and says more.
- **Hero proof row and the separate statement/proofs section.** They repeated the guarantees, so both are merged into one "Why us" grid of four commitments.
- **Separate guarantees section.** Merged into Why us.
- **Mock UIs inside service cards, and service prices.** Pricing owns the numbers once. The services section stays scannable.
- **Three-tab AI demo.** Replaced by one sample agent flow and six capability bullets, which is faster to read.
- **Per-step process artwork.** Replaced by one numeral and one deliverable per step.
- **Marquee and giant footer wordmark.** Decoration with no message.
- **"How do we talk" FAQ.** Covered by Why us and the Alex FAQ.
- **Extra CTA prompts.** Only one prompt form remains, at the end.

## Positioning: a software company built by people
Valetrace reads as a software development company. A human engineering team designs, builds, tests and ships every project. AI development is a **service we build into client products**, not how we deliver. Nothing on the page says or implies that AI builds, writes or tests our work.

- **Alex is our virtual employee for client meetings.** Alex takes client meetings and live demos, answers questions, takes feedback notes with consent, and hands everything to the team. Alex does not build anything or write code. If a client asks, Alex says our engineering team builds the project.
- **Map stages changed.** The "AI agents" stage is gone, and Alex is no longer a pipeline node. The new stages are Your idea, Discovery, Blueprint, Design, Build, QA & tests, Launch and Support, and every tooltip names the team ("Our engineers build…"). The FIX + RE-RUN loop now runs QA & tests → Build.
- **"Discovery", not "Discovery call".** The master prompt bans "discovery call" and human call booking, so the stage is a written brief built from our questions. Alex can take an optional first meeting.
- **Copy changed:**
  - Eyebrow: "Software development company".
  - H1: "Software, built by engineers, in the open."
  - Why-us 03: "Built and checked by people".
  - Services: "One team, idea to launch".
  - AI section: "AI features, built into your product", with the sample flow labelled "Example client feature".
  - Process: "Six steps, run by our team".
  - Alex section: "Meet Alex, our virtual employee".
  - Footer: "Built by engineers".
- **Alex demo script** (`_assets/alex.js`):
  - Alex introduces itself as "Valetrace's virtual employee for client meetings. I'm an AI."
  - Alex describes the client's feature as something "our engineers build".
  - Alex ends by handing its notes to the engineering team.
