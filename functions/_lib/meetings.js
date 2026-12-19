import { json, rateLimit, rand, sha, clip, isEmail, notify, cleanName, session } from './util.js';
import { voiceProvider, voiceReady, createVoiceSession, summarize, sessionConfig, textComplete } from './ai/providers.js';
import { validateToolCall } from './ai/tools.js';
import { STUDIO_KB, rankEntries } from './ai/kb.js';
import { allowedAmounts, ungroundedClaims, moneyValue, moneyValues } from './ai/guard.js';
import { packages, carePlans, rates } from '../../src/data/site.ts';
import { ALEX_DISCLOSURE } from './ai/identity.js';
import { BIG } from './ai.js';
import { BRIEF_JSON_SCHEMA, mergeBrief, normalizeBrief, heuristicBrief, briefMessages, parseJsonLoose, briefStatus, briefProgress, polishReply, filterQuestions, dedupeItems, sanitizeExtractedBrief } from './ai/brief.js';
import { ALEX_IDENTITY } from './ai/identity.js';
import {
  LIMITS, QUOTA_MESSAGE, TIME_MESSAGE, audioResponse, budgetAllows, disclosureAudio, estimate, kvLimit,
  spendNeurons, splitForSpeech, spokenReply, synthesize, transcribe, voiceMaxMinutes, voiceSystem,
} from './ai/voice.js';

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

// --- KV meeting store -------------------------------------------------------
// Used when the D1 meeting tables are not there yet (migration 0015 not applied).
// One record per meeting holds the meta, consented transcript and voice state.
// Records without transcript consent expire after six hours.
const KV_ID = /^k[a-f0-9]{16}$/;
const kvKey = (id) => `meet:k:${id}`;
const KV_TTL = (meeting) => (meeting.consent_at ? 30 * 86400 : 6 * 3600);

async function openKvMeeting(env, fields) {
  if (!env.KV) return null;
  const id = `k${rand(8)}`;
  const record = { ...fields, meeting_id: id, started_at: new Date().toISOString(), transcript: [], notes: [], history: [], turns: 0, say: null };
  await env.KV.put(kvKey(id), JSON.stringify(record), { expirationTtl: KV_TTL(record) });
  return id;
}

async function commitKv(env, meeting) {
  const { _kv, ...record } = meeting;
  record.transcript = (record.transcript || []).slice(-300);
  record.history = (record.history || []).slice(-12);
  await env.KV.put(kvKey(meeting.meeting_id), JSON.stringify(record), { expirationTtl: KV_TTL(record) });
}

/** Voice state (recent history, turn count, the reply being spoken). */
async function voiceState(env, meeting) {
  if (meeting._kv) return { state: meeting, save: () => commitKv(env, meeting) };
  const key = `meet:v:${meeting.meeting_id}`;
  let state = null;
  try { state = env.KV ? JSON.parse(await env.KV.get(key) || 'null') : null; } catch { state = null; }
  state = state || { history: [], turns: 0, say: null };
  return { state, save: async () => { if (env.KV) await env.KV.put(key, JSON.stringify({ history: state.history.slice(-12), convo: (state.convo || []).slice(-16), turns: state.turns, say: state.say }), { expirationTtl: 6 * 3600 }); } };
}

/** Store transcript rows only with consent. Ids make retries idempotent. */
async function appendTranscript(env, meeting, rows) {
  if (!meeting.consent_at) return;
  if (meeting._kv) {
    const seen = new Set((meeting.transcript || []).map((row) => row.id));
    for (const row of rows) if (!seen.has(row.id)) meeting.transcript.push({ ...row, created_at: new Date().toISOString() });
    return;
  }
  for (const row of rows) {
    await db(env).run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, cites, kind) VALUES (?,?,?,?,?,?)', row.id, meeting.meeting_id, row.role, row.text, JSON.stringify(row.cites || []), row.kind || 'speech');
  }
}

async function addNote(env, meeting, type, text, severity) {
  if (meeting._kv) { meeting.notes.push({ type, text, severity, at: new Date().toISOString() }); return; }
  await db(env).run('INSERT INTO meeting_notes (meeting_id, type, text, severity) VALUES (?,?,?,?)', meeting.meeting_id, type, text, severity);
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
    if (action === 'reply' && m === 'POST') return await replyMeeting(req, env, readBody, ip);
    if (action === 'stream' && m === 'POST') return await streamMeeting(req, env, readBody, ip);
    if (action === 'brief' && m === 'POST') return await briefMeeting(req, env, readBody);
    if (action === 'voice/turn' && m === 'POST') return await voiceTurn(req, env, ip);
    if (action === 'voice/speak' && m === 'POST') return await voiceSpeak(req, env, ip, readBody);
    return null;
  } catch (error) {
    console.error('meet', error);
    return json({ ok: false, error: 'Meetings are temporarily unavailable.' }, 503);
  }
}

async function startMeeting(req, env, ip, readBody) {
  if (!(await rateLimit(env, `meet:${ip}`, 20, 3600))) return bad('Too many meeting attempts. Please wait and try again.', 429);
  if (env.KV) {
    const key = `meet:starts:${new Date().toISOString().slice(0, 10)}:${ip}`;
    const used = Number(await env.KV.get(key) || 0);
    if (used >= 60) return bad('Too many meeting attempts. Please wait and try again.', 429);
    await env.KV.put(key, String(used + 1), { expirationTtl: 172800 });
  } else if (!(await rateLimit(env, `meetday:${ip}`, 60, 86400))) return bad('Too many meeting attempts. Please wait and try again.', 429);
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid meeting request'); }
  if (!body.consent?.ai) return bad('Confirm that you understand Alex is a virtual guide for planning before the meeting starts.');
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
  let voice = voiceBlocked ? { provider: 'text', reason: 'The daily voice allowance is used up. This meeting continues in text.', sessionConfig: sessionConfig(env) } : await createVoiceSession(env);
  if (voice.provider === 'workers' && !(await budgetAllows(env, 900))) voice = { provider: 'text', reason: QUOTA_MESSAGE, sessionConfig: sessionConfig(env) };
  const fields = {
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
  };
  let meetingId = await openMeeting(env, fields);
  if (!meetingId && env.KV) meetingId = await openKvMeeting(env, fields);
  if (!meetingId) return bad('Meeting storage is not ready yet. Apply migration 0015_meetings_v2.', 503);
  const caps = voice.provider === 'workers'
    ? { maxMinutes: voiceMaxMinutes(env), warnBeforeMinutes: 1 }
    : { maxMinutes: invite || kind === 'project' ? 60 : 30, warnBeforeMinutes: 2 };
  if (invite?.single_use) await store.run('UPDATE meeting_invites SET used_at=CURRENT_TIMESTAMP WHERE id=? AND used_at IS NULL', invite.id);
  if (!body.consent.transcript && typeof meetingId === 'number') await store.run("INSERT INTO meeting_transcript (id, meeting_id, role, text, kind) VALUES (?,?,?,?,?)", `local-${meetingId}`, meetingId, 'system', 'Visitor chose not to store this transcript.', 'system');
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
    caps,
  });
}

async function loadMeeting(env, meetingId) {
  if (KV_ID.test(String(meetingId || ''))) {
    if (!env.KV) return null;
    let record = null;
    try { record = JSON.parse(await env.KV.get(kvKey(meetingId)) || 'null'); } catch { record = null; }
    return record ? { ...record, meeting_id: String(meetingId), _kv: true } : null;
  }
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
  if (meeting._kv) {
    const role = clip(body.role, 20) || 'user';
    await appendTranscript(env, meeting, [{ id, role, text, kind: clip(body.kind, 20) || 'text' }]);
    const flagged = ungroundedClaims(text, { amounts: allowedAmounts(packages, [rates.hourly, ...carePlans.map((item) => item.min)]) });
    if (role === 'assistant' && flagged.flagged) await addNote(env, meeting, 'question', `Price or date check flagged: ${[...flagged.money, ...flagged.dates].join(', ')}`, 'high');
    await commitKv(env, meeting);
    return json({ ok: true, stored: true, id });
  }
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
  const lines = meeting._kv ? (meeting.transcript || []) : await db(env).all('SELECT role, text FROM meeting_transcript WHERE meeting_id=? ORDER BY created_at', meeting.meeting_id);
  const transcript = lines.map((line) => `${line.role}: ${line.text}`).join('\n');
  const workersVoice = meeting.provider === 'workers';
  // Nothing consented means nothing to summarise; skip the model call.
  const summary = lines.length ? await summarize(env, transcript) : { text: '' };
  if (workersVoice && lines.length) await spendNeurons(env, estimate.llm(Math.min(transcript.length, 12000) + 400, 400));
  let parsed = null;
  try { parsed = JSON.parse(summary.text.slice(summary.text.indexOf('{'), summary.text.lastIndexOf('}') + 1)); } catch { parsed = { summary: summary.text || 'Summary unavailable.', sentiment: 'neutral' }; }
  const brief = await loadBrief(env, meeting, body.brief);
  if (Object.values(brief).some((value) => (Array.isArray(value) ? value.length : value))) parsed.brief = briefForRoom(brief);
  const cap = meeting.kind === 'project' || meeting.kind === 'handover' ? 60 : 30;
  const started = Date.parse(meeting.started_at || '') || Date.now();
  const minutes = Math.min(meeting.provider === 'workers' ? voiceMaxMinutes(env) + 1 : cap, Math.max(0, (Date.now() - started) / 60000));
  // Workers AI voice runs on the free neuron allowance, tracked separately.
  const cost = meeting.provider === 'workers' ? 0 : Math.round(minutes * 8);
  if (meeting._kv) {
    Object.assign(meeting, { summary_json: JSON.stringify(parsed).slice(0, 8000), sentiment: parsed.sentiment || 'neutral', minutes, cost_cents: cost, ended_at: new Date().toISOString(), history: [], say: null });
    if (parsed.followup_email) meeting.notes.push({ type: 'followup', text: String(parsed.followup_email).slice(0, 4000), at: meeting.ended_at });
    await commitKv(env, meeting);
    return json({ ok: true, summary: parsed, cost_cents: cost, minutes: Math.round(minutes * 10) / 10, followup: 'pending' });
  }
  if (env.KV) await env.KV.delete(`meet:v:${meeting.meeting_id}`);
  await db(env).run('UPDATE ai_meeting_meta SET summary_json=?, sentiment=?, minutes=?, cost_cents=?, ended_at=CURRENT_TIMESTAMP, provider=? WHERE meeting_id=?', JSON.stringify(parsed).slice(0, 8000), parsed.sentiment || 'neutral', minutes, cost, meeting.provider, meeting.meeting_id);
  await rememberSpend(env, cost);
  if (parsed.followup_email) {
    await db(env).run("INSERT INTO followup_queue (meeting_id, channel, subject, body, status) VALUES (?,?,?,?,'pending')", meeting.meeting_id, 'email', 'Your Valetrace meeting', String(parsed.followup_email).slice(0, 4000));
  }
  await db(env).run("DELETE FROM meeting_transcript WHERE created_at < datetime('now', '-12 months')");
  return json({ ok: true, summary: parsed, cost_cents: cost, followup: 'pending' });
}

const BUILD_QUESTION = /will you build|do you build|build my app|are you (?:going to )?(?:build|code)|write the code/i;
const BUILD_ANSWER = 'No, our engineering team builds it. I take meetings and pass your notes to them.';

/** Shared guards for every Alex reply: the build question and unpublished prices or dates. */
async function guardReply(env, meeting, userText, say, said = []) {
  if (BUILD_QUESTION.test(userText)) {
    const clean = String(say || '').trim();
    if (!clean) return BUILD_ANSWER;
    if (/^no,\s+our engineering team builds it/i.test(clean)) return clean;
    return BUILD_ANSWER + ' ' + clean;
  }
  // Figures and dates the client said themselves may be repeated back; anything else must come from published prices.
  const heard = ungroundedClaims([userText, ...said].join('\n'));
  const clientAmounts = heard.money.flatMap((m) => moneyValues(m));
  const amounts = allowedAmounts(packages, [rates.hourly, ...carePlans.map((item) => item.min), ...clientAmounts]);
  const flagged = ungroundedClaims(say, { amounts, dates: heard.dates });
  if (flagged.flagged) {
    await addNote(env, meeting, 'question', `Price or date check flagged: ${[...flagged.money, ...flagged.dates].join(', ')}`, 'high');
    return "I'll confirm that figure with our engineering team.";
  }
  return say;
}
const PRICE_QUESTION = /\b(?:how much|cost|costs|price|pricing|budget|quote|charge)\b/i;
const PRICE_ANSWER = 'Our engineers review your brief and reply in writing with one fixed price in USD, and nothing is billed until you accept the written proposal.';

async function replyMeeting(req, env, readBody, ip = '') {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid reply'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  const text = clip(body.text, 2000);
  if (!text) return bad('Empty message');
  if (env.KV && ip && !(await kvLimit(env, `meetreply:${ip}`, 40, 300))) return bad('You are sending messages very fast. Please wait a moment.', 429);
  if (!(await budgetAllows(env, 120))) return json({ ok: false, quota: true, error: "Today's free AI allowance is used up. The team still has your notes and will follow up." }, 429);
  const store = db(env);
  const { state, save } = await voiceState(env, meeting);
  let messages;
  if (meeting._kv || env.KV) messages = [...(state.history || []).slice(-10), { role: 'user', content: text }];
  else {
    if (meeting.consent_at) await store.run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, kind) VALUES (?,?,?,?,?)', 'u-' + rand(6), meeting.meeting_id, 'user', text, 'text');
    const history = meeting.consent_at ? (await store.all('SELECT role, text FROM meeting_transcript WHERE meeting_id=? ORDER BY created_at DESC LIMIT 20', meeting.meeting_id)).reverse() : [{ role: 'user', text }];
    messages = history.map((line) => ({ role: line.role === 'assistant' ? 'assistant' : 'user', content: line.text }));
  }
  const cites = [];
  let say = '';
  const system = sessionConfig(env).instructions;
  for (let round = 0; round < 4; round++) {
    const result = await textComplete(env, { system, messages });
    if (result.provider === 'workers') await spendNeurons(env, estimate.llm(system.length + messages.reduce((n, m) => n + String(m.content).length, 0), Math.ceil(String(result.text).length / 4)));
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
  say = await guardReply(env, meeting, text, say);
  const turnId = rand(6);
  if (meeting._kv || env.KV) {
    await appendTranscript(env, meeting, [{ id: `t-${turnId}-u`, role: 'user', text, kind: 'text' }, { id: `t-${turnId}-a`, role: 'assistant', text: clip(say, 4000), cites, kind: 'text' }]);
    state.history = [...(state.history || []), { role: 'user', content: text }, { role: 'assistant', content: clip(say, 1200) }].slice(-12);
    await save();
  } else if (meeting.consent_at) {
    await store.run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, cites, kind) VALUES (?,?,?,?,?,?)', 'a-' + turnId, meeting.meeting_id, 'assistant', clip(say, 4000), JSON.stringify(cites), 'text');
  }
  return json({ ok: true, text: say, cites, notes: [] });
}

function meetingOver(env, meeting) {
  if (meeting.ended_at) return true;
  const started = Date.parse(meeting.started_at || '') || Date.now();
  return Date.now() - started > voiceMaxMinutes(env) * 60000 + 30000;
}

async function voiceMeeting(req, env, body = {}) {
  const meetingId = req.headers.get('x-meeting-id') || body.meetingId || '';
  const meeting = await loadMeeting(env, meetingId);
  if (!meeting) return { error: bad('Unknown meeting', 404) };
  if (!(await secretOk(req, body, meeting))) return { error: bad('Meeting secret required.', 403) };
  if (meeting.provider !== 'workers') return { error: bad('This meeting does not use the built-in voice.', 409) };
  if (!env.AI || !env.KV) return { error: json({ ok: false, textOnly: true, error: 'Voice is unavailable right now. This meeting continues in text.' }, 503) };
  if (meetingOver(env, meeting)) return { error: json({ ok: false, ended: true, error: TIME_MESSAGE }, 410) };
  return { meeting };
}

/** One spoken turn: audio in, transcript and Alex's short reply out. Audio is never stored. */
async function voiceTurn(req, env, ip) {
  const { meeting, error } = await voiceMeeting(req, env);
  if (error) return error;
  const declared = Number(req.headers.get('content-length') || 0);
  if (declared > LIMITS.maxAudioBytes) return bad('That clip is too long. Speak in shorter turns.', 413);
  const type = (req.headers.get('content-type') || '').split(';')[0].trim();
  if (!/^audio\//.test(type)) return bad('Expected audio.', 415);
  if (!(await kvLimit(env, `meetturn:${ip}`, LIMITS.turnsPerIpPer5Min, 300))) return bad('You are speaking very fast. Please wait a moment.', 429);
  const { state, save } = await voiceState(env, meeting);
  if ((state.turns || 0) >= LIMITS.maxTurnsPerMeeting) return json({ ok: false, ended: true, error: TIME_MESSAGE }, 410);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (bytes.length > LIMITS.maxAudioBytes) return bad('That clip is too long. Speak in shorter turns.', 413);
  if (bytes.length < LIMITS.minAudioBytes) return json({ ok: true, heard: '', reply: '', parts: 0 });
  const sttCost = estimate.stt(bytes.length);
  if (!(await budgetAllows(env, sttCost + estimate.llm(4000) + estimate.tts(LIMITS.maxReplyChars)))) return json({ ok: false, quota: true, error: QUOTA_MESSAGE }, 429);
  let heard = '';
  try { heard = await transcribe(env, bytes); } catch (cause) { console.error('meet stt', cause?.message || cause); return json({ ok: false, retry: true, error: "Alex didn't catch that. Please say it again." }, 502); }
  if (!heard) { await spendNeurons(env, sttCost); return json({ ok: true, heard: '', reply: '', parts: 0 }); }
  const previous = await loadBrief(env, meeting);
  let say;
  let llmCost = 0;
  if (BUILD_QUESTION.test(heard)) say = BUILD_ANSWER;
  else {
    const hits = rankEntries(await kbEntries(env, meeting.project_id), heard).slice(0, 3);
    const system = voiceSystem({ hits, pricing: pricingSnapshot(), brief: previous });
    const result = await spokenReply(env, system, state.history || [], heard);
    llmCost = result.neurons;
    say = result.text || "Sorry, I lost my train of thought. Could you say that once more?";
  }
  say = await guardReply(env, meeting, heard, say, [previous.budget, previous.timeline]);
  const askedWho = /\b(?:real person|human|a person|a bot|robot|are you (?:an? )?ai|who are you|what are you)\b/i.test(heard);
  say = polishReply(say, { askedWho, askedBuild: BUILD_QUESTION.test(heard) }) || say;
  const parts = splitForSpeech(say);
  const spoken = parts.join(' ');
  const turnId = rand(6);
  state.turns = (state.turns || 0) + 1;
  state.history = [...(state.history || []), { role: 'user', content: heard }, { role: 'assistant', content: spoken }].slice(-12);
  state.say = { id: turnId, parts, at: Date.now() };
  await appendTranscript(env, meeting, [
    { id: `v-${turnId}-u`, role: 'user', text: heard, kind: 'speech' },
    { id: `v-${turnId}-a`, role: 'assistant', text: spoken, kind: 'speech' },
  ]);
  await save();
  // TTS for this reply is charged now, so playback does not need another write.
  await spendNeurons(env, sttCost + llmCost + estimate.tts(spoken.length));
  const briefUpdate = BUILD_QUESTION.test(heard) ? { brief: briefForRoom(previous), changed: [] } : await extractBrief(env, meeting, previous, heard, spoken, state.history || []);
  const started = Date.parse(meeting.started_at || '') || Date.now();
  return json({ ok: true, heard, reply: spoken, sayId: turnId, parts: parts.length, brief: briefUpdate.brief, changed: briefUpdate.changed, secondsLeft: Math.max(0, Math.round((started + voiceMaxMinutes(env) * 60000 - Date.now()) / 1000)) });
}

/** Speak the disclosure line, or one part of the reply Alex just gave. Never arbitrary text. */
async function voiceSpeak(req, env, ip, readBody) {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid speak request'); }
  const { meeting, error } = await voiceMeeting(req, env, body);
  if (error) return error;
  if (!(await kvLimit(env, `meetspeak:${ip}`, LIMITS.speaksPerIpPer5Min, 300))) return bad('Too many audio requests. Please wait a moment.', 429);
  try {
    if (body.disclosure) {
      const { bytes } = await disclosureAudio(env);
      return audioResponse(bytes);
    }
    const { state } = await voiceState(env, meeting);
    const part = Number(body.part);
    if (!state.say || state.say.id !== String(body.sayId || '') || !Number.isInteger(part) || part < 0 || part >= state.say.parts.length) return bad('Nothing to say.', 404);
    if (Date.now() - Number(state.say.at || 0) > 5 * 60000) return bad('That reply has expired.', 410);
    return audioResponse(await synthesize(env, state.say.parts[part]));
  } catch (cause) {
    console.error('meet tts', cause?.message || cause);
    return json({ ok: false, error: 'Alex could not speak that line. The caption is still on screen.' }, 502);
  }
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

// ---- Live planning room: streamed replies and the live project brief ----

const briefKey = (id) => `meet:b:${id}`;

async function loadBrief(env, meeting, fallback) {
  let stored = null;
  if (env.KV) { try { stored = JSON.parse(await env.KV.get(briefKey(meeting.meeting_id)) || 'null'); } catch { stored = null; } }
  return normalizeBrief(stored || fallback || {});
}

async function saveBrief(env, meeting, brief) {
  if (!env.KV) return;
  try { await env.KV.put(briefKey(meeting.meeting_id), JSON.stringify(brief), { expirationTtl: meeting.consent_at ? 30 * 86400 : 6 * 3600 }); } catch { /* the room keeps its own copy */ }
}

/** Update the brief from one turn: a cheap parse of the client's words, then a small JSON pass on Workers AI. */
/** Brief as the room shows it: platforms and integrations appear inside the features list. */
function briefForRoom(brief) {
  const b = normalizeBrief(brief);
  return { ...b, features: dedupeItems([...b.features, ...b.platforms.map((x) => 'Platform: ' + x), ...b.integrations.map((x) => 'Connects to: ' + x)], 14), questions: filterQuestions(b.questions) };
}

async function extractBrief(env, meeting, previous, userText, alexText, history = []) {
  let { brief, changed } = mergeBrief(previous, heuristicBrief(userText));
  const mock = String(env.AI_TEXT_PROVIDER || '').toLowerCase() === 'mock';
  if (!mock && env.AI && typeof env.AI.run === 'function' && (await budgetAllows(env, 80))) {
    const messages = briefMessages(brief, userText, alexText, history);
    try {
      const parseOut = (res) => {
        const raw = res?.response ?? res?.result?.response ?? '';
        let p = raw && typeof raw === 'object' ? raw : parseJsonLoose(raw);
        if (typeof p === 'string') p = parseJsonLoose(p);
        if (p && typeof p.goal === 'string' && /^\s*\{/.test(p.goal)) p = parseJsonLoose(p.goal) || p;
        return p;
      };
      let parsed = null;
      try { parsed = parseOut(await env.AI.run(BIG, { messages, max_tokens: 420, temperature: 0, response_format: { type: 'json_schema', json_schema: { name: 'project_brief', schema: BRIEF_JSON_SCHEMA } } })); } catch {}
      if (!parsed) {
        try { parsed = parseOut(await env.AI.run(BIG, { messages, max_tokens: 420, temperature: 0, response_format: { type: 'json_object' } })); } catch {}
      }
      if (!parsed) {
        try { parsed = parseOut(await env.AI.run(BIG, { messages, max_tokens: 420, temperature: 0 })); } catch {}
      }
      await spendNeurons(env, estimate.llm(messages.reduce((n, item) => n + item.content.length, 0), 200));
      if (parsed) {
        const cleanParsed = sanitizeExtractedBrief(parsed, brief, userText, history);
        const replaceFeatures = /\b(?:strip it down|instead|scratch that|forget (?:the|that)|no live|actually just|pivot|smaller version)\b/i.test(String(userText || ''));
        const merged = mergeBrief(brief, cleanParsed, { replaceFeatures });
        brief = merged.brief;
        changed = [...new Set([...changed, ...merged.changed])];
      }
    } catch { /* keep the parsed fields */ }
  }
  brief.questions = filterQuestions(brief.questions);
  await saveBrief(env, meeting, brief);
  return { brief: briefForRoom(brief), changed: changed.map((key) => (key === 'platforms' || key === 'integrations' ? 'features' : key)).filter((key, i, all) => all.indexOf(key) === i) };
}

async function briefMeeting(req, env, readBody) {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid brief request'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  const previous = await loadBrief(env, meeting, body.brief);
  const { state } = await voiceState(env, meeting);
  const user = clip(body.user, 2000);
  if (!user) return json({ ok: true, brief: briefForRoom(previous), changed: [] });
  return json({ ok: true, ...(await extractBrief(env, meeting, previous, user, clip(body.alex, 1200), state.convo || state.history || [])) });
}

const ROOM_MODEL = (env) => String(env.MEET_ROOM_MODEL || BIG);
const STREAM_NOTE = [
  'ROLE: You are Alex, running a live planning meeting for Valetrace as a sharp, warm, senior product consultant. Many clients are not technical, so use plain, everyday words and explain any technical term in a few words.',
  'TURN SHAPE: 1 to 3 short, natural sentences. First reflect back what the client just said in your own words (a few words is enough), then ask ONE focused question. No lists, no markdown, no labels, no filler ("That\'s great", "Let\'s start planning", "I\'ll guide you"), no praise.',
  'INTRODUCTION: The room already introduced you and showed the AI disclosure. Never introduce yourself, and never say "virtual guide", "virtual employee", "not a person" or "AI", unless the client asks whether you are a person, a human or a bot. If they ask, answer once and honestly: "I\'m Alex, Valetrace\'s AI planning assistant, not a person. Our engineers review every brief and do the build." Then continue with the next missing item.',
  'AGENDA: Follow the order what to build, who will use it, must-have features, budget range in USD, timeline. Use KNOWN SO FAR and STILL MISSING below plus the conversation. Ask only about the first missing item. Never ask about anything already known or already said by the client, and never ask several questions at once. Do not ask how many users there are unless the client brings it up.',
  'VAGUE OR VERY SHORT ANSWERS: If the client is vague ("something for my gym", "not sure", "an app"), offer two or three concrete examples of what people usually build or include for that kind of project, then ask which is closest or what they have in mind.',
  'PLATFORM: Never assume the client wants a mobile app, website, or desktop app unless they explicitly said so. If the platform is not yet stated, ask what platform they have in mind (web, mobile, or both) when clarifying the idea or features.',
  'PRICE & BUDGET DISCIPLINE: If the client asks what it will cost, answer honestly in USD: our engineers review the brief and reply in writing with one fixed price upfront, and nothing is billed until they accept a written proposal. Mention relevant published ranges from the published prices below (labelled as published ranges) without inventing new figures. Never skip asking for their budget just because they asked about price — smoothly ask what budget range in USD they are planning around whenever budget is still missing.',
  'TIME: Never promise a delivery date or timeline. Say the engineers confirm timing in the written proposal.',
  'REALISM & PUSHBACK: If a client asks for a huge multi-app product at an unrealistic budget or timeline (like a full ride-hailing platform for $500 in a week), be warm, honest, and grounded: explain clearly that a full multi-app build is not realistic at that budget or timeline, suggest starting with a smaller, focused phase-1 version, and ask what the core workflow is.',
  'CONTACT & CURRENCY: Valetrace works online in writing (via this brief, email, or booking a session on /book) and quotes in USD only. If a client asks for a direct number or external messaging handle, politely explain that everything is handled online in writing so every detail and fixed USD price is clear. If they share a non-USD budget, acknowledge it, explain proposals are in USD only, and ask for a rough USD range.',
  'COMPARISONS & TONE: Never scold a client or say "You already mentioned that". If they compare custom software against an off-the-shelf tool (like Shopify), give a brief, honest one-sentence answer (off-the-shelf works for standard setups, while custom fits unique workflows without plugin limits) before asking the next missing item.',
  'OFF-TOPIC: Answer briefly from the knowledge entries if you can; otherwise say the engineering team will confirm it in writing. Then return to the next missing item.',
  'END: When nothing is missing, or the client asks for a summary, summarise the brief in two or three plain sentences using only what is known (what, who, features, budget, timeline), ask if it looks right, and say they can press "End & review" to check it and send it to our engineers.',
  'HONESTY: Never say or imply that you or any AI builds the project. Our engineering team designs, builds, tests and launches every project. Never agree a deal, a discount, a deadline or a scope change. Never ask for passwords, card numbers or codes.',
].join('\n');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function workersStreams(env) {
  if (!env.AI || typeof env.AI.run !== 'function') return false;
  const chosen = String(env.AI_TEXT_PROVIDER || '').toLowerCase();
  if (chosen === 'workers') return true;
  if (chosen === 'mock') return false;
  return !(env.XAI_API_KEY || (env.OPENAI_API_KEY && env.OPENAI_MODEL) || (env.ANTHROPIC_API_KEY && env.ANTHROPIC_MODEL));
}

/** Tokens from a Workers AI text stream (server-sent events of {response}). */
async function* workersTokens(env, messages) {
  const stream = await env.AI.run(ROOM_MODEL(env), { messages, max_tokens: 260, temperature: 0.4, stream: true });
  if (!stream || typeof stream.getReader !== 'function') {
    const text = stream?.response || '';
    if (text) yield String(text);
    return;
  }
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += typeof value === 'string' ? value : decoder.decode(value, { stream: true });
    let index;
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index).trim();
      buffer = buffer.slice(index + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try {
        const item = JSON.parse(data);
        const token = item.response ?? item.choices?.[0]?.delta?.content ?? '';
        if (token) yield String(token);
      } catch { /* partial line */ }
    }
  }
}

const words = (text) => String(text || '').match(/\S+\s*/g) || [];
const sse = (event, data) => 'event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n';

/** One typed or spoken turn, streamed token by token as server-sent events. */
async function streamMeeting(req, env, readBody, ip = '') {
  let body = {};
  try { body = await readBody(req); } catch { return bad('Invalid reply'); }
  const meeting = await loadMeeting(env, body.meetingId);
  if (!meeting) return bad('Unknown meeting', 404);
  if (!(await secretOk(req, body, meeting))) return bad('Meeting secret required.', 403);
  const text = clip(body.text, 2000);
  if (!text) return bad('Empty message');
  if (env.KV && ip && !(await kvLimit(env, 'meetreply:' + ip, 40, 300))) return bad('You are sending messages very fast. Please wait a moment.', 429);
  if (!(await budgetAllows(env, 120))) return json({ ok: false, quota: true, error: "Today's free AI allowance is used up. The team still has your notes and will follow up." }, 429);
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  const encoder = new TextEncoder();
  let open = true;
  const send = async (event, data) => {
    if (!open) return;
    try { await writer.write(encoder.encode(sse(event, data))); } catch { open = false; }
  };
  (async () => {
    try {
      const store = db(env);
      const { state, save } = await voiceState(env, meeting);
      // Include what the client just said, so Alex never asks about it in the same turn.
      const previous = mergeBrief(await loadBrief(env, meeting, body.brief), heuristicBrief(text)).brief;
      const cites = [];
      let say = '';
      const askedBuild = BUILD_QUESTION.test(text);
      if (askedBuild && text.trim().length < 55) {
        for (const part of words(BUILD_ANSWER)) { say += part; await send('token', { t: part }); await sleep(18); }
      } else {
        const hits = rankEntries(await kbEntries(env, meeting.project_id), text);
        cites.push(...hits.map((hit) => hit.slug));
        const system = [
          ALEX_IDENTITY,
          STREAM_NOTE,
          'Knowledge entries you may answer from: ' + JSON.stringify(hits.map((hit) => ({ id: hit.slug, title: hit.title, body: clip(hit.body, 500) }))),
          'Published prices (USD): ' + JSON.stringify(pricingSnapshot()),
          askedBuild ? 'IMPORTANT: The client asked whether AI writes the code or builds the project. Start your reply with: "No, our engineering team builds it. I take meetings and pass your notes to them." Then briefly address any other question they asked (such as security or privacy, noting our engineers confirm architecture details in writing) and ask about the next missing item.' : '',
          briefStatus(previous),
        ].filter(Boolean).join('\n');
        const history = [...(state.convo || state.history || []).slice(-16), { role: 'user', content: text }];
        const inChars = system.length + history.reduce((n, item) => n + String(item.content).length, 0);
        if (workersStreams(env)) {
          try { for await (const token of workersTokens(env, [{ role: 'system', content: system }, ...history])) { say += token; await send('token', { t: token }); } }
          catch (error) { console.error('meet stream model', error); }
          if (say) await spendNeurons(env, estimate.llm(inChars, Math.ceil(say.length / 4)));
        }
        if (!say.trim()) {
          const result = await textComplete(env, { system, messages: history, max: 360 });
          if (result.provider === 'workers') await spendNeurons(env, estimate.llm(inChars, Math.ceil(String(result.text).length / 4)));
          const parsed = parseJsonLoose(result.text);
          const full = parsed ? String(parsed.say || "I'll confirm that with our engineering team. What else should they know?") : (result.text || "I'll confirm that with our engineering team.");
          for (const part of words(full)) { say += part; await send('token', { t: part }); await sleep(16); }
        }
      }
      say = say.trim();
      const priorUserTexts = (state.convo || state.history || []).filter((m) => m.role === 'user').map((m) => String(m.content || ''));
      let final = await guardReply(env, meeting, text, say, [previous.budget, previous.timeline, ...priorUserTexts]);
      if (final !== say && /^I'll confirm that figure/.test(final)) {
        // Keep the turn useful: explain how pricing works, then ask the next missing item.
        const missing = PRICE_QUESTION.test(text) && !previous.budget ? 'budget' : briefProgress(previous).next;
        const ask = { goal: 'What would you like to build?', users: 'Who will use it?', features: 'What are the must-have features?', budget: 'What budget range in USD are you planning around?', timeline: 'Do you have a timeline in mind?', review: 'Shall I summarise the brief for you?' }[missing] || '';
        final = (PRICE_QUESTION.test(text) ? PRICE_ANSWER : "I'll confirm that figure with our engineering team.") + (ask ? ' ' + ask : '');
        if (!PRICE_QUESTION.test(text)) final = 'Our engineers confirm prices and dates in writing after reviewing the brief.' + (ask ? ' ' + ask : '');
      }
      const askedWho = /\b(?:real person|human|a person|a bot|robot|are you (?:an? )?ai|who are you|what are you)\b/i.test(text);
      final = polishReply(final, { askedWho, askedBuild: BUILD_QUESTION.test(text) }) || final;
      if (final !== say) await send('replace', { text: final });
      await send('reply', { text: final, cites });
      const turnId = rand(6);
      if (meeting._kv || env.KV) {
        await appendTranscript(env, meeting, [{ id: 't-' + turnId + '-u', role: 'user', text, kind: 'text' }, { id: 't-' + turnId + '-a', role: 'assistant', text: clip(final, 4000), cites, kind: 'text' }]);
        state.history = [...(state.history || []), { role: 'user', content: text }, { role: 'assistant', content: clip(final, 1200) }].slice(-12);
        // The room's own conversation, kept for context even when the client chose not to save the transcript.
        state.convo = [...(state.convo || []), { role: 'user', content: text }, { role: 'assistant', content: clip(final, 1200) }].slice(-16);
        await save();
      } else if (meeting.consent_at) {
        await store.run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, kind) VALUES (?,?,?,?,?)', 'u-' + turnId, meeting.meeting_id, 'user', text, 'text');
        await store.run('INSERT OR IGNORE INTO meeting_transcript (id, meeting_id, role, text, cites, kind) VALUES (?,?,?,?,?,?)', 'a-' + turnId, meeting.meeting_id, 'assistant', clip(final, 4000), JSON.stringify(cites), 'text');
      }
      await send('brief', await extractBrief(env, meeting, previous, text, final, (state.convo || []).slice(0, -1)));
    } catch (error) {
      console.error('meet stream', error);
      await send('error', { error: 'Alex could not reply. Please send your message again.' });
    } finally {
      await send('done', {});
      open = false;
      try { await writer.close(); } catch { /* the room already left */ }
    }
  })();
  return new Response(readable, { headers: { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no' } });
}
