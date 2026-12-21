import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  claimStripeEventForProcessing,
  subscriptionIdFromInvoice,
  subscriptionIdFromSchedule,
  updateRecordedStripeEvent,
} from '../../netlify/functions/stripeWebhook';

import { mirrorStripeSubscription } from '../../netlify/functions/lib/stripeBilling';

const stripeEvent = {
  id: 'evt_1',
  type: 'customer.subscription.updated',
  created: 1,
  livemode: false,
} as never;

const makeSupabaseMock = (options: {
  existing?: { processing_status: string; processed_at: string | null } | null;
  claimSucceeds?: boolean;
}) => {
  const update = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnThis(),
    lt: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnValue({
      maybeSingle: vi.fn().mockResolvedValue({
        data: options.claimSucceeds === false ? null : { id: 99 },
        error: null,
      }),
    }),
  });

  const insert = vi.fn().mockResolvedValue({ error: { code: '23505' } });

  const maybeSingle = vi.fn().mockResolvedValue({
    data: options.existing ?? null,
    error: null,
  });

  const from = vi.fn().mockImplementation((table: string) => {
    if (table !== 'subscription_events') throw new Error(`unexpected table ${table}`);
    return {
      insert,
      update,
      select: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnThis(),
        maybeSingle,
      }),
      eq: vi.fn().mockReturnThis(),
    };
  });

  return { from, update, insert } as unknown as SupabaseClient & {
    update: ReturnType<typeof vi.fn>;
  };
};

describe('stripeWebhook helpers', () => {
  it.each(['sub_invoice', { id: 'sub_invoice' }])('reads legacy and Basil invoice subscriptions %j', (subscription) => {
    expect(subscriptionIdFromInvoice({ subscription })).toBe('sub_invoice');
    expect(subscriptionIdFromInvoice({ parent: { subscription_details: { subscription } } })).toBe('sub_invoice');
  });

  it('leaves non-subscription invoices alone', () => {
    expect(subscriptionIdFromInvoice({ parent: { subscription_details: null } })).toBeNull();
  });

  it('subscriptionIdFromSchedule falls back to released_subscription', () => {
    expect(
      subscriptionIdFromSchedule({
        subscription: null,
        released_subscription: 'sub_released',
      }),
    ).toBe('sub_released');
    expect(
      subscriptionIdFromSchedule({
        subscription: 'sub_active',
        released_subscription: 'sub_released',
      }),
    ).toBe('sub_active');
  });

  it('claims stale received events with stale cutoff CAS', async () => {
    const staleProcessedAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const supabase = makeSupabaseMock({
      existing: { processing_status: 'received', processed_at: staleProcessedAt },
      claimSucceeds: true,
    });
    const nowMs = Date.now();

    const result = await claimStripeEventForProcessing(supabase, stripeEvent, nowMs);
    expect(result).toEqual({ action: 'process' });

    const update = (supabase as { update: ReturnType<typeof vi.fn> }).update;
    const ltCalls = update.mock.results.flatMap((r) => {
      const chain = r.value as { lt?: ReturnType<typeof vi.fn> };
      return chain.lt?.mock?.calls ?? [];
    });
    expect(ltCalls.some((args) => args[0] === 'processed_at')).toBe(true);
  });

  it('returns busy for fresh received events', async () => {
    const freshProcessedAt = new Date().toISOString();
    const supabase = makeSupabaseMock({
      existing: { processing_status: 'received', processed_at: freshProcessedAt },
    });

    const result = await claimStripeEventForProcessing(supabase, stripeEvent);
    expect(result).toEqual({ action: 'busy' });
  });

  it('updateRecordedStripeEvent omits user_id when missing from payload', async () => {
    const update = vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnThis(),
    });
    const supabase = {
      from: () => ({
        update,
      }),
    } as unknown as SupabaseClient;

    await updateRecordedStripeEvent(supabase, stripeEvent, 'failed', {});

    const payload = update.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(payload.user_id).toBeUndefined();
    expect(payload.processing_status).toBe('failed');
  });
});

describe('Stripe mirror concurrency', () => {
  const version = '2026-01-01T00:00:00.000Z';
  const setup = (after: string) => {
    const reads: string[] = [];
    const rpc = vi.fn().mockResolvedValue({
      data: { kind: 'conflict', reason: 'provider_updated_at_changed' }, error: null,
    });
    const from = (table: string) => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: async () => {
        const before = reads.length === 0;
        reads.push(table);
        if (table === 'subscriptions') {
          return { data: {
            user_id: 'u1', provider: 'stripe', provider_subscription_id: 'sub_1',
            provider_updated_at: before ? version : after, entitlement_state: 'active',
          }, error: null };
        }
        return { data: table === 'profiles' ? { id: 'u1' } : null, error: null };
      },
    });
    const retrieve = async () => {
      reads.push('stripe');
      return {
        id: 'sub_1', livemode: false, metadata: { user_id: 'u1' }, status: 'active',
        customer: 'cus_1', current_period_start: 1, current_period_end: 2,
        items: { data: [{ price: {
          id: 'price_1', lookup_key: 'jazzify_premium_monthly_usd',
          product: 'prod_1', currency: 'usd', recurring: { interval: 'month' },
        } }] },
      };
    };
    type Args = Parameters<typeof mirrorStripeSubscription>;
    const run = () => mirrorStripeSubscription({ from, rpc } as unknown as Args[0], 'sub_1', {
      stripe: { subscriptions: { retrieve } }, providerEventId: 'evt_1',
    } as unknown as Args[2]);
    return { run, rpc, reads };
  };

  it('rejects a version change during Stripe retrieval before writing', async () => {
    const { run, rpc, reads } = setup('2026-01-02T00:00:00.000Z');
    await expect(run()).rejects.toThrow('changed during retrieval');
    expect(reads.slice(0, 2)).toEqual(['subscriptions', 'stripe']);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('passes the version and event ID and propagates RPC conflicts for retry', async () => {
    const { run, rpc } = setup(version);
    await expect(run()).rejects.toThrow('Stripe mirror conflict: provider_updated_at_changed');
    expect(rpc).toHaveBeenCalledWith('apply_billing_subscription_mirror', {
      p_payload: expect.objectContaining({
        expected_provider: 'stripe', expected_provider_subscription_id: 'sub_1',
        expected_provider_updated_at: version, provider_event_id: 'evt_1',
      }),
    });
  });
});
