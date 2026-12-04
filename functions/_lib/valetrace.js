import { paymentPlans, referral } from '../../src/data/site.ts';
import { addBlueprintComment, adminLockBlueprint, clientApproveBlueprint, createBlueprint, reviseBlueprint, sendBlueprint, updateBlueprint } from './blueprint.js';
import { blueprintCopilot } from './copilot.js';
import { capacity as capacityView, creditReferral, ensureRefCode, setChangeStatus, setTriage, triageInbox } from './growth.js';
import { addBuildEntry, githubAction, handleGithubWebhook, inviteCollaborator, listBuildLog, updateBuildEntry } from './buildlog.js';
import { projectVisible, sendChangeRequest } from './phases.js';
import { json, putSetting, rateLimit, session, setting } from './util.js';
import { addCheck, launchReadiness, saveMobile, setQaItem, signQa } from './verify.js';
import { maskEmail } from './workflow.js';

const bad = (m, s = 400) => json({ ok: false, error: m }, s);
const int = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) ? n : 0; };
const missing = (e) => /no such (column|table)|has no column|no column named/i.test(String(e?.message || e));
const parse = (v, dv) => { try { return v ? JSON.parse(v) : dv; } catch { return dv; } };

async function rows(env, sql, ...args) {
  try { return (await env.DB.prepare(sql).bind(...args).all()).results || []; }
  catch (e) { if (missing(e)) return []; throw e; }
}
async function one(env, sql, ...args) {
  try { return await env.DB.prepare(sql).bind(...args).first(); }
  catch (e) { if (missing(e)) return null; throw e; }
}

function group(list, key, limit) {
  const out = {};
  for (const row of list) {
    const id = row[key];
    if (!out[id]) out[id] = [];
    if (!limit || out[id].length < limit) out[id].push(row);
  }
  return out;
}

export async function portalVT(env, uid, data) {
  const vt = {
    refCode: null, blueprints: [], draftPending: false, buildLog: {}, checks: {}, qa: {}, qaItems: {},
    mobile: {}, readiness: {}, changeRequests: {}, approvalComments: {}, referrals: [], github: {},
  };
  try {
    const user = await one(env, 'SELECT ref_code FROM users WHERE id=?', uid);
    vt.refCode = user?.ref_code || null;
    const props = await rows(env, "SELECT * FROM proposals WHERE user_id=? AND COALESCE(kind,'proposal')='blueprint' ORDER BY id DESC", uid);
    vt.draftPending = props.some((p) => p.status === 'draft');
    const visible = props.filter((p) => p.status !== 'draft');
    const comments = await rows(env, 'SELECT * FROM proposal_comments WHERE proposal_id IN (SELECT id FROM proposals WHERE user_id=?) ORDER BY id', uid);
    vt.blueprints = visible.map((p) => ({
      id: p.id, version: p.version || 1, status: p.status, title: p.title, amount: p.amount, timeline: p.timeline,
      package_type: p.package_type, payment_plan: p.payment_plan, blueprint: parse(p.blueprint_json, {}),
      client_approved_at: p.client_approved_at || null, admin_locked_at: p.admin_locked_at || null,
      comments: comments.filter((c) => c.proposal_id === p.id),
    }));
    const logs = await rows(env, `SELECT b.id, b.project_id, b.summary, b.ci_status, b.human_reviewed, b.created_at, b.url
      FROM build_log b JOIN projects p ON p.id=b.project_id
      WHERE (p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?))
      AND b.visible=1 AND COALESCE(b.summary,'') != '' ORDER BY b.id DESC LIMIT 400`, uid, uid);
    vt.buildLog = group(logs, 'project_id', 30);
    const checks = await rows(env, `SELECT c.* FROM check_results c JOIN projects p ON p.id=c.project_id
      WHERE p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?) ORDER BY c.id DESC LIMIT 400`, uid, uid);
    const latest = {};
    for (const c of checks) {
      if (!latest[c.project_id]) latest[c.project_id] = {};
      if (!latest[c.project_id][c.kind]) latest[c.project_id][c.kind] = c;
    }
    vt.checks = Object.fromEntries(Object.entries(latest).map(([id, kinds]) => [id, Object.values(kinds)]));
    const qaRows = await rows(env, `SELECT q.* FROM qa_items q JOIN projects p ON p.id=q.project_id
      WHERE p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?) ORDER BY q.ord, q.id`, uid, uid);
    const signed = await rows(env, `SELECT project_id, created_at FROM approvals WHERE what='qa_signed' AND project_id IN (SELECT id FROM projects WHERE user_id=? OR id IN (SELECT project_id FROM project_members WHERE user_id=?)) ORDER BY id DESC`, uid, uid);
    for (const item of qaRows) {
      if (!vt.qaItems[item.project_id]) vt.qaItems[item.project_id] = [];
      vt.qaItems[item.project_id].push({ label: item.label, platform: item.platform, done: !!item.done });
      if (!vt.qa[item.project_id]) vt.qa[item.project_id] = { done: 0, total: 0, requiredOpen: 0, signedAt: signed.find((s) => s.project_id === item.project_id)?.created_at || null };
      vt.qa[item.project_id].total += 1;
      if (item.done) vt.qa[item.project_id].done += 1;
      if (item.required && !item.done) vt.qa[item.project_id].requiredOpen += 1;
    }
    const mobiles = await rows(env, `SELECT m.* FROM mobile_readiness m JOIN projects p ON p.id=m.project_id
      WHERE p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?)`, uid, uid);
    for (const m of mobiles) vt.mobile[m.project_id] = m;
    const crs = await rows(env, `SELECT c.id, c.project_id, c.status, c.created_at, c.body FROM change_requests c JOIN projects p ON p.id=c.project_id
      WHERE p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?) ORDER BY c.id DESC`, uid, uid);
    vt.changeRequests = group(crs, 'project_id');
    const notes = await rows(env, `SELECT c.* FROM approval_comments c JOIN projects p ON p.id=c.project_id
      WHERE p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?) ORDER BY c.id`, uid, uid);
    vt.approvalComments = group(notes, 'project_id');
    const refs = await rows(env, 'SELECT id, referred_email, status, credit_usd, created_at FROM referrals WHERE referrer_user_id=? ORDER BY id DESC', uid);
    vt.referrals = refs.map((r) => ({ id: r.id, maskedEmail: maskEmail(r.referred_email), status: r.status, credit_usd: r.credit_usd, created_at: r.created_at }));
    for (const p of data.projects || []) {
      vt.github[p.id] = { repo: p.github_repo || null, status: p.github_status || null, invited: p.github_status === 'invited' };
      try { vt.readiness[p.id] = await launchReadiness(env, p.id); } catch { vt.readiness[p.id] = { ready: true, legacy: true, missing: [] }; }
    }
  } catch (e) {
    if (!missing(e)) { /* a partial vt bundle is safer than failing the portal */ }
  }
  data.vt = vt;
  return data;
}

export async function adminVTData(env) {
  const out = {
    buildLog: [], checks: [], qa: [], mobile: [], changeRequests: [], comments: [], referrals: [], approvals: [],
    aiTranscripts: [], capacity: null, settings: {}, config: {
      github: !!(env.GITHUB_TOKEN || (env.GITHUB_APP_ID && env.GITHUB_PRIVATE_KEY && env.GITHUB_INSTALLATION_ID)),
      webhook: !!env.GITHUB_WEBHOOK_SECRET,
      anthropic: !!(env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL),
      openai: !!(env.OPENAI_API_KEY && env.OPENAI_MODEL),
    },
  };
  out.buildLog = await rows(env, 'SELECT * FROM build_log ORDER BY id DESC LIMIT 200');
  out.checks = await rows(env, 'SELECT * FROM check_results ORDER BY id DESC LIMIT 200');
  out.qa = await rows(env, 'SELECT * FROM qa_items ORDER BY project_id, ord, id');
  out.mobile = await rows(env, 'SELECT * FROM mobile_readiness');
  out.changeRequests = await rows(env, 'SELECT * FROM change_requests ORDER BY id DESC LIMIT 200');
  out.comments = await rows(env, 'SELECT * FROM proposal_comments ORDER BY id DESC LIMIT 200');
  out.referrals = await rows(env, 'SELECT * FROM referrals ORDER BY id DESC LIMIT 200');
  out.approvals = await rows(env, 'SELECT * FROM approvals ORDER BY id DESC LIMIT 200');
  out.aiTranscripts = await rows(env, 'SELECT project_id, COUNT(*) n FROM ai_messages GROUP BY project_id');
  out.settings = { payplan: await setting(env, 'payplan', paymentPlans), capacity: await setting(env, 'capacity', { maxActive: 10 }), autoReview: await setting(env, 'autoReview', true) };
  try { out.capacity = await capacityView(env); } catch { out.capacity = null; }
  return out;
}

async function projectBundle(env, id) {
  const project = await one(env, 'SELECT p.*, u.email FROM projects p LEFT JOIN users u ON u.id=p.user_id WHERE p.id=?', id);
  if (!project) return null;
  const proposal = project.proposal_id ? await one(env, 'SELECT * FROM proposals WHERE id=?', project.proposal_id) : null;
  return {
    ok: true,
    project,
    proposal,
    blueprint: parse(proposal?.blueprint_json, null),
    versions: await rows(env, 'SELECT * FROM proposal_versions WHERE proposal_id=? ORDER BY version', project.proposal_id || 0),
    approvals: await rows(env, 'SELECT * FROM approvals WHERE project_id=? OR proposal_id=? ORDER BY id', id, project.proposal_id || 0),
    milestones: await rows(env, 'SELECT * FROM milestones WHERE project_id=? ORDER BY ord, id', id),
    invoices: await rows(env, 'SELECT * FROM invoices WHERE project_id=? ORDER BY id', id),
    payments: await rows(env, 'SELECT pay.* FROM payments pay JOIN invoices i ON i.id=pay.invoice_id WHERE i.project_id=? ORDER BY pay.id', id),
    files: await rows(env, 'SELECT id, project_id, name, size, uploaded_by, created_at FROM files WHERE project_id=? ORDER BY id DESC', id),
    messages: await rows(env, 'SELECT * FROM messages WHERE project_id=? ORDER BY id', id),
    buildLog: await rows(env, 'SELECT * FROM build_log WHERE project_id=? ORDER BY id DESC', id),
    checks: await rows(env, 'SELECT * FROM check_results WHERE project_id=? ORDER BY id DESC', id),
    qaItems: await rows(env, 'SELECT * FROM qa_items WHERE project_id=? ORDER BY ord, id', id),
    readiness: await launchReadiness(env, id).catch(() => ({ ready: true, legacy: true, missing: [] })),
    mobile: await one(env, 'SELECT * FROM mobile_readiness WHERE project_id=?', id),
    changeRequests: await rows(env, 'SELECT * FROM change_requests WHERE project_id=? ORDER BY id DESC', id),
    aiCount: (await one(env, 'SELECT COUNT(*) n FROM ai_messages WHERE project_id=?', id))?.n || 0,
    github: { repo: project.github_repo || null, status: project.github_status || null, client_github: project.client_github || null },
    capacity: { targetLaunchAt: project.target_launch_at || null },
  };
}

export async function publicVT(p, seg, m, req, env, ip, body, origin, waitUntil) {
  if (seg[0] !== 'vt') return null;
  if (seg[1] === 'blueprints' && seg[3] === 'approve' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const d = await body(req);
    const r = await clientApproveBlueprint(env, { userId: s.user_id, email: s.email, proposalId: int(seg[2]), version: d.version, waitUntil, origin, plans: paymentPlans });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[1] === 'blueprints' && seg[3] === 'comments' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    if (!(await rateLimit(env, `bpc:${s.user_id}`, 30, 3600))) return bad('Slow down', 429);
    const d = await body(req, 8000);
    const r = await addBlueprintComment(env, { proposalId: int(seg[2]), userId: s.user_id, author: s.name || s.email, body: d.body });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (p === 'vt/github/webhook' && m === 'POST') {
    const r = await handleGithubWebhook(env, req, waitUntil);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[1] === 'projects' && seg[3] === 'build-log' && m === 'GET') {
    const s = await session(req, env, false); if (!s) return bad('Unauthorized', 401);
    const id = int(seg[2]);
    if (!(await projectVisible(env, s.user_id, id))) return bad('Not found', 404);
    const after = new URL(req.url).searchParams.get('after');
    return json({ ok: true, rows: await listBuildLog(env, id, after) });
  }
  if (seg[1] === 'projects' && seg[3] === 'readiness' && m === 'GET') {
    const s = await session(req, env, false); if (!s) return bad('Unauthorized', 401);
    const id = int(seg[2]);
    if (!(await projectVisible(env, s.user_id, id))) return bad('Not found', 404);
    return json({ ok: true, ...(await launchReadiness(env, id)) });
  }
  if (seg[1] === 'projects' && seg[3] === 'approval-comments' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const id = int(seg[2]);
    if (!(await projectVisible(env, s.user_id, id))) return bad('Not found', 404);
    const d = await body(req, 8000);
    const text = String(d.body || '').trim();
    if (!text) return bad('Write a comment');
    const subject = String(d.subject || 'approval').slice(0, 120);
    try {
      await env.DB.prepare('INSERT INTO approval_comments (project_id, subject, author, body) VALUES (?,?,?,?)').bind(id, subject, s.name || s.email, text.slice(0, 4000)).run();
    } catch (e) {
      if (missing(e)) return bad('Approval comments need migration 0012', 501);
      throw e;
    }
    const { audit } = await import('./phases.js');
    if (d.decision === 'approve' || d.decision === 'changes') {
      const { approvalTrail } = await import('./phase4.js');
      const trail = approvalTrail({ actor: s.name || s.email, decision: d.decision, subject, comment: text });
      await audit(env, trail.actor, trail.action, 'project:' + id + ':' + trail.target, trail.detail);
    } else await audit(env, s.name || s.email, 'approval.comment', 'project:' + id + ':' + subject, text.slice(0, 180));
    return json({ ok: true });
  }
  if (seg[1] === 'projects' && seg[3] === 'change-requests' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const id = int(seg[2]);
    const d = await body(req, 8000);
    const r = await sendChangeRequest(env, { userId: s.user_id, projectId: id, body: d.body, source: d.source, author: s.name || s.email, draftId: int(d.draftId) || undefined });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[1] === 'projects' && seg[3] === 'mobile' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const id = int(seg[2]);
    if (!(await projectVisible(env, s.user_id, id))) return bad('Not found', 404);
    const d = await body(req);
    if (d.bundle_id && !/^[a-zA-Z][\w-]*(\.[a-zA-Z][\w-]*)+$/.test(String(d.bundle_id))) return bad('Enter a bundle id like com.studio.app');
    const r = await saveMobile(env, id, d, { client: true });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[1] === 'projects' && seg[3] === 'github' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const id = int(seg[2]);
    if (!(await projectVisible(env, s.user_id, id))) return bad('Not found', 404);
    const d = await body(req);
    const name = String(d.username || '').trim();
    if (!/^[A-Za-z0-9-]{1,39}$/.test(name)) return bad('Enter a GitHub username');
    try { await env.DB.prepare('UPDATE projects SET client_github=? WHERE id=?').bind(name, id).run(); } catch { return bad('GitHub usernames need migration 0010', 501); }
    const job = inviteCollaborator(env, id, name, 'pull').catch(() => {});
    if (typeof waitUntil === 'function') waitUntil(job);
    const row = await env.DB.prepare('SELECT github_status FROM projects WHERE id=?').bind(id).first();
    return json({ ok: true, status: row?.github_status || 'pending' });
  }
  if (p === 'vt/referrals/code' && m === 'POST') {
    const s = await session(req, env, true); if (!s) return bad('Unauthorized', 401);
    const code = await ensureRefCode(env, s.user_id);
    if (!code) return bad('Referral codes need migration 0010', 501);
    return json({ ok: true, code, link: `${origin}/start?ref=${code}`, note: referral.note });
  }
  return null;
}

export async function adminVT(a, seg, m, req, env, origin, body, waitUntil) {
  if (seg[1] !== 'vt') return null;
  if (a === 'vt' && m === 'GET') return json(await adminVTData(env));
  if (a === 'vt/inbox' && m === 'GET') return json({ ok: true, items: await triageInbox(env), capacity: await capacityView(env) });
  if (a === 'vt/capacity' && m === 'GET') return json({ ok: true, ...(await capacityView(env)) });
  if (seg[2] === 'ai' && seg[3] && m === 'GET') {
    const transcript = await rows(env, 'SELECT role, body, created_at FROM ai_messages WHERE project_id=? ORDER BY id DESC LIMIT 200', int(seg[3]));
    return json({ ok: true, messages: transcript });
  }
  if (seg[2] === 'project' && seg[3] && m === 'GET') {
    const bundle = await projectBundle(env, int(seg[3]));
    return bundle ? json(bundle) : bad('Not found', 404);
  }
  if (m !== 'POST') return bad('Method', 405);
  if (seg[2] === 'copilot') {
    const d = await body(req, 8000);
    return json(await blueprintCopilot(env, { quote_id: int(d.quote_id), lead_id: int(d.lead_id), notes: d.notes }));
  }
  if (seg[2] === 'blueprint' && !seg[3]) {
    const d = await body(req, 40000);
    const r = await createBlueprint(env, d, { plans: paymentPlans });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'blueprint' && seg[3] && !seg[4]) {
    const d = await body(req, 40000);
    const r = await updateBlueprint(env, int(seg[3]), d, { plans: paymentPlans });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'blueprint' && seg[4] === 'send') {
    const r = await sendBlueprint(env, int(seg[3]), { origin, plans: paymentPlans });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'blueprint' && seg[4] === 'lock') {
    const r = await adminLockBlueprint(env, int(seg[3]), { waitUntil, origin, plans: paymentPlans });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'blueprint' && seg[4] === 'revise') {
    const fields = await body(req, 40000);
    const r = await reviseBlueprint(env, int(seg[3]), fields, { plans: paymentPlans });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'provision' && seg[3]) {
    const r = await (await import('./phases.js')).provisionWorkspace(env, int(seg[3]), { waitUntil, origin, plans: paymentPlans, actor: 'studio' });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'build-log' && !seg[3]) {
    const d = await body(req);
    const r = await addBuildEntry(env, d);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'build-log' && seg[3]) {
    const d = await body(req);
    const r = await updateBuildEntry(env, int(seg[3]), d);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'checks') {
    const d = await body(req);
    const r = await addCheck(env, { ...d, project_id: int(d.project_id), source: 'manual' });
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'qa' && seg[3]) {
    const d = await body(req);
    const r = await setQaItem(env, int(seg[3]), d);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'qa-sign' && seg[3]) {
    const r = await signQa(env, int(seg[3]));
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'mobile' && seg[3]) {
    const d = await body(req);
    const r = await saveMobile(env, int(seg[3]), d);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'triage' && seg[3]) {
    const d = await body(req);
    const r = await setTriage(env, decodeURIComponent(seg.slice(3).join('/')), d.status, d.snooze_until);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'change-request' && seg[3]) {
    const d = await body(req);
    const r = await setChangeStatus(env, int(seg[3]), d.status);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'referral' && seg[3]) {
    const d = await body(req);
    const r = await creditReferral(env, int(seg[3]), d.status, d.credit_usd ?? referral.creditUsd);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'github' && seg[3]) {
    const d = await body(req);
    const r = await githubAction(env, int(seg[3]), d, origin);
    return r.error ? bad(r.error, r.status) : json(r);
  }
  if (seg[2] === 'settings') {
    const d = await body(req, 8000);
    if (d.payplan) await putSetting(env, 'payplan', d.payplan);
    if (d.capacity) await putSetting(env, 'capacity', d.capacity);
    if (d.autoReview != null) await putSetting(env, 'autoReview', !!d.autoReview);
    return json({ ok: true });
  }
  return null;
}
