import Stripe from 'stripe';
import { vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  STRIPE_SUBSCRIPTION_EXPAND,
  assertUsdPriceEligibleForManagedPayments,
  buildPreservedPhaseItemDiscounts,
  buildPreservedScheduleDiscounts,
  buildStripeCheckoutSessionCreateParams,
  claimBlankJapanCountry,
  createStripeCheckoutSessionOnStripe,
  extractActiveScheduleId,
  extractPreservedPhaseItemDiscounts,
  extractSubscriptionItemsByKind,
  getStripeClient,
  isSingleCoachingPlanLookupKey,
  stripeCoachingPlanLookupKeyForCurrency,
  hasPaidPremiumForCoaching,
  isJapanStripeEligible,
  jpyCheckoutAutomaticTaxEnabled,
  mapStripeSubscriptionStatus,
  mirrorStripeSubscription,
  parseStripeBillingProduct,
  resolveBundleCoachingRemovalFromScheduleObject,
  resolveCampaignTargetPlan,
  resolveExpectedStripeLivemode,
  resolvePendingPlanFromScheduleObject,
  resolvePreservedScheduleDiscounts,
  selectBestBillingCampaignRow,
  shouldApplyCoachingPlanCampaignCoupon,
  evaluateCompletedCheckoutRegion,
  premiumCheckoutKindFromLookupKey,
  profileIndicatesGlobalCheckout,
  profileIndicatesJapanCheckout,
  resolveCheckoutRegionDecision,
  resolvePremiumCheckoutKind,
  stripeGlobalPremiumCheckoutEnabled,
  stripeLookupKeyForPlan,
  stripeProductKindForLookupKey,
  syncUserBillingRegion,
  userHasPaidPremiumForCoaching,
  validateStripeCouponForCheckout,
} from '../../netlify/functions/lib/stripeBilling';
import { shouldSkipLemonMirrorForExistingProvider } from '../../netlify/functions/lib/lemonSubscriptionMirror';
import { scheduleStripePlanChange } from '../../netlify/functions/stripeChangePlan';
import { scheduleBundleCoachingRemoval } from '../../netlify/functions/stripeCancelSubscription';
import {
  isJapanStripeEligible as isClientJapanStripeEligible,
  isStripePremiumCheckoutEnabled,
} from '@/utils/billingCurrency';

describe('stripe billing helpers', () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('maps cancel_at_period_end only for active-like Stripe subscriptions', () => {
    expect(
      mapStripeSubscriptionStatus(
        {
          status: 'active',
          cancel_at_period_end: true,
          current_period_end: 200,
        },
        100,
      ),
    ).toEqual({ status: 'canceled', entitlementState: 'cancelled_but_active_until_end' });

    expect(
      mapStripeSubscriptionStatus(
        {
          status: 'active',
          cancel_at_period_end: true,
          current_period_end: 100,
        },
        100,
      ),
    ).toEqual({ status: 'expired', entitlementState: 'expired' });

    expect(
      mapStripeSubscriptionStatus(
        {
          status: 'incomplete',
          cancel_at_period_end: true,
          current_period_end: 200,
        },
        100,
      ),
    ).toEqual({ status: 'past_due', entitlementState: 'payment_issue_no_access' });
  });

  it('maps unknown Stripe statuses into DB-safe values', () => {
    expect(
      mapStripeSubscriptionStatus({
        status: 'future_status',
        cancel_at_period_end: false,
        current_period_end: 200,
      } as never),
    ).toEqual({ status: 'past_due', entitlementState: 'payment_issue_no_access' });
  });

  it('enforces Stripe key livemode against deployment mode', () => {
    process.env.STRIPE_EXPECTED_LIVEMODE = 'false';
    process.env.STRIPE_SECRET_KEY = 'sk_test_example';
    expect(resolveExpectedStripeLivemode()).toBe(false);
    expect(() => getStripeClient()).not.toThrow();

    process.env.STRIPE_SECRET_KEY = 'sk_live_example';
    expect(() => getStripeClient()).toThrow(/livemode/);
  });

  it('resolves Japan Stripe eligibility strictly and keeps overseas/unknown users on Lemon', () => {
    expect(isJapanStripeEligible({ billing_currency: 'JPY' })).toBe(true);
    expect(isJapanStripeEligible({ billing_currency: 'USD' })).toBe(false);
    expect(isJapanStripeEligible({ country: 'JP', preferred_locale: 'ja' })).toBe(true);
    expect(isJapanStripeEligible({ country: 'JP', preferred_locale: 'en' })).toBe(false);
    expect(isJapanStripeEligible({ country: 'US', preferred_locale: 'ja' })).toBe(false);
    expect(isJapanStripeEligible({ country: 'US', billing_currency: 'JPY' })).toBe(false);
    expect(isJapanStripeEligible({ geoCountry: 'US', billing_currency: 'JPY' })).toBe(false);
    expect(isJapanStripeEligible({ geoCountry: 'JP' })).toBe(true);
    expect(isJapanStripeEligible({ country: 'JP', geoCountry: 'US' })).toBe(true);
    expect(isJapanStripeEligible({ preferred_locale: 'ja' })).toBe(true);
    expect(isJapanStripeEligible({ preferred_locale: 'en' })).toBe(false);
    expect(isJapanStripeEligible({})).toBe(false);

    expect(
      isClientJapanStripeEligible({
        country: 'JP',
        billing_currency: 'JPY',
        preferred_locale: 'ja',
        isEnglishCopy: true,
      }),
    ).toBe(true);
    expect(
      isClientJapanStripeEligible({
        country: 'JP',
        billing_currency: null,
        preferred_locale: 'ja',
        isEnglishCopy: true,
      }),
    ).toBe(false);
    expect(
      isClientJapanStripeEligible({
        country: 'JP',
        billing_currency: 'JPY',
        preferred_locale: 'ja',
        isEnglishCopy: false,
      }),
    ).toBe(true);
    expect(isClientJapanStripeEligible({})).toBe(false);
    expect(isStripePremiumCheckoutEnabled(undefined)).toBe(false);
    expect(isStripePremiumCheckoutEnabled('false')).toBe(false);
    expect(isStripePremiumCheckoutEnabled('true')).toBe(true);
  });

  it('skips Lemon webhook mirroring when an active non-Lemon subscription exists', () => {
    expect(
      shouldSkipLemonMirrorForExistingProvider({
        provider: 'stripe',
        entitlement_state: 'active',
      }),
    ).toBe(true);
    expect(
      shouldSkipLemonMirrorForExistingProvider({
        provider: 'stripe',
        entitlement_state: 'cancelled_but_active_until_end',
      }),
    ).toBe(true);
    expect(
      shouldSkipLemonMirrorForExistingProvider({
        provider: 'apple',
        entitlement_state: 'payment_issue_with_access',
      }),
    ).toBe(true);
    expect(
      shouldSkipLemonMirrorForExistingProvider({
        provider: 'stripe',
        entitlement_state: 'expired',
      }),
    ).toBe(true);
    expect(
      shouldSkipLemonMirrorForExistingProvider({
        provider: 'lemon',
        entitlement_state: 'active',
      }),
    ).toBe(false);
    expect(
      shouldSkipLemonMirrorForExistingProvider({
        provider: 'none',
        entitlement_state: 'active',
      }),
    ).toBe(false);
    expect(shouldSkipLemonMirrorForExistingProvider(null)).toBe(false);
  });

  it('rejects invalid billing product JSON instead of defaulting to premium', () => {
    expect(parseStripeBillingProduct('{not json')).toBe('invalid');
    expect(parseStripeBillingProduct(JSON.stringify({ product: 'coaching' }))).toBe('coaching');
    expect(parseStripeBillingProduct(JSON.stringify([]))).toBe('invalid');
    expect(parseStripeBillingProduct(JSON.stringify(123))).toBe('invalid');
    expect(parseStripeBillingProduct(null)).toBe('premium');
  });

  it('throws for invalid STRIPE_EXPECTED_LIVEMODE values', () => {
    process.env.STRIPE_EXPECTED_LIVEMODE = 'TRUE';
    expect(() => resolveExpectedStripeLivemode()).toThrow(/Invalid STRIPE_EXPECTED_LIVEMODE/);
    process.env.STRIPE_EXPECTED_LIVEMODE = '1';
    expect(() => resolveExpectedStripeLivemode()).toThrow(/Invalid STRIPE_EXPECTED_LIVEMODE/);
  });

  it('extractActiveScheduleId ignores released schedules', () => {
    expect(extractActiveScheduleId({ schedule: null })).toBeNull();
    expect(extractActiveScheduleId({ schedule: 'sch_1' })).toBe('sch_1');
    expect(
      extractActiveScheduleId({
        schedule: { id: 'sch_2', status: 'released', object: 'subscription_schedule' } as Stripe.SubscriptionSchedule,
      }),
    ).toBeNull();
    expect(
      extractActiveScheduleId({
        schedule: { id: 'sch_3', status: 'active', object: 'subscription_schedule' } as Stripe.SubscriptionSchedule,
      }),
    ).toBe('sch_3');
  });

  it('resolvePendingPlanFromScheduleObject picks future phase by start_date', () => {
    const schedule = {
      id: 'sch_future',
      status: 'active',
      current_phase: { start_date: 100, end_date: 200 },
      phases: [
        { start_date: 100, end_date: 200, items: [{ price: { id: 'price_monthly', lookup_key: 'jazzify_premium_monthly_jpy' } }] },
        { start_date: 200, end_date: 300, items: [{ price: { id: 'price_yearly', lookup_key: 'jazzify_premium_yearly_jpy' } }] },
      ],
    } as unknown as Stripe.SubscriptionSchedule;

    const resolved = resolvePendingPlanFromScheduleObject(schedule, 'core_monthly', false);
    expect(resolved.pendingPlanCode).toBe('core_yearly');
    expect(resolved.pendingPriceId).toBe('price_yearly');

    expect(
      resolvePendingPlanFromScheduleObject(schedule, 'core_monthly', true).pendingPlanCode,
    ).toBeNull();
    expect(
      resolvePendingPlanFromScheduleObject(null, 'core_monthly', false).pendingPlanCode,
    ).toBeNull();
  });

  it('scheduleStripePlanChange includes iterations:1 and end_behavior release', async () => {
    const update = vi.fn().mockResolvedValue({});
    const release = vi.fn().mockResolvedValue({});
    const create = vi.fn().mockResolvedValue({
      id: 'sch_new',
      current_phase: { start_date: 50, end_date: 100 },
    });

    const stripe = {
      subscriptionSchedules: { create, update, release },
    } as unknown as Stripe;

    const current = {
      id: 'sub_1',
      current_period_start: 50,
      current_period_end: 100,
      trial_end: 80,
      items: { data: [{ price: { id: 'price_m' }, quantity: 1 }] },
    } as Stripe.Subscription;

    await scheduleStripePlanChange(stripe, current, 'price_y');

    expect(update).toHaveBeenCalledWith(
      'sch_new',
      expect.objectContaining({
        end_behavior: 'release',
        phases: [
          expect.objectContaining({ trial_end: 80 }),
          expect.objectContaining({ iterations: 1, items: [{ price: 'price_y', quantity: 1 }] }),
        ],
      }),
    );
  });

  it('treats a legacy Lemon active profile as paid Premium only when no subscription row exists', () => {
    expect(
      hasPaidPremiumForCoaching({
        subscription: null,
        lemonSubscriptionStatus: 'active',
      }),
    ).toBe(true);
    expect(
      hasPaidPremiumForCoaching({
        subscription: null,
        lemonSubscriptionStatus: 'on_trial',
      }),
    ).toBe(false);
    expect(
      hasPaidPremiumForCoaching({
        subscription: {
          status: 'expired',
          entitlement_state: 'expired',
          pending_cancel_status: null,
        },
        lemonSubscriptionStatus: 'active',
      }),
    ).toBe(false);
    expect(
      hasPaidPremiumForCoaching({
        subscription: {
          status: 'active',
          entitlement_state: 'active',
          pending_cancel_status: null,
        },
        lemonSubscriptionStatus: null,
      }),
    ).toBe(true);
    expect(
      hasPaidPremiumForCoaching({
        subscription: {
          provider: 'stripe',
          status: 'active',
          entitlement_state: 'active',
          pending_cancel_status: null,
        },
        lemonSubscriptionStatus: null,
      }),
    ).toBe(true);
    expect(
      hasPaidPremiumForCoaching({
        subscription: {
          provider: 'lemon',
          status: 'active',
          entitlement_state: 'active',
          pending_cancel_status: null,
        },
        lemonSubscriptionStatus: null,
      }),
    ).toBe(true);
    expect(
      hasPaidPremiumForCoaching({
        subscription: {
          provider: 'apple',
          status: 'active',
          entitlement_state: 'active',
          pending_cancel_status: null,
        },
        lemonSubscriptionStatus: null,
      }),
    ).toBe(false);
  });

  it('reads the Lemon profile fallback from the same sources as billing-status', async () => {
    const supabase = supabaseWithRows(null, 'active');
    await expect(userHasPaidPremiumForCoaching(supabase, 'user-1')).resolves.toBe(true);

    const trial = supabaseWithRows(null, 'on_trial');
    await expect(userHasPaidPremiumForCoaching(trial, 'user-1')).resolves.toBe(false);

    const expiredRow = supabaseWithRows(
      {
        status: 'expired',
        entitlement_state: 'expired',
        pending_cancel_status: null,
      },
      'active',
    );
    await expect(userHasPaidPremiumForCoaching(expiredRow, 'user-1')).resolves.toBe(false);

    const appleActiveRow = supabaseWithRows(
      {
        provider: 'apple',
        status: 'active',
        entitlement_state: 'active',
        pending_cancel_status: null,
      },
      null,
    );
    await expect(userHasPaidPremiumForCoaching(appleActiveRow, 'user-1')).resolves.toBe(false);
  });

  it('claims JP only for a blank country when geo is Japan, and never overwrites a country', async () => {
    const writes: Array<{ country: string; match: string | null }> = [];
    const supabase = supabaseCountryWriter(null, writes);
    await expect(claimBlankJapanCountry(supabase, 'user-1', null, 'JP')).resolves.toEqual({
      ok: true,
      country: 'JP',
      claimed: true,
    });
    expect(writes).toEqual([{ country: 'JP', match: null }]);

    await expect(claimBlankJapanCountry(supabase, 'user-1', 'US', 'JP')).resolves.toEqual({
      ok: true,
      country: 'US',
      claimed: false,
    });
    expect(writes).toHaveLength(1);

    await expect(claimBlankJapanCountry(supabase, 'user-1', '   ', 'US')).resolves.toEqual({
      ok: false,
      reason: 'geo_not_japan',
    });
  });

  it('keeps Stripe Tax off for JPY checkout unless the env flag is set', () => {
    expect(jpyCheckoutAutomaticTaxEnabled({})).toBe(false);
    expect(jpyCheckoutAutomaticTaxEnabled({ STRIPE_JPY_AUTOMATIC_TAX: 'false' })).toBe(false);
    expect(jpyCheckoutAutomaticTaxEnabled({ STRIPE_JPY_AUTOMATIC_TAX: 'true' })).toBe(true);
  });

  it('maps USD premium lookup keys to premium product kinds', () => {
    expect(stripeProductKindForLookupKey('jazzify_premium_monthly_usd')).toBe('premium');
    expect(stripeProductKindForLookupKey('jazzify_premium_yearly_usd')).toBe('premium');
    expect(stripeLookupKeyForPlan('premium', 'monthly', 'USD')).toBe('jazzify_premium_monthly_usd');
    expect(stripeLookupKeyForPlan('premium', 'yearly', 'USD')).toBe('jazzify_premium_yearly_usd');
    expect(stripeProductKindForLookupKey('unknown_key')).toBeNull();
  });

  it('blocks checkout when geo and profile regions disagree or region is tax-unsupported', () => {
    expect(
      resolveCheckoutRegionDecision(
        { country: 'JP', preferred_locale: 'en', billing_currency: 'USD' },
        'JP',
        'premium',
      ).action,
    ).toBe('block');
    expect(
      resolveCheckoutRegionDecision(
        { country: 'JP', preferred_locale: 'ja', billing_currency: 'JPY' },
        'US',
        'premium',
      ).action,
    ).toBe('block');
    expect(
      resolveCheckoutRegionDecision(
        { country: 'US', preferred_locale: 'en', billing_currency: 'USD' },
        'US',
        'premium',
        { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' },
      ),
    ).toEqual({
      action: 'allow',
      japanEligible: false,
      checkoutKind: 'global_usd_managed_payments',
    });
    // Overseas Japanese-speaking user synced to US / USD is allowed without mismatch block.
    expect(
      resolveCheckoutRegionDecision(
        { country: 'US', preferred_locale: 'ja', billing_currency: 'USD' },
        'US',
        'premium',
        { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' },
      ),
    ).toEqual({
      action: 'allow',
      japanEligible: false,
      checkoutKind: 'global_usd_managed_payments',
    });
    // Japan resident viewing English UI synced to JP / JPY is allowed on Japan JPY checkout.
    expect(
      resolveCheckoutRegionDecision(
        { country: 'JP', preferred_locale: 'en', billing_currency: 'JPY' },
        'JP',
        'premium',
      ),
    ).toEqual({
      action: 'allow',
      japanEligible: true,
      checkoutKind: 'japan_jpy',
    });

    // Brazil and Argentina are blocked as tax-unsupported Managed Payments regions.
    const brDecision = resolveCheckoutRegionDecision(
      { country: 'BR', preferred_locale: 'en', billing_currency: 'USD' },
      'BR',
      'premium',
      { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' },
    );
    expect(brDecision.action).toBe('block');
    if (brDecision.action === 'block') {
      expect(brDecision.code).toBe('unsupported_region_tax');
    }

    const arDecision = resolveCheckoutRegionDecision(
      { country: 'AR', preferred_locale: 'en', billing_currency: 'USD' },
      'AR',
      'premium',
      { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' },
    );
    expect(arDecision.action).toBe('block');
    if (arDecision.action === 'block') {
      expect(arDecision.code).toBe('unsupported_region_tax');
    }

    // Missing geo header still blocks when stored profile country is tax-unsupported.
    const missingGeoBr = resolveCheckoutRegionDecision(
      { country: 'BR', preferred_locale: 'en', billing_currency: 'USD' },
      null,
      'premium',
      { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' },
    );
    expect(missingGeoBr.action).toBe('block');
    if (missingGeoBr.action === 'block') {
      expect(missingGeoBr.code).toBe('unsupported_region_tax');
    }

    // Stored BR profile accessing from supported US geo prompts region sync rather than hard tax block.
    const movedFromBrToUs = resolveCheckoutRegionDecision(
      { country: 'BR', preferred_locale: 'en', billing_currency: 'USD' },
      'US',
      'premium',
      { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' },
    );
    expect(movedFromBrToUs.action).toBe('block');
    if (movedFromBrToUs.action === 'block') {
      expect(movedFromBrToUs.code).toBe('region_mismatch_use_global');
    }

    expect(profileIndicatesJapanCheckout({ country: 'JP' })).toBe(true);
    expect(profileIndicatesGlobalCheckout({ preferred_locale: 'en' })).toBe(true);
  });

  it('evaluates completed checkout billing and card countries including tax-unsupported regions', () => {
    expect(premiumCheckoutKindFromLookupKey('jazzify_premium_monthly_jpy')).toBe('japan_jpy');
    expect(evaluateCompletedCheckoutRegion('japan_jpy', 'US', null)).toBe(
      'region_mismatch_use_global',
    );
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'JP', null)).toBe(
      'region_mismatch_use_japan',
    );
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'US', 'US')).toBeNull();
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'BR', 'BR')).toBe(
      'unsupported_region_tax',
    );
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'AR', null)).toBe(
      'unsupported_region_tax',
    );
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', null, 'BR')).toBe(
      'unsupported_region_tax',
    );
    // Supported US billing address with a foreign card is allowed.
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'US', 'BR')).toBeNull();
  });

  it('resolves premium checkout kind from Japan eligibility and the global server flag', () => {
    expect(resolvePremiumCheckoutKind('coaching', false, { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' })).toBe(
      'global_usd_managed_payments',
    );
    expect(resolvePremiumCheckoutKind('premium', true, {})).toBe('japan_jpy');
    expect(resolvePremiumCheckoutKind('premium', false, {})).toBe('ineligible');
    expect(
      resolvePremiumCheckoutKind('premium', false, { STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' }),
    ).toBe('global_usd_managed_payments');
    expect(stripeGlobalPremiumCheckoutEnabled({ STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT: 'true' })).toBe(
      true,
    );
  });

  it('builds Managed Payments sessions without unsupported params and JPY sessions separately', () => {
    const common = {
      customerId: 'cus_1',
      userId: 'user-1',
      checkoutIntentId: 'intent-1',
      productKind: 'premium' as const,
      lookupKey: 'jazzify_premium_monthly_usd',
      priceId: 'price_usd',
      siteUrl: 'https://example.com',
      trialAlreadyUsed: false,
    };

    const mpSession = buildStripeCheckoutSessionCreateParams({
      ...common,
      sessionKind: 'global_usd_managed_payments',
    });
    expect(mpSession.managed_payments).toEqual({ enabled: true });
    expect(mpSession.automatic_tax).toBeUndefined();
    expect(mpSession.customer_update).toBeUndefined();
    expect(mpSession.payment_method_types).toBeUndefined();

    const jpySession = buildStripeCheckoutSessionCreateParams({
      ...common,
      lookupKey: 'jazzify_premium_monthly_jpy',
      priceId: 'price_jpy',
      sessionKind: 'japan_jpy',
    });
    expect(jpySession.managed_payments).toBeUndefined();
    expect(jpySession.billing_address_collection).toBe('required');
    expect(jpySession.automatic_tax).toBeUndefined();

    process.env.STRIPE_JPY_AUTOMATIC_TAX = 'true';
    const taxedJpy = buildStripeCheckoutSessionCreateParams({
      ...common,
      lookupKey: 'jazzify_premium_monthly_jpy',
      priceId: 'price_jpy',
      sessionKind: 'japan_jpy',
    });
    expect(taxedJpy.automatic_tax).toEqual({ enabled: true });
    expect(taxedJpy.customer_update).toEqual({ address: 'auto' });
  });

  it('requires inclusive USD prices for Managed Payments checkout', () => {
    expect(() =>
      assertUsdPriceEligibleForManagedPayments({
        currency: 'jpy',
        tax_behavior: 'inclusive',
      } as Stripe.Price),
    ).toThrow(/USD price/);
    expect(() =>
      assertUsdPriceEligibleForManagedPayments({
        currency: 'usd',
        tax_behavior: 'exclusive',
      } as Stripe.Price),
    ).toThrow(/tax_behavior=inclusive/);
    expect(() =>
      assertUsdPriceEligibleForManagedPayments({
        currency: 'usd',
        tax_behavior: 'inclusive',
      } as Stripe.Price),
    ).not.toThrow();
  });

  it('mirrors USD premium subscriptions into rank premium', async () => {
    const writes: Array<{ table: string; payload: Record<string, unknown> }> = [];
    const supabase = {
      rpc: async (fn: string, args: { p_payload: Record<string, unknown> }) => {
        if (fn === 'apply_billing_subscription_mirror') {
          const p = args.p_payload;
          if (p.subscription_upsert) {
            writes.push({ table: 'subscriptions', payload: p.subscription_upsert as Record<string, unknown> });
          }
          if (p.profile_update) {
            writes.push({ table: 'profiles', payload: p.profile_update as Record<string, unknown> });
          }
          return { data: { kind: 'applied', mapping_id: null, before_provider: 'stripe' }, error: null };
        }
        return { data: null, error: { message: 'Unexpected rpc' } };
      },
      from: (table: string) => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => {
            if (table === 'profiles') return { data: { id: 'user-1' }, error: null };
            if (table === 'subscriptions') {
              return {
                data: {
                  provider: 'stripe',
                  provider_subscription_id: 'sub_usd',
                  entitlement_state: 'expired',
                  trial_used: false,
                  trial_used_at: null,
                },
                error: null,
              };
            }
            return { data: null, error: null };
          },
          upsert: async (payload: Record<string, unknown>) => {
            writes.push({ table, payload });
            return { error: null };
          },
          update(payload: Record<string, unknown>) {
            writes.push({ table, payload });
            return {
              eq: async () => ({ error: null }),
            };
          },
        };
        return chain;
      },
    } as unknown as SupabaseClient;

    const subscription = {
      id: 'sub_usd',
      livemode: false,
      status: 'active',
      cancel_at_period_end: false,
      current_period_start: 1,
      current_period_end: 2,
      customer: 'cus_1',
      metadata: { user_id: 'user-1' },
      items: {
        data: [
          {
            price: {
              id: 'price_usd',
              lookup_key: 'jazzify_premium_monthly_usd',
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_1',
            },
          },
        ],
      },
    } as Stripe.Subscription;

    process.env.STRIPE_EXPECTED_LIVEMODE = 'false';
    const result = await mirrorStripeSubscription(supabase, subscription);
    expect(result.kind).toBe('premium');
    expect(
      writes.find((w) => w.table === 'profiles' && w.payload.rank === 'premium'),
    ).toBeDefined();
    expect(
      writes.find(
        (w) =>
          w.table === 'subscriptions' &&
          w.payload.provider_price_lookup_key === 'jazzify_premium_monthly_usd',
      ),
    ).toBeDefined();
  });

  it('only applies Coaching plan campaign coupons to coaching_plan monthly lookup keys', () => {
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'coaching_plan',
        lookupKey: 'jazzify_coaching_plan_monthly_jpy',
      }),
    ).toBe(true);
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'bundle',
        lookupKey: 'jazzify_coaching_plan_monthly_usd',
      }),
    ).toBe(true);
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'premium',
        lookupKey: 'jazzify_premium_monthly_jpy',
      }),
    ).toBe(false);
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'coaching',
        lookupKey: 'jazzify_coaching_monthly_jpy',
      }),
    ).toBe(false);
  });

  it('applies 7-day trial only to first-time bundles and switches discounts vs allow_promotion_codes exclusively', () => {
    const standalonePremium = buildStripeCheckoutSessionCreateParams({
      customerId: 'cus_1',
      userId: 'user-1',
      checkoutIntentId: 'intent-1',
      productKind: 'premium',
      lookupKey: 'jazzify_premium_monthly_jpy',
      priceId: 'price_prem_jpy',
      siteUrl: 'https://example.com',
      trialAlreadyUsed: false,
      sessionKind: 'japan_jpy',
    });
    expect(standalonePremium.subscription_data?.trial_period_days).toBeUndefined();
    expect(standalonePremium.allow_promotion_codes).toBe(true);
    expect(standalonePremium.discounts).toBeUndefined();

    const coachingPlanCampaign = buildStripeCheckoutSessionCreateParams({
      customerId: 'cus_1',
      userId: 'user-1',
      checkoutIntentId: 'intent-1b',
      productKind: 'coaching_plan',
      lookupKey: 'jazzify_coaching_plan_monthly_jpy',
      priceId: 'price_coach_plan_jpy',
      appliedCouponId: 'JAN2027COACH',
      campaignId: 'camp-jan2027',
      siteUrl: 'https://example.com',
      trialAlreadyUsed: false,
      sessionKind: 'japan_jpy',
    });
    expect(coachingPlanCampaign.subscription_data?.trial_period_days).toBe(7);
    expect(coachingPlanCampaign.discounts).toEqual([{ coupon: 'JAN2027COACH' }]);
    expect(coachingPlanCampaign.allow_promotion_codes).toBeUndefined();

    const firstBundleWithCampaign = buildStripeCheckoutSessionCreateParams({
      customerId: 'cus_1',
      userId: 'user-1',
      checkoutIntentId: 'intent-2',
      productKind: 'bundle',
      lookupKey: 'jazzify_premium_monthly_jpy',
      priceId: 'price_prem_jpy',
      secondaryPriceId: 'price_coach_jpy',
      secondaryLookupKey: 'jazzify_coaching_monthly_jpy',
      appliedCouponId: 'WINTER50',
      campaignId: 'camp-1',
      siteUrl: 'https://example.com',
      trialAlreadyUsed: false,
      sessionKind: 'japan_jpy',
    });
    expect(firstBundleWithCampaign.line_items).toEqual([
      { price: 'price_prem_jpy', quantity: 1 },
      { price: 'price_coach_jpy', quantity: 1 },
    ]);
    expect(firstBundleWithCampaign.subscription_data?.trial_period_days).toBe(7);
    expect(firstBundleWithCampaign.discounts).toEqual([{ coupon: 'WINTER50' }]);
    expect(firstBundleWithCampaign.allow_promotion_codes).toBeUndefined();
    expect(firstBundleWithCampaign.metadata?.coaching_price_lookup_key).toBe(
      'jazzify_coaching_monthly_jpy',
    );

    const repeatBundle = buildStripeCheckoutSessionCreateParams({
      customerId: 'cus_1',
      userId: 'user-1',
      checkoutIntentId: 'intent-3',
      productKind: 'bundle',
      lookupKey: 'jazzify_premium_monthly_usd',
      priceId: 'price_prem_usd',
      secondaryPriceId: 'price_coach_usd',
      secondaryLookupKey: 'jazzify_coaching_monthly_usd',
      siteUrl: 'https://example.com',
      trialAlreadyUsed: true,
      sessionKind: 'global_usd_managed_payments',
    });
    expect(repeatBundle.subscription_data?.trial_period_days).toBeUndefined();
    expect(repeatBundle.allow_promotion_codes).toBe(true);
    expect(repeatBundle.managed_payments).toEqual({ enabled: true });
  });

  it('validates Stripe coupons and selects best matching campaign rows', async () => {
    expect(resolveCampaignTargetPlan('bundle', 'monthly')).toBe('bundle_monthly');
    expect(resolveCampaignTargetPlan('premium', 'yearly')).toBe('premium_yearly');
    expect(resolveCampaignTargetPlan('coaching', 'monthly')).toBe('coaching_monthly');

    const picked = selectBestBillingCampaignRow(
      [
        {
          id: 'c-any',
          name: 'Any',
          stripe_coupon_id: 'ANY50',
          billing_currency: 'ANY',
          target_plans: ['bundle_monthly'],
          priority: 1,
          allow_with_trial: true,
        },
        {
          id: 'c-jpy',
          name: 'JPY',
          stripe_coupon_id: 'JPY500',
          billing_currency: 'JPY',
          target_plans: ['bundle_monthly'],
          priority: 1,
          allow_with_trial: true,
        },
      ],
      'bundle_monthly',
      'JPY',
      true,
    );
    expect(picked?.id).toBe('c-jpy');

    const retrieve = vi.fn();
    const stripe = { coupons: { retrieve } } as unknown as Stripe;

    retrieve.mockResolvedValueOnce({
      id: 'COUPON_OK',
      valid: true,
      amount_off: 1000,
      currency: 'jpy',
      applies_to: { products: ['prod_prem'] },
    });
    await expect(
      validateStripeCouponForCheckout(stripe, 'COUPON_OK', 'JPY', ['prod_prem', 'prod_coach']),
    ).resolves.toEqual({ valid: true, couponId: 'COUPON_OK' });

    retrieve.mockResolvedValueOnce({
      id: 'COUPON_WRONG_CUR',
      valid: true,
      amount_off: 1000,
      currency: 'usd',
    });
    await expect(
      validateStripeCouponForCheckout(stripe, 'COUPON_WRONG_CUR', 'JPY', ['prod_prem']),
    ).resolves.toEqual({ valid: false, reason: 'coupon_currency_mismatch' });

    retrieve.mockResolvedValueOnce({
      id: 'COUPON_WRONG_PROD',
      valid: true,
      percent_off: 20,
      applies_to: { products: ['prod_other'] },
    });
    await expect(
      validateStripeCouponForCheckout(stripe, 'COUPON_WRONG_PROD', 'JPY', ['prod_prem']),
    ).resolves.toEqual({ valid: false, reason: 'coupon_product_mismatch' });

    retrieve.mockResolvedValueOnce({
      id: 'jazzify_2027_coaching_first1_500_jpy_20270131',
      valid: true,
      amount_off: 5480,
      currency: 'jpy',
      duration: 'repeating',
      duration_in_months: 1,
    });
    await expect(
      validateStripeCouponForCheckout(
        stripe,
        'jazzify_2027_coaching_first1_500_jpy_20270131',
        'JPY',
        ['prod_coach'],
      ),
    ).resolves.toEqual({
      valid: true,
      couponId: 'jazzify_2027_coaching_first1_500_jpy_20270131',
    });

    retrieve.mockResolvedValueOnce({
      id: 'jazzify_2027_coaching_first1_500_jpy_20270131',
      valid: true,
      amount_off: 7933,
      currency: 'jpy',
      duration: 'repeating',
      duration_in_months: 2,
    });
    await expect(
      validateStripeCouponForCheckout(
        stripe,
        'jazzify_2027_coaching_first1_500_jpy_20270131',
        'JPY',
        ['prod_coach'],
      ),
    ).resolves.toEqual({ valid: false, reason: 'coupon_invalid' });
  });

  it('falls back cleanly when Managed Payments rejects discount parameters', async () => {
    const create = vi
      .fn()
      .mockRejectedValueOnce({
        type: 'StripeInvalidRequestError',
        param: 'allow_promotion_codes',
        message: 'allow_promotion_codes is not supported with managed_payments',
      })
      .mockResolvedValueOnce({ id: 'cs_fallback', url: 'https://checkout.stripe.com/ok' });
    const stripe = { checkout: { sessions: { create } } } as unknown as Stripe;

    const session = await createStripeCheckoutSessionOnStripe(
      stripe,
      {
        mode: 'subscription',
        allow_promotion_codes: true,
        managed_payments: { enabled: true },
      },
      'global_usd_managed_payments',
    );
    expect(session.id).toBe('cs_fallback');
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1]?.[0].allow_promotion_codes).toBeUndefined();
  });

  it('mirrors bundled subscriptions into both tables, detects coaching-only scheduled removal, and expires removed coaching', async () => {
    const writes: Array<{ table: string; op: string; payload: Record<string, unknown> }> = [];
    let staleCoachingRow: { id: number; entitlement_state: string } | null = null;

    const supabase = {
      rpc: async (fn: string, args: { p_payload: Record<string, unknown> }) => {
        if (fn === 'apply_billing_subscription_mirror') {
          const p = args.p_payload;
          if (p.subscription_upsert) {
            writes.push({ table: 'subscriptions', op: 'upsert', payload: p.subscription_upsert as Record<string, unknown> });
          }
          if (p.profile_update) {
            writes.push({ table: 'profiles', op: 'update', payload: p.profile_update as Record<string, unknown> });
          }
          if (p.coaching_upsert) {
            writes.push({ table: 'coaching_subscriptions', op: 'upsert', payload: p.coaching_upsert as Record<string, unknown> });
          }
          if (p.expire_bundled_coaching_sub_id && staleCoachingRow) {
            writes.push({
              table: 'coaching_subscriptions',
              op: 'update',
              payload: { status: 'expired', entitlement_state: 'expired' },
            });
          }
          return { data: { kind: 'applied', mapping_id: null, before_provider: null }, error: null };
        }
        return { data: null, error: { message: 'Unexpected rpc' } };
      },
      from: (table: string) => {
        const chain = {
          select: () => chain,
          eq: () => chain,
          maybeSingle: async () => {
            if (table === 'profiles') return { data: { id: 'user-1' }, error: null };
            if (table === 'subscriptions') return { data: null, error: null };
            if (table === 'coaching_subscriptions') return { data: staleCoachingRow, error: null };
            return { data: null, error: null };
          },
          upsert: async (payload: Record<string, unknown>) => {
            writes.push({ table, op: 'upsert', payload });
            return { error: null };
          },
          update: (payload: Record<string, unknown>) => {
            writes.push({ table, op: 'update', payload });
            return { eq: async () => ({ error: null }) };
          },
        };
        return chain;
      },
    } as unknown as SupabaseClient;

    const removalSchedule = {
      id: 'sub_sched_1',
      status: 'active',
      current_phase: { start_date: 1000, end_date: 2000 },
      phases: [
        {
          start_date: 1000,
          end_date: 2000,
          items: [
            { price: { id: 'price_prem', lookup_key: 'jazzify_premium_monthly_jpy' } },
            { price: { id: 'price_coach', lookup_key: 'jazzify_coaching_monthly_jpy' } },
          ],
        },
        {
          start_date: 2000,
          items: [{ price: { id: 'price_prem', lookup_key: 'jazzify_premium_monthly_jpy' } }],
        },
      ],
    } as unknown as Stripe.SubscriptionSchedule;

    expect(resolveBundleCoachingRemovalFromScheduleObject(removalSchedule, false)).toEqual({
      scheduled: true,
      effectiveAt: new Date(2000 * 1000).toISOString(),
    });

    const bundledSub = {
      id: 'sub_bundle_1',
      livemode: false,
      status: 'trialing',
      cancel_at_period_end: false,
      current_period_start: 1000,
      current_period_end: 2000,
      trial_start: 1000,
      trial_end: 2000,
      customer: 'cus_1',
      schedule: removalSchedule,
      metadata: { user_id: 'user-1' },
      items: {
        data: [
          {
            id: 'si_prem',
            quantity: 1,
            price: {
              id: 'price_prem',
              lookup_key: 'jazzify_premium_monthly_jpy',
              currency: 'jpy',
              recurring: { interval: 'month' },
              product: 'prod_prem',
            },
          },
          {
            id: 'si_coach',
            quantity: 1,
            price: {
              id: 'price_coach',
              lookup_key: 'jazzify_coaching_monthly_jpy',
              currency: 'jpy',
              recurring: { interval: 'month' },
              product: 'prod_coach',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    const bundleResult = await mirrorStripeSubscription(supabase, bundledSub);
    expect(bundleResult).toEqual({ kind: 'bundle', userId: 'user-1' });

    const premiumUpsert = writes.find((w) => w.table === 'subscriptions' && w.op === 'upsert');
    const coachingUpsert = writes.find(
      (w) => w.table === 'coaching_subscriptions' && w.op === 'upsert',
    );
    expect(premiumUpsert?.payload.entitlement_state).toBe('active');
    expect(premiumUpsert?.payload.pending_cancel_status).toBeNull();
    expect(coachingUpsert?.payload.entitlement_state).toBe('cancelled_but_active_until_end');
    expect(coachingUpsert?.payload.pending_cancel_status).toBe('scheduled');
    expect(coachingUpsert?.payload.pending_cancel_effective_at).toBe(
      new Date(2000 * 1000).toISOString(),
    );

    // After phase transition, Coaching item is gone and only Premium remains.
    writes.length = 0;
    staleCoachingRow = { id: 77, entitlement_state: 'cancelled_but_active_until_end' };
    const postTransitionSub = {
      ...bundledSub,
      status: 'active',
      schedule: null,
      items: { data: [bundledSub.items.data[0]] },
    } as unknown as Stripe.Subscription;

    const afterResult = await mirrorStripeSubscription(supabase, postTransitionSub);
    expect(afterResult).toEqual({ kind: 'premium', userId: 'user-1' });
    const expiredUpdate = writes.find(
      (w) => w.table === 'coaching_subscriptions' && w.op === 'update',
    );
    expect(expiredUpdate?.payload.entitlement_state).toBe('expired');
    expect(expiredUpdate?.payload.status).toBe('expired');
  });

  it('creates a Subscription Schedule that removes only coaching at period end', async () => {
    const create = vi.fn().mockResolvedValue({
      id: 'sub_sched_99',
      current_phase: { start_date: 1000, end_date: 2000 },
      phases: [{ trial_end: 2000 }],
    });
    const update = vi.fn().mockResolvedValue({});
    const stripe = {
      subscriptionSchedules: { create, update, release: vi.fn() },
    } as unknown as Stripe;

    const effectiveAt = await scheduleBundleCoachingRemoval(
      stripe,
      {
        id: 'sub_bundle_1',
        current_period_start: 1000,
        current_period_end: 2000,
        trial_end: 2000,
      } as Stripe.Subscription,
      {
        itemId: 'si_p',
        priceId: 'price_prem',
        productId: 'prod_p',
        lookupKey: 'jazzify_premium_monthly_jpy',
        productKind: 'premium',
        planCode: 'core_monthly',
        currency: 'JPY',
        interval: 'month',
        quantity: 1,
      },
      {
        itemId: 'si_c',
        priceId: 'price_coach',
        productId: 'prod_c',
        lookupKey: 'jazzify_coaching_monthly_jpy',
        productKind: 'coaching',
        planCode: 'coaching_monthly',
        currency: 'JPY',
        interval: 'month',
        quantity: 1,
      },
    );

    expect(effectiveAt).toBe(new Date(2000 * 1000).toISOString());
    expect(update).toHaveBeenCalledWith(
      'sub_sched_99',
      expect.objectContaining({
        end_behavior: 'release',
        phases: [
          expect.objectContaining({
            start_date: 1000,
            end_date: 2000,
            trial_end: 2000,
            items: [
              { price: 'price_prem', quantity: 1 },
              { price: 'price_coach', quantity: 1 },
            ],
          }),
          expect.objectContaining({
            start_date: 2000,
            items: [{ price: 'price_prem', quantity: 1 }],
          }),
        ],
      }),
    );
  });

  it('preserves active discounts across current and next phases when removing bundled coaching or changing plans', async () => {
    const activeForeverDiscount = {
      id: 'di_forever',
      end: null,
      coupon: { id: 'CAMP20', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const expiringRepeatingDiscount = {
      id: 'di_expiring',
      end: 2000,
      coupon: { id: 'REPEAT_END', duration: 'repeating' },
    } as unknown as Stripe.Discount;

    const coachingOnlyDiscount = {
      id: 'di_coach_only',
      end: null,
      coupon: {
        id: 'COACH_ONLY',
        duration: 'forever',
        applies_to: { products: ['prod_c'] },
      },
    } as unknown as Stripe.Discount;

    const scheduleWithDiscounts = {
      id: 'sub_sched_disc',
      current_phase: { start_date: 1000, end_date: 2000 },
      phases: [
        {
          trial_end: null,
          discounts: [{ discount: 'di_forever', coupon: 'CAMP20', promotion_code: null }],
          items: [
            {
              price: 'price_prem',
              quantity: 1,
              discounts: [{ discount: 'di_item_prem', coupon: null, promotion_code: null }],
            },
            {
              price: 'price_coach',
              quantity: 1,
              discounts: [{ discount: 'di_item_coach', coupon: null, promotion_code: null }],
            },
          ],
        },
      ],
    } as unknown as Stripe.SubscriptionSchedule;

    const preserved = buildPreservedScheduleDiscounts(
      scheduleWithDiscounts,
      {
        discount: activeForeverDiscount,
        discounts: [activeForeverDiscount, expiringRepeatingDiscount, coachingOnlyDiscount],
      },
      2000,
      ['prod_p'],
    );
    expect(preserved.currentPhaseDiscounts).toEqual([
      { discount: 'di_forever' },
      { discount: 'di_expiring' },
      { discount: 'di_coach_only' },
    ]);
    // Expiring discount (end <= phaseEnd) and coaching-only discount are excluded from next Premium-only phase.
    expect(preserved.nextPhaseDiscounts).toEqual([{ discount: 'di_forever' }]);

    // Legacy phase coupon fallback works when subscription discount objects are absent.
    const legacyPreserved = buildPreservedScheduleDiscounts(
      { phases: [{ coupon: 'LEGACY50', discounts: [] }] } as unknown as Stripe.SubscriptionSchedule,
      { discount: null, discounts: [] },
      2000,
    );
    expect(legacyPreserved).toEqual({
      currentPhaseDiscounts: [{ coupon: 'LEGACY50' }],
      nextPhaseDiscounts: [{ coupon: 'LEGACY50' }],
    });

    expect(extractPreservedPhaseItemDiscounts(scheduleWithDiscounts, 'price_prem')).toEqual([
      { discount: 'di_item_prem' },
    ]);

    const update = vi.fn().mockResolvedValue({});
    const stripe = {
      subscriptionSchedules: {
        create: vi.fn().mockResolvedValue(scheduleWithDiscounts),
        update,
        release: vi.fn(),
      },
    } as unknown as Stripe;

    await scheduleBundleCoachingRemoval(
      stripe,
      {
        id: 'sub_bundle_disc',
        current_period_start: 1000,
        current_period_end: 2000,
        trial_end: null,
        discount: activeForeverDiscount,
        discounts: [activeForeverDiscount, expiringRepeatingDiscount, coachingOnlyDiscount],
      } as unknown as Stripe.Subscription,
      {
        itemId: 'si_p',
        priceId: 'price_prem',
        productId: 'prod_p',
        lookupKey: 'jazzify_premium_monthly_jpy',
        productKind: 'premium',
        planCode: 'core_monthly',
        currency: 'JPY',
        interval: 'month',
        quantity: 1,
      },
      {
        itemId: 'si_c',
        priceId: 'price_coach',
        productId: 'prod_c',
        lookupKey: 'jazzify_coaching_monthly_jpy',
        productKind: 'coaching',
        planCode: 'coaching_monthly',
        currency: 'JPY',
        interval: 'month',
        quantity: 1,
      },
    );

    expect(update).toHaveBeenCalledWith(
      'sub_sched_disc',
      expect.objectContaining({
        end_behavior: 'release',
        phases: [
          expect.objectContaining({
            start_date: 1000,
            end_date: 2000,
            discounts: [
              { discount: 'di_forever' },
              { discount: 'di_expiring' },
              { discount: 'di_coach_only' },
            ],
            items: [
              { price: 'price_prem', quantity: 1, discounts: [{ discount: 'di_item_prem' }] },
              { price: 'price_coach', quantity: 1, discounts: [{ discount: 'di_item_coach' }] },
            ],
          }),
          expect.objectContaining({
            start_date: 2000,
            discounts: [{ discount: 'di_forever' }],
            items: [
              { price: 'price_prem', quantity: 1, discounts: [{ discount: 'di_item_prem' }] },
            ],
          }),
        ],
      }),
    );

    const planUpdate = vi.fn().mockResolvedValue({});
    const planStripe = {
      subscriptionSchedules: {
        create: vi.fn().mockResolvedValue({
          id: 'sub_sched_plan_disc',
          current_phase: { start_date: 1000, end_date: 2000 },
          phases: [{ discounts: [{ discount: 'di_forever', coupon: null, promotion_code: null }] }],
        }),
        update: planUpdate,
        release: vi.fn(),
      },
    } as unknown as Stripe;

    await scheduleStripePlanChange(
      planStripe,
      {
        id: 'sub_yearly_disc',
        current_period_start: 1000,
        current_period_end: 2000,
        trial_end: null,
        discount: activeForeverDiscount,
        discounts: [activeForeverDiscount],
        items: { data: [{ price: { id: 'price_y' }, quantity: 1 }] },
      } as unknown as Stripe.Subscription,
      'price_m',
      'prod_p',
    );

    expect(planUpdate).toHaveBeenCalledWith(
      'sub_sched_plan_disc',
      expect.objectContaining({
        phases: [
          expect.objectContaining({
            discounts: [{ discount: 'di_forever' }],
          }),
          expect.objectContaining({
            discounts: [{ discount: 'di_forever' }],
          }),
        ],
      }),
    );
  });

  it('includes items.data.discounts in STRIPE_SUBSCRIPTION_EXPAND within Stripe depth limits', () => {
    expect(STRIPE_SUBSCRIPTION_EXPAND).toContain('items.data.discounts');
    expect(STRIPE_SUBSCRIPTION_EXPAND).toContain('discounts');
    expect(STRIPE_SUBSCRIPTION_EXPAND).toContain('items.data.price.product');
    expect(STRIPE_SUBSCRIPTION_EXPAND).toContain('schedule');
  });

  it('resolves unexpanded coupon applies_to via coupons.retrieve when removing bundled coaching', async () => {
    const premiumItemInfo = {
      itemId: 'si_p',
      priceId: 'price_prem',
      productId: 'prod_p',
      lookupKey: 'jazzify_premium_monthly_jpy',
      productKind: 'premium' as const,
      planCode: 'core_monthly',
      currency: 'JPY' as const,
      interval: 'month' as const,
      quantity: 1,
    };
    const coachingItemInfo = {
      itemId: 'si_c',
      priceId: 'price_coach',
      productId: 'prod_c',
      lookupKey: 'jazzify_coaching_monthly_jpy',
      productKind: 'coaching' as const,
      planCode: 'coaching_monthly',
      currency: 'JPY' as const,
      interval: 'month' as const,
      quantity: 1,
    };

    // Case 1: unexpanded coaching-only coupon is excluded from phase 2 (discounts omitted)
    const coachOnlyDiscount = {
      id: 'di_coach_unexpanded',
      end: null,
      coupon: { id: 'COACH_ONLY', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const retrieveCoupon = vi.fn().mockResolvedValue({
      id: 'COACH_ONLY',
      valid: true,
      applies_to: { products: ['prod_c'] },
    });
    const update = vi.fn().mockResolvedValue({});
    const stripeCoachOnly = {
      coupons: { retrieve: retrieveCoupon },
      subscriptionSchedules: {
        create: vi.fn().mockResolvedValue({
          id: 'sub_sched_coach_only',
          current_phase: { start_date: 1000, end_date: 2000 },
          phases: [{ trial_end: null, discounts: [{ discount: 'di_coach_unexpanded' }] }],
        }),
        update,
        release: vi.fn(),
      },
    } as unknown as Stripe;

    await scheduleBundleCoachingRemoval(
      stripeCoachOnly,
      {
        id: 'sub_coach_only',
        current_period_start: 1000,
        current_period_end: 2000,
        trial_end: null,
        discount: coachOnlyDiscount,
        discounts: [coachOnlyDiscount],
      } as unknown as Stripe.Subscription,
      premiumItemInfo,
      coachingItemInfo,
    );

    expect(retrieveCoupon).toHaveBeenCalledTimes(1);
    expect(retrieveCoupon).toHaveBeenCalledWith('COACH_ONLY', { expand: ['applies_to'] });
    const updateCallArg = update.mock.calls[0]?.[1] as {
      phases: Array<{ discounts?: unknown[] }>;
    };
    expect(updateCallArg.phases[0].discounts).toEqual([{ discount: 'di_coach_unexpanded' }]);
    expect(updateCallArg.phases[1].discounts).toBeUndefined();

    // Case 2: all-product coupon (no applies_to) and bundle-wide coupon (['prod_p', 'prod_c']) stay on phase 2
    const allProductDiscount = {
      id: 'di_all',
      end: null,
      coupon: { id: 'ALL_PRODUCTS', duration: 'forever' },
    } as unknown as Stripe.Discount;
    const sharedBundleDiscount = {
      id: 'di_shared',
      end: null,
      coupon: { id: 'SHARED_BUNDLE', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const retrieveMulti = vi.fn().mockImplementation(async (couponId: string) => {
      if (couponId === 'SHARED_BUNDLE') {
        return { id: 'SHARED_BUNDLE', valid: true, applies_to: { products: ['prod_p', 'prod_c'] } };
      }
      if (couponId === 'COACH_ONLY') {
        return { id: 'COACH_ONLY', valid: true, applies_to: { products: ['prod_c'] } };
      }
      return { id: couponId, valid: true };
    });
    const updateMulti = vi.fn().mockResolvedValue({});
    const stripeMulti = {
      coupons: { retrieve: retrieveMulti },
      subscriptionSchedules: {
        create: vi.fn().mockResolvedValue({
          id: 'sub_sched_multi',
          current_phase: { start_date: 1000, end_date: 2000 },
          phases: [{ trial_end: null, discounts: [] }],
        }),
        update: updateMulti,
        release: vi.fn(),
      },
    } as unknown as Stripe;

    await scheduleBundleCoachingRemoval(
      stripeMulti,
      {
        id: 'sub_multi_disc',
        current_period_start: 1000,
        current_period_end: 2000,
        trial_end: null,
        discounts: [coachOnlyDiscount, allProductDiscount, sharedBundleDiscount],
      } as unknown as Stripe.Subscription,
      premiumItemInfo,
      coachingItemInfo,
    );

    const multiPhases = (
      updateMulti.mock.calls[0]?.[1] as { phases: Array<{ discounts?: unknown[] }> }
    ).phases;
    expect(multiPhases[0].discounts).toEqual([
      { discount: 'di_coach_unexpanded' },
      { discount: 'di_all' },
      { discount: 'di_shared' },
    ]);
    expect(multiPhases[1].discounts).toEqual([
      { discount: 'di_all' },
      { discount: 'di_shared' },
    ]);
  });

  it('supports 2025-03-31.basil discount.source.coupon (string ID and object) with deduplication', async () => {
    const basilCoachDiscount = {
      id: 'di_basil_coach',
      end: null,
      source: { type: 'coupon', coupon: 'COACH_USD' },
    } as unknown as Stripe.Discount;
    const basilPremDiscount = {
      id: 'di_basil_prem',
      end: 3000,
      source: { type: 'coupon', coupon: { id: 'PREM_USD', duration: 'repeating' } },
    } as unknown as Stripe.Discount;

    const retrieveCoupon = vi.fn().mockImplementation(async (couponId: string) => {
      if (couponId === 'COACH_USD') {
        return { id: 'COACH_USD', valid: true, applies_to: { products: ['prod_c'] } };
      }
      return { id: 'PREM_USD', valid: true, applies_to: { products: ['prod_p'] } };
    });

    const stripe = {
      coupons: { retrieve: retrieveCoupon },
    } as unknown as Stripe;

    const schedule = {
      phases: [
        {
          discounts: [
            { discount: 'di_basil_coach', coupon: 'COACH_USD', promotion_code: null },
            { coupon: 'COACH_USD', discount: null, promotion_code: null },
            { discount: 'di_basil_prem', coupon: null, promotion_code: null },
          ],
        },
      ],
    } as unknown as Stripe.SubscriptionSchedule;

    const resolved = await resolvePreservedScheduleDiscounts(
      stripe,
      schedule,
      { discounts: [basilCoachDiscount, basilPremDiscount] },
      2000,
      ['prod_p'],
    );

    expect(retrieveCoupon).toHaveBeenCalledTimes(2);
    expect(retrieveCoupon).toHaveBeenCalledWith('COACH_USD', { expand: ['applies_to'] });
    expect(retrieveCoupon).toHaveBeenCalledWith('PREM_USD', { expand: ['applies_to'] });
    // Duplicate { coupon: 'COACH_USD' } was deduplicated via seenCouponIds from di_basil_coach.
    expect(resolved.currentPhaseDiscounts).toEqual([
      { discount: 'di_basil_coach' },
      { discount: 'di_basil_prem' },
    ]);
    expect(resolved.nextPhaseDiscounts).toEqual([{ discount: 'di_basil_prem' }]);
  });

  it('handles once (with trial), repeating (expired vs active), and valid=false coupons accurately', async () => {
    const oncePrem = {
      id: 'di_once_prem',
      end: null,
      coupon: { id: 'ONCE_PREM', duration: 'once' },
    } as unknown as Stripe.Discount;
    const onceAll = {
      id: 'di_once_all',
      end: null,
      coupon: { id: 'ONCE_ALL', duration: 'once' },
    } as unknown as Stripe.Discount;
    const onceCoach = {
      id: 'di_once_coach',
      end: null,
      coupon: { id: 'ONCE_COACH', duration: 'once' },
    } as unknown as Stripe.Discount;
    const repeatingExpired = {
      id: 'di_repeat_exp',
      end: 2000,
      coupon: { id: 'REPEAT_EXP', duration: 'repeating' },
    } as unknown as Stripe.Discount;
    const repeatingActiveCoach = {
      id: 'di_repeat_coach',
      end: 5000,
      coupon: { id: 'REPEAT_COACH', duration: 'repeating' },
    } as unknown as Stripe.Discount;
    const repeatingActivePrem = {
      id: 'di_repeat_prem',
      end: 5000,
      coupon: { id: 'REPEAT_PREM', duration: 'repeating' },
    } as unknown as Stripe.Discount;
    const inactivePromo = {
      id: 'di_old_promo',
      end: null,
      coupon: { id: 'OLD_PROMO', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const retrieveCoupon = vi.fn().mockImplementation(async (couponId: string) => {
      switch (couponId) {
        case 'ONCE_PREM':
          return { id: 'ONCE_PREM', valid: true, applies_to: { products: ['prod_p'] } };
        case 'ONCE_ALL':
          return { id: 'ONCE_ALL', valid: true };
        case 'ONCE_COACH':
          return { id: 'ONCE_COACH', valid: true, applies_to: { products: ['prod_c'] } };
        case 'REPEAT_COACH':
          return { id: 'REPEAT_COACH', valid: true, applies_to: { products: ['prod_c'] } };
        case 'REPEAT_PREM':
          return { id: 'REPEAT_PREM', valid: true, applies_to: { products: ['prod_p'] } };
        case 'OLD_PROMO':
          return { id: 'OLD_PROMO', valid: false, applies_to: { products: ['prod_p'] } };
        default:
          return { id: couponId, valid: true };
      }
    });

    const stripe = { coupons: { retrieve: retrieveCoupon } } as unknown as Stripe;
    const resolved = await resolvePreservedScheduleDiscounts(
      stripe,
      { phases: [{ trial_end: 2000, discounts: [] }] } as unknown as Stripe.SubscriptionSchedule,
      {
        discounts: [
          oncePrem,
          onceAll,
          onceCoach,
          repeatingExpired,
          repeatingActiveCoach,
          repeatingActivePrem,
          inactivePromo,
        ],
      },
      2000,
      ['prod_p'],
    );

    // REPEAT_EXP (end <= phaseEnd) must NOT trigger coupons.retrieve.
    expect(retrieveCoupon).not.toHaveBeenCalledWith('REPEAT_EXP', expect.anything());
    expect(retrieveCoupon).toHaveBeenCalledTimes(6);

    expect(resolved.nextPhaseDiscounts).toEqual([
      { discount: 'di_once_prem' },
      { discount: 'di_once_all' },
      { discount: 'di_repeat_prem' },
      { discount: 'di_old_promo' },
    ]);
  });

  it('fails safe and avoids redundant coupons.retrieve calls on errors, string-only discounts, empty products, deleted coupons, and inline applies_to', async () => {
    const deletedCouponDiscount = {
      id: 'di_deleted',
      end: null,
      coupon: { id: 'DEL_COUPON', deleted: true },
    } as unknown as Stripe.Discount;
    const inlineDiscount = {
      id: 'di_inline',
      end: null,
      coupon: {
        id: 'INLINE_COACH',
        duration: 'forever',
        applies_to: { products: ['prod_c'] },
      },
    } as unknown as Stripe.Discount;
    const failingDiscount = {
      id: 'di_fail',
      end: null,
      coupon: { id: 'FAIL_RETRIEVE', duration: 'forever' },
    } as unknown as Stripe.Discount;
    const duplicateCouponDiscount = {
      id: 'di_dup_2',
      end: null,
      coupon: { id: 'FAIL_RETRIEVE', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const retrieveCoupon = vi.fn().mockRejectedValue(new Error('Stripe temporary outage'));
    const stripe = { coupons: { retrieve: retrieveCoupon } } as unknown as Stripe;

    const resolved = await resolvePreservedScheduleDiscounts(
      stripe,
      {
        phases: [
          {
            discounts: [
              { discount: 'di_string_only', coupon: null, promotion_code: null },
              { discount: 'di_inline', coupon: 'INLINE_COACH', promotion_code: null },
            ],
          },
        ],
      } as unknown as Stripe.SubscriptionSchedule,
      {
        discounts: [
          'di_string_only',
          deletedCouponDiscount,
          inlineDiscount,
          failingDiscount,
          duplicateCouponDiscount,
        ],
      },
      2000,
      ['prod_p'],
    );

    // INLINE_COACH already has inline applies_to; FAIL_RETRIEVE is deduplicated to 1 call; DEL_COUPON & di_string_only are skipped.
    expect(retrieveCoupon).toHaveBeenCalledTimes(1);
    expect(retrieveCoupon).toHaveBeenCalledWith('FAIL_RETRIEVE', { expand: ['applies_to'] });

    // Inline coaching discount is removed; all indeterminate/errored discounts fail safe and stay on phase 2.
    expect(resolved.nextPhaseDiscounts).toEqual([
      { discount: 'di_string_only' },
      { discount: 'di_deleted' },
      { discount: 'di_fail' },
      { discount: 'di_dup_2' },
    ]);

    // Empty nextPhaseProductIds skips coupons.retrieve completely and keeps all discounts.
    const retrieveEmpty = vi.fn();
    const resolvedEmptyProducts = await resolvePreservedScheduleDiscounts(
      { coupons: { retrieve: retrieveEmpty } } as unknown as Stripe,
      { phases: [{ discounts: [] }] } as unknown as Stripe.SubscriptionSchedule,
      { discounts: [failingDiscount] },
      2000,
      [],
    );
    expect(retrieveEmpty).not.toHaveBeenCalled();
    expect(resolvedEmptyProducts.nextPhaseDiscounts).toEqual([{ discount: 'di_fail' }]);
  });

  it('filters phase-0 coupon, legacy phase.coupon, and expanded promotion_code entries using applies_to', async () => {
    const retrieveCoupon = vi.fn().mockImplementation(async (couponId: string) => {
      if (couponId === 'COACH_ONLY' || couponId === 'LEGACY_COACH' || couponId === 'PROMO_COACH') {
        return { id: couponId, valid: true, applies_to: { products: ['prod_c'] } };
      }
      return { id: couponId, valid: true, applies_to: { products: ['prod_p'] } };
    });
    const stripe = { coupons: { retrieve: retrieveCoupon } } as unknown as Stripe;

    // 1. Phase-0 { coupon } and expanded { promotion_code }
    const phaseEntriesResult = await resolvePreservedScheduleDiscounts(
      stripe,
      {
        phases: [
          {
            discounts: [
              { discount: null, coupon: 'COACH_ONLY', promotion_code: null },
              { discount: null, coupon: 'PREM_ONLY', promotion_code: null },
              {
                discount: null,
                coupon: null,
                promotion_code: { id: 'promo_coach', coupon: { id: 'PROMO_COACH' } },
              },
              {
                discount: null,
                coupon: null,
                promotion_code: { id: 'promo_prem', coupon: { id: 'PROMO_PREM' } },
              },
            ],
          },
        ],
      } as unknown as Stripe.SubscriptionSchedule,
      { discount: null, discounts: [] },
      2000,
      ['prod_p'],
    );
    expect(phaseEntriesResult.currentPhaseDiscounts).toEqual([
      { coupon: 'COACH_ONLY' },
      { coupon: 'PREM_ONLY' },
      { promotion_code: 'promo_coach' },
      { promotion_code: 'promo_prem' },
    ]);
    expect(phaseEntriesResult.nextPhaseDiscounts).toEqual([
      { coupon: 'PREM_ONLY' },
      { promotion_code: 'promo_prem' },
    ]);

    // 2. Legacy phase.coupon
    const legacyCoachResult = await resolvePreservedScheduleDiscounts(
      stripe,
      { phases: [{ coupon: 'LEGACY_COACH', discounts: [] }] } as unknown as Stripe.SubscriptionSchedule,
      { discount: null, discounts: [] },
      2000,
      ['prod_p'],
    );
    expect(legacyCoachResult.currentPhaseDiscounts).toEqual([{ coupon: 'LEGACY_COACH' }]);
    expect(legacyCoachResult.nextPhaseDiscounts).toEqual([]);
  });

  it('filters item-level discounts (items.data.discounts) for phase 2 without leaking coaching item discounts', async () => {
    const expiredPremItemDiscount = {
      id: 'di_item_prem_exp',
      end: 2000,
      coupon: { id: 'ITEM_REPEAT_EXP', duration: 'repeating' },
    } as unknown as Stripe.Discount;
    const coachRestrictedPremItemDiscount = {
      id: 'di_item_prem_coach_only',
      end: null,
      coupon: { id: 'ITEM_COACH_ONLY', duration: 'forever' },
    } as unknown as Stripe.Discount;
    const validPremItemDiscount = {
      id: 'di_item_prem_valid',
      end: 5000,
      coupon: { id: 'ITEM_PREM_VALID', duration: 'repeating' },
    } as unknown as Stripe.Discount;
    const coachItemDiscount = {
      id: 'di_item_coach',
      end: null,
      coupon: { id: 'ITEM_COACH_BUNDLE', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const retrieveCoupon = vi.fn().mockImplementation(async (couponId: string) => {
      if (couponId === 'ITEM_COACH_ONLY') {
        return { id: couponId, valid: true, applies_to: { products: ['prod_c'] } };
      }
      return { id: couponId, valid: true, applies_to: { products: ['prod_p'] } };
    });
    const update = vi.fn().mockResolvedValue({});
    const stripe = {
      coupons: { retrieve: retrieveCoupon },
      subscriptionSchedules: {
        create: vi.fn().mockResolvedValue({
          id: 'sub_sched_item_disc',
          current_phase: { start_date: 1000, end_date: 2000 },
          phases: [
            {
              trial_end: null,
              discounts: [],
              items: [
                {
                  price: 'price_prem',
                  quantity: 1,
                  discounts: [
                    { discount: 'di_item_prem_exp', coupon: null, promotion_code: null },
                    { discount: 'di_item_prem_coach_only', coupon: null, promotion_code: null },
                    { discount: 'di_item_prem_valid', coupon: null, promotion_code: null },
                  ],
                },
                {
                  price: 'price_coach',
                  quantity: 1,
                  discounts: [{ discount: 'di_item_coach', coupon: null, promotion_code: null }],
                },
              ],
            },
          ],
        }),
        update,
        release: vi.fn(),
      },
    } as unknown as Stripe;

    await scheduleBundleCoachingRemoval(
      stripe,
      {
        id: 'sub_item_disc',
        current_period_start: 1000,
        current_period_end: 2000,
        trial_end: null,
        discounts: [],
        items: {
          data: [
            {
              id: 'si_p',
              price: { id: 'price_prem', product: { id: 'prod_p' } },
              quantity: 1,
              discounts: [
                expiredPremItemDiscount,
                coachRestrictedPremItemDiscount,
                validPremItemDiscount,
              ],
            },
            {
              id: 'si_c',
              price: { id: 'price_coach', product: { id: 'prod_c' } },
              quantity: 1,
              discounts: [coachItemDiscount],
            },
          ],
        },
      } as unknown as Stripe.Subscription,
      {
        itemId: 'si_p',
        priceId: 'price_prem',
        productId: 'prod_p',
        lookupKey: 'jazzify_premium_monthly_jpy',
        productKind: 'premium',
        planCode: 'core_monthly',
        currency: 'JPY',
        interval: 'month',
        quantity: 1,
      },
      {
        itemId: 'si_c',
        priceId: 'price_coach',
        productId: 'prod_c',
        lookupKey: 'jazzify_coaching_monthly_jpy',
        productKind: 'coaching',
        planCode: 'coaching_monthly',
        currency: 'JPY',
        interval: 'month',
        quantity: 1,
      },
    );

    // Only non-expired premium item coupons are retrieved; expired & coaching item coupons are not fetched.
    expect(retrieveCoupon).not.toHaveBeenCalledWith('ITEM_REPEAT_EXP', expect.anything());
    expect(retrieveCoupon).not.toHaveBeenCalledWith('ITEM_COACH_BUNDLE', expect.anything());
    expect(retrieveCoupon).toHaveBeenCalledTimes(2);

    const phases = (
      update.mock.calls[0]?.[1] as {
        phases: Array<{
          items: Array<{ price: string; discounts?: Array<{ discount?: string }> }>;
        }>;
      }
    ).phases;
    expect(phases[0].items[0].discounts).toEqual([
      { discount: 'di_item_prem_exp' },
      { discount: 'di_item_prem_coach_only' },
      { discount: 'di_item_prem_valid' },
    ]);
    expect(phases[0].items[1].discounts).toEqual([{ discount: 'di_item_coach' }]);
    expect(phases[1].items).toEqual([
      {
        price: 'price_prem',
        quantity: 1,
        discounts: [{ discount: 'di_item_prem_valid' }],
      },
    ]);

    // Direct helper check for unexpanded string-ID item discounts (fail-safe).
    const stringItemPreserved = buildPreservedPhaseItemDiscounts(
      {
        phases: [
          {
            items: [
              {
                price: 'price_prem',
                discounts: [{ discount: 'di_item_unexpanded', coupon: null, promotion_code: null }],
              },
            ],
          },
        ],
      } as unknown as Stripe.SubscriptionSchedule,
      {
        items: {
          data: [
            {
              price: { id: 'price_prem', product: 'prod_p' },
              discounts: ['di_item_unexpanded'],
            },
          ],
        },
      } as unknown as Partial<Pick<Stripe.Subscription, 'items'>>,
      'price_prem',
      2000,
      'prod_p',
    );
    expect(stringItemPreserved).toEqual({
      currentPhaseItemDiscounts: [{ discount: 'di_item_unexpanded' }],
      nextPhaseItemDiscounts: [{ discount: 'di_item_unexpanded' }],
    });
  });

  it('scheduleStripePlanChange excludes unexpanded incompatible coupons and keeps compatible or unspecified-target coupons', async () => {
    const yearlyOnlyDiscount = {
      id: 'di_yearly_only',
      end: null,
      coupon: { id: 'YEARLY_ONLY', duration: 'forever' },
    } as unknown as Stripe.Discount;
    const allPlansDiscount = {
      id: 'di_all_plans',
      end: null,
      coupon: { id: 'ALL_PLANS', duration: 'forever' },
    } as unknown as Stripe.Discount;

    const retrieveCoupon = vi.fn().mockImplementation(async (couponId: string) => {
      if (couponId === 'YEARLY_ONLY') {
        return { id: 'YEARLY_ONLY', valid: true, applies_to: { products: ['prod_yearly_only'] } };
      }
      return { id: 'ALL_PLANS', valid: true, applies_to: { products: ['prod_p'] } };
    });
    const planUpdate = vi.fn().mockResolvedValue({});
    const planStripe = {
      coupons: { retrieve: retrieveCoupon },
      subscriptionSchedules: {
        create: vi.fn().mockResolvedValue({
          id: 'sub_sched_plan_applies_to',
          current_phase: { start_date: 1000, end_date: 2000 },
          phases: [{ discounts: [] }],
        }),
        update: planUpdate,
        release: vi.fn(),
      },
    } as unknown as Stripe;

    const sub = {
      id: 'sub_plan_change_coupon',
      current_period_start: 1000,
      current_period_end: 2000,
      trial_end: null,
      discounts: [yearlyOnlyDiscount, allPlansDiscount],
      items: { data: [{ price: { id: 'price_y' }, quantity: 1 }] },
    } as unknown as Stripe.Subscription;

    await scheduleStripePlanChange(planStripe, sub, 'price_m', 'prod_p');

    expect(retrieveCoupon).toHaveBeenCalledTimes(2);
    expect(planUpdate).toHaveBeenCalledWith(
      'sub_sched_plan_applies_to',
      expect.objectContaining({
        phases: [
          expect.objectContaining({
            discounts: [{ discount: 'di_yearly_only' }, { discount: 'di_all_plans' }],
          }),
          expect.objectContaining({
            discounts: [{ discount: 'di_all_plans' }],
          }),
        ],
      }),
    );

    // When targetProductId is omitted, fail safe without calling coupons.retrieve.
    retrieveCoupon.mockClear();
    planUpdate.mockClear();
    await scheduleStripePlanChange(planStripe, sub, 'price_m');

    expect(retrieveCoupon).not.toHaveBeenCalled();
    expect(planUpdate).toHaveBeenCalledWith(
      'sub_sched_plan_applies_to',
      expect.objectContaining({
        phases: [
          expect.objectContaining({
            discounts: [{ discount: 'di_yearly_only' }, { discount: 'di_all_plans' }],
          }),
          expect.objectContaining({
            discounts: [{ discount: 'di_yearly_only' }, { discount: 'di_all_plans' }],
          }),
        ],
      }),
    );
  });

  it('syncs billing region and currency to verified geo country with safety guards', async () => {
    const writes: Array<Record<string, unknown>> = [];
    const makeSyncSupabase = (options: {
      profile: Record<string, unknown>;
      subscription?: { provider: string; entitlement_state: string } | null;
      coachingActive?: boolean;
    }) =>
      ({
        from: (table: string) => {
          const chain = {
            select: () => chain,
            eq: () => chain,
            in: () => chain,
            limit: () => chain,
            maybeSingle: async () => {
              if (table === 'profiles') return { data: options.profile, error: null };
              if (table === 'subscriptions') return { data: options.subscription ?? null, error: null };
              if (table === 'coaching_subscriptions') {
                return { data: options.coachingActive ? { id: 1 } : null, error: null };
              }
              return { data: null, error: null };
            },
            update: (payload: Record<string, unknown>) => {
              writes.push(payload);
              return { eq: async () => ({ error: null }) };
            },
          };
          return chain;
        },
      }) as unknown as SupabaseClient;

    await expect(
      syncUserBillingRegion(makeSyncSupabase({ profile: {} }), 'user-1', null),
    ).resolves.toMatchObject({ ok: false, statusCode: 400, reason: 'geo_unavailable' });

    await expect(
      syncUserBillingRegion(
        makeSyncSupabase({
          profile: { country: 'US', billing_currency: 'USD' },
          subscription: { provider: 'stripe', entitlement_state: 'active' },
        }),
        'user-1',
        'JP',
      ),
    ).resolves.toMatchObject({ ok: false, statusCode: 409, reason: 'active_subscription_exists' });

    await expect(
      syncUserBillingRegion(
        makeSyncSupabase({
          profile: { country: 'JP', billing_currency: 'JPY', lemon_customer_id: 'lc_1' },
        }),
        'user-1',
        'US',
      ),
    ).resolves.toMatchObject({
      ok: false,
      statusCode: 409,
      reason: 'lemon_history_currency_locked',
    });

    await expect(
      syncUserBillingRegion(
        makeSyncSupabase({
          profile: { country: 'US', billing_currency: 'USD' },
        }),
        'user-1',
        'JP',
      ),
    ).resolves.toEqual({
      ok: true,
      country: 'JP',
      billingCurrency: 'JPY',
      checkoutSupported: true,
    });
    expect(writes.at(-1)).toEqual({ country: 'JP', billing_currency: 'JPY' });

    await expect(
      syncUserBillingRegion(
        makeSyncSupabase({
          profile: { country: 'JP', billing_currency: 'JPY' },
        }),
        'user-1',
        'BR',
      ),
    ).resolves.toEqual({
      ok: true,
      country: 'BR',
      billingCurrency: 'USD',
      checkoutSupported: false,
    });
    expect(writes.at(-1)).toEqual({ country: 'BR', billing_currency: 'USD' });
  });
});

const supabaseWithRows = (
  subscription: {
    provider?: string | null;
    status: string;
    entitlement_state: string;
    pending_cancel_status: string | null;
  } | null,
  lemonStatus: string | null,
): SupabaseClient => {
  const chainFor = (table: string) => {
    const result =
      table === 'subscriptions'
        ? { data: subscription, error: null }
        : { data: { lemon_subscription_status: lemonStatus }, error: null };
    const chain = {
      select: () => chain,
      eq: () => chain,
      maybeSingle: async () => result,
    };
    return chain;
  };
  return { from: (table: string) => chainFor(table) } as unknown as SupabaseClient;
};

describe('single coaching plan and Lemon Squeezy migration fallback', () => {
  it('resolves single coaching plan lookup keys and 1-item checkout params with first-time trial', () => {
    expect(stripeCoachingPlanLookupKeyForCurrency('JPY')).toBe('jazzify_coaching_plan_monthly_jpy');
    expect(stripeCoachingPlanLookupKeyForCurrency('USD')).toBe('jazzify_coaching_plan_monthly_usd');
    expect(stripeLookupKeyForPlan('coaching_plan', 'monthly', 'JPY')).toBe(
      'jazzify_coaching_plan_monthly_jpy',
    );
    expect(stripeLookupKeyForPlan('coaching_plan', 'monthly', 'USD')).toBe(
      'jazzify_coaching_plan_monthly_usd',
    );
    expect(isSingleCoachingPlanLookupKey('jazzify_coaching_plan_monthly_jpy')).toBe(true);
    expect(isSingleCoachingPlanLookupKey('jazzify_coaching_plan_monthly_usd')).toBe(true);
    expect(isSingleCoachingPlanLookupKey('jazzify_coaching_monthly_jpy')).toBe(false);

    const firstTime = buildStripeCheckoutSessionCreateParams({
      userId: 'user-1',
      customerId: 'cus_1',
      checkoutIntentId: 'intent-1',
      productKind: 'coaching_plan',
      lookupKey: 'jazzify_coaching_plan_monthly_usd',
      priceId: 'price_coach_usd',
      siteUrl: 'https://en.jazzify.jp',
      trialAlreadyUsed: false,
      sessionKind: 'global_usd_managed_payments',
    });
    expect(firstTime.line_items).toEqual([{ price: 'price_coach_usd', quantity: 1 }]);
    expect(firstTime.subscription_data?.trial_period_days).toBe(7);
    expect(firstTime.managed_payments).toEqual({ enabled: true });

    const repeat = buildStripeCheckoutSessionCreateParams({
      userId: 'user-1',
      customerId: 'cus_1',
      checkoutIntentId: 'intent-2',
      productKind: 'coaching_plan',
      lookupKey: 'jazzify_coaching_plan_monthly_jpy',
      priceId: 'price_coach_jpy',
      siteUrl: 'https://jazzify.jp',
      trialAlreadyUsed: true,
      sessionKind: 'japan_jpy',
    });
    expect(repeat.line_items).toEqual([{ price: 'price_coach_jpy', quantity: 1 }]);
    expect(repeat.subscription_data?.trial_period_days).toBeUndefined();
  });

  it('extracts single coaching plan item separately from legacy premium/coaching items', () => {
    const sub = {
      items: {
        data: [
          {
            id: 'si_cp',
            quantity: 1,
            price: {
              id: 'price_cp_usd',
              lookup_key: 'jazzify_coaching_plan_monthly_usd',
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_VkJAJV4vXMBOzj',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    const extracted = extractSubscriptionItemsByKind(sub);
    expect(extracted.premium).toBeNull();
    expect(extracted.coaching).toBeNull();
    expect(extracted.coachingPlan).toMatchObject({
      itemId: 'si_cp',
      priceId: 'price_cp_usd',
      lookupKey: 'jazzify_coaching_plan_monthly_usd',
      planCode: 'coaching_plan_monthly',
      currency: 'USD',
      interval: 'month',
    });
  });

  it('recognizes new monthly Price IDs even when lookup_key is still null', () => {
    const premium = extractSubscriptionItemsByKind({
      items: {
        data: [
          {
            id: 'si_new_prem',
            quantity: 1,
            price: {
              id: 'price_1UrnlUA1EYnM1hyVXHdSZwpq',
              lookup_key: null,
              currency: 'jpy',
              recurring: { interval: 'month' },
              product: 'prod_VhlBKbjwdnMRfB',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription);
    expect(premium.premium).toMatchObject({
      priceId: 'price_1UrnlUA1EYnM1hyVXHdSZwpq',
      lookupKey: 'jazzify_premium_monthly_jpy',
      planCode: 'core_monthly',
    });

    const coaching = extractSubscriptionItemsByKind({
      items: {
        data: [
          {
            id: 'si_new_coach',
            quantity: 1,
            price: {
              id: 'price_1UrnlSA1EYnM1hyVnTRRPD6v',
              lookup_key: null,
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_VkJAJV4vXMBOzj',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription);
    expect(coaching.coachingPlan).toMatchObject({
      priceId: 'price_1UrnlSA1EYnM1hyVnTRRPD6v',
      lookupKey: 'jazzify_coaching_plan_monthly_usd',
      planCode: 'coaching_plan_monthly',
    });

    const oldPremium = extractSubscriptionItemsByKind({
      items: {
        data: [
          {
            id: 'si_old_prem',
            quantity: 1,
            price: {
              id: 'price_1UgLfeA1EYnM1hyVqKJPh1Qh',
              lookup_key: null,
              currency: 'jpy',
              recurring: { interval: 'month' },
              product: 'prod_old_prem',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription);
    expect(oldPremium.premium).toMatchObject({
      priceId: 'price_1UgLfeA1EYnM1hyVqKJPh1Qh',
      lookupKey: 'jazzify_premium_monthly_jpy',
      planCode: 'core_monthly',
    });
  });

  it('restricts lookup_key: null fallback strictly to mapping-verified product IDs', () => {
    // Case 1: metadata.source === 'lemonsqueezy_migration' WITHOUT verifiedProductIds is ignored
    const lsUsdMonthly = {
      metadata: { source: 'lemonsqueezy_migration' },
      items: {
        data: [
          {
            id: 'si_ls_usd',
            quantity: 1,
            price: {
              id: 'price_1UnvMJA1EYnM1hyV8SDWM8jg',
              lookup_key: null,
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_VkKc3ReZerlUmj',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    expect(extractSubscriptionItemsByKind(lsUsdMonthly).premium).toBeNull();
    expect(
      extractSubscriptionItemsByKind(lsUsdMonthly, { verifiedProductIds: ['prod_VkKc3ReZerlUmj'] })
        .premium,
    ).toMatchObject({
      priceId: 'price_1UnvMJA1EYnM1hyV8SDWM8jg',
      lookupKey: null,
      productKind: 'premium',
      planCode: 'core_monthly',
      currency: 'USD',
      interval: 'month',
    });

    // Case 2: JPY yearly with verifiedProductIds
    const lsJpyYearly = {
      metadata: { source: 'lemonsqueezy_migration' },
      items: {
        data: [
          {
            id: 'si_ls_jpy_y',
            quantity: 1,
            price: {
              id: 'price_ls_yearly',
              lookup_key: null,
              currency: 'jpy',
              recurring: { interval: 'year' },
              product: 'prod_VhlBKbjwdnMRfB',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    expect(
      extractSubscriptionItemsByKind(lsJpyYearly, { verifiedProductIds: ['prod_VhlBKbjwdnMRfB'] })
        .premium,
    ).toMatchObject({
      planCode: 'core_yearly',
      currency: 'JPY',
      interval: 'year',
    });

    // Case 3: expanded product metadata alone WITHOUT verifiedProductIds is ignored
    const expandedProdSub = {
      metadata: {},
      items: {
        data: [
          {
            id: 'si_exp_usd',
            quantity: 1,
            price: {
              id: 'price_1UnvMJA1EYnM1hyV8SDWM8jg',
              lookup_key: null,
              currency: 'usd',
              recurring: { interval: 'month' },
              product: {
                id: 'prod_VkKc3ReZerlUmj',
                metadata: { product_kind: 'premium', region: 'global' },
              },
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    expect(extractSubscriptionItemsByKind(expandedProdSub).premium).toBeNull();
    expect(
      extractSubscriptionItemsByKind(expandedProdSub, {
        verifiedProductIds: ['prod_VkKc3ReZerlUmj'],
      }).premium,
    ).toMatchObject({
      planCode: 'core_monthly',
      currency: 'USD',
      interval: 'month',
    });

    // Case 4: unrelated price with lookup_key: null is ignored even when another product is verified
    const unrelatedSub = {
      metadata: {},
      items: {
        data: [
          {
            id: 'si_other',
            quantity: 1,
            price: {
              id: 'price_unknown',
              lookup_key: null,
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_unrelated',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    const unrelatedExtracted = extractSubscriptionItemsByKind(unrelatedSub, {
      verifiedProductIds: ['prod_VkKc3ReZerlUmj'],
    });
    expect(unrelatedExtracted.premium).toBeNull();
    expect(unrelatedExtracted.coaching).toBeNull();
    expect(unrelatedExtracted.coachingPlan).toBeNull();
  });

  it('mirrors single coaching plan to both subscriptions and coaching_subscriptions, and handles scheduled downgrade + expiry', async () => {
    const writes: Array<{ table: string; op: string; payload: Record<string, unknown> }> = [];
    let staleCoachingRow: { id: number; entitlement_state: string } | null = null;
    let existingSubscription: Record<string, unknown> | null = null;
    let mappingRow: Record<string, unknown> | null = null;
    let mappingError: { message: string } | null = { message: 'database timeout' };

    const supabase = {
      rpc: async (fn: string, args: { p_payload: Record<string, unknown> }) => {
        if (fn === 'apply_billing_subscription_mirror') {
          const p = args.p_payload;
          if (p.subscription_upsert) {
            writes.push({ table: 'subscriptions', op: 'upsert', payload: p.subscription_upsert as Record<string, unknown> });
          }
          if (p.profile_update) {
            writes.push({ table: 'profiles', op: 'update', payload: p.profile_update as Record<string, unknown> });
          }
          if (p.coaching_upsert) {
            writes.push({ table: 'coaching_subscriptions', op: 'upsert', payload: p.coaching_upsert as Record<string, unknown> });
          }
          if (p.expire_bundled_coaching_sub_id && staleCoachingRow) {
            writes.push({
              table: 'coaching_subscriptions',
              op: 'update',
              payload: { status: 'expired', entitlement_state: 'expired' },
            });
          }
          return { data: { kind: 'applied', mapping_id: null, before_provider: null }, error: null };
        }
        return { data: null, error: { message: 'Unexpected rpc' } };
      },
      from: (table: string) => {
        if (table === 'billing_migration_mappings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: mappingRow, error: mappingError }),
              }),
            }),
          };
        }
        if (table === 'subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: existingSubscription, error: null }),
              }),
            }),
            upsert: async (payload: Record<string, unknown>) => {
              writes.push({ table, op: 'upsert', payload });
              return { error: null };
            },
          };
        }
        if (table === 'coaching_subscriptions') {
          return {
            select: () => ({
              eq: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: staleCoachingRow, error: null }),
                }),
              }),
            }),
            upsert: async (payload: Record<string, unknown>) => {
              writes.push({ table, op: 'upsert', payload });
              return { error: null };
            },
            update: (payload: Record<string, unknown>) => ({
              eq: async () => {
                writes.push({ table, op: 'update', payload });
                return { error: null };
              },
            }),
          };
        }
        if (table === 'profiles') {
          return {
            select: () => ({
              eq: (_col: string, val: string) => ({
                maybeSingle: async () => ({ data: { id: val }, error: null }),
              }),
            }),
            update: (payload: Record<string, unknown>) => ({
              eq: async () => {
                writes.push({ table, op: 'update', payload });
                return { error: null };
              },
            }),
          };
        }
        throw new Error('Unexpected table: ' + table);
      },
    } as unknown as SupabaseClient;

    // 1) Active single coaching plan with scheduled downgrade to Premium monthly
    const sub = {
      id: 'sub_single_cp_1',
      customer: 'cus_cp_1',
      status: 'active',
      livemode: true,
      cancel_at_period_end: false,
      current_period_start: 1000,
      current_period_end: 2000,
      trial_start: null,
      trial_end: null,
      metadata: { user_id: 'user-cp-1' },
      schedule: {
        id: 'sub_sched_down_1',
        status: 'active',
        current_phase: { start_date: 1000, end_date: 2000 },
        phases: [
          {
            start_date: 1000,
            end_date: 2000,
            items: [
              {
                price: {
                  id: 'price_cp_usd',
                  lookup_key: 'jazzify_coaching_plan_monthly_usd',
                },
              },
            ],
          },
          {
            start_date: 2000,
            end_date: 3000,
            items: [
              {
                price: {
                  id: 'price_prem_usd',
                  lookup_key: 'jazzify_premium_monthly_usd',
                },
              },
            ],
          },
        ],
      },
      items: {
        data: [
          {
            id: 'si_cp_1',
            quantity: 1,
            price: {
              id: 'price_cp_usd',
              lookup_key: 'jazzify_coaching_plan_monthly_usd',
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_VkJAJV4vXMBOzj',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    await expect(mirrorStripeSubscription(supabase, { ...sub, trial_start: 900, trial_end: 1000 }))
      .rejects.toThrow('Stripe migration mapping lookup failed: database timeout');
    expect(writes).toHaveLength(0);

    mappingError = null;
    const result = await mirrorStripeSubscription(supabase, sub);
    expect(result).toEqual({ kind: 'coaching_plan', userId: 'user-cp-1' });

    const subUpsert = writes.find((w) => w.table === 'subscriptions' && w.op === 'upsert');
    const profUpdate = writes.find((w) => w.table === 'profiles' && w.op === 'update');
    const coachUpsert = writes.find(
      (w) => w.table === 'coaching_subscriptions' && w.op === 'upsert',
    );
    expect(subUpsert?.payload.plan_code).toBe('coaching_plan_monthly');
    expect(subUpsert?.payload.pending_plan_code).toBe('core_monthly');
    expect(subUpsert?.payload.pending_status).toBe('scheduled');
    expect(subUpsert?.payload.billing_currency).toBe('USD');
    expect(profUpdate?.payload.rank).toBe('premium');
    expect(coachUpsert?.payload.entitlement_state).toBe('cancelled_but_active_until_end');
    expect(coachUpsert?.payload.pending_cancel_status).toBe('scheduled');

    // 2) After downgrade takes effect, only Premium monthly remains -> coaching row expires
    writes.length = 0;
    staleCoachingRow = { id: 88, entitlement_state: 'cancelled_but_active_until_end' };
    const afterDowngrade = {
      ...sub,
      schedule: null,
      items: {
        data: [
          {
            id: 'si_cp_1',
            quantity: 1,
            price: {
              id: 'price_prem_usd',
              lookup_key: 'jazzify_premium_monthly_usd',
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_VkKc3ReZerlUmj',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    const afterResult = await mirrorStripeSubscription(supabase, afterDowngrade);
    expect(afterResult).toEqual({ kind: 'premium', userId: 'user-cp-1' });
    const expiredUpdate = writes.find(
      (w) => w.table === 'coaching_subscriptions' && w.op === 'update',
    );
    expect(expiredUpdate?.payload.entitlement_state).toBe('expired');
    expect(expiredUpdate?.payload.status).toBe('expired');

    // 3) Lemon Squeezy Migration Hub USD monthly subscription with lookup_key: null mirrors as core_monthly / USD / rank = premium
    writes.length = 0;
    staleCoachingRow = null;
    const lsMigratedSub = {
      id: 'sub_ls_migrated_usd_1',
      customer: 'cus_ls_migrated_usd_1',
      status: 'active',
      livemode: true,
      cancel_at_period_end: false,
      current_period_start: 1000,
      current_period_end: 2000,
      trial_start: null,
      trial_end: null,
      metadata: { source: 'lemonsqueezy_migration', user_id: 'user-ls-global-1' },
      schedule: null,
      items: {
        data: [
          {
            id: 'si_ls_1',
            quantity: 1,
            price: {
              id: 'price_1UnvMJA1EYnM1hyV8SDWM8jg',
              lookup_key: null,
              currency: 'usd',
              recurring: { interval: 'month' },
              product: 'prod_VkKc3ReZerlUmj',
            },
          },
        ],
      },
    } as unknown as Stripe.Subscription;

    process.env.STRIPE_EXPECTED_LIVEMODE = 'true';
    mappingRow = {
      id: 'map-ls-1',
      user_id: 'user-ls-global-1',
      legacy_store: 'lemon',
      legacy_subscription_id: 'ls-sub-1',
      legacy_customer_id: null,
      stripe_account_id: null,
      stripe_customer_id: 'cus_ls_migrated_usd_1',
      stripe_subscription_id: 'sub_ls_migrated_usd_1',
      livemode: true,
      migration_method: 'lemon_migration_hub',
      legacy_paid_through_at: null,
      legacy_renewal_stopped_at: null,
      legacy_renewal_status: 'stopped',
      stripe_renewal_status: 'active',
      verification_status: 'verified',
      verified_at: '2026-12-21T00:00:00.000Z',
      cutover_at: null,
      verified_product_ids: ['prod_VkKc3ReZerlUmj'],
      active_op_provider: null,
      active_op_name: null,
      active_op_locked_at: null,
    };
    const lsResult = await mirrorStripeSubscription(supabase, lsMigratedSub);
    expect(lsResult).toEqual({ kind: 'premium', userId: 'user-ls-global-1' });
    const lsSubUpsert = writes.find((w) => w.table === 'subscriptions' && w.op === 'upsert');
    const lsProfUpdate = writes.find((w) => w.table === 'profiles' && w.op === 'update');
    expect(lsSubUpsert?.payload.plan_code).toBe('core_monthly');
    expect(lsSubUpsert?.payload.billing_currency).toBe('USD');
    expect(lsSubUpsert?.payload.provider_price_lookup_key).toBeNull();
    expect(lsProfUpdate?.payload.rank).toBe('premium');

    const paidThrough = '2026-12-26T00:00:00Z';
    const end = Date.parse(paidThrough) / 1000;
    mappingRow.legacy_paid_through_at = paidThrough;
    const bridge = { ...lsMigratedSub, trial_start: end - 604800, trial_end: end };
    const statuses: Stripe.Subscription.Status[] = ['trialing', 'active', 'past_due', 'canceled'];
    for (const status of statuses) {
      writes.length = 0;
      await mirrorStripeSubscription(supabase, { ...bridge, status });
      expect(writes.find(w => w.table === 'subscriptions')?.payload).toMatchObject({
        trial_used: false, trial_used_at: null,
      });
      const profile = writes.find(w => w.table === 'profiles')?.payload;
      expect(profile).toBeDefined();
      expect(profile).not.toHaveProperty('stripe_trial_start');
      expect(profile).not.toHaveProperty('stripe_trial_end');
    }

    const history = { trial_used: true, trial_used_at: '2025-01-01T00:00:00.000Z' };
    existingSubscription = { ...history, provider: 'stripe', provider_subscription_id: bridge.id };
    writes.length = 0;
    await mirrorStripeSubscription(supabase, bridge);
    expect(writes.find(w => w.table === 'subscriptions')?.payload).toMatchObject(history);

    existingSubscription = null;
    writes.length = 0;
    await mirrorStripeSubscription(supabase, { ...bridge, trial_start: end, trial_end: end + 86400 });
    expect(writes.find(w => w.table === 'subscriptions')?.payload).toMatchObject({
      trial_used: true, trial_used_at: '2026-12-26T00:00:00.000Z',
    });
    expect(writes.find(w => w.table === 'profiles')?.payload).toMatchObject({
      stripe_trial_start: '2026-12-26T00:00:00.000Z',
      stripe_trial_end: '2026-12-27T00:00:00.000Z',
    });
  });
});

const supabaseCountryWriter = (
  current: string | null,
  writes: Array<{ country: string; match: string | null }>,
): SupabaseClient => {
  const chain = {
    match: current as string | null,
    update(values: { country: string }) {
      this.pending = values.country;
      return this;
    },
    pending: '' as string,
    eq(column: string, value: string) {
      if (column === 'country') this.match = value;
      return this;
    },
    is(column: string, value: null) {
      if (column === 'country' && value === null) this.match = null;
      return this;
    },
    select() {
      return this;
    },
    async maybeSingle() {
      writes.push({ country: this.pending, match: this.match });
      return { data: { country: 'JP' }, error: null };
    },
  };
  return { from: () => chain } as unknown as SupabaseClient;
};
