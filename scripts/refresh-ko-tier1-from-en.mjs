#!/usr/bin/env node
/**
 * Replace Korean Tier-1 legal blocks (terms + privacy) by translating EN constants (en|ko).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const langpair = 'en|ko';

const KO_TERMS_NOTICE =
  '참고: 이 한국어 버전은 이해를 돕기 위한 안내입니다. 해석상 차이가 있거나 문구가 불명확한 경우 일본어 또는 영어 원본이 법적으로 우선합니다.';

const extractBlock = (source, name) => {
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
    if (/^toshiotawa@me\.com$/.test(s) || s.includes('KindWords') || s.includes('@me.com')) {
      map.set(s, s);
      continue;
    }
    if (/^https:\/\//.test(s)) {
      map.set(s, s.replace('https://en.jazzify.jp', 'https://ko.jazzify.jp'));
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

const patchTerms = async () => {
  const path = join(root, 'src/components/legal/termsContent.ts');
  let source = readFileSync(path, 'utf8');
  process.stderr.write('Translating terms EN → KO…\n');
  const webTermsEnBlock = extractBlock(source, 'webTermsEn');
  const webTermsKoBody = await translateTsLiteralBlock(webTermsEnBlock);
  const webTermsKo = `[
  {
    id: 'notice',
    title: '원본 버전에 대한 안내',
    paragraphs: [
      '${KO_TERMS_NOTICE.replace(/'/g, "\\'")}',
    ],
  },
  ${webTermsKoBody.replace(/^\[/, '').replace(/\]$/, '')}]`;
  const iosTermsKo = await translateTsLiteralBlock(extractBlock(source, 'iosTermsEn'));
  const webHighlightsKo = await translateTsLiteralBlock(extractBlock(source, 'webHighlightsEn'));
  const iosHighlightsKo = await translateTsLiteralBlock(extractBlock(source, 'iosHighlightsEn'));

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

  const re = /const LAST_UPDATED_KO =[\s\S]*?const iosHighlightsKo: string\[\] = \[[\s\S]*?\];\n\n/;
  if (!re.test(source)) throw new Error('KO terms region not found');
  source = source.replace(re, bundle);
  const noticeKo = `paragraphs: [
      '${KO_TERMS_NOTICE.replace(/'/g, "\\'")}',
    ],`;
  source = source.replace(
    /(const webTermsKo: TermsArticle\[\] = \[\s*\{\s*id: 'notice',[\s\S]*?)paragraphs: \[[^\]]*\],/,
    `$1${noticeKo}`,
  );
  source = source.replace(
    /(const iosTermsKo: TermsArticle\[\] = \[\s*\{\s*id: 'notice',[\s\S]*?)paragraphs: \[[^\]]*\],/,
    `$1${noticeKo}`,
  );
  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated termsContent.ts (KO)\n');
};

const patchPrivacy = async () => {
  const path = join(root, 'src/components/legal/privacyContent.ts');
  let source = readFileSync(path, 'utf8');
  process.stderr.write('Translating privacy EN → KO…\n');
  const webBody = await translateTsLiteralBlock(extractBlock(source, 'webPrivacyEn'));
  const iosBody = await translateTsLiteralBlock(extractBlock(source, 'iosPrivacyEn'));

  const webBundle = [
    `const LAST_UPDATED_KO_PRIVACY = '2026년 7월 5일';`,
    '',
    `const webPrivacyKo: PrivacyPageCopy = ${webBody};`,
    '',
  ].join('\n');

  const iosBundle = `const iosPrivacyKo: PrivacyPageCopy = ${iosBody};\n\n`;

  const reWeb = /const LAST_UPDATED_KO_PRIVACY =[\s\S]*?const webPrivacyKo: PrivacyPageCopy = [\s\S]*?};\n\n/;
  if (!reWeb.test(source)) throw new Error('webPrivacyKo region not found');
  source = source.replace(reWeb, webBundle);

  const reIos = /const iosPrivacyKo: PrivacyPageCopy = [\s\S]*?};\n\n/;
  if (!reIos.test(source)) throw new Error('iosPrivacyKo region not found');
  source = source.replace(reIos, iosBundle);

  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated privacyContent.ts (KO)\n');
};

const main = async () => {
  await patchTerms();
  await patchPrivacy();
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});