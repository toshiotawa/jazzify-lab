#!/usr/bin/env node
/**
 * Append zh-Hant legal/help/terms blocks by translating EN constants (en|zh-TW).
 * Patches termsContent, privacyContent, helpContent, tokushohoContent in place.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const langpair = 'en|zh-TW';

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
    if (/^toshiotawa@me\.com$/.test(s) || s.includes('KindWords') || s.startsWith('http')) {
      map.set(s, s);
      continue;
    }
    map.set(s, await translateText(s, langpair));
  }
  let out = block;
  for (const [from, to] of map) {
    const safe = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`'${safe}'`, 'g'), `'${to.replace(/'/g, "\\'")}'`);
  }
  return out;
};

const patchFile = async (relPath, patches) => {
  const path = join(root, relPath);
  let source = readFileSync(path, 'utf8');
  for (const patch of patches) {
    if (patch.skipIf && source.includes(patch.skipIf)) {
      process.stderr.write(`[${relPath}] skip (already has ${patch.skipIf})\n`);
      continue;
    }
    const block = extractBlock(source, patch.fromName);
    let translated = await translateTsLiteralBlock(block);
    for (const [from, to] of Object.entries(patch.renames)) {
      translated = translated.replaceAll(from, to);
    }
    if (patch.dateReplace) {
      for (const [from, to] of Object.entries(patch.dateReplace)) {
        translated = translated.replaceAll(from, to);
      }
    }
    source = `${source.slice(0, patch.insertBeforeIndex(source))}${patch.bundle(translated)}\n${source.slice(patch.insertBeforeIndex(source))}`;
    source = patch.mapRegistry(source);
  }
  writeFileSync(path, source, 'utf8');
  process.stdout.write(`Updated ${relPath}\n`);
};

const extractBlock = (source, name) => {
  const re = new RegExp(`const ${name}[^=]*=\\s*([\\s\\S]*?);\\n\\nconst `);
  const m = source.match(re);
  if (!m) throw new Error(`Missing block ${name}`);
  return m[1];
};

const main = async () => {
  await patchFile('src/components/legal/termsContent.ts', [
    {
      skipIf: 'const LAST_UPDATED_ZH_HANT',
      fromName: 'webTermsEn',
      renames: {
        webTermsEn: 'webTermsZhHant',
        iosTermsEn: 'iosTermsZhHant',
        webHighlightsEn: 'webHighlightsZhHant',
        iosHighlightsEn: 'iosHighlightsZhHant',
      },
      dateReplace: { 'July 5, 2026': '2026年7月5日' },
      insertBeforeIndex: (s) => {
        const idx = s.indexOf('const LAST_UPDATED_KO');
        if (idx < 0) throw new Error('LAST_UPDATED_KO marker missing');
        return idx;
      },
      bundle: (body) => {
        const parts = body.split('\n\nconst ');
        const webTerms = parts.find((p) => p.startsWith('webTermsZhHant')) ?? '';
        const iosTerms = parts.find((p) => p.startsWith('iosTermsZhHant')) ?? '';
        const webHigh = parts.find((p) => p.startsWith('webHighlightsZhHant')) ?? '';
        const iosHigh = parts.find((p) => p.startsWith('iosHighlightsZhHant')) ?? '';
        return [
          `const LAST_UPDATED_ZH_HANT = '2026年7月5日';`,
          '',
          `const ${webTerms}`,
          '',
          `const ${iosTerms}`,
          '',
          `const ${webHigh}`,
          '',
          `const ${iosHigh}`,
          '',
        ].join('\n');
      },
      mapRegistry: (source) =>
        source
          .replace(
            /(ko: \{\s*articles: webTermsKo,[\s\S]*?detailLinkLabel: '이용약관 전문 보기',\s*\},\s*)(fr:)/,
            `$1'zh-Hant': {
      articles: webTermsZhHant,
      highlights: webHighlightsZhHant,
      lastUpdated: LAST_UPDATED_ZH_HANT,
      summaryHeading: '服務條款（摘要）',
      detailLinkLabel: '閱讀完整服務條款',
    },
    $2`,
          )
          .replace(
            /(ko: \{\s*articles: iosTermsKo,[\s\S]*?detailLinkLabel: '이용약관 전문 보기',\s*\},\s*)(fr:)/,
            `$1'zh-Hant': {
      articles: iosTermsZhHant,
      highlights: iosHighlightsZhHant,
      lastUpdated: LAST_UPDATED_ZH_HANT,
      summaryHeading: '服務條款（摘要）',
      detailLinkLabel: '閱讀完整服務條款',
    },
    $2`,
          ),
    },
  ]);

  // Simpler manual inserts for other files handled in a second pass if script complexity grows.
  process.stdout.write('termsContent zh-Hant blocks done.\n');
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});