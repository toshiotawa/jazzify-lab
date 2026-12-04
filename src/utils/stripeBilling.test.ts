import Stripe from 'stripe';
import { vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  assertUsdPriceEligibleForManagedPayments,
  buildStripeCheckoutSessionCreateParams,
  claimBlankJapanCountry,
  extractActiveScheduleId,
  getStripeClient,
  hasPaidPremiumForCoaching,
  isJapanStripeEligible,
  jpyCheckoutAutomaticTaxEnabled,
  mapStripeSubscriptionStatus,
  mirrorStripeSubscription,
  parseStripeBillingProduct,
  resolveExpectedStripeLivemode,
  resolvePendingPlanFromScheduleObject,
  evaluateCompletedCheckoutRegion,
  premiumCheckoutKindFromLookupKey,
  profileIndicatesGlobalCheckout,
  profileIndicatesJapanCheckout,
  resolveCheckoutRegionDecision,
  resolvePremiumCheckoutKind,
  stripeGlobalPremiumCheckoutEnabled,
  stripeLookupKeyForPlan,
  stripeProductKindForLookupKey,
  userHasPaidPremiumForCoaching,
} from '../../netlify/functions/lib/stripeBilling';
import { shouldSkipLemonMirrorForExistingProvider } from '../../netlify/functions/lib/lemonSubscriptionMirror';
import { scheduleStripePlanChange } from '../../netlify/functions/stripeChangePlan';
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

  it('blocks checkout when geo and profile regions disagree', () => {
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
    expect(profileIndicatesJapanCheckout({ country: 'JP' })).toBe(true);
    expect(profileIndicatesGlobalCheckout({ preferred_locale: 'en' })).toBe(true);
  });

  it('evaluates completed checkout billing and card countries', () => {
    expect(premiumCheckoutKindFromLookupKey('jazzify_premium_monthly_jpy')).toBe('japan_jpy');
    expect(evaluateCompletedCheckoutRegion('japan_jpy', 'US', null)).toBe(
      'region_mismatch_use_global',
    );
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'JP', null)).toBe(
      'region_mismatch_use_japan',
    );
    expect(evaluateCompletedCheckoutRegion('global_usd_managed_payments', 'US', 'US')).toBeNull();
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
