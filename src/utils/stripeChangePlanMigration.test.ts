import { beforeEach, describe, expect, it, vi } from 'vitest';
import { handler } from '../../netlify/functions/stripeChangePlan';

const mocks = vi.hoisted(() => ({
  mapping: vi.fn(),
  subscription: vi.fn(),
  preview: vi.fn(),
  update: vi.fn(),
}));

vi.mock('../../netlify/functions/lib/stripeBilling', async importOriginal => ({
  ...await importOriginal<typeof import('../../netlify/functions/lib/stripeBilling')>(),
  authenticateRequest: async () => ({
    userId: 'user',
    supabase: {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: mocks.mapping }) }),
        insert: vi.fn(),
      }),
    },
  }),
  getUserStripeSubscription: async () => ({
    provider_subscription_id: 'sub',
    entitlement_state: 'active',
    plan_code: 'core_monthly',
    billing_currency: 'USD',
  }),
  getStripeClient: () => ({
    invoices: { retrieveUpcoming: mocks.preview },
    subscriptions: { update: mocks.update },
  }),
  retrieveExpandedStripeSubscription: mocks.subscription,
  resolveExpectedStripeLivemode: () => true,
  userHasCurrentCoaching: async () => false,
  assertUsdPriceEligibleForManagedPayments: vi.fn(),
  resolveStripePriceByLookupKey: async () => ({ id: 'price_coaching', unit_amount: 5000 }),
  mirrorStripeSubscription: async () => ({ kind: 'applied' }),
}));

const request = (action: 'preview' | 'confirm') => handler({
  rawUrl: '', rawQuery: '', path: '/', httpMethod: 'POST',
  headers: {}, multiValueHeaders: {}, queryStringParameters: null,
  multiValueQueryStringParameters: null, isBase64Encoded: false,
  body: JSON.stringify({ action, target: 'coaching_monthly',
    ...(action === 'confirm' ? { proration_date: Math.floor(Date.now() / 1000) } : {}),
  }),
}, {
  callbackWaitsForEmptyEventLoop: false, functionName: '', functionVersion: '',
  invokedFunctionArn: '', memoryLimitInMB: '', awsRequestId: '', logGroupName: '',
  logStreamName: '', getRemainingTimeInMillis: () => 1000,
  done: vi.fn(), fail: vi.fn(), succeed: vi.fn(),
});

const mapping = {
  verification_status: 'cutover_completed',
  stripe_subscription_id: 'sub', stripe_customer_id: 'cus', user_id: 'user',
  livemode: true, verified_product_ids: ['prod'],
};

const subscription = (price = {}) => ({
  id: 'sub', customer: { id: 'cus' }, status: 'active', livemode: true,
  current_period_end: 1900000000,
  items: { data: [{ id: 'si', price: {
    id: 'old', lookup_key: null, currency: 'usd', product: 'prod',
    recurring: { interval: 'month' }, ...price,
  } }] },
});

describe('Stripe plan changes for migrated Premium subscriptions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mapping.mockResolvedValue({ data: mapping });
    mocks.subscription.mockResolvedValue(subscription());
    mocks.preview.mockResolvedValue({ amount_due: 2000 });
    mocks.update.mockResolvedValue({ id: 'sub', livemode: true });
  });

  it('previews and confirms the verified item, checking the mapping again on confirm', async () => {
    expect((await request('preview'))?.statusCode).toBe(200);
    expect(mocks.preview).toHaveBeenCalledOnce();
    expect(mocks.update).not.toHaveBeenCalled();
    expect((await request('confirm'))?.statusCode).toBe(200);
    expect(mocks.mapping).toHaveBeenCalledTimes(2);
    expect(mocks.update.mock.calls[0]?.[1]?.items).toEqual([{ id: 'si', price: 'price_coaching' }]);
  });

  it.each([
    null, { ...mapping, verification_status: 'verified' }, { ...mapping, user_id: 'other' },
    { ...mapping, stripe_customer_id: 'other' }, { ...mapping, stripe_subscription_id: 'other' },
    { ...mapping, verified_product_ids: [] }, { ...mapping, verified_product_ids: ['other'] },
    { ...mapping, livemode: false },
  ])('blocks unverified mappings %j', async data => {
    mocks.mapping.mockResolvedValue({ data });
    expect((await request('preview'))?.statusCode).toBe(409);
    expect((await request('confirm'))?.statusCode).toBe(409);
    expect(mocks.preview).not.toHaveBeenCalled();
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it.each([{ currency: 'jpy' }, { recurring: { interval: 'year' } }])('blocks price mismatch %j', async price => {
    mocks.subscription.mockResolvedValue(subscription(price));
    expect((await request('confirm'))?.statusCode).toBe(409);
    expect(mocks.update).not.toHaveBeenCalled();
  });

  it('skips the mapping read for a standard lookup key', async () => {
    mocks.subscription.mockResolvedValue(subscription({ lookup_key: 'jazzify_premium_monthly_usd' }));
    expect((await request('preview'))?.statusCode).toBe(200);
    expect(mocks.mapping).not.toHaveBeenCalled();
  });
});
