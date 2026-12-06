import test from 'node:test';
import assert from 'node:assert/strict';
import { publicMeet } from '../functions/_lib/meetings.js';
import { voiceProvider } from '../functions/_lib/ai/providers.js';
import { VOICE_MODELS, splitForSpeech, transcribe, dailyCap } from '../functions/_lib/ai/voice.js';
import { ALEX_DISCLOSURE } from '../functions/_lib/ai/identity.js';

// D1 without the meeting tables, like production before migration 0015.
const noTables = { prepare() { return { bind() { return this; }, async first() { throw new Error('D1_ERROR: no such table: ai_meeting_meta'); }, async all() { throw new Error('no such table: kb_entries'); }, async run() { throw new Error('no such table: meeting_notes'); } }; } };

function kv() {
  const map = new Map();
  return {
    map,
    writes: 0,
    async get(key, type) { const v = map.get(key); if (v === undefined) return null; if (type === 'arrayBuffer') return v instanceof Uint8Array ? v.buffer.slice(v.byteOffset, v.byteOffset + v.byteLength) : null; return v; },
    async put(key, value) { this.writes++; map.set(key, value); },
    async delete(key) { map.delete(key); },
  };
}

function ai(reply = 'A Launch Site is in our published range. What do you want it to do?') {
  const calls = [];
  return {
    calls,
    async run(model, input) {
      calls.push({ model, input });
      if (model === VOICE_MODELS.stt) return { text: input.audio.length > 20 ? globalThis.__heard ?? 'How much is a launch site?' : '' };
      if (model === VOICE_MODELS.tts) return new ReadableStream({ start(c) { c.enqueue(new Uint8Array([0xff, 0xfb, 0x90, 0x44])); c.close(); } });
      if (/Write notes for the engineering team/.test(input.messages?.[0]?.content || '')) return { response: '{"summary":"Client asked about a launch site.","sentiment":"positive"}' };
      if (model === VOICE_MODELS.llm) return { response: reply };
      return { response: '{"summary":"Client asked about a launch site.","sentiment":"positive"}' };
    },
  };
}

const read = async (req) => req.json();
const wav = (bytes = 32000) => new Uint8Array(bytes).fill(1);

async function start(env, consent = true, ip = '203.0.113.20') {
  const res = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'discovery', consent: { ai: true, transcript: consent } }) }), env, ip, read);
  return { res, body: await res.json() };
}
const turn = (env, body, audio = wav(), headers = {}) => publicMeet('meet/voice/turn', 'POST', new Request('https://studio.example/api/meet/voice/turn', { method: 'POST', headers: { 'content-type': 'audio/wav', 'x-meeting-id': body.meetingId, 'x-meeting-secret': body.meetingSecret, ...headers }, body: audio }), env, '203.0.113.20', read);
const speak = (env, body, payload) => publicMeet('meet/voice/speak', 'POST', new Request('https://studio.example/api/meet/voice/speak', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, ...payload }) }), env, '203.0.113.20', read);

test('Workers AI is the default voice and xAI stays optional', () => {
  const AI = { run() {} };
  const KV = kv();
  assert.equal(voiceProvider({ AI, KV }), 'workers');
  assert.equal(voiceProvider({ AI, KV, XAI_API_KEY: 'x' }), 'xai');
  assert.equal(voiceProvider({ AI, KV, XAI_API_KEY: 'x', AI_VOICE_PROVIDER: 'workers' }), 'workers');
  assert.equal(voiceProvider({ AI, KV, AI_VOICE_PROVIDER: 'xai' }), 'workers');
  assert.equal(voiceProvider({ AI }), 'none');
  assert.equal(voiceProvider({}), 'none');
});

test('a voice meeting starts on Workers AI with the disclosure, even before the D1 tables exist', async () => {
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { res, body } = await start(env);
  assert.equal(res.status, 200);
  assert.equal(body.provider, 'workers');
  assert.match(String(body.meetingId), /^k[a-f0-9]{16}$/);
  assert.equal(body.sessionConfig.disclosure, ALEX_DISCLOSURE);
  assert.equal(body.caps.maxMinutes, 10);
  assert.equal(body.textOnly, false);
});

test('a spoken turn is heard, answered, stored once, and spoken back', async () => {
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { body } = await start(env);
  const res = await turn(env, body);
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.heard, 'How much is a launch site?');
  assert.match(data.reply, /Launch Site/);
  assert.ok(data.parts >= 1);
  const stt = env.AI.calls.find((c) => c.model === VOICE_MODELS.stt);
  assert.equal(typeof stt.input.audio, 'string');
  const llm = env.AI.calls.find((c) => c.model === VOICE_MODELS.llm);
  assert.match(llm.input.messages[0].content, /virtual employee for client meetings/);
  assert.match(llm.input.messages[0].content, /Published USD ranges/);
  const audio = await speak(env, body, { sayId: data.sayId, part: 0 });
  assert.equal(audio.status, 200);
  assert.equal(audio.headers.get('content-type'), 'audio/mpeg');
  assert.ok((await audio.arrayBuffer()).byteLength > 0);
  // Only text Alex said can be spoken.
  assert.equal((await speak(env, body, { sayId: 'nope', part: 0 })).status, 404);
  assert.equal((await speak(env, body, { sayId: data.sayId, part: 9 })).status, 404);
  const tts = env.AI.calls.filter((c) => c.model === VOICE_MODELS.tts);
  assert.equal(tts.length, 1);
  assert.equal(tts[0].input.text, data.reply.split(/(?<=[.!?])\s/)[0]);
  // The transcript holds the turn once; a client resend of the same id is ignored.
  const record = JSON.parse(env.KV.map.get(`meet:k:${body.meetingId}`));
  assert.equal(record.transcript.length, 2);
  await publicMeet('meet/message', 'POST', new Request('https://studio.example/api/meet/message', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, id: record.transcript[0].id, role: 'user', text: 'How much is a launch site?' }) }), env, '203.0.113.20', read);
  assert.equal(JSON.parse(env.KV.map.get(`meet:k:${body.meetingId}`)).transcript.length, 2);
  // Neurons were charged for STT, the reply and its speech.
  assert.ok(Number(env.KV.map.get(`meet:neurons:${new Date().toISOString().slice(0, 10)}`)) > 0);
});

test('the disclosure audio is made once and then served from KV', async () => {
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { body } = await start(env);
  const first = await speak(env, body, { disclosure: true });
  const second = await speak(env, body, { disclosure: true });
  assert.equal(first.status, 200);
  assert.equal(second.status, 200);
  const tts = env.AI.calls.filter((c) => c.model === VOICE_MODELS.tts);
  assert.equal(tts.length, 1);
  assert.equal(tts[0].input.text, ALEX_DISCLOSURE);
  assert.equal(tts[0].input.encoding, 'mp3');
});

test('Alex never claims to build the project, and unpublished prices are caught', async () => {
  globalThis.__heard = 'Will you build my app yourself?';
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { body } = await start(env);
  const data = await (await turn(env, body)).json();
  assert.match(data.reply, /our engineering team builds it/);
  assert.equal(env.AI.calls.some((c) => c.model === VOICE_MODELS.llm), false);
  globalThis.__heard = 'Can you do it cheaper?';
  const pricey = { DB: noTables, KV: kv(), AI: ai('Sure, I can do it for $9,999 by next Tuesday.') };
  const started = await start(pricey);
  const out = await (await turn(pricey, started.body)).json();
  assert.doesNotMatch(out.reply, /9,999/);
  assert.match(out.reply, /confirm that figure with our engineering team/);
  delete globalThis.__heard;
});

test('without transcript consent nothing is stored, and silence costs no reply', async () => {
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { body } = await start(env, false);
  await turn(env, body);
  assert.equal(JSON.parse(env.KV.map.get(`meet:k:${body.meetingId}`)).transcript.length, 0);
  globalThis.__heard = 'Thank you.';
  const quiet = await (await turn(env, body)).json();
  assert.equal(quiet.heard, '');
  assert.equal(quiet.parts, 0);
  delete globalThis.__heard;
  assert.equal(await transcribe({ AI: { async run() { return { text: ' Thanks for watching! ' }; } } }, wav(100)), '');
});

test('the daily free allowance, the time limit and the secret are enforced', async () => {
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { body } = await start(env);
  assert.equal((await turn(env, body, wav(), { 'x-meeting-secret': 'wrong' })).status, 403);
  assert.equal((await turn(env, body, wav(), { 'content-type': 'text/plain' })).status, 415);
  const today = `meet:neurons:${new Date().toISOString().slice(0, 10)}`;
  env.KV.map.set(today, String(dailyCap(env)));
  const over = await turn(env, body);
  assert.equal(over.status, 429);
  const overBody = await over.json();
  assert.equal(overBody.quota, true);
  assert.match(overBody.error, /free voice allowance is used up/);
  const late = await start(env, true, '203.0.113.21');
  assert.equal(late.body.provider, 'text');
  assert.match(late.body.reason, /free voice allowance/);
  env.KV.map.set(today, '0');
  const key = `meet:k:${body.meetingId}`;
  const record = JSON.parse(env.KV.map.get(key));
  record.started_at = new Date(Date.now() - 11 * 60000).toISOString();
  env.KV.map.set(key, JSON.stringify(record));
  const timedOut = await turn(env, body);
  assert.equal(timedOut.status, 410);
  assert.equal((await timedOut.json()).ended, true);
});

test('ending a Workers AI meeting keeps minutes and a summary, at no cost', async () => {
  const env = { DB: noTables, KV: kv(), AI: ai() };
  const { body } = await start(env);
  await turn(env, body);
  const res = await publicMeet('meet/end', 'POST', new Request('https://studio.example/api/meet/end', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId }) }), env, '203.0.113.20', read);
  const data = await res.json();
  assert.equal(res.status, 200);
  assert.equal(data.cost_cents, 0);
  assert.match(data.summary.summary, /launch site/);
  const record = JSON.parse(env.KV.map.get(`meet:k:${body.meetingId}`));
  assert.ok(record.ended_at);
  assert.equal(record.history.length, 0);
  assert.equal((await turn(env, body)).status, 410);
});

test('replies are split into short spoken parts', () => {
  const parts = splitForSpeech('One. Two is here! Three? Four. Five.');
  assert.ok(parts.length <= 3);
  assert.equal(parts.join(' '), 'One. Two is here! Three? Four. Five.');
  assert.ok(splitForSpeech('x'.repeat(900))[0].length <= 321);
});
