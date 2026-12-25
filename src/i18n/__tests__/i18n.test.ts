import { describe, expect, it } from 'vitest';
import {
  LOCALE_CONFIGS,
  SUPPORTED_LOCALES,
  getFallbackLocaleChain,
  isNonJapaneseLocale,
  normalizeAppLocale,
  resolveLocaleFromOrigin,
  resolveLocalizedRecordField,
  resolveSubdomainAppLocale,
} from '@/i18n/locales';
import { translate } from '@/i18n';

describe('i18n locales registry', () => {
  it('defines all 8 LTR locales with unique origins and Stripe mappings', () => {
    expect(SUPPORTED_LOCALES).toEqual(['ja', 'en', 'de', 'fr', 'ko', 'zh-Hant', 'it', 'es']);
    const origins = new Set(SUPPORTED_LOCALES.map((loc) => LOCALE_CONFIGS[loc].origin));
    expect(origins.size).toBe(8);
    expect(LOCALE_CONFIGS['zh-Hant'].origin).toBe('https://zh-hant.jazzify.jp');
    expect(LOCALE_CONFIGS['zh-Hant'].stripeLocale).toBe('zh-TW');
    expect(LOCALE_CONFIGS['zh-Hant'].campaignSlug).toBe('zh_hant');
  });

  it('normalizes BCP-47 tags and excludes Simplified Chinese', () => {
    expect(normalizeAppLocale('ja-JP')).toBe('ja');
    expect(normalizeAppLocale('de-AT')).toBe('de');
    expect(normalizeAppLocale('fr_CA')).toBe('fr');
    expect(normalizeAppLocale('ko-KR')).toBe('ko');
    expect(normalizeAppLocale('zh-Hant-TW')).toBe('zh-Hant');
    expect(normalizeAppLocale('zh-TW')).toBe('zh-Hant');
    expect(normalizeAppLocale('zh-HK')).toBe('zh-Hant');
    expect(normalizeAppLocale('zh-MO')).toBe('zh-Hant');
    expect(normalizeAppLocale('it-CH')).toBe('it');
    expect(normalizeAppLocale('es-MX')).toBe('es');

    expect(normalizeAppLocale('zh-Hans')).toBeNull();
    expect(normalizeAppLocale('zh-CN')).toBeNull();
    expect(normalizeAppLocale('zh')).toBeNull();
    expect(normalizeAppLocale('nl-NL')).toBeNull();
  });

  it('resolves locale subdomains and origins', () => {
    expect(resolveSubdomainAppLocale('de.jazzify.jp')).toBe('de');
    expect(resolveSubdomainAppLocale('zh-hant.jazzify.jp')).toBe('zh-Hant');
    expect(resolveSubdomainAppLocale('global.jazzify.jp')).toBe('en');
    expect(resolveSubdomainAppLocale('jazzify.jp')).toBeNull();
    expect(resolveLocaleFromOrigin('https://ko.jazzify.jp/')).toBe('ko');
    expect(resolveLocaleFromOrigin('https://evil.example')).toBeNull();
  });

  it('treats any non-Japanese locale as non-Japanese for billing/currency routing', () => {
    expect(isJapaneseCheck('ja')).toBe(false);
    expect(isJapaneseCheck(null)).toBe(false);
    expect(isJapaneseCheck('en')).toBe(true);
    expect(isJapaneseCheck('de')).toBe(true);
    expect(isJapaneseCheck('zh-Hant')).toBe(true);
    expect(isJapaneseCheck('nl')).toBe(true);
  });

  it('resolves fallback chain and DB i18n record fields', () => {
    expect(getFallbackLocaleChain('ja')).toEqual(['ja']);
    expect(getFallbackLocaleChain('en')).toEqual(['en', 'ja']);
    expect(getFallbackLocaleChain('de')).toEqual(['de', 'en', 'ja']);

    const record = {
      title: 'コード',
      title_en: 'Chords',
      i18n: {
        de: { title: 'Akkorde' },
        ko: { title: '   ' },
      },
    };
    expect(resolveLocalizedRecordField(record, 'title', 'ja')).toBe('コード');
    expect(resolveLocalizedRecordField(record, 'title', 'en')).toBe('Chords');
    expect(resolveLocalizedRecordField(record, 'title', 'de')).toBe('Akkorde');
    expect(resolveLocalizedRecordField(record, 'title', 'ko')).toBe('Chords');
    expect(resolveLocalizedRecordField({ title: 'コード', title_en: null }, 'title', 'fr')).toBe('コード');
  });

  it('translates with interpolation and English fallback for unloaded locales', () => {
    expect(translate('ja', 'common', 'account.languageSave')).toBe('保存');
    expect(translate('en', 'common', 'account.languageSave')).toBe('Save');
    expect(translate('de', 'common', 'account.languageSave')).toBe('Save');
    expect(
      translate('en', 'common', 'account.languageUpdateFailed', { message: 'boom' }),
    ).toBe('Failed to update language: boom');
  });
});

function isJapaneseCheck(value: string | null): boolean {
  return isNonJapaneseLocale(value);
}
