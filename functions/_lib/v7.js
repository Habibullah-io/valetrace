// v7: careers applications + editable team / clients / testimonials
import { json, clip, isEmail, rateLimit, notify } from './util.js';
const KINDS = ['team', 'client', 'testimonial', 'case'], ST = ['new', 'reviewing', 'interview', 'rejected', 'hired'];
const url = (u) => { u = clip(u, 400).trim(); return /^https:\/\/|^\/img\//.test(u) ? u : ''; };
export async function public7(p, m, req, env, ip, body) {
  if (p === 'apply' && m === 'POST') {
    const d = await body(req, 8000); if (d._gotcha) return json({ ok: true });
    if (!clip(d.name, 120).trim() || !isEmail(d.email) || clip(d.note, 3000).trim().length < 20 || !clip(d.role, 80)) return json({ ok: false, error: 'Please complete name, a valid email, area and a short note (20+ characters).' }, 400);
    if (!(await rateLimit(env, `apply:${ip}`, 5, 3600))) return json({ ok: false, error: 'Too many applications, try later' }, 429);
    await env.DB.prepare('INSERT INTO applications (name,email,role,location,years,url,note) VALUES (?,?,?,?,?,?,?)').bind(clip(d.name, 120), clip(d.email, 200).toLowerCase(), clip(d.role, 80), clip(d.location, 120), Math.max(0, Math.min(50, parseInt(d.years) || 0)), url(d.url), clip(d.note, 3000)).run();
    try { await notify(env, `New job application: ${clip(d.name, 80)} (${clip(d.role, 60)})`, `${d.name} <${d.email}>\n${d.role} · ${d.location || ''}\n\n${clip(d.note, 3000)}`); } catch {}
    return json({ ok: true });
  }
  if (p === 'content' && m === 'GET') return json({ ok: true, items: (await env.DB.prepare('SELECT kind,name,role,body,image,url FROM site_content WHERE published=1 ORDER BY kind,sort,id').all()).results }, 200, { 'cache-control': 'public, max-age=60' });
  return null;
}
export async function admin7(a, seg, m, req, env, body) {
  if (a === 'v7' && m === 'GET') {
    const [apps, content] = await Promise.all([env.DB.prepare('SELECT * FROM applications ORDER BY id DESC LIMIT 500').all(), env.DB.prepare('SELECT * FROM site_content ORDER BY kind,sort,id').all()]);
    return json({ ok: true, applications: apps.results, content: content.results });
  }
  if (m !== 'POST' || !['application', 'site'].includes(seg[1])) return null;
  const d = await body(req, 20000), id = parseInt(seg[2]) || 0;
  if (seg[1] === 'application') {
    if (seg[3] === 'delete') await env.DB.prepare('DELETE FROM applications WHERE id=?').bind(id).run();
    else if (ST.includes(d.status)) await env.DB.prepare('UPDATE applications SET status=? WHERE id=?').bind(d.status, id).run();
    else return json({ ok: false, error: 'Bad status' }, 400);
    return json({ ok: true });
  }
  if (seg[3] === 'delete') { await env.DB.prepare('DELETE FROM site_content WHERE id=?').bind(id).run(); return json({ ok: true }); }
  if (!KINDS.includes(d.kind) || !clip(d.name, 120).trim()) return json({ ok: false, error: 'Kind and name are required' }, 400);
  const v = [d.kind, clip(d.name, 120), clip(d.role, 160), clip(d.body, d.kind === 'case' ? 4000 : 1500), url(d.image), url(d.url), parseInt(d.sort) || 0, d.published ? 1 : 0];
  if (id) await env.DB.prepare('UPDATE site_content SET kind=?,name=?,role=?,body=?,image=?,url=?,sort=?,published=? WHERE id=?').bind(...v, id).run();
  else await env.DB.prepare('INSERT INTO site_content (kind,name,role,body,image,url,sort,published) VALUES (?,?,?,?,?,?,?,?)').bind(...v).run();
  return json({ ok: true });
}
