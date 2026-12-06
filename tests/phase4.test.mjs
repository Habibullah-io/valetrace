import test from 'node:test';
import assert from 'node:assert/strict';
import { pipelineSteps, filterClientBuildLog, formatTimelineEvent, approvalTrail, digestPlan, changeRequestTransition, anonymizeExcerpt } from '../functions/_lib/phase4.js';
import { describeHealth, storeAttachment, D1_FILE_MAX } from '../functions/_lib/golive.js';

test('pipeline stepper advances with real project status and names who is waiting', () => {
  const design = pipelineSteps({ projectStatus: 'design', leadStage: 'deposit_paid', dates: { design: '2026-11-01' }, links: { design: '#/files/4' }, ctx: {} });
  assert.equal(design.find((s) => s.id === 'blueprint').state, 'done');
  assert.equal(design.find((s) => s.id === 'design').state, 'current');
  assert.equal(design.find((s) => s.id === 'design').waitingOn, 'studio');
  assert.equal(design.find((s) => s.id === 'design').enteredAt, '2026-11-01');
  assert.equal(design.find((s) => s.id === 'build').state, 'upcoming');
  const verify = pipelineSteps({ projectStatus: 'verify', ctx: { stagingApproved: false } });
  assert.equal(verify.find((s) => s.id === 'verify').waitingOn, 'you');
  const launched = pipelineSteps({ projectStatus: 'launched', leadStage: 'warranty' });
  assert.equal(launched.find((s) => s.id === 'care').state, 'current');
  assert.equal(launched.find((s) => s.id === 'launch').state, 'done');
});

test('client build log hides internal rows and raw payloads', () => {
  const rows = filterClientBuildLog([
    { id: 1, summary: 'Sign-in form is on staging', visible: 1, ci_status: 'pass', source: 'github' },
    { id: 2, summary: 'Internal note', visible: 1, internal: 1 },
    { id: 3, summary: 'Hidden', visible: 0 },
    { id: 4, summary: '', visible: 1 },
    { id: 5, summary: 'Secret', source: 'internal', visible: 1 },
  ]);
  assert.deepEqual(rows.map((r) => r.id), [1]);
  const event = formatTimelineEvent({ id: 9, summary: 'Checks passed', ci_status: 'pass', raw_message: '{"payload":true}', url: 'https://api.github.com/repos/x' });
  assert.equal(event.summary, 'Checks passed');
  assert.equal(event.href, null);
  assert.equal(JSON.stringify(event).includes('payload'), false);
  assert.equal(anonymizeExcerpt({ summary: 'Client #12 saw the form', visible: 1, human_reviewed: 1 }).summary, 'a project saw the form');
  assert.equal(anonymizeExcerpt({ summary: 'The booking form is on staging', visible: 1, human_reviewed: 1, internal: 0 }).summary, 'The booking form is on staging');
});

test('approval decisions write an audit trail and drafts are not sent', () => {
  const granted = approvalTrail({ actor: 'Ada', decision: 'approve', subject: 'milestone:3', comment: 'Looks right' });
  assert.equal(granted.action, 'approval.granted');
  assert.equal(granted.detail, 'Looks right');
  assert.equal(approvalTrail({ decision: 'maybe' }).error, 'Choose approve or request changes');
  assert.deepEqual(changeRequestTransition('draft', 'draft'), { status: 'draft', notify: false });
  assert.equal(changeRequestTransition('draft', 'confirm').notify, true);
  assert.equal(changeRequestTransition('new', 'confirm').error, 'Only a draft can be confirmed');
});

test('digest email is skipped during quiet hours and never repeats the same day', () => {
  const first = digestPlan({ keys: [], projectId: 7, day: '2026-11-15', hour: 10, weekday: 0 });
  assert.equal(first.send, true);
  const again = digestPlan({ keys: [first.key], projectId: 7, day: '2026-11-15', hour: 11, weekday: 0 });
  assert.equal(again.send, false);
  assert.equal(again.reason, 'duplicate');
  const quiet = digestPlan({ keys: [], projectId: 7, day: '2026-11-15', hour: 22, weekday: 0 });
  assert.equal(quiet.reason, 'quiet-hours');
  const weekly = digestPlan({ keys: [], projectId: 7, day: '2026-11-15', hour: 10, weekday: 3, frequency: 'weekly' });
  assert.equal(weekly.reason, 'weekly');
});

test('setup health reports configuration without exposing secrets', () => {
  const health = describeHealth({
    STRIPE_SECRET_KEY: 'sk_test_secret_value',
    STRIPE_WEBHOOK_SECRET: 'whsec_secret',
    RESEND_API_KEY: 're_secret',
    NOTIFY_FROM: 'Valetrace <onboarding@resend.dev>',
    NOTIFY_TO: 'hello@valetrace.com',
    OPENAI_API_KEY: 'sk-openai',
    SITE_URL: 'https://verishipped.pages.dev',
  });
  const blob = JSON.stringify(health);
  assert.equal(blob.includes('sk_test_secret_value'), false);
  assert.equal(blob.includes('whsec_secret'), false);
  assert.equal(blob.includes('re_secret'), false);
  assert.equal(health.stripe.configured, true);
  assert.equal(health.notifyFrom.configured, false);
  assert.equal(health.siteUrl.configured, false);
  assert.equal(health.r2.configured, false);
});

test('R2 failure falls back for small files and refuses oversized ones', async () => {
  const env = { FILES: { async put() { throw new Error('unavailable'); } } };
  const small = await storeAttachment(env, { key: 'a', bytes: new Uint8Array(8), type: 'text/plain', size: 8 });
  assert.equal(small.store, 'd1');
  const big = await storeAttachment(env, { key: 'b', bytes: new Uint8Array(8), type: 'text/plain', size: D1_FILE_MAX + 1 });
  assert.equal(big.status, 503);
});
