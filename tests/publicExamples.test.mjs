import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

const page = readFileSync(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
const portal = readFileSync(new URL('../src/pages/portal.astro', import.meta.url), 'utf8');
const base = readFileSync(new URL('../src/layouts/Base.astro', import.meta.url), 'utf8');

test('homepage example navigation resolves to its section', () => {
  assert.match(page, /\['Examples', '#examples'\]/);
  assert.match(page, /id="examples"/);
});

test('all featured demos link to existing routes', () => {
  for (const route of ['saas-dashboard', 'clinic-booking', 'cafe-site']) {
    assert.ok(existsSync(new URL(`../src/pages/demos/${route}.astro`, import.meta.url)), `${route} route exists`);
    assert.match(page, new RegExp(`/demos/${route}`));
  }
});

test('sample room links launch the read-only client portal demo', () => {
  assert.match(page, /href="\/portal\?demo=client"/);
  assert.match(base, /\/portal\?demo=client/);
  assert.match(portal, /q\.get\('demo'\) === 'client' && !DEMO\(\)/);
});
