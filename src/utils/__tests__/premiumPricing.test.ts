import { describe, expect, it } from 'vitest';

import { formatBillingAmountValue } from '@/utils/premiumPricing';

describe('formatBillingAmountValue', () => {
  it('formats JPY monthly and yearly amounts in Japanese and English', () => {
    expect(formatBillingAmountValue(9960, 'core_monthly', 'ja', 'JPY')).toBe('¥9,960/月');
    expect(formatBillingAmountValue(9960, 'core_monthly', 'en', 'JPY')).toBe('¥9,960/month');
    expect(formatBillingAmountValue(3980, 'core_monthly', 'ja', 'JPY')).toBe('¥3,980/月');
    expect(formatBillingAmountValue(3980, 'core_monthly', 'en', 'JPY')).toBe('¥3,980/month');
    expect(formatBillingAmountValue(34800, 'core_yearly', 'ja', 'JPY')).toBe('¥34,800/年');
    expect(formatBillingAmountValue(34800, 'core_yearly', 'en', 'JPY')).toBe('¥34,800/year');
  });

  it('formats USD monthly and yearly amounts in Japanese and English', () => {
    expect(formatBillingAmountValue(63.99, 'core_monthly', 'en', 'USD')).toBe('$63.99/month');
    expect(formatBillingAmountValue(63.99, 'core_monthly', 'ja', 'USD')).toBe('$63.99/月');
    expect(formatBillingAmountValue(24.99, 'core_monthly', 'en', 'USD')).toBe('$24.99/month');
    expect(formatBillingAmountValue(24.99, 'core_monthly', 'ja', 'USD')).toBe('$24.99/月');
    expect(formatBillingAmountValue(199, 'core_yearly', 'en', 'USD')).toBe('$199/year');
    expect(formatBillingAmountValue(199, 'core_yearly', 'ja', 'USD')).toBe('$199/年');
  });

  it('returns plain formatted amount for unknown plan codes', () => {
    expect(formatBillingAmountValue(9960, 'unknown', 'ja', 'JPY')).toBe('¥9,960');
    expect(formatBillingAmountValue(63.99, 'unknown', 'en', 'USD')).toBe('$63.99');
  });
});
