import { json, adminGuard, ipOf } from '../../_lib/util.js';
export async function onRequestGet({ request, env }) {
  const g = await adminGuard(request, env, ipOf(request)); if (g) return json({ ok: false, error: g === 429 ? 'Too many failed sign-in attempts. Try again in an hour.' : 'Unauthorized' }, g);
  const [q, l, c] = await Promise.all([
    env.DB.prepare('SELECT * FROM quotes ORDER BY id DESC LIMIT 200').all(),
    env.DB.prepare('SELECT * FROM leads ORDER BY id DESC LIMIT 200').all(),
    env.DB.prepare("SELECT session, MIN(created_at) started, COUNT(*) n, GROUP_CONCAT(role || ': ' || substr(content,1,600), char(10)) transcript FROM (SELECT * FROM chats ORDER BY id) GROUP BY session ORDER BY started DESC LIMIT 100").all(),
  ]);
  return json({ ok: true, quotes: q.results, leads: l.results, chats: c.results }, 200, { 'cache-control': 'no-store' });
}
