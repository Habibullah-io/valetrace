// v8 micro-interactions: scroll progress, magnetic CTAs, card tilt, click ripple, exit-intent capture.
import { postJSON, toast } from './fx';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches, fine = matchMedia('(pointer:fine)').matches;
const prog = document.getElementById('prog8');
if (prog) { const u = () => { const h = document.documentElement.scrollHeight - innerHeight; prog.style.transform = `scaleX(${h > 0 ? scrollY / h : 0})`; }; u(); addEventListener('scroll', u, { passive: true }); }
if (!reduce && fine) {
  document.querySelectorAll<HTMLElement>('.mag8, .btn-lg.btn-sig').forEach((b) => {
    b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); b.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`; });
    b.addEventListener('pointerleave', () => (b.style.transform = ''));
  });
  document.querySelectorAll<HTMLElement>('.svc, .ind, .tilt8').forEach((c) => {
    c.classList.add('tilt8');
    c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      c.style.transform = `perspective(900px) rotateX(${-y * 5}deg) rotateY(${x * 6}deg) translateY(-3px)`; c.style.setProperty('--mx', (x + 0.5) * 100 + '%'); c.style.setProperty('--my', (y + 0.5) * 100 + '%'); });
    c.addEventListener('pointerleave', () => (c.style.transform = ''));
  });
}
if (!reduce) document.addEventListener('pointerdown', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.btn'); if (!b) return;
  const r = b.getBoundingClientRect(), s = document.createElement('span'); s.className = 'rip8'; s.style.left = e.clientX - r.left + 'px'; s.style.top = e.clientY - r.top + 'px'; b.append(s); setTimeout(() => s.remove(), 650);
});
// exit intent: desktop = cursor leaves through the top; mobile = 40s + 50% scroll. Max once per 7 days, never on forms in progress.
const dlg = document.getElementById('exit8') as HTMLDialogElement | null;
if (dlg && !location.pathname.startsWith('/tools') && !location.pathname.startsWith('/start')) {
  const KEY = 'vs_exit8', seen = +(localStorage.getItem(KEY) || 0) > Date.now() - 7 * 864e5;
  const show = () => { if (dlg.open || seen || localStorage.getItem(KEY) && +localStorage.getItem(KEY)! > Date.now() - 7 * 864e5) return; if (document.querySelector('form :focus')) return; localStorage.setItem(KEY, String(Date.now())); dlg.showModal(); };
  (window as any).vsExit = () => { localStorage.removeItem(KEY); dlg.showModal(); };
  if (!seen) {
    if (fine) setTimeout(() => document.addEventListener('mouseout', (e) => { if (!(e as MouseEvent).relatedTarget && (e as MouseEvent).clientY < 8) show(); }), 6000);
    else setTimeout(() => addEventListener('scroll', function f() { if (scrollY > (document.documentElement.scrollHeight - innerHeight) * 0.5) { removeEventListener('scroll', f); show(); } }, { passive: true }), 40000);
  }
  dlg.addEventListener('click', (e) => { if (e.target === dlg || (e.target as HTMLElement).closest('[data-x]')) dlg.close(); });
  const f = document.getElementById('ex8f') as HTMLFormElement;
  f.onsubmit = async (e) => { e.preventDefault(); const em = f.elements.namedItem('email') as HTMLInputElement; if (!em.checkValidity()) { em.setAttribute('aria-invalid', 'true'); return; }
    try { await postJSON('/api/subscribe', { email: em.value, source: 'exit-intent', _gotcha: (f.elements.namedItem('_gotcha') as HTMLInputElement).value }); toast('Subscribed — thank you!'); dlg.close(); } catch (er: any) { toast(er.message, 'err'); } };
}
