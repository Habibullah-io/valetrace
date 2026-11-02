// Transparent estimate model (USD). Ranges only — the fixed price comes in the written spec.
export const SERVICES: Record<string, { label: string; base: [number, number]; weeks: number; perPage: number }> = {
  website: { label: 'Business website', base: [600, 1200], weeks: 2, perPage: 40 },
  ecommerce: { label: 'E-commerce store', base: [800, 2000], weeks: 4, perPage: 40 },
  webapp: { label: 'Web app / SaaS MVP', base: [1500, 4000], weeks: 6, perPage: 80 },
  mobile: { label: 'Mobile app (iOS + Android)', base: [2000, 5000], weeks: 8, perPage: 100 },
  ai: { label: 'AI-powered product build', base: [800, 2500], weeks: 4, perPage: 60 },
  redesign: { label: 'Rescue & complete a build', base: [300, 1500], weeks: 2, perPage: 40 },
};
export const FEATURES: Record<string, [string, number, number]> = {
  auth: ['User accounts & login', 250, 1], payments: ['Online payments', 300, 1], cms: ['Editable content (CMS)', 150, 0.5],
  booking: ['Booking / scheduling', 300, 1], dashboard: ['Admin dashboard', 450, 1.5], ai: ['AI assistant / automation', 500, 1.5],
  i18n: ['Multiple languages', 150, 0.5], integrations: ['Third-party integrations', 250, 1], seo: ['SEO setup & analytics', 100, 0.5], chat: ['Live chat / messaging', 300, 1],
};
export const SPEED: Record<string, [string, number, number]> = { flexible: ['Flexible', 0.95, 1.15], standard: ['Standard', 1, 1], rush: ['Rush (priority slot)', 1.25, 0.7] };
export function estimate(service: string, feats: string[], pages: number, speed = 'standard') {
  const s = SERVICES[service] || SERVICES.website, sp = SPEED[speed] || SPEED.standard;
  const extra = feats.reduce((a, f) => a + (FEATURES[f]?.[1] || 0), 0), wk = feats.reduce((a, f) => a + (FEATURES[f]?.[2] || 0), 0);
  const pg = Math.max(0, pages - 5) * s.perPage, r = (n: number) => Math.round(n / 50) * 50;
  return { low: r((s.base[0] + extra * 0.85 + pg) * sp[1]), high: r((s.base[1] + extra * 1.15 + pg * 1.3) * sp[1]), weeks: Math.max(2, Math.round((s.weeks + wk + Math.max(0, pages - 5) * 0.15) * sp[2])) };
}
