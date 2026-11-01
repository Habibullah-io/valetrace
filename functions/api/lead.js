import { json, ipOf, rateLimit, notify, clip, isEmail } from '../_lib/util.js';
import { linkAtt } from '../_lib/v8.js';
export async function onRequestPost({ request, env }) {
  const ip = ipOf(request); let d; try { d = await request.json(); } catch { return json({ ok: false }, 400); }
  if (!isEmail(d.email)) return json({ ok: false, error: 'Valid email required' }, 400);
  if (!(await rateLimit(env, `l:${ip}`, 10, 3600))) return json({ ok: false, error: 'Too many requests' }, 429);
  await env.DB.prepare('INSERT INTO leads (name,email,source,note,session) VALUES (?,?,?,?,?)').bind(clip(d.name, 200), clip(d.email, 200), clip(d.source || 'chat', 50), clip(d.note, 1000), clip(d.session, 80)).run();
  await notify(env, `New ${clip(d.source || 'chat', 20)} lead: ${clip(d.email, 200)}`, `${clip(d.name, 200)} <${clip(d.email, 200)}>\n${clip(d.note, 1000)}`);
  try { await linkAtt(env, d.attachments, 'lead', clip(d.email, 200)); } catch {}
  return json({ ok: true });
}
