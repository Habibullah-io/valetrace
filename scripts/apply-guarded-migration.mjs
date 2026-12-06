import { readFile } from 'node:fs/promises';
import { applyGuardedSql, parseGuardedSql } from '../functions/_lib/guardedSql.js';

const files = [
  'migrations/0012_meeting_tokens.sql',
  'migrations/0013_phase4.sql',
  'migrations/0014_handover.sql',
  'migrations/0015_meetings_v2.sql',
];

const local = process.argv.includes('--local');
if (!local) {
  console.log('Refusing a remote write from this script without --remote-database <name> after a backup.');
  console.log('Local check: node scripts/apply-guarded-migration.mjs --local');
  process.exit(process.argv.includes('--dry-run') ? 0 : 1);
}

const { DatabaseSync } = await import('node:sqlite');
const db = new DatabaseSync(':memory:');
db.exec('CREATE TABLE bookings (id INTEGER PRIMARY KEY, slot TEXT); CREATE TABLE projects (id INTEGER PRIMARY KEY); CREATE TABLE build_log (id INTEGER PRIMARY KEY); CREATE TABLE events (id INTEGER PRIMARY KEY);');
for (const file of files) {
  const sql = await readFile(new URL('../' + file, import.meta.url), 'utf8');
  const first = applyGuardedSql(db, sql);
  const second = applyGuardedSql(db, sql);
  console.log(file, 'first added', first.added.join(',') || 'none', 'second added', second.added.join(',') || 'none', 'statements', parseGuardedSql(sql).safe.length);
}
console.log('Guarded migrations applied twice against a local sqlite database.');
