import { createHash } from 'node:crypto';
import {
  metaStartTrialEventId,
  metaSubscribeEventId,
} from './metaEventIds';

export type MetaCapiEventName = 'StartTrial' | 'Subscribe' | 'CompleteRegistration';

export interface MetaCapiUserData {
  email?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  clientIpAddress?: string | null;
  clientUserAgent?: string | null;
  externalId?: string | null;
}

export interface MetaCapiCustomData {
  currency?: string;
  value?: number;
  contentName?: string;
  status?: boolean | string;
}

export interface MetaCapiEventInput {
  eventName: MetaCapiEventName;
  eventId: string;
  eventTime?: number;
  eventSourceUrl?: string | null;
  actionSource?: 'website' | 'app' | 'system_generated' | 'other';
  userData: MetaCapiUserData;
  customData?: MetaCapiCustomData;
}

export interface MetaCapiConfig {
  pixelId: string;
  accessToken: string;
}

const normalizeEmail = (email: string): string => email.trim().toLowerCase();

export const hashMetaEmail = (email: string | null | undefined): string | null => {
  if (!email || email.trim().length === 0) {
    return null;
  }
  return createHash('sha256').update(normalizeEmail(email)).digest('hex');
};

export const getMetaCapiConfig = (): MetaCapiConfig | null => {
  const pixelId = process.env.META_PIXEL_ID?.trim();
  const accessToken = process.env.META_CAPI_ACCESS_TOKEN?.trim();
  if (!pixelId || !accessToken) {
    return null;
  }
  return { pixelId, accessToken };
};

export const isMetaCapiConfigured = (): boolean => getMetaCapiConfig() !== null;

const buildUserDataPayload = (userData: MetaCapiUserData): Record<string, string> => {
  const payload: Record<string, string> = {};
  const hashedEmail = hashMetaEmail(userData.email);
  if (hashedEmail) {
    payload.em = hashedEmail;
  }
  if (userData.fbp) {
    payload.fbp = userData.fbp;
  }
  if (userData.fbc) {
    payload.fbc = userData.fbc;
  }
  if (userData.clientIpAddress) {
    payload.client_ip_address = userData.clientIpAddress;
  }
  if (userData.clientUserAgent) {
    payload.client_user_agent = userData.clientUserAgent;
  }
  if (userData.externalId) {
    payload.external_id = createHash('sha256').update(userData.externalId).digest('hex');
  }
  return payload;
};

const buildCustomDataPayload = (
  customData: MetaCapiCustomData | undefined,
): Record<string, string | number | boolean> | undefined => {
  if (!customData) {
    return undefined;
  }
  const payload: Record<string, string | number | boolean> = {};
  if (typeof customData.currency === 'string' && customData.currency.length > 0) {
    payload.currency = customData.currency.toUpperCase();
  }
  if (typeof customData.value === 'number' && Number.isFinite(customData.value)) {
    payload.value = customData.value;
  }
  if (typeof customData.contentName === 'string') {
    payload.content_name = customData.contentName;
  }
  if (typeof customData.status === 'boolean' || typeof customData.status === 'string') {
    payload.status = customData.status;
  }
  return Object.keys(payload).length > 0 ? payload : undefined;
};

/**
 * Sends a Meta Conversions API event.
 * No-op when `META_PIXEL_ID` or `META_CAPI_ACCESS_TOKEN` is unset.
 */
export const sendMetaCapiEvent = async (input: MetaCapiEventInput): Promise<boolean> => {
  const config = getMetaCapiConfig();
  if (!config) {
    return false;
  }

  const body = {
    data: [
      {
        event_name: input.eventName,
        event_time: input.eventTime ?? Math.floor(Date.now() / 1000),
        event_id: input.eventId,
        action_source: input.actionSource ?? 'website',
        event_source_url: input.eventSourceUrl ?? undefined,
        user_data: buildUserDataPayload(input.userData),
        custom_data: buildCustomDataPayload(input.customData),
      },
    ],
  };

  const url = new URL(`https://graph.facebook.com/v21.0/${config.pixelId}/events`);
  url.searchParams.set('access_token', config.accessToken);

  try {
    const response = await fetch(url.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return response.ok;
  } catch {
    /* analytics must not block webhook processing */
    return false;
  }
};

export const sendMetaStartTrialCapi = async (params: {
  userId: string;
  email?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  currency?: string;
  value?: number;
  eventSourceUrl?: string | null;
}): Promise<boolean> =>
  sendMetaCapiEvent({
    eventName: 'StartTrial',
    eventId: metaStartTrialEventId(params.userId),
    eventSourceUrl: params.eventSourceUrl,
    userData: {
      email: params.email,
      fbp: params.fbp,
      fbc: params.fbc,
      externalId: params.userId,
    },
    customData: {
      currency: params.currency,
      value: params.value,
    },
  });

export const sendMetaSubscribeCapi = async (params: {
  userId: string;
  email?: string | null;
  fbp?: string | null;
  fbc?: string | null;
  currency?: string;
  value?: number;
  eventSourceUrl?: string | null;
}): Promise<boolean> =>
  sendMetaCapiEvent({
    eventName: 'Subscribe',
    eventId: metaSubscribeEventId(params.userId),
    eventSourceUrl: params.eventSourceUrl,
    userData: {
      email: params.email,
      fbp: params.fbp,
      fbc: params.fbc,
      externalId: params.userId,
    },
    customData: {
      currency: params.currency,
      value: params.value,
    },
  });
