// v11 UX layer: scroll-spy for on-page navs, contextual sticky action bar, route-level niceties.
const spy = [...document.querySelectorAll<HTMLAnchorElement>('a[data-spy]')];
if (spy.length && 'IntersectionObserver' in window) {
  const map = new Map(spy.map((a) => [a.hash.slice(1), a] as const));
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (!e.isIntersecting) return; spy.forEach((a) => a.removeAttribute('aria-current')); const a = map.get(e.target.id); if (a) { a.setAttribute('aria-current', 'location'); a.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } }), { rootMargin: '-35% 0px -60% 0px' });
  map.forEach((_a, id) => { const t = document.getElementById(id); if (t) io.observe(t); });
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
