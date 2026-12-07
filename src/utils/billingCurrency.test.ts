import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  hasBillingRegionMismatch,
  isStripeGlobalPremiumCheckoutEnabled,
  isStripePremiumCheckoutEnabled,
  isWebCheckoutBlockedByTaxRegion,
  shouldUseStripePremiumWebCheckout,
} from '@/utils/billingCurrency';

describe('billingCurrency Stripe checkout flags', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('enables flags only when env values are the string true', () => {
    expect(isStripePremiumCheckoutEnabled(undefined)).toBe(false);
    expect(isStripePremiumCheckoutEnabled('true')).toBe(true);
    expect(isStripeGlobalPremiumCheckoutEnabled(undefined)).toBe(false);
    expect(isStripeGlobalPremiumCheckoutEnabled('true')).toBe(true);
  });

  it('routes Japan users to Stripe when the JP flag is on', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'true');
    vi.stubEnv('VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT', 'false');

    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'JP',
        geoCountry: 'JP',
        billing_currency: 'JPY',
        preferred_locale: 'ja',
        isEnglishCopy: false,
        billingCurrency: 'JPY',
        isIOSWebView: false,
      }),
    ).toBe(true);

    // Explicitly synced Japan + JPY users stay on Stripe JPY even when viewing English UI.
    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'JP',
        geoCountry: 'JP',
        billing_currency: 'JPY',
        preferred_locale: 'en',
        isEnglishCopy: true,
        billingCurrency: 'JPY',
        isIOSWebView: false,
      }),
    ).toBe(true);
  });

  it('keeps Japan users on JP Stripe when only the global flag is on', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'false');
    vi.stubEnv('VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT', 'true');

    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'JP',
        geoCountry: 'JP',
        billing_currency: 'JPY',
        preferred_locale: 'ja',
        isEnglishCopy: false,
        billingCurrency: 'JPY',
        isIOSWebView: false,
      }),
    ).toBe(false);
  });

  it('routes overseas USD users to Stripe when the global flag is on', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_PREMIUM_CHECKOUT', 'false');
    vi.stubEnv('VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT', 'true');

    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'US',
        geoCountry: 'US',
        billing_currency: 'USD',
        preferred_locale: 'en',
        isEnglishCopy: true,
        billingCurrency: 'USD',
        isIOSWebView: false,
      }),
    ).toBe(true);

    // Overseas Japanese-speaking users synced to US / USD also route to Stripe USD.
    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'US',
        geoCountry: 'US',
        billing_currency: 'USD',
        preferred_locale: 'ja',
        isEnglishCopy: false,
        billingCurrency: 'USD',
        isIOSWebView: false,
      }),
    ).toBe(true);
  });

  it('keeps overseas users on Lemon when the global flag is off', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT', 'false');

    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'US',
        geoCountry: 'US',
        billing_currency: 'USD',
        preferred_locale: 'en',
        isEnglishCopy: true,
        billingCurrency: 'USD',
        isIOSWebView: false,
      }),
    ).toBe(false);
  });

  it('never offers web Stripe checkout inside the iOS WebView', () => {
    vi.stubEnv('VITE_ENABLE_STRIPE_GLOBAL_PREMIUM_CHECKOUT', 'true');

    expect(
      shouldUseStripePremiumWebCheckout({
        country: 'US',
        geoCountry: 'US',
        billing_currency: 'USD',
        preferred_locale: 'en',
        isEnglishCopy: true,
        billingCurrency: 'USD',
        isIOSWebView: true,
      }),
    ).toBe(false);
  });

  it('detects tax-unsupported regions and billing region mismatches', () => {
    expect(isWebCheckoutBlockedByTaxRegion('BR', 'US')).toBe(true);
    expect(isWebCheckoutBlockedByTaxRegion('AR', null)).toBe(true);
    expect(isWebCheckoutBlockedByTaxRegion(null, 'BR')).toBe(true);
    expect(isWebCheckoutBlockedByTaxRegion('US', 'BR')).toBe(false);
    expect(isWebCheckoutBlockedByTaxRegion('JP', 'JP')).toBe(false);
    expect(isWebCheckoutBlockedByTaxRegion(null, null)).toBe(false);

    expect(
      hasBillingRegionMismatch({ country: 'JP', billing_currency: 'JPY', geoCountry: 'JP' }),
    ).toBe(false);
    expect(
      hasBillingRegionMismatch({ country: 'US', billing_currency: 'USD', geoCountry: 'GB' }),
    ).toBe(false);
    expect(
      hasBillingRegionMismatch({ country: null, billing_currency: 'JPY', geoCountry: 'JP' }),
    ).toBe(true);
    expect(
      hasBillingRegionMismatch({ country: 'JP', billing_currency: 'JPY', geoCountry: 'US' }),
    ).toBe(true);
    expect(
      hasBillingRegionMismatch({ country: 'US', billing_currency: 'JPY', geoCountry: 'US' }),
    ).toBe(true);
    expect(
      hasBillingRegionMismatch({ country: 'BR', billing_currency: 'USD', geoCountry: 'US' }),
    ).toBe(true);
    expect(
      hasBillingRegionMismatch({ country: 'JP', billing_currency: 'JPY', geoCountry: null }),
    ).toBe(false);
  });
});