import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { getBlogLocaleConfig } from './src/i18n/blogLocales.mjs';
import { blogCtaCardIntegration } from './src/lib/blogCtaCardIntegration.mjs';

const locale = process.env.BLOG_LOCALE || 'en';
const config = getBlogLocaleConfig(locale);

export default defineConfig({
  site: config.origin,
  base: '/blog',
  output: 'static',
  outDir: config.outDir,
  trailingSlash: 'always',
  build: {
    format: 'directory',
  },
  integrations: [sitemap(), blogCtaCardIntegration({ locale })],
});
