# VeriShipped v5: harsh audit and gap list

Benchmarks: Linear, Vercel, Stripe, Basement, Rauno (craft), plus beecreative.pk, webdesignislamabad.com.pk and b12.io (market).
The 0–10 scores are an editorial judgment of "would a cautious buyer trust this and pay?". v4 is the before; v5 is what is live now.

| Page / area | v4 | v5 | v4 gaps (harsh) | What v5 did |
|---|---|---|---|---|
| Home | 5 | 8.5 | Shouting all-caps "Built. Tested. Shipped." over a WebGL texture; agency cliché; mono everywhere; no proof of a real person; packages buried; GSAP + Lenis + WebGL weight | Calm two-tone headline with a plain-English promise; brief box that pre-fills /quote; a real product frame (client portal); an honest "built on" stack row instead of fake logos; why-us, packages, process, concept work, founder, FAQ |
| Light/dark | 4 | 8.5 | Dark only; light mode was an afterthought | Light by default, refined dark mode, system-aware, persisted toggle |
| Trust/reality | 3 | 8 | Implied clients that don't exist; no founder; no legal pages; no contact details; "studio" with no people | Concept work clearly labelled; Founder section (photo placeholder); privacy + terms; contact page with hours, legal name and placeholder WhatsApp/phone; sample docs marked SAMPLE |
| Pricing | 6 | 9 | Ranges without explanation; no comparison | Cards, a live estimator that hands off to /quote, a comparison table, USD/PKR toggle |
| Services | 6 | 8.5 | Thin copy | Per-package includes, not-included, ideal-for, FAQ, CTA |
| Work | 4 | 8 | Screenshots only; reads as fake | 3 concept case studies (problem, approach, built, stack, measured numbers verified by Lighthouse on the live demo), each with a "concept" notice |
| Process | 5 | 8.5 | Steps with no artefacts | Steps plus downloadable sample audit (8 pages), spec (3) and handover checklist (40 points) |
| About | 3 | 8 | Generic | Founder story, principles, typical studio vs VeriShipped table (beats the PK references on fixed price, ownership, tests, speed) |
| Quote / Book / Contact | 6 | 8.5 | Weak validation and states | Inline errors, busy/empty/error/success states, pre-fill, slot picker with aria-pressed |
| Portal | 6 | 8 | Blank flash while loading | Skeleton boot, failure state, status pills |
| Blog | 5 | 8 | No search; blank on load | Search with the `/` shortcut, empty state, post skeleton and error states |
| 404 / 500 | 2 | 8 | Default | Branded pages with routes back |
| AI chat | 2 | 8.5 | "Pathetic": tiny box, plain text, no states | Launcher, 420×680 panel with expand, full-screen sheet on mobile, welcome chips, markdown, streaming fade and shimmer, timestamps, copy, package/booking/lead/estimate cards (bookings work in-chat), error + retry, persistence, Ctrl/Cmd+K, Esc, focus management, aria-live, follow-up chips, deterministic card fallbacks |
| Café demo | 4 | 8.5 | Unstyled (scoped-CSS bug) | Fully redesigned menu, cart and mobile bar |
| Emails | 3 | 7.5 | Plain text | Branded HTML + text template; client confirmation with a "Book a call" CTA (sends once Resend is configured) |
| Privacy/consent | 2 | 8.5 | None | Cookie banner; first-party analytics only after "Accept" |
| Performance | 6 | 10 | WebGL/GSAP/Lenis; heavy first load | ~3.5 KB of JS on first load (chat lazy-loads on intent); Lighthouse 100 on every page tested, mobile LCP median 1.2 s, CLS 0 |
| Accessibility | 6 | 9.5 | Contrast and ARIA gaps | Lighthouse accessibility 100 on all tested pages (after fixing orange-button and accent contrast and the café ARIA role) |

## Still below the best references (honest)
- No real clients, testimonials or logos yet. That's the biggest trust gap against beecreative.pk and webdesignislamabad.com.pk, which show years of portfolio work.
- No founder photo yet (placeholder slot at /img/hameed.webp).
- No custom domain. *.pages.dev looks less established than a .com/.pk.
- WhatsApp and phone are placeholders. Pakistani buyers expect WhatsApp first.
- Emails, payments and file storage need keys (see the README).
- Craft polish (Linear/Rauno-level motion and illustration) is deliberately restrained in favour of speed.
