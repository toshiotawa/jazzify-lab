import type { HandlerContext, HandlerEvent } from '@netlify/functions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type QueryResult<T> = { data: T | null; error: { message: string } | null };

interface MockProfileRow {
  stripe_customer_id: string | null;
  email: string | null;
  country: string | null;
  rank: string | null;
  lemon_trial_used: boolean;
  stripe_trial_start: string | null;
  billing_currency: string | null;
  preferred_locale: string | null;
  lemon_subscription_status?: string | null;
}

interface MockSubscriptionRow {
  provider: string;
  entitlement_state: string;
  status: string;
  trial_used: boolean;
  pending_cancel_status: string | null;
}

const mockState = vi.hoisted(() => ({
  profileResult: {
    data: {
      stripe_customer_id: 'cus_test_1',
      email: 'user@example.com',
      country: 'JP',
      rank: 'free',
      lemon_trial_used: false,
      stripe_trial_start: null,
      billing_currency: 'JPY',
      preferred_locale: 'ja',
      lemon_subscription_status: null,
    } as MockProfileRow | null,
    error: null as { message: string } | null,
  } as QueryResult<MockProfileRow>,
  subscriptionResult: {
    data: null as MockSubscriptionRow | null,
    error: null as { message: string } | null,
  } as QueryResult<MockSubscriptionRow>,
  coachingResult: {
    data: null as { id: string } | null,
    error: null as { message: string } | null,
  } as QueryResult<{ id: string }>,
  customersCreate: vi.fn(),
  sessionsCreate: vi.fn(),
  sessionsRetrieve: vi.fn(),
  pricesList: vi.fn(),
  pricesRetrieve: vi.fn(),
}));

const createMockSupabase = () => ({
  from: (table: string) => {
    const chain = {
      select: () => chain,
      eq: () => chain,
      in: () => chain,
      limit: () => chain,
      gt: () => chain,
      order: () => chain,
      update: () => chain,
      insert: () => chain,
      single: async () => {
        if (table === 'profiles') return mockState.profileResult;
        return { data: null, error: null };
      },
      maybeSingle: async () => {
        if (table === 'subscriptions') return mockState.subscriptionResult;
        if (table === 'coaching_subscriptions') return mockState.coachingResult;
        if (table === 'profiles') return mockState.profileResult;
        return { data: null, error: null };
      },
    };
    return chain;
  },
});

vi.mock('../lib/stripeBilling', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../lib/stripeBilling')>();
  return {
    ...actual,
    authenticateRequest: vi.fn(async () => ({
      supabase: createMockSupabase(),
      userId: 'user-1',
    })),
    getStripeClient: vi.fn(() => ({
      customers: { create: mockState.customersCreate },
      checkout: {
        sessions: {
          create: mockState.sessionsCreate,
          retrieve: mockState.sessionsRetrieve,
        },
      },
      prices: { list: mockState.pricesList, retrieve: mockState.pricesRetrieve },
    })),
  };
});

import { handler } from '../createCheckoutSession';

const makeEvent = (body: Record<string, unknown>): HandlerEvent => ({
  httpMethod: 'POST',
  headers: {
    authorization: 'Bearer valid-jwt',
    host: 'jazzify.jp',
  },
  body: JSON.stringify(body),
  isBase64Encoded: false,
  rawUrl: 'https://jazzify.jp/.netlify/functions/createCheckoutSession',
  rawQuery: '',
  path: '/.netlify/functions/createCheckoutSession',
  multiValueHeaders: {},
  queryStringParameters: null,
  multiValueQueryStringParameters: null,
});

const emptyContext = {} as HandlerContext;

describe('createCheckoutSession double-billing guards', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SITE_URL = 'https://jazzify.jp';
    process.env.STRIPE_ENABLE_PREMIUM_CHECKOUT = 'true';
    mockState.profileResult = {
      data: {
        stripe_customer_id: 'cus_test_1',
        email: 'user@example.com',
        country: 'JP',
        rank: 'free',
        lemon_trial_used: false,
        stripe_trial_start: null,
        billing_currency: 'JPY',
        preferred_locale: 'ja',
        lemon_subscription_status: null,
      },
      error: null,
    };
    mockState.subscriptionResult = { data: null, error: null };
    mockState.coachingResult = { data: null, error: null };
  });

  it.each([
    { product: 'premium', plan: 'monthly' },
    { product: 'bundle', plan: 'monthly' },
  ])(
    'blocks $product checkout with 409 when Apple subscription is in billing_retry / payment_issue_no_access even if profiles.rank is free',
    async (body) => {
      mockState.subscriptionResult = {
        data: {
          provider: 'apple',
          entitlement_state: 'payment_issue_no_access',
          status: 'billing_retry',
          trial_used: true,
          pending_cancel_status: null,
        },
        error: null,
      };

      const res = await handler(makeEvent(body), emptyContext);
      expect(res?.statusCode).toBe(409);
      const parsed = JSON.parse(res?.body ?? '{}') as { error?: string };
      expect(parsed.error).toContain('App Store');
      expect(mockState.customersCreate).not.toHaveBeenCalled();
      expect(mockState.sessionsCreate).not.toHaveBeenCalled();
      expect(mockState.pricesList).not.toHaveBeenCalled();
    },
  );

  it.each([
    { product: 'premium', plan: 'monthly' },
    { product: 'bundle', plan: 'monthly' },
  ])('fails closed with 500 when subscriptions lookup errors for $product', async (body) => {
    mockState.subscriptionResult = {
      data: null,
      error: { message: 'database unavailable' },
    };

    const res = await handler(makeEvent(body), emptyContext);
    expect(res?.statusCode).toBe(500);
    const parsed = JSON.parse(res?.body ?? '{}') as { error?: string };
    expect(parsed.error).toBe('Failed to verify existing subscription');
    expect(mockState.customersCreate).not.toHaveBeenCalled();
    expect(mockState.sessionsCreate).not.toHaveBeenCalled();
  });

  it('rejects legacy separate coaching add-on checkout with 400', async () => {
    mockState.profileResult = {
      data: {
        stripe_customer_id: 'cus_test_1',
        email: 'user@example.com',
        country: 'JP',
        rank: 'premium',
        lemon_trial_used: true,
        stripe_trial_start: null,
        billing_currency: 'JPY',
        preferred_locale: 'ja',
        lemon_subscription_status: null,
      },
      error: null,
    };
    mockState.subscriptionResult = {
      data: {
        provider: 'apple',
        entitlement_state: 'active',
        status: 'active',
        trial_used: true,
        pending_cancel_status: null,
      },
      error: null,
    };

    const res = await handler(makeEvent({ product: 'coaching', plan: 'monthly' }), emptyContext);
    expect(res?.statusCode).toBe(400);
    const parsed = JSON.parse(res?.body ?? '{}') as { error?: string };
    expect(parsed.error).toContain('Separate coaching add-on checkout is no longer available');
    expect(mockState.customersCreate).not.toHaveBeenCalled();
    expect(mockState.sessionsCreate).not.toHaveBeenCalled();
  });

  it('blocks Japan library-only checkout with 403', async () => {
    const res = await handler(makeEvent({ product: 'premium', plan: 'monthly' }), emptyContext);
    expect(res?.statusCode).toBe(403);
    const parsed = JSON.parse(res?.body ?? '{}') as { error_code?: string };
    expect(parsed.error_code).toBe('japan_library_only_unavailable');
    expect(mockState.customersCreate).not.toHaveBeenCalled();
    expect(mockState.sessionsCreate).not.toHaveBeenCalled();
  });

  it.each([
    ['coaching_plan', 'US', 'USD', 'en', 'overseas_lesson_unavailable'],
    ['bundle', 'US', 'USD', 'ja', 'overseas_lesson_unavailable'],
    ['coaching_plan', 'JP', null, 'en', 'region_mismatch_use_japan'],
    ['premium', 'JP', null, 'en', 'japan_library_only_unavailable'],
    ['coaching_plan', null, null, 'en', 'sales_region_unconfirmed'],
    ['premium', null, null, 'en', 'sales_region_unconfirmed'],
  ])(
    'refuses %s for country %s, currency %s, locale %s with %s',
    async (product, country, currency, locale, code) => {
      vi.stubEnv('STRIPE_ENABLE_GLOBAL_PREMIUM_CHECKOUT', 'true');
      if (mockState.profileResult.data) {
        Object.assign(mockState.profileResult.data, {
          country, billing_currency: currency, preferred_locale: locale,
        });
      }
      const res = await handler(makeEvent({ product, plan: 'monthly' }), emptyContext);
      vi.unstubAllEnvs();
      expect(res?.statusCode).toBe(403);
      expect(JSON.parse(res?.body ?? '{}')).toMatchObject({ error_code: code });
      expect(mockState.customersCreate).not.toHaveBeenCalled();
      expect(mockState.sessionsCreate).not.toHaveBeenCalled();
    },
  );

  it("blocks 'coaching_plan' checkout with 409 when Apple subscription is in billing_retry / payment_issue_no_access", async () => {
    mockState.subscriptionResult = {
      data: {
        provider: 'apple',
        entitlement_state: 'payment_issue_no_access',
        status: 'billing_retry',
        trial_used: true,
        pending_cancel_status: null,
      },
      error: null,
    };

    const res = await handler(makeEvent({ product: 'coaching_plan', plan: 'monthly' }), emptyContext);
    expect(res?.statusCode).toBe(409);
    expect(mockState.customersCreate).not.toHaveBeenCalled();
    expect(mockState.sessionsCreate).not.toHaveBeenCalled();
  });
});
