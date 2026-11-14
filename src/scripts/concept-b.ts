export function initB() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const nb = document.getElementById('nb')!;
  const stage = document.getElementById('stage');
  let ticking = false;
  const onScroll = () => {
    nb.classList.toggle('sc', scrollY > 20);
    if (stage && !reduced) {
      const r = stage.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, 1 - (r.top - innerHeight * 0.15) / (innerHeight * 0.6)));
      stage.style.setProperty('--rx', (14 * (1 - p)).toFixed(2) + 'deg');
      stage.style.setProperty('--sc', (0.94 + 0.06 * p).toFixed(3));
    }
    ticking = false;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  onScroll();

  const burger = document.getElementById('burger')!, m = document.getElementById('mnav')!;
  const set = (o: boolean) => { burger.setAttribute('aria-expanded', String(o)); m.hidden = !o; };
  burger.addEventListener('click', () => set(m.hidden));
  m.querySelectorAll('[data-close]').forEach((a) => a.addEventListener('click', () => set(false)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') set(false); });

  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
  document.querySelectorAll('[data-r]').forEach((el) => io.observe(el));

  // tabs
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];
  let auto: number | undefined;
  const select = (t: HTMLButtonElement, focus = false) => {
    tabs.forEach((x) => { const on = x === t; x.setAttribute('aria-selected', String(on)); x.tabIndex = on ? 0 : -1; document.getElementById(x.getAttribute('aria-controls')!)!.hidden = !on; });
    if (focus) t.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => { clearInterval(auto); select(t); });
    t.addEventListener('keydown', (e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { clearInterval(auto); select(tabs[(i + d + tabs.length) % tabs.length], true); } });
  });
  const ai = document.getElementById('ai');
  if (!reduced && ai && tabs.length) {
    let started = false;
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; auto = window.setInterval(() => { const i = tabs.findIndex((x) => x.getAttribute('aria-selected') === 'true'); select(tabs[(i + 1) % tabs.length]); }, 5000); } }, { threshold: 0.4 }).observe(ai);
  }
}
