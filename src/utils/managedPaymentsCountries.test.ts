import { describe, expect, it } from 'vitest';
import {
  isManagedPaymentsTaxSupportedCountry,
  isWebCheckoutSupportedCountry,
  normalizeIsoCountryCode,
} from '@/utils/managedPaymentsCountries';

describe('managedPaymentsCountries', () => {
  it('normalizes ISO country codes and Japan aliases', () => {
    expect(normalizeIsoCountryCode('jp')).toBe('JP');
    expect(normalizeIsoCountryCode('JPN')).toBe('JP');
    expect(normalizeIsoCountryCode(' Japan ')).toBe('JP');
    expect(normalizeIsoCountryCode('br')).toBe('BR');
    expect(normalizeIsoCountryCode('ar')).toBe('AR');
    expect(normalizeIsoCountryCode('')).toBeNull();
    expect(normalizeIsoCountryCode('USA')).toBeNull();
  });

  it('allows Managed Payments tax-covered countries and blocks unsupported countries like BR and AR', () => {
    for (const code of ['US', 'CA', 'GB', 'DE', 'FR', 'MX', 'AU', 'SG', 'KR', 'TW', 'IN', 'ZA', 'AE']) {
      expect(isManagedPaymentsTaxSupportedCountry(code)).toBe(true);
      expect(isWebCheckoutSupportedCountry(code)).toBe(true);
    }

    for (const code of ['BR', 'AR', 'CL', 'CO', 'PE', 'UY', 'CN', 'RU', 'IR', 'KP', 'SY', 'CU']) {
      expect(isManagedPaymentsTaxSupportedCountry(code)).toBe(false);
      expect(isWebCheckoutSupportedCountry(code)).toBe(false);
    }
  });

  it('treats Japan as domestic Web checkout supported rather than Managed Payments', () => {
    expect(isManagedPaymentsTaxSupportedCountry('JP')).toBe(false);
    expect(isWebCheckoutSupportedCountry('JP')).toBe(true);
    expect(isWebCheckoutSupportedCountry('Japan')).toBe(true);
  });

  it('supports env overrides with block taking precedence over allow', () => {
    expect(
      isManagedPaymentsTaxSupportedCountry('BR', {
        STRIPE_MP_EXTRA_ALLOWED_COUNTRIES: 'BR,CL',
      }),
    ).toBe(true);

    expect(
      isManagedPaymentsTaxSupportedCountry('US', {
        STRIPE_MP_EXTRA_BLOCKED_COUNTRIES: 'US',
      }),
    ).toBe(false);

    expect(
      isManagedPaymentsTaxSupportedCountry('BR', {
        STRIPE_MP_EXTRA_ALLOWED_COUNTRIES: 'BR',
        STRIPE_MP_EXTRA_BLOCKED_COUNTRIES: 'BR',
      }),
    ).toBe(false);
  });
});
