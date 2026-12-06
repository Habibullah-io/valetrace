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
  if (/invoice|paid|balance|unpaid/i.test(q)) {
    const rows = invoices || [];
    const lines = rows.map((i) => `${i.label}: $${i.amount} (${i.status})`).join('\n');
    const open = rows.filter((i) => i.status === 'open').length;
    const head = rows.length ? (open ? `${open} open invoice${open === 1 ? '' : 's'} on this project record.` : 'No open invoices on this project record.') : '';
    return { text: lines ? `${head}\n${lines}` : 'No invoices on this project yet.' };
  }
  if (/approv|sign-?off|waiting on me/i.test(q)) {
    const waiting = (milestones || []).filter((m) => /review/i.test(m.state || '') || m.state === 'client_review');
    return { text: waiting.length ? `Waiting for your approval:\n${waiting.map((m) => m.title).join('\n')}` : 'Nothing on this project record is waiting for your approval.' };
  }
  const ms = (milestones || []).map((m) => `${m.title}: ${m.state || (m.done ? 'approved' : 'pending')}`).join('\n');
  const current = (milestones || []).find((m) => !m.done);
  const where = current ? ` Current milestone: ${current.title} (${current.state || 'pending'}).` : '';
  return { text: `${project?.name || 'This project'} is ${project?.status || 'in progress'}.${where}${ms ? `\n${ms}` : ''}` };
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

export async function hmacHex(secret, data) {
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

const clipOne = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const asArr = (v) => (Array.isArray(v) ? v : []);

export function normalizeBlueprint(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const stackIn = src.stack && typeof src.stack === 'object' ? src.stack : {};
  let hosting = clipOne(stackIn.hosting, 240);
  if (!hosting) hosting = 'Client-owned: the client chooses the host';
  else if (!/^client-owned:/i.test(hosting)) hosting = `Client-owned: ${hosting}`;
  const platforms = [...new Set(asArr(src.platforms).map((x) => String(x || '').toLowerCase()).filter((x) => ['web', 'ios', 'android'].includes(x)))].slice(0, 3);
  const bp = {
    summary: clipOne(src.summary, 600),
    goals: asArr(src.goals).map((x) => clipOne(x, 200)).filter(Boolean).slice(0, 20),
    audience: clipOne(src.audience, 300),
    platforms,
    screens: asArr(src.screens).slice(0, 40).map((x) => ({ name: clipOne(x?.name, 80), purpose: clipOne(x?.purpose, 200) })).filter((x) => x.name),
    features: asArr(src.features).slice(0, 60).map((x) => ({
      name: clipOne(x?.name, 80),
      detail: clipOne(x?.detail, 300),
      priority: ['must', 'should', 'could'].includes(x?.priority) ? x.priority : 'should',
    })).filter((x) => x.name),
    integrations: asArr(src.integrations).map((x) => clipOne(x, 80)).filter(Boolean).slice(0, 20),
    stack: {
      frontend: clipOne(stackIn.frontend, 120),
      backend: clipOne(stackIn.backend, 120),
      database: clipOne(stackIn.database, 120),
      mobile: clipOne(stackIn.mobile, 120),
      hosting,
    },
    milestones: asArr(src.milestones).slice(0, 12).map((x) => ({
      title: clipOne(x?.title, 160),
      days: Math.max(0, Math.round(Number(x?.days) || 0)),
      deliverable: clipOne(x?.deliverable, 200),
    })).filter((x) => x.title),
    acceptance_tests: asArr(src.acceptance_tests).map((x) => clipOne(x, 240)).filter(Boolean).slice(0, 30),
    assumptions: asArr(src.assumptions).map((x) => clipOne(x, 240)).filter(Boolean).slice(0, 20),
    out_of_scope: asArr(src.out_of_scope).map((x) => clipOne(x, 240)).filter(Boolean).slice(0, 20),
    client_provides: asArr(src.client_provides).map((x) => clipOne(x, 240)).filter(Boolean).slice(0, 20),
    risks: asArr(src.risks).map((x) => clipOne(x, 240)).filter(Boolean).slice(0, 20),
    open_questions: asArr(src.open_questions).map((x) => clipOne(x, 240)).filter(Boolean).slice(0, 20),
  };
  return bp;
}

export function blueprintMilestoneTitles(bp, packageType) {
  const fromBp = asArr(bp?.milestones).map((m) => clipOne(m?.title || m, 160)).filter(Boolean);
  let out = fromBp.length ? fromBp : [...milestonesFor(packageType)];
  const launchAt = out.findIndex((t) => isLaunchMilestone(t));
  const launch = launchAt >= 0 ? out.splice(launchAt, 1)[0] : 'Launch';
  if (!out.some((t) => isStagingReview(t))) out.push('Staging review');
  out.push(launch);
  if (out.length > 12) out = [...out.slice(0, 11), out[out.length - 1]];
  return out;
}

export function blueprintToScope(bp) {
  const b = bp || {};
  const lines = [
    b.summary,
    b.goals?.length ? `Goals: ${b.goals.join('; ')}` : '',
    b.audience ? `Audience: ${b.audience}` : '',
    b.platforms?.length ? `Platforms: ${b.platforms.join(', ')}` : '',
    b.screens?.length ? `Screens:\n${b.screens.map((s) => `- ${s.name}: ${s.purpose}`).join('\n')}` : '',
    b.features?.length ? `Features:\n${b.features.map((f) => `- ${f.name} (${f.priority}): ${f.detail}`).join('\n')}` : '',
    b.integrations?.length ? `Integrations: ${b.integrations.join(', ')}` : '',
    b.stack ? `Stack: ${[b.stack.frontend, b.stack.backend, b.stack.database, b.stack.mobile, b.stack.hosting].filter(Boolean).join(' · ')}` : '',
    b.milestones?.length ? `Milestones:\n${b.milestones.map((m) => `- ${m.title} (${m.days || 0}d): ${m.deliverable || ''}`).join('\n')}` : '',
    b.acceptance_tests?.length ? `Acceptance:\n${b.acceptance_tests.map((t) => `- ${t}`).join('\n')}` : '',
    b.assumptions?.length ? `Assumptions: ${b.assumptions.join('; ')}` : '',
    b.out_of_scope?.length ? `Out of scope: ${b.out_of_scope.join('; ')}` : '',
    b.client_provides?.length ? `Client provides: ${b.client_provides.join('; ')}` : '',
    b.risks?.length ? `Risks: ${b.risks.join('; ')}` : '',
    b.open_questions?.length ? `Open questions: ${b.open_questions.join('; ')}` : '',
  ].filter(Boolean);
  return lines.join('\n\n').slice(0, 6000);
}

export function targetDays(bp) {
  return asArr(bp?.milestones).reduce((s, m) => s + Math.max(0, Math.round(Number(m?.days) || 0)), 0);
}

export function paymentPlanFor(amount, plans) {
  const p = plans || { threshold: 3000, two: [50, 50], three: [40, 30, 30] };
  const three = Number(amount) >= Number(p.threshold);
  const pcts = three ? p.three : p.two;
  const kinds = three ? ['deposit', 'mid', 'final'] : ['deposit', 'final'];
  return { plan: three ? 'three' : 'two', parts: kinds.map((kind, i) => ({ kind, pct: Number(pcts[i]) || 0 })) };
}

export function splitAmounts(amount, parts) {
  const total = Math.round(Number(amount) || 0);
  const list = parts || [];
  if (!list.length || total <= 0) return list.map(() => 0);
  const raw = list.map((part) => Math.floor(total * (Number(part.pct) || 0) / 100));
  const drift = total - raw.reduce((s, n) => s + n, 0);
  raw[raw.length - 1] += drift;
  return raw;
}

export function isMidPaymentMilestone(title) {
  return /^build\b|store review/i.test(title || '');
}

const qaItem = (key, label) => ({ key, label, required: 1 });
export const QA_TEMPLATES = {
  all: [
    qaItem('acceptance', 'Acceptance tests from the Blueprint pass'),
    qaItem('content', 'Content proof-read'),
    qaItem('states', 'Error states and empty states checked'),
    qaItem('analytics', 'Analytics and consent verified'),
    qaItem('handover', 'Backups and handover docs ready'),
  ],
  web: [
    qaItem('browsers', 'Chrome, Safari, Firefox, iOS Safari and Android Chrome'),
    qaItem('lighthouse', 'Lighthouse at least 90 for performance, accessibility and SEO on key pages'),
    qaItem('forms', 'Forms and emails delivered'),
    qaItem('ssl', 'SSL, redirects and 404'),
    qaItem('a11y', 'Keyboard and screen-reader pass'),
  ],
  mobile: [
    qaItem('ios-device', 'iOS physical device via TestFlight'),
    qaItem('android-device', 'Android physical device via internal testing'),
    qaItem('offline', 'Offline and poor-network behaviour'),
    qaItem('push', 'Push notifications'),
    qaItem('store', 'Store listing assets and privacy labels'),
    qaItem('crash', 'Crash-free smoke run'),
  ],
};

export function isMobilePlan(packageType, platforms) {
  const plats = asArr(platforms).map((p) => String(p || '').toLowerCase());
  return packageType === 'mobile-app' || plats.includes('ios') || plats.includes('android');
}

export function qaTemplateFor(packageType, platforms = []) {
  const plats = asArr(platforms).map((p) => String(p || '').toLowerCase());
  const mobile = isMobilePlan(packageType, plats);
  const onlyMobile = mobile && plats.length > 0 && !plats.includes('web');
  const items = QA_TEMPLATES.all.map((x) => ({ ...x, platform: 'all' }));
  if (!onlyMobile) items.push(...QA_TEMPLATES.web.map((x) => ({ ...x, platform: 'web' })));
  if (mobile) items.push(...QA_TEMPLATES.mobile.map((x) => ({ ...x, platform: 'mobile' })));
  return items;
}

export function isNoiseCommit(msg) {
  return /^(chore|ci|build|style|deps?|bump|merge|lint|format)\b|^Merge (pull request|branch)|dependabot|renovate/i.test(String(msg || '').trim());
}

export function cleanCommitSummary(text) {
  const words = String(text || '').replace(/[`"']/g, '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean).slice(0, 20);
  const s = words.join(' ');
  if (!s || /\w+\.(js|ts|json|yml|css)\b/.test(s)) return '';
  return s;
}

export function ciFromConclusion(conclusion) {
  const c = String(conclusion || '').toLowerCase();
  if (c === 'success') return 'pass';
  if (c === 'failure' || c === 'timed_out' || c === 'cancelled') return 'fail';
  return 'pending';
}

export function checkKindFromName(name) {
  const s = String(name || '');
  if (/lighthouse/i.test(s)) return 'lighthouse';
  if (/codeql|security|audit|snyk/i.test(s)) return 'security';
  if (/test|ci/i.test(s)) return 'tests';
  return 'build';
}

export function groundedSuggestion(state = {}) {
  const milestones = state.milestones || [];
  const stagingOpen = milestones.some((m) => isStagingReview(m.title) && m.state !== 'approved' && !m.done);
  const mobile = state.mobile || {};
  if ((state.isMobile || isMobilePlan(state.package_type, state.platforms)) && stagingOpen && !mobile.testflight_url) {
    return 'Ask us to share a TestFlight build so you can test on your own iPhone before approving.';
  }
  const tests = state.checks?.tests || null;
  if (tests && tests.status === 'fail') return 'The latest automated tests failed; we are on it — approval waits until they pass.';
  const open = Number(state.qa?.required_open ?? state.qa?.requiredOpen ?? 0);
  if (open > 0) return `${open} QA checks are still open before the approval room unlocks.`;
  return '';
}

export function nextClientAction(state = {}) {
  const blueprints = state.blueprints || [];
  if (blueprints.some((b) => b.status === 'sent' && !b.client_approved_at)) {
    return { id: 'blueprint', text: 'Your Blueprint is ready for your approval.', tab: 'command', cta: 'Review Blueprint' };
  }
  const open = (state.invoices || []).find((i) => i.status === 'open');
  if (open) {
    const kind = open.kind || (/final/i.test(open.label || '') ? 'final' : /mid/i.test(open.label || '') ? 'mid' : 'deposit');
    return { id: 'invoice', text: `A ${kind} invoice is open.`, tab: 'invoices', cta: 'View invoice', kind };
  }
  if ((state.milestones || []).some((m) => m.state === 'client_review')) {
    return { id: 'review', text: 'A milestone is waiting for your approval.', tab: 'approvals', cta: 'Open approval room' };
  }
  const mobile = state.mobile;
  if (mobile && (state.isMobile || isMobilePlan(state.package_type, state.platforms))) {
    const apple = !mobile.apple_account || mobile.apple_account === 'not_started';
    const play = !mobile.play_console || mobile.play_console === 'not_started';
    if (apple || play || !mobile.bundle_id) {
      return { id: 'mobile', text: 'Apple, Google Play, or the bundle id still needs you.', tab: 'mobile', cta: 'Update mobile readiness' };
    }
  }
  if (state.githubRequested && !state.githubDismissed && !state.clientGithub) {
    return { id: 'github', text: 'Add a GitHub username if you want read access to the repository.', tab: 'command', cta: 'Add GitHub username' };
  }
  if (state.unread) return { id: 'message', text: 'You have an unread message from the studio.', tab: 'messages', cta: 'Read message' };
  return { id: 'clear', text: "Nothing needed from you — we're building.", tab: 'command', cta: '' };
}

export function maskEmail(email) {
  const s = String(email || '').trim();
  const at = s.indexOf('@');
  if (at < 1) return '***';
  return `${s.slice(0, 1)}***${s.slice(at)}`;
}

export function isRefCode(code) {
  return /^[A-Z0-9]{6,10}$/.test(String(code || ''));
}

const REF_ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRefCode(randHex) {
  const hex = String(randHex || '').replace(/[^a-fA-F0-9]/g, '');
  let out = '';
  for (let i = 0; i + 1 < hex.length && out.length < 8; i += 2) {
    const n = Number.parseInt(hex.slice(i, i + 2), 16);
    if (!Number.isFinite(n)) continue;
    out += REF_ALPH[n % REF_ALPH.length];
  }
  let n = 0;
  while (out.length < 6) { out += REF_ALPH[n % REF_ALPH.length]; n += 1; }
  return out.slice(0, 8);
}
