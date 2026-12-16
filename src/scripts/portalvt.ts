import { filterClientBuildLog, formatTimelineEvent, pipelineSteps } from '../../functions/_lib/phase4.js';

type Esc = (s: string) => string;

const WAIT: Record<string, string> = { you: 'Waiting on you', studio: 'Waiting on our team', done: 'Done' };

export function pipelineTracker(p: any, D: any, esc: Esc) {
  if (!p) return '<div class="empty15"><b>No project yet.</b><p class="mut mt-1">Your project steps appear here once a project starts.</p></div>';
  if (D?.vt?.loadError) return '<div class="empty15" role="alert"><b>The pipeline did not load.</b><p class="mut mt-1">Reload the page to try again.</p></div>';
  const lead = (D.leads || []).find((l: any) => l.email && D.user?.email && l.email === D.user.email);
  const steps = pipelineSteps({
    projectStatus: p.status, leadStage: lead?.stage, dates: { blueprint: p.created_at, launch: p.launched_at, care: p.warranty_expires_at },
    links: { blueprint: `#/overview/${p.id}`, design: `#/files/${p.id}`, build: `#/build/${p.id}`, verify: `#/approvals/${p.id}`, launch: p.staging_url || `#/build/${p.id}`, handover: (p.handover_state || p.status === 'ready_for_handover') ? `/portal/${p.id}/handover` : `#/files/${p.id}`, care: `#/invoices/${p.id}` },
    ctx: { blueprintSigned: !!(D.vt?.blueprints || []).some((b: any) => b.client_approved_at), stagingApproved: !(p.milestones || []).some((m: any) => /staging/i.test(m.title) && (m.state || '') === 'client_review'), reviewRequested: !!(D.reviews || []).some((r: any) => r.project_id === p.id && r.status === 'requested') },
  });
  return `<ol class="vt-pipeline" aria-label="Project steps">${steps.map((s) => `<li data-state="${s.state}" data-wait="${esc(s.waitingOn || '')}"><b>${esc(s.label)}</b><span class="vt-wait">${esc(s.waitingOn ? WAIT[s.waitingOn] || '' : '')}</span>${s.enteredAt ? `<time>${esc(String(s.enteredAt).slice(0, 10))}</time>` : ''}${s.href ? `<a href="${esc(s.href)}">${s.href.startsWith('http') ? 'Open' : 'View'}</a>` : ''}</li>`).join('')}</ol>`;
}

export function clientStage(p: any, invoices: any[] = []) {
  if (!p) return 'Discovery';
  const open = (invoices || []).filter((i) => i.project_id === p.id && i.status === 'open');
  if (open.some((i) => i.kind === 'deposit' || /deposit/i.test(i.label || ''))) return 'Awaiting deposit';
  if ((p.milestones || []).some((m: any) => /staging review/i.test(m.title) && m.state === 'client_review')) return 'Approval';
  if (p.status === 'launched') {
    const until = p.warranty_expires_at ? Date.parse(String(p.warranty_expires_at).replace(' ', 'T') + 'Z') : 0;
    return until > Date.now() ? 'Warranty' : 'Launched';
  }
  if (p.status === 'design') return 'Design';
  if (p.status === 'qa' || p.status === 'verify') return 'Verify';
  if (p.status === 'kickoff') return 'Discovery';
  return 'Build';
}

export function isMobileProject(p: any, vt: any) {
  if (!p) return false;
  if (p.package_type === 'mobile-app') return true;
  return !!vt?.mobile?.[p.id];
}

export function commandView(p: any, D: any, esc: Esc, ago: (t: string) => string, usd: (n: number) => string, action: { text?: string; tab?: string; cta?: string } = {}) {
  const vt = D.vt || {};
  const banner = action.text ? `<div class="vt-card mb-4"><p>${esc(action.text)}</p>${action.cta ? `<button class="btn btn-sig btn-sm mt-3" type="button" data-go="${esc(action.tab || 'overview')}" data-p="${p.id}">${esc(action.cta)}</button>` : ''}</div>` : '';
  const rows = ((vt.buildLog || {})[p.id] || []).slice(0, 5);
  const invoices = (D.invoices || []).filter((i: any) => i.project_id === p.id);
  const paid = invoices.filter((i: any) => i.status === 'paid').reduce((s: number, i: any) => s + Number(i.amount || 0), 0);
  const total = invoices.reduce((s: number, i: any) => s + Number(i.amount || 0), 0) || 1;
  const pct = Math.round((paid / total) * 100);
  const plan = p.payment_plan === 'three' ? '3-part' : '2-part';
  const steps = (p.milestones || []).map((m: any) => {
    const st = m.state || (m.done ? 'approved' : 'pending');
    return `<li data-state="${esc(st)}"><b>${esc(m.title)}</b><span>${esc(m.due || st)}</span></li>`;
  }).join('');
  const feed = rows.map((row: any) => `<article class="vt-feed-row"><i class="vt-ci" data-ci="${esc(row.ci_status || 'pending')}"></i><div><p>${esc(row.summary || '')}</p><p class="mut text-[12px] mt-1">${esc(ago(row.created_at || ''))}${row.human_reviewed ? ' · Human-reviewed' : ''}</p></div></article>`).join('');
  const deploy = (D.deployments || []).find((d: any) => d.project_id === p.id);
  const handoverReady = p.handover_state === 'ready_for_handover' || p.handover_state === 'in_handover' || p.handover_state === 'complete' || p.status === 'ready_for_handover';
  const handover = handoverReady ? `<article class="vt-card mt-3" data-handover="${esc(p.handover_state || p.status)}"><h3>Walk through your finished project with Alex</h3><p class="mut text-[14px] mt-2">Alex already has your Blueprint, what was built and what changed along the way. Start now, or book a time.</p><div class="flex flex-wrap gap-2 mt-3"><a class="btn btn-sig btn-sm" href="/portal/${p.id}/handover">${p.handover_state === 'complete' ? 'Open the walkthrough' : 'Start walkthrough'}</a><a class="btn btn-ghost btn-sm" href="/book?topic=${encodeURIComponent(`Handover: ${String(p.name || 'project').slice(0, 48)}`.slice(0, 60))}">Pick a time</a></div></article>` : '';
  return `${banner}${handover}${pipelineTracker(p, D, esc)}<ol class="vt-stepper">${steps}</ol>
    <div class="grid md:grid-cols-2 gap-3 mt-4">
      <article class="vt-card"><h3>Latest update to the preview</h3>${deploy ? `<p>${esc(deploy.commit_message || deploy.status || 'Deploy')}</p><p class="mut text-[12.5px]">${esc(String(deploy.deployed_at || '').slice(0, 16))}</p>` : '<p class="mut">No preview update recorded yet.</p>'}${p.staging_url ? `<a class="btn btn-ghost btn-sm mt-3" href="${esc(p.staging_url)}" target="_blank" rel="noopener">Open staging</a>` : ''}</article>
      <article class="vt-card"><h3>Payments · ${plan === '3-part' ? '3 payments' : '2 payments'}</h3><div class="vt-meter" style="--n:${pct}%"><i></i></div><p class="mut text-[13px] mt-2">${usd(paid)} paid of ${usd(invoices.reduce((s: number, i: any) => s + Number(i.amount || 0), 0))}</p></article>
    </div>
    <article class="vt-card mt-3"><div class="flex justify-between items-center"><h3>Build log</h3><button class="btn btn-ghost btn-sm" data-go="build" data-p="${p.id}" type="button">Open build log</button></div><div class="vt-feed mt-3">${feed || '<p class="mut">Your first update appears here as soon as we push code.</p>'}</div></article>`;
}

export function approvalRoom(p: any, D: any, esc: Esc, usd: (n: number) => string) {
  const vt = D.vt || {};
  const mobile = vt.mobile?.[p.id];
  const ready = vt.readiness?.[p.id] || { ready: true, legacy: true, missing: [] };
  const checks = vt.checks?.[p.id] || [];
  const items = vt.qaItems?.[p.id] || [];
  const signed = vt.qa?.[p.id]?.signedAt;
  const links = [mobile?.expo_url, mobile?.testflight_url, mobile?.play_internal_url].filter(Boolean);
  const preview = links.length
    ? links.map((url: string) => `<div class="vt-qr-wrap"><canvas class="vt-qr" data-url="${esc(url)}" width="128" height="128" aria-label="QR code"></canvas><a href="${esc(url)}" target="_blank" rel="noopener">${esc(url)}</a></div>`).join('')
    : (p.staging_url ? `<a class="btn btn-sig" href="${esc(p.staging_url)}" target="_blank" rel="noopener">Open staging</a>` : '<p class="mut">No preview link yet.</p>');
  const waiting = (p.milestones || []).filter((m: any) => (m.state || '') === 'client_review');
  const why = !ready.ready && !ready.legacy ? `<p class="mut text-[13.5px]">Approve is locked until these checks pass: ${esc((ready.missing || []).join(', '))}</p>` : '';
  const comments = ((D.vt?.approvalComments || {})[p.id] || []) as any[];
  const thread = comments.length ? comments.map((c) => `<p class="text-[14px] mt-2"><b>${esc(c.author)}</b> <span class="mut">${esc(String(c.created_at || '').slice(0, 16))}</span><br>${esc(c.body)}</p>`).join('') : '<p class="mut text-[13.5px]">No comments on this approval yet.</p>';
  const decisions = waiting.map((m: any) => `<div class="mt-3" data-wait="you"><b>${esc(m.title)}</b><div class="mt-2"><button class="btn btn-sig btn-sm" data-msok="${m.id}" ${!ready.ready && !ready.legacy ? 'disabled' : ''}>Approve</button></div></div>`).join('') || '<p class="mut">Nothing is waiting for your approval.</p>';
  return `<div class="vt-sample">In demo mode, these controls are samples. Approving the staging build creates your final invoice. Our team launches the project after that payment.</div>
    <div class="vt-room mt-4">
      <section class="vt-card"><h3>Preview</h3>${preview}</section>
      <section class="vt-card"><h3>Evidence</h3><ul class="grid gap-1 text-[14px] mt-2">${checks.map((c: any) => `<li>${esc(c.kind)} · ${esc(c.status)}</li>`).join('') || '<li class="mut">No automated checks yet.</li>'}</ul>
        <p class="mt-3 text-[14px]">QA ${items.filter((i: any) => i.done).length} / ${items.length}${signed ? ` · Signed by Valetrace on ${esc(String(signed).slice(0, 10))}` : ''}</p>
        <ul class="mt-2 grid gap-1 text-[13.5px]">${items.map((i: any) => `<li>${i.done ? '●' : '○'} ${esc(i.label)}</li>`).join('')}</ul></section>
      <section class="vt-card"><h3>Decision</h3>${why}${decisions}
        <div class="mt-4"><h3>Comments</h3>${thread}<form class="apcom grid gap-2 mt-3" data-pid="${p.id}" data-subject="staging"><label class="font-medium text-[14px]">Comment on this approval<textarea name="body" rows="3" maxlength="4000" placeholder="Your comment stays with this approval"></textarea></label><button class="btn btn-ghost btn-sm justify-self-start" type="submit">Add comment</button></form></div>
        <form class="crf grid gap-2 mt-4" data-pid="${p.id}"><label class="font-medium text-[14px]">Request a change<textarea name="body" rows="3" maxlength="4000" placeholder="What should change?"></textarea></label><button class="btn btn-ghost btn-sm justify-self-start" type="submit">Request changes</button></form>
        <p class="mut text-[12.5px] mt-3">Approving staging issues the final invoice. Launch is done by Valetrace after payment.</p></section>
    </div>`;
}

export function mobilePanel(p: any, vt: any, esc: Esc) {
  const m = vt?.mobile?.[p.id] || {};
  const fields = [m.apple_account && m.apple_account !== 'not_started', m.play_console && m.play_console !== 'not_started', m.bundle_id, m.expo_url || m.testflight_url, m.play_internal_url];
  const done = fields.filter(Boolean).length;
  const opt = (name: string, value: string, choices: string[]) => `<label class="font-medium text-[14px]">${name}<select name="${value}">${choices.map((c) => `<option ${m[value] === c ? 'selected' : ''}>${c}</option>`).join('')}</select></label>`;
  const qr = [m.expo_url, m.testflight_url, m.play_internal_url].filter(Boolean).map((url: string) => `<canvas class="vt-qr" data-url="${esc(url)}" width="112" height="112"></canvas>`).join('');
  return `<form class="mobf vt-card grid gap-3" data-pid="${p.id}"><div class="vt-meter" style="--n:${Math.round(done / 5 * 100)}%"><i></i></div><p class="mut text-[13px]">${done} of 5 ready</p>
    ${opt('Apple Developer account', 'apple_account', ['not_started', 'enrolling', 'ready'])}
    <a class="underline text-[13px]" href="https://developer.apple.com/programs/enroll/" target="_blank" rel="noopener">Apple enrolment</a>
    ${opt('Google Play Console', 'play_console', ['not_started', 'invited', 'ready'])}
    <label class="font-medium text-[14px]">Bundle id<input name="bundle_id" value="${esc(m.bundle_id || '')}" placeholder="com.yourcompany.app" /></label>
    <div class="flex flex-wrap gap-3">${qr || '<p class="mut">Links to test versions (Expo, TestFlight and Google Play) appear here when our team adds them.</p>'}</div>
    <button class="btn btn-sig btn-sm justify-self-start">Save setup</button></form>`;
}

export function conciergeView(p: any, vt: any, esc: Esc, credits: string) {
  const drafts = ((vt?.changeRequests || {})[p.id] || []).filter((c: any) => c.status === 'draft');
  const draftCards = drafts.length ? drafts.map((c: any) => `<article class="vt-card" data-wait="you"><h3>Draft change request</h3><p class="mt-2 whitespace-pre-wrap">${esc(c.body || '')}</p><p class="mut text-[13px] mt-2">This stays a draft until you confirm it. Alex does not send it.</p><button class="btn btn-sig btn-sm mt-3" type="button" data-confirmdraft="${c.id}" data-p="${p.id}">Confirm and send</button></article>`).join('') : '';
  return `${draftCards}<form class="aif card !p-5 grid gap-3" data-pid="${p.id}"><p class="mut text-[14px]">Alex can explain your project and draft notes for our team. Alex cannot approve, pay, or change scope or dates, and does not build the project.</p>
    <div class="flex flex-wrap gap-2"><button type="button" class="btn btn-ghost btn-sm" data-chip="What happened this week?">What happened this week?</button><button type="button" class="btn btn-ghost btn-sm" data-chip="What do you need from me?">What do you need from me?</button><button type="button" class="btn btn-ghost btn-sm" data-chip="Draft a change request">Draft a change request</button></div>
    <textarea name="message" rows="4" maxlength="2000" placeholder="Ask about this project" aria-label="Question"></textarea>
    <div class="flex flex-wrap items-center gap-3"><button class="btn btn-sig btn-sm">Ask</button><span class="cred mut text-[12.5px]">${credits}</span><span class="prov mut text-[12px]"></span></div>
    <div class="airep mt-2 text-[14.5px] whitespace-pre-wrap" aria-live="polite"></div>
    <div class="draft hidden grid gap-2" data-wait="you"><label class="font-medium text-[14px]">Draft to confirm<textarea class="dbody" rows="4" maxlength="1500"></textarea></label><p class="mut text-[12.5px]">Nothing is sent until you confirm.</p><div class="flex flex-wrap gap-2"><button type="button" class="btn btn-sig btn-sm" data-senddraft>Confirm and send</button><button type="button" class="btn btn-ghost btn-sm" data-copydraft>Copy</button><button type="button" class="btn btn-ghost btn-sm" data-dropdraft>Discard</button></div></div></form>`;
}

export function referralsView(vt: any, esc: Esc, note: string) {
  const rows = vt?.referrals || [];
  return `<article class="vt-card"><h3>Invite another business</h3><p class="mut text-[14px] mt-1">${esc(note)}</p><button class="btn btn-sig btn-sm mt-3" type="button" id="refget">${vt?.refCode ? 'Copy my link' : 'Get my link'}</button><p class="num mt-2" id="reflink">${vt?.refCode ? esc(vt.refCode) : ''}</p>
    <table class="ledger w-full mt-4"><tr><th>Who</th><th>Status</th><th>Credit</th></tr>${rows.map((r: any) => `<tr><td>${esc(r.maskedEmail || '')}</td><td>${esc(r.status || '')}</td><td>$${Number(r.credit_usd || 0)}</td></tr>`).join('') || '<tr><td colspan="3" class="mut">No referrals yet.</td></tr>'}</table></article>`;
}

export function buildLogView(p: { id: number }, vt: any, esc: Esc, ago: (t: string) => string) {
  if (vt?.loadError) return '<div class="empty15" role="alert"><b>The build log did not load.</b><p class="mut mt-1">This is usually a temporary connection problem. Reload the page to try again.</p></div>';
  const rows = filterClientBuildLog((vt?.buildLog?.[p.id] || []) as any[]).map((row) => ({ ...row, ...formatTimelineEvent(row), summary: formatTimelineEvent(row).summary || row.summary }));
  const invited = !!vt?.github?.[p.id]?.invited;
  const chips = [['all', 'All'], ['pass', 'Passing'], ['fail', 'Needs attention']];
  const feed = rows.length
    ? rows.map((row) => {
      const ci = ['pass', 'fail', 'pending'].includes(row.ci_status) ? row.ci_status : 'pending';
      const link = invited && row.url ? `<a class="underline text-[13px]" href="${esc(row.url)}" target="_blank" rel="noopener">View commit</a>` : '';
      const reviewed = row.human_reviewed ? '<span class="vt-badge">Human-reviewed</span>' : '';
      return `<article class="vt-feed-row" data-ci="${ci}" data-id="${row.id}"><i class="vt-ci" data-ci="${ci}" aria-hidden="true"></i><div><p>${esc(row.summary || '')}</p><p class="mut text-[12.5px] mt-1 flex flex-wrap gap-2 items-center"><span>${esc(ago(row.created_at || ''))}</span><span class="vt-badge">${esc(ci)}</span>${reviewed}${link}</p></div></article>`;
    }).join('')
    : '<div class="empty15"><b>Your first update appears here as soon as we push code.</b></div>';
  return `<div class="vt-filters" role="group" aria-label="Filter the build log">${chips.map(([id, label], i) => `<button type="button" class="btn btn-ghost btn-sm" data-blf="${id}" aria-pressed="${i ? 'false' : 'true'}">${label}</button>`).join('')}</div><div class="vt-feed">${feed}</div>`;
}
