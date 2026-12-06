/** Lenis + GSAP reveals. Static only under reduced motion or save-data; low-core devices keep reveals (Lenis is skipped on 2 cores or fewer). */
export async function startMotion() {
  const html = document.documentElement;
  if (html.dataset.fxMotion) return;
  html.dataset.fxMotion = '1';
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  const low = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  const weak = (navigator.hardwareConcurrency || 8) <= 2;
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
  const tones: Record<string, string> = {
    black: '#000000', paper: '#f4f1ec', ink: '#0b0a09', lift: '#14110f', warm: '#24160f', ember: '#3a140c', cool: '#101820', bone: '#f3efe8', sand: '#e4cbb3',
  };
  const bands = $$('[data-tone]');
  if (bands.length) {
    let current = '';
    const applyTone = () => {
      const mid = innerHeight * 0.42;
      let best: Element | null = null;
      let bestDist = Infinity;
      for (const el of bands) {
        const r = el.getBoundingClientRect();
        if (r.bottom < 72 || r.top > innerHeight - 32) continue;
        const d = Math.abs(r.top + Math.min(r.height * 0.35, 280) - mid);
        if (d < bestDist) { bestDist = d; best = el; }
      }
      const name = (best as HTMLElement | null)?.dataset.tone || '';
      if (!name || name === current || !tones[name]) return;
      current = name;
      html.dataset.tone = name;
      html.style.backgroundColor = tones[name];
      document.body.style.backgroundColor = tones[name];
    };
    applyTone();
    addEventListener('scroll', applyTone, { passive: true });
    addEventListener('resize', applyTone);
  }
  if (rm || low) return;
  const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
    import('lenis'),
  ]);
  gsap.registerPlugin(ScrollTrigger);
  const lenis = weak || html.classList.contains('lenis') ? null : new Lenis({ duration: 1.15, easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
  if (lenis) {
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
    (window as unknown as { __lenis?: unknown }).__lenis = lenis;
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) gsap.globalTimeline.pause(); else gsap.globalTimeline.resume(); });
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const t = document.querySelector((a as HTMLAnchorElement).getAttribute('href') || '');
    if (!t) return;
    if (!lenis) return;
    e.preventDefault();
    lenis.scrollTo(t as HTMLElement, { offset: -64 });
  }));
  $$('[data-split="load"]').forEach((el, k) => gsap.from(el.querySelectorAll('.swi'), { y: 18, duration: 0.8, ease: 'expo.out', stagger: 0.03, delay: 0.05 + k * 0.05 }));
  $$('[data-split="scroll"]').forEach((el) => gsap.from(el.querySelectorAll('.swi'), { y: 18, duration: 0.8, ease: 'expo.out', stagger: 0.02, scrollTrigger: { trigger: el, start: 'top 90%' } }));
  $$('[data-r="load"]').forEach((el) => gsap.from(el, { y: 16, duration: 0.8, ease: 'expo.out', delay: +(el as HTMLElement).dataset.d || 0.2 }));
  ScrollTrigger.batch('[data-r]:not([data-r="load"])', { start: 'top 88%', onEnter: (b) => gsap.fromTo(b, { y: 20 }, { y: 0, duration: 0.8, ease: 'expo.out', stagger: 0.06, overwrite: true }) });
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
}
