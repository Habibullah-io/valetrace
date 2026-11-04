// Pure rules for phases 2–5. No database and no network.
// Public chat and the admin assistant do not share these guards.

export const PACKAGE_MILESTONES = {
  'launch-site': ['Spec signed', 'Design approved', 'Build', 'Staging review', 'Launch'],
  'business-site': ['Spec signed', 'Design approved', 'Build', 'Staging review', 'Launch'],
  website: ['Spec signed', 'Design approved', 'Build', 'Staging review', 'Launch'],
  mvp: ['Spec signed', 'Design approved', 'Build', 'Staging review', 'Launch'],
  'mobile-app': ['Spec signed', 'Design approved', 'Store review', 'Staging review', 'Launch'],
};
export const DEFAULT_MILESTONES = ['Kickoff & written spec', 'Design approved', 'Build on staging', 'Staging review', 'Launch'];

const RANGES = {
  site: [299, 1200],
  website: [299, 1200],
  'launch-site': [299, 499],
  'business-site': [600, 1200],
  app: [1500, 4000],
  mvp: [1500, 4000],
  mobile: [2000, 5000],
  'mobile-app': [2000, 5000],
  shop: [800, 2000],
};

export const CLIENT_MAX_TOKENS = 350;
export const LEAD_STAGES = ['new', 'qualified', 'proposal_sent', 'accepted', 'deposit_paid', 'design', 'build', 'verify', 'accepted_final', 'final_paid', 'launched', 'handover', 'warranty', 'care', 'lost'];

export function changed(result) {
  return Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
}

export function packageKey(v) {
  const s = String(v || '').toLowerCase();
  if (s.includes('mobile')) return 'mobile-app';
  if (s.includes('mvp') || s.includes('app')) return 'mvp';
  if (s.includes('business')) return 'business-site';
  if (s.includes('launch') || s.includes('site') || s.includes('web')) return 'launch-site';
  return s.slice(0, 40);
}

export function milestonesFor(packageType, json) {
  if (json) {
    try {
      const a = JSON.parse(json);
      if (Array.isArray(a) && a.length) return a.map((t) => String(t).slice(0, 160)).slice(0, 12);
    } catch { /* use the package template */ }
  }
  return PACKAGE_MILESTONES[packageType] || DEFAULT_MILESTONES;
}

export function warrantyDays(packageType) {
  return packageType === 'launch-site' || packageType === 'website' ? 14 : 30;
}

export function depositAmount(amount, pct) {
  const p = Number.isFinite(+pct) ? +pct : 50;
  return Math.round((+amount || 0) * Math.min(100, Math.max(0, p)) / 100);
}

export function finalDue(price, paid) {
  return Math.max(0, Math.round(+price || 0) - Math.round(+paid || 0));
}

export function isStagingReview(title) {
  return /staging review/i.test(title || '');
}

export function isLaunchMilestone(title) {
  return /^launch\b/i.test(title || '');
}

export function isClientFacing(title) {
  return isStagingReview(title) || isLaunchMilestone(title);
}

export function launchLocked(milestones) {
  const staging = (milestones || []).find((m) => isStagingReview(m.title));
  if (!staging) return false;
  return staging.state !== 'approved' && !staging.done;
}

function normalize(current) {
  if (current === 'approved' || current === 'done') return 'approved';
  if (current === 'in_progress' || current === 'client_review' || current === 'pending') return current;
  return 'pending';
}

export function adminIntent(current, done, title) {
  const cur = normalize(current);
  if (!done) return { state: 'pending', done: 0 };
  if (isClientFacing(title)) {
    if (cur === 'pending') return { state: 'in_progress', done: 0 };
    if (cur === 'in_progress') return { state: 'client_review', done: 0 };
    if (cur === 'client_review') return { error: 'Waiting on the client to approve this milestone' };
    return { state: 'approved', done: 1 };
  }
  return { state: 'approved', done: 1 };
}

export function clientApprove(current, title) {
  if (!isClientFacing(title)) return { error: 'The studio marks this step complete' };
  if (normalize(current) !== 'client_review') return { error: 'This milestone needs the client to review it before it can be approved' };
  return { state: 'approved', done: 1 };
}

export function clampFunnel(f = {}) {
  const a = Math.max(0, Number(f.a) || 0);
  const b = Math.min(a, Math.max(0, Number(f.b) || 0));
  const c = Math.min(b, Math.max(0, Number(f.c) || 0));
  const d = Math.min(c, Math.max(0, Number(f.d) || 0));
  return { a, b, c, d };
}

export function isCustomPriceAsk(text) {
  return /\b(custom price|exact price|firm quote|guaranteed (price|cost)|quote me|how much exactly|specific price|fixed number)\b/i.test(text || '');
}

export function publicAnswerPlan(text) {
  if (isCustomPriceAsk(text)) return 'decline';
  if (/\b(price|cost|quote|how much|budget|\$)\b/i.test(text || '')) return 'buffer';
  return 'stream';
}

export function declinePriceText() {
  return 'I can’t give a custom or exact price. Published packages are ranges only, on /pricing. Share your name and email and we reply within 1 business day.\n[[card:lead]]\n[[s:What\'s included in Launch Site?]] [[s:Show me the package ranges]]';
}

export function dollarSet(nums) {
  return new Set((nums || []).map((n) => Number(n)).filter((n) => n > 0));
}

export function guardPublicPrices(text, allowed) {
  const raw = String(text || '');
  const nums = [...raw.matchAll(/\$(\d[\d,]*)/g)].map((m) => Number(m[1].replace(/,/g, '')));
  if (nums.some((n) => !allowed.has(n))) return { ok: false, text: declinePriceText() };
  const ranges = raw.match(/\$[\d,]+\s*[–—-]\s*\$[\d,]+/g) || [];
  if (nums.length === 1 && !ranges.length && /\b(your (price|quote)|it will cost|the price is|exactly)\b/i.test(raw)) return { ok: false, text: declinePriceText() };
  return { ok: true, text: raw };
}

export function adminWriteRefusal(q) {
  if (/\b(delete|drop|charge|take payment|mark (it |this |the invoice )?paid|send (the |this |that )?email|issue a refund|update the (database|record)|insert into)\b/i.test(q || '')) {
    return 'I can’t send email, change records, or take a payment. I can only read the studio data and draft text for you to send yourself.';
  }
  return null;
}

export function estimateRange(kind) {
  const row = RANGES[String(kind || '').toLowerCase()] || RANGES.site;
  return { low: row[0], high: row[1] };
}

export function creditLimit(packageType, carePlan) {
  if (carePlan === 'priority') return 25;
  if (carePlan === 'growth') return 10;
  if (packageType === 'mvp' || packageType === 'mobile-app') return 8;
  return 5;
}

export function spendCredit(row, limit, today) {
  const lim = Math.max(1, Number(limit) || 1);
  const fresh = !row || row.reset_at !== today;
  const used = fresh ? 0 : (Number(row.used_today) || 0);
  if (used >= lim) return { allowed: false, used, limit: lim, reset_at: row?.reset_at || today };
  return { allowed: true, used: used + 1, limit: lim, reset_at: today };
}

export function clientReply(message, project, invoices, milestones) {
  const q = message || '';
  if (isCustomPriceAsk(q)) return { text: 'The price is the one on your accepted proposal. I can’t offer a different number.' };
  if (/\b(send|email|charge|pay|delete)\b/i.test(q) && /\b(now|go ahead|please do)\b/i.test(q)) {
    return { text: 'I can draft that, but I can’t send it, charge a card, or change the project. You can post it from Messages.' };
  }
  if (/change request|\bdraft\b/i.test(q)) {
    return { text: 'Here is a draft you can send yourself. I have not posted it.', draft: `Change request for ${project?.name || 'this project'}:\n${q}` };
  }
  if (/invoice|paid|balance/i.test(q)) {
    const lines = (invoices || []).map((i) => `${i.label}: $${i.amount} (${i.status})`).join('\n');
    return { text: lines || 'No invoices on this project yet.' };
  }
  const ms = (milestones || []).map((m) => `${m.title}: ${m.state || (m.done ? 'approved' : 'pending')}`).join('\n');
  return { text: `${project?.name || 'This project'} is ${project?.status || 'in progress'}.${ms ? `\n${ms}` : ''}` };
}

export function scrubClientAnswer(text, fallback) {
  if (/\b(i('| ha)?ve )?(sent|emailed|charged|deleted|paid)\b/i.test(text || '')) return fallback;
  return text || fallback;
}

export function cleanUrl(v) {
  const s = String(v || '').trim().slice(0, 300);
  return /^https:\/\//i.test(s) ? s : '';
}

export function liveState(status) {
  const s = String(status || '').toLowerCase();
  if (['success', 'live', 'ready', 'deployed'].includes(s)) return 'live';
  if (['failure', 'error', 'failed', 'down'].includes(s)) return 'down';
  if (['queued', 'building', 'in_progress', 'pending'].includes(s)) return 'building';
  return 'awaiting';
}

export function deploymentFromHook(body = {}) {
  const gh = body.deployment_status || body.deployment || {};
  return {
    project_id: Number(body.project_id || body.projectId || 0) || 0,
    preview_url: cleanUrl(body.preview_url || body.environment_url || gh.environment_url || gh.target_url || ''),
    commit_message: String(body.commit_message || body.commit || gh.description || '').slice(0, 200),
    status: liveState(body.status || gh.state || 'building'),
  };
}

async function hmacHex(secret, data) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const buf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(data));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function signFile(secret, id, exp) {
  const payload = `${id}.${exp}`;
  return `${payload}.${await hmacHex(secret, payload)}`;
}

export async function verifyFile(secret, token, nowSec) {
  const parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  const [id, exp, sig] = parts;
  if (!/^\d+$/.test(id) || !/^\d+$/.test(exp) || Number(exp) < nowSec) return null;
  const expect = await hmacHex(secret, `${id}.${exp}`);
  if (expect.length !== sig.length) return null;
  let diff = 0;
  for (let i = 0; i < expect.length; i++) diff |= expect.charCodeAt(i) ^ sig.charCodeAt(i);
  return diff ? null : Number(id);
}
