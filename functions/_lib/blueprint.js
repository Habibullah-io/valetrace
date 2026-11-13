import { clip, notify, upsertUser } from './util.js';
import { magicLink } from './mail.js';
import { audit, provisionWorkspace, recordApproval } from './phases.js';
import { blueprintMilestoneTitles, blueprintToScope, changed, normalizeBlueprint, paymentPlanFor } from './workflow.js';

export { provisionWorkspace };

const missing = (e) => /no such (column|table)/i.test(String(e?.message || e));
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };

function asBlueprint(raw) {
  if (typeof raw === 'string') { try { return JSON.parse(raw); } catch { return {}; } }
  return raw;
}
function packBlueprint(raw, packageType, amount, plans) {
  const blueprint = normalizeBlueprint(asBlueprint(raw));
  const plan = paymentPlanFor(amount, plans);
  const titles = blueprintMilestoneTitles(blueprint, packageType);
  return { blueprint, plan, titles, scope: blueprintToScope(blueprint), json: JSON.stringify(blueprint).slice(0, 30000) };
}

export async function createBlueprint(env, d, { plans } = {}) {
  const email = clip(d.email, 200).trim().toLowerCase();
  if (!email || !d.title || !(int(d.amount) > 0)) return { error: 'Email, title and amount are required', status: 400 };
  const packed = packBlueprint(d.blueprint, d.package_type, int(d.amount), plans);
  const user = await upsertUser(env, email, clip(d.name, 120), clip(d.company, 120));
  try {
    const row = await env.DB.prepare(`INSERT INTO proposals (user_id, quote_id, lead_id, title, scope, amount, deposit_pct, timeline, status, package_type, milestones_json, version, locked, kind, blueprint_json, payment_plan, milestone_count)
      VALUES (?,?,?,?,?,?,?,?, 'draft', ?, ?, 1, 0, 'blueprint', ?, ?, ?) RETURNING id`).bind(
      user.id, d.quote_id ? int(d.quote_id) : null, d.lead_id ? int(d.lead_id) : null, clip(d.title, 160), packed.scope, int(d.amount), packed.plan.parts[0].pct, clip(d.timeline, 80),
      d.package_type || null, JSON.stringify(packed.titles), packed.json, packed.plan.plan, packed.titles.length,
    ).first();
    await audit(env, 'admin', 'blueprint.draft', 'proposal:' + row.id, clip(d.title, 160));
    return { ok: true, id: row.id, status: 'draft' };
  } catch (e) {
    if (missing(e)) return { error: 'Blueprints need migration 0010', status: 501 };
    throw e;
  }
}

export async function updateBlueprint(env, id, d, { plans } = {}) {
  const cur = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(id).first();
  if (!cur) return { error: 'Not found', status: 404 };
  if (!['draft', 'sent'].includes(cur.status) || cur.client_approved_at || cur.admin_locked_at) return { error: 'Create a new version', status: 409 };
  const packed = packBlueprint(d.blueprint || cur.blueprint_json, d.package_type || cur.package_type, int(d.amount || cur.amount), plans);
  try {
    await env.DB.prepare(`UPDATE proposals SET title=?, scope=?, amount=?, deposit_pct=?, timeline=?, package_type=?, milestones_json=?, blueprint_json=?, payment_plan=?, milestone_count=? WHERE id=? AND client_approved_at IS NULL AND admin_locked_at IS NULL`).bind(
      clip(d.title || cur.title, 160), packed.scope, int(d.amount || cur.amount), packed.plan.parts[0].pct, clip(d.timeline || cur.timeline, 80),
      d.package_type || cur.package_type || null, JSON.stringify(packed.titles), packed.json, packed.plan.plan, packed.titles.length, id,
    ).run();
    return { ok: true, id };
  } catch (e) {
    if (missing(e)) return { error: 'Blueprints need migration 0010', status: 501 };
    throw e;
  }
}

export async function sendBlueprint(env, id, { origin, plans } = {}) {
  const cur = await env.DB.prepare('SELECT p.*, u.email, u.name FROM proposals p JOIN users u ON u.id=p.user_id WHERE p.id=?').bind(id).first();
  if (!cur) return { error: 'Not found', status: 404 };
  if (cur.status !== 'draft') return { error: 'Only a draft can be sent', status: 409 };
  const upd = await env.DB.prepare("UPDATE proposals SET status='sent' WHERE id=? AND status='draft'").bind(id).run();
  if (!changed(upd)) return { error: 'Only a draft can be sent', status: 409 };
  try {
    await env.DB.prepare("INSERT OR IGNORE INTO proposal_versions (proposal_id, version, title, scope, amount, deposit_pct, timeline, status) VALUES (?,?,?,?,?,?,?,'sent')").bind(id, cur.version || 1, cur.title, cur.scope || '', cur.amount, cur.deposit_pct, cur.timeline || '').run();
  } catch (e) { if (!missing(e)) throw e; }
  try { await env.DB.prepare("UPDATE leads SET stage='proposal_sent', value=? WHERE id=? AND stage!='lost'").bind(cur.amount, cur.lead_id).run(); } catch (e) { if (!missing(e)) throw e; }
  try { await env.DB.prepare("UPDATE leads SET stage='proposal_sent', value=? WHERE email=? AND stage!='lost'").bind(cur.amount, cur.email).run(); } catch { /* leads optional in some schemas */ }
  if (cur.quote_id) { try { await env.DB.prepare("UPDATE quotes SET status='proposal' WHERE id=?").bind(cur.quote_id).run(); } catch { /* quotes optional */ } }
  const sent = await magicLink(env, origin || '', cur.email, `Your Valetrace Blueprint is ready: ${clip(cur.title, 100)}`, `Hi${cur.name ? ' ' + cur.name : ''},\n\nYour Blueprint "${cur.title}" ($${Number(cur.amount).toLocaleString('en-US')}) is ready to review. Nothing is billed until both of us sign it.`);
  await audit(env, 'admin', 'blueprint.sent', 'proposal:' + id, cur.title);
  return { ok: true, id, email: sent, plans: plans || null };
}

async function signOff(env, pr, what, actor, userId) {
  await recordApproval(env, { proposal_id: pr.id, version: pr.version || 1, what, user_id: userId || null, actor: actor || '' });
}

export async function clientApproveBlueprint(env, { userId, email, proposalId, version, waitUntil, origin, plans }) {
  const pr = await env.DB.prepare('SELECT * FROM proposals WHERE id=? AND user_id=?').bind(proposalId, userId).first();
  if (!pr) return { error: 'Not found', status: 404 };
  if (pr.kind !== 'blueprint') return { error: 'Not a blueprint', status: 400 };
  if (pr.status === 'superseded' || pr.status === 'declined' || pr.status === 'withdrawn' || (version != null && Number(version) !== Number(pr.version || 1))) {
    return { error: 'That version is no longer current', status: 409 };
  }
  if (!['sent', 'client_approved', 'accepted'].includes(pr.status)) return { error: 'Blueprint is not ready to approve', status: 400 };
  if (!pr.client_approved_at && pr.status !== 'accepted') {
    const upd = await env.DB.prepare("UPDATE proposals SET client_approved_at=CURRENT_TIMESTAMP, status=CASE WHEN status='sent' THEN 'client_approved' ELSE status END WHERE id=? AND client_approved_at IS NULL").bind(pr.id).run();
    if (changed(upd)) await signOff(env, pr, 'blueprint_client_approved', email, userId);
  }
  const fresh = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(pr.id).first();
  if (fresh.admin_locked_at || fresh.status === 'accepted') {
    const made = await provisionWorkspace(env, pr.id, { userId, email, actor: email, waitUntil, origin, plans });
    if (made.error) return made;
    return { ok: true, state: 'provisioned', project_id: made.project_id, duplicate: !!made.duplicate };
  }
  return { ok: true, state: 'client_approved' };
}

export async function adminLockBlueprint(env, id, { actor = 'studio', waitUntil, origin, plans } = {}) {
  const pr = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(id).first();
  if (!pr || pr.kind !== 'blueprint') return { error: 'Not found', status: 404 };
  if (!['sent', 'client_approved', 'accepted'].includes(pr.status)) return { error: 'Send the Blueprint before locking it', status: 409 };
  if (!pr.admin_locked_at) {
    const upd = await env.DB.prepare('UPDATE proposals SET admin_locked_at=CURRENT_TIMESTAMP, locked=1 WHERE id=? AND admin_locked_at IS NULL').bind(id).run();
    if (changed(upd)) await signOff(env, pr, 'blueprint_admin_locked', actor, null);
  }
  const fresh = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(id).first();
  if (fresh.client_approved_at || fresh.status === 'accepted') {
    let email = '';
    try { email = (await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(fresh.user_id).first())?.email || ''; } catch { /* no users */ }
    const made = await provisionWorkspace(env, id, { userId: fresh.user_id, email, actor, waitUntil, origin, plans });
    if (made.error) return made;
    return { ok: true, state: 'provisioned', project_id: made.project_id, duplicate: !!made.duplicate };
  }
  return { ok: true, state: 'admin_locked' };
}

export async function reviseBlueprint(env, id, d, { plans } = {}) {
  const old = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(id).first();
  if (!old || old.kind !== 'blueprint') return { error: 'Not found', status: 404 };
  if (!['sent', 'client_approved'].includes(old.status)) return { error: 'This Blueprint can no longer be revised in place', status: 409 };
  try {
    const made = await env.DB.prepare('SELECT id, provisioned_at FROM projects WHERE proposal_id=?').bind(id).first();
    if (made?.provisioned_at) return { error: 'Use a change order after the workspace exists', status: 409 };
  } catch (e) { if (!missing(e)) throw e; }
  const packed = packBlueprint(d.blueprint || old.blueprint_json, d.package_type || old.package_type, int(d.amount || old.amount), plans);
  const version = (Number(old.version) || 1) + 1;
  const row = await env.DB.prepare(`INSERT INTO proposals (user_id, quote_id, lead_id, title, scope, amount, deposit_pct, timeline, status, package_type, milestones_json, version, locked, kind, blueprint_json, payment_plan, milestone_count)
    VALUES (?,?,?,?,?,?,?,?, 'sent', ?, ?, ?, 0, 'blueprint', ?, ?, ?) RETURNING id`).bind(
    old.user_id, old.quote_id || null, old.lead_id || null, clip(d.title || old.title, 160), packed.scope, int(d.amount || old.amount), packed.plan.parts[0].pct, clip(d.timeline || old.timeline, 80),
    d.package_type || old.package_type || null, JSON.stringify(packed.titles), version, packed.json, packed.plan.plan, packed.titles.length,
  ).first();
  await env.DB.prepare("UPDATE proposals SET status='superseded', locked=1 WHERE id=?").bind(old.id).run();
  try {
    await env.DB.prepare("INSERT OR IGNORE INTO proposal_versions (proposal_id, version, title, scope, amount, deposit_pct, timeline, status) VALUES (?,?,?,?,?,?,?,'sent')").bind(row.id, version, clip(d.title || old.title, 160), packed.scope, int(d.amount || old.amount), packed.plan.parts[0].pct, clip(d.timeline || old.timeline, 80)).run();
  } catch (e) { if (!missing(e)) throw e; }
  await audit(env, 'admin', 'blueprint.revise', 'proposal:' + old.id, 'version ' + version);
  return { ok: true, id: row.id, version, previous_id: old.id };
}

export async function addBlueprintComment(env, { proposalId, userId, author, body }) {
  const pr = await env.DB.prepare('SELECT id, kind FROM proposals WHERE id=? AND user_id=?').bind(proposalId, userId).first();
  if (!pr || pr.kind !== 'blueprint') return { error: 'Not found', status: 404 };
  const text = clip(body, 4000).trim();
  if (!text) return { error: 'Empty comment', status: 400 };
  try {
    await env.DB.prepare('INSERT INTO proposal_comments (proposal_id, author, body) VALUES (?,?,?)').bind(proposalId, clip(author, 200), text).run();
  } catch (e) {
    if (missing(e)) return { error: 'Comments need migration 0010', status: 501 };
    throw e;
  }
  await notify(env, 'Blueprint comment', `${author} on blueprint ${proposalId}:\n\n${text}`);
  return { ok: true };
}
