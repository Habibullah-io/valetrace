import { json, rateLimit, rand, sha, clip, isEmail, notify, cleanName, session } from './util.js';
import { voiceProvider, voiceReady, createVoiceSession, summarize, sessionConfig, textComplete } from './ai/providers.js';
import { validateToolCall } from './ai/tools.js';
import { STUDIO_KB, rankEntries } from './ai/kb.js';
import { allowedAmounts, ungroundedClaims } from './ai/guard.js';
import { packages, carePlans, rates } from '../../src/data/site.ts';

const bad = (message, status = 400) => json({ ok: false, error: message }, status);
const missing = (error) => /no such (table|column)/i.test(String(error?.message || error));

function db(env) {
  return {
    async first(sql, ...args) {
      try { return await env.DB.prepare(sql).bind(...args).first(); }
      catch (error) { if (missing(error)) return undefined; throw error; }
    },
    async all(sql, ...args) {
      try { return (await env.DB.prepare(sql).bind(...args).all()).results || []; }
      catch (error) { if (missing(error)) return []; throw error; }
    },
    async run(sql, ...args) {
      try { return await env.DB.prepare(sql).bind(...args).run(); }
      catch (error) { if (missing(error)) return null; throw error; }
    },
  };
}

export function agendaFor(kind) {
  if (kind === 'project') return ['Confirm what you want to see', 'Walk the demo', 'Capture questions and change requests', 'Agree what Hameed will confirm in writing'];
  return ['What you want to build', 'Published services and price ranges', 'How a project runs', 'The next written step'];
}

export function pricingSnapshot() {
  return {
    currency: 'USD',
    packages: packages.map((item) => ({ name: item.name, slug: item.slug, min: item.min, max: item.max, timeline: item.timeline })),
    care: carePlans.map((item) => ({ name: item.name, min: item.min })),
    hourly: rates.hourly,
    note: 'These are published ranges. The final number is a written proposal.',
  };
}

async function kbEntries(env, projectId) {
  const rows = await db(env).all('SELECT slug, type, title, body, source, project_id FROM kb_entries WHERE project_id IN (0, ?) ORDER BY updated_at DESC LIMIT 200', projectId || 0);
  return [...STUDIO_KB, ...rows];
}

async function spendBlocksVoice(env) {
  if (!env.KV) return false;
  const day = new Date().toISOString().slice(0, 10);
  const used = Number(await env.KV.get(`meet:spend:${day}`) || 0);
  const cap = Number(env.MEET_DAILY_CENTS || 5000);
  return used >= cap;
}

async function rememberSpend(env, cents) {
  if (!env.KV || !cents) return;
  const day = new Date().toISOString().slice(0, 10);
  const key = `meet:spend:${day}`;
  const used = Number(await env.KV.get(key) || 0);
  await env.KV.put(key, String(used + cents), { expirationTtl: 40 * 86400 });
}

async function openMeeting(env, fields) {
  const store = db(env);
  const created = await store.first(
    'INSERT INTO ai_meeting_meta (kind, project_id, booking_id, invite_id, provider, model, voice, consent_at, agenda_json, secret_hash, started_at) VALUES (?,?,?,?,?,?,?,?,?,?,CURRENT_TIMESTAMP) RETURNING meeting_id',
    fields.kind, fields.project_id, fields.booking_id, fields.invite_id, fields.provider, fields.model, fields.voice, fields.consent_at, JSON.stringify(fields.agenda || []), fields.secret_hash,
  );
  return created?.meeting_id || null;
}

async function secretOk(req, body, meeting) {
  const given = req.headers.get('x-meeting-secret') || body?.secret || body?.meetingSecret || '';
  if (!meeting?.secret_hash || !given) return false;
  const hash = await sha(String(given));
  const left = String(hash);
  const right = String(meeting.secret_hash);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

export async function publicMeet(p, m, req, env, ip, readBody) {
  try {
    if (!p.startsWith('meet/')) return null;
    if (!env.DB) return json({ ok: false, error: 'Meetings are temporarily unavailable.' }, 503);
    const action = p.slice(5);
    if (action === 'start' && m === 'POST') return await startMeeting(req, env, ip, readBody);
    if (action === 'tool' && m === 'POST') return await runTool(req, env, readBody);
    if (action === 'message' && m === 'POST') return await saveMessage(req, env, readBody);
    if (action === 'end' && m === 'POST') return await endMeeting(req, env, readBody);
    if (action === 'reply' && m === 'POST') return await replyMeeting(req, env, readBody);
    return null;
  } catch (error) {
    console.error('meet', error);
    return json({ ok: false, error: 'Meetings are temporarily unavailable.' }, 503);
  }
}

async function startMeeting(req, env, ip, readBody) {
  if (!(await rateLimit(env, `meet:${ip}`, 8, 3600))) return bad('Too many meeting attempts. Please wait and try again.', 429);
  if (env.KV) {
    const key = `meet:starts:${new Date().toISOString().slice(0, 10)}:${ip}`;
    const used = Number(await env.KV.get(key) || 0);
    if (used >= 20) return bad('Too many meeting attempts. Please wait and try again.', 429);
    await env.KV.put(key, String(used + 1), { expirationTtl: 172800 });
  } else if (!(await rateLimit(env, `meetday:${ip}`, 20, 86400))) return bad('Too many meeting attempts. Please wait and try again.', 429);
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid meeting request'); }
  if (!body.consent?.ai) return bad('Confirm that you understand Alex is an AI before the meeting starts.');
  const kind = ['discovery', 'scheduled', 'project'].includes(body.kind) ? body.kind : 'discovery';
  const store = db(env);
  let invite = null;
  let booking = null;
  if (body.invite) {
    invite = await store.first('SELECT * FROM meeting_invites WHERE token_hash=?', await sha(String(body.invite)));
    if (!invite) return bad('This meeting link is invalid.', 403);
    if (invite.revoked_at) return bad('This meeting link has been revoked.', 403);
    if (Date.parse(invite.expires_at) < Date.now()) return bad('This meeting link has expired.', 403);
    if (invite.single_use && invite.used_at) return bad('This meeting link has already been used.', 403);
  }
  if (body.token) {
    booking = await store.first('SELECT id, slot, status, name, topic FROM bookings WHERE join_token_hash=?', await sha(String(body.token)));
    if (!booking) booking = await store.first('SELECT b.id, b.slot, b.status, b.name, b.topic FROM bookings b JOIN booking_join j ON j.booking_id=b.id WHERE j.join_token_hash=?', await sha(String(body.token)));
    if (!booking || booking.status === 'cancelled') return bad('This meeting link is invalid.', 403);
  }
  let projectId = invite?.project_id || null;
  if (!projectId && body.project) {
    try {
      const who = await session(req, env);
      const { projectVisible } = await import('./phases.js');
      if (who && await projectVisible(env, who.user_id, Number(body.project))) projectId = Number(body.project);
    } catch { projectId = null; }
  }
  const secret = rand(24);
  const voiceBlocked = await spendBlocksVoice(env);
  const voice = voiceBlocked ? { provider: 'text', reason: 'The daily voice allowance is used up. This meeting continues in text.', sessionConfig: sessionConfig(env) } : await createVoiceSession(env);
  const meetingId = await openMeeting(env, {
    kind: invite ? 'project' : (booking ? 'scheduled' : kind),
    project_id: projectId,
    booking_id: booking?.id || null,
    invite_id: invite?.id || null,
    provider: voice.provider,
    model: voice.model || voice.sessionConfig?.model || '',
    voice: voice.voice || '',
    consent_at: body.consent.transcript ? new Date().toISOString() : null,
    agenda: agendaFor(invite ? 'project' : kind),
    secret_hash: await sha(secret),
  });
  if (!meetingId) return bad('Meeting storage is not ready yet. Apply migration 0015_meetings_v2.', 503);
  if (invite?.single_use) await store.run('UPDATE meeting_invites SET used_at=CURRENT_TIMESTAMP WHERE id=? AND used_at IS NULL', invite.id);
  if (!body.consent.transcript) await store.run("INSERT INTO meeting_transcript (id, meeting_id, role, text, kind) VALUES (?,?,?,?,?)", `local-${meetingId}`, meetingId, 'system', 'Visitor chose not to store this transcript.', 'system');
  return json({
    ok: true,
    meetingId,
    agenda: agendaFor(invite ? 'project' : kind),
    provider: voice.provider,
    ephemeralToken: voice.ephemeralToken || null,
    sessionConfig: voice.sessionConfig,
    textOnly: voice.provider === 'text',
    reason: voice.reason || '',
    meetingSecret: secret,
    caps: { maxMinutes: invite || kind === 'project' ? 60 : 30, warnBeforeMinutes: 2 },
  });
}

async function loadMeeting(env, meetingId) {
  const id = Number(meetingId);
  if (!id) return null;
  const store = db(env);
  const meta = await store.first('SELECT * FROM ai_meeting_meta WHERE meeting_id=?', id);
  if (meta) return meta;
  return store.first('SELECT meeting_id, kind, project_id, provider FROM ai_meeting_meta WHERE meeting_id=?', id);
}

async function runTool(req, env, readBody) {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid tool call'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  const parsed = validateToolCall(body.name, body.args);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 422);
  const store = db(env);
  if (parsed.args && body.name === 'search_kb') {
    const hits = rankEntries(await kbEntries(env, meeting.project_id), parsed.args.query);
    return json({ ok: true, entries: hits.map((hit) => ({ id: hit.slug, title: hit.title, body: hit.body, type: hit.type })) });
  }
  if (body.name === 'get_pricing') return json({ ok: true, pricing: pricingSnapshot(), cites: ['studio-prices'] });
  if (body.name === 'get_project_status') {
    const project = meeting.project_id ? await store.first('SELECT id, name, status FROM projects WHERE id=?', meeting.project_id) : null;
    if (!project) return json({ ok: true, status: 'No project is attached to this meeting.', cites: [] });
    return json({ ok: true, project: { id: project.id, name: project.name, status: project.status }, cites: [`status-${project.id}`] });
  }
  if (body.name === 'add_note') {
    await store.run('INSERT INTO meeting_notes (meeting_id, type, text, kb_ref, severity) VALUES (?,?,?,?,?)', meeting.meeting_id, parsed.args.type, parsed.args.text, parsed.args.kb_ref || null, parsed.args.severity || null);
    return json({ ok: true, note: parsed.args });
  }
  if (body.name === 'demo_step') {
    const playbook = meeting.project_id ? await store.first('SELECT steps_json, demo_url, origin, transport FROM demo_playbooks WHERE project_id=?', meeting.project_id) : null;
    let steps = [];
    try { steps = JSON.parse(playbook?.steps_json || '[]'); } catch { steps = []; }
    const step = steps.find((item) => item.id === parsed.args.step_id) || null;
    await store.run('INSERT INTO meeting_actions (meeting_id, step_id, action_json, applied, reason) VALUES (?,?,?,?,?)', meeting.meeting_id, parsed.args.step_id || '', JSON.stringify(step || parsed.args), step ? 1 : 0, step ? 'playbook' : 'No matching playbook step');
    if (!step) return json({ ok: true, applied: false, reason: 'No demo of that is in the playbook yet.', note: 'feature_request' });
    return json({ ok: true, applied: true, step, origin: playbook.origin, transport: playbook.transport || 'iframe' });
  }
  if (body.name === 'capture_contact') {
    const email = isEmail(parsed.args.email) ? String(parsed.args.email).trim().toLowerCase() : '';
    const name = cleanName(parsed.args.name || '') || '';
    if (email && (meeting.kind === 'discovery' || meeting.kind === 'scheduled')) {
      const idem = 'meet:' + meeting.meeting_id;
      const existing = await store.first('SELECT id FROM leads WHERE idem_key=?', idem);
      let leadId = existing?.id;
      if (!leadId) {
        const row = await store.first("INSERT INTO leads (name, email, source, idem_key, stage, note) VALUES (?,?, 'alex_meeting', ?, 'new', ?) RETURNING id", name, email, idem, clip(parsed.args.intent, 500));
        leadId = row?.id;
      }
      if (leadId) await store.run('UPDATE ai_meeting_meta SET lead_id=? WHERE meeting_id=?', leadId, meeting.meeting_id);
    }
    return json({ ok: true, captured: !!email });
  }
  if (body.name === 'read_screen_result') {
    await store.run('INSERT INTO meeting_actions (meeting_id, step_id, action_json, applied, reason) VALUES (?,?,?,?,?)', meeting.meeting_id, 'read_screen', JSON.stringify(parsed.args), 1, 'client');
    return json({ ok: true });
  }
  if (body.name === 'propose_followup') {
    await store.run("INSERT INTO followup_queue (meeting_id, channel, subject, body, status) VALUES (?,?,?,?,'pending')", meeting.meeting_id, 'email', parsed.args.subject, parsed.args.body);
    return json({ ok: true, status: 'pending' });
  }
  if (body.name === 'end_meeting') return json({ ok: true, ended: true });
  return bad('Unknown tool', 422);
}

async function saveMessage(req, env, readBody) {
  let body = {};
  try { body = await readBody(req, 20000); } catch { return bad('Invalid transcript item'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  if (!meeting.consent_at) return json({ ok: true, stored: false });
  const id = clip(body.id || rand(8), 80);
  const text = clip(body.text, 4000);
  if (!text) return bad('Empty transcript item');
  const existing = await db(env).first('SELECT id FROM meeting_transcript WHERE id=?', id);
  if (!existing) {
    await db(env).run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, cites, kind) VALUES (?,?,?,?,?,?)', id, meeting.meeting_id, clip(body.role, 20) || 'user', text, JSON.stringify(body.cites || []), clip(body.kind, 20) || 'text');
    const flagged = ungroundedClaims(text, { amounts: allowedAmounts(packages, [rates.hourly, ...carePlans.map((item) => item.min)]) });
    if (body.role === 'assistant' && flagged.flagged) {
      await db(env).run('INSERT INTO meeting_notes (meeting_id, type, text, severity) VALUES (?,?,?,?)', meeting.meeting_id, 'question', `Price or date check flagged: ${[...flagged.money, ...flagged.dates].join(', ')}`, 'high');
    }
  }
  return json({ ok: true, stored: true, id });
}

async function endMeeting(req, env, readBody) {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid end request'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  if (meeting.ended_at) {
    let parsed = {};
    try { parsed = JSON.parse(meeting.summary_json || '{}'); } catch { parsed = {}; }
    return json({ ok: true, summary: parsed, cost_cents: meeting.cost_cents || 0, followup: 'pending' });
  }
  const lines = await db(env).all('SELECT role, text FROM meeting_transcript WHERE meeting_id=? ORDER BY created_at', meeting.meeting_id);
  const transcript = lines.map((line) => `${line.role}: ${line.text}`).join('\n');
  const summary = await summarize(env, transcript);
  let parsed = null;
  try { parsed = JSON.parse(summary.text.slice(summary.text.indexOf('{'), summary.text.lastIndexOf('}') + 1)); } catch { parsed = { summary: summary.text || 'Summary unavailable.', sentiment: 'neutral' }; }
  const cap = meeting.kind === 'project' || meeting.kind === 'handover' ? 60 : 30;
  const started = Date.parse(meeting.started_at || '') || Date.now();
  const minutes = Math.min(cap, Math.max(0, (Date.now() - started) / 60000));
  const cost = Math.round(minutes * 8);
  await db(env).run('UPDATE ai_meeting_meta SET summary_json=?, sentiment=?, minutes=?, cost_cents=?, ended_at=CURRENT_TIMESTAMP, provider=? WHERE meeting_id=?', JSON.stringify(parsed).slice(0, 8000), parsed.sentiment || 'neutral', minutes, cost, meeting.provider, meeting.meeting_id);
  await rememberSpend(env, cost);
  if (parsed.followup_email) {
    await db(env).run("INSERT INTO followup_queue (meeting_id, channel, subject, body, status) VALUES (?,?,?,?,'pending')", meeting.meeting_id, 'email', 'Your Valetrace meeting', String(parsed.followup_email).slice(0, 4000));
  }
  await db(env).run("DELETE FROM meeting_transcript WHERE created_at < datetime('now', '-12 months')");
  return json({ ok: true, summary: parsed, cost_cents: cost, followup: 'pending' });
}

async function replyMeeting(req, env, readBody) {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid reply'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  const text = clip(body.text, 2000);
  if (!text) return bad('Empty message');
  const store = db(env);
  await store.run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, kind) VALUES (?,?,?,?,?)', 'u-' + rand(6), meeting.meeting_id, 'user', text, 'text');
  const history = (await store.all('SELECT role, text FROM meeting_transcript WHERE meeting_id=? ORDER BY created_at DESC LIMIT 20', meeting.meeting_id)).reverse();
  const messages = history.map((line) => ({ role: line.role === 'assistant' ? 'assistant' : 'user', content: line.text }));
  const cites = [];
  let say = '';
  for (let round = 0; round < 4; round++) {
    const result = await textComplete(env, { system: sessionConfig(env).instructions, messages });
    let parsed = null;
    try { parsed = JSON.parse(result.text); } catch { parsed = null; }
    if (parsed && parsed.tool === 'search_kb') {
      const hits = rankEntries(await kbEntries(env, meeting.project_id), parsed.args?.query || text);
      cites.push(...hits.map((hit) => hit.slug));
      messages.push({ role: 'user', content: 'Tool result: ' + JSON.stringify(hits.map((hit) => ({ id: hit.slug, title: hit.title }))) });
      continue;
    }
    say = (parsed && parsed.say) || result.text || "I'll confirm that with our engineering team.";
    break;
  }
  if (/will you build|do you build|build my app/i.test(text)) say = "No, our engineering team builds it. I take meetings and pass your notes to them.";
  const flagged = ungroundedClaims(say, { amounts: allowedAmounts(packages, [rates.hourly, ...carePlans.map((item) => item.min)]) });
  if (flagged.flagged) {
    await store.run('INSERT INTO meeting_notes (meeting_id, type, text, severity) VALUES (?,?,?,?)', meeting.meeting_id, 'question', `Price or date check flagged: ${[...flagged.money, ...flagged.dates].join(', ')}`, 'high');
    say = "I'll confirm that figure with our engineering team.";
  }
  await store.run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, cites, kind) VALUES (?,?,?,?,?,?)', 'a-' + rand(6), meeting.meeting_id, 'assistant', clip(say, 4000), JSON.stringify(cites), 'text');
  return json({ ok: true, text: say, cites, notes: [] });
}

export async function adminMeet(a, seg, m, req, env, readBody) {
  if (!a.startsWith('meetings') && !a.startsWith('kb') && !a.startsWith('playbooks') && !a.startsWith('invites') && !a.startsWith('followups')) return null;
  const store = db(env);
  if (a === 'meetings' && m === 'GET') {
    const rows = await store.all('SELECT meeting_id, kind, project_id, provider, sentiment, minutes, cost_cents, ended_at, consent_at FROM ai_meeting_meta ORDER BY meeting_id DESC LIMIT 100');
    return json({ ok: true, meetings: rows });
  }
  if (seg[1] === 'meetings' && seg[2] && m === 'GET') {
    const id = Number(seg[2]);
    return json({
      ok: true,
      meeting: await store.first('SELECT * FROM ai_meeting_meta WHERE meeting_id=?', id),
      transcript: await store.all('SELECT role, text, cites, kind, created_at FROM meeting_transcript WHERE meeting_id=? ORDER BY created_at', id),
      notes: await store.all('SELECT * FROM meeting_notes WHERE meeting_id=? ORDER BY id', id),
      actions: await store.all('SELECT * FROM meeting_actions WHERE meeting_id=? ORDER BY id', id),
      followups: await store.all('SELECT * FROM followup_queue WHERE meeting_id=? ORDER BY id', id),
    });
  }
  if (seg[1] === 'meetings' && seg[2] === 'delete' && m === 'POST') {
    const body = await readBody(req);
    await store.run('DELETE FROM meeting_transcript WHERE meeting_id=?', Number(body.meetingId));
    await store.run('DELETE FROM meeting_notes WHERE meeting_id=?', Number(body.meetingId));
    return json({ ok: true });
  }
  if (a === 'kb' && m === 'POST') {
    const body = await readBody(req);
    const slug = clip(body.slug, 80);
    const title = clip(body.title, 160);
    const text = clip(body.body, 4000);
    if (!slug || !title || !text) return bad('A knowledge entry needs a slug, title and body');
    await store.run('INSERT INTO kb_entries (project_id, slug, type, title, body, source, updated_at) VALUES (?,?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(project_id, slug) DO UPDATE SET title=excluded.title, body=excluded.body, type=excluded.type, updated_at=CURRENT_TIMESTAMP', Number(body.project_id) || 0, slug, clip(body.type, 40) || 'faq', title, text, 'admin');
    return json({ ok: true });
  }
  if (a === 'kb' && m === 'GET') return json({ ok: true, entries: await store.all('SELECT id, project_id, slug, type, title, source, updated_at FROM kb_entries ORDER BY updated_at DESC LIMIT 200') });
  if (a === 'playbooks' && m === 'POST') {
    const body = await readBody(req);
    if (!body.project_id) return bad('Choose a project');
    await store.run('INSERT INTO demo_playbooks (project_id, demo_url, origin, transport, steps_json, updated_at) VALUES (?,?,?,?,?,CURRENT_TIMESTAMP) ON CONFLICT(project_id) DO UPDATE SET demo_url=excluded.demo_url, origin=excluded.origin, transport=excluded.transport, steps_json=excluded.steps_json, updated_at=CURRENT_TIMESTAMP', Number(body.project_id), clip(body.demo_url, 300), clip(body.origin, 200), clip(body.transport, 20) || 'iframe', JSON.stringify(body.steps || []).slice(0, 20000));
    return json({ ok: true });
  }
  if (a === 'invites' && m === 'GET') return json({ ok: true, invites: await store.all('SELECT id, project_id, lead_id, expires_at, single_use, used_at, revoked_at, created_at FROM meeting_invites ORDER BY id DESC LIMIT 100') });
  if (a === 'invites' && m === 'POST') {
    const body = await readBody(req);
    const token = rand(24);
    const days = Math.max(1, Math.min(30, Number(body.days) || 7));
    await store.run('INSERT INTO meeting_invites (project_id, lead_id, token_hash, expires_at, single_use, created_by) VALUES (?,?,?,?,?,?)', body.project_id || null, body.lead_id || null, await sha(token), new Date(Date.now() + days * 864e5).toISOString(), body.single_use ? 1 : 0, 'admin');
    return json({ ok: true, path: `/meet/p/${token}`, expires_in_days: days });
  }
  if (seg[1] === 'invites' && seg[2] === 'revoke' && m === 'POST') {
    const body = await readBody(req);
    await store.run('UPDATE meeting_invites SET revoked_at=CURRENT_TIMESTAMP WHERE id=?', Number(body.id));
    return json({ ok: true });
  }
  if (a === 'followups' && m === 'GET') {
    const status = new URL(req.url).searchParams.get('status');
    const rows = status ? await store.all('SELECT * FROM followup_queue WHERE status=? ORDER BY id DESC LIMIT 100', status) : await store.all('SELECT * FROM followup_queue ORDER BY id DESC LIMIT 100');
    return json({ ok: true, followups: rows });
  }
  if (seg[1] === 'followups' && seg[3] === 'approve' && m === 'POST') {
    const row = await store.first('SELECT * FROM followup_queue WHERE id=?', Number(seg[2]));
    if (!row || row.status === 'sent') return bad('Nothing to send', 404);
    const body = await readBody(req);
    const subject = clip(body.subject || row.subject, 140);
    const text = clip(body.body || row.body, 4000);
    const to = clip(body.to_email || row.to_email, 200);
    if (!isEmail(to)) return bad('Add the recipient email before sending');
    await store.run("UPDATE followup_queue SET status='approved', subject=?, body=?, to_email=?, approved_at=CURRENT_TIMESTAMP WHERE id=?", subject, text, to, row.id);
    const sent = await notify(env, subject, text, to);
    if (sent === 'sent') await store.run("UPDATE followup_queue SET status='sent', sent_at=CURRENT_TIMESTAMP WHERE id=?", row.id);
    return json({ ok: true, email: sent });
  }
  if (seg[1] === 'followups' && seg[3] === 'discard' && m === 'POST') {
    await store.run("UPDATE followup_queue SET status='discarded' WHERE id=?", Number(seg[2]));
    return json({ ok: true });
  }
  return null;
}

export { voiceReady };
