import * as si from 'simple-icons';
const g = (k: string) => (si as any)[k] as { title: string; hex: string; path: string } | undefined;
export const techGroups: [string, [string, string][]][] = [
  ['Frontend', [['React', 'siReact'], ['Next.js', 'siNextdotjs'], ['Astro', 'siAstro'], ['Vue.js', 'siVuedotjs'], ['Svelte', 'siSvelte'], ['TypeScript', 'siTypescript'], ['JavaScript', 'siJavascript'], ['Tailwind CSS', 'siTailwindcss']]],
  ['Backend', [['Node.js', 'siNodedotjs'], ['Python', 'siPython'], ['Django', 'siDjango'], ['FastAPI', 'siFastapi'], ['Go', 'siGo'], ['PHP', 'siPhp'], ['Laravel', 'siLaravel'], ['GraphQL', 'siGraphql']]],
  ['Mobile', [['React Native / Expo', 'siExpo'], ['Flutter', 'siFlutter'], ['Swift', 'siSwift'], ['Kotlin', 'siKotlin']]],
  ['Data', [['PostgreSQL', 'siPostgresql'], ['MySQL', 'siMysql'], ['MongoDB', 'siMongodb'], ['Redis', 'siRedis'], ['Supabase', 'siSupabase'], ['Firebase', 'siFirebase'], ['Prisma', 'siPrisma']]],
  ['Cloud & DevOps', [['Cloudflare', 'siCloudflare'], ['AWS', ''], ['Google Cloud', 'siGooglecloud'], ['Vercel', 'siVercel'], ['Docker', 'siDocker'], ['Kubernetes', 'siKubernetes'], ['Terraform', 'siTerraform'], ['GitHub Actions', 'siGithubactions'], ['Sentry', 'siSentry'], ['Grafana', 'siGrafana']]],
  ['Commerce & Payments', [['Shopify', 'siShopify'], ['WooCommerce', 'siWoocommerce'], ['WordPress', 'siWordpress'], ['Stripe', 'siStripe']]],
  ['AI', [['OpenAI', ''], ['Anthropic', 'siAnthropic'], ['Hugging Face', 'siHuggingface'], ['LangChain', 'siLangchain'], ['Workers AI', 'siCloudflare']]],
  ['Design & QA', [['Figma', 'siFigma'], ['Playwright', ''], ['Cypress', 'siCypress'], ['Vitest', 'siVitest'], ['Jest', 'siJest'], ['Selenium', 'siSelenium'], ['Postman', 'siPostman']]],
];
export function logo(name: string, key?: string) {
  const k = key ?? techGroups.flatMap(([, x]) => x).find(([n]) => n === name)?.[1] ?? '';
  const i = k ? g(k) : undefined;
  return i ? { title: name, hex: '#' + i.hex, svg: `<svg viewBox="0 0 24 24" width="28" height="28" aria-hidden="true" fill="currentColor"><path d="${i.path}"/></svg>` } : { title: name, hex: '#ff5a1f', svg: `<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true" focusable="false"><rect x="1" y="1" width="26" height="26" rx="7" fill="none" stroke="currentColor" stroke-width="1.6"/><text x="14" y="18.5" text-anchor="middle" font-family="system-ui,sans-serif" font-size="12" font-weight="700" fill="currentColor">${name.replace(/[^A-Za-z0-9]/g, '').slice(0, 1).toUpperCase()}</text></svg>` };
}
