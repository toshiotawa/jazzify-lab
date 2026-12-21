import {
  applyOptimisticBillingAfterResume,
  nextBillingAmountFromPayload,
  normalizeBillingStatusPayload,
} from '@/utils/billingStatusClient';
import { formatBillingAmountValue } from '@/utils/premiumPricing';

describe('normalizeBillingStatusPayload', () => {
  it('derives can_* flags when API omits them (pre-deploy billing-status)', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',

      trial_used: false,

      current_period_ends_at: '2026-07-12T00:00:00.000Z',
    });

    expect(payload.can_change_plan).toBe(false);

    expect(payload.can_cancel_pending_plan_change).toBe(false);

    expect(payload.next_billing_amount_jpy).toBe(3980);

    expect(payload.can_manage_payment).toBe(true);

    expect(payload.can_resume).toBe(false);
  });

  it('derives Stripe capabilities for in-house account actions', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'stripe',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_yearly',

      trial_used: false,

      current_period_ends_at: '2027-01-12T00:00:00.000Z',
    });

    expect(payload.can_change_plan).toBe(true);

    expect(payload.can_manage_payment).toBe(true);

    expect(payload.can_resume).toBe(false);

    expect(payload.next_billing_amount_jpy).toBe(34800);
  });

  it('normalizes coaching add-on status separately from Premium', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'stripe',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',

      coaching_subscription: {
        provider: 'stripe',

        status: 'active',

        entitlement_state: 'active',

        current_period_ends_at: '2027-01-12T00:00:00.000Z',

        pending_cancel_effective_at: null,

        next_billing_amount_jpy: 5980,

        billing_currency: 'JPY',
      },
    });

    expect(payload.coaching_subscription?.provider).toBe('stripe');

    expect(payload.coaching_subscription?.next_billing_amount_jpy).toBe(5980);

    expect(payload.can_start_coaching).toBe(false);
  });

  it('disables can_change_plan and preserves USD coaching amount when bundled with Premium', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'stripe',
      status: 'active',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      billing_currency: 'USD',
      can_change_plan: true,
      coaching_subscription: {
        provider: 'stripe',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-12T00:00:00.000Z',
        pending_cancel_effective_at: null,
        next_billing_amount_jpy: null,
        next_billing_amount_usd: 39,
        billing_currency: 'USD',
        is_bundled_with_premium: true,
        can_cancel: true,
        can_resume: false,
        can_manage_payment: true,
      },
    });

    expect(payload.can_change_plan).toBe(false);
    expect(payload.coaching_subscription?.is_bundled_with_premium).toBe(true);
    expect(payload.coaching_subscription?.next_billing_amount_usd).toBe(39);
  });

  it('derives pending plan capabilities and next billing amount', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',

      pending_plan_code: 'core_yearly',

      pending_plan_effective_at: '2026-07-12T00:00:00.000Z',

      trial_used: false,

      current_period_ends_at: '2026-07-12T00:00:00.000Z',
    });

    expect(payload.can_change_plan).toBe(false);

    expect(payload.can_cancel_pending_plan_change).toBe(true);

    expect(payload.next_billing_amount_jpy).toBe(34800);

    expect(payload.billing_currency).toBe('JPY');
  });

  it('derives USD next billing amount when billing_currency is USD', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',

      billing_currency: 'USD',

      trial_used: false,

      current_period_ends_at: '2026-07-12T00:00:00.000Z',
    });

    expect(payload.next_billing_amount_jpy).toBeNull();

    expect(payload.next_billing_amount_usd).toBe(24.99);

    expect(payload.billing_currency).toBe('USD');
  });

  it('derives resume when cancellation is scheduled', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_yearly',

      pending_cancel_effective_at: '2027-06-12T05:30:46.000000Z',

      trial_used: false,

      current_period_ends_at: '2027-06-12T05:30:46.000000Z',
    });

    expect(payload.can_resume).toBe(true);

    expect(payload.can_change_plan).toBe(false);

    expect(payload.next_billing_amount_jpy).toBeNull();
  });

  it('does not derive resume for expired rows with stale pending cancellation', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'stripe',

      status: 'expired',

      entitlement_state: 'expired',

      plan_code: 'core_monthly',

      pending_cancel_effective_at: '2027-06-12T05:30:46.000000Z',
    });

    expect(payload.can_resume).toBe(false);
  });

  it('preserves explicit false from API', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'canceled',

      entitlement_state: 'cancelled_but_active_until_end',

      plan_code: 'core_monthly',

      trial_used: true,

      can_change_plan: false,

      can_resume: true,

      can_manage_payment: true,
    });

    expect(payload.can_change_plan).toBe(false);

    expect(payload.can_resume).toBe(true);
  });

  it('defaults has_lemon_billing_history to false when omitted', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'apple',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',
    });

    expect(payload.has_lemon_billing_history).toBe(false);
  });

  it('preserves has_lemon_billing_history from API', () => {
    const payload = normalizeBillingStatusPayload({
      provider: 'apple',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',

      has_lemon_billing_history: true,
    });

    expect(payload.has_lemon_billing_history).toBe(true);
  });

  it('optimistically clears scheduled cancellation for immediate UI', () => {
    const scheduled = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'active',

      entitlement_state: 'active',

      plan_code: 'core_monthly',

      pending_cancel_effective_at: '2027-06-12T05:30:46.000000Z',

      trial_used: false,

      current_period_ends_at: '2027-06-12T05:30:46.000000Z',
    });

    const optimistic = applyOptimisticBillingAfterResume(scheduled, true);

    expect(optimistic?.pending_cancel_effective_at).toBeNull();

    expect(optimistic?.can_resume).toBe(false);

    expect(optimistic?.can_change_plan).toBe(false);

    expect(optimistic?.next_billing_amount_jpy).toBe(3980);
  });

  it('optimistically restores active billing after Lemon resume', () => {
    const cancelledGrace = normalizeBillingStatusPayload({
      provider: 'lemon',

      status: 'canceled',

      entitlement_state: 'cancelled_but_active_until_end',

      plan_code: 'core_yearly',

      trial_used: false,

      current_period_ends_at: '2027-06-12T05:30:46.000000Z',
    });

    const optimistic = applyOptimisticBillingAfterResume(cancelledGrace, false);

    expect(optimistic?.entitlement_state).toBe('active');

    expect(optimistic?.can_resume).toBe(false);

    expect(optimistic?.can_change_plan).toBe(true);

    expect(optimistic?.next_billing_amount_jpy).toBe(34800);
  });

  it('optimistically restores active billing after Stripe scheduled cancel is cleared', () => {
    const cancelledGrace = normalizeBillingStatusPayload({
      provider: 'stripe',

      status: 'canceled',

      entitlement_state: 'cancelled_but_active_until_end',

      plan_code: 'core_monthly',

      trial_used: false,

      pending_cancel_effective_at: '2027-06-12T05:30:46.000000Z',

      current_period_ends_at: '2027-06-12T05:30:46.000000Z',
    });

    const optimistic = applyOptimisticBillingAfterResume(cancelledGrace, true);

    expect(optimistic?.status).toBe('active');

    expect(optimistic?.entitlement_state).toBe('active');

    expect(optimistic?.can_resume).toBe(false);

    expect(optimistic?.can_change_plan).toBe(false);
  });

  it('keeps trial status after optimistic resume from cancelled grace', () => {
    const trialGrace = normalizeBillingStatusPayload({
      provider: 'stripe',
      status: 'trial',
      entitlement_state: 'cancelled_but_active_until_end',
      plan_code: 'core_monthly',
      trial_used: false,
      current_period_ends_at: '2027-06-12T05:30:46.000000Z',
    });

    const optimistic = applyOptimisticBillingAfterResume(trialGrace, false);

    expect(optimistic?.status).toBe('trial');
    expect(optimistic?.entitlement_state).toBe('active');
  });
});

describe('nextBillingAmountFromPayload', () => {
  it('returns bundled JPY and USD next billing amounts for formatting', () => {
    const jpyBundled = normalizeBillingStatusPayload({
      provider: 'stripe',
      status: 'active',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      billing_currency: 'JPY',
      next_billing_amount_jpy: 9960,
      coaching_subscription: {
        provider: 'stripe',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-12T00:00:00.000Z',
        pending_cancel_effective_at: null,
        next_billing_amount_jpy: null,
        billing_currency: 'JPY',
        is_bundled_with_premium: true,
      },
    });
    const jpyAmount = nextBillingAmountFromPayload(jpyBundled);
    expect(jpyAmount).toBe(9960);
    expect(
      jpyAmount !== null ? formatBillingAmountValue(jpyAmount, jpyBundled.plan_code, 'ja', 'JPY') : null,
    ).toBe('¥9,960/月');
    expect(jpyBundled.coaching_subscription?.is_bundled_with_premium).toBe(true);

    const usdBundled = normalizeBillingStatusPayload({
      provider: 'stripe',
      status: 'active',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      billing_currency: 'USD',
      next_billing_amount_usd: 63.99,
      coaching_subscription: {
        provider: 'stripe',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-12T00:00:00.000Z',
        pending_cancel_effective_at: null,
        next_billing_amount_jpy: null,
        next_billing_amount_usd: 39,
        billing_currency: 'USD',
        is_bundled_with_premium: true,
      },
    });
    const usdAmount = nextBillingAmountFromPayload(usdBundled);
    expect(usdAmount).toBe(63.99);
    expect(
      usdAmount !== null ? formatBillingAmountValue(usdAmount, usdBundled.plan_code, 'en', 'USD') : null,
    ).toBe('$63.99/month');
  });

  it('returns null when payload is null', () => {
    expect(nextBillingAmountFromPayload(null)).toBeNull();
  });

  it('preserves explicit null (unknown) and 0 amounts without falling back to list price', () => {
    const unknownJpy = normalizeBillingStatusPayload({
      provider: 'stripe',
      status: 'active',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      billing_currency: 'JPY',
      next_billing_amount_jpy: null,
    });
    expect(unknownJpy.next_billing_amount_jpy).toBeNull();

    const zeroUsd = normalizeBillingStatusPayload({
      provider: 'stripe',
      status: 'active',
      entitlement_state: 'active',
      plan_code: 'core_monthly',
      billing_currency: 'USD',
      next_billing_amount_usd: 0,
    });
    expect(zeroUsd.next_billing_amount_usd).toBe(0);
    expect(nextBillingAmountFromPayload(zeroUsd)).toBe(0);

    const mappedLemon = normalizeBillingStatusPayload({
      provider: 'lemon',
      status: 'cancelled',
      entitlement_state: 'cancelled_but_active_until_end',
      plan_code: 'core_monthly',
      billing_currency: 'JPY',
      migration_state: {
        is_mapped: true,
        verification_status: 'verified',
        legacy_renewal_status: 'stopped',
        stripe_renewal_status: 'active',
        double_renewal_risk: false,
      },
    });
    expect(mappedLemon.can_resume).toBe(false);
    expect(mappedLemon.can_change_plan).toBe(false);
    expect(mappedLemon.can_manage_payment).toBe(false);
  });
});
