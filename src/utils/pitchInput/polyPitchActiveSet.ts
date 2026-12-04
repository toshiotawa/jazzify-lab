export const MIDI_PIANO_MIN = 21;
export const MIDI_PIANO_MAX = 108;

export const POLY_MIDI_COUNT = 128;

export const PITCH_PLEASE_PIANO_THRESHOLDS = Object.freeze({ on: 0.6, off: 0.36 });

export interface PolyOnsetThresholds {
  readonly on: number;
  readonly off: number;
}

export interface PolyOnsetTrackerConfig {
  /** この値以上なら 1 フレームで ON */
  readonly strongLevel: number;
  readonly fastConfirmFrames: number;
  readonly slowConfirmFrames: number;
  /** OFF 閾値を何フレーム連続下回ったら note-off するか */
  readonly releaseFrames: number;
  /** これより長く鳴っている隣は、後から来た音を抑えない */
  readonly neighborYoungFrames: number;
  /** 期待ピッチクラス用の ON しきい値 */
  readonly expectedOnLevel: number;
  /** 期待音の再打鍵: このフレーム数以上 ON 後に dip を認める */
  readonly retriggerMinFrames: number;
}

export const DEFAULT_POLY_ONSET_CONFIG: PolyOnsetTrackerConfig = Object.freeze({
  strongLevel: 0.9,
  fastConfirmFrames: 1,
  slowConfirmFrames: 2,
  releaseFrames: 5,
  neighborYoungFrames: 2,
  expectedOnLevel: 0.45,
  retriggerMinFrames: 3,
});

const clampThreshold = (value: number, min: number, max: number): number => (
  Math.max(min, Math.min(max, value))
);

export interface ScaledPolyOnset {
  readonly thresholds: PolyOnsetThresholds;
  readonly config: PolyOnsetTrackerConfig;
}

/** 感度 1–10。5 が既定（現行の 0.6/0.36 と同じ）。高いほど弱い確率でも ON する。 */
export const scalePolyOnsetForSensitivity = (
  sensitivity: number,
  baseThresholds: PolyOnsetThresholds = PITCH_PLEASE_PIANO_THRESHOLDS,
  baseConfig: PolyOnsetTrackerConfig = DEFAULT_POLY_ONSET_CONFIG,
): ScaledPolyOnset => {
  const level = Math.max(1, Math.min(10, Math.round(sensitivity)));
  const delta = level - 5;
  const on = clampThreshold(baseThresholds.on - delta * 0.05, 0.2, 0.95);
  const off = clampThreshold(baseThresholds.off - delta * 0.032, 0.1, on - 0.01);
  const expectedOnLevel = clampThreshold(
    baseConfig.expectedOnLevel - delta * 0.034,
    off + 0.01,
    on - 0.01,
  );
  const strongDrop = Math.max(0, level - 5) * 0.03;
  const strongLevel = clampThreshold(
    baseConfig.strongLevel - strongDrop,
    expectedOnLevel + 0.01,
    0.95,
  );
  return {
    thresholds: { on, off },
    config: {
      ...baseConfig,
      expectedOnLevel,
      strongLevel,
    },
  };
};

export const createPolyMidiMask = (): Uint8Array => new Uint8Array(POLY_MIDI_COUNT);

export const fillLevelsFromPitchPleaseProbs = (
  levelOut: Float32Array,
  probs: Float32Array | readonly number[] | null,
): void => {
  levelOut.fill(0);
  if (!probs) return;
  const count = Math.min(probs.length, MIDI_PIANO_MAX - MIDI_PIANO_MIN + 1);
  for (let i = 0; i < count; i += 1) {
    levelOut[MIDI_PIANO_MIN + i] = probs[i];
  }
};

export interface PolyOnsetTracker {
  readonly emitted: Uint8Array;
  readonly confirmFrames: Int32Array;
  readonly releaseFrames: Int32Array;
  readonly framesSinceOn: Int32Array;
  readonly dipped: Uint8Array;
}

export const createPolyOnsetTracker = (): PolyOnsetTracker => ({
  emitted: createPolyMidiMask(),
  confirmFrames: new Int32Array(POLY_MIDI_COUNT),
  releaseFrames: new Int32Array(POLY_MIDI_COUNT),
  framesSinceOn: new Int32Array(POLY_MIDI_COUNT),
  dipped: createPolyMidiMask(),
});

export const resetPolyOnsetTracker = (tracker: PolyOnsetTracker): void => {
  tracker.emitted.fill(0);
  tracker.confirmFrames.fill(0);
  tracker.releaseFrames.fill(0);
  tracker.framesSinceOn.fill(0);
  tracker.dipped.fill(0);
};

const isExpectedPitchClass = (midi: number, expectedPitchClassMask: number): boolean => {
  if (expectedPitchClassMask === 0 || midi < MIDI_PIANO_MIN || midi > MIDI_PIANO_MAX) {
    return false;
  }
  const pitchClass = ((midi % 12) + 12) % 12;
  return (expectedPitchClassMask & (1 << pitchClass)) !== 0;
};

const neighborSuppressesOnset = (
  midi: number,
  level: number,
  levels: Float32Array,
  thresholds: PolyOnsetThresholds,
  tracker: PolyOnsetTracker,
  config: PolyOnsetTrackerConfig,
): boolean => {
  for (const delta of [-1, 1] as const) {
    const neighbor = midi + delta;
    if (neighbor < MIDI_PIANO_MIN || neighbor > MIDI_PIANO_MAX) continue;
    const neighborLevel = levels[neighbor];
    if (neighborLevel < thresholds.on) continue;
    const neighborStronger = delta < 0 ? neighborLevel >= level : neighborLevel > level;
    if (!neighborStronger) continue;
    const neighborEstablished = tracker.emitted[neighbor] === 1
      && tracker.framesSinceOn[neighbor] > config.neighborYoungFrames;
    if (neighborEstablished) continue;
    return true;
  }
  return false;
};

/** 鍵ごとの確率レベルを打鍵・離鍵保持で note on/off にする。 */
export const stepPolyOnsetTracker = (
  tracker: PolyOnsetTracker,
  levels: Float32Array,
  thresholds: PolyOnsetThresholds,
  config: PolyOnsetTrackerConfig,
  onNoteOn: (midi: number) => void,
  onNoteOff: (midi: number) => void,
  expectedPitchClassMask = 0,
): void => {
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    if (tracker.emitted[midi] === 1) {
      tracker.framesSinceOn[midi] += 1;
    }
  }

  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    const level = levels[midi];
    const expected = isExpectedPitchClass(midi, expectedPitchClassMask);

    if (tracker.emitted[midi] !== 1) {
      const onThreshold = expected ? config.expectedOnLevel : thresholds.on;
      if (level < onThreshold) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (neighborSuppressesOnset(midi, level, levels, thresholds, tracker, config)) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      tracker.confirmFrames[midi] += 1;
      const required = level >= config.strongLevel
        ? config.fastConfirmFrames
        : config.slowConfirmFrames;
      if (tracker.confirmFrames[midi] < required) continue;
      tracker.emitted[midi] = 1;
      tracker.confirmFrames[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      onNoteOn(midi);
      continue;
    }

    if (
      expected
      && tracker.framesSinceOn[midi] >= config.retriggerMinFrames
      && level < thresholds.off
    ) {
      tracker.dipped[midi] = 1;
    }
    if (expected && tracker.dipped[midi] === 1 && level >= config.strongLevel) {
      tracker.emitted[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.confirmFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      onNoteOff(midi);
      tracker.emitted[midi] = 1;
      tracker.framesSinceOn[midi] = 0;
      onNoteOn(midi);
      continue;
    }

    if (level >= thresholds.off) {
      tracker.releaseFrames[midi] = 0;
      continue;
    }
    tracker.releaseFrames[midi] += 1;
    if (tracker.releaseFrames[midi] < config.releaseFrames) continue;
    tracker.emitted[midi] = 0;
    tracker.releaseFrames[midi] = 0;
    tracker.confirmFrames[midi] = 0;
    tracker.framesSinceOn[midi] = 0;
    tracker.dipped[midi] = 0;
    onNoteOff(midi);
  }
};

export const releasePolyMidiMask = (
  mask: Uint8Array,
  onNoteOff: (midi: number) => void,
): void => {
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    if (mask[midi] !== 1) continue;
    mask[midi] = 0;
    onNoteOff(midi);
  }
};

/** 診断用: 0.1 以上の鍵を [midi, prob×100] の配列に圧縮する。 */
export const snapshotPolyLevelsForDiagnostics = (
  levels: Float32Array,
  minLevel = 0.1,
): number[][] => {
  const out: number[][] = [];
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    const level = levels[midi];
    if (level < minLevel) continue;
    out.push([midi, Math.round(level * 100)]);
  }
  return out;
};
