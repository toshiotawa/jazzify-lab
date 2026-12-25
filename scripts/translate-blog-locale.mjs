#!/usr/bin/env node
/**
 * Translate blog markdown body + selected frontmatter fields from English source to target locale.
 * Preserves slugs, URLs, CTA attrs, and chord/code tokens.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getBlogLocaleConfig } from '../en-blog/src/i18n/blogLocales.mjs';
import { translateText } from './i18n-mymemory-translate.mjs';

const localeArg = process.argv.find((arg) => arg.startsWith('--locale='));
const startArg = process.argv.find((arg) => arg.startsWith('--start='));
const locale = localeArg ? localeArg.slice('--locale='.length) : 'ko';
const startIndex = startArg ? Number(startArg.slice('--start='.length)) : 0;
const langpair = locale === 'ko' ? 'en|ko' : `en|${locale === 'zh-Hant' ? 'zh-TW' : locale}`;

const config = getBlogLocaleConfig(locale);
const srcDir = resolve(import.meta.dirname, '../en-blog/src/data/blog');
const outDir = resolve(import.meta.dirname, `../en-blog/src/data/blog-i18n/${locale}`);
mkdirSync(outDir, { recursive: true });

const splitFrontmatter = (source) => {
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return { front: '', body: source };
  return { front: match[1], body: match[2] };
};

const translateField = async (key, value) => {
  if (['slug', 'translationKey', 'category', 'author', 'publishedAt', 'updatedAt', 'ogImage', 'relatedSlugs', 'tags', 'primaryKeyword', 'secondaryKeywords'].includes(key)) {
    return value;
  }
  if (key === 'categoryLabel') {
    const cat = value.replace(/^"|"$/g, '');
    const mapped = config.categories?.[cat.replace(/"/g, '')];
    if (mapped) return JSON.stringify(mapped);
  }
  if (key === 'originalUrl') {
    return JSON.stringify(`${config.origin}/blog/${JSON.parse(value)}/`);
  }
  if (typeof value === 'string' && (value.startsWith('"') || value.startsWith('['))) {
    try {
      const parsed = JSON.parse(value);
      if (typeof parsed === 'string') {
        return JSON.stringify(await translateText(parsed, langpair));
      }
      if (Array.isArray(parsed) && parsed.every((x) => typeof x === 'string')) {
        const next = [];
        for (const item of parsed) {
          next.push(await translateText(item, langpair));
        }
        return JSON.stringify(next);
      }
    } catch {
      return value;
    }
  }
  return value;
};

const translateFrontmatter = async (front, slug, category) => {
  const lines = front.split('\n');
  const out = [];
  for (const line of lines) {
    const m = line.match(/^([a-zA-Z]+):\s*(.+)$/);
    if (!m) {
      out.push(line);
      continue;
    }
    const [, key, raw] = m;
    let value = raw;
    if (key === 'translationKey' && !front.includes('translationKey:')) {
      out.push(`translationKey: ${JSON.stringify(slug)}`);
    }
    if (key === 'categoryLabel') {
      const label = config.categories[category];
      if (label) value = JSON.stringify(label);
    }
    if (key === 'originalUrl') {
      value = JSON.stringify(`${config.origin}/blog/${slug}/`);
    }
    if (['title', 'description', 'primaryKeyword'].includes(key) || key === 'secondaryKeywords') {
      value = await translateField(key, value);
    }
    out.push(`${key}: ${value}`);
  }
  if (!front.includes('translationKey:')) {
    const slugLine = lines.find((l) => l.startsWith('slug:'));
    const slug = slugLine ? JSON.parse(slugLine.slice(6).trim()) : '';
    if (slug) out.splice(2, 0, `translationKey: ${JSON.stringify(slug)}`);
  }
  return out.join('\n');
};

const chunkBody = (body, size = 420) => {
  const parts = [];
  let rest = body;
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size);
    if (cut < size * 0.4) cut = size;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) parts.push(rest);
  return parts;
};

const rewriteBodyLinks = (body, slug, category) => {
  const campaign = category.replaceAll('-', '_');
  let updated = body;
  updated = updated.replace(/https:\/\/en\.jazzify\.jp\/blog\//g, `${config.origin}/blog/`);
  updated = updated.replace(
    /https:\/\/en\.jazzify\.jp\/\?utm_source=en_blog/g,
    `${config.origin}/?utm_source=${config.utmSource}`,
  );
  return updated;
};

const files = readdirSync(srcDir).filter((n) => n.endsWith('.md')).sort();
process.stderr.write(`Translating ${files.length} blog articles to ${locale}…\n`);

for (let i = startIndex; i < files.length; i += 1) {
  const file = files[i];
  const source = readFileSync(resolve(srcDir, file), 'utf8');
  const { front, body } = splitFrontmatter(source);
  const slug = JSON.parse(front.match(/^slug: (.+)$/m)[1]);
  const category = JSON.parse(front.match(/^category: (.+)$/m)[1]);
  const newFront = await translateFrontmatter(front, slug, category);
  const linked = rewriteBodyLinks(body, slug, category);
  const chunks = chunkBody(linked);
  const translatedChunks = [];
  for (const chunk of chunks) {
    translatedChunks.push(await translateText(chunk, langpair));
  }
  const localized = `---\n${newFront}\n---\n${translatedChunks.join('')}`;
  writeFileSync(resolve(outDir, file), localized, 'utf8');
  if ((i + 1) % 5 === 0) process.stderr.write(`  ${i + 1}/${files.length}\n`);
}

process.stdout.write(`Done: ${outDir}\n`);