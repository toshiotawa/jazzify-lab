#!/usr/bin/env node
/**
 * Build es blog articles from French translations (fr|es), preserving es URLs/UTM.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getBlogLocaleConfig } from '../en-blog/src/i18n/blogLocales.mjs';
import { translateText } from './i18n-mymemory-translate.mjs';

const config = getBlogLocaleConfig('es');
const srcDir = resolve(import.meta.dirname, '../en-blog/src/data/blog-i18n/fr');
const outDir = resolve(import.meta.dirname, '../en-blog/src/data/blog-i18n/es');
mkdirSync(outDir, { recursive: true });

if (!existsSync(srcDir)) {
  throw new Error(`Missing French blog base: ${srcDir}`);
}

const files = readdirSync(srcDir).filter((n) => n.endsWith('.md')).sort();

const localizeMeta = (front) =>
  front
    .replace(/https:\/\/fr\.jazzify\.jp\//g, `${config.origin}/`)
    .replace(/utm_source=fr_blog/g, `utm_source=${config.utmSource}`)
    .replace(/^originalUrl: .+$/m, (line) => {
      const slug = front.match(/^slug: (.+)$/m);
      if (!slug) return line;
      return `originalUrl: ${JSON.stringify(`${config.origin}/blog/${JSON.parse(slug[1])}/`)}`;
    });

for (let i = 0; i < files.length; i += 1) {
  const file = files[i];
  const source = readFileSync(resolve(srcDir, file), 'utf8');
  const match = source.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) continue;
  const front = localizeMeta(match[1]);
  const body = match[2];
  const chunks = [];
  let rest = body;
  const size = 380;
  while (rest.length > 0) {
    const cut = rest.length > size ? rest.lastIndexOf('\n', size) : rest.length;
    const slice = rest.slice(0, cut > 0 ? cut : size);
    chunks.push(await translateText(slice, 'fr|es'));
    rest = rest.slice(slice.length);
  }
  writeFileSync(resolve(outDir, file), `---\n${front}\n---\n${chunks.join('')}`, 'utf8');
  if ((i + 1) % 3 === 0) process.stderr.write(`  ${i + 1}/${files.length}\n`);
}

process.stdout.write(`Wrote ${files.length} es articles from fr base.\n`);