// Valetrace assistant v5 — lazy-loaded. Markdown, streaming, rich cards, persistence, a11y.
import '../styles/chat.css';
import { estimateAddons, packages, pkg } from '../data/site';
type Msg = { role: 'user' | 'assistant'; content: string; t: number; err?: boolean };
const KEY = 'vs_chat_v5', esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
const st: { session: string; msgs: Msg[] } = (() => { try { return JSON.parse(localStorage.getItem(KEY) || '') } catch { return { session: crypto.randomUUID(), msgs: [] } } })();
const save = () => localStorage.setItem(KEY, JSON.stringify({ session: st.session, msgs: st.msgs.slice(-40) }));
const money = (n: number) => '$' + n.toLocaleString('en-US');
const range = (a: number, b: number) => `${money(a)} – ${money(b)}`;
const tm = (t: number) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const LOGO = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 16.5l4.5 4.5L23 11.5" fill="none" stroke="#fff" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const I = { x: '<path d="M6 6l12 12M18 6L6 18"/>', exp: '<path d="M4 9V4h5M20 15v5h-5M4 4l6 6M20 20l-6-6"/>', send: '<path d="M5 12h13M13 6l6 6-6 6"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>', ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', new: '<path d="M12 5v14M5 12h14"/>', stop: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>', retry: '<path d="M4 12a8 8 0 1 0 2.3-5.6M4 4v4h4"/>' };
const ic = (p: string, s = 16) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const STARTERS = [['Help me shape my idea', 'I have an idea but need help defining the scope.'], ['Explore services', 'Help me choose the right type of software for my business.'], ['Understand pricing', 'How do pricing and project milestones work?'], ['I am an existing client', 'Help me find my way around my client room.']];

// ---------- markdown (safe subset) ----------
function inline(s: string) {
  return esc(s).replace(/`([^`]+)`/g, (_m, a) => '<code>' + a + '</code>').replace(/\*\*([^*]+)\*\*/g, (_m, a) => '<strong>' + a + '</strong>').replace(/(^|[\s(])\*([^*\n]+)\*/g, (_m, a, b) => a + '<em>' + b + '</em>')
    .replace(/\[([^\]]+)\]\(((?:\/|https?:\/\/|mailto:)[^)\s]+)\)/g, (_m, t, u) => `<a href="${u}"${u.startsWith('http') ? ' target="_blank" rel="noopener"' : ''}>${t}</a>`)
    .replace(/(^|\s)(\/(?:services\/[\w-]+|pricing(?:#\w+)?|quote|book|meet|process|work|about|guarantee|contact|portal))(?=[\s.,;!?)]|$)/g, (_m, a, b) => a + '<a href="' + b + '">' + b + '</a>');
}
function md(src: string) {
  const out: string[] = []; let list: string | null = null;
  const close = () => { if (list) { out.push(`</${list}>`); list = null; } };
  for (const raw of src.split('\n')) {
    const l = raw.trimEnd(); let m;
    if ((m = l.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); out.push('<ul>'); list = 'ul'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = l.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); out.push('<ol>'); list = 'ol'; } out.push(`<li>${inline(m[1])}</li>`); }
    else if ((m = l.match(/^#{1,4}\s+(.*)/))) { close(); out.push(`<p class="h">${inline(m[1])}</p>`); }
    else if (!l.trim()) close();
    else { close(); out.push(`<p>${inline(l)}</p>`); }
  }
  close(); return out.join('');
}
// markers: [[card:package:slug]] [[card:brief]] [[card:meeting]] [[card:portal]] [[card:lead]] [[card:estimate]] [[s:Follow-up]]
function parse(text: string, final = false) {
  const cards: string[][] = [], sugg: string[] = [];
  let body = text.replace(/\[\[\s*card\s*:\s*([\w-]+)(?:\s*:\s*([\w-]+))?\s*\]\]/gi, (_m, k, a) => { cards.push([k.toLowerCase(), (a || '').toLowerCase()]); return ''; })
    .replace(/\[\[\s*s\s*:\s*([^\]]+)\]\]/gi, (_m, s) => { sugg.push(s.trim()); return ''; });
  body = body.replace(/\[\[[^\]]*$/, '').replace(/\n{3,}/g, '\n\n').trim(); // hide half-streamed markers
  if (final) { // deterministic fallbacks: small models forget markers
    if (!cards.some(c => c[0] === 'package')) { const hit = packages.find(p => body.includes(p.name)); if (hit && cards.length < 2) cards.push(['package', hit.slug]); }
    const lastU = [...st.msgs].reverse().find((m) => m.role === 'user')?.content || '';
    if (!cards.some(c => ['brief','meeting'].includes(c[0])) && /\b(call|calls|meeting|phone|zoom|video chat|talk to)\b/i.test(body + ' ' + lastU)) { cards.unshift(['meeting', '']); cards.length = Math.min(cards.length, 2); }
    if (!sugg.length) sugg.push('Help me define my project scope', 'How do milestones and payments work?');
  }
  return { body, cards: cards.slice(0, 2), sugg: [...new Set(sugg)].slice(0, 3) };
}

// ---------- DOM ----------
const root = document.createElement('div'); root.id = 'vsChat'; root.className = 'vc'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'false'); root.setAttribute('aria-label', 'Quick question'); root.hidden = true;
root.innerHTML = `
<div class="vc-head">
  <div class="vc-av">${LOGO}</div>
  <div class="vc-ttl"><div class="vc-name">Alex</div><div class="vc-sub"><span class="vc-dot"></span>Virtual employee · client meetings</div></div>
  <button class="vc-ib" data-a="new" title="New conversation" aria-label="Start a new conversation">${ic(I.new)}</button>
  <button class="vc-ib vc-hide-m" data-a="exp" title="Expand" aria-label="Expand Quick question">${ic(I.exp)}</button>
  <button class="vc-ib" data-a="close" title="Minimise (Esc) — your conversation is kept" aria-label="Minimise Quick question">${ic(I.x)}</button>
</div>
<div class="vc-log" role="log" aria-live="polite" aria-relevant="additions" tabindex="-1"></div>
<form class="vc-form" novalidate>
  <div class="chat-att" aria-live="polite"></div>
  <div class="vc-box">
    <label class="vc-clip" title="Attach a file (brief, screenshot, doc — 1.5 MB max)" aria-label="Attach a file" style="display:grid;place-items:center;width:34px;height:34px;border-radius:9px;cursor:pointer;opacity:.75;flex:none"><input type="file" hidden accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip,.fig" /><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/></svg></label>
    <textarea rows="1" maxlength="1200" placeholder="Ask about pricing, timelines, or your project…" aria-label="Message"></textarea>
    <button class="vc-send" type="submit" aria-label="Send message">${ic(I.send, 17)}</button>
  </div>
  <div class="vc-foot"><span><kbd>Enter</kbd> send · <kbd>Shift</kbd>+<kbd>Enter</kbd> new line · <kbd>Esc</kbd> close</span><span>Alex is a virtual guide for planning, and answers can be wrong. Prices are confirmed in writing.</span></div>
</form>`;
document.body.append(root);
const log = root.querySelector('.vc-log') as HTMLElement, form = root.querySelector('form')!, ta = root.querySelector('textarea')!, sendB = root.querySelector('.vc-send') as HTMLButtonElement;
const launcher = document.getElementById('chatBtn');
let busy = false, ctrl: AbortController | null = null;
// v11: keep the unsent draft, and swipe the header down to minimise on mobile
ta.value = sessionStorage.getItem('vs_chat_draft') || '';
ta.addEventListener('input', () => sessionStorage.setItem('vs_chat_draft', ta.value));
form.addEventListener('submit', () => sessionStorage.removeItem('vs_chat_draft'));
{ const hd = root.querySelector('.vc-head') as HTMLElement; let y0 = 0; hd.addEventListener('touchstart', (e) => (y0 = e.touches[0].clientY), { passive: true });
  hd.addEventListener('touchend', (e) => { if (e.changedTouches[0].clientY - y0 > 60) close(); }, { passive: true }); }

function welcome() {
  log.innerHTML = `<div class="vc-wel">
    <div class="vc-av vc-av-l">${LOGO}</div>
    <h2>Hi, I’m Alex.</h2>
    <p>I can help you work out what to build, explain how we work, help you find your way around your client room, and turn an early idea into a clear project brief. Our engineering team does the design and building.</p>
    <div class="vc-starters">${STARTERS.map(([l, q]) => `<button type="button" class="vc-st" data-q="${esc(q)}"><span>${esc(l)}</span>${ic(I.send, 14)}</button>`).join('')}</div>
    <div class="vc-trust"><span>Fixed prices</span><span>You own the code</span><span>Bug-fix warranty</span></div>
  </div>`;
}
function bubble(m: Msg, i: number) {
  const el = document.createElement('div'); el.className = `vc-m vc-${m.role === 'user' ? 'u' : 'a'}`; el.dataset.i = String(i);
  if (m.role === 'user') el.innerHTML = `<div class="vc-b">${esc(m.content).replace(/\n/g, '<br>')}</div><div class="vc-meta">${tm(m.t)}</div>`;
  else { el.innerHTML = `<div class="vc-av vc-av-s">${LOGO}</div><div class="vc-col"><div class="vc-b vc-md"></div><div class="vc-cards"></div><div class="vc-meta"><span>${tm(m.t)}</span><button class="vc-copy" type="button" aria-label="Copy reply">${ic(I.copy, 13)}<span>Copy</span></button></div><div class="vc-sugg"></div></div>`; fill(el, m, i === st.msgs.length - 1); }
  return el;
}
function fill(el: HTMLElement, m: Msg, last: boolean) {
  const b = el.querySelector('.vc-md') as HTMLElement;
  if (m.err) { b.innerHTML = `<div class="vc-err"><strong>That message did not go through.</strong> ${esc(m.content)}</div><button type="button" class="vc-retry">${ic(I.retry, 14)} Try again</button>`; el.querySelector('.vc-meta')!.remove(); return; }
  const p = parse(m.content, true); b.innerHTML = md(p.body);
  const cw = el.querySelector('.vc-cards') as HTMLElement; cw.innerHTML = ''; p.cards.forEach(([k, a]) => cw.append(card(k, a)));
  const sw = el.querySelector('.vc-sugg') as HTMLElement; sw.innerHTML = last ? p.sugg.map((s) => `<button type="button" class="vc-chip" data-q="${esc(s)}">${esc(s)}</button>`).join('') : '';
}
function render() { log.innerHTML = ''; if (!st.msgs.length) return welcome(); st.msgs.forEach((m, i) => log.append(bubble(m, i))); scroll(true); }
const scroll = (force = false) => { if (force || log.scrollHeight - log.scrollTop - log.clientHeight < 140) log.scrollTop = log.scrollHeight; };

// ---------- cards ----------
function card(kind: string, arg: string): HTMLElement {
  const c = document.createElement('div'); c.className = 'vc-card';
  if (kind === 'package') {
    const p = packages.find((x) => x.slug === arg) || packages.find((x) => arg && x.name.toLowerCase().includes(arg)) || packages[3];
    c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Package</span><span class="vc-tag">${esc(p.timeline)}</span></div>
      <div class="vc-cn">${esc(p.name)}</div><div class="vc-price" data-min="${p.min}" data-max="${p.max}">${range(p.min, p.max)}</div><p class="vc-cd">${esc(p.short)}</p>
      <ul class="vc-inc">${p.includes.slice(0, 4).map((x) => `<li>${ic(I.ok, 13)}${esc(x)}</li>`).join('')}</ul>
      <div class="vc-acts"><a class="vc-btn" href="/start?package=${p.slug}">Start a project</a><a class="vc-btn vc-gh" href="/services/${p.slug}">Details</a></div>`;
  } else if (kind === 'book' || kind === 'brief') briefCard(c);
  else if (kind === 'slots') slotsCard(c);
  else if (kind === 'meeting') meetingCard(c);
  else if (kind === 'portal') portalCard(c);
  else if (kind === 'lead') leadCard(c);
  else estCard(c);
  return c;
}
function alexQuery() {
  const context = st.msgs.filter((m) => m.role === 'user').map((m) => m.content.trim()).filter(Boolean).slice(-8).join('\n');
  const summary = context ? `Context from my conversation with Alex:\n${context}`.slice(0, 1500) : '';
  try { if (summary) sessionStorage.setItem('vs_alex_ctx', summary); } catch { /* private mode */ }
  return summary ? `?d=${encodeURIComponent(summary)}` : '';
}
function briefCard(c: HTMLElement) {
  const q = alexQuery();
  c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Guided next step</span></div><div class="vc-cn">Turn your idea into a brief</div><p class="vc-cd">I can copy what you have already told me into the project brief, the quote form or a booking. You can review and edit everything before sending.</p><div class="vc-acts"><a class="vc-btn" href="/start${q}">Continue with my brief</a><a class="vc-btn vc-gh" href="/quote${q}">Open quote</a><a class="vc-btn vc-gh" href="/book${q}">See times</a></div>`;
}
function slotsCard(c: HTMLElement) {
  c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Live availability</span></div><div class="vc-cn">Open times</div><p class="vc-cd vc-slot-status">Checking available times…</p><div class="vc-acts"></div>`;
  const status = c.querySelector('.vc-slot-status') as HTMLElement;
  const acts = c.querySelector('.vc-acts') as HTMLElement;
  fetch('/api/slots', { cache: 'no-store' }).then((r) => r.json()).then((data) => {
    const slots = Array.isArray(data.slots) ? data.slots : [];
    if (!data.ok) throw new Error(data.error || 'Could not load times');
    if (!slots.length) { status.textContent = 'No open times right now. You can still send a brief, and our team will suggest a time in writing.'; acts.innerHTML = `<a class="vc-btn" href="/start${alexQuery()}">Continue with my brief</a>`; return; }
    status.textContent = `${slots.length} open ${slots.length === 1 ? 'time' : 'times'} in ${data.tz || 'our team\'s time zone'}. Nothing is held until you confirm.`;
    const q = alexQuery();
    acts.innerHTML = slots.slice(0, 4).map((slot: string) => `<a class="vc-btn vc-gh" href="/book${q ? q + '&' : '?'}slot=${encodeURIComponent(slot)}">${esc(new Date(slot).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }))}</a>`).join('') + `<a class="vc-btn" href="/book${q}">Choose a time</a>`;
  }).catch(() => { status.textContent = 'The calendar did not load. You can open the booking page and try again.'; acts.innerHTML = `<a class="vc-btn" href="/book${alexQuery()}">Open booking</a>`; });
}
function meetingCard(c: HTMLElement) {
  c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Meet Alex</span></div><div class="vc-cn">Choose how to talk</div><p class="vc-cd">Talk to Alex by voice now, or book a meeting for later. Choose an available time and receive a private link to your meeting room.</p><div class="vc-acts"><a class="vc-btn" href="/meet">Talk to Alex now</a><a class="vc-btn vc-gh" href="/book">Book a meeting</a></div>`;
}
function portalCard(c: HTMLElement) {
  c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Existing clients</span></div><div class="vc-cn">Your client room</div><p class="vc-cd">Sign in to see your project: progress, milestones, files, messages, approvals and invoices. Alex can point you to the right section, but cannot see or change your private records.</p><div class="vc-acts"><a class="vc-btn" href="/portal">Open your client room</a><a class="vc-btn vc-gh" href="/contact">Get account help</a></div>`;
}

function leadCard(c: HTMLElement) {
  c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Get a written reply</span><span class="vc-tag">1 business day</span></div>
    <form class="vc-mini"><input name="name" required placeholder="Your name" autocomplete="name" aria-label="Your name"><input name="email" type="email" required placeholder="Email" autocomplete="email" aria-label="Email"><textarea name="note" rows="2" placeholder="Anything else? (optional)" aria-label="Notes"></textarea><button class="vc-btn">Send message</button><p class="vc-tz">We'll only use this to reply. No newsletter unless you ask.</p></form>`;
  const f = c.querySelector('form')!;
  f.addEventListener('submit', async (e) => { e.preventDefault(); if ((f as any)._sending) return; if (!f.checkValidity()) { f.reportValidity(); return; } const b = f.querySelector('button')!; b.setAttribute('aria-busy', 'true'); b.disabled = true; (f as any)._sending = true;
    const fd = Object.fromEntries(new FormData(f)) as any; const ctx = st.msgs.filter((m) => m.role === 'user').slice(-3).map((m) => m.content).join(' | ');
    if (!(f as any)._idem) (f as any)._idem = (crypto.randomUUID?.() || (Date.now().toString(16) + Math.random().toString(16).slice(2))).replace(/-/g, '');
    try { const r = await fetch('/api/lead', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...fd, note: `${fd.note || ''}\n\nChat: ${ctx}`.trim(), source: 'chat', session: st.session, idem_key: (f as any)._idem }) });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || 'Could not send');
      c.innerHTML = `<div class="vc-done">${ic(I.ok, 18)}<div><b>Thanks, ${esc(fd.name.split(' ')[0])}.</b><span>We will email ${esc(fd.email)} within one business day.</span></div></div>`;
    } catch (er: any) { (f as any)._sending = false; b.removeAttribute('aria-busy'); b.disabled = false; let m = c.querySelector('.vc-ferr'); if (!m) { m = document.createElement('p'); m.className = 'vc-ferr'; f.append(m); } m.textContent = er.message + '. Try again, or email hello@valetrace.com.'; } });
}
function estCard(c: HTMLElement) {
  const T = [['site', pkg('business-site').name, pkg('launch-site').min, pkg('business-site').max], ['app', pkg('mvp').name, pkg('mvp').min, pkg('mvp').max], ['mobile', pkg('mobile-app').name, pkg('mobile-app').min, pkg('mobile-app').max], ['shop', pkg('ecommerce').name, pkg('ecommerce').min, pkg('ecommerce').max]] as const;
  const X = estimateAddons.filter((a) => ['payments', 'auth', 'dashboard', 'integrations'].includes(a.id)).map((a) => [a.id, a.name, a.amount, a.amount * 2] as const);
  c.innerHTML = `<div class="vc-ch"><span class="vc-kicker">Quick estimate</span><span class="vc-tag">Indicative</span></div>
    <div class="vc-seg" role="radiogroup" aria-label="Project type">${T.map(([k, l], i) => `<button type="button" role="radio" aria-checked="${i === 0}" data-t="${k}">${l}</button>`).join('')}</div>
    <div class="vc-opts">${X.map(([k, l]) => `<label><input type="checkbox" value="${k}"> ${l}</label>`).join('')}</div>
    <div class="vc-res"><span>Estimated range</span><b class="vc-price"></b><span class="vc-cd vc-wk"></span></div>
    <div class="vc-acts"><a class="vc-btn" href="/start">Start a project</a><a class="vc-btn vc-gh" href="/pricing">See pricing</a></div>`;
  let t = 'site'; const out = c.querySelector('.vc-res b') as HTMLElement, wk = c.querySelector('.vc-wk') as HTMLElement;
  const calc = () => { const b = T.find((x) => x[0] === t)!; let lo = b[2], hi = b[3];
    c.querySelectorAll<HTMLInputElement>('.vc-opts input:checked').forEach((i) => { const x = X.find((y) => y[0] === i.value)!; lo += t === 'app' || t === 'mobile' ? 0 : x[2]; hi += t === 'app' || t === 'mobile' ? Math.round(x[3] / 3) : x[3]; });
    out.textContent = range(lo, hi); out.dataset.min = String(lo); out.dataset.max = String(hi);
    wk.textContent = { site: pkg('launch-site').timeline, app: pkg('mvp').timeline, mobile: pkg('mobile-app').timeline, shop: pkg('ecommerce').timeline }[t] + ' · confirmed in a proposal';
    (c.querySelector('.vc-acts a') as HTMLAnchorElement).href = `/start?d=${encodeURIComponent(`Estimate from chat: ${b[1]} — ${out.textContent}`)}`;
    clearTimeout((c as any)._pre); (c as any)._pre = setTimeout(() => { fetch('/api/presale', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind: t }) }).catch(() => {}); }, 500); };
  c.addEventListener('click', (e) => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-t]'); if (b) { t = b.dataset.t!; c.querySelectorAll('[data-t]').forEach((x) => x.setAttribute('aria-checked', String(x === b))); calc(); } });
  c.addEventListener('change', calc); calc();
}
document.addEventListener('vs:cur', () => root.querySelectorAll<HTMLElement>('.vc-price[data-min]').forEach((e) => (e.textContent = range(+e.dataset.min!, +e.dataset.max!))));
addEventListener('pagehide', () => {
  const blob = st.msgs.map((m) => m.content).join('\n');
  const email = (blob.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i) || [])[0];
  if (!email || sessionStorage.getItem('vs_followup') === email) return;
  sessionStorage.setItem('vs_followup', email);
  const topic = st.msgs.filter((m) => m.role === 'user').at(-1)?.content.slice(0, 160) || 'a project';
  navigator.sendBeacon?.('/api/chat/leave', new Blob([JSON.stringify({ email, topic, session: st.session, path: location.pathname })], { type: 'application/json' }));
});

// ---------- attachments ----------
let pend: { token: string; name: string }[] = [], sendAtt: string[] = [];
const attBar = root.querySelector('.chat-att') as HTMLElement, clipIn = root.querySelector('.vc-clip input') as HTMLInputElement;
const drawAtt = () => { attBar.innerHTML = pend.map((a, i) => `<span>📎 ${a.name.replace(/</g, '&lt;')} <button type="button" data-ra="${i}" aria-label="Remove">×</button></span>`).join('');
  attBar.querySelectorAll<HTMLElement>('[data-ra]').forEach((b) => (b.onclick = () => { pend.splice(+b.dataset.ra!, 1); drawAtt(); })); };
clipIn.addEventListener('change', async () => { const file = clipIn.files?.[0]; clipIn.value = ''; if (!file) return;
  if (pend.length >= 3) return; attBar.insertAdjacentHTML('beforeend', '<span class="mut">Uploading…</span>');
  const fd = new FormData(); fd.append('file', file);
  try { const r = await fetch('/api/attach', { method: 'POST', body: fd }); const j = await r.json(); if (!r.ok) throw new Error(j.error || 'The file could not be uploaded. Try a smaller file or share a link.'); pend.push({ token: j.token, name: j.name }); drawAtt(); }
  catch (e: any) { drawAtt(); attBar.insertAdjacentHTML('beforeend', `<span style="color:var(--bad)">${String(e.message).replace(/</g, '&lt;')}</span>`); } });

// ---------- send / stream ----------
async function send(text: string) {
  text = text.trim(); if (pend.length) { text = (text || 'Here is a file for context.') + `\n\n📎 Attached: ${pend.map((a) => a.name).join(', ')}`; sendAtt = pend.map((a) => a.token); pend = []; drawAtt(); }
  if (!text || busy) return;
  if (st.msgs.at(-1)?.err) st.msgs.pop();
  st.msgs.push({ role: 'user', content: text, t: Date.now() }); save(); render();
  await stream();
}
async function stream() {
  busy = true; setBusy(true);
  const a: Msg = { role: 'assistant', content: '', t: Date.now() }; st.msgs.push(a); const i = st.msgs.length - 1;
  const el = bubble({ ...a, content: '' }, i); const b = el.querySelector('.vc-md') as HTMLElement; el.querySelector('.vc-meta')!.classList.add('vc-wait');
  b.innerHTML = `<span class="vc-think" role="status">Typing<span class="vc-dots11" aria-hidden="true"><i></i><i></i><i></i></span></span>`; log.append(el); scroll(true);
  ctrl = new AbortController();
  try {
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctrl.signal,
      body: JSON.stringify({ session: st.session, page: location.pathname, attachments: sendAtt.splice(0), messages: st.msgs.slice(0, -1).filter((m) => !m.err).map(({ role, content }) => ({ role, content })) }) });
    if (!r.ok || !r.body) { const j = await r.json().catch(() => ({})); throw new Error(j.error || (r.status === 429 ? 'You are sending messages quickly. Wait a moment and try again.' : 'Alex is unavailable right now. Please try again in a few minutes, or email hello@valetrace.com.')); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '', shown = 0, raf = 0;
    const paint = () => { raf = 0; const p = parse(a.content); const vis = p.body;
      // stable prefix rendered as markdown; the freshly-arrived tail fades in
      const cut = Math.max(0, vis.lastIndexOf(' ', Math.max(0, shown)));
      b.innerHTML = md(vis.slice(0, cut) + '\u0000' + vis.slice(cut)).replace('\u0000', '<span class="vc-new">') + '<span class="vc-caret"></span>';
      shown = vis.length; scroll(); };
    for (;;) { const { done, value } = await rd.read(); if (done) break; buf += dec.decode(value, { stream: true });
      const lines = buf.split('\n'); buf = lines.pop()!;
      for (const l of lines) { if (!l.startsWith('data: ') || l.includes('[DONE]')) continue; try { const v = JSON.parse(l.slice(6)).response; if (v != null) a.content += String(v); } catch {} }
      if (!raf) raf = requestAnimationFrame(paint); }
    if (!a.content.trim()) throw new Error('No reply came back. Please try again.');
  } catch (e: any) {
    if (e.name === 'AbortError') { if (!a.content.trim()) a.content = '_Stopped._'; }
    else { a.content = e.message || 'Connection problem. Check your internet and try again.'; a.err = true; }
  }
  a.content = a.content.trim(); save(); busy = false; ctrl = null; setBusy(false);
  const fresh = bubble(a, i); el.replaceWith(fresh); scroll(true);
  if (!a.err) announce(parse(a.content).body);
}
const sr = document.createElement('div'); sr.className = 'sr-only'; sr.setAttribute('aria-live', 'polite'); root.append(sr);
const announce = (t: string) => { sr.textContent = ''; setTimeout(() => (sr.textContent = 'Reply: ' + t.replace(/[*_`#\[\]]/g, '').slice(0, 400)), 50); };
function setBusy(on: boolean) { sendB.innerHTML = ic(on ? I.stop : I.send, 17); sendB.setAttribute('aria-label', on ? 'Stop generating' : 'Send message'); sendB.type = on ? 'button' : 'submit'; root.classList.toggle('vc-busy', on); }

// ---------- events ----------
form.addEventListener('submit', (e) => { e.preventDefault(); if (busy) return; const v = ta.value; ta.value = ''; grow(); send(v); });
sendB.addEventListener('click', () => { if (busy) ctrl?.abort(); });
const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(ta.scrollHeight, 140) + 'px'; root.classList.toggle('vc-has', !!ta.value.trim()); };
ta.addEventListener('input', grow);
ta.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
root.addEventListener('click', async (e) => {
  const t = e.target as HTMLElement; const q = t.closest<HTMLElement>('[data-q]'); if (q) return send(q.dataset.q!);
  const a = t.closest<HTMLElement>('[data-a]')?.dataset.a;
  if (a === 'close') close(); else if (a === 'exp') root.classList.toggle('vc-big'); else if (a === 'new') { if (busy) ctrl?.abort(); st.msgs = []; st.session = crypto.randomUUID(); save(); render(); ta.focus(); }
  if (t.closest('.vc-retry')) { st.msgs.pop(); save(); render(); stream(); }
  const cp = t.closest<HTMLElement>('.vc-copy'); if (cp) { const m = st.msgs[+(cp.closest<HTMLElement>('.vc-m')!.dataset.i!)]; await navigator.clipboard?.writeText(parse(m.content).body).catch(() => {}); cp.innerHTML = `${ic(I.ok, 13)}<span>Copied</span>`; setTimeout(() => (cp.innerHTML = `${ic(I.copy, 13)}<span>Copy</span>`), 1500); }
});
root.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
  if (e.key === 'Tab' && matchMedia('(max-width: 640px)').matches) { // trap focus in the full-screen sheet
    const f = [...root.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],textarea,input,[tabindex="0"]')].filter((x) => x.offsetParent); if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1)!.focus(); } else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); } }
});
// ---------- open / close ----------
let rendered = false;
export function open(q?: string) {
  if (!root.hidden && !q) { close(); return; }
  if (!rendered) { render(); rendered = true; }
  root.hidden = false; requestAnimationFrame(() => root.classList.add('vc-in'));
  launcher?.setAttribute('aria-expanded', 'true'); launcher?.classList.add('vc-launch-hide'); localStorage.setItem('vs_chat_open', '1');
  document.documentElement.classList.toggle('vc-lock', matchMedia('(max-width: 640px)').matches);
  setTimeout(() => ta.focus({ preventScroll: true }), 60); scroll(true);
  if (q) send(q);
}
export function close() {
  root.classList.remove('vc-in'); setTimeout(() => (root.hidden = true), 180);
  launcher?.setAttribute('aria-expanded', 'false'); launcher?.classList.remove('vc-launch-hide'); localStorage.setItem('vs_chat_open', '0');
  document.documentElement.classList.remove('vc-lock'); launcher?.focus({ preventScroll: true });
}
