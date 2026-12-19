import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseJsonLoose, sanitizeExtractedBrief, heuristicBrief, BRIEF_JSON_SCHEMA } from '../functions/_lib/ai/brief.js';
import { voiceSystem, VOICE_RULES } from '../functions/_lib/ai/voice.js';
import { ALEX_DISCOVERY } from '../functions/_lib/ai/discovery.js';
import { cookies, timingSafeEqualStr } from '../functions/_lib/util.js';
import { safeNext } from '../functions/_lib/authgate.js';
import { onRequestPost as leadPost } from '../functions/api/lead.js';
import { onRequestPost as quotePost } from '../functions/api/quote.js';

test('Alex parseJsonLoose handles markdown fences, trailing commas, and surrounding prose', () => {
  const fenced = '```json\n{"goal":"Clinic booking tool","features":["booking",],}\n```';
  assert.deepEqual(parseJsonLoose(fenced), { goal: 'Clinic booking tool', features: ['booking'] });
  const prose = 'Here is the JSON: {"goal":"Online store","users":"Shoppers"} Hope that helps!';
  assert.deepEqual(parseJsonLoose(prose), { goal: 'Online store', users: 'Shoppers' });
  assert.equal(parseJsonLoose('no json here'), null);
  assert.equal(BRIEF_JSON_SCHEMA.type, 'object');
});

test('Alex sanitizeExtractedBrief blocks hallucinated budget and assumed mobile platform', () => {
  // Client asked about cost without stating a budget, and did not mention mobile
  const raw = { goal: 'Booking tool for clinic patients', users: 'Clinic patients', features: ['booking'], platforms: ['mobile app'], budget: '$3,500', timeline: '', questions: [] };
  const clean = sanitizeExtractedBrief(raw, {}, 'I want a booking tool for my clinic. How much does it cost?');
  assert.equal(clean.budget, '');
  assert.deepEqual(clean.platforms, []);

  // Client explicitly stated iPhone and Android and a $10k budget
  const raw2 = { goal: 'Gym booking app', users: 'Gym members', features: ['booking'], platforms: ['iOS app', 'Android app'], budget: '$10,000', timeline: '', questions: [] };
  const clean2 = sanitizeExtractedBrief(raw2, {}, 'I need it on iPhone and Android with a budget around $10k.');
  assert.equal(clean2.budget, '$10,000');
  assert.deepEqual(clean2.platforms, ['iOS app', 'Android app']);
});

test('Alex heuristicBrief captures both iOS and Android without assuming mobile on neutral input', () => {
  const both = heuristicBrief('We need an app for iPhone and Android with Stripe payments.');
  assert.deepEqual(both.platforms, ['iOS app', 'Android app']);
  assert.deepEqual(both.integrations, ['Stripe']);

  const neutral = heuristicBrief('I want a booking system for my clinic patients.');
  assert.equal(neutral.platforms, undefined);
});

test('Alex prompts enforce platform neutrality and USD budget discipline across paths', () => {
  assert.match(VOICE_RULES, /never assume.*mobile app/i);
  assert.match(VOICE_RULES, /USD budget range/i);
  assert.match(ALEX_DISCOVERY, /never assume a mobile app/i);
  assert.match(ALEX_DISCOVERY, /budget range in USD/i);
  const sys = voiceSystem({ brief: { goal: 'Clinic booking tool', users: 'Patients' } });
  assert.match(sys, /KNOWN SO FAR:/);
  assert.match(sys, /STILL MISSING/);
});

test('Security: timingSafeEqualStr and malformed cookie resilience', () => {
  assert.equal(timingSafeEqualStr('secret-token-123', 'secret-token-123'), true);
  assert.equal(timingSafeEqualStr('secret-token-123', 'secret-token-124'), false);
  assert.equal(timingSafeEqualStr('short', 'longer'), false);
  assert.equal(timingSafeEqualStr('', ''), false);

  const req = new Request('https://valetrace.com/api/me', { headers: { cookie: 'bad=%E0%A4%A; vs_sess=good123; bare' } });
  const parsed = cookies(req);
  assert.equal(parsed.vs_sess, 'good123');
  assert.equal(parsed.bad, '%E0%A4%A');
});

test('Security: safeNext blocks open redirects and protocol-relative URLs', () => {
  assert.equal(safeNext('/meet'), '/meet');
  assert.equal(safeNext('/start?package=business-site'), '/start?package=business-site');
  assert.equal(safeNext('/book?d=hello'), '/book?d=hello');
  assert.equal(safeNext('//evil.com/meet'), '');
  assert.equal(safeNext('https://evil.com/meet'), '');
  assert.equal(safeNext('/meet//evil.com'), '');
  assert.equal(safeNext('/meet\\evil.com'), '');
  assert.equal(safeNext('javascript:alert(1)'), '');
  assert.equal(safeNext('/admin'), '');
});

test('Security: lead and quote endpoints enforce body size caps (413)', async () => {
  const huge = JSON.stringify({ name: 'Test User', email: 'test@example.com', note: 'x'.repeat(30000), message: 'x'.repeat(30000) });
  const rLead = await leadPost({ request: new Request('https://valetrace.com/api/lead', { method: 'POST', body: huge }), env: {} });
  assert.equal(rLead.status, 413);
  const rQuote = await quotePost({ request: new Request('https://valetrace.com/api/quote', { method: 'POST', body: huge }), env: {} });
  assert.equal(rQuote.status, 413);
});

test('Security headers, single top menu, and signed-in package routing stay intact', () => {
  const headers = readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: SAMEORIGIN/);
  assert.match(headers, /Strict-Transport-Security:/);
  assert.match(headers, /form-action 'self'/);
  assert.match(headers, /object-src 'none'/);

  const siteHeader = readFileSync(new URL('../src/components/SiteHeader.astro', import.meta.url), 'utf8');
  assert.doesNotMatch(siteHeader, /hd-tog|hd-sheet/);

  const baseAstro = readFileSync(new URL('../src/layouts/Base.astro', import.meta.url), 'utf8');
  assert.ok(baseAstro.includes("'/portal' + startSearch"));

  const lxPages = readFileSync(new URL('../src/styles/lx-pages.css', import.meta.url), 'utf8');
  assert.ok(lxPages.includes('section.cta-band') && lxPages.includes('padding:0!important'));
});
