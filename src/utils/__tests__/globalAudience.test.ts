import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { STORAGE_KEY_PREFERRED_LOCALE } from '@/constants/storageKeys';

const mockLocation = (overrides: Partial<Location>): void => {
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      hostname: 'jazzify.jp',
      search: '',
      hash: '',
      origin: 'https://jazzify.jp',
      pathname: '/',
      ...overrides,
    },
  });
};

const mockNavigatorLanguages = (languages: string[]): void => {
  Object.defineProperty(window.navigator, 'languages', {
    configurable: true,
    value: languages,
  });
  Object.defineProperty(window.navigator, 'language', {
    configurable: true,
    value: languages[0] ?? 'en-US',
  });
};

describe('globalAudience locale detection', () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => {
        store.clear();
      },
    });
    mockLocation({});
    mockNavigatorLanguages(['en-US']);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('?lang=en beats stored preferred_locale ja', async () => {
    window.localStorage.setItem(STORAGE_KEY_PREFERRED_LOCALE, 'ja');
    mockLocation({ search: '?lang=en' });

    const { detectPreferredLocale, shouldUseEnglishCopy } = await import('@/utils/globalAudience');
    expect(detectPreferredLocale()).toBe('en');
    expect(shouldUseEnglishCopy()).toBe(true);
  });

  it('en.jazzify.jp beats stored preferred_locale ja', async () => {
    window.localStorage.setItem(STORAGE_KEY_PREFERRED_LOCALE, 'ja');
    mockLocation({ hostname: 'en.jazzify.jp', origin: 'https://en.jazzify.jp' });

    const { detectPreferredLocale } = await import('@/utils/globalAudience');
    expect(detectPreferredLocale()).toBe('en');
  });

  it('?lang=ja beats en subdomain', async () => {
    mockLocation({
      hostname: 'en.jazzify.jp',
      search: '?lang=ja',
      origin: 'https://en.jazzify.jp',
    });

    const { detectPreferredLocale } = await import('@/utils/globalAudience');
    expect(detectPreferredLocale()).toBe('ja');
  });

  it('jazzify.jp stays Japanese regardless of browser language or stored locale', async () => {
    window.localStorage.setItem(STORAGE_KEY_PREFERRED_LOCALE, 'en');
    mockNavigatorLanguages(['fr-FR']);
    mockLocation({ hostname: 'jazzify.jp' });

    const { detectPreferredLocale, detectBrowserLocale, shouldUseEnglishCopy } = await import('@/utils/globalAudience');
    expect(detectBrowserLocale()).toBe('fr');
    expect(detectPreferredLocale()).toBe('ja');
    expect(shouldUseEnglishCopy()).toBe(false);

    mockLocation({ hostname: 'www.jazzify.jp' });
    expect(detectPreferredLocale()).toBe('ja');
  });

  it('unpublished browser locale on jazzify.jp stays Japanese while browser detection falls back to English', async () => {
    mockNavigatorLanguages(['pl-PL']);
    mockLocation({ hostname: 'jazzify.jp' });

    const { detectPreferredLocale, detectBrowserLocale } = await import('@/utils/globalAudience');
    expect(detectBrowserLocale()).toBe('en');
    expect(detectPreferredLocale()).toBe('ja');
  });

  it('localhost still follows browser language when no URL override or stored locale exists', async () => {
    mockNavigatorLanguages(['fr-FR']);
    mockLocation({ hostname: 'localhost', origin: 'http://localhost:5173' });

    const { detectPreferredLocale } = await import('@/utils/globalAudience');
    expect(detectPreferredLocale()).toBe('fr');

    mockNavigatorLanguages(['pl-PL']);
    expect(detectPreferredLocale()).toBe('en');
  });

  it('Japanese browser on jazzify.jp stays Japanese without URL override', async () => {
    mockNavigatorLanguages(['ja-JP']);
    mockLocation({ hostname: 'jazzify.jp' });

    const { detectPreferredLocale } = await import('@/utils/globalAudience');
    expect(detectPreferredLocale()).toBe('ja');
  });

  it('syncPreferredLocaleFromUrl persists URL locale', async () => {
    mockLocation({ search: '?lang=en' });

    const { syncPreferredLocaleFromUrl, getStoredPreferredLocale } = await import('@/utils/globalAudience');
    syncPreferredLocaleFromUrl();
    expect(getStoredPreferredLocale()).toBe('en');
  });

  it('resolveUrlLocaleOverride reads hash query lang', async () => {
    mockLocation({ hash: '#fantasy?lang=en' });

    const { resolveUrlLocaleOverride } = await import('@/utils/globalAudience');
    expect(resolveUrlLocaleOverride()).toBe('en');
  });

  it('supports new locale subdomains and ?lang overrides while keeping English fallback for UI', async () => {
    mockLocation({ hostname: 'de.jazzify.jp', origin: 'https://de.jazzify.jp' });

    const { detectPreferredLocale, resolveAudienceLocale, shouldUseEnglishCopy } = await import('@/utils/globalAudience');
    expect(detectPreferredLocale()).toBe('de');
    expect(resolveAudienceLocale()).toBe('de');
    expect(shouldUseEnglishCopy()).toBe(true);

    mockLocation({ search: '?lang=zh-TW' });
    expect(detectPreferredLocale()).toBe('zh-Hant');
  });
});
