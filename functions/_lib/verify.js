import { audit, recordApproval } from './phases.js';
import { cleanUrl, qaTemplateFor } from './workflow.js';

const missing = (e) => /no such (column|table)/i.test(String(e?.message || e));

export async function seedQa(env, projectId, packageType, platforms = []) {
  const items = qaTemplateFor(packageType, platforms);
  try {
    for (const [i, item] of items.entries()) {
      await env.DB.prepare('INSERT OR IGNORE INTO qa_items (project_id, item_key, label, platform, required, ord) VALUES (?,?,?,?,1,?)').bind(projectId, item.key, item.label, item.platform, i).run();
    }
  } catch (e) {
    if (!missing(e)) throw e;
  }
}

export async function seedMobile(env, projectId) {
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO mobile_readiness (project_id) VALUES (?)').bind(projectId).run();
  } catch (e) {
    if (!missing(e)) throw e;
  }
}

export async function setQaItem(env, itemId, { done, note } = {}) {
  try {
    const item = await env.DB.prepare('SELECT * FROM qa_items WHERE id=?').bind(itemId).first();
    if (!item) return { error: 'Not found', status: 404 };
    const flag = done ? 1 : 0;
    await env.DB.prepare('UPDATE qa_items SET done=?, done_at=CASE WHEN ?=1 THEN CURRENT_TIMESTAMP ELSE NULL END, note=COALESCE(?, note) WHERE id=?').bind(flag, flag, note == null ? null : String(note).slice(0, 500), itemId).run();
    return { ok: true, project_id: item.project_id };
  } catch (e) {
    if (missing(e)) return { error: 'QA is not ready yet', status: 501 };
    throw e;
  }
}

export async function signQa(env, projectId) {
  try {
    const open = await env.DB.prepare('SELECT COUNT(*) n FROM qa_items WHERE project_id=? AND required=1 AND done=0').bind(projectId).first();
    if (Number(open?.n) > 0) return { error: 'Required QA items are still open', status: 409 };
    await recordApproval(env, { project_id: projectId, what: 'qa_signed', actor: 'studio' });
    await audit(env, 'studio', 'qa.sign', 'project:' + projectId, '');
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { error: 'QA is not ready yet', status: 501 };
    throw e;
  }
}

export async function addCheck(env, row) {
  try {
    const kind = ['tests', 'security', 'lighthouse', 'e2e', 'build', 'other'].includes(row.kind) ? row.kind : 'other';
    const status = ['pass', 'fail', 'pending'].includes(row.status) ? row.status : 'pending';
    await env.DB.prepare('INSERT INTO check_results (project_id, kind, name, status, summary, url, source) VALUES (?,?,?,?,?,?,?)').bind(row.project_id, kind, String(row.name || '').slice(0, 160), status, String(row.summary || '').slice(0, 500), cleanUrl(row.url) || null, row.source || 'manual').run();
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { error: 'Checks are not ready yet', status: 501 };
    throw e;
  }
}

export async function saveMobile(env, projectId, fields, { client = false } = {}) {
  const allow = client ? ['apple_account', 'play_console', 'bundle_id'] : ['apple_account', 'play_console', 'bundle_id', 'expo_url', 'testflight_url', 'play_internal_url', 'notes'];
  try {
    await env.DB.prepare('INSERT OR IGNORE INTO mobile_readiness (project_id) VALUES (?)').bind(projectId).run();
    const sets = [];
    const args = [];
    for (const key of allow) {
      if (fields[key] == null) continue;
      let value = String(fields[key]).slice(0, 300);
      if (['expo_url', 'testflight_url', 'play_internal_url'].includes(key)) value = cleanUrl(value);
      sets.push(`${key}=?`);
      args.push(value);
    }
    if (!sets.length) return { ok: true };
    sets.push('updated_at=CURRENT_TIMESTAMP');
    args.push(projectId);
    await env.DB.prepare(`UPDATE mobile_readiness SET ${sets.join(', ')} WHERE project_id=?`).bind(...args).run();
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { error: 'Mobile readiness is not ready yet', status: 501 };
    throw e;
  }
}

export async function launchReadiness(env, projectId) {
  let project;
  try {
    project = await env.DB.prepare('SELECT id, provisioned_at, staging_url, package_type FROM projects WHERE id=?').bind(projectId).first();
  } catch (e) {
    if (!missing(e)) throw e;
    return { ready: true, legacy: true, missing: [] };
  }
  if (!project) return { ready: false, legacy: false, missing: ['Project'] };
  if (!project.provisioned_at) return { ready: true, legacy: true, missing: [] };
  const missingItems = [];
  try {
    const items = (await env.DB.prepare('SELECT label, required, done FROM qa_items WHERE project_id=? ORDER BY ord, id').bind(projectId).all()).results;
    for (const item of items) if (item.required && !item.done) missingItems.push(`QA: ${item.label}`);
  } catch (e) { if (!missing(e)) throw e; }
  try {
    const signed = await env.DB.prepare("SELECT created_at FROM approvals WHERE project_id=? AND what='qa_signed' ORDER BY id DESC LIMIT 1").bind(projectId).first();
    const touched = await env.DB.prepare('SELECT MAX(done_at) m FROM qa_items WHERE project_id=? AND done=1').bind(projectId).first();
    if (!signed || (touched?.m && String(signed.created_at) < String(touched.m))) missingItems.push('Human QA sign-off');
  } catch (e) { if (!missing(e)) throw e; }
  try {
    const tests = await env.DB.prepare("SELECT status FROM check_results WHERE project_id=? AND kind='tests' ORDER BY id DESC LIMIT 1").bind(projectId).first();
    if (!tests || tests.status !== 'pass') missingItems.push('Automated tests passing');
  } catch (e) { if (!missing(e)) throw e; }
  let mobile = null;
  try { mobile = await env.DB.prepare('SELECT expo_url, testflight_url FROM mobile_readiness WHERE project_id=?').bind(projectId).first(); }
  catch (e) { if (!missing(e)) throw e; }
  const isMobile = project.package_type === 'mobile-app' || !!mobile;
  if (isMobile) {
    if (!(mobile?.expo_url || mobile?.testflight_url)) missingItems.push('Preview link');
  } else if (!project.staging_url) missingItems.push('Preview link');
  try {
    const open = await env.DB.prepare("SELECT COUNT(*) n FROM change_requests WHERE project_id=? AND status='new'").bind(projectId).first();
    if (Number(open?.n) > 0) missingItems.push('Open change requests resolved or deferred');
  } catch (e) { if (!missing(e)) throw e; }
  return { ready: missingItems.length === 0, legacy: false, missing: missingItems };
}
