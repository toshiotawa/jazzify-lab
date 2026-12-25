#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { translateText } from './i18n-mymemory-translate.mjs';

const path = resolve('src/components/landing/copy/fr.ts');
let source = readFileSync(path, 'utf8');

source = source
  .replace(/\bCOPY_FR\b/g, 'COPY_ES')
  .replace(/\bFR_JAPAN_COACHING\b/g, 'ES_JAPAN_COACHING')
  .replace(/\bFR_OVERSEAS_COACHING\b/g, 'ES_OVERSEAS_COACHING')
  .replace(/\bEARPODS_FR\b/g, 'EARPODS_ES')
  .replace(/\bAMS_22_FR\b/g, 'AMS_22_ES')
  .replace(/https:\/\/www\.apple\.com\/fr\//g, 'https://www.apple.com/es/')
  .replace(/zoomcorp\.com\/fr\/fr\//g, 'zoomcorp.com/en/interfaces-audio/');

const translateString = async (text) => {
  if (!text.trim() || /^https?:\/\//.test(text) || text.includes('Jazzify') && text.length < 20) {
    return text;
  }
  if (!/[àâäéèêëïîôùûüçœæÿ¿¡]|(\b(les|des|une|vous|pour|avec|Communauté|Tarifs)\b)/i.test(text)) {
    return text;
  }
  return translateText(text, 'fr|es');
};

const singleQuoteRe = /'((?:\\.|[^'\\])*)'/g;
let matchIndex = 0;
const matches = [...source.matchAll(singleQuoteRe)];
let result = '';
let last = 0;

for (const match of matches) {
  result += source.slice(last, match.index);
  const raw = match[1].replace(/\\'/g, "'").replace(/\\n/g, '\n');
  process.stderr.write(`  str ${++matchIndex}/${matches.length}\r`);
  const translated = await translateString(raw);
  const escaped = translated.replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n');
  result += `'${escaped}'`;
  last = match.index + match[0].length;
}
result += source.slice(last);

writeFileSync(resolve('src/components/landing/copy/es.ts'), result, 'utf8');
process.stdout.write(`\nWrote src/components/landing/copy/es.ts (${matchIndex} strings).\n`);