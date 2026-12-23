export type Ga4EventParams = Record<string, string | number | boolean | undefined>;

export interface SendGa4EventOptions {
  /** GA4 session_id (numeric string from gtag). Ties MP events to the originating web session. */
  sessionId?: string | null;
  /** Required by GA4 for session attribution when session_id is set. Defaults to 1. */
  engagementTimeMsec?: number;
  userId?: string | null;
}

const getGa4Config = (): { measurementId: string; apiSecret: string } | null => {
  const measurementId = process.env.GA4_MEASUREMENT_ID;
  const apiSecret = process.env.GA4_MP_API_SECRET;
  if (!measurementId || !apiSecret) {
    return null;
  }
  return { measurementId, apiSecret };
};

export const sendGa4Event = async (
  clientId: string,
  name: string,
  params?: Ga4EventParams,
  options?: SendGa4EventOptions,
): Promise<void> => {
  const config = getGa4Config();
  if (!config || !clientId) {
    return;
  }

  const url = new URL('https://www.google-analytics.com/mp/collect');
  url.searchParams.set('measurement_id', config.measurementId);
  url.searchParams.set('api_secret', config.apiSecret);

  const eventParams: Ga4EventParams = { ...(params ?? {}) };
  const sessionId = options?.sessionId?.trim();
  if (sessionId) {
    // GA4 MP expects session_id as a number-like value for session stitching.
    const asNumber = Number(sessionId);
    eventParams.session_id = Number.isFinite(asNumber) ? asNumber : sessionId;
    eventParams.engagement_time_msec = options?.engagementTimeMsec ?? 1;
  }

  const body: {
    client_id: string;
    user_id?: string;
    events: Array<{ name: string; params: Ga4EventParams }>;
  } = {
    client_id: clientId,
    events: [
      {
        name,
        params: eventParams,
      },
    ],
  };

  const userId = options?.userId?.trim();
  if (userId) {
    body.user_id = userId;
  }

  try {
    await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    /* analytics must not block webhook processing */
  }
};
