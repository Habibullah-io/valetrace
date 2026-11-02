// Transparent estimate model (USD). Ranges only — the fixed price comes after a call.
export const SERVICES: Record<string, { label: string; base: [number, number]; weeks: number; perPage: number }> = {
  website: { label: 'Business website', base: [3000, 4800], weeks: 3, perPage: 180 },
  ecommerce: { label: 'E-commerce store', base: [6000, 9500], weeks: 6, perPage: 220 },
  webapp: { label: 'Web app / SaaS MVP', base: [9000, 15000], weeks: 8, perPage: 450 },
  mobile: { label: 'Mobile app (iOS + Android)', base: [12000, 22000], weeks: 10, perPage: 500 },
  ai: { label: 'AI-powered product build', base: [4000, 8500], weeks: 4, perPage: 300 },
  redesign: { label: 'Rescue & complete a build', base: [2000, 6000], weeks: 3, perPage: 150 },
};
export const FEATURES: Record<string, [string, number, number]> = {
  auth: ['User accounts & login', 1200, 1], payments: ['Online payments', 1400, 1], cms: ['Editable content (CMS)', 900, 0.5],
  booking: ['Booking / scheduling', 1500, 1], dashboard: ['Admin dashboard', 2200, 1.5], ai: ['AI assistant / automation', 2500, 1.5],
  i18n: ['Multiple languages', 900, 0.5], integrations: ['Third-party integrations', 1300, 1], seo: ['SEO setup & analytics', 600, 0.5], chat: ['Live chat / messaging', 1600, 1],
};
export const SPEED: Record<string, [string, number, number]> = { flexible: ['Flexible', 0.95, 1.15], standard: ['Standard', 1, 1], rush: ['Rush (priority team)', 1.25, 0.7] };
export function estimate(service: string, feats: string[], pages: number, speed = 'standard') {
  const s = SERVICES[service] || SERVICES.website, sp = SPEED[speed] || SPEED.standard;
  const extra = feats.reduce((a, f) => a + (FEATURES[f]?.[1] || 0), 0), wk = feats.reduce((a, f) => a + (FEATURES[f]?.[2] || 0), 0);
  const pg = Math.max(0, pages - 5) * s.perPage, r = (n: number) => Math.round(n / 100) * 100;
  return { low: r((s.base[0] + extra * 0.85 + pg) * sp[1]), high: r((s.base[1] + extra * 1.15 + pg * 1.3) * sp[1]), weeks: Math.max(2, Math.round((s.weeks + wk + Math.max(0, pages - 5) * 0.15) * sp[2])) };
}
