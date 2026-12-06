// Database workflows for phases 2–5. New columns are optional until migration 0008 is applied.
import { notify, clip, STUDIO, setting, rateLimit } from './util.js';
import { aiText } from './ai.js';
import { ALEX_IDENTITY } from './ai/identity.js';
import { ALEX_DISCOVERY } from './ai/discovery.js';
import {
  changed, milestonesFor, warrantyDays, finalDue, adminIntent, clientApprove,
  isStagingReview, isLaunchMilestone, launchLocked, estimateRange, creditLimit, clientReply,
  scrubClientAnswer, cleanUrl, deploymentFromHook, signFile, verifyFile, publicAnswerPlan,
  paymentPlanFor, splitAmounts, isMidPaymentMilestone, targetDays, isMobilePlan, groundedSuggestion,
} from './workflow.js';
import { launchReadiness, seedMobile, seedQa } from './verify.js';
import { convertReferral } from './growth.js';

export async function audit(env, actor, action, target, detail) {
  try {
    await env.DB.prepare('INSERT INTO audit_events (actor, action, target, detail) VALUES (?,?,?,?)').bind(String(actor || 'system').slice(0, 120), String(action).slice(0, 80), String(target || '').slice(0, 120), String(detail || '').slice(0, 2000)).run();
  } catch { /* migration 0009 */ }
}
export async function recordApproval(env, row) {
  try {
    await env.DB.prepare('INSERT INTO approvals (project_id, proposal_id, version, what, user_id, actor) VALUES (?,?,?,?,?,?)').bind(row.project_id || null, row.proposal_id || null, row.version || 1, String(row.what || '').slice(0, 200), row.user_id || null, String(row.actor || '').slice(0, 200)).run();
  } catch { /* migration 0009 */ }
}
export async function recordPayment(env, invoiceId, amount, provider, externalId) {
  try {
    await env.DB.prepare('INSERT INTO payments (invoice_id, amount, provider, external_id, status) VALUES (?,?,?,?,?)').bind(invoiceId, amount || 0, provider || 'stripe', externalId || '', 'paid').run();
  } catch { /* migration 0009 */ }
}

async function sendMail(env, subject, text, to) {
  if (typeof env.notify === 'function') return env.notify(env, subject, text, to);
  return notify(env, subject, text, to);
}

export async function notifyOnce(env, key, subject, text, to) {
  try {
    await env.DB.prepare('INSERT INTO event_log (idem_key) VALUES (?)').bind(key).run();
  } catch (e) {
    if (/UNIQUE/i.test(String(e && e.message || e))) return false;
  }
  await sendMail(env, subject, text, to);
  return true;
}

export async function notifyUser(env, userId, title, body, href, key) {
  try {
    await env.DB.prepare('INSERT INTO notifications (user_id,title,body,href,idem_key) VALUES (?,?,?,?,?)').bind(userId, title, body || '', href || '', key).run();
    return true;
  } catch (e) {
    if (/UNIQUE/i.test(String(e && e.message || e))) return false;
    try { await env.DB.prepare('INSERT INTO notifications (user_id,title,body,href) VALUES (?,?,?,?)').bind(userId, title, body || '', href || '').run(); } catch { /* table or column missing */ }
    return false;
  }
}

async function wantsEmail(env, userId, category) {
  try {
    const r = await env.DB.prepare('SELECT email_enabled FROM notification_prefs WHERE client_id=? AND category=?').bind(userId, category).first();
    if (!r) return true;
    return !!r.email_enabled;
  } catch { return true; }
}

async function emailClient(env, userId, category, key, subject, text, to) {
  if (!(await wantsEmail(env, userId, category))) return false;
  return notifyOnce(env, key, subject, text, to);
}

const schemaMissing = (e) => /no such (column|table)|has no column|no column named/i.test(String(e?.message || e));
const uniqueHit = (e) => /UNIQUE/i.test(String(e?.message || e));
const DEFAULT_PLANS = { threshold: 3000, two: [50, 50], three: [40, 30, 30] }; // VT-CONFIRM matches site.ts paymentPlans

async function plansFor(env, opts) {
  if (opts.plans) return opts.plans;
  const saved = await setting(env, 'payplan', null);
  if (saved && Array.isArray(saved.two) && Array.isArray(saved.three)) return saved;
  return DEFAULT_PLANS;
}

async function projectForProposal(env, proposalId) {
  try {
    return { row: await env.DB.prepare('SELECT id, provisioned_at FROM projects WHERE proposal_id=?').bind(proposalId).first(), rich: true };
  } catch (e) {
    if (!schemaMissing(e)) throw e;
    return { row: await env.DB.prepare('SELECT id FROM projects WHERE proposal_id=?').bind(proposalId).first(), rich: false };
  }
}
const alreadyLive = (found) => !!(found?.row && (!found.rich || found.row.provisioned_at));

async function claimProposal(env, id) {
  try {
    return await env.DB.prepare("UPDATE proposals SET status='accepted', accepted_at=COALESCE(accepted_at,CURRENT_TIMESTAMP), locked=1 WHERE id=? AND status IN ('sent','client_approved')").bind(id).run();
  } catch (e) {
    if (!schemaMissing(e)) throw e;
    return await env.DB.prepare("UPDATE proposals SET status='accepted', accepted_at=CURRENT_TIMESTAMP WHERE id=? AND status='sent'").bind(id).run();
  }
}

async function insertProject(env, pr, userId, planName, launchDays) {
  const days = pr.warranty_days || warrantyDays(pr.package_type);
  const attempts = [
    ['INSERT INTO projects (user_id,proposal_id,name,package_type,warranty_days,payment_plan,target_launch_at) VALUES (?,?,?,?,?,?, CASE WHEN ?=0 THEN NULL ELSE date(\'now\', \'+\' || ? || \' days\') END) RETURNING id', [userId, pr.id, pr.title, pr.package_type || null, days, planName, launchDays, launchDays]],
    ['INSERT INTO projects (user_id,proposal_id,name,package_type,warranty_days) VALUES (?,?,?,?,?) RETURNING id', [userId, pr.id, pr.title, pr.package_type || null, days]],
    ['INSERT INTO projects (user_id,proposal_id,name) VALUES (?,?,?) RETURNING id', [userId, pr.id, pr.title]],
  ];
  let last;
  for (const [sql, args] of attempts) {
    try { return await env.DB.prepare(sql).bind(...args).first(); }
    catch (e) {
      last = e;
      if (uniqueHit(e)) {
        const existing = await env.DB.prepare('SELECT id FROM projects WHERE proposal_id=?').bind(pr.id).first();
        if (existing) return existing;
      }
      if (!schemaMissing(e) && !uniqueHit(e)) throw e;
    }
  }
  throw last;
}

async function seedWorkspace(env, pr, projectId, userId, email, legacy, depAmt, pct) {
  const titles = milestonesFor(pr.package_type, pr.milestones_json);
  const nMs = await env.DB.prepare('SELECT COUNT(*) n FROM milestones WHERE project_id=?').bind(projectId).first();
  const label = `Deposit (${pct}%) — ${pr.title}`;
  let deposit = null;
  try { deposit = await env.DB.prepare("SELECT id FROM invoices WHERE project_id=? AND kind='deposit'").bind(projectId).first(); }
  catch (e) { if (!schemaMissing(e)) throw e; deposit = await env.DB.prepare("SELECT id FROM invoices WHERE project_id=? AND label LIKE 'Deposit (%'").bind(projectId).first(); }
  const msgs = await env.DB.prepare('SELECT COUNT(*) n FROM messages WHERE project_id=?').bind(projectId).first();
  const welcome = legacy
    ? 'Thanks for accepting the proposal. Your deposit invoice is ready. Once it is paid we start the written spec.'
    : 'Your Blueprint is signed by both sides and your workspace is ready. Pay the deposit to start; you will see every commit in Build log.';
  const statements = [];
  if (!Number(nMs?.n)) statements.push(...titles.map((t, i) => env.DB.prepare('INSERT INTO milestones (project_id,title,ord,done,state) VALUES (?,?,?,0,?)').bind(projectId, t, i, 'pending')));
  statements.push(env.DB.prepare('INSERT OR IGNORE INTO project_members (project_id, user_id, role) VALUES (?,?,?)').bind(projectId, userId, 'owner'));
  if (!deposit) statements.push(env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount,kind) VALUES (?,?,?,?,?)').bind(userId, projectId, label, depAmt, 'deposit'));
  if (!Number(msgs?.n)) statements.push(env.DB.prepare('INSERT INTO messages (project_id,author,body) VALUES (?,?,?)').bind(projectId, STUDIO, welcome));
  statements.push(env.DB.prepare("INSERT OR IGNORE INTO proposal_versions (proposal_id, version, title, scope, amount, deposit_pct, timeline, status) VALUES (?,?,?,?,?,?,?,'accepted')").bind(pr.id, pr.version || 1, pr.title, pr.scope || '', pr.amount, pct, pr.timeline || ''));
  statements.push(env.DB.prepare("INSERT INTO approvals (project_id, proposal_id, version, what, user_id, actor) SELECT ?,?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM approvals WHERE project_id=? AND what='workspace_provisioned')").bind(projectId, pr.id, pr.version || 1, 'workspace_provisioned', userId, email || 'studio', projectId));
  const runSeq = async (list) => { for (const s of list) await s.run(); };
  try {
    if (statements.length && env.DB.batch) await env.DB.batch(statements);
    else await runSeq(statements);
  } catch (e) {
    if (!schemaMissing(e)) throw e;
    const rich = titles.map((t, i) => env.DB.prepare('INSERT INTO milestones (project_id,title,ord,done,state) VALUES (?,?,?,0,?)').bind(projectId, t, i, 'pending'));
    if (!Number(nMs?.n)) {
      try {
        if (env.DB.batch) await env.DB.batch(rich);
        else await runSeq(rich);
      } catch (err) {
        if (!schemaMissing(err)) throw err;
        const plain = titles.map((t, i) => env.DB.prepare('INSERT INTO milestones (project_id,title,ord,done) VALUES (?,?,?,0)').bind(projectId, t, i));
        if (env.DB.batch) await env.DB.batch(plain);
        else await runSeq(plain);
      }
    }
    if (!deposit) {
      try { await env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount,kind) VALUES (?,?,?,?,?)').bind(userId, projectId, label, depAmt, 'deposit').run(); }
      catch (err) {
        if (!schemaMissing(err)) throw err;
        await env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount) VALUES (?,?,?,?)').bind(userId, projectId, label, depAmt).run();
      }
    }
    if (!Number(msgs?.n)) await env.DB.prepare('INSERT INTO messages (project_id,author,body) VALUES (?,?,?)').bind(projectId, STUDIO, welcome).run();
    try { await env.DB.prepare("INSERT OR IGNORE INTO proposal_versions (proposal_id, version, title, scope, amount, deposit_pct, timeline, status) VALUES (?,?,?,?,?,?,?,'accepted')").bind(pr.id, pr.version || 1, pr.title, pr.scope || '', pr.amount, pct, pr.timeline || '').run(); } catch (err) { if (!schemaMissing(err)) throw err; }
    try { await env.DB.prepare('INSERT OR IGNORE INTO project_members (project_id, user_id, role) VALUES (?,?,?)').bind(projectId, userId, 'owner').run(); } catch (err) { if (!schemaMissing(err)) throw err; }
    await recordApproval(env, { project_id: projectId, proposal_id: pr.id, version: pr.version || 1, what: 'workspace_provisioned', user_id: userId, actor: email || 'studio' });
  }
}

export async function provisionWorkspace(env, proposalId, opts = {}) {
  const pr = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(proposalId).first();
  if (!pr) return { error: 'Not found', status: 404 };
  const userId = opts.userId || pr.user_id;
  const email = opts.email || '';
  const legacy = !!opts.legacy || pr.kind === 'proposal' || !pr.kind;
  if (!legacy && pr.kind === 'blueprint') {
    if (!pr.client_approved_at || !pr.admin_locked_at) return { error: 'Waiting for both sign-offs', status: 409 };
    try {
      const n = await env.DB.prepare("SELECT COUNT(DISTINCT what) c FROM approvals WHERE proposal_id=? AND version=? AND what IN ('blueprint_client_approved','blueprint_admin_locked')").bind(pr.id, pr.version || 1).first();
      if (Number(n?.c) !== 2) return { error: 'Waiting for both sign-offs', status: 409 };
    } catch (e) { if (!schemaMissing(e)) throw e; }
  }
  const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
  let found = await projectForProposal(env, pr.id);
  if (alreadyLive(found)) return { ok: true, project_id: found.row.id, duplicate: true };
  if (found.row) {
    for (let i = 0; i < 8; i++) {
      await pause();
      found = await projectForProposal(env, pr.id);
      if (alreadyLive(found)) return { ok: true, project_id: found.row.id, duplicate: true };
    }
  }
  let projectId = found.row?.id || null;
  if (!projectId) {
    const upd = await claimProposal(env, pr.id);
    if (!changed(upd)) {
      found = await projectForProposal(env, pr.id);
      if (alreadyLive(found)) return { ok: true, project_id: found.row.id, duplicate: true };
      if (found.row && !alreadyLive(found)) {
        for (let i = 0; i < 8; i++) {
          await pause();
          found = await projectForProposal(env, pr.id);
          if (alreadyLive(found)) return { ok: true, project_id: found.row.id, duplicate: true };
        }
      }
      if (found.row) projectId = found.row.id;
      else {
        const cur = await env.DB.prepare('SELECT status FROM proposals WHERE id=?').bind(pr.id).first();
        if (cur?.status === 'accepted') {
          for (let i = 0; i < 8 && !projectId; i++) {
            await pause();
            found = await projectForProposal(env, pr.id);
            if (alreadyLive(found)) return { ok: true, project_id: found.row.id, duplicate: true };
            if (found.row) projectId = found.row.id;
          }
        } else return { error: 'Already ' + (cur?.status || 'decided'), status: 400 };
      }
    }
  }
  const plans = await plansFor(env, opts);
  const plan = paymentPlanFor(pr.amount, plans);
  const pct = plan.parts[0]?.pct || Number(pr.deposit_pct) || 50;
  const depAmt = splitAmounts(pr.amount, plan.parts)[0] || 0;
  try { await env.DB.prepare('UPDATE proposals SET deposit_pct=? WHERE id=?').bind(pct, pr.id).run(); } catch (e) { if (!schemaMissing(e)) throw e; }
  try { await env.DB.prepare('UPDATE proposals SET payment_plan=? WHERE id=?').bind(plan.plan, pr.id).run(); } catch (e) { if (!schemaMissing(e)) throw e; }
  let blueprint = null;
  try { blueprint = pr.blueprint_json ? JSON.parse(pr.blueprint_json) : null; } catch { blueprint = null; }
  const launchDays = targetDays(blueprint);
  if (!projectId) {
    const again = await projectForProposal(env, pr.id);
    if (again.row) projectId = again.row.id;
    else projectId = (await insertProject(env, pr, userId, plan.plan, launchDays)).id;
  }
  await seedWorkspace(env, pr, projectId, userId, email, legacy, depAmt, pct);
  try {
    await env.DB.prepare('UPDATE projects SET payment_plan=?, payment_split=? WHERE id=?').bind(plan.plan, JSON.stringify(plan.parts.map((p) => p.pct)), projectId).run();
  } catch (e) { if (!schemaMissing(e)) throw e; }
  let platforms = blueprint?.platforms || [];
  if (isMobilePlan(pr.package_type, platforms)) await seedMobile(env, projectId);
  await seedQa(env, projectId, pr.package_type, platforms);
  try { await env.DB.prepare("UPDATE leads SET stage='accepted', value=? WHERE email=? AND stage!='lost'").bind(pr.amount, email).run(); } catch { /* leads table is unchanged */ }
  await audit(env, email || opts.actor || 'system', 'proposal.accept', 'proposal:' + pr.id, pr.title);
  await notifyOnce(env, `accept:${pr.id}`, `Proposal accepted: ${pr.title}`, `${email || 'A client'} accepted "${pr.title}" ($${pr.amount}).`);
  await notifyUser(env, userId, 'Project started', pr.title, '#/timeline/' + projectId, `accept-note:${pr.id}`);
  try { await convertReferral(env, email, projectId); } catch (e) { if (!schemaMissing(e)) throw e; }
  try { await env.DB.prepare('UPDATE projects SET provisioned_at=CURRENT_TIMESTAMP WHERE id=? AND provisioned_at IS NULL').bind(projectId).run(); }
  catch (e) { if (!schemaMissing(e)) throw e; }
  try {
    const mod = await import('./buildlog.js');
    const job = Promise.resolve(mod.provisionRepo(env, projectId, opts.origin)).catch(() => {});
    if (typeof opts.waitUntil === 'function') opts.waitUntil(job);
    else await job;
  } catch (e) {
    if (e?.code !== 'ERR_MODULE_NOT_FOUND' && !/Cannot find module|buildlog/i.test(String(e?.message || e))) { /* repo provisioning stays optional */ }
  }
  return { ok: true, project_id: projectId };
}

export async function acceptProposal(env, { userId, email, proposalId }) {
  const pr = await env.DB.prepare('SELECT * FROM proposals WHERE id=? AND user_id=?').bind(proposalId, userId).first();
  if (!pr) return { error: 'Not found', status: 404 };
  return provisionWorkspace(env, proposalId, { legacy: true, userId, email });
}

export async function markInvoicePaid(env, { invoiceId, sessionId }) {
  if (!invoiceId || !sessionId) return false;
  const r = await env.DB.prepare("UPDATE invoices SET status='paid', paid_at=CURRENT_TIMESTAMP WHERE id=? AND status!='paid' AND stripe_session=?").bind(invoiceId, sessionId).run();
  if (!changed(r)) return false;
  const inv = await env.DB.prepare('SELECT amount, kind, label, user_id, project_id FROM invoices WHERE id=?').bind(invoiceId).first();
  await recordPayment(env, invoiceId, inv?.amount || 0, 'stripe', sessionId);
  await audit(env, 'stripe', 'invoice.paid', 'invoice:' + invoiceId, sessionId);
  if (inv && inv.kind !== 'mid') {
    const stage = (inv.kind === 'final' || /final/i.test(inv.label || '')) ? 'final_paid' : 'deposit_paid';
    try { await env.DB.prepare("UPDATE leads SET stage=? WHERE email=(SELECT email FROM users WHERE id=?) AND stage!='lost'").bind(stage, inv.user_id).run(); } catch { /* stage names are unconstrained */ }
    if (stage === 'deposit_paid' && inv.project_id) {
      try { await env.DB.prepare("UPDATE projects SET status='design' WHERE id=? AND status IN ('kickoff','active','new','accepted')").bind(inv.project_id).run(); } catch { /* status column is always present */ }
    }
  }
  try {
    const user = inv?.user_id ? await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(inv.user_id).first() : null;
    if (user?.email) await notifyOnce(env, `receipt:${invoiceId}`, `Receipt: ${inv.label || 'invoice'}`, `Payment of $${inv.amount || 0} for ${inv.label || 'your invoice'} is confirmed. It is marked paid in your portal.`, user.email);
  } catch { /* receipt email is best-effort */ }
  return true;
}

async function activateCare(env, obj) {
  const careId = parseInt(obj.metadata?.care_id, 10) || 0;
  if (!careId) return false;
  const sub = obj.subscription || '';
  try {
    const r = await env.DB.prepare("UPDATE care_plans SET status='active', stripe_sub=? WHERE id=? AND status!='active'").bind(sub, careId).run();
    return changed(r);
  } catch (e) {
    if (!/no such column/i.test(String(e && e.message || e))) throw e;
    const r = await env.DB.prepare("UPDATE care_plans SET status='active' WHERE id=? AND status!='active'").bind(careId).run();
    return changed(r);
  }
}

export async function applyStripeEvent(env, ev) {
  if (!ev || ev.type === 'checkout.session.completed') {
    const obj = ev?.data?.object || {};
    if (obj.payment_status !== 'paid') return { ok: true, paid: false };
    if (obj.mode === 'subscription' || obj.metadata?.care_id) {
      const changedRow = await activateCare(env, obj);
      if (changedRow) await notifyOnce(env, `care:${ev.id || obj.id}`, 'Care plan subscription active', `Care plan #${obj.metadata?.care_id} is active.`);
      return { ok: true, care: true, paid: changedRow };
    }
    const id = parseInt(obj.metadata?.invoice_id, 10) || 0;
    const paid = await markInvoicePaid(env, { invoiceId: id, sessionId: obj.id });
    if (paid) await notifyOnce(env, `stripe:${ev.id || obj.id}`, `Invoice #${id} paid`, `Stripe confirmed session ${obj.id}. The portal did not mark this paid on its own.`);
    return { ok: true, paid };
  }
  if (ev.type === 'customer.subscription.deleted') {
    try { await env.DB.prepare("UPDATE care_plans SET status='cancelled' WHERE stripe_sub=?").bind(ev.data?.object?.id || '').run(); } catch { /* column missing */ }
    return { ok: true };
  }
  return { ok: true, ignored: true };
}

async function refreshProgress(env, projectId) {
  await env.DB.prepare('UPDATE projects SET progress=(SELECT CAST(100.0*SUM(done)/COUNT(*) AS INT) FROM milestones WHERE project_id=?) WHERE id=?').bind(projectId, projectId).run();
}

async function siblingsOf(env, projectId) {
  try {
    return (await env.DB.prepare('SELECT id, title, state, done FROM milestones WHERE project_id=?').bind(projectId).all()).results;
  } catch {
    return (await env.DB.prepare('SELECT id, title, done FROM milestones WHERE project_id=?').bind(projectId).all()).results;
  }
}

async function unlockLaunch(env, projectId) {
  try {
    await env.DB.prepare("UPDATE milestones SET state='in_progress', done=0 WHERE project_id=? AND COALESCE(state,'pending')='pending' AND title LIKE 'Launch%'").bind(projectId).run();
  } catch { /* state column missing */ }
}

export async function issueMidInvoice(env, projectId) {
  const proj = await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(projectId).first();
  if (!proj?.proposal_id || proj.payment_plan !== 'three') return null;
  let existing = null;
  try { existing = await env.DB.prepare("SELECT id FROM invoices WHERE project_id=? AND kind='mid'").bind(projectId).first(); }
  catch (e) { if (!schemaMissing(e)) throw e; return null; }
  if (existing) return existing.id;
  const pr = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(proj.proposal_id).first();
  if (!pr) return null;
  let pcts = [];
  try { pcts = JSON.parse(proj.payment_split || '[]'); } catch { pcts = []; }
  const parts = (Array.isArray(pcts) ? pcts : []).map((pct, i) => ({ pct: Number(pct) || 0 }));
  if (parts.length < 2) return null;
  const due = splitAmounts(pr.amount, parts)[1] || 0;
  if (due <= 0) return null;
  const label = `Mid-build (${parts[1].pct}%) — ${pr.title}`;
  try {
    const row = await env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount,kind) VALUES (?,?,?,?,?) RETURNING id').bind(proj.user_id, projectId, label, due, 'mid').first();
    await notifyUser(env, proj.user_id, 'Mid-build invoice ready', `${label}: $${due}`, '#/invoices', `mid-note:${projectId}`);
    return row?.id || null;
  } catch (e) {
    if (schemaMissing(e)) return null;
    throw e;
  }
}

export async function createFinalInvoice(env, projectId) {
  const proj = await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(projectId).first();
  if (!proj?.proposal_id) return null;
  const pr = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(proj.proposal_id).first();
  if (!pr) return null;
  let existing = null;
  try {
    existing = await env.DB.prepare("SELECT id FROM invoices WHERE project_id=? AND (kind='final' OR label LIKE 'Final — %')").bind(projectId).first();
  } catch {
    existing = await env.DB.prepare("SELECT id FROM invoices WHERE project_id=? AND label LIKE 'Final — %'").bind(projectId).first();
  }
  if (existing) return existing.id;
  let due;
  if (proj.payment_plan === 'three') {
    let issued = { s: 0 };
    try { issued = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoices WHERE project_id=? AND status!='void' AND kind IN ('deposit','mid')").bind(projectId).first(); }
    catch (e) {
      if (!schemaMissing(e)) throw e;
      issued = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoices WHERE project_id=? AND status='paid'").bind(projectId).first();
    }
    due = Math.max(0, Math.round(pr.amount || 0) - Math.round(issued?.s || 0));
  } else {
    const paid = await env.DB.prepare("SELECT COALESCE(SUM(amount),0) s FROM invoices WHERE project_id=? AND status='paid'").bind(projectId).first();
    due = finalDue(pr.amount, paid?.s || 0);
  }
  if (due <= 0) return null;
  const label = `Final — ${pr.title}`;
  let row;
  try {
    row = await env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount,kind) VALUES (?,?,?,?,?) RETURNING id').bind(proj.user_id, projectId, label, due, 'final').first();
  } catch (e) {
    if (!/no such column/i.test(String(e && e.message || e))) throw e;
    row = await env.DB.prepare('INSERT INTO invoices (user_id,project_id,label,amount) VALUES (?,?,?,?) RETURNING id').bind(proj.user_id, projectId, label, due).first();
  }
  await notifyUser(env, proj.user_id, 'Final invoice ready', `${label}: $${due}`, '#/invoices', `final-note:${projectId}`);
  let user = null;
  try { user = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(proj.user_id).first(); } catch { /* no users */ }
  if (user?.email) await emailClient(env, proj.user_id, 'invoice', `final-mail:${projectId}`, 'Your final invoice is ready', `The balance of $${due} is the project price minus what you have already paid. It is in your portal.`, user.email);
  return row?.id || null;
}

export async function applyLaunch(env, projectId) {
  const proj = await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(projectId).first();
  if (!proj) return { error: 'Not found', status: 404 };
  const days = proj.warranty_days || warrantyDays(proj.package_type);
  try {
    const r = await env.DB.prepare("UPDATE projects SET status='launched', launched_at=COALESCE(launched_at, CURRENT_TIMESTAMP), warranty_expires_at=datetime('now', ?) WHERE id=? AND warranty_expires_at IS NULL").bind(`+${Number(days) || 30} days`, projectId).run();
    if (changed(r)) {
      await notifyOnce(env, `launch:${projectId}`, `Launched: ${proj.name}`, `${proj.name} is live. The bug-fix warranty runs ${days} days from today.`);
      if (proj.staging_url) await recordDeployment(env, { project_id: projectId, preview_url: proj.staging_url, commit_message: 'Launched', status: 'live' });
      try {
        const auto = await setting(env, 'autoReview', true);
        if (auto !== false) await requestReview(env, projectId);
      } catch { /* review requests stay optional until the reviews table exists */ }
    }
    try {
      const { markReadyForHandover } = await import('./handover.js');
      await markReadyForHandover(env, projectId);
    } catch { /* handover columns arrive with migration 0014_handover */ }
    return { ok: true, warranty_days: days };
  } catch (e) {
    if (!/no such column/i.test(String(e && e.message || e))) throw e;
    const r = await env.DB.prepare("UPDATE projects SET status='launched' WHERE id=? AND status!='launched'").bind(projectId).run();
    if (changed(r)) await notifyOnce(env, `launch:${projectId}`, `Launched: ${proj.name}`, `${proj.name} is live.`);
    try {
      const { markReadyForHandover } = await import('./handover.js');
      await markReadyForHandover(env, projectId);
    } catch { /* handover columns arrive with migration 0014_handover */ }
    return { ok: true, warranty_days: days };
  }
}

async function afterApproved(env, ms, byAdmin, actor) {
  await recordApproval(env, { project_id: ms.project_id, version: 1, what: ms.title, actor: actor || (byAdmin ? 'studio' : 'client') });
  if (isMidPaymentMilestone(ms.title)) {
    try { await issueMidInvoice(env, ms.project_id); } catch (e) { if (!schemaMissing(e)) throw e; }
  }
  if (isStagingReview(ms.title)) {
    await unlockLaunch(env, ms.project_id);
    await createFinalInvoice(env, ms.project_id);
  }
  // A client approval never marks the project complete. Only the studio can launch it.
  if (byAdmin && isLaunchMilestone(ms.title)) await applyLaunch(env, ms.project_id);
}

export async function advanceMilestone(env, id, done) {
  const ms = await env.DB.prepare('SELECT * FROM milestones WHERE id=?').bind(id).first();
  if (!ms) return { error: 'Not found', status: 404 };
  const siblings = await siblingsOf(env, ms.project_id);
  if (done && isLaunchMilestone(ms.title) && launchLocked(siblings)) return { error: 'Launch stays locked until the client approves staging', status: 400 };
  const next = adminIntent(ms.state || (ms.done ? 'approved' : 'pending'), !!done, ms.title);
  if (next.error) return { error: next.error, status: 400 };
  if (next.state === 'client_review' && isStagingReview(ms.title)) {
    const gate = await launchReadiness(env, ms.project_id);
    if (!gate.legacy && !gate.ready) return { error: 'Approval room is locked: ' + gate.missing.join(', '), status: 409 };
  }
  try {
    await env.DB.prepare('UPDATE milestones SET done=?, state=? WHERE id=?').bind(next.done, next.state, id).run();
  } catch (e) {
    if (!/no such column/i.test(String(e && e.message || e))) throw e;
    await env.DB.prepare('UPDATE milestones SET done=? WHERE id=?').bind(next.state === 'approved' ? 1 : 0, id).run();
  }
  await refreshProgress(env, ms.project_id);
  if (next.state === 'approved') await afterApproved(env, ms, true, 'studio');
  const note = next.state === 'client_review' ? 'Sent to the client for review. They approve it in the portal.' : next.state === 'in_progress' ? 'Milestone started.' : 'Milestone updated';
  return { ok: true, state: next.state, note };
}

export async function clientApproveMilestone(env, userId, id) {
  const ms = await env.DB.prepare('SELECT * FROM milestones WHERE id=?').bind(id).first();
  if (!ms || !(await projectVisible(env, userId, ms.project_id))) return { error: 'Not found', status: 404 };
  if (isStagingReview(ms.title)) {
    const gate = await launchReadiness(env, ms.project_id);
    if (!gate.legacy && !gate.ready) return { error: 'Approval room is locked: ' + gate.missing.join(', '), status: 409 };
  }
  const siblings = await siblingsOf(env, ms.project_id);
  if (isLaunchMilestone(ms.title) && launchLocked(siblings)) return { error: 'Launch stays locked until staging is approved', status: 400 };
  const next = clientApprove(ms.state || 'pending', ms.title);
  if (next.error) return ms.state === 'approved' || ms.done ? { ok: true, duplicate: true, state: 'approved' } : { error: next.error, status: 400 };
  let r;
  try {
    r = await env.DB.prepare("UPDATE milestones SET done=1, state='approved' WHERE id=? AND state='client_review'").bind(id).run();
  } catch (e) {
    if (/no such column/i.test(String(e && e.message || e))) return { error: 'Milestone review is not available until the database migration is applied', status: 501 };
    throw e;
  }
  if (!changed(r)) return { ok: true, duplicate: true, state: 'approved' };
  await refreshProgress(env, ms.project_id);
  await afterApproved(env, ms, false, 'client');
  await audit(env, 'client', 'approval.granted', 'milestone:' + id, ms.title);
  return { ok: true, state: 'approved' };
}

export async function recordDeployment(env, body) {
  const row = {
    project_id: Number(body.project_id) || 0,
    preview_url: cleanUrl(body.preview_url),
    commit_message: clip(body.commit_message, 200),
    status: clip(body.status || 'live', 20),
  };
  if (!row.project_id) return { error: 'project_id is required', status: 400 };
  try {
    const last = await env.DB.prepare('SELECT preview_url, status FROM deployments WHERE project_id=? ORDER BY id DESC LIMIT 1').bind(row.project_id).first();
    if (last && last.preview_url === row.preview_url && last.status === row.status) return { ok: true, duplicate: true };
    await env.DB.prepare('INSERT INTO deployments (project_id, preview_url, commit_message, status) VALUES (?,?,?,?)').bind(row.project_id, row.preview_url || null, row.commit_message, row.status).run();
    return { ok: true };
  } catch (e) {
    if (/no such table/i.test(String(e && e.message || e))) return { ok: true, skipped: true };
    throw e;
  }
}

export async function handleDeployHook(env, body, token) {
  if (!env.DEPLOY_WEBHOOK_SECRET || token !== env.DEPLOY_WEBHOOK_SECRET) return { error: 'Unauthorized', status: 401 };
  return recordDeployment(env, deploymentFromHook(body || {}));
}

export async function checkUptime(env) {
  let projects = [];
  try {
    projects = (await env.DB.prepare("SELECT id, staging_url FROM projects WHERE staging_url IS NOT NULL AND staging_url != '' LIMIT 10").all()).results;
  } catch { return { ok: true, checks: [] }; }
  const checks = [];
  for (const p of projects) {
    const url = cleanUrl(p.staging_url);
    if (!url) continue;
    const t0 = Date.now();
    let status = 'down';
    try { const r = await fetch(url, { method: 'GET', redirect: 'follow' }); status = r.ok ? 'up' : 'down'; } catch { status = 'down'; }
    const ms = Date.now() - t0;
    try { await env.DB.prepare('INSERT INTO uptime_checks (project_id, status, response_ms) VALUES (?,?,?)').bind(p.id, status, ms).run(); } catch { /* table missing */ }
    checks.push({ project_id: p.id, status, response_ms: ms });
  }
  return { ok: true, checks };
}

export async function savePresale(env, body) {
  const estimate = estimateRange(body.kind || body.build_type || 'site');
  try {
    await env.DB.prepare('INSERT INTO presale_chats (lead_id, transcript_json, estimate_low, estimate_high) VALUES (?,?,?,?)').bind(body.lead_id || null, JSON.stringify(body.transcript || []).slice(0, 8000), estimate.low, estimate.high).run();
  } catch { /* table missing: the range is still returned */ }
  return { ok: true, estimate };
}

export async function takeCredit(env, userId, limit, today) {
  const lim = Math.max(1, Number(limit) || 1);
  try {
    const row = await env.DB.prepare('SELECT * FROM ai_credits WHERE client_id=?').bind(userId).first();
    if (!row) {
      await env.DB.prepare('INSERT INTO ai_credits (client_id, daily_limit, used_today, reset_at) VALUES (?,?,1,?)').bind(userId, lim, today).run();
      return { allowed: true, used: 1, limit: lim, reset_at: today };
    }
    if (row.reset_at !== today) {
      const r = await env.DB.prepare('UPDATE ai_credits SET used_today=1, daily_limit=?, reset_at=? WHERE client_id=? AND reset_at<>?').bind(lim, today, userId, today).run();
      if (changed(r)) return { allowed: true, used: 1, limit: lim, reset_at: today };
      const raced = await env.DB.prepare('SELECT * FROM ai_credits WHERE client_id=?').bind(userId).first();
      if (raced && raced.reset_at === today && (Number(raced.used_today) || 0) < (Number(raced.daily_limit) || lim)) {
        const r2 = await env.DB.prepare('UPDATE ai_credits SET used_today=used_today+1 WHERE client_id=? AND reset_at=? AND used_today<daily_limit').bind(userId, today).run();
        if (changed(r2)) return { allowed: true, used: (Number(raced.used_today) || 0) + 1, limit: Number(raced.daily_limit) || lim, reset_at: today };
      }
    } else if ((Number(row.used_today) || 0) < (Number(row.daily_limit) || lim)) {
      const r = await env.DB.prepare('UPDATE ai_credits SET used_today=used_today+1 WHERE client_id=? AND reset_at=? AND used_today<daily_limit').bind(userId, today).run();
      if (changed(r)) return { allowed: true, used: (Number(row.used_today) || 0) + 1, limit: Number(row.daily_limit) || lim, reset_at: today };
    }
    const again = await env.DB.prepare('SELECT * FROM ai_credits WHERE client_id=?').bind(userId).first();
    return { allowed: false, used: Number(again?.used_today) || 0, limit: Number(again?.daily_limit) || lim, reset_at: again?.reset_at || today };
  } catch {
    return { allowed: true, used: 0, limit: lim, reset_at: today, untracked: true };
  }
}

export async function requestReview(env, projectId) {
  try {
    const pj = await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(projectId).first();
    if (!pj) return { error: 'Project required', status: 400 };
    const existing = await env.DB.prepare('SELECT id FROM reviews WHERE project_id=? LIMIT 1').bind(pj.id).first();
    if (existing) return { ok: true, duplicate: true };
    await env.DB.prepare('INSERT INTO reviews (project_id, user_id) VALUES (?,?)').bind(pj.id, pj.user_id).run();
    try { await env.DB.prepare('INSERT INTO notifications (user_id, title, body, href) VALUES (?,?,?,?)').bind(pj.user_id, 'How did we do? Leave a short review', pj.name, '#review').run(); } catch { /* notifications optional */ }
    let user = null;
    try { user = await env.DB.prepare('SELECT email FROM users WHERE id=?').bind(pj.user_id).first(); } catch { /* none */ }
    if (user?.email) await notify(env, 'How did we do?', `Thanks for working with us on ${pj.name}. A two-minute review in your portal would mean a lot.`, user.email);
    return { ok: true };
  } catch (e) {
    if (schemaMissing(e)) return { ok: true, skipped: true };
    throw e;
  }
}

function pullDraft(text) {
  const src = String(text || '');
  const mark = src.match(/\[\[draft\]\]([\s\S]*?)\[\[\/draft\]\]/i);
  if (!mark) return { answer: src.trim(), draft: '' };
  return { answer: src.replace(mark[0], '').trim(), draft: mark[1].trim().slice(0, 1500) };
}

export async function saveChangeDraft(env, { userId, projectId, body }) {
  const text = clip(body, 4000).trim();
  if (!text) return { error: 'Write the change', status: 400 };
  if (!(await projectVisible(env, userId, projectId))) return { error: 'Not found', status: 404 };
  try {
    const row = await env.DB.prepare("INSERT INTO change_requests (project_id, user_id, body, source, status) VALUES (?,?,?,'assistant','draft') RETURNING id").bind(projectId, userId, text).first();
    return { ok: true, id: row?.id || null, status: 'draft', sent: false };
  } catch (e) {
    if (schemaMissing(e)) return { ok: true, skipped: true, sent: false };
    throw e;
  }
}

export async function sendChangeRequest(env, { userId, projectId, body, source, author, draftId }) {
  const text = clip(body, 4000).trim();
  if (!text) return { error: 'Write the change', status: 400 };
  if (!(await projectVisible(env, userId, projectId))) return { error: 'Not found', status: 404 };
  if (!(await rateLimit(env, `cr:${userId}`, 10, 86400))) return { error: 'Slow down', status: 429 };
  if (!draftId && source === 'assistant') {
    try {
      const latest = await env.DB.prepare("SELECT id FROM change_requests WHERE project_id=? AND user_id=? AND status='draft' ORDER BY id DESC LIMIT 1").bind(projectId, userId).first();
      if (latest?.id) draftId = latest.id;
    } catch (e) { if (!schemaMissing(e)) throw e; }
  }
  if (draftId) {
    let existing = null;
    try { existing = await env.DB.prepare('SELECT id, status FROM change_requests WHERE id=? AND project_id=? AND user_id=?').bind(draftId, projectId, userId).first(); }
    catch (e) { if (schemaMissing(e)) return { error: 'Change requests need migration 0010', status: 501 }; throw e; }
    if (!existing || existing.status !== 'draft') return { error: 'Only a draft can be confirmed', status: 400 };
    await env.DB.prepare("UPDATE change_requests SET body=?, status='new', decided_at=NULL WHERE id=?").bind(text, draftId).run();
  }
  const who = clip(author || 'Client', 120);
  const kind = source === 'assistant' ? 'assistant' : 'manual';
  let messageId = null;
  try {
    const msg = await env.DB.prepare('INSERT INTO messages (project_id, author, body) VALUES (?,?,?) RETURNING id').bind(projectId, who, `Change request: ${text}`).first();
    messageId = msg?.id || null;
  } catch (e) { if (!schemaMissing(e)) throw e; }
  let id = draftId || null;
  if (!draftId) {
    try {
      const row = await env.DB.prepare("INSERT INTO change_requests (project_id, user_id, body, source, status, message_id) VALUES (?,?,?,?,'new',?) RETURNING id").bind(projectId, userId, text, kind, messageId).first();
      id = row?.id || null;
    } catch (e) {
      if (schemaMissing(e)) return { error: 'Change requests need migration 0010', status: 501 };
      throw e;
    }
  } else if (messageId) {
    try { await env.DB.prepare('UPDATE change_requests SET message_id=? WHERE id=?').bind(messageId, draftId).run(); } catch { /* message link is optional */ }
  }
  await audit(env, who, 'change_request.sent', 'project:' + projectId, text.slice(0, 180));
  await notify(env, 'New change request', `${who} on project ${projectId}:\n\n${text}`);
  return { ok: true, id };
}

export async function clientAsk(env, { userId, projectId, message }) {
  const text = clip(message, 2000).trim();
  if (!text) return { error: 'Write a question', status: 400 };
  if (!(await projectVisible(env, userId, projectId))) return { error: 'Not found', status: 404 };
  const project = await env.DB.prepare('SELECT * FROM projects WHERE id=?').bind(projectId).first();
  if (!project) return { error: 'Not found', status: 404 };
  let care = null;
  try { care = await env.DB.prepare("SELECT plan FROM care_plans WHERE user_id=? AND status='active' ORDER BY id DESC LIMIT 1").bind(userId).first(); } catch { /* no care table */ }
  const today = new Date().toISOString().slice(0, 10);
  const gate = await takeCredit(env, userId, creditLimit(project.package_type, care?.plan), today);
  if (!gate.allowed) return { error: 'Daily AI credits are used. This answer can finish, and the next message waits until tomorrow (UTC).', status: 429, credits: gate };
  let milestones = [];
  try { milestones = (await env.DB.prepare('SELECT title, done, state FROM milestones WHERE project_id=? ORDER BY ord, id').bind(projectId).all()).results; }
  catch { try { milestones = (await env.DB.prepare('SELECT title, done FROM milestones WHERE project_id=? ORDER BY ord, id').bind(projectId).all()).results; } catch { /* none */ } }
  let invoices = [];
  try { invoices = (await env.DB.prepare('SELECT label, amount, status FROM invoices WHERE project_id=?').bind(projectId).all()).results; } catch { /* none */ }
  const local = clientReply(text, project, invoices, milestones);
  let answer = local.text;
  let draft = local.draft || '';
  let provider = 'local';
  const wantsDraft = /\bdraft\b|change request/i.test(text);
  let checks = [];
  let qa = null;
  let mobile = null;
  try { checks = (await env.DB.prepare('SELECT kind, status, summary FROM check_results WHERE project_id=? ORDER BY id DESC LIMIT 20').bind(projectId).all()).results; } catch { /* optional */ }
  try { qa = await env.DB.prepare('SELECT SUM(done) done, COUNT(*) total, SUM(CASE WHEN required=1 AND done=0 THEN 1 ELSE 0 END) open FROM qa_items WHERE project_id=?').bind(projectId).first(); } catch { /* optional */ }
  try { mobile = await env.DB.prepare('SELECT apple_account, play_console, bundle_id, expo_url, testflight_url FROM mobile_readiness WHERE project_id=?').bind(projectId).first(); } catch { /* optional */ }
  const latest = {};
  for (const c of checks) if (!latest[c.kind]) latest[c.kind] = c;
  const suggestion = groundedSuggestion({
    milestones, package_type: project.package_type, mobile: mobile || {}, checks: latest,
    qa: { required_open: Number(qa?.open) || 0 }, isMobile: project.package_type === 'mobile-app' || !!mobile,
  });
  if (publicAnswerPlan(text) === 'stream' || wantsDraft) {
    const grounding = {
      project: { name: project.name, status: project.status, progress: project.progress, package_type: project.package_type, staging_url: project.staging_url || null, warranty_expires_at: project.warranty_expires_at || null, target_launch_at: project.target_launch_at || null },
      milestones, invoices, checks: Object.values(latest), qa, mobile, suggestion,
    };
    const allowed = new Set((invoices || []).map((i) => String(i.amount)));
    const sys = `${ALEX_IDENTITY}\n${ALEX_DISCOVERY}\nYou are Alex, Valetrace's virtual employee for client meetings, speaking about ONE client project. The engineering team shipped the work in the build log. Use only the JSON below. Explain status, the current milestone, open invoices, and anything waiting for approval. Point to the single suggestion if present. Never mention other clients. Never promise dates, prices, scope or refunds that are not in the JSON. Never say you sent, emailed, charged, approved or changed anything. Never say you or any AI built the project. If the client wants a change, write it as a short change request between [[draft]] and [[/draft]] for them to send. Under 120 words.\n${JSON.stringify(grounding).slice(0, 8000)}`;
    try {
      const r = await aiText(env, { system: sys, messages: [{ role: 'user', content: text }], max: 400 });
      if (r.text) {
        provider = r.provider;
        const pulled = pullDraft(r.text);
        let next = scrubClientAnswer(pulled.answer, local.text);
        const dollars = String(next).match(/\$[\d,]+/g) || [];
        if (dollars.some((d) => !allowed.has(d.replace(/[$,]/g, '')))) next = local.text;
        if (next) answer = next;
        if (pulled.draft) draft = pulled.draft;
      }
    } catch { answer = local.text; }
  }
  if (!draft && local.draft) draft = local.draft;
  let draftId = null;
  if (draft) {
    const saved = await saveChangeDraft(env, { userId, projectId, body: draft });
    draftId = saved?.id || null;
  }
  const stored = (draft ? `${answer}\n${draft}` : answer).slice(0, 4000);
  try {
    await env.DB.prepare('INSERT INTO ai_messages (client_id, project_id, role, body) VALUES (?,?,?,?)').bind(userId, projectId, 'user', text).run();
    await env.DB.prepare('INSERT INTO ai_messages (client_id, project_id, role, body) VALUES (?,?,?,?)').bind(userId, projectId, 'assistant', stored).run();
  } catch { /* table missing */ }
  return { ok: true, answer, draft: draft || null, draftId, sent: false, credits: gate, provider };
}

export async function saveTyping(env, projectId, actor) {
  const who = actor === 'studio' ? 'studio' : 'client';
  try {
    await env.DB.prepare("INSERT INTO typing (project_id, actor, until) VALUES (?,?,datetime('now','+8 seconds')) ON CONFLICT(project_id) DO UPDATE SET actor=excluded.actor, until=excluded.until").bind(projectId, who).run();
    return { ok: true };
  } catch { return { ok: true, skipped: true }; }
}

export async function savePrefs(env, userId, flags) {
  for (const cat of ['invoice', 'message', 'milestone']) {
    try {
      await env.DB.prepare('INSERT INTO notification_prefs (client_id, category, email_enabled, in_app_enabled) VALUES (?,?,?,1) ON CONFLICT(client_id, category) DO UPDATE SET email_enabled=excluded.email_enabled').bind(userId, cat, flags[cat] ? 1 : 0).run();
    } catch { return { error: 'Notification settings are not ready yet', status: 501 }; }
  }
  return { ok: true };
}

export async function projectVisible(env, userId, projectId) {
  const owner = await env.DB.prepare('SELECT user_id FROM projects WHERE id=?').bind(projectId).first();
  if (!owner) return false;
  if (Number(owner.user_id) === Number(userId)) return true;
  try { return !!(await env.DB.prepare('SELECT 1 FROM project_members WHERE project_id=? AND user_id=?').bind(projectId, userId).first()); }
  catch { return false; }
}

export async function reviseProposal(env, oldId, fields) {
  const old = await env.DB.prepare('SELECT * FROM proposals WHERE id=?').bind(oldId).first();
  if (!old) return { error: 'Not found', status: 404 };
  if (old.status !== 'accepted' && !old.locked) return { error: 'Only an accepted proposal is copied into a new version', status: 400 };
  const version = (Number(old.version) || 1) + 1;
  let row;
  try {
    row = await env.DB.prepare("INSERT INTO proposals (user_id,quote_id,title,scope,amount,deposit_pct,timeline,status,version) VALUES (?,?,?,?,?,?,?,'sent',?) RETURNING id").bind(old.user_id, old.quote_id || null, fields.title, fields.scope, fields.amount, fields.deposit_pct, fields.timeline, version).first();
  } catch (e) {
    if (/no such column/i.test(String(e && e.message || e))) return { error: 'Proposal versions need migration 0009', status: 501 };
    throw e;
  }
  try { await env.DB.prepare("INSERT INTO proposal_versions (proposal_id, version, title, scope, amount, deposit_pct, timeline, status) VALUES (?,?,?,?,?,?,?,'sent')").bind(row.id, version, fields.title, fields.scope, fields.amount, fields.deposit_pct, fields.timeline).run(); } catch { /* table optional until migration */ }
  await audit(env, 'admin', 'proposal.revise', 'proposal:' + old.id, 'version ' + version);
  return { ok: true, id: row.id, version, previous_id: old.id };
}

export async function portalExtras(env, userId) {
  const out = { deployments: [], aiCredits: null, typing: [], prefs: [], uptime: [], versions: [], ledger: [] };
  const visible = 'p.user_id=? OR p.id IN (SELECT project_id FROM project_members WHERE user_id=?)';
  try { out.deployments = (await env.DB.prepare(`SELECT d.* FROM deployments d JOIN projects p ON p.id=d.project_id WHERE ${visible} ORDER BY d.id DESC LIMIT 20`).bind(userId, userId).all()).results; }
  catch { try { out.deployments = (await env.DB.prepare('SELECT d.* FROM deployments d JOIN projects p ON p.id=d.project_id WHERE p.user_id=? ORDER BY d.id DESC LIMIT 20').bind(userId).all()).results; } catch { /* migration pending */ } }
  try { out.aiCredits = await env.DB.prepare('SELECT client_id, daily_limit, used_today, reset_at FROM ai_credits WHERE client_id=?').bind(userId).first(); } catch { /* migration pending */ }
  try { out.typing = (await env.DB.prepare(`SELECT t.project_id, t.actor FROM typing t JOIN projects p ON p.id=t.project_id WHERE (${visible}) AND t.until > datetime('now')`).bind(userId, userId).all()).results; }
  catch { try { out.typing = (await env.DB.prepare("SELECT t.project_id, t.actor FROM typing t JOIN projects p ON p.id=t.project_id WHERE p.user_id=? AND t.until > datetime('now')").bind(userId).all()).results; } catch { /* migration pending */ } }
  try { out.prefs = (await env.DB.prepare('SELECT category, email_enabled FROM notification_prefs WHERE client_id=?').bind(userId).all()).results; } catch { /* migration pending */ }
  try { out.uptime = (await env.DB.prepare(`SELECT u.project_id, u.status, u.response_ms, u.checked_at FROM uptime_checks u JOIN projects p ON p.id=u.project_id WHERE (${visible}) AND u.id IN (SELECT MAX(id) FROM uptime_checks GROUP BY project_id)`).bind(userId, userId).all()).results; }
  catch { try { out.uptime = (await env.DB.prepare('SELECT u.project_id, u.status, u.response_ms, u.checked_at FROM uptime_checks u JOIN projects p ON p.id=u.project_id WHERE p.user_id=? AND u.id IN (SELECT MAX(id) FROM uptime_checks GROUP BY project_id)').bind(userId).all()).results; } catch { /* migration pending */ } }
  try { out.versions = (await env.DB.prepare('SELECT v.* FROM proposal_versions v JOIN proposals p ON p.id=v.proposal_id WHERE p.user_id=? OR p.id IN (SELECT j.proposal_id FROM projects j JOIN project_members m ON m.project_id=j.id WHERE m.user_id=?) ORDER BY v.proposal_id, v.version').bind(userId, userId).all()).results; } catch { out.versions = []; }
  try { out.ledger = (await env.DB.prepare('SELECT pay.* FROM payments pay JOIN invoices i ON i.id=pay.invoice_id WHERE i.user_id=? OR i.project_id IN (SELECT project_id FROM project_members WHERE user_id=?) ORDER BY pay.id').bind(userId, userId).all()).results; } catch { out.ledger = []; }
  return out;
}

export async function notificationSnapshot(env, userId) {
  try {
    return (await env.DB.prepare('SELECT id, title, body, href, read, created_at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 30').bind(userId).all()).results;
  } catch { return []; }
}

export function fileSecret(env) {
  return env.FILE_TOKEN_SECRET || env.ADMIN_PASSWORD || 'valetrace-file';
}

export async function fileLink(env, userId, fileId, origin, nowSec) {
  const f = await env.DB.prepare('SELECT id, project_id FROM files WHERE id=?').bind(fileId).first();
  if (!f || !(await projectVisible(env, userId, f.project_id))) return { error: 'Not found', status: 404 };
  const exp = nowSec + 600;
  const t = await signFile(fileSecret(env), fileId, exp);
  return { ok: true, url: `${origin}/api/files/${fileId}?t=${encodeURIComponent(t)}`, expires_in: 600 };
}

export async function openFileToken(env, token, fileId, nowSec) {
  const fid = await verifyFile(fileSecret(env), token, nowSec);
  return fid === fileId ? fid : null;
}

export async function urgentSms(env, text) {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN || !env.TWILIO_FROM || !env.NOTIFY_SMS) return 'skipped';
  const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { authorization: 'Basic ' + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ To: env.NOTIFY_SMS, From: env.TWILIO_FROM, Body: String(text || '').slice(0, 300) }),
  });
  return r.ok ? 'sms' : 'failed';
}

export async function startCareCheckout(env, origin, user, careId) {
  const c = await env.DB.prepare('SELECT * FROM care_plans WHERE id=? AND user_id=?').bind(careId, user.id).first();
  if (!c) return { error: 'Not found', status: 404 };
  if (c.status === 'active') return { error: 'Already active', status: 400 };
  if (!env.STRIPE_SECRET_KEY) return { error: 'Online payments are not configured yet.', status: 501 };
  const f = new URLSearchParams({
    mode: 'subscription', customer_email: user.email, success_url: `${origin}/portal?care=${c.id}`, cancel_url: `${origin}/portal`,
    'line_items[0][quantity]': '1', 'line_items[0][price_data][currency]': 'usd', 'line_items[0][price_data][unit_amount]': String(c.price * 100),
    'line_items[0][price_data][recurring][interval]': 'month', 'line_items[0][price_data][product_data][name]': `Care plan: ${c.plan}`, 'metadata[care_id]': String(c.id),
  });
  const r = await fetch('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, 'content-type': 'application/x-www-form-urlencoded' }, body: f });
  const j = await r.json();
  if (!r.ok) return { error: 'Stripe error: ' + (j.error?.message || r.status), status: 502 };
  return { ok: true, url: j.url };
}
