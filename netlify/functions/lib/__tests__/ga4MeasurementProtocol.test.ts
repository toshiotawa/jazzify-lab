import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendGa4Event } from '../ga4MeasurementProtocol';

describe('ga4MeasurementProtocol', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    delete process.env.GA4_MEASUREMENT_ID;
    delete process.env.GA4_MP_API_SECRET;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    delete process.env.GA4_MEASUREMENT_ID;
    delete process.env.GA4_MP_API_SECRET;
  });

  it('no-ops when measurement id or api secret is missing', async () => {
    const fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    await sendGa4Event('cid', 'purchase', { value: 1 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('includes session_id and engagement_time_msec for session stitching', async () => {
    process.env.GA4_MEASUREMENT_ID = 'G-TEST';
    process.env.GA4_MP_API_SECRET = 'secret';

    const fetchMock = vi.fn(
      async (_url: string | URL, _init?: RequestInit): Promise<Response> =>
        new Response('', { status: 204 }),
    );
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    await sendGa4Event(
      'client.123',
      'purchase',
      { currency: 'JPY', value: 3980, transaction_id: 'inv_1' },
      { sessionId: '1710000000', userId: 'user-1' },
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls[0] as [string, RequestInit | undefined];
    const body = JSON.parse(String(call[1]?.body)) as {
      client_id: string;
      user_id: string;
      events: Array<{ name: string; params: Record<string, unknown> }>;
    };
    expect(body.client_id).toBe('client.123');
    expect(body.user_id).toBe('user-1');
    expect(body.events[0]?.name).toBe('purchase');
    expect(body.events[0]?.params.session_id).toBe(1710000000);
    expect(body.events[0]?.params.engagement_time_msec).toBe(1);
    expect(body.events[0]?.params.transaction_id).toBe('inv_1');
  });
});
