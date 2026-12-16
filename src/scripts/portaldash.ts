// Client room dashboard widgets and empty states. Pure HTML builders; data wiring stays in portal.astro.
type Ctx = { D: any; esc: (s: string) => string; usd: (n: number) => string; pill: (s: string) => string; ago: (t: string) => string; ico: (k: string) => string; demo: boolean };
const STUDIO = ['Valetrace', 'VeriShipped'];
const msState = (m: any) => m.state || (m.done ? 'approved' : 'pending');
const STEP_INFO: Record<string, string> = {
  discovery: 'We agree what to build: goals, users and must-have features, written down in your Blueprint.',
  blueprint: 'Your written scope, one fixed USD price and timeline. Nothing is billed until both sides sign it.',
  design: 'Screens and flows designed by our team for you to review before code is written.',
  build: 'Our engineers build the product. Plain-English updates appear in the Build log.',
  staging: 'A private preview for you to test. You approve it before launch.',
  qa: 'Testing and security review on real devices and browsers.',
  launch: 'We put it live and hand over the code, accounts and documentation.',
  handover: 'Alex walks you through what our team built and launched. You own every line of code.',
};
const infoFor = (t: string) => { const k = Object.keys(STEP_INFO).find((x) => t.toLowerCase().includes(x)); return k ? STEP_INFO[k] : 'A delivery step agreed in your Blueprint.'; };

export function milestoneWidget(c: Ctx, p: any) {
  const { esc } = c;
  const ms = p && (p.milestones || []).length ? p.milestones : ['Discovery', 'Design', 'Build', 'QA & launch', 'Handover'].map((t, i) => ({ id: 0, title: t, done: 0, state: 'pending', _ph: true, _i: i }));
  const ph = !!ms[0]._ph;
  const firstOpen = ms.findIndex((m: any) => msState(m) !== 'approved');
  const done = ms.filter((m: any) => msState(m) === 'approved').length;
  const pct = ph ? 0 : Math.round((done / ms.length) * 100);
  const steps = ms.map((m: any, i: number) => {
    const st = msState(m);
    const s = st === 'approved' ? 'done' : st === 'client_review' ? 'you' : (st === 'in_progress' || (!ph && i === firstOpen)) ? 'now' : 'next';
    const label = s === 'done' ? 'Completed' : s === 'you' ? 'Waiting on you' : s === 'now' ? 'In progress' : ph ? 'Not started' : 'Up next';
    return '<li data-s="' + s + '"><button type="button" data-ms="' + i + '" aria-expanded="false" aria-controls="mtpop" data-title="' + esc(m.title) + '" data-label="' + label + '" data-due="' + esc(m.due || '') + '" data-id="' + (m.id || 0) + '" data-info="' + esc(infoFor(m.title)) + '"><span class="mt-dot">' + (s === 'done' ? '✓' : i + 1) + '</span><b>' + esc(m.title) + '</b><small>' + label + (m.due ? ' · ' + esc(m.due) : '') + '</small></button></li>';
  }).join('');
  return '<section class="wg w12 fade-up" aria-label="Milestones"><div class="wg-h"><span class="wg-ic">' + c.ico('flag') + '</span><h3>Milestones</h3>' + (ph ? '<span class="vt-badge">Starts when you accept a proposal</span>' : '') + (p ? '<a class="wg-a" href="#/timeline/' + p.id + '">Full timeline</a>' : '') + '</div>'
    + '<div class="mt"><div class="mt-bar"><span>' + (ph ? 'Not started' : done + ' of ' + ms.length + ' complete') + '</span><span class="mt-track" style="--p:' + pct + '%"><i></i></span><b>' + pct + '%</b></div>'
    + '<ol class="mt-steps" style="--n:' + ms.length + '">' + steps + '</ol><div class="mt-pop" id="mtpop" hidden role="region" aria-live="polite"></div></div></section>';
}

export function waitingItems(c: Ctx) {
  const { D, esc, usd } = c; const out: string[] = [];
  const row = (ic: string, t: string, sub: string, btn: string) => '<li class="row"><span class="ri hot">' + c.ico(ic) + '</span><div><b>' + t + '</b><small>' + sub + '</small></div><div class="rr">' + btn + '</div></li>';
  (D.vt?.blueprints || []).filter((b: any) => !b.client_approved_at && b.status !== 'draft').forEach((b: any) => out.push(row('doc', 'Review Blueprint v' + b.version, esc(b.title || '') + ' · ' + usd(b.amount || 0), '<button class="btn btn-sm" data-go="overview">Review</button>')));
  (D.proposals || []).filter((x: any) => x.status === 'sent' && x.kind !== 'blueprint').forEach((x: any) => out.push(row('doc', 'Proposal: ' + esc(x.title), usd(x.amount) + ' · ' + esc(x.timeline || ''), '<button class="btn btn-sm" data-acc="' + x.id + '">Accept</button>')));
  (D.projects || []).forEach((p: any) => {
    (p.deliverables || []).filter((d: any) => d.status === 'pending').forEach((d: any) => out.push(row('check', 'Approve: ' + esc(d.title), esc(p.name), '<button class="btn btn-sm" data-go="approvals" data-p="' + p.id + '">Open</button>')));
    (p.milestones || []).filter((m: any) => msState(m) === 'client_review').forEach((m: any) => out.push(row('flag', 'Sign off: ' + esc(m.title), esc(p.name), '<button class="btn btn-sm" data-msok="' + m.id + '">Approve</button>')));
  });
  (D.invoices || []).filter((i: any) => i.status === 'open').forEach((i: any) => out.push(row('dollar', 'Pay ' + esc(i.label), 'INV-' + String(i.id).padStart(4, '0') + ' · ' + usd(i.amount), D.payments ? '<button class="btn btn-sm" data-pay="' + i.id + '">Pay</button>' : '<button class="btn btn-ghost btn-sm" data-go="invoices">View</button>')));
  return out;
}

export function dashboard(c: Ctx, p: any, action: { text?: string; tab?: string; cta?: string }, stage: string) {
  const { D, esc, usd, pill, ago } = c;
  const prog = p ? Math.max(0, Math.min(100, Number(p.progress) || 0)) : 0;
  const wait = waitingItems(c);
  const msgs = (D.projects || []).flatMap((x: any) => (x.messages || []).map((m: any) => ({ ...m, _p: x }))).sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 4);
  const inv = (D.invoices || []).slice().sort((a: any, b: any) => (a.status === 'open' ? -1 : 1) - (b.status === 'open' ? -1 : 1)).slice(0, 4);
  const due = (D.invoices || []).filter((i: any) => i.status === 'open').reduce((a: number, i: any) => a + Number(i.amount || 0), 0);
  const props = (D.proposals || []).filter((x: any) => x.kind !== 'blueprint');
  const unr = msgs.filter((m: any) => STUDIO.includes(m.author) && !m.read_at).length;
  const nx = p ? (p.milestones || []).find((m: any) => !m.done) : null;
  const sum = p ? '<section class="wg w8 fade-up" aria-label="Project summary"><div class="sum"><div><div class="sum-id">VT-' + String(p.id).padStart(4, '0') + ' ' + pill(p.status) + '</div><h2>' + esc(p.name) + '</h2><p>' + esc(action.text || (nx ? 'Our team is working on the ' + nx.title + ' step. Nothing needs your attention right now.' : 'All milestones are complete.')) + '</p><div class="sum-act">' + (action.cta ? '<button class="btn btn-sig btn-sm" type="button" data-go="' + esc(action.tab || 'overview') + '" data-p="' + p.id + '">' + esc(action.cta) + '</button>' : '<button class="btn btn-sig btn-sm" type="button" data-go="messages" data-p="' + p.id + '">Message the team</button>') + '<a class="btn btn-ghost btn-sm" href="/meet">Meet Alex</a>' + (p.staging_url ? '<a class="btn btn-ghost btn-sm" href="' + esc(p.staging_url) + '" target="_blank" rel="noopener">Open staging ↗</a>' : '') + '</div></div><div class="ring" style="--p:' + prog + '" role="img" aria-label="' + prog + '% complete"><b>' + prog + '%</b><small>complete</small></div></div>'
    + '<div class="kpi"><button type="button" data-go="timeline" data-p="' + p.id + '"><small>Stage</small><b>' + esc(stage) + '</b></button><button type="button" data-go="approvals" data-p="' + p.id + '" ' + (wait.length ? 'data-hot' : '') + '><small>Waiting on you</small><b>' + (wait.length || 'Nothing') + '</b></button><button type="button" data-go="messages" data-p="' + p.id + '" ' + (unr ? 'data-hot' : '') + '><small>New messages</small><b>' + (unr || 'None') + '</b></button><button type="button" data-go="invoices" ' + (due ? 'data-hot' : '') + '><small>Amount due</small><b>' + (due ? usd(due) : '$0') + '</b></button></div></section>' : '';
  const waitW = '<section class="wg ' + (p ? 'w4' : 'w12') + ' fade-up" aria-label="Waiting on you"><div class="wg-h"><span class="wg-ic">' + c.ico('clock') + '</span><h3>Waiting on you</h3>' + (wait.length ? '<span class="vt-badge">' + wait.length + '</span>' : '') + '</div><div class="wg-b np">' + (wait.length ? '<ul class="rows">' + wait.slice(0, 5).join('') + '</ul>' : '<div class="wg-empty"><b>Nothing needs your attention</b>Approvals and payments that need you will appear here.</div>') + '</div></section>';
  const msgW = '<section class="wg w6 fade-up" aria-label="Recent messages"><div class="wg-h"><span class="wg-ic">' + c.ico('chat') + '</span><h3>Recent messages</h3>' + (p ? '<a class="wg-a" href="#/messages/' + p.id + '">Open thread</a>' : '') + '</div><div class="wg-b np">' + (msgs.length ? '<ul class="rows">' + msgs.map((m: any) => '<li class="row"><span class="ri' + (STUDIO.includes(m.author) && !m.read_at ? ' hot' : '') + '">' + esc(String(m.author || '?').slice(0, 1).toUpperCase()) + '</span><div><b>' + esc(m.author) + ' <span class="mut" style="font-weight:400">· ' + esc(m._p.name) + '</span></b><small>' + esc(String(m.body || '').slice(0, 120)) + '</small></div><div class="rr"><small>' + ago(m.created_at) + '</small></div></li>').join('') + '</ul>' : '<div class="wg-empty"><b>No messages yet</b>Your conversation with the team lives here. We reply within one business day.</div>') + '</div></section>';
  const invW = '<section class="wg w6 fade-up" aria-label="Invoices"><div class="wg-h"><span class="wg-ic">' + c.ico('card') + '</span><h3>Invoices</h3>' + (due ? '<span class="vt-badge">' + usd(due) + ' due</span>' : '') + '<a class="wg-a" href="#/invoices">All invoices</a></div><div class="wg-b np">' + (inv.length ? '<ul class="rows">' + inv.map((i: any) => '<li class="row"><span class="ri' + (i.status === 'open' ? ' hot' : '') + '">' + c.ico('dollar') + '</span><div><b>' + esc(i.label) + '</b><small>INV-' + String(i.id).padStart(4, '0') + ' · ' + esc(String(i.created_at || '').slice(0, 10)) + '</small></div><div class="rr"><span class="amt">' + usd(i.amount) + '</span>' + pill(i.status) + (i.status === 'open' && D.payments ? '<button class="btn btn-sm" data-pay="' + i.id + '">Pay</button>' : '') + '</div></li>').join('') + '</ul>' : '<div class="wg-empty"><b>No invoices yet</b>Your deposit and milestone invoices appear here, in USD, after you accept a written plan.</div>') + '</div></section>';
  const propW = '<section class="wg w12 fade-up" aria-label="Quotes and proposals"><div class="wg-h"><span class="wg-ic">' + c.ico('doc') + '</span><h3>Plans and proposals</h3><a class="wg-a" href="/start">Write a brief</a></div><div class="wg-b np">' + (props.length ? '<ul class="rows">' + props.map((x: any) => '<li class="row"><span class="ri' + (x.status === 'sent' ? ' hot' : '') + '">' + c.ico('doc') + '</span><div><b>' + esc(x.title) + '</b><small>Proposal #' + x.id + ' · ' + esc(String(x.created_at || '').slice(0, 10)) + ' · ' + esc(x.timeline || '') + (x.deposit_pct ? ' · ' + x.deposit_pct + '% deposit' : '') + '</small></div><div class="rr"><span class="amt">' + usd(x.amount) + '</span>' + (x.status === 'sent' ? '<button class="btn btn-sm" data-acc="' + x.id + '">Accept</button><button class="btn btn-ghost btn-sm" data-dec="' + x.id + '">Decline</button>' : pill(x.status)) + '</div></li>').join('') + '</ul>' : '<div class="wg-empty"><b>No proposals yet</b>Write a brief or meet Alex. Our team replies with one fixed USD price and a timeline.</div>') + '</div></section>';
  return '<div class="ps-grid">' + sum + waitW + milestoneWidget(c, p) + msgW + invW + propW + '</div>';
}

const EX_ROWS: Record<string, [string, string, string][]> = {
  build: [['code', 'Booking form saves name and time', 'passing · human-reviewed'], ['code', 'Reminder emails go out the day before', 'passing'], ['code', 'Checkout page connected to Stripe test mode', 'needs attention']],
  approvals: [['check', 'Homepage design, version 2', 'waiting on you'], ['check', 'Staging build for review', 'approved']],
  timeline: [['flag', 'Blueprint signed', 'completed'], ['flag', 'Design review', 'in progress'], ['flag', 'Build', 'up next']],
  messages: [['chat', 'Valetrace: the staging link is ready', '2h ago'], ['chat', 'You: looks great, one change on the menu', '1h ago']],
  files: [['file', 'brand-logo.svg', 'from you · 24 KB'], ['file', 'design-v2.pdf', 'from Valetrace · 1.1 MB']],
  assistant: [['spark', 'What happened this week?', 'Alex explains in plain words'], ['spark', 'Draft a change request', 'you confirm before it is sent']],
  mobile: [['phone', 'Apple Developer account', 'ready'], ['phone', 'Google Play Console', 'invited']],
  invoices: [['dollar', 'Deposit 50%', '$1,500 · paid'], ['dollar', 'Final payment', '$1,500 · open']],
  referrals: [['gift', 'a***@company.com', 'credit earned']],
};
export const ETAB: Record<string, [string, string, string[]]> = {
  build: ['code', 'Updates on the work in progress, each explained in plain English and reviewed by an engineer.', ['What changed and why, in plain words', 'Test status for every update', 'Links to commits once you are invited to the repo']],
  approvals: ['check', 'Designs, builds and documents shared for your sign-off.', ['A preview link or file for each item', 'Approve or request changes in one click', 'Every decision is timestamped']],
  timeline: ['flag', 'Every milestone from the signed Blueprint to handover, with dates.', ['Due dates agreed in your Blueprint', 'Which steps are done, in progress or next', 'Sign-offs you need to give']],
  messages: ['chat', 'One threaded conversation with the team for each project.', ['Replies within one business day', 'Attach files to any message', 'Mark something urgent when it matters']],
  files: ['file', 'Everything shared on the project, both ways.', ['Logos, content and references from you', 'Designs, documents and builds from us', 'Short-lived links for safe sharing']],
  assistant: ['spark', 'Ask Alex about your project in writing.', ['Alex explains milestones and invoices', 'Drafts change requests you confirm', 'Alex guides; our engineers build']],
  mobile: ['phone', 'Setup for publishing your app to the Apple App Store and Google Play.', ['Apple and Google accounts in your name', 'App ID and test links', 'QR codes to install test versions on your phone']],
  invoices: ['card', 'Deposits, milestone payments and your care plan, in USD.', ['Pay securely by card', 'Bank-transfer details by email', 'Receipts for every payment']],
  referrals: ['gift', 'Invite another business and earn credit.', ['Your personal link', 'Status for each referral', 'Credit applied to your next invoice']],
};
export function emptyTab(c: Ctx, tab: string, hasProject: boolean) {
  const e = ETAB[tab] || ['doc', 'This section fills in once your project starts.', []];
  const title = hasProject ? (tab === 'build' ? 'Your first update appears here as soon as we push code' : 'Nothing here yet') : 'This fills in once your project starts';
  const desc = hasProject ? 'Our engineers post an update for each meaningful change. It appears here with its test result.' : e[1] + ' Start by meeting Alex or writing a brief; once you accept a proposal, this section comes alive.';
  const rows = (EX_ROWS[tab] || []).map(([ic, t, sub]) => '<li class="row"><span class="ri">' + c.ico(ic) + '</span><div><b>' + c.esc(t) + '</b><small>' + c.esc(sub) + '</small></div><div class="rr"><span class="sk" style="width:46px"></span></div></li>').join('');
  return '<section class="wg fade-up"><div class="wg-b" style="padding:24px"><div class="et"><div class="et-main"><span class="et-ic">' + c.ico(e[0]) + '</span><h3>' + title + '</h3><p>' + desc + '</p><ul>' + e[2].map((x) => '<li>' + x + '</li>').join('') + '</ul><div class="et-act">' + (hasProject ? '<button class="btn btn-sig btn-sm" data-go="messages">Message the team</button>' : '<a class="btn btn-sig btn-sm" href="/meet">Meet Alex</a><a class="btn btn-ghost btn-sm" href="/start">Write a brief</a>') + '</div></div><div class="ex" aria-label="Example layout, not your data"><span class="ex-tag">Example</span><ul class="rows">' + rows + '</ul></div></div></div></section>';
}
