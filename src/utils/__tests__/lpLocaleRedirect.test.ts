import { describe, expect, it } from 'vitest';
import type { AppLocale } from '@/i18n/locales';
import {
  buildLocaleSwitcherHref,
  buildLpLocaleRedirectUrl,
  hasAdLocaleRedirectSignal,
  hasAuthOrCheckoutReturnParams,
  isLikelySearchCrawler,
  resolveExplicitUrlLocaleOverride,
  shouldRedirectEnLpByBrowserLocale,
  type LpLocaleRedirectContext,
} from '@/utils/lpLocaleRedirect';

const CHATGPT_AD_SEARCH =
  '?utm_source=chatgpt&utm_medium=cpc&utm_campaign=en_trial_2500&campaign_id=camp123&ad_id=ad456';

const baseContext = (overrides: Partial<LpLocaleRedirectContext> = {}): LpLocaleRedirectContext => ({
  hostname: 'en.jazzify.jp',
  pathname: '/',
  search: CHATGPT_AD_SEARCH,
  hash: '',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)',
  explicitUrlLocale: null,
  browserLocale: 'de',
  manualLocaleCookie: false,
  ...overrides,
});

describe('lpLocaleRedirect', () => {
  it('detects ad redirect signal from utm_source, campaign_id, fbclid, gclid', () => {
    expect(hasAdLocaleRedirectSignal('?utm_source=chatgpt')).toBe(true);
    expect(hasAdLocaleRedirectSignal('?campaign_id=1')).toBe(true);
    expect(hasAdLocaleRedirectSignal('?fbclid=abc')).toBe(true);
    expect(hasAdLocaleRedirectSignal('?gclid=abc')).toBe(true);
    expect(hasAdLocaleRedirectSignal('?utm_medium=cpc')).toBe(false);
    expect(hasAdLocaleRedirectSignal('')).toBe(false);
  });

  it('redirects ChatGPT ad URL to de.jazzify.jp with query preserved', () => {
    const url = buildLpLocaleRedirectUrl('de', '/', CHATGPT_AD_SEARCH, '');
    expect(url).toBe(
      `https://de.jazzify.jp/${CHATGPT_AD_SEARCH}`,
    );
  });

  it('redirects Japanese browser to apex with lang=ja', () => {
    const url = buildLpLocaleRedirectUrl('ja', '/', CHATGPT_AD_SEARCH, '#features');
    expect(url).toBe(
      `https://jazzify.jp/?utm_source=chatgpt&utm_medium=cpc&utm_campaign=en_trial_2500&campaign_id=camp123&ad_id=ad456&lang=ja#features`,
    );
  });

  it('should redirect when en LP has ad params and non-en browser locale', () => {
    expect(shouldRedirectEnLpByBrowserLocale(baseContext())).toBe('de');
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ browserLocale: 'fr' }))).toBe('fr');
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ browserLocale: 'ja' }))).toBe('ja');
  });

  it('does not redirect English browser or non-ad visits', () => {
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ browserLocale: 'en' }))).toBeNull();
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ search: '' }))).toBeNull();
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ hostname: 'de.jazzify.jp' }))).toBeNull();
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ pathname: '/main' }))).toBeNull();
  });

  it('respects explicit lang, manual cookie, bots, legacy hash, auth returns', () => {
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ explicitUrlLocale: 'en' }))).toBeNull();
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ manualLocaleCookie: true }))).toBeNull();
    expect(
      shouldRedirectEnLpByBrowserLocale(baseContext({ userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1)' })),
    ).toBeNull();
    expect(shouldRedirectEnLpByBrowserLocale(baseContext({ hash: '#dashboard' }))).toBeNull();
    expect(
      shouldRedirectEnLpByBrowserLocale(baseContext({ search: `${CHATGPT_AD_SEARCH}&session_id=cs_test` })),
    ).toBeNull();
    expect(
      shouldRedirectEnLpByBrowserLocale(baseContext({ hash: '#access_token=eyJ' })),
    ).toBeNull();
  });

  it('resolveExplicitUrlLocaleOverride ignores subdomain and reads lang param only', () => {
    expect(resolveExplicitUrlLocaleOverride('', '')).toBeNull();
    expect(resolveExplicitUrlLocaleOverride('?lang=ja', '')).toBe('ja');
    expect(resolveExplicitUrlLocaleOverride('', '#section?lang=fr')).toBe('fr');
  });

  it('buildLocaleSwitcherHref adds lang for ja and en manual picks', () => {
    expect(buildLocaleSwitcherHref('ja', '/', CHATGPT_AD_SEARCH)).toContain('lang=ja');
    expect(buildLocaleSwitcherHref('en', '/', CHATGPT_AD_SEARCH)).toContain('lang=en');
    expect(buildLocaleSwitcherHref('de', '/', '?lang=en')).toBe('https://de.jazzify.jp/');
  });

  it('flags crawlers and checkout return params', () => {
    expect(isLikelySearchCrawler('Mozilla/5.0 (compatible; Googlebot/2.1)')).toBe(true);
    expect(isLikelySearchCrawler('Mozilla/5.0 Chrome/120')).toBe(false);
    expect(hasAuthOrCheckoutReturnParams('?session_id=x', '')).toBe(true);
    expect(hasAuthOrCheckoutReturnParams(CHATGPT_AD_SEARCH, '')).toBe(false);
  });

  it('supports all published non-en redirect targets', () => {
    const locales: AppLocale[] = ['de', 'fr', 'ko', 'zh-Hant', 'it', 'es', 'ja'];
    for (const locale of locales) {
      const target = shouldRedirectEnLpByBrowserLocale(baseContext({ browserLocale: locale }));
      expect(target).toBe(locale);
    }
  });
});