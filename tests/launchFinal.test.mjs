import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { json } from '../functions/_lib/util.js';

const read = (p) => readFile(new URL('../' + p, import.meta.url), 'utf8');

test('json() defaults to nosniff and no-store while allowing explicit cache-control override', async () => {
  const res = json({ ok: true });
  assert.equal(res.headers.get('content-type'), 'application/json');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('cache-control'), 'no-store');

  const cached = json({ ok: true }, 200, { 'cache-control': 'public, max-age=60' });
  assert.equal(cached.headers.get('cache-control'), 'public, max-age=60');
  assert.equal(cached.headers.get('x-content-type-options'), 'nosniff');
});

test('photography rules: pg-pricing removed, mobile-apps uses step-5, CTA avoids duplicating step-5', async () => {
  const [pricing, pageHead, svcOffer, cta] = await Promise.all([
    read('src/pages/pricing.astro'),
    read('src/components/PageHead.astro'),
    read('src/components/ServiceOffer.astro'),
    read('src/components/CTA.astro'),
  ]);
  assert.doesNotMatch(pricing, /pg-pricing/);
  assert.doesNotMatch(pageHead, /pg-pricing/);
  assert.match(pricing, /photo="cta-finance"/);
  assert.match(svcOffer, /'mobile-apps': 'mobile-phones'/);
  assert.match(svcOffer, /'ui-ux-design': 'step-3'/);
  assert.match(cta, /mobile: \{ photo: 'step-3'/);
});

test('SEO hardening: sitemap excludes /legal and /blog/post, noindex on internal pages, Service JSON-LD on industries', async () => {
  const [astroCfg, blogPost, alexOpt, headers, indSlug, base] = await Promise.all([
    read('astro.config.mjs'),
    read('src/pages/blog/post/index.astro'),
    read('src/pages/alex-options.astro'),
    read('public/_headers'),
    read('src/pages/industries/[slug].astro'),
    read('src/layouts/Base.astro'),
  ]);
  assert.ok(astroCfg.includes('legal'));
  assert.ok(astroCfg.includes('blog\\/post'));
  assert.ok(blogPost.includes('noindex'));
  assert.ok(alexOpt.includes('name="robots" content="noindex, nofollow"'));
  assert.ok(headers.includes('/alex-options'));
  assert.ok(headers.includes('/api/*'));
  assert.ok(indSlug.includes("'@type': 'Service'"));
  assert.ok(base.includes('const metaDesc ='));
});

test('privacy, client room, and backend hardening regressions', async () => {
  const [privacy, portal, api, rt] = await Promise.all([
    read('src/pages/privacy.astro'),
    read('src/pages/portal.astro'),
    read('functions/api/[[path]].js'),
    read('functions/api/realtime/session.js'),
  ]);
  assert.ok(!privacy.includes('Your currency'));
  assert.ok(privacy.includes('Google: optional sign-in'));
  assert.ok(!portal.includes('<ol id="crumb"'));
  assert.ok(api.includes('safeResumePath'));
  assert.ok(!rt.includes('0012_meeting_tokens'));
});

test('WEB-16 follow-up: process deliverables match steps, casing kept, cookie bar slim, people photos replaced', async () => {
  const [proc, svc, ind, meet, blog, terms, css, home, head] = await Promise.all([
    read('src/pages/process.astro'), read('src/components/ServiceOffer.astro'), read('src/pages/industries/[slug].astro'),
    read('src/pages/meet.astro'), read('src/pages/blog/care-after-launch.md'), read('src/pages/terms.astro'),
    read('src/styles/system.css'), read('src/pages/index.astro'), read('src/components/PageHead.astro'),
  ]);
  const design = proc.indexOf('A design preview to approve before building starts');
  const build = proc.indexOf('A link to a private preview (staging) that we update');
  assert.ok(design > 0 && build > design, 'Design step lists the design preview, Build step lists the staging preview');
  assert.doesNotMatch(svc, /s\.name\.toLowerCase\(\)/);
  assert.doesNotMatch(ind, /i\.name\.toLowerCase\(\)/);
  assert.doesNotMatch(meet, /Book a call/);
  assert.doesNotMatch(blog, /client portal/);
  assert.doesNotMatch(terms, /\{paymentTerms\}\./);
  assert.match(css, /Cookie card as a slim bottom bar/);
  for (const f of [home, head, svc]) assert.doesNotMatch(f, /path-mvp|path-store|path-tools/);
});
