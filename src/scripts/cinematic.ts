// Cinematic home: ember mark intro -> full-bleed reel -> reel shrinks into a card under the statement.
// Also: scramble titles and the cursor-trailing image on the big services list.
// Everything is readable without this file (poster image, static statement, static list).
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
const saveData = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;

function loadReel(video: HTMLVideoElement) {
  if (video.dataset.loaded) return;
  video.dataset.loaded = '1';
  const small = innerWidth < 768;
  const srcs: [string, string][] = small
    ? [[video.dataset.srcSmWebm || '', 'video/webm'], [video.dataset.srcSm || '', 'video/mp4']]
    : [[video.dataset.srcWebm || '', 'video/webm'], [video.dataset.srcMp4 || '', 'video/mp4']];
  for (const [src, type] of srcs) {
    if (!src) continue;
    const s = document.createElement('source');
    s.src = src; s.type = type; video.appendChild(s);
  }
  video.load();
  video.addEventListener('playing', () => video.classList.add('on'), { once: true });
  video.play().catch(() => {});
  // Pause when off screen to save battery.
  new IntersectionObserver((es) => es.forEach((e) => (e.isIntersecting ? video.play().catch(() => {}) : video.pause()))).observe(video);
}

function scramble(el: HTMLElement) {
  const final = el.textContent || '';
  el.setAttribute('aria-label', final);
  const glyphs = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#%&*+=<>/';
  const dur = Math.min(1100, 380 + final.length * 22);
  const t0 = performance.now();
  const tick = (now: number) => {
    const p = Math.min(1, (now - t0) / dur);
    const shown = Math.floor(p * final.length);
    let out = '';
    for (let i = 0; i < final.length; i++) {
      const c = final[i];
      if (i < shown || c === ' ' || c === '.' || c === ',') out += c;
      else out += glyphs[(Math.random() * glyphs.length) | 0];
    }
    el.textContent = out;
    if (p < 1) requestAnimationFrame(tick);
    else el.textContent = final;
  };
  requestAnimationFrame(tick);
}

function initScramble() {
  const els = Array.from(document.querySelectorAll<HTMLElement>('[data-scramble]'));
  if (!els.length || reduce) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    scramble(e.target as HTMLElement);
  }), { rootMargin: '0px 0px -12% 0px' });
  els.forEach((el) => io.observe(el));
}

function initBigList() {
  const list = document.getElementById('bigList');
  const fig = document.getElementById('blFig');
  const img = fig?.querySelector('img');
  if (!list || !fig || !img || !fine) return;
  document.documentElement.classList.add('bl-trail');
  let x = innerWidth / 2, y = innerHeight / 2, tx = x, ty = y, raf = 0, on = false;
  const loop = () => {
    x += (tx - x) * 0.12; y += (ty - y) * 0.12;
    const vx = (tx - x) * 0.04;
    fig.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%) rotate(${Math.max(-8, Math.min(8, vx))}deg)`;
    if (on || Math.abs(tx - x) > 0.5 || Math.abs(ty - y) > 0.5) raf = requestAnimationFrame(loop); else raf = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  list.addEventListener('pointermove', (e) => { tx = e.clientX; ty = e.clientY; kick(); });
  list.querySelectorAll<HTMLAnchorElement>('.bl-row').forEach((row) => {
    row.addEventListener('pointerenter', (e) => {
      const src = row.dataset.img || '';
      if (src && img.getAttribute('src') !== src) img.setAttribute('src', src);
      if (!on) { x = tx = e.clientX; y = ty = e.clientY; }
      on = true; fig.classList.add('on'); list.classList.add('hovering'); row.classList.add('is-on'); kick();
    });
    row.addEventListener('pointerleave', () => row.classList.remove('is-on'));
  });
  list.addEventListener('pointerleave', () => { on = false; fig.classList.remove('on'); list.classList.remove('hovering'); });
}

async function initHero() {
  const root = document.querySelector<HTMLElement>('.cine');
  const video = document.getElementById('cineVideo') as HTMLVideoElement | null;
  const intro = document.getElementById('cineIntro');
  if (!root || !video) return;
  const html = document.documentElement;
  if (reduce) {
    html.classList.add('cine-static');
    intro?.remove();
    return;
  }
  const start = () => loadReel(video);
  if (saveData) { intro?.remove(); html.classList.add('cine-static'); return; }
  const [{ default: gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
  gsap.registerPlugin(ScrollTrigger);
  html.classList.add('cine-live');
  const svg = intro?.querySelector<SVGSVGElement>('.cine-intro-svg');
  const media = document.getElementById('cineMedia');
  const statement = document.getElementById('cineStatement');
  const tag = document.getElementById('cineTag');
  const meta = document.getElementById('cineMeta');
  const seen = sessionStorage.getItem('vt_intro') === '1' || scrollY > 40;
  // Intro: pulse ~1s, then the mark rushes at the camera and its dark core wipes to the reel.
  if (intro && svg && !seen) {
    intro.style.animation = 'none';
    sessionStorage.setItem('vt_intro', '1');
    const rim = svg.querySelector('.cine-rim');
    const core = svg.querySelector('.cine-core');
    gsap.set(media, { opacity: 0 });
    const tl = gsap.timeline({ delay: 0.15, onComplete: () => intro.remove() });
    tl.fromTo(rim, { opacity: 0.35 }, { opacity: 1, duration: 0.5, ease: 'sine.inOut', repeat: 1, yoyo: true })
      .to(rim, { opacity: 1, duration: 0.25, ease: 'sine.out' })
      .add(start, '-=0.6')
      .to(core, { opacity: 0, duration: 0.35, ease: 'power2.in' }, '>-0.05')
      .to(media, { opacity: 1, duration: 0.35, ease: 'none' }, '<')
      .to(svg, { scale: 70, duration: 1.0, ease: 'power4.in', transformOrigin: '50% 50%' }, '<0.05')
      .to(rim, { opacity: 0, duration: 0.5, ease: 'power2.in' }, '<0.45')
      .from([tag, meta], { opacity: 0, y: 12, duration: 0.6, ease: 'expo.out', stagger: 0.08 }, '>-0.2');
  } else {
    intro?.remove();
    start();
  }
  // Scroll: reel shrinks into a rounded card, statement rises above it.
  const mm = gsap.matchMedia();
  mm.add({ desk: '(min-width: 768px)', mob: '(max-width: 767px)' }, (ctx) => {
    const desk = !!ctx.conditions?.desk;
    const stage = root.querySelector<HTMLElement>('.cine-stage');
    // The card starts just under the statement and its buttons, whatever their wrapped height.
    const endInset = () => {
      const h = stage?.clientHeight || innerHeight;
      const below = statement ? statement.offsetTop + statement.offsetHeight + (desk ? 36 : 22) : h * 0.5;
      const top = Math.min(72, Math.max(30, (below / h) * 100));
      return desk ? `inset(${top}% 5% 6% 5% round 22px)` : `inset(${top}% 4% 6% 4% round 16px)`;
    };
    gsap.set(media, { clipPath: 'inset(0% 0% 0% 0% round 0px)' });
    gsap.set(statement, { opacity: 0, y: 60 });
    const tl = gsap.timeline({ scrollTrigger: { trigger: root, start: 'top top', end: 'bottom bottom', scrub: 0.6, invalidateOnRefresh: true } });
    tl.to([tag, meta], { opacity: 0, y: -10, duration: 0.15, ease: 'none' }, 0)
      .to(media, { clipPath: endInset, duration: 0.6, ease: 'power2.inOut' }, 0.05)
      .to(statement, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, 0.3)
      .to({}, { duration: 0.25 });
  });
}

export function initCinematic() {
  initHero();
  initScramble();
  initBigList();
}
