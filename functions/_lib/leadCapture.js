// One public lead row per submit. Callers send the admin email only when duplicate is false.
import { clip, isEmail, cleanName, NAME_ERR, rateLimit } from './util.js';

export function idemKey(v) {
  const k = clip(v, 80).trim();
  if (!k) return '';
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) return null;
  return k;
}

export async function createLead(env, input, opts = {}) {
  const requireName = opts.requireName !== false;
  const rawName = String(input.name ?? '').replace(/\s+/g, ' ').trim();
  const name = rawName ? cleanName(rawName) : '';
  if (rawName && !name) return { error: NAME_ERR, status: 400 };
  if (!name && requireName) return { error: NAME_ERR, status: 400 };
  const email = clip(input.email, 200).trim().toLowerCase();
  if (!isEmail(email)) return { error: 'Enter a valid email', status: 400 };
  const phone = clip(input.phone, 40).trim();
  if (phone && !/^[0-9+().\-\s]{6,40}$/.test(phone)) return { error: 'Enter a valid phone number, or leave it blank', status: 400 };
  const source = clip(input.source || 'start', 40) || 'start';
  const buildType = clip(input.build_type, 80).trim();
  const budget = clip(input.budget_range, 40).trim();
  const message = clip(input.message, 5000).trim();
  const note = clip(input.note != null ? input.note : message, 2000);
  const ref = clip(input.ref, 80).trim() || null;
  const session = clip(input.session, 80).trim() || null;
  const idem = idemKey(input.idem_key);
  if (idem === null) return { error: 'Bad request', status: 400 };
  const lead = { name, email, phone, source, build_type: buildType, budget_range: budget, message };

  if (idem) {
    const existing = await env.DB.prepare('SELECT id FROM leads WHERE idem_key=?').bind(idem).first();
    if (existing) return { ok: true, id: existing.id, duplicate: true, lead };
  }
  const recent = await env.DB.prepare(
    "SELECT id FROM leads WHERE email=? AND source=? AND COALESCE(message,'')=? AND created_at>=datetime('now','-2 minutes') ORDER BY id DESC LIMIT 1",
  ).bind(email, source, message).first();
  if (recent) return { ok: true, id: recent.id, duplicate: true, lead };

  if (opts.rate && !(await rateLimit(env, opts.rate.key, opts.rate.limit, opts.rate.window))) {
    return { error: 'Too many requests, try later', status: 429 };
  }

  try {
    const row = await env.DB.prepare(
      'INSERT INTO leads (name,email,phone,source,build_type,budget_range,message,note,stage,ref,session,idem_key) VALUES (?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id',
    ).bind(name, email, phone || null, source, buildType || null, budget || null, message || null, note, 'new', ref, session, idem || null).first();
    return { ok: true, id: row.id, duplicate: false, lead };
  } catch (e) {
    if (idem) {
      const existing = await env.DB.prepare('SELECT id FROM leads WHERE idem_key=?').bind(idem).first();
      if (existing) return { ok: true, id: existing.id, duplicate: true, lead };
    }
    throw e;
  }
}
