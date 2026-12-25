#!/usr/bin/env node
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const frDir = join(root, 'src/i18n/catalogs/fr');
const outDir = join(root, 'src/i18n/catalogs/it');
mkdirSync(outDir, { recursive: true });

for (const file of readdirSync(frDir).filter((n) => n.endsWith('.json'))) {
  const frJson = JSON.parse(readFileSync(join(frDir, file), 'utf8'));
  const itJson = {};
  for (const [key, value] of Object.entries(frJson)) {
    itJson[key] = typeof value === 'string' ? await translateText(value, 'fr|it') : value;
  }
  writeFileSync(join(outDir, file), `${JSON.stringify(itJson, null, 2)}\n`, 'utf8');
}
process.stdout.write(`Wrote catalogs in ${outDir}\n`);