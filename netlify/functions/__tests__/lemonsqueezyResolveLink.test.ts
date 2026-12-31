import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

import { handler } from '../lemonsqueezyResolveLink';

type QueryError = { message: string } | null;

interface MockSupabaseConfig {
  profile?: {
    data: {
      email: string;
      rank: string;
      country: string | null;
      preferred_locale: string;
      billing_currency: string | null;
    } | null;
    error: QueryError;
  };
  subscription?: {
    data: {
      provider: string;
      entitlement_state: string;
      status: string;
    } | null;
    error: QueryError;
  };
  coaching?: {
    data: {
      provider: string;
      entitlement_state: string;
      status: string;
    } | null;
    error: QueryError;
  };
}

const buildSupabaseMock = (config: MockSupabaseConfig = {}) => {
  const profileResult = config.profile ?? {
    data: {
      email: 'user@example.com',
      rank: 'free',
      country: 'US',
      preferred_locale: 'en',
      billing_currency: 'USD',
    },
    error: null,
  };
  const subscriptionResult = config.subscription ?? { data: null, error: null };
  const coachingResult = config.coaching ?? { data: null, error: null };

  return {
    auth: {
      getUser: vi.fn().mockResolvedValue({
        data: {
          user: {
            id: 'user-1',
            email: 'user@example.com',
            user_metadata: {},
          },
        },
        error: null,
      }),
    },
    from: vi.fn((table: string) => {
      const chain = {
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        in: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        update: vi.fn().mockReturnThis(),
        single: vi.fn().mockImplementation(async () => {
          if (table === 'profiles') return profileResult;
          return { data: null, error: null };
        }),
        maybeSingle: vi.fn().mockImplementation(async () => {
          if (table === 'subscriptions') return subscriptionResult;
          if (table === 'coaching_subscriptions') return coachingResult;
          return { data: null, error: null };
        }),
      };
      return chain;
    }),
  };
};

describe('lemonsqueezyResolveLink', () => {
  const originalEnv = { ...process.env };
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = {
      ...originalEnv,
      SUPABASE_URL: 'https://example.supabase.co',
      SUPABASE_SERVICE_ROLE_KEY: 'service-role-key',
      LEMONSQUEEZY_API_KEY: 'lemon-api-key',
      LEMONSQUEEZY_STORE_ID: '12345',
      LEMONSQUEEZY_STORE_ID_USD: '67890',
      LEMONSQUEEZY_VARIANT_ID_PREMIUM: '111',
      LEMONSQUEEZY_VARIANT_ID_PREMIUM_YEARLY: '222',
      LEMONSQUEEZY_VARIANT_ID_PREMIUM_USD: '333',
      LEMONSQUEEZY_VARIANT_ID_PREMIUM_YEARLY_USD: '444',
      SITE_URL: 'https://jazzify.jp',
    };

    createClientMock.mockReturnValue(buildSupabaseMock());

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          id: 'chk_1',
          type: 'checkouts',
          attributes: {
            url: 'https://checkout.lemonsqueezy.com/buy/chk_1',
          },
        },
      }),
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.unstubAllGlobals();
  });

  it('creates monthly-only checkout with trial disabled', async () => {
    const res = await handler(
      {
        httpMethod: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: null,
        isBase64Encoded: false,
      },
      {},
    );

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body ?? '{}')).toEqual({
      url: 'https://checkout.lemonsqueezy.com/buy/chk_1',
      via: 'checkout',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const sentPayload = JSON.parse(String(init.body)) as {
      data: {
        attributes: {
          checkout_options: { skip_trial: boolean };
          product_options: { enabled_variants: number[] };
        };
        relationships: {
          variant: { data: { id: string } };
        };
      };
    };

    expect(sentPayload.data.attributes.checkout_options.skip_trial).toBe(true);
    expect(sentPayload.data.attributes.product_options.enabled_variants).toEqual([333]);
    expect(sentPayload.data.relationships.variant.data.id).toBe('333');
  });

  it('blocks checkout with 409 when Apple subscription is in payment_issue_no_access / billing_retry even if profiles.rank is free', async () => {
    createClientMock.mockReturnValue(
      buildSupabaseMock({
        subscription: {
          data: {
            provider: 'apple',
            entitlement_state: 'payment_issue_no_access',
            status: 'billing_retry',
          },
          error: null,
        },
      }),
    );

    const res = await handler(
      {
        httpMethod: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: null,
        isBase64Encoded: false,
      },
      {},
    );

    expect(res.statusCode).toBe(409);
    expect(JSON.parse(res.body ?? '{}')).toEqual({
      error: 'Already subscribed. Manage your plan from the account page.',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails closed with 500 when subscriptions lookup errors', async () => {
    createClientMock.mockReturnValue(
      buildSupabaseMock({
        subscription: {
          data: null,
          error: { message: 'database unavailable' },
        },
      }),
    );

    const res = await handler(
      {
        httpMethod: 'POST',
        headers: { Authorization: 'Bearer valid-jwt' },
        body: null,
        isBase64Encoded: false,
      },
      {},
    );

    expect(res.statusCode).toBe(500);
    expect(JSON.parse(res.body ?? '{}')).toEqual({
      error: 'Failed to verify existing subscription',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['JP', 'JPY', 'japan_library_only_unavailable'],
    [null, null, 'sales_region_unconfirmed'],
    ['US', 'JPY', 'sales_region_unconfirmed'],
  ])('blocks library checkout for country=%s currency=%s', async (country, currency, code) => {
    createClientMock.mockReturnValue(
      buildSupabaseMock({
        profile: {
          data: { email: 'user@example.com', rank: 'free', country, preferred_locale: 'en', billing_currency: currency },
          error: null,
        },
      }),
    );

    const res = await handler(
      { httpMethod: 'POST', headers: { Authorization: 'Bearer valid-jwt' }, body: null, isBase64Encoded: false },
      {},
    );

    expect(res.statusCode).toBe(403);
    expect(JSON.parse(res.body ?? '{}')).toMatchObject({ error_code: code });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('charges USD to an overseas user who reads Japanese', async () => {
    createClientMock.mockReturnValue(
      buildSupabaseMock({
        profile: {
          data: { email: 'user@example.com', rank: 'free', country: 'US', preferred_locale: 'ja', billing_currency: null },
          error: null,
        },
      }),
    );

    const res = await handler(
      { httpMethod: 'POST', headers: { Authorization: 'Bearer valid-jwt' }, body: null, isBase64Encoded: false },
      {},
    );

    expect(res.statusCode).toBe(200);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(init.body)).toContain('"enabled_variants":[333]');
  });
});
