import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { createClientMock } = vi.hoisted(() => ({
  createClientMock: vi.fn(),
}));

vi.mock('@supabase/supabase-js', () => ({
  createClient: createClientMock,
}));

import { handler } from '../lemonsqueezyResolveLink';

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

    createClientMock.mockReturnValue({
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
      from: vi.fn().mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({
          data: {
            email: 'user@example.com',
            rank: 'free',
            country: 'US',
            preferred_locale: 'en',
            billing_currency: 'USD',
          },
          error: null,
        }),
        update: vi.fn().mockReturnThis(),
      }),
    });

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
});
