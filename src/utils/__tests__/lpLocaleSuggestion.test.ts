import { describe, expect, it } from 'vitest';
import suggestionCopy from '@/i18n/lpLocaleSuggestionCopy.json';
import { LOCALE_CONFIGS, PUBLISHED_LOCALES } from '@/i18n/locales';
import {
  resolveLpLocaleSuggestion,
  resolveSuggestedLpLocaleKey,
  type LpLocaleSuggestionContext,
} from '@/utils/lpLocaleSuggestion';
import { PATH_LOCALES, SITE_ORIGIN } from '../../../seo-locales/registry.mjs';

const baseCtx = (overrides: Partial<LpLocaleSuggestionContext> = {}): LpLocaleSuggestionContext => ({
  currentLocaleKey: 'ja',
  navigatorLanguages: ['ko-KR'],
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  dismissed: false,
  manualLocaleCookie: false,
  explicitUrlLocale: null,
  ...overrides,
});

describe('lpLocaleSuggestion', () => {
  it('covers all 8 subdomain locales and all 31 path-based SEO locales in copy SSOT', () => {
    expect(PUBLISHED_LOCALES.length).toBe(8);
    expect(PATH_LOCALES.length).toBe(31);
    expect(Object.keys(suggestionCopy).length).toBe(39);

    for (const locale of PUBLISHED_LOCALES) {
      const entry = suggestionCopy[locale];
      expect(entry).toBeDefined();
      expect(entry.kind).toBe('subdomain');
      expect(entry.url).toBe(`${LOCALE_CONFIGS[locale].origin}/`);
      expect(entry.message.trim().length).toBeGreaterThan(0);
      expect(entry.dismissLabel.trim().length).toBeGreaterThan(0);
    }

    for (const loc of PATH_LOCALES) {
      const entry = suggestionCopy[loc.code as keyof typeof suggestionCopy];
      expect(entry).toBeDefined();
      expect(entry.kind).toBe('path');
      expect(entry.url).toBe(`${SITE_ORIGIN}/${loc.pathSlug}/`);
      expect(entry.dir).toBe(loc.dir);
      expect(entry.message.trim().length).toBeGreaterThan(0);
      expect(entry.dismissLabel.trim().length).toBeGreaterThan(0);
    }
  });

  it('matches 8 core subdomains first', () => {
    expect(resolveSuggestedLpLocaleKey(['ja-JP'])).toBe('ja');
    expect(resolveSuggestedLpLocaleKey(['en-GB'])).toBe('en');
    expect(resolveSuggestedLpLocaleKey(['de-AT'])).toBe('de');
    expect(resolveSuggestedLpLocaleKey(['fr-CA'])).toBe('fr');
    expect(resolveSuggestedLpLocaleKey(['ko-KR'])).toBe('ko');
    expect(resolveSuggestedLpLocaleKey(['zh-TW'])).toBe('zh-Hant');
    expect(resolveSuggestedLpLocaleKey(['zh-HK'])).toBe('zh-Hant');
    expect(resolveSuggestedLpLocaleKey(['zh-Hant'])).toBe('zh-Hant');
    expect(resolveSuggestedLpLocaleKey(['it-IT'])).toBe('it');
    expect(resolveSuggestedLpLocaleKey(['es-MX'])).toBe('es');
  });

  it('matches 31 path-based SEO locales including tag aliases', () => {
    expect(resolveSuggestedLpLocaleKey(['nl-NL', 'en-US'])).toBe('nl');
    expect(resolveSuggestedLpLocaleKey(['zh-CN'])).toBe('zh-CN');
    expect(resolveSuggestedLpLocaleKey(['zh-Hans'])).toBe('zh-CN');
    expect(resolveSuggestedLpLocaleKey(['zh'])).toBe('zh-CN');
    expect(resolveSuggestedLpLocaleKey(['pt-BR'])).toBe('pt-BR');
    expect(resolveSuggestedLpLocaleKey(['pt-PT'])).toBe('pt-PT');
    expect(resolveSuggestedLpLocaleKey(['pt'])).toBe('pt-PT');
    expect(resolveSuggestedLpLocaleKey(['no-NO'])).toBe('nb');
    expect(resolveSuggestedLpLocaleKey(['nn-NO'])).toBe('nb');
    expect(resolveSuggestedLpLocaleKey(['fil-PH'])).toBe('tl');
    expect(resolveSuggestedLpLocaleKey(['iw-IL'])).toBe('he');
    expect(resolveSuggestedLpLocaleKey(['ar-SA'])).toBe('ar');
  });

  it('falls back to English when browser language matches neither layer', () => {
    expect(resolveSuggestedLpLocaleKey(['fa-IR'])).toBe('en');
    expect(resolveSuggestedLpLocaleKey(['ur-PK'])).toBe('en');
    expect(resolveSuggestedLpLocaleKey([])).toBe('en');
  });

  it('returns suggestion when browser language differs from current page', () => {
    const ko = resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'ja', navigatorLanguages: ['ko-KR'] }));
    expect(ko?.url).toBe('https://ko.jazzify.jp/');
    expect(ko?.label).toBe('ko.jazzify.jp');

    const nl = resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'en', navigatorLanguages: ['nl-NL'] }));
    expect(nl?.url).toBe('https://en.jazzify.jp/nl/');
    expect(nl?.label).toBe('en.jazzify.jp/nl/');

    const ar = resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'en', navigatorLanguages: ['ar-EG'] }));
    expect(ar?.dir).toBe('rtl');
    expect(ar?.url).toBe('https://en.jazzify.jp/ar/');

    const fallbackEn = resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'ja', navigatorLanguages: ['fa-IR'] }));
    expect(fallbackEn?.url).toBe('https://en.jazzify.jp/');
  });

  it('hides banner when already on matching page, crawler, dismissed, manual cookie, or explicit lang param', () => {
    expect(resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'ko', navigatorLanguages: ['ko-KR'] }))).toBeNull();
    expect(resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'nl', navigatorLanguages: ['nl-NL'] }))).toBeNull();
    expect(resolveLpLocaleSuggestion(baseCtx({ currentLocaleKey: 'en', navigatorLanguages: ['fa-IR'] }))).toBeNull();
    expect(resolveLpLocaleSuggestion(baseCtx({ dismissed: true }))).toBeNull();
    expect(resolveLpLocaleSuggestion(baseCtx({ manualLocaleCookie: true }))).toBeNull();
    expect(resolveLpLocaleSuggestion(baseCtx({ explicitUrlLocale: 'ja' }))).toBeNull();
    expect(
      resolveLpLocaleSuggestion(baseCtx({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' })),
    ).toBeNull();
  });
});
