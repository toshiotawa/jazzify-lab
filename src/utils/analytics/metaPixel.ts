import {
  metaCompleteRegistrationEventId,
  metaStartTrialEventId,
  metaSubscribeEventId,
} from '@/utils/analytics/metaEventIds';

declare global {
  interface Window {
    fbq?: ((...args: unknown[]) => void) & {
      callMethod?: (...args: unknown[]) => void;
      queue?: unknown[];
      loaded?: boolean;
      version?: string;
      push?: (...args: unknown[]) => void;
    };
    _fbq?: Window['fbq'];
  }
}

type MetaStandardEvent =
  | 'PageView'
  | 'CompleteRegistration'
  | 'StartTrial'
  | 'Subscribe'
  | 'InitiateCheckout';

type MetaEventParams = Record<string, string | number | boolean | undefined>;

const META_PIXEL_ID = import.meta.env.VITE_META_PIXEL_ID as string | undefined;

let initialized = false;

const isMetaPixelConfigured = (): boolean =>
  typeof META_PIXEL_ID === 'string' && META_PIXEL_ID.length > 0;

/**
 * Loads the Meta Pixel only when `VITE_META_PIXEL_ID` is set.
 * Completely inactive until configured (same pattern as GA4).
 */
export const initMetaPixel = (): void => {
  if (initialized || !isMetaPixelConfigured() || typeof window === 'undefined' || !META_PIXEL_ID) {
    return;
  }

  if (!window.fbq) {
    const fbqFn = function (...args: unknown[]) {
      const self = fbqFn;
      if (typeof self.callMethod === 'function') {
        self.callMethod(...args);
        return;
      }
      self.queue = self.queue ?? [];
      self.queue.push(args);
    } as NonNullable<Window['fbq']>;
    fbqFn.push = fbqFn;
    fbqFn.loaded = true;
    fbqFn.version = '2.0';
    fbqFn.queue = [];
    window.fbq = fbqFn;
    window._fbq = fbqFn;

    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://connect.facebook.net/en_US/fbevents.js';
    const firstScript = document.getElementsByTagName('script')[0];
    firstScript?.parentNode?.insertBefore(script, firstScript);
  }

  window.fbq('init', META_PIXEL_ID);
  window.fbq('track', 'PageView');
  initialized = true;
};

export const trackMetaEvent = (
  event: MetaStandardEvent,
  params?: MetaEventParams,
  options?: { eventId?: string },
): void => {
  if (!initialized || !window.fbq) {
    return;
  }

  const eventData = params ?? {};
  if (options?.eventId) {
    window.fbq('track', event, eventData, { eventID: options.eventId });
    return;
  }
  window.fbq('track', event, eventData);
};

export const trackMetaCompleteRegistration = (userId: string): void => {
  trackMetaEvent(
    'CompleteRegistration',
    { content_name: 'signup', status: true },
    { eventId: metaCompleteRegistrationEventId(userId) },
  );
};

export const trackMetaStartTrial = (
  userId: string,
  params?: { currency?: string; value?: number },
): void => {
  trackMetaEvent(
    'StartTrial',
    {
      currency: params?.currency,
      value: params?.value,
    },
    { eventId: metaStartTrialEventId(userId) },
  );
};

export const trackMetaSubscribe = (
  userId: string,
  params?: { currency?: string; value?: number },
): void => {
  trackMetaEvent(
    'Subscribe',
    {
      currency: params?.currency,
      value: params?.value,
    },
    { eventId: metaSubscribeEventId(userId) },
  );
};

