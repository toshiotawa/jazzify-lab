import { describe, expect, it } from 'vitest';
import {
  isRainbow,
  isStableSample,
  lowerQuality,
  nextCombo,
  parseQuality,
  playfield,
  skyStage,
  stageLayout,
} from '../presentation';
import { applyCombo, createRun, sampleRun } from '../session';
import { centsFromTarget, parseNote } from '../rules';

describe('風船ロングトーンの演出判定', () => {
  it('正解中の安定サンプルが8割以上なら虹色になる', () => {
    expect(isStableSample(15, true)).toBe(true);
    expect(isStableSample(15.1, true)).toBe(false);
    expect(isStableSample(0, false)).toBe(false);
    expect(isRainbow(10, 8)).toBe(true);
    expect(isRainbow(10, 7)).toBe(false);
    expect(isRainbow(0, 0)).toBe(false);
  });

  it('連続成功で空が進み、しぼみ切るとコンボが戻る', () => {
    expect(skyStage(0)).toBe('dawn');
    expect(skyStage(2)).toBe('day');
    expect(skyStage(4)).toBe('sunset');
    expect(skyStage(7)).toBe('night');
    expect(nextCombo(3, true, false)).toBe(4);
    expect(nextCombo(3, false, true)).toBe(0);
    expect(nextCombo(3, false, false)).toBe(3);
  });

  it('画質指定を読み、重いときは一段下げる', () => {
    expect(parseQuality('high')).toBe('high');
    expect(parseQuality('ultra')).toBeNull();
    expect(lowerQuality('high')).toBe('standard');
    expect(lowerQuality('standard')).toBe('low');
    expect(lowerQuality('low')).toBe('low');
  });

  it('縦画面では譜面と風船をリールの中央に置く', () => {
    const field = playfield(1080, 1920);
    expect(field.y).toBeCloseTo(1920 * 0.22);
    expect(field.y + field.height).toBeCloseTo(1920 * 0.69);
    expect(field.x + field.width).toBeCloseTo(1080 * 0.86);
    expect(1080 - (field.x + field.width)).toBeCloseTo(1080 * 0.14);
  });

  it('譜面と最大の風船の輪は重ならず、縦画面では中央帯に収まる', () => {
    const screens = [
      [390, 844],
      [844, 390],
      [1280, 800],
    ] as const;
    for (const [width, height] of screens) {
      const layout = stageLayout(width, height);
      const balloonTop = layout.ringY - layout.ringRadius;
      const balloonBottom = layout.ringY + layout.ringRadius;
      const balloonLeft = layout.balloonX - layout.ringRadius;
      const balloonRight = layout.balloonX + layout.ringRadius;
      const staff = layout.staff;
      const overlaps = staff.x < balloonRight && staff.x + staff.width > balloonLeft
        && staff.y < balloonBottom && staff.y + staff.height > balloonTop;
      expect(overlaps).toBe(false);
      expect(staff.y).toBeGreaterThanOrEqual(0);
      expect(staff.y + staff.height).toBeLessThan(balloonTop);
      if (height >= width) {
        expect(staff.y).toBeGreaterThanOrEqual(height * 0.22);
        expect(balloonBottom).toBeLessThanOrEqual(height * 0.69 + 1);
      }
    }
  });

  it('オクターブ許容時のズレは最も近いオクターブで測る', () => {
    expect(centsFromTarget(60, 60, 0, false)).toBe(0);
    expect(centsFromTarget(60.15, 60, 0, false)).toBeCloseTo(15);
    expect(centsFromTarget(72.1, 60, 0, true)).toBeCloseTo(10);
    expect(centsFromTarget(72.1, 60, 0, false)).toBeCloseTo(1210);
    expect(centsFromTarget(null, 60, 0, true)).toBeNull();
  });

  it('正解を保つと進み、外れるとしぼんでコンボが切れる', () => {
    const note = parseNote('C4');
    if (!note) throw new Error('C4');
    const run = createRun(note, 0, 3);
    let combo = 2;
    for (let i = 0; i < 30; i++) {
      const result = sampleRun(run, 60, 0.1, 0, false);
      combo = applyCombo(combo, result);
      expect(result.correct).toBe(true);
    }
    expect(run.progress).toBe(3);
    expect(isRainbow(run.correctSamples, run.stableSamples)).toBe(true);
    expect(combo).toBe(3);

    const inflating = createRun(note, 0, 3);
    let midRainbow = false;
    for (let i = 0; i < 16; i++) {
      const result = sampleRun(inflating, 60, 0.1, 0, false);
      if (result.rainbow && !result.completed) midRainbow = true;
    }
    expect(inflating.progress).toBeGreaterThan(0.08);
    expect(inflating.progress).toBeLessThan(3);
    expect(midRainbow).toBe(true);

    const fading = createRun(note, 0, 3);
    sampleRun(fading, 60, 0.4, 0, false);
    const silent = sampleRun(fading, null, 0.8, 0, false);
    expect(silent.deflated).toBe(true);
    expect(applyCombo(4, silent)).toBe(0);
  });
});
