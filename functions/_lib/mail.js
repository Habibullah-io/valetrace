import { notify, rand, sha } from './util.js';

const now = () => Math.floor(Date.now() / 1000);

// next (optional, already checked by safeNext) rides in the link so sign-in can finish on another device.
export async function magicLink(env, origin, email, subject, intro, next = '') {
  const t = rand(32), h = await sha(t), link = `${origin}/api/auth/verify?t=${t}` + (next ? `&next=${encodeURIComponent(next)}` : '');
  const sent = await notify(env, subject, `${intro}\n\nSign in (link valid for 30 minutes, single use):\n${link}\n\n— Valetrace`, email);
  await env.DB.prepare('INSERT INTO magic (hash,email,exp,dev_link) VALUES (?,?,?,?)').bind(h, email, now() + 1800, sent === 'sent' ? null : link).run();
  return sent;
}
