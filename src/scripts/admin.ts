
import { pkg, rangeText } from '../data/site';
import { valetraceAdmin } from './adminvt';
const $ = (i: string) => document.getElementById(i)!;
const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
const leadDetail = (l: any) => { const meta = [l.build_type, l.budget_range].filter(Boolean).map(esc).join(' · '); const body = l.message || l.note || ''; return `<p class="mut text-sm">${esc(l.email)}${l.phone ? ' · ' + esc(l.phone) : ''} · ${esc(l.source || '')} · ${dt(l.created_at)}</p>${meta ? `<p class="text-sm">${meta}</p>` : ''}<p class="text-sm whitespace-pre-wrap max-h-60 overflow-auto">${esc(body)}</p>`; };
const usd = (n: any) => n == null || n === '' ? '—' : '$' + Number(n).toLocaleString('en-US');
// timestamps are stored in UTC; show them in the business time zone
const dt = (s: string) => { if (!s) return ''; const iso = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/.test(s) ? s.replace(' ', 'T') + (/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? '' : 'Z') : ''; const d = iso ? new Date(iso) : null; if (!d || isNaN(+d)) return esc(s.slice(0, 16)); const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: (globalThis as any).__tz || 'America/Los_Angeles', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(d).map((x) => [x.type, x.value])); return esc(`${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`); };
let D: any = null, W: any = null, openPid = 0;
function readHash() {
  const raw = (location.hash.slice(1) || 'overview').split('/');
  openPid = raw[0] === 'projects' && raw[1] ? Number(raw[1]) || 0 : 0;
  return raw[0] || 'overview';
}
let tab = readHash();
const pw = () => sessionStorage.getItem('adm') || '';
const ah = (): Record<string, string> => ({ authorization: 'Bearer ' + pw(), 'x-admin-email': sessionStorage.getItem('admem') || '', 'x-admin-session': sessionStorage.getItem('admsess') || '' });
const DEMO = () => sessionStorage.getItem('admdemo') === '1';
const dapi = (u: string) => DEMO() ? u.replace('/api/', '/api/demo/') : u;
const toast = (t: string) => { const e = $('toast'); e.innerHTML = ic('CircleCheck', 15) + '<span>' + esc(t) + '</span>'; e.classList.remove('hidden'); clearTimeout((e as any)._t); (e as any)._t = setTimeout(() => e.classList.add('hidden'), 2600); };
async function api(path: string, b?: any, form?: FormData) {
  const r = await fetch(dapi('/api/admin/' + path), { method: b || form ? 'POST' : 'GET', headers: { ...(DEMO() ? {} : ah()), ...(form ? {} : { 'content-type': 'application/json' }) }, body: form || (b ? JSON.stringify(b) : undefined), cache: 'no-store' });
  const j = await r.json().catch(() => ({})); if (r.status === 401) { sessionStorage.removeItem('adm'); sessionStorage.removeItem('admsess'); sessionStorage.removeItem('admdemo'); location.reload(); } if (!r.ok) throw new Error(j.error || 'Error ' + r.status); return j;
}
import { svg as ic } from '../lib/icon-client';
let X: any = { tasks: [], keywords: [], content: [], campaigns: [], checklist: [], notifications: [], analytics: { daily: [], sources: [], campaigns: [], funnel: {}, conversions: [] }, monthly: [], leadDaily: [], ai: [] };
let Y: any = { applications: [], content: [] };
let Q: any = { tz: 'America/Los_Angeles', today: '', clients: [], care: [], careSettings: { open: true, slots: 3, note: '' }, twofa: { enabled: false } };
let Z: any = { attachments: [], deliverables: [], reviews: [], avail: { days: [], blocked: [] }, preview: [] };
type Tab = [key: string, label: string, icon: string];
const GROUPS: [string, Tab[]][] = [
  ['Workspace', [['overview', 'Overview', 'LayoutDashboard'], ['inbox', 'Triage inbox', 'Inbox'], ['calendar', 'Calendar', 'CalendarDays'], ['tasks', 'Tasks', 'ListChecks'], ['capacity', 'Capacity', 'ChartGantt']]],
  ['Clients', [['clients', 'Clients', 'Users'], ['leads', 'Leads', 'UserPlus'], ['pipeline', 'Pipeline board', 'Kanban']]],
  ['Sales', [['quotes', 'Briefs & proposals', 'FileText'], ['blueprints', 'Blueprints', 'FilePen'], ['projects', 'Projects', 'FolderKanban'], ['changes', 'Change requests', 'GitPullRequest'], ['referrals', 'Referrals', 'Gift'], ['invoices', 'Invoices', 'Receipt'], ['ledger', 'Payments', 'Receipt'], ['audit', 'Audit log', 'ListChecks'], ['care', 'Care plans', 'ShieldCheck'], ['delivery', 'Delivery & threads', 'PackageCheck'], ['attachments', 'Files & attachments', 'Paperclip'], ['chats', 'Chats', 'MessagesSquare']]],
  ['More', [['assistant', 'AI assistant', 'Sparkles'], ['analytics', 'Analytics', 'ChartSpline'], ['seo', 'SEO audit', 'SearchCheck'], ['marketing', 'Marketing', 'Megaphone'], ['blog', 'Blog', 'PenLine'], ['subscribers', 'Subscribers', 'Mail'], ['reviews', 'Reviews', 'Star'], ['sitecontent', 'Site content', 'Building2'], ['launch', 'Setup checklist', 'ListChecks']]],
  ['', [['settings', 'Settings', 'Settings2']]],
];
const TABS: [string, string][] = GROUPS.flatMap(([, t]) => t.map(([k, l]) => [k, l] as [string, string]));
if (!TABS.some(([k]) => k === tab)) tab = 'overview';
async function load() {
  try { if (D) $('view').setAttribute('aria-busy', 'true'); const [a, b, c, z, q, w] = await Promise.all([api('all'), api('v6').catch(() => null), api('v7').catch(() => null), api('v8').catch(() => null), api('v15').catch(() => null), api('vt').catch(() => null)]); D = a; if (b) X = b; if (c) Y = c; if (z) Z = z; if (q) { Q = q; (globalThis as any).__tz = q.tz; } W = w; $('view').removeAttribute('aria-busy'); } catch (e: any) { $('view').removeAttribute('aria-busy'); if (D) { toast('Could not refresh: ' + e.message); return; } $('er').textContent = e.message; return; }
  $('lg').classList.add('hidden'); $('app').classList.remove('hidden'); if (DEMO() && !document.getElementById('demobar')) document.body.insertAdjacentHTML('afterbegin', '<div id="demobar" class="demobar" role="status"><b>Demo mode, sample data.</b> <span>Everything here is fictional and read-only; nothing you do is saved.</span> <button id="demoexit">Exit demo</button></div>'); document.getElementById('demoexit')?.addEventListener('click', async () => { await fetch('/api/demo/end', { method: 'POST' }); sessionStorage.removeItem('admdemo'); location.reload(); }); render();
}
const badge = (k: string) => { const n = k === 'leads' ? D.leads.filter((x: any) => (x.stage || 'new') === 'new').length : k === 'tasks' ? X.tasks.filter((t: any) => !t.done).length : k === 'quotes' ? D.quotes.filter((q: any) => (q.status || 'new') === 'new').length : k === 'invoices' ? D.invoices.filter((i: any) => i.status === 'open').length : k === 'inbox' ? D.leads.filter((x: any) => (x.stage || 'new') === 'new').length + D.quotes.filter((q: any) => !q.status || q.status === 'new').length + D.proposals.filter((p: any) => p.kind === 'blueprint' && p.client_approved_at && !p.admin_locked_at).length : k === 'changes' ? ((W && W.changeRequests) || []).filter((c: any) => c.status === 'new').length : 0; return n ? `<span class="nb">${n}</span>` : ''; };
function render() {
  const tb = ([k, l, i]: Tab) => `<button class="tab" data-t="${k}" aria-current="${k === tab}">${ic(i, 16)}<span>${l}</span>${badge(k)}</button>`;
  const moreOpen = localStorage.getItem('admMore') === '1' || GROUPS.find(([g]) => g === 'More')![1].some(([k]) => k === tab);
  $('tabs').innerHTML = GROUPS.map(([g, ts]) => g === 'More' ? `<button class="ng ngm" id="moreT" aria-expanded="${moreOpen}" aria-controls="moreL">More ${ic('ChevronDown', 13)}</button><div id="moreL" ${moreOpen ? '' : 'hidden'}>${ts.map(tb).join('')}</div>` : (g ? `<div class="ng">${g}</div>` : '<div class="ngs"></div>') + ts.map(tb).join('')).join('');
  $('moreT').onclick = () => { const o = $('moreT').getAttribute('aria-expanded') !== 'true'; $('moreT').setAttribute('aria-expanded', String(o)); $('moreL').hidden = !o; localStorage.setItem('admMore', o ? '1' : '0'); };
  document.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => b.onclick = () => go(b.dataset.t!));
  const cur = TABS.find(([k]) => k === tab); $('crumb').innerHTML = `<span class="mut">${GROUPS.find(([, t]) => t.some(([k]) => k === tab))?.[0] || 'Studio'}</span> <span class="mut">/</span> ${cur?.[1]}`;
  $('bellN').textContent = String(X.notifications.length || ''); $('bellN').classList.toggle('hidden', !X.notifications.length);
  const v = $('view'); v.innerHTML = (V as any)[tab]?.() || ''; (B as any)[tab]?.(); v.classList.remove('vin'); void v.offsetWidth; v.classList.add('vin');
}
function go(t: string) { tab = t; openPid = 0; history.replaceState(null, '', '#' + t); render(); $('side').classList.remove('open'); scrollTo(0, 0); }
const head = (t: string, sub = '', right = '') => `<div class="ph"><div><div class="phs">${sub}</div><h1>${t}</h1></div>${right ? `<div class="flex flex-wrap gap-2 items-center">${right}</div>` : ''}</div>`;
// ---------- tiny SVG chart kit ----------
const num = (n: number) => Number(n || 0).toLocaleString('en-US');
function area(series: { v: number[]; c: string; name: string }[], labels: string[], h = 220) {
  const W = 640, H = h, P = 26, n = Math.max(2, labels.length), max = Math.max(1, ...series.flatMap((s) => s.v)) * 1.15;
  const x = (i: number) => P + (i * (W - P * 2)) / (n - 1), y = (v: number) => H - P - (v / max) * (H - P * 2);
  const path = (v: number[]) => v.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p).toFixed(1)}`).join('');
  const seen = new Set<number>();
  const grid = [0, .25, .5, .75, 1].map((g) => { const label = Math.round((max / 1.15) * g); const yy = y((max / 1.15) * g); const text = seen.has(label) ? '' : `<text x="${P - 6}" y="${yy + 3}" class="ax" text-anchor="end">${label}</text>`; seen.add(label); return `<line x1="${P}" x2="${W - P}" y1="${yy}" y2="${yy}" class="gl"/>${text}`; }).join('');
  const lab = labels.map((l, i) => (i % Math.ceil(n / 6) === 0 || i === n - 1) ? `<text x="${x(i)}" y="${H - 6}" class="ax" text-anchor="middle">${esc(l)}</text>` : '').join('');
  const id = 'g' + Math.random().toString(36).slice(2, 7);
  return `<svg viewBox="0 0 ${W} ${H}" class="chart" preserveAspectRatio="none">${grid}${series.map((s, k) => `<defs><linearGradient id="${id}${k}" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${s.c}" stop-opacity=".35"/><stop offset="1" stop-color="${s.c}" stop-opacity="0"/></linearGradient></defs><path d="${path(s.v)}L${x(n - 1)},${H - P}L${x(0)},${H - P}Z" fill="url(#${id}${k})"/><path d="${path(s.v)}" fill="none" stroke="${s.c}" stroke-width="2.2" class="ln" stroke-linejoin="round"/>${s.v.map((p, i) => `<circle cx="${x(i)}" cy="${y(p)}" r="3" fill="${s.c}" class="dot"><title>${esc(labels[i])} · ${s.name}: ${p}</title></circle>`).join('')}`).join('')}${lab}</svg>`;
}
function bars(items: { l: string; v: number; v2?: number }[], c = 'var(--sig)', c2 = '#8b8b94', h = 200) {
  const max = Math.max(1, ...items.map((i) => i.v + (i.v2 || 0)));
  return `<div class="bars" style="height:${h}px">${items.map((i) => `<div class="bc" title="${esc(i.l)}: ${num(i.v)}${i.v2 != null ? ' / ' + num(i.v2) : ''}"><div class="bs">${i.v2 ? `<i style="height:${(i.v2 / max) * 100}%;background:${c2}"></i>` : ''}<i style="height:${(i.v / max) * 100}%;background:${c}"></i></div><span>${esc(i.l)}</span></div>`).join('')}</div>`;
}
function donut(parts: { l: string; v: number; c: string }[], center: string, sub: string) {
  const tot = parts.reduce((a, p) => a + p.v, 0) || 1, R = 54, C = 2 * Math.PI * R; let off = 0;
  const arcs = parts.map((p) => { const len = (p.v / tot) * C; const s = `<circle r="${R}" cx="70" cy="70" fill="none" stroke="${p.c}" stroke-width="16" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" class="arc"/>`; off += len; return s; }).join('');
  return `<div class="donut"><svg viewBox="0 0 140 140"><circle r="${R}" cx="70" cy="70" fill="none" stroke="var(--line2)" stroke-width="16"/><g transform="rotate(-90 70 70)">${arcs}</g><text x="70" y="68" text-anchor="middle" class="dc">${center}</text><text x="70" y="86" text-anchor="middle" class="ds">${sub}</text></svg><ul>${parts.map((p) => `<li><i style="background:${p.c}"></i>${esc(p.l)}<b>${num(p.v)}</b></li>`).join('')}</ul></div>`;
}
const ring = (pct: number, size = 64, c = 'var(--sig)', label = '') => { const R = size / 2 - 6, C = 2 * Math.PI * R; return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="rng"><circle r="${R}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="var(--line2)" stroke-width="6"/><circle r="${R}" cx="${size / 2}" cy="${size / 2}" fill="none" stroke="${c}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(pct / 100) * C} ${C}" transform="rotate(-90 ${size / 2} ${size / 2})" class="arc"/><text x="50%" y="54%" text-anchor="middle" class="rt">${label || Math.round(pct) + '%'}</text></svg>`; };
const spark = (v: number[], c = 'var(--sig)') => { const max = Math.max(1, ...v), W = 120, H = 34; const p = v.map((n, i) => `${i ? 'L' : 'M'}${(i * W) / Math.max(1, v.length - 1)},${H - 3 - (n / max) * (H - 6)}`).join(''); return `<svg viewBox="0 0 ${W} ${H}" class="spark" preserveAspectRatio="none"><path d="${p}" fill="none" stroke="${c}" stroke-width="2"/><path d="${p}L${W},${H}L0,${H}Z" fill="${c}" opacity=".12"/></svg>`; };
const kpi = (label: string, value: string, icon: string, sub: string, sp?: number[], tone = 'var(--sig)') => `<div class="kpi"><div class="kh"><span class="ki" style="color:${tone};background:color-mix(in srgb,${tone} 14%,transparent)">${ic(icon, 16)}</span>${esc(label)}</div><div class="kv">${value}</div><div class="kf"><span class="mut">${sub}</span>${sp ? spark(sp, tone) : ''}</div></div>`;
const panel = (title: string, body: string, right = '', cls = '') => `<section class="pn ${cls}"><header><h3>${title}</h3>${right}</header>${body}</section>`;
// day keys in the business time zone, ending on the server's local 'today' so the chart matches the header
const last = (n: number) => { const t = Q.today ? Date.parse(Q.today + 'T12:00:00Z') : Date.now(); return Array.from({ length: n }, (_, i) => new Date(t - (n - 1 - i) * 864e5).toISOString().slice(0, 10)); };
const md = (t: string) => {
  let s = esc(t);
  const sub = (re: RegExp, fn: (...parts: string[]) => string) => { s = s.replace(re, fn as (m: string, ...rest: string[]) => string); };
  sub(/^### (.*)$/gm, (_m, a) => '<h4>' + a + '</h4>');
  sub(/^## (.*)$/gm, (_m, a) => '<h4>' + a + '</h4>');
  sub(/^# (.*)$/gm, (_m, a) => '<h4>' + a + '</h4>');
  sub(/\*\*(.+?)\*\*/g, (_m, a) => '<b>' + a + '</b>');
  sub(/`([^`]+)`/g, (_m, a) => '<code>' + a + '</code>');
  sub(/^\s*[-*+] (.*)$/gm, (_m, a) => '<li>' + a + '</li>');
  sub(/^\s*(\d+)\. (.*)$/gm, (_m, n, a) => '<li class="ol"><em>' + n + '.</em> ' + a + '</li>');
  sub(/(<li[\s\S]*?<\/li>)(?!\s*<li)/g, (_m, a) => a + '</ul>');
  sub(/(^|\n)(<li)/g, (_m, a, b) => a + '<ul>' + b);
  return s.replace(/<\/ul>\s*<ul>/g, '').replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
};
const copyBtn = (text: string, label = 'Copy') => `<button class="sb cp" data-copy="${esc(text)}">${ic('Copy', 13)} ${label}</button>`;
const STAGE_C: Record<string, string> = { new: '#8b8b94', qualified: '#a78bfa', proposal_sent: '#fbbf24', accepted: '#22c55e', deposit_paid: '#34d399', design: '#38bdf8', build: '#818cf8', verify: '#f472b6', accepted_final: '#fb7185', final_paid: '#22c55e', launched: '#4ade80', handover: '#a3e635', warranty: '#facc15', care: '#2dd4bf', lost: '#52525b', contacted: '#a78bfa', call: '#f472b6', proposal: '#fbbf24', won: '#22c55e' };
const STAGE_ALIAS: Record<string, string> = { contacted: 'qualified', call: 'qualified', proposal: 'proposal_sent', won: 'accepted' };
const STAGE_LABEL: Record<string, string> = { new: 'New', qualified: 'Qualified', proposal_sent: 'Proposal sent', accepted: 'Accepted', deposit_paid: 'Deposit paid', design: 'Design', build: 'Build', verify: 'Verify', accepted_final: 'Final accepted', final_paid: 'Final paid', launched: 'Launched', handover: 'Handover', warranty: 'Warranty', care: 'Care', lost: 'Lost' };

const V: any = {
  pipeline() {
    const wonStages = ['accepted', 'deposit_paid', 'design', 'build', 'verify', 'accepted_final', 'final_paid', 'launched', 'handover', 'warranty', 'care', 'won'];
    const won = D.leads.filter((l: any) => wonStages.includes(STAGE_ALIAS[l.stage] || l.stage)).reduce((a: number, l: any) => a + (l.value || 0), 0);
    const open = D.leads.filter((l: any) => !wonStages.includes(STAGE_ALIAS[l.stage] || l.stage) && (STAGE_ALIAS[l.stage] || l.stage) !== 'lost').reduce((a: number, l: any) => a + (l.value || 0), 0);
    return head('Pipeline', 'CRM — drag cards between stages', `<div class="flex gap-6"><div><div class="num">Open value</div><div class="text-2xl font-semibold">${usd(open)}</div></div><div><div class="num">Won</div><div class="text-2xl font-semibold" style="color:var(--sig)">${usd(won)}</div></div></div>`) +
      `<div class="grid grid-flow-col auto-cols-[minmax(220px,1fr)] gap-2 overflow-x-auto pb-4">${D.stages.map((s: string) => { const ls = D.leads.filter((l: any) => (STAGE_ALIAS[l.stage] || l.stage || 'new') === s);
        return `<div class="kcol p-2" data-stage="${s}"><div class="flex justify-between num px-1 py-2"><span>${STAGE_LABEL[s] || s}</span><span>${ls.length}</span></div><div class="grid gap-2">${ls.map((l: any) => `<div class="kc" draggable="true" data-lead="${l.id}"><div class="font-medium">${esc(l.name || l.email)}</div><div class="mut text-xs truncate">${esc(l.email)}</div>${l.build_type ? `<div class="mut text-xs mt-1 truncate">${esc(l.build_type)}</div>` : ''}<div class="flex justify-between mt-2 num"><span>${esc(l.source)}</span><span>${usd(l.value)}</span></div>${l.note ? `<div class="mut text-xs mt-2 line-clamp-2">${esc(l.note)}</div>` : ''}</div>`).join('')}</div></div>`; }).join('')}</div>`;
  },
  quotes() {
    return head('Quotes', `${D.quotes.length} requests`) + `<div class="overflow-x-auto"><table class="adm"><tr><th>#</th><th>Date</th><th>Client</th><th>Package</th><th>Budget</th><th>Estimate</th><th>Brief</th><th></th></tr>${D.quotes.map((q: any) => `<tr><td class="num">${q.id}</td><td>${dt(q.created_at)}</td><td><b>${esc(q.name)}</b><br><span class="mut">${esc(q.email)}${q.company ? ' · ' + esc(q.company) : ''}</span></td><td>${esc(q.package)}</td><td>${esc(q.budget)}</td><td>${esc(q.estimate)}</td><td class="max-w-sm mut">${esc((q.description || '').slice(0, 220))}</td><td>${q.status === 'proposal' ? '<span class="num ok">Proposal sent</span>' : `<button class="sb" data-aiq="${q.id}">Create Blueprint →</button>`}</td></tr>`).join('')}</table></div>
      <details class="mt-8"><summary class="mut text-sm cursor-pointer">Legacy</summary><button class="btn btn-ghost mt-3" data-prop="">New proposal (no quote)</button></details>
      <h2 class="text-2xl font-semibold tracking-tight mt-14 mb-4">Proposals</h2><table class="adm"><tr><th>#</th><th>Client</th><th>Title</th><th>Amount</th><th>Version</th><th>Created</th></tr>${D.proposals.map((p: any) => `<tr><td class="num">${p.id}</td><td>${esc(p.email)}</td><td>${esc(p.title)}</td><td>${usd(p.amount)}</td><td class="num ${p.status === 'accepted' ? 'ok' : ''}">v${p.version || 1}${p.locked ? ' locked' : ''} · ${esc(p.status)}</td><td>${dt(p.created_at)}</td></tr>`).join('')}</table>
      ${(D.versions || []).length ? `<h2 class="text-2xl font-semibold tracking-tight mt-10 mb-4">Version history</h2><table class="adm"><tr><th>Proposal</th><th>Version</th><th>Amount</th><th>Status</th><th>When</th></tr>${D.versions.map((v: any) => `<tr><td class="num">${v.proposal_id}</td><td>v${v.version}</td><td>${usd(v.amount)}</td><td class="num">${esc(v.status)}</td><td>${dt(v.created_at)}</td></tr>`).join('')}</table>` : ''}`;
  },
  projects() {
    return head('Projects', `${D.projects.length} active`, `<button class="sb" id="upnow" type="button">Check uptime</button>`) + (D.projects.map((p: any) => { const ms = D.milestones.filter((m: any) => m.project_id === p.id), fs = D.files.filter((f: any) => f.project_id === p.id), mg = D.messages.filter((m: any) => m.project_id === p.id); const dep = (D.deployments || []).find((d: any) => d.project_id === p.id); const ty = (D.typing || []).some((t: any) => t.project_id === p.id && t.actor === 'client');
      return `<article class="card mb-6" data-pid="${p.id}"><div class="flex flex-wrap justify-between gap-4"><div><div class="num">VT-${String(p.id).padStart(4, '0')} · ${esc(p.email)}</div><h2 class="text-2xl font-semibold tracking-tight mt-1">${esc(p.name)}</h2></div>
        <div class="flex gap-2 items-center">${dep ? `<span class="status-live" data-state="${esc(dep.status || 'awaiting')}"><i></i>${esc(dep.status || 'awaiting')}</span>` : ''}<select class="pst !w-auto !py-2">${['kickoff', 'design', 'build', 'qa', 'launched', 'paused'].map((s) => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select><input class="psu !w-56 !py-2" placeholder="Staging URL" value="${esc(p.staging_url || '')}" /><button class="sb psave">Save</button></div></div>${p.warranty_expires_at ? `<p class="mut text-sm mt-2">Warranty through ${esc(String(p.warranty_expires_at).slice(0, 10))}</p>` : ''}
        <div class="mt-4 h-1.5" style="background:var(--line2)"><div class="h-full" style="width:${p.progress}%;background:var(--sig)"></div></div><div class="num mt-1">${p.progress}% complete</div>
        <div class="grid lg:grid-cols-3 gap-8 mt-6"><div><div class="num mb-2">Milestones</div>${ms.map((m: any) => `<div class="flex gap-2 items-center py-2 border-t text-sm" style="border-color:var(--line)"><label class="flex gap-2 items-center cursor-pointer flex-1 min-w-0"><input type="checkbox" class="!w-4 mst" data-mid="${m.id}" ${m.done ? 'checked' : ''}/> <span class="truncate">${esc(m.title)}</span>${m.state && m.state !== 'pending' ? `<span class="num">${esc(String(m.state).replaceAll('_', ' '))}</span>` : ''}</label><input type="date" class="mdue !w-[8.5rem] !py-1 text-xs" aria-label="Due date for ${esc(m.title)}" data-mid="${m.id}" value="${esc(m.due || '')}"/><button class="sb mdel" data-mid="${m.id}" aria-label="Delete milestone ${esc(m.title)}">${ic('Trash2', 13)}</button></div>`).join('') || '<p class="mut text-sm">No milestones</p>'}<form class="madd flex gap-2 mt-2"><input name="title" placeholder="Add milestone" class="!py-2 text-sm" required/><button class="sb">Add</button></form></div>
          <div><div class="num mb-2">Files</div>${fs.map((f: any) => `<div class="flex justify-between py-2 border-t text-sm" style="border-color:var(--line)"><a class="underline truncate" href="#" data-file="${f.id}">${esc(f.name)}</a><span class="num">${esc(f.uploaded_by)}</span></div>`).join('') || '<p class="mut text-sm">None</p>'}<form class="fup flex gap-2 mt-2"><input type="file" name="file" required class="!py-1.5 text-xs"/><button class="sb">Upload</button></form></div>
          <div><div class="num mb-2">Messages</div>${ty ? '<p class="status-live mb-2" data-state="building"><i></i>Client is typing</p>' : ''}<div class="grid gap-2 max-h-60 overflow-auto">${mg.map((m: any) => `<div class="p-2.5 text-sm" style="background:var(--bg2)"><div class="num">${esc(m.author)} · ${dt(m.created_at)}${m.read_at ? ' · Read' : ''}</div>${esc(m.body)}</div>`).join('')}</div><form class="msg flex gap-2 mt-2"><input name="body" placeholder="Reply to client…" required class="!py-2 text-sm"/><button class="sb">Send</button></form></div></div>
        <form class="invf flex flex-wrap gap-2 mt-6 pt-4 border-t" style="border-color:var(--line2)"><span class="num self-center mr-2">New invoice</span><input name="label" placeholder="Label (e.g. Final 50%)" required class="!w-60 !py-2 text-sm"/><input name="amount" type="number" min="1" placeholder="Amount USD" required class="!w-36 !py-2 text-sm"/><button class="sb">Issue invoice</button></form></article>`; }).join('') || '<div class="empty">No projects yet. They appear when a client accepts a proposal. <button class="sb ml-2" data-go="quotes">Send a proposal</button></div>');
  },
  invoices() {
    const paid = D.invoices.filter((i: any) => i.status === 'paid').reduce((a: number, i: any) => a + i.amount, 0), open = D.invoices.filter((i: any) => i.status === 'open').reduce((a: number, i: any) => a + i.amount, 0);
    return head('Invoices', D.config.stripe ? 'Stripe Checkout connected' : 'Stripe not configured — clients see a notice instead of a pay button failing silently', `<div class="flex gap-6"><div><div class="num">Outstanding</div><div class="text-2xl font-semibold">${usd(open)}</div></div><div><div class="num">Collected</div><div class="text-2xl font-semibold" style="color:var(--sig)">${usd(paid)}</div></div></div>`) +
      `<table class="adm"><tr><th>#</th><th>Client</th><th>Project</th><th>Item</th><th>Amount</th><th>Status</th><th>Paid</th><th></th></tr>${D.invoices.map((i: any) => `<tr><td class="num">INV-${String(i.id).padStart(4, '0')}</td><td>${esc(i.email)}</td><td>VT-${String(i.project_id).padStart(4, '0')}</td><td>${esc(i.label)}</td><td>${usd(i.amount)}</td><td class="num ${i.status === 'paid' ? 'ok' : i.status === 'open' ? 'no' : 'mut'}">${esc(i.status)}</td><td>${dt(i.paid_at)}</td><td>${i.status === 'open' ? `<div class="flex gap-1"><button class="sb" data-paid="${i.id}">Mark paid</button><button class="sb" data-void="${i.id}">Void</button></div>` : ''}</td></tr>`).join('') || '<tr><td colspan="8"><div class="empty !p-6">No invoices yet. Issue one from a project in Projects.</div></td></tr>'}</table>`;
  },
  ledger() {
    const rows = D.payments || [];
    return head('Payments', 'Every confirmed payment, with provider and time') + `<table class="adm"><tr><th>When</th><th>Invoice</th><th>Amount</th><th>Provider</th><th>Reference</th></tr>${rows.map((p: any) => `<tr><td>${dt(p.created_at)}</td><td class="num">INV-${String(p.invoice_id).padStart(4, '0')}</td><td>${usd(p.amount)}</td><td class="num">${esc(p.provider || '')}</td><td class="num">${esc(p.external_id || '')}</td></tr>`).join('') || '<tr><td colspan="5"><div class="empty !p-6">No payments recorded yet. A payment appears here when Stripe confirms it, or when a bank transfer is marked paid.</div></td></tr>'}</table>`;
  },
  audit() {
    const rows = D.audit || [];
    return head('Audit log', 'Approvals, payments and stage changes') + `<table class="adm"><tr><th>When</th><th>Who</th><th>Action</th><th>Subject</th><th>Detail</th></tr>${rows.map((e: any) => `<tr><td>${dt(e.created_at)}</td><td class="num">${esc(e.actor || '')}</td><td>${esc(e.action || '')}</td><td class="num">${esc(e.target || '')}</td><td class="mut">${esc(e.detail || '')}</td></tr>`).join('') || '<tr><td colspan="5"><div class="empty !p-6">No audit events yet. Accepting a proposal, approving a milestone or recording a payment writes one.</div></td></tr>'}</table>`;
  },
  bookings() {
    return head('Bookings', 'Scoping calls · 30 min') + `<table class="adm"><tr><th>When (your time)</th><th>Name</th><th>Email</th><th>Topic</th><th>Notes</th><th>Status</th><th></th></tr>${D.bookings.map((b: any) => `<tr><td><b>${esc(new Date(b.slot).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</b></td><td>${esc(b.name)}</td><td>${esc(b.email)}</td><td>${esc(b.topic)}</td><td class="mut max-w-xs">${esc(b.notes)}</td><td class="num">${esc(b.status)}</td><td class="flex gap-1"><button class="sb" data-bk="${b.id}" data-s="done">Done</button><button class="sb" data-bk="${b.id}" data-s="cancelled">Cancel</button></td></tr>`).join('')}</table>`;
  },
  chats() { return head('Chats', `${D.chats.length} AI assistant conversations`) + `<div class="grid gap-2">${D.chats.map((c: any) => `<details class="card !p-4"><summary class="cursor-pointer flex justify-between gap-4"><span><b>${dt(c.started)}</b> · ${c.n} messages</span><span class="num truncate">${esc(c.session)}</span></summary><pre class="whitespace-pre-wrap text-[13px] mt-3 mut" style="font-family:var(--mono)">${esc(c.transcript)}</pre></details>`).join('') || '<div class="empty">No chat conversations yet. Quick question chats on the site appear here.</div>'}</div>`; },
  blog() {
    return head('Blog', 'Posts publish instantly to /blog', `<button class="btn" data-post="">New post</button>`) + `<table class="adm"><tr><th>Title</th><th>Slug</th><th>Status</th><th>Updated</th><th></th></tr>${D.posts.map((p: any) => `<tr><td><b>${esc(p.title)}</b></td><td class="num">${esc(p.slug)}</td><td class="num ${p.published ? 'ok' : 'mut'}">${p.published ? 'published' : 'draft'}</td><td>${dt(p.updated_at)}</td><td class="flex gap-1"><button class="sb" data-post="${p.id}">Edit</button>${p.published ? `<a class="sb" target="_blank" href="/blog/post/?s=${esc(p.slug)}">View</a>` : ''}<button class="sb" data-del="${p.id}">Delete</button></td></tr>`).join('') || '<tr><td colspan="5"><div class="empty !p-6">No posts yet. Write your first one with New post.</div></td></tr>'}</table><p class="mut text-sm mt-4">The 3 launch articles are static Markdown in the repo; posts here are stored in D1.</p>`;
  },
  subscribers() { return head('Subscribers', `${D.subscribers.length} newsletter signups`, `<button class="btn btn-ghost" id="csv">Export CSV</button>`) + `<table class="adm"><tr><th>Email</th><th>Source</th><th>Date</th><th></th></tr>${D.subscribers.map((s: any) => `<tr><td>${esc(s.email)}</td><td class="num">${esc(s.source)}</td><td>${dt(s.created_at)}</td><td><button class="sb" data-sdel="${s.id}">Remove</button></td></tr>`).join('') || '<tr><td colspan="4"><div class="empty !p-6">No subscribers yet. Newsletter signups from the site footer land here.</div></td></tr>'}</table>`; },
  analytics() {
    const a = D.analytics, tot = a.daily.reduce((x: number, d: any) => x + d.n, 0), max = Math.max(1, ...a.daily.map((d: any) => d.n));
    const wonStages = ['accepted', 'deposit_paid', 'design', 'build', 'verify', 'accepted_final', 'final_paid', 'launched', 'handover', 'warranty', 'care'];
    const conv = D.leads.length, won = D.leads.filter((l: any) => wonStages.includes(STAGE_ALIAS[l.stage] || l.stage)).length;
    return head('Analytics', 'Last 30 days · cookieless, first-party') + `<div class="grid grid-cols-2 lg:grid-cols-5 gap-2"><div class="stat"><span class="num">Page views</span><b>${tot}</b></div><div class="stat"><span class="num">Leads</span><b>${conv}</b></div><div class="stat"><span class="num">Quotes</span><b>${D.quotes.length}</b></div><div class="stat"><span class="num">Calls booked</span><b>${D.bookings.length}</b></div><div class="stat"><span class="num">Won</span><b style="color:var(--sig)">${won}</b></div></div>
      <div class="stat mt-2"><span class="num">Daily views</span><div class="flex items-end gap-1 h-40 mt-4">${a.daily.map((d: any) => `<div class="flex-1 relative group" style="height:${(d.n / max) * 100}%;background:var(--sig);min-height:2px" title="${esc(d.day)}: ${d.n}"></div>`).join('') || '<p class="mut">No data yet</p>'}</div></div>
      <div class="grid md:grid-cols-2 gap-2 mt-2"><div class="stat"><span class="num">Top pages</span><table class="adm mt-2">${a.views.map((v: any) => `<tr><td>${esc(v.path)}</td><td class="text-right">${v.n}</td></tr>`).join('')}</table></div><div class="stat"><span class="num">Referrers</span><table class="adm mt-2">${a.refs.map((v: any) => `<tr><td>${esc(v.ref)}</td><td class="text-right">${v.n}</td></tr>`).join('') || '<tr><td class="mut">Direct only</td></tr>'}</table></div></div>`;
  },
  settings() {
    const c = D.config, row = (ok: boolean, k: string, h: string) => `<tr><td class="${ok ? 'ok' : 'no'} num">${ok ? '● connected' : '○ not set'}</td><td><b>${k}</b></td><td class="mut">${h}</td></tr>`;
    return head('Setup', 'Integrations & dev tools') + `<table class="adm">${row(c.email, 'RESEND_API_KEY', 'Transactional email (magic links, notifications). Without it, sign-in links appear below.')}${row(c.stripe, 'STRIPE_SECRET_KEY', 'Stripe Checkout for invoices (use sk_test_… first).')}${row(c.webhook, 'STRIPE_WEBHOOK_SECRET', 'Marks invoices paid. Endpoint: ' + location.origin + '/api/stripe/webhook (event checkout.session.completed).')}${row(c.r2, 'R2 binding FILES', 'File storage up to 25MB. Without it files are stored in D1 (max 1.5MB).')}${row(c.turnstile, 'TURNSTILE_SECRET', 'Optional bot protection on forms.')}</table>
      <h2 class="text-2xl font-semibold tracking-tight mt-12 mb-2">Dev-mode sign-in links</h2><p class="mut text-sm mb-4">Shown only while email isn't configured. Each link is single-use and expires in 30 minutes.</p><table class="adm" id="ml"><tr><th>Email</th><th>Created</th><th>Link</th></tr>${D.magic.map((m: any) => `<tr><td>${esc(m.email)}</td><td>${dt(m.created_at)}</td><td><a class="underline break-all" href="${esc(m.dev_link)}">${esc(m.dev_link.slice(0, 64))}…</a></td></tr>`).join('') || '<tr><td colspan="3" class="mut">None pending</td></tr>'}</table>`;
  },
};
function modal(html: string, onSubmit: (f: FormData) => Promise<void>) {
  $('mbox').innerHTML = html; $('modal').classList.remove('hidden'); const f = $('mbox').querySelector('form')!;
  $('mbox').querySelector('[data-x]')?.addEventListener('click', () => $('modal').classList.add('hidden'));
  f.onsubmit = async (e) => { e.preventDefault(); try { await onSubmit(new FormData(f)); $('modal').classList.add('hidden'); await load(); } catch (er: any) { toast(er.message); } };
}
const on = (sel: string, fn: (el: HTMLElement) => void) => document.querySelectorAll<HTMLElement>(sel).forEach((el) => el.addEventListener('click', (e) => { e.preventDefault(); fn(el); }));
const pidOf = (el: Element) => Number(el.closest<HTMLElement>('[data-pid]')!.dataset.pid);
const B: any = {
  pipeline() {
    let dragId = '';
    document.querySelectorAll<HTMLElement>('.kc').forEach((c) => { c.ondragstart = () => { dragId = c.dataset.lead!; c.classList.add('drag'); }; c.ondragend = () => c.classList.remove('drag'); });
    document.querySelectorAll<HTMLElement>('.kcol').forEach((col) => { col.ondragover = (e) => { e.preventDefault(); col.classList.add('over'); }; col.ondragleave = () => col.classList.remove('over');
      col.ondrop = async (e) => { e.preventDefault(); col.classList.remove('over'); if (!dragId) return; const l = D.leads.find((x: any) => String(x.id) === dragId); l.stage = col.dataset.stage; render(); await api('lead/' + dragId, { stage: col.dataset.stage }); toast('Moved to ' + col.dataset.stage); }; });
    on('.kc', (c) => { const l = D.leads.find((x: any) => String(x.id) === c.dataset.lead);
      modal(`<form class="grid gap-3"><div class="num">Lead #${l.id}</div><h2 class="text-2xl font-semibold">${esc(l.name || l.email)}</h2>${leadDetail(l)}<label>Stage<select name="stage">${D.stages.map((s: string) => `<option ${s === l.stage ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Deal value (USD)<input name="value" type="number" value="${l.value ?? ''}"/></label><div class="flex gap-2"><button class="btn">Save</button><button type="button" class="btn btn-ghost" data-x>Close</button></div></form>`,
        async (f) => { await api('lead/' + l.id, { stage: f.get('stage'), value: f.get('value') ? Number(f.get('value')) : null }); toast('Lead updated'); }); });
  },
  quotes() {
    on('[data-prop]', (b) => { const q = D.quotes.find((x: any) => String(x.id) === b.dataset.prop) || {}; const raw = String(q.package || ''); const pk = /mobile/i.test(raw) ? 'mobile-app' : /mvp|\bapp\b/i.test(raw) ? 'mvp' : /business/i.test(raw) ? 'business-site' : 'launch-site';
      modal(`<form class="grid gap-3"><div class="num">New proposal${q.id ? ' · from quote #' + q.id : ''}</div><div class="grid grid-cols-2 gap-3"><label>Client email *<input name="email" type="email" required value="${esc(q.email)}"/></label><label>Name<input name="name" value="${esc(q.name)}"/></label></div><label>Company<input name="company" value="${esc(q.company)}"/></label><label>Title *<input name="title" required value="${esc(q.package ? q.package + ' — ' + (q.company || q.name) : '')}"/></label><label>Scope<textarea name="scope" rows="6">${esc(q.description)}</textarea></label><label>Package<select name="package_type">${[['launch-site', 'Launch Site'], ['business-site', 'Business Website'], ['mvp', 'MVP'], ['mobile-app', 'Mobile App']].map(([v, l]) => `<option value="${v}" ${pk === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label><p class="mut text-xs">Accepting creates that package’s milestones. Warranty is 14 days for Launch Site and 30 days otherwise.</p><div class="grid grid-cols-3 gap-3"><label>Amount USD *<input name="amount" type="number" min="1" required/></label><label>Deposit %<input name="deposit_pct" type="number" value="50"/></label><label>Timeline<input name="timeline" value="${esc(q.timeline)}"/></label></div><div class="flex gap-2"><button class="btn">Send proposal</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`,
        async (f) => { const j = await api('proposal', { ...Object.fromEntries(f), quote_id: q.id || null }); toast(j.email === 'sent' ? 'Proposal emailed' : 'Proposal created — sign-in link is under Setup (email not configured)'); }); });
  },
  projects() {
    on('.psave', (b) => { const a = b.closest('[data-pid]')!; api('project/' + pidOf(b), { status: (a.querySelector('.pst') as HTMLSelectElement).value, staging_url: (a.querySelector('.psu') as HTMLInputElement).value }).then(() => { toast('Saved'); load(); }); });
    document.querySelectorAll<HTMLInputElement>('.mst').forEach((c) => c.onchange = async () => { try { const j = await api('milestone/' + c.dataset.mid, { done: c.checked }); toast(j.note || 'Milestone updated'); } catch (er: any) { toast(er.message); } load(); });
    document.getElementById('upnow')?.addEventListener('click', async () => { try { const j = await api('uptime', {}); toast(j.checks?.length ? `Checked ${j.checks.length} staging link${j.checks.length === 1 ? '' : 's'}` : 'No staging links to check'); } catch (er: any) { toast(er.message); } });
    document.querySelectorAll<HTMLInputElement>('form.msg input[name=body]').forEach((el) => { let typed = 0; el.addEventListener('input', () => { const n = Date.now(); if (n - typed < 3000) return; typed = n; const pid = el.closest<HTMLElement>('[data-pid]')?.dataset.pid; if (pid) api('typing/' + pid, {}).catch(() => {}); }); });
    const fm = (sel: string, fn: (f: HTMLFormElement, pid: number) => Promise<any>) => document.querySelectorAll<HTMLFormElement>(sel).forEach((f) => f.onsubmit = async (e) => { e.preventDefault(); try { await fn(f, pidOf(f)); toast('Done'); load(); } catch (er: any) { toast(er.message); } });
    document.querySelectorAll<HTMLInputElement>('.mdue').forEach((c) => c.onchange = async () => { try { await api(`milestone/${c.dataset.mid}/due`, { due: c.value }); toast('Due date saved'); load(); } catch (er: any) { toast(er.message); } });
    on('.mdel', async (b) => { if (!confirm('Delete this milestone?')) return; await api(`milestone/${b.dataset.mid}/delete`, {}); toast('Milestone deleted'); load(); });
    fm('.madd', (f, pid) => api('milestone', { project_id: pid, title: new FormData(f).get('title') }));
    fm('.msg', (f, pid) => api('message', { project_id: pid, body: new FormData(f).get('body') }));
    fm('.invf', (f, pid) => api('invoice', { project_id: pid, label: new FormData(f).get('label'), amount: Number(new FormData(f).get('amount')) }));
    fm('.fup', (f, pid) => api('files/' + pid, null, new FormData(f)));
    on('[data-file]', async (a) => { const r = await fetch(dapi('/api/files/' + a.dataset.file), { headers: ah() }); const u = URL.createObjectURL(await r.blob()); const x = document.createElement('a'); x.href = u; x.download = a.textContent || 'file'; x.click(); });
  },
  invoices() { on('[data-paid]', async (b) => { if (confirm('Mark this invoice as paid (bank transfer or cash)?')) { await api(`invoice/${b.dataset.paid}/paid`, {}); toast('Marked paid'); load(); } }); on('[data-void]', async (b) => { if (confirm('Void this invoice?')) { await api(`invoice/${b.dataset.void}/void`, {}); load(); } }); },
  bookings() { on('[data-bk]', async (b) => { await api('booking/' + b.dataset.bk, { status: b.dataset.s }); toast('Booking ' + b.dataset.s); load(); }); },
  blog() {
    on('[data-post]', (b) => { const p = D.posts.find((x: any) => String(x.id) === b.dataset.post) || { published: 1 };
      modal(`<form class="grid gap-3"><div class="num">${p.id ? 'Edit post' : 'New post'}</div><label>Title *<input name="title" required value="${esc(p.title)}"/></label><label>Slug<input name="slug" value="${esc(p.slug)}" placeholder="auto from title"/></label><label>Excerpt<input name="excerpt" value="${esc(p.excerpt)}"/></label><label>Body * <span class="mut text-xs">(Markdown: ## headings, - lists, **bold**, [links](url))</span><textarea name="body" rows="12" required>${esc(p.body)}</textarea></label><label class="flex gap-2 items-center"><input type="checkbox" name="published" class="!w-4" ${p.published ? 'checked' : ''}/> Published</label><div class="flex gap-2"><button class="btn">Save</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`,
        async (f) => { await api('post', { id: p.id, title: f.get('title'), slug: f.get('slug'), excerpt: f.get('excerpt'), body: f.get('body'), published: !!f.get('published') }); toast('Post saved'); }); });
    on('[data-del]', async (b) => { if (confirm('Delete this post?')) { await api(`post/${b.dataset.del}/delete`, {}); load(); } });
  },
  subscribers() { on('[data-sdel]', async (b) => { if (confirm('Remove this subscriber?')) { await api(`subscriber/${b.dataset.sdel}/delete`, {}); toast('Removed'); load(); } }); on('#csv', () => { const c = 'email,source,created_at\n' + D.subscribers.map((s: any) => [s.email, s.source, s.created_at].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([c], { type: 'text/csv' })); a.download = 'subscribers.csv'; a.click(); }); },
};

// ================= v6 views =================
const paid = () => D.invoices.filter((i: any) => i.status === 'paid'), openInv = () => D.invoices.filter((i: any) => i.status === 'open');
const sum = (a: any[], k = 'amount') => a.reduce((s, x) => s + (Number(x[k]) || 0), 0);
const within = (s: string, days: number) => s && Date.now() - new Date(s.replace(' ', 'T') + (s.length <= 19 ? 'Z' : '')).getTime() < days * 864e5;
const greet = () => { const h = +new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: Q.tz }).format(new Date()); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const SUGG = ['How many leads this week?', 'Summarise this month\'s website chats', 'Draft proposal text for the latest quote', 'Suggest follow-ups for my pipeline', 'How much revenue is collected vs outstanding?', 'What are my top traffic sources?'];
let calM = new Date(); calM.setDate(1); let mk = 'keywords', taskF = 'open', chatLog: { role: string; content: string; tools?: string[] }[] = [], seo: any = null;
function followUps() {
  const out: { t: string; why: string; ref: string }[] = [];
  D.leads.filter((l: any) => (l.stage || 'new') === 'new' && !within(l.created_at, 1)).slice(0, 4).forEach((l: any) => out.push({ t: `Reply to ${l.name || l.email}`, why: `New lead since ${dt(l.created_at)} · ${l.source || 'site'}`, ref: 'lead:' + l.id }));
  D.quotes.filter((q: any) => q.status !== 'proposal').slice(0, 3).forEach((q: any) => out.push({ t: `Send a proposal to ${q.name}`, why: `Quote #${q.id} · ${q.package || 'custom'} · ${q.budget || 'no budget'}`, ref: 'quote:' + q.id }));
  D.proposals.filter((p: any) => p.status === 'sent' && !within(p.created_at, 3)).slice(0, 3).forEach((p: any) => out.push({ t: `Chase proposal: ${p.title}`, why: `Sent ${dt(p.created_at)} to ${p.email}, not accepted yet`, ref: 'proposal:' + p.id }));
  openInv().slice(0, 3).forEach((i: any) => out.push({ t: `Follow up invoice ${usd(i.amount)}`, why: `${i.label} · ${i.email}`, ref: 'invoice:' + i.id }));
  return out.filter((f) => !X.tasks.some((t: any) => t.ref === f.ref));
}
function events() {
  const ev: { day: string; t: string; k: string; time?: string }[] = [];
  D.bookings.filter((b: any) => b.status !== 'cancelled').forEach((b: any) => ev.push({ day: b.slot.slice(0, 10), t: `Call · ${b.name}`, k: 'call', time: b.slot.slice(11, 16) }));
  X.tasks.filter((t: any) => t.due && !t.done).forEach((t: any) => ev.push({ day: t.due, t: t.title, k: 'task' }));
  X.content.filter((c: any) => c.day).forEach((c: any) => ev.push({ day: c.day, t: `${c.channel}: ${c.title}`, k: 'content' }));
  D.milestones.filter((m: any) => m.due && !m.done).forEach((m: any) => ev.push({ day: m.due.slice(0, 10), t: `Milestone · ${m.title}`, k: 'ms' }));
  return ev.sort((a, b) => (a.day + (a.time || '')).localeCompare(b.day + (b.time || '')));
}
const LIB: [string, string, string][] = [
  ['Bio', 'Profile bio', `Founder of Valetrace. I design, build and launch complete websites, mobile apps and web apps at a fixed price, tested, documented and fully yours. Optional care plans for products we build. verishipped.pages.dev`],
  ['LinkedIn', 'Launch post', `I build websites and web apps at a fixed price, agreed in a written proposal before any work starts.\n\nWhat that means for you:\n→ A proposal listing every screen and acceptance test\n→ Automated tests on the flows that make you money\n→ Code, domain and accounts in your name from day one\n\nA Launch Site starts at ${rangeText(pkg('launch-site').min, pkg('launch-site').max)}. Send a brief: https://valetrace.com/start`],
  ['LinkedIn', 'Behind the process', `How a fixed-price project actually runs:\n\n1. Project brief + written Q&A → we learn the goal\n2. Written spec + one price (no hourly surprises)\n3. 50% deposit → weekly demos on a staging link\n4. Automated tests + security & speed checks\n5. Launch, handover, and a bug-fix warranty\n\nYou see everything in a client portal: milestones, files, messages, invoices.`],
  ['X / Twitter', 'Short hook', `Fixed price. Written spec. Tested before you see it. Yours to keep.\n\nWebsites & web apps for founders → verishipped.pages.dev`],
  ['X / Twitter', 'Proof', `This site scores 100 on Lighthouse and runs 22 automated end-to-end checks before every deploy. Same standard for client work. verishipped.pages.dev`],
  ['Email', 'Welcome #1 (day 0)', `Subject: Welcome, here's how fixed-price projects work\n\nHi {first_name},\n\nThanks for subscribing. Once a month I'll send one practical note on launching and buying software, no fluff.\n\nFirst, the short version of how I work: you get a written spec and one fixed price before anything starts. Every flow that makes you money is tested automatically. And everything (code, domain, accounts) is in your name.\n\nIf you have a project in mind, the quickest next step is a 5-minute project brief: https://verishipped.pages.dev/book\n\nHameed`],
  ['Email', 'Nurture #2 (day 3)', `Subject: The 5 questions to ask before hiring a developer\n\nHi {first_name},\n\n1. Will I get a fixed price in writing?\n2. What exactly is "done"? (Ask for acceptance tests.)\n3. Who owns the code, domain and accounts?\n4. How will I see progress each week?\n5. What happens if bugs show up after launch?\n\nIf any answer is vague, that's your risk. Here's how I answer all five: https://verishipped.pages.dev/process\n\nHameed`],
  ['Chat', 'Lead reply', `Hi {name}, thanks for reaching out to Valetrace! I'd love to hear more about your project. Could you share what you'd like to build and your ideal launch date? You can also pick a free 30-min slot here: https://verishipped.pages.dev/book (Hameed)`],
  ['Outreach', 'Cold email', `Subject: Quick idea for {company}'s website\n\nHi {name},\n\nI took a quick look at {company}'s site and noticed {specific_issue}. I build fixed-price websites and web apps, with the price agreed in writing upfront and everything tested before launch.\n\nWant a written estimate? Send a 5-minute brief: https://verishipped.pages.dev/book\n\nHameed Ullah, Valetrace`],
];
function LAUNCH() {
  const c = D.config, M = Object.fromEntries(X.checklist.map((r: any) => [r.k, r])), custom = !/\.pages\.dev$|localhost/.test(location.hostname);
  const it = (g: string, k: string, t: string, how: string, auto?: boolean) => ({ g, k, t, how, auto: auto !== undefined, done: auto !== undefined ? !!auto : !!M[k]?.done });
  return [
    it('Keys & integrations', 'ai', 'Workers AI (assistant + chat)', 'Bound as AI in wrangler.toml. Already live.', true),
    it('Keys & integrations', 'resend', 'RESEND_API_KEY: transactional email', 'Create a key at resend.com, verify your domain, then: wrangler pages secret put RESEND_API_KEY', c.email),
    it('Keys & integrations', 'stripe', 'STRIPE_SECRET_KEY: card payments', 'Stripe Dashboard → Developers → API keys. Start with sk_test_…, switch to live after a test payment.', c.stripe),
    it('Keys & integrations', 'webhook', 'STRIPE_WEBHOOK_SECRET: auto-mark invoices paid', `Add endpoint ${location.origin}/api/stripe/webhook for checkout.session.completed`, c.webhook),
    it('Keys & integrations', 'r2', 'R2 bucket FILES: large file uploads', 'Optional. Enable R2, create a bucket and bind it as FILES in Pages settings.', c.r2),
    it('Keys & integrations', 'turnstile', 'TURNSTILE_SECRET: bot protection', 'Optional. Cloudflare Turnstile site + secret key.', c.turnstile),
    it('Domain & email', 'domain', 'Custom domain connected', 'Buy valetrace.com (or similar), then Pages → Custom domains.', custom),
    it('Domain & email', 'mailauth', 'SPF / DKIM / DMARC records for sending email', 'Resend shows the DNS records to add after you add the domain.'),
    it('Domain & email', 'gsc', 'Google Search Console verified + sitemap submitted', 'Submit /sitemap-index.xml after the custom domain is live.'),
    it('Domain & email', 'inbox', 'Business inbox (hello@yourdomain)', 'Cloudflare Email Routing forwards it to your Gmail for free.'),
    it('Legal', 'privacy', 'Privacy policy published', '/privacy is live. Review it with your details.', true),
    it('Legal', 'terms', 'Terms of service published', '/terms is live. Review the payment and warranty sections.', true),
    it('Legal', 'reg', 'Business registration / tax number', 'e.g. FBR NTN as a sole proprietor (Pakistan), or an LLC for US clients.'),
    it('Legal', 'contract', 'Contract & SOW template reviewed', 'Proposals act as SOW; have a lawyer review the terms once.'),
    it('Payments', 'stripeact', 'Stripe account activated (or Payoneer / Wise)', 'Stripe needs a supported entity; Payoneer/Wise work well from Pakistan.'),
    it('Payments', 'payout', 'Bank payout account added', 'Add the account that receives payouts and verify a micro-deposit.'),
    it('Payments', 'testpay', 'Test payment end-to-end', 'Create a small test invoice for yourself in Projects and pay it in test mode. The invoice is paid only when the provider confirms it.'),
    it('Brand & growth', 'gbp', 'Google Business Profile', 'Free local visibility; add services, photos and the booking link.'),
    it('Brand & growth', 'socials', 'LinkedIn page + profile updated', 'Use the Marketing → Library posts to launch.'),
    it('Brand & growth', 'cases', 'Replace sample case studies with real projects', 'Edit src/data/site.ts → cases. Real client results convert best.'),
    it('Brand & growth', 'reviews', 'First 3 client testimonials', 'Ask happy clients after launch; add them to the home page.'),
  ];
}
const V6: any = {
  overview() {
    const P = sum(paid()), O = sum(openInv()), pipe = D.leads.filter((l: any) => !['won', 'lost'].includes(l.stage)), days = last(30);
    const ld = days.map((d) => X.leadDaily.find((x: any) => x.day === d)?.n || 0);
    const vd = days.map((d) => X.analytics.daily.find((x: any) => x.day === d)?.views || 0);
    const up = D.bookings.filter((b: any) => b.status === 'confirmed' && b.slot >= new Date().toISOString().slice(0, 16));
    const visitors = X.analytics.visitors || 0, convs = X.analytics.conversions.reduce((a: number, c: any) => a + c.n, 0);
    const months = Array.from({ length: 6 }, (_, i) => { const d = new Date((Q.today || new Date().toISOString().slice(0, 10)).slice(0, 7) + '-15T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() - 5 + i); return d.toISOString().slice(0, 7); });
    const rev = months.map((m) => ({ l: new Date(m + '-15T12:00:00Z').toLocaleString('en', { month: 'short', timeZone: 'UTC' }), v: sum(D.invoices.filter((i: any) => i.status === 'paid' && (i.paid_at || i.created_at || '').startsWith(m))), v2: sum(D.invoices.filter((i: any) => i.status === 'open' && (i.created_at || '').startsWith(m))) }));
    const stages = D.stages.map((s: string) => ({ l: s, v: D.leads.filter((l: any) => (l.stage || 'new') === s).length, c: STAGE_C[s] || '#888' }));
    const f = X.analytics.funnel || {}, fs = [['Visitors', f.a || 0], ['Viewed pricing/services', f.b || 0], ['Started brief/quote', f.c || 0], ['Converted', f.d || 0]] as [string, number][];
    const feed = [...D.leads.slice(0, 5).map((l: any) => ({ i: 'UserPlus', t: `New lead <b>${esc(l.name || l.email)}</b>`, s: l.source, at: l.created_at })), ...D.quotes.slice(0, 4).map((q: any) => ({ i: 'FileText', t: `Quote request from <b>${esc(q.name)}</b>`, s: q.package, at: q.created_at })), ...D.messages.slice(-4).map((m: any) => ({ i: 'MessageSquare', t: `<b>${esc(m.author)}</b>: ${esc(m.body.slice(0, 60))}`, s: 'project', at: m.created_at })), ...paid().slice(0, 3).map((i: any) => ({ i: 'BadgeDollarSign', t: `Invoice paid <b>${usd(i.amount)}</b>`, s: i.email, at: i.paid_at }))].sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, 8);
    const today = new Date().toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: Q.tz });
    return head(`${greet()}, Hameed`, today, `<button class="btn btn-ghost btn-sm" data-go="assistant">${ic('Sparkles', 15)} Ask AI</button><button class="btn btn-ghost btn-sm" id="qtask">${ic('Plus', 15)} Task</button><button class="btn btn-sm btn-sig" data-go="quotes">${ic('FilePlus2', 15)} New proposal</button>`) +
      `<form class="aibar" id="aibar">${ic('Sparkles', 18)}<input name="q" placeholder="Ask anything about your business: “how many leads this week?”, “draft a follow-up for my newest quote”…" autocomplete="off"/><kbd>↵</kbd></form>
      <div class="kpis">${kpi('Revenue collected', usd(P), 'Wallet', `${paid().length} paid invoices`, rev.map((r) => r.v), '#22c55e')}${kpi('Outstanding', usd(O), 'Hourglass', `${openInv().length} open invoices`, undefined, '#fbbf24')}${kpi('Open pipeline', usd(sum(pipe, 'value')), 'Kanban', `${pipe.length} active deals`, stages.map((s: any) => s.v), '#a78bfa')}${kpi('Leads · 30 days', num(ld.reduce((a, b) => a + b, 0)), 'UserPlus', `${D.leads.filter((l: any) => within(l.created_at, 7)).length} this week`, ld, '#8b8b94')}${kpi('Active projects', num(D.projects.filter((p: any) => !['launched', 'paused'].includes(p.status)).length), 'FolderKanban', `${D.projects.length} total`, undefined, '#f472b6')}${kpi('Visitors · 30 days', num(visitors), 'Activity', `${convs} conversions · ${visitors ? ((convs / visitors) * 100).toFixed(1) : '0.0'}%`, vd, 'var(--sig)')}</div>
      <div class="g2">${panel('Revenue', bars(rev, '#22c55e', '#fbbf2499', 220), `<div class="lg"><i style="background:#22c55e"></i>Collected <i style="background:#fbbf24"></i>Outstanding</div>`)}${panel('Pipeline by stage', donut(stages, usd(sum(pipe, 'value')), 'open value'), `<button class="sb" data-go="pipeline">Open board</button>`)}</div>
      <div class="g2">${panel('Leads & traffic · 30 days', area([{ v: vd, c: '#ff6a2b', name: 'Page views' }, { v: ld, c: '#8b8b94', name: 'Leads' }], days.map((d) => d.slice(5))), `<div class="lg"><i style="background:#ff6a2b"></i>Views <i style="background:#8b8b94"></i>Leads</div>`)}${panel('Conversion funnel', `<div class="fun">${fs.map(([l, n], i) => `<div class="fr"><span>${l}</span><div><i style="width:${fs[0][1] ? Math.max(3, (n / fs[0][1]) * 100) : i ? 3 : 100}%"></i></div><b>${num(n)}</b></div>`).join('')}</div><p class="mut text-xs mt-3">Sessions in the last 30 days, from first-party consented analytics.</p>`)}</div>
      <div class="g3">${panel('Agenda', `<div class="ag">${events().filter((e) => e.day >= new Date().toISOString().slice(0, 10)).slice(0, 6).map((e) => `<div class="ai k-${e.k}"><div class="ad"><b>${new Date(e.day + 'T00:00').getDate()}</b><span>${new Date(e.day + 'T00:00').toLocaleString('en', { month: 'short' })}</span></div><div><div class="text-[13.5px] font-medium">${esc(e.t)}</div><div class="mut text-xs">${e.time || e.k}</div></div></div>`).join('') || '<div class="empty !p-6">Nothing scheduled</div>'}</div>`, `<button class="sb" data-go="calendar">Calendar</button>`)}
        ${panel('To-do', `<form class="qadd" id="tq"><input name="title" placeholder="Add a task and press enter" required/></form><div class="tl">${X.tasks.filter((t: any) => !t.done).slice(0, 6).map((t: any) => `<label class="ti"><input type="checkbox" data-task="${t.id}"/><span>${esc(t.title)}</span>${t.due ? `<em class="${t.due < new Date().toISOString().slice(0, 10) ? 'od' : ''}">${t.due.slice(5)}</em>` : ''}</label>`).join('') || '<p class="mut text-sm py-3">All clear ✓</p>'}</div>${followUps().length ? `<div class="mut text-xs mt-3">${followUps().length} suggested follow-ups in <a href="#tasks" data-go="tasks" class="underline">Tasks</a></div>` : ''}`, `<span class="nb">${X.tasks.filter((t: any) => !t.done).length}</span>`)}
        ${panel('Activity', `<div class="feed">${feed.map((a) => `<div class="fi"><span class="fic">${ic(a.i, 14)}</span><div><div class="text-[13px]">${a.t}</div><div class="mut text-[11.5px]">${esc(a.s || '')} · ${dt(a.at)}</div></div></div>`).join('') || '<div class="empty !p-6">No activity yet</div>'}</div>`)}</div>`;
  },
  assistant() {
    return head('AI assistant', 'Answers from your live data · read-only', `<span class="tag">${ic('ShieldCheck', 13)} Read-only queries</span><span class="tag">${ic('Cpu', 13)} Workers AI · Llama 3.3 70B</span>`) +
      `<div class="asst"><div class="msgs" id="msgs">${chatLog.length ? chatLog.map((m) => bubble(m)).join('') : `<div class="hello"><div class="orb">${ic('Sparkles', 26)}</div><h2>What do you want to know?</h2><p class="mut">I look up your leads, quotes, pipeline, invoices, bookings, chats, projects, traffic and tasks, then answer or draft. I can't change anything.</p><div class="sg">${SUGG.map((s) => `<button class="chip" data-ask="${esc(s)}">${esc(s)}</button>`).join('')}</div></div>`}</div>
      <form id="af" class="aiform"><textarea name="q" rows="1" placeholder="Ask about your business or ask for a draft…" required></textarea><button class="btn btn-sig" aria-label="Send">${ic('ArrowUp', 18)}</button></form></div>`;
  },
  calendar() {
    const y = calM.getFullYear(), m = calM.getMonth(), first = new Date(y, m, 1).getDay(), dim = new Date(y, m + 1, 0).getDate(), ev = events(), today = new Date().toISOString().slice(0, 10);
    const cells = Array.from({ length: Math.ceil((first + dim) / 7) * 7 }, (_, i) => { const d = i - first + 1; if (d < 1 || d > dim) return '<div class="cd x"></div>'; const k = `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`, es = ev.filter((e) => e.day === k);
      return `<div class="cd ${k === today ? 'td' : ''}"><span class="cn">${d}</span>${es.slice(0, 3).map((e) => `<div class="ce k-${e.k}" title="${esc(e.t)}">${e.time ? `<b>${e.time}</b> ` : ''}${esc(e.t)}</div>`).join('')}${es.length > 3 ? `<div class="mut text-[11px]">+${es.length - 3} more</div>` : ''}</div>`; }).join('');
    return head(calM.toLocaleString('en', { month: 'long', year: 'numeric' }), 'Calendar · calls, tasks, content and milestones', `<button class="sb" id="cprev">${ic('ChevronLeft', 14)}</button><button class="sb" id="ctoday">Today</button><button class="sb" id="cnext">${ic('ChevronRight', 14)}</button>`) +
      `<div class="lg mb-3"><i class="k-call"></i>Calls <i class="k-task"></i>Tasks <i class="k-content"></i>Content <i class="k-ms"></i>Milestones</div><div class="cal"><div class="cw">${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => `<span>${d}</span>`).join('')}</div><div class="cg">${cells}</div></div>`;
  },
  tasks() {
    const ts = X.tasks.filter((t: any) => taskF === 'all' || (taskF === 'done' ? t.done : !t.done)), fu = followUps();
    return head('Tasks', `${X.tasks.filter((t: any) => !t.done).length} open · ${X.tasks.filter((t: any) => t.done).length} done`, ['open', 'done', 'all'].map((f) => `<button class="sb ${f === taskF ? 'on' : ''}" data-tf="${f}">${f}</button>`).join('')) +
      `<div class="g2 !grid-cols-1 lg:!grid-cols-[1.4fr_1fr]">${panel('To-dos', `<form id="taf" class="tadd"><input name="title" placeholder="What needs doing?" required/><input name="due" type="date"/><select name="priority"><option>normal</option><option>high</option><option>low</option></select><button class="btn btn-sm">${ic('Plus', 15)} Add</button></form>
        <div class="tl big">${ts.map((t: any) => `<div class="ti ${t.done ? 'dn' : ''}"><input type="checkbox" data-task="${t.id}" ${t.done ? 'checked' : ''}/><span>${esc(t.title)}</span><i class="pr pr-${t.priority}">${t.priority}</i>${t.due ? `<em class="${!t.done && t.due < new Date().toISOString().slice(0, 10) ? 'od' : ''}">${t.due}</em>` : '<em></em>'}<button class="ib" data-tdel="${t.id}" aria-label="Delete">${ic('Trash2', 14)}</button></div>`).join('') || '<div class="empty">No tasks here</div>'}</div>`)}
        ${panel(`${ic('Wand2', 16)} Suggested follow-ups`, `<p class="mut text-[13px] mb-3">Generated from your pipeline, quotes, proposals and invoices.</p>${fu.map((f) => `<div class="fu"><div><div class="font-medium text-[13.5px]">${esc(f.t)}</div><div class="mut text-xs">${esc(f.why)}</div></div><div class="flex gap-1"><button class="sb" data-fu="${esc(f.t)}" data-ref="${esc(f.ref)}">${ic('Plus', 13)} Task</button><button class="sb" data-askgo="Draft a short follow-up message for: ${esc(f.t)} (${esc(f.why)})">${ic('Sparkles', 13)} Draft</button></div></div>`).join('') || '<div class="empty !p-6">You are on top of everything ✓</div>'}`)}</div>`;
  },
  analytics() {
    const A = X.analytics, days = last(30), vv = days.map((d) => A.daily.find((x: any) => x.day === d)?.views || 0), vs = days.map((d) => A.daily.find((x: any) => x.day === d)?.visitors || 0), cv = days.map((d) => A.daily.find((x: any) => x.day === d)?.conv || 0);
    const tv = vv.reduce((a, b) => a + b, 0), tc = cv.reduce((a, b) => a + b, 0), f = A.funnel || {};
    return head('Analytics', 'First-party, cookieless, consented · last 30 days', `<span class="tag">${ic('Lock', 13)} No third-party trackers</span>`) +
      `<div class="kpis !grid-cols-2 lg:!grid-cols-4">${kpi('Page views', num(tv), 'Eye', 'last 30 days', vv)}${kpi('Visitors', num(A.visitors), 'Users', 'unique sessions', vs, '#8b8b94')}${kpi('Conversions', num(tc), 'Target', A.conversions.map((c: any) => `${c.kind.slice(5)} ${c.n}`).join(' · ') || 'quote, booking, lead, subscribe', cv, '#22c55e')}${kpi('Conversion rate', (A.visitors ? (tc / A.visitors) * 100 : 0).toFixed(1) + '%', 'Percent', 'conversions ÷ visitors', undefined, '#a78bfa')}</div>
      ${panel('Traffic', area([{ v: vv, c: '#ff6a2b', name: 'Views' }, { v: vs, c: '#8b8b94', name: 'Visitors' }, { v: cv, c: '#22c55e', name: 'Conversions' }], days.map((d) => d.slice(5)), 240), `<div class="lg"><i style="background:#ff6a2b"></i>Views <i style="background:#8b8b94"></i>Visitors <i style="background:#22c55e"></i>Conversions</div>`)}
      <div class="g3">${panel('Sources', `<div class="hb">${A.sources.map((s: any) => `<div><span>${esc(s.src)}</span><i style="width:${(s.n / Math.max(1, A.sources[0]?.n)) * 100}%"></i><b>${s.n}</b></div>`).join('') || '<p class="mut text-sm">Direct only so far</p>'}</div>`)}${panel('Top pages', `<div class="hb">${D.analytics.views.slice(0, 8).map((s: any) => `<div><span>${esc(s.path)}</span><i style="width:${(s.n / Math.max(1, D.analytics.views[0]?.n)) * 100}%;background:#8b8b94"></i><b>${s.n}</b></div>`).join('') || '<p class="mut text-sm">No data yet</p>'}</div>`)}${panel('Funnel', `<div class="fun">${[['Visitors', f.a], ['Pricing / services', f.b], ['Quote / book / contact', f.c], ['Converted', f.d]].map(([l, n]: any, i, arr: any) => `<div class="fr"><span>${l}</span><div><i style="width:${arr[0][1] ? Math.max(3, ((n || 0) / arr[0][1]) * 100) : i ? 3 : 100}%"></i></div><b>${n || 0}</b></div>`).join('')}</div>`)}</div>
      ${panel('UTM campaigns', `<div class="overflow-x-auto"><table class="adm"><tr><th>Campaign</th><th>Source / medium</th><th>Views</th><th>Visitors</th><th>Conversions</th><th>CVR</th></tr>${A.campaigns.map((c: any) => `<tr><td><b>${esc(c.c)}</b></td><td class="mut">${esc(c.s)} / ${esc(c.m)}</td><td>${c.views}</td><td>${c.visitors}</td><td>${c.conv}</td><td>${c.visitors ? ((c.conv / c.visitors) * 100).toFixed(1) : 0}%</td></tr>`).join('') || '<tr><td colspan="6" class="mut">No campaign traffic yet. Build tagged links in Marketing → Campaigns.</td></tr>'}</table></div>`, `<button class="sb" data-go="marketing" data-mk="campaigns">${ic('Link', 13)} UTM builder</button>`)}`;
  },
  seo() {
    if (!seo) return head('SEO audit', 'Crawls every page in your sitemap') + `<div class="pn"><div class="skel h-6 w-1/3"></div><div class="skel h-40 mt-4"></div><p class="mut text-sm mt-3">${ic('LoaderCircle', 14, 'spin')} Auditing pages…</p></div>`;
    const idx = seo.pages.filter((p: any) => !p.noindex), iss = idx.flatMap((p: any) => p.issues), top: Record<string, number> = {}; iss.forEach((i: string) => { const k = i.replace(/\(.*\)/, '').trim(); top[k] = (top[k] || 0) + 1; });
    const col = (s: number) => s >= 90 ? '#22c55e' : s >= 70 ? '#fbbf24' : '#f87171';
    return head('SEO audit', `Checked ${dt(seo.checked_at)} · ${seo.pages.length} pages`, `<button class="btn btn-sm btn-ghost" id="seorun">${ic('RefreshCw', 14)} Re-run audit</button>`) +
      `<div class="kpis !grid-cols-2 lg:!grid-cols-4"><div class="kpi flex items-center gap-4">${ring(seo.avg, 76, col(seo.avg), String(seo.avg))}<div><div class="kh !mb-1">Average score</div><div class="mut text-xs">${idx.length} indexable pages</div></div></div>${kpi('Sitemap', seo.sitemap.found ? `${seo.sitemap.urls} URLs` : 'Missing', 'Map', seo.sitemap.found ? '/sitemap-index.xml found' : 'add @astrojs/sitemap', undefined, seo.sitemap.found ? '#22c55e' : '#f87171')}${kpi('robots.txt', seo.robots.found ? 'Found' : 'Missing', 'Bot', seo.robots.sitemap_ref ? 'references sitemap ✓' : 'no sitemap line', undefined, seo.robots.found ? '#22c55e' : '#f87171')}${kpi('Issues', String(iss.length), 'TriangleAlert', `${idx.filter((p: any) => !p.issues.length).length} pages perfect`, undefined, iss.length ? '#fbbf24' : '#22c55e')}</div>
      ${Object.keys(top).length ? panel('Most common issues', `<div class="flex flex-wrap gap-2">${Object.entries(top).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span class="tag">${esc(k)} <b>×${n}</b></span>`).join('')}</div>`) : ''}
      ${panel('Pages', `<div class="overflow-x-auto"><table class="adm seo"><tr><th>Score</th><th>Page</th><th>Title</th><th>Desc</th><th>H1/H2</th><th>Schema</th><th>Links</th><th>Words</th><th>Checks</th></tr>${seo.pages.map((p: any) => `<tr><td><span class="sc" style="--c:${col(p.score)}">${p.noindex ? '—' : p.score}</span></td><td><a href="${esc(p.path)}" target="_blank" class="underline">${esc(p.path)}</a>${p.noindex ? ' <span class="tag">noindex</span>' : ''}<div class="mut text-xs max-w-[260px] truncate">${esc(p.title)}</div></td><td class="${p.title_len > 65 || p.title_len < 20 ? 'no' : 'ok'}">${p.title_len}</td><td class="${p.desc_len > 160 || p.desc_len < 70 ? 'no' : 'ok'}">${p.desc_len}</td><td class="${p.h1 === 1 ? 'ok' : 'no'}">${p.h1}/${p.h2}</td><td>${(p.schema || []).map((s: string) => `<span class="tag !text-[10px]">${esc(s)}</span>`).join(' ')}</td><td>${p.internal_links}</td><td>${p.words}</td><td class="text-xs">${p.issues.length ? p.issues.map((i: string) => `<div class="no">• ${esc(i)}</div>`).join('') : '<span class="ok">✓ All checks pass</span>'}</td></tr>`).join('')}</table></div>`)}`;
  },
  marketing() {
    const tabs = [['keywords', 'Keywords', 'KeyRound'], ['content', 'Content calendar', 'CalendarRange'], ['campaigns', 'Campaigns & UTM', 'Link'], ['library', 'Library', 'Library'], ['ai', 'AI content helper', 'Sparkles']];
    const sub = tabs.map(([k, l, i]) => `<button class="seg ${mk === k ? 'on' : ''}" data-mk="${k}">${ic(i, 14)} ${l}</button>`).join('');
    let body = '';
    if (mk === 'keywords') body = panel('Keyword tracker', `<form id="kwf" class="tadd !grid-cols-2 md:!grid-cols-[2fr_2fr_.8fr_.8fr_.8fr_auto]"><input name="keyword" placeholder="Keyword, e.g. fixed price web developer" required/><input name="url" placeholder="Target URL, e.g. /pricing"/><input name="position" type="number" min="1" placeholder="Pos."/><input name="target" type="number" min="1" placeholder="Target" value="10"/><input name="volume" type="number" min="0" placeholder="Volume"/><button class="btn btn-sm">${ic('Plus', 15)} Track</button></form>
      <div class="overflow-x-auto"><table class="adm"><tr><th>Keyword</th><th>URL</th><th>Position</th><th>Target</th><th>Volume</th><th>Status</th><th></th></tr>${X.keywords.map((k: any) => { const st = !k.position ? ['Not ranking', 'mut'] : k.position <= k.target ? ['On target', 'ok'] : k.position <= k.target * 2 ? ['Close', 'wr'] : ['Far', 'no']; return `<tr data-kw="${k.id}"><td><b>${esc(k.keyword)}</b></td><td class="mut">${esc(k.url)}</td><td><input class="kpos !w-20 !py-1.5" type="number" value="${k.position ?? ''}"/></td><td>${k.target}</td><td>${k.volume ?? '—'}</td><td><span class="pill-st ${st[1]}">${st[0]}</span></td><td class="whitespace-nowrap"><button class="sb ksave">Save</button> <button class="ib" data-kdel="${k.id}">${ic('Trash2', 14)}</button></td></tr>`; }).join('') || '<tr><td colspan="7" class="mut">No keywords yet. Add your targets above and update positions weekly from Search Console.</td></tr>'}</table></div>`);
    if (mk === 'content') { const st = ['idea', 'drafting', 'scheduled', 'published']; body = panel('Content calendar', `<form id="ctf" class="tadd !grid-cols-2 md:!grid-cols-[2.4fr_1fr_1fr_1fr_auto]"><input name="title" placeholder="Post / email / video title" required/><select name="channel"><option>blog</option><option>linkedin</option><option>x</option><option>email</option><option>youtube</option><option>whatsapp</option></select><input name="day" type="date"/><select name="status">${st.map((s) => `<option>${s}</option>`).join('')}</select><button class="btn btn-sm">${ic('Plus', 15)} Add</button></form>
      <div class="kb4">${st.map((s) => `<div class="kcl"><div class="kch"><span>${s}</span><b>${X.content.filter((c: any) => c.status === s).length}</b></div>${X.content.filter((c: any) => c.status === s).map((c: any) => `<div class="ccard" data-ct="${c.id}"><span class="tag">${esc(c.channel)}</span><div class="font-medium text-[13.5px] mt-2">${esc(c.title)}</div><div class="flex justify-between items-center mt-2"><span class="mut text-xs">${c.day || 'no date'}</span><select class="cst !w-auto !py-1 !px-2 !text-xs">${st.map((x) => `<option ${x === c.status ? 'selected' : ''}>${x}</option>`).join('')}</select></div><button class="ib cdel" data-cdel="${c.id}" aria-label="Delete">${ic('X', 13)}</button></div>`).join('')}</div>`).join('')}</div>`); }
    if (mk === 'campaigns') body = `<div class="g2 !grid-cols-1 lg:!grid-cols-[1fr_1.3fr]">${panel('UTM builder', `<form id="cpf" class="grid gap-3"><label>Campaign name<input name="name" placeholder="LinkedIn launch, Oct" required/></label><label>Landing page<input name="url" value="/" placeholder="/pricing"/></label><div class="grid grid-cols-2 gap-3"><label>Source<input name="source" list="srcs" placeholder="linkedin" required/></label><label>Medium<input name="medium" list="meds" placeholder="social" required/></label></div><div class="grid grid-cols-2 gap-3"><label>Campaign<input name="campaign" placeholder="launch-oct" required/></label><label>Content (optional)<input name="content" placeholder="post-1"/></label></div><datalist id="srcs"><option>linkedin</option><option>x</option><option>facebook</option><option>instagram</option><option>whatsapp</option><option>newsletter</option><option>google</option></datalist><datalist id="meds"><option>social</option><option>email</option><option>cpc</option><option>referral</option><option>message</option></datalist><div class="utm" id="utmp">${esc(location.origin)}/?utm_source=…</div><button class="btn btn-sig">${ic('Link', 15)} Save & copy link</button></form>`)}
      ${panel('Your campaigns', `<div class="grid gap-2">${X.campaigns.map((c: any) => { const st = X.analytics.campaigns.filter((x: any) => x.c === c.campaign && x.s === c.source); const v = sum(st, 'views'), cv = sum(st, 'conv'); return `<div class="cpr"><div class="min-w-0"><div class="font-medium">${esc(c.name)}</div><div class="mut text-xs truncate" style="font-family:var(--mono)">${esc(c.url)}</div></div><div class="flex gap-4 items-center text-center"><div><b>${v}</b><div class="mut text-[11px]">views</div></div><div><b>${cv}</b><div class="mut text-[11px]">conv.</div></div>${copyBtn(c.url)}<button class="ib" data-cpdel="${c.id}">${ic('Trash2', 14)}</button></div></div>`; }).join('') || '<div class="empty">No campaigns yet. Every link you build is tracked in Analytics.</div>'}</div>`)}</div>`;
    if (mk === 'library') body = `<div class="lib">${LIB.map(([ch, t, txt]) => `<article class="pn !mb-0"><header><h3><span class="tag">${esc(ch)}</span> ${esc(t)}</h3>${copyBtn(txt)}</header><pre>${esc(txt)}</pre></article>`).join('')}</div>`;
    if (mk === 'ai') body = `<div class="g2 !grid-cols-1 lg:!grid-cols-[1fr_1.4fr]">${panel(`${ic('Sparkles', 16)} AI content helper`, `<form id="aicf" class="grid gap-3"><label>What to write<select name="kind"><option value="outline">Blog outline + SEO meta</option><option value="post">Full blog post</option><option value="email">Newsletter / nurture email</option><option value="social">LinkedIn + X posts</option><option value="meta">SEO titles & descriptions</option></select></label><label>Topic<input name="topic" required placeholder="How much does an MVP cost in 2026?"/></label><label>Primary keyword (optional)<input name="keyword" list="kwl" placeholder="mvp development cost"/></label><datalist id="kwl">${X.keywords.map((k: any) => `<option>${esc(k.keyword)}</option>`).join('')}</datalist><button class="btn btn-sig">${ic('Wand2', 15)} Generate</button></form><p class="mut text-xs mt-3">Runs on Workers AI. Review before publishing; it never invents clients or stats on purpose, but check.</p>`)}
      ${panel('Output', `<div id="aico" class="aio"><div class="empty">Your draft appears here.</div></div>`, `<div class="flex gap-1" id="aicb" hidden>${copyBtn('', 'Copy')}<button class="sb" id="aisave">${ic('CalendarPlus', 13)} Add to calendar</button><button class="sb" id="aiblog">${ic('PenLine', 13)} Save as blog draft</button></div>`)}</div>`;
    return head('Marketing', 'Keywords, content, campaigns, assets and AI', `<span class="tag">${ic('Users', 13)} ${D.subscribers.length} subscribers</span><button class="sb" data-go="subscribers">Subscribers →</button>`) + `<div class="segs">${sub}</div>` + body;
  },
  launch() {
    const L = LAUNCH(), done = L.filter((i) => i.done).length, groups = [...new Set(L.map((i) => i.g))];
    return head('Setup checklist', 'Business setup items, not leads. Auto-detected items update from your live config.', '') +
      `<div class="pn launch-h"><div class="flex items-center gap-6 flex-wrap">${ring((done / L.length) * 100, 104, 'var(--sig)')}<div><h2 class="text-2xl font-semibold tracking-tight">${done} of ${L.length} done</h2><p class="mut mt-1 max-w-xl">Auto-detected items update themselves from your live config. Tick the rest as you complete them.</p><div class="flex flex-wrap gap-2 mt-3">${groups.map((g) => { const gi = L.filter((i) => i.g === g); return `<span class="tag">${esc(g)} <b>${gi.filter((i) => i.done).length}/${gi.length}</b></span>`; }).join('')}</div></div></div></div>
      <div class="g2">${groups.map((g) => panel(g, L.filter((i) => i.g === g).map((i) => `<div class="li ${i.done ? 'dn' : ''}"><button class="lc" ${i.auto ? 'disabled' : `data-ck="${i.k}" data-v="${i.done ? 0 : 1}"`} aria-label="Toggle">${i.done ? ic('Check', 14, '', 3) : ''}</button><div class="min-w-0"><div class="font-medium text-[14px]">${esc(i.t)}</div><div class="mut text-xs mt-0.5">${esc(i.how)}</div></div><span class="pill-st ${i.done ? 'ok' : 'wr'}">${i.done ? (i.auto ? 'Detected' : 'Done') : 'To do'}</span></div>`).join(''))).join('')}</div>`;
  },
};
function bubble(m: { role: string; content: string; tools?: string[] }) { return m.role === 'user' ? `<div class="bu"><div>${esc(m.content)}</div></div>` : `<div class="ba"><span class="av">${ic('Sparkles', 14)}</span><div class="bb">${m.tools?.length ? `<div class="tools">${ic('Database', 12)} Looked up: ${m.tools.map((t) => `<span>${t}</span>`).join('')}</div>` : ''}<div class="mdx">${md(m.content)}</div>${m.content.length > 40 ? `<div class="mt-2">${copyBtn(m.content)}</div>` : ''}</div></div>`; }
async function ask(q: string) {
  if (tab !== 'assistant') go('assistant');
  chatLog.push({ role: 'user', content: q }); const ms = $('msgs'); ms.innerHTML = chatLog.map(bubble).join('') + `<div class="ba" id="think"><span class="av">${ic('Sparkles', 14)}</span><div class="bb"><span class="dots"><i></i><i></i><i></i></span> Looking through your data…</div></div>`; ms.scrollTop = ms.scrollHeight;
  try { const j = await api('ai', { q, history: chatLog.slice(0, -1).slice(-6) }); chatLog.push({ role: 'assistant', content: j.answer, tools: j.tools }); } catch (e: any) { chatLog.push({ role: 'assistant', content: 'Sorry, ' + e.message }); }
  if (tab === 'assistant') { ms.innerHTML = chatLog.map(bubble).join(''); ms.scrollTop = ms.scrollHeight; bindCopy(); }
}
function bindCopy() { document.querySelectorAll<HTMLElement>('[data-copy]').forEach((b) => b.onclick = async (e) => { e.preventDefault(); await navigator.clipboard.writeText(b.dataset.copy || '').catch(() => {}); const o = b.innerHTML; b.innerHTML = ic('Check', 13) + ' Copied'; setTimeout(() => (b.innerHTML = o), 1400); }); }
const sub = (id: string, fn: (f: HTMLFormElement) => Promise<any>) => { const f = document.getElementById(id) as HTMLFormElement | null; if (f) f.onsubmit = async (e) => { e.preventDefault(); const b = f.querySelector('button'); b?.setAttribute('aria-busy', 'true'); try { await fn(f); } catch (er: any) { toast(er.message); } b?.removeAttribute('aria-busy'); }; };
const fd = (f: HTMLFormElement) => Object.fromEntries(new FormData(f)) as any;
async function reload6() { X = await api('v6'); render(); }
const B6: any = {
  overview() {
    sub('aibar', async (f) => { const q = fd(f).q; if (q) ask(q); });
    sub('tq', async (f) => { await api('task', fd(f)); toast('Task added'); reload6(); });
    $('qtask').onclick = () => modal(`<form class="grid gap-3"><div class="num">New task</div><label>Title<input name="title" required/></label><div class="grid grid-cols-2 gap-3"><label>Due<input name="due" type="date"/></label><label>Priority<select name="priority"><option>normal</option><option>high</option><option>low</option></select></label></div><div class="flex gap-2"><button class="btn">Add task</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`, async (f) => { await api('task', Object.fromEntries(f)); toast('Task added'); });
    B6.tasks();
  },
  assistant() {
    const f = document.getElementById('af') as HTMLFormElement, ta = f.querySelector('textarea')!;
    ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); f.requestSubmit(); } });
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; });
    f.onsubmit = (e) => { e.preventDefault(); const q = ta.value.trim(); if (q) { ta.value = ''; ask(q); } };
    document.querySelectorAll<HTMLElement>('#msgs [data-ask]').forEach((b) => b.onclick = () => ask(b.dataset.ask!)); bindCopy(); ta.focus();
  },
  calendar() { $('cprev').onclick = () => { calM.setMonth(calM.getMonth() - 1); render(); }; $('cnext').onclick = () => { calM.setMonth(calM.getMonth() + 1); render(); }; $('ctoday').onclick = () => { calM = new Date(); calM.setDate(1); render(); }; },
  tasks() {
    document.querySelectorAll<HTMLInputElement>('[data-task]').forEach((c) => c.onchange = async () => { await api(`task/${c.dataset.task}`, { done: c.checked }); toast(c.checked ? 'Done ✓' : 'Reopened'); reload6(); });
    document.querySelectorAll<HTMLElement>('[data-tdel]').forEach((b) => b.onclick = async () => { await api(`task/${b.dataset.tdel}/delete`, {}); reload6(); });
    document.querySelectorAll<HTMLElement>('[data-tf]').forEach((b) => b.onclick = () => { taskF = b.dataset.tf!; render(); });
    document.querySelectorAll<HTMLElement>('[data-fu]').forEach((b) => b.onclick = async () => { await api('task', { title: b.dataset.fu, ref: b.dataset.ref, priority: 'high', due: new Date(Date.now() + 864e5).toISOString().slice(0, 10) }); toast('Follow-up added'); reload6(); });
    document.querySelectorAll<HTMLElement>('[data-askgo]').forEach((b) => b.onclick = () => ask(b.dataset.askgo!));
    sub('taf', async (f) => { await api('task', fd(f)); toast('Task added'); reload6(); });
  },
  analytics() {},
  seo() { if (!seo) api('seo').then((j) => { seo = j; if (tab === 'seo') render(); }).catch((e) => toast(e.message)); const r = document.getElementById('seorun'); if (r) r.onclick = () => { seo = null; render(); }; },
  marketing() {
    document.querySelectorAll<HTMLElement>('[data-mk]').forEach((b) => { if (!b.dataset.go) b.onclick = () => { mk = b.dataset.mk!; render(); }; });
    sub('kwf', async (f) => { await api('keyword', fd(f)); toast('Keyword tracked'); reload6(); });
    document.querySelectorAll<HTMLElement>('.ksave').forEach((b) => b.onclick = async () => { const r = b.closest<HTMLElement>('[data-kw]')!, k = X.keywords.find((x: any) => String(x.id) === r.dataset.kw); await api('keyword', { ...k, position: (r.querySelector('.kpos') as HTMLInputElement).value }); toast('Position saved'); reload6(); });
    document.querySelectorAll<HTMLElement>('[data-kdel]').forEach((b) => b.onclick = async () => { await api(`keyword/${b.dataset.kdel}/delete`, {}); reload6(); });
    sub('ctf', async (f) => { await api('content', fd(f)); toast('Added to calendar'); reload6(); });
    document.querySelectorAll<HTMLSelectElement>('.cst').forEach((s) => s.onchange = async () => { const c = X.content.find((x: any) => String(x.id) === s.closest<HTMLElement>('[data-ct]')!.dataset.ct); await api('content', { ...c, status: s.value }); reload6(); });
    document.querySelectorAll<HTMLElement>('[data-cdel]').forEach((b) => b.onclick = async () => { await api(`content/${b.dataset.cdel}/delete`, {}); reload6(); });
    const cpf = document.getElementById('cpf') as HTMLFormElement | null;
    if (cpf) { const prev = () => { const d = fd(cpf), s = (v: string) => (v || '').trim().toLowerCase().replace(/[^a-z0-9._-]+/g, '-'); let u: URL; try { u = new URL(d.url || '/', location.origin); } catch { return; } if (d.source) u.searchParams.set('utm_source', s(d.source)); if (d.medium) u.searchParams.set('utm_medium', s(d.medium)); if (d.campaign) u.searchParams.set('utm_campaign', s(d.campaign)); if (d.content) u.searchParams.set('utm_content', s(d.content)); $('utmp').textContent = u.toString(); }; cpf.oninput = prev; prev();
      sub('cpf', async (f) => { const j = await api('campaign', fd(f)); await navigator.clipboard.writeText(j.url).catch(() => {}); toast('Link saved & copied'); reload6(); }); }
    document.querySelectorAll<HTMLElement>('[data-cpdel]').forEach((b) => b.onclick = async () => { await api(`campaign/${b.dataset.cpdel}/delete`, {}); reload6(); });
    let out = '', topic = '';
    sub('aicf', async (f) => { const d = fd(f); topic = d.topic; $('aico').innerHTML = `<div class="mut">${ic('LoaderCircle', 14, 'spin')} Writing…</div>`; const j = await api('ai-content', d); out = j.text; $('aico').innerHTML = `<div class="mdx">${md(out)}</div>`; const cb = $('aicb'); cb.hidden = false; (cb.querySelector('[data-copy]') as HTMLElement).dataset.copy = out; bindCopy(); });
    const sv = document.getElementById('aisave'); if (sv) sv.onclick = async () => { await api('content', { title: topic, channel: 'blog', status: 'drafting', notes: out.slice(0, 1000) }); toast('Added to content calendar'); X = await api('v6'); };
    const bl = document.getElementById('aiblog'); if (bl) bl.onclick = async () => { await api('post', { title: topic, body: out, excerpt: '', published: false }); toast('Saved as an unpublished blog draft'); D = await api('all'); };
    bindCopy();
  },
  launch() { document.querySelectorAll<HTMLElement>('[data-ck]').forEach((b) => b.onclick = async () => { await api('checklist', { k: b.dataset.ck, done: b.dataset.v === '1' }); toast(b.dataset.v === '1' ? 'Marked done ✓' : 'Marked to do'); reload6(); }); },
};
Object.assign(V, V6); for (const k of Object.keys(B6)) { const old = (B as any)[k]; (B as any)[k] = () => { old && old !== B6[k] && k !== 'analytics' ? old() : 0; B6[k](); }; }

// ---------- v7: careers + editable team / clients / testimonials ----------
const AST = ['new', 'reviewing', 'interview', 'rejected', 'hired'];
let scK = 'client';
async function reload7() { Y = await api('v7'); render(); }
const V7: any = {
  careers() { const A = Y.applications; return head('Careers', `${A.length} applications · ${A.filter((x: any) => x.status === 'new').length} new`, `<a class="btn btn-ghost" href="/careers" target="_blank">View careers page</a> <button class="btn btn-ghost" id="acsv">Export CSV</button>`) +
    (A.length ? `<table class="adm"><tr><th>Applicant</th><th>Area</th><th>Location</th><th>Yrs</th><th>Note</th><th>Status</th><th>Date</th><th></th></tr>${A.map((x: any) => `<tr data-app="${x.id}"><td><b>${esc(x.name)}</b><div class="mut text-xs"><a href="mailto:${esc(x.email)}">${esc(x.email)}</a>${x.url ? ` · <a href="${esc(x.url)}" target="_blank" rel="noopener">link</a>` : ''}</div></td><td>${esc(x.role)}</td><td>${esc(x.location)}</td><td>${esc(x.years)}</td><td class="text-xs" style="max-width:320px">${esc(x.note)}</td><td><select class="ast">${AST.map((s2) => `<option${s2 === x.status ? ' selected' : ''}>${s2}</option>`).join('')}</select></td><td>${dt(x.created_at)}</td><td><button class="btn btn-ghost btn-sm" data-adel="${x.id}">${ic('Trash2', 14)}</button></td></tr>`).join('')}</table>` : panel('No applications yet', '<p class="mut text-sm">Open applications from /careers appear here.</p>')); },
  sitecontent() { const C = Y.content.filter((x: any) => x.kind === scK), L: any = { client: 'Client names', testimonial: 'Text testimonials' };
    return head('Clients & quotes', 'Client names and text-only quotes (no photos) shown on the public site. Only published entries appear; empty slots stay as labelled placeholders.', `<button class="btn" id="scadd">${ic('Plus', 15)} Add ${scK === 'team' ? 'team member' : scK}</button>`) +
    `<div class="flex gap-2 mb-4">${Object.keys(L).map((k) => `<button class="btn ${k === scK ? '' : 'btn-ghost'} btn-sm" data-sck="${k}">${L[k]} (${Y.content.filter((x: any) => x.kind === k).length})</button>`).join('')}</div>` +
    (C.length ? `<table class="adm"><tr><th>Name</th><th>${scK === 'testimonial' ? 'Company / role' : scK === 'team' ? 'Role' : 'Note'}</th><th>${scK === 'client' ? 'Logo URL' : 'Text'}</th><th>Order</th><th>Status</th><th></th></tr>${C.map((x: any) => `<tr><td><b>${esc(x.name)}</b></td><td>${esc(x.role)}</td><td class="text-xs" style="max-width:340px">${esc(scK === 'client' ? x.image : x.body)}</td><td>${esc(x.sort)}</td><td>${x.published ? '<span class="pill-st ok">Published</span>' : '<span class="pill-st mut">Draft</span>'}</td><td class="whitespace-nowrap"><button class="btn btn-ghost btn-sm" data-sced="${x.id}">Edit</button> <button class="btn btn-ghost btn-sm" data-scdel="${x.id}">${ic('Trash2', 14)}</button></td></tr>`).join('')}</table>` : panel('Nothing here yet', `<p class="mut text-sm">Add a real ${scK === 'team' ? 'team member' : scK}. Until then the site shows clearly marked placeholder slots.</p>`)); },
};
const scForm = (x: any = {}) => `<form class="grid gap-3"><h3 class="font-semibold text-lg">${x.id ? 'Edit' : 'Add'} ${esc(x.kind || scK)}</h3><input type="hidden" name="kind" value="${esc(x.kind || scK)}">
  <label>Name<input name="name" required value="${esc(x.name)}"></label><label>${(x.kind || scK) === 'testimonial' ? 'Company / role' : 'Role'}<input name="role" value="${esc(x.role)}"></label>
  <label>${(x.kind || scK) === 'testimonial' ? 'Quote (approved by the client)' : 'Short bio / note'}<textarea name="body" rows="3">${esc(x.body)}</textarea></label>
  <label>Image or logo URL (https:// or /img/…)<input name="image" value="${esc(x.image)}"></label><label>Link URL<input name="url" value="${esc(x.url)}"></label>
  <div class="grid grid-cols-2 gap-3"><label>Order<input name="sort" type="number" value="${esc(x.sort ?? 0)}"></label><label class="flex gap-2 items-center mt-6"><input type="checkbox" name="published" ${x.published ? 'checked' : ''} style="width:auto"> Published</label></div>
  <div class="flex gap-2 justify-end"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button class="btn">Save</button></div></form>`;
const B7: any = {
  careers() {
    document.querySelectorAll<HTMLSelectElement>('.ast').forEach((s2) => s2.onchange = async () => { await api(`application/${s2.closest<HTMLElement>('[data-app]')!.dataset.app}`, { status: s2.value }); toast('Status updated'); reload7(); });
    document.querySelectorAll<HTMLElement>('[data-adel]').forEach((b) => b.onclick = async () => { if (!confirm('Delete this application?')) return; await api(`application/${b.dataset.adel}/delete`, {}); reload7(); });
    on('#acsv', () => { const c = 'name,email,role,location,years,url,status,created_at,note\n' + Y.applications.map((x: any) => [x.name, x.email, x.role, x.location, x.years, x.url, x.status, x.created_at, x.note].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([c], { type: 'text/csv' })); a.download = 'applications.csv'; a.click(); });
  },
  sitecontent() {
    document.querySelectorAll<HTMLElement>('[data-sck]').forEach((b) => b.onclick = () => { scK = b.dataset.sck!; render(); });
    const save = (id = 0) => async (f: FormData) => { const d: any = Object.fromEntries(f); d.published = f.get('published') === 'on'; await api(`site${id ? '/' + id : ''}`, d); toast('Saved'); Y = await api('v7'); };
    on('#scadd', () => modal(scForm(), save()));
    document.querySelectorAll<HTMLElement>('[data-sced]').forEach((b) => b.onclick = () => { const x = Y.content.find((c: any) => String(c.id) === b.dataset.sced); modal(scForm(x), save(x.id)); });
    document.querySelectorAll<HTMLElement>('[data-scdel]').forEach((b) => b.onclick = async () => { if (!confirm('Delete this entry?')) return; await api(`site/${b.dataset.scdel}/delete`, {}); reload7(); });
  },
};
Object.assign(V, V7); Object.assign(B, B7);
// ===== v8: delivery, threads, attachments, availability, reviews, audit leads =====
async function reload8() { Z = await api('v8'); D = await api('all'); render(); }
async function dl(url: string, name: string) { const r = await fetch(dapi(url), { headers: ah() }); if (!r.ok) return toast('Download failed'); const a = document.createElement('a'); a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click(); }
const kb = (n: number) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const ctxL: any = { quote: 'Project brief', lead: 'Contact form', chat: 'AI chat', booking: 'Booking', pending: 'Unlinked' };
const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const V8: any = {
  delivery() {
    const P = D.projects; if (!P.length) return head('Delivery & threads', 'Deliverables, approvals and client conversations') + '<div class="empty">No projects yet. Projects appear when a client accepts a proposal.</div>';
    return head('Delivery & threads', `${Z.deliverables.filter((d: any) => d.status === 'pending').length} awaiting client approval · ${Z.deliverables.filter((d: any) => d.status === 'changes').length} with change requests`) + P.map((p: any) => {
      const dv = Z.deliverables.filter((d: any) => d.project_id === p.id), ms = D.messages.filter((m: any) => m.project_id === p.id), top = ms.filter((m: any) => !m.parent_id), rv = Z.reviews.find((r: any) => r.project_id === p.id);
      const msg = (m: any, r = false) => `<div class="p-3 rounded-lg text-sm ${r ? 'ml-6' : ''}" style="background:${(m.author === 'Valetrace' || m.author === 'VeriShipped') ? '#ff4f0012' : 'var(--bg2)'}"><div class="mut text-xs mb-1">${esc(m.author)} · ${dt(m.created_at)}</div><div class="whitespace-pre-wrap">${esc(m.body)}</div>${m.file_id ? `<button class="btn btn-ghost btn-sm mt-2" data-dlf="${m.file_id}">${ic('Paperclip', 13)} attachment</button>` : ''}${r ? '' : `<button class="mut text-xs mt-1 underline" data-arep="${m.id}">Reply</button>`}</div>`;
      return `<section class="pn mb-4" data-pid="${p.id}"><header><h3>VT-${String(p.id).padStart(4, '0')} · ${esc(p.name)} <span class="mut text-sm">${esc(p.email)}</span></h3><div class="flex gap-2">${rv ? `<span class="tag">review ${esc(rv.status)}</span>` : `<button class="btn btn-ghost btn-sm" data-rreq="${p.id}">${ic('Star', 14)} Request review</button>`}<button class="btn btn-sm" data-adddv="${p.id}">${ic('Plus', 14)} Deliverable</button></div></header>
        <div class="g2"><div><div class="num mb-2">Deliverables</div>${dv.map((d: any) => `<div class="p-3 rounded-lg border mb-2 text-sm" style="border-color:var(--line)"><div class="flex justify-between gap-2"><b>${esc(d.title)}</b><span class="tag ${d.status === 'approved' ? 'ok' : d.status === 'changes' ? 'no' : ''}">${esc(d.status)}</span></div>${d.note ? `<div class="mut">${esc(d.note)}</div>` : ''}${d.url ? `<a class="underline" href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.url)}</a>` : ''}${d.file_id ? ` <button class="underline" data-dlf="${d.file_id}">file</button>` : ''}${d.comment ? `<div class="mt-1">“${esc(d.comment)}”</div>` : ''}</div>`).join('') || '<p class="mut text-sm">None yet.</p>'}</div>
        <div><div class="num mb-2">Thread</div><div class="grid gap-2 max-h-80 overflow-auto">${top.map((m: any) => msg(m) + ms.filter((k: any) => k.parent_id === m.id).map((k: any) => msg(k, true)).join('')).join('') || '<p class="mut text-sm">No messages.</p>'}</div>
          <form class="athr grid gap-2 mt-3"><input type="hidden" name="project_id" value="${p.id}"><input type="hidden" name="parent_id"><div class="arepto mut text-xs hidden"></div><textarea name="body" rows="2" placeholder="Reply to the client…"></textarea><div class="flex gap-2 items-center"><input type="file" name="file" class="text-xs"><button class="btn btn-sm ml-auto">Send</button></div></form></div></div></section>`; }).join('');
  },
  attachments() {
    const A = Z.attachments, F = D.files;
    return head('Files & attachments', `${A.length} from public forms & chat · ${F.length} in project rooms · stored in D1 (1.5 MB per file; enable R2 for larger files)`) +
      panel('From briefs, contact form, bookings & chat', A.length ? `<table class="adm"><tr><th>File</th><th>Size</th><th>Source</th><th>Linked to</th><th>Date</th><th></th></tr>${A.map((a: any) => `<tr><td><b>${esc(a.name)}</b><div class="mut text-xs">${esc(a.type)}</div></td><td>${kb(a.size)}</td><td>${esc(ctxL[a.ctx] || a.ctx)}</td><td class="text-xs">${a.ctx === 'quote' ? `<a data-go="quotes" href="#quotes">Quote #${esc(a.ref)}</a>` : esc(a.ref || '—')}</td><td class="num">${dt(a.created_at)}</td><td class="text-right whitespace-nowrap"><button class="btn btn-ghost btn-sm" data-dla="${a.id}" data-n="${esc(a.name)}">Download</button> <button class="btn btn-ghost btn-sm" data-dela="${a.id}">${ic('Trash2', 14)}</button></td></tr>`).join('')}</table>` : '<div class="empty">No attachments yet.</div>') +
      panel('Project files (both ways)', F.length ? `<table class="adm"><tr><th>File</th><th>Project</th><th>From</th><th>Size</th><th>Date</th><th></th></tr>${F.map((f: any) => `<tr><td><b>${esc(f.name)}</b></td><td>VT-${String(f.project_id).padStart(4, '0')}</td><td>${String(f.uploaded_by).startsWith('studio') ? 'Us' : 'Client'}</td><td>${kb(f.size)}</td><td class="num">${dt(f.created_at)}</td><td class="text-right"><button class="btn btn-ghost btn-sm" data-dlf="${f.id}" data-n="${esc(f.name)}">Download</button></td></tr>`).join('')}</table>` : '<div class="empty">No project files yet.</div>', '', 'mt-4');
  },
  availability() {
    const a = Z.avail;
    return head('Availability', 'Bookable call slots on /book and in the AI chat come from these rules') + `<div class="g2">${panel('Weekly hours', `<form id="avf" class="grid gap-4">
      <div class="flex flex-wrap gap-2">${WD.map((d, i) => `<label class="tag cursor-pointer"><input type="checkbox" name="days" value="${i}" ${a.days.includes(i) ? 'checked' : ''} style="width:auto"> ${d}</label>`).join('')}</div>
      <div class="grid grid-cols-2 gap-3"><label>Start<input type="time" name="start" value="${esc(a.start)}"></label><label>End<input type="time" name="end" value="${esc(a.end)}"></label></div>
      <div class="grid grid-cols-3 gap-3"><label>Slot length<select name="step">${[15, 30, 45, 60].map((n) => `<option ${a.step === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label><label>Days ahead<input type="number" name="horizon" min="3" max="42" value="${a.horizon}"></label><label>Time zone<input name="tz" value="${esc(a.tz)}"></label></div>
      <label>Blocked dates (YYYY-MM-DD, comma or new line)<textarea name="blocked" rows="3">${esc(a.blocked.join('\n'))}</textarea></label><button class="btn justify-self-start">Save availability</button></form>`)}
      ${panel('Next open slots (preview)', `<ul class="grid gap-1 text-sm">${Z.preview.map((s: string) => `<li class="num">${new Date(s).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short' })}</li>`).join('') || '<li class="mut">No slots — check the rules.</li>'}</ul><p class="mut text-xs mt-3">Booked slots are hidden automatically. Shown in your browser's time zone.</p>`)}</div>`;
  },
  reviews() {
    const R = Z.reviews;
    return head('Reviews', 'Request feedback after delivery. Approved reviews with client consent publish as testimonials.') + (R.length ? `<table class="adm"><tr><th>Client</th><th>Project</th><th>Rating</th><th>Review</th><th>Consent</th><th>Status</th><th></th></tr>${R.map((r: any) => `<tr><td><b>${esc(r.name || r.email)}</b><div class="mut text-xs">${esc(r.role || r.email)}</div></td><td>${esc(r.project)}</td><td>${r.rating ? '★'.repeat(r.rating) : '—'}</td><td class="text-sm" style="max-width:360px">${esc(r.body || '')}</td><td>${r.consent ? 'Yes' : 'No'}</td><td><span class="tag">${esc(r.status)}</span></td><td class="text-right whitespace-nowrap">${r.status === 'submitted' ? `${r.consent ? `<button class="btn btn-sm" data-rva="${r.id}">Publish</button>` : ''} <button class="btn btn-ghost btn-sm" data-rvr="${r.id}">Archive</button>` : ''}</td></tr>`).join('')}</table>` : '<div class="empty">No reviews yet. Use “Request review” on a delivered project.</div>');
  },
};
const B8: any = {
  delivery() {
    on('[data-adddv]', (b) => modal(`<form class="grid gap-3"><h3 class="font-semibold text-lg">New deliverable for approval</h3><input type="hidden" name="project_id" value="${b.dataset.adddv}"><label>Title<input name="title" required placeholder="Homepage design v2"></label><label>Note<textarea name="note" rows="2"></textarea></label><label>Preview URL (https://)<input name="url"></label><label>File (optional, 1.5 MB)<input type="file" name="file"></label><div class="flex gap-2 justify-end"><button type="button" class="btn btn-ghost" data-x>Cancel</button><button class="btn">Send for approval</button></div></form>`, async (f) => { await api('deliverable', null, f); toast('Sent to client for approval'); Z = await api('v8'); }));
    on('[data-rreq]', async (b) => { if (!confirm('Ask this client for a review?')) return; try { await api('review-request', { project_id: b.dataset.rreq }); toast('Review requested'); reload8(); } catch (e: any) { toast(e.message); } });
    on('[data-arep]', (b) => { const f = b.closest('[data-pid]')!.querySelector<HTMLFormElement>('form.athr')!; (f.elements.namedItem('parent_id') as HTMLInputElement).value = b.dataset.arep!; const t = f.querySelector('.arepto')!; t.classList.remove('hidden'); t.textContent = 'Replying in thread'; f.querySelector('textarea')!.focus(); });
    document.querySelectorAll<HTMLFormElement>('form.athr').forEach((f) => (f.onsubmit = async (e) => { e.preventDefault(); try { await api('thread', null, new FormData(f)); toast('Sent'); reload8(); } catch (er: any) { toast(er.message); } }));
    B8.attachments();
  },
  attachments() {
    on('[data-dla]', (b) => dl('/api/admin/att/' + b.dataset.dla, b.dataset.n || 'attachment'));
    on('[data-dlf]', (b) => dl('/api/files/' + b.dataset.dlf, b.dataset.n || 'file'));
    on('[data-dela]', async (b) => { if (!confirm('Delete this attachment permanently?')) return; await api(`att/${b.dataset.dela}/delete`, {}); reload8(); });
  },
  availability() {
    const f = document.getElementById('avf') as HTMLFormElement | null; if (!f) return;
    f.onsubmit = async (e) => { e.preventDefault(); const d = new FormData(f); try { await api('avail', { days: d.getAll('days'), start: d.get('start'), end: d.get('end'), step: d.get('step'), horizon: d.get('horizon'), tz: d.get('tz'), blocked: d.get('blocked') }); toast('Availability saved'); reload8(); } catch (er: any) { toast(er.message); } };
  },
  reviews() {
    on('[data-rva]', async (b) => { try { await api('review/' + b.dataset.rva, { action: 'approve' }); toast('Published as a testimonial'); reload8(); } catch (e: any) { toast(e.message); } });
    on('[data-rvr]', async (b) => { await api('review/' + b.dataset.rvr, { action: 'reject' }); reload8(); });
  },
};
Object.assign(V, V8); Object.assign(B, B8);

// global: data-go links, notifications panel, mobile sidebar, ⌘K → assistant
document.addEventListener('click', (e) => { const g = (e.target as HTMLElement).closest<HTMLElement>('[data-go]'); if (g) { e.preventDefault(); if (g.dataset.mk) mk = g.dataset.mk; go(g.dataset.go!); } });
$('bell').onclick = (e) => { e.stopPropagation(); const p = $('notes'); p.innerHTML = `<header>Notifications <span class="mut">${X.notifications.length}</span></header>` + (X.notifications.map((n: any) => `<a href="${n.href}" data-go="${n.href.slice(1)}" class="ni"><span class="nic k-${n.kind}">${ic({ lead: 'UserPlus', booking: 'CalendarCheck', task: 'AlarmClock', invoice: 'Receipt', message: 'MessageSquare' }[n.kind as string] || 'Bell', 14)}</span><div><div class="text-[13px] font-medium">${esc(n.title)}</div><div class="mut text-[11.5px] truncate">${esc(n.detail)}</div></div></a>`).join('') || '<p class="mut text-sm p-4">You are all caught up ✓</p>'); p.classList.toggle('hidden'); };
document.addEventListener('click', (e) => { if (!(e.target as HTMLElement).closest('#notes,#bell')) $('notes').classList.add('hidden'); });
$('mside').onclick = () => $('side').classList.toggle('open');
addEventListener('keydown', (e) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && D) { e.preventDefault(); go('assistant'); } });

$('lgf').addEventListener('submit', async (e) => { e.preventDefault(); $('er').textContent = ''; const em = ($('aem') as HTMLInputElement).value.trim(), p = ($('pw') as HTMLInputElement).value, otp = ($('otp') as HTMLInputElement).value.trim();
  const btn = ($('lgf') as HTMLFormElement).querySelector<HTMLButtonElement>('button.btn-sig')!; btn.disabled = true;
  try { const r = await fetch('/api/admin-auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: em, password: p, otp }) }); const j = await r.json().catch(() => ({}));
    if (j.need2fa) { $('otpw').classList.remove('hidden'); ($('otp') as HTMLInputElement).required = true; ($('otp') as HTMLInputElement).focus(); if (otp) $('er').textContent = j.error; else $('er').textContent = ''; return; }
    if (!r.ok) { $('er').textContent = j.error || 'Sign-in failed'; return; }
    sessionStorage.setItem('admem', em); sessionStorage.setItem('adm', p); if (j.session) sessionStorage.setItem('admsess', j.session); else sessionStorage.removeItem('admsess'); load();
  } finally { btn.disabled = false; } });
$('rf').onclick = () => load().then(() => toast('Refreshed')); $('lo').onclick = async () => { if (DEMO()) await fetch('/api/demo/end', { method: 'POST' }).catch(() => {}); sessionStorage.removeItem('adm'); sessionStorage.removeItem('admsess'); sessionStorage.removeItem('admdemo'); location.reload(); };
$('admdemo').addEventListener('click', async () => { const r = await fetch('/api/demo/start?role=admin', { method: 'POST' }); if (!r.ok) { $('er').textContent = 'Demo is unavailable right now.'; return; } sessionStorage.removeItem('adm'); sessionStorage.setItem('admdemo', '1'); load(); });
$('modal').addEventListener('click', (e) => { if (e.target === $('modal')) $('modal').classList.add('hidden'); });
if (new URLSearchParams(location.search).get('demo') && !DEMO() && !pw()) $('admdemo').click(); else if (pw() || DEMO()) load();

// ================= v15: clients, leads list, briefs & proposals, care plans, zero state, action card, time zone, 2FA =================
import QRCode from 'qrcode';
import { carePlans } from '../data/site';
const CARE_PLANS: [string, number, string][] = carePlans.map((c) => [c.name, c.min, c.desc]);
// searchable, filterable table: rows carry data-q (search text) and data-st (status)
const tbl = (id: string, cols: string[], rows: string[], emptyMsg: string, filter?: { label: string; opts: string[] }) =>
  `<div class="tb15"><div class="tb15-bar"><label class="tb15-s">${ic('Search', 14)}<input type="search" data-search="${id}" placeholder="Search…" aria-label="Search ${esc(cols[0])}"/></label>${filter ? `<select data-filter="${id}" aria-label="${esc(filter.label)}" class="!w-auto !py-1.5"><option value="">All ${esc(filter.label.toLowerCase())}</option>${filter.opts.map((o) => `<option>${esc(o)}</option>`).join('')}</select>` : ''}<span class="num ml-auto" data-count="${id}">${rows.length} total</span></div>
  <div class="overflow-x-auto"><table class="adm" id="${id}"><thead><tr>${cols.map((c) => `<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>${rows.length ? `<div class="empty !p-6 hidden" data-none="${id}">No matches. Try a different search.</div>` : `<div class="empty !p-6">${emptyMsg}</div>`}</div>`;
function bindTables() {
  document.querySelectorAll<HTMLElement>('.tb15').forEach((w) => { const s = w.querySelector<HTMLInputElement>('[data-search]'), f = w.querySelector<HTMLSelectElement>('[data-filter]'); if (!s) return; const id = s.dataset.search!;
    const run = () => { const q = s.value.trim().toLowerCase(), st = f?.value || ''; let n = 0; w.querySelectorAll<HTMLElement>(`#${id} tbody tr`).forEach((r) => { const ok = (!q || (r.dataset.q || r.textContent || '').toLowerCase().includes(q)) && (!st || r.dataset.st === st); r.hidden = !ok; if (ok) n++; });
      const c = w.querySelector(`[data-count="${id}"]`); if (c) c.textContent = q || st ? `${n} shown` : `${n} total`; w.querySelector(`[data-none="${id}"]`)?.classList.toggle('hidden', n > 0); };
    s.oninput = run; if (f) f.onchange = run; });
}
const stp = (s: string) => `<span class="pill-st ${['accepted', 'paid', 'won', 'active', 'proposal', 'approved', 'launched'].includes(s) ? 'ok' : ['new', 'sent', 'open', 'changes'].includes(s) ? 'wr' : ''}">${esc(s)}</span>`;
function actions() {
  const briefs = D.quotes.filter((q: any) => (q.status || 'new') === 'new'), leads = D.leads.filter((l: any) => (l.stage || 'new') === 'new'), chg = (Z.deliverables || []).filter((d: any) => d.status === 'changes');
  const waiting = D.projects.filter((p: any) => { const ms = D.messages.filter((m: any) => m.project_id === p.id); return ms.length && !['Valetrace', 'VeriShipped'].includes(ms[ms.length - 1].author); });
  return [['FileText', 'Briefs awaiting a proposal', briefs.length, 'quotes'], ['UserPlus', 'New leads to contact', leads.length, 'leads'], ['MessageSquare', 'Client messages to answer', waiting.length, 'projects'], ['PackageX', 'Change requests', chg.length, 'delivery'], ['Receipt', 'Open invoices', openInv().length, 'invoices']] as [string, string, number, string][];
}
const actionCard = () => { const A = actions(), tot = A.reduce((a, x) => a + x[2], 0);
  return `<section class="act15" aria-labelledby="act15h"><div class="act15-h"><div><h2 id="act15h">Needs your action</h2><p class="mut text-[13px]">${tot ? `${tot} item${tot > 1 ? 's' : ''} waiting on you` : 'Nothing waiting on you. Inbox zero.'}</p></div><span class="act15-n" aria-hidden="true">${tot}</span></div>
  <div class="act15-g">${A.map(([i, l, n, t]) => `<button class="act15-i ${n ? 'on' : ''}" data-go="${t}"><span class="fic">${ic(i, 15)}</span><b>${n}</b><span>${l}</span></button>`).join('')}</div></section>`; };
const isZero = () => !D.leads.length && !D.quotes.length && !D.users.length && !D.projects.length && !D.invoices.length && !D.proposals.length;
function onboarding() {
  const custom = !/\.pages\.dev$|localhost/.test(location.hostname);
  const it: [boolean, string, string, string, string][] = [
    [D.users.length > 0, 'Add your first client', 'Create a client record so you can send them a proposal.', 'Add client', 'data-addclient'],
    [D.proposals.length > 0, 'Send your first quote', 'Turn a brief into a fixed-price proposal the client accepts online.', 'New proposal', 'data-go="quotes" data-newprop'],
    [!!Q.careSaved, 'Set care plan availability', 'Choose how many care plans you take on after launch.', 'Set availability', 'data-go="care"'],
    [!!D.config.email, 'Connect Resend', 'Send sign-in links, proposals and invoices by email.', 'How to connect', 'data-go="settings"'],
    [custom, 'Connect a custom domain', 'Move from verishipped.pages.dev to your own domain.', 'How to connect', 'data-go="settings"']];
  const done = it.filter((x) => x[0]).length;
  return `<section class="pn ob15"><header><h3>Get set up</h3><span class="num">${done} of ${it.length} done</span></header><div class="bar15" role="progressbar" aria-label="Setup progress" aria-valuenow="${done}" aria-valuemin="0" aria-valuemax="${it.length}"><div style="width:${(done / it.length) * 100}%"></div></div>
  <ol class="ob15-l">${it.map(([d, t, h, cta, attr], k) => `<li class="${d ? 'dn' : ''}"><span class="ob15-c">${d ? ic('Check', 14, '', 3) : k + 1}</span><div class="min-w-0 flex-1"><b>${t}</b><p class="mut text-[13px]">${h}</p></div>${d ? '<span class="pill-st ok">Done</span>' : `<button class="sb" ${attr}>${cta}</button>`}</li>`).join('')}</ol></section>`;
}
const V15: any = {
  clients() {
    const rows = Q.clients.map((c: any) => `<tr data-q="${esc([c.name, c.email, c.company].join(' '))}" data-st="${c.projects ? 'active' : c.proposals ? 'proposal' : 'new'}"><td><b>${esc(c.name || '—')}</b><div class="mut text-xs">${esc(c.email)}</div></td><td>${esc(c.company || '—')}</td><td class="num">${c.proposals}</td><td class="num">${c.projects}</td><td>${usd(c.paid)}</td><td>${dt(c.created_at)}</td><td><div class="flex gap-1"><button class="sb" data-propfor="${esc(c.email)}">Proposal</button>${!c.projects && !c.proposals ? `<button class="sb" data-cdel="${c.id}" aria-label="Delete client ${esc(c.email)}">${ic('Trash2', 13)}</button>` : ''}</div></td></tr>`);
    return head('Clients', `${Q.clients.length} client accounts · they sign in to the portal with their email`, `<button class="btn btn-sm btn-sig" data-addclient>${ic('UserPlus', 15)} Add client</button>`) + tbl('ctbl', ['Client', 'Company', 'Proposals', 'Projects', 'Paid', 'Added', ''], rows, 'No clients yet. Add one, or they are created automatically when you send a proposal.', { label: 'Statuses', opts: ['new', 'proposal', 'active'] });
  },
  leads() {
    const rows = D.leads.map((l: any) => `<tr data-q="${esc([l.name, l.email, l.source, l.note, l.build_type, l.message, l.phone].join(' '))}" data-st="${esc(l.stage || 'new')}"><td><b>${esc(l.name || '—')}</b><div class="mut text-xs">${esc(l.email || '')}</div></td><td class="num">${esc(l.source || '')}</td><td>${stp(l.stage || 'new')}</td><td>${l.value ? usd(l.value) : '—'}</td><td class="mut max-w-xs truncate">${esc((l.build_type || l.note || '').slice(0, 120))}</td><td>${dt(l.created_at)}</td><td><button class="sb" data-ledit="${l.id}">Open</button></td></tr>`);
    return head('Leads', `${D.leads.length} leads from the site, chat and manual entry`, `<button class="btn btn-ghost btn-sm" data-go="pipeline">${ic('Kanban', 15)} Board</button><button class="btn btn-sm btn-sig" id="addlead">${ic('Plus', 15)} Add lead</button>`) + tbl('ltbl', ['Lead', 'Source', 'Stage', 'Value', 'Note', 'Created', ''], rows, 'No leads yet. Leads arrive from Quick question chats and briefs, or add one manually.', { label: 'Stages', opts: D.stages });
  },
  quotes() {
    const br = D.quotes.map((q: any) => { const st = q.status || 'new'; return `<tr data-q="${esc([q.name, q.email, q.company, q.package, q.description].join(' '))}" data-st="${esc(st)}"><td class="num">#${q.id}</td><td>${dt(q.created_at)}</td><td><b>${esc(q.name)}</b><div class="mut text-xs">${esc(q.email)}${q.company ? ' · ' + esc(q.company) : ''}</div></td><td>${esc(q.package || '—')}</td><td>${esc(q.estimate || q.budget || '—')}</td><td class="mut max-w-sm"><div class="line-clamp-2">${esc((q.description || '').slice(0, 220))}</div></td><td>${stp(st)}</td><td><div class="flex gap-1">${st === 'new' ? `<button class="sb" data-prop="${q.id}">Create proposal</button><button class="sb" data-qarch="${q.id}">Archive</button>` : ''}</div></td></tr>`; });
    const pr = D.proposals.map((p: any) => `<tr data-q="${esc([p.email, p.title].join(' '))}" data-st="${esc(p.status)}"><td class="num">#${p.id}</td><td>${esc(p.email)}</td><td><b>${esc(p.title)}</b></td><td>${usd(p.amount)}</td><td>${stp(p.status)}</td><td>${dt(p.created_at)}</td><td>${p.status === 'sent' ? `<button class="sb" data-pwd="${p.id}">Withdraw</button>` : ''}</td></tr>`);
    return head('Briefs & proposals', `${D.quotes.filter((q: any) => (q.status || 'new') === 'new').length} briefs awaiting a proposal · ${D.proposals.filter((p: any) => p.status === 'sent').length} proposals awaiting the client`, `<button class="btn btn-sm btn-sig" data-prop="">${ic('FilePlus2', 15)} New proposal</button>`) +
      `<h2 class="text-xl font-semibold tracking-tight mb-3">Briefs</h2>` + tbl('btbl', ['#', 'Received', 'Client', 'Package', 'Estimate', 'Brief', 'Status', ''], br, 'No briefs yet. They arrive from the Start a project form.', { label: 'Statuses', opts: ['new', 'proposal', 'archived'] }) +
      `<h2 class="text-xl font-semibold tracking-tight mt-12 mb-3">Proposals</h2>` + tbl('ptbl', ['#', 'Client', 'Title', 'Amount', 'Status', 'Created', ''], pr, 'No proposals yet. Create one from a brief, or with New proposal.', { label: 'Statuses', opts: ['sent', 'accepted', 'declined', 'withdrawn'] });
  },
  care() {
    const cs = Q.careSettings, act = Q.care.filter((c: any) => c.status === 'active'), mrr = sum(act, 'price');
    const rows = Q.care.map((c: any) => `<tr data-q="${esc([c.client, c.email, c.project, c.plan].join(' '))}" data-st="${esc(c.status)}"><td><b>${esc(c.client || c.email)}</b><div class="mut text-xs">${esc(c.project || '')}</div></td><td>${esc(c.plan)}</td><td>${usd(c.price)}/mo</td><td>${stp(c.status)}</td><td>${dt(c.created_at)}</td><td><select class="cst !w-auto !py-1 text-xs" data-care="${c.id}" aria-label="Status">${['active', 'paused', 'cancelled'].map((s) => `<option ${s === c.status ? 'selected' : ''}>${s}</option>`).join('')}</select></td></tr>`);
    return head('Care plans', 'Monthly hosting, updates and support after launch', `<div class="flex gap-6 mr-2"><div><div class="num">Active</div><div class="text-2xl font-semibold">${act.length}<span class="mut text-base">/${cs.slots}</span></div></div><div><div class="num">MRR</div><div class="text-2xl font-semibold" style="color:var(--sig)">${usd(mrr)}</div></div></div><button class="btn btn-sm btn-sig" id="addcare" ${D.projects.length ? '' : 'disabled title="Needs a project first"'}>${ic('Plus', 15)} Add care plan</button>`) +
      `<form id="cset" class="pn"><header><h3>Availability</h3><span class="pill-st ${cs.open && act.length < cs.slots ? 'ok' : 'wr'}">${cs.open ? (act.length < cs.slots ? `${cs.slots - act.length} slot${cs.slots - act.length === 1 ? '' : 's'} open` : 'Full') : 'Closed'}</span></header><div class="grid sm:grid-cols-[auto_8rem_1fr_auto] gap-3 items-end"><label class="flex gap-2 items-center !mb-0"><input type="checkbox" name="open" class="!w-4" ${cs.open ? 'checked' : ''}/> Accepting new care plans</label><label class="!mb-0">Slots<input name="slots" type="number" min="0" max="50" value="${cs.slots}"/></label><label class="!mb-0">Note shown to you<input name="note" maxlength="300" value="${esc(cs.note || '')}" placeholder="e.g. Next opening in March"/></label><button class="btn btn-sm">Save</button></div></form>
      <div class="grid md:grid-cols-3 gap-3 my-6">${CARE_PLANS.map(([n, p, d]) => `<div class="pn !mb-0"><div class="num">${n}</div><div class="text-2xl font-semibold mt-1"><span class="mut text-sm">from </span>${usd(p)}<span class="mut text-sm">/mo</span></div><p class="mut text-[13px] mt-1">${d}</p><div class="num mt-2">${Q.care.filter((c: any) => c.plan === n && c.status === 'active').length} active</div></div>`).join('')}</div>` +
      tbl('cptbl', ['Client', 'Plan', 'Price', 'Status', 'Since', 'Change'], rows, D.projects.length ? 'No care plans yet. Offer one when a project launches.' : 'No care plans yet. They can be added once a project exists.', { label: 'Statuses', opts: ['active', 'paused', 'cancelled'] });
  },
};
const oldOverview = V.overview, oldSettings = V.settings, oldBOverview = B.overview, oldQuotesB = B.quotes;
V15.overview = () => {
  if (!isZero()) { const h = oldOverview(); const i = h.indexOf('<form class="aibar"'); return i < 0 ? h : h.slice(0, i) + actionCard() + h.slice(i); }
  const today = new Date().toLocaleDateString('en', { weekday: 'long', month: 'long', day: 'numeric', timeZone: Q.tz });
  return head(`${greet()}, Hameed`, today, `<button class="btn btn-ghost btn-sm" data-addclient>${ic('UserPlus', 15)} Add client</button><button class="btn btn-sm btn-sig" data-go="quotes" data-newprop>${ic('FilePlus2', 15)} New proposal</button>`) +
    `<div class="kslim">${[['Revenue', usd(0)], ['Outstanding', usd(0)], ['Leads · 30 days', '0'], ['Visitors · 30 days', num(X.analytics.visitors || 0)]].map(([l, v]) => `<div><span class="num">${l}</span><b>${v}</b></div>`).join('')}</div>` + actionCard() + onboarding() +
    `<p class="mut text-[13px] mt-4">Charts, the conversion funnel and the AI assistant appear here once you have leads or clients. The assistant is always available under More.</p>`;
};
V15.settings = () => {
  const tzs = (Intl as any).supportedValuesOf ? (Intl as any).supportedValuesOf('timeZone') as string[] : ['America/Los_Angeles', 'America/New_York', 'Europe/London', 'Asia/Karachi', 'UTC'];
  return oldSettings().replace(head('Setup', 'Integrations & dev tools'), head('Settings', 'Security, business details and integrations')) .replace('<table class="adm">', `
    <section class="pn" id="sec2fa"><header><h3>${ic('ShieldCheck', 16)} Two-factor authentication</h3><span class="pill-st ${Q.twofa.enabled ? 'ok' : 'wr'}">${Q.twofa.enabled ? 'On' : 'Off'}</span></header>
      ${DEMO() ? '<p class="mut text-sm">Not available in the demo.</p>' : Q.twofa.enabled ? `<p class="mut text-sm">Sign-in needs your password plus a 6-digit code from your authenticator app. Admin sessions last 12 hours.</p><form id="tfoff" class="flex flex-wrap gap-2 mt-3"><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="Current code" aria-label="Current 6-digit code" class="!w-40" required/><button class="btn btn-ghost btn-sm">Turn off 2FA</button></form>`
      : `<p class="mut text-sm">Optional. Adds a 6-digit code from an authenticator app (Google Authenticator, 1Password, Authy) to admin sign-in. Login attempts stay rate-limited either way.</p><div id="tfset"><button class="btn btn-sm mt-3" id="tfstart">Set up 2FA</button></div>`}</section>
    <form class="pn" id="tzf"><header><h3>${ic('Globe', 16)} Business time zone</h3><span class="num">today is ${esc(Q.today)}</span></header><p class="mut text-sm mb-3">Charts, “today” and daily counts use this zone.</p><div class="flex flex-wrap gap-2"><select name="tz" class="!w-auto" aria-label="Business time zone">${tzs.map((z) => `<option ${z === Q.tz ? 'selected' : ''}>${esc(z)}</option>`).join('')}</select><button class="btn btn-sm" ${DEMO() ? 'disabled' : ''}>Save</button></div></form>
    <section class="pn" id="domain"><header><h3>${ic('Link', 16)} Custom domain</h3><span class="pill-st ${/\.pages\.dev$|localhost/.test(location.hostname) ? 'wr' : 'ok'}">${/\.pages\.dev$|localhost/.test(location.hostname) ? 'Not connected' : 'Connected'}</span></header><p class="mut text-sm">Currently served at <b>${esc(location.hostname)}</b>. To use your own domain: Cloudflare dashboard → Workers &amp; Pages → verishipped → Custom domains → Set up a domain, then add the DNS record it shows. Sign-in links and Stripe URLs follow automatically.</p></section>
    <h2 class="text-xl font-semibold tracking-tight mt-10 mb-3">Integrations</h2><table class="adm">`);
};
const B15: any = {
  clients() {},
  leads() {
    on('[data-ledit]', (b) => { const l = D.leads.find((x: any) => String(x.id) === b.dataset.ledit);
      modal(`<form class="grid gap-3"><div class="num">Lead #${l.id}</div><h2 class="text-2xl font-semibold">${esc(l.name || l.email)}</h2>${leadDetail(l)}<label>Stage<select name="stage">${D.stages.map((s: string) => `<option ${s === l.stage ? 'selected' : ''}>${s}</option>`).join('')}</select></label><label>Deal value (USD)<input name="value" type="number" value="${l.value ?? ''}"/></label><div class="flex gap-2"><button class="btn">Save</button>${l.email ? `<a class="btn btn-ghost" href="mailto:${esc(l.email)}">Email</a>` : ''}<button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`,
        async (f) => { await api('lead/' + l.id, { stage: f.get('stage'), value: f.get('value') ? Number(f.get('value')) : null }); toast('Lead updated'); }); });
    document.getElementById('addlead')?.addEventListener('click', () => modal(`<form class="grid gap-3"><div class="num">New lead</div><div class="grid grid-cols-2 gap-3"><label>Name<input name="name" autocomplete="off"/></label><label>Email<input name="email" type="email"/></label></div><label>Source<select name="source"><option>manual</option><option>referral</option><option>linkedin</option><option>email</option><option>other</option></select></label><label>Value (USD)<input name="value" type="number" min="0"/></label><label>Note<textarea name="note" rows="3"></textarea></label><div class="flex gap-2"><button class="btn">Add lead</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`,
      async (f) => { await api('lead-new', Object.fromEntries(f)); toast('Lead added'); }));
  },
  quotes() {
    oldQuotesB();
    on('[data-qarch]', async (b) => { if (confirm('Archive this brief? It stays in the list under Archived.')) { await api(`quote/${b.dataset.qarch}/archive`, {}); toast('Brief archived'); load(); } });
    on('[data-pwd]', async (b) => { if (confirm('Withdraw this proposal? The client can no longer accept it.')) { await api(`proposal/${b.dataset.pwd}/withdraw`, {}); toast('Proposal withdrawn'); load(); } });
    if (pendingProp) { const e = pendingProp; pendingProp = ''; setTimeout(() => { const b = document.querySelector<HTMLElement>('button[data-prop=""]'); b?.click(); const i = document.querySelector<HTMLInputElement>('#mbox input[name=email]'); if (i && e !== '1') i.value = e; }, 30); }
  },
  care() {
    sub('cset', async (f) => { const d = fd(f); await api('care-settings', { open: !!d.open, slots: Number(d.slots), note: d.note }); toast('Availability saved'); load(); });
    document.querySelectorAll<HTMLSelectElement>('[data-care]').forEach((s) => s.onchange = async () => { try { await api('care/' + s.dataset.care, { status: s.value }); toast('Care plan ' + s.value); load(); } catch (e: any) { toast(e.message); } });
    document.getElementById('addcare')?.addEventListener('click', () => modal(`<form class="grid gap-3"><div class="num">New care plan</div><label>Project<select name="project_id" required>${D.projects.map((p: any) => `<option value="${p.id}">${esc(p.name)} · ${esc(p.email)}</option>`).join('')}</select></label><label>Plan<select name="plan" id="cpl">${CARE_PLANS.map(([n, p]) => `<option value="${n}" data-p="${p}">${n} · $${p}/mo</option>`).join('')}</select></label><label>Monthly price (USD)<input name="price" id="cpp" type="number" min="0" value="${CARE_PLANS[0][1]}"/></label><label>Notes<input name="notes"/></label><div class="flex gap-2"><button class="btn">Start plan</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`,
      async (f) => { await api('care', Object.fromEntries(f)); toast('Care plan started'); }));
    document.getElementById('cpl')?.addEventListener('change', (e) => { const o = (e.target as HTMLSelectElement).selectedOptions[0]; ($('cpp') as HTMLInputElement).value = o.dataset.p!; });
  },
  overview() { if (!isZero()) oldBOverview(); },
  settings() {
    sub('tzf', async (f) => { await api('biz', fd(f)); toast('Time zone saved'); load(); });
    sub('tfoff', async (f) => { await api('2fa/disable', fd(f)); sessionStorage.removeItem('admsess'); toast('2FA turned off'); load(); });
    document.getElementById('tfstart')?.addEventListener('click', async () => { try { const j = await api('2fa/setup', {}); const svg = await QRCode.toString(j.uri, { type: 'svg', margin: 1, color: { dark: '#000', light: '#fff' } });
      $('tfset').innerHTML = `<div class="tf15 mt-3"><div class="tf15-qr" role="img" aria-label="QR code for your authenticator app">${svg}</div><div class="grid gap-2 content-start"><p class="text-sm"><b>1.</b> Scan with your authenticator app.</p><p class="mut text-xs">Can't scan? Enter this key: <code class="break-all" id="tfkey">${esc(j.secret)}</code></p><p class="text-sm mt-2"><b>2.</b> Enter the 6-digit code it shows.</p><form id="tfon" class="flex gap-2"><input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="one-time-code" placeholder="123456" aria-label="6-digit code" class="!w-36" required/><button class="btn btn-sm btn-sig">Turn on</button></form></div></div>`;
      sub('tfon', async (f) => { const r = await api('2fa/enable', fd(f)); sessionStorage.setItem('admsess', r.session); toast('2FA is on'); load(); }); } catch (e: any) { toast(e.message); } });
  },
};
let pendingProp = '';
Object.assign(V, V15); Object.assign(B, B15);
const vt = valetraceAdmin({
  get D() { return D; }, get W() { return W; }, get openPid() { return openPid; }, set openPid(v: number) { openPid = v; },
  render, esc, usd, dt, ic, head, api, toast, load, modal, afterRoom() { legacyProjectBinds(); },
});
const legacyProjectBinds = B.projects;
const legacyQuoteBinds = B.quotes;
Object.assign(V, vt.VVT); Object.assign(B, vt.BVT);
B.projects = () => Promise.resolve(vt.BVT.projects()).then(() => { if (!openPid) legacyProjectBinds(); });
B.quotes = () => { legacyQuoteBinds(); vt.BVT.inbox(); };
// shared bindings for buttons that appear in several views
document.addEventListener('click', (e) => { const t = e.target as HTMLElement;
  if (t.closest('[data-addclient]')) { e.preventDefault(); modal(`<form class="grid gap-3"><div class="num">New client</div><label>Email *<input name="email" type="email" required/></label><div class="grid grid-cols-2 gap-3"><label>Full name<input name="name" autocomplete="off"/></label><label>Company<input name="company"/></label></div><p class="mut text-xs">They sign in to the portal with this email. Nothing is sent until you send a proposal.</p><div class="flex gap-2"><button class="btn">Add client</button><button type="button" class="btn btn-ghost" data-x>Cancel</button></div></form>`, async (f) => { await api('client', Object.fromEntries(f)); toast('Client added'); }); }
  const pf = t.closest<HTMLElement>('[data-propfor]'); if (pf) { pendingProp = pf.dataset.propfor!; go('quotes'); }
  if (t.closest('[data-newprop]')) pendingProp = '1';
  const cd = t.closest<HTMLElement>('[data-cdel]'); if (cd && confirm('Delete this client? Only clients with no proposals or projects can be deleted.')) api(`client/${cd.dataset.cdel}/delete`, {}).then(() => { toast('Client deleted'); load(); }).catch((er) => toast(er.message));
}, true);
new MutationObserver(() => bindTables()).observe($('view'), { childList: true });
