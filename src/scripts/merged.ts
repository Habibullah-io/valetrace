import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';

const FRAG = `precision highp float;
uniform vec2 r;uniform float t;uniform vec2 m;uniform float k;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);vec2 u=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),u.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),u.x),u.y);}
float fbm(vec2 p){float v=0.,a=.5;mat2 R=mat2(.8,.6,-.6,.8);for(int i=0;i<5;i++){v+=a*n(p);p=R*p*2.03;a*=.5;}return v;}
void main(){
  vec2 uv=gl_FragCoord.xy/r;vec2 p=(gl_FragCoord.xy-.5*r)/r.y;
  vec2 mm=(m-.5*r)/r.y;float d=length(p-mm);
  p+=(p-mm)*.35*exp(-d*2.5)*k;
  float tt=t*.05;
  vec2 q=vec2(fbm(p*1.4+vec2(0.,tt)),fbm(p*1.4+vec2(5.2,1.3)-tt));
  vec2 s=vec2(fbm(p*1.4+3.2*q+vec2(1.7,9.2)+tt*1.4),fbm(p*1.4+3.2*q+vec2(8.3,2.8)-tt));
  float f=fbm(p*1.4+3.6*s);
  vec3 c=vec3(.012,.012,.02);
  c=mix(c,vec3(.13,.06,.36),clamp(f*f*1.8,0.,1.));
  c=mix(c,vec3(1.,.32,.07),clamp(pow(s.y,4.)*3.2,0.,1.));
  c=mix(c,vec3(1.,.8,.6),clamp(pow(f,7.)*3.5,0.,1.)*.45);
  c=pow(c,vec3(1.15));
  c+=vec3(1.,.38,.12)*.22*exp(-d*3.5)*k;
  c*=smoothstep(1.25,.15,length((uv-vec2(.72,.62))*vec2(1.,1.25)));
  c*=.25+.75*smoothstep(.0,.75,uv.y);
  gl_FragColor=vec4(c,1.);
}`;

function shader(reduced: boolean) {
  const cv = document.getElementById('gl') as HTMLCanvasElement | null;
  if (!cv) return;
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'low-power' });
  if (!gl) return;
  const sh = (type: number, src: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const pr = gl.createProgram()!;
  gl.attachShader(pr, sh(gl.VERTEX_SHADER, 'attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}'));
  gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(pr);
  if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) return;
  gl.useProgram(pr);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(pr, 'a');
  gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = { r: gl.getUniformLocation(pr, 'r'), t: gl.getUniformLocation(pr, 't'), m: gl.getUniformLocation(pr, 'm'), k: gl.getUniformLocation(pr, 'k') };
  const scale = Math.min(window.devicePixelRatio || 1, 1.5) * (window.innerWidth < 768 ? 0.5 : 0.6);
  let W = 0, H = 0;
  const size = () => { W = Math.max(1, Math.round(cv.clientWidth * scale)); H = Math.max(1, Math.round(cv.clientHeight * scale)); cv.width = W; cv.height = H; gl.viewport(0, 0, W, H); };
  size(); addEventListener('resize', size);
  const mouse = { x: 0.72, y: 0.55, tx: 0.72, ty: 0.55, k: 0, tk: 0 };
  cv.parentElement!.addEventListener('pointermove', (e) => { const b = cv.getBoundingClientRect(); mouse.tx = (e.clientX - b.left) / b.width; mouse.ty = 1 - (e.clientY - b.top) / b.height; mouse.tk = 1; });
  cv.parentElement!.addEventListener('pointerleave', () => { mouse.tk = 0; });
  let visible = true, raf = 0; const t0 = performance.now() - 20000;
  const draw = (now: number) => {
    mouse.x += (mouse.tx - mouse.x) * 0.06; mouse.y += (mouse.ty - mouse.y) * 0.06; mouse.k += (mouse.tk - mouse.k) * 0.04;
    gl.uniform2f(U.r, W, H); gl.uniform1f(U.t, (now - t0) / 1000); gl.uniform2f(U.m, mouse.x * W, mouse.y * H); gl.uniform1f(U.k, mouse.k);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const loop = (now: number) => { draw(now); raf = visible && !document.hidden ? requestAnimationFrame(loop) : 0; };
  if (reduced) { draw(performance.now()); addEventListener('resize', () => draw(performance.now())); }
  else {
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(cv);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && visible && !raf) raf = requestAnimationFrame(loop); });
    raf = requestAnimationFrame(loop);
  }
  requestAnimationFrame(() => cv.classList.add('on'));
}

function fit(el: HTMLElement, lines: HTMLElement[], maxF: number | (() => number)) {
  const run = () => { const max = typeof maxF === 'function' ? maxF() : maxF; el.style.fontSize = '100px'; const avail = el.clientWidth; const w = Math.max(...lines.map((l) => l.scrollWidth)); if (w) el.style.fontSize = Math.min(max, (100 * avail) / w) * 0.995 + 'px'; };
  run(); document.fonts?.ready.then(run); addEventListener('resize', run);
}

export function initM() {
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const hh = document.querySelector<HTMLElement>('.hero-h'); if (hh) fit(hh, [...hh.querySelectorAll<HTMLElement>('.w')], () => innerWidth < 768 ? 120 : Math.max(90, Math.min(230, (innerHeight - 500) / 2.6)));
  const fw = document.querySelector<HTMLElement>('.ft-word'); if (fw) { fw.innerHTML = '<span style="display:inline-block">' + fw.textContent + '</span>'; fit(fw, [fw.firstElementChild as HTMLElement], 400); }
  const ch = document.querySelector<HTMLElement>('.cta-h'); if (ch) fit(ch, [...ch.querySelectorAll<HTMLElement>('.ln>span')], () => (innerWidth < 768 ? 110 : 210));
  shader(reduced);

  const hd = document.getElementById('hd')!;
  const lz = document.getElementById('lz')!;
  const ai = document.querySelector<HTMLElement>('.ai-in');
  const ink = [6, 6, 8], paper = [243, 240, 232];
  let lastY = scrollY;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  const onScroll = () => {
    const y = scrollY, H = innerHeight;
    hd.classList.toggle('solid', y > 40);
    hd.classList.toggle('hide', y > 600 && y > lastY && !document.body.classList.contains('menu'));
    lastY = y;
    const r = lz.getBoundingClientRect();
    // header theme: light while it sits over the light zone, but not over the dark AI inset
    let light = r.top < 36 && r.bottom > 36;
    if (light && ai) { const a = ai.getBoundingClientRect(); if (a.top < 36 && a.bottom > 36) light = false; }
    hd.classList.toggle('light', light);
    if (!reduced) {
      const t = clamp((H * 0.9 - r.top) / (H * 0.5)) * (1 - clamp((H * 0.75 - r.bottom) / (H * 0.45)));
      const c = ink.map((v, i) => Math.round(v + (paper[i] - v) * t));
      document.body.style.backgroundColor = `rgb(${c.join(',')})`;
      document.documentElement.style.setProperty('--zt', t.toFixed(3));
    }
  };
  addEventListener('scroll', onScroll, { passive: true }); addEventListener('resize', onScroll); onScroll();

  const burger = document.getElementById('burger')!, mnav = document.getElementById('mnav')!;
  const setMenu = (open: boolean) => { burger.setAttribute('aria-expanded', String(open)); mnav.hidden = !open; document.body.classList.toggle('menu', open); document.body.style.overflow = open ? 'hidden' : ''; };
  burger.addEventListener('click', () => setMenu(mnav.hidden));
  mnav.querySelectorAll('[data-close]').forEach((a) => a.addEventListener('click', () => setMenu(false)));
  addEventListener('keydown', (e) => { if (e.key === 'Escape' && !mnav.hidden) setMenu(false); });

  const words = [...document.querySelectorAll<HTMLElement>('#cyc b')];
  if (!reduced && words.length) { let i = 0; setInterval(() => { const a = words[i]; i = (i + 1) % words.length; const b = words[i]; a.classList.remove('on'); a.classList.add('out'); b.classList.remove('out'); b.classList.add('on'); setTimeout(() => a.classList.remove('out'), 800); }, 2200); }

  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('[data-r]').forEach((el) => io.observe(el));

  // AI tabs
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
  if (!reduced && ai && tabs.length) {
    let started = false;
    new IntersectionObserver(([e]) => { if (e.isIntersecting && !started) { started = true; auto = window.setInterval(() => { const i = tabs.findIndex((x) => x.getAttribute('aria-selected') === 'true'); select(tabs[(i + 1) % tabs.length]); }, 5500); } }, { threshold: 0.4 }).observe(ai);
  }

  const proc = document.querySelector<HTMLElement>('.proc')!;
  const man = [...document.querySelectorAll<HTMLElement>('#man span')];
  if (reduced) { proc.classList.add('stack'); man.forEach((s) => s.classList.add('on')); return; }

  // stage tilt flattens on scroll
  const stage = document.getElementById('stage');
  if (stage) {
    const tilt = () => { const r = stage.getBoundingClientRect(); const p = clamp(1 - (r.top - innerHeight * 0.15) / (innerHeight * 0.6)); stage.style.setProperty('--rx', (12 * (1 - p)).toFixed(2) + 'deg'); stage.style.setProperty('--sc', (0.95 + 0.05 * p).toFixed(3)); };
    addEventListener('scroll', tilt, { passive: true }); tilt();
  }

  gsap.registerPlugin(ScrollTrigger);
  const lenis = new Lenis({ lerp: 0.1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0);
  document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => { const id = a.getAttribute('href')!; if (id.length > 1 && document.querySelector(id)) { e.preventDefault(); lenis.scrollTo(id, { offset: -72 }); } }));

  gsap.to('.hero-h .w', { y: 0, duration: 1.3, ease: 'expo.out', stagger: 0.09, delay: 0.15 });
  gsap.from('.hero-top, .hero-bot', { opacity: 0, y: 20, duration: 1.2, ease: 'expo.out', delay: 0.6, stagger: 0.1 });
  gsap.to('.hero-in', { yPercent: -12, opacity: 0.2, ease: 'none', scrollTrigger: { trigger: '.hero', start: 'top top', end: 'bottom top', scrub: true } });
  ScrollTrigger.create({ trigger: '#man', start: 'top 80%', end: 'bottom 50%', scrub: true, onUpdate: (st) => { const n = Math.round(st.progress * man.length); man.forEach((s, i) => s.classList.toggle('on', i < n)); } });

  const mm = gsap.matchMedia();
  mm.add('(min-width: 1024px) and (min-height: 640px)', () => {
    proc.classList.remove('stack');
    const track = document.getElementById('procTrack')!;
    const cards = [...track.querySelectorAll<HTMLElement>('.pc')];
    const num = document.getElementById('procN')!, bar = document.getElementById('procBar')!;
    const dist = () => track.scrollWidth - innerWidth;
    const tw = gsap.to(track, { x: () => -dist(), ease: 'none', scrollTrigger: { trigger: proc, pin: '.proc-pin', start: 'top top', end: () => '+=' + dist(), scrub: 0.6, invalidateOnRefresh: true, anticipatePin: 1,
      onUpdate: (st) => { bar.style.width = st.progress * 100 + '%'; const idx = Math.min(cards.length - 1, Math.max(0, Math.floor(st.progress * cards.length * 0.999))); num.textContent = cards[idx].dataset.n || '01'; } } });
    cards.forEach((c) => gsap.from(c, { y: 40, rotate: 1.5, opacity: 0.4, ease: 'none', scrollTrigger: { trigger: c, containerAnimation: tw, start: 'left 100%', end: 'left 65%', scrub: true } }));
    return () => { proc.classList.add('stack'); };
  });
  mm.add('(max-width: 1023px), (max-height: 639px)', () => { proc.classList.add('stack'); });

  gsap.utils.toArray<HTMLElement>('.h2, .cta-h').forEach((el) => gsap.from(el, { yPercent: 14, opacity: 0, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: el, start: 'top 90%' } }));
  addEventListener('load', () => ScrollTrigger.refresh());
}
