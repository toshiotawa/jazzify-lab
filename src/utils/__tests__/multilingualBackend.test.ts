import { afterEach, describe, expect, it } from 'vitest';
import { resolveSiteUrl } from '../../../netlify/functions/utils/resolveSiteUrl';
import {
  buildStripeCheckoutSessionCreateParams,
  isJapanStripeEligible,
  profileIndicatesGlobalCheckout,
  resolveCoachingBillingCurrency,
} from '../../../netlify/functions/lib/stripeBilling';
import { deriveBillingCurrencyFromLocale } from '../../../netlify/functions/lib/lemonPlanCatalog';
import { resolveMarketingLocale } from '../../../netlify/functions/lib/marketingEmailDelivery';

describe('multilingual backend routing', () => {
  const originalUrl = process.env.URL;
  const originalSiteUrl = process.env.SITE_URL;

  afterEach(() => {
    process.env.URL = originalUrl;
    process.env.SITE_URL = originalSiteUrl;
  });

  it('prefers allowlisted locale subdomain Origin over process.env.URL', () => {
    process.env.URL = 'https://jazzify.jp';
    process.env.SITE_URL = 'https://jazzify.jp';
    expect(resolveSiteUrl({ origin: 'https://de.jazzify.jp' })).toBe('https://de.jazzify.jp');
    expect(resolveSiteUrl({ origin: 'https://zh-hant.jazzify.jp' })).toBe('https://zh-hant.jazzify.jp');
    expect(resolveSiteUrl({ origin: 'https://evil.example' })).toBe('https://jazzify.jp');
  });

  it('routes all non-Japanese locales to USD / global checkout', () => {
    for (const locale of ['en', 'de', 'fr', 'ko', 'zh-Hant', 'it', 'es']) {
      expect(deriveBillingCurrencyFromLocale(locale)).toBe('USD');
      expect(resolveCoachingBillingCurrency({ preferred_locale: locale })).toBe('USD');
      expect(isJapanStripeEligible({ preferred_locale: locale })).toBe(false);
      expect(profileIndicatesGlobalCheckout({ preferred_locale: locale })).toBe(true);
      expect(resolveMarketingLocale(locale, 'JP')).toBe(locale);
    }
    expect(deriveBillingCurrencyFromLocale('ja')).toBe('JPY');
    expect(deriveBillingCurrencyFromLocale(null)).toBe('JPY');
  });

  it('passes Stripe Checkout locale including zh-TW for zh-Hant', () => {
    const params = buildStripeCheckoutSessionCreateParams({
      customerId: 'cus_123',
      userId: 'user_123',
      checkoutIntentId: 'intent_123',
      productKind: 'premium',
      lookupKey: 'jazzify_premium_monthly_usd',
      priceId: 'price_123',
      siteUrl: 'https://zh-hant.jazzify.jp',
      trialAlreadyUsed: false,
      sessionKind: 'global_usd_managed_payments',
      checkoutLocale: 'zh-Hant',
    });
    expect(params.locale).toBe('zh-TW');
    expect(params.success_url).toBe('https://zh-hant.jazzify.jp/main#account?session_id={CHECKOUT_SESSION_ID}');
  });
});
