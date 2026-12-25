#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { translateText } from './i18n-mymemory-translate.mjs';

const filePath = process.argv[2];
const langpair = process.argv[3] ?? 'fr|zh-TW';
if (!filePath) throw new Error('Usage: node translate-file-literals.mjs <path> [langpair]');

let source = readFileSync(filePath, 'utf8');
const pattern = /'([^'\\]*(?:\\.[^'\\]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`/g;
const segments = [];
let m;
while ((m = pattern.exec(source)) !== null) {
  const raw = m[1] ?? m[2];
  if (!raw || raw.length < 2) continue;
  if (/^[A-Z_0-9]+$/.test(raw)) continue;
  if (raw.includes('${')) continue;
  if (!/[àâäéèêëïîôùûçœÀÉÈÊËÎÔÙÛÇŒ']|(\b(Vous|Les|des|une|pour|avec|dans|est|être)\b)/i.test(raw) && !/[\u4e00-\u9fff]/.test(raw)) {
    if (!/[àâäéèêëïîôùûçœ']/.test(raw) && !/\b(Communauté|Tarifs|Connexion|inscrire|gratuit|jours)\b/i.test(raw)) continue;
  }
  if (!segments.includes(raw)) segments.push(raw);
}

process.stderr.write(`Translating ${segments.length} literals in ${filePath}…\n`);
const map = new Map();
let i = 0;
for (const seg of segments) {
  map.set(seg, await translateText(seg, langpair));
  i += 1;
  if (i % 10 === 0) process.stderr.write(`  ${i}/${segments.length}\n`);
}
for (const [from, to] of map) {
  const safeFrom = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  source = source.replace(new RegExp(`'${safeFrom}'`, 'g'), `'${to.replace(/'/g, "\\'")}'`);
  source = source.replace(new RegExp(`\`${safeFrom}\``, 'g'), `\`${to.replace(/`/g, '\\`')}\``);
}
writeFileSync(filePath, source, 'utf8');
process.stdout.write(`Updated ${filePath}\n`);