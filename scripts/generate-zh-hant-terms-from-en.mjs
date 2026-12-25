#!/usr/bin/env node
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
    map.set(s, await translateText(s, 'en|zh-TW'));
  }
  let out = block;
  for (const [from, to] of map) {
    const safe = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`'${safe}'`, 'g'), `'${to.replace(/'/g, "\\'")}'`);
  }
  return out
    .replace(/LAST_UPDATED_EN/g, 'LAST_UPDATED_ZH_HANT')
    .replace(/webTermsEn/g, 'webTermsZhHant')
    .replace(/iosTermsEn/g, 'iosTermsZhHant')
    .replace(/webHighlightsEn/g, 'webHighlightsZhHant')
    .replace(/iosHighlightsEn/g, 'iosHighlightsZhHant')
    .replace(/July 5, 2026/g, '2026年7月5日');
};

const main = async () => {
  if (source.includes('const LAST_UPDATED_ZH_HANT')) {
    process.stdout.write('termsContent.ts already has zh-Hant blocks.\n');
    return;
  }
  const webTermsZhHant = await translateTsLiteralBlock(extractBlock('webTermsEn'));
  const iosTermsZhHant = await translateTsLiteralBlock(extractBlock('iosTermsEn'));
  const webHighlightsZhHant = await translateTsLiteralBlock(extractBlock('webHighlightsEn'));
  const iosHighlightsZhHant = await translateTsLiteralBlock(extractBlock('iosHighlightsEn'));

  const bundle = [
    `const LAST_UPDATED_ZH_HANT = '2026年7月5日';`,
    '',
    `const webTermsZhHant: TermsArticle[] = ${webTermsZhHant};`,
    '',
    `const iosTermsZhHant: TermsArticle[] = ${iosTermsZhHant};`,
    '',
    `const webHighlightsZhHant: string[] = ${webHighlightsZhHant};`,
    '',
    `const iosHighlightsZhHant: string[] = ${iosHighlightsZhHant};`,
    '',
  ].join('\n');

  const idx = source.indexOf('const LAST_UPDATED_KO');
  if (idx < 0) throw new Error('LAST_UPDATED_KO marker missing');
  source = `${source.slice(0, idx)}${bundle}${source.slice(idx)}`;

  source = source.replace(
    /(ko: \{\s*articles: webTermsKo,[\s\S]*?detailLinkLabel: '이용약관 전문 보기',\s*\},\s*)(fr:)/,
    `$1'zh-Hant': {
      articles: webTermsZhHant,
      highlights: webHighlightsZhHant,
      lastUpdated: LAST_UPDATED_ZH_HANT,
      summaryHeading: '服務條款（摘要）',
      detailLinkLabel: '閱讀完整服務條款',
    },
    $2`,
  );
  source = source.replace(
    /(ko: \{\s*articles: iosTermsKo,[\s\S]*?detailLinkLabel: '이용약관 전문 보기',\s*\},\s*)(fr:)/,
    `$1'zh-Hant': {
      articles: iosTermsZhHant,
      highlights: iosHighlightsZhHant,
      lastUpdated: LAST_UPDATED_ZH_HANT,
      summaryHeading: '服務條款（摘要）',
      detailLinkLabel: '閱讀完整服務條款',
    },
    $2`,
  );

  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated termsContent.ts with zh-Hant blocks.\n');
};

main();