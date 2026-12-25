import { LOCALE_CONFIGS, type AppLocale } from '../../../src/i18n/locales';

export type MarketingEmailKey =
  | 'day0'
  | 'day1'
  | 'day2'
  | 'day3'
  | 'day7'
  | 'day10'
  | 'day14'
  | 'day21'
  | 'day30'
  | 'trial_start'
  | 'paywall_nudge'
  | 'dormant_14d'
  | 'never_played_5d';
export type MarketingEmailLocale = AppLocale;

export const getMarketingSiteOrigin = (locale: MarketingEmailLocale): string =>
  LOCALE_CONFIGS[locale].origin;

/**
 * メルマガ内リンク用の UTM 付き URL。
 * utm_campaign = email_key（day0〜day3 / trial_start）、utm_content = CTA 識別子。
 */
export const buildMarketingTrackedUrl = (
  locale: MarketingEmailLocale,
  emailKey: MarketingEmailKey,
  content: string,
  path: string,
): string => {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(normalizedPath, getMarketingSiteOrigin(locale));
  url.searchParams.set('utm_source', 'email');
  url.searchParams.set('utm_medium', 'drip');
  url.searchParams.set('utm_campaign', emailKey);
  url.searchParams.set('utm_content', content);
  return url.toString();
};
