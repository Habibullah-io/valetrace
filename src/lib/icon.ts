import { icons } from 'lucide';
type Node = [string, Record<string, string | number>][];
// Render a Lucide icon to an SVG string (build time in .astro, or client side in scripts).
export function svg(name: string, size = 18, cls = '', sw = 1.75): string {
  const n = (icons as any)[name] as Node | undefined;
  if (!n) return '';
  const inner = n.map(([t, a]) => `<${t} ${Object.entries(a).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" class="${cls}" aria-hidden="true">${inner}</svg>`;
}
