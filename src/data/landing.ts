import { carePlans, packages, paymentPlans, pkg, rates, site, usd } from './site';

/** Shared copy for the two landing concepts (`/` and `/b`). USD only, worldwide. */
export const L = {
  name: site.name,
  email: site.email,
  oneLiner: 'Software, built in the open.',
  sub: 'Websites, web and mobile apps, custom software and AI products. One fixed price in writing, every step live in your own client room, and the code is yours from the first commit.',
};

/** A subcategory page under one of the five categories. Price always comes from `packageId` in site.ts. */
export type Sub = { slug: string; title: string; summary: string; packageId: string; detail: string; also?: string[] };
export type Svc = {
  n: string; id: string; title: string; kicker: string; desc: string; points: string[];
  from: number; href: string; time: string; packageId: string; detail: string; ranges: string[]; subs: Sub[];
};
const sub = (slug: string, title: string, summary: string, packageId: string, detail: string, also?: string[]): Sub =>
  ({ slug, title, summary, packageId, detail, ...(also ? { also } : {}) });

export const services: Svc[] = [
  { n: '01', id: 'ai', title: 'AI products', kicker: 'LLM apps · Agents · RAG', desc: 'AI assistants, agents and automations that our engineers build into your new product. They answer from your own data, and your people approve anything important.', points: ['LLM apps and copilots', 'Agents and workflow automation', 'Chatbots and support assistants', 'RAG and knowledge search', 'AI features inside your app'], from: pkg('ai-product').min, href: '/services/ai', time: pkg('ai-product').timeline, packageId: 'ai-product', detail: '/services/ai-integration', ranges: ['ai-product'], subs: [
    sub('llm-apps', 'LLM apps and copilots', 'AI helpers, writing tools and analysis tools, built on hosted or open-source AI models.', 'ai-product', '/services/ai-integration'),
    sub('agents', 'Agents and workflow automation', 'AI agents that carry out multi-step tasks across your tools, and pause for approval where it matters.', 'ai-product', '/services/ai-integration'),
    sub('chatbots', 'Chatbots and support assistants', 'Support and sales assistants that answer from your own content and pass the conversation to a person when needed.', 'ai-product', '/services/ai-integration'),
    sub('rag', 'RAG and knowledge search', 'Search that answers questions from your documents, support tickets and databases, and shows its sources.', 'ai-product', '/services/ai-integration'),
    sub('in-app', 'AI features inside your app', 'Summaries, data extraction, sorting and smart forms, placed where your users already work.', 'ai-product', '/services/ai-integration'),
    sub('evals', 'Evals and guardrails', 'Every AI feature comes with test questions, spending limits and a fallback to a person.', 'ai-product', '/services/ai-integration'),
  ] },
  { n: '02', id: 'webapps', title: 'Web apps & SaaS', kicker: 'Platforms · Dashboards · MVPs', desc: 'Web apps and SaaS products (software people use online, often by subscription): user accounts, roles, payments, dashboards and an admin area, built with widely used technology and tested automatically on every important step.', points: ['Sign-in, user roles and teams', 'Subscriptions and payments', 'Dashboards and admin', 'Automated tests of complete user journeys'], from: pkg('mvp').min, href: '/services/webapps', time: pkg('mvp').timeline, packageId: 'mvp', detail: '/services/saas-mvp', ranges: ['mvp'], subs: [
    sub('platforms', 'Platforms', 'User accounts, roles and teams, plus subscriptions and payments, built with widely used technology.', 'mvp', '/services/saas-mvp'),
    sub('dashboards', 'Dashboards and admin', 'Dashboards and an admin area, with automated tests on the steps that matter.', 'mvp', '/services/saas-mvp'),
    sub('mvps', 'MVPs', 'A complete web or mobile MVP with accounts, payments and an admin area, launched on hosting in your name.', 'mvp', '/services/saas-mvp'),
  ] },
  { n: '03', id: 'mobile', title: 'iOS & Android apps', kicker: 'One codebase · Two stores', desc: 'Apps that feel at home on iPhone and Android, built once from a single codebase, with push notifications, payments and a back end, published under your own developer accounts.', points: ['React Native / Expo', 'Push notifications and basic offline use', 'Back end and admin area', 'Help submitting to the app stores'], from: pkg('mobile-app').min, href: '/services/mobile', time: pkg('mobile-app').timeline, packageId: 'mobile-app', detail: '/services/mobile-apps', ranges: ['mobile-app'], subs: [
    sub('customer-apps', 'Customer apps', 'Consumer and customer apps for iPhone and Android from one codebase, published under your developer accounts.', 'mobile-app', '/services/mobile-apps'),
    sub('internal-apps', 'Internal and field apps', 'Apps for staff in the field or inside your business, with a back end and an admin area.', 'mobile-app', '/services/mobile-apps'),
  ] },
  { n: '04', id: 'web', title: 'Websites & stores', kicker: 'Marketing · E-commerce · CMS', desc: 'Fast, carefully designed websites and online stores that bring in enquiries and sales, which your team can edit without calling a developer.', points: ['Custom design', 'Editable CMS', 'Checkout and payments', 'Set up for search engines (SEO) and speed'], from: pkg('launch-site').min, href: '/services/web', time: pkg('launch-site').timeline, packageId: 'launch-site', detail: '/services/web-development', ranges: ['launch-site', 'business-site', 'ecommerce'], subs: [
    sub('marketing-sites', 'Marketing websites', 'A custom website for your business, designed to turn visitors into enquiries, easy to edit, and launched on your own accounts.', 'launch-site', '/services/web-development', ['business-site']),
    sub('online-stores', 'Online stores', 'A complete store with catalogue, checkout and payments, deployed on your own accounts.', 'ecommerce', '/services/ecommerce'),
    sub('cms', 'Editable CMS', 'A login to the content editor (CMS) and a written editing guide, included with the websites we build.', 'launch-site', '/services/web-development', ['business-site']),
  ] },
  { n: '05', id: 'custom', title: 'Custom software', kicker: 'Portals · Internal tools · Integrations', desc: 'Booking systems, customer records (CRMs), client portals and internal tools shaped around how your business actually runs, and connected to the tools you already use.', points: ['Access set by user role', 'Files, approvals and messages', 'Reports and exports', 'Integrations'], from: pkg('mvp').min, href: '/services/custom', time: pkg('mvp').timeline, packageId: 'mvp', detail: '/services/custom-software', ranges: ['mvp'], subs: [
    sub('portals', 'Client portals', 'Access set by role, with files, approvals and messages in one portal your clients and staff can use.', 'mvp', '/services/custom-software'),
    sub('internal-tools', 'Internal tools', 'Replace spreadsheets and email chains with one system designed around your process.', 'mvp', '/services/custom-software'),
    sub('integrations', 'Integrations', 'Connections to the tools you already pay for, confirmed in your written Blueprint.', 'mvp', '/services/custom-software'),
  ] },
];

export const aiCaps: [string, string, string][] = services[0].subs.map((s) => [s.title, s.summary, `/services/ai/${s.slug}`]);

export const steps: { n: string; t: string; d: string; art: string; get: string }[] = [
  { n: '01', t: 'Blueprint', d: 'Our team turns your brief into a written plan: scope, screens, the checks each part must pass, a timeline and one fixed price.', art: 'blueprint', get: 'a written plan you can review' },
  { n: '02', t: 'Sign-off', d: 'You approve one version, and it is then locked. Any new request gets its own written price.', art: 'signoff', get: 'a signed scope that will not change without your OK' },
  { n: '03', t: 'Design & build', d: 'Our designers get the design approved first. Then our engineers build it and explain every change in plain English, with a link to the code change behind it.', art: 'log', get: 'a private preview link and regular updates' },
  { n: '04', t: 'Tests + human QA', d: 'Automated tests run on every change, and a QA (quality assurance) engineer checks every screen. Any AI features you ordered are tested against set questions too.', art: 'qa', get: 'a checklist of test results' },
  { n: '05', t: 'Your approval', d: 'You test the staging build (a private preview) and approve it in writing. Only then is the final invoice due.', art: 'approve', get: 'the final say' },
  { n: '06', t: 'Launch & handover', d: 'Our engineers put it live on your hosting, app stores and accounts, then hand over the code, logins and documentation.', art: 'launch', get: 'the code, accounts and docs, plus a warranty' },
];

export const promises: [string, string][] = [
  ['Fixed price, in writing', 'The price on your signed Blueprint is the price you pay. Changes are quoted before any work starts.'],
  ['You own everything', 'The code repository, hosting, domains, app-store and payment accounts are in your name from day one.'],
  ['Built and checked by people', 'Our engineers write and review the code. Every release passes automated tests and a check by a QA engineer, and a bug-fix warranty follows launch.'],
  ['Everything in writing', 'Your brief, Blueprint, approvals and messages are kept in your client room and your email.'],
];

export const pricing = packages.map((p) => ({ id: p.slug, name: p.name, short: p.short, min: p.min, max: p.max, time: p.timeline, warranty: p.warranty, includes: p.includes.slice(0, 4) }));
export const careFrom = carePlans[0].min;
export const payNote = `${paymentPlans.two.join('/')} by milestone for projects under ${usd(paymentPlans.threshold)}, ${paymentPlans.three.join('/')} above. Small changes after launch cost ${usd(rates.hourly)}/hour and are priced in writing first.`;

export const faq: [string, string][] = [
  ['What does a project cost?', `Every package has a published USD range, from ${usd(pkg('launch-site').min)} for a launch website to ${usd(pkg('mobile-app').max)} for a mobile app. Your Blueprint turns that range into one fixed price in writing, and nothing is billed until you accept it.`],
  ['How long does it take?', `${pkg('launch-site').timeline} for a launch website, ${pkg('ai-product').timeline} for an AI product, ${pkg('mvp').timeline} for an MVP and ${pkg('mobile-app').timeline} for a mobile app. Your Blueprint states the expected delivery time.`],
  ['Who actually builds my project?', 'Our engineering team: designers, developers and QA (quality assurance) engineers, with one person responsible for delivery. They write and review the code, run the tests and launch it. You can follow every change in your client room.'],
  ['If we order AI features, which models do you use?', 'Our engineers choose per project: hosted models from the major providers, or open-source models when privacy or cost matters more. Every AI feature comes with test questions, spending limits and a fallback to a person, and model usage is billed to your own account.'],
  ['Who owns the code and accounts?', 'You do, from the first commit. The code repository, hosting, domains and payment accounts are created in your name, on the platform you choose, so you are never tied to us.'],
  ['Is Alex a real person?', "No. No. Alex is our virtual employee for client meetings, and an AI. Alex says so at the start and asks your permission before saving anything. Alex answers questions and takes notes, then passes everything to our team. Alex doesn't build your project or write code. Our engineering team designs, builds and tests it."],
  ['How do payments work?', `You pay in stages tied to milestones: ${paymentPlans.two.join('/')} for projects under ${usd(paymentPlans.threshold)} and ${paymentPlans.three.join('/')} for larger ones. The last payment is due only after you approve the staging build.`],
  ['What if the scope grows?', 'Each new request becomes a written change request with its own fixed price and timeline. Work on it starts only after you approve it.'],
  ['What happens after launch?', `A bug-fix warranty covers anything that misses the signed Blueprint. After that, optional care plans start at ${usd(carePlans[0].min)}/month.`],
];
export { usd };
