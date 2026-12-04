/** Lenis + GSAP reveals. Static under reduced motion, save-data, or a low core count. */
export async function startMotion() {
  const html = document.documentElement;
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const low = (navigator.hardwareConcurrency || 8) <= 4 || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  html.classList.add(rm || low ? 'rm' : 'motion');
  if (fine && !rm) html.classList.add('fine');
  const $$ = (s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s));
  $$('[data-split]').forEach((el) => {
    const walk = (node: Node) => {
      Array.from(node.childNodes).forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          (n.textContent || '').split(/(\s+)/).forEach((t) => {
            if (!t) return;
            if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(t)); return; }
            const w = document.createElement('span'); w.className = 'sw';
            const i = document.createElement('span'); i.className = 'swi'; i.textContent = t;
            w.appendChild(i); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && !(n as Element).classList.contains('sw')) walk(n);
      });
    };
    walk(el);
  });
  if (rm || low) return;
  const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
    import('lenis'),
  ]);
  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis({ duration: 1.15, easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
  document.addEventListener('visibilitychange', () => { if (document.hidden) gsap.globalTimeline.pause(); else gsap.globalTimeline.resume(); });
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const t = document.querySelector((a as HTMLAnchorElement).getAttribute('href') || '');
    if (!t) return;
    e.preventDefault();
    lenis.scrollTo(t as HTMLElement, { offset: -64 });
  }));
  $$('[data-split="load"]').forEach((el, k) => gsap.from(el.querySelectorAll('.swi'), { yPercent: 110, rotate: 4, duration: 1.1, ease: 'expo.out', stagger: 0.045, delay: 0.15 + k * 0.1 }));
  $$('[data-split="scroll"]').forEach((el) => gsap.from(el.querySelectorAll('.swi'), { yPercent: 110, duration: 1, ease: 'expo.out', stagger: 0.03, scrollTrigger: { trigger: el, start: 'top 85%' } }));
  $$('[data-r="load"]').forEach((el) => gsap.from(el, { y: 24, opacity: 0, duration: 1.1, ease: 'expo.out', delay: +(el as HTMLElement).dataset.d || 0.4 }));
  ScrollTrigger.batch('[data-r]:not([data-r="load"])', { start: 'top 88%', onEnter: (b) => gsap.fromTo(b, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 1.1, ease: 'expo.out', stagger: 0.08, overwrite: true }) });
  if (fine) {
    $$('.mag').forEach((b) => {
      const xt = gsap.quickTo(b, 'x', { duration: 0.6, ease: 'elastic.out(1,0.4)' });
      const yt = gsap.quickTo(b, 'y', { duration: 0.6, ease: 'elastic.out(1,0.4)' });
      b.addEventListener('pointermove', (e) => {
        const ev = e as PointerEvent; const r = (b as HTMLElement).getBoundingClientRect();
        xt((ev.clientX - r.left - r.width / 2) * 0.3); yt((ev.clientY - r.top - r.height / 2) * 0.4);
      });
      b.addEventListener('pointerleave', () => { xt(0); yt(0); });
    });
    const cur = document.querySelector('.cursor');
    if (cur) {
      const cx = gsap.quickTo(cur, 'x', { duration: 0.35, ease: 'power3' });
      const cy = gsap.quickTo(cur, 'y', { duration: 0.35, ease: 'power3' });
      addEventListener('pointermove', (e) => { cx(e.clientX); cy(e.clientY); cur.classList.add('on'); });
      document.addEventListener('pointerover', (e) => {
        const t = (e.target as HTMLElement).closest<HTMLElement>('a,button,[data-cursor]');
        cur.classList.toggle('big', !!t);
        const lab = cur.querySelector('.cursor-l');
        if (lab) lab.textContent = t?.dataset.cursor || '';
        cur.classList.toggle('lab', !!t?.dataset.cursor);
      });
    }
  }
  const rows = [...document.querySelectorAll('#agent .flow div')];
  if (rows.length) ScrollTrigger.create({ trigger: '#agent', start: 'top 75%', once: true, onEnter: () => rows.forEach((x, i) => setTimeout(() => x.classList.add('on'), i * 450)) });
  const track = document.getElementById('track');
  const sec = document.getElementById('process');
  if (track && sec && innerWidth >= 900) {
    const dist = () => track.scrollWidth - innerWidth + 80;
    gsap.to(track, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: sec, start: 'top top', end: () => '+=' + dist(), scrub: 1, pin: true, invalidateOnRefresh: true } });
    gsap.to('#prog', { scaleX: 1, ease: 'none', scrollTrigger: { trigger: sec, start: 'top top', end: () => '+=' + dist(), scrub: true } });
  }
}
