# Verishipped / Valetrace — cumulative source update

This archive consolidates the current v6 application source, the studio/client workspace refinements, the public-site deep refinement, and the Virtual Employee feature into one project folder.

## Included product areas

- Public marketing site, service pages, pricing, process, examples and resources.
- Admin Studio: CRM, pipeline, clients, proposals, projects, invoices, delivery, analytics, AI assistant and settings.
- Client Portal: project status, milestones, files, messages, approvals, invoices and account settings.
- Three public interactive demo experiences and the read-only client-room demo.
- Existing API, Cloudflare Pages Functions, D1 schema/migrations, Workers AI integration and tests.
- Responsive visual refinements across the public site, admin workspace and client portal.
- Corrected public examples navigation and client demo links.

## Virtual Employee — Alex

- Public route: `/meet`.
- Visitors explicitly consent before a session and transcript are stored.
- Optional name, email and company fields.
- Text conversation with server-side provider adapters for Anthropic, OpenAI and Google Gemini, then the existing Cloudflare Workers AI binding as fallback.
- Browser speech recognition can populate the text composer where supported; browser speech synthesis can read replies aloud. Text is always available.
- Opaque session token; only its hash is stored in D1.
- Transcript and conversation report stored in dedicated tables.
- Completed enquiries can create a CRM lead or append the conversation to an existing lead.
- Optional email notification to the studio.
- Admin Studio → Clients → AI meetings lists sessions and allows transcript review.
- Transcript cleanup is performed opportunistically when the meeting service is used; records older than 12 months are purged.

The Virtual Employee was re-integrated into this cumulative source from the earlier feature specification because its separate archive was not present in the active workspace. It is implemented as part of this project, not left as a detached ZIP.

## Required deployment step for Alex

Apply the additive D1 migration before deploying the feature:

```bash
npx wrangler d1 migrations apply verishipped-db --remote
```

Migration: `migrations/0011_ai_employee.sql`.

Set one or more provider keys as Cloudflare secrets (never as browser variables):

- `ANTHROPIC_API_KEY`
- `OPENAI_API_KEY`
- `GEMINI_API_KEY`

Optional model overrides:

- `ANTHROPIC_MEET_MODEL`
- `OPENAI_MEET_MODEL`
- `GEMINI_MEET_MODEL`

Provider priority: Anthropic → OpenAI → Gemini → Cloudflare Workers AI. Without an available provider, the page and text flow remain available with a limited fallback response.

## Verification performed for this archive

- Automated tests: 40 passed, 0 failed.
- Employee TypeScript: strict type-check passed.
- Admin TypeScript: type-check performed with temporary declarations for unavailable installed packages; existing project-wide type issues/dependency declarations are not fully verified.
- Backend JavaScript syntax checks: passed.
- All main D1 migrations, including 0011, applied to a local SQLite database: passed.
- Virtual Employee stylesheet parsed: 0 CSS parse errors.
- Full Astro production build and browser screenshot QA: not verified because dependencies could not be installed in this environment (npm offline cache missing a package).

## Secrets and local configuration

No production API keys, passwords, account credentials, or `.env` files are included. Configure secrets in Cloudflare or local `.dev.vars` as appropriate.
