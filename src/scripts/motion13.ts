// v13 motion: Lenis smooth scroll + GSAP ScrollTrigger (parallax, pinned track, counters), lazy-loaded after idle.
// Content never depends on this file: everything is visible without it.
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(pointer: fine)').matches;

// cheap pointer effects (no libs)
if (!reduce && fine) {
  document.addEventListener('pointermove', (e) => {
    const t = (e.target as HTMLElement).closest?.('.tilt13') as HTMLElement | null; if (!t) return;
    const b = t.getBoundingClientRect(), x = (e.clientX - b.left) / b.width - 0.5, y = (e.clientY - b.top) / b.height - 0.5;
    t.style.transform = `perspective(1000px) rotateX(${(-y * 5).toFixed(2)}deg) rotateY(${(x * 7).toFixed(2)}deg)`;
  }, { passive: true });
  document.addEventListener('pointerout', (e) => { const t = (e.target as HTMLElement).closest?.('.tilt13') as HTMLElement | null; if (t && !t.contains(e.relatedTarget as Node)) t.style.transform = ''; });
}

let started = false;
async function start() {
  if (started || reduce) return; started = true;
  const [{ gsap }, { ScrollTrigger }, Lenis] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger'), import('lenis').then((m) => m.default)]);
  gsap.registerPlugin(ScrollTrigger);
  document.documentElement.classList.add('mo13');
  if (fine && innerWidth >= 1024) {
    const lenis = new Lenis({ lerp: 0.12, wheelMultiplier: 1 });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
    document.addEventListener('click', (e) => { const a = (e.target as HTMLElement).closest?.('a[href^="#"],a[href^="/#"]') as HTMLAnchorElement | null; if (!a || (a.pathname !== location.pathname)) return; const el = a.hash && document.querySelector(a.hash); if (el) { e.preventDefault(); lenis.scrollTo(el as HTMLElement, { offset: -80 }); } });
  }
  // parallax mockups
  document.querySelectorAll<HTMLElement>('[data-par]').forEach((el) => {
    const s = +(el.dataset.par || 40);
    gsap.fromTo(el, { y: s }, { y: -s, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } });
  });
  // scale-in hero frame
  document.querySelectorAll<HTMLElement>('[data-zoom]').forEach((el) => gsap.fromTo(el, { scale: 0.92, rotateX: 8 }, { scale: 1, rotateX: 0, ease: 'none', scrollTrigger: { trigger: el, start: 'top 95%', end: 'top 35%', scrub: true } }));
  // pinned horizontal track
  if (innerWidth >= 1024) document.querySelectorAll<HTMLElement>('.pin13').forEach((p) => {
    const tr = p.querySelector<HTMLElement>('.pin13-track'); if (!tr) return;
    const dist = () => Math.max(0, tr.scrollWidth - p.clientWidth);
    if (dist() < 40) return;
    gsap.to(tr, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: p, start: 'center center', end: () => '+=' + dist(), pin: true, scrub: 0.6, invalidateOnRefresh: true } });
  });
  // counters (only elements that carry a real number)
  document.querySelectorAll<HTMLElement>('[data-count13]').forEach((el) => {
    const end = +el.dataset.count13!, o = { v: 0 };
    ScrollTrigger.create({ trigger: el, start: 'top 90%', once: true, onEnter: () => gsap.to(o, { v: end, duration: 1.4, ease: 'power2.out', onUpdate: () => (el.textContent = Math.round(o.v).toLocaleString('en-US')) }) });
  });
  // progress line
  const pl = document.getElementById('prog8'); if (pl) ScrollTrigger.create({ start: 0, end: 'max', onUpdate: (s) => pl.style.setProperty('--p', String(s.progress)) });
  requestAnimationFrame(() => ScrollTrigger.refresh());
}
if (!reduce) {
  const go = () => { start(); ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((e) => removeEventListener(e, go)); };
  ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'].forEach((e) => addEventListener(e, go, { passive: true, once: true }));
  const idle = (window as any).requestIdleCallback || ((f: any) => setTimeout(f, 2500));
  addEventListener('load', () => idle(go, { timeout: 4000 }));
}
