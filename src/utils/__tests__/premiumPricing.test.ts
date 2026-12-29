import { describe, expect, it } from 'vitest';

import { formatBillingAmountValue } from '@/utils/premiumPricing';

describe('formatBillingAmountValue', () => {
  it('formats JPY monthly and yearly amounts in Japanese and English', () => {
    expect(formatBillingAmountValue(5980, 'core_monthly', 'ja', 'JPY')).toBe('¥5,980/月');
    expect(formatBillingAmountValue(5980, 'core_monthly', 'en', 'JPY')).toBe('¥5,980/month');
    expect(formatBillingAmountValue(2980, 'core_monthly', 'ja', 'JPY')).toBe('¥2,980/月');
    expect(formatBillingAmountValue(2980, 'core_monthly', 'en', 'JPY')).toBe('¥2,980/month');
    expect(formatBillingAmountValue(34800, 'core_yearly', 'ja', 'JPY')).toBe('¥34,800/年');
    expect(formatBillingAmountValue(34800, 'core_yearly', 'en', 'JPY')).toBe('¥34,800/year');
  });

  it('formats USD monthly and yearly amounts in Japanese and English', () => {
    expect(formatBillingAmountValue(58.99, 'core_monthly', 'en', 'USD')).toBe('$58.99/month');
    expect(formatBillingAmountValue(58.99, 'core_monthly', 'ja', 'USD')).toBe('$58.99/月');
    expect(formatBillingAmountValue(19.99, 'core_monthly', 'en', 'USD')).toBe('$19.99/month');
    expect(formatBillingAmountValue(19.99, 'core_monthly', 'ja', 'USD')).toBe('$19.99/月');
    expect(formatBillingAmountValue(199, 'core_yearly', 'en', 'USD')).toBe('$199/year');
    expect(formatBillingAmountValue(199, 'core_yearly', 'ja', 'USD')).toBe('$199/年');
  });

  it('returns plain formatted amount for unknown plan codes', () => {
    expect(formatBillingAmountValue(5980, 'unknown', 'ja', 'JPY')).toBe('¥5,980');
    expect(formatBillingAmountValue(58.99, 'unknown', 'en', 'USD')).toBe('$58.99');
  });
});
