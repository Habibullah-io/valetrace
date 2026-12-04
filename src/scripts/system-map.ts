/** Live system map. Team stages only. Alex is an optional satellite, not a pipeline node. */
const NS = 'http://www.w3.org/2000/svg';
const NODES = [
  { t: 'Your idea', s: 'A few lines by email', d: 'Tell us what you want to build. A person on our team reads every request.', g: 'a reply from the team' },
  { t: 'Discovery', s: 'Questions + brief', d: 'Our team asks the right questions and writes up your goals, users and must-haves.', g: 'a written brief' },
  { t: 'Blueprint', s: 'Scope + fixed USD price', d: 'Our team writes the screens, features, acceptance checks, timeline and one fixed price.', g: 'a versioned proposal' },
  { t: 'Design', s: 'Clickable preview', d: 'Our designers design the core screens, and you approve them before the build starts.', g: 'an approved preview' },
  { t: 'Build', s: 'By our engineers', d: 'Our engineers build your product and post every change in plain English, linked to the commit.', g: 'a staging link + weekly updates' },
  { t: 'QA & tests', s: 'Automated + human', d: 'Automated tests on every change, and a QA engineer checks every screen before you see it.', g: 'a test checklist' },
  { t: 'Launch', s: 'On your approval', end: true, d: 'Our engineers ship to your hosting and accounts, then hand over code, logins and docs.', g: 'live product + full handover' },
  { t: 'Support', s: 'Warranty + care plans', d: 'Our team fixes bugs under warranty, then offers optional care plans for updates.', g: 'a bug-fix warranty' },
];
const SAT = { t: 'Alex', s: 'Virtual employee · optional', d: 'Our virtual employee for client meetings. Takes your first meeting and notes, then hands everything to the team. Never builds or writes code.', g: 'meeting notes, handed to the team' };

export function initSystemMap(card: HTMLElement) {
  const svg = card.querySelector('svg');
  const tip = card.querySelector('.tip') as HTMLElement | null;
  const log = card.querySelector('[data-map-log]') as HTMLElement | null;
  if (!svg || !tip || !log) return;
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('rm');
  const desk = { w: 640, h: 500, p: [[104, 80], [318, 74], [528, 100], [518, 252], [316, 266], [112, 246], [176, 412], [468, 418]], sat: [150, 164], sc: 1 };
  const mob = { w: 360, h: 560, p: NODES.map((_, i) => [i % 2 ? 248 : 112, 48 + i * 66]), sat: [306, 170], sc: 0.8 };
  let lay = desk;
  let nodes: any[] = [];
  let edges: SVGPathElement[] = [];
  let loopE: SVGPathElement;
  let satE: SVGPathElement;
  let sat: any;
  let pks: any[] = [];
  let k = 0;
  let hover = -1;
  let ready = false;
  let vis = true;
  const el = (n: string, a: Record<string, string | number> = {}, p?: Element) => {
    const e = document.createElementNS(NS, n);
    for (const x in a) e.setAttribute(x, String(a[x]));
    if (p) p.appendChild(e);
    return e;
  };
  const curve = (a: any, b: any) => {
    const dx = b.x + b.ox - (a.x + a.ox), dy = b.y + b.oy - (a.y + a.oy);
    const ax = a.x + a.ox, ay = a.y + a.oy, bx = b.x + b.ox, by = b.y + b.oy;
    return Math.abs(dx) > Math.abs(dy)
      ? `M${ax} ${ay}C${ax + dx * .5} ${ay},${bx - dx * .5} ${by},${bx} ${by}`
      : `M${ax} ${ay}C${ax} ${ay + dy * .55},${bx} ${by - dy * .55},${bx} ${by}`;
  };
  function geom() {
    nodes.forEach((d) => d.g.setAttribute('transform', `translate(${(d.x + d.ox).toFixed(2)} ${(d.y + d.oy).toFixed(2)})`));
    edges.forEach((e, i) => e.setAttribute('d', curve(nodes[i], nodes[i + 1])));
    const a = nodes[5], b = nodes[4];
    const ax = a.x + a.ox, ay = a.y + a.oy, bx = b.x + b.ox, by = b.y + b.oy;
    const mx = (ax + bx) / 2, my = Math.max(ay, by) + 78;
    loopE.setAttribute('d', `M${ax} ${ay}Q${mx} ${my},${bx} ${by}`);
    if (sat) {
      sat.g.setAttribute('transform', `translate(${(sat.x + sat.ox).toFixed(2)} ${(sat.y + sat.oy).toFixed(2)})`);
      const d = nodes[1];
      satE.setAttribute('d', `M${sat.x + sat.ox} ${sat.y + sat.oy}Q${(sat.x + d.x) / 2} ${d.y + d.oy + 30},${d.x + d.ox} ${d.y + d.oy}`);
    }
    (loopE as any).lbl.setAttribute('x', mx);
    (loopE as any).lbl.setAttribute('y', my - 26);
    const show = lay.w === 640 ? '' : 'none';
    loopE.style.display = show;
    (loopE as any).lbl.style.display = show;
  }
  function setK(i: number) {
    k = i;
    nodes.forEach((d, j) => { d.g.classList.toggle('done', j < k); d.g.classList.toggle('on', j === k); });
    edges.forEach((e, j) => e.classList.toggle('done', j < k));
    log.innerHTML = `<span class="k">${NODES[k].t}</span> · You get: ${NODES[k].g}`;
  }
  function showTip(d: any) {
    if (innerWidth < 900 || !tip) return;
    const r = card.getBoundingClientRect();
    const m = d.g.getScreenCTM();
    if (!m) return;
    const p = svg!.createSVGPoint();
    p.x = 0; p.y = -28;
    const q = p.matrixTransform(m);
    tip.querySelector('b')!.textContent = d.n.t;
    tip.querySelector('p')!.textContent = d.n.d;
    tip.querySelector('small')!.textContent = 'YOU GET: ' + d.n.g.toUpperCase();
    tip.style.left = Math.min(r.width - 140, Math.max(140, q.x - r.left)) + 'px';
    tip.style.top = (q.y - r.top) + 'px';
    tip.classList.add('on');
  }
  function place(t: number) {
    pks.forEach((p) => {
      if (p.rev && lay.w !== 640) { p.c.style.display = 'none'; return; }
      p.c.style.display = '';
      const L = p.e.getTotalLength();
      let f = ((t * (p.rev ? 0.22 : 0.35) + p.o) % 1);
      if (p.rev) f = 1 - f;
      const q = p.e.getPointAtLength(Math.max(0, f) * L);
      p.c.setAttribute('cx', q.x); p.c.setAttribute('cy', q.y);
      const hot = p.i >= 0 ? p.i < k : k >= 5;
      p.c.classList.toggle('hot', hot);
      p.c.style.opacity = p.i >= 0 && !hot ? '.5' : '1';
    });
  }
  function build() {
    lay = card.clientWidth < 560 ? mob as typeof desk : desk;
    svg!.innerHTML = '';
    svg!.setAttribute('viewBox', `0 0 ${lay.w} ${lay.h}`);
    const df = el('defs', {}, svg!);
    const lg = el('linearGradient', { id: 'emb', x1: 0, x2: 1 }, df);
    el('stop', { offset: 0, 'stop-color': '#ff8a4c' }, lg);
    el('stop', { offset: 1, 'stop-color': '#ff5a1f' }, lg);
    const rg = el('radialGradient', { id: 'orb', cx: .38, cy: .35, r: .7 }, df);
    el('stop', { offset: 0, 'stop-color': '#ffe1cc' }, rg);
    el('stop', { offset: .45, 'stop-color': '#ff7a3d' }, rg);
    el('stop', { offset: 1, 'stop-color': '#c93c00' }, rg);
    const f = el('filter', { id: 'gl', x: '-200%', y: '-200%', width: '500%', height: '500%' }, df);
    el('feGaussianBlur', { stdDeviation: 2.2, result: 'b' }, f);
    const mrg = el('feMerge', {}, f);
    el('feMergeNode', { in: 'b' }, mrg);
    el('feMergeNode', { in: 'SourceGraphic' }, mrg);
    const ge = el('g', {}, svg!), gp = el('g', {}, svg!), gn = el('g', {}, svg!);
    edges = NODES.slice(1).map(() => el('path', { class: 'e', fill: 'none', stroke: 'rgba(242,237,228,.16)', 'stroke-width': 1.3 }, ge) as SVGPathElement);
    loopE = el('path', { class: 'e loop', fill: 'none', stroke: 'rgba(242,237,228,.22)', 'stroke-width': 1.3, 'stroke-dasharray': '3 6' }, ge) as SVGPathElement;
    const ll = el('text', { class: 'lbl', 'text-anchor': 'middle', fill: 'var(--fg-3)', 'font-size': 10 }, ge) as SVGTextElement;
    ll.textContent = 'FIX + RE-RUN';
    (loopE as any).lbl = ll;
    satE = el('path', { class: 'e loop', fill: 'none', stroke: 'rgba(242,237,228,.22)', 'stroke-dasharray': '3 6' }, ge) as SVGPathElement;
    pks = [];
    edges.forEach((e, i) => { for (let j = 0; j < 2; j++) pks.push({ e, i, o: j * .5, c: el('circle', { r: 3, class: 'pk', fill: 'rgba(242,237,228,.5)' }, gp) }); });
    pks.push({ e: loopE, i: -1, o: 0, rev: 1, c: el('circle', { r: 2.2, class: 'pk', fill: 'rgba(242,237,228,.5)' }, gp) });
    nodes = NODES.map((n, i) => {
      const g = el('g', { class: 'nd' + (n.end ? ' end' : ''), tabindex: 0, role: 'button', 'aria-label': `${n.t}. ${n.d} You get ${n.g}.` }, gn);
      const inn = el('g', {}, g);
      const bx = el('rect', { class: 'bx', rx: 14, height: 52, y: -26, fill: '#151311', stroke: 'rgba(242,237,228,.18)' }, inn);
      const nb = el('circle', { r: 12, fill: '#242019' }, inn);
      const nt = el('text', { 'text-anchor': 'middle', y: 3.5, fill: '#8a8277', 'font-size': 10, 'font-family': 'Geist Mono Variable, monospace' }, inn);
      nt.textContent = String(i + 1).padStart(2, '0');
      const t = el('text', { y: -2, fill: '#f2ede4', 'font-size': 14, 'font-weight': 600 }, inn);
      t.textContent = n.t;
      const s = el('text', { y: 13, fill: '#8a8277', 'font-size': 10.5, 'font-family': 'Geist Mono Variable, monospace' }, inn);
      s.textContent = n.s;
      const w = Math.max((t as SVGTextElement).getBBox().width, (s as SVGTextElement).getBBox().width) + 60;
      bx.setAttribute('x', String(-w / 2)); bx.setAttribute('width', String(w));
      nb.setAttribute('cx', String(-w / 2 + 22)); nt.setAttribute('x', String(-w / 2 + 22));
      t.setAttribute('x', String(-w / 2 + 42)); s.setAttribute('x', String(-w / 2 + 42));
      return { g, inn, n, x: lay.p[i][0], y: lay.p[i][1], ox: 0, oy: 0 };
    });
    const g = el('g', { class: 'nd', tabindex: 0, role: 'button', 'aria-label': `${SAT.t}. ${SAT.d}` }, gn);
    const inn = el('g', {}, g);
    el('circle', { r: 13, fill: 'url(#orb)', filter: 'url(#gl)' }, inn);
    const mobile = lay.w !== 640;
    const st = el('text', { x: mobile ? 0 : 24, y: mobile ? 32 : -2, 'text-anchor': mobile ? 'middle' : 'start', fill: '#f2ede4', 'font-size': 14 }, inn);
    st.textContent = SAT.t;
    const ss = el('text', { x: mobile ? 0 : 24, y: mobile ? 46 : 13, 'text-anchor': mobile ? 'middle' : 'start', fill: '#8a8277', 'font-size': 10.5 }, inn);
    ss.textContent = mobile ? 'Virtual employee' : SAT.s;
    sat = { g, inn, n: SAT, x: lay.sat[0], y: lay.sat[1], ox: 0, oy: 0 };
    inn.setAttribute('transform', `scale(${lay.sc})`);
    const showS = () => { hover = 99; showTip(sat); };
    const hideS = () => { hover = -1; tip.classList.remove('on'); };
    g.addEventListener('pointerenter', showS); g.addEventListener('pointerleave', hideS);
    g.addEventListener('focus', showS); g.addEventListener('blur', hideS);
    nodes.forEach((d, i) => {
      d.inn.setAttribute('transform', `scale(${lay.sc})`);
      const show = () => { hover = i; setK(i); showTip(d); if (innerWidth < 900) log.innerHTML = `<span class="k">${d.n.t}</span> · ${d.n.d}`; };
      const hide = () => { hover = -1; tip.classList.remove('on'); };
      d.g.addEventListener('pointerenter', show); d.g.addEventListener('pointerleave', hide);
      d.g.addEventListener('focus', show); d.g.addEventListener('blur', hide);
      d.g.addEventListener('click', show);
    });
    geom();
    setK(rm ? NODES.length - 2 : 0);
    if (rm) { nodes.forEach((d, j) => d.g.classList.add('done')); nodes[6].g.classList.add('on'); place(0.3); ready = true; }
  }
  build();
  let bw = card.clientWidth;
  addEventListener('resize', () => {
    if (Math.abs(card.clientWidth - bw) > 40 || (card.clientWidth < 560) !== (bw < 560)) { bw = card.clientWidth; build(); }
  });
  if (rm) return;
  let px = -9999, py = -9999, last = 0;
  svg.addEventListener('pointermove', (e) => {
    const m = svg.getScreenCTM()?.inverse(); if (!m) return;
    const p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
    const q = p.matrixTransform(m); px = q.x; py = q.y;
  });
  svg.addEventListener('pointerleave', () => { px = py = -9999; });
  new IntersectionObserver(([e]) => { vis = e.isIntersecting; }).observe(card);
  document.addEventListener('visibilitychange', () => { vis = !document.hidden && vis; });
  ready = true;
  const loop = (n: number) => {
    requestAnimationFrame(loop);
    if (!vis || document.hidden) return;
    const t = n / 1000;
    if (hover < 0 && n - last > (k === NODES.length - 1 ? 3200 : 1500) && n > 2400) { last = n; setK((k + 1) % NODES.length); }
    nodes.concat(sat).forEach((d, i) => {
      const dx = px - d.x, dy = py - d.y, dist = Math.hypot(dx, dy), f = Math.max(0, 1 - dist / 190);
      const tx = dx * f * .14 + Math.sin(t * .8 + i) * 2, ty = dy * f * .14 + Math.cos(t * .7 + i * 1.3) * 2;
      d.ox += (tx - d.ox) * .1; d.oy += (ty - d.oy) * .1;
    });
    geom();
    place(t);
  };
  requestAnimationFrame(loop);
}
