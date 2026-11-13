import { packages, paymentPlans } from '../data/site';
import { paymentPlanFor, splitAmounts } from '../../functions/_lib/workflow.js';

const code = (id: number) => 'VT-' + String(id).padStart(4, '0');
const light = (on: any) => on ? '●' : '○';

export function valetraceAdmin(x: any) {
  const { esc, usd, dt, ic, head, api, toast, load, modal } = x;
  const D = () => x.D;
  const W = () => x.W || {};
  let room: any = null;
  let sub = 'blueprint';

  function inboxRows() {
    const d = D();
    const rows: { ref: string; kind: string; who: string; preview: string; at: string; actions: string }[] = [];
    (d.leads || []).filter((l: any) => (l.stage || 'new') === 'new').forEach((l: any) => rows.push({
      ref: 'lead:' + l.id, kind: 'Lead', who: l.name || l.email, preview: l.message || l.note || l.build_type || '', at: l.created_at,
      actions: `<button class="sb" data-aiq="${l.quote_id || ''}" data-ail="${l.id}">Draft Blueprint with AI</button> <button class="sb" data-qual="${l.id}">Mark qualified</button>`,
    }));
    (d.quotes || []).filter((q: any) => !q.status || q.status === 'new').forEach((q: any) => rows.push({
      ref: 'quote:' + q.id, kind: 'Brief', who: q.name || q.email, preview: q.description || '', at: q.created_at,
      actions: `<button class="sb" data-aiq="${q.id}">Draft Blueprint with AI</button> <button class="sb" data-qarch="${q.id}">Archive</button>`,
    }));
    (d.proposals || []).filter((p: any) => p.kind === 'blueprint' && p.client_approved_at && !p.admin_locked_at).forEach((p: any) => rows.push({
      ref: 'bp:' + p.id, kind: 'Blueprint', who: p.email, preview: p.title, at: p.client_approved_at,
      actions: `<button class="sb" data-lock="${p.id}">Lock & provision</button>`,
    }));
    return rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  }

  function editor(seed: any = {}) {
    const bp = seed.blueprint || {};
    const opts = packages.map((p) => `<option value="${p.slug}" ${seed.package_type === p.slug ? 'selected' : ''}>${esc(p.name)} · $${p.min}–$${p.max}</option>`).join('');
    return `<form class="grid gap-3" id="bpform"><div class="num">${seed.id ? 'Blueprint #' + seed.id : 'New Blueprint'}${seed.ai ? ' · AI draft — review every line' : ''}</div>
      <div class="grid grid-cols-2 gap-3"><label>Client email *<input name="email" type="email" required value="${esc(seed.email || '')}"/></label><label>Name<input name="name" value="${esc(seed.name || '')}"/></label></div>
      <label>Title *<input name="title" required value="${esc(seed.title || '')}"/></label>
      <label>Package<select name="package_type">${opts}</select></label>
      <div class="grid grid-cols-2 gap-3"><label>Amount USD *<input name="amount" type="number" min="1" required value="${seed.amount || ''}"/></label><label>Timeline<input name="timeline" value="${esc(seed.timeline || '')}"/></label></div>
      <p class="mut text-xs" id="bpplan"></p>
      <label>Summary<textarea name="summary" rows="3">${esc(bp.summary || '')}</textarea></label>
      <label>Goals (one per line)<textarea name="goals" rows="3">${esc((bp.goals || []).join('\n'))}</textarea></label>
      <label>Features (name | must/should/could | detail)<textarea name="features" rows="4">${esc((bp.features || []).map((f: any) => `${f.name} | ${f.priority} | ${f.detail}`).join('\n'))}</textarea></label>
      <label>Milestones (title | days)<textarea name="milestones" rows="4">${esc((bp.milestones || []).map((m: any) => `${m.title} | ${m.days || 0}`).join('\n'))}</textarea></label>
      <label>Out of scope (one per line)<textarea name="out_of_scope" rows="2">${esc((bp.out_of_scope || []).join('\n'))}</textarea></label>
      <label>Open questions (one per line)<textarea name="open_questions" rows="2">${esc((bp.open_questions || []).join('\n'))}</textarea></label>
      <input type="hidden" name="quote_id" value="${seed.quote_id || ''}"/><input type="hidden" name="lead_id" value="${seed.lead_id || ''}"/><input type="hidden" name="id" value="${seed.id || ''}"/>
      <div class="flex flex-wrap gap-2"><button class="btn" type="submit" data-act="save">Save draft</button><button class="btn btn-ghost" type="button" data-act="send">Send to client</button><button type="button" class="btn btn-ghost" data-x>Close</button></div></form>`;
  }

  function readBlueprint(f: FormData) {
    const lines = (k: string) => String(f.get(k) || '').split('\n').map((s) => s.trim()).filter(Boolean);
    const features = lines('features').map((line) => {
      const [name, priority, ...rest] = line.split('|').map((s) => s.trim());
      return { name, priority: priority || 'should', detail: rest.join(' | ') };
    });
    const milestones = lines('milestones').map((line) => {
      const [title, days] = line.split('|').map((s) => s.trim());
      return { title, days: Number(days) || 0, deliverable: '' };
    });
    return {
      summary: String(f.get('summary') || ''),
      goals: lines('goals'),
      features,
      milestones,
      out_of_scope: lines('out_of_scope'),
      open_questions: lines('open_questions'),
      stack: { hosting: 'Client-owned: the client chooses the host' },
    };
  }

  function previewPlan(amount: number) {
    const plan = paymentPlanFor(amount, paymentPlans);
    const amounts = splitAmounts(amount, plan.parts);
    return `${plan.plan === 'three' ? '3-part' : '2-part'}: ` + plan.parts.map((p: any, i: number) => `${p.kind} ${p.pct}% ($${amounts[i]})`).join(' · ');
  }

  const VVT: any = {
    inbox() {
      const rows = inboxRows();
      return head('Triage inbox', 'New leads, briefs, and blueprints waiting on you') + `<table class="adm"><tr><th>Type</th><th>Who</th><th>Preview</th><th>When</th><th></th></tr>${rows.map((r) => `<tr><td class="num">${esc(r.kind)}</td><td>${esc(r.who)}</td><td class="mut">${esc(String(r.preview).slice(0, 140))}</td><td>${dt(r.at)}</td><td>${r.actions}</td></tr>`).join('') || '<tr><td colspan="5"><div class="empty !p-6">Inbox is clear.</div></td></tr>'}</table>`;
    },
    blueprints() {
      const rows = (D().proposals || []).filter((p: any) => p.kind === 'blueprint');
      return head('Blueprints', 'A blueprint is a proposal. Nothing is billed until both sides sign.', `<button class="btn btn-sm" id="bpnew">New Blueprint</button>`) +
        `<table class="adm"><tr><th>#</th><th>Client</th><th>Title</th><th>Version</th><th>Amount</th><th>Sign-off</th><th></th></tr>${rows.map((p: any) => `<tr><td class="num">${p.id}</td><td>${esc(p.email)}</td><td>${esc(p.title)}</td><td class="num">v${p.version || 1} · ${esc(p.status)}</td><td>${usd(p.amount)}</td><td class="num">You ${light(p.client_approved_at)} · Valetrace ${light(p.admin_locked_at)}</td><td class="flex gap-1"><button class="sb" data-bped="${p.id}">Edit</button>${p.status === 'draft' ? `<button class="sb" data-bpsend="${p.id}">Send</button>` : ''}${p.status === 'sent' || p.status === 'client_approved' ? `<button class="sb" data-lock="${p.id}">Lock</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="7"><div class="empty !p-6">No blueprints yet. Draft one from a brief.</div></td></tr>'}</table>`;
    },
    projects() {
      if (x.openPid) return head('Project', code(x.openPid), `<button class="sb" id="allproj">All projects</button>`) + `<div id="room" class="card">Loading workspace…</div>`;
      const d = D();
      return head('Projects', `${d.projects.length} workspaces`, `<button class="sb" id="upnow" type="button">Check uptime</button>`) +
        `<div class="grid md:grid-cols-2 gap-3">${d.projects.map((p: any) => {
          const ms = (d.milestones || []).filter((m: any) => m.project_id === p.id && !m.done)[0];
          const open = (d.invoices || []).filter((i: any) => i.project_id === p.id && i.status === 'open').reduce((s: number, i: any) => s + (i.amount || 0), 0);
          return `<button class="card text-left" data-open="${p.id}" type="button"><div class="num">${code(p.id)} · ${esc(p.email)}</div><h2 class="text-xl font-semibold tracking-tight mt-1">${esc(p.name)}</h2><div class="mt-3 h-1.5" style="background:var(--line2)"><div class="h-full" style="width:${p.progress || 0}%;background:var(--sig)"></div></div><p class="mut text-sm mt-2">${esc(p.status)} · ${ms ? esc(ms.title) : 'No open milestone'} · open ${usd(open)}</p></button>`;
        }).join('') || '<div class="empty">No projects yet. They appear when a blueprint is signed by both sides.</div>'}</div>`;
    },
    capacity() { return head('Capacity', 'Coming in Phase 3') + '<div class="empty">The 12-week load view arrives with the capacity pass.</div>'; },
    changes() { return head('Change requests', 'Coming in Phase 3') + '<div class="empty">Change requests show up here once a client sends one from the room.</div>'; },
    referrals() { return head('Referrals', 'Coming in Phase 3') + '<div class="empty">Referral credits stay manual. The table arrives with the growth pass.</div>'; },
  };

  function workspace(bundle: any) {
    const p = bundle.project || {};
    const tabs = [['blueprint', 'Blueprint'], ['signoff', 'Sign-off'], ['milestones', 'Milestones'], ['build', 'Build log'], ['checks', 'Checks'], ['qa', 'QA'], ['mobile', 'Mobile'], ['invoices', 'Invoices'], ['files', 'Files'], ['messages', 'Messages'], ['ai', 'Client AI'], ['github', 'GitHub'], ['status', 'Status']];
    const later = ['build', 'checks', 'qa', 'mobile'];
    let body = '';
    if (later.includes(sub)) body = `<div class="empty">Coming in Phase 2. ${W().config ? 'GitHub and QA controls land on the next branch.' : ''}</div>`;
    else if (sub === 'blueprint') body = `<pre class="whitespace-pre-wrap text-sm">${esc(JSON.stringify(bundle.blueprint || bundle.proposal?.scope || {}, null, 2))}</pre>`;
    else if (sub === 'signoff') body = `<p class="num">Provisioned ${esc(p.provisioned_at || 'not yet')}</p><table class="adm mt-3"><tr><th>What</th><th>Who</th><th>When</th></tr>${(bundle.approvals || []).map((a: any) => `<tr><td>${esc(a.what)}</td><td>${esc(a.actor)}</td><td>${dt(a.created_at)}</td></tr>`).join('')}</table><button class="sb mt-3" id="retryprov">Retry provision</button>`;
    else if (sub === 'milestones') body = (bundle.milestones || []).map((m: any) => `<div class="flex gap-2 items-center py-2 border-t text-sm" style="border-color:var(--line)" data-pid="${p.id}"><label class="flex gap-2 items-center flex-1"><input type="checkbox" class="!w-4 mst" data-mid="${m.id}" ${m.done ? 'checked' : ''}/> ${esc(m.title)} <span class="num">${esc(m.state || '')}</span></label><input type="date" class="mdue !w-[8.5rem] !py-1 text-xs" data-mid="${m.id}" value="${esc(m.due || '')}"/><button class="sb mdel" data-mid="${m.id}">${ic('Trash2', 13)}</button></div>`).join('') + `<form class="madd flex gap-2 mt-2" data-pid="${p.id}"><input name="title" placeholder="Add milestone" class="!py-2 text-sm" required/><button class="sb">Add</button></form>`;
    else if (sub === 'invoices') {
      const plan = paymentPlanFor(bundle.proposal?.amount || 0, paymentPlans);
      const amounts = splitAmounts(bundle.proposal?.amount || 0, plan.parts);
      body = `<p class="num mb-3">${previewPlan(bundle.proposal?.amount || 0)}</p><table class="adm"><tr><th>Item</th><th>Amount</th><th>Status</th><th></th></tr>${(bundle.invoices || []).map((i: any) => `<tr><td>${esc(i.label)}</td><td>${usd(i.amount)}</td><td class="num">${esc(i.status)}</td><td>${i.status === 'open' ? `<button class="sb" data-paid="${i.id}">Mark paid</button> <button class="sb" data-void="${i.id}">Void</button>` : ''}</td></tr>`).join('')}</table><form class="invf flex flex-wrap gap-2 mt-4" data-pid="${p.id}"><input name="label" placeholder="Label" required class="!w-60 !py-2 text-sm"/><input name="amount" type="number" min="1" required class="!w-36 !py-2 text-sm"/><button class="sb">Issue invoice</button></form><p class="mut text-xs mt-2">Split amounts: ${amounts.map((n: number) => usd(n)).join(' / ')}</p>`;
    }
    else if (sub === 'files') body = (bundle.files || []).map((f: any) => `<div class="py-2 border-t text-sm" style="border-color:var(--line)">${esc(f.name)}</div>`).join('') + `<form class="fup flex gap-2 mt-2" data-pid="${p.id}"><input type="file" name="file" required class="!py-1.5 text-xs"/><button class="sb">Upload</button></form>`;
    else if (sub === 'messages') body = `<div class="grid gap-2 max-h-60 overflow-auto">${(bundle.messages || []).map((m: any) => `<div class="p-2.5 text-sm" style="background:var(--bg2)"><div class="num">${esc(m.author)} · ${dt(m.created_at)}</div>${esc(m.body)}</div>`).join('')}</div><form class="msg flex gap-2 mt-2" data-pid="${p.id}"><input name="body" placeholder="Reply to client…" required class="!py-2 text-sm"/><button class="sb">Send</button></form>`;
    else if (sub === 'ai') body = `<p class="num">${bundle.aiCount || 0} concierge messages on this project.</p>`;
    else if (sub === 'github') body = `<p class="num">Status ${esc(p.github_status || 'not_configured')}</p><p class="mt-2">${esc(p.github_repo || 'No repository linked yet.')}</p><p class="mut text-sm mt-2">Create, link, and invite controls arrive with the GitHub pass. Provisioning still succeeds without them.</p>`;
    else body = `<div class="flex gap-2 items-center" data-pid="${p.id}"><select class="pst !w-auto !py-2">${['kickoff', 'design', 'build', 'qa', 'launched', 'paused'].map((s) => `<option ${s === p.status ? 'selected' : ''}>${s}</option>`).join('')}</select><input class="psu !w-56 !py-2" placeholder="Staging URL" value="${esc(p.staging_url || '')}"/><button class="sb psave">Save</button></div>`;
    return `<div class="grid lg:grid-cols-[180px_minmax(0,1fr)] gap-4"><nav class="grid gap-1 content-start">${tabs.map(([k, l]) => `<button class="sb text-left" data-sub="${k}" ${sub === k ? 'aria-current="page"' : ''}>${l}</button>`).join('')}</nav><div>${body}</div></div>`;
  }

  const BVT: any = {
    async projects() {
      document.querySelectorAll<HTMLElement>('[data-open]').forEach((b) => b.onclick = () => { x.openPid = Number(b.dataset.open); history.replaceState(null, '', '#projects/' + x.openPid); x.render(); });
      document.getElementById('allproj')?.addEventListener('click', () => { x.openPid = 0; history.replaceState(null, '', '#projects'); x.render(); });
      if (!x.openPid) return;
      try { room = await api('vt/project/' + x.openPid); } catch (e: any) { toast(e.message); return; }
      const host = document.getElementById('room'); if (!host) return;
      const paint = () => {
        host.innerHTML = workspace(room);
        host.querySelectorAll<HTMLElement>('[data-sub]').forEach((b) => b.onclick = () => { sub = b.dataset.sub || 'blueprint'; paint(); });
        x.afterRoom?.();
      };
      paint();
      document.getElementById('retryprov')?.addEventListener('click', async () => { try { await api('vt/provision/' + room.proposal.id, {}); toast('Provision checked'); load(); } catch (e: any) { toast(e.message); } });
    },
    inbox() {
      document.querySelectorAll<HTMLElement>('[data-aiq],[data-ail]').forEach((b) => {
        if ((b as any)._vt) return; (b as any)._vt = 1;
        b.onclick = async () => {
          try {
            const j = await api('vt/copilot', { quote_id: Number(b.dataset.aiq) || null, lead_id: Number(b.dataset.ail) || null });
            const q = (D().quotes || []).find((item: any) => String(item.id) === b.dataset.aiq) || {};
            const l = (D().leads || []).find((item: any) => String(item.id) === b.dataset.ail) || {};
            openEditor({ ...j.draft, email: q.email || l.email, name: q.name || l.name, quote_id: q.id, lead_id: l.id, ai: true, blueprint: j.draft.blueprint });
          } catch (e: any) { toast(e.message); }
        };
      });
      document.querySelectorAll<HTMLElement>('[data-qual]').forEach((b) => b.onclick = async () => { await api('lead/' + b.dataset.qual, { stage: 'qualified' }); toast('Marked qualified'); load(); });
      document.querySelectorAll<HTMLElement>('[data-lock]').forEach((b) => b.onclick = async () => { try { const j = await api('vt/blueprint/' + b.dataset.lock + '/lock', {}); toast(j.state === 'provisioned' ? 'Workspace ready' : 'Blueprint locked'); load(); } catch (e: any) { toast(e.message); } });
    },
    blueprints() {
      document.getElementById('bpnew')?.addEventListener('click', () => openEditor({ package_type: 'launch-site' }));
      document.querySelectorAll<HTMLElement>('[data-bped]').forEach((b) => b.onclick = () => {
        const p = (D().proposals || []).find((item: any) => String(item.id) === b.dataset.bped);
        let blueprint = {};
        try { blueprint = p.blueprint_json ? JSON.parse(p.blueprint_json) : {}; } catch { blueprint = {}; }
        openEditor({ ...p, blueprint });
      });
      document.querySelectorAll<HTMLElement>('[data-bpsend]').forEach((b) => b.onclick = async () => { try { await api('vt/blueprint/' + b.dataset.bpsend + '/send', {}); toast('Blueprint sent'); load(); } catch (e: any) { toast(e.message); } });
      document.querySelectorAll<HTMLElement>('[data-lock]').forEach((b) => b.onclick = async () => { try { await api('vt/blueprint/' + b.dataset.lock + '/lock', {}); toast('Locked'); load(); } catch (e: any) { toast(e.message); } });
    },
  };

  async function saveBlueprint(f: FormData, act = 'save') {
    const id = String(f.get('id') || '');
    const payload = {
      email: f.get('email'), name: f.get('name'), title: f.get('title'), package_type: f.get('package_type'),
      amount: Number(f.get('amount')), timeline: f.get('timeline'), quote_id: f.get('quote_id') || null, lead_id: f.get('lead_id') || null,
      blueprint: readBlueprint(f),
    };
    const saved = id ? await api('vt/blueprint/' + id, payload) : await api('vt/blueprint', payload);
    if (act === 'send') await api('vt/blueprint/' + (saved.id || id) + '/send', {});
    toast(act === 'send' ? 'Blueprint sent' : 'Draft saved');
  }
  function openEditor(seed: any) {
    modal(editor(seed), async (f) => saveBlueprint(f, 'save'));
    document.querySelector<HTMLButtonElement>('#bpform [data-act="send"]')?.addEventListener('click', async () => {
      try {
        await saveBlueprint(new FormData(document.getElementById('bpform') as HTMLFormElement), 'send');
        document.getElementById('modal')?.classList.add('hidden');
        await load();
      } catch (e: any) { toast(e.message); }
    });
    const amount = document.querySelector<HTMLInputElement>('#bpform [name=amount]');
    const plan = document.getElementById('bpplan');
    const paint = () => { if (plan && amount) plan.textContent = previewPlan(Number(amount.value) || 0); };
    amount?.addEventListener('input', paint); paint();
  }

  return { VVT, BVT, previewPlan };
}
