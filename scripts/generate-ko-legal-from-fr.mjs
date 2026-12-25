#!/usr/bin/env node
/**
 * Append Korean legal blocks (terms) to termsContent.ts by translating FR constants (fr|ko).
 * Run once before manual review. Patches termsContent.ts in place.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const path = join(root, 'src/components/legal/termsContent.ts');
let source = readFileSync(path, 'utf8');

const extractBlock = (name) => {
  const re = new RegExp(`const ${name}[^=]*=\\s*([\\s\\S]*?);\\n\\nconst `);
  const m = source.match(re);
  if (!m) throw new Error(`Missing block ${name}`);
  return m[1];
};

const translateTsLiteralBlock = async (block) => {
  const strings = [];
  const pattern = /'([^'\\]*(?:\\.[^'\\]*)*)'|`([^`\\]*(?:\\.[^`\\]*)*)`/g;
  let match;
  while ((match = pattern.exec(block)) !== null) {
    const raw = match[1] ?? match[2];
    if (!raw || raw.length < 2) continue;
    if (!strings.includes(raw)) strings.push(raw);
  }
  const map = new Map();
  for (const s of strings) {
    if (/^toshiotawa@me\.com$/.test(s) || s.includes('KindWords')) {
      map.set(s, s);
      continue;
    }
    map.set(s, await translateText(s, 'fr|ko'));
  }
  let out = block;
  for (const [from, to] of map) {
    const safe = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`'${safe}'`, 'g'), `'${to.replace(/'/g, "\\'")}'`);
  }
  return out
    .replace(/LAST_UPDATED_FR/g, 'LAST_UPDATED_KO')
    .replace(/webTermsFr/g, 'webTermsKo')
    .replace(/iosTermsFr/g, 'iosTermsKo')
    .replace(/webHighlightsFr/g, 'webHighlightsKo')
    .replace(/iosHighlightsFr/g, 'iosHighlightsKo')
    .replace(/5 juillet 2026/g, '2026년 7월 5일');
};

const insertAfter = (marker, addition) => {
  if (source.includes(marker.replace('Fr', 'Ko').split(':')[0])) {
    process.stderr.write('KO blocks already present, skipping insert.\n');
    return;
  }
  const idx = source.indexOf(marker);
  if (idx < 0) throw new Error(`Marker not found: ${marker}`);
  const lineEnd = source.indexOf('\n\nconst ', idx);
  const insertAt = lineEnd > 0 ? lineEnd + 2 : idx;
  source = `${source.slice(0, insertAt)}${addition}\n${source.slice(insertAt)}`;
};

const main = async () => {
  if (source.includes('const LAST_UPDATED_KO')) {
    process.stdout.write('termsContent.ts already has KO blocks.\n');
    return;
  }
  process.stderr.write('Translating terms FR blocks to KO…\n');
  const webTermsKo = await translateTsLiteralBlock(extractBlock('webTermsFr'));
  const iosTermsKo = await translateTsLiteralBlock(extractBlock('iosTermsFr'));
  const webHighlightsKo = await translateTsLiteralBlock(extractBlock('webHighlightsFr'));
  const iosHighlightsKo = await translateTsLiteralBlock(extractBlock('iosHighlightsFr'));

  const bundle = [
    `const LAST_UPDATED_KO = '2026년 7월 5일';`,
    '',
    `const webTermsKo: TermsArticle[] = ${webTermsKo};`,
    '',
    `const iosTermsKo: TermsArticle[] = ${iosTermsKo};`,
    '',
    `const webHighlightsKo: string[] = ${webHighlightsKo};`,
    '',
    `const iosHighlightsKo: string[] = ${iosHighlightsKo};`,
    '',
  ].join('\n');

  insertAfter('const LAST_UPDATED_FR', bundle);

  source = source.replace(
    /(de: \{\s*articles: webTermsDe,[\s\S]*?detailLinkLabel: 'Vollständige Nutzungsbedingungen lesen',\s*\},\s*)fr:/,
    `$1ko: {
      articles: webTermsKo,
      highlights: webHighlightsKo,
      lastUpdated: LAST_UPDATED_KO,
      summaryHeading: '이용약관 (요약)',
      detailLinkLabel: '이용약관 전문 보기',
    },
    fr:`,
  );
  source = source.replace(
    /(de: \{\s*articles: iosTermsDe,[\s\S]*?detailLinkLabel: 'Vollständige Nutzungsbedingungen lesen',\s*\},\s*)fr:/,
    `$1ko: {
      articles: iosTermsKo,
      highlights: iosHighlightsKo,
      lastUpdated: LAST_UPDATED_KO,
      summaryHeading: '이용약관 (요약)',
      detailLinkLabel: '이용약관 전문 보기',
    },
    fr:`,
  );

  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated termsContent.ts with KO blocks.\n');
};

main();