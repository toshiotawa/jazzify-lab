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
  /** 同音再発音までの最小 ON フレーム。ピアノ既定は 6。 */
  readonly repeatMinFrames: number;
  /** このレベル未満を再発音用の dip とみなす。ピアノ既定は 0.65。 */
  readonly repeatDipLevel: number;
  /** 倍音の再上昇だけで再発音してよいか。ピアノ既定は true。 */
  readonly allowPartialRepeat: boolean;
  /** 再発音に clearAttack を要求するか。ピアノ既定は false。 */
  readonly requireClearRepeat: boolean;
}

export const DEFAULT_POLY_ONSET_CONFIG: PolyOnsetTrackerConfig = Object.freeze({
  strongLevel: 0.9,
  fastConfirmFrames: 1,
  slowConfirmFrames: 2,
  releaseFrames: 5,
  neighborYoungFrames: 2,
  expectedOnLevel: 0.45,
  retriggerMinFrames: 3,
  repeatMinFrames: 6,
  repeatDipLevel: 0.65,
  allowPartialRepeat: true,
  requireClearRepeat: false,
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
  readonly recentRise: Uint8Array;
  readonly releaseTail: Uint8Array;
  readonly harmonicCandidate: Uint8Array;
  chordWindow: number;
  chordFromWide: boolean;
}

export const createPolyOnsetTracker = (): PolyOnsetTracker => ({
  emitted: createPolyMidiMask(),
  confirmFrames: new Int32Array(POLY_MIDI_COUNT),
  releaseFrames: new Int32Array(POLY_MIDI_COUNT),
  framesSinceOn: new Int32Array(POLY_MIDI_COUNT),
  dipped: createPolyMidiMask(),
  recentDip: createPolyMidiMask(),
  recentRise: createPolyMidiMask(),
  releaseTail: createPolyMidiMask(),
  harmonicCandidate: createPolyMidiMask(),
  chordWindow: 0,
  chordFromWide: false,
});

export const resetPolyOnsetTracker = (tracker: PolyOnsetTracker): void => {
  tracker.emitted.fill(0);
  tracker.confirmFrames.fill(0);
  tracker.releaseFrames.fill(0);
  tracker.framesSinceOn.fill(0);
  tracker.dipped.fill(0);
  tracker.recentDip.fill(0);
  tracker.recentRise.fill(0);
  tracker.releaseTail.fill(0);
  tracker.harmonicCandidate.fill(0);
  tracker.chordWindow = 0;
  tracker.chordFromWide = false;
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

const hasMidiBit = (lo: number, hi: number, midi: number): boolean => (
  midi >= 32 && midi < 96 && ((((midi < 64 ? lo : hi) >>> (midi & 31)) & 1) !== 0)
);

const levelAt = (levels: Float32Array, midi: number): number => (
  midi >= MIDI_PIANO_MIN && midi <= MIDI_PIANO_MAX ? levels[midi] : 0
);

const isEmitted = (tracker: PolyOnsetTracker, midi: number): boolean => (
  midi >= MIDI_PIANO_MIN && midi <= MIDI_PIANO_MAX && tracker.emitted[midi] === 1
);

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
    readonly riseDb?: number;
    readonly dominantMidi?: number;
    readonly repeatMidi?: number;
    readonly clearAttackMidi?: number;
    readonly repeatBlocked?: boolean;
    readonly chordAttack?: boolean;
    readonly wideChord?: boolean;
    readonly peakMaskLo?: number;
    readonly peakMaskHi?: number;
    readonly brightMaskLo?: number;
    readonly brightMaskHi?: number;
    readonly riseMaskLo?: number;
    readonly riseMaskHi?: number;
  },
): void => {
  const audible = (evidence?.peakDb ?? 0) >= -76;
  const attackMidi = evidence?.attackMidi ?? -1;
  const dominant = evidence?.dominantMidi;
  const riseDb = evidence?.riseDb;
  const peakMaskLo = evidence?.peakMaskLo ?? 0;
  const peakMaskHi = evidence?.peakMaskHi ?? 0;
  const brightMaskLo = evidence?.brightMaskLo ?? 0;
  const brightMaskHi = evidence?.brightMaskHi ?? 0;
  const riseMaskLo = evidence?.riseMaskLo ?? 0;
  const riseMaskHi = evidence?.riseMaskHi ?? 0;
  const hasPerNoteRise = evidence?.riseMaskLo !== undefined || evidence?.riseMaskHi !== undefined;
  let strongKeys = 0;
  let candidateKeys = 0;
  let held = 0;
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    if (levels[midi] >= 0.75) strongKeys += 1;
    if (levels[midi] >= thresholds.on) candidateKeys += 1;
    if (tracker.releaseTail[midi] > 0) tracker.releaseTail[midi] -= 1;
    if (tracker.recentRise[midi] > 0) tracker.recentRise[midi] -= 1;
    if (tracker.emitted[midi] === 1) {
      held += 1;
      tracker.framesSinceOn[midi] += 1;
    }
  }

  if (evidence?.chordAttack) {
    tracker.chordWindow = 86;
    tracker.chordFromWide = false;
  } else if (tracker.chordWindow > 0) {
    tracker.chordWindow -= 1;
    if (held < 2 && candidateKeys <= 1 && tracker.chordWindow < 80) {
      tracker.chordWindow = 0;
    }
    if (tracker.chordWindow === 0) {
      tracker.chordFromWide = false;
    }
  }
  if (evidence?.wideChord && held >= 2 && tracker.chordWindow === 0) {
    tracker.chordWindow = 48;
    tracker.chordFromWide = true;
  }
  const chord = tracker.chordWindow > 0;
  const fresh = tracker.chordWindow >= 70;

  // Several confident keys can coexist in a chord. The global spectral
  // maximum is not reliable evidence against its other voices.
  const checkDominance = dominant !== undefined && strongKeys < 3;
  for (let midi = MIDI_PIANO_MIN; midi <= MIDI_PIANO_MAX; midi += 1) {
    const level = audible && Number.isFinite(levels[midi])
      ? levels[midi] : 0;
    const attacked = Math.abs(attackMidi - midi) <= 0.7;
    const expected = isExpectedPitchClass(midi, expectedPitchClassMask);
    const up = hasMidiBit(riseMaskLo, riseMaskHi, midi);
    const supported = hasMidiBit(peakMaskLo, peakMaskHi, midi);
    const octavePeak = midi >= 32 && midi < 84 && hasMidiBit(peakMaskLo, peakMaskHi, midi + 12);

    if (tracker.emitted[midi] !== 1) {
      if (up || attacked) tracker.recentRise[midi] = 4;
      const hasNoteRise = up || attacked || tracker.recentRise[midi] > 0;
      const lower12 = levelAt(levels, midi - 12);
      const lower19 = levelAt(levels, midi - 19);
      const lower24 = levelAt(levels, midi - 24);
      const upper12 = levelAt(levels, midi + 12);
      const upper19 = levelAt(levels, midi + 19);
      const lowRise = riseDb !== undefined && riseDb < 4;
      const lower = isEmitted(tracker, midi - 12)
        || isEmitted(tracker, midi - 19)
        || isEmitted(tracker, midi - 24)
        || lower12 >= 0.5
        || lower19 >= 0.55
        || (!octavePeak && !up && lowRise && (lower12 >= 0.4 || lower19 >= 0.45));
      const bright = hasMidiBit(brightMaskLo, brightMaskHi, midi);
      const upper = upper12 >= 0.55 || upper19 >= 0.65;
      const fifthPeak = midi >= 32 && midi < 77 && hasMidiBit(peakMaskLo, peakMaskHi, midi + 19);
      const bass = octavePeak && fifthPeak && midi <= 59;
      const shadow = (
        (isEmitted(tracker, midi + 12) && upper12 > 0.75)
        || (upper12 >= 0.9 && upper12 - level >= 0.15)
      ) && !attacked && level < 0.9;
      const assist = fresh
        && (supported || (bass && level >= 0.43))
        && !lower
        && !shadow
        && (!upper || bright || level >= 0.86 || (bass && upper12 < 0.65 && level >= 0.51))
        && candidateKeys >= 1
        && !expected;
      const stack = fresh
        && supported
        && octavePeak
        && isEmitted(tracker, midi - 12)
        && upper12 >= 0.35
        && lower12 >= 0.4;
      const onThreshold = expected
        ? config.expectedOnLevel
        : (assist || stack)
          ? Math.min(Math.max(0.4, thresholds.on - 0.2), thresholds.on)
          : thresholds.on;
      // A corroborated attack can bridge one marginal frame. Still require
      // a full-threshold observation before starting a new note.
      const marginal = attacked && level >= onThreshold - 0.1 && level >= 0.5;
      // After a drop-out, a fading note can reappear for many frames.
      // Do not turn that quiet tail into another key press.
      const staleChord = chord
        && tracker.releaseTail[midi] > 0
        && !hasNoteRise
        && (lowRise || hasPerNoteRise);
      const quietTail = checkDominance && tracker.releaseTail[midi] > 0
        && !attacked && (evidence?.peakDb ?? 0) < -60;
      if (staleChord || quietTail || (level < onThreshold && !marginal)) {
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
        && level >= 0.75 && level > lower12 && level > lower19
        && level > upper12 && level > upper19;
      if (!leadingAttack && competingHarmonic(midi, level, levels)) tracker.harmonicCandidate[midi] = 1;
      tracker.confirmFrames[midi] += 1;
      let required = level >= config.strongLevel ? config.fastConfirmFrames : config.slowConfirmFrames;
      const resolvedBass = attacked && dominant === midi + 12 && level >= 0.8
        && level >= upper12 + 0.25;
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
        && (lower12 >= 0.75 || lower19 >= 0.75)) required = Math.max(required, 6);
      if ((evidence?.peakDb ?? 0) < -60 && attackMidi < 0) required = Math.max(required, 5);
      if (!expected && dominant !== undefined) {
        const octave = isEmitted(tracker, midi - 12);
        if (chord && !(dominant === midi && up && level >= 0.8 && riseDb !== undefined && riseDb >= 8)) {
          if (
            isEmitted(tracker, midi - 19)
            && !attacked
            && !octavePeak
            && !up
            && level < 0.75
            && lowRise
          ) {
            if (tracker.framesSinceOn[midi - 19] >= 6) {
              tracker.confirmFrames[midi] = 0;
              continue;
            }
            required = Math.max(required, 6);
          }
          if (stack && tracker.confirmFrames[midi] >= 3) required = 3;
          if (
            (
              ((isEmitted(tracker, midi - 24) || lower24 > 0.6) && level < 0.88)
              || (octave && (isEmitted(tracker, midi - 19) || lower19 >= 0.4) && level < 0.9)
            )
            && !stack
          ) {
            tracker.confirmFrames[midi] = 0;
            continue;
          }
          if (shadow) {
            required = Math.max(required, 5);
            if (!bright && level < 0.85) {
              tracker.confirmFrames[midi] = 0;
              continue;
            }
          }
          if (octave && !stack && (!attacked || level < 0.8) && (level < 0.85 || !octavePeak)) {
            required = Math.max(required, octavePeak ? 5 : 8);
            if (!octavePeak && level < 0.87 && tracker.framesSinceOn[midi - 12] >= 6) {
              tracker.confirmFrames[midi] = 0;
              continue;
            }
          }
          if (
            !fresh
            && !up
            && !attacked
            && riseDb !== undefined && riseDb < 5
            && held > 0
            && level < 0.94
            && (
              lower
              || tracker.releaseTail[midi] > 0
              || (!bass && (!supported || !tracker.chordFromWide || tracker.chordWindow < 35))
            )
          ) {
            tracker.confirmFrames[midi] = 0;
            continue;
          }
          if (!tracker.chordFromWide && octave && octavePeak && supported && level > 0.78) {
            required = Math.min(required, 4);
          }
          if (assist) {
            required = Math.min(required, level >= 0.87 && strongKeys >= 3 ? 1 : level >= 0.52 ? 2 : 3);
          }
        }
      }
      if (tracker.confirmFrames[midi] < required) continue;
      tracker.emitted[midi] = 1;
      tracker.confirmFrames[midi] = 0;
      tracker.releaseFrames[midi] = 0;
      tracker.framesSinceOn[midi] = 0;
      tracker.dipped[midi] = 0;
      tracker.recentDip[midi] = 0;
      tracker.recentRise[midi] = 0;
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
    if (level < config.repeatDipLevel) tracker.recentDip[midi] = 5;
    else if (tracker.recentDip[midi] > 0) tracker.recentDip[midi] -= 1;
    // With a ringing fundamental, a fresh upper partial can replace the
    // dip only for a single, unambiguous note.
    const renewedPartial = config.allowPartialRepeat
      && evidence?.repeatMidi === midi
      && strongKeys <= 1;
    const clearRepeat = evidence?.clearAttackMidi === midi && strongKeys <= 1
      && tracker.recentDip[midi] > 0;
    // A quiet repeat needs its own clear spectral attack and no other candidate.
    const isolatedClearRepeat = clearRepeat && strongKeys === 0 && candidateKeys === 1
      && level >= Math.max(0.7, thresholds.on) && dominant === midi
      && (midi + 12 > MIDI_PIANO_MAX || levels[midi + 12] < POLY_SENSITIVITY_PERMISSIVE_OFF)
      && (midi + 19 > MIDI_PIANO_MAX || levels[midi + 19] < POLY_SENSITIVITY_PERMISSIVE_OFF);
    const repeatAttack = (renewedPartial || (attacked && tracker.recentDip[midi] > 0))
      && tracker.framesSinceOn[midi] >= config.repeatMinFrames
      && level >= Math.max(isolatedClearRepeat ? 0.7 : clearRepeat ? 0.75 : 0.85, thresholds.on)
      && !competingHarmonic(midi, level, levels)
      && (!config.requireClearRepeat || clearRepeat || isolatedClearRepeat);
    const expectedRepeat = expected && tracker.dipped[midi] === 1 && level >= config.strongLevel
      && attacked && tracker.framesSinceOn[midi] >= config.repeatMinFrames
      && (!config.requireClearRepeat || evidence?.clearAttackMidi === midi);
    const chordRepeat = supported
      && (up || attacked)
      && tracker.recentDip[midi] > 0
      && tracker.framesSinceOn[midi] >= config.repeatMinFrames
      && level >= 0.72
      && riseDb !== undefined
      && ((evidence?.chordAttack && riseDb >= 6) || (chord && !tracker.chordFromWide && riseDb >= 9));
    // A new octave or neighbouring note can lift the RMS of a fading key.
    const competingStrike = (repeatAttack || expectedRepeat) && (dominant !== undefined || renewedPartial)
      && (isYoungStrike(midi + 12, levels, tracker, config) || isYoungStrike(midi + 19, levels, tracker, config)
        || isYoungStrike(midi - 1, levels, tracker, config) || isYoungStrike(midi + 1, levels, tracker, config));
    if (
      (repeatAttack || expectedRepeat || chordRepeat)
      && !competingStrike
      && !evidence?.repeatBlocked
      && (!chord || held < 2 || expected || attacked || chordRepeat || evidence?.chordAttack)
    ) {
      tracker.recentDip[midi] = 0;
      tracker.recentRise[midi] = 0;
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
    tracker.recentRise[midi] = 0;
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
