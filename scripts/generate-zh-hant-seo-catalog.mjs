#!/usr/bin/env node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const langpair = 'en|zh-TW';

const translateJsonValues = async (obj) => {
  if (typeof obj === 'string' && obj.trim()) {
    return translateText(obj, langpair);
  }
  if (Array.isArray(obj)) {
  const out = [];
    for (const item of obj) {
      out.push(await translateJsonValues(item));
    }
    return out;
  }
  if (obj && typeof obj === 'object') {
    const out = {};
    for (const [key, value] of Object.entries(obj)) {
      if (key === 'locale' || key === 'ogImage') {
        out[key] = key === 'locale' ? 'zh-Hant' : 'https://zh-hant.jazzify.jp/og/jazzify-controller-zh-hant.jpg';
        continue;
      }
      out[key] = await translateJsonValues(value);
    }
    return out;
  }
  return obj;
};

const seoEn = JSON.parse(readFileSync(join(root, 'src/i18n/seo/ko.json'), 'utf8'));
seoEn.locale = 'zh-Hant';
seoEn.ogImage = 'https://zh-hant.jazzify.jp/og/jazzify-controller-zh-hant.jpg';
process.stderr.write('Translating seo/ko.json → seo/zh-Hant.json (en|zh-TW fields)…\n');
const seoOut = await translateJsonValues(seoEn);
writeFileSync(join(root, 'src/i18n/seo/zh-Hant.json'), `${JSON.stringify(seoOut, null, 2)}\n`, 'utf8');

const catalogDir = join(root, 'src/i18n/catalogs/zh-Hant');
mkdirSync(catalogDir, { recursive: true });
for (const file of ['common.json', 'billing.json']) {
  const raw = JSON.parse(readFileSync(join(root, 'src/i18n/catalogs/ko', file), 'utf8'));
  const next = {};
  for (const [key, value] of Object.entries(raw)) {
    next[key] = typeof value === 'string' ? await translateText(value, 'ko|zh-TW') : value;
  }
  writeFileSync(join(catalogDir, file), `${JSON.stringify(next, null, 2)}\n`, 'utf8');
}
process.stdout.write('Wrote src/i18n/seo/zh-Hant.json and src/i18n/catalogs/zh-Hant/*.json\n');