import Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  LOCALE_CONFIGS,
  isNonJapaneseLocale,
  type AppLocale,
} from '../../../src/i18n/locales';
import {
  isManagedPaymentsTaxSupportedCountry,
  isWebCheckoutSupportedCountry,
  normalizeIsoCountryCode,
  UNSUPPORTED_WEB_CHECKOUT_REGION_COPY,
  type ManagedPaymentsCountryEnvOverrides,
} from '../../../src/utils/managedPaymentsCountries';
import {
  checkoutPriceIdForLookupKey,
  stripePriceCatalogEntry,
} from '../../../src/utils/stripePriceCatalog';
import type { SalesPlan } from '../../../src/utils/salesPlan';
import {
  authenticateRequest,
  billingCorsHeaders,
  ensureEnv,
  getSupabaseServiceClient,
} from './lemonNetlifyCommon';
import {
  applySubscriptionMirrorAtomic,
  deriveStripeRenewalStatus,
  fetchMigrationMappingByStripeSubId,
  isLegacyPaidThroughStillActive,
  isMigrationBridgeTrial,
  verifyStripeSubscriptionAgainstMapping,
  type NextInvoicePreviewSnapshot,
} from './billingMigration';

export { authenticateRequest, billingCorsHeaders, ensureEnv, getSupabaseServiceClient };

export type StripeBillingProduct = 'premium' | 'coaching';

export type StripeProductKind = StripeBillingProduct | 'bundle' | 'coaching_plan';

export type StripeBillingProductParam = StripeBillingProduct | 'invalid';

export type CampaignTargetPlan =
  | 'premium_monthly'
  | 'premium_yearly'
  | 'coaching_monthly'
  | 'bundle_monthly';

export type CampaignBillingCurrency = 'JPY' | 'USD' | 'ANY';

export interface ActiveBillingCampaignForCheckout {
  id: string;
  name: string;
  stripe_coupon_id: string;
  billing_currency: CampaignBillingCurrency;
  target_plans: string[];
  priority: number;
  allow_with_trial: boolean;
  created_at?: string;
}

export type StripeCouponValidationResult =
  | { valid: true; couponId: string }
  | {
      valid: false;
      reason:
        | 'coupon_invalid'
        | 'coupon_currency_mismatch'
        | 'coupon_product_mismatch'
        | 'coupon_retrieve_failed';
    };

export const parseStripeBillingProduct = (
  body: string | null | undefined,
): StripeBillingProductParam => {
  if (!body?.trim()) return 'premium';
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return 'invalid';
    const record = parsed as { product?: unknown };
    if (record.product === undefined) return 'premium';
    if (record.product === 'premium' || record.product === 'coaching') return record.product;
    return 'invalid';
  } catch {
    return 'invalid';
  }
};
export type StripePlanTarget = 'monthly' | 'yearly';

export const STRIPE_MANAGED_PAYMENTS_API_VERSION = '2025-03-31.basil' as const;

/**
 * Monthly Checkout retrieves live Price IDs from stripePriceCatalog.ts because the
 * new Prices do not have lookup keys yet. After deploy, transfer the existing
 * lookup keys onto those Prices (`transfer_lookup_key=true`).
 *
 * Optional overrides:
 * - STRIPE_PRICE_ID_PREMIUM_MONTHLY_JPY / USD
 * - STRIPE_PRICE_ID_COACHING_PLAN_MONTHLY_JPY / USD
 * - STRIPE_LOOKUP_KEY_PREMIUM_MONTHLY_JPY / USD
 * - STRIPE_LOOKUP_KEY_COACHING_PLAN_MONTHLY_JPY / USD
 *
 * Yearly / App Store IAP prices are unchanged.
 */
const envLookupKey = (envName: string, fallback: string): string => {
  const raw = process.env[envName];
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : fallback;
};

export const STRIPE_PRICE_LOOKUP_KEYS = {
  premiumMonthly: envLookupKey(
    'STRIPE_LOOKUP_KEY_PREMIUM_MONTHLY_JPY',
    'jazzify_premium_monthly_jpy',
  ),
  premiumYearly: 'jazzify_premium_yearly_jpy',
  premiumMonthlyUsd: envLookupKey(
    'STRIPE_LOOKUP_KEY_PREMIUM_MONTHLY_USD',
    'jazzify_premium_monthly_usd',
  ),
  premiumYearlyUsd: 'jazzify_premium_yearly_usd',
  coachingMonthlyJpy: 'jazzify_coaching_monthly_jpy',
  coachingMonthlyUsd: 'jazzify_coaching_monthly_usd',
  coachingPlanMonthlyJpy: envLookupKey(
    'STRIPE_LOOKUP_KEY_COACHING_PLAN_MONTHLY_JPY',
    'jazzify_coaching_plan_monthly_jpy',
  ),
  coachingPlanMonthlyUsd: envLookupKey(
    'STRIPE_LOOKUP_KEY_COACHING_PLAN_MONTHLY_USD',
    'jazzify_coaching_plan_monthly_usd',
  ),
} as const;

/** Expected unit_amount for new monthly Checkout prices (JPY yen / USD cents). */
export const EXPECTED_MONTHLY_PRICE_UNIT_AMOUNT: Readonly<Record<string, number>> = {
  jazzify_premium_monthly_jpy: 2980,
  jazzify_premium_monthly_usd: 1299,
  jazzify_coaching_plan_monthly_jpy: 5980,
  jazzify_coaching_plan_monthly_usd: 3999,
};

export const isSingleCoachingPlanLookupKey = (
  lookupKey: string | null | undefined,
): boolean =>
  lookupKey === STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyJpy ||
  lookupKey === STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyUsd ||
  lookupKey === 'jazzify_coaching_plan_monthly_jpy' ||
  lookupKey === 'jazzify_coaching_plan_monthly_usd';

export const stripePlanCodeForPriceId = (priceId: string | null | undefined): string =>
  stripePriceCatalogEntry(priceId)?.planCode ?? 'unknown';

export const canonicalLookupKeyForPrice = (
  priceId: string | null | undefined,
  lookupKey: string | null | undefined,
): string | null => {
  if (typeof lookupKey === 'string' && lookupKey.length > 0) return lookupKey;
  return stripePriceCatalogEntry(priceId)?.lookupKey ?? null;
};

const LOOKUP_KEY_TO_PRODUCT_KIND: Record<string, StripeBillingProduct> = {
  jazzify_premium_monthly_jpy: 'premium',
  jazzify_premium_yearly_jpy: 'premium',
  jazzify_premium_monthly_usd: 'premium',
  jazzify_premium_yearly_usd: 'premium',
  jazzify_coaching_monthly_jpy: 'coaching',
  jazzify_coaching_monthly_usd: 'coaching',
  jazzify_coaching_plan_monthly_jpy: 'coaching',
  jazzify_coaching_plan_monthly_usd: 'coaching',
};
for (const [lookupKey, kind] of [
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthly, 'premium'],
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearly, 'premium'],
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthlyUsd, 'premium'],
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearlyUsd, 'premium'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyJpy, 'coaching'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyUsd, 'coaching'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyJpy, 'coaching'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyUsd, 'coaching'],
] as const) {
  LOOKUP_KEY_TO_PRODUCT_KIND[lookupKey] = kind;
}

const LOOKUP_KEY_TO_PLAN_CODE: Record<string, string> = {
  jazzify_premium_monthly_jpy: 'core_monthly',
  jazzify_premium_yearly_jpy: 'core_yearly',
  jazzify_premium_monthly_usd: 'core_monthly',
  jazzify_premium_yearly_usd: 'core_yearly',
  jazzify_coaching_monthly_jpy: 'coaching_monthly',
  jazzify_coaching_monthly_usd: 'coaching_monthly',
  jazzify_coaching_plan_monthly_jpy: 'coaching_plan_monthly',
  jazzify_coaching_plan_monthly_usd: 'coaching_plan_monthly',
};
for (const [lookupKey, planCode] of [
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthly, 'core_monthly'],
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearly, 'core_yearly'],
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthlyUsd, 'core_monthly'],
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearlyUsd, 'core_yearly'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyJpy, 'coaching_monthly'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyUsd, 'coaching_monthly'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyJpy, 'coaching_plan_monthly'],
  [STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyUsd, 'coaching_plan_monthly'],
] as const) {
  LOOKUP_KEY_TO_PLAN_CODE[lookupKey] = planCode;
}

export type StripePremiumCheckoutKind = 'japan_jpy' | 'global_usd_managed_payments';

export type StripeCheckoutSessionKind = StripePremiumCheckoutKind | 'coaching';

type ManagedPaymentsCheckoutSessionCreateParams = Stripe.Checkout.SessionCreateParams & {
  managed_payments?: { enabled: boolean };
};

const ACTIVE_ENTITLEMENT_STATES = new Set([
  'active',
  'payment_issue_with_access',
  'cancelled_but_active_until_end',
]);

const BLOCKING_ENTITLEMENT_STATES = new Set([
  'active',
  'payment_issue_with_access',
  'payment_issue_no_access',
  'cancelled_but_active_until_end',
]);

const BLOCKING_SUBSCRIPTION_STATUSES = new Set([
  'trial',
  'active',
  'grace',
  'billing_retry',
  'past_due',
]);

export interface StripeSubscriptionRow {
  provider: string;
  provider_subscription_id: string | null;
  plan_code: string;
  entitlement_state: string;
  status: string;
  pending_plan_code: string | null;
  pending_status: string | null;
  pending_cancel_status: string | null;
  current_period_ends_at: string | null;
  trial_used: boolean;
  billing_currency: 'JPY' | 'USD' | null;
}

export interface StripeSubscriptionItemInfo {
  itemId: string;
  priceId: string;
  productId: string | null;
  lookupKey: string | null;
  productKind: StripeBillingProduct;
  planCode: string;
  currency: 'JPY' | 'USD' | null;
  interval: 'month' | 'year' | null;
  quantity: number;
}

export interface ExtractedSubscriptionItems {
  premium: StripeSubscriptionItemInfo | null;
  coaching: StripeSubscriptionItemInfo | null;
  coachingPlan: StripeSubscriptionItemInfo | null;
}

export interface MappedSubscriptionStatus {
  status: string;
  entitlementState: string;
}

interface StripeMirrorResult {
  kind: 'premium' | 'coaching' | 'bundle' | 'coaching_plan' | 'ignored';
  userId: string | null;
  reason?: string;
}

interface ExistingSubscriptionForMirror {
  provider_updated_at: string | null;
  provider: string;
  provider_subscription_id: string | null;
  entitlement_state: string;
  trial_used: boolean;
  trial_used_at: string | null;
}

export const resolveExpectedStripeLivemode = (): boolean => {
  const explicit = process.env.STRIPE_EXPECTED_LIVEMODE?.trim();
  if (!explicit) return process.env.CONTEXT === 'production';
  if (explicit === 'true') return true;
  if (explicit === 'false') return false;
  throw new Error('Invalid STRIPE_EXPECTED_LIVEMODE value');
};

export const STRIPE_SUBSCRIPTION_EXPAND = [
  'items.data.price.product',
  'items.data.discounts',
  'schedule',
  'discounts',
] as const;

const assertStripeKeyMatchesLivemode = (key: string): void => {
  const expectedLive = resolveExpectedStripeLivemode();
  const isLiveKey = key.startsWith('sk_live_') || key.startsWith('rk_live_');
  const isTestKey = key.startsWith('sk_test_') || key.startsWith('rk_test_');
  if ((expectedLive && isTestKey) || (!expectedLive && isLiveKey)) {
    throw new Error('Stripe key livemode does not match STRIPE_EXPECTED_LIVEMODE');
  }
};

export const getStripeClient = (): Stripe => {
  const key = ensureEnv('STRIPE_SECRET_KEY');
  assertStripeKeyMatchesLivemode(key);
  return new Stripe(key, { apiVersion: '2023-10-16' });
};

export const assertStripeResourceLivemode = (livemode: boolean, resourceName: string): void => {
  if (livemode !== resolveExpectedStripeLivemode()) {
    throw new Error(`${resourceName} livemode does not match deployment mode`);
  }
};

export const resolveCoachingBillingCurrency = (input: {
  billing_currency?: string | null;
  preferred_locale?: string | null;
}): 'JPY' | 'USD' => {
  if (input.billing_currency === 'USD') return 'USD';
  if (input.billing_currency === 'JPY') return 'JPY';
  return isNonJapaneseLocale(input.preferred_locale) ? 'USD' : 'JPY';
};

export const stripeCoachingLookupKeyForCurrency = (currency: 'JPY' | 'USD'): string =>
  currency === 'USD'
    ? STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyUsd
    : STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyJpy;

export const stripeCoachingPlanLookupKeyForCurrency = (currency: 'JPY' | 'USD'): string =>
  currency === 'USD'
    ? STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyUsd
    : STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyJpy;

export const stripePremiumLookupKeyForCurrency = (
  target: StripePlanTarget,
  currency: 'JPY' | 'USD',
): string => {
  if (currency === 'USD') {
    return target === 'yearly'
      ? STRIPE_PRICE_LOOKUP_KEYS.premiumYearlyUsd
      : STRIPE_PRICE_LOOKUP_KEYS.premiumMonthlyUsd;
  }
  return target === 'yearly'
    ? STRIPE_PRICE_LOOKUP_KEYS.premiumYearly
    : STRIPE_PRICE_LOOKUP_KEYS.premiumMonthly;
};

export const stripeLookupKeyForPlan = (
  productKind: StripeProductKind,
  target: StripePlanTarget = 'monthly',
  billingCurrency: 'JPY' | 'USD' = 'JPY',
): string => {
  if (productKind === 'coaching_plan' || productKind === 'bundle') {
    return stripeCoachingPlanLookupKeyForCurrency(billingCurrency);
  }
  if (productKind === 'coaching') {
    return stripeCoachingLookupKeyForCurrency(billingCurrency);
  }
  return stripePremiumLookupKeyForCurrency(target, billingCurrency);
};

export const stripeGlobalPremiumCheckoutEnabled = (
  env: Record<string, string | undefined> = process.env,
): boolean => env.STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT === 'true';

export const resolvePremiumCheckoutKind = (
  _productKind: StripeProductKind,
  isJapanEligible: boolean,
  env: Record<string, string | undefined> = process.env,
): StripeCheckoutSessionKind | 'ineligible' => {
  if (isJapanEligible) return 'japan_jpy';
  if (stripeGlobalPremiumCheckoutEnabled(env)) return 'global_usd_managed_payments';
  return 'ineligible';
};

export const assertUsdPriceEligibleForManagedPayments = (price: Stripe.Price): void => {
  if (price.currency.toLowerCase() !== 'usd') {
    throw new Error('Managed Payments USD checkout requires a USD price');
  }
  if (price.tax_behavior !== 'inclusive') {
    throw new Error(
      'Managed Payments USD checkout requires tax_behavior=inclusive on the Stripe price',
    );
  }
};

export const resolveCampaignTargetPlan = (
  productKind: StripeProductKind,
  planTarget: StripePlanTarget = 'monthly',
): CampaignTargetPlan => {
  if (productKind === 'bundle' || productKind === 'coaching_plan') return 'bundle_monthly';
  if (productKind === 'coaching') return 'coaching_monthly';
  return planTarget === 'yearly' ? 'premium_yearly' : 'premium_monthly';
};

/** Coaching plan monthly lookup keys eligible for the Jan 2027 campaign coupon. */
export const COACHING_PLAN_CAMPAIGN_LOOKUP_KEYS = [
  'jazzify_coaching_plan_monthly_jpy',
  'jazzify_coaching_plan_monthly_usd',
  STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyJpy,
  STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyUsd,
] as const;

/**
 * Campaign coupon lookup is only for Coaching plan monthly prices.
 * The Stripe coupon is product-level; applying it to retired coaching add-on
 * prices on the same product would incorrectly zero those add-ons.
 */
export const shouldApplyCoachingPlanCampaignCoupon = (input: {
  productKind: StripeProductKind;
  lookupKey: string;
}): boolean => {
  if (input.productKind !== 'coaching_plan' && input.productKind !== 'bundle') {
    return false;
  }
  return (COACHING_PLAN_CAMPAIGN_LOOKUP_KEYS as readonly string[]).includes(input.lookupKey);
};

export const selectBestBillingCampaignRow = (
  rows: readonly ActiveBillingCampaignForCheckout[],
  targetPlan: CampaignTargetPlan,
  currency: 'JPY' | 'USD',
  willApplyTrial: boolean,
): ActiveBillingCampaignForCheckout | null => {
  const candidates = rows.filter(
    (row) =>
      row.stripe_coupon_id.trim().length > 0 &&
      row.target_plans.includes(targetPlan) &&
      (row.billing_currency === currency || row.billing_currency === 'ANY') &&
      (!willApplyTrial || row.allow_with_trial),
  );
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aExact = a.billing_currency === currency ? 0 : 1;
    const bExact = b.billing_currency === currency ? 0 : 1;
    if (aExact !== bExact) return aExact - bExact;
    const aTime = a.created_at ? Date.parse(a.created_at) : 0;
    const bTime = b.created_at ? Date.parse(b.created_at) : 0;
    return bTime - aTime;
  });

  return candidates[0] ?? null;
};

export const findActiveBillingCampaign = async (
  supabase: SupabaseClient,
  input: {
    targetPlan: CampaignTargetPlan;
    currency: 'JPY' | 'USD';
    willApplyTrial: boolean;
    nowIso?: string;
  },
): Promise<ActiveBillingCampaignForCheckout | null> => {
  const nowIso = input.nowIso ?? new Date().toISOString();
  const { data, error } = await supabase
    .from('billing_campaigns')
    .select(
      'id, name, stripe_coupon_id, billing_currency, target_plans, priority, allow_with_trial, created_at, ends_at',
    )
    .eq('is_active', true)
    .lte('starts_at', nowIso)
    .order('priority', { ascending: true })
    .order('created_at', { ascending: false });

  if (error || !Array.isArray(data)) return null;

  const nowMs = Date.parse(nowIso);
  const validRows: ActiveBillingCampaignForCheckout[] = [];
  for (const row of data) {
    if (row.ends_at != null && Date.parse(String(row.ends_at)) <= nowMs) {
      continue;
    }
    const billingCurrency: CampaignBillingCurrency =
      row.billing_currency === 'JPY' || row.billing_currency === 'USD'
        ? row.billing_currency
        : 'ANY';
    const targetPlans = Array.isArray(row.target_plans)
      ? row.target_plans.filter((item): item is string => typeof item === 'string')
      : [];
    if (typeof row.id !== 'string' || typeof row.stripe_coupon_id !== 'string') continue;
    validRows.push({
      id: row.id,
      name: typeof row.name === 'string' ? row.name : '',
      stripe_coupon_id: row.stripe_coupon_id.trim(),
      billing_currency: billingCurrency,
      target_plans: targetPlans,
      priority: typeof row.priority === 'number' ? row.priority : 0,
      allow_with_trial: row.allow_with_trial !== false,
      created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
    });
  }

  return selectBestBillingCampaignRow(
    validRows,
    input.targetPlan,
    input.currency,
    input.willApplyTrial,
  );
};

export const validateStripeCouponForCheckout = async (
  stripe: Stripe,
  couponId: string,
  currency: 'JPY' | 'USD',
  productIds: readonly (string | null | undefined)[],
): Promise<StripeCouponValidationResult> => {
  const trimmed = couponId.trim();
  if (!trimmed) return { valid: false, reason: 'coupon_invalid' };

  try {
    const coupon = await stripe.coupons.retrieve(trimmed, {
      expand: ['applies_to'],
    });
    if (!coupon.valid) {
      return { valid: false, reason: 'coupon_invalid' };
    }
    const campaignAmountCheck = assertJan2027CampaignCouponAmount(trimmed, coupon);
    if (campaignAmountCheck) return campaignAmountCheck;
    if (
      typeof coupon.amount_off === 'number' &&
      coupon.currency &&
      coupon.currency.toUpperCase() !== currency
    ) {
      return { valid: false, reason: 'coupon_currency_mismatch' };
    }
    const restrictedProducts = coupon.applies_to?.products;
    if (Array.isArray(restrictedProducts) && restrictedProducts.length > 0) {
      const targetProducts = productIds.filter(
        (id): id is string => typeof id === 'string' && id.length > 0,
      );
      const matchesAny = targetProducts.some((id) => restrictedProducts.includes(id));
      if (!matchesAny) {
        return { valid: false, reason: 'coupon_product_mismatch' };
      }
    }
    return { valid: true, couponId: coupon.id };
  } catch {
    return { valid: false, reason: 'coupon_retrieve_failed' };
  }
};

const JAN2027_CAMPAIGN_COUPON_AMOUNT_OFF: Readonly<Record<string, { currency: 'JPY' | 'USD'; amountOff: number }>> = {
  jazzify_2027_coaching_first1_500_jpy_20270131: { currency: 'JPY', amountOff: 5480 },
  jazzify_2027_coaching_first1_499_usd_20270131: { currency: 'USD', amountOff: 3500 },
};

/**
 * Re-attach a campaign coupon when a 7-day trial's $0 invoice consumed a `once`
 * (or repeating-1-month) discount before the first paid invoice.
 * Safe to call repeatedly: no-ops when the coupon is already on the subscription
 * or a paid invoice already received it.
 */
export const ensureCampaignCouponOnFirstPaidInvoice = async (
  stripe: Stripe,
  subscriptionId: string,
): Promise<'kept' | 'reattached' | 'skipped'> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: ['discounts', 'latest_invoice'],
  });
  const couponId = subscription.metadata?.applied_coupon_id?.trim() ?? '';
  if (!couponId) return 'skipped';
  if (subscription.status !== 'trialing' && subscription.status !== 'active') {
    return 'skipped';
  }

  const discounts = Array.isArray(subscription.discounts) ? subscription.discounts : [];
  const hasCoupon = discounts.some((entry) => {
    if (typeof entry === 'string') return false;
    const coupon = entry.coupon;
    if (typeof coupon === 'string') return coupon === couponId;
    return coupon?.id === couponId;
  });
  if (hasCoupon) return 'kept';

  const invoices = await stripe.invoices.list({
    subscription: subscriptionId,
    limit: 10,
  });
  const paidInvoiceAlreadyDiscounted = invoices.data.some((invoice) => {
    if ((invoice.amount_paid ?? 0) <= 0 && (invoice.total ?? 0) <= 0) return false;
    const invoiceDiscounts = Array.isArray(invoice.discounts) ? invoice.discounts : [];
    const matchedCoupon = invoiceDiscounts.some((entry) => {
      if (typeof entry === 'string') return false;
      const coupon = entry.coupon;
      if (typeof coupon === 'string') return coupon === couponId;
      return coupon?.id === couponId;
    });
    const paidWithDiscount =
      (invoice.total_discount_amounts ?? []).length > 0 && (invoice.amount_paid ?? 0) > 0;
    return matchedCoupon || paidWithDiscount;
  });
  if (paidInvoiceAlreadyDiscounted) return 'skipped';

  if (subscription.status !== 'trialing') return 'skipped';

  await stripe.subscriptions.update(subscriptionId, {
    discounts: [{ coupon: couponId }],
  });
  return 'reattached';
};

export const assertJan2027CampaignCouponAmount = (
  couponId: string,
  coupon: Pick<Stripe.Coupon, 'amount_off' | 'currency' | 'duration' | 'duration_in_months'>,
): StripeCouponValidationResult | null => {
  const expected = JAN2027_CAMPAIGN_COUPON_AMOUNT_OFF[couponId];
  if (!expected) return null;
  if (coupon.amount_off !== expected.amountOff) {
    return { valid: false, reason: 'coupon_invalid' };
  }
  if ((coupon.currency ?? '').toUpperCase() !== expected.currency) {
    return { valid: false, reason: 'coupon_currency_mismatch' };
  }
  if (coupon.duration === 'repeating' && coupon.duration_in_months != null && coupon.duration_in_months !== 1) {
    return { valid: false, reason: 'coupon_invalid' };
  }
  if (coupon.duration !== 'once' && coupon.duration !== 'repeating') {
    return { valid: false, reason: 'coupon_invalid' };
  }
  return null;
};

export interface BuildCheckoutSessionInput {
  customerId: string;
  userId: string;
  checkoutIntentId: string;
  productKind: StripeProductKind;
  lookupKey: string;
  priceId: string;
  secondaryPriceId?: string | null;
  secondaryLookupKey?: string | null;
  appliedCouponId?: string | null;
  campaignId?: string | null;
  allowPromotionCodes?: boolean;
  siteUrl: string;
  trialAlreadyUsed: boolean;
  /**
   * When set, controls whether `trial_period_days: 7` is applied.
   * Defaults to first-time Coaching plan (`coaching_plan` / `bundle`) only.
   * Standalone Premium never receives a trial from this path.
   */
  applyTrial?: boolean;
  sessionKind: StripeCheckoutSessionKind;
  checkoutLocale?: AppLocale | null;
}

export const buildStripeCheckoutSessionCreateParams = (
  input: BuildCheckoutSessionInput,
): ManagedPaymentsCheckoutSessionCreateParams => {
  const isCoachingPlanCheckout =
    input.productKind === 'bundle' || input.productKind === 'coaching_plan';

  const subscriptionDescription = isCoachingPlanCheckout
    ? input.secondaryPriceId
      ? 'Jazzify Library + Lesson bundle subscription'
      : 'Jazzify Library + Lesson subscription'
    : input.productKind === 'coaching'
      ? 'Jazzify Lesson add-on subscription'
      : 'Jazzify Library subscription';

  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = input.secondaryPriceId
    ? [
        { price: input.priceId, quantity: 1 },
        { price: input.secondaryPriceId, quantity: 1 },
      ]
    : [{ price: input.priceId, quantity: 1 }];

  const sharedMetadata: Record<string, string> = {
    checkout_intent_id: input.checkoutIntentId,
    user_id: input.userId,
    product_kind: input.productKind,
    price_lookup_key: input.lookupKey,
  };
  if (input.secondaryLookupKey) {
    sharedMetadata.coaching_price_lookup_key = input.secondaryLookupKey;
  }
  if (input.campaignId) {
    sharedMetadata.campaign_id = input.campaignId;
  }
  if (input.appliedCouponId) {
    sharedMetadata.applied_coupon_id = input.appliedCouponId;
  }

  // Default: first-time Premium + Coaching (Coaching plan) only.
  const applyTrial =
    input.applyTrial !== undefined
      ? input.applyTrial
      : isCoachingPlanCheckout && !input.trialAlreadyUsed;

  const sessionConfig: ManagedPaymentsCheckoutSessionCreateParams = {
    customer: input.customerId,
    mode: 'subscription',
    line_items: lineItems,
    success_url: `${input.siteUrl}/main#account?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.siteUrl}/main#account`,
    client_reference_id: input.userId,
    metadata: sharedMetadata,
    ...(input.checkoutLocale ? { locale: LOCALE_CONFIGS[input.checkoutLocale].stripeLocale } : {}),
    subscription_data: {
      metadata: sharedMetadata,
      description: subscriptionDescription,
      ...(applyTrial ? { trial_period_days: 7 } : {}),
    },
  };

  // Stripe Checkout forbids specifying both discounts and allow_promotion_codes.
  if (input.appliedCouponId) {
    sessionConfig.discounts = [{ coupon: input.appliedCouponId }];
  } else if (input.allowPromotionCodes !== false) {
    sessionConfig.allow_promotion_codes = true;
  }

  if (input.sessionKind === 'global_usd_managed_payments') {
    sessionConfig.managed_payments = { enabled: true };
    return sessionConfig;
  }

  if (input.sessionKind === 'japan_jpy') {
    sessionConfig.billing_address_collection = 'required';
  }

  if (jpyCheckoutAutomaticTaxEnabled()) {
    sessionConfig.automatic_tax = { enabled: true };
    sessionConfig.customer_update = { address: 'auto' };
  }

  return sessionConfig;
};

const isManagedPaymentsDiscountUnsupportedError = (error: unknown): boolean => {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { type?: unknown; message?: unknown; param?: unknown };
  const message = typeof record.message === 'string' ? record.message.toLowerCase() : '';
  const param = typeof record.param === 'string' ? record.param.toLowerCase() : '';
  const isInvalidRequest =
    record.type === 'StripeInvalidRequestError' || record.type === 'invalid_request_error';
  if (!isInvalidRequest) return false;
  return (
    param.includes('discount') ||
    param.includes('allow_promotion_codes') ||
    message.includes('discount') ||
    message.includes('allow_promotion_codes') ||
    message.includes('managed_payments')
  );
};

export class StripeDiscountUnavailableError extends Error {
  constructor(message = 'Displayed campaign discount could not be applied to checkout.') {
    super(message);
    this.name = 'StripeDiscountUnavailableError';
  }
}

export const createStripeCheckoutSessionOnStripe = async (
  stripe: Stripe,
  sessionConfig: ManagedPaymentsCheckoutSessionCreateParams,
  sessionKind: StripeCheckoutSessionKind,
  options?: { onDiscountFallback?: () => void },
): Promise<Stripe.Checkout.Session> => {
  if (sessionKind === 'global_usd_managed_payments') {
    try {
      return await stripe.checkout.sessions.create(sessionConfig, {
        apiVersion: STRIPE_MANAGED_PAYMENTS_API_VERSION,
      });
    } catch (error) {
      if (isManagedPaymentsDiscountUnsupportedError(error)) {
        // Never silently proceed to full-price checkout when a displayed campaign discount fails.
        if (sessionConfig.discounts != null && sessionConfig.discounts.length > 0) {
          throw new StripeDiscountUnavailableError();
        }
        if (sessionConfig.allow_promotion_codes === true) {
          const fallbackConfig: ManagedPaymentsCheckoutSessionCreateParams = {
            ...sessionConfig,
          };
          delete fallbackConfig.allow_promotion_codes;
          options?.onDiscountFallback?.();
          return stripe.checkout.sessions.create(fallbackConfig, {
            apiVersion: STRIPE_MANAGED_PAYMENTS_API_VERSION,
          });
        }
      }
      throw error;
    }
  }
  return stripe.checkout.sessions.create(sessionConfig);
};

export const stripeProductKindForLookupKey = (
  lookupKey: string | null,
): StripeBillingProduct | null => {
  if (!lookupKey) return null;
  return LOOKUP_KEY_TO_PRODUCT_KIND[lookupKey] ?? null;
};

export const stripePlanCodeForLookupKey = (lookupKey: string | null): string => {
  if (!lookupKey) return 'unknown';
  return LOOKUP_KEY_TO_PLAN_CODE[lookupKey] ?? 'unknown';
};

export const stripePlanTargetForPlanCode = (planCode: string): StripePlanTarget =>
  planCode === 'core_yearly' ? 'yearly' : 'monthly';

const toIsoStringOrNull = (unixSeconds: number | null | undefined): string | null => {
  if (typeof unixSeconds !== 'number') return null;
  return new Date(unixSeconds * 1000).toISOString();
};

const normalizeCurrency = (currency: string | null | undefined): 'JPY' | 'USD' | null => {
  const upper = currency?.toUpperCase();
  return upper === 'JPY' || upper === 'USD' ? upper : null;
};

const normalizeInterval = (interval: string | null | undefined): 'month' | 'year' | null =>
  interval === 'month' || interval === 'year' ? interval : null;

export const isActiveEntitlementState = (entitlementState: string | null | undefined): boolean =>
  entitlementState != null && ACTIVE_ENTITLEMENT_STATES.has(entitlementState);

export const isBlockingEntitlementState = (
  entitlementState: string | null | undefined,
  status?: string | null | undefined,
): boolean => {
  if (entitlementState === 'expired') return false;
  if (entitlementState != null && BLOCKING_ENTITLEMENT_STATES.has(entitlementState)) {
    return true;
  }
  return status != null && BLOCKING_SUBSCRIPTION_STATUSES.has(status);
};

const JAPAN_COUNTRY_CODES = new Set(['JP', 'JPN', 'JAPAN']);

const isJapanCountryCode = (country: string | null | undefined): boolean | null => {
  const normalized = country?.trim().toUpperCase();
  if (!normalized) return null;
  return JAPAN_COUNTRY_CODES.has(normalized);
};

export interface JapanStripeEligibilityInput {
  country?: string | null;
  geoCountry?: string | null;
  billing_currency?: string | null;
  preferred_locale?: string | null;
}

export const isJapanStripeEligible = (profile: JapanStripeEligibilityInput): boolean => {
  if (profile.billing_currency === 'USD') return false;

  const profileCountryIsJapan = isJapanCountryCode(profile.country);
  if (profileCountryIsJapan === false) return false;

  const geoCountryIsJapan =
    profileCountryIsJapan === null ? isJapanCountryCode(profile.geoCountry) : null;
  if (geoCountryIsJapan === false) return false;

  // Allow explicitly synced Japan + JPY accounts even when display language is English.
  if (profileCountryIsJapan === true && profile.billing_currency === 'JPY') {
    return true;
  }

  if (isNonJapaneseLocale(profile.preferred_locale)) return false;

  return (
    profileCountryIsJapan === true ||
    geoCountryIsJapan === true ||
    profile.billing_currency === 'JPY' ||
    profile.preferred_locale === 'ja'
  );
};

export type CheckoutRegionBlockCode =
  | 'region_mismatch_use_japan'
  | 'region_mismatch_use_global'
  | 'unsupported_region_tax';

const CHECKOUT_REGION_BLOCK_COPY: Record<
  CheckoutRegionBlockCode,
  { messageJa: string; messageEn: string }
> = {
  region_mismatch_use_japan: {
    messageJa:
      'アクセス元は日本ですが、アカウントの居住国または課金通貨が海外向け（USD）になっています。下のボタンまたはアカウント設定から現在の地域（日本 / JPY）に合わせてからもう一度お試しください。',
    messageEn:
      'You appear to be in Japan, but your account region or billing currency is set for global (USD) checkout. Sync your region to Japan (JPY) using the button below or in Account settings, then try again.',
  },
  region_mismatch_use_global: {
    messageJa:
      'アクセス元が日本以外ですが、アカウントの居住国または課金通貨が日本向け（JPY）になっています。下のボタンまたはアカウント設定から現在の地域（USD）に合わせてからもう一度お試しください。VPN をご利用の場合はオフにしてお試しください。',
    messageEn:
      'You appear to be outside Japan, but your account region or billing currency is set for Japan (JPY) checkout. Sync your region to your current location (USD) using the button below or in Account settings, then try again. If you use a VPN, try turning it off.',
  },
  unsupported_region_tax: UNSUPPORTED_WEB_CHECKOUT_REGION_COPY,
};

interface SalesBlock {
  code:
    | 'japan_library_only_unavailable'
    | 'overseas_lesson_unavailable'
    | 'sales_region_unconfirmed'
    | 'region_mismatch_use_japan';
  messageJa: string;
  messageEn: string;
}

/** 地域ごとの販売プランと合わない新規申込を止める。null なら申し込める。 */
export const salesBlockForCheckout = (
  salesPlan: SalesPlan | null,
  requested: SalesPlan,
  isUsdCheckout: boolean,
): SalesBlock | null => {
  if (salesPlan === null) {
    return {
      code: 'sales_region_unconfirmed',
      messageJa: 'お住まいの地域を確認できないため、お申し込みいただけません。アカウント設定で地域を確認してください。',
      messageEn: 'We could not confirm your region, so checkout is unavailable. Please check your region in Account settings.',
    };
  }
  if (salesPlan !== requested) {
    return requested === 'library'
      ? {
          code: 'japan_library_only_unavailable',
          messageJa: '日本ではライブラリ単体プランにお申し込みいただけません。',
          messageEn: 'Library-only subscriptions are not available in Japan.',
        }
      : {
          code: 'overseas_lesson_unavailable',
          messageJa: '日本国外ではレッスンプランにお申し込みいただけません。',
          messageEn: 'The Lesson plan is only available in Japan.',
        };
  }
  if (salesPlan === 'lesson' && isUsdCheckout) {
    return { code: 'region_mismatch_use_japan', ...CHECKOUT_REGION_BLOCK_COPY.region_mismatch_use_japan };
  }
  return null;
};

const hasExplicitProfileRegionOrCurrency = (profile: JapanStripeEligibilityInput): boolean =>
  isJapanCountryCode(profile.country) !== null ||
  profile.billing_currency === 'JPY' ||
  profile.billing_currency === 'USD';

export const profileIndicatesJapanCheckout = (profile: JapanStripeEligibilityInput): boolean => {
  if (isJapanCountryCode(profile.country) === true || profile.billing_currency === 'JPY') {
    return true;
  }
  if (hasExplicitProfileRegionOrCurrency(profile)) {
    return false;
  }
  return profile.preferred_locale === 'ja';
};

export const profileIndicatesGlobalCheckout = (profile: JapanStripeEligibilityInput): boolean => {
  if (profile.billing_currency === 'USD') return true;
  if (isJapanCountryCode(profile.country) === false) return true;
  if (hasExplicitProfileRegionOrCurrency(profile)) {
    return false;
  }
  return isNonJapaneseLocale(profile.preferred_locale);
};

export type CheckoutRegionDecision =
  | {
      action: 'block';
      code: CheckoutRegionBlockCode;
      messageJa: string;
      messageEn: string;
    }
  | {
      action: 'allow';
      japanEligible: boolean;
      checkoutKind: StripeCheckoutSessionKind | 'ineligible';
    };

export const resolveCheckoutRegionDecision = (
  profile: JapanStripeEligibilityInput,
  geoCountry: string | null | undefined,
  productKind: StripeProductKind,
  env: Record<string, string | undefined> = process.env,
): CheckoutRegionDecision => {
  const geoJapan = isJapanCountryCode(geoCountry);
  const geoKnownNonJapan =
    geoCountry != null && geoCountry.trim() !== '' && geoJapan === false;
  const countryEnv: ManagedPaymentsCountryEnvOverrides = env;

  if (geoKnownNonJapan && !isManagedPaymentsTaxSupportedCountry(geoCountry, countryEnv)) {
    const copy = CHECKOUT_REGION_BLOCK_COPY.unsupported_region_tax;
    return { action: 'block', code: 'unsupported_region_tax', ...copy };
  }

  const profileCountryIsJapan = isJapanCountryCode(profile.country);
  if (
    !geoCountry?.trim() &&
    profileCountryIsJapan === false &&
    !isManagedPaymentsTaxSupportedCountry(profile.country, countryEnv)
  ) {
    const copy = CHECKOUT_REGION_BLOCK_COPY.unsupported_region_tax;
    return { action: 'block', code: 'unsupported_region_tax', ...copy };
  }

  if (geoJapan === true && profileIndicatesGlobalCheckout(profile)) {
    const copy = CHECKOUT_REGION_BLOCK_COPY.region_mismatch_use_japan;
    return { action: 'block', code: 'region_mismatch_use_japan', ...copy };
  }

  if (geoKnownNonJapan && profileIndicatesJapanCheckout(profile)) {
    const copy = CHECKOUT_REGION_BLOCK_COPY.region_mismatch_use_global;
    return { action: 'block', code: 'region_mismatch_use_global', ...copy };
  }

  const japanEligible = isJapanStripeEligible({ ...profile, geoCountry });
  const checkoutKind = resolvePremiumCheckoutKind(productKind, japanEligible, env);

  if (
    checkoutKind === 'global_usd_managed_payments' &&
    profileCountryIsJapan === false &&
    !isManagedPaymentsTaxSupportedCountry(profile.country, countryEnv)
  ) {
    const copy = CHECKOUT_REGION_BLOCK_COPY.region_mismatch_use_global;
    return { action: 'block', code: 'region_mismatch_use_global', ...copy };
  }

  return { action: 'allow', japanEligible, checkoutKind };
};

export const premiumCheckoutKindFromLookupKey = (
  lookupKey: string | null | undefined,
): StripePremiumCheckoutKind | null => {
  if (!lookupKey) return null;
  const lower = lookupKey.toLowerCase();
  if (lower.includes('jpy')) return 'japan_jpy';
  if (lower.includes('usd')) return 'global_usd_managed_payments';
  return null;
};

export const evaluateCompletedCheckoutRegion = (
  sessionKind: StripePremiumCheckoutKind,
  billingCountry: string | null | undefined,
  cardCountry: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): CheckoutRegionBlockCode | null => {
  const billingJapan = isJapanCountryCode(billingCountry);
  const cardJapan = isJapanCountryCode(cardCountry);

  if (sessionKind === 'japan_jpy') {
    if (billingJapan === false) return 'region_mismatch_use_global';
    if (billingJapan !== true && cardJapan === false) return 'region_mismatch_use_global';
    return null;
  }

  if (billingJapan === true || cardJapan === true) {
    return 'region_mismatch_use_japan';
  }

  const normalizedBilling = normalizeIsoCountryCode(billingCountry);
  if (normalizedBilling && !isManagedPaymentsTaxSupportedCountry(normalizedBilling, env)) {
    return 'unsupported_region_tax';
  }

  const normalizedCard = normalizeIsoCountryCode(cardCountry);
  if (!normalizedBilling && normalizedCard && !isManagedPaymentsTaxSupportedCountry(normalizedCard, env)) {
    return 'unsupported_region_tax';
  }

  return null;
};

const paymentMethodCardCountry = (
  paymentMethod: Stripe.PaymentMethod | string | null | undefined,
): string | null => {
  if (paymentMethod == null || typeof paymentMethod === 'string') return null;
  if (paymentMethod.type !== 'card' || paymentMethod.card == null) return null;
  return paymentMethod.card.country ?? null;
};

const resolvePaymentIntentIdFromCheckoutSession = async (
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<string | null> => {
  const directRef = session.payment_intent;
  const directId = typeof directRef === 'string' ? directRef : directRef?.id ?? null;
  if (directId) return directId;

  const invoiceRef = session.invoice;
  let invoiceId: string | null =
    typeof invoiceRef === 'string' ? invoiceRef : invoiceRef?.id ?? null;

  if (!invoiceId) {
    const subscriptionId = subscriptionIdFromCheckoutSession(session);
    if (subscriptionId) {
      try {
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        const latestInvoice = sub.latest_invoice;
        invoiceId =
          typeof latestInvoice === 'string' ? latestInvoice : latestInvoice?.id ?? null;
      } catch {
        invoiceId = null;
      }
    }
  }

  if (!invoiceId) return null;

  try {
    const invoice = await stripe.invoices.retrieve(invoiceId);
    const invPi = invoice.payment_intent;
    return typeof invPi === 'string' ? invPi : invPi?.id ?? null;
  } catch {
    return null;
  }
};

export const extractCheckoutSessionCountries = async (
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<{ billingCountry: string | null; cardCountry: string | null }> => {
  const billingCountry = session.customer_details?.address?.country ?? null;
  let cardCountry: string | null = null;

  const subscriptionRef = session.subscription;
  const subscriptionId =
    typeof subscriptionRef === 'string' ? subscriptionRef : subscriptionRef?.id ?? null;

  if (subscriptionId) {
    const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
      expand: ['default_payment_method'],
    });
    const defaultPm = subscription.default_payment_method;
    cardCountry = paymentMethodCardCountry(
      defaultPm as Stripe.PaymentMethod | string | null | undefined,
    );
  }

  if (cardCountry == null) {
    const paymentIntentId = await resolvePaymentIntentIdFromCheckoutSession(stripe, session);
    if (paymentIntentId) {
      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
        expand: ['payment_method'],
      });
      cardCountry = paymentMethodCardCountry(
        paymentIntent.payment_method as Stripe.PaymentMethod | string | null | undefined,
      );
    }
  }

  return { billingCountry, cardCountry };
};

export const subscriptionIdFromCheckoutSession = (
  session: Pick<Stripe.Checkout.Session, 'subscription'>,
): string | null => {
  const subscription = session.subscription;
  if (typeof subscription === 'string') return subscription;
  return subscription?.id ?? null;
};

export interface StripeRollbackResult {
  subscriptionCancelled: boolean;
  cancelError: string | null;
  refunded: boolean;
  refundError: string | null;
  paymentIntentId: string | null;
}

export const rollbackStripeCheckoutRegionMismatch = async (
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<StripeRollbackResult> => {
  const subscriptionId = subscriptionIdFromCheckoutSession(session);
  const paymentIntentId =
    session.payment_status === 'paid'
      ? await resolvePaymentIntentIdFromCheckoutSession(stripe, session)
      : null;

  let subscriptionCancelled = false;
  let cancelError: string | null = null;
  if (subscriptionId) {
    try {
      await stripe.subscriptions.cancel(subscriptionId);
      subscriptionCancelled = true;
    } catch (error) {
      cancelError = error instanceof Error ? error.message.slice(0, 200) : 'cancel_failed';
    }
  }

  let refunded = false;
  let refundError: string | null = null;
  if (paymentIntentId) {
    try {
      const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
      if (typeof paymentIntent.amount_received === 'number' && paymentIntent.amount_received > 0) {
        await stripe.refunds.create({ payment_intent: paymentIntentId });
        refunded = true;
      }
    } catch (error) {
      refundError = error instanceof Error ? error.message.slice(0, 200) : 'refund_failed';
    }
  }

  return {
    subscriptionCancelled,
    cancelError,
    refunded,
    refundError,
    paymentIntentId,
  };
};

export interface JapanCoachingPurchaseInput {
  country?: string | null;
  geoCountry?: string | null;
}

/** @deprecated Coaching checkout is global; kept for legacy callers/tests. */
export const isJapanCoachingPurchaseEligible = (input: JapanCoachingPurchaseInput): boolean =>
  isJapanCountryCode(input.country) === true && isJapanCountryCode(input.geoCountry) === true;

/** Global coaching Stripe checkout (Premium required; currency selects price). */
export const isGlobalCoachingCheckoutEligible = (): boolean => true;

export const isBlankProfileCountry = (country: string | null | undefined): boolean =>
  country == null || country.trim() === '';

/**
 * JPY Premium and coaching prices are tax-inclusive. Stripe Tax stays off
 * unless STRIPE_JPY_AUTOMATIC_TAX=true.
 */
export const jpyCheckoutAutomaticTaxEnabled = (
  env: Record<string, string | undefined> = process.env,
): boolean => env.STRIPE_JPY_AUTOMATIC_TAX === 'true';

export interface CoachingPremiumSubscriptionRow {
  provider?: string | null;
  status: string | null;
  entitlement_state: string | null;
  pending_cancel_status: string | null;
}

/**
 * Same paid-Premium rule as billing-status can_start_coaching.
 * A subscriptions row wins. With no row, only lemon_subscription_status
 * 'active' counts. 'on_trial' does not.
 * Apple IAP premium subscribers cannot add a separate Web Stripe coaching plan.
 */
export const hasPaidPremiumForCoaching = (input: {
  subscription: CoachingPremiumSubscriptionRow | null;
  lemonSubscriptionStatus?: string | null;
}): boolean => {
  if (input.subscription) {
    if (input.subscription.provider === 'apple') {
      return false;
    }
    return (
      input.subscription.status === 'active' &&
      input.subscription.entitlement_state === 'active' &&
      input.subscription.pending_cancel_status == null
    );
  }
  return input.lemonSubscriptionStatus === 'active';
};

export type ClaimBlankJapanCountryResult =
  | { ok: true; country: string; claimed: boolean }
  | { ok: false; reason: 'geo_not_japan' | 'update_failed' };

/**
 * Service-role write. Sets country to JP only when it is blank and the
 * request geo is Japan. An existing country is never overwritten.
 */
export const claimBlankJapanCountry = async (
  supabase: SupabaseClient,
  userId: string,
  currentCountry: string | null | undefined,
  geoCountry: string | null | undefined,
): Promise<ClaimBlankJapanCountryResult> => {
  if (!isBlankProfileCountry(currentCountry)) {
    return { ok: true, country: (currentCountry ?? '').trim(), claimed: false };
  }
  if (isJapanCountryCode(geoCountry) !== true) {
    return { ok: false, reason: 'geo_not_japan' };
  }

  const baseUpdate = supabase.from('profiles').update({ country: 'JP' }).eq('id', userId);
  const filteredUpdate =
    currentCountry == null ? baseUpdate.is('country', null) : baseUpdate.eq('country', currentCountry);
  const { data, error } = await filteredUpdate.select('country').maybeSingle();
  if (!error && data?.country === 'JP') {
    return { ok: true, country: 'JP', claimed: true };
  }
  if (error) {
    return { ok: false, reason: 'update_failed' };
  }

  const { data: fresh, error: freshError } = await supabase
    .from('profiles')
    .select('country')
    .eq('id', userId)
    .maybeSingle();
  if (freshError || typeof fresh?.country !== 'string' || isBlankProfileCountry(fresh.country)) {
    return { ok: false, reason: 'update_failed' };
  }
  return { ok: true, country: fresh.country, claimed: false };
};

export type SyncBillingRegionResult =
  | {
      ok: true;
      country: string;
      billingCurrency: 'JPY' | 'USD';
      checkoutSupported: boolean;
    }
  | {
      ok: false;
      statusCode: 400 | 409 | 500;
      reason:
        | 'geo_unavailable'
        | 'active_subscription_exists'
        | 'lemon_history_currency_locked'
        | 'profile_not_found'
        | 'update_failed';
      messageJa: string;
      messageEn: string;
    };

/**
 * Service-role write. Syncs profile `country` and `billing_currency` to the
 * verified request geo country when the user has no active subscription and
 * no conflicting Lemon billing history.
 */
export const syncUserBillingRegion = async (
  supabase: SupabaseClient,
  userId: string,
  geoCountry: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): Promise<SyncBillingRegionResult> => {
  const targetCountry = normalizeIsoCountryCode(geoCountry);
  if (!targetCountry) {
    return {
      ok: false,
      statusCode: 400,
      reason: 'geo_unavailable',
      messageJa: '現在の接続地域を検出できませんでした。しばらくしてからもう一度お試しください。',
      messageEn: 'Unable to detect your current region. Please try again later.',
    };
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('country, billing_currency, lemon_customer_id, lemon_subscription_id')
    .eq('id', userId)
    .maybeSingle();

  if (profileError || !profile) {
    return {
      ok: false,
      statusCode: 500,
      reason: 'profile_not_found',
      messageJa: 'プロフィール情報の取得に失敗しました。',
      messageEn: 'Failed to load your account profile.',
    };
  }

  const { data: subscriptionRow } = await supabase
    .from('subscriptions')
    .select('provider, entitlement_state')
    .eq('user_id', userId)
    .maybeSingle();

  if (subscriptionRow && isBlockingEntitlementState(subscriptionRow.entitlement_state)) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'active_subscription_exists',
      messageJa: 'ご契約中のプランがあるため、居住国・課金通貨は変更できません。',
      messageEn: 'Region and billing currency cannot be changed while a subscription is active.',
    };
  }

  if (await userHasCurrentCoaching(supabase, userId)) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'active_subscription_exists',
      messageJa: 'ご契約中のレッスンプランがあるため、居住国・課金通貨は変更できません。',
      messageEn:
        'Region and billing currency cannot be changed while a coaching subscription is active.',
    };
  }

  const targetCurrency: 'JPY' | 'USD' = targetCountry === 'JP' ? 'JPY' : 'USD';
  const currentCurrency: 'JPY' | 'USD' | null =
    profile.billing_currency === 'USD'
      ? 'USD'
      : profile.billing_currency === 'JPY'
        ? 'JPY'
        : null;

  const hasLemonHistory =
    subscriptionRow?.provider === 'lemon' ||
    (typeof profile.lemon_customer_id === 'string' && profile.lemon_customer_id.trim() !== '') ||
    (typeof profile.lemon_subscription_id === 'string' &&
      profile.lemon_subscription_id.trim() !== '');

  if (hasLemonHistory && currentCurrency !== null && currentCurrency !== targetCurrency) {
    return {
      ok: false,
      statusCode: 409,
      reason: 'lemon_history_currency_locked',
      messageJa:
        '過去の課金履歴（Lemon Squeezy）があるため、課金通貨を自動で切り替えられません。サポートまでお問い合わせください。',
      messageEn:
        'Your billing currency is locked due to prior Lemon Squeezy billing history. Please contact support to change regions.',
    };
  }

  const updatePayload: { country: string; billing_currency?: 'JPY' | 'USD' } = {
    country: targetCountry,
  };
  if (!hasLemonHistory) {
    updatePayload.billing_currency = targetCurrency;
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update(updatePayload)
    .eq('id', userId);

  if (updateError) {
    return {
      ok: false,
      statusCode: 500,
      reason: 'update_failed',
      messageJa: '居住国・課金通貨の更新に失敗しました。',
      messageEn: 'Failed to update region and billing currency.',
    };
  }

  return {
    ok: true,
    country: targetCountry,
    billingCurrency: hasLemonHistory && currentCurrency ? currentCurrency : targetCurrency,
    checkoutSupported: isWebCheckoutSupportedCountry(targetCountry, env),
  };
};

export interface StripeCoachingSubscriptionRow {
  provider: string;
  provider_subscription_id: string | null;
  entitlement_state: string;
  status: string;
  pending_cancel_status: string | null;
  current_period_ends_at: string | null;
}

export const getUserStripeCoachingSubscription = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<StripeCoachingSubscriptionRow | null> => {
  const { data } = await supabase
    .from('coaching_subscriptions')
    .select(
      'provider, provider_subscription_id, entitlement_state, status, pending_cancel_status, current_period_ends_at, created_at',
    )
    .eq('user_id', userId)
    .eq('provider', 'stripe')
    .order('created_at', { ascending: false });
  if (!data?.length) return null;
  const row = data.find((entry) => entry.entitlement_state !== 'expired') ?? data[0];
  if (!row?.provider_subscription_id) return null;
  return {
    provider: row.provider,
    provider_subscription_id: row.provider_subscription_id,
    entitlement_state: row.entitlement_state,
    status: row.status,
    pending_cancel_status: row.pending_cancel_status ?? null,
    current_period_ends_at: row.current_period_ends_at ?? null,
  };
};

export const mapStripeSubscriptionStatus = (
  subscription: Pick<Stripe.Subscription, 'status' | 'cancel_at_period_end' | 'current_period_end'>,
  nowUnixSeconds = Math.floor(Date.now() / 1000),
): MappedSubscriptionStatus => {
  switch (subscription.status) {
    case 'trialing':
      if (subscription.cancel_at_period_end) {
        return subscription.current_period_end > nowUnixSeconds
          ? { status: 'trial', entitlementState: 'cancelled_but_active_until_end' }
          : { status: 'expired', entitlementState: 'expired' };
      }
      return { status: 'trial', entitlementState: 'active' };
    case 'active':
      if (subscription.cancel_at_period_end) {
        return subscription.current_period_end > nowUnixSeconds
          ? { status: 'canceled', entitlementState: 'cancelled_but_active_until_end' }
          : { status: 'expired', entitlementState: 'expired' };
      }
      return { status: 'active', entitlementState: 'active' };
    case 'past_due':
      return { status: 'past_due', entitlementState: 'payment_issue_with_access' };
    case 'unpaid':
    case 'incomplete':
    case 'paused':
      return { status: 'past_due', entitlementState: 'payment_issue_no_access' };
    case 'canceled':
    case 'incomplete_expired':
      return { status: 'expired', entitlementState: 'expired' };
    default:
      return { status: 'past_due', entitlementState: 'payment_issue_no_access' };
  }
};

const getStringId = (value: string | { id: string } | null | undefined): string | null => {
  if (typeof value === 'string') return value;
  return value?.id ?? null;
};

export const extractSubscriptionItemsByKind = (
  subscription: Pick<Stripe.Subscription, 'items'> & { metadata?: Stripe.Metadata | null },
  options?: { verifiedProductIds?: readonly string[] },
): ExtractedSubscriptionItems => {
  let premium: StripeSubscriptionItemInfo | null = null;
  let coaching: StripeSubscriptionItemInfo | null = null;
  let coachingPlan: StripeSubscriptionItemInfo | null = null;
  const verifiedSet = new Set(options?.verifiedProductIds ?? []);

  for (const item of subscription.items.data) {
    const price = item.price;
    if (!price) continue;
    const catalogEntry = stripePriceCatalogEntry(price.id);
    const lookupKey = canonicalLookupKeyForPrice(price.id, price.lookup_key);
    const currency = normalizeCurrency(price.currency);
    const interval = normalizeInterval(price.recurring?.interval);
    const productId = getStringId(price.product);
    let productKind = stripeProductKindForLookupKey(lookupKey) ?? catalogEntry?.productKind ?? null;
    let planCode =
      stripePlanCodeForLookupKey(lookupKey) !== 'unknown'
        ? stripePlanCodeForLookupKey(lookupKey)
        : (catalogEntry?.planCode ?? 'unknown');

    // Fallback when lookup_key is null is strictly restricted to products explicitly
    // verified in billing_migration_mappings (never metadata.source or product metadata alone).
    if (
      !productKind &&
      !lookupKey &&
      currency &&
      interval &&
      productId !== null &&
      verifiedSet.has(productId)
    ) {
      productKind = 'premium';
      planCode = interval === 'year' ? 'core_yearly' : 'core_monthly';
    }

    if (!productKind) continue;
    const info: StripeSubscriptionItemInfo = {
      itemId: item.id,
      priceId: price.id,
      productId,
      lookupKey,
      productKind,
      planCode,
      currency,
      interval,
      quantity: item.quantity ?? 1,
    };
    if (
      (isSingleCoachingPlanLookupKey(lookupKey) || catalogEntry?.planCode === 'coaching_plan_monthly') &&
      !coachingPlan
    ) {
      coachingPlan = info;
    } else if (productKind === 'premium' && !premium) {
      premium = info;
    } else if (productKind === 'coaching' && !coaching) {
      coaching = info;
    }
  }

  return { premium, coaching, coachingPlan };
};

export const assertExpectedMonthlyPriceUnitAmount = (
  lookupKey: string,
  price: Pick<Stripe.Price, 'unit_amount'>,
): void => {
  const expected =
    EXPECTED_MONTHLY_PRICE_UNIT_AMOUNT[lookupKey] ??
    EXPECTED_MONTHLY_PRICE_UNIT_AMOUNT[
      lookupKey === STRIPE_PRICE_LOOKUP_KEYS.premiumMonthly
        ? 'jazzify_premium_monthly_jpy'
        : lookupKey === STRIPE_PRICE_LOOKUP_KEYS.premiumMonthlyUsd
          ? 'jazzify_premium_monthly_usd'
          : lookupKey === STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyJpy
            ? 'jazzify_coaching_plan_monthly_jpy'
            : lookupKey === STRIPE_PRICE_LOOKUP_KEYS.coachingPlanMonthlyUsd
              ? 'jazzify_coaching_plan_monthly_usd'
              : lookupKey
    ];
  if (expected == null) return;
  if (price.unit_amount !== expected) {
    throw new Error(
      `Stripe price unit_amount mismatch for ${lookupKey}: expected ${expected}, got ${String(price.unit_amount)}`,
    );
  }
};

export const resolveStripePriceByLookupKey = async (
  stripe: Stripe,
  lookupKey: string,
): Promise<Stripe.Price> => {
  const checkoutPriceId = checkoutPriceIdForLookupKey(lookupKey);
  if (checkoutPriceId) {
    const price = await stripe.prices.retrieve(checkoutPriceId, {
      expand: ['product'],
    });
    if (!price.active) {
      throw new Error(`Stripe checkout price is inactive: ${checkoutPriceId}`);
    }
    assertStripeResourceLivemode(price.livemode, `Stripe price ${checkoutPriceId}`);
    assertExpectedMonthlyPriceUnitAmount(lookupKey, price);
    return price;
  }

  const prices = await stripe.prices.list({
    active: true,
    lookup_keys: [lookupKey],
    limit: 1,
    expand: ['data.product'],
  });
  const price = prices.data[0] ?? null;
  if (!price) throw new Error(`Stripe price lookup_key not found: ${lookupKey}`);
  assertStripeResourceLivemode(price.livemode, `Stripe price ${lookupKey}`);
  return price;
};

export const retrieveExpandedStripeSubscription = async (
  stripe: Stripe,
  subscriptionId: string,
): Promise<Stripe.Subscription> => {
  const subscription = await stripe.subscriptions.retrieve(subscriptionId, {
    expand: [...STRIPE_SUBSCRIPTION_EXPAND],
  });
  assertStripeResourceLivemode(subscription.livemode, `Stripe subscription ${subscriptionId}`);
  return subscription;
};

export const getUserStripeSubscription = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<StripeSubscriptionRow | null> => {
  const { data, error } = await supabase
    .from('subscriptions')
    .select(
      'provider, provider_subscription_id, plan_code, entitlement_state, status, pending_plan_code, pending_status, pending_cancel_status, current_period_ends_at, trial_used, billing_currency',
    )
    .eq('user_id', userId)
    .maybeSingle();
  if (error || !data || data.provider !== 'stripe' || !data.provider_subscription_id) return null;
  const billingCurrency = normalizeCurrency(
    typeof data.billing_currency === 'string' ? data.billing_currency : null,
  );
  return {
    provider: data.provider,
    provider_subscription_id: data.provider_subscription_id,
    plan_code: data.plan_code,
    entitlement_state: data.entitlement_state,
    status: data.status,
    pending_plan_code: data.pending_plan_code ?? null,
    pending_status: data.pending_status ?? null,
    pending_cancel_status: data.pending_cancel_status ?? null,
    current_period_ends_at: data.current_period_ends_at ?? null,
    trial_used: data.trial_used === true,
    billing_currency: billingCurrency,
  };
};

const profileExists = async (supabase: SupabaseClient, userId: string): Promise<boolean> => {
  const { data } = await supabase.from('profiles').select('id').eq('id', userId).maybeSingle();
  return data?.id === userId;
};

const findUserIdForStripeSubscription = async (
  supabase: SupabaseClient,
  subscription: Stripe.Subscription,
): Promise<string | null> => {
  const metadataUserId = subscription.metadata?.user_id;
  if (metadataUserId && (await profileExists(supabase, metadataUserId))) return metadataUserId;

  const { data: subscriptionRow } = await supabase
    .from('subscriptions')
    .select('user_id')
    .eq('provider', 'stripe')
    .eq('provider_subscription_id', subscription.id)
    .maybeSingle();
  if (typeof subscriptionRow?.user_id === 'string') return subscriptionRow.user_id;

  const { data: coachingRow } = await supabase
    .from('coaching_subscriptions')
    .select('user_id')
    .eq('provider', 'stripe')
    .eq('provider_subscription_id', subscription.id)
    .maybeSingle();
  if (typeof coachingRow?.user_id === 'string') return coachingRow.user_id;

  const customerId = getStringId(subscription.customer);
  if (!customerId) return null;

  const { data: profile } = await supabase
    .from('profiles')
    .select('id')
    .eq('stripe_customer_id', customerId)
    .maybeSingle();
  return typeof profile?.id === 'string' ? profile.id : null;
};

const fetchExistingSubscriptionForMirror = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<ExistingSubscriptionForMirror | null> => {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('provider, provider_subscription_id, provider_updated_at, entitlement_state, trial_used, trial_used_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new Error(`Failed to read subscription snapshot: ${error.message}`);
  if (!data) return null;
  return {
    provider: data.provider,
    provider_updated_at: data.provider_updated_at ?? null,
    provider_subscription_id: data.provider_subscription_id ?? null,
    entitlement_state: data.entitlement_state,
    trial_used: data.trial_used === true,
    trial_used_at: data.trial_used_at ?? null,
  };
};

const shouldSkipPremiumMirrorForExistingProvider = (
  existing: ExistingSubscriptionForMirror | null,
  subscriptionId: string,
): boolean => {
  if (!existing) return false;
  if (existing.provider === 'stripe') {
    return (
      existing.provider_subscription_id !== null &&
      existing.provider_subscription_id !== subscriptionId &&
      isBlockingEntitlementState(existing.entitlement_state)
    );
  }
  return existing.provider !== 'none' && isBlockingEntitlementState(existing.entitlement_state);
};

export type PendingPlanResolution = {
  pendingPlanCode: string | null;
  pendingPriceId: string | null;
  effectiveAt: string | null;
};

const NULL_PENDING_PLAN: PendingPlanResolution = {
  pendingPlanCode: null,
  pendingPriceId: null,
  effectiveAt: null,
};

export const extractActiveScheduleId = (
  subscription: Pick<Stripe.Subscription, 'schedule'>,
): string | null => {
  const schedule = subscription.schedule;
  if (schedule == null) return null;
  if (typeof schedule === 'string') return schedule;
  if (schedule.status === 'active' || schedule.status === 'not_started') return schedule.id;
  return null;
};

const findNextSchedulePhase = (
  schedule: Stripe.SubscriptionSchedule | null,
): Stripe.SubscriptionSchedule.Phase | null => {
  if (!schedule || schedule.status !== 'active') return null;
  const currentPhaseEnd = schedule.current_phase?.end_date ?? null;
  if (currentPhaseEnd == null) return null;
  const phases = [...(schedule.phases ?? [])].sort((a, b) => a.start_date - b.start_date);
  return phases.find((phase) => phase.start_date >= currentPhaseEnd) ?? null;
};

const lookupKeyFromSchedulePhaseItem = (
  item: Stripe.SubscriptionSchedule.Phase.Item | undefined,
): { priceId: string | null; lookupKey: string | null } => {
  const nextPrice = item?.price ?? null;
  const priceId = typeof nextPrice === 'string' ? nextPrice : (nextPrice?.id ?? null);
  const rawLookupKey =
    typeof nextPrice === 'string' || !nextPrice || !('lookup_key' in nextPrice)
      ? null
      : (nextPrice.lookup_key ?? null);
  return { priceId, lookupKey: canonicalLookupKeyForPrice(priceId, rawLookupKey) };
};

export interface PreservedScheduleDiscounts {
  currentPhaseDiscounts: Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[];
  nextPhaseDiscounts: Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[];
}

export interface BuildPreservedScheduleDiscountsOptions {
  couponAppliesToProducts?: ReadonlyMap<string, readonly string[] | null>;
}

export interface PreservedPhaseItemDiscounts {
  currentPhaseItemDiscounts: Stripe.SubscriptionScheduleUpdateParams.Phase.Item.Discount[];
  nextPhaseItemDiscounts: Stripe.SubscriptionScheduleUpdateParams.Phase.Item.Discount[];
}

export interface ResolvedPreservedScheduleDiscounts extends PreservedScheduleDiscounts {
  couponAppliesToProducts: ReadonlyMap<string, readonly string[] | null>;
}

type DiscountCouponRef = string | Stripe.Coupon | Stripe.DeletedCoupon | null | undefined;

const isStripeDiscountObject = (value: unknown): value is Stripe.Discount =>
  typeof value === 'object' && value !== null && 'id' in value && typeof value.id === 'string';

const isNonDeletedCouponObject = (value: unknown): value is Stripe.Coupon =>
  typeof value === 'object' &&
  value !== null &&
  'id' in value &&
  typeof value.id === 'string' &&
  !('deleted' in value && value.deleted === true);

const isDiscountCouponRef = (value: unknown): value is DiscountCouponRef =>
  value === null ||
  value === undefined ||
  typeof value === 'string' ||
  (typeof value === 'object' && 'id' in value && typeof value.id === 'string');

const extractCouponIdFromValue = (value: DiscountCouponRef): string | null => {
  if (typeof value === 'string') return value || null;
  if (isNonDeletedCouponObject(value)) return value.id;
  return null;
};

const extractPromoCodeIdFromValue = (
  value: string | Stripe.PromotionCode | null | undefined,
): string | null => {
  if (typeof value === 'string') return value || null;
  if (typeof value === 'object' && value !== null && typeof value.id === 'string') {
    return value.id || null;
  }
  return null;
};

/**
 * Reads the coupon reference from a Stripe Discount across both `2023-10-16`
 * (`discount.coupon`) and `2025-03-31.basil` (`discount.source.coupon`).
 */
const extractCouponRefFromDiscount = (
  discountObj: Stripe.Discount | undefined,
): DiscountCouponRef => {
  if (!discountObj) return undefined;
  const candidate: { coupon?: unknown; source?: unknown } = discountObj;
  if (
    candidate.coupon !== undefined &&
    candidate.coupon !== null &&
    isDiscountCouponRef(candidate.coupon)
  ) {
    return candidate.coupon;
  }
  if (typeof candidate.source === 'object' && candidate.source !== null) {
    const source: { type?: unknown; coupon?: unknown } = candidate.source;
    if (
      (source.type === undefined || source.type === 'coupon') &&
      isDiscountCouponRef(source.coupon)
    ) {
      return source.coupon;
    }
  }
  return undefined;
};

const extractCouponIdFromDiscount = (discountObj: Stripe.Discount | undefined): string | null =>
  extractCouponIdFromValue(extractCouponRefFromDiscount(discountObj));

const extractInlineAppliesToProducts = (
  couponRef: DiscountCouponRef,
): readonly string[] | undefined => {
  if (!isNonDeletedCouponObject(couponRef)) return undefined;
  const products = couponRef.applies_to?.products;
  return Array.isArray(products) ? products : undefined;
};

const extractCouponRefFromPromoCode = (
  value: string | Stripe.PromotionCode | null | undefined,
): DiscountCouponRef => {
  if (
    typeof value === 'object' &&
    value !== null &&
    'coupon' in value &&
    isDiscountCouponRef(value.coupon)
  ) {
    return value.coupon;
  }
  return undefined;
};

const couponAppliesToNextPhase = (
  couponRef: DiscountCouponRef,
  couponId: string | null,
  nextPhaseProductIds: readonly string[],
  couponAppliesToProducts?: ReadonlyMap<string, readonly string[] | null>,
  inlineCouponMap?: ReadonlyMap<string, DiscountCouponRef>,
): boolean => {
  if (nextPhaseProductIds.length === 0) return true;
  const resolvedCouponId = couponId ?? extractCouponIdFromValue(couponRef);
  const restrictedProducts =
    extractInlineAppliesToProducts(couponRef) ??
    (resolvedCouponId
      ? extractInlineAppliesToProducts(inlineCouponMap?.get(resolvedCouponId))
      : undefined) ??
    (resolvedCouponId ? (couponAppliesToProducts?.get(resolvedCouponId) ?? undefined) : undefined);
  if (Array.isArray(restrictedProducts) && restrictedProducts.length > 0) {
    return nextPhaseProductIds.some((id) => restrictedProducts.includes(id));
  }
  return true;
};

const discountAppliesToNextPhase = (
  discountObj: Stripe.Discount | undefined,
  phaseEnd: number,
  nextPhaseProductIds: readonly string[],
  couponAppliesToProducts?: ReadonlyMap<string, readonly string[] | null>,
  fallbackCouponRef?: DiscountCouponRef,
  inlineCouponMap?: ReadonlyMap<string, DiscountCouponRef>,
): boolean => {
  if (!discountObj) {
    return fallbackCouponRef !== undefined && fallbackCouponRef !== null
      ? couponAppliesToNextPhase(
          fallbackCouponRef,
          null,
          nextPhaseProductIds,
          couponAppliesToProducts,
          inlineCouponMap,
        )
      : true;
  }
  if (typeof discountObj.end === 'number' && discountObj.end <= phaseEnd) {
    return false;
  }
  const couponRef = extractCouponRefFromDiscount(discountObj) ?? fallbackCouponRef;
  return couponAppliesToNextPhase(
    couponRef,
    null,
    nextPhaseProductIds,
    couponAppliesToProducts,
    inlineCouponMap,
  );
};

interface CollectedDiscountEntries {
  currentEntries: Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[];
  discountMap: Map<string, Stripe.Discount>;
  discountFallbackCouponMap: Map<string, DiscountCouponRef>;
  inlineCouponMap: Map<string, DiscountCouponRef>;
  promoCouponMap: Map<string, DiscountCouponRef>;
}

const collectDiscountEntries = (
  subscriptionDiscounts: readonly (string | Stripe.Discount)[],
  phaseDiscounts: readonly Stripe.SubscriptionSchedule.Phase.Discount[] | undefined,
  legacyPhaseCoupon?: DiscountCouponRef,
): CollectedDiscountEntries => {
  const discountMap = new Map<string, Stripe.Discount>();
  const discountFallbackCouponMap = new Map<string, DiscountCouponRef>();
  const inlineCouponMap = new Map<string, DiscountCouponRef>();
  const promoCouponMap = new Map<string, DiscountCouponRef>();

  const registerInlineCoupon = (couponRef: DiscountCouponRef): void => {
    const couponId = extractCouponIdFromValue(couponRef);
    if (!couponId) return;
    if (!inlineCouponMap.has(couponId) || extractInlineAppliesToProducts(couponRef) !== undefined) {
      inlineCouponMap.set(couponId, couponRef);
    }
  };

  const registerDiscountObj = (candidate: unknown): void => {
    if (!isStripeDiscountObject(candidate)) return;
    discountMap.set(candidate.id, candidate);
    registerInlineCoupon(extractCouponRefFromDiscount(candidate));
    const promoId = extractPromoCodeIdFromValue(candidate.promotion_code);
    const promoCouponRef = extractCouponRefFromPromoCode(candidate.promotion_code);
    if (promoId && promoCouponRef !== undefined) {
      promoCouponMap.set(promoId, promoCouponRef);
      registerInlineCoupon(promoCouponRef);
    }
  };

  for (const entry of subscriptionDiscounts) {
    registerDiscountObj(entry);
  }

  if (Array.isArray(phaseDiscounts)) {
    for (const entry of phaseDiscounts) {
      registerDiscountObj(entry.discount);
      registerInlineCoupon(entry.coupon);

      const promoId = extractPromoCodeIdFromValue(entry.promotion_code);
      const promoCouponRef = extractCouponRefFromPromoCode(entry.promotion_code);
      if (promoId && promoCouponRef !== undefined) {
        promoCouponMap.set(promoId, promoCouponRef);
        registerInlineCoupon(promoCouponRef);
      }

      const discountId =
        typeof entry.discount === 'string'
          ? entry.discount
          : isStripeDiscountObject(entry.discount)
            ? entry.discount.id
            : null;
      if (discountId) {
        const fallbackRef =
          entry.coupon !== null && entry.coupon !== undefined ? entry.coupon : promoCouponRef;
        if (
          fallbackRef !== undefined &&
          fallbackRef !== null &&
          !discountFallbackCouponMap.has(discountId)
        ) {
          discountFallbackCouponMap.set(discountId, fallbackRef);
        }
      }
    }
  }

  if (legacyPhaseCoupon !== undefined && legacyPhaseCoupon !== null) {
    registerInlineCoupon(legacyPhaseCoupon);
  }

  const currentEntries: Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[] = [];
  const seenDiscountIds = new Set<string>();
  const seenCouponIds = new Set<string>();
  const seenPromoIds = new Set<string>();

  const pushDiscountId = (discountId: string): void => {
    if (!discountId || seenDiscountIds.has(discountId)) return;
    seenDiscountIds.add(discountId);
    const couponId =
      extractCouponIdFromDiscount(discountMap.get(discountId)) ??
      extractCouponIdFromValue(discountFallbackCouponMap.get(discountId));
    if (couponId) seenCouponIds.add(couponId);
    currentEntries.push({ discount: discountId });
  };

  const pushPhaseDiscountEntry = (entry: Stripe.SubscriptionSchedule.Phase.Discount): void => {
    const discountId =
      typeof entry.discount === 'string'
        ? entry.discount
        : isStripeDiscountObject(entry.discount)
          ? entry.discount.id
          : null;
    if (discountId) {
      pushDiscountId(discountId);
      return;
    }

    const promoId = extractPromoCodeIdFromValue(entry.promotion_code);
    if (promoId) {
      if (seenPromoIds.has(promoId)) return;
      seenPromoIds.add(promoId);
      const promoCouponId = extractCouponIdFromValue(promoCouponMap.get(promoId));
      if (promoCouponId) seenCouponIds.add(promoCouponId);
      currentEntries.push({ promotion_code: promoId });
      return;
    }

    const couponId = extractCouponIdFromValue(entry.coupon);
    if (couponId) {
      if (seenCouponIds.has(couponId)) return;
      seenCouponIds.add(couponId);
      currentEntries.push({ coupon: couponId });
    }
  };

  for (const entry of subscriptionDiscounts) {
    const id = typeof entry === 'string' ? entry : isStripeDiscountObject(entry) ? entry.id : null;
    if (id) pushDiscountId(id);
  }

  if (Array.isArray(phaseDiscounts)) {
    for (const entry of phaseDiscounts) {
      pushPhaseDiscountEntry(entry);
    }
  }

  if (
    currentEntries.length === 0 &&
    legacyPhaseCoupon !== undefined &&
    legacyPhaseCoupon !== null
  ) {
    const phaseCouponId = extractCouponIdFromValue(legacyPhaseCoupon);
    if (phaseCouponId && !seenCouponIds.has(phaseCouponId)) {
      seenCouponIds.add(phaseCouponId);
      currentEntries.push({ coupon: phaseCouponId });
    }
  }

  return {
    currentEntries,
    discountMap,
    discountFallbackCouponMap,
    inlineCouponMap,
    promoCouponMap,
  };
};

const filterNextPhaseDiscountEntries = (
  collected: CollectedDiscountEntries,
  phaseEnd: number,
  validNextProductIds: readonly string[],
  couponAppliesToProducts?: ReadonlyMap<string, readonly string[] | null>,
): Stripe.SubscriptionScheduleUpdateParams.Phase.Discount[] =>
  collected.currentEntries.filter((entry) => {
    if (entry.discount) {
      return discountAppliesToNextPhase(
        collected.discountMap.get(entry.discount),
        phaseEnd,
        validNextProductIds,
        couponAppliesToProducts,
        collected.discountFallbackCouponMap.get(entry.discount),
        collected.inlineCouponMap,
      );
    }
    if (entry.coupon) {
      return couponAppliesToNextPhase(
        collected.inlineCouponMap.get(entry.coupon),
        entry.coupon,
        validNextProductIds,
        couponAppliesToProducts,
        collected.inlineCouponMap,
      );
    }
    if (entry.promotion_code) {
      return couponAppliesToNextPhase(
        collected.promoCouponMap.get(entry.promotion_code),
        null,
        validNextProductIds,
        couponAppliesToProducts,
        collected.inlineCouponMap,
      );
    }
    return true;
  });

const collectMissingCouponIdsFromCollected = (
  collected: CollectedDiscountEntries,
  phaseEnd: number,
  target: Set<string>,
): void => {
  for (const entry of collected.currentEntries) {
    let couponRef: DiscountCouponRef;
    let couponId: string | null = null;

    if (entry.discount) {
      const discountObj = collected.discountMap.get(entry.discount);
      if (discountObj && typeof discountObj.end === 'number' && discountObj.end <= phaseEnd) {
        continue;
      }
      couponRef =
        extractCouponRefFromDiscount(discountObj) ??
        collected.discountFallbackCouponMap.get(entry.discount);
      couponId = extractCouponIdFromValue(couponRef);
    } else if (entry.coupon) {
      couponId = entry.coupon;
      couponRef = collected.inlineCouponMap.get(couponId);
    } else if (entry.promotion_code) {
      couponRef = collected.promoCouponMap.get(entry.promotion_code);
      couponId = extractCouponIdFromValue(couponRef);
    }

    if (!couponId) continue;
    const hasInlineAppliesTo =
      extractInlineAppliesToProducts(couponRef) !== undefined ||
      extractInlineAppliesToProducts(collected.inlineCouponMap.get(couponId)) !== undefined;
    if (!hasInlineAppliesTo) {
      target.add(couponId);
    }
  }
};

const getSubscriptionLevelDiscounts = (
  subscription: Partial<Pick<Stripe.Subscription, 'discount' | 'discounts'>>,
): Array<string | Stripe.Discount> => {
  const result: Array<string | Stripe.Discount> = [];
  if (Array.isArray(subscription.discounts)) {
    result.push(...subscription.discounts);
  }
  if (isStripeDiscountObject(subscription.discount)) {
    result.push(subscription.discount);
  }
  return result;
};

const findMatchingPhaseItem = (
  schedule: Pick<Stripe.SubscriptionSchedule, 'phases'>,
  priceId: string,
): Stripe.SubscriptionSchedule.Phase.Item | undefined => {
  const firstPhaseItems = schedule.phases?.[0]?.items;
  if (!Array.isArray(firstPhaseItems)) return undefined;
  return firstPhaseItems.find((item) => {
    const itemPriceId = typeof item.price === 'string' ? item.price : item.price?.id;
    return itemPriceId === priceId;
  });
};

const findMatchingSubscriptionItem = (
  subscription: Partial<Pick<Stripe.Subscription, 'items'>>,
  priceId: string,
): Stripe.SubscriptionItem | undefined =>
  subscription.items?.data?.find((item) => item.price?.id === priceId);

/**
 * Extracts active discounts from a Stripe Subscription and its newly-created
 * SubscriptionSchedule (from `from_subscription`) so that `subscriptionSchedules.update`
 * preserves discounts on both the active phase and the upcoming phase.
 *
 * Reusing existing `discount` IDs (`di_...`) preserves `repeating` remaining duration
 * and `once` redemption semantics without creating duplicate discount redemptions.
 */
export const buildPreservedScheduleDiscounts = (
  schedule: Pick<Stripe.SubscriptionSchedule, 'phases'>,
  subscription: Partial<Pick<Stripe.Subscription, 'discount' | 'discounts'>>,
  phaseEnd: number,
  nextPhaseProductIds: readonly (string | null | undefined)[] = [],
  options?: BuildPreservedScheduleDiscountsOptions,
): PreservedScheduleDiscounts => {
  const firstPhase = schedule.phases?.[0];
  const collected = collectDiscountEntries(
    getSubscriptionLevelDiscounts(subscription),
    firstPhase?.discounts,
    firstPhase?.coupon,
  );
  const validNextProductIds = nextPhaseProductIds.filter(
    (id): id is string => typeof id === 'string' && id.length > 0,
  );

  return {
    currentPhaseDiscounts: collected.currentEntries,
    nextPhaseDiscounts: filterNextPhaseDiscountEntries(
      collected,
      phaseEnd,
      validNextProductIds,
      options?.couponAppliesToProducts,
    ),
  };
};

export const extractPreservedPhaseItemDiscounts = (
  schedule: Pick<Stripe.SubscriptionSchedule, 'phases'>,
  priceId: string,
): Stripe.SubscriptionScheduleUpdateParams.Phase.Item.Discount[] => {
  const matchedItem = findMatchingPhaseItem(schedule, priceId);
  if (!Array.isArray(matchedItem?.discounts) || matchedItem.discounts.length === 0) return [];
  return collectDiscountEntries([], matchedItem.discounts).currentEntries;
};

/**
 * Builds preserved item-level discounts for the current phase and filtered discounts
 * for the next phase, removing expired or product-incompatible item discounts.
 */
export const buildPreservedPhaseItemDiscounts = (
  schedule: Pick<Stripe.SubscriptionSchedule, 'phases'>,
  subscription: Partial<Pick<Stripe.Subscription, 'items'>>,
  priceId: string,
  phaseEnd: number,
  nextPhaseProductId: string | null | undefined,
  options?: BuildPreservedScheduleDiscountsOptions,
): PreservedPhaseItemDiscounts => {
  const matchedPhaseItem = findMatchingPhaseItem(schedule, priceId);
  const matchedSubItem = findMatchingSubscriptionItem(subscription, priceId);
  const collected = collectDiscountEntries(
    Array.isArray(matchedSubItem?.discounts) ? matchedSubItem.discounts : [],
    matchedPhaseItem?.discounts,
  );
  const validNextProductIds =
    typeof nextPhaseProductId === 'string' && nextPhaseProductId.length > 0
      ? [nextPhaseProductId]
      : [];

  return {
    currentPhaseItemDiscounts: collected.currentEntries,
    nextPhaseItemDiscounts: filterNextPhaseDiscountEntries(
      collected,
      phaseEnd,
      validNextProductIds,
      options?.couponAppliesToProducts,
    ),
  };
};

/**
 * Resolves `coupon.applies_to.products` via `stripe.coupons.retrieve` for any active,
 * non-expired discounts lacking inline `applies_to`, then builds preserved schedule discounts.
 * Failures fail safe by keeping discounts on the next phase.
 */
export const resolvePreservedScheduleDiscounts = async (
  stripe: Stripe,
  schedule: Pick<Stripe.SubscriptionSchedule, 'phases'>,
  subscription: Partial<Pick<Stripe.Subscription, 'discount' | 'discounts' | 'items'>>,
  phaseEnd: number,
  nextPhaseProductIds: readonly (string | null | undefined)[] = [],
): Promise<ResolvedPreservedScheduleDiscounts> => {
  const validNextProductIds = nextPhaseProductIds.filter(
    (id): id is string => typeof id === 'string' && id.length > 0,
  );
  const couponAppliesToProducts = new Map<string, readonly string[] | null>();

  if (validNextProductIds.length === 0) {
    const preserved = buildPreservedScheduleDiscounts(
      schedule,
      subscription,
      phaseEnd,
      validNextProductIds,
      { couponAppliesToProducts },
    );
    return { ...preserved, couponAppliesToProducts };
  }

  const couponIdsToRetrieve = new Set<string>();
  const firstPhase = schedule.phases?.[0];
  const subCollected = collectDiscountEntries(
    getSubscriptionLevelDiscounts(subscription),
    firstPhase?.discounts,
    firstPhase?.coupon,
  );
  collectMissingCouponIdsFromCollected(subCollected, phaseEnd, couponIdsToRetrieve);

  for (const subItem of subscription.items?.data ?? []) {
    const productId = getStringId(subItem.price?.product);
    if (!productId || !validNextProductIds.includes(productId)) continue;
    const priceId = subItem.price?.id;
    const phaseItem = priceId ? findMatchingPhaseItem(schedule, priceId) : undefined;
    const itemCollected = collectDiscountEntries(
      Array.isArray(subItem.discounts) ? subItem.discounts : [],
      phaseItem?.discounts,
    );
    collectMissingCouponIdsFromCollected(itemCollected, phaseEnd, couponIdsToRetrieve);
  }

  if (couponIdsToRetrieve.size > 0 && typeof stripe.coupons?.retrieve === 'function') {
    await Promise.all(
      Array.from(couponIdsToRetrieve).map(async (couponId) => {
        try {
          const coupon = await stripe.coupons.retrieve(couponId, {
            expand: ['applies_to'],
          });
          const products = Array.isArray(coupon.applies_to?.products)
            ? coupon.applies_to.products
            : null;
          couponAppliesToProducts.set(couponId, products);
        } catch {
          couponAppliesToProducts.set(couponId, null);
        }
      }),
    );
  }

  const preserved = buildPreservedScheduleDiscounts(
    schedule,
    subscription,
    phaseEnd,
    validNextProductIds,
    { couponAppliesToProducts },
  );

  return {
    ...preserved,
    couponAppliesToProducts,
  };
};

export interface BundleCoachingRemovalResolution {
  scheduled: boolean;
  effectiveAt: string | null;
}

const NO_BUNDLE_COACHING_REMOVAL: BundleCoachingRemovalResolution = {
  scheduled: false,
  effectiveAt: null,
};

export const resolveBundleCoachingRemovalFromScheduleObject = (
  schedule: Stripe.SubscriptionSchedule | null,
  cancelAtPeriodEnd: boolean,
): BundleCoachingRemovalResolution => {
  if (cancelAtPeriodEnd) return NO_BUNDLE_COACHING_REMOVAL;
  const nextPhase = findNextSchedulePhase(schedule);
  if (!nextPhase) return NO_BUNDLE_COACHING_REMOVAL;

  let hasPremium = false;
  let hasCoaching = false;
  for (const item of nextPhase.items ?? []) {
    const { lookupKey } = lookupKeyFromSchedulePhaseItem(item);
    const kind = stripeProductKindForLookupKey(lookupKey);
    if (kind === 'premium') hasPremium = true;
    if (kind === 'coaching') hasCoaching = true;
  }

  if (!hasPremium || hasCoaching) return NO_BUNDLE_COACHING_REMOVAL;
  const effectiveAt = toIsoStringOrNull(nextPhase.start_date);
  if (!effectiveAt) return NO_BUNDLE_COACHING_REMOVAL;
  return { scheduled: true, effectiveAt };
};

export const resolvePendingPlanFromScheduleObject = (
  schedule: Stripe.SubscriptionSchedule | null,
  currentPlanCode: string,
  cancelAtPeriodEnd: boolean,
): PendingPlanResolution => {
  if (cancelAtPeriodEnd) return NULL_PENDING_PLAN;
  const nextPhase = findNextSchedulePhase(schedule);
  if (!nextPhase) return NULL_PENDING_PLAN;

  const items = nextPhase.items ?? [];
  const premiumPhaseItem =
    items.find((item) => {
      const { lookupKey } = lookupKeyFromSchedulePhaseItem(item);
      return stripeProductKindForLookupKey(lookupKey) === 'premium';
    }) ?? items[0];

  const { priceId: nextPriceId, lookupKey: nextLookupKey } =
    lookupKeyFromSchedulePhaseItem(premiumPhaseItem);
  const pendingPlanCode = stripePlanCodeForLookupKey(nextLookupKey);
  if (pendingPlanCode === 'unknown' || pendingPlanCode === currentPlanCode || !nextPriceId) {
    return NULL_PENDING_PLAN;
  }

  const effectiveAt = toIsoStringOrNull(nextPhase.start_date);
  if (!effectiveAt) return NULL_PENDING_PLAN;

  return { pendingPlanCode, pendingPriceId: nextPriceId, effectiveAt };
};

const retrieveExpandedScheduleIfNeeded = async (
  stripe: Stripe | undefined,
  subscription: Stripe.Subscription,
): Promise<Stripe.SubscriptionSchedule | null> => {
  const scheduleId = extractActiveScheduleId(subscription);
  if (!scheduleId) return null;

  let schedule: Stripe.SubscriptionSchedule | null =
    typeof subscription.schedule === 'object' && subscription.schedule?.id === scheduleId
      ? subscription.schedule
      : null;

  const scheduleNeedsPriceExpansion = (value: Stripe.SubscriptionSchedule | null): boolean =>
    value?.phases?.some((phase) =>
      phase.items?.some((item) => typeof item.price === 'string'),
    ) === true;

  if ((!schedule || scheduleNeedsPriceExpansion(schedule)) && stripe) {
    schedule = await stripe.subscriptionSchedules.retrieve(scheduleId, {
      expand: ['phases.items.price'],
    });
  }

  return schedule;
};

export const resolvePendingPlanForSubscription = async (
  stripe: Stripe | undefined,
  subscription: Stripe.Subscription,
  currentPlanCode: string,
): Promise<PendingPlanResolution> => {
  if (subscription.cancel_at_period_end) return NULL_PENDING_PLAN;
  const schedule = await retrieveExpandedScheduleIfNeeded(stripe, subscription);
  if (!schedule) return NULL_PENDING_PLAN;

  return resolvePendingPlanFromScheduleObject(
    schedule,
    currentPlanCode,
    subscription.cancel_at_period_end,
  );
};

export const resolveBundleCoachingRemovalForSubscription = async (
  stripe: Stripe | undefined,
  subscription: Stripe.Subscription,
): Promise<BundleCoachingRemovalResolution> => {
  if (subscription.cancel_at_period_end) return NO_BUNDLE_COACHING_REMOVAL;
  const schedule = await retrieveExpandedScheduleIfNeeded(stripe, subscription);
  if (!schedule) return NO_BUNDLE_COACHING_REMOVAL;

  return resolveBundleCoachingRemovalFromScheduleObject(
    schedule,
    subscription.cancel_at_period_end,
  );
};

const expireRemovedBundledCoachingIfPresent = async (
  supabase: SupabaseClient,
  subscriptionId: string,
  nowIso: string,
): Promise<void> => {
  const { data: staleCoaching } = await supabase
    .from('coaching_subscriptions')
    .select('id, entitlement_state')
    .eq('provider', 'stripe')
    .eq('provider_subscription_id', subscriptionId)
    .maybeSingle();

  if (
    !staleCoaching ||
    typeof staleCoaching.id !== 'number' ||
    staleCoaching.entitlement_state === 'expired'
  ) {
    return;
  }

  const { error } = await supabase
    .from('coaching_subscriptions')
    .update({
      status: 'expired',
      entitlement_state: 'expired',
      pending_cancel_effective_at: null,
      pending_cancel_status: null,
      last_verified_at: nowIso,
      provider_updated_at: nowIso,
    })
    .eq('id', staleCoaching.id);

  if (error) {
    throw new Error(`Failed to expire removed bundled coaching subscription: ${error.message}`);
  }
};

const fetchNextInvoicePreviewSnapshot = async (
  stripe: Stripe | undefined,
  subscription: Stripe.Subscription,
): Promise<NextInvoicePreviewSnapshot | null> => {
  if (
    !stripe ||
    typeof stripe.invoices?.retrieveUpcoming !== 'function' ||
    (subscription.status !== 'active' && subscription.status !== 'trialing') ||
    subscription.cancel_at_period_end
  ) {
    return null;
  }
  const customerId = getStringId(subscription.customer);
  if (!customerId) return null;
  try {
    const preview = await stripe.invoices.retrieveUpcoming({
      customer: customerId,
      subscription: subscription.id,
    });
    const currency = normalizeCurrency(preview.currency);
    if (!currency || !Number.isSafeInteger(preview.amount_due)) {
      return null;
    }
    return {
      currency,
      amountMinor: preview.amount_due,
      periodStart: toIsoStringOrNull(preview.period_start),
      periodEnd: toIsoStringOrNull(preview.period_end),
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return null;
  }
};

export const mirrorStripeSubscription = async (
  supabase: SupabaseClient,
  input: Stripe.Subscription | string,
  options?: {
    stripe?: Stripe;
    allowCutoverFromLemon?: boolean;
    source?: string;
    providerEventId?: string | null;
  },
): Promise<StripeMirrorResult> => {
  const subscriptionId = typeof input === 'string' ? input : input.id;
  // Capture the version before contacting Stripe. A later read alone could pair
  // a stale Stripe response with a newer DB version and defeat the RPC guard.
  const snapshot = options?.stripe
    ? await supabase
        .from('subscriptions')
        .select('user_id, provider_updated_at')
        .eq('provider', 'stripe')
        .eq('provider_subscription_id', subscriptionId)
        .maybeSingle()
    : null;
  if (snapshot?.error) throw new Error(`Failed to read Stripe mirror version: ${snapshot.error.message}`);
  const subscription = options?.stripe && (typeof input === 'string' || snapshot?.data)
    ? await retrieveExpandedStripeSubscription(options.stripe, subscriptionId)
    : input;
  if (typeof subscription === 'string') throw new Error('Stripe client required for subscription lookup');

  const migrationMapping = await fetchMigrationMappingByStripeSubId(supabase, subscription.id);
  const { premium, coaching, coachingPlan } = extractSubscriptionItemsByKind(subscription, {
    verifiedProductIds: migrationMapping?.verified_product_ids,
  });
  if (!premium && !coaching && !coachingPlan) {
    return { kind: 'ignored', userId: null, reason: 'unknown_price_lookup_key' };
  }

  const userId = await findUserIdForStripeSubscription(supabase, subscription);
  if (!userId) return { kind: 'ignored', userId: null, reason: 'user_not_found' };

  if (migrationMapping) {
    const verify = verifyStripeSubscriptionAgainstMapping(
      subscription,
      migrationMapping,
      resolveExpectedStripeLivemode(),
    );
    if (!verify.ok && options?.allowCutoverFromLemon) {
      return { kind: 'ignored', userId, reason: `migration_mismatch:${verify.reasons.join(',')}` };
    }
  }

  const customerId = getStringId(subscription.customer);
  const mappedBase = mapStripeSubscriptionStatus(subscription);
  // Protect legitimate legacy paid-through term if migration-bridge Stripe sub ends prematurely.
  const bridgePaidThroughProtected =
    migrationMapping !== null &&
    (mappedBase.entitlementState === 'expired' || mappedBase.entitlementState === 'payment_issue_no_access') &&
    subscription.status !== 'past_due' &&
    subscription.status !== 'unpaid' &&
    isLegacyPaidThroughStillActive(migrationMapping);
  const mapped = bridgePaidThroughProtected
    ? { status: 'canceled' as const, entitlementState: 'cancelled_but_active_until_end' as const }
    : mappedBase;
  const effectivePeriodEndsAt = bridgePaidThroughProtected
    ? (migrationMapping?.legacy_paid_through_at ?? toIsoStringOrNull(subscription.current_period_end))
    : toIsoStringOrNull(subscription.current_period_end);

  const isBridgeTrial = isMigrationBridgeTrial(subscription, migrationMapping);
  const existing = premium || coachingPlan
    ? await fetchExistingSubscriptionForMirror(supabase, userId)
    : null;
  const sameSubscription = existing?.provider === 'stripe' && existing.provider_subscription_id === subscriptionId;
  if (snapshot && (premium || coachingPlan) && (
    snapshot.data
      ? !sameSubscription || snapshot.data.user_id !== userId ||
        snapshot.data.provider_updated_at !== existing?.provider_updated_at
      : sameSubscription
  )) {
    throw new Error('Stripe subscription changed during retrieval');
  }
  const expected = existing ? {
    expected_provider: existing.provider,
    expected_provider_subscription_id: existing.provider_subscription_id,
    expected_provider_updated_at: existing.provider_updated_at,
  } : {};
  // Advance the version even for sequential writes in the same millisecond.
  const previousMs = sameSubscription && existing.provider_updated_at
    ? Date.parse(existing.provider_updated_at)
    : 0;
  const nowIso = new Date(Math.max(Date.now(), previousMs + 1)).toISOString();
  const pendingCancelEffectiveAt =
    subscription.cancel_at_period_end &&
    (subscription.status === 'active' || subscription.status === 'trialing')
      ? toIsoStringOrNull(subscription.current_period_end)
      : null;
  const invoicePreview = await fetchNextInvoicePreviewSnapshot(options?.stripe, subscription);
  const invoicePreviewColumns = {
    next_invoice_currency: invoicePreview?.currency ?? null,
    next_invoice_amount_minor: invoicePreview?.amountMinor ?? null,
    next_invoice_period_start: invoicePreview?.periodStart ?? null,
    next_invoice_period_end: invoicePreview?.periodEnd ?? null,
    next_invoice_fetched_at: invoicePreview?.fetchedAt ?? null,
  };
  const mappingPatch = migrationMapping
    ? {
        stripe_renewal_status: deriveStripeRenewalStatus(subscription),
        last_reconciled_at: nowIso,
        ...(options?.allowCutoverFromLemon &&
        migrationMapping.verification_status === 'verified'
          ? { verification_status: 'cutover_completed', cutover_at: nowIso }
          : {}),
      }
    : null;
  const mirrorSource = options?.source ?? 'stripe_webhook';
  const mirrorEventId = options?.providerEventId ?? null;

  if (coachingPlan) {
    if (shouldSkipPremiumMirrorForExistingProvider(existing, subscription.id)) {
      return { kind: 'ignored', userId, reason: 'active_different_provider_exists' };
    }

    const pendingPlan = await resolvePendingPlanForSubscription(
      options?.stripe,
      subscription,
      coachingPlan.planCode,
    );
    const stripeTrialUsed =
      !isBridgeTrial && (subscription.status === 'trialing' || subscription.trial_start != null);
    const trialUsed = existing?.trial_used === true || stripeTrialUsed;
    const trialUsedAt =
      existing?.trial_used_at ?? (isBridgeTrial ? null : toIsoStringOrNull(subscription.trial_start));

    const profileUpdates: Record<string, string | null> = {
      rank: isActiveEntitlementState(mapped.entitlementState) ? 'premium' : 'free',
    };
    if (customerId) profileUpdates.stripe_customer_id = customerId;
    if (!isBridgeTrial) {
      const trialStart = toIsoStringOrNull(subscription.trial_start);
      const trialEnd = toIsoStringOrNull(subscription.trial_end);
      if (trialStart) profileUpdates.stripe_trial_start = trialStart;
      if (trialEnd) profileUpdates.stripe_trial_end = trialEnd;
    }

    let coachingStatus = mapped.status;
    let coachingEntitlementState = mapped.entitlementState;
    let coachingPendingCancelEffectiveAt = pendingCancelEffectiveAt;

    if (
      !subscription.cancel_at_period_end &&
      (subscription.status === 'active' || subscription.status === 'trialing') &&
      pendingPlan.pendingPlanCode === 'core_monthly' &&
      pendingPlan.effectiveAt
    ) {
      coachingStatus = subscription.status === 'trialing' ? 'trial' : 'canceled';
      coachingEntitlementState = 'cancelled_but_active_until_end';
      coachingPendingCancelEffectiveAt = pendingPlan.effectiveAt;
    }

    const atomicResult = await applySubscriptionMirrorAtomic(supabase, {
      user_id: userId,
      provider: 'stripe',
      provider_subscription_id: subscription.id,
      source: mirrorSource,
      provider_event_id: mirrorEventId,
      ...expected,
      allow_cutover_from_lemon: options?.allowCutoverFromLemon === true,
      subscription_upsert: {
        provider: 'stripe',
        provider_customer_id: customerId,
        provider_subscription_id: subscription.id,
        provider_product_id: coachingPlan.productId,
        provider_price_id: coachingPlan.priceId,
        provider_price_lookup_key: coachingPlan.lookupKey,
        plan_code: coachingPlan.planCode,
        status: mapped.status,
        entitlement_state: mapped.entitlementState,
        trial_used: trialUsed,
        trial_used_at: trialUsedAt,
        current_period_starts_at: toIsoStringOrNull(subscription.current_period_start),
        current_period_ends_at: effectivePeriodEndsAt,
        pending_plan_code: pendingPlan.pendingPlanCode,
        pending_plan_effective_at: pendingPlan.effectiveAt,
        pending_provider_variant_id: pendingPlan.pendingPriceId,
        pending_from_provider_variant_id: pendingPlan.pendingPlanCode ? coachingPlan.priceId : null,
        pending_effective_at_snapshot: pendingPlan.effectiveAt,
        pending_status: pendingPlan.pendingPlanCode ? 'scheduled' : null,
        pending_locked_at: null,
        pending_failed_reason: null,
        pending_attempts: 0,
        pending_cancel_effective_at: pendingCancelEffectiveAt,
        pending_cancel_effective_at_snapshot: pendingCancelEffectiveAt,
        pending_cancel_status: pendingCancelEffectiveAt ? 'scheduled' : null,
        pending_cancel_locked_at: null,
        pending_cancel_failed_reason: null,
        pending_cancel_attempts: 0,
        billing_currency: coachingPlan.currency,
        billing_interval: coachingPlan.interval,
        provider_status: subscription.status,
        provider_updated_at: nowIso,
        ...invoicePreviewColumns,
      },
      profile_update: profileUpdates,
      coaching_upsert: {
        provider: 'stripe',
        provider_customer_id: customerId,
        provider_subscription_id: subscription.id,
        provider_product_id: coachingPlan.productId,
        provider_price_id: coachingPlan.priceId,
        provider_price_lookup_key: coachingPlan.lookupKey,
        status: coachingStatus,
        entitlement_state: coachingEntitlementState,
        billing_currency: coachingPlan.currency,
        billing_interval: coachingPlan.interval,
        current_period_starts_at: toIsoStringOrNull(subscription.current_period_start),
        current_period_ends_at: effectivePeriodEndsAt,
        pending_cancel_effective_at: coachingPendingCancelEffectiveAt,
        pending_cancel_status: coachingPendingCancelEffectiveAt ? 'scheduled' : null,
        livemode: subscription.livemode,
        last_verified_at: nowIso,
        provider_updated_at: nowIso,
      },
      mapping_patch: mappingPatch,
    });

    if (atomicResult.kind === 'conflict') {
      throw new Error(`Stripe mirror conflict: ${atomicResult.reason}`);
    }
    if (atomicResult.kind === 'ignored') {
      return { kind: 'ignored', userId, reason: atomicResult.reason };
    }

    return { kind: 'coaching_plan', userId };
  }

  const isBundled = premium !== null && coaching !== null;

  let premiumSubUpsert: Record<string, unknown> | null = null;
  let premiumProfileUpdate: Record<string, string | null> | null = null;
  if (premium) {
    const canCutoverFromLemon =
      options?.allowCutoverFromLemon === true &&
      migrationMapping !== null &&
      existing?.provider === 'lemon' &&
      existing.provider_subscription_id === migrationMapping.legacy_subscription_id &&
      (migrationMapping.verification_status === 'verified' ||
        migrationMapping.verification_status === 'cutover_completed');

    if (!canCutoverFromLemon && shouldSkipPremiumMirrorForExistingProvider(existing, subscription.id)) {
      return { kind: 'ignored', userId, reason: 'active_different_provider_exists' };
    }

    const pendingPlan = isBundled
      ? NULL_PENDING_PLAN
      : await resolvePendingPlanForSubscription(options?.stripe, subscription, premium.planCode);
    const stripeTrialUsed =
      !isBridgeTrial && (subscription.status === 'trialing' || subscription.trial_start != null);
    const trialUsed = existing?.trial_used === true || stripeTrialUsed;
    const trialUsedAt =
      existing?.trial_used_at ?? (isBridgeTrial ? null : toIsoStringOrNull(subscription.trial_start));

    premiumSubUpsert = {
      provider: 'stripe',
      provider_customer_id: customerId,
      provider_subscription_id: subscription.id,
      provider_product_id: premium.productId,
      provider_price_id: premium.priceId,
      provider_price_lookup_key: premium.lookupKey,
      plan_code: premium.planCode,
      status: mapped.status,
      entitlement_state: mapped.entitlementState,
      trial_used: trialUsed,
      trial_used_at: trialUsedAt,
      current_period_starts_at: toIsoStringOrNull(subscription.current_period_start),
      current_period_ends_at: effectivePeriodEndsAt,
      pending_plan_code: pendingPlan.pendingPlanCode,
      pending_plan_effective_at: pendingPlan.effectiveAt,
      pending_provider_variant_id: pendingPlan.pendingPriceId,
      pending_from_provider_variant_id: pendingPlan.pendingPlanCode ? premium.priceId : null,
      pending_effective_at_snapshot: pendingPlan.effectiveAt,
      pending_status: pendingPlan.pendingPlanCode ? 'scheduled' : null,
      pending_locked_at: null,
      pending_failed_reason: null,
      pending_attempts: 0,
      pending_cancel_effective_at: pendingCancelEffectiveAt,
      pending_cancel_effective_at_snapshot: pendingCancelEffectiveAt,
      pending_cancel_status: pendingCancelEffectiveAt ? 'scheduled' : null,
      pending_cancel_locked_at: null,
      pending_cancel_failed_reason: null,
      pending_cancel_attempts: 0,
      billing_currency: premium.currency,
      billing_interval: premium.interval,
      provider_status: subscription.status,
      provider_updated_at: nowIso,
      ...invoicePreviewColumns,
    };

    premiumProfileUpdate = {
      rank: isActiveEntitlementState(mapped.entitlementState) ? 'premium' : 'free',
    };
    if (customerId) premiumProfileUpdate.stripe_customer_id = customerId;
    if (!isBridgeTrial) {
      const trialStart = toIsoStringOrNull(subscription.trial_start);
      const trialEnd = toIsoStringOrNull(subscription.trial_end);
      if (trialStart) premiumProfileUpdate.stripe_trial_start = trialStart;
      if (trialEnd) premiumProfileUpdate.stripe_trial_end = trialEnd;
    }
  }

  let coachingUpsert: Record<string, unknown> | null = null;
  if (coaching) {
    let coachingStatus = mapped.status;
    let coachingEntitlementState = mapped.entitlementState;
    let coachingPendingCancelEffectiveAt = pendingCancelEffectiveAt;

    if (
      isBundled &&
      !subscription.cancel_at_period_end &&
      (subscription.status === 'active' || subscription.status === 'trialing')
    ) {
      const bundleRemoval = await resolveBundleCoachingRemovalForSubscription(
        options?.stripe,
        subscription,
      );
      if (bundleRemoval.scheduled && bundleRemoval.effectiveAt) {
        coachingStatus = subscription.status === 'trialing' ? 'trial' : 'canceled';
        coachingEntitlementState = 'cancelled_but_active_until_end';
        coachingPendingCancelEffectiveAt = bundleRemoval.effectiveAt;
      }
    }

    coachingUpsert = {
      provider: 'stripe',
      provider_customer_id: customerId,
      provider_subscription_id: subscription.id,
      provider_product_id: coaching.productId,
      provider_price_id: coaching.priceId,
      provider_price_lookup_key: coaching.lookupKey,
      status: coachingStatus,
      entitlement_state: coachingEntitlementState,
      billing_currency: coaching.currency,
      billing_interval: coaching.interval,
      current_period_starts_at: toIsoStringOrNull(subscription.current_period_start),
      current_period_ends_at: effectivePeriodEndsAt,
      pending_cancel_effective_at: coachingPendingCancelEffectiveAt,
      pending_cancel_status: coachingPendingCancelEffectiveAt ? 'scheduled' : null,
      livemode: subscription.livemode,
      last_verified_at: nowIso,
      provider_updated_at: nowIso,
    };
  }

  const atomicResult = await applySubscriptionMirrorAtomic(supabase, {
    user_id: userId,
    provider: 'stripe',
    provider_subscription_id: subscription.id,
    source: mirrorSource,
    provider_event_id: mirrorEventId,
    ...expected,
    allow_cutover_from_lemon: options?.allowCutoverFromLemon === true,
    subscription_upsert: premiumSubUpsert,
    profile_update: premiumProfileUpdate,
    coaching_upsert: coachingUpsert,
    expire_bundled_coaching_sub_id: !coaching && premium ? subscription.id : null,
    mapping_patch: mappingPatch,
  });

  if (atomicResult.kind === 'conflict') {
    throw new Error(`Stripe mirror conflict: ${atomicResult.reason}`);
  }
  if (atomicResult.kind === 'ignored') {
    return { kind: 'ignored', userId, reason: atomicResult.reason };
  }

  if (isBundled) return { kind: 'bundle', userId };
  if (coaching) return { kind: 'coaching', userId };
  return { kind: 'premium', userId };
};

export const userHasPaidPremiumForCoaching = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> => {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('provider, status, entitlement_state, pending_cancel_status')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return false;
  if (data) {
    return hasPaidPremiumForCoaching({ subscription: data, lemonSubscriptionStatus: null });
  }

  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('lemon_subscription_status')
    .eq('id', userId)
    .maybeSingle();
  if (profileError) return false;
  return hasPaidPremiumForCoaching({
    subscription: null,
    lemonSubscriptionStatus: profile?.lemon_subscription_status ?? null,
  });
};

export const userHasCurrentCoaching = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> => {
  const { data, error } = await supabase
    .from('coaching_subscriptions')
    .select('id')
    .eq('user_id', userId)
    .in('entitlement_state', [
      'active',
      'payment_issue_with_access',
      'payment_issue_no_access',
      'cancelled_but_active_until_end',
    ])
    .limit(1)
    .maybeSingle();
  if (error) {
    throw new Error(`Failed to verify existing coaching subscription: ${error.message}`);
  }
  return data != null;
};
