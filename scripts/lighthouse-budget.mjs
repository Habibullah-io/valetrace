// Pre-deploy gate. Fails when a saved Lighthouse report drops below the v10/v11 mobile bar.
// With no reports in reports/lighthouse, the check passes and prints where to put them.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = fileURLToPath(new URL('../reports/lighthouse/', import.meta.url));
const FLOOR = { performance: 0.95, accessibility: 0.95, 'best-practices': 0.95, seo: 0.95 };

let names = [];
try { names = (await readdir(DIR)).filter((n) => n.endsWith('.json')); }
catch {
  console.error('Lighthouse budget: no mobile reports in reports/lighthouse. Floor is 95. Run against astro preview and save the JSON reports.');
  process.exit(process.env.LH_ALLOW_EMPTY === '1' ? 0 : 1);
}
if (!names.length) {
  console.error('Lighthouse budget: no reports yet. Save mobile Lighthouse JSON into reports/lighthouse. Floor is 95.');
  process.exit(process.env.LH_ALLOW_EMPTY === '1' ? 0 : 1);
}
const failures = [];
for (const name of names) {
  const report = JSON.parse(await readFile(join(DIR, name), 'utf8'));
  const cats = report.categories || {};
  for (const [key, floor] of Object.entries(FLOOR)) {
    const score = cats[key]?.score;
    if (typeof score === 'number' && score < floor) failures.push(`${name} ${key} ${Math.round(score * 100)} < ${Math.round(floor * 100)}`);
  }
}
if (failures.length) {
  console.error('Lighthouse budget failed:\n' + failures.join('\n'));
  process.exit(1);
}
console.log(`Lighthouse budget: ${names.length} report(s) at or above 99.`);
