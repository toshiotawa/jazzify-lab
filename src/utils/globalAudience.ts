import { getWindow } from '@/platform';
import {
  STORAGE_KEY_GEO_COUNTRY,
  STORAGE_KEY_PREFERRED_LOCALE,
  STORAGE_KEY_SIGNUP_COUNTRY,
} from '@/constants/storageKeys';
import {
  isPublishedLocale,
  normalizeAppLocale,
  resolveLocalizedRecordField,
  resolveSubdomainAppLocale,
  type AppLocale,
  type LocalizedI18nMap,
} from '@/i18n/locales';

type MembershipRank = 'free' | 'standard' | 'standard_global' | 'premium' | 'platinum' | 'black' | 'coaching';

const GLOBAL_LANG_PARAM = 'lang';
const LOCALE_EN: AppLocale = 'en';
const LOCALE_JA: AppLocale = 'ja';

const isBrowserEnvironment = (): boolean => typeof window !== 'undefined' && typeof document !== 'undefined';

const normalizeHostname = (hostname: string | null | undefined): string => {
  if (!hostname) return '';
  return hostname.trim().toLowerCase();
};

const normalizeLocale = (value: string | null | undefined): AppLocale | null =>
  normalizeAppLocale(value);

const resolveQueryLocale = (search: string): AppLocale | null => {
  if (!search) return null;
  const params = new URLSearchParams(search);
  return normalizeLocale(params.get(GLOBAL_LANG_PARAM));
};

/**
 * ハッシュ内のクエリパラメータからロケールを解決する
 * 例: #fantasy?lang=en → 'en'
 */
const resolveHashLocale = (hash: string): AppLocale | null => {
  if (!hash) return null;
  const queryIndex = hash.indexOf('?');
  if (queryIndex === -1) return null;
  const queryString = hash.slice(queryIndex + 1);
  return resolveQueryLocale(queryString);
};

const resolveSubdomainLocale = (hostname: string): AppLocale | null =>
  resolveSubdomainAppLocale(hostname);

/**
 * 1サブドメイン=1言語に揃えるため、言語サブドメインのない本番apex(jazzify.jp / www.jazzify.jp)は
 * ブラウザ言語やlocalStorageに左右されず日本語('ja')を既定とする。
 */
const resolveApexJaLocale = (hostname: string): AppLocale | null => {
  if (hostname === 'jazzify.jp' || hostname === 'www.jazzify.jp') {
    return LOCALE_JA;
  }
  return null;
};

const resolveTopLevelLocale = (hostname: string): AppLocale | null => {
  if (!hostname) return null;
  if (hostname === 'localhost' || hostname === '127.0.0.1') {
    return null;
  }
  if (hostname.endsWith('.jp')) {
    return LOCALE_JA;
  }
  const endsWithGlobal = ['.com', '.net', '.org', '.io'].some(tld => hostname.endsWith(tld));
  if (endsWithGlobal) {
    return LOCALE_EN;
  }
  return null;
};

export const isStandardGlobalRank = (rank: MembershipRank | null | undefined): boolean => rank === 'standard_global';

const normalizeCountry = (value: string | null | undefined): string | null => {
  if (!value) {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.toUpperCase();
};

const getActiveLocalStorage = (): Storage | null => {
  try {
    const platformStorage = getWindow().localStorage;
    if (platformStorage) {
      return platformStorage;
    }
  } catch {
    // fall through to window.localStorage
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }

  return null;
};

const safeReadLocalStorage = (key: string): string | null => {
  try {
    return getActiveLocalStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
};

const getStoredSignupCountry = (): string | null => normalizeCountry(safeReadLocalStorage(STORAGE_KEY_SIGNUP_COUNTRY));
const getStoredGeoCountry = (): string | null => normalizeCountry(safeReadLocalStorage(STORAGE_KEY_GEO_COUNTRY));
export const getStoredPreferredLocale = (): AppLocale | null => normalizeLocale(
  safeReadLocalStorage(STORAGE_KEY_PREFERRED_LOCALE),
);

export const persistPreferredLocale = (locale: AppLocale | null): void => {
  try {
    const storage = getActiveLocalStorage();
    if (!storage) {
      return;
    }
    if (!locale) {
      storage.removeItem(STORAGE_KEY_PREFERRED_LOCALE);
    } else {
      storage.setItem(STORAGE_KEY_PREFERRED_LOCALE, locale);
    }
  } catch {
    // ignore storage errors
  }
};

const readBrowserLocation = (): { hostname: string; search: string; hash: string } => {
  if (!isBrowserEnvironment()) {
    return { hostname: '', search: '', hash: '' };
  }

  try {
    const platformWindow = getWindow();
    return {
      hostname: normalizeHostname(platformWindow.location.hostname),
      search: platformWindow.location.search,
      hash: platformWindow.location.hash,
    };
  } catch {
    return {
      hostname: normalizeHostname(window.location?.hostname),
      search: window.location?.search ?? '',
      hash: window.location?.hash ?? '',
    };
  }
};

/**
 * URL 由来のロケール（?lang= / ハッシュ / en.jazzify.jp 等 / 本番apex jazzify.jp → ja）。
 * localStorage やブラウザ言語より優先する判定に使う。
 */
export const resolveUrlLocaleOverride = (): AppLocale | null => {
  const { hostname, search, hash } = readBrowserLocation();

  const queryLocale = resolveQueryLocale(search);
  if (queryLocale) return queryLocale;

  const hashLocale = resolveHashLocale(hash);
  if (hashLocale) return hashLocale;

  return resolveSubdomainLocale(hostname) ?? resolveApexJaLocale(hostname);
};

export const syncPreferredLocaleFromUrl = (): void => {
  const urlLocale = resolveUrlLocaleOverride();
  if (urlLocale) {
    persistPreferredLocale(urlLocale);
  }
};

const readNavigatorLanguages = (): string[] => {
  try {
    const platformWindow = getWindow();
    const navigatorLanguages = platformWindow?.navigator?.languages;
    if (Array.isArray(navigatorLanguages) && navigatorLanguages.length > 0) {
      return navigatorLanguages;
    }
    const primaryLanguage = platformWindow?.navigator?.language;
    return primaryLanguage ? [primaryLanguage] : [];
  } catch {
    if (typeof navigator !== 'undefined') {
      if (Array.isArray(navigator.languages) && navigator.languages.length > 0) {
        return navigator.languages;
      }
      return navigator.language ? [navigator.language] : [];
    }
  }

  return [];
};

/**
 * ブラウザ言語: 公開済みロケール（PUBLISHED_LOCALES）に一致する最初の言語を返し、
 * 未対応・未公開の言語は英語にフォールバックする。
 */
export const detectBrowserLocale = (): AppLocale => {
  if (!isBrowserEnvironment()) {
    return LOCALE_EN;
  }

  for (const locale of readNavigatorLanguages()) {
    const normalized = normalizeLocale(locale);
    if (normalized && isPublishedLocale(normalized)) {
      return normalized;
    }
  }

  return LOCALE_EN;
};

export const detectPreferredLocale = (): AppLocale => {
  if (!isBrowserEnvironment()) {
    return LOCALE_JA;
  }

  const { hostname } = readBrowserLocation();

  const urlLocale = resolveUrlLocaleOverride();
  if (urlLocale) return urlLocale;

  const storedLocale = getStoredPreferredLocale();
  if (storedLocale) return storedLocale;

  const browserLocale = detectBrowserLocale();
  if (browserLocale) return browserLocale;

  const tldLocale = resolveTopLevelLocale(hostname);
  if (tldLocale) return tldLocale;

  return LOCALE_EN;
};

export interface AudienceContext {
  rank?: MembershipRank | null;
  country?: string | null;
  localeOverride?: AppLocale | null;
  preferredLocale?: AppLocale | null;
  geoCountryHint?: string | null;
  signupCountryHint?: string | null;
}

type ShouldUseEnglishCopyInput = AudienceContext | MembershipRank | null | undefined;

const normalizeInputToContext = (input?: ShouldUseEnglishCopyInput): AudienceContext | undefined => {
  if (input === undefined) {
    return undefined;
  }
  if (typeof input === 'string' || input === null) {
    return { rank: input ?? undefined };
  }
  return input;
};

export const resolveAudienceLocale = (input?: ShouldUseEnglishCopyInput): AppLocale => {
  const context = normalizeInputToContext(input) ?? {};
  const { localeOverride, preferredLocale } = context;

  const normalizedOverride = normalizeLocale(localeOverride);
  if (normalizedOverride) {
    return normalizedOverride;
  }

  const normalizedPreferred = normalizeLocale(preferredLocale);
  if (normalizedPreferred) {
    return normalizedPreferred;
  }

  return detectPreferredLocale();
};

export const resolveFallbackAppLocale = (
  isEnglishCopy: boolean,
  locale?: AppLocale,
): AppLocale => {
  if (locale) {
    return locale;
  }
  if (!isEnglishCopy) {
    return LOCALE_JA;
  }
  const detected = resolveAudienceLocale();
  return detected === LOCALE_JA ? LOCALE_EN : detected;
};

export const shouldUseEnglishCopy = (input?: ShouldUseEnglishCopyInput): boolean => (
  resolveAudienceLocale(input) !== LOCALE_JA
);

export const resolveAudienceCountryHint = (): {
  signupCountry: string | null;
  geoCountry: string | null;
} => ({
  signupCountry: getStoredSignupCountry(),
  geoCountry: getStoredGeoCountry(),
});

export const shouldHideFantasyStory = (rank: MembershipRank | null | undefined): boolean => shouldUseEnglishCopy(rank);

export const isGlobalAudience = (rank: MembershipRank | null | undefined): boolean => shouldUseEnglishCopy(rank);

export const getLocalizedFantasyStageName = (
  stage: {
    name: string;
    name_en?: string | null;
    i18n?: LocalizedI18nMap | null;
  },
  rankOrContext: MembershipRank | null | undefined | AudienceContext
): string => resolveLocalizedRecordField(stage, 'name', resolveAudienceLocale(rankOrContext));

export const getLocalizedFantasyStageDescription = (
  stage: {
    description: string;
    description_en?: string | null;
    i18n?: LocalizedI18nMap | null;
  },
  rankOrContext: MembershipRank | null | undefined | AudienceContext
): string => resolveLocalizedRecordField(stage, 'description', resolveAudienceLocale(rankOrContext));

