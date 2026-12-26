import { isIOSWebView } from '@/utils/iosbridge';

/**
 * Canvas 2D の shadowBlur は Chrome / WebKit の画面録画時に極めて重いため、
 * 描画コンテキストごとに 0 へ固定する（Survival と同系）。
 */
export const applyWebCanvasShadowBlurGuard = (ctx: CanvasRenderingContext2D): void => {
  try {
    Object.defineProperty(ctx, 'shadowBlur', {
      configurable: true,
      get: () => 0,
      set: () => { /* noop */ },
    });
  } catch { /* ignore */ }
};

/**
 * iOS WebKit では shadowBlur が極端に重い。
 * iOS では一律 0 に固定する。
 */
export const applyIOSCanvasOptimizations = (ctx: CanvasRenderingContext2D): void => {
  if (!isIOSWebView()) return;
  applyWebCanvasShadowBlurGuard(ctx);
};

/** 録画用軽量モード時の戦闘 Canvas 描画上限（fps）。 */
export const BATTLE_LIGHTWEIGHT_MAX_FPS = 30;

export const BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS = 1000 / BATTLE_LIGHTWEIGHT_MAX_FPS;

/** rAF 時刻の丸めで境界が僅かに足りないときの許容（ms）。 */
export const CANVAS_DRAW_INTERVAL_EPSILON_MS = 0.75;

/**
 * 直前描画からの経過が短いとき true（描画をスキップしてよい）。
 * `forceDraw` が true のときは常に false。
 */
export const shouldSkipCanvasDrawForInterval = (
  lastDrawMs: number,
  nowMs: number,
  minIntervalMs: number,
  forceDraw: boolean,
): boolean => {
  if (forceDraw) return false;
  if (lastDrawMs <= 0) return false;
  return nowMs - lastDrawMs + CANVAS_DRAW_INTERVAL_EPSILON_MS < minIntervalMs;
};

/**
 * 軽量モード時の連続 motion ループで 3 秒あたりの期待描画回数（30fps）。
 * テスト用純関数。
 */
export const countCanvasDrawsForLightweightMotionLoop = (
  frameTimesMs: readonly number[],
  minIntervalMs: number = BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS,
): number => {
  let lastDrawMs = 0;
  let draws = 0;
  for (const nowMs of frameTimesMs) {
    if (!shouldSkipCanvasDrawForInterval(lastDrawMs, nowMs, minIntervalMs, false)) {
      lastDrawMs = nowMs;
      draws += 1;
    }
  }
  return draws;
};

/**
 * Retina / 4K 環境および画面録画時の GPU フィルレート負荷を抑えるため、
 * 全環境で Canvas バッファの DPR 上限を 1.5 に制限する。
 */
export const getEffectiveCanvasDpr = (): number => {
  const raw = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
  return Math.min(raw, 1.5);
};