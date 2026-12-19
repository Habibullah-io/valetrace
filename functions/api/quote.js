import { json, ipOf, turnstile, notify, clip, body } from '../_lib/util.js';
import { linkAtt } from '../_lib/v8.js';
import { createLead } from '../_lib/leadCapture.js';
export async function onRequestPost({ request, env }) {
  const ip = ipOf(request);
  let d; try { d = await body(request, 25000); } catch (e) { return json({ ok: false, error: e?.message === 'Too large' ? 'Request too large' : 'Bad JSON' }, e?.message === 'Too large' ? 413 : 400); }
  if (d._gotcha) return json({ ok: true });
  const message = clip(d.message || d.description, 5000).trim();
  if (message.length < 10) return json({ ok: false, error: 'Add a few sentences about the project' }, 400);
  if (!(await turnstile(env, d['cf-turnstile-response'], ip))) return json({ ok: false, error: 'Verification failed' }, 403);
  try {
    const made = await createLead(env, {
      name: d.name, email: d.email, phone: d.phone, source: 'quote',
      build_type: d.build_type || d.package, budget_range: d.budget_range || d.budget,
      message, note: message, idem_key: d.idem_key,
    }, { rate: { key: `q:${ip}`, limit: 5, window: 3600 } });
    if (made.error) return json({ ok: false, error: made.error }, made.status || 400);
    if (made.duplicate) return json({ ok: true, id: made.id, duplicate: true });
    const q = await env.DB.prepare('INSERT INTO quotes (name,email,company,package,budget,timeline,description,existing,estimate,ip) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id')
      .bind(made.lead.name, made.lead.email, clip(d.company, 120), made.lead.build_type, made.lead.budget_range, clip(d.timeline, 40), message, clip(d.existing, 300), '', ip).first();
    await env.DB.prepare('UPDATE leads SET ref=? WHERE id=?').bind('q:' + q.id, made.id).run();
    try { await linkAtt(env, d.attachments, 'quote', String(q.id)); } catch {}
    const mail = await notify(env, `New quote: ${made.lead.name} (${made.lead.build_type || 'project'})`, `Name: ${made.lead.name}\nEmail: ${made.lead.email}\nPhone: ${made.lead.phone || '—'}\nCompany: ${clip(d.company, 120)}\nBuild: ${made.lead.build_type}\nBudget: ${made.lead.budget_range}\n\n${message}`);
    await notify(env, 'We received your quote request', `Hi ${made.lead.name},\n\nThanks for the request. We will reply within 1 business day with questions and a fixed price. Nothing is billed until you accept a written proposal.\n\n— Valetrace`, made.lead.email);
    return json({ ok: true, id: made.id, quote_id: q.id, email: mail });
  } catch (e) { console.error('quote error', e); return json({ ok: false, error: 'Could not submit your quote request. Please try again.' }, 500); }
}
