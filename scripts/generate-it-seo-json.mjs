#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const frPath = join(root, 'src/i18n/seo/fr.json');
const outPath = join(root, 'src/i18n/seo/it.json');

const fr = JSON.parse(readFileSync(frPath, 'utf8'));
const translateValue = async (value) => {
  if (typeof value !== 'string') return value;
  if (value.startsWith('https://')) {
    return value.replace('https://fr.jazzify.jp', 'https://it.jazzify.jp').replace('-fr.', '-it.');
  }
  if (value === 'fr') return 'it';
  return translateText(value, 'fr|it');
};

const walk = async (node) => {
  if (Array.isArray(node)) {
    const out = [];
    for (const item of node) {
      out.push(typeof item === 'object' && item !== null ? await walk(item) : await translateValue(item));
    }
    return out;
  }
  if (typeof node === 'object' && node !== null) {
    const out = {};
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === 'object' && value !== null) {
        out[key] = await walk(value);
      } else {
        out[key] = await translateValue(value);
      }
    }
    return out;
  }
  return translateValue(node);
};

const it = await walk(fr);
writeFileSync(outPath, `${JSON.stringify(it, null, 2)}\n`, 'utf8');
process.stdout.write(`Wrote ${outPath}\n`);