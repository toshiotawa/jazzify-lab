import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

describe('metaPixel', () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '<script></script>';
    window.fbq = undefined;
    window._fbq = undefined;
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('stays completely inactive when VITE_META_PIXEL_ID is unset', async () => {
    vi.stubEnv('VITE_META_PIXEL_ID', '');
    const { initMetaPixel, trackMetaCompleteRegistration } = await import(
      '@/utils/analytics/metaPixel'
    );

    initMetaPixel();
    trackMetaCompleteRegistration('user-1');

    expect(window.fbq).toBeUndefined();
    expect(document.querySelector('script[src*="fbevents.js"]')).toBeNull();
  });

  it('loads Pixel and tracks CompleteRegistration with stable event_id when configured', async () => {
    vi.stubEnv('VITE_META_PIXEL_ID', '1234567890');

    const { initMetaPixel, trackMetaCompleteRegistration } = await import(
      '@/utils/analytics/metaPixel'
    );

    initMetaPixel();

    expect(window.fbq).toBeTypeOf('function');
    expect(document.querySelector('script[src*="fbevents.js"]')).not.toBeNull();

    const queue = window.fbq?.queue ?? [];
    expect(queue.some((args) => Array.isArray(args) && args[0] === 'init' && args[1] === '1234567890')).toBe(true);
    expect(queue.some((args) => Array.isArray(args) && args[0] === 'track' && args[1] === 'PageView')).toBe(true);

    const calls: unknown[][] = [];
    window.fbq = ((...args: unknown[]) => {
      calls.push(args);
    }) as typeof window.fbq;

    trackMetaCompleteRegistration('user-abc');

    expect(calls[0]?.[0]).toBe('track');
    expect(calls[0]?.[1]).toBe('CompleteRegistration');
    expect(calls[0]?.[3]).toEqual({ eventID: 'complete_registration_user-abc' });
  });

  it('tracks StartTrial and Subscribe with user-scoped event ids', async () => {
    vi.stubEnv('VITE_META_PIXEL_ID', '1234567890');
    const calls: unknown[][] = [];

    const { initMetaPixel, trackMetaStartTrial, trackMetaSubscribe } = await import(
      '@/utils/analytics/metaPixel'
    );
    initMetaPixel();
    window.fbq = ((...args: unknown[]) => {
      calls.push(args);
    }) as typeof window.fbq;

    trackMetaStartTrial('user-1', { currency: 'JPY', value: 0 });
    trackMetaSubscribe('user-1', { currency: 'JPY', value: 3980 });

    expect(calls).toContainEqual([
      'track',
      'StartTrial',
      { currency: 'JPY', value: 0 },
      { eventID: 'start_trial_user-1' },
    ]);
    expect(calls).toContainEqual([
      'track',
      'Subscribe',
      { currency: 'JPY', value: 3980 },
      { eventID: 'subscribe_user-1' },
    ]);
  });
});
