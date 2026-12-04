// Phase 4 delivery UX. Pure helpers stay importable in tests.
// Database calls are wrapped so the app still runs before migration 0012.

export const PIPELINE = [
  { id: 'blueprint', label: 'Blueprint' },
  { id: 'design', label: 'Design' },
  { id: 'build', label: 'Build' },
  { id: 'verify', label: 'Verify' },
  { id: 'launch', label: 'Launch' },
  { id: 'handover', label: 'Handover' },
  { id: 'care', label: 'Warranty / care' },
];

const STEP_OF = {
  new: 'blueprint', qualified: 'blueprint', proposal_sent: 'blueprint', accepted: 'blueprint', kickoff: 'blueprint',
  deposit_paid: 'design', design: 'design',
  build: 'build', active: 'build',
  qa: 'verify', verify: 'verify', accepted_final: 'verify',
  final_paid: 'launch', launched: 'launch',
  handover: 'handover',
  warranty: 'care', care: 'care',
};

export function pipelineIndex(projectStatus, leadStage) {
  const a = PIPELINE.findIndex((s) => s.id === STEP_OF[projectStatus]);
  const b = PIPELINE.findIndex((s) => s.id === STEP_OF[leadStage]);
  return Math.max(a, b, 0);
}

export function waitingFor(stepId, ctx = {}) {
  if (stepId === 'blueprint') return ctx.blueprintSigned ? 'studio' : 'you';
  if (stepId === 'verify') return ctx.stagingApproved ? 'studio' : 'you';
  if (stepId === 'handover') return ctx.reviewRequested ? 'you' : 'studio';
  if (stepId === 'care') return 'done';
  return 'studio';
}

export function pipelineSteps({ projectStatus, leadStage, dates = {}, links = {}, ctx = {} } = {}) {
  const current = pipelineIndex(projectStatus, leadStage);
  return PIPELINE.map((step, i) => ({
    id: step.id,
    label: step.label,
    state: i < current ? 'done' : i === current ? 'current' : 'upcoming',
    enteredAt: dates[step.id] || null,
    waitingOn: i === current ? waitingFor(step.id, ctx) : (i < current ? 'done' : null),
    href: links[step.id] || null,
  }));
}

export function filterClientBuildLog(rows) {
  return (rows || []).filter((row) => {
    if (!row) return false;
    if (row.internal === 1 || row.internal === true || row.source === 'internal') return false;
    if (row.visible === 0 || row.visible === false) return false;
    return !!String(row.summary || '').trim();
  });
}

export function formatTimelineEvent(row = {}) {
  const kind = row.kind || (row.commit_sha ? 'commit' : row.preview_url ? 'deploy' : row.ci_status ? 'check' : 'note');
  const summary = String(row.summary || row.commit_message || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  const href = row.url && !/api\.github\.com|payload/i.test(row.url) ? row.url : null;
  return {
    id: row.id || null,
    kind,
    summary,
    status: row.ci_status || row.status || 'pending',
    at: row.created_at || row.deployed_at || null,
    href,
  };
}

export function anonymizeExcerpt(row = {}) {
  if (row.visible === 0 || row.internal === 1 || !row.human_reviewed) return null;
  const summary = String(row.summary || '').replace(/\b(project|client)\s+#?\d+\b/gi, 'a project').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!summary) return null;
  return { summary, status: row.ci_status || 'pending' };
}

export function approvalTrail({ actor, decision, subject, comment }) {
  if (decision !== 'approve' && decision !== 'changes') return { error: 'Choose approve or request changes' };
  return {
    actor: String(actor || 'client').slice(0, 120),
    action: decision === 'approve' ? 'approval.granted' : 'approval.changes',
    target: String(subject || '').slice(0, 120),
    detail: String(comment || '').slice(0, 500),
  };
}

export function changeRequestTransition(current, action) {
  if (action === 'draft') return { status: 'draft', notify: false };
  if (action === 'confirm' && current === 'draft') return { status: 'new', notify: true };
  if (action === 'confirm') return { error: 'Only a draft can be confirmed' };
  return { error: 'Unknown action' };
}

export function digestPlan({ keys = [], projectId, day, hour, weekday = 1, frequency = 'daily', quietStart = 21, quietEnd = 8 } = {}) {
  const key = `${projectId}:${day}`;
  if (frequency === 'weekly' && weekday !== 1) return { send: false, reason: 'weekly', key };
  if ((keys || []).includes(key)) return { send: false, reason: 'duplicate', key };
  if (hour >= quietStart || hour < quietEnd) return { send: false, reason: 'quiet-hours', key };
  return { send: true, reason: 'due', key };
}

export function digestItems({ approvals = 0, buildEntries = 0, invoices = 0, messages = 0 } = {}) {
  const items = [];
  if (approvals > 0) items.push({ kind: 'approval', title: approvals === 1 ? 'An approval is waiting on you' : `${approvals} approvals are waiting on you` });
  if (buildEntries > 0) items.push({ kind: 'build', title: buildEntries === 1 ? 'A new build update' : `${buildEntries} new build updates` });
  if (invoices > 0) items.push({ kind: 'invoice', title: invoices === 1 ? 'An invoice is due' : `${invoices} invoices are due` });
  if (messages > 0) items.push({ kind: 'message', title: 'A message is waiting' });
  return items;
}

const missing = (e) => /no such (column|table)|has no column|no column named/i.test(String(e?.message || e));

export async function runDigests(env, { userId, now = new Date() } = {}) {
  if (!env?.DB) return { ok: true, sent: 0 };
  let hour = now.getUTCHours();
  let weekday = now.getUTCDay();
  let frequency = 'daily';
  try {
    const { bizTz, tzOffsetMin, setting } = await import('./util.js');
    const tz = await bizTz(env);
    const shifted = new Date(now.getTime() + tzOffsetMin(tz, now) * 60000);
    hour = shifted.getUTCHours();
    weekday = shifted.getUTCDay();
    const pref = await setting(env, 'digest', { frequency: 'daily' });
    frequency = pref?.frequency === 'weekly' ? 'weekly' : 'daily';
  } catch { /* default daily, UTC hour */ }
  const day = now.toISOString().slice(0, 10);
  let projects = [];
  try {
    const sql = userId
      ? 'SELECT id, name, user_id FROM projects WHERE user_id=? OR id IN (SELECT project_id FROM project_members WHERE user_id=?)'
      : 'SELECT id, name, user_id FROM projects';
    const stmt = env.DB.prepare(sql);
    projects = ((userId ? await stmt.bind(userId, userId).all() : await stmt.all()).results) || [];
  } catch (e) { if (!missing(e)) throw e; return { ok: true, sent: 0 }; }
  let sent = 0;
  for (const project of projects) {
    let existing = null;
    try { existing = await env.DB.prepare('SELECT id FROM digest_sends WHERE project_id=? AND day=?').bind(project.id, day).first(); }
    catch (e) { if (missing(e)) return { ok: true, sent, skipped: 'migration' }; throw e; }
    const decision = digestPlan({ keys: existing ? [`${project.id}:${day}`] : [], projectId: project.id, day, hour, weekday, frequency });
    if (!decision.send) continue;
    let approvals = 0, buildEntries = 0, invoices = 0, messages = 0;
    try { approvals = (await env.DB.prepare("SELECT COUNT(*) n FROM milestones WHERE project_id=? AND state='client_review'").bind(project.id).first())?.n || 0; } catch { /* optional */ }
    try { buildEntries = (await env.DB.prepare("SELECT COUNT(*) n FROM build_log WHERE project_id=? AND visible=1 AND created_at>=datetime('now','-1 day')").bind(project.id).first())?.n || 0; } catch { /* optional */ }
    try { invoices = (await env.DB.prepare("SELECT COUNT(*) n FROM invoices WHERE project_id=? AND status='open'").bind(project.id).first())?.n || 0; } catch { /* optional */ }
    try { messages = (await env.DB.prepare("SELECT COUNT(*) n FROM messages WHERE project_id=? AND author NOT IN ('Valetrace','VeriShipped') AND read_at IS NULL").bind(project.id).first())?.n || 0; } catch { messages = 0; }
    const items = digestItems({ approvals, buildEntries, invoices, messages });
    if (!items.length) continue;
    try {
      await env.DB.prepare('INSERT INTO digest_sends (project_id, day, kind) VALUES (?,?,?)').bind(project.id, day, frequency).run();
    } catch (e) {
      if (/UNIQUE/i.test(String(e?.message || e)) || missing(e)) continue;
      throw e;
    }
    const text = items.map((item) => `• ${item.title}`).join('\n');
    try {
      const { notify } = await import('./util.js');
      const user = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(project.user_id).first();
      if (user?.email) await notify(env, `Update on ${project.name}`, `${project.name}\n\n${text}\n\nOpen your portal to respond. This is the only digest for this project today.`, user.email, { label: 'Open portal', url: '/portal' });
    } catch { /* email stays optional */ }
    try {
      await env.DB.prepare('INSERT INTO notifications (user_id, title, body, href) VALUES (?,?,?,?)').bind(project.user_id, 'Project update', items.map((i) => i.title).join(' · '), '#/overview/' + project.id).run();
    } catch { /* notifications optional */ }
    sent += 1;
  }
  return { ok: true, sent };
}
