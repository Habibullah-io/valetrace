import { json, ipOf, rateLimit, turnstile, clip } from '../_lib/util.js';
import { linkAtt } from '../_lib/v8.js';
import { declinePriceText, dollarSet, guardPublicPrices, publicAnswerPlan } from '../_lib/workflow.js';
import { site, packages, addons, faqs, steps, guarantees, carePlans, careNote, rates, usd, rangeText, estimateAddons, paymentTerms } from '../../src/data/site.ts';
import { carryContext, guardAlexReply, objectionKind, objectionReply, readinessSignal, scoreLead } from '../_lib/alex4.js';
import { ALEX_IDENTITY } from '../_lib/ai/identity.js';
import { ALEX_DISCOVERY } from '../_lib/ai/discovery.js';
import { industries } from '../../src/data/industries.ts';

const MODEL = '@cf/meta/llama-3.1-8b-instruct-fast';
const money = (n) => '$' + n.toLocaleString('en-US');
const KB = [
  `Company: ${site.name}. Tagline: ${site.tagline}. ${site.description} Contact: ${site.email}. Start a project (guided brief): /start. Package prices: /pricing.`,
  'PACKAGES (fixed price, 50% deposit, 50% on approval on staging):',
  ...packages.map((p) => `- ${p.name} (${p.slug}): ${money(p.min)}–${money(p.max)}, ${p.timeline}, warranty ${p.warranty}. ${p.summary} Includes: ${p.includes.join('; ')}. Not included: ${p.notIncluded.join('; ')}. Page: /services/${p.slug}`),
  'CARE PLANS (optional, monthly, cancel anytime): ' + carePlans.map((c) => `${c.name} from ${money(c.min)}/month: ${c.items.join('; ')}`).join(' | ') + '. ' + careNote + ' Page: /services/care-plans',
  'INDUSTRIES WE BUILD FOR: ' + industries.map((i) => `${i.name} (/industries/${i.slug})`).join('; ') + '. We discuss relevant workflows and requirements; do not imply public case studies unless explicitly approved.',
  'ADD-ONS: ' + addons.map((a) => `${a.name} ${money(a.min)}–${money(a.max)}`).join('; ') + '; Rush delivery +20%.',
  'PROCESS: ' + steps.map((s) => `${s.t} ${s.title}: ${s.d}`).join(' | '),
  'GUARANTEES: ' + guarantees.map((g) => `${g.title}: ${g.d}`).join(' | '),
  'FAQ: ' + faqs.map(([q, a]) => `Q: ${q} A: ${a}`).join(' | '),
].join('\n');
const ALLOWED = dollarSet([...packages.flatMap((p) => [p.min, p.max]), ...addons.flatMap((a) => [a.min, a.max]), ...carePlans.map((c) => c.min), ...estimateAddons.map((a) => a.amount), rates.hourly, rates.extraPage]);
const sse = (text, session) => new Response(`data: ${JSON.stringify({ response: text })}\n\ndata: [DONE]\n\n`, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache', 'x-session': session } });

const SYSTEM = `${ALEX_IDENTITY}
${ALEX_DISCOVERY}
You also answer questions on the Valetrace website. Your role is to help a visitor understand what to build, navigate the website and client portal, clarify requirements, and take the next useful step toward a complete project brief. You are a practical, consultative assistant.
STYLE: clear, calm, concise, helpful. Ask one useful question at a time. Reflect the visitor's needs before recommending a service. Never manufacture urgency, use manipulative pressure, or pretend a visitor has already agreed to buy. Never hide that you are an AI assistant.
TRUTH: use only approved company facts below. Never invent prices, availability, client names, case studies, reviews, delivery guarantees, or completed actions. If information is missing, say so and offer a follow-up from the team. Do not claim to have booked a meeting, sent an email, changed a portal record, or created a project unless a connected action has actually confirmed success.
SCOPE: Our engineering team builds websites, web applications, SaaS products, AI features inside client products, mobile applications, e-commerce, and custom business software including dashboards, APIs, integrations, analytics tools and internal systems. Maintenance applies only to products we built.
CONVERSION: guide naturally. Start by understanding the business outcome, users, current process, essential features, integrations, constraints, timeline and budget. On the first reply, do not offer a booking. Offer the smallest next step that the conversation has earned: a saved brief, an indicative estimate, or a meeting with Alex only after they have been specific. When the visitor is ready, offer the guided project brief at /start. If they are not ready, help them explore services, pricing, process or portal. Do not ask for contact details before there is a reason to follow up. Never imply the brief is mandatory to ask questions. Price objections use only the published ranges. Timeline objections use published timelines and the live capacity note when one is provided. Trust objections use only published testimonials or case studies; if none exist, say so. Never invent urgency.
ACTIONS: You may recommend and expose these approved navigation actions using a marker on its own line: [[card:brief]] to open the guided project brief; [[card:estimate]] to open an indicative estimate; [[card:portal]] to open the client portal; [[card:meeting]] to choose between a meeting with Alex at /meet and a scheduled booking at /book; [[card:slots]] to show real open times from the studio calendar; [[card:lead]] to request a written follow-up from the team; [[card:package:launch-site]], [[card:package:business-site]], [[card:package:mvp]], [[card:package:mobile-app]] for approved package details. Only offer an action when it is relevant. Do not use [[card:meeting]] on the first exchange. Navigation cards are not proof that an external action was completed.
PORTAL GUIDANCE: explain that existing clients can sign in at /portal to view their project, milestones, tasks, files, messages, approvals and invoices where enabled for their account. Never request passwords, one-time codes, payment card details or API keys in chat. For account-specific problems, direct them to sign in and use portal support or request a reply from the team.
MEETINGS: visitors can start a meeting with Alex, our virtual employee for client meetings, at /meet. A meeting with Alex can be booked at /book. Available slots come from the Admin Studio availability settings, and a confirmed booking receives a unique private room link.
PRICING: only mention published package ranges and rates included below. A custom quote requires scope review and a written proposal. Never treat an indicative estimate as a binding offer.
FOLLOW-UPS: end with up to 2 relevant visitor-voice suggestions, each as [[s:...]], unless the next action is already clear. Keep suggestions short. Never suggest fake projects or demos.
KNOWLEDGE:
${KB}`;

async function liveFacts(env) {
  let capacityText = 'A live queue count is not available in this reply.';
  try {
    const { capacity } = await import('../_lib/growth.js');
    const cap = await capacity(env);
    const week = cap?.weeks?.[0];
    if (week) capacityText = `${week.count} active project${week.count === 1 ? '' : 's'} this week. The studio warns at ${cap.maxActive}.`;
  } catch { /* capacity stays honest */ }
  let testimonials = [], cases = [];
  try { testimonials = ((await env.DB.prepare("SELECT body FROM site_content WHERE kind='testimonial' AND published=1 ORDER BY id DESC LIMIT 3").all()).results || []).map((r) => r.body).filter(Boolean); } catch { /* none */ }
  try { cases = ((await env.DB.prepare("SELECT name FROM site_content WHERE kind='case' AND published=1 ORDER BY id DESC LIMIT 3").all()).results || []).map((r) => r.name).filter(Boolean); } catch { /* none */ }
  return {
    packages: packages.map((p) => ({ name: p.name, range: rangeText(p.min, p.max) })),
    paymentTerms, exampleTimeline: packages[0]?.timeline, capacityText, testimonials, cases,
    guarantee: guarantees[0] ? `${guarantees[0].title}: ${guarantees[0].d}` : 'See /guarantee.',
  };
}

async function rememberScore(env, session, score, readiness) {
  try {
    await env.DB.prepare('INSERT INTO lead_scores (session, score, readiness, updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(session) DO UPDATE SET score=excluded.score, readiness=excluded.readiness, updated_at=CURRENT_TIMESTAMP').bind(session, score, readiness).run();
  } catch {
    try { await env.DB.prepare('INSERT INTO ai_log (q, sql, answer) VALUES (?,?,?)').bind('lead-score', session, `${score}/${readiness}`).run(); } catch { /* logging is optional */ }
  }
}

async function modelText(env, msgs) {
  const stream = await env.AI.run(MODEL, { messages: [{ role: 'system', content: SYSTEM }, ...msgs], stream: true, max_tokens: 380, temperature: 0.3 });
  if (!stream?.getReader) {
    const r = await env.AI.run(MODEL, { messages: [{ role: 'system', content: SYSTEM }, ...msgs], stream: false, max_tokens: 380, temperature: 0.2 });
    return (r && (r.response ?? r.result?.response)) || '';
  }
  let full = '', buf = '';
  const dec = new TextDecoder();
  const reader = stream.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n'); buf = lines.pop();
    for (const l of lines) { if (l.startsWith('data: ') && !l.includes('[DONE]')) { try { const bit = JSON.parse(l.slice(6)).response; if (bit != null) full += String(bit); } catch { /* ignore partial frames */ } } }
  }
  return full;
}

export async function onRequestPost({ request, env }) {
  const ip = ipOf(request);
  let d; try { d = await request.json(); } catch { return json({ error: 'Bad JSON' }, 400); }
  const session = clip(d.session, 64).replace(/[^\w-]/g, '') || crypto.randomUUID();
  const msgs = Array.isArray(d.messages) ? d.messages.slice(-12).filter((m) => m && (m.role === 'user' || m.role === 'assistant')).map((m) => ({ role: m.role, content: clip(m.content, 1200) })) : [];
  const last = msgs.at(-1);
  if (!last || last.role !== 'user' || !last.content.trim()) return json({ error: 'Empty message' }, 400);
  if (!(await rateLimit(env, `c:${ip}`, 30, 3600)) || !(await rateLimit(env, `cm:${ip}`, 6, 60))) return json({ error: 'You are sending messages too quickly. Please wait a moment, or email ' + site.email }, 429);
  if (msgs.length <= 1 && !(await turnstile(env, d.token, ip))) return json({ error: 'Verification failed' }, 403);
  try { await linkAtt(env, d.attachments, 'chat', session); } catch {}
  await env.DB.prepare('INSERT INTO chats (session, role, content, ip) VALUES (?,?,?,?)').bind(session, 'user', last.content, ip).run();
  const userText = msgs.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
  const signal = readinessSignal({
    userTurns: msgs.filter((m) => m.role === 'user').length,
    chars: userText.length,
    sawPricing: /\/pricing|\$\d|package|how much|price/i.test(userText),
    askedToBook: /\b(book|schedule|call|meeting)\b/i.test(last.content),
  });
  const score = scoreLead({ userTurns: msgs.filter((m) => m.role === 'user').length, specific: userText.length > 80, sawPricing: /\$\d|price|budget/i.test(userText), gaveEmail: /[^\s@]+@[^\s@]+\.[^\s@]+/.test(userText), askedToBook: /\bbook\b/i.test(last.content) });
  await rememberScore(env, session, score, signal);
  const finish = async (text) => {
    const safe = guardAlexReply(text, signal, last.content);
    await env.DB.prepare('INSERT INTO chats (session, role, content, ip) VALUES (?,?,?,?)').bind(session, 'assistant', safe, ip).run();
    return sse(safe, session);
  };
  const kind = objectionKind(last.content);
  if (kind) return finish(objectionReply(kind, await liveFacts(env)));
  const plan = publicAnswerPlan(last.content);
  if (plan === 'decline' || (plan === 'buffer' && !env.AI)) return finish(declinePriceText());
  if (!env.AI) return json({ error: 'AI binding not configured' }, 503);
  const raw = await modelText(env, msgs);
  const guarded = guardPublicPrices(String(raw), ALLOWED).text || declinePriceText();
  const ctx = carryContext(msgs);
  const withContext = ctx.summary ? guarded : guarded;
  return finish(withContext);
}
