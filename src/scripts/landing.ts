/**
 * Home page scroll scenes. Transform and opacity only.
 * - Reduced motion or Save-Data: nothing animates, everything is visible (html.lx-static).
 * - 2 cores or fewer: reveals and stacking stay; scrubbed 3D scenes and cursor tilt are skipped.
 */
type G = typeof import('gsap').default;

const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));

function splitWords(el: HTMLElement) {
  if (el.dataset.splitDone) return;
  el.dataset.splitDone = '1';
  const words = (el.textContent || '').trim().split(/\s+/);
  el.setAttribute('aria-label', words.join(' '));
  el.innerHTML = words.map((w, i) => `<span class="w" aria-hidden="true"><span style="--k:${i}">${w}</span></span>`).join(' ');
}

/** Sections marked data-stack stick when their bottom reaches the viewport bottom, so the next panel slides over them. */
function stickyStack() {
  const set = () => $$('[data-stack]').forEach((s) => s.style.setProperty('--stick', `${Math.min(0, innerHeight - s.offsetHeight)}px`));
  set();
  document.documentElement.classList.add('lx-sticky');
  document.fonts?.ready.then(set);
  addEventListener('load', set, { once: true });
  const ro = new ResizeObserver(set);
  $$('[data-stack]').forEach((s) => ro.observe(s));
  addEventListener('resize', set);
}

function accordion(animate: boolean) {
  const items = $$<HTMLDetailsElement>('.lx-q');
  items.forEach((d) => {
    const sum = d.querySelector('summary')!, body = d.querySelector<HTMLElement>('.lx-a')!;
    sum.addEventListener('click', (e) => {
      e.preventDefault();
      const open = !d.open;
      if (open) items.forEach((o) => { if (o !== d && o.open) close(o); });
      if (open) {
        d.open = true;
        if (animate) body.animate([{ height: '0px', opacity: 0 }, { height: `${body.scrollHeight}px`, opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22,1,.36,1)' });
      } else close(d);
    });
  });
  function close(d: HTMLDetailsElement) {
    const body = d.querySelector<HTMLElement>('.lx-a')!;
    if (!animate) { d.open = false; return; }
    const a = body.animate([{ height: `${body.scrollHeight}px`, opacity: 1 }, { height: '0px', opacity: 0 }], { duration: 320, easing: 'cubic-bezier(.22,1,.36,1)' });
    a.onfinish = () => { d.open = false; };
  }
}

/** Header nav: mark the link for the section in view. */
function activeNav() {
  const links = $$<HTMLAnchorElement>('.hd-nav a[href^="/#"]');
  if (!links.length) return;
  const map = new Map(links.map((l) => [l.getAttribute('href')!.slice(2), l]));
  const secs = [...map.keys()].map((id) => document.getElementById(id)).filter(Boolean) as HTMLElement[];
  const set = () => {
    const y = innerHeight * 0.4; let cur = '';
    for (const s of secs) { const r = s.getBoundingClientRect(); if (r.top <= y && r.bottom > y) cur = s.id; }
    links.forEach((l) => { if (l.getAttribute('href') === `/#${cur}`) l.setAttribute('aria-current', 'true'); else l.removeAttribute('aria-current'); });
  };
  set(); addEventListener('scroll', set, { passive: true }); addEventListener('resize', set);
}

function revealOnView() {
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -12% 0px' });
  $$('.lx-form [data-field]').forEach((f, i) => f.style.setProperty('--k', String(i)));
  $$('[data-split-words], .lx-form, .lx-svc-i, .lx-head, .lx-proc-side, .lx-price-head, .lx-alex-tx, .lx-faq').forEach((el) => io.observe(el));
}

function tilt(gsap: G) {
  $$('[data-tilt]').forEach((el) => {
    gsap.set(el, { transformPerspective: 900 });
    const rx = gsap.quickTo(el, 'rotationX', { duration: 0.5, ease: 'power3' });
    const ry = gsap.quickTo(el, 'rotationY', { duration: 0.5, ease: 'power3' });
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
      ry((x - 0.5) * 10); rx((0.5 - y) * 8);
      el.style.setProperty('--mx', `${x * 100}%`); el.style.setProperty('--my', `${y * 100}%`);
    });
    el.addEventListener('pointerleave', () => { rx(0); ry(0); });
  });
}

export async function initLanding() {
  const html = document.documentElement;
  (window as unknown as { __lx?: number }).__lx = 1;
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const save = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const weak = (navigator.hardwareConcurrency || 8) <= 2;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  $$('[data-split-words]').forEach(splitWords);
  stickyStack();
  activeNav();
  if (rm || save) { html.classList.add('lx-static'); html.classList.remove('lx-motion'); accordion(false); return; }
  html.classList.add('lx-motion');
  accordion(true);
  revealOnView();
  requestAnimationFrame(() => document.querySelector('.lx-hero')?.classList.add('is-in'));
  if (weak) { html.classList.add('lx-lite'); return; }

  const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
  gsap.registerPlugin(ScrollTrigger);
  const S = (trigger: Element, start = 'top bottom', end = 'bottom top', scrub: number | boolean = 0.5) => ({ trigger, start, end, scrub });

  // Hero: the photo drifts slower than the page; the copy lifts and fades as the next panel rises over it.
  const hero = document.querySelector('.lx-hero');
  if (hero) {
    gsap.to('[data-hero-media]', { yPercent: 20, scale: 1.04, ease: 'none', scrollTrigger: S(hero, 'top top', 'bottom top', true) });
    gsap.to('[data-hero-copy]', { yPercent: -18, opacity: 0.2, ease: 'none', scrollTrigger: S(hero, 'top top', 'bottom top', true) });
    gsap.to('[data-glass]', { yPercent: -40, ease: 'none', scrollTrigger: S(hero, 'top top', 'bottom top', true) });
    if (fine) {
      const g = document.querySelector<HTMLElement>('[data-glass]');
      const m = document.querySelector<HTMLElement>('.lx-hero-pic');
      if (g && m) {
        const gx = gsap.quickTo(g, 'x', { duration: 1, ease: 'power3' }), gy = gsap.quickTo(g, 'y', { duration: 1, ease: 'power3' });
        const grx = gsap.quickTo(g, 'rotationY', { duration: 1, ease: 'power3' }), gry = gsap.quickTo(g, 'rotationX', { duration: 1, ease: 'power3' });
        const mx = gsap.quickTo(m, 'x', { duration: 1.4, ease: 'power3' }), my = gsap.quickTo(m, 'y', { duration: 1.4, ease: 'power3' });
        gsap.set(g, { transformPerspective: 1000 });
        hero.addEventListener('pointermove', (e) => {
          const ev = e as PointerEvent, x = ev.clientX / innerWidth - 0.5, y = ev.clientY / innerHeight - 0.5;
          gx(x * 24); gy(y * 18); grx(x * 10); gry(-y * 8); mx(-x * 18); my(-y * 12);
        });
      }
    }
  }

  // Photo depth: inner image layers move against their frame.
  $$('[data-depth]').forEach((el) => gsap.fromTo(el, { yPercent: -7 }, { yPercent: 7, ease: 'none', scrollTrigger: S(el.parentElement!) }));

  // Services: cards rise out of a backward tilt.
  $$('[data-rise]').forEach((li, i) => gsap.fromTo(li, { y: 140, rotationX: 24, opacity: 0.001, transformPerspective: 1200, transformOrigin: '50% 100%' },
    { y: 0, rotationX: 0, opacity: 1, ease: 'power2.out', scrollTrigger: S(li, 'top bottom', `top ${(innerWidth < 760 ? 82 : 66) - (i % 2) * 4}%`, 0.6) }));

  // Panels being covered sink back slightly.
  $$('[data-stack]').forEach((sec) => {
    const next = sec.nextElementSibling;
    if (!next) return;
    const dim = document.createElement('div'); dim.className = 'lx-dim'; dim.setAttribute('aria-hidden', 'true'); sec.appendChild(dim);
    const inner = $$(':scope > .lx-wrap, :scope > .lx-price-stage', sec);
    const tl = gsap.timeline({ scrollTrigger: S(next, 'top bottom', 'top top', true) });
    tl.to(inner, { scale: 0.94, y: -40, ease: 'none' }, 0).to(dim, { opacity: 0.55, ease: 'none' }, 0);
  });
  // The hero sinks back too.
  if (hero) {
    const dim = document.createElement('div'); dim.className = 'lx-dim'; dim.setAttribute('aria-hidden', 'true'); hero.appendChild(dim);
    gsap.to(dim, { opacity: 0.6, ease: 'none', scrollTrigger: S(hero, 'top top', 'bottom top', true) });
  }

  // Process: sticky stacking cards; earlier cards scale back as the next one lands.
  const cards = $$('[data-card]');
  const num = document.querySelector('[data-proc-n]'), bar = document.querySelector('[data-proc-bar]');
  cards.forEach((c, i) => {
    const next = cards[i + 1];
    if (next) gsap.to(c.querySelector('.lx-card-in'), { scale: 0.9 + i * 0.008, opacity: 0.35, rotationX: -6, transformPerspective: 1200, transformOrigin: '50% 0%', ease: 'none', scrollTrigger: S(next, 'top bottom', 'top 20%', true) });
    ScrollTrigger.create({ trigger: c, start: 'top 55%', end: 'bottom 55%', onToggle: (st) => { if (!st.isActive) return; if (num) num.textContent = String(i + 1).padStart(2, '0'); } });
  });
  if (bar && cards.length) gsap.fromTo(bar, { scaleX: 0 }, { scaleX: 1, ease: 'none', scrollTrigger: S(cards[0], 'top 60%', `+=${cards.length * 0.7 * innerHeight}`, true) });

  // Pricing: two Blueprint objects and the package cards stand up and turn inward as they rise (scrubbed both ways).
  const price = document.querySelector('.lx-price');
  if (price) {
    $$('[data-obj]', price).forEach((o) => {
      const l = o.dataset.obj === 'l' ? 1 : -1;
      gsap.fromTo(o, { yPercent: 70, rotationX: 72, rotationY: -34 * l, rotationZ: -10 * l }, { yPercent: -55, rotationX: -8, rotationY: 16 * l, rotationZ: 2 * l, ease: 'none', scrollTrigger: S(price, 'top bottom', 'bottom top', 0.5) });
    });
    $$('[data-pk]', price).forEach((li) => {
      const c = innerWidth < 760 ? 'c' : li.dataset.col, l = c === 'l' ? 1 : c === 'r' ? -1 : 0;
      gsap.fromTo(li, { yPercent: 55, rotationX: 58, rotationY: -26 * l, opacity: 0.001 }, { yPercent: 0, rotationX: 0, rotationY: 5 * l, opacity: 1, ease: 'power1.out', scrollTrigger: S(li, 'top bottom', innerWidth < 760 ? 'top 80%' : 'top 62%', 0.5) });
    });
    gsap.fromTo('.lx-glow', { scale: 0.6, opacity: 0.2 }, { scale: 1.15, opacity: 1, ease: 'none', scrollTrigger: S(price, 'top bottom', 'center center', true) });
  }

  // Meet Alex: the frame scales up and turns to face you; the photo settles inside it.
  const alex = document.querySelector('.lx-alex');
  if (alex) {
    gsap.fromTo('[data-alex-frame]', { scale: 0.7, rotationY: -16, yPercent: 12, transformPerspective: 1400 }, { scale: 1, rotationY: 0, yPercent: 0, ease: 'none', scrollTrigger: S(alex, 'top bottom', 'top 15%', 0.5) });
  }

  if (fine) tilt(gsap);
  addEventListener('load', () => ScrollTrigger.refresh(), { once: true });
  document.fonts?.ready.then(() => ScrollTrigger.refresh());
  let rt = 0; addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => ScrollTrigger.refresh(), 200); });
}
