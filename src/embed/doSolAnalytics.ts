import type { GaEventParams } from '@/utils/analytics/ga';
import { trackEvent } from '@/utils/analytics/ga';

export const DO_SOL_DEMO_EVENTS = {
  play: 'do_sol_demo_play',
  clear: 'do_sol_demo_clear',
  ctaClick: 'do_sol_demo_cta_click',
} as const;

type DoSolDemoTrackableEvent =
  (typeof DO_SOL_DEMO_EVENTS)[keyof typeof DO_SOL_DEMO_EVENTS];

const buildDoSolDemoEventParams = (
  from: string | null,
  extra?: GaEventParams,
): GaEventParams => {
  const embedFrom = from?.trim();
  return {
    demo_id: 'do_sol',
    ...(embedFrom ? { embed_from: embedFrom } : {}),
    ...extra,
  };
};

export const trackDoSolDemoEvent = (
  name: DoSolDemoTrackableEvent,
  from: string | null,
  extra?: GaEventParams,
): void => {
  trackEvent(name, buildDoSolDemoEventParams(from, extra));
};
