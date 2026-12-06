// v9: project-only imagery. Every legacy "photo" key now maps to a UI render of a concept build (no people).
const M: Record<string, string> = {
  'hero-team': 'v9/keystone', 'team-table': 'v9/ledgerly', whiteboard: 'v9/arch', presenting: 'v9/opsdesk', 'open-office': 'v9/arch', 'office-rows': 'v9/code', 'office-glass': 'v9/arch', hands: 'v9/code', sticky: 'v9/parcelpath',
  'code-mac': 'v9/code', 'code-react': 'v9/code', servers: 'v9/arch', mobile: 'v9/parcelpath', 'laptop-card': 'v9/cartwise', ecommerce: 'v9/cartwise', education: 'v9/learnloop', fintech: 'v9/ledgerly', healthcare: 'demo-clinic', realestate: 'v9/keystone', startups: 'demo-saas',
};
// v13: dark, crisp concept renders replace the older light mocks
const R: Record<string, string> = { 'v9/keystone': 'm13/ind-real-estate', 'v9/ledgerly': 'm13/ind-finance', 'v9/cartwise': 'm13/ind-ecommerce', 'v9/learnloop': 'm13/ind-education', 'v9/parcelpath': 'm13/ind-travel', 'v9/opsdesk': 'm13/portal-messages', 'demo-clinic': 'm13/ind-healthcare', 'demo-saas': 'm13/ind-saas-tech', 'demo-cafe': 'm13/ind-restaurants' };
export const visKey = (k: string) => { const x = M[k] || (k.includes('/') || k.startsWith('demo-') ? k : 'v9/arch'); return R[x] || x; };
export const vis = (k: string) => `/img/${visKey(k)}`;
