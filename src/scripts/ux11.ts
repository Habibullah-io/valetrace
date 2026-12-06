// v11 UX layer: scroll-spy for on-page navs, contextual sticky action bar, route-level niceties.
const spy = [...document.querySelectorAll<HTMLAnchorElement>('a[data-spy]')];
if (spy.length) {
  const tg = spy.map((a) => [a, document.getElementById(a.hash.slice(1))] as const).filter(([, t]) => t);
  let cur: HTMLAnchorElement | null = null, raf = 0;
  const run = () => { raf = 0; let a: HTMLAnchorElement | null = null; for (const [l, t] of tg) if (t!.getBoundingClientRect().top < 200) a = l;
    if (a === cur) return; cur?.removeAttribute('aria-current'); cur = a; if (a) { a.setAttribute('aria-current', 'location'); a.parentElement!.scrollTo({ left: a.offsetLeft - 24, behavior: 'smooth' }); } };
  addEventListener('scroll', () => { if (!raf) raf = requestAnimationFrame(run); }, { passive: true }); run();
}
const sb = document.querySelector<HTMLElement>('[data-sb11]');
if (sb) {
  document.documentElement.classList.add('has-sb11');
  const foot = document.querySelector('footer');
  let footIn = false;
  if (foot) new IntersectionObserver(([e]) => { footIn = e.isIntersecting; tick(); }).observe(foot);
  const tick = () => sb.classList.toggle('on', scrollY > 520 && !footIn);
  addEventListener('scroll', tick, { passive: true }); tick();
}
// external-looking links in new tab are fine; mark pending navigation for perceived speed
document.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest('a'); if (!a || a.target || e.metaKey || e.ctrlKey || a.origin !== location.origin || a.hash && a.pathname === location.pathname) return; document.documentElement.classList.add('nav11'); });
addEventListener('pageshow', () => document.documentElement.classList.remove('nav11'));
