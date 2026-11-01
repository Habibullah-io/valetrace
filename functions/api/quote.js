import { json, ipOf, rateLimit, turnstile, notify, clip, isEmail } from '../_lib/util.js';
import { linkAtt } from '../_lib/v8.js';
export async function onRequestPost({ request, env }) {
  const ip = ipOf(request);
  let d; try { d = await request.json(); } catch { return json({ ok: false, error: 'Bad JSON' }, 400); }
  if (d._gotcha) return json({ ok: true });
  if (!isEmail(d.email)) return json({ ok: false, error: 'Valid email required' }, 400);
  if (!clip(d.description).trim()) return json({ ok: false, error: 'Description required' }, 400);
  if (!(await rateLimit(env, `q:${ip}`, 5, 3600))) return json({ ok: false, error: 'Too many requests, try later.' }, 429);
  if (!(await turnstile(env, d['cf-turnstile-response'], ip))) return json({ ok: false, error: 'Verification failed' }, 403);
  const f = ['name', 'email', 'company', 'package', 'budget', 'timeline', 'description', 'existing', 'estimate'].map((k) => clip(d[k]));
  const r = await env.DB.prepare('INSERT INTO quotes (name,email,company,package,budget,timeline,description,existing,estimate,ip) VALUES (?,?,?,?,?,?,?,?,?,?)').bind(...f, ip).run();
  await env.DB.prepare("INSERT INTO leads (name,email,source,note,stage,ref) VALUES (?,?,'quote',?,'new',?)").bind(f[0], f[1], `${f[3]} · ${f[4]} · ${String(f[6]).slice(0, 300)}`, 'q:' + r.meta.last_row_id).run();
  const mail = await notify(env, `New quote: ${f[0]} (${f[3]})`, `Name: ${f[0]}\nEmail: ${f[1]}\nCompany: ${f[2]}\nPackage: ${f[3]}\nBudget: ${f[4]}\nTimeline: ${f[5]}\nEstimate: ${f[8]}\n\n${f[6]}\n\nExisting: ${f[7]}`);
  await notify(env, 'We received your project request', `Hi ${f[0] || 'there'},\n\nThanks for telling us about your project. We will review it and reply in writing within one business day, usually with a few questions and a price range.\n\nHave questions? Just reply to this email or message us in the chat on the site, everything is handled in writing.\n\n— VeriShipped`, f[1], { label: 'Open your project brief', url: 'https://verishipped.pages.dev/start' });
  try { await linkAtt(env, d.attachments, 'quote', String(r.meta.last_row_id)); } catch {}
  return json({ ok: true, id: r.meta?.last_row_id, email: mail });
}
