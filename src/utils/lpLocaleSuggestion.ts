import rawSuggestionCopy from '@/i18n/lpLocaleSuggestionCopy.json';
import { STORAGE_KEY_LP_LOCALE_BANNER_DISMISSED } from '@/constants/storageKeys';
import { isPublishedLocale, normalizeAppLocale, type AppLocale } from '@/i18n/locales';
import { isLikelySearchCrawler } from '@/utils/lpLocaleRedirect';

export type LpSuggestionLocaleKey = keyof typeof rawSuggestionCopy;

export interface LpLocaleSuggestion {
  readonly key: LpSuggestionLocaleKey;
  readonly url: string;
  readonly label: string;
  readonly message: string;
  readonly dismissLabel: string;
  readonly lang: string;
  readonly dir: 'ltr' | 'rtl';
  readonly kind: 'subdomain' | 'path';
}

const getSuggestionEntry = (key: LpSuggestionLocaleKey): LpLocaleSuggestion => {
  const value = rawSuggestionCopy[key];
  return {
    key,
    url: value.url,
    label: value.label,
    message: value.message,
    dismissLabel: value.dismissLabel,
    lang: value.lang,
    dir: value.dir === 'rtl' ? 'rtl' : 'ltr',
    kind: value.kind === 'path' ? 'path' : 'subdomain',
  };
};

const SIMPLE_PATH_LOCALE_PREFIXES: readonly LpSuggestionLocaleKey[] = [
  'nl',
  'sv',
  'pl',
  'da',
  'nb',
  'fi',
  'cs',
  'hu',
  'ro',
  'el',
  'tr',
  'uk',
  'id',
  'th',
  'vi',
  'ms',
  'sk',
  'hr',
  'bg',
  'sr',
  'sl',
  'lt',
  'lv',
  'et',
  'hi',
  'tl',
  'ar',
  'he',
];

const ZH_SIMPLIFIED_TAGS: ReadonlySet<string> = new Set([
  'zh',
  'zh-cn',
  'zh-sg',
  'zh-hans',
]);

const matchesTagPrefix = (normalized: string, prefix: string): boolean =>
  normalized === prefix || normalized.startsWith(`${prefix}-`);

const resolvePathLocaleFromTag = (normalized: string): LpSuggestionLocaleKey | null => {
  if (
    ZH_SIMPLIFIED_TAGS.has(normalized)
    || normalized.startsWith('zh-cn-')
    || normalized.startsWith('zh-sg-')
    || normalized.startsWith('zh-hans-')
  ) {
    return 'zh-CN';
  }

  if (matchesTagPrefix(normalized, 'pt-br')) {
    return 'pt-BR';
  }
  if (matchesTagPrefix(normalized, 'pt-pt') || matchesTagPrefix(normalized, 'pt')) {
    return 'pt-PT';
  }

  if (
    matchesTagPrefix(normalized, 'no')
    || matchesTagPrefix(normalized, 'nb')
    || matchesTagPrefix(normalized, 'nn')
  ) {
    return 'nb';
  }

  if (matchesTagPrefix(normalized, 'fil') || matchesTagPrefix(normalized, 'tl')) {
    return 'tl';
  }

  if (matchesTagPrefix(normalized, 'iw')) {
    return 'he';
  }

  for (const code of SIMPLE_PATH_LOCALE_PREFIXES) {
    if (matchesTagPrefix(normalized, code)) {
      return code;
    }
  }

  return null;
};

/**
 * ブラウザ言語リストから提案先の LP ロケールキーを判定する。
 * 1. アプリ対応済み8言語（サブドメイン）
 * 2. パス型翻訳LP 31言語
 * 3. いずれにも一致しなければ英語（en.jazzify.jp）
 */
export const resolveSuggestedLpLocaleKey = (
  navigatorLanguages: readonly string[],
): LpSuggestionLocaleKey => {
  for (const rawTag of navigatorLanguages) {
    if (!rawTag) continue;
    const normalized = rawTag.trim().toLowerCase().replace(/_/g, '-');
    if (!normalized) continue;

    const coreLocale = normalizeAppLocale(normalized);
    if (coreLocale && isPublishedLocale(coreLocale)) {
      return coreLocale;
    }

    const pathLocale = resolvePathLocaleFromTag(normalized);
    if (pathLocale) {
      return pathLocale;
    }
  }

  return 'en';
};

export interface LpLocaleSuggestionContext {
  readonly currentLocaleKey: LpSuggestionLocaleKey | AppLocale;
  readonly navigatorLanguages: readonly string[];
  readonly userAgent: string;
  readonly dismissed: boolean;
  readonly manualLocaleCookie: boolean;
  readonly explicitUrlLocale: AppLocale | null;
}

export const resolveLpLocaleSuggestion = (
  ctx: LpLocaleSuggestionContext,
): LpLocaleSuggestion | null => {
  if (ctx.dismissed) {
    return null;
  }
  if (ctx.manualLocaleCookie) {
    return null;
  }
  if (ctx.explicitUrlLocale !== null) {
    return null;
  }
  if (isLikelySearchCrawler(ctx.userAgent)) {
    return null;
  }

  const targetKey = resolveSuggestedLpLocaleKey(ctx.navigatorLanguages);
  if (targetKey === ctx.currentLocaleKey) {
    return null;
  }

  return getSuggestionEntry(targetKey);
};

export const readLpLocaleBannerDismissed = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY_LP_LOCALE_BANNER_DISMISSED) === '1';
  } catch {
    return false;
  }
};

export const persistLpLocaleBannerDismissed = (): void => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY_LP_LOCALE_BANNER_DISMISSED, '1');
  } catch {
    // ignore storage errors
  }
};
