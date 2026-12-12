/** Inner public pages: slide-over panels, sticky offsets, reveals. Transform/opacity only. */
const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => Array.from(r.querySelectorAll<T>(s));

function panels() {
  const main = document.getElementById('main');
  if (!main) return [] as HTMLElement[];
  const kids = Array.from(main.children) as HTMLElement[];
  const list: HTMLElement[] = [];
  kids.forEach((k, i) => {
    if (i === 0 && k.matches('.lx-hero,.lx-ihero')) return; // hero
    if (k.matches('section,aside,article,div.wrap')) { list.push(k); return; }
    if (k.tagName === 'DIV') {
      const inner = Array.from(k.children).filter((c) => c.tagName === 'SECTION') as HTMLElement[];
      if (inner.length > 1) { k.classList.add('lx-flat'); list.push(...inner); }
      else list.push(k);
    }
  });
  const dark = ['ink', 'lift', 'black', 'lift'];
  let light = 0, dk = 0;
  list.forEach((s, i) => {
    s.setAttribute('data-lx-panel', '');
    s.setAttribute('data-stack', '');
    s.style.zIndex = String(i + 2);
    if (i === 0) s.setAttribute('data-lx-curve', ''); else s.setAttribute('data-lx-round', '');
    if (s.matches('.lx-iband') || s.querySelector(':scope > .ph7')) { s.setAttribute('data-lx-tone', 'ink'); return; }
    if (!s.hasAttribute('data-lx-tone')) {
      if (i % 2 === 0) { s.setAttribute('data-lx-tone', light++ % 2 === 0 ? 'paper' : 'sand'); }
      else { s.setAttribute('data-lx-tone', dark[dk++ % dark.length]); }
    }
  });
  return list;
}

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

export function initPages() {
  const html = document.documentElement;
  (window as unknown as { __lx?: number }).__lx = 1;
  const list = panels();
  // Detail pages: panels scroll normally so nothing slides over text mid-read.
  if (!document.body.classList.contains('lx-detail')) stickyStack();
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const save = !!(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (rm || save) { html.classList.add('lx-static'); html.classList.remove('lx-motion'); return; }
  html.classList.add('lx-motion');
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -10% 0px' });
  list.forEach((s) => {
    const hosts: HTMLElement[] = [];
    const kids = Array.from(s.children) as HTMLElement[];
    if (kids.length === 1 && kids[0].children.length > 1 && !kids[0].matches('picture,figure')) hosts.push(kids[0]);
    else hosts.push(s);
    hosts.forEach((host) => Array.from(host.children).forEach((c) => { const el = c as HTMLElement; if (!el.matches('picture,img,script,style,svg,[aria-hidden="true"]') && el.offsetHeight < innerHeight * 1.2) { el.setAttribute('data-lx-rv', ''); io.observe(el); } }));
  });
}
