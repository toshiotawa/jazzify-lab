import { describe, expect, it } from 'vitest';

import { resolveSalesPlan } from '@/utils/salesPlan';

describe('resolveSalesPlan', () => {
  it.each([
    [{ country: 'JP', geoCountry: 'JP', billing_currency: 'JPY' }, 'lesson'],
    [{ country: 'JP' }, 'lesson'],
    [{ geoCountry: 'jp' }, 'lesson'],
    [{ country: 'US', geoCountry: 'GB', billing_currency: 'USD' }, 'library'],
    [{ country: 'US' }, 'library'],
    [{ geoCountry: 'FR' }, 'library'],
  ] as const)('sells one plan per region: %o', (input, expected) => {
    expect(resolveSalesPlan(input)).toBe(expected);
  });

  it.each([
    {},
    { country: ' ', geoCountry: null },
    { billing_currency: 'JPY' },
    { billing_currency: 'USD' },
    { country: 'JP', geoCountry: 'US' },
    { country: 'US', geoCountry: 'JP' },
    { country: 'JP', geoCountry: 'JP', billing_currency: 'USD' },
    { country: 'US', geoCountry: 'US', billing_currency: 'JPY' },
  ])('sells nothing when the region is unknown or inconsistent: %o', input => {
    expect(resolveSalesPlan(input)).toBeNull();
  });
});
