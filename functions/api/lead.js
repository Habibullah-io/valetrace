import { json, ipOf, notify, clip } from '../_lib/util.js';
import { linkAtt } from '../_lib/v8.js';
import { createLead } from '../_lib/leadCapture.js';
export async function onRequestPost({ request, env }) {
  const ip = ipOf(request); let d; try { d = await request.json(); } catch { return json({ ok: false }, 400); }
  if (d._gotcha) return json({ ok: true });
  const note = clip(d.note, 1000).trim();
  try {
    const made = await createLead(env, {
      name: d.name, email: d.email, phone: d.phone, source: d.source || 'chat',
      message: note, note, session: d.session, idem_key: d.idem_key,
    }, { rate: { key: `l:${ip}`, limit: 10, window: 3600 } });
    if (made.error) return json({ ok: false, error: made.error }, made.status || 400);
    if (made.duplicate) return json({ ok: true, id: made.id, duplicate: true });
    await notify(env, `New ${clip(made.lead.source, 20)} lead: ${made.lead.email}`, `${made.lead.name} <${made.lead.email}>\n${note}`);
    try { await linkAtt(env, d.attachments, 'lead', made.lead.email); } catch {}
    return json({ ok: true, id: made.id });
  } catch (e) { return json({ ok: false, error: String(e.message || e).slice(0, 200) }, 500); }
}
