import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { followupAllowed, followupEmail, guardAlexReply, isHardSell, nextStepMarker, objectionReply, readinessSignal } from '../functions/_lib/alex4.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('Alex is the virtual employee for client meetings and stays inside truthful action boundaries', async () => {
  const [api, chat] = await Promise.all([read('../functions/api/chat.js'), read('../src/scripts/chat.ts')]);
  assert.match(api, /virtual employee for client meetings/);
  assert.match(api, /Do not claim to have booked a meeting/);
  assert.match(api, /client portal/i);
  assert.match(chat, /Continue with my brief/);
  assert.match(chat, /Open client portal/);
  assert.match(chat, /Choose how to talk/);
});

test('public homepage no longer promotes fictional demo projects', async () => {
  const [home, layout] = await Promise.all([read('../src/pages/index.astro'), read('../src/layouts/Base.astro')]);
  assert.doesNotMatch(home, /Northwind|fictional data|href="\/demo"|THE DELIVERY SYSTEM|delivery-step/i);
  assert.match(home, /INTERFACE CONCEPTS · NOT CLIENT CASE STUDIES/);
  assert.match(home, /Scope and price in writing/);
  assert.match(home, /Your code\. Your accounts\./);
  assert.match(home, /brief to launch/);
  assert.doesNotMatch(home, /99\.9|100\+ clients|award-winning team/i);
  assert.doesNotMatch(layout, /href="\/demo"|#demos|Sample client room/i);
  const [portal, admin] = await Promise.all([read('../src/pages/portal.astro'), read('../src/pages/admin.astro')]);
  assert.match(portal, /id="cdemo" class="btn btn-ghost hidden/);
  assert.match(admin, /id="admdemo" class="btn btn-ghost !py-3 hidden/);
  const start = await read('../src/pages/start.astro');
  assert.match(start, /get\('d'\)/);
  assert.match(start, /t.value = d.slice\(0, 1800\)/);
});

test('objection replies stay inside the facts they are given', () => {
  const facts = { packages: [{ name: 'Launch Site', range: '$299–$499' }], paymentTerms: '50% deposit to start, 50% when you approve the staging build.', exampleTimeline: '5–7 days', capacityText: '2 active projects this week. The studio warns at 10.', testimonials: [], cases: [], guarantee: 'Bug-fix warranty on the written terms.' };
  const price = objectionReply('price', facts);
  assert.match(price, /\$299–\$499/);
  assert.doesNotMatch(price, /\$9,?999/);
  assert.match(objectionReply('timeline', facts), /2 active projects/);
  assert.match(objectionReply('trust', facts), /no published client testimonials/i);
  assert.equal(objectionReply('trust', { ...facts, testimonials: ['Clear and on time'] }).includes('Clear and on time'), true);
});

test('no navigation is offered as a hard sell, and the first reply does not book', () => {
  assert.equal(readinessSignal({ userTurns: 1, chars: 400, sawPricing: true, askedToBook: true }), 'listen');
  assert.equal(nextStepMarker('listen'), '');
  assert.equal(isHardSell(nextStepMarker('book')), false);
  const guarded = guardAlexReply('Let us book a call now. [[card:meeting]]', 'listen', 'hello');
  assert.equal(isHardSell(guarded), false);
  assert.equal(guarded.includes('[[card:meeting]]'), false);
  const note = followupEmail({ topic: 'a clinic booking site', resumeUrl: 'https://valetrace.com/start', unsubscribeUrl: 'https://valetrace.com/api/unsubscribe?t=abc' });
  assert.equal(followupAllowed(note.text), true);
  assert.match(note.text, /ignore this email/i);
});
