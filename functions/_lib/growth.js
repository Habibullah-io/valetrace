import { rand } from './util.js';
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
