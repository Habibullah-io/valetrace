import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  site: process.env.SITE_URL || 'https://verishipped.pages.dev',
  output: 'static',
  integrations: [sitemap({ filter: (p) => !/^\/legal\/?$/.test(new URL(p).pathname) && !/\/(admin|portal|meet|alex-options|_internal|style-guide|sample-demo|blog\/post)(\/|$)/.test(new URL(p).pathname) && !p.includes('/demos/') })],
  vite: { plugins: [tailwindcss(), {
    name: 'handover-rewrite',
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        const url = req.url || '';
        const match = url.match(/^\/portal\/(\d+)\/handover\/?(\?.*)?$/);
        if (match) req.url = `/portal/handover/?project=${match[1]}`;
        next();
      });
    },
  }] },
});
