/* Shared motion core for the Valetrace UI direction concepts.
   Lenis smooth scroll + GSAP/ScrollTrigger reveals, split text, magnetic buttons,
   cursor follower, tilt cards. Everything degrades to static under prefers-reduced-motion. */
(function () {
  const html = document.documentElement;
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;
  html.classList.add(rm ? 'rm' : 'motion');
  const UI = (window.UI = { rm, fine, lenis: null });
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  if (window.gsap && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  // split [data-split] into words (and keep them on one line each)
  $$('[data-split]').forEach((el) => {
    const walk = (node) => {
      Array.from(node.childNodes).forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((t) => {
            if (!t) return;
            if (/^\s+$/.test(t)) { frag.appendChild(document.createTextNode(t)); return; }
            const w = document.createElement('span'); w.className = 'sw';
            const i = document.createElement('span'); i.className = 'swi'; i.textContent = t;
            w.appendChild(i); frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && !n.classList.contains('sw')) walk(n);
      });
    };
    walk(el);
  });

  if (!rm && window.Lenis) {
    UI.lenis = new Lenis({ duration: 1.15, easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)) });
    if (window.gsap) {
      UI.lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => UI.lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    } else {
      const raf = (t) => { UI.lenis.raf(t); requestAnimationFrame(raf); }; requestAnimationFrame(raf);
    }
  }
  $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
    const t = document.querySelector(a.getAttribute('href')); if (!t) return; e.preventDefault();
    UI.lenis ? UI.lenis.scrollTo(t, { offset: -64 }) : t.scrollIntoView();
  }));

  if (!rm && window.gsap) {
    // hero split text on load
    $$('[data-split="load"]').forEach((el, k) => gsap.from(el.querySelectorAll('.swi'), { yPercent: 110, rotate: 4, duration: 1.1, ease: 'expo.out', stagger: 0.045, delay: 0.15 + k * 0.1 }));
    $$('[data-split="scroll"]').forEach((el) => gsap.from(el.querySelectorAll('.swi'), { yPercent: 110, duration: 1, ease: 'expo.out', stagger: 0.03, scrollTrigger: { trigger: el, start: 'top 85%' } }));
    $$('[data-r="load"]').forEach((el) => gsap.from(el, { y: 24, opacity: 0, duration: 1.1, ease: 'expo.out', delay: +(el.dataset.d || 0.4) }));
    ScrollTrigger.batch('[data-r]:not([data-r="load"])', { start: 'top 88%', onEnter: (b) => gsap.fromTo(b, { y: 36, opacity: 0 }, { y: 0, opacity: 1, duration: 1.1, ease: 'expo.out', stagger: 0.08, overwrite: true }) });
    gsap.set('[data-r]:not([data-r="load"])', { opacity: 0 });
    // parallax
    $$('[data-par]').forEach((el) => gsap.to(el, { yPercent: +el.dataset.par, ease: 'none', scrollTrigger: { trigger: el.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } }));
  }

  if (fine && !rm && window.gsap) {
    // magnetic buttons
    $$('.mag').forEach((b) => {
      const xt = gsap.quickTo(b, 'x', { duration: 0.6, ease: 'elastic.out(1,0.4)' }), yt = gsap.quickTo(b, 'y', { duration: 0.6, ease: 'elastic.out(1,0.4)' });
      b.addEventListener('pointermove', (e) => { const r = b.getBoundingClientRect(); xt((e.clientX - r.left - r.width / 2) * 0.3); yt((e.clientY - r.top - r.height / 2) * 0.4); });
      b.addEventListener('pointerleave', () => { xt(0); yt(0); });
    });
    // cursor follower
    const cur = document.querySelector('.cursor');
    if (cur) {
      const cx = gsap.quickTo(cur, 'x', { duration: 0.35, ease: 'power3' }), cy = gsap.quickTo(cur, 'y', { duration: 0.35, ease: 'power3' });
      addEventListener('pointermove', (e) => { cx(e.clientX); cy(e.clientY); cur.classList.add('on'); });
      document.addEventListener('pointerleave', () => cur.classList.remove('on'));
      document.addEventListener('pointerover', (e) => {
        const t = e.target.closest('a,button,[data-cursor],.tilt');
        cur.classList.toggle('big', !!t);
        const lab = cur.querySelector('.cursor-l'); if (lab) lab.textContent = (t && t.dataset.cursor) || '';
        cur.classList.toggle('lab', !!(t && t.dataset.cursor));
      });
    }
    // tilt + glow cards
    $$('.tilt').forEach((c) => {
      c.addEventListener('pointermove', (e) => {
        const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
        c.style.setProperty('--mx', (x * 100).toFixed(1) + '%'); c.style.setProperty('--my', (y * 100).toFixed(1) + '%');
        gsap.to(c, { rotateY: (x - 0.5) * 7, rotateX: (0.5 - y) * 7, transformPerspective: 900, duration: 0.6, ease: 'power3' });
      });
      c.addEventListener('pointerleave', () => gsap.to(c, { rotateX: 0, rotateY: 0, duration: 0.9, ease: 'elastic.out(1,0.5)' }));
    });
  } else {
    $$('.tilt').forEach((c) => c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); c.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%'); c.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%'); }));
  }

  // tabs: [data-tabs] > [data-tab] buttons + [data-panel] panels
  $$('[data-tabs]').forEach((root) => {
    const tabs = $$('[data-tab]', root), panels = $$('[data-panel]', root);
    const set = (i) => { tabs.forEach((t, j) => t.setAttribute('aria-selected', String(i === j))); panels.forEach((p, j) => (p.hidden = i !== j)); };
    tabs.forEach((t, i) => t.addEventListener('click', () => set(i)));
    set(0);
  });
})();
