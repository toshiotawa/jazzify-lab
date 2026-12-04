import Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  authenticateRequest,
  billingCorsHeaders,
  ensureEnv,
  getSupabaseServiceClient,
} from './lemonNetlifyCommon';

export { authenticateRequest, billingCorsHeaders, ensureEnv, getSupabaseServiceClient };

export type StripeProductKind = 'premium' | 'coaching';

export type StripeBillingProductParam = StripeProductKind | 'invalid';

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

export const STRIPE_PRICE_LOOKUP_KEYS = {
  premiumMonthly: 'jazzify_premium_monthly_jpy',
  premiumYearly: 'jazzify_premium_yearly_jpy',
  premiumMonthlyUsd: 'jazzify_premium_monthly_usd',
  premiumYearlyUsd: 'jazzify_premium_yearly_usd',
  coachingMonthlyJpy: 'jazzify_coaching_monthly_jpy',
  coachingMonthlyUsd: 'jazzify_coaching_monthly_usd',
} as const;

const LOOKUP_KEY_TO_PRODUCT_KIND: Record<string, StripeProductKind> = {
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthly]: 'premium',
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearly]: 'premium',
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthlyUsd]: 'premium',
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearlyUsd]: 'premium',
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyJpy]: 'coaching',
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyUsd]: 'coaching',
};

const LOOKUP_KEY_TO_PLAN_CODE: Record<string, string> = {
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthly]: 'core_monthly',
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearly]: 'core_yearly',
  [STRIPE_PRICE_LOOKUP_KEYS.premiumMonthlyUsd]: 'core_monthly',
  [STRIPE_PRICE_LOOKUP_KEYS.premiumYearlyUsd]: 'core_yearly',
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyJpy]: 'coaching_monthly',
  [STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyUsd]: 'coaching_monthly',
};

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

interface StripePriceInfo {
  priceId: string;
  productId: string | null;
  lookupKey: string | null;
  productKind: StripeProductKind | null;
  planCode: string;
  currency: 'JPY' | 'USD' | null;
  interval: 'month' | 'year' | null;
}

export interface MappedSubscriptionStatus {
  status: string;
  entitlementState: string;
}

interface StripeMirrorResult {
  kind: 'premium' | 'coaching' | 'ignored';
  userId: string | null;
  reason?: string;
}

interface ExistingSubscriptionForMirror {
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

export const STRIPE_SUBSCRIPTION_EXPAND = ['items.data.price.product', 'schedule'] as const;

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
  return input.preferred_locale === 'en' ? 'USD' : 'JPY';
};

export const stripeCoachingLookupKeyForCurrency = (currency: 'JPY' | 'USD'): string =>
  currency === 'USD'
    ? STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyUsd
    : STRIPE_PRICE_LOOKUP_KEYS.coachingMonthlyJpy;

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

export interface BuildCheckoutSessionInput {
  customerId: string;
  userId: string;
  checkoutIntentId: string;
  productKind: StripeProductKind;
  lookupKey: string;
  priceId: string;
  siteUrl: string;
  trialAlreadyUsed: boolean;
  sessionKind: StripeCheckoutSessionKind;
}

export const buildStripeCheckoutSessionCreateParams = (
  input: BuildCheckoutSessionInput,
): ManagedPaymentsCheckoutSessionCreateParams => {
  const subscriptionDescription =
    input.productKind === 'coaching'
      ? 'Jazzify coaching add-on subscription'
      : 'Jazzify Premium subscription';

  const sessionConfig: ManagedPaymentsCheckoutSessionCreateParams = {
    customer: input.customerId,
    mode: 'subscription',
    line_items: [{ price: input.priceId, quantity: 1 }],
    success_url: `${input.siteUrl}/main#account?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${input.siteUrl}/main#account`,
    client_reference_id: input.userId,
    metadata: {
      checkout_intent_id: input.checkoutIntentId,
      user_id: input.userId,
      product_kind: input.productKind,
      price_lookup_key: input.lookupKey,
    },
    subscription_data: {
      metadata: {
        checkout_intent_id: input.checkoutIntentId,
        user_id: input.userId,
        product_kind: input.productKind,
        price_lookup_key: input.lookupKey,
      },
      description: subscriptionDescription,
      ...(input.productKind === 'premium' && !input.trialAlreadyUsed
        ? { trial_period_days: 7 }
        : {}),
    },
  };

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

export const createStripeCheckoutSessionOnStripe = async (
  stripe: Stripe,
  sessionConfig: ManagedPaymentsCheckoutSessionCreateParams,
  sessionKind: StripeCheckoutSessionKind,
): Promise<Stripe.Checkout.Session> => {
  if (sessionKind === 'global_usd_managed_payments') {
    return stripe.checkout.sessions.create(sessionConfig, {
      apiVersion: STRIPE_MANAGED_PAYMENTS_API_VERSION,
    });
  }
  return stripe.checkout.sessions.create(sessionConfig);
};

export const stripeProductKindForLookupKey = (
  lookupKey: string | null,
): StripeProductKind | null => {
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
  if (profile.preferred_locale === 'en') return false;
  if (profile.billing_currency === 'USD') return false;

  const profileCountryIsJapan = isJapanCountryCode(profile.country);
  if (profileCountryIsJapan === false) return false;

  const geoCountryIsJapan =
    profileCountryIsJapan === null ? isJapanCountryCode(profile.geoCountry) : null;
  if (geoCountryIsJapan === false) return false;

  return (
    profileCountryIsJapan === true ||
    geoCountryIsJapan === true ||
    profile.billing_currency === 'JPY' ||
    profile.preferred_locale === 'ja'
  );
};

export type CheckoutRegionBlockCode =
  | 'region_mismatch_use_japan'
  | 'region_mismatch_use_global';

const CHECKOUT_REGION_BLOCK_COPY: Record<
  CheckoutRegionBlockCode,
  { messageJa: string; messageEn: string }
> = {
  region_mismatch_use_japan: {
    messageJa:
      'アクセス元は日本ですが、アカウント設定が海外向けになっています。日本向け（円・JPY）の決済画面をご利用ください。言語・通貨・居住国を日本向けに合わせてからもう一度お試しください。',
    messageEn:
      'You appear to be in Japan, but your account is set for global (USD) checkout. Please use Japan (JPY) checkout or update your language, currency, and country for Japan.',
  },
  region_mismatch_use_global: {
    messageJa:
      'アクセス元が日本以外ですが、アカウント設定が日本向けになっています。海外向け（USD）の決済画面をご利用ください。VPNをご利用の場合はオフにしてお試しください。',
    messageEn:
      'You appear to be outside Japan, but your account is set for Japan (JPY) checkout. Please use global (USD) checkout or update your settings. If you use a VPN, try turning it off.',
  },
};

export const profileIndicatesJapanCheckout = (profile: JapanStripeEligibilityInput): boolean =>
  isJapanCountryCode(profile.country) === true ||
  profile.preferred_locale === 'ja' ||
  profile.billing_currency === 'JPY';

export const profileIndicatesGlobalCheckout = (profile: JapanStripeEligibilityInput): boolean => {
  if (profile.preferred_locale === 'en') return true;
  if (profile.billing_currency === 'USD') return true;
  const profileCountryIsJapan = isJapanCountryCode(profile.country);
  return profileCountryIsJapan === false;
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
  return null;
};

const paymentMethodCardCountry = (
  paymentMethod: Stripe.PaymentMethod | string | null | undefined,
): string | null => {
  if (paymentMethod == null || typeof paymentMethod === 'string') return null;
  if (paymentMethod.type !== 'card' || paymentMethod.card == null) return null;
  return paymentMethod.card.country ?? null;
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
    const paymentIntentRef = session.payment_intent;
    const paymentIntentId =
      typeof paymentIntentRef === 'string' ? paymentIntentRef : paymentIntentRef?.id ?? null;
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

export const rollbackStripeCheckoutRegionMismatch = async (
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<void> => {
  const subscriptionId = subscriptionIdFromCheckoutSession(session);
  if (subscriptionId) {
    try {
      await stripe.subscriptions.cancel(subscriptionId);
    } catch {
      // Best-effort; entitlement mirror is skipped either way.
    }
  }

  if (session.payment_status !== 'paid') {
    return;
  }

  const paymentIntentRef = session.payment_intent;
  const paymentIntentId =
    typeof paymentIntentRef === 'string' ? paymentIntentRef : paymentIntentRef?.id ?? null;
  if (!paymentIntentId) {
    return;
  }

  try {
    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
    if (typeof paymentIntent.amount_received === 'number' && paymentIntent.amount_received > 0) {
      await stripe.refunds.create({ payment_intent: paymentIntentId });
    }
  } catch {
    // Preserve webhook retry behavior for transient Stripe failures.
  }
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
  status: string | null;
  entitlement_state: string | null;
  pending_cancel_status: string | null;
}

/**
 * Same paid-Premium rule as billing-status can_start_coaching.
 * A subscriptions row wins. With no row, only lemon_subscription_status
 * 'active' counts. 'on_trial' does not.
 */
export const hasPaidPremiumForCoaching = (input: {
  subscription: CoachingPremiumSubscriptionRow | null;
  lemonSubscriptionStatus?: string | null;
}): boolean => {
  if (input.subscription) {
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
      if (subscription.cancel_at_period_end && subscription.current_period_end > nowUnixSeconds) {
        return { status: 'trial', entitlementState: 'cancelled_but_active_until_end' };
      }
      return { status: 'trial', entitlementState: 'active' };
    case 'active':
      if (subscription.cancel_at_period_end && subscription.current_period_end > nowUnixSeconds) {
        return { status: 'canceled', entitlementState: 'cancelled_but_active_until_end' };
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

const priceInfoFromSubscription = (subscription: Stripe.Subscription): StripePriceInfo | null => {
  const price = subscription.items.data[0]?.price ?? null;
  if (!price) return null;
  const lookupKey = price.lookup_key ?? null;
  return {
    priceId: price.id,
    productId: getStringId(price.product),
    lookupKey,
    productKind: stripeProductKindForLookupKey(lookupKey),
    planCode: stripePlanCodeForLookupKey(lookupKey),
    currency: normalizeCurrency(price.currency),
    interval: normalizeInterval(price.recurring?.interval),
  };
};

export const resolveStripePriceByLookupKey = async (
  stripe: Stripe,
  lookupKey: string,
): Promise<Stripe.Price> => {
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
  const { data } = await supabase
    .from('subscriptions')
    .select('provider, provider_subscription_id, entitlement_state, trial_used, trial_used_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (!data) return null;
  return {
    provider: data.provider,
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
      isActiveEntitlementState(existing.entitlement_state)
    );
  }
  return existing.provider !== 'none' && isActiveEntitlementState(existing.entitlement_state);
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

export const resolvePendingPlanFromScheduleObject = (
  schedule: Stripe.SubscriptionSchedule | null,
  currentPlanCode: string,
  cancelAtPeriodEnd: boolean,
): PendingPlanResolution => {
  if (cancelAtPeriodEnd) return NULL_PENDING_PLAN;
  if (!schedule || schedule.status !== 'active') return NULL_PENDING_PLAN;

  const currentPhaseEnd = schedule.current_phase?.end_date ?? null;
  if (currentPhaseEnd == null) return NULL_PENDING_PLAN;

  const phases = [...(schedule.phases ?? [])].sort((a, b) => a.start_date - b.start_date);
  const nextPhase = phases.find((phase) => phase.start_date >= currentPhaseEnd) ?? null;
  if (!nextPhase) return NULL_PENDING_PLAN;

  const nextPrice = nextPhase.items?.[0]?.price ?? null;
  const nextPriceId = typeof nextPrice === 'string' ? nextPrice : (nextPrice?.id ?? null);
  const nextLookupKey =
    typeof nextPrice === 'string' || !nextPrice || !('lookup_key' in nextPrice)
      ? null
      : (nextPrice.lookup_key ?? null);
  const pendingPlanCode = stripePlanCodeForLookupKey(nextLookupKey);
  if (pendingPlanCode === 'unknown' || pendingPlanCode === currentPlanCode || !nextPriceId) {
    return NULL_PENDING_PLAN;
  }

  const effectiveAt = toIsoStringOrNull(nextPhase.start_date);
  if (!effectiveAt) return NULL_PENDING_PLAN;

  return { pendingPlanCode, pendingPriceId: nextPriceId, effectiveAt };
};

export const resolvePendingPlanForSubscription = async (
  stripe: Stripe | undefined,
  subscription: Stripe.Subscription,
  currentPlanCode: string,
): Promise<PendingPlanResolution> => {
  if (subscription.cancel_at_period_end) return NULL_PENDING_PLAN;

  const scheduleId = extractActiveScheduleId(subscription);
  if (!scheduleId) return NULL_PENDING_PLAN;

  let schedule: Stripe.SubscriptionSchedule | null =
    typeof subscription.schedule === 'object' && subscription.schedule?.id === scheduleId
      ? subscription.schedule
      : null;

  const scheduleNeedsPriceExpansion = (value: Stripe.SubscriptionSchedule | null): boolean =>
    value?.phases?.some((phase) => typeof phase.items?.[0]?.price === 'string') === true;

  if ((!schedule || scheduleNeedsPriceExpansion(schedule)) && stripe) {
    schedule = await stripe.subscriptionSchedules.retrieve(scheduleId, {
      expand: ['phases.items.price'],
    });
  }

  if (!schedule) return NULL_PENDING_PLAN;

  return resolvePendingPlanFromScheduleObject(
    schedule,
    currentPlanCode,
    subscription.cancel_at_period_end,
  );
};

export const mirrorStripeSubscription = async (
  supabase: SupabaseClient,
  subscription: Stripe.Subscription,
  options?: { stripe?: Stripe },
): Promise<StripeMirrorResult> => {
  const priceInfo = priceInfoFromSubscription(subscription);
  if (!priceInfo?.productKind)
    return { kind: 'ignored', userId: null, reason: 'unknown_price_lookup_key' };

  const userId = await findUserIdForStripeSubscription(supabase, subscription);
  if (!userId) return { kind: 'ignored', userId: null, reason: 'user_not_found' };

  const customerId = getStringId(subscription.customer);
  const mapped = mapStripeSubscriptionStatus(subscription);
  const pendingCancelEffectiveAt =
    subscription.cancel_at_period_end &&
    (subscription.status === 'active' || subscription.status === 'trialing')
      ? toIsoStringOrNull(subscription.current_period_end)
      : null;

  if (priceInfo.productKind === 'coaching') {
    const { error } = await supabase.from('coaching_subscriptions').upsert(
      {
        user_id: userId,
        provider: 'stripe',
        provider_customer_id: customerId,
        provider_subscription_id: subscription.id,
        provider_product_id: priceInfo.productId,
        provider_price_id: priceInfo.priceId,
        provider_price_lookup_key: priceInfo.lookupKey,
        status: mapped.status,
        entitlement_state: mapped.entitlementState,
        billing_currency: priceInfo.currency,
        billing_interval: priceInfo.interval,
        current_period_starts_at: toIsoStringOrNull(subscription.current_period_start),
        current_period_ends_at: toIsoStringOrNull(subscription.current_period_end),
        pending_cancel_effective_at: pendingCancelEffectiveAt,
        pending_cancel_status: pendingCancelEffectiveAt ? 'scheduled' : null,
        livemode: subscription.livemode,
        last_verified_at: new Date().toISOString(),
        provider_updated_at: new Date().toISOString(),
      },
      { onConflict: 'provider,provider_subscription_id' },
    );
    if (error) throw new Error(`Failed to mirror coaching subscription: ${error.message}`);
    return { kind: 'coaching', userId };
  }

  const existing = await fetchExistingSubscriptionForMirror(supabase, userId);
  if (shouldSkipPremiumMirrorForExistingProvider(existing, subscription.id)) {
    return { kind: 'ignored', userId, reason: 'active_different_provider_exists' };
  }

  const pendingPlan = await resolvePendingPlanForSubscription(
    options?.stripe,
    subscription,
    priceInfo.planCode,
  );
  const stripeTrialUsed = subscription.status === 'trialing' || subscription.trial_start != null;
  const trialUsed = existing?.trial_used === true || stripeTrialUsed;
  const trialUsedAt = existing?.trial_used_at ?? toIsoStringOrNull(subscription.trial_start);

  const { error } = await supabase.from('subscriptions').upsert(
    {
      user_id: userId,
      provider: 'stripe',
      provider_customer_id: customerId,
      provider_subscription_id: subscription.id,
      provider_product_id: priceInfo.productId,
      provider_price_id: priceInfo.priceId,
      provider_price_lookup_key: priceInfo.lookupKey,
      plan_code: priceInfo.planCode,
      status: mapped.status,
      entitlement_state: mapped.entitlementState,
      trial_used: trialUsed,
      trial_used_at: trialUsedAt,
      current_period_starts_at: toIsoStringOrNull(subscription.current_period_start),
      current_period_ends_at: toIsoStringOrNull(subscription.current_period_end),
      pending_plan_code: pendingPlan.pendingPlanCode,
      pending_plan_effective_at: pendingPlan.effectiveAt,
      pending_provider_variant_id: pendingPlan.pendingPriceId,
      pending_from_provider_variant_id: pendingPlan.pendingPlanCode ? priceInfo.priceId : null,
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
      billing_currency: priceInfo.currency,
      billing_interval: priceInfo.interval,
      provider_status: subscription.status,
      provider_updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  if (error) throw new Error(`Failed to mirror Stripe subscription: ${error.message}`);

  const profileUpdates: Record<string, string | null> = {
    rank: isActiveEntitlementState(mapped.entitlementState) ? 'premium' : 'free',
  };
  if (customerId) profileUpdates.stripe_customer_id = customerId;
  const trialStart = toIsoStringOrNull(subscription.trial_start);
  const trialEnd = toIsoStringOrNull(subscription.trial_end);
  if (trialStart) profileUpdates.stripe_trial_start = trialStart;
  if (trialEnd) profileUpdates.stripe_trial_end = trialEnd;

  const { error: profileError } = await supabase
    .from('profiles')
    .update(profileUpdates)
    .eq('id', userId);
  if (profileError) throw new Error(`Failed to update profile membership: ${profileError.message}`);

  return { kind: 'premium', userId };
};

export const userHasPaidPremiumForCoaching = async (
  supabase: SupabaseClient,
  userId: string,
): Promise<boolean> => {
  const { data, error } = await supabase
    .from('subscriptions')
    .select('status, entitlement_state, pending_cancel_status')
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
  const { data } = await supabase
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
  return data != null;
};
