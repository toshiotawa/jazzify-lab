/**
 * Premium plan pricing (Lemon Squeezy store currency).
 */

import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { BillingCurrency } from '@/utils/billingCurrency';

export const PREMIUM_PRICING_JPY = {
  monthly: 3980,
  yearly: 34800,
  yearlyPerMonth: 2900,
  yearlySavings: 12960,
} as const;

export const PREMIUM_PRICING_USD = {
  monthly: 24.99,
  yearly: 199,
  yearlyPerMonth: 16.58,
  yearlySavings: 100.88,
} as const;

export const COACHING_PRICING_JPY = {
  monthly: 5980,
} as const;

export const COACHING_PRICING_USD = {
  monthly: 39,
} as const;

export const COACHING_PLAN_PRICING_JPY = {
  monthly: 9960,
} as const;

export const COACHING_PLAN_PRICING_USD = {
  monthly: 59.99,
} as const;

export const BUNDLE_PRICING_JPY = {
  monthly: COACHING_PLAN_PRICING_JPY.monthly,
} as const;

export const BUNDLE_PRICING_USD = {
  monthly: COACHING_PLAN_PRICING_USD.monthly,
} as const;

export function billingAmountJpyForPlanCode(planCode: string): number | null {
  if (planCode === 'core_monthly') return PREMIUM_PRICING_JPY.monthly;
  if (planCode === 'core_yearly') return PREMIUM_PRICING_JPY.yearly;
  if (planCode === 'coaching_plan_monthly') return COACHING_PLAN_PRICING_JPY.monthly;
  return null;
}

export function billingAmountUsdForPlanCode(planCode: string): number | null {
  if (planCode === 'core_monthly') return PREMIUM_PRICING_USD.monthly;
  if (planCode === 'core_yearly') return PREMIUM_PRICING_USD.yearly;
  if (planCode === 'coaching_plan_monthly') return COACHING_PLAN_PRICING_USD.monthly;
  return null;
}

export function billingAmountForPlanCode(
  planCode: string,
  currency: BillingCurrency,
): number | null {
  return currency === 'USD'
    ? billingAmountUsdForPlanCode(planCode)
    : billingAmountJpyForPlanCode(planCode);
}

export function formatJpyAmount(amount: number): string {
  return `¥${amount.toLocaleString('ja-JP')}`;
}

export function formatUsdAmount(amount: number): string {
  const hasFraction = Math.abs(amount % 1) > 0.001;
  const formatted = hasFraction
    ? amount.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : amount.toLocaleString('en-US', { maximumFractionDigits: 0 });
  return `$${formatted}`;
}

export function formatAmountForCurrency(amount: number, currency: BillingCurrency): string {
  return currency === 'USD' ? formatUsdAmount(amount) : formatJpyAmount(amount);
}

export function formatBillingAmountLabel(
  planCode: string,
  locale: AppLocale,
  currency: BillingCurrency = 'JPY',
): string | null {
  const amount = billingAmountForPlanCode(planCode, currency);
  if (amount === null) return null;
  const formatted = formatAmountForCurrency(amount, currency);
  if (planCode === 'core_monthly' || planCode === 'coaching_plan_monthly') {
    return translate(locale, 'billing', 'pricing.amountPerMonthSpaced', { amount: formatted });
  }
  if (planCode === 'core_yearly') {
    return translate(locale, 'billing', 'pricing.amountPerYearSpaced', { amount: formatted });
  }
  return null;
}

export function formatBillingAmountValue(
  amount: number,
  planCode: string,
  locale: AppLocale,
  currency: BillingCurrency = 'JPY',
): string {
  const formatted = formatAmountForCurrency(amount, currency);
  if (planCode === 'core_monthly' || planCode === 'coaching_plan_monthly') {
    return translate(locale, 'billing', 'pricing.amountPerMonth', { amount: formatted });
  }
  if (planCode === 'core_yearly') {
    return translate(locale, 'billing', 'pricing.amountPerYear', { amount: formatted });
  }
  return formatted;
}

export function planIntervalLabel(
  planCode: string,
  locale: AppLocale,
): string {
  if (planCode === 'core_yearly') {
    return translate(locale, 'billing', 'pricing.intervalYearly');
  }
  return translate(locale, 'billing', 'pricing.intervalMonthly');
}
