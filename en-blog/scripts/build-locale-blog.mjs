#!/usr/bin/env node
/**
 * Build translated blogs in `en-blog/src/data/blog-i18n/<locale>/` into `dist/blog/<locale>/`.
 * Skips locales whose content directory does not exist or has no Markdown files.
 * English keeps using the untouched canonical `astro build` -> `dist/blog/`.
 */
import { existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';
import { I18N_BLOG_LOCALES, getBlogLocaleConfig } from '../src/i18n/blogLocales.mjs';

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const targetLocales = localeArg ? [localeArg.slice('--locale='.length)] : I18N_BLOG_LOCALES;
const blogRoot = resolve(import.meta.dirname, '..');

for (const locale of targetLocales) {
  const config = getBlogLocaleConfig(locale);
  const dataDir = resolve(blogRoot, 'src', 'data', 'blog-i18n', locale);
  if (!existsSync(dataDir)) {
    process.stdout.write(`Skip blog build for ${locale}: ${dataDir} not found.\n`);
    continue;
  }
  const mdFiles = readdirSync(dataDir).filter((name) => name.endsWith('.md'));
  if (mdFiles.length === 0) {
    process.stdout.write(`Skip blog build for ${locale}: no Markdown files yet.\n`);
    continue;
  }
  process.stdout.write(`Building ${locale} blog (${mdFiles.length} articles -> ${config.outDir})...\n`);
  const result = spawnSync('npx', ['astro', 'build', '--config', 'astro.config.i18n.mjs'], {
    cwd: blogRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      ASTRO_TELEMETRY_DISABLED: '1',
      BLOG_LOCALE: locale,
    },
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
