import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export type LocaleFallbackMap<T> = Partial<Record<AppLocale, T>> & { ja: T; en: T };

export const resolveLocaleMapValue = <T>(
  map: Partial<Record<AppLocale, T>> & { ja: T; en: T },
  locale: AppLocale,
): T => {
  const localized = map[locale];
  if (localized !== undefined) {
    return localized;
  }
  return locale === 'ja' ? map.ja : map.en;
};

export const resolvePaywallUiLocale = (
  locale: AppLocale | undefined,
  isEnglishCopy: boolean,
): AppLocale => resolveFallbackAppLocale(isEnglishCopy, locale);