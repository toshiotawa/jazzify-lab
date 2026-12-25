#!/usr/bin/env node
/**
 * Generate translation-ready Markdown skeletons for a target blog locale
 * from the 102 canonical English articles (`en-blog/src/data/blog/*.md`).
 *
 * Rewrites:
 * - `originalUrl` to target locale blog URL
 * - CTA href origin and `utm_source` (`en_blog` -> `<locale>_blog`)
 * - Internal blog links (`https://en.jazzify.jp/blog/...` -> `https://<sub>.jazzify.jp/blog/...`)
 * - `categoryLabel` to target locale label
 * - Adds `translationKey: "<slug>"` for cross-locale hreflang pairing
 *
 * Existing translated files are preserved unless `--force` is passed.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getBlogLocaleConfig } from '../src/i18n/blogLocales.mjs';

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const force = process.argv.includes('--force');
const locale = localeArg ? localeArg.slice('--locale='.length) : '';
if (!locale || locale === 'en') {
  throw new Error('Usage: node ./scripts/prepare-locale-blog.mjs --locale=<de|fr|ko|zh-Hant|it|es> [--force]');
}

const config = getBlogLocaleConfig(locale);
const srcDir = resolve(import.meta.dirname, '../src/data/blog');
const outDir = resolve(import.meta.dirname, `../src/data/blog-i18n/${locale}`);
mkdirSync(outDir, { recursive: true });

const rewriteLinks = (markdown, slug, category) => {
  const categoryLabel = config.categories[category];
  let updated = markdown;

  updated = updated.replace(
    /https:\/\/en\.jazzify\.jp\/blog\//g,
    `${config.origin}/blog/`,
  );
  updated = updated.replace(
    /https:\/\/en\.jazzify\.jp\/\?utm_source=en_blog/g,
    `${config.origin}/?utm_source=${config.utmSource}`,
  );
  updated = updated.replace(
    /^originalUrl: .+$/m,
    `originalUrl: ${JSON.stringify(`${config.origin}/blog/${slug}/`)}`,
  );
  if (categoryLabel) {
    updated = updated.replace(
      /^categoryLabel: .+$/m,
      `categoryLabel: ${JSON.stringify(categoryLabel)}`,
    );
  }
  if (!/^translationKey:/m.test(updated)) {
    updated = updated.replace(
      /^slug: (.+)$/m,
      `slug: $1\ntranslationKey: $1`,
    );
  }
  return updated;
};

const files = readdirSync(srcDir).filter((name) => name.endsWith('.md')).sort();
let written = 0;
let skipped = 0;

for (const file of files) {
  const dest = resolve(outDir, file);
  if (existsSync(dest) && !force) {
    skipped += 1;
    continue;
  }
  const source = readFileSync(resolve(srcDir, file), 'utf8');
  const slugMatch = source.match(/^slug: (.+)$/m);
  const categoryMatch = source.match(/^category: (.+)$/m);
  const slug = slugMatch ? JSON.parse(slugMatch[1]) : file.replace(/\.md$/, '');
  const category = categoryMatch ? JSON.parse(categoryMatch[1]) : '';
  const localized = rewriteLinks(source, slug, category);
  writeFileSync(dest, localized, 'utf8');
  written += 1;
}

process.stdout.write(
  `Prepared ${locale} blog skeletons in en-blog/src/data/blog-i18n/${locale}/ (written=${written}, skipped=${skipped}, total=${files.length}).\n`,
);
