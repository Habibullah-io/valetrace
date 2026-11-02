// v5: minimal, dependency-free interactions.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
export function toast(msg: string, kind: 'ok' | 'err' | string = 'ok') {
  let h = document.getElementById('toasts');
  if (!h) { h = document.createElement('div'); h.id = 'toasts'; h.setAttribute('role', 'status'); h.setAttribute('aria-live', 'polite'); document.body.append(h); }
  const t = document.createElement('div'); t.className = 'toast' + (kind === 'err' || kind === '!' ? ' err' : '');
  t.innerHTML = `<span aria-hidden="true">${kind === 'err' || kind === '!' ? '!' : '✓'}</span><span></span>`; (t.lastChild as HTMLElement).textContent = msg;
  h.append(t); setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 320); }, 3200);
}
(window as any).toast = toast;
export const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
export const busy = (b: HTMLButtonElement | null, on: boolean) => { if (!b) return; b.disabled = on; b.setAttribute('aria-busy', String(on)); };
export async function postJSON(url: string, data: any, headers: Record<string, string> = {}) {
  let r: Response;
  try { r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(data) }); }
  catch { throw new Error('Network error — check your connection and try again.'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `Something went wrong (${r.status}). Please try again.`), { status: r.status });
  return j;
}
// reveals
(window as any).__fx = 1;
if (reduce || !('IntersectionObserver' in window)) document.querySelectorAll('.reveal,.sp13-io').forEach((e) => e.classList.add('in'));
else { const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -4% 0px', threshold: 0 });
  document.querySelectorAll('.reveal,.sp13-io').forEach((el) => io.observe(el));
  setTimeout(() => document.querySelectorAll('.reveal:not(.in),.sp13-io:not(.in)').forEach((el) => { if (el.getBoundingClientRect().top < innerHeight) el.classList.add('in'); }), 1800); }
// hover prefetch for same-origin links
const pre = new Set<string>();
document.addEventListener('pointerover', (e) => { const a = (e.target as HTMLElement).closest?.('a[href^="/"]') as HTMLAnchorElement | null; if (!a || pre.has(a.pathname) || a.pathname.startsWith('/api') || a.pathname === location.pathname) return;
  pre.add(a.pathname); const l = document.createElement('link'); l.rel = 'prefetch'; l.href = a.pathname; document.head.append(l); }, { passive: true });
// v6: spotlight cards, count-up stats, in-view animation triggers
document.addEventListener('pointermove', (e) => { const c = (e.target as HTMLElement).closest?.('.spot') as HTMLElement | null; if (!c) return; const b = c.getBoundingClientRect(); c.style.setProperty('--mx', `${e.clientX - b.left}px`); c.style.setProperty('--my', `${e.clientY - b.top}px`); }, { passive: true });
const countUp = (el: HTMLElement) => { const to = +el.dataset.count!, pre = el.dataset.pre || '', suf = el.dataset.suf || '', d = 1600, t0 = performance.now();
  const f = (t: number) => { const k = Math.min(1, (t - t0) / d), v = to * (1 - Math.pow(1 - k, 4)); el.textContent = pre + Math.round(v).toLocaleString('en-US') + suf; if (k < 1) requestAnimationFrame(f); }; reduce ? (el.textContent = pre + to.toLocaleString('en-US') + suf) : requestAnimationFrame(f); };
const io2 = 'IntersectionObserver' in window ? new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; const t = e.target as HTMLElement; t.classList.add('in-view'); t.querySelectorAll<HTMLElement>('.lr').forEach((r) => r.classList.add('go')); if (t.dataset.count) countUp(t); io2!.unobserve(t); }), { threshold: .35 }) : null;
document.querySelectorAll<HTMLElement>('[data-count],.iv').forEach((el) => io2 ? io2.observe(el) : el.classList.add('in-view'));
