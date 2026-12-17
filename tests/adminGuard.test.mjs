import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { adminGuard } from '../functions/_lib/util.js';

test('admin guard locks an IP out after 20 failed attempts, even with the right password', async () => {
  const db = new DatabaseSync(':memory:'); db.exec('CREATE TABLE rl (k TEXT PRIMARY KEY, n INTEGER NOT NULL, exp INTEGER NOT NULL); CREATE TABLE settings (k TEXT PRIMARY KEY, v TEXT);');
  const DB = { prepare(sql) { let a = []; return { bind(...v) { a = v; return this; }, async run() { return db.prepare(sql).run(...a); }, async first() { return db.prepare(sql).get(...a) || null; }, async all() { return { results: db.prepare(sql).all(...a) }; } }; } };
  const env = { DB, ADMIN_PASSWORD: 'correct-horse' };
  const req = (pw) => new Request('https://x/api/admin/x', { headers: { authorization: 'Bearer ' + pw } });
  assert.equal(await adminGuard(req('correct-horse'), env, '1.1.1.1'), 0);
  for (let i = 0; i < 20; i++) assert.equal(await adminGuard(req('wrong'), env, '1.1.1.1'), 401);
  assert.equal(await adminGuard(req('correct-horse'), env, '1.1.1.1'), 429);
  assert.equal(await adminGuard(req('correct-horse'), env, '2.2.2.2'), 0);
});
