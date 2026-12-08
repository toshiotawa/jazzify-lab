import Stripe from 'stripe';
import { vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assertUsdPriceEligibleForManagedPayments,
  buildPreservedScheduleDiscounts,
  buildStripeCheckoutSessionCreateParams,
  claimBlankJapanCountry,
  createStripeCheckoutSessionOnStripe,
  extractActiveScheduleId,
  extractPreservedPhaseItemDiscounts,
  getStripeClient,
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
  selectBestBillingCampaignRow,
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
    ).toBe(false);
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
