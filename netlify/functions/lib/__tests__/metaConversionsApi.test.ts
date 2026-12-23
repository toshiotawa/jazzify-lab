import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getMetaCapiConfig,
  hashMetaEmail,
  isMetaCapiConfigured,
  sendMetaCapiEvent,
  sendMetaStartTrialCapi,
  sendMetaSubscribeCapi,
} from '../metaConversionsApi';

describe('metaConversionsApi', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.unstubAllEnvs();
    delete process.env.META_PIXEL_ID;
    delete process.env.META_CAPI_ACCESS_TOKEN;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    delete process.env.META_PIXEL_ID;
    delete process.env.META_CAPI_ACCESS_TOKEN;
  });

  it('stays inactive until pixel id and access token are configured', () => {
    expect(isMetaCapiConfigured()).toBe(false);
    expect(getMetaCapiConfig()).toBeNull();

    process.env.META_PIXEL_ID = '999';
    expect(isMetaCapiConfigured()).toBe(false);

    process.env.META_CAPI_ACCESS_TOKEN = 'token';
    expect(isMetaCapiConfigured()).toBe(true);
    expect(getMetaCapiConfig()).toEqual({ pixelId: '999', accessToken: 'token' });
  });

  it('hashes email with sha256 of normalized lowercase', () => {
    expect(hashMetaEmail('  User@Example.COM ')).toBe(
      'b4c9a289323b21a01c3e940f150eb9b8c542587f1abfd8f0e1cc1ffc5e475514',
    );
    expect(hashMetaEmail(null)).toBeNull();
  });

  it('does not call Graph API when unconfigured', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const sent = await sendMetaStartTrialCapi({ userId: 'u1', email: 'a@b.com' });
    expect(sent).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('posts StartTrial and Subscribe with stable event_id for deduplication', async () => {
    process.env.META_PIXEL_ID = 'pixel-1';
    process.env.META_CAPI_ACCESS_TOKEN = 'secret-token';

    const fetchMock = vi.fn(
      async (_url: string | URL, init?: RequestInit): Promise<Response> =>
        new Response('{}', { status: 200 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await sendMetaStartTrialCapi({
      userId: 'user-42',
      email: 'ads@jazzify.jp',
      fbp: 'fb.1.1.1',
      currency: 'jpy',
      value: 0,
    });
    await sendMetaSubscribeCapi({
      userId: 'user-42',
      email: 'ads@jazzify.jp',
      currency: 'JPY',
      value: 3980,
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);

    const firstCall = fetchMock.mock.calls[0] as [string, RequestInit | undefined];
    const firstBody = JSON.parse(String(firstCall[1]?.body)) as {
      data: Array<{ event_name: string; event_id: string; user_data: { em: string; fbp: string } }>;
    };
    expect(firstBody.data[0]?.event_name).toBe('StartTrial');
    expect(firstBody.data[0]?.event_id).toBe('start_trial_user-42');
    expect(firstBody.data[0]?.user_data.fbp).toBe('fb.1.1.1');
    expect(firstBody.data[0]?.user_data.em).toHaveLength(64);

    const secondCall = fetchMock.mock.calls[1] as [string, RequestInit | undefined];
    const secondBody = JSON.parse(String(secondCall[1]?.body)) as {
      data: Array<{ event_name: string; event_id: string }>;
    };
    expect(secondBody.data[0]?.event_name).toBe('Subscribe');
    expect(secondBody.data[0]?.event_id).toBe('subscribe_user-42');

    expect(String(firstCall[0])).toContain('graph.facebook.com/v21.0/pixel-1/events');
    expect(String(firstCall[0])).toContain('access_token=secret-token');
  });

  it('returns false when Graph API request throws', async () => {
    process.env.META_PIXEL_ID = 'pixel-1';
    process.env.META_CAPI_ACCESS_TOKEN = 'secret-token';
    globalThis.fetch = vi.fn(async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;

    const ok = await sendMetaCapiEvent({
      eventName: 'StartTrial',
      eventId: 'start_trial_x',
      userData: { email: 'a@b.com' },
    });
    expect(ok).toBe(false);
  });
});
