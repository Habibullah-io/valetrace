import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T | null;
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll(s)) as T[];
const fine = matchMedia('(hover:hover) and (pointer:fine)').matches;

export function initV6() {
  const html = document.documentElement;
  const rm = html.classList.contains('rm');
  gsap.registerPlugin(ScrollTrigger);

  /* lenis */
  let lenis: Lenis | null = null;
  if (!rm) {
    lenis = new Lenis({ duration: 1.1, smoothWheel: true });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((t) => lenis!.raf(t * 1000));
    gsap.ticker.lagSmoothing(0);
  }
  $$<HTMLAnchorElement>('a[href^="#"]').forEach((a) =>
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href')!;
      if (id.length < 2) return;
      const el = $(id);
      if (!el) return;
      e.preventDefault();
      closeMenu();
      if (lenis) lenis.scrollTo(el as HTMLElement, { offset: -72 });
      else el.scrollIntoView();
    }),
  );

  /* header + menu */
  const hd = $('#hd')!;
  const burger = $('#burger')!;
  const mnav = $('#mnav')!;
  function closeMenu() {
    if (mnav.hidden) return;
    mnav.hidden = true;
    burger.setAttribute('aria-expanded', 'false');
    lenis?.start();
  }
  burger.addEventListener('click', () => {
    const open = mnav.hidden;
    mnav.hidden = !open;
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    hd.classList.remove('light', 'hide');
    if (open) lenis?.stop();
    else lenis?.start();
  });
  $$('[data-close]', mnav).forEach((a) => a.addEventListener('click', closeMenu));
  addEventListener('keydown', (e) => e.key === 'Escape' && closeMenu());

  /* scroll: header + light zone colour */
  const lz = $('#lz')!;
  let lastY = scrollY;
  const onScroll = () => {
    const y = scrollY;
    hd.classList.toggle('solid', y > 24);
    if (mnav.hidden) hd.classList.toggle('hide', y > 640 && y > lastY + 2 ? true : y < lastY - 2 ? false : hd.classList.contains('hide'));
    lastY = y;
    const r = lz.getBoundingClientRect();
    const vh = innerHeight;
    if (!rm) html.classList.toggle('lt', r.top < vh * 0.5 && r.bottom > vh * 0.5);
    hd.classList.toggle('light', mnav.hidden && r.top < 40 && r.bottom > 40);
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  /* reveals */
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }),
    { rootMargin: '0px 0px -8% 0px' },
  );
  $$('.rv, .card, .pk').forEach((el) => io.observe(el));

  /* hero spotlight */
  const hero = $('.hero')!;
  const spot = $('#spot')!;
  if (fine && !rm) hero.addEventListener('pointermove', (e) => {
    const r = hero.getBoundingClientRect();
    spot.style.setProperty('--mx', `${e.clientX - r.left}px`);
    spot.style.setProperty('--my', `${e.clientY - r.top}px`);
  });

  /* card spotlight */
  if (fine) $$('.spot, .spot-d').forEach((c) => c.addEventListener('pointermove', (e) => {
    const r = c.getBoundingClientRect();
    c.style.setProperty('--cx', `${e.clientX - r.left}px`);
    c.style.setProperty('--cy', `${e.clientY - r.top}px`);
  }));

  /* magnetic */
  if (fine && !rm) $$('.mag').forEach((b) => {
    const xTo = gsap.quickTo(b, 'x', { duration: 0.5, ease: 'power3' });
    const yTo = gsap.quickTo(b, 'y', { duration: 0.5, ease: 'power3' });
    b.addEventListener('pointermove', (e) => {
      const r = b.getBoundingClientRect();
      xTo((e.clientX - r.left - r.width / 2) * 0.22);
      yTo((e.clientY - r.top - r.height / 2) * 0.3);
    });
    b.addEventListener('pointerleave', () => { xTo(0); yTo(0); });
  });

  /* hero client room loop */
  room(rm);

  /* manifesto word reveal */
  const words = $$('#man span');
  if (rm) words.forEach((w) => w.classList.add('on'));
  else ScrollTrigger.create({
    trigger: '#man', start: 'top 82%', end: 'bottom 45%', scrub: true,
    onUpdate: (st) => { const n = Math.round(st.progress * words.length); words.forEach((w, i) => w.classList.toggle('on', i < n)); },
  });

  tabs(rm);
  proc(rm);

  /* price count-up */
  const fmt = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
  if (!rm) {
    const pio = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      pio.unobserve(e.target);
      const el = e.target as HTMLElement;
      const to = +el.dataset.to!;
      const o = { v: to * 0.4 };
      gsap.to(o, { v: to, duration: 1.4, ease: 'power3.out', onUpdate: () => { el.textContent = fmt.format(Math.round(o.v / 10) * 10); }, onComplete: () => { el.textContent = fmt.format(to); } });
    }), { threshold: 0.6 });
    $$('.num[data-to]').forEach((n) => pio.observe(n));
  }

  /* faq smooth */
  $$<HTMLDetailsElement>('.faq-l details').forEach((d) => {
    const sum = $('summary', d)!;
    const body = $('.faq-a', d)!;
    sum.addEventListener('click', (e) => {
      if (rm) return;
      e.preventDefault();
      if (d.open) {
        gsap.to(body, { height: 0, duration: 0.4, ease: 'power3.inOut', onComplete: () => { d.open = false; body.style.height = ''; ScrollTrigger.refresh(); } });
        d.classList.remove('op');
      } else {
        d.open = true;
        gsap.fromTo(body, { height: 0 }, { height: body.scrollHeight, duration: 0.5, ease: 'power3.out', onComplete: () => { body.style.height = ''; ScrollTrigger.refresh(); } });
      }
    });
  });

  /* chips */
  const inp = $<HTMLInputElement>('#ctaD');
  $$<HTMLButtonElement>('[data-chip]').forEach((c) => c.addEventListener('click', () => {
    if (!inp) return;
    const txt = c.dataset.chip!;
    if (rm) { inp.value = txt; inp.focus(); return; }
    let i = 0;
    inp.value = '';
    const iv = setInterval(() => { inp.value = txt.slice(0, ++i); if (i >= txt.length) { clearInterval(iv); inp.focus(); } }, 18);
  }));

  /* footer wordmark fit */
  const word = $('.ft-word span');
  const fit = () => {
    if (!word) return;
    const host = word.parentElement!;
    word.style.fontSize = '100px';
    const w = word.getBoundingClientRect().width;
    word.style.fontSize = `${Math.floor((100 * host.clientWidth) / w) - 1}px`;
  };
  document.fonts?.ready.then(fit);
  fit();
  let rt = 0;
  addEventListener('resize', () => { clearTimeout(rt); rt = window.setTimeout(() => { fit(); ScrollTrigger.refresh(); }, 150); });
}

function room(rm: boolean) {
  const feed = $('#feed');
  const ring = $('#ring');
  const tests = $('#tests');
  const qa = $$('[data-q]');
  const app = $('#approve');
  const toast = $('#toast');
  const winEl = $('#room');
  if (!feed || !ring || !tests || !app || !toast || !winEl) return;
  if (rm) { app.classList.add('on'); return; }
  const incoming: [string, string, string, string][] = [
    ['test', 'e51b0aa', 'Payments: 4 edge-case tests added', 'now'],
    ['feat', '9d2c4f1', 'Push notifications for order status', 'now'],
    ['qa', '—', 'QA pass: accessibility on key screens', 'now'],
    ['feat', '3f8e6b0', 'Admin export to CSV', 'now'],
  ];
  let k = 0;
  let running = false;
  let timer = 0;
  const tl = () => {
    const set = (p: number) => { ring.style.setProperty('--p', String(p)); tests.textContent = String(Math.round(p * 38)); };
    app.classList.remove('on');
    toast.classList.remove('on');
    qa.forEach((q) => (q.style.opacity = '.25'));
    const o = { p: 0.55 };
    set(o.p);
    const t = gsap.timeline();
    t.to(o, { p: 1, duration: 1.6, ease: 'power2.out', onUpdate: () => set(o.p) }, 0.4);
    qa.forEach((q, i) => t.call(() => { q.style.opacity = '1'; }, [], 1.2 + i * 0.35));
    t.call(() => app.classList.add('on'), [], 2.6);
    t.call(() => toast.classList.add('on'), [], 3.1);
    t.call(() => toast.classList.remove('on'), [], 6.2);
    return t;
  };
  const push = () => {
    const [kk, h, m, tm] = incoming[k++ % incoming.length];
    const li = document.createElement('li');
    li.className = `k-${kk} new`;
    li.innerHTML = `<span class="f-k">${kk}</span><span class="f-m"></span><span class="f-h mono">${h}</span><span class="f-t mono">${tm}</span>`;
    li.querySelector('.f-m')!.textContent = m;
    feed.querySelectorAll('li.new').forEach((x) => { x.classList.remove('new'); const t = x.querySelector('.f-t'); if (t && t.textContent === 'now') t.textContent = '1m'; });
    feed.prepend(li);
    while (feed.children.length > 5) feed.lastElementChild!.remove();
  };
  const cycle = () => { push(); tl(); };
  const io = new IntersectionObserver(([e]) => {
    if (e.isIntersecting && !running) {
      running = true;
      window.setTimeout(cycle, 900);
      timer = window.setInterval(cycle, 7000);
    } else if (!e.isIntersecting && running) {
      running = false;
      clearInterval(timer);
    }
  });
  io.observe(winEl);
}

function tabs(rm: boolean) {
  const list = $('.tabs');
  if (!list) return;
  const btns = $$<HTMLButtonElement>('button[role=tab]', list);
  const ind = $('#tabInd')!;
  let cur = 0;
  let auto = 0;
  const place = () => {
    const b = btns[cur];
    ind.style.width = `${b.offsetWidth}px`;
    ind.style.transform = `translateX(${b.offsetLeft}px)`;
  };
  const sel = (i: number, focus = false) => {
    cur = (i + btns.length) % btns.length;
    btns.forEach((b, j) => {
      const on = j === cur;
      b.setAttribute('aria-selected', String(on));
      b.tabIndex = on ? 0 : -1;
      const p = document.getElementById(b.getAttribute('aria-controls')!)!;
      p.hidden = !on;
    });
    place();
    if (focus) btns[cur].focus();
    const b = btns[cur];
    if (list.scrollWidth > list.clientWidth) list.scrollTo({ left: b.offsetLeft - 24, behavior: rm ? 'auto' : 'smooth' });
  };
  btns.forEach((b, i) => b.addEventListener('click', () => { stop(); sel(i); }));
  list.addEventListener('keydown', (e) => {
    const k = (e as KeyboardEvent).key;
    if (k === 'ArrowRight') { stop(); sel(cur + 1, true); }
    if (k === 'ArrowLeft') { stop(); sel(cur - 1, true); }
  });
  const stop = () => { clearInterval(auto); auto = 0; };
  place();
  document.fonts?.ready.then(place);
  addEventListener('resize', place);
  if (!rm) {
    const sec = $('#ai')!;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && auto === 0) auto = window.setInterval(() => sel(cur + 1), 6000);
      else if (!e.isIntersecting) stop();
    }, { threshold: 0.3 });
    io.observe(sec);
    sec.addEventListener('pointerenter', stop, { once: true });
  }
}

function proc(rm: boolean) {
  const sec = $('#process')!;
  const track = $('#procTrack')!;
  const n = $('#procN');
  const bar = $('#procBar');
  const cards = $$('.pc', track);
  if (rm) { sec.classList.add('stack'); return; }
  const mm = gsap.matchMedia();
  mm.add('(min-width: 1024px) and (min-height: 640px)', () => {
    sec.classList.remove('stack');
    const dist = () => track.scrollWidth - innerWidth;
    const tw = gsap.to(track, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: {
        trigger: sec, pin: '.proc-pin', start: 'top top', end: () => `+=${dist()}`, scrub: 0.6, invalidateOnRefresh: true,
        onUpdate: (st) => {
          const i = Math.min(cards.length - 1, Math.floor(st.progress * cards.length));
          if (n) n.textContent = String(i + 1).padStart(2, '0');
          if (bar) bar.style.width = `${st.progress * 100}%`;
        },
      },
    });
    return () => tw.kill();
  });
  mm.add('(max-width: 1023px), (max-height: 639px)', () => { sec.classList.add('stack'); });
}
