import { isIOSWebView } from '@/utils/iosbridge';

/**
 * iOS WebKit では shadowBlur が極端に重い。
 * iOS では一律 0 に固定する。
 */
export const applyIOSCanvasOptimizations = (ctx: CanvasRenderingContext2D): void => {
  if (!isIOSWebView()) return;
  try {
    Object.defineProperty(ctx, 'shadowBlur', {
      configurable: true,
      get: () => 0,
      set: () => { /* noop */ },
    });
  } catch { /* ignore */ }
};

/**
 * Retina / 4K 環境および画面録画時の GPU フィルレート負荷を抑えるため、
 * 全環境で Canvas バッファの DPR 上限を 1.5 に制限する。
 */
export const getEffectiveCanvasDpr = (): number => {
  const raw = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
  return Math.min(raw, 1.5);
};
