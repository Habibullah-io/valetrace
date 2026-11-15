# Public site deep refinement — 2026-11-15

## What changed

### Homepage structure
- Added a persistent proof row beneath the hero actions: fixed scope and price before build, visible progress, and client ownership of code/accounts.
- Added an interactive-examples section that links to the three actual demo routes already present in the repository: Northwind Metrics, Lumen Clinic, and Hearth Café.
- Built responsive CSS interface previews for those examples so visitors can understand each product category before opening it.
- Clearly labelled all examples as fictional concept builds; no client outcomes, conversion rates, or performance metrics are implied.
- Added the Examples anchor to desktop and mobile navigation and corrected section numbering.

### Navigation and demo flow
- Replaced stale `/demo` links with `/portal?demo=client` across pages and reusable components.
- Routed all sample-room links through the portal’s existing `?demo=client` shortcut, which uses the read-only demo start endpoint and session handling.
- Corrected the demo-layout return link to `/#examples`.
- Corrected stale `/#demos` links on the About and 404 pages to `/#examples`.

### Design system
- Kept the existing Geist / Instrument Serif type system and dark-to-warm-paper visual transition.
- Added a three-column example-card system with bespoke visual treatments for SaaS analytics, clinic booking and café commerce.
- Added responsive tablet/mobile layouts and reduced-motion handling.
- Used CSS-drawn previews rather than adding stock imagery or external image dependencies.

## Files changed
- `src/pages/index.astro`
- `src/styles/v6.landing.css`
- `src/pages/portal.astro`
- `src/layouts/Demo.astro`
- `src/layouts/Base.astro`
- `src/pages/about.astro`
- `src/pages/404.astro`
- `src/pages/a.astro`
- `src/pages/b.astro`
- `src/components/landing/Hero.astro`
- `src/components/SampleRoom.astro`
- `package.json`
- `tests/publicExamples.test.mjs`

## Verification
- Automated tests: 34 passed.
- CSS parser: no parse errors.
- Homepage IDs: no duplicate IDs.
- Homepage hash links: all targets exist.
- All three linked demo route files exist.
- `npm run build` and browser screenshot QA remain unverified because dependencies are not installed in this environment.

## Scope protection
No database schema, migrations, authentication rules, proposal logic, payment processing, invoice state, or project workflow logic was changed. The sample-room shortcut reuses the existing read-only client demo endpoint.
