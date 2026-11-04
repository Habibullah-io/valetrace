// Ranges only. Every base figure comes from src/data/site.ts.
import { estimateAddons, pkg, rates } from '../data/site';

export const SERVICES: Record<string, { label: string; base: [number, number]; weeks: number; perPage: number }> = {
  website: { label: pkg('business-site').name, base: [pkg('business-site').min, pkg('business-site').max], weeks: 2, perPage: rates.extraPage },
  ecommerce: { label: pkg('ecommerce').name, base: [pkg('ecommerce').min, pkg('ecommerce').max], weeks: 4, perPage: rates.extraPage },
  webapp: { label: pkg('mvp').name, base: [pkg('mvp').min, pkg('mvp').max], weeks: 6, perPage: 80 },
  mobile: { label: pkg('mobile-app').name, base: [pkg('mobile-app').min, pkg('mobile-app').max], weeks: 8, perPage: 100 },
  ai: { label: pkg('ai-product').name, base: [pkg('ai-product').min, pkg('ai-product').max], weeks: 4, perPage: 60 },
};
export const FEATURES: Record<string, [string, number, number]> = Object.fromEntries(
  estimateAddons.map((a) => [a.id, [a.name, a.amount, a.weeks]]),
) as Record<string, [string, number, number]>;
export const SPEED: Record<string, [string, number, number]> = { flexible: ['Flexible', 0.95, 1.15], standard: ['Standard', 1, 1], rush: ['Rush (priority slot)', 1.25, 0.7] };
export function estimate(service: string, feats: string[], pages: number, speed = 'standard') {
  const s = SERVICES[service] || SERVICES.website, sp = SPEED[speed] || SPEED.standard;
  const extra = feats.reduce((a, f) => a + (FEATURES[f]?.[1] || 0), 0), wk = feats.reduce((a, f) => a + (FEATURES[f]?.[2] || 0), 0);
  const pg = Math.max(0, pages - 5) * s.perPage, r = (n: number) => Math.round(n / 50) * 50;
  return { low: r((s.base[0] + extra * 0.85 + pg) * sp[1]), high: r((s.base[1] + extra * 1.15 + pg * 1.3) * sp[1]), weeks: Math.max(2, Math.round((s.weeks + wk + Math.max(0, pages - 5) * 0.15) * sp[2])) };
}
