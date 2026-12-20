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
});
