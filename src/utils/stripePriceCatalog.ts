/**
 * Stripe Price ID catalog for Web billing.
 *
 * New monthly Prices (tax inclusive) currently have no lookup keys.
 * Checkout retrieves these IDs directly. Lookup-key transfer is a deploy step.
 * Old monthly Price IDs stay mapped so webhooks still recognize leftover rows.
 *
 * Optional Netlify env overrides:
 * - STRIPE_PRICE_ID_PREMIUM_MONTHLY_JPY
 * - STRIPE_PRICE_ID_PREMIUM_MONTHLY_USD
 * - STRIPE_PRICE_ID_COACHING_PLAN_MONTHLY_JPY
 * - STRIPE_PRICE_ID_COACHING_PLAN_MONTHLY_USD
 */

export type StripeCatalogProductKind = 'premium' | 'coaching';

export interface StripePriceCatalogEntry {
  priceId: string;
  lookupKey: string;
  productKind: StripeCatalogProductKind;
  planCode: string;
  checkout: boolean;
}

const envPriceId = (envName: string, fallback: string): string => {
  const raw = typeof process !== 'undefined' ? process.env[envName] : undefined;
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : fallback;
};

export const STRIPE_CHECKOUT_PRICE_IDS = {
  premiumMonthlyJpy: envPriceId(
    'STRIPE_PRICE_ID_PREMIUM_MONTHLY_JPY',
    'price_1UrnlUA1EYnM1hyVXHdSZwpq',
  ),
  premiumMonthlyUsd: envPriceId(
    'STRIPE_PRICE_ID_PREMIUM_MONTHLY_USD',
    'price_1UsjtfA1EYnM1hyVdJiW3PvH',
  ),
  coachingPlanMonthlyJpy: envPriceId(
    'STRIPE_PRICE_ID_COACHING_PLAN_MONTHLY_JPY',
    'price_1UrnlQA1EYnM1hyVNpHifRwh',
  ),
  coachingPlanMonthlyUsd: envPriceId(
    'STRIPE_PRICE_ID_COACHING_PLAN_MONTHLY_USD',
    'price_1UrnlSA1EYnM1hyVnTRRPD6v',
  ),
  premiumYearlyJpy: 'price_1UgLffA1EYnM1hyVGaWN6I41',
  premiumYearlyUsd: 'price_1UipyKA1EYnM1hyVgRBp0pZh',
} as const;

const CATALOG: readonly StripePriceCatalogEntry[] = [
  {
    priceId: STRIPE_CHECKOUT_PRICE_IDS.premiumMonthlyJpy,
    lookupKey: 'jazzify_premium_monthly_jpy',
    productKind: 'premium',
    planCode: 'core_monthly',
    checkout: true,
  },
  {
    priceId: STRIPE_CHECKOUT_PRICE_IDS.premiumMonthlyUsd,
    lookupKey: 'jazzify_premium_monthly_usd',
    productKind: 'premium',
    planCode: 'core_monthly',
    checkout: true,
  },
  {
    priceId: STRIPE_CHECKOUT_PRICE_IDS.coachingPlanMonthlyJpy,
    lookupKey: 'jazzify_coaching_plan_monthly_jpy',
    productKind: 'coaching',
    planCode: 'coaching_plan_monthly',
    checkout: true,
  },
  {
    priceId: STRIPE_CHECKOUT_PRICE_IDS.coachingPlanMonthlyUsd,
    lookupKey: 'jazzify_coaching_plan_monthly_usd',
    productKind: 'coaching',
    planCode: 'coaching_plan_monthly',
    checkout: true,
  },
  {
    priceId: 'price_1UgLfeA1EYnM1hyVqKJPh1Qh',
    lookupKey: 'jazzify_premium_monthly_jpy',
    productKind: 'premium',
    planCode: 'core_monthly',
    checkout: false,
  },
  {
    // Previous USD monthly checkout Price ($19.99). Existing subscribers stay on it.
    priceId: 'price_1UrnlWA1EYnM1hyVg3Vrzqzu',
    lookupKey: 'jazzify_premium_monthly_usd',
    productKind: 'premium',
    planCode: 'core_monthly',
    checkout: false,
  },
  {
    priceId: 'price_1UipwyA1EYnM1hyVXPtgZYjv',
    lookupKey: 'jazzify_premium_monthly_usd',
    productKind: 'premium',
    planCode: 'core_monthly',
    checkout: false,
  },
  {
    priceId: 'price_1UovFqA1EYnM1hyVLkJwztq4',
    lookupKey: 'jazzify_coaching_plan_monthly_jpy',
    productKind: 'coaching',
    planCode: 'coaching_plan_monthly',
    checkout: false,
  },
  {
    priceId: 'price_1UovFsA1EYnM1hyVwcPdggfd',
    lookupKey: 'jazzify_coaching_plan_monthly_usd',
    productKind: 'coaching',
    planCode: 'coaching_plan_monthly',
    checkout: false,
  },
  {
    priceId: STRIPE_CHECKOUT_PRICE_IDS.premiumYearlyJpy,
    lookupKey: 'jazzify_premium_yearly_jpy',
    productKind: 'premium',
    planCode: 'core_yearly',
    checkout: false,
  },
  {
    priceId: STRIPE_CHECKOUT_PRICE_IDS.premiumYearlyUsd,
    lookupKey: 'jazzify_premium_yearly_usd',
    productKind: 'premium',
    planCode: 'core_yearly',
    checkout: false,
  },
  {
    // USD yearly Price at $99.99 (lookup key jazzify_premium_yearly_usd is moved here at switch).
    priceId: 'price_1UsjtgA1EYnM1hyV176q2C1K',
    lookupKey: 'jazzify_premium_yearly_usd',
    productKind: 'premium',
    planCode: 'core_yearly',
    checkout: false,
  },
  {
    priceId: 'price_1UioQlA1EYnM1hyV9RSMiTtr',
    lookupKey: 'jazzify_coaching_monthly_jpy',
    productKind: 'coaching',
    planCode: 'coaching_monthly',
    checkout: false,
  },
  {
    priceId: 'price_1UioY7A1EYnM1hyVMR2VTkkM',
    lookupKey: 'jazzify_coaching_monthly_usd',
    productKind: 'coaching',
    planCode: 'coaching_monthly',
    checkout: false,
  },
];

const BY_PRICE_ID: ReadonlyMap<string, StripePriceCatalogEntry> = new Map(
  CATALOG.map((entry) => [entry.priceId, entry]),
);

const CHECKOUT_PRICE_ID_BY_LOOKUP_KEY: Readonly<Record<string, string>> = {
  jazzify_premium_monthly_jpy: STRIPE_CHECKOUT_PRICE_IDS.premiumMonthlyJpy,
  jazzify_premium_monthly_usd: STRIPE_CHECKOUT_PRICE_IDS.premiumMonthlyUsd,
  jazzify_coaching_plan_monthly_jpy: STRIPE_CHECKOUT_PRICE_IDS.coachingPlanMonthlyJpy,
  jazzify_coaching_plan_monthly_usd: STRIPE_CHECKOUT_PRICE_IDS.coachingPlanMonthlyUsd,
};

export const stripePriceCatalogEntry = (
  priceId: string | null | undefined,
): StripePriceCatalogEntry | null => {
  if (!priceId) return null;
  return BY_PRICE_ID.get(priceId) ?? null;
};

export const checkoutPriceIdForLookupKey = (lookupKey: string): string | null =>
  CHECKOUT_PRICE_ID_BY_LOOKUP_KEY[lookupKey] ?? null;

export const isKnownStripePriceId = (priceId: string | null | undefined): boolean =>
  stripePriceCatalogEntry(priceId) !== null;

export const isCoachingPlanPriceId = (priceId: string | null | undefined): boolean =>
  stripePriceCatalogEntry(priceId)?.planCode === 'coaching_plan_monthly';
