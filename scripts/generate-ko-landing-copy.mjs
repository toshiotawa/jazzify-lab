#!/usr/bin/env node
/**
 * Generate src/components/landing/copy/ko.ts from copy/fr.ts via fr|ko translation (string literals only).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const frPath = join(root, 'src/components/landing/copy/fr.ts');
const outPath = join(root, 'src/components/landing/copy/ko.ts');

const source = readFileSync(frPath, 'utf8');
let out = source
  .replace(/COPY_FR/g, 'COPY_KO')
  .replace(/FR_OVERSEAS_COACHING/g, 'KO_OVERSEAS_COACHING')
  .replace(/FR_JAPAN_COACHING/g, 'KO_JAPAN_COACHING')
  .replace(/EARPODS_FR/g, 'EARPODS_KO')
  .replace(/AMS_22_FR/g, 'AMS_22_KO')
  .replace(/amazon\.fr/g, 'amazon.com')
  .replace(/\/fr\/fr\//g, '/en/');

const stringPattern = /'([^'\\]*(?:\\.[^'\\]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`/g;
const segments = [];
const replacements = new Map();

let m;
while ((m = stringPattern.exec(out)) !== null) {
  const raw = m[1] ?? m[2];
  if (!raw || raw.length < 2) continue;
  if (/^[A-Z_0-9]+$/.test(raw)) continue;
  if (raw.includes('${')) continue;
  if (!segments.includes(raw)) segments.push(raw);
}

process.stderr.write(`Translating ${segments.length} unique string literals…\n`);
let done = 0;
for (const seg of segments) {
  const translated = await translateText(seg, 'fr|ko');
  replacements.set(seg, translated);
  done += 1;
  if (done % 25 === 0) process.stderr.write(`  ${done}/${segments.length}\n`);
}

for (const [from, to] of replacements) {
  const safeFrom = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  out = out.replace(new RegExp(`'${safeFrom}'`, 'g'), `'${to.replace(/'/g, "\\'")}'`);
  out = out.replace(new RegExp(`\`${safeFrom}\``, 'g'), `\`${to.replace(/`/g, '\\`')}\``);
}

writeFileSync(outPath, out, 'utf8');
process.stdout.write(`Wrote ${outPath}\n`);