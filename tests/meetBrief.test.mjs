import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { publicMeet } from '../functions/_lib/meetings.js';
import { usdBudget, heuristicBrief, mergeBrief, normalizeBrief, briefProgress, briefToText, parseJsonLoose, briefMessages } from '../functions/_lib/ai/brief.js';

test('budgets are shown in USD', () => {
  assert.equal(usdBudget('5k-10k'), '$5,000-$10,000');
  assert.equal(usdBudget('8000 usd'), '$8,000');
  assert.equal(usdBudget('$12000'), '$12,000');
  assert.equal(usdBudget('not sure'), '');
});

test('the client\'s own words give budget and timeline', () => {
  const found = heuristicBrief('I have about $5,000 and need it in 6 weeks');
  assert.equal(found.budget, '$5,000');
  assert.match(found.timeline, /6 weeks/);
  assert.equal(heuristicBrief('hello there').budget, undefined);
  assert.equal(heuristicBrief('As soon as possible please').timeline, 'As soon as possible');
});

test('merging keeps earlier answers and reports what changed', () => {
  const first = mergeBrief({}, { goal: 'A booking app for gyms', features: 'class booking, payments' });
  assert.deepEqual(first.changed.sort(), ['features', 'goal']);
  assert.deepEqual(first.brief.features, ['class booking', 'payments']);
  const second = mergeBrief(first.brief, { goal: '', features: ['Payments', 'member chat'], budget: 'unknown' });
  assert.equal(second.brief.goal, 'A booking app for gyms');
  assert.deepEqual(second.brief.features, ['class booking', 'payments', 'member chat']);
  assert.deepEqual(second.changed, ['features']);
  assert.equal(second.brief.budget, '');
});

test('progress follows the agenda and the brief reads as plain text', () => {
  const brief = normalizeBrief({ goal: 'Online store', users: 'Shoppers in the US' });
  const progress = briefProgress(brief);
  assert.equal(progress.count, 2);
  assert.equal(progress.next, 'features');
  const text = briefToText(brief);
  assert.match(text, /Goal: Online store/);
  assert.match(text, /Budget \(USD\): not stated/);
});

test('model output is parsed loosely and the prompt forbids invented values', () => {
  assert.deepEqual(parseJsonLoose('Sure: {"goal":"x"} done'), { goal: 'x' });
  assert.equal(parseJsonLoose('no json'), null);
  const [system] = briefMessages({}, 'hi', 'hello');
  assert.match(system.content, /Never invent/);
});

test('the meeting room streams replies, fills the brief and discloses the automation', async () => {
  const [page, script, meetings] = await Promise.all([
    readFile(new URL('../src/pages/meet.astro', import.meta.url), 'utf8'),
    readFile(new URL('../src/scripts/meet.ts', import.meta.url), 'utf8'),
    readFile(new URL('../functions/_lib/meetings.js', import.meta.url), 'utf8'),
  ]);
  assert.match(page, /AI planning assistant/);
  assert.match(page, /Our engineers review every brief and do the build/);
  assert.match(page, /vs_ptheme/);
  assert.match(page, /portal\?next=/);
  assert.match(script, /api\/meet\/stream/);
  assert.match(script, /SpeechRecognition/);
  assert.match(script, /speechSynthesis/);
  assert.match(script, /api\/brief/);
  assert.match(meetings, /text\/event-stream/);
  assert.match(meetings, /action === 'stream'/);
});

const noTables = { prepare() { return { bind() { return this; }, async first() { throw new Error('D1_ERROR: no such table: ai_meeting_meta'); }, async all() { throw new Error('no such table: kb_entries'); }, async run() { throw new Error('no such table: meeting_notes'); } }; } };
function kv() {
  const map = new Map();
  return { map, async get(key) { return map.has(key) ? map.get(key) : null; }, async put(key, value) { map.set(key, value); }, async delete(key) { map.delete(key); } };
}
function streamingAi(tokens) {
  const enc = new TextEncoder();
  return {
    calls: [],
    async run(model, input) {
      this.calls.push({ model, input });
      if (input.stream) {
        return new ReadableStream({ start(c) { for (const t of tokens) c.enqueue(enc.encode('data: ' + JSON.stringify({ response: t }) + '\n\n')); c.enqueue(enc.encode('data: [DONE]\n\n')); c.close(); } });
      }
      if (/update a software project brief/.test(input.messages?.[0]?.content || '')) return { response: '{"goal":"A booking app for a gym","users":"Gym members","features":["class booking"],"budget":"","timeline":"","questions":[]}' };
      return { response: '{"summary":"ok","sentiment":"neutral"}' };
    },
  };
}
const readJson = async (req) => req.json();
async function events(res) {
  const text = await res.text();
  return text.split('\n\n').filter(Boolean).map((block) => {
    const event = /event: (.*)/.exec(block)?.[1];
    const data = JSON.parse(/data: (.*)/.exec(block)?.[1] || '{}');
    return { event, data };
  });
}

test('a turn streams tokens, guards prices, saves the transcript and returns the updated brief', async () => {
  const env = { DB: noTables, KV: kv(), AI: streamingAi(['So, ', 'a booking app. ', 'Who will use it?']) };
  const started = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'discovery', consent: { ai: true, transcript: true } }) }), env, '203.0.113.40', readJson);
  const body = await started.json();
  const res = await publicMeet('meet/stream', 'POST', new Request('https://studio.example/api/meet/stream', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, text: 'I want a booking app for my gym, about $5,000, in 6 weeks' }) }), env, '203.0.113.40', readJson);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const list = await events(res);
  const tokens = list.filter((e) => e.event === 'token').map((e) => e.data.t).join('');
  assert.equal(tokens, 'So, a booking app. Who will use it?');
  assert.equal(list.find((e) => e.event === 'reply').data.text, 'So, a booking app. Who will use it?');
  const brief = list.find((e) => e.event === 'brief').data.brief;
  assert.equal(brief.goal, 'A booking app for a gym');
  assert.equal(brief.budget, '$5,000');
  assert.match(brief.timeline, /6 weeks/);
  assert.equal(list.at(-1).event, 'done');
  const record = JSON.parse(env.KV.map.get('meet:k:' + body.meetingId));
  assert.equal(record.transcript.length, 2);
  assert.ok(env.KV.map.get('meet:b:' + body.meetingId));
  const wrong = await publicMeet('meet/stream', 'POST', new Request('https://studio.example/api/meet/stream', { method: 'POST', headers: { 'x-meeting-secret': 'nope' }, body: JSON.stringify({ meetingId: body.meetingId, text: 'hi' }) }), env, '203.0.113.40', readJson);
  assert.equal(wrong.status, 403);
  const ended = await publicMeet('meet/end', 'POST', new Request('https://studio.example/api/meet/end', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId }) }), env, '203.0.113.40', readJson);
  assert.equal((await ended.json()).summary.brief.goal, 'A booking app for a gym');
});

test('an unpublished price in a streamed reply is replaced, but the client\'s own budget can be repeated', async () => {
  const env = { DB: noTables, KV: kv(), AI: streamingAi(['We can do it for $7,777 flat.']) };
  const started = await publicMeet('meet/start', 'POST', new Request('https://studio.example/api/meet/start', { method: 'POST', body: JSON.stringify({ kind: 'discovery', consent: { ai: true, transcript: false } }) }), env, '203.0.113.41', readJson);
  const body = await started.json();
  const ask = (text) => publicMeet('meet/stream', 'POST', new Request('https://studio.example/api/meet/stream', { method: 'POST', headers: { 'x-meeting-secret': body.meetingSecret }, body: JSON.stringify({ meetingId: body.meetingId, text }) }), env, '203.0.113.41', readJson);
  const flagged = await events(await ask('How much would it cost?'));
  assert.match(flagged.find((e) => e.event === 'replace').data.text, /reply in writing with one fixed price in USD/);
  assert.doesNotMatch(flagged.find((e) => e.event === 'reply').data.text, /\$7,777/);
  const echoed = await events(await ask('My budget is $7,777'));
  assert.equal(echoed.find((e) => e.event === 'replace'), undefined);
  const build = await events(await ask('Will you build my app?'));
  assert.match(build.find((e) => e.event === 'reply').data.text, /our engineering team builds it/);
});

test('vague and specific client words are captured on the first mention', async () => {
  const { heuristicBrief, dedupeItems, mergeBrief, filterQuestions, briefStatus } = await import('../functions/_lib/ai/brief.js');
  const got = heuristicBrief('My members would use it to book classes and pay online');
  assert.equal(got.users, 'Members');
  assert.deepEqual(got.features, ['booking', 'online payments']);
  const tech = heuristicBrief('An iPhone app connected to Stripe');
  assert.deepEqual(tech.platforms, ['iOS app']);
  assert.deepEqual(tech.integrations, ['Stripe']);
  assert.deepEqual(heuristicBrief('How much will it cost?'), {});
  assert.deepEqual(dedupeItems(['book classes', 'class booking', 'pay online', 'online payments']), ['book classes', 'pay online']);
  const merged = mergeBrief({ goal: 'Something for my gym', features: ['booking'] }, { goal: 'A mobile app for gym members to book classes', features: ['class booking', 'online payments'] });
  assert.equal(merged.brief.goal, 'A mobile app for gym members to book classes');
  assert.deepEqual(merged.brief.features, ['booking', 'online payments']);
  assert.deepEqual(filterQuestions(['How much will it cost?', 'Are you a real person?', 'Can it sync offline?']), ['Can it sync offline?']);
  assert.match(briefStatus({ goal: 'A shop', users: '' }), /STILL MISSING \(ask about the first one\): who will use it/);
});

test('Alex replies lose markdown, filler and repeated self-introductions', async () => {
  const { polishReply } = await import('../functions/_lib/ai/brief.js');
  assert.equal(polishReply("That's great! I'm Alex, a virtual guide for planning, not a person. **What** should the app do?"), 'What should the app do?');
  assert.equal(polishReply("I'm Alex, Valetrace's AI planning assistant, not a person. Our engineers do the build.", { askedWho: true }), "I'm Alex, Valetrace's AI planning assistant, not a person. Our engineers do the build.");
  assert.equal(polishReply('- First line\n- Second line'), 'First line Second line');
});

test('brief fields never show raw JSON or model chatter', async () => {
  const { normalizeBrief } = await import('../functions/_lib/ai/brief.js');
  const b = normalizeBrief({ goal: 'An app for gym members","users":"Gym members"} printStatsHere is the updated JSON object:', users: 'Gym members', features: ['booking', '{"x":1}'] });
  assert.equal(b.goal, '');
  assert.equal(b.users, 'Gym members');
  assert.deepEqual(b.features, ['booking']);
});

test('QA-10 regressions: no false feature, integration, budget, or negated-mobile hallucinations', async () => {
  const { ungroundedClaims, allowedAmounts, moneyValues } = await import('../functions/_lib/ai/guard.js');
  const { polishReply } = await import('../functions/_lib/ai/brief.js');
  // 1. No false reviews/delivery/reports/admin hallucinations
  const h1 = heuristicBrief('We need to review reports, upload proof of delivery, and track progress in data analytics for the clinic I manage.');
  assert.equal((h1.features || []).includes('reviews and ratings'), false);
  assert.equal((h1.features || []).includes('delivery tracking'), false);
  assert.equal((h1.features || []).includes('reports'), false);
  assert.equal((h1.features || []).includes('admin dashboard'), false);

  // 2. Comparing Shopify does not hallucinate Connects to: Shopify
  const h2 = heuristicBrief('I heard Shopify is cheap so I am wondering why I would build something custom.');
  assert.equal((h2.integrations || []).includes('Shopify'), false);

  // 3. Spoken thousand budget ("2 or 3 thousand") and "or" range ("$3,500 or $4,000") are captured & allowed by guard
  const h3 = heuristicBrief("hmm i havent really decided on a budget yet... maybe around 2 or 3 thousand? could we start small?");
  assert.equal(h3.budget, '$2,000 to $3,000');
  const heard = ungroundedClaims("maybe around 2 or 3 thousand");
  const amounts = allowedAmounts([], heard.money.flatMap((m) => moneyValues(m)));
  assert.equal(ungroundedClaims('A budget of $2,000 to $3,000 works for a focused starter version.', { amounts }).flagged, false);

  // 4. Asking about Valetrace's published $800+ range does NOT overwrite client budget
  const h4 = heuristicBrief("What's typically included in your $800+ automation range?");
  assert.equal(h4.budget, undefined);

  // 5. Negated mobile ("definitely NO mobile app") blocks mobile platform extraction
  const h5 = heuristicBrief('Strictly a desktop web app for now — definitely NO mobile app.');
  assert.equal((h5.platforms || []).some((p) => /mobile|ios|android/i.test(p)), false);

  // 6. Scope pivot replaces stale features instead of keeping rejected ones
  const pivoted = mergeBrief(
    { goal: 'Uber clone', features: ['live GPS tracking', 'surge pricing', 'wallet'] },
    { goal: 'Airport shuttle booking web app', features: ['scheduled ride booking', 'Stripe payments'] },
    { replaceFeatures: true }
  );
  assert.deepEqual(pivoted.brief.features, ['scheduled ride booking', 'Stripe payments']);

  // 7. polishReply preserves the honest build explanation when askedBuild is true
  const built = polishReply('No, our engineering team builds it. I take meetings and pass your notes to them. Our engineers also handle healthcare security in writing.', { askedBuild: true });
  assert.match(built, /engineering team builds it/i);
  assert.match(built, /pass your notes to them/i);
});
