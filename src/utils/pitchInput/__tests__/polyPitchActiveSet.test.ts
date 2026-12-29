import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_POLY_ONSET_CONFIG,
  createPolyMidiMask,
  createPolyOnsetTracker,
  releasePolyMidiMask,
  resetPolyOnsetTracker,
  scalePolyOnsetForSensitivity,
  stepPolyOnsetTracker,
} from '../polyPitchActiveSet';
import { applyPolyOnsetInstrumentFamily } from '../polyOnsetInstrumentFamily';

const PITCH_PLEASE_THR = { on: 0.7, off: 0.42 };

const stubLevels = (entries: readonly (readonly [number, number])[]): Float32Array => {
  const levels = new Float32Array(128);
  for (const [midi, level] of entries) {
    levels[midi] = level;
  }
  return levels;
};

describe('releasePolyMidiMask', () => {
  it('オンの鍵をすべて OFF する', () => {
    const mask = createPolyMidiMask();
    mask[60] = 1;
    const off = vi.fn();
    releasePolyMidiMask(mask, off);
    expect(off).toHaveBeenCalledWith(60);
    expect(mask[60]).toBe(0);
  });
});

const PITCH_PLEASE_PIANO_THR = { on: 0.6, off: 0.36 };

describe('scalePolyOnsetForSensitivity', () => {
  it('感度 3 は既定閾値のまま（旧 5 相当）', () => {
    const scaled = scalePolyOnsetForSensitivity(3);
    expect(scaled.thresholds.on).toBeCloseTo(0.6, 5);
    expect(scaled.thresholds.off).toBeCloseTo(0.36, 5);
    expect(scaled.config.expectedOnLevel).toBeCloseTo(0.45, 5);
    expect(scaled.config.strongLevel).toBeCloseTo(0.9, 5);
  });

  it('感度 1 / 5 の代表値と順序を保つ（5 は旧 8 相当）', () => {
    const low = scalePolyOnsetForSensitivity(1);
    const mid = scalePolyOnsetForSensitivity(4);
    const high = scalePolyOnsetForSensitivity(5);
    expect(low.thresholds.on).toBeCloseTo(0.8, 5);
    expect(low.thresholds.off).toBeCloseTo(0.488, 3);
    expect(high.thresholds.on).toBeCloseTo(0.43152, 5);
    expect(high.thresholds.off).toBeCloseTo(0.24984, 5);
    expect(high.config.expectedOnLevel).toBeCloseTo(0.3204, 5);
    expect(high.config.strongLevel).toBeCloseTo(0.69264, 5);
    expect(high.config.slowConfirmFrames).toBe(2);
    expect(mid.thresholds.on).toBeGreaterThan(high.thresholds.on);
    expect(mid.thresholds.on).toBeLessThan(0.6);
    for (const scaled of [low, mid, high]) {
      expect(scaled.thresholds.off).toBeLessThan(scaled.config.expectedOnLevel);
      expect(scaled.config.expectedOnLevel).toBeLessThan(scaled.thresholds.on);
      expect(scaled.thresholds.on).toBeLessThan(scaled.config.strongLevel);
    }
  });

  it('弱い確率 0.45 は感度 5 だけ ON する', () => {
    const runOnce = (sensitivity: number): boolean => {
      const { thresholds, config } = scalePolyOnsetForSensitivity(sensitivity);
      const tracker = createPolyOnsetTracker();
      const on = vi.fn();
      const levels = stubLevels([[60, 0.45]]);
      for (let i = 0; i < config.slowConfirmFrames; i += 1) {
        stepPolyOnsetTracker(tracker, levels, thresholds, config, on, vi.fn(), 0);
      }
      return on.mock.calls.length > 0;
    };
    expect(runOnce(3)).toBe(false);
    expect(runOnce(5)).toBe(true);
  });

  it('弱い確率 0.55 は感度 4 / 5 で ON し感度 3 では ON しない', () => {
    const runOnce = (sensitivity: number): boolean => {
      const { thresholds, config } = scalePolyOnsetForSensitivity(sensitivity);
      const tracker = createPolyOnsetTracker();
      const on = vi.fn();
      const levels = stubLevels([[60, 0.55]]);
      for (let i = 0; i < config.slowConfirmFrames; i += 1) {
        stepPolyOnsetTracker(tracker, levels, thresholds, config, on, vi.fn(), 0);
      }
      return on.mock.calls.length > 0;
    };
    expect(runOnce(3)).toBe(false);
    expect(runOnce(4)).toBe(true);
    expect(runOnce(5)).toBe(true);
  });
});

describe('harmonic ghost suppression', () => {
  it('低音基音が強いとき遠方高域の弱いピークを抑える', () => {
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const levels = stubLevels([[33, 0.9], [88, 0.65]]);
    for (let i = 0; i < config.slowConfirmFrames; i += 1) {
      stepPolyOnsetTracker(tracker, levels, thresholds, config, on, vi.fn(), 0);
    }
    expect(on).toHaveBeenCalledWith(33);
    expect(on).not.toHaveBeenCalledWith(88);
  });

  it('左手低音が持続中は右手高音メロディをブロックしない', () => {
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const bassOnly = stubLevels([[33, 0.92]]);
    for (let i = 0; i < 5; i += 1) {
      stepPolyOnsetTracker(tracker, bassOnly, thresholds, config, on, vi.fn(), 0);
    }
    on.mockClear();
    const both = stubLevels([[33, 0.92], [88, 0.72]]);
    for (let i = 0; i < config.slowConfirmFrames; i += 1) {
      stepPolyOnsetTracker(tracker, both, thresholds, config, on, vi.fn(), 0);
    }
    expect(on).toHaveBeenCalledWith(88);
  });

  it('期待ピッチクラスの高域弱ピークはブロックしない', () => {
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const expectedMask = 1 << (88 % 12);
    const levels = stubLevels([[33, 0.9], [88, 0.55]]);
    for (let i = 0; i < config.slowConfirmFrames; i += 1) {
      stepPolyOnsetTracker(tracker, levels, thresholds, config, on, vi.fn(), expectedMask);
    }
    expect(on).toHaveBeenCalledWith(88);
  });

  it('未発音の弱い低音が on 未満のとき高域を永続ブロックしない', () => {
    const { config } = scalePolyOnsetForSensitivity(3);
    const thresholds = { on: 0.77, off: 0.45 };
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const levels = stubLevels([[33, 0.76], [88, 0.775]]);
    for (let i = 0; i < config.slowConfirmFrames; i += 1) {
      stepPolyOnsetTracker(tracker, levels, thresholds, config, on, vi.fn(), 0);
    }
    expect(on).toHaveBeenCalledWith(88);
  });
});

describe('stepPolyOnsetTracker', () => {
  const step = (
    tracker: ReturnType<typeof createPolyOnsetTracker>,
    levels: Float32Array,
    on = vi.fn(),
    off = vi.fn(),
    expectedPitchClassMask = 0,
  ): void => {
    stepPolyOnsetTracker(
      tracker,
      levels,
      PITCH_PLEASE_THR,
      DEFAULT_POLY_ONSET_CONFIG,
      on,
      off,
      expectedPitchClassMask,
    );
  };

  it('強いレベルは 1 フレームで ON する', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    step(tracker, stubLevels([[60, 0.95]]), on, off);
    expect(on).toHaveBeenCalledWith(60);
    expect(off).not.toHaveBeenCalled();
  });

  it('閾値付近は slowConfirmFrames 待ってから ON する', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const border = stubLevels([[60, 0.75]]);
    for (let i = 0; i < DEFAULT_POLY_ONSET_CONFIG.slowConfirmFrames - 1; i += 1) {
      step(tracker, border, on, off);
    }
    expect(on).not.toHaveBeenCalled();
    step(tracker, border, on, off);
    expect(on).toHaveBeenCalledWith(60);
  });

  it('ON 中に確率が揺れても再打鍵 note-on を出さない', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    step(tracker, stubLevels([[60, 0.95]]), on, off);
    on.mockClear();
    off.mockClear();
    for (let i = 0; i < 12; i += 1) {
      step(tracker, stubLevels([[60, 0.55]]), on, off);
    }
    step(tracker, stubLevels([[60, 0.95]]), on, off);
    expect(on).not.toHaveBeenCalled();
    expect(off).not.toHaveBeenCalled();
  });

  it('1 フレームの欠落だけではすぐ OFF しない', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    step(tracker, stubLevels([[60, 0.95]]), on, off);
    off.mockClear();
    step(tracker, stubLevels([[60, 0.2]]), on, off);
    expect(off).not.toHaveBeenCalled();
    for (let i = 0; i < DEFAULT_POLY_ONSET_CONFIG.releaseFrames - 2; i += 1) {
      step(tracker, stubLevels([[60, 0.2]]), on, off);
      expect(off).not.toHaveBeenCalled();
    }
    step(tracker, stubLevels([[60, 0.2]]), on, off);
    expect(off).toHaveBeenCalledWith(60);
  });

  it('先に鳴っている隣より弱い同時立ち上がりだけ落とす', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    for (let i = 0; i < 6; i += 1) {
      step(tracker, stubLevels([[64, 0.95]]), on, off);
    }
    on.mockClear();
    step(tracker, stubLevels([[64, 0.6], [65, 0.85]]), on, off);
    expect(on).not.toHaveBeenCalledWith(65);
    on.mockClear();
    for (let i = 0; i < DEFAULT_POLY_ONSET_CONFIG.neighborYoungFrames + 2; i += 1) {
      step(tracker, stubLevels([[64, 0.6]]), on, off);
    }
    step(tracker, stubLevels([[64, 0.55], [65, 0.95]]), on, off);
    expect(on).toHaveBeenCalledWith(65);
  });

  it('reset で状態をクリアする', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    step(tracker, stubLevels([[60, 0.95]]), on, off);
    resetPolyOnsetTracker(tracker);
    expect(tracker.emitted[60]).toBe(0);
  });

  it('期待音は 0.5 が 2 フレームで ON、非期待は ON しない', () => {
    const expectedMask = 1 << 4;
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const border = stubLevels([[64, 0.5]]);
    stepPolyOnsetTracker(
      tracker,
      border,
      PITCH_PLEASE_PIANO_THR,
      DEFAULT_POLY_ONSET_CONFIG,
      on,
      vi.fn(),
      expectedMask,
    );
    expect(on).not.toHaveBeenCalled();
    stepPolyOnsetTracker(
      tracker,
      border,
      PITCH_PLEASE_PIANO_THR,
      DEFAULT_POLY_ONSET_CONFIG,
      on,
      vi.fn(),
      expectedMask,
    );
    expect(on).toHaveBeenCalledWith(64);

    const nonExpected = createPolyOnsetTracker();
    const blocked = vi.fn();
    stepPolyOnsetTracker(
      nonExpected,
      border,
      PITCH_PLEASE_PIANO_THR,
      DEFAULT_POLY_ONSET_CONFIG,
      blocked,
      vi.fn(),
      0,
    );
    stepPolyOnsetTracker(
      nonExpected,
      border,
      PITCH_PLEASE_PIANO_THR,
      DEFAULT_POLY_ONSET_CONFIG,
      blocked,
      vi.fn(),
      0,
    );
    expect(blocked).not.toHaveBeenCalled();
  });

  it('期待音の再打鍵は音響アタックがある場合だけ OFF のあと ON する（マスク 0 では出ない）', () => {
    const expectedMask = 1 << 5;
    const midi = 77;
    const runRetrigger = (
      mask: number,
      attackOnRestrike: boolean,
    ): { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> } => {
      const tracker = createPolyOnsetTracker();
      const on = vi.fn();
      const off = vi.fn();
      const sustainEv = { dominantMidi: midi, attackMidi: -1, peakDb: -40, riseDb: 0, riseMaskLo: 0, riseMaskHi: 0 };
      stepPolyOnsetTracker(
        tracker,
        stubLevels([[midi, 0.95]]),
        PITCH_PLEASE_PIANO_THR,
        DEFAULT_POLY_ONSET_CONFIG,
        on,
        off,
        mask,
        { ...sustainEv, attackMidi: midi, riseDb: 10 },
      );
      for (let frame = 0; frame < DEFAULT_POLY_ONSET_CONFIG.retriggerMinFrames + 3; frame += 1) {
        stepPolyOnsetTracker(
          tracker,
          stubLevels([[midi, 0.5]]),
          PITCH_PLEASE_PIANO_THR,
          DEFAULT_POLY_ONSET_CONFIG,
          on,
          off,
          mask,
          sustainEv,
        );
      }
      stepPolyOnsetTracker(
        tracker,
        stubLevels([[midi, 0.2]]),
        PITCH_PLEASE_PIANO_THR,
        DEFAULT_POLY_ONSET_CONFIG,
        on,
        off,
        mask,
        sustainEv,
      );
      on.mockClear();
      off.mockClear();
      stepPolyOnsetTracker(
        tracker,
        stubLevels([[midi, 0.95]]),
        PITCH_PLEASE_PIANO_THR,
        DEFAULT_POLY_ONSET_CONFIG,
        on,
        off,
        mask,
        attackOnRestrike ? { ...sustainEv, attackMidi: midi, riseDb: 10 } : sustainEv,
      );
      return { on, off };
    };

    const withMaskAndAttack = runRetrigger(expectedMask, true);
    expect(withMaskAndAttack.off).toHaveBeenCalledWith(midi);
    expect(withMaskAndAttack.on).toHaveBeenCalledWith(midi, -40);

    const withMaskNoAttack = runRetrigger(expectedMask, false);
    expect(withMaskNoAttack.off).not.toHaveBeenCalled();
    expect(withMaskNoAttack.on).not.toHaveBeenCalled();

    const withoutMaskNoAttack = runRetrigger(0, false);
    expect(withoutMaskNoAttack.off).not.toHaveBeenCalled();
    expect(withoutMaskNoAttack.on).not.toHaveBeenCalled();
  });

  it('録音抜粋: F5 の 0.56/0.61/0.50 のあと明確な再打鍵を期待音で受理し、アタックなしでは誤再発音しない', () => {
    const midi = 77;
    const mask = 1 << 5;
    const runSequence = (withAttack: boolean): { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> } => {
      const tracker = createPolyOnsetTracker();
      const on = vi.fn();
      const off = vi.fn();
      const sequence = [0.95, 0.56, 0.61, 0.5, 0.2, 0.95];
      sequence.forEach((level, idx) => {
        for (let warm = 0; warm < (level === 0.2 ? DEFAULT_POLY_ONSET_CONFIG.retriggerMinFrames : 0); warm += 1) {
          stepPolyOnsetTracker(
            tracker,
            stubLevels([[midi, 0.5]]),
            PITCH_PLEASE_PIANO_THR,
            DEFAULT_POLY_ONSET_CONFIG,
            on,
            off,
            mask,
            withAttack ? { dominantMidi: midi, attackMidi: -1, peakDb: -40, riseDb: 0 } : undefined,
          );
        }
        const isRestrike = withAttack && idx === sequence.length - 1;
        stepPolyOnsetTracker(
          tracker,
          stubLevels([[midi, level]]),
          PITCH_PLEASE_PIANO_THR,
          DEFAULT_POLY_ONSET_CONFIG,
          on,
          off,
          mask,
          withAttack
            ? { dominantMidi: midi, attackMidi: isRestrike || idx === 0 ? midi : -1, peakDb: -40, riseDb: isRestrike ? 10 : 0 }
            : undefined,
        );
      });
      return { on, off };
    };

    const attacked = runSequence(true);
    expect(attacked.off).toHaveBeenCalledWith(midi);
    expect(attacked.on.mock.calls.length).toBeGreaterThanOrEqual(2);

    const noAttack = runSequence(false);
    expect(noAttack.off).not.toHaveBeenCalled();
    expect(noAttack.on).toHaveBeenCalledTimes(1);
  });

  it('録音抜粋: E5 の持続中に dip 後 1.0 で音響アタックがあるときだけ再打鍵する', () => {
    const midi = 76;
    const mask = 1 << 4;
    const runSequence = (withAttack: boolean): { on: ReturnType<typeof vi.fn>; off: ReturnType<typeof vi.fn> } => {
      const tracker = createPolyOnsetTracker();
      const on = vi.fn();
      const off = vi.fn();
      const sequence = [0.95, 0.48, 0.62, 0.55, 0.52, 0.19, 0.26, 0.25, 1, 1];
      sequence.forEach((level, idx) => {
        const isRestrike = withAttack && idx === 8;
        stepPolyOnsetTracker(
          tracker,
          stubLevels([[midi, level]]),
          PITCH_PLEASE_PIANO_THR,
          DEFAULT_POLY_ONSET_CONFIG,
          on,
          off,
          mask,
          withAttack
            ? { dominantMidi: midi, attackMidi: isRestrike || idx === 0 ? midi : -1, peakDb: -40, riseDb: isRestrike ? 10 : 0 }
            : undefined,
        );
      });
      return { on, off };
    };

    const attacked = runSequence(true);
    expect(attacked.off).toHaveBeenCalledWith(midi);
    expect(attacked.on.mock.calls.filter((call) => call[0] === midi).length).toBeGreaterThanOrEqual(2);

    const noAttack = runSequence(false);
    expect(noAttack.off).not.toHaveBeenCalled();
    expect(noAttack.on.mock.calls.filter((call) => call[0] === midi)).toHaveLength(1);
  });
});

describe('PitchPlease acoustic evidence', () => {
  const setup = () => {
    const tracker = createPolyOnsetTracker();
    const events: number[] = [];
    const verified: (number | undefined)[] = [];
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const push = (level: number, attackMidi = -1, peakDb = -50, octave = 0, mask = 0) => {
      stepPolyOnsetTracker(tracker, stubLevels([[60, level], [72, octave]]), thresholds, config,
        (note, db) => { events.push(note); verified.push(db); },
        (note) => { events.push(-note); }, mask, { attackMidi, peakDb });
    };
    return { push, events, verified };
  };

  it('pairs each repeat with an off and needs both the dip and a new matching attack', () => {
    const { push, events, verified } = setup();
    push(0.98, 60);
    for (let i = 0; i < 6; i += 1) push(0.95);
    push(0.97, 60);
    push(0.4);
    push(0.99, 62);
    expect(events).toEqual([60]);
    push(0.91, 60.33, -52);
    push(0.98, 60);
    expect(events).toEqual([60, -60, 60]);
    expect(verified).toEqual([-50, -52]);
  });

  it('does not interpret a probability dip on a held expected note as a new strike', () => {
    const { push, events } = setup();
    for (const p of [0.99, 0.95, 0.9, 0.18, 0.94, 0.95, 0.95, 0.96]) push(p, -1, -40, 0, 1);
    expect(events).toEqual([60]);
  });

  it('rejects near-silence, invalid output and persistent subthreshold estimates', () => {
    const { push, events } = setup();
    for (let i = 0; i < 8; i += 1) {
      push(1, 60, -84);
      push(Number.NaN, 60);
      push(0.55, 60);
      push(0.54, 60);
    }
    expect(events).toEqual([]);
    push(0.72, 60);
    expect(events).toEqual([60]);
  });

  it('rejects transient fan hum and a subharmonic that outlasts its source', () => {
    const { push, events } = setup();
    for (const level of [0.7, 0.95, 0.85, 0.74, 0]) push(level, -1, -64);
    expect(events).toEqual([]);
    push(0.65, 72, -38, 0.98);
    push(0.69, 72, -38, 0.93);
    push(0.74, 72, -38, 0.72);
    push(0, -1, -42, 0.61);
    expect(events).toEqual([72]);
  });

  it('waits out short harmonic peaks but permits a persistent octave chord', () => {
    const { push, events } = setup();
    for (const octave of [0.92, 0.83, 0.75, 0, 0]) push(0.98, 60, -40, octave);
    expect(events).toEqual([60]);
    for (let i = 0; i < 4; i += 1) push(0.98, 72, -40, 0.95);
    expect(events).toEqual([60, 72]);
  });
});

describe('PitchPlease spectrum and note boundaries', () => {
  const createTrace = () => {
    const tracker = createPolyOnsetTracker();
    const events: number[] = [];
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const push = (level: number, attackMidi = -1, repeatMidi = -1, neighbor = 0) => {
      stepPolyOnsetTracker(tracker, stubLevels([[60, level], [61, neighbor]]), thresholds, config,
        (midi) => { events.push(midi); }, (midi) => { events.push(-midi); }, 0,
        { dominantMidi: 60, attackMidi, repeatMidi, peakDb: -63 });
    };
    return { tracker, events, push };
  };

  it('requires renewed partials for a continuous note and ignores a competing semitone', () => {
    const { events, push } = createTrace();
    push(0.98, 60);
    for (let i = 0; i < 7; i += 1) push(0.98);
    push(0.97, 60);
    push(0.97, -1, 60, 0.8);
    push(0.97, -1, 61);
    expect(events).toEqual([60]);
    push(0.97, -1, 60);
    push(0.97, -1, 60);
    expect(events).toEqual([60, -60, 60]);
  });

  it('rejects quiet tails after release but accepts a fresh strike and resets cleanly', () => {
    const { events, push, tracker } = createTrace();
    push(0.98, 60);
    for (let i = 0; i < 6; i += 1) push(0);
    for (let i = 0; i < 10; i += 1) push(0.96);
    expect(events).toEqual([60, -60]);
    push(0.98, 60);
    expect(events).toEqual([60, -60, 60]);
    for (let i = 0; i < 6; i += 1) push(0);
    resetPolyOnsetTracker(tracker);
    expect(tracker.releaseTail.some(Boolean)).toBe(false);
  });
});

describe('Quiet microphone attacks', () => {
  const setup = () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const push = (entries: readonly (readonly [number, number])[], attackMidi: number,
      clearAttackMidi = -1, dominantMidi = 60, mask = 0, repeatMidi = -1) => {
      stepPolyOnsetTracker(tracker, stubLevels(entries), thresholds, config, on, off, mask,
        { attackMidi, clearAttackMidi, dominantMidi, repeatMidi, peakDb: -61 });
    };
    return { push, on, off };
  };

  it('uses a clear matching attack after a dip, never an expected pitch alone', () => {
    const { push, on, off } = setup();
    push([[60, 0.95]], 60, 60);
    expect(on).toHaveBeenCalledWith(60, -61, true);
    for (let i = 0; i < 6; i += 1) push([[60, 0.91]], -1);
    push([[60, 0.3]], -1, -1, 60, 1);
    push([[60, 0.96], [72, 0.83]], 60, 60, 60, 1);
    push([[60, 0.79]], 60, 61);
    expect(off).not.toHaveBeenCalled();
    push([[60, 0.79]], 60, 60);
    expect(off).toHaveBeenCalledWith(60);
    expect(on).toHaveBeenCalledTimes(2);
    expect(on).toHaveBeenLastCalledWith(60, -61, true);
  });

  it.each([61, 72, 79])('allows a repeat over an established holding note %i', (held) => {
    const { push, on, off } = setup();
    push([[held, 0.95]], held, -1, held);
    for (let i = 0; i < 4; i += 1) push([[held, 0.7]], -1, -1, held);
    expect(on).toHaveBeenCalledWith(held, -61);
    for (let i = 0; i < 8; i += 1) push([[60, 0.95], [held, 0.7]], 60);
    push([[60, 0.5], [held, 0.7]], -1);
    push([[60, 0.79], [held, 0.7]], 60, 60);
    expect(off).toHaveBeenCalledWith(60);
    expect(on).toHaveBeenLastCalledWith(60, -61, true);
  });

  it('preserves clear renewed partials without a dip', () => {
    const { push, on, off } = setup();
    for (let i = 0; i < 8; i += 1) push([[60, 0.95]], 60, 60);
    push([[60, 0.9]], -1, 60, 60, 0, 60);
    expect(off).toHaveBeenCalledWith(60);
    expect(on).toHaveBeenLastCalledWith(60, -61, true);
  });

  it('does not mark an initial 0.79 attack as clear', () => {
    const { push, on } = setup();
    push([[60, 0.79]], 60, 60);
    push([[60, 0.79]], 60, 60);
    expect(on).toHaveBeenCalledWith(60, -61);
  });

  it('does not grant extra speaker headroom to a chord or a different pitch', () => {
    const { push, on } = setup();
    push([[60, 0.95], [64, 0.94]], 60, 60);
    push([[67, 0.93]], 67, 60, 67);
    expect(on.mock.calls).toEqual([[60, -61], [67, -61]]);
  });

  it('holds back short chord guesses when the loudest frequency is unrelated', () => {
    const { push, on } = setup();
    for (let i = 0; i < 4; i += 1) push([[43, 0.93], [59, 0.98], [62, 0.9]], -1, -1, 57);
    expect(on).not.toHaveBeenCalled();
    push([[43, 0.93], [59, 0.98], [62, 0.9]], -1, -1, 57);
    expect(on).toHaveBeenCalledWith(59);
  });
});

describe('isolated quiet clear repeats', () => {
  const run = (level: number, otherLevel: number, dominantMidi: number, repeatBlocked = false) => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    tracker.emitted[60] = 1;
    tracker.framesSinceOn[60] = 7;
    tracker.recentDip[60] = 3;
    stepPolyOnsetTracker(tracker, stubLevels([[60, level], [64, otherLevel]]), thresholds, config,
      on, off, 0, { attackMidi: 60, clearAttackMidi: 60, dominantMidi, peakDb: -55, repeatBlocked });
    return { on, off };
  };

  it('sends the verified peak and clear flag for an isolated repeat', () => {
    const { on, off } = run(0.71, 0, 60);
    expect(off).toHaveBeenCalledWith(60);
    expect(on).toHaveBeenCalledWith(60, -55, true);
  });

  it('rejects a weak upper octave candidate before it becomes dominant', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    tracker.emitted[59] = 1;
    tracker.framesSinceOn[59] = 8;
    tracker.recentDip[59] = 5;
    stepPolyOnsetTracker(tracker, stubLevels([[59, 0.726], [71, 0.29]]), thresholds, config,
      on, vi.fn(), 0, { attackMidi: -1, repeatMidi: 59, clearAttackMidi: 59, dominantMidi: 59, peakDb: -62.3 });
    expect(on.mock.calls.every((call) => call[0] !== 59)).toBe(true);
  });

  it('rejects a weak upper twelfth candidate', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    tracker.emitted[59] = 1;
    tracker.framesSinceOn[59] = 8;
    tracker.recentDip[59] = 5;
    stepPolyOnsetTracker(tracker, stubLevels([[59, 0.726], [78, 0.29]]), thresholds, config,
      on, vi.fn(), 0, { attackMidi: -1, repeatMidi: 59, clearAttackMidi: 59, dominantMidi: 59, peakDb: -62.3 });
    expect(on.mock.calls.every((call) => call[0] !== 59)).toBe(true);
  });

  it('does not mark a sub-0.7 expected repeat as a clear attack', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(5);
    tracker.emitted[60] = 1;
    tracker.framesSinceOn[60] = 8;
    tracker.recentDip[60] = 5;
    tracker.dipped[60] = 1;
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.695]]), thresholds, config,
      on, vi.fn(), 1, { attackMidi: 60, clearAttackMidi: 60, dominantMidi: 60, peakDb: -55 });
    expect(on).toHaveBeenCalledWith(60);
  });

  it('accepts an isolated repeat at the top of the piano range', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    tracker.emitted[108] = 1;
    tracker.framesSinceOn[108] = 8;
    tracker.recentDip[108] = 5;
    stepPolyOnsetTracker(tracker, stubLevels([[108, 0.71]]), thresholds, config,
      on, vi.fn(), 0, { attackMidi: 108, clearAttackMidi: 108, dominantMidi: 108, peakDb: -55 });
    expect(on).toHaveBeenCalledWith(108, -55, true);
  });

  it.each([
    [0.71, 0.65, 60, false], [0.71, 0.8, 60, false], [0.71, 0, 64, false],
    [0.69, 0, 60, false], [0.71, 0, 60, true],
  ] as const)('rejects an ambiguous, too weak, or blocked repeat', (level, otherLevel, dominantMidi, blocked) => {
    const { on, off } = run(level, otherLevel, dominantMidi, blocked);
    expect(on.mock.calls.every((call) => call[0] !== 60)).toBe(true);
    expect(off.mock.calls.every((call) => call[0] !== 60)).toBe(true);
  });
});

describe('Polyphonic chord evidence and harmonic rejection', () => {
  const bitMask = (midis: readonly number[]): { lo: number; hi: number } => {
    let lo = 0;
    let hi = 0;
    for (const m of midis) {
      if (m >= 32 && m < 64) lo |= 1 << (m & 31);
      else if (m >= 64 && m < 96) hi |= 1 << (m & 31);
    }
    return { lo, hi };
  };

  it('assists supported chord voices during a fresh chordAttack and rejects simultaneous subharmonic shadow', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const peaks = bitMask([48, 55, 60, 64, 67]);
    const bright = bitMask([60, 64, 67]);
    // 60 (C4), 64 (E4), 67 (G4) are real chord voices; 48 (C3) is a weak subharmonic shadow of 60 (0.95 vs 0.65).
    const levels = stubLevels([[48, 0.65], [60, 0.95], [64, 0.56], [67, 0.92]]);
    for (let i = 0; i < 3; i += 1) {
      stepPolyOnsetTracker(tracker, levels, thresholds, config, on, vi.fn(), 0, {
        dominantMidi: 60,
        attackMidi: 60,
        peakDb: -32,
        riseDb: 14,
        chordAttack: i === 0,
        peakMaskLo: peaks.lo,
        peakMaskHi: peaks.hi,
        brightMaskLo: bright.lo,
        brightMaskHi: bright.hi,
      });
    }
    const emittedNotes = on.mock.calls.map((c) => c[0]);
    expect(emittedNotes).toContain(60);
    expect(emittedNotes).toContain(67);
    expect(emittedNotes).toContain(64);
    expect(emittedNotes).not.toContain(48);
  });

  it('rejects steady upper twelfth harmonic ghost inside an active chord window', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const peaks = bitMask([48, 52, 67]);
    for (let i = 0; i < 8; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[48, 0.95], [52, 0.92]]), thresholds, config, on, vi.fn(), 0, {
        dominantMidi: 48,
        attackMidi: i === 0 ? 48 : -1,
        peakDb: -35,
        riseDb: i === 0 ? 15 : 1,
        chordAttack: i === 0,
        peakMaskLo: peaks.lo,
        peakMaskHi: peaks.hi,
      });
    }
    on.mockClear();
    // Twelfth above 48 is 67 (G4), without its own octave peak or spectral rise.
    for (let i = 0; i < 8; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[48, 0.9], [52, 0.88], [67, 0.72]]), thresholds, config, on, vi.fn(), 0, {
        dominantMidi: 48,
        attackMidi: -1,
        peakDb: -38,
        riseDb: 1,
        peakMaskLo: peaks.lo,
        peakMaskHi: peaks.hi,
      });
    }
    expect(on).not.toHaveBeenCalledWith(67);
  });

  it('retriggers a shared chord tone after a dip on a new chord attack and resets chord window cleanly', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const peaks = bitMask([60, 64, 67]);
    const bright = bitMask([60, 64, 67]);
    const chordEv = {
      dominantMidi: 64,
      attackMidi: 64,
      peakDb: -30,
      riseDb: 12,
      chordAttack: true,
      peakMaskLo: peaks.lo,
      peakMaskHi: peaks.hi,
      brightMaskLo: bright.lo,
      brightMaskHi: bright.hi,
    };
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.95], [64, 0.96], [67, 0.94]]), thresholds, config, on, off, 0, chordEv);
    for (let i = 0; i < 6; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.85], [64, 0.88], [67, 0.82]]), thresholds, config, on, off, 0, {
        ...chordEv,
        attackMidi: -1,
        riseDb: 1,
        chordAttack: false,
      });
    }
    // Brief dip before next chord strike sharing midi 60
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.5], [64, 0.45], [67, 0.45]]), thresholds, config, on, off, 0, {
      ...chordEv,
      attackMidi: -1,
      riseDb: 0,
      chordAttack: false,
    });
    on.mockClear();
    off.mockClear();
    const nextPeaks = bitMask([60, 65, 69]);
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.8], [65, 0.95], [69, 0.95]]), thresholds, config, on, off, 0, {
      ...chordEv,
      dominantMidi: 65,
      attackMidi: 65,
      riseDb: 11,
      chordAttack: true,
      peakMaskLo: nextPeaks.lo,
      peakMaskHi: nextPeaks.hi,
      brightMaskLo: nextPeaks.lo,
      brightMaskHi: nextPeaks.hi,
      riseMaskLo: nextPeaks.lo,
      riseMaskHi: nextPeaks.hi,
    });
    expect(off).toHaveBeenCalledWith(60);
    expect(on.mock.calls.some((c) => c[0] === 60)).toBe(true);
    expect(tracker.chordWindow).toBe(86);
    resetPolyOnsetTracker(tracker);
    expect(tracker.chordWindow).toBe(0);
    expect(tracker.chordFromWide).toBe(false);
  });
});

describe('sustained note carry-over guard', () => {
  const bitMask = (midis: readonly number[]): { lo: number; hi: number } => {
    let lo = 0;
    let hi = 0;
    for (const m of midis) {
      if (m >= 32 && m < 64) lo |= 1 << (m & 31);
      else if (m >= 64 && m < 96) hi |= 1 << (m & 31);
    }
    return { lo, hi };
  };

  it.each([0, 1 << 0])('does not retrigger a held note on a brief wobble or dip without per-note attack (mask=%i)', (nextMask) => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const ev = { dominantMidi: 60, attackMidi: -1, peakDb: -40, riseDb: 0, riseMaskLo: 0, riseMaskHi: 0 };

    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.96]]), thresholds, config, on, off, 0, {
      ...ev,
      attackMidi: 60,
      riseDb: 10,
      riseMaskLo: bitMask([60]).lo,
    });
    for (let i = 0; i < 6; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.9]]), thresholds, config, on, off, 0, ev);
    }
    on.mockClear();
    off.mockClear();

    // Next question may turn the held pitch class into an expected note.
    // Brief probability wobbles / a single-frame dip must not count as a new strike.
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.55]]), thresholds, config, on, off, nextMask, ev);
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.25]]), thresholds, config, on, off, nextMask, ev);
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.97]]), thresholds, config, on, off, nextMask, ev);
    for (let i = 0; i < 12; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.92]]), thresholds, config, on, off, nextMask, ev);
    }
    expect(off).not.toHaveBeenCalled();
    expect(on).not.toHaveBeenCalled();
  });

  it.each([0, 1 << 0])('distinguishes short dropout from full release when acoustic evidence is absent (mask=%i)', (mask) => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);

    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.95]]), thresholds, config, on, off, mask);
    for (let i = 0; i < config.retriggerMinFrames; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.55]]), thresholds, config, on, off, mask);
    }
    on.mockClear();
    off.mockClear();

    // Fewer than releaseFrames below off is a dropout, not a release + restrike.
    for (let i = 0; i < config.releaseFrames - 1; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.2]]), thresholds, config, on, off, mask);
    }
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.96]]), thresholds, config, on, off, mask);
    expect(off).not.toHaveBeenCalled();
    expect(on).not.toHaveBeenCalled();

    // Stopping for >= releaseFrames emits noteOff, and the next strike emits noteOn.
    for (let i = 0; i < config.releaseFrames; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.1]]), thresholds, config, on, off, mask);
    }
    expect(off).toHaveBeenCalledWith(60);
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.95]]), thresholds, config, on, off, mask);
    expect(on).toHaveBeenCalledWith(60);
  });

  it.each([
    0,
    (1 << 0) | (1 << 4) | (1 << 7) | (1 << 11),
  ])('does not retrigger held shared tones when only other chord voices are struck (mask=%i)', (nextMask) => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const initialPeaks = bitMask([60, 64]);
    const initialBright = bitMask([60, 64]);
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.95], [64, 0.95]]), thresholds, config, on, off, 0, {
      dominantMidi: 60,
      attackMidi: 60,
      peakDb: -32,
      riseDb: 12,
      chordAttack: true,
      peakMaskLo: initialPeaks.lo,
      peakMaskHi: initialPeaks.hi,
      brightMaskLo: initialBright.lo,
      brightMaskHi: initialBright.hi,
      riseMaskLo: initialPeaks.lo,
      riseMaskHi: initialPeaks.hi,
    });
    for (let i = 0; i < 6; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.85], [64, 0.86]]), thresholds, config, on, off, 0, {
        dominantMidi: 60,
        attackMidi: -1,
        peakDb: -35,
        riseDb: 1,
        chordAttack: false,
        peakMaskLo: initialPeaks.lo,
        peakMaskHi: initialPeaks.hi,
        brightMaskLo: initialBright.lo,
        brightMaskHi: initialBright.hi,
        riseMaskLo: 0,
        riseMaskHi: 0,
      });
    }
    // Slight wobble on held voices sets recentDip.
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.58], [64, 0.59]]), thresholds, config, on, off, nextMask, {
      dominantMidi: 60,
      attackMidi: -1,
      peakDb: -36,
      riseDb: 0,
      chordAttack: false,
      peakMaskLo: initialPeaks.lo,
      peakMaskHi: initialPeaks.hi,
      brightMaskLo: initialBright.lo,
      brightMaskHi: initialBright.hi,
      riseMaskLo: 0,
      riseMaskHi: 0,
    });
    on.mockClear();
    off.mockClear();

    // Strike ONLY G4 (67) and B4 (71) while C4 (60) and E4 (64) keep ringing.
    const allPeaks = bitMask([60, 64, 67, 71]);
    const newRise = bitMask([67, 71]);
    for (let i = 0; i < 3; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.82], [64, 0.81], [67, 0.96], [71, 0.95]]), thresholds, config, on, off, nextMask, {
        dominantMidi: 67,
        attackMidi: i === 0 ? 67 : -1,
        peakDb: -28,
        riseDb: i === 0 ? 11 : 1,
        chordAttack: i === 0,
        peakMaskLo: allPeaks.lo,
        peakMaskHi: allPeaks.hi,
        brightMaskLo: allPeaks.lo,
        brightMaskHi: allPeaks.hi,
        riseMaskLo: i === 0 ? newRise.lo : 0,
        riseMaskHi: i === 0 ? newRise.hi : 0,
      });
    }

    expect(on.mock.calls.map((c) => c[0]).sort((a, b) => a - b)).toEqual([67, 71]);
    expect(off).not.toHaveBeenCalled();

    // Also guard the secondary chordWindow + riseDb >= 9 branch without chordAttack.
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.6], [64, 0.6], [67, 0.85], [71, 0.85]]), thresholds, config, on, off, nextMask, {
      dominantMidi: 67,
      attackMidi: -1,
      peakDb: -34,
      riseDb: 0,
      chordAttack: false,
      peakMaskLo: allPeaks.lo,
      peakMaskHi: allPeaks.hi,
      brightMaskLo: allPeaks.lo,
      brightMaskHi: allPeaks.hi,
      riseMaskLo: 0,
      riseMaskHi: 0,
    });
    on.mockClear();
    off.mockClear();
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.8], [64, 0.8], [67, 0.85], [71, 0.85]]), thresholds, config, on, off, nextMask, {
      dominantMidi: 67,
      attackMidi: -1,
      peakDb: -29,
      riseDb: 10,
      chordAttack: false,
      peakMaskLo: allPeaks.lo,
      peakMaskHi: allPeaks.hi,
      brightMaskLo: allPeaks.lo,
      brightMaskHi: allPeaks.hi,
      riseMaskLo: 0,
      riseMaskHi: 0,
    });
    expect(on).not.toHaveBeenCalled();
    expect(off).not.toHaveBeenCalled();
  });

  it('does not re-emit a dropped-out sustained chord tail even when expected or when another note rises', () => {
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const peaks = bitMask([60, 64]);
    const evBase = {
      dominantMidi: 64,
      attackMidi: -1,
      peakDb: -38,
      riseDb: 1,
      chordAttack: false,
      peakMaskLo: peaks.lo,
      peakMaskHi: peaks.hi,
      brightMaskLo: peaks.lo,
      brightMaskHi: peaks.hi,
      riseMaskLo: 0,
      riseMaskHi: 0,
    };
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.95], [64, 0.95]]), thresholds, config, on, off, 0, {
      ...evBase,
      attackMidi: 60,
      riseDb: 11,
      chordAttack: true,
      riseMaskLo: peaks.lo,
      riseMaskHi: peaks.hi,
    });
    // C4 (60) temporarily drops out for releaseFrames -> noteOff, releaseTail > 0.
    for (let i = 0; i < config.releaseFrames; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.1], [64, 0.9]]), thresholds, config, on, off, 0, evBase);
    }
    expect(off).toHaveBeenCalledWith(60);
    on.mockClear();
    off.mockClear();

    // Next question expects C4 (mask = 1 << 0). Fading tail reappears with NO per-note attack.
    for (let i = 0; i < 8; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.72], [64, 0.88]]), thresholds, config, on, off, 1 << 0, evBase);
    }
    // Another note (G4 = 67) is struck, lifting global riseDb without rising C4.
    const nextPeaks = bitMask([60, 64, 67]);
    const nextRise = bitMask([67]);
    for (let i = 0; i < 8; i += 1) {
      stepPolyOnsetTracker(tracker, stubLevels([[60, 0.82], [64, 0.85], [67, 0.95]]), thresholds, config, on, off, 1 << 0, {
        ...evBase,
        dominantMidi: 67,
        attackMidi: i === 0 ? 67 : -1,
        riseDb: i === 0 ? 9 : 1,
        chordAttack: i === 0,
        peakMaskLo: nextPeaks.lo,
        peakMaskHi: nextPeaks.hi,
        brightMaskLo: nextPeaks.lo,
        brightMaskHi: nextPeaks.hi,
        riseMaskLo: i === 0 ? nextRise.lo : 0,
        riseMaskHi: i === 0 ? nextRise.hi : 0,
      });
    }
    expect(on.mock.calls.filter((c) => c[0] === 60)).toEqual([]);
    expect(on.mock.calls.some((c) => c[0] === 67)).toBe(true);

    // A genuine re-strike on C4 (with per-note attack/rise) is accepted immediately.
    stepPolyOnsetTracker(tracker, stubLevels([[60, 0.95], [64, 0.85], [67, 0.85]]), thresholds, config, on, off, 1 << 0, {
      ...evBase,
      dominantMidi: 60,
      attackMidi: 60,
      riseDb: 9,
      peakMaskLo: nextPeaks.lo,
      peakMaskHi: nextPeaks.hi,
      riseMaskLo: bitMask([60]).lo,
    });
    expect(on.mock.calls.filter((c) => c[0] === 60)).toHaveLength(1);
  });
});

describe('sustained instrument repeats', () => {
  it('does not retrigger a held flute-like tone on a shallow dip, but accepts a clear reattack', () => {
    const { thresholds, config: pianoConfig } = scalePolyOnsetForSensitivity(3);
    const config = applyPolyOnsetInstrumentFamily(pianoConfig, 'sustained');
    const tracker = createPolyOnsetTracker();
    const on = vi.fn();
    const off = vi.fn();
    const push = (
      level: number,
      attackMidi = -1,
      clearAttackMidi = -1,
    ): void => {
      stepPolyOnsetTracker(
        tracker,
        stubLevels([[72, level]]),
        thresholds,
        config,
        on,
        off,
        0,
        { dominantMidi: 72, attackMidi, clearAttackMidi, peakDb: -40, riseDb: attackMidi === 72 ? 10 : 0 },
      );
    };

    push(0.96, 72, 72);
    for (let i = 0; i < 12; i += 1) push(0.94);
    push(0.55);
    push(0.95, 72, 72);
    expect(on).toHaveBeenCalledTimes(1);
    expect(off).not.toHaveBeenCalled();

    for (let i = 0; i < 12; i += 1) push(0.94);
    push(0.2);
    push(0.96, 72, 72);
    expect(off).toHaveBeenCalledWith(72);
    expect(on).toHaveBeenCalledTimes(2);
  });

  it('still allows a piano repeat after a moderate dip and matching attack', () => {
    const { thresholds, config } = scalePolyOnsetForSensitivity(3);
    const tracker = createPolyOnsetTracker();
    const events: number[] = [];
    const push = (level: number, attackMidi = -1): void => {
      stepPolyOnsetTracker(
        tracker,
        stubLevels([[60, level]]),
        thresholds,
        config,
        (note) => { events.push(note); },
        (note) => { events.push(-note); },
        0,
        { dominantMidi: 60, attackMidi, peakDb: -40, riseDb: attackMidi === 60 ? 10 : 0 },
      );
    };
    push(0.98, 60);
    for (let i = 0; i < 8; i += 1) push(0.95);
    push(0.4);
    push(0.99, 60);
    expect(events).toEqual([60, -60, 60]);
  });
});
