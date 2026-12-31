import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../../netlify/functions/stripeChangePlan';

const { retrieveUpcoming, update, current, subscriptionCurrency } = vi.hoisted(() => ({
  subscriptionCurrency: { value: 'JPY' },
  retrieveUpcoming: vi.fn(),
  update: vi.fn(),
  current: {
    id: 'sub_1',
    customer: 'cus_1',
    metadata: { user_id: 'user-1' },
    status: 'active',
    current_period_start: 1,
    current_period_end: 2000000000,
    cancel_at_period_end: false,
    livemode: false,
    items: { data: [{
      id: 'si_1',
      price: {
        id: 'price_1',
        lookup_key: 'jazzify_premium_monthly_usd',
        currency: 'usd',
        recurring: { interval: 'month' },
        product: 'prod_1',
      },
    }] },
  },
}));

vi.mock('../../netlify/functions/lib/stripeBilling', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../netlify/functions/lib/stripeBilling')>(),
  authenticateRequest: async (userId: string) => ({ userId, supabase: {} }),
  getUserStripeSubscription: async () => ({
    provider_subscription_id: current.id,
    entitlement_state: 'active',
    plan_code: 'core_monthly',
    billing_currency: subscriptionCurrency.value,
  }),
  getStripeClient: () => ({ invoices: { retrieveUpcoming }, subscriptions: { update } }),
  retrieveExpandedStripeSubscription: async () => current,
  userHasCurrentCoaching: async () => false,
  resolveStripePriceByLookupKey: async () => ({ id: 'price_2', unit_amount: 4000 }),
  mirrorStripeSubscription: async () => ({ kind: 'ignored' }),
}));

const changePlan = (action: string, date?: number, user = 'user-1') => handler({
  httpMethod: 'POST',
  headers: { authorization: user },
  body: JSON.stringify({ action, target: 'coaching_monthly', proration_date: date, idempotency_key: 'same-key' }),
} as Parameters<typeof handler>[0], {} as Parameters<typeof handler>[1]);

describe('Stripe upcoming invoices', () => {
  beforeEach(() => {
    retrieveUpcoming.mockReset();
    update.mockReset().mockResolvedValue(current);
  });

  it.each(['preview', 'confirm'])('refuses to %s a Lesson upgrade for USD subscriptions', async action => {
    subscriptionCurrency.value = 'USD';
    try {
      const response = await changePlan(action, Math.floor(Date.now() / 1000));
      expect(response?.statusCode).toBe(403);
      expect(JSON.parse(response?.body ?? '{}').error_code).toBe('overseas_lesson_unavailable');
      expect(retrieveUpcoming).not.toHaveBeenCalled();
      expect(update).not.toHaveBeenCalled();
    } finally {
      subscriptionCurrency.value = 'JPY';
    }
  });

  it('uses the same item, behavior and timestamp for preview and confirmation', async () => {
    retrieveUpcoming.mockResolvedValue({ amount_due: 0, currency: 'usd' });
    const response = await changePlan('preview');
    expect(response?.statusCode).toBe(200);
    const body = JSON.parse(response?.body ?? '{}');
    expect(body.amount_due_minor).toBe(0);
    expect(body.proration_date).toEqual(expect.any(Number));
    const items = [{ id: 'si_1', price: 'price_2' }];
    expect(retrieveUpcoming).toHaveBeenCalledWith({
      customer: current.customer,
      subscription: current.id,
      subscription_items: items,
      subscription_proration_behavior: 'always_invoice',
      subscription_proration_date: body.proration_date,
    });
    expect(update).not.toHaveBeenCalled();
    await changePlan('confirm', body.proration_date);
    expect(update.mock.calls[0]?.[1]).toMatchObject({
      items, proration_behavior: 'always_invoice', proration_date: body.proration_date,
    });
  });

  it.each([undefined, 1, -600, -601])('rejects invalid preview time offset %s', async offset => {
    const now = 1800000000;
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now * 1000);
    try {
      const response = await changePlan('confirm', offset === undefined ? undefined : now + offset);
      expect(response?.statusCode).toBe(409);
      expect(JSON.parse(response?.body ?? '{}').error_code).toBe('preview_expired');
      expect(update).not.toHaveBeenCalled();
    } finally {
      clock.mockRestore();
    }
  });

  it('scopes idempotency to the authenticated user, subscription and preview time', async () => {
    const date = Math.floor(Date.now() / 1000);
    const confirmKey = async (user = 'user-1', timestamp = date) => {
      await changePlan('confirm', timestamp, user);
      return update.mock.lastCall?.[2].idempotencyKey;
    };
    const key = await confirmKey();
    expect(key).toMatch(/^upgrade_coaching:[a-f0-9]{64}$/);
    expect(await confirmKey()).toBe(key);
    expect(await confirmKey('user-2')).not.toBe(key);
    expect(await confirmKey('user-1', date - 1)).not.toBe(key);
    const id = current.id;
    try {
      current.id = 'sub_2';
      expect(await confirmKey()).not.toBe(key);
    } finally {
      current.id = id;
    }
  });

  it('rejects an upgrade estimate missing the amount', async () => {
    retrieveUpcoming.mockResolvedValue({ currency: 'usd' });
    expect((await changePlan('preview'))?.statusCode).toBe(502);
    expect(update).not.toHaveBeenCalled();
  });

  it.each([0, null])('mirrors the next amount as %s', async (amount) => {
    const { mirrorStripeSubscription } = await vi.importActual<
      typeof import('../../netlify/functions/lib/stripeBilling')
    >('../../netlify/functions/lib/stripeBilling');
    if (amount === null) retrieveUpcoming.mockRejectedValue(new Error('No upcoming invoice'));
    else retrieveUpcoming.mockResolvedValue({ amount_due: amount, currency: 'usd' });
    const rpc = vi.fn().mockResolvedValue({ data: { kind: 'applied' }, error: null });
    const from = (table: string) => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: async () => ({
        data: table === 'profiles' ? { id: 'user-1' } : null, error: null,
      }),
    });
    type MirrorArgs = Parameters<typeof mirrorStripeSubscription>;
    await mirrorStripeSubscription(
      { from, rpc } as unknown as MirrorArgs[0],
      current as MirrorArgs[1],
      { stripe: { invoices: { retrieveUpcoming } } } as unknown as MirrorArgs[2],
    );
    expect(retrieveUpcoming).toHaveBeenCalledWith({
      customer: current.customer, subscription: current.id,
    });
    expect(rpc.mock.calls[0]?.[1].p_payload.subscription_upsert).toMatchObject({
      next_invoice_amount_minor: amount,
      next_invoice_currency: amount === null ? null : 'USD',
    });
  });
});
