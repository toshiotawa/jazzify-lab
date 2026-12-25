export const SUPPORTED_LOCALES = [
  'ja',
  'en',
  'de',
  'fr',
  'ko',
  'zh-Hant',
  'it',
  'es',
] as const;

export type AppLocale = (typeof SUPPORTED_LOCALES)[number];

/**
 * Subdomains live and selectable in public UI / browser auto-detection.
 * Add each locale here when its rollout phase goes live.
 */
export const PUBLISHED_LOCALES: readonly AppLocale[] = [
  'ja',
  'en',
  'de',
  'fr',
  'ko',
  'zh-Hant',
  'it',
  'es',
];

const PUBLISHED_LOCALE_SET: ReadonlySet<AppLocale> = new Set(PUBLISHED_LOCALES);

export type LocaleFontPack = 'ja' | 'latin' | 'latin-ext' | 'ko' | 'zh-hant';
export type StripeCheckoutLocale = 'ja' | 'en' | 'de' | 'fr' | 'ko' | 'zh-TW' | 'it' | 'es';

export interface LocaleConfig {
  readonly code: AppLocale;
  readonly bcp47: string;
  readonly subdomain: string | null;
  readonly origin: string;
  readonly ogLocale: string;
  readonly stripeLocale: StripeCheckoutLocale;
  readonly nativeName: string;
  readonly campaignSlug: string;
  readonly fontPack: LocaleFontPack;
  readonly blogUtmSource: string;
}

export const LOCALE_CONFIGS: Record<AppLocale, LocaleConfig> = {
  ja: {
    code: 'ja',
    bcp47: 'ja',
    subdomain: null,
    origin: 'https://jazzify.jp',
    ogLocale: 'ja_JP',
    stripeLocale: 'ja',
    nativeName: '日本語',
    campaignSlug: 'ja',
    fontPack: 'ja',
    blogUtmSource: 'ja_blog',
  },
  en: {
    code: 'en',
    bcp47: 'en',
    subdomain: 'en',
    origin: 'https://en.jazzify.jp',
    ogLocale: 'en_US',
    stripeLocale: 'en',
    nativeName: 'English',
    campaignSlug: 'en',
    fontPack: 'latin',
    blogUtmSource: 'en_blog',
  },
  de: {
    code: 'de',
    bcp47: 'de',
    subdomain: 'de',
    origin: 'https://de.jazzify.jp',
    ogLocale: 'de_DE',
    stripeLocale: 'de',
    nativeName: 'Deutsch',
    campaignSlug: 'de',
    fontPack: 'latin-ext',
    blogUtmSource: 'de_blog',
  },
  fr: {
    code: 'fr',
    bcp47: 'fr',
    subdomain: 'fr',
    origin: 'https://fr.jazzify.jp',
    ogLocale: 'fr_FR',
    stripeLocale: 'fr',
    nativeName: 'Français',
    campaignSlug: 'fr',
    fontPack: 'latin-ext',
    blogUtmSource: 'fr_blog',
  },
  ko: {
    code: 'ko',
    bcp47: 'ko',
    subdomain: 'ko',
    origin: 'https://ko.jazzify.jp',
    ogLocale: 'ko_KR',
    stripeLocale: 'ko',
    nativeName: '한국어',
    campaignSlug: 'ko',
    fontPack: 'ko',
    blogUtmSource: 'ko_blog',
  },
  'zh-Hant': {
    code: 'zh-Hant',
    bcp47: 'zh-Hant',
    subdomain: 'zh-hant',
    origin: 'https://zh-hant.jazzify.jp',
    ogLocale: 'zh_TW',
    stripeLocale: 'zh-TW',
    nativeName: '繁體中文',
    campaignSlug: 'zh_hant',
    fontPack: 'zh-hant',
    blogUtmSource: 'zh_hant_blog',
  },
  it: {
    code: 'it',
    bcp47: 'it',
    subdomain: 'it',
    origin: 'https://it.jazzify.jp',
    ogLocale: 'it_IT',
    stripeLocale: 'it',
    nativeName: 'Italiano',
    campaignSlug: 'it',
    fontPack: 'latin-ext',
    blogUtmSource: 'it_blog',
  },
  es: {
    code: 'es',
    bcp47: 'es',
    subdomain: 'es',
    origin: 'https://es.jazzify.jp',
    ogLocale: 'es_ES',
    stripeLocale: 'es',
    nativeName: 'Español',
    campaignSlug: 'es',
    fontPack: 'latin-ext',
    blogUtmSource: 'es_blog',
  },
};

export const X_DEFAULT_LOCALE: AppLocale = 'en';

const SUBDOMAIN_TO_LOCALE: Readonly<Record<string, AppLocale>> = {
  en: 'en',
  global: 'en',
  intl: 'en',
  world: 'en',
  de: 'de',
  fr: 'fr',
  ko: 'ko',
  'zh-hant': 'zh-Hant',
  it: 'it',
  es: 'es',
};

const SIMPLE_LOCALE_PREFIXES: readonly Exclude<AppLocale, 'zh-Hant'>[] = [
  'ja',
  'en',
  'de',
  'fr',
  'ko',
  'it',
  'es',
];

const ZH_HANT_TAGS: ReadonlySet<string> = new Set([
  'zh-hant',
  'zh-tw',
  'zh-hk',
  'zh-mo',
]);

const isZhHantTag = (normalized: string): boolean => {
  if (ZH_HANT_TAGS.has(normalized)) return true;
  for (const tag of ZH_HANT_TAGS) {
    if (normalized.startsWith(`${tag}-`)) return true;
  }
  return false;
};

/**
 * Normalize a BCP-47 tag or stored locale value into an AppLocale.
 * Simplified Chinese (`zh-Hans`, `zh-CN`) and bare `zh` return null so callers fall back to `en`.
 */
export const normalizeAppLocale = (value: string | null | undefined): AppLocale | null => {
  if (!value) return null;
  const normalized = value.trim().toLowerCase().replace(/_/g, '-');
  if (!normalized) return null;

  if (isZhHantTag(normalized)) {
    return 'zh-Hant';
  }

  for (const locale of SIMPLE_LOCALE_PREFIXES) {
    if (normalized === locale || normalized.startsWith(`${locale}-`)) {
      return locale;
    }
  }

  return null;
};

export const isPublishedLocale = (locale: AppLocale): boolean =>
  PUBLISHED_LOCALE_SET.has(locale);

export const resolveSubdomainAppLocale = (hostname: string | null | undefined): AppLocale | null => {
  if (!hostname) return null;
  const normalized = hostname.trim().toLowerCase();
  if (!normalized) return null;
  const [firstSegment] = normalized.split('.');
  if (!firstSegment) return null;
  return Object.prototype.hasOwnProperty.call(SUBDOMAIN_TO_LOCALE, firstSegment)
    ? SUBDOMAIN_TO_LOCALE[firstSegment]
    : null;
};

export const resolveLocaleFromOrigin = (origin: string | null | undefined): AppLocale | null => {
  if (!origin) return null;
  const normalized = origin.trim().toLowerCase().replace(/\/+$/, '');
  for (const locale of SUPPORTED_LOCALES) {
    if (LOCALE_CONFIGS[locale].origin === normalized) {
      return locale;
    }
  }
  return null;
};

export const isNonJapaneseLocale = (value: string | null | undefined): boolean => {
  const normalized = normalizeAppLocale(value);
  if (normalized) return normalized !== 'ja';
  const trimmed = value?.trim().toLowerCase() ?? '';
  return trimmed.length > 0 && trimmed !== 'ja';
};

export const getFallbackLocaleChain = (locale: AppLocale): readonly AppLocale[] => {
  if (locale === 'ja') return ['ja'];
  if (locale === 'en') return ['en', 'ja'];
  return [locale, 'en', 'ja'];
};

const INTL_LOCALE_BY_APP_LOCALE: Record<AppLocale, string> = {
  ja: 'ja-JP',
  en: 'en-US',
  de: 'de-DE',
  fr: 'fr-FR',
  ko: 'ko-KR',
  'zh-Hant': 'zh-TW',
  it: 'it-IT',
  es: 'es-ES',
};

export const getIntlLocale = (locale: AppLocale): string => INTL_LOCALE_BY_APP_LOCALE[locale];

export type LocalizedI18nMap = Partial<Record<AppLocale, Readonly<Record<string, string | null | undefined>>>>;

export interface LocalizedContentRecord {
  readonly i18n?: LocalizedI18nMap | null;
}

const readTrimmedString = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

/**
 * Resolve a localized field from a DB record following `locale -> en (*_en / i18n.en) -> ja`.
 */
export const resolveLocalizedRecordField = (
  record: LocalizedContentRecord & Readonly<Record<string, unknown>>,
  field: string,
  locale: AppLocale,
): string => {
  const jaValue = typeof record[field] === 'string' ? record[field] : '';
  if (locale === 'ja') {
    return jaValue;
  }

  const enValue = readTrimmedString(record[`${field}_en`]);
  if (locale === 'en') {
    return enValue ?? readTrimmedString(record.i18n?.en?.[field]) ?? jaValue;
  }

  const localizedValue = readTrimmedString(record.i18n?.[locale]?.[field]);
  if (localizedValue) {
    return localizedValue;
  }

  return enValue ?? readTrimmedString(record.i18n?.en?.[field]) ?? jaValue;
};
