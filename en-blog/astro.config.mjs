import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { blogCtaCardIntegration } from './src/lib/blogCtaCardIntegration.mjs';

export default defineConfig({
  site: 'https://en.jazzify.jp',
  base: '/blog',
  output: 'static',
  outDir: '../dist/blog',
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  integrations: [sitemap(), blogCtaCardIntegration({ locale: 'en' })],
});
