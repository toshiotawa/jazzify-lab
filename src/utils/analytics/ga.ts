import { getDeviceGaParams } from '@/utils/analytics/deviceContext';
import { detectPreferredLocale } from '@/utils/globalAudience';

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

export type GaEventParams = Record<string, string | number | boolean | undefined>;

const LP_CONTEXT_EVENT_NAMES = new Set([
  'sign_up',
  'tutorial_complete',
  'begin_checkout',
  // 埋め込みコードランデモ（GA4 キーイベント候補）
  'lp_chord_run_demo_open',
  'code_run_demo_play',
  'code_run_demo_clear',
  'code_run_demo_timeout',
  'code_run_demo_cta_click',
  'do_sol_demo_play',
  'do_sol_demo_clear',
  'do_sol_demo_cta_click',
  'lp_do_sol_demo_open',
]);

const PAYWALL_FUNNEL_EVENT_NAMES = new Set([
  'paywall_view',
  'paywall_click',
  'paywall_dismiss',
  'begin_checkout',
  'soft_landing_offer_viewed',
  'soft_landing_offer_accepted',
  'soft_landing_offer_dismissed',
]);

const AUTH_FUNNEL_EVENT_NAMES = new Set([
  'sign_up_click',
  'signup_otp_verified',
  'profile_wizard_view',
  'sign_up',
]);

const getLpEventContext = (): GaEventParams => {
  if (typeof window === 'undefined') {
    return {
      lp_locale: 'ja',
      lp_hostname: '',
      lp_path: '',
    };
  }

  return {
    lp_locale: detectPreferredLocale(),
    lp_hostname: window.location.hostname,
    lp_path: window.location.pathname,
  };
};

const shouldAttachLpContext = (name: string, params?: GaEventParams): boolean => {
  if (LP_CONTEXT_EVENT_NAMES.has(name)) {
    return true;
  }
  return name === 'tutorial_begin' && params?.tutorial_name === 'first_quest';
};

const GA_MEASUREMENT_ID = import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined;

let initialized = false;

const isGaEnabled = (): boolean =>
  typeof GA_MEASUREMENT_ID === 'string' && GA_MEASUREMENT_ID.length > 0;

export const initGa = (): void => {
  if (initialized || !isGaEnabled() || typeof window === 'undefined') {
    return;
  }

  window.dataLayer = window.dataLayer ?? [];
  // gtag.js expects Arguments objects in dataLayer, not Arrays.
  window.gtag = function gtag() {
    // eslint-disable-next-line prefer-rest-params -- GA4 dataLayer contract requires `arguments`
    window.dataLayer?.push(arguments);
  };

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`;
  document.head.appendChild(script);

  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, { send_page_view: false });

  initialized = true;
};

const buildEventParams = (name: string, params?: GaEventParams): GaEventParams => {
  const base = params ?? {};
  const withDevice = AUTH_FUNNEL_EVENT_NAMES.has(name) || PAYWALL_FUNNEL_EVENT_NAMES.has(name)
    ? { ...getDeviceGaParams(), ...base }
    : base;
  return shouldAttachLpContext(name, params)
    ? { ...getLpEventContext(), ...withDevice }
    : withDevice;
};

export const trackEvent = (name: string, params?: GaEventParams): void => {
  if (!initialized || !window.gtag) {
    return;
  }
  window.gtag('event', name, buildEventParams(name, params));
};

export const trackPageView = (path: string): void => {
  if (!initialized || !window.gtag || !GA_MEASUREMENT_ID) {
    return;
  }
  window.gtag('event', 'page_view', {
    page_path: path,
    page_location: `${window.location.origin}${path}`,
    page_title: document.title,
  });
};

const GA_FIELD_TIMEOUT_MS = 1500;

const getGaField = (fieldName: 'client_id' | 'session_id'): Promise<string | null> => {
  if (!initialized || !window.gtag || !GA_MEASUREMENT_ID) {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    let settled = false;
    const finish = (value: string | null) => {
      if (settled) {
        return;
      }
      settled = true;
      resolve(value);
    };

    const timer = window.setTimeout(() => finish(null), GA_FIELD_TIMEOUT_MS);
    window.gtag?.('get', GA_MEASUREMENT_ID, fieldName, (fieldValue: unknown) => {
      window.clearTimeout(timer);
      if (typeof fieldValue === 'string' && fieldValue.length > 0) {
        finish(fieldValue);
        return;
      }
      if (typeof fieldValue === 'number' && Number.isFinite(fieldValue)) {
        finish(String(fieldValue));
        return;
      }
      finish(null);
    });
  });
};

export const getGaClientId = (): Promise<string | null> => getGaField('client_id');

/** GA4 session_id for Measurement Protocol session stitching on server-side purchases. */
export const getGaSessionId = (): Promise<string | null> => getGaField('session_id');
