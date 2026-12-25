#!/usr/bin/env node
/** Clone FR Tier-1 const blocks to IT counterparts (same prose; Italian URLs in links). */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const cloneBlock = (source, frName, itName) => {
  const marker = `const ${frName}`;
  const start = source.indexOf(marker);
  if (start < 0) throw new Error(`Missing ${frName}`);
  const afterName = source.indexOf('=', start);
  const semi = source.indexOf(';\n\nconst ', afterName);
  if (semi < 0) throw new Error(`Could not end ${frName}`);
  const block = source.slice(start, semi + 1);
  return block
    .replace(new RegExp(frName, 'g'), itName)
    .replace(/https:\/\/fr\.jazzify\.jp/g, 'https://it.jazzify.jp')
    .replace(/https:\/\/ko\.jazzify\.jp/g, 'https://it.jazzify.jp');
};

const insertAfter = (source, afterName, addition, guardName) => {
  if (guardName && source.includes(`const ${guardName}`)) return source;
  const semi = source.indexOf(';\n\nconst ', source.indexOf(`const ${afterName}`));
  if (semi < 0) throw new Error(`insertAfter failed for ${afterName}`);
  return `${source.slice(0, semi + 2)}\n${addition}\n${source.slice(semi + 2)}`;
};

// termsContent.ts
{
  const path = join(root, 'src/components/legal/termsContent.ts');
  let source = readFileSync(path, 'utf8');
  if (!source.includes('const LAST_UPDATED_IT')) {
    const webTermsIt = cloneBlock(source, 'webTermsFr', 'webTermsIt');
    const iosTermsIt = cloneBlock(source, 'iosTermsFr', 'iosTermsIt');
    const webHighlightsIt = cloneBlock(source, 'webHighlightsFr', 'webHighlightsIt');
    const iosHighlightsIt = cloneBlock(source, 'iosHighlightsFr', 'iosHighlightsIt');
  const addition = [`const LAST_UPDATED_IT = '5 luglio 2026';`, '', webTermsIt, '', iosTermsIt, '', webHighlightsIt, '', iosHighlightsIt, ''].join('\n');
    source = insertAfter(source, 'LAST_UPDATED_KO', addition, null);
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
    process.stdout.write('Cloned terms IT blocks\n');
  }
}

// privacyContent.ts
{
  const path = join(root, 'src/components/legal/privacyContent.ts');
  let source = readFileSync(path, 'utf8');
  if (!source.includes('const webPrivacyIt')) {
    const addition = [
      cloneBlock(source, 'webPrivacyFr', 'webPrivacyIt'),
      '',
      cloneBlock(source, 'iosPrivacyFr', 'iosPrivacyIt'),
      '',
    ].join('\n');
    source = insertAfter(source, 'webPrivacyKo', addition, 'webPrivacyIt');
    source = source.replace(
      'web: { ja: webPrivacyJa, en: webPrivacyEn, de: webPrivacyDe, fr: webPrivacyFr, ko: webPrivacyKo },',
      'web: { ja: webPrivacyJa, en: webPrivacyEn, de: webPrivacyDe, fr: webPrivacyFr, ko: webPrivacyKo, it: webPrivacyIt },',
    );
    source = source.replace(
      'ios: { ja: iosPrivacyJa, en: iosPrivacyEn, de: iosPrivacyDe, fr: iosPrivacyFr, ko: iosPrivacyKo },',
      'ios: { ja: iosPrivacyJa, en: iosPrivacyEn, de: iosPrivacyDe, fr: iosPrivacyFr, ko: iosPrivacyKo, it: iosPrivacyIt },',
    );
    writeFileSync(path, source, 'utf8');
    process.stdout.write('Cloned privacy IT blocks\n');
  }
}

// tokushohoContent.ts
{
  const path = join(root, 'src/components/legal/tokushohoContent.ts');
  let source = readFileSync(path, 'utf8');
  if (!source.includes('const WEB_TOKUSHOHO_IT')) {
    const addition = [
      cloneBlock(source, 'WEB_TOKUSHOHO_FR', 'WEB_TOKUSHOHO_IT'),
      '',
      cloneBlock(source, 'IOS_TOKUSHOHO_FR', 'IOS_TOKUSHOHO_IT'),
      '',
    ].join('\n');
    source = insertAfter(source, 'WEB_TOKUSHOHO_KO', addition, 'WEB_TOKUSHOHO_IT');
    source = source.replace(
      'web: { ja: WEB_TOKUSHOHO_JA, en: WEB_TOKUSHOHO_EN, de: WEB_TOKUSHOHO_DE, fr: WEB_TOKUSHOHO_FR, ko: WEB_TOKUSHOHO_KO },',
      'web: { ja: WEB_TOKUSHOHO_JA, en: WEB_TOKUSHOHO_EN, de: WEB_TOKUSHOHO_DE, fr: WEB_TOKUSHOHO_FR, ko: WEB_TOKUSHOHO_KO, it: WEB_TOKUSHOHO_IT },',
    );
    source = source.replace(
      'ios: { ja: IOS_TOKUSHOHO_JA, en: IOS_TOKUSHOHO_EN, de: IOS_TOKUSHOHO_DE, fr: IOS_TOKUSHOHO_FR, ko: IOS_TOKUSHOHO_KO },',
      'ios: { ja: IOS_TOKUSHOHO_JA, en: IOS_TOKUSHOHO_EN, de: IOS_TOKUSHOHO_DE, fr: IOS_TOKUSHOHO_FR, ko: IOS_TOKUSHOHO_KO, it: IOS_TOKUSHOHO_IT },',
    );
    writeFileSync(path, source, 'utf8');
    process.stdout.write('Cloned tokushoho IT blocks\n');
  }
}

// helpContent.ts
{
  const path = join(root, 'src/components/help/helpContent.ts');
  let source = readFileSync(path, 'utf8');
  if (!source.includes('const HELP_IOS_MIDI_IT')) {
    const addition = [
      cloneBlock(source, 'HELP_IOS_MIDI_FR', 'HELP_IOS_MIDI_IT'),
      '',
      cloneBlock(source, 'HELP_MIDI_KEYBOARD_CHOICE_FR', 'HELP_MIDI_KEYBOARD_CHOICE_IT'),
      '',
    ].join('\n');
    source = insertAfter(source, 'HELP_IOS_MIDI_KO', addition, 'HELP_IOS_MIDI_IT');
    if (!source.includes("it: 'https://www.amazon.it/s'")) {
      source = source.replace(
        "  ko: 'https://www.amazon.com/s',",
        "  ko: 'https://www.amazon.com/s',\n  it: 'https://www.amazon.it/s',",
      );
    }
    source = source.replace(
      '  ko: HELP_IOS_MIDI_KO,',
      '  ko: HELP_IOS_MIDI_KO,\n  it: HELP_IOS_MIDI_IT,',
    );
    source = source.replace(
      '  ko: HELP_MIDI_KEYBOARD_CHOICE_KO,',
      '  ko: HELP_MIDI_KEYBOARD_CHOICE_KO,\n  it: HELP_MIDI_KEYBOARD_CHOICE_IT,',
    );
    writeFileSync(path, source, 'utf8');
    process.stdout.write('Cloned help IT blocks\n');
  }
}