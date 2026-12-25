#!/usr/bin/env node
/**
 * Verify a translated blog locale (content + optional built HTML).
 * Usage:
 *   node ./scripts/verify-blog-i18n.mjs --locale=de [--check-dist]
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { getBlogLocaleConfig } from '../src/i18n/blogLocales.mjs';

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const checkDist = process.argv.includes('--check-dist');
const locale = localeArg ? localeArg.slice('--locale='.length) : '';
if (!locale || locale === 'en') {
  throw new Error('Usage: node ./scripts/verify-blog-i18n.mjs --locale=<de|fr|ko|zh-Hant|it|es> [--check-dist]');
}

const config = getBlogLocaleConfig(locale);
const enRoot = resolve(import.meta.dirname, '../src/data/blog');
const targetRoot = resolve(import.meta.dirname, `../src/data/blog-i18n/${locale}`);
const enFiles = readdirSync(enRoot).filter((name) => name.endsWith('.md')).sort();

if (!existsSync(targetRoot)) {
  throw new Error(`Missing translated blog directory: ${targetRoot}`);
}
const targetFiles = readdirSync(targetRoot).filter((name) => name.endsWith('.md')).sort();

const errors = [];
const warnings = [];
const occurrences = (source, pattern) => source.match(pattern)?.length || 0;
const frontmatterValue = (source, key) => {
  const match = source.match(new RegExp(`^${key}: (.+)$`, 'm'));
  if (!match) return null;
  return JSON.parse(match[1]);
};

const enSet = new Set(enFiles);
const targetSet = new Set(targetFiles);
for (const file of enFiles) {
  if (!targetSet.has(file)) errors.push(`Missing article: ${file}`);
}
for (const file of targetFiles) {
  if (!enSet.has(file)) warnings.push(`Extra article not in English source: ${file}`);
}

const badChordPatterns = locale === 'de'
  ? [/\bH-Moll\b/i, /\bHm7b5\b/, /\bHmaj7\b/]
  : (locale === 'fr' || locale === 'it' || locale === 'es')
    ? [/\bDo majeur\b/i, /\bDo maggiore\b/i, /\bSi bémol\b/i]
    : [];

const titles = new Set();
const descriptions = new Set();

for (const file of targetFiles) {
  const source = readFileSync(resolve(targetRoot, file), 'utf8');
  const slug = frontmatterValue(source, 'slug');
  const title = frontmatterValue(source, 'title');
  const description = frontmatterValue(source, 'description');
  const category = frontmatterValue(source, 'category');
  const relatedSlugs = frontmatterValue(source, 'relatedSlugs');

  if (!slug || !title || !description || !category) {
    errors.push(`${file}: missing required frontmatter fields`);
    continue;
  }
  if (titles.has(title)) errors.push(`${file}: duplicate title`);
  if (descriptions.has(description)) errors.push(`${file}: duplicate description`);
  titles.add(title);
  descriptions.add(description);

  const expectedCampaign = category.replaceAll('-', '_');
  const expectedTopUrl = `${config.origin}/?utm_source=${config.utmSource}&amp;utm_medium=organic&amp;utm_campaign=${expectedCampaign}&amp;utm_content=${slug}_top`;
  const expectedBottomUrl = `${config.origin}/?utm_source=${config.utmSource}&amp;utm_medium=organic&amp;utm_campaign=${expectedCampaign}&amp;utm_content=${slug}_bottom`;

  if (occurrences(source, /data-blog-cta="top"/g) !== 1) errors.push(`${file}: top CTA count != 1`);
  if (occurrences(source, /data-blog-cta="bottom"/g) !== 1) errors.push(`${file}: bottom CTA count != 1`);
  if (!source.includes(expectedTopUrl)) errors.push(`${file}: invalid top CTA URL`);
  if (!source.includes(expectedBottomUrl)) errors.push(`${file}: invalid bottom CTA URL`);
  if (source.includes('https://en.jazzify.jp/blog/')) {
    errors.push(`${file}: untranslated internal blog link to en.jazzify.jp/blog/`);
  }
  if (!Array.isArray(relatedSlugs) || relatedSlugs.length !== 3) {
    errors.push(`${file}: relatedSlugs must have 3 entries`);
  }
  for (const pattern of badChordPatterns) {
    if (pattern.test(source)) {
      warnings.push(`${file}: possible non-English chord notation matched ${pattern}`);
    }
  }
}

if (checkDist) {
  const outRoot = resolve(import.meta.dirname, '..', config.outDir);
  if (!existsSync(resolve(outRoot, 'index.html'))) errors.push(`Missing built index.html in ${outRoot}`);
  if (!existsSync(resolve(outRoot, '404.html'))) errors.push(`Missing built 404.html in ${outRoot}`);
  for (const file of targetFiles) {
    const slug = file.replace(/\.md$/, '');
    const htmlPath = resolve(outRoot, slug, 'index.html');
    if (!existsSync(htmlPath)) {
      errors.push(`Missing built HTML for ${slug}`);
      continue;
    }
    const html = readFileSync(htmlPath, 'utf8');
    const canonical = `${config.origin}/blog/${slug}/`;
    if (!html.includes(`<link rel="canonical" href="${canonical}"`)) {
      errors.push(`${slug}: missing canonical ${canonical}`);
    }
    if (!html.includes(`hreflang="x-default" href="https://en.jazzify.jp/blog/${slug}/"`)) {
      errors.push(`${slug}: missing x-default hreflang`);
    }
  }
}

for (const w of warnings) process.stderr.write(`WARN: ${w}\n`);
if (errors.length > 0) {
  for (const e of errors.slice(0, 50)) process.stderr.write(`ERROR: ${e}\n`);
  if (errors.length > 50) process.stderr.write(`... and ${errors.length - 50} more error(s).\n`);
  process.exit(1);
}

process.stdout.write(`Verified ${locale} blog: ${targetFiles.length} articles (warnings=${warnings.length}, checkDist=${checkDist}).\n`);
