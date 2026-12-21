import { describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import {
  deriveStripeRenewalStatus,
  isLegacyPaidThroughStillActive,
  isMigrationBridgeTrial,
  shouldBlockLegacyLemonAction,
  verifyStripeSubscriptionAgainstMapping,
  type BillingMigrationMappingRow,
} from '../../netlify/functions/lib/billingMigration';

const makeMapping = (
  overrides: Partial<BillingMigrationMappingRow> = {},
): BillingMigrationMappingRow => ({
  id: 'map-1',
  user_id: 'user-1',
  legacy_store: 'lemon',
  legacy_subscription_id: 'lemon-sub-1',
  legacy_customer_id: 'lemon-cus-1',
  stripe_account_id: null,
  stripe_customer_id: 'cus_123',
  stripe_subscription_id: 'sub_123',
  livemode: true,
  migration_method: 'manual_ops',
  legacy_paid_through_at: '2026-12-26T00:00:00.000Z',
  legacy_renewal_stopped_at: '2026-12-16T00:00:00.000Z',
  legacy_renewal_status: 'stopped',
  stripe_renewal_status: 'active',
  verification_status: 'verified',
  verified_at: '2026-12-21T00:00:00.000Z',
  cutover_at: null,
  verified_product_ids: ['prod_abc'],
  active_op_provider: null,
  active_op_name: null,
  active_op_locked_at: null,
  ...overrides,
});

const makeSub = (
  overrides: Partial<Stripe.Subscription> = {},
): Pick<
  Stripe.Subscription,
  'id' | 'livemode' | 'customer' | 'metadata' | 'items' | 'trial_start' | 'trial_end' | 'cancel_at_period_end' | 'status'
> => ({
  id: 'sub_123',
  livemode: true,
  customer: 'cus_123',
  metadata: { user_id: 'user-1' },
  status: 'trialing',
  cancel_at_period_end: false,
  trial_start: null,
  trial_end: Math.floor(Date.parse('2026-12-26T00:00:00.000Z') / 1000),
  items: {
    data: [
      {
        quantity: 1,
        price: { product: 'prod_abc' },
      } as unknown as Stripe.SubscriptionItem,
    ],
  } as unknown as Stripe.ApiList<Stripe.SubscriptionItem>,
  ...overrides,
});

describe('billingMigration helpers', () => {
  it('blocks legacy Lemon actions whenever a migration mapping exists', () => {
    expect(shouldBlockLegacyLemonAction(null)).toBe(false);
    expect(shouldBlockLegacyLemonAction(makeMapping({ verification_status: 'pending' }))).toBe(true);
    expect(shouldBlockLegacyLemonAction(makeMapping({ verification_status: 'cutover_completed' }))).toBe(true);
  });

  it('restricts bridge history to matching subscription, mode and paid term', () => {
    const mapping = makeMapping();
    const sub = makeSub();
    const boundary = Date.parse('2026-12-26T00:00:00Z') / 1000;
    expect(isMigrationBridgeTrial(sub, mapping)).toBe(true);
    expect(isMigrationBridgeTrial({ ...sub, id: 'sub_other' }, mapping)).toBe(false);
    expect(isMigrationBridgeTrial({ ...sub, livemode: false }, mapping)).toBe(false);
    expect(isMigrationBridgeTrial(sub, null)).toBe(false);
    expect(isMigrationBridgeTrial(makeSub({ status: 'active', trial_end: null }), mapping)).toBe(false);
    const later = makeSub({ trial_start: boundary, trial_end: boundary + 86400 });
    expect(isMigrationBridgeTrial(later, mapping)).toBe(false);
    const older = makeMapping({ legacy_paid_through_at: null, cutover_at: mapping.verified_at });
    expect(isMigrationBridgeTrial(later, older)).toBe(false);
    expect(isMigrationBridgeTrial(makeSub({ status: 'active', trial_start: boundary - 604800 }), older)).toBe(true);
  });

  it('verifies Stripe subscription strictly against mapping', () => {
    const mapping = makeMapping();
    const ok = verifyStripeSubscriptionAgainstMapping(makeSub(), mapping, true);
    expect(ok.ok).toBe(true);
    expect(ok.reasons).toEqual([]);

    const mismatch = verifyStripeSubscriptionAgainstMapping(
      makeSub({
        customer: 'cus_wrong',
        trial_end: Math.floor(Date.parse('2026-12-27T00:00:00.000Z') / 1000),
      }),
      mapping,
      true,
    );
    expect(mismatch.ok).toBe(false);
    expect(mismatch.reasons).toContain('customer_id_mismatch');
    expect(mismatch.reasons).toContain('trial_end_paid_through_mismatch');
  });

  it('rejects unverified product IDs when mapping restricts verified_product_ids', () => {
    const mapping = makeMapping({ verified_product_ids: ['prod_allowed'] });
    const res = verifyStripeSubscriptionAgainstMapping(makeSub(), mapping, true);
    expect(res.ok).toBe(false);
    expect(res.reasons).toContain('unverified_product_id');
  });

  it('checks legacy paid-through deadline accurately', () => {
    const mapping = makeMapping({ legacy_paid_through_at: '2026-12-26T00:00:00.000Z' });
    expect(isLegacyPaidThroughStillActive(mapping, Date.parse('2026-12-25T23:59:59.000Z'))).toBe(true);
    expect(isLegacyPaidThroughStillActive(mapping, Date.parse('2026-12-26T00:00:00.000Z'))).toBe(false);
    expect(isLegacyPaidThroughStillActive(null, Date.now())).toBe(false);
  });

  it('derives stripe renewal status', () => {
    expect(deriveStripeRenewalStatus({ status: 'active', cancel_at_period_end: false })).toBe('active');
    expect(deriveStripeRenewalStatus({ status: 'trialing', cancel_at_period_end: false })).toBe('active');
    expect(deriveStripeRenewalStatus({ status: 'active', cancel_at_period_end: true })).toBe('stopped');
    expect(deriveStripeRenewalStatus({ status: 'canceled', cancel_at_period_end: false })).toBe('stopped');
  });
});
