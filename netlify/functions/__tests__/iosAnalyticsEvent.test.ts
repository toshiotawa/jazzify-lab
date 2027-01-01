import type { HandlerContext, HandlerEvent } from '@netlify/functions';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { sendGa4EventMock } = vi.hoisted(() => ({
  sendGa4EventMock: vi.fn(),
}));

vi.mock('../lib/ga4MeasurementProtocol', () => ({
  sendGa4Event: sendGa4EventMock,
}));

import { handler } from '../iosAnalyticsEvent';

const makeEvent = (body: unknown, method = 'POST'): HandlerEvent => ({
  rawUrl: 'https://jazzify.jp/.netlify/functions/iosAnalyticsEvent',
  rawQuery: '',
  path: '/.netlify/functions/iosAnalyticsEvent',
  httpMethod: method,
  headers: { 'content-type': 'application/json' },
  multiValueHeaders: {},
  queryStringParameters: null,
  multiValueQueryStringParameters: null,
  body: body === null ? null : JSON.stringify(body),
  isBase64Encoded: false,
});

const dummyContext = {} as HandlerContext;

describe('iosAnalyticsEvent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendGa4EventMock.mockResolvedValue(undefined);
  });

  it('forwards apple_ads_attribution event and sanitized params to GA4', async () => {
    const res = await handler(
      makeEvent({
        client_id: '550e8400-e29b-41d4-a716-446655440000',
        event_name: 'apple_ads_attribution',
        params: {
          attribution: true,
          campaign_id: 987654321,
          ad_group_id: 11223344,
          keyword_id: 55667788,
          ad_id: 99001122,
          conversion_type: 'Download',
          claim_type: 'Click',
          country: 'JP',
          platform: 'ios',
          ignored_nested: { foo: 'bar' },
        },
      }),
      dummyContext,
    );

    expect(res?.statusCode).toBe(200);
    expect(sendGa4EventMock).toHaveBeenCalledTimes(1);
    expect(sendGa4EventMock).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440000',
      'apple_ads_attribution',
      {
        attribution: true,
        campaign_id: 987654321,
        ad_group_id: 11223344,
        keyword_id: 55667788,
        ad_id: 99001122,
        conversion_type: 'Download',
        claim_type: 'Click',
        country: 'JP',
        platform: 'ios',
      },
    );
  });

  it('forwards organic apple_ads_attribution (attribution: false)', async () => {
    const res = await handler(
      makeEvent({
        client_id: '550e8400-e29b-41d4-a716-446655440000',
        event_name: 'apple_ads_attribution',
        params: {
          attribution: false,
          platform: 'ios',
        },
      }),
      dummyContext,
    );

    expect(res?.statusCode).toBe(200);
    expect(sendGa4EventMock).toHaveBeenCalledWith(
      '550e8400-e29b-41d4-a716-446655440000',
      'apple_ads_attribution',
      {
        attribution: false,
        platform: 'ios',
      },
    );
  });

  it('rejects unlisted event_name with 400 and does not call GA4', async () => {
    const res = await handler(
      makeEvent({
        client_id: '550e8400-e29b-41d4-a716-446655440000',
        event_name: 'unknown_custom_event',
      }),
      dummyContext,
    );

    expect(res?.statusCode).toBe(400);
    expect(sendGa4EventMock).not.toHaveBeenCalled();
  });

  it('rejects invalid client_id with 400', async () => {
    const res = await handler(
      makeEvent({
        client_id: 'short',
        event_name: 'apple_ads_attribution',
      }),
      dummyContext,
    );

    expect(res?.statusCode).toBe(400);
    expect(sendGa4EventMock).not.toHaveBeenCalled();
  });
});
