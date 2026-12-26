import {
  BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS,
  BATTLE_LIGHTWEIGHT_MAX_FPS,
  CANVAS_DRAW_INTERVAL_EPSILON_MS,
  countCanvasDrawsForLightweightMotionLoop,
  shouldSkipCanvasDrawForInterval,
} from '@/utils/canvasOptimizations';

const frameTimesForHz = (hz: number, seconds: number): number[] => {
  const frames = hz * seconds;
  const out: number[] = [];
  for (let i = 0; i < frames; i += 1) {
    out.push(1000 + (i * 1000) / hz);
  }
  return out;
};

describe('shouldSkipCanvasDrawForInterval', () => {
  it('skips when within interval', () => {
    const last = 1000;
    const now = last + BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS * 0.5;
    expect(shouldSkipCanvasDrawForInterval(last, now, BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS, false)).toBe(true);
  });

  it('draws after interval elapsed at boundary', () => {
    const last = 1000;
    const now = last + BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS;
    expect(shouldSkipCanvasDrawForInterval(last, now, BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS, false)).toBe(false);
  });

  it('never skips when forced', () => {
    expect(shouldSkipCanvasDrawForInterval(1000, 1005, BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS, true)).toBe(false);
  });

  it('draws first frame', () => {
    expect(shouldSkipCanvasDrawForInterval(0, 16, BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS, false)).toBe(false);
  });

  it('epsilon absorbs sub-millisecond float error', () => {
    const last = 1000;
    const now = last + BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS - CANVAS_DRAW_INTERVAL_EPSILON_MS * 0.5;
    expect(shouldSkipCanvasDrawForInterval(last, now, BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS, false)).toBe(false);
  });
});

describe('countCanvasDrawsForLightweightMotionLoop', () => {
  it('targets ~30fps over 3s at 60Hz rAF', () => {
    const draws = countCanvasDrawsForLightweightMotionLoop(frameTimesForHz(60, 3));
    expect(draws).toBeGreaterThanOrEqual(BATTLE_LIGHTWEIGHT_MAX_FPS * 3 - 2);
    expect(draws).toBeLessThanOrEqual(BATTLE_LIGHTWEIGHT_MAX_FPS * 3 + 2);
  });

  it('targets ~30fps over 3s at 120Hz rAF', () => {
    const draws = countCanvasDrawsForLightweightMotionLoop(frameTimesForHz(120, 3));
    expect(draws).toBeGreaterThanOrEqual(BATTLE_LIGHTWEIGHT_MAX_FPS * 3 - 2);
    expect(draws).toBeLessThanOrEqual(BATTLE_LIGHTWEIGHT_MAX_FPS * 3 + 2);
  });

  it('does not throttle when forceDraw every frame', () => {
    let last = 0;
    let draws = 0;
    for (const now of frameTimesForHz(60, 1)) {
      if (!shouldSkipCanvasDrawForInterval(last, now, BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS, true)) {
        last = now;
        draws += 1;
      }
    }
    expect(draws).toBe(60);
  });
});