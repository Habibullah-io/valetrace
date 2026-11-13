import { notify, rand } from './util.js';
import { isRefCode, newRefCode } from './workflow.js';

const missing = (e) => /no such (column|table)|has no column|no column named/i.test(String(e?.message || e));

export async function ensureRefCode(env, userId) {
  try {
    const row = await env.DB.prepare('SELECT ref_code FROM users WHERE id=?').bind(userId).first();
    if (row?.ref_code && isRefCode(row.ref_code)) return row.ref_code;
    for (let i = 0; i < 5; i++) {
      const code = newRefCode(rand(8));
      try {
        const upd = await env.DB.prepare('UPDATE users SET ref_code=? WHERE id=? AND (ref_code IS NULL OR ref_code=\'\')').bind(code, userId).run();
        if (Number(upd?.meta?.changes || 0) > 0) return code;
        const saved = await env.DB.prepare('SELECT ref_code FROM users WHERE id=?').bind(userId).first();
        if (saved?.ref_code) return saved.ref_code;
      } catch (e) {
        if (!/UNIQUE/i.test(String(e?.message || e))) throw e;
      }
    }
    return null;
  } catch (e) {
    if (missing(e)) return null;
    throw e;
  }
}

export async function convertReferral(env, email, projectId) {
  if (!email) return { ok: true, none: true };
  try {
    const row = await env.DB.prepare("SELECT id FROM referrals WHERE lower(referred_email)=lower(?) AND status='signed_up' ORDER BY id DESC LIMIT 1").bind(email).first();
    if (!row) return { ok: true, none: true };
    await env.DB.prepare("UPDATE referrals SET status='converted', project_id=?, referred_user_id=COALESCE(referred_user_id, (SELECT user_id FROM projects WHERE id=?)), converted_at=CURRENT_TIMESTAMP WHERE id=? AND status='signed_up'").bind(projectId, projectId, row.id).run();
    return { ok: true, id: row.id };
  } catch (e) {
    if (missing(e)) return { ok: true, skipped: true };
    throw e;
  }
}

export async function recordReferralLead(env, { code, email, leadId }) {
  const ref = String(code || '').trim().toUpperCase();
  if (!isRefCode(ref) || !email) return { ok: true, skipped: true };
  try {
    if (leadId) await env.DB.prepare('UPDATE leads SET referral_code=? WHERE id=?').bind(ref, leadId).run();
    const referrer = await env.DB.prepare('SELECT id FROM users WHERE ref_code=?').bind(ref).first();
    if (!referrer) return { ok: true, unknown: true };
    await env.DB.prepare("INSERT OR IGNORE INTO referrals (code, referrer_user_id, referred_email, lead_id, status, credit_usd) VALUES (?,?,?,?,'signed_up',0)").bind(ref, referrer.id, String(email).slice(0, 200), leadId || null).run();
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { ok: true, skipped: true };
    return { ok: true, skipped: true };
  }
}

export async function setTriage(env, ref, status, snoozeUntil) {
  const key = String(ref || '').slice(0, 80);
  const st = ['open', 'done', 'snoozed'].includes(status) ? status : 'open';
  if (!key) return { error: 'Missing ref', status: 400 };
  try {
    await env.DB.prepare('INSERT INTO triage_state (ref, status, snooze_until, updated_at) VALUES (?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(ref) DO UPDATE SET status=excluded.status, snooze_until=excluded.snooze_until, updated_at=CURRENT_TIMESTAMP').bind(key, st, snoozeUntil || null).run();
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { error: 'Triage needs migration 0010', status: 501 };
    throw e;
  }
}

async function quiet(env, sql, ...args) {
  try { return (await env.DB.prepare(sql).bind(...args).all()).results || []; }
  catch (e) { if (missing(e)) return []; throw e; }
}

export async function triageInbox(env) {
  const hidden = new Set((await quiet(env, "SELECT ref FROM triage_state WHERE status='done' OR (status='snoozed' AND snooze_until > CURRENT_TIMESTAMP)")).map((r) => r.ref));
  const items = [];
  for (const l of await quiet(env, "SELECT id, name, email, message, note, build_type, created_at FROM leads WHERE COALESCE(stage,'new')='new' ORDER BY id DESC LIMIT 40")) {
    items.push({ ref: 'lead:' + l.id, kind: 'lead', who: l.name || l.email, preview: l.message || l.note || l.build_type || '', at: l.created_at });
  }
  for (const q of await quiet(env, "SELECT id, name, email, description, created_at FROM quotes WHERE status IS NULL OR status='new' ORDER BY id DESC LIMIT 40")) {
    items.push({ ref: 'quote:' + q.id, kind: 'quote', who: q.name || q.email, preview: q.description || '', at: q.created_at });
  }
  for (const m of await quiet(env, "SELECT id, project_id, author, body, created_at FROM messages WHERE read_at IS NULL AND author NOT IN ('Valetrace','VeriShipped') ORDER BY id DESC LIMIT 40")) {
    items.push({ ref: 'msg:' + m.id, kind: 'message', who: m.author, preview: m.body, at: m.created_at, project_id: m.project_id });
  }
  for (const c of await quiet(env, "SELECT id, project_id, body, created_at FROM change_requests WHERE status='new' ORDER BY id DESC LIMIT 40")) {
    items.push({ ref: 'cr:' + c.id, kind: 'change', who: 'Client', preview: c.body, at: c.created_at, project_id: c.project_id });
  }
  for (const p of await quiet(env, "SELECT id, title, client_approved_at FROM proposals WHERE COALESCE(kind,'proposal')='blueprint' AND client_approved_at IS NOT NULL AND admin_locked_at IS NULL ORDER BY id DESC LIMIT 20")) {
    items.push({ ref: 'bp:' + p.id, kind: 'blueprint', who: 'Client', preview: p.title, at: p.client_approved_at });
  }
  for (const c of await quiet(env, "SELECT id, proposal_id, author, body, created_at FROM proposal_comments WHERE author NOT IN ('Valetrace','VeriShipped') ORDER BY id DESC LIMIT 30")) {
    items.push({ ref: 'pc:' + c.id, kind: 'comment', who: c.author, preview: c.body, at: c.created_at, proposal_id: c.proposal_id });
  }
  return items.filter((item) => !hidden.has(item.ref)).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
}

export function capacitySnapshot(projects, maxActive = 10, now = new Date()) {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const weeks = Array.from({ length: 12 }, (_, i) => {
    const from = new Date(start.getTime() + i * 7 * 86400000);
    return { index: i, from: from.toISOString().slice(0, 10), count: 0 };
  });
  const rows = (projects || []).map((p) => {
    const begin = new Date(p.start || p.created_at || start);
    const end = new Date(p.end || p.target_launch_at || p.due || new Date(start.getTime() + 21 * 86400000));
    weeks.forEach((w) => {
      const weekEnd = new Date(new Date(w.from).getTime() + 7 * 86400000);
      if (begin < weekEnd && end >= new Date(w.from)) w.count += 1;
    });
    return { id: p.id, name: p.name, start: begin.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
  });
  return { maxActive, rows, weeks: weeks.map((w) => ({ ...w, over: w.count > maxActive })) };
}

export async function capacity(env) {
  const cap = await (async () => {
    try {
      const { setting } = await import('./util.js');
      return await setting(env, 'capacity', { maxActive: 10 });
    } catch { return { maxActive: 10 }; }
  })();
  const maxActive = Number(cap?.maxActive) || 10;
  let projects = [];
  try {
    projects = (await env.DB.prepare("SELECT id, name, created_at, target_launch_at, status FROM projects WHERE status NOT IN ('launched','paused') ORDER BY id").all()).results;
  } catch { projects = []; }
  return capacitySnapshot(projects.map((p) => ({ ...p, start: p.created_at, end: p.target_launch_at })), maxActive);
}

export async function creditReferral(env, id, status, creditUsd) {
  const st = status === 'void' ? 'void' : 'credited';
  try {
    const row = await env.DB.prepare('SELECT id FROM referrals WHERE id=?').bind(id).first();
    if (!row) return { error: 'Not found', status: 404 };
    const amount = Math.max(0, Math.round(Number(creditUsd) || 0));
    await env.DB.prepare("UPDATE referrals SET status=?, credit_usd=?, credited_at=CASE WHEN ?='credited' THEN CURRENT_TIMESTAMP ELSE credited_at END WHERE id=?").bind(st, amount, st, id).run();
    const { audit } = await import('./phases.js');
    await audit(env, 'studio', 'referral.' + st, 'referral:' + id, String(amount));
    return { ok: true };
  } catch (e) {
    if (missing(e)) return { error: 'Referrals need migration 0010', status: 501 };
    throw e;
  }
}

export async function setChangeStatus(env, id, status) {
  const st = ['new', 'priced', 'accepted', 'declined', 'done'].includes(status) ? status : '';
  if (!st) return { error: 'Bad status', status: 400 };
  try {
    const row = await env.DB.prepare('UPDATE change_requests SET status=?, decided_at=CURRENT_TIMESTAMP WHERE id=?').bind(st, id).run();
    if (!Number(row?.meta?.changes)) return { error: 'Not found', status: 404 };
    await notify(env, 'Change request ' + st, 'Change request #' + id + ' is ' + st);
    return { ok: true, status: st };
  } catch (e) {
    if (missing(e)) return { error: 'Change requests need migration 0010', status: 501 };
    throw e;
  }
}
