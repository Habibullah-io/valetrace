// Go-live checks. Reports never include secret values.
import { voiceProvider } from './ai/providers.js';

export const D1_FILE_MAX = Math.round(1.5 * 1024 * 1024);
export const R2_FILE_MAX = 32 * 1024 * 1024;

export function describeHealth(env = {}) {
  const from = String(env.NOTIFY_FROM || '');
  const fromDomain = (from.match(/@([a-z0-9.-]+)/i) || [])[1] || '';
  const site = String(env.SITE_URL || '');
  const placeholderFrom = !from || /resend\.dev$/i.test(fromDomain);
  return {
    stripe: { id: 'stripe', label: 'Stripe payments', configured: !!env.STRIPE_SECRET_KEY, detail: env.STRIPE_SECRET_KEY ? (String(env.STRIPE_SECRET_KEY).startsWith('sk_live') ? 'Live key present' : 'Test or restricted key present') : 'Not set' },
    webhook: { id: 'webhook', label: 'Stripe webhook', configured: !!env.STRIPE_WEBHOOK_SECRET, detail: env.STRIPE_WEBHOOK_SECRET ? 'Secret present' : 'Not set' },
    resend: { id: 'resend', label: 'Resend email', configured: !!env.RESEND_API_KEY, detail: env.RESEND_API_KEY ? 'Key present' : 'Not set' },
    notifyFrom: { id: 'notifyFrom', label: 'NOTIFY_FROM', configured: !!from && !placeholderFrom, detail: placeholderFrom ? 'Placeholder or missing' : `Sending domain ${fromDomain}` },
    notifyTo: { id: 'notifyTo', label: 'NOTIFY_TO', configured: !!env.NOTIFY_TO, detail: env.NOTIFY_TO ? 'Set' : 'Not set' },
    r2: { id: 'r2', label: 'R2 file storage', configured: !!env.FILES, detail: env.FILES ? `Bound as FILES, ceiling ${Math.round(R2_FILE_MAX / 1048576)}MB` : 'Not bound. Files stay in D1 up to 1.5MB' },
    voice: { id: 'voice', label: 'Voice provider', configured: voiceProvider(env) !== 'none', detail: voiceProvider(env) === 'none' ? 'Not set' : `${voiceProvider(env)} key present` },
    xai: { id: 'xai', label: 'xAI', configured: !!env.XAI_API_KEY, detail: env.XAI_API_KEY ? 'Key present' : 'Not set' },
    siteUrl: { id: 'siteUrl', label: 'Custom domain', configured: !!site && !/pages\.dev|localhost/i.test(site), detail: site || 'SITE_URL is not set' },
  };
}

async function ping(url, headers) {
  const r = await fetch(url, { headers });
  const text = await r.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = null; }
  return { ok: r.ok, status: r.status, data };
}

export async function stripeSelfTest(env) {
  if (!env.STRIPE_SECRET_KEY) return { ok: false, error: 'STRIPE_SECRET_KEY is not set' };
  const r = await ping('https://api.stripe.com/v1/balance', { authorization: `Bearer ${env.STRIPE_SECRET_KEY}` });
  if (!r.ok) return { ok: false, error: 'Stripe rejected the key', status: r.status };
  return { ok: true, detail: r.data?.livemode ? 'Key accepted (live mode)' : 'Key accepted (test mode)' };
}

export async function resendSelfTest(env) {
  if (!env.RESEND_API_KEY) return { ok: false, error: 'RESEND_API_KEY is not set' };
  const r = await ping('https://api.resend.com/domains', { authorization: `Bearer ${env.RESEND_API_KEY}` });
  if (!r.ok) return { ok: false, error: 'Resend rejected the key', status: r.status };
  const fromDomain = (String(env.NOTIFY_FROM || '').match(/@([a-z0-9.-]+)/i) || [])[1] || '';
  const domains = Array.isArray(r.data?.data) ? r.data.data : [];
  const match = domains.find((d) => d.name === fromDomain);
  return { ok: true, detail: match ? `${fromDomain} is ${match.status || 'listed'}` : (fromDomain ? `Key accepted. ${fromDomain} was not in the domain list.` : 'Key accepted. NOTIFY_FROM has no domain.') };
}

export async function xaiSelfTest(env) {
  if (!env.XAI_API_KEY) return { ok: false, error: 'XAI_API_KEY is not set' };
  const r = await ping('https://api.x.ai/v1/models', { authorization: `Bearer ${env.XAI_API_KEY}` });
  if (!r.ok) return { ok: false, error: 'xAI rejected the key', status: r.status };
  return { ok: true, detail: 'Key accepted. Voice uses grok-voice-latest. Text uses grok-4.7.' };
}

export async function openaiSelfTest(env) {
  if (!env.OPENAI_API_KEY) return { ok: false, error: 'OPENAI_API_KEY is not set' };
  const r = await ping('https://api.openai.com/v1/models', { authorization: `Bearer ${env.OPENAI_API_KEY}` });
  if (!r.ok) return { ok: false, error: 'OpenAI rejected the key', status: r.status };
  const ids = (r.data?.data || []).map((m) => m.id);
  return { ok: true, detail: ids.includes('gpt-realtime-2.1') ? 'Key accepted. Realtime model is listed.' : 'Key accepted. Realtime model was not in the model list.' };
}

export async function storeAttachment(env, { key, bytes, type, size }) {
  const bytesSize = size ?? bytes?.byteLength ?? 0;
  if (env.FILES) {
    try {
      await env.FILES.put(key, bytes, { httpMetadata: { contentType: type || 'application/octet-stream' } });
      return { store: 'r2:' + key };
    } catch {
      if (bytesSize > D1_FILE_MAX) return { error: 'File storage is briefly unavailable. Try again shortly, or send a file under 1.5MB.', status: 503 };
    }
  }
  if (bytesSize > D1_FILE_MAX) return { error: 'This file is over 1.5MB. Larger files need the R2 FILES binding.', status: 400 };
  return { store: 'd1', data: bytes };
}

export async function migrateLargeFiles(env) {
  if (!env.FILES) return { ok: false, error: 'R2 binding FILES is not configured', moved: 0 };
  let rows = [];
  try {
    rows = (await env.DB.prepare("SELECT id, project_id, name, size, type, data FROM files WHERE COALESCE(store,'d1')='d1' AND data IS NOT NULL AND size > ? ORDER BY size DESC LIMIT 40").bind(D1_FILE_MAX).all()).results || [];
  } catch (e) {
    if (/no such (column|table)/i.test(String(e?.message || e))) return { ok: true, moved: 0, detail: 'No D1 file blobs to move' };
    throw e;
  }
  let moved = 0;
  const failed = [];
  for (const file of rows) {
    const key = `migrated/p${file.project_id}/${file.id}-${String(file.name || 'file').replace(/[^\w.\- ]/g, '_')}`;
    try {
      await env.FILES.put(key, file.data, { httpMetadata: { contentType: file.type || 'application/octet-stream' } });
      await env.DB.prepare("UPDATE files SET store=?, data=NULL WHERE id=?").bind('r2:' + key, file.id).run();
      moved += 1;
    } catch { failed.push(file.id); }
  }
  return { ok: failed.length === 0, moved, failed, detail: rows.length ? undefined : 'No D1 files over 1.5MB' };
}
