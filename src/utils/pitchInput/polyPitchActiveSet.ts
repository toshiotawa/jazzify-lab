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

const POLY_SENSITIVITY_RECOMMENDED = 3;
const POLY_SENSITIVITY_MAX = 5;
const POLY_SENSITIVITY_PERMISSIVE_ON = 0.43152;
const POLY_SENSITIVITY_PERMISSIVE_OFF = 0.24984;
const POLY_SENSITIVITY_PERMISSIVE_EXPECTED = 0.3204;
const POLY_SENSITIVITY_PERMISSIVE_STRONG = 0.69264;
const HARMONIC_GHOST_FUNDAMENTAL_MAX_MIDI = 55;
const HARMONIC_GHOST_FUNDAMENTAL_LEVEL = 0.75;
const HARMONIC_GHOST_HIGH_MIDI = 76;
const HARMONIC_GHOST_SEMITONE_SPAN = 36;
const HARMONIC_GHOST_HIGH_MAX_LEVEL = 0.78;
const smoothstep01 = (t: number): number => {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
};

/** 感度 1–5。3 がおすすめ・既定（旧 5 相当）。5 が最大（旧 8 相当）。 */
export const scalePolyOnsetForSensitivity = (
  sensitivity: number,
  baseThresholds: PolyOnsetThresholds = PITCH_PLEASE_PIANO_THRESHOLDS,
  baseConfig: PolyOnsetTrackerConfig = DEFAULT_POLY_ONSET_CONFIG,
): ScaledPolyOnset => {
  const safeSensitivity = Number.isFinite(sensitivity) ? sensitivity : POLY_SENSITIVITY_RECOMMENDED;
  const level = Math.max(1, Math.min(POLY_SENSITIVITY_MAX, Math.round(safeSensitivity)));
  let on: number;
  let off: number;
  let expectedOnLevel: number;
  let strongLevel: number;
  if (level <= POLY_SENSITIVITY_RECOMMENDED) {
    const delta = (level - POLY_SENSITIVITY_RECOMMENDED) * 2;
    on = clampThreshold(baseThresholds.on - delta * 0.05, 0.2, 0.95);
    off = clampThreshold(baseThresholds.off - delta * 0.032, 0.1, on - 0.01);
    expectedOnLevel = clampThreshold(
      baseConfig.expectedOnLevel - delta * 0.034,
      off + 0.01,
      on - 0.01,
    );
    strongLevel = baseConfig.strongLevel;
  } else {
    const eased = smoothstep01(
      (level - POLY_SENSITIVITY_RECOMMENDED) / (POLY_SENSITIVITY_MAX - POLY_SENSITIVITY_RECOMMENDED),
    );
    on = clampThreshold(
      baseThresholds.on + eased * (POLY_SENSITIVITY_PERMISSIVE_ON - baseThresholds.on),
      0.28,
      0.95,
    );
    off = clampThreshold(
      baseThresholds.off + eased * (POLY_SENSITIVITY_PERMISSIVE_OFF - baseThresholds.off),
      0.15,
      on - 0.01,
    );
    expectedOnLevel = clampThreshold(
      baseConfig.expectedOnLevel
        + eased * (POLY_SENSITIVITY_PERMISSIVE_EXPECTED - baseConfig.expectedOnLevel),
      off + 0.01,
      on - 0.01,
    );
    strongLevel = clampThreshold(
      baseConfig.strongLevel
        + eased * (POLY_SENSITIVITY_PERMISSIVE_STRONG - baseConfig.strongLevel),
      expectedOnLevel + 0.01,
      0.95,
    );
  }
  return {
    thresholds: { on, off },
    config: {
      ...baseConfig,
      expectedOnLevel,
      strongLevel,
      slowConfirmFrames: baseConfig.slowConfirmFrames,
    },
  };
};

const isExpectedPitchClass = (midi: number, expectedPitchClassMask: number): boolean => {
  if (expectedPitchClassMask === 0 || midi < MIDI_PIANO_MIN || midi > MIDI_PIANO_MAX) {
    return false;
  }
  const pitchClass = ((midi % 12) + 12) % 12;
  return (expectedPitchClassMask & (1 << pitchClass)) !== 0;
};

const HARMONIC_GHOST_FUNDAMENTAL_ONSET_MAX_FRAMES = 2;

const harmonicGhostSuppressesOnset = (
  midi: number,
  level: number,
  levels: Float32Array,
  tracker: PolyOnsetTracker,
  expectedPitchClassMask: number,
  onThreshold: number,
): boolean => {
  const fundamentalLevelGate = Math.max(HARMONIC_GHOST_FUNDAMENTAL_LEVEL, onThreshold);
  if (isExpectedPitchClass(midi, expectedPitchClassMask)) {
    return false;
  }
  if (midi < HARMONIC_GHOST_HIGH_MIDI || level >= HARMONIC_GHOST_HIGH_MAX_LEVEL) {
    return false;
  }
  for (
    let fundamental = MIDI_PIANO_MIN;
    fundamental <= HARMONIC_GHOST_FUNDAMENTAL_MAX_MIDI;
    fundamental += 1
  ) {
    if (levels[fundamental] < fundamentalLevelGate) continue;
    const lowOnsetFresh = tracker.emitted[fundamental] !== 1
      || tracker.framesSinceOn[fundamental] <= HARMONIC_GHOST_FUNDAMENTAL_ONSET_MAX_FRAMES;
    if (!lowOnsetFresh) continue;
    if (midi - fundamental < HARMONIC_GHOST_SEMITONE_SPAN) continue;
    return true;
  }
  return false;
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
  readonly recentDip: Uint8Array;
  readonly releaseTail: Uint8Array;
  readonly harmonicCandidate: Uint8Array;
}

export const createPolyOnsetTracker = (): PolyOnsetTracker => ({
  emitted: createPolyMidiMask(),
  confirmFrames: new Int32Array(POLY_MIDI_COUNT),
  releaseFrames: new Int32Array(POLY_MIDI_COUNT),
  framesSinceOn: new Int32Array(POLY_MIDI_COUNT),
  dipped: createPolyMidiMask(),
  recentDip: createPolyMidiMask(),
  releaseTail: createPolyMidiMask(),
  harmonicCandidate: createPolyMidiMask(),
});

export const resetPolyOnsetTracker = (tracker: PolyOnsetTracker): void => {
  tracker.emitted.fill(0);
  tracker.confirmFrames.fill(0);
  tracker.releaseFrames.fill(0);
  tracker.framesSinceOn.fill(0);
  tracker.dipped.fill(0);
  tracker.recentDip.fill(0);
  tracker.releaseTail.fill(0);
  tracker.harmonicCandidate.fill(0);
};

const neighborSuppressesOnset = (
  midi: number,
  level: number,
  levels: Float32Array,
  thresholds: PolyOnsetThresholds,
  tracker: PolyOnsetTracker,
  config: PolyOnsetTrackerConfig,
): boolean => {
  for (let delta = -1; delta <= 1; delta += 2) {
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

// A weaker simultaneous octave or twelfth often comes from the same attack.
// Wait for persistence, allowing real octave chords and later independent notes.
const competingHarmonic = (midi: number, level: number, levels: Float32Array): boolean => {
  const lowerGate = Math.max(0.75, level - 0.12);
  const upperGate = Math.max(0.78, level + 0.12);
  return levels[midi - 12] >= lowerGate || levels[midi - 19] >= lowerGate
    || levels[midi + 12] >= upperGate || levels[midi + 19] >= upperGate;
};

const isYoungStrike = (other: number, levels: Float32Array, tracker: PolyOnsetTracker,
  config: PolyOnsetTrackerConfig): boolean => levels[other] >= 0.5
  && (tracker.emitted[other] !== 1 || tracker.framesSinceOn[other] <= config.neighborYoungFrames);

type NoteOnHandler = (midi: number, verifiedAttackDb?: number, clearAttack?: boolean) => void;

const emitOnset = (
  onNoteOn: NoteOnHandler,
  midi: number,
  verifiedAttackDb: number | undefined,
  clearAttack: boolean,
): void => {
  if (verifiedAttackDb === undefined) onNoteOn(midi);
  else if (clearAttack) onNoteOn(midi, verifiedAttackDb, true);
  else onNoteOn(midi, verifiedAttackDb);
};

/** 鍵ごとの確率レベルを打鍵・離鍵保持で note on/off にする。 */
export const stepPolyOnsetTracker = (
  tracker: PolyOnsetTracker,
  levels: Float32Array,
  thresholds: PolyOnsetThresholds,
  config: PolyOnsetTrackerConfig,
  onNoteOn: NoteOnHandler,
  onNoteOff: (midi: number) => void,
  expectedPitchClassMask = 0,
  evidence?: {
    readonly attackMidi?: number;
    readonly peakDb?: number;
    readonly dominantMidi?: number;
    readonly repeatMidi?: number;
    readonly clearAttackMidi?: number;
    readonly repeatBlocked?: boolean;
  },
): void => {
  const audible = (evidence?.peakDb ?? 0) >= -76;
  const attackMidi = evidence?.attackMidi ?? -1;
  const dominant = evidence?.dominantMidi;
  let strongKeys = 0;
  let candidateKeys = 0;
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    if (levels[midi] >= 0.75) strongKeys += 1;
    if (levels[midi] >= thresholds.on) candidateKeys += 1;
    if (tracker.releaseTail[midi] > 0) tracker.releaseTail[midi] -= 1;
    if (tracker.emitted[midi] === 1) {
      tracker.framesSinceOn[midi] += 1;
    }
  }

  // Several confident keys can coexist in a chord. The global spectral
  // maximum is not reliable evidence against its other voices.
  const checkDominance = dominant !== undefined && strongKeys < 3;
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    const level = audible && Number.isFinite(levels[midi])
      ? levels[midi] : 0;
    const attacked = Math.abs(attackMidi - midi) <= 0.7;
    const expected = isExpectedPitchClass(midi, expectedPitchClassMask);

    if (tracker.emitted[midi] !== 1) {
      const onThreshold = expected ? config.expectedOnLevel : thresholds.on;
      // A corroborated attack can bridge one marginal frame. Still require
      // a full-threshold observation before starting a new note.
      const marginal = attacked && level >= onThreshold - 0.1 && level >= 0.5;
      // After a drop-out, a fading note can reappear for many frames.
      // Do not turn that quiet tail into another key press.
      const quietTail = checkDominance && tracker.releaseTail[midi] > 0
        && !attacked && (evidence?.peakDb ?? 0) < -60;
      if (quietTail || (level < onThreshold && !marginal)) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (neighborSuppressesOnset(midi, level, levels, thresholds, tracker, config)) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (harmonicGhostSuppressesOnset(
        midi,
        level,
        levels,
        tracker,
        expectedPitchClassMask,
        thresholds.on,
      )) {
        tracker.confirmFrames[midi] = 0;
        continue;
      }
      if (level < onThreshold) {
        tracker.harmonicCandidate[midi] = 0;
        tracker.confirmFrames[midi] = 1;
        continue;
      }
      // Keep the harmonic check for the whole candidate, even if the
      // fundamental fades a frame before its overtone.
      if (tracker.confirmFrames[midi] === 0) tracker.harmonicCandidate[midi] = 0;
      // A weaker subharmonic arriving *after* the dominant attack must
      // not disqualify the original note during its second confirmation.
      const leadingAttack = attacked && dominant === midi && tracker.confirmFrames[midi] > 0
        && level >= 0.75 && level > levels[midi - 12] && level > levels[midi - 19]
        && level > levels[midi + 12] && level > levels[midi + 19];
      if (!leadingAttack && competingHarmonic(midi, level, levels)) tracker.harmonicCandidate[midi] = 1;
      tracker.confirmFrames[midi] += 1;
      let required = level >= config.strongLevel ? config.fastConfirmFrames : config.slowConfirmFrames;
      // Quiet adjacent candidates can briefly reverse order on the first frame.
      if (required < 2 && (evidence?.peakDb ?? 0) < -60
        && ((levels[midi - 1] >= thresholds.on && tracker.emitted[midi - 1] !== 1)
          || (levels[midi + 1] >= thresholds.on && tracker.emitted[midi + 1] !== 1))) {
        required = 2;
      }
      const resolvedBass = attacked && dominant === midi + 12 && level >= 0.8
        && level >= levels[midi + 12] + 0.25;
      if (tracker.harmonicCandidate[midi] === 1) required = Math.max(required, resolvedBass ? 2 : 4);
      // In the WASM path give short uncorroborated peaks time to settle.
      // Keep sustained chord voices even when another key is louder.
      if (dominant !== undefined && !attacked && dominant !== midi) {
        // A burst of guesses over an unrelated, sustained spectral peak
        // can look like a chord. Let it settle before emitting its voices.
        const ambiguous = strongKeys >= 3 && attackMidi < 0 && (evidence?.peakDb ?? 0) < -50
          && levels[dominant] < thresholds.on;
        required = Math.max(required, ambiguous ? 5 : 3);
      }
      if (checkDominance && !attacked) {
        const supportedBass = dominant - midi === 12 || dominant - midi === 19;
        if (tracker.releaseTail[midi] > 0 || (dominant !== midi && !supportedBass && level < 0.9)) {
          required = Math.max(required, 6);
        }
      }
      if (checkDominance && tracker.harmonicCandidate[midi] === 1
        && (levels[midi - 12] >= 0.75 || levels[midi - 19] >= 0.75)) required = Math.max(required, 6);
      if ((evidence?.peakDb ?? 0) < -60 && attackMidi < 0) required = Math.max(required, 5);
      if (tracker.confirmFrames[midi] < required) continue;
      tracker.emitted[midi] = 1;
      tracker.confirmFrames[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      tracker.recentDip[midi] = 0;
      emitOnset(onNoteOn, midi, attacked && level >= 0.75 ? evidence?.peakDb : undefined,
        evidence?.clearAttackMidi === midi && level >= 0.8 && strongKeys === 1);
      continue;
    }

    if (
      expected
      && tracker.framesSinceOn[midi] >= config.retriggerMinFrames
      && level < thresholds.off
    ) {
      tracker.dipped[midi] = 1;
    }
    // At 160 BPM a sixteenth lasts ~8 hops. A dip alone can be vibrato or
    // model jitter. Require a matching acoustic attack for unprompted repeats.
    if (level < 0.65) tracker.recentDip[midi] = 5;
    else if (tracker.recentDip[midi] > 0) tracker.recentDip[midi] -= 1;
    // With a ringing fundamental, a fresh upper partial can replace the
    // dip only for a single, unambiguous note.
    const renewedPartial = evidence?.repeatMidi === midi && strongKeys <= 1;
    const clearRepeat = evidence?.clearAttackMidi === midi && strongKeys <= 1
      && tracker.recentDip[midi] > 0;
    // A quiet repeat needs its own clear spectral attack and no other candidate.
    const isolatedClearRepeat = clearRepeat && strongKeys === 0 && candidateKeys === 1
      && level >= Math.max(0.7, thresholds.on) && dominant === midi
      && (midi + 12 > MIDI_PIANO_MAX || levels[midi + 12] < POLY_SENSITIVITY_PERMISSIVE_OFF)
      && (midi + 19 > MIDI_PIANO_MAX || levels[midi + 19] < POLY_SENSITIVITY_PERMISSIVE_OFF);
    const repeatAttack = (renewedPartial || (attacked && tracker.recentDip[midi] > 0))
      && tracker.framesSinceOn[midi] >= 6 && level >= Math.max(isolatedClearRepeat ? 0.7 : clearRepeat ? 0.75 : 0.85, thresholds.on)
      && !competingHarmonic(midi, level, levels);
    const expectedRepeat = expected && tracker.dipped[midi] === 1 && level >= config.strongLevel
      && (evidence?.attackMidi === undefined || (attacked && tracker.framesSinceOn[midi] >= 6));
    // A new octave or neighbouring note can lift the RMS of a fading key.
    const competingStrike = (repeatAttack || expectedRepeat) && (dominant !== undefined || renewedPartial)
      && (isYoungStrike(midi + 12, levels, tracker, config) || isYoungStrike(midi + 19, levels, tracker, config)
        || isYoungStrike(midi - 1, levels, tracker, config) || isYoungStrike(midi + 1, levels, tracker, config));
    if ((repeatAttack || expectedRepeat) && !competingStrike && !evidence?.repeatBlocked) {
      tracker.recentDip[midi] = 0;
      tracker.emitted[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.confirmFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      onNoteOff(midi);
      tracker.emitted[midi] = 1;
      tracker.framesSinceOn[midi] = 0;
      emitOnset(onNoteOn, midi, (attacked && level >= 0.75) || renewedPartial || isolatedClearRepeat
        ? evidence?.peakDb : undefined,
        isolatedClearRepeat || (evidence?.clearAttackMidi === midi && strongKeys === 1
          && level >= 0.75 && (level >= 0.8 || clearRepeat)));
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
    tracker.releaseTail[midi] = 86; // ~1 second at the 256 / 22050 model hop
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
