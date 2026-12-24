import { beforeEach, describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import type { SupabaseClient } from '@supabase/supabase-js';

const { ga, metaPaid, metaTrial, mapping } = vi.hoisted(() => ({
  ga: vi.fn(), metaPaid: vi.fn(), metaTrial: vi.fn(), mapping: vi.fn(),
}));
vi.mock('../../netlify/functions/lib/ga4MeasurementProtocol', () => ({ sendGa4Event: ga }));
vi.mock('../../netlify/functions/lib/metaConversionsApi', () => ({
  sendMetaSubscribeCapi: metaPaid, sendMetaStartTrialCapi: metaTrial,
}));
vi.mock('../../netlify/functions/lib/billingMigration', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../netlify/functions/lib/billingMigration')>(),
  fetchMigrationMappingByStripeSubId: mapping,
}));

import { emitStripeConversionEvents } from '../../netlify/functions/stripeWebhook';
import { claimFirstMilestoneConversion } from '../../netlify/functions/lib/analyticsMilestones';

const makeDb = (options: { paid?: boolean; fail?: 'ensure' | 'update' } = {}) => {
  const row: Record<string, unknown> = { paid_at: options.paid ? 'old-date' : null, trial_start_at: null };
  const upsert = vi.fn(async () => ({ error: options.fail === 'ensure' ? { message: 'failed' } : null }));
  const update = vi.fn((values: Record<string, unknown>) => ({
    eq: vi.fn().mockReturnValue({
      is: (column: string, value: null) => ({
        select: () => ({
          maybeSingle: async () => {
            if (options.fail === 'update') return { data: null, error: { message: 'failed' } };
            if (row[column] !== value) return { data: null, error: null };
            Object.assign(row, values);
            return { data: { user_id: 'u1' }, error: null };
          },
        }),
      }),
    }),
  }));
  const from = vi.fn((table: string) => {
    if (table === 'user_milestones') return { upsert, update };
    if (table === 'profiles') return { select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { ga_client_id: 'client', ga_session_id: null }, error: null }),
    }) }) };
    throw Error('unexpected table');
  });
  return { db: { from } as unknown as SupabaseClient, upsert, update, row };
};

const provider = (earlier: number[] = [], failed = false) => {
  const list = vi.fn(async function* () {
    if (failed) throw Error('invoice history unavailable');
    for (const amount_paid of earlier) yield { amount_paid };
  });
  return { stripe: { invoices: { list } } as unknown as Stripe, list };
};

const invoice = (amount: number, currency: string, reason = 'subscription_create', type = 'invoice.paid') =>
  ({ type, data: { object: { id: 'in_1', subscription: 'sub_1', amount_paid: amount, currency,
    created: 100, billing_reason: reason } } }) as unknown as Stripe.Event;
const trial = {
  type: 'customer.subscription.created',
  data: { object: { id: 'sub_1', status: 'trialing' } },
} as unknown as Stripe.Event;

beforeEach(() => {
  vi.clearAllMocks();
  mapping.mockResolvedValue(null);
  ga.mockResolvedValue(true);
  metaPaid.mockResolvedValue(true);
  metaTrial.mockResolvedValue(true);
});

describe('Stripe first conversion through webhook analytics path', () => {
  it.each([['jpy', 3980, 3980], ['jpy', 2027, 2027], ['usd', 3980, 39.8], ['usd', 1300, 13]])(
    'for %s %s sends %s with actual invoice ID to GA4 and Meta',
    async (currency, minor, value) => {
      const { db } = makeDb();
      await emitStripeConversionEvents(db, provider().stripe, invoice(minor, currency), 'u1');
      expect(ga).toHaveBeenCalledExactlyOnceWith('client', 'purchase',
        { currency: currency.toUpperCase(), value, transaction_id: 'in_1' }, expect.anything());
      expect(metaPaid).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        currency: currency.toUpperCase(), value, userId: 'u1',
      }));
    },
  );

  it('accepts first positive cycle invoice after free trial, ignores zero invoice', async () => {
    const { db } = makeDb();
    const { stripe, list } = provider([0]);
    await emitStripeConversionEvents(db, stripe, trial, 'u1');
    await emitStripeConversionEvents(db, stripe, invoice(0, 'jpy'), 'u1');
    expect(metaTrial).toHaveBeenCalledTimes(1);
    expect(metaPaid).not.toHaveBeenCalled();
    await emitStripeConversionEvents(db, stripe, invoice(2027, 'jpy', 'subscription_cycle'), 'u1');
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ subscription: 'sub_1', created: { lt: 100 } }));
    expect(metaPaid).toHaveBeenCalledTimes(1);
    expect(ga.mock.calls.filter(c => c[1] === 'purchase')).toHaveLength(1);
  });

  it('only one conversion for concurrent invoice.paid and payment_succeeded', async () => {
    const { db } = makeDb();
    const { stripe } = provider();
    await Promise.all([
      emitStripeConversionEvents(db, stripe, invoice(3980, 'jpy'), 'u1'),
      emitStripeConversionEvents(db, stripe, invoice(3980, 'jpy', 'subscription_create', 'invoice.payment_succeeded'), 'u1'),
    ]);
    expect(metaPaid).toHaveBeenCalledTimes(1);
    expect(ga).toHaveBeenCalledTimes(1);
  });

  it('skips old renewal even if milestone never existed', async () => {
    await emitStripeConversionEvents(makeDb().db, provider([0, 3980]).stripe,
      invoice(3980, 'jpy', 'subscription_cycle'), 'u1');
    expect(metaPaid).not.toHaveBeenCalled();
  });

  it('counts first paid trial conversion via update, but not a paid plan change', async () => {
    await emitStripeConversionEvents(makeDb().db, provider([3980]).stripe,
      invoice(2990, 'jpy', 'subscription_update'), 'u1');
    expect(metaPaid).not.toHaveBeenCalled();
    await emitStripeConversionEvents(makeDb().db, provider([0]).stripe,
      invoice(2027, 'jpy', 'subscription_update'), 'u1');
    expect(metaPaid).toHaveBeenCalledTimes(1);
  });

  it('skips migration bridge trial and renewal', async () => {
    mapping.mockResolvedValue({ id: 'mapping' });
    const { db } = makeDb();
    const { stripe, list } = provider();
    await emitStripeConversionEvents(db, stripe, trial, 'u1');
    await emitStripeConversionEvents(db, stripe, invoice(3980, 'jpy', 'subscription_cycle'), 'u1');
    expect(list).not.toHaveBeenCalled();
    expect(metaTrial).not.toHaveBeenCalled();
    expect(metaPaid).not.toHaveBeenCalled();
  });

  it.each([invoice(0, 'jpy'), invoice(-1, 'jpy'), invoice(3980, ''), invoice(3980, 'jpy', 'manual'),
    invoice(3980, 'jpy', 'subscription_create', 'invoice.payment_failed')])(
    'does not report ineligible invoice %#', async (event) => {
      await emitStripeConversionEvents(makeDb().db, provider().stripe, event, 'u1');
      expect(metaPaid).not.toHaveBeenCalled();
    },
  );

  it('analytics lookup failures do not throw, and do not invent purchases', async () => {
    await expect(emitStripeConversionEvents(makeDb().db, provider([], true).stripe,
      invoice(3980, 'jpy', 'subscription_cycle'), 'u1')).resolves.toBeUndefined();
    mapping.mockRejectedValueOnce(Error('mapping unavailable'));
    await expect(emitStripeConversionEvents(makeDb().db, provider().stripe,
      invoice(3980, 'jpy'), 'u1')).resolves.toBeUndefined();
    expect(metaPaid).not.toHaveBeenCalled();
  });
});

describe('atomic milestone claim', () => {
  it('preserves existing timestamp and does not emit on a database failure', async () => {
    const old = makeDb({ paid: true });
    expect(await claimFirstMilestoneConversion(old.db, 'u1', 'paid')).toBe(false);
    expect(old.row.paid_at).toBe('old-date');
    for (const fail of ['ensure', 'update'] as const) {
      expect(await claimFirstMilestoneConversion(makeDb({ fail }).db, 'u1', 'paid')).toBe(false);
    }
  });
  it('only one concurrent trial or paid claim wins, independently', async () => {
    const { db, upsert } = makeDb();
    const result = await Promise.all([
      claimFirstMilestoneConversion(db, 'u1', 'paid'),
      claimFirstMilestoneConversion(db, 'u1', 'paid'),
      claimFirstMilestoneConversion(db, 'u1', 'trial_start'),
      claimFirstMilestoneConversion(db, 'u1', 'trial_start'),
    ]);
    expect(result).toEqual([true, false, true, false]);
    expect(upsert).toHaveBeenCalledWith({ user_id: 'u1' }, { onConflict: 'user_id', ignoreDuplicates: true });
  });
});
