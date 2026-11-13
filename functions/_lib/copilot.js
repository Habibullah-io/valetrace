import { packages, paymentPlans } from '../../src/data/site.ts';
import { aiJSON } from './ai.js';
import { normalizeBlueprint, packageKey, paymentPlanFor } from './workflow.js';

async function one(env, sql, ...args) {
  try { return await env.DB.prepare(sql).bind(...args).first(); } catch { return null; }
}
async function many(env, sql, ...args) {
  try { return (await env.DB.prepare(sql).bind(...args).all()).results || []; } catch { return []; }
}

export async function blueprintCopilot(env, { quote_id, lead_id, notes } = {}) {
  const quote = quote_id ? await one(env, 'SELECT * FROM quotes WHERE id=?', quote_id) : null;
  const lead = lead_id ? await one(env, 'SELECT * FROM leads WHERE id=?', lead_id) : null;
  const chat = lead_id ? await one(env, 'SELECT transcript_json FROM presale_chats WHERE lead_id=? ORDER BY id DESC LIMIT 1', lead_id) : null;
  const files = quote_id ? await many(env, "SELECT name FROM attachments WHERE ctx='quote' AND ref=?", String(quote_id)) : [];
  const slugs = packages.map((p) => p.slug).join(', ');
  const system = `You draft a Valetrace Blueprint for a human to edit. Reply as JSON with title, package_type, amount, timeline, and blueprint. package_type is one of: ${slugs}. amount is a whole USD number inside that package range. Full new builds only. Do not invent integrations the client did not mention; put unknowns in open_questions. Hosting must be client-owned. Do not offer a rescue, audit, takeover, or standalone QA.`;
  const user = JSON.stringify({
    notes: String(notes || '').slice(0, 2000),
    quote: quote ? { name: quote.name, company: quote.company, package: quote.package, budget: quote.budget, timeline: quote.timeline, description: String(quote.description || '').slice(0, 4000) } : null,
    lead: lead ? { name: lead.name, build_type: lead.build_type, budget_range: lead.budget_range, message: String(lead.message || lead.note || '').slice(0, 4000) } : null,
    transcript: String(chat?.transcript_json || '').slice(0, 4000),
    attachments: files.map((f) => f.name),
  }).slice(0, 12000);
  const ai = await aiJSON(env, { system, user, max: 1800 });
  const data = ai.data || {};
  const hinted = data.package_type || quote?.package || lead?.build_type || 'launch-site';
  const slug = packages.some((p) => p.slug === hinted) ? hinted : (packageKey(hinted) || 'launch-site');
  const pkg = packages.find((p) => p.slug === slug) || packages[0];
  let amount = Math.round(Number(data.amount) || Math.round((pkg.min + pkg.max) / 2));
  if (amount < pkg.min) amount = pkg.min;
  if (amount > pkg.max) amount = pkg.max;
  const blueprint = normalizeBlueprint(data.blueprint || data);
  if (!blueprint.summary) blueprint.summary = String(quote?.description || lead?.message || pkg.summary || '').slice(0, 600);
  const plan = paymentPlanFor(amount, paymentPlans);
  return {
    ok: true,
    provider: ai.provider,
    draft: {
      title: String(data.title || `${pkg.name} — ${quote?.company || quote?.name || lead?.name || 'New project'}`).slice(0, 160),
      package_type: pkg.slug,
      amount,
      timeline: String(data.timeline || quote?.timeline || pkg.timeline || '').slice(0, 80),
      payment_plan: plan.plan,
      blueprint,
    },
  };
}
