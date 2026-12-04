import { carePlans, packages, paymentPlans, pkg, rates, site, usd } from './site';

/** Shared copy for the two landing concepts (`/` and `/b`). USD only, worldwide. */
export const L = {
  name: site.name,
  email: site.email,
  oneLiner: 'Software, built in the open.',
  sub: 'Websites, web and mobile apps, custom software and AI products. One fixed price in writing, every step live in your own client room, and the code is yours from the first commit.',
};

export type Svc = { n: string; id: string; title: string; kicker: string; desc: string; points: string[]; from: number; href: string; time: string };
export const services: Svc[] = [
  { n: '01', id: 'ai', title: 'AI products', kicker: 'LLM apps · Agents · RAG', desc: 'Assistants, agents and automations we build into your product, grounded on your data, with your people approving what matters.', points: ['LLM apps and copilots', 'Agents and workflow automation', 'Chatbots and support assistants', 'RAG and knowledge search', 'AI features inside your app'], from: pkg('ai-product').min, href: '/services/ai-integration', time: pkg('ai-product').timeline },
  { n: '02', id: 'webapps', title: 'Web apps & SaaS', kicker: 'Platforms · Dashboards · MVPs', desc: 'The product itself: accounts, roles, payments, dashboards and an admin, on a proven stack, with automated tests on every flow that matters.', points: ['Auth, roles and teams', 'Subscriptions and payments', 'Dashboards and admin', 'End-to-end tests'], from: pkg('mvp').min, href: '/services/saas-mvp', time: pkg('mvp').timeline },
  { n: '03', id: 'mobile', title: 'iOS & Android apps', kicker: 'One codebase · Two stores', desc: 'Native-feeling apps for iPhone and Android from one codebase, with push, payments and a back end, published under your own developer accounts.', points: ['React Native / Expo', 'Push and offline basics', 'API and admin back end', 'Store submission'], from: pkg('mobile-app').min, href: '/services/mobile-apps', time: pkg('mobile-app').timeline },
  { n: '04', id: 'web', title: 'Websites & stores', kicker: 'Marketing · E-commerce · CMS', desc: 'Fast, beautifully designed websites and online stores that bring in business, which your team can edit without calling anyone.', points: ['Custom design', 'Editable CMS', 'Checkout and payments', 'SEO and speed tuned'], from: pkg('launch-site').min, href: '/services/web-development', time: pkg('launch-site').timeline },
  { n: '05', id: 'custom', title: 'Custom software', kicker: 'Portals · Internal tools · Integrations', desc: 'Booking systems, CRMs, client portals and internal tools shaped around how your business actually runs, connected to the tools you already use.', points: ['Role-based access', 'Files, approvals, messages', 'Reports and exports', 'Integrations'], from: pkg('mvp').min, href: '/services/custom-software', time: pkg('mvp').timeline },
];

export const aiCaps: [string, string][] = [
  ['LLM apps', 'Copilots, writing and analysis tools built on hosted or open-source models.'],
  ['Agents & automations', 'Multi-step agents that read, decide and act across your tools, with approval gates.'],
  ['Chatbots & assistants', 'Support and sales assistants that answer from your content, and hand off to a person.'],
  ['RAG & knowledge search', 'Search and answers over your documents, tickets and databases, with sources cited.'],
  ['AI inside your app', 'Summaries, extraction, classification and smart forms where your users already work.'],
  ['Evals & guardrails', 'Test prompts, usage limits and a human fallback ship with every AI feature.'],
];

export const steps: { n: string; t: string; d: string; art: string; get: string }[] = [
  { n: '01', t: 'Blueprint', d: 'Our team turns your brief into scope, screens, acceptance checks, timeline and one fixed price.', art: 'blueprint', get: 'a versioned proposal' },
  { n: '02', t: 'Sign-off', d: 'You approve a locked version. New requests get their own written price.', art: 'signoff', get: 'a signed, locked scope' },
  { n: '03', t: 'Design & build', d: 'Our designers get the design approved first. Then our engineers build it and post every change in plain English, linked to the commit.', art: 'log', get: 'a staging link + weekly updates' },
  { n: '04', t: 'Tests + human QA', d: 'Automated tests on every change, and a QA engineer checks every screen. Any AI features you ordered run their evals too.', art: 'qa', get: 'a test checklist' },
  { n: '05', t: 'Your approval', d: 'You review the staging build and approve it in writing. Only then is the final invoice due.', art: 'approve', get: 'the final say' },
  { n: '06', t: 'Launch & handover', d: 'Our engineers ship to your hosting, stores and accounts, and hand over code, logins and docs.', art: 'launch', get: 'everything, plus a warranty' },
];

export const promises: [string, string][] = [
  ['Fixed price, in writing', 'The price on your signed Blueprint is the price you pay. Changes are quoted before any work starts.'],
  ['You own everything', 'Repository, hosting, domains, app-store and payment accounts sit in your name from day one.'],
  ['Built and checked by people', 'Our engineers build and review the code, with automated tests and human QA on every release, then a bug-fix warranty.'],
  ['Everything in writing', 'Brief, Blueprint, approvals and messages live in your client room and email.'],
];

export const pricing = packages.map((p) => ({ id: p.slug, name: p.name, short: p.short, min: p.min, max: p.max, time: p.timeline, warranty: p.warranty, includes: p.includes.slice(0, 4) }));
export const careFrom = carePlans[0].min;
export const payNote = `${paymentPlans.two.join('/')} by milestone under ${usd(paymentPlans.threshold)}, ${paymentPlans.three.join('/')} above. Small changes after launch ${usd(rates.hourly)}/hour, quoted first.`;

export const faq: [string, string][] = [
  ['What does a project cost?', `Every package has a published USD range, from ${usd(pkg('launch-site').min)} for a launch website to ${usd(pkg('mobile-app').max)} for a mobile app. Your Blueprint turns that into one fixed price in writing, and nothing is billed until you accept it.`],
  ['How long does it take?', `${pkg('launch-site').timeline} for a launch website, ${pkg('ai-product').timeline} for an AI product, ${pkg('mvp').timeline} for an MVP and ${pkg('mobile-app').timeline} for a mobile app. The Blueprint states the delivery range.`],
  ['Who actually builds my project?', 'Our engineering team: designers, developers and QA, with one person accountable for delivery. They write and review the code, run the tests and ship it. You watch every change in your client room.'],
  ['If we order AI features, which models do you use?', 'Our engineers choose per project: hosted models from the major providers, or open-source models when privacy or cost matters more. Every AI feature ships with test prompts, usage limits and a human fallback, and model usage is billed to your own account.'],
  ['Who owns the code and accounts?', 'You do, from the first commit. The repository, hosting, domains and payment accounts are created in your name, on the platform you choose, so there is no lock-in.'],
  ['Is Alex a real person?', "No. Alex is our virtual employee for client meetings, an AI assistant. Alex says so at the start, asks for consent before saving anything, answers questions and takes notes, then hands everything to our team. Alex doesn't build your project or write code. Our engineering team designs, builds and tests it."],
  ['How do payments work?', `Payments follow milestones: ${paymentPlans.two.join('/')} for projects under ${usd(paymentPlans.threshold)} and ${paymentPlans.three.join('/')} for larger ones. The last payment is due only after you approve the staging build.`],
  ['What if the scope grows?', 'New requests become a written change with its own fixed price and timeline. Work on it starts only after you approve it.'],
  ['What happens after launch?', `A bug-fix warranty covers anything that misses the signed Blueprint. After that, optional care plans start at ${usd(carePlans[0].min)}/month.`],
];
export { usd };
