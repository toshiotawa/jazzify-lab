#!/usr/bin/env node
/**
 * Append Italian Tier-1 legal/help blocks by translating FR constants (fr|it).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { translateText } from './i18n-mymemory-translate.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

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
    if (s.includes('https://')) {
      map.set(s, s.replace('https://fr.jazzify.jp', 'https://it.jazzify.jp').replace('https://ko.jazzify.jp', 'https://it.jazzify.jp'));
      continue;
    }
    map.set(s, await translateText(s, 'fr|it'));
  }
  let out = block;
  for (const [from, to] of map) {
    const safe = from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    out = out.replace(new RegExp(`'${safe}'`, 'g'), `'${to.replace(/'/g, "\\'")}'`);
  }
  return out;
};

const extractBlock = (source, name) => {
  const re = new RegExp(`const ${name}[^=]*=\\s*([\\s\\S]*?);\\n\\nconst `);
  const m = source.match(re);
  if (!m) throw new Error(`Missing block ${name}`);
  return m[1];
};

const insertAfterBlock = (source, afterConstName, addition, skipIf) => {
  if (skipIf && source.includes(skipIf)) {
    return source;
  }
  const idx = source.indexOf(`const ${afterConstName}`);
  if (idx < 0) throw new Error(`Marker not found: ${afterConstName}`);
  const lineEnd = source.indexOf('\n\nconst ', idx);
  const insertAt = lineEnd > 0 ? lineEnd + 2 : idx;
  return `${source.slice(0, insertAt)}${addition}\n${source.slice(insertAt)}`;
};

const patchTerms = async () => {
  const path = join(root, 'src/components/legal/termsContent.ts');
  let source = readFileSync(path, 'utf8');
  if (source.includes('const LAST_UPDATED_IT')) {
    process.stdout.write('termsContent.ts already has IT blocks.\n');
    return;
  }
  const webTermsIt = await translateTsLiteralBlock(extractBlock(source, 'webTermsFr'));
  const iosTermsIt = await translateTsLiteralBlock(extractBlock(source, 'iosTermsFr'));
  const webHighlightsIt = await translateTsLiteralBlock(extractBlock(source, 'webHighlightsFr'));
  const iosHighlightsIt = await translateTsLiteralBlock(extractBlock(source, 'iosHighlightsFr'));

  const bundle = [
    `const LAST_UPDATED_IT = '5 luglio 2026';`,
    '',
    `const webTermsIt: TermsArticle[] = ${webTermsIt};`,
    '',
    `const iosTermsIt: TermsArticle[] = ${iosTermsIt};`,
    '',
    `const webHighlightsIt: string[] = ${webHighlightsIt};`,
    '',
    `const iosHighlightsIt: string[] = ${iosHighlightsIt};`,
    '',
  ].join('\n');

  source = insertAfterBlock(source, 'LAST_UPDATED_KO', bundle, null);

  const webEntry = `    it: {
      articles: webTermsIt,
      highlights: webHighlightsIt,
      lastUpdated: LAST_UPDATED_IT,
      summaryHeading: 'Termini di servizio (riepilogo)',
      detailLinkLabel: 'Leggi i Termini completi',
    },
`;
  source = source.replace(
    /(web: \{[\s\S]*?ko: \{[\s\S]*?detailLinkLabel: '이용약관 전문 보기',\s*\},\s*)fr:/,
    `$1${webEntry}    fr:`,
  );
  source = source.replace(
    /(ios: \{[\s\S]*?ko: \{[\s\S]*?detailLinkLabel: '이용약관 전문 보기',\s*\},\s*)fr:/,
    `$1${webEntry}    fr:`,
  );
  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated termsContent.ts with IT blocks.\n');
};

const patchPrivacy = async () => {
  const path = join(root, 'src/components/legal/privacyContent.ts');
  let source = readFileSync(path, 'utf8');
  if (source.includes('const webPrivacyIt')) {
    process.stdout.write('privacyContent.ts already has IT blocks.\n');
    return;
  }
  const webPrivacyIt = await translateTsLiteralBlock(extractBlock(source, 'webPrivacyFr'));
  const iosPrivacyIt = await translateTsLiteralBlock(extractBlock(source, 'iosPrivacyFr'));
  const bundle = [
    `const webPrivacyIt: PrivacyPageCopy = ${webPrivacyIt};`,
    '',
    `const iosPrivacyIt: PrivacyPageCopy = ${iosPrivacyIt};`,
    '',
  ].join('\n');
  source = insertAfterBlock(source, 'webPrivacyKo', bundle, null);
  source = source.replace(
    'web: { ja: webPrivacyJa, en: webPrivacyEn, de: webPrivacyDe, fr: webPrivacyFr, ko: webPrivacyKo },',
    'web: { ja: webPrivacyJa, en: webPrivacyEn, de: webPrivacyDe, fr: webPrivacyFr, ko: webPrivacyKo, it: webPrivacyIt },',
  );
  source = source.replace(
    'ios: { ja: iosPrivacyJa, en: iosPrivacyEn, de: iosPrivacyDe, fr: iosPrivacyFr, ko: iosPrivacyKo },',
    'ios: { ja: iosPrivacyJa, en: iosPrivacyEn, de: iosPrivacyDe, fr: iosPrivacyFr, ko: iosPrivacyKo, it: iosPrivacyIt },',
  );
  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated privacyContent.ts with IT blocks.\n');
};

const patchTokushoho = async () => {
  const path = join(root, 'src/components/legal/tokushohoContent.ts');
  let source = readFileSync(path, 'utf8');
  if (source.includes('const WEB_TOKUSHOHO_IT')) {
    process.stdout.write('tokushohoContent.ts already has IT blocks.\n');
    return;
  }
  const webIt = await translateTsLiteralBlock(extractBlock(source, 'WEB_TOKUSHOHO_FR'));
  const iosIt = await translateTsLiteralBlock(extractBlock(source, 'IOS_TOKUSHOHO_FR'));
  const bundle = [
    `const WEB_TOKUSHOHO_IT: TokushohoPageCopy = ${webIt};`,
    '',
    `const IOS_TOKUSHOHO_IT: TokushohoPageCopy = ${iosIt};`,
    '',
  ].join('\n');
  source = insertAfterBlock(source, 'WEB_TOKUSHOHO_KO', bundle, null);
  source = source.replace(
    'web: { ja: WEB_TOKUSHOHO_JA, en: WEB_TOKUSHOHO_EN, de: WEB_TOKUSHOHO_DE, fr: WEB_TOKUSHOHO_FR, ko: WEB_TOKUSHOHO_KO },',
    'web: { ja: WEB_TOKUSHOHO_JA, en: WEB_TOKUSHOHO_EN, de: WEB_TOKUSHOHO_DE, fr: WEB_TOKUSHOHO_FR, ko: WEB_TOKUSHOHO_KO, it: WEB_TOKUSHOHO_IT },',
  );
  source = source.replace(
    'ios: { ja: IOS_TOKUSHOHO_JA, en: IOS_TOKUSHOHO_EN, de: IOS_TOKUSHOHO_DE, fr: IOS_TOKUSHOHO_FR, ko: IOS_TOKUSHOHO_KO },',
    'ios: { ja: IOS_TOKUSHOHO_JA, en: IOS_TOKUSHOHO_EN, de: IOS_TOKUSHOHO_DE, fr: IOS_TOKUSHOHO_FR, ko: IOS_TOKUSHOHO_KO, it: IOS_TOKUSHOHO_IT },',
  );
  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated tokushohoContent.ts with IT blocks.\n');
};

const patchHelp = async () => {
  const path = join(root, 'src/components/help/helpContent.ts');
  let source = readFileSync(path, 'utf8');
  if (source.includes('const HELP_IOS_MIDI_IT')) {
    process.stdout.write('helpContent.ts already has IT blocks.\n');
    return;
  }
  const iosMidiIt = await translateTsLiteralBlock(extractBlock(source, 'HELP_IOS_MIDI_FR'));
  const midiChoiceIt = await translateTsLiteralBlock(extractBlock(source, 'HELP_MIDI_KEYBOARD_CHOICE_FR'));
  const bundle = [
    `const HELP_IOS_MIDI_IT: HelpIosMidiCopy = ${iosMidiIt};`,
    '',
    `const HELP_MIDI_KEYBOARD_CHOICE_IT: HelpMidiKeyboardChoiceCopy = ${midiChoiceIt};`,
    '',
  ].join('\n');
  source = insertAfterBlock(source, 'HELP_IOS_MIDI_KO', bundle, null);
  source = source.replace(
    "  ko: 'https://www.amazon.com/s',",
    "  ko: 'https://www.amazon.com/s',\n  it: 'https://www.amazon.it/s',",
  );
  source = source.replace(
    '  ko: HELP_IOS_MIDI_KO,',
    '  ko: HELP_IOS_MIDI_KO,\n  it: HELP_IOS_MIDI_IT,',
  );
  source = source.replace(
    '  ko: HELP_MIDI_KEYBOARD_CHOICE_KO,',
    '  ko: HELP_MIDI_KEYBOARD_CHOICE_KO,\n  it: HELP_MIDI_KEYBOARD_CHOICE_IT,',
  );
  writeFileSync(path, source, 'utf8');
  process.stdout.write('Updated helpContent.ts with IT blocks.\n');
};

await patchTerms();
await patchPrivacy();
await patchTokushoho();
await patchHelp();