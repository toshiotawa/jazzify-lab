import { describe, expect, it } from 'vitest';

import { isJapanLibraryOnlyBlocked } from '@/utils/billingCurrency';

describe('isJapanLibraryOnlyBlocked', () => {
  it('blocks Japan country, geo, and Japan Stripe eligibility', () => {
    expect(isJapanLibraryOnlyBlocked({ country: 'JP', billing_currency: 'JPY' })).toBe(true);
    expect(isJapanLibraryOnlyBlocked({ geoCountry: 'JP' })).toBe(true);
    expect(
      isJapanLibraryOnlyBlocked({
        country: 'JP',
        billing_currency: 'JPY',
        preferred_locale: 'en',
        isEnglishCopy: true,
      }),
    ).toBe(true);
  });

  it('allows overseas library-only checkout', () => {
    expect(
      isJapanLibraryOnlyBlocked({
        country: 'US',
        geoCountry: 'US',
        billing_currency: 'USD',
        preferred_locale: 'en',
        isEnglishCopy: true,
      }),
    ).toBe(false);
  });
});
