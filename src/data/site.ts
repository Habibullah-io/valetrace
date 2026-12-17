export const site = {
  name: 'Valetrace',
  tagline: 'Fixed-price software you can follow at every step.',
  description: 'Valetrace is a software development company. We design, build and launch websites, web apps, Android and iOS apps, and custom software at a fixed price. You own the code, the hosting and the accounts.',
  email: 'hello@valetrace.com',
};
/** The only place package money is defined. Everything else imports these figures. */
export const rates = { currency: 'USD' as const, hourly: 35, extraPage: 40, depositPct: 50 };
export const usd = (n: number) => '$' + Number(n).toLocaleString('en-US');
export const rangeText = (min: number, max: number) => `${usd(min)}–${usd(max)}`;
/** Payment schedule. Under `threshold` = two parts; at or above = three parts. Percentages sum to 100. */
export const paymentPlans = { threshold: 3000, two: [50, 50], three: [40, 30, 30] } as const; // VT-CONFIRM with Hameed
export const referral = { creditUsd: 50, note: 'Credit applied to your next invoice or care plan once a referred project pays its deposit.' } as const; // VT-CONFIRM
export const paymentTerms = `${paymentPlans.two[0]}% deposit to start, ${paymentPlans.two[1]}% when you approve the staging build. Projects of ${usd(paymentPlans.threshold)} or more: ${paymentPlans.three[0]}% deposit, ${paymentPlans.three[1]}% mid-build, ${paymentPlans.three[2]}% on staging approval.`;
export type Pkg = {
  id: string; slug: string; name: string; short: string; currency: 'USD'; min: number; max: number;
  timeline: string; warranty: string; revisions: string; payments: string;
  summary: string; includes: string[]; ideal: string[]; notIncluded: string[]; exclusions: string[]; faq: [string, string][];
};
const pack = (p: Omit<Pkg, 'id' | 'currency' | 'payments' | 'exclusions'> & { payments?: string }): Pkg => ({
  ...p, id: p.slug, currency: 'USD', payments: p.payments || paymentTerms, exclusions: p.notIncluded,
});
export const packages: Pkg[] = [
  pack({ slug: 'launch-site', name: 'Launch Site', short: 'A fast, professional website for your business.', min: 299, max: 499, timeline: '5–7 days', warranty: '14 days', revisions: 'Two design rounds',
    summary: 'A custom website of up to 5 pages for your business, designed to turn visitors into enquiries, easy for you to edit, and deployed on your own accounts.',
    includes: ['Custom design based on your brand', `Up to 5 responsive pages (extra pages ${usd(rates.extraPage)} each)`, 'Editable content (CMS)', 'Contact and booking forms', 'On-page SEO, sitemap, analytics', 'Tuned for fast loading', 'Deployed to your domain with SSL', 'Handover docs and a walkthrough video', '14-day bug-fix warranty'],
    ideal: ['Service businesses, clinics, salons, consultants', 'Startups that need a professional website', 'Anyone outgrowing a template builder'],
    notIncluded: ['Copywriting beyond light editing (add-on)', 'E-commerce catalogues over 20 products', 'Ongoing care (optional plan, our builds only)'],
    faq: [['Do I need to write the content?', 'It helps if you send the key information. We organise and polish it. Full copywriting is available as an add-on.'], ['Which platform?', 'Whatever suits you: a fast custom-built site, WordPress, Webflow or a headless CMS (a content system separate from the design). The choice depends on how you want to edit it. It is hosted wherever you prefer, in your name.']] }),
  pack({ slug: 'business-site', name: 'Business Website', short: 'A complete 6–12 page site for your business.', min: 600, max: 1200, timeline: '2–3 weeks', warranty: '30 days', revisions: 'Two design rounds',
    summary: 'A full custom business website with all your service pages, enquiry forms, CMS and SEO, designed around your brand and deployed on your own accounts.',
    includes: ['Custom design for every page', '6–12 responsive pages', 'Editable content (CMS)', 'Enquiry and quote forms', 'Blog or news section', 'On-page SEO, sitemap, analytics', 'Speed and accessibility checks', 'Deployed to your domain with SSL', 'Handover docs and a walkthrough video', '30-day bug-fix warranty'],
    ideal: ['Established local and service businesses', 'Firms with several service lines', 'Companies replacing an outdated website'],
    notIncluded: ['Online store over 20 products (see E-commerce)', 'Ongoing care (optional plan, our builds only)'],
    faq: [['Can I add pages later?', `Yes. Extra pages are ${usd(rates.extraPage)} each, quoted in writing first.`], ['Will my team be able to edit it?', 'Yes. You get a login to the content editor (CMS) and a written guide to editing it.']] }),
  pack({ slug: 'ecommerce', name: 'Online store', short: 'An online store on the platform you choose.', min: 800, max: 2000, timeline: '2–4 weeks', warranty: '30 days', revisions: 'Two design rounds',
    summary: 'A complete store with catalogue, checkout and payments, deployed on your own accounts.',
    includes: ['Catalogue, cart and checkout', 'Payments, shipping and tax setup', 'Product import and a short editing guide', 'Order emails and analytics', 'Deployed to your domain with SSL', '30-day bug-fix warranty'],
    ideal: ['Brands moving away from selling on marketplaces', 'Retailers adding online sales', 'Shops that want their own checkout, with no marketplace fees'],
    notIncluded: ['Catalogues over 20 products without a written change', 'Ongoing care (optional plan, our builds only)'],
    faq: [['Shopify or a custom-built store?', 'Whichever you prefer. We set it up in your name.']] }),
  pack({ slug: 'mvp', name: 'MVP Build', short: 'Your first working product, built and launched.', min: 1500, max: 4000, timeline: '3–6 weeks', warranty: '30 days', revisions: 'Three design rounds',
    summary: 'A complete web or mobile MVP with accounts, payments and an admin area, built with widely used technology and launched on hosting in your name.',
    includes: ['Product scoping and a written Blueprint', 'UX/UI design for core screens', 'User accounts and roles', 'Payments and subscriptions (Stripe, PayPal or local gateways)', 'Admin dashboard', 'Email notifications', 'Automated tests and security scans', 'Launched on your own accounts', 'Handover docs and a walkthrough video', '30-day bug-fix warranty'],
    ideal: ['Founders without a technical background who want to test an idea', 'Businesses moving a manual process online', 'Teams needing an internal tool fast'],
    notIncluded: ['Ongoing feature development (quote a Phase 2)', 'App store developer account fees'],
    faq: [['Web or mobile?', 'Both are possible. Web apps are quicker to build. One app for both iPhone and Android sits at the top of the range.'], ['What happens after launch?', 'You get a 30-day bug-fix warranty and complete handoff docs. Further features are quoted as a separate fixed-price phase.']] }),
  pack({ slug: 'ai-product', name: 'AI product', short: 'A new product with an AI assistant or automation built in.', min: 800, max: 2500, timeline: '2–4 weeks', warranty: '30 days', revisions: 'Two design rounds',
    summary: 'A new product with an AI assistant, search or automation built in. It answers from your own content and launches on your accounts.',
    includes: ['Written Blueprint and acceptance checks', 'AI assistant or automation that works from your content', 'Spending limits and a fallback to a person', 'Launched on your own accounts', '30-day bug-fix warranty'],
    ideal: ['Teams with repeat questions', 'Products that need search or summaries', 'New products only, not AI added to an app someone else built'],
    notIncluded: ['Taking over an existing AI app', 'Ongoing AI model fees (billed to your own account)'],
    faq: [['Can you add AI to an app we did not build?', 'No. We build AI features as part of a new product that we design and build from scratch.']] }),
  pack({ slug: 'mobile-app', name: 'Mobile App', short: 'One app for iPhone and Android, built once.', min: 2000, max: 5000, timeline: '5–8 weeks', warranty: '30 days', revisions: 'Three design rounds',
    summary: 'A cross-platform mobile app with accounts, an API and an admin back end, published to the App Store and Google Play under your developer accounts.',
    includes: ['Written Blueprint and clickable design', 'One app for iPhone and Android, built with React Native / Expo', 'Sign-in, user profiles and push notifications', 'API and admin back end', 'Payments or in-app purchases', 'Automated tests on core flows', 'Store listing and submission', 'Handover docs and a walkthrough video', '30-day bug-fix warranty'],
    ideal: ['Businesses whose customers mostly use their phones', 'Startups launching a mobile-first product', 'Companies adding an app to a website we build for them'],
    notIncluded: ['App store developer account fees', 'Ongoing care (optional plan, our builds only)'],
    faq: [['Do I need a Mac or developer account?', 'You need Apple and Google developer accounts in your name. We guide you through setting them up.'], ['Can it share a back end with my website?', 'Yes. If we build both, they can share one back end and admin area.']] }),
];
export const pkg = (id: string) => {
  const found = packages.find((p) => p.id === id || p.slug === id);
  if (!found) throw new Error('Unknown package ' + id);
  return found;
};
export const priceSpan = `${rangeText(pkg('launch-site').min, pkg('mobile-app').max)}`;
export const budgetBands = ['Under $500', '$500–1,500', '$1,500–3,000', '$3,000–5,000', '$5,000+', 'Not sure yet'];
export const estimateAddons: { id: string; name: string; amount: number; weeks: number }[] = [
  { id: 'auth', name: 'User accounts and sign-in', amount: 250, weeks: 1 },
  { id: 'payments', name: 'Online payments', amount: 300, weeks: 1 },
  { id: 'cms', name: 'Editable content (CMS)', amount: 150, weeks: 0.5 },
  { id: 'booking', name: 'Booking / scheduling', amount: 300, weeks: 1 },
  { id: 'dashboard', name: 'Admin dashboard', amount: 450, weeks: 1.5 },
  { id: 'ai', name: 'AI assistant / automation', amount: 500, weeks: 1.5 },
  { id: 'i18n', name: 'Multiple languages', amount: 150, weeks: 0.5 },
  { id: 'integrations', name: 'Connections to other services', amount: 250, weeks: 1 },
  { id: 'seo', name: 'Search engine (SEO) setup and analytics', amount: 100, weeks: 0.5 },
  { id: 'chat', name: 'Live chat / messaging', amount: 300, weeks: 1 },
];
export const serviceGroups: { id: string; name: string; summary: string; href: string; icon: string; packageId: string; points: string[] }[] = [
  { id: 'websites', name: 'Business websites', summary: 'Fast, mobile-first sites that bring in enquiries.', href: '/services/web-development', icon: 'Globe', packageId: 'launch-site', points: ['Custom-designed pages', 'Contact, quote and booking forms', 'SEO basics, analytics, speed tuning', 'Deployed to your hosting and domain'] },
  { id: 'products', name: 'Web apps & MVPs', summary: 'Logins, dashboards, payments, the product itself.', href: '/services/saas-mvp', icon: 'AppWindow', packageId: 'mvp', points: ['Written proposal with acceptance tests', 'Auth, roles, database, admin panel', 'Card or local payment gateways', 'Automated end-to-end tests'] },
  { id: 'mobile', name: 'Mobile apps', summary: 'iOS and Android from one codebase.', href: '/services/mobile-apps', icon: 'Smartphone', packageId: 'mobile-app', points: ['React Native / Expo build', 'Push notifications and offline basics', 'API and admin back end', 'App Store and Play Store submission'] },
  { id: 'shops', name: 'E-commerce stores', summary: 'A storefront on the platform you choose.', href: '/services/ecommerce', icon: 'ShoppingBag', packageId: 'ecommerce', points: ['Catalogue, cart, checkout', 'Payments, shipping and tax set-up', 'Product import and training', 'Order emails and analytics'] },
  { id: 'custom', name: 'Custom software & portals', summary: 'Booking systems, CRMs and internal tools.', href: '/services/custom-software', icon: 'LayoutDashboard', packageId: 'mvp', points: ['Role-based access', 'Files, messages, approvals', 'Reports and exports', 'Integrations with your tools'] },
  { id: 'ai', name: 'AI features, built in', summary: 'Assistants and automation inside a new product.', href: '/services/ai-integration', icon: 'Sparkles', packageId: 'ai-product', points: ['Assistants on your own content', 'Smart search and summaries', 'Document and form automation', 'Spending limits and a fallback to a person'] },
];
export const flagshipIds = ['launch-site', 'business-site', 'mvp', 'mobile-app'];
export const receives: { stage: string; item: string }[] = [
  { stage: 'Brief', item: 'Written summary' },
  { stage: 'Scope', item: 'Numbered Blueprint with one fixed price' },
  { stage: 'Design', item: 'Approved design preview' },
  { stage: 'Build', item: 'Private preview (staging) link and weekly updates' },
  { stage: 'Verify', item: 'Checklist of test results' },
  { stage: 'Launch', item: 'Live product on your hosting' },
  { stage: 'Handover', item: 'Source code, logins and documentation' },
  { stage: 'Warranty', item: 'Bug-fix warranty period' },
];
export const carePlans = [
  { id: 'essential', name: 'Essential', min: 29, desc: 'For sites that mostly stay the same.', items: ['Monthly updates to keep software components and security current', 'Uptime monitoring with alerts', 'Monthly backup check', 'Care report in your client room'] },
  { id: 'growth', name: 'Growth', min: 69, desc: 'For businesses that change content and features.', items: ['Everything in Essential', 'Up to 2 hours of small changes a month', 'Error monitoring, and fixes for problems in our code', 'Email replies within one business day'] },
  { id: 'priority', name: 'Priority', min: 149, desc: 'For web apps with paying customers.', items: ['Everything in Growth', 'Up to 6 hours of changes a month', 'Same-day replies on business days', 'Quarterly performance and security review'] },
];
export const careNote = 'Care plans are only available for products Valetrace designed and built.';
export const addons = [
  { id: 'handoff', name: 'Extra handoff walkthrough (written + recorded)', min: 49, max: 99, desc: 'A live walkthrough and training for you or your developer.' },
  { id: 'warranty', name: 'Extended warranty (+30 days)', min: 79, max: 149, desc: 'Bug fixes only, no new features.' },
  { id: 'copy', name: 'Copywriting', min: 59, max: 149, desc: 'Professional copy for your key pages.' },
  { id: 'integration', name: 'Extra integration (CRM, calendar, API)', min: 79, max: 199, desc: 'Each extra connection to another service you use.' },
  { id: 'analytics', name: 'Analytics & conversion setup', min: 49, max: 99, desc: 'Events, goals and a simple dashboard.' },
];
export const faqs: [string, string][] = [
  ['Where will my site or app be hosted?', 'Wherever you prefer: hosting services such as Vercel, Netlify, AWS or Cloudflare, a shared host or server (VPS) you already pay for, or the App Store and Google Play for mobile apps. We recommend an option for your budget and set it up in your name, so you are never tied to us.'],
  ['After launch, can you make small changes?', `Yes. Small changes after handover cost ${usd(rates.hourly)} per hour and are always priced in writing before we start. Larger features become a new fixed-price phase.`],
  ['How can you deliver so quickly at these prices?', 'Our engineering team reuses well-tested building blocks, writes automated tests and reviews every change. That cuts repetitive work without cutting care: every release still passes automated tests, security scans and a review by an engineer.'],
  ['Do you offer maintenance?', `Yes, for products we built. After the warranty ends, you can choose an optional monthly care plan (from ${usd(carePlans[0].min)}/month) for updates, monitoring and small changes.`],
  ['What if I don\'t like the design direction?', 'You approve the design before any building starts. Each package includes rounds of design changes (two for websites, three for apps and MVPs), and we move on only once you approve the design in writing in your client room.'],
  ['What happens if I want to cancel mid-project?', 'You can cancel at the end of any milestone (a paid stage of the project). You pay only for milestones already completed, any unused part of your deposit is refunded, and you keep all the work, code and files produced so far.'],
  ['What if the scope grows after the Blueprint is signed?', 'Nothing changes without your agreement. Each new request becomes a written change request with its own fixed price and timeline, and work on it starts only after you approve it.'],
  ['How do you keep decisions clear?', 'We keep important decisions in writing: your brief, scope, approvals and project messages stay in your client room and your email. When a live conversation helps more, you can meet Alex, our virtual employee for planning.'],
  ['What counts as a warranty bug?', 'Anything that does not work as described in the signed Blueprint (your written plan). New features or changes are quoted separately at a fixed price.'],
  ['Who owns the code and accounts?', 'You do, from the first commit. Everything is set up in your own code repository, hosting and payment accounts, on the platform you choose: hosting such as Vercel, Netlify, AWS or Cloudflare, your own server, or the App Store and Google Play for mobile apps.'],
  ['How does payment work?', `${paymentTerms} The deposit invoice and the final invoice are separate. An invoice shows as paid only after the payment provider confirms the payment.`],
  ['What if I already have some software?', 'We design and build products from scratch, based on a written plan, at a fixed price. If you need your existing software replaced, we plan that as its own project.'],
  ['How do we communicate?', 'Most communication stays in writing: the chat with Alex, your project brief, messages in your client room, and email. Live conversations are meetings with Alex, our virtual employee for planning, and the notes are saved so every decision is recorded.'],
];
export const steps = [
  { t: 'Brief', title: 'Brief', d: 'You send a written brief. The brief page shows an estimated price range, and we reply within one business day.' },
  { t: 'Scope', title: 'Scope', d: 'You receive a numbered version of your Blueprint: one price, what is included, what is not, and the payment milestones. Once accepted, that version is never edited; any change becomes a new version.' },
  { t: 'Design', title: 'Design', d: 'You approve a design preview before building starts. The approval is saved with your name and the design version.' },
  { t: 'Build', title: 'Build', d: 'You get a link to a private preview (staging) and weekly written updates in your client room.' },
  { t: 'Verify', title: 'Verify', d: 'You receive a checklist of test results. You approve it in your client room before the final invoice is due.' },
  { t: 'Launch', title: 'Launch', d: 'The finished product goes live on your hosting. Handover gives you the source code, logins and documentation, and the bug-fix warranty starts.' },
];
export const homeFaqs: [string, string][] = [
  ['What does a project cost?', `An estimate is a range from the published packages, starting at ${rangeText(pkg('launch-site').min, pkg('launch-site').max)} for a Launch Site. A proposal is one fixed price in writing. Nothing is billed until you accept that proposal.`],
  ['How long does it take?', `Delivery depends on the package: ${pkg('launch-site').timeline} for a Launch Site, ${pkg('mvp').timeline} for an MVP, ${pkg('mobile-app').timeline} for a mobile app. The proposal states the delivery range.`],
  ['How do invoices work?', paymentTerms + '. Paying the deposit does not mark the invoice paid until the payment provider confirms it. The final invoice is the proposal price minus what was actually paid.'],
  ['Who owns the code?', 'You do, from the first commit. The repository, hosting and payment accounts are yours. We do not keep the product on a host you cannot leave.'],
  ['Where do you work?', 'We are a remote team and work with clients worldwide. Invoices are in USD. Most communication stays in writing: your brief, client room messages, chat and email.'],
  ['What is a care plan?', `${careNote} Plans start at ${usd(carePlans[0].min)}/month after the warranty, and only for a product we built.`],
];
export const guarantees = [
  { title: 'Fixed price, in writing', d: 'The price on your signed Blueprint is the price you pay. Any change is priced before work on it starts.' },
  { title: 'Automated test suite', d: 'Automated tests cover the steps that matter, such as sign-up, payments and core actions, and run on every change.' },
  { title: 'Security check', d: 'Automatic scans for outdated components and exposed passwords or keys, plus a manual review of sign-in, user permissions and payments.' },
  { title: 'Bug-fix warranty', d: `${pkg('launch-site').warranty} for a Launch Site, ${pkg('business-site').warranty} for business sites, stores, apps and MVPs. A warranty bug is anything that does not match the accepted Blueprint. A new feature needs a new written quote.` },
  { title: 'You own everything', d: 'The code repository, hosting and account logins are in your name from the first line of code.' },
  { title: 'Clean handoff', d: 'Setup notes, an overview of how the system is built, and a recorded walkthrough, so any developer can continue the work.' },
];

export const deliverables: Record<string, string[]> = {
  'launch-site': ['Live site on your domain', 'Content editor (CMS) login and editing guide', 'Source code in your GitHub account', 'Speed (Lighthouse) and QA report', 'Walkthrough video'],
  'business-site': ['Live site on your domain', 'Content editor (CMS) login and editing guide', 'Source code in your GitHub account', 'SEO + speed report', 'Walkthrough video'],
  'mobile-app': ['Apps in the App Store and Google Play', 'API + admin back end', 'Source code in your GitHub account', 'Test suite', 'Docs, video and 30-day warranty'],
  mvp: ['Written Blueprint and clickable design', 'Production app on your accounts', 'Admin dashboard', 'Test suite + security report', 'Docs, video and 30-day warranty'],
};
export const marketRefs = [
  ['House of MVPs published pricing', 'https://houseofmvps.com/pricing'],
  ['Published MVP prices across agencies', 'https://houseofmvps.com/research/mvp-agency-published-prices-2026'],
  ['Clutch web development pricing guide', 'https://clutch.co/web-developers/pricing'],
];

// ---------- v5 company data ----------
// Fill these in to go live. Empty values render as clearly-marked placeholders.
export const contact = {
  email: 'hello@valetrace.com',
  hours: 'Mon–Fri, 9:00–17:00 Pacific · replies within 1 business day',
  location: 'Remote team · clients worldwide',
  legalName: 'Hameed Ullah, trading as Valetrace', tradingNote: 'Valetrace is a trading name of Hameed Ullah.', // replace with registered entity when incorporated
};
export type Case = { cat: string; ind: string; status: 'Live concept demo' | 'Concept design'; mobile: string; svcs: string[]; screens: [string, string][]; arch: [string, string][]; outcome: string; slug: string; name: string; kind: string; demo?: string; img: string; url: string; summary: string; problem: string; approach: string[]; built: string[]; stack: string[]; measured: [string, string][]; pkg: string; timeline: string };
export const cases: Case[] = [
  { cat: 'Website', ind: 'healthcare', status: 'Live concept demo', mobile: 'v9/m-clinic', svcs: ['web-development', 'ui-ux-design'], screens: [['demo-clinic', 'Booking flow, desktop'], ['v9/code', 'Playwright test for the booking + deposit flow']], arch: [['Frontend', 'Astro static pages, one booking island'], ['API', 'Cloudflare Functions: slots, holds, bookings'], ['Data', 'D1 tables for services, slots, bookings'], ['Payments', 'Stripe deposit with webhook confirmation'], ['Email', 'Resend reminders the day before']], outcome: 'A working booking flow in 3 steps with a perfect mobile Lighthouse score. As a concept, it has no real patients, so we report build metrics only.', slug: 'lumen-clinic', name: 'Lumen Clinic', kind: 'Booking website', demo: '/demos/clinic-booking', img: 'demo-clinic', url: 'lumenclinic.com/book', pkg: 'Launch Site', timeline: '8 working days (planned)',
    summary: 'A physiotherapy clinic that takes bookings by phone wants patients to book, and pay a deposit, online.',
    problem: 'Front-desk staff spend hours a day on the phone confirming slots. No-shows cost the clinic roughly one appointment a day, and the existing template site has no way to take a deposit.',
    approach: ['Map the 4 appointment types and their durations into a slot engine', 'Design a 3-step booking flow that works one-handed on a phone', 'Take a refundable deposit at booking to cut no-shows', 'Send reminders by email the day before'],
    built: ['Service picker with prices and durations', 'Live slot grid with unavailable times greyed out', 'Patient details form with validation', 'Confirmation screen and email template'],
    stack: ['Astro', 'Cloudflare Pages', 'D1', 'Stripe (deposits)', 'Resend'], measured: [['Lighthouse performance (mobile)', '100'], ['Steps to book', '3'], ['Page weight', '34 KB']] },
  { cat: 'Web app', ind: 'saas-tech', status: 'Live concept demo', mobile: 'v9/m-saas', svcs: ['saas-mvp', 'custom-software'], screens: [['demo-saas', 'KPI overview, desktop'], ['v9/arch', 'Reference architecture']], arch: [['Frontend', 'React SPA with code-split routes'], ['Auth', 'Email magic links + workspaces'], ['Data', 'Postgres with row-level tenancy'], ['Billing', 'Stripe Billing, plans and seats'], ['CI/CD', 'GitHub Actions: tests, then deploy']], outcome: 'A demo-ready dashboard with all 4 core flows under automated test. No real customers, so no revenue figures.', slug: 'northwind-metrics', name: 'Northwind Metrics', kind: 'SaaS MVP', demo: '/demos/saas-dashboard', img: 'demo-saas', url: 'app.northwind.io', pkg: 'MVP Build', timeline: '4 weeks (planned)',
    summary: 'A two-person startup needs a working analytics dashboard to put in front of its first ten paying customers.',
    problem: 'The founders have a spreadsheet model and a Figma file. They need accounts, team workspaces, billing and charts that load fast enough to demo live to investors.',
    approach: ['Agree a written spec for the 6 core screens and their acceptance tests', 'Use proven building blocks for auth and billing, and custom code only where it differentiates', 'Ship a staging link in week one and iterate every two days', 'Cover sign-up, invite, upgrade and cancel with automated tests'],
    built: ['KPI overview with MRR, churn and active seats', 'Revenue chart with range switching', 'Plans table and customer list', 'Responsive layout for laptop demos'],
    stack: ['React', 'Postgres', 'Stripe Billing', 'Playwright tests', 'GitHub Actions'], measured: [['Lighthouse performance (mobile)', '100'], ['Core flows under test', '4 / 4'], ['First staging link', 'Week 1']] },
  { cat: 'Website', ind: 'ecommerce', status: 'Live concept demo', mobile: 'v9/m-cafe', svcs: ['web-development', 'ecommerce', 'ui-ux-design'], screens: [['demo-cafe', 'Menu and order-ahead, desktop']], arch: [['Frontend', 'Astro pages, cart island'], ['Menu', 'Editable menu stored in D1'], ['Checkout', 'Stripe Checkout, pickup windows'], ['Ops', 'Order list for staff, email receipts']], outcome: 'Order-ahead in 4 taps with zero platform commission. Concept only, so no sales figures.', slug: 'hearth-cafe', name: 'Hearth Café', kind: 'Ordering website', demo: '/demos/cafe-site', img: 'demo-cafe', url: 'hearth.cafe/order', pkg: 'Launch Site', timeline: '7 working days (planned)',
    summary: 'A neighbourhood café wants customers to order ahead for pickup without paying a 30% delivery-app commission.',
    problem: 'Morning queues are out the door, and the delivery apps take a large share of every order. The owner wants a simple, beautiful menu that staff can update themselves.',
    approach: ['Design a menu that reads well on a phone held in one hand', 'Keep the cart visible and editable at all times', 'Offer pickup times in 15-minute windows', 'Hand over a menu editor the staff can use without training'],
    built: ['Categorised menu with prices', 'Sticky order summary with quantity controls', 'Pickup-time selector', 'Order confirmation flow'],
    stack: ['Astro', 'Cloudflare Pages', 'D1', 'Stripe Checkout'], measured: [['Lighthouse performance (mobile)', '100'], ['Taps to order', '4'], ['Commission', '0% (card fees only)']] },

  { slug: 'ledgerly', name: 'Ledgerly', kind: 'Fintech web app', cat: 'Web app', ind: 'finance', status: 'Concept design', img: 'v9/ledgerly', mobile: 'v9/m-ledgerly', url: 'app.ledgerly.io', pkg: 'MVP Build', timeline: '5 weeks (planned)', svcs: ['custom-software', 'saas-mvp', 'ui-ux-design'],
    summary: 'Invoicing and cash-flow for small agencies: send invoices, get paid by card or bank transfer, and see who owes what.',
    problem: 'Agencies track invoices in spreadsheets and chase late payments by hand. They need one place to issue invoices, take payment and see overdue balances.',
    approach: ['Model invoices, customers and payments with an auditable ledger', 'Design an overview that answers "how much cash is coming in" in one glance', 'Automate polite reminders for overdue invoices', 'Export everything to CSV for the accountant'],
    built: ['Cash overview with collected, outstanding and overdue', '12-month cash-in vs cash-out chart', 'Invoice list with status pills', 'Mobile summary for founders on the go'],
    stack: ['Next.js', 'Postgres', 'Stripe', 'Resend', 'Playwright'], measured: [['Core screens designed', '6'], ['Planned flows under test', '5'], ['Planned timeline', '5 weeks']],
    screens: [['v9/ledgerly', 'Cash overview, desktop']], arch: [['Frontend', 'Next.js app router'], ['Ledger', 'Postgres double-entry tables'], ['Payments', 'Stripe card + bank transfer'], ['Jobs', 'Reminder emails on a schedule']], outcome: 'A concept design with a scoped build plan. Not built or launched yet, so there are no measured results.' },
  { slug: 'parcelpath', name: 'ParcelPath', kind: 'Logistics dashboard + driver app', cat: 'Mobile app', ind: 'saas-tech', status: 'Concept design', img: 'v9/parcelpath', mobile: 'v9/m-parcelpath', url: 'dispatch.parcelpath.app', pkg: 'MVP Build', timeline: '6 weeks (planned)', svcs: ['mobile-apps', 'custom-software'],
    summary: 'Live dispatch for a regional courier: a web map for dispatchers and a phone app customers use to track their parcel.',
    problem: 'Dispatchers juggle a radio log and a whiteboard to know where vans are. Customers have no idea when a parcel will arrive.',
    approach: ['Stream vehicle positions to a live map', 'Flag at-risk routes before they are late', 'Give customers a tracking screen with an honest ETA', 'Keep the driver flow to two taps per stop'],
    built: ['Live map with route lines and stop markers', 'Active routes panel with progress', 'On-time and delay KPIs', 'Customer tracking screen on mobile'],
    stack: ['React', 'React Native', 'Workers + Durable Objects', 'Postgres', 'Mapbox'], measured: [['Core screens designed', '7'], ['Apps', 'Web + iOS/Android'], ['Planned timeline', '6 weeks']],
    screens: [['v9/parcelpath', 'Live dispatch, desktop']], arch: [['Driver app', 'React Native, background location'], ['Realtime', 'Durable Objects per route'], ['Web', 'React dispatch map'], ['Data', 'Postgres + PostGIS']], outcome: 'A concept design with a scoped build plan. Not built or launched yet, so there are no measured results.' },
  { slug: 'learnloop', name: 'LearnLoop', kind: 'E-learning platform', cat: 'Web app', ind: 'education', status: 'Concept design', img: 'v9/learnloop', mobile: 'v9/m-learnloop', url: 'learnloop.academy', pkg: 'MVP Build', timeline: '5 weeks (planned)', svcs: ['saas-mvp', 'web-development', 'ui-ux-design'],
    summary: 'A course platform for a training company: video lessons, progress tracking, quizzes and certificates.',
    problem: 'Courses live in scattered video links and PDFs. Learners lose their place and the company cannot see who finished what.',
    approach: ['Structure courses into lessons, quizzes and assignments', 'Resume exactly where the learner left off', 'Issue certificates automatically on completion', 'Give admins completion reports per cohort'],
    built: ['Course library with progress', 'Weekly study chart', 'Up-next agenda', 'Mobile continue-learning screen'],
    stack: ['Astro', 'React', 'D1', 'Stream video', 'Stripe'], measured: [['Core screens designed', '6'], ['Planned flows under test', '6'], ['Planned timeline', '5 weeks']],
    screens: [['v9/learnloop', 'Learner dashboard, desktop']], arch: [['Frontend', 'Astro + React islands'], ['Video', 'Adaptive streaming with signed URLs'], ['Data', 'Progress events in D1'], ['Certificates', 'PDF generated on completion']], outcome: 'A concept design with a scoped build plan. Not built or launched yet, so there are no measured results.' },
  { slug: 'keystone-homes', name: 'Keystone Homes', kind: 'Real estate listings', cat: 'Website', ind: 'real-estate', status: 'Concept design', img: 'v9/keystone', mobile: 'v9/m-keystone', url: 'keystonehomes.com/search', pkg: 'MVP Build', timeline: '4 weeks (planned)', svcs: ['web-development', 'custom-software', 'ui-ux-design'],
    summary: 'A property search site for a brokerage: map search, saved homes and enquiry by message.',
    problem: 'The brokerage depends on portals that charge per lead and bury its listings. It wants its own fast, searchable site.',
    approach: ['Map and list search that stay in sync', 'Fast filters for price, beds and type', 'Saved searches with email alerts', 'Enquiries by message, routed to the right listing'],
    built: ['Split list + map search', 'Listing cards with status tags', 'Area market snapshot', 'Mobile search with map'],
    stack: ['Next.js', 'Postgres + PostGIS', 'MapLibre', 'Cloudflare Images'], measured: [['Core screens designed', '5'], ['Planned flows under test', '4'], ['Planned timeline', '4 weeks']],
    screens: [['v9/keystone', 'Map search, desktop']], arch: [['Frontend', 'Next.js with server rendering for SEO'], ['Search', 'PostGIS bounding-box queries'], ['Media', 'Responsive images via CDN'], ['Alerts', 'Saved-search emails']], outcome: 'A concept design with a scoped build plan. Not built or launched yet, so there are no measured results.' },
  { slug: 'cartwise', name: 'Cartwise', kind: 'E-commerce storefront', cat: 'Website', ind: 'ecommerce', status: 'Concept design', img: 'v9/cartwise', mobile: 'v9/m-cartwise', url: 'cartwise.shop', pkg: 'Launch Site', timeline: '3 weeks (planned)', svcs: ['ecommerce', 'web-development', 'ui-ux-design'],
    summary: 'A direct-to-consumer store for an accessories brand, with a fast catalog and a one-page checkout.',
    problem: 'The brand sells mostly through marketplaces that take a large cut. It wants its own store that loads instantly on phones.',
    approach: ['Design a catalog that feels like a magazine', 'Keep the cart visible on desktop', 'One-page checkout with wallets', 'Hand over product editing to the team'],
    built: ['Campaign hero and best sellers', 'Product cards with ratings', 'Persistent cart panel', 'Mobile catalog'],
    stack: ['Shopify Hydrogen', 'Stripe', 'Algolia'], measured: [['Core screens designed', '5'], ['Planned flows under test', '4'], ['Planned timeline', '3 weeks']],
    screens: [['v9/cartwise', 'Storefront, desktop']], arch: [['Storefront', 'Hydrogen on the edge'], ['Catalog', 'Shopify Storefront API'], ['Search', 'Algolia instant search'], ['Checkout', 'Wallets and cards']], outcome: 'A concept design with a scoped build plan. Not built or launched yet, so there are no measured results.' },
  { slug: 'opsdesk-ai', name: 'OpsDesk AI', kind: 'AI support inbox', cat: 'AI', ind: 'saas-tech', status: 'Concept design', img: 'v9/opsdesk', mobile: 'v9/m-opsdesk', url: 'app.opsdesk.ai', pkg: 'MVP Build', timeline: '5 weeks (planned)', svcs: ['ai-integration', 'saas-mvp', 'custom-software'],
    summary: 'A support inbox where AI drafts grounded replies from order data and the knowledge base, and agents approve them.',
    problem: 'A growing store answers the same "where is my order" questions all day. Generic chatbots make things up, so they need drafts grounded in real data.',
    approach: ['Retrieve order and carrier data before drafting', 'Show sources and confidence on every draft', 'Keep a human approve step for every reply', 'Measure first-response time and AI resolution rate'],
    built: ['Inbox with AI-draft status', 'Suggested reply with sources', 'Approve, edit or regenerate', 'Mobile approve-on-the-go screen'],
    stack: ['React', 'Workers AI', 'Vectorize', 'D1', 'Email routing'], measured: [['Core screens designed', '5'], ['Planned flows under test', '5'], ['Planned timeline', '5 weeks']],
    screens: [['v9/opsdesk', 'AI suggested reply, desktop']], arch: [['Ingest', 'Email + chat into one thread model'], ['Retrieval', 'Vectorize over help docs + order lookups'], ['Model', 'Workers AI with grounded prompts'], ['Guardrails', 'Human approval, audit log']], outcome: 'A concept design with a scoped build plan. Not built or launched yet, so there are no measured results.' },
];

export const docs = [
  { file: '/docs/sample-spec.pdf', title: 'Sample Blueprint (written plan)', d: 'How the scope, the checks it must pass, the price and the milestones are written down before work starts.', size: 'PDF' },
  { file: '/docs/handover-checklist.pdf', title: 'Launch & handover checklist', d: 'The 40-point list every project is checked against before launch.', size: 'PDF' },
];
