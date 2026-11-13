import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
export default defineConfig({
  site: process.env.SITE_URL || 'https://valetrace.com',
  output: 'static',
  integrations: [sitemap({ filter: (p) => !p.includes('/admin') && !p.includes('/demos/') })],
  vite: { plugins: [tailwindcss()] },
});
