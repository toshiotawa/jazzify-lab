import { describe, expect, it } from 'vitest';
import {
  buildBillingResponse,
  buildCoachingBillingStatus,
  effectiveCoachingEntitlementState,
} from '../../supabase/functions/_shared/billingStatusLogic.ts';

describe('billing-status production Edge Function logic', () => {
  const nowMs = Date.parse('2026-12-20T12:00:00Z');

  it('aggregates Premium (3,980 JPY) + Coaching (5,980 JPY) to 9,960 JPY for bundled Stripe subscriptions', () => {
    const coaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: null,
        pending_cancel_status: null,
        billing_currency: 'JPY',
      },
      { isBundledWithPremium: true, nowMs },
    );

    const response = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'core_monthly',
      true,
      '2026-12-13T00:00:00Z',
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'JPY',
      coaching,
    );

    expect(response.next_billing_amount_jpy).toBe(9960);
    expect(response.next_billing_amount_usd).toBeNull();
    expect(response.coaching_subscription?.next_billing_amount_jpy).toBe(5980);
  });

  it('aggregates USD bundled Stripe subscriptions to 63.99 USD', () => {
    const coaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: null,
        pending_cancel_status: null,
        billing_currency: 'USD',
      },
      { isBundledWithPremium: true, nowMs },
    );

    const response = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'core_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'USD',
      coaching,
    );

    expect(response.next_billing_amount_usd).toBe(63.99);
    expect(response.next_billing_amount_jpy).toBeNull();
  });

  it('reverts bundled next billing amount to 3,980 JPY when coaching-only cancellation is scheduled', () => {
    const coaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        status: 'canceled',
        entitlement_state: 'cancelled_but_active_until_end',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: '2027-01-20T00:00:00Z',
        pending_cancel_status: 'scheduled',
        billing_currency: 'JPY',
      },
      { isBundledWithPremium: true, nowMs },
    );

    const response = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'core_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'JPY',
      coaching,
    );

    expect(response.next_billing_amount_jpy).toBe(3980);
    expect(response.coaching_subscription?.next_billing_amount_jpy).toBeNull();
  });

  it('keeps separate add-on coaching billing separate from Premium next billing amount', () => {
    const coaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: null,
        pending_cancel_status: null,
        billing_currency: 'JPY',
      },
      { isBundledWithPremium: false, nowMs },
    );

    const response = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'core_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'JPY',
      coaching,
    );

    expect(response.next_billing_amount_jpy).toBe(3980);
    expect(response.coaching_subscription?.next_billing_amount_jpy).toBe(5980);
  });

  it('expires Apple coaching entitlement once pending_cancel_effective_at has passed even if Apple downgrade webhook was delayed', () => {
    const row = {
      provider: 'apple',
      status: 'active',
      entitlement_state: 'active',
      current_period_ends_at: '2026-12-20T11:00:00Z',
      pending_cancel_effective_at: '2026-12-20T11:00:00Z',
      pending_cancel_status: 'scheduled',
      billing_currency: 'JPY',
    };

    expect(effectiveCoachingEntitlementState(row, nowMs)).toBe('expired');
    expect(buildCoachingBillingStatus(row, { isBundledWithPremium: true, nowMs })).toBeNull();

    // Before the scheduled downgrade timestamp, coaching stays active (without hardcoding Web JPY pricing for Apple).
    const beforeMs = Date.parse('2026-12-20T10:59:59Z');
    const before = buildCoachingBillingStatus(row, { isBundledWithPremium: true, nowMs: beforeMs });
    expect(before?.entitlement_state).toBe('active');
    expect(before?.next_billing_amount_jpy).toBeNull();
  });

  it('blocks Apple premium subscribers from starting Web Stripe coaching', () => {
    const response = buildBillingResponse(
      'apple',
      'active',
      'active',
      'core_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'JPY',
      null,
    );

    expect(response.can_start_coaching).toBe(false);
  });

  it('returns 9,960 JPY and 59.99 USD without double-adding for single coaching_plan_monthly subscriptions', () => {
    const jpyCoaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        provider_price_lookup_key: 'jazzify_coaching_plan_monthly_jpy',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: null,
        pending_cancel_status: null,
        billing_currency: 'JPY',
      },
      { isBundledWithPremium: true, nowMs },
    );

    const jpyRes = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'coaching_plan_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'JPY',
      jpyCoaching,
    );
    expect(jpyRes.next_billing_amount_jpy).toBe(9960);
    expect(jpyRes.next_billing_amount_usd).toBeNull();
    expect(jpyRes.coaching_subscription?.next_billing_amount_jpy).toBe(9960);

    const usdCoaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        provider_price_lookup_key: 'jazzify_coaching_plan_monthly_usd',
        status: 'active',
        entitlement_state: 'active',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: null,
        pending_cancel_status: null,
        billing_currency: 'USD',
      },
      { isBundledWithPremium: true, nowMs },
    );

    const usdRes = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'coaching_plan_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'USD',
      usdCoaching,
    );
    expect(usdRes.next_billing_amount_usd).toBe(59.99);
    expect(usdRes.next_billing_amount_jpy).toBeNull();

    // Explicit invoicePreview: null must remain null (never fall back to list price).
    const unknownPreview = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'coaching_plan_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'USD',
      usdCoaching,
      false,
      { invoicePreview: null },
    );
    expect(unknownPreview.next_billing_amount_usd).toBeNull();
    expect(unknownPreview.next_billing_amount_jpy).toBeNull();

    // Explicit invoicePreview with amountMinor: 0 preserves 0.
    const zeroPreview = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'core_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      false,
      'USD',
      null,
      false,
      {
        invoicePreview: {
          currency: 'USD',
          amountMinor: 0,
          periodStart: null,
          periodEnd: null,
          fetchedAt: '2026-12-21T00:00:00Z',
        },
      },
    );
    expect(zeroPreview.next_billing_amount_usd).toBe(0);

    // Single coaching_plan_monthly -> core_monthly pending downgrade disables generic cancel button.
    const downgradeRes = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'coaching_plan_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      'core_monthly',
      '2027-01-20T00:00:00Z',
      null,
      false,
      false,
      'USD',
      usdCoaching,
    );
    expect(downgradeRes.can_cancel_pending_plan_change).toBe(false);

    // Mapped legacy Lemon contracts disable resume / plan change / payment portal.
    const mappedLemon = buildBillingResponse(
      'lemon',
      'canceled',
      'cancelled_but_active_until_end',
      'core_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      null,
      null,
      null,
      false,
      true,
      'JPY',
      null,
      false,
      { isMappedForMigration: true },
    );
    expect(mappedLemon.can_resume).toBe(false);
    expect(mappedLemon.can_manage_payment).toBe(false);
    expect(mappedLemon.can_change_plan).toBe(false);
    expect(usdRes.coaching_subscription?.next_billing_amount_usd).toBe(59.99);
  });

  it('reverts next billing amount to 24.99 USD when single coaching_plan_monthly has scheduled downgrade to core_monthly', () => {
    const usdCoaching = buildCoachingBillingStatus(
      {
        provider: 'stripe',
        provider_price_lookup_key: 'jazzify_coaching_plan_monthly_usd',
        status: 'canceled',
        entitlement_state: 'cancelled_but_active_until_end',
        current_period_ends_at: '2027-01-20T00:00:00Z',
        pending_cancel_effective_at: '2027-01-20T00:00:00Z',
        pending_cancel_status: 'scheduled',
        billing_currency: 'USD',
      },
      { isBundledWithPremium: true, nowMs },
    );

    const res = buildBillingResponse(
      'stripe',
      'active',
      'active',
      'coaching_plan_monthly',
      true,
      null,
      '2027-01-20T00:00:00Z',
      'core_monthly',
      '2027-01-20T00:00:00Z',
      null,
      false,
      false,
      'USD',
      usdCoaching,
    );
    expect(res.next_billing_amount_usd).toBe(24.99);
    expect(res.coaching_subscription?.next_billing_amount_usd).toBeNull();
  });

  it('allows can_start_coaching only for active Stripe core_monthly and blocks Lemon/yearly', () => {
    const stripeMonthly = buildBillingResponse(
      'stripe', 'active', 'active', 'core_monthly', true, null, '2027-01-20T00:00:00Z',
      null, null, null, false, false, 'JPY', null,
    );
    const stripeYearly = buildBillingResponse(
      'stripe', 'active', 'active', 'core_yearly', true, null, '2027-07-11T00:00:00Z',
      null, null, null, false, false, 'JPY', null,
    );
    const lemonMonthly = buildBillingResponse(
      'lemon', 'active', 'active', 'core_monthly', true, null, '2027-01-12T00:00:00Z',
      null, null, null, false, true, 'USD', null,
    );
    expect(stripeMonthly.can_start_coaching).toBe(true);
    expect(stripeYearly.can_start_coaching).toBe(false);
    expect(lemonMonthly.can_start_coaching).toBe(false);
  });
});
