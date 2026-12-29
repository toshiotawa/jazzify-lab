import { PitchAttackEnvelope } from '@/utils/pitchInput/pitchAttackEnvelope';
import { PestoPeriodicity } from '@/utils/pitchInput/pestoPeriodicity';
import {
  PitchOnsetTracker,
  DEFAULT_ONSET_CONFIG,
  scaleOnsetConfigForSensitivity,
  monoLevelForUiSensitivity,
  type PitchFrame,
} from '@/utils/pitchInput/pitchOnsetTracker';
import g4RepeatAttackTrace from '@/utils/pitchInput/__fixtures__/g4RepeatAttackTrace.json';
import golden from '@/utils/pitchInput/__fixtures__/onsetGolden.json';

describe('PitchOnsetTracker', () => {
  it('matches golden fixture events', () => {
    const tracker = new PitchOnsetTracker(golden.config);
    const allEvents: Array<{
      type: string;
      note: number;
      frameIndex: number;
      onsetFrameIndex?: number;
    }> = [];

    golden.frames.forEach((frame, frameIndex) => {
      const events = tracker.processFrame(frame as PitchFrame, frameIndex);
      allEvents.push(...events);
    });

    expect(allEvents).toEqual(golden.expectedEvents);
  });

  it('emits immediate noteOn when confidence exceeds onsetImmediateConfidence', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 2,
      onsetImmediateConfidence: 0.85,
    });
    const silent: PitchFrame = { prediction: 0, confidence: 0, volume: 1e-8 };
    const highConfidence: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const lowConfidence: PitchFrame = { prediction: 60, confidence: 0.6, volume: 0.01 };

    expect(tracker.processFrame(silent, 0)).toEqual([]);
    expect(tracker.processFrame(highConfidence, 1)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 1, onsetFrameIndex: 1 },
    ]);

    tracker.reset();
    expect(tracker.processFrame(silent, 0)).toEqual([]);
    expect(tracker.processFrame(lowConfidence, 1)).toEqual([]);
    expect(tracker.processFrame(lowConfidence, 2)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 2, onsetFrameIndex: 1 },
    ]);
  });

  it('emits noteOn after pitchStableFrames', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 2,
      onsetImmediateConfidence: 2,
    });
    const silent: PitchFrame = { prediction: 0, confidence: 0, volume: 1e-8 };
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };

    expect(tracker.processFrame(silent, 0)).toEqual([]);
    expect(tracker.processFrame(voiced, 1)).toEqual([]);
    expect(tracker.processFrame(voiced, 2)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 2, onsetFrameIndex: 1 },
    ]);
  });

  it('emits noteOff after releaseFrames below threshold', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 2,
      minNoteFrames: 1,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.1, volume: 1e-8 };

    tracker.processFrame(voiced, 0);
    tracker.processFrame(voiced, 1);
    tracker.processFrame(quiet, 2);
    const events = tracker.processFrame(quiet, 3);
    expect(events).toContainEqual({ type: 'noteOff', note: 60, frameIndex: 3 });
  });

  it('scales sensitivity thresholds (UI 1..5 = 旧10段階 2/4/6/8/12)', () => {
    const confidence = [0.6125, 0.5375, 0.47, 0.41, 0.24];
    for (const [index, value] of confidence.entries()) {
      expect(scaleOnsetConfigForSensitivity(index + 1).minConfidence).toBeCloseTo(value, 5);
      expect(monoLevelForUiSensitivity(index + 1)).toBe([2, 4, 6, 8, 12][index]);
    }
    expect(scaleOnsetConfigForSensitivity(1).onsetLevelDb).toBeGreaterThan(scaleOnsetConfigForSensitivity(5).onsetLevelDb);
    expect(monoLevelForUiSensitivity(0)).toBe(2);
    expect(monoLevelForUiSensitivity(9)).toBe(12);
    expect(monoLevelForUiSensitivity(Number.NaN)).toBe(6);
  });

  it('keeps the five UI steps separate from the ten PESTO levels and Pitchy clarity', () => {
    const mono = (level: number) => scaleOnsetConfigForSensitivity(level, DEFAULT_ONSET_CONFIG, 'mono10');
    const confidence = [0.65, 0.6125, 0.575, 0.5375, 0.5, 0.47, 0.44, 0.41, 0.30, 0.28, 0.26, 0.24];
    for (const [index, value] of confidence.entries()) {
      const config = mono(index + 1);
      expect(config.minConfidence).toBeCloseTo(value, 5);
      expect(config.onsetLevelDb).toBeCloseTo(-35 + (4 - index) * 1.7, 5);
      expect(config.releaseLevelDb).toBeCloseTo(config.onsetLevelDb - 10, 5);
    }
    for (const [index, level] of [2, 4, 6, 8, 12].entries()) {
      const ui = scaleOnsetConfigForSensitivity(index + 1);
      expect(ui.onsetLevelDb).toBeCloseTo(-35 + (5 - level) * 1.7, 5);
      expect(ui).toEqual(mono(level));
    }
    expect(mono(0)).toEqual(mono(1));
    expect(mono(13)).toEqual(mono(12));
    expect(mono(12).onsetLevelDb).toBeCloseTo(-46.9, 5);
    expect(mono(Number.NaN)).toEqual(mono(5));
    expect(scaleOnsetConfigForSensitivity(Number.NaN)).toEqual(mono(6));
    const pitchy = scaleOnsetConfigForSensitivity(4, DEFAULT_ONSET_CONFIG, 'pitchy5');
    expect(pitchy.onsetLevelDb).toBeCloseTo(-37.55, 5);
    expect(pitchy.minConfidence).toBeCloseTo(0.86, 5);
    expect(pitchy.expectedAssistConfidence).toEqual(pitchy.minConfidence);
  });

  it('reset clears state', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    tracker.processFrame(voiced, 0);
    tracker.reset();
    expect(tracker.getCurrentNote()).toBe(-1);
  });

  it('flushes pending noteOff from noteOnFrame not pendingOffFrame', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 1,
      minNoteFrames: 4,
      onsetImmediateConfidence: 2,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.1, volume: 1e-8 };

    tracker.processFrame(voiced, 0);
    expect(tracker.getCurrentNote()).toBe(60);
    tracker.processFrame(quiet, 1);
    expect(tracker.getCurrentNote()).toBe(60);
    tracker.processFrame(quiet, 2);
    expect(tracker.getCurrentNote()).toBe(60);
    tracker.processFrame(quiet, 3);
    expect(tracker.getCurrentNote()).toBe(60);
    const events = tracker.processFrame(quiet, 4);
    expect(events).toEqual([{ type: 'noteOff', note: 60, frameIndex: 4 }]);
  });

  it('keeps the current note while prediction stays within 50 cents', () => {
    expect(DEFAULT_ONSET_CONFIG.centsTolerance).toBe(50);
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      onsetImmediateConfidence: 2,
      fastResponse: true,
      fastLegatoConfidence: 0.8,
    });
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const within50: PitchFrame = { prediction: 60.5, confidence: 0.9, volume: 0.01 };

    tracker.processFrame(voiced60, 0);
    expect(tracker.processFrame(within50, 1)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(60);
  });

  it('switches pitch when prediction exceeds 50 cents', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      onsetImmediateConfidence: 2,
      fastResponse: true,
      fastLegatoConfidence: 0.8,
    });
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const beyond50: PitchFrame = { prediction: 60.51, confidence: 0.9, volume: 0.01 };

    tracker.processFrame(voiced60, 0);
    expect(tracker.processFrame(beyond50, 1)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 1 },
      { type: 'noteOn', note: 61, frameIndex: 1, onsetFrameIndex: 1 },
    ]);
    expect(tracker.getCurrentNote()).toBe(61);
  });

  it('counts pitch stability by quantized semitone not raw cents', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 2,
      onsetImmediateConfidence: 2,
    });
    const silent: PitchFrame = { prediction: 0, confidence: 0, volume: 1e-8 };
    const wobbleA: PitchFrame = { prediction: 60.2, confidence: 0.9, volume: 0.01 };
    const wobbleB: PitchFrame = { prediction: 59.8, confidence: 0.9, volume: 0.01 };

    tracker.processFrame(silent, 0);
    expect(tracker.processFrame(wobbleA, 1)).toEqual([]);
    expect(tracker.processFrame(wobbleB, 2)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 2, onsetFrameIndex: 1 },
    ]);
  });

  it('records onsetFrameIndex at stable-count start frame', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      onsetImmediateConfidence: 2,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.7, volume: 0.01 };

    expect(tracker.processFrame(voiced, 0)).toEqual([]);
    expect(tracker.processFrame(voiced, 1)).toEqual([]);
    expect(tracker.processFrame(voiced, 2)).toEqual([]);
    expect(tracker.processFrame(voiced, 3)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 3, onsetFrameIndex: 0 },
    ]);
  });

  it('ignores octave jump without attack rise while sustaining', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      attackRiseDb: 6,
      onsetImmediateConfidence: 2,
      fastResponse: true,
      fastLegatoConfidence: 0.8,
    });
    tracker.setExpectedPitchMask(1 << 0);
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const voiced72: PitchFrame = { prediction: 72, confidence: 0.95, volume: 0.0105 };

    tracker.processFrame(voiced60, 0);
    tracker.processFrame(voiced60, 1);
    expect(tracker.processFrame(voiced72, 2)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(60);
  });

  it('switches legato in one frame only when fast response and confidence is at least 0.8', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 2,
      fastResponse: true,
      fastLegatoConfidence: 0.8,
    });
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const voiced64: PitchFrame = { prediction: 64, confidence: 0.8, volume: 0.012 };

    tracker.processFrame(voiced60, 0);
    expect(tracker.processFrame(voiced64, 1)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 1 },
      { type: 'noteOn', note: 64, frameIndex: 1, onsetFrameIndex: 1 },
    ]);
  });

  it('uses two hits in three frames when fast response is off', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      fastResponse: false,
    });
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.95, volume: 0.01 };
    const voiced64: PitchFrame = { prediction: 64, confidence: 0.95, volume: 0.012 };

    tracker.processFrame(voiced60, 0);
    expect(tracker.processFrame(voiced64, 1)).toEqual([]);
    expect(tracker.processFrame(voiced64, 2)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 2 },
      { type: 'noteOn', note: 64, frameIndex: 2, onsetFrameIndex: 1 },
    ]);
  });

  it('accepts a legato pitch after two hits split by one other frame', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      fastResponse: false,
    });
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const voiced64: PitchFrame = { prediction: 64, confidence: 0.9, volume: 0.012 };
    const voiced67: PitchFrame = { prediction: 67, confidence: 0.9, volume: 0.012 };

    tracker.processFrame(voiced60, 0);
    expect(tracker.processFrame(voiced64, 1)).toEqual([]);
    expect(tracker.processFrame(voiced67, 2)).toEqual([]);
    expect(tracker.processFrame(voiced64, 3)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 3 },
      { type: 'noteOn', note: 64, frameIndex: 3, onsetFrameIndex: 3 },
    ]);
  });

  it('adopts an expected pitch class after two frames below the normal confidence gate', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      minConfidence: 0.5,
      expectedAssistConfidence: 0.38,
    });
    tracker.setExpectedPitchMask(1 << 10);
    const bb: PitchFrame = { prediction: 58, confidence: 0.38, volume: 0.01 };
    expect(tracker.processFrame(bb, 0)).toEqual([]);
    expect(tracker.processFrame(bb, 1)).toEqual([
      { type: 'noteOn', note: 58, frameIndex: 1, onsetFrameIndex: 0 },
    ]);
  });

  it('does not adopt a non-expected pitch at assist confidence', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      minConfidence: 0.5,
      expectedAssistConfidence: 0.38,
    });
    tracker.setExpectedPitchMask(1 << 10);
    const other: PitchFrame = { prediction: 60, confidence: 0.38, volume: 0.01 };
    expect(tracker.processFrame(other, 0)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(-1);
  });

  it('switches to an expected pitch class after two frames while another note is held', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      fastResponse: false,
      expectedAssistConfidence: 0.38,
    });
    tracker.setExpectedPitchMask(1 << 10);
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const bb: PitchFrame = { prediction: 58, confidence: 0.38, volume: 0.01 };

    tracker.processFrame(voiced60, 0);
    expect(tracker.processFrame(bb, 1)).toEqual([]);
    expect(tracker.processFrame(bb, 2)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 2 },
      { type: 'noteOn', note: 58, frameIndex: 2, onsetFrameIndex: 1 },
    ]);
  });

  it('does not immediate noteOn at q=2 with single observation', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 2,
      frameDurationMs: 10,
      allowImmediateFirstFrame: false,
      onsetImmediateConfidence: 0.85,
    });
    const voiced: PitchFrame = { prediction: 36, confidence: 0.95, volume: 0.02 };
    expect(tracker.processFrame(voiced, 0)).toEqual([]);
    expect(tracker.processFrame(voiced, 1)).toEqual([
      { type: 'noteOn', note: 36, frameIndex: 1, onsetFrameIndex: 0 },
    ]);
  });

  it('uses frameDurationMs for stable duration metadata', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      frameDurationMs: 10,
    });
    expect(tracker.getPitchStableDurationMs()).toBe(40);
  });

  it('does not emit noteOff when only confidence dips while volume stays above release', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 2,
      minNoteFrames: 1,
      onsetImmediateConfidence: 2,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const lowConfidence: PitchFrame = { prediction: 60, confidence: 0.1, volume: 0.01 };

    tracker.processFrame(voiced, 0);
    tracker.processFrame(lowConfidence, 1);
    tracker.processFrame(lowConfidence, 2);
    expect(tracker.getCurrentNote()).toBe(60);
    expect(tracker.processFrame(lowConfidence, 3)).toEqual([]);
  });

  it('emits noteOn when the same pitch returns after release with an attack rise', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 1,
      minNoteFrames: 1,
      attackRiseDb: 6,
      retriggerLookbackFrames: 4,
      onsetImmediateConfidence: 2,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.9, volume: 1e-8 };

    expect(tracker.processFrame(voiced, 0)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 0, onsetFrameIndex: 0 },
    ]);
    expect(tracker.processFrame(quiet, 1)).toEqual([{ type: 'noteOff', note: 60, frameIndex: 1 }]);
    expect(tracker.processFrame(voiced, 2)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 2, onsetFrameIndex: 2 },
    ]);
  });

  it('resumes without noteOn when the same pitch returns within retrigger guard without attack rise', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 1,
      minNoteFrames: 1,
      attackRiseDb: 80,
      retriggerLookbackFrames: 4,
      retriggerGuardFrames: 6,
      onsetImmediateConfidence: 2,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.9, volume: 1e-8 };

    tracker.processFrame(voiced, 0);
    tracker.processFrame(quiet, 1);
    expect(tracker.processFrame(voiced, 2)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(60);
  });

  it('emits noteOn when the same pitch returns after retrigger guard without attack rise', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 1,
      minNoteFrames: 1,
      attackRiseDb: 80,
      retriggerLookbackFrames: 4,
      retriggerGuardFrames: 6,
      onsetImmediateConfidence: 2,
    });
    const voiced: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.9, volume: 1e-8 };

    tracker.processFrame(voiced, 0);
    tracker.processFrame(quiet, 1);
    for (let frameIndex = 2; frameIndex < 7; frameIndex += 1) {
      tracker.processFrame(quiet, frameIndex);
    }
    expect(tracker.processFrame(voiced, 7)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 7, onsetFrameIndex: 7 },
    ]);
  });

  it('does not count the rising tail of a guided note as another octave strike', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, retriggerGuardFrames: 2 });
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.004 }, 0);
    tracker.setExpectedPitchCandidates(1 << 0, [72]);
    for (let index = 1; index < 12; index += 1) {
      expect(tracker.processFrame({ prediction: 72, confidence: 0.99, volume: 0.02 }, index)).toEqual([]);
    }
    expect(tracker.getCurrentNote()).toBe(60);
  });

  it('does not immediate noteOn for multi-candidate expected assist at assist confidence', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 4,
      expectedAssistConfidence: 0.38,
    });
    tracker.setExpectedPitchCandidates((1 << 0) | (1 << 2) | (1 << 4), [60, 62, 64]);
    const d: PitchFrame = { prediction: 62, confidence: 0.38, volume: 0.01 };
    expect(tracker.processFrame(d, 0)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(-1);
  });

  it('requires an attack even when the expected octave is stable for many frames', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1 });
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.01 }, 0);
    tracker.setExpectedPitchCandidates(1 << 0, [72]);
    for (let index = 1; index < 12; index += 1) {
      expect(tracker.processFrame({ prediction: 72, confidence: 0.99, volume: 0.0105 }, index)).toEqual([]);
    }
    expect(tracker.getCurrentNote()).toBe(60);
  });

  it('suppresses one-frame expected octave wobble without stability evidence', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      attackRiseDb: 6,
      onsetImmediateConfidence: 2,
      fastResponse: false,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60, 72]);
    const c4: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const c5: PitchFrame = { prediction: 72, confidence: 0.95, volume: 0.0105 };

    tracker.processFrame(c4, 0);
    tracker.processFrame(c4, 1);
    expect(tracker.processFrame(c5, 2)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(60);
  });

  const collectNoteOns = (
    tracker: PitchOnsetTracker,
    frames: Array<{ frame: PitchFrame; index: number }>,
  ): number[] => {
    const notes: number[] = [];
    for (const { frame, index } of frames) {
      const events = tracker.processFrame(frame, index);
      for (const event of events) {
        if (event.type === 'noteOn') {
          notes.push(event.note);
        }
      }
    }
    return notes;
  };

  const collectRepeatModeOnsetFrames = (
    tracker: PitchOnsetTracker,
    frames: Array<{ frame: PitchFrame; index: number }>,
  ): number[] => {
    const onsetFrames: number[] = [];
    for (const { frame, index } of frames) {
      const events = tracker.processFrame(frame, index);
      for (const event of events) {
        if (event.type === 'noteOn') {
          onsetFrames.push(event.onsetFrameIndex);
        }
      }
    }
    return onsetFrames;
  };

  it('emits multiple noteOns during monotonic attack rise without repeat mask', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      attackRiseDb: 6,
      onsetImmediateConfidence: 2,
    });
    const soft: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.002 };
    const loud: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.02 };

    tracker.processFrame(soft, 0);
    tracker.processFrame(quiet, 1);
    tracker.processFrame(quiet, 2);
    tracker.processFrame(quiet, 3);
    const firstRetrigger = tracker.processFrame(loud, 4);
    tracker.processFrame(quiet, 5);
    tracker.processFrame(quiet, 6);
    tracker.processFrame(quiet, 7);
    const secondRetrigger = tracker.processFrame(loud, 8);
    expect(firstRetrigger.some((event) => event.type === 'noteOn')).toBe(true);
    expect(secondRetrigger.some((event) => event.type === 'noteOn')).toBe(true);
  });

  it('emits one noteOn during monotonic attack rise with repeat mask', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 6,
      attackRiseDb: 6,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const frames: Array<{ frame: PitchFrame; index: number }> = [];
    for (let index = 0; index < 20; index += 1) {
      const volume = 0.001 * Math.pow(10, index * 0.08);
      frames.push({
        index,
        frame: { prediction: 60, confidence: 0.9, volume },
      });
    }
    const noteOns = collectNoteOns(tracker, frames);
    expect(noteOns).toEqual([60]);
  });

  it('retriggers legato same note after peak dip and rise with repeat mask', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dip: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.0063 };
    const rise: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.016 };

    const noteOns = collectNoteOns(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dip, index: 3 },
      { frame: dip, index: 4 },
      { frame: rise, index: 5 },
      { frame: rise, index: 6 },
    ]);
    expect(noteOns).toEqual([60, 60]);
  });

  it('suppresses octave wobble within same pitch class when repeat mask is active', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      attackRiseDb: 6,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
      fastResponse: false,
    });
    tracker.setExpectedPitchCandidates(1 << 5, [65], 1 << 5);
    const f4: PitchFrame = { prediction: 65, confidence: 0.9, volume: 0.01 };
    const f5: PitchFrame = { prediction: 77, confidence: 0.95, volume: 0.0105 };

    tracker.processFrame(f4, 0);
    tracker.processFrame(f4, 1);
    expect(tracker.processFrame(f5, 2)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(65);
  });

  it('retriggers same note after retriggerGuardFrames with attack rise', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      attackRiseDb: 6,
      onsetImmediateConfidence: 2,
    });
    const soft: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.002 };
    const loud: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.02 };

    tracker.processFrame(soft, 0);
    tracker.processFrame(quiet, 1);
    tracker.processFrame(quiet, 2);
    tracker.processFrame(quiet, 3);
    const events = tracker.processFrame(loud, 4);
    expect(events).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 4 },
      { type: 'noteOn', note: 60, frameIndex: 4, onsetFrameIndex: 4 },
    ]);
  });

  it('suppresses repeat-mode same-midi pitch wobble without volume dip', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const flat: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const wobbleA: PitchFrame = { prediction: 60.45, confidence: 0.9, volume: 0.01 };
    const wobbleB: PitchFrame = { prediction: 59.55, confidence: 0.9, volume: 0.01 };

    const noteOns = collectNoteOns(tracker, [
      { frame: flat, index: 0 },
      { frame: flat, index: 1 },
      { frame: wobbleA, index: 2 },
      { frame: wobbleB, index: 3 },
      { frame: wobbleA, index: 4 },
      { frame: flat, index: 5 },
    ]);
    expect(noteOns).toEqual([60]);
  });

  it('suppresses repeat-mode neighbor semitone wobble without volume dip', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
      fastResponse: false,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const flat: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const neighbor: PitchFrame = { prediction: 61, confidence: 0.9, volume: 0.01 };

    const noteOns = collectNoteOns(tracker, [
      { frame: flat, index: 0 },
      { frame: flat, index: 1 },
      { frame: neighbor, index: 2 },
      { frame: neighbor, index: 3 },
      { frame: flat, index: 4 },
      { frame: flat, index: 5 },
    ]);
    expect(noteOns).toEqual([60]);
  });

  it('suppresses repeat-mode slow trough recovery without fast rise', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      retriggerLookbackFrames: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dip: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.0063 };
    const frames: Array<{ frame: PitchFrame; index: number }> = [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dip, index: 3 },
      { frame: dip, index: 4 },
    ];
    for (let step = 1; step <= 12; step += 1) {
      const volume = 0.0063 + ((0.017 - 0.0063) * step) / 12;
      frames.push({
        index: 4 + step,
        frame: { prediction: 60, confidence: 0.9, volume },
      });
    }
    const noteOns = collectNoteOns(tracker, frames);
    expect(noteOns).toEqual([60]);
  });

  it('retriggers repeat-mode note after dip and rise during semitone wobble', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const wobble: PitchFrame = { prediction: 61, confidence: 0.9, volume: 0.01 };
    const dip: PitchFrame = { prediction: 60.45, confidence: 0.9, volume: 0.0063 };
    const rise: PitchFrame = { prediction: 59.55, confidence: 0.9, volume: 0.016 };

    const noteOns = collectNoteOns(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: wobble, index: 3 },
      { frame: dip, index: 4 },
      { frame: dip, index: 5 },
      { frame: rise, index: 6 },
      { frame: rise, index: 7 },
    ]);
    expect(noteOns).toEqual([60, 60]);
  });

  it('still switches legato by semitone without repeat mask', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      fastResponse: false,
      onsetImmediateConfidence: 2,
    });
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const voiced61: PitchFrame = { prediction: 61, confidence: 0.9, volume: 0.01 };

    tracker.processFrame(voiced60, 0);
    tracker.processFrame(voiced60, 1);
    expect(tracker.processFrame(voiced61, 2)).toEqual([]);
    expect(tracker.processFrame(voiced61, 3)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 3 },
      { type: 'noteOn', note: 61, frameIndex: 3, onsetFrameIndex: 2 },
    ]);
  });

  it('still switches legato by two semitones with repeat mask active', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      fastResponse: false,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60, 62], 1 << 0);
    const voiced60: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const voiced62: PitchFrame = { prediction: 62, confidence: 0.9, volume: 0.01 };

    tracker.processFrame(voiced60, 0);
    tracker.processFrame(voiced60, 1);
    expect(tracker.processFrame(voiced62, 2)).toEqual([]);
    expect(tracker.processFrame(voiced62, 3)).toEqual([
      { type: 'noteOff', note: 60, frameIndex: 3 },
      { type: 'noteOn', note: 62, frameIndex: 3, onsetFrameIndex: 2 },
    ]);
  });

  it('suppresses repeat-mode distant unexpected pitch detour', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const g4: PitchFrame = { prediction: 67, confidence: 0.9, volume: 0.01 };
    const detour: PitchFrame = { prediction: 86, confidence: 0.9, volume: 0.01 };
    const noteOns = collectNoteOns(tracker, [
      { frame: g4, index: 0 },
      { frame: g4, index: 1 },
      { frame: detour, index: 2 },
      { frame: detour, index: 3 },
      { frame: g4, index: 4 },
      { frame: g4, index: 5 },
    ]);
    expect(noteOns).toEqual([67]);
  });

  it('retriggers repeat-mode note when trough is only on unvoiced frames', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      repeatAttackWindowMs: 40,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dipUnvoiced: PitchFrame = { prediction: 60, confidence: 0.1, volume: 0.00001 };
    const rise: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.016 };
    const noteOns = collectNoteOns(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dipUnvoiced, index: 3 },
      { frame: dipUnvoiced, index: 4 },
      { frame: rise, index: 5 },
      { frame: rise, index: 6 },
    ]);
    expect(noteOns).toEqual([60, 60]);
  });

  it('retriggers repeat-mode note after dip and rise within repeat attack window', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      repeatAttackWindowMs: 40,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dip: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.0063 };
    const frames: Array<{ frame: PitchFrame; index: number }> = [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dip, index: 3 },
      { frame: dip, index: 4 },
    ];
    for (let step = 0; step <= 6; step += 1) {
      const volume = 0.0063 + ((0.025 - 0.0063) * step) / 6;
      frames.push({
        index: 5 + step,
        frame: { prediction: 60, confidence: 0.9, volume },
      });
    }
    const noteOns = collectNoteOns(tracker, frames);
    expect(noteOns).toEqual([60, 60]);
  });

  it('backdates repeat-mode retrigger onsetFrameIndex to trough plus one within attack window', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      repeatAttackWindowMs: 40,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dipUnvoiced: PitchFrame = { prediction: 60, confidence: 0.1, volume: 0.00001 };
    const rise: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.016 };
    const onsetFrames = collectRepeatModeOnsetFrames(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dipUnvoiced, index: 3 },
      { frame: dipUnvoiced, index: 4 },
      { frame: rise, index: 5 },
      { frame: rise, index: 6 },
    ]);
    expect(onsetFrames).toEqual([0, 5]);
    expect(onsetFrames[1]).toBeLessThan(6);
  });

  it('does not score a sustained repeat pitch after discontinuity recovery, but accepts a fresh attack', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, retriggerGuardFrames: 2 });
    tracker.setExpectedPitchCandidates(1, [60], 1);
    const frame = (prediction: number, attackDb = -20): PitchFrame => ({
      prediction, confidence: 0.99, volume: 0.01, attackDb,
    });
    tracker.processFrame(frame(60), 0);
    tracker.processFrame(frame(60), 1);
    expect(tracker.flushActiveNote(10, true)).toEqual([{ type: 'noteOff', note: 60, frameIndex: 10 }]);
    const recovered = collectNoteOns(tracker, [
      { frame: frame(72), index: 0 },
      { frame: frame(72), index: 1 },
      { frame: frame(60), index: 2 },
      { frame: frame(60), index: 3 },
      { frame: frame(60, -30), index: 4 },
      { frame: frame(60, -30), index: 5 },
      { frame: frame(60, -18), index: 6 },
    ]);
    expect(recovered).toEqual([60]);
  });

  it('requires a fresh attack for the same pitch class after release even if the detected octave changes', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, releaseFrames: 1, minNoteFrames: 1 });
    tracker.setExpectedPitchCandidates(1, [60, 72], 1);
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -20 }, 0);
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -20 }, 1);
    tracker.processFrame({ prediction: 0, confidence: 0, volume: 1e-8, attackDb: -20 }, 2);
    const noteOns = collectNoteOns(tracker, [
      { frame: { prediction: 72, confidence: 0.99, volume: 0.01, attackDb: -20 }, index: 3 },
      { frame: { prediction: 72, confidence: 0.99, volume: 0.01, attackDb: -20 }, index: 4 },
    ]);
    expect(noteOns).toEqual([]);
  });

  it('keeps repeat pitch class mask after reset', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dip: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.0063 };
    const rise: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.016 };
    tracker.processFrame(peak, 0);
    tracker.reset();
    const noteOns = collectNoteOns(tracker, [
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dip, index: 3 },
      { frame: dip, index: 4 },
      { frame: rise, index: 5 },
      { frame: rise, index: 6 },
    ]);
    expect(noteOns).toEqual([60, 60]);
  });

  it('replays synthetic G4 repeat attack trace fixture', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      ...g4RepeatAttackTrace.config,
    });
    tracker.setExpectedPitchCandidates(
      g4RepeatAttackTrace.repeatPitchClassMask,
      g4RepeatAttackTrace.expectedPitchMidis,
      g4RepeatAttackTrace.repeatPitchClassMask,
    );
    const noteOns = collectNoteOns(
      tracker,
      g4RepeatAttackTrace.frames.map((frame, index) => ({
        frame: frame as PitchFrame,
        index,
      })),
    );
    expect(noteOns).toEqual(g4RepeatAttackTrace.expectedNoteOns);
  });

  it('uses sharp attackDb to retrigger four times when model volume stays blurred', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      repeatAttackWindowMs: 40,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);

    const blurredVolume = 0.01;
    const frame = (attackDb: number): PitchFrame => ({
      prediction: 67,
      confidence: 0.9,
      volume: blurredVolume,
      attackDb,
    });
    const attackPattern = [
      -42, -38, -36, -34, -33, -31, -30, -28,
      -40, -36, -34, -32, -30, -28, -26,
      -39, -35, -33, -31, -29, -27, -25,
      -38, -34, -32, -30, -28, -26, -24,
    ];
    const noteOns = collectNoteOns(
      tracker,
      attackPattern.map((attackDb, index) => ({ frame: frame(attackDb), index })),
    );
    expect(noteOns).toEqual([67, 67, 67, 67]);
  });

  it('does not emit a fourth noteOn when attackDb lacks a final rise after three strikes', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      repeatAttackWindowMs: 40,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);

    const frame = (attackDb: number, confidence = 0.9): PitchFrame => ({
      prediction: 67,
      confidence,
      volume: 0.01,
      attackDb,
    });
    const frames: Array<{ frame: PitchFrame; index: number }> = [
      { frame: frame(-42), index: 0 },
      { frame: frame(-36), index: 1 },
      { frame: frame(-30), index: 2 },
      { frame: frame(-40), index: 3 },
      { frame: frame(-34), index: 4 },
      { frame: frame(-28), index: 5 },
      { frame: frame(-39), index: 6 },
      { frame: frame(-33), index: 7 },
      { frame: frame(-27), index: 8 },
      { frame: { prediction: 67, confidence: 0.4, volume: 0.004, attackDb: -40 }, index: 9 },
      { frame: { prediction: 67, confidence: 0.4, volume: 0.004, attackDb: -39.5 }, index: 10 },
      { frame: { prediction: 67, confidence: 0.4, volume: 0.004, attackDb: -39 }, index: 11 },
      { frame: { prediction: 67, confidence: 0.4, volume: 0.004, attackDb: -38.8 }, index: 12 },
      { frame: { prediction: 67, confidence: 0.4, volume: 0.004, attackDb: -38.5 }, index: 13 },
    ];
    const noteOns = collectNoteOns(tracker, frames);
    expect(noteOns).toEqual([67, 67, 67]);
  });

  it('accepts same pitch class on a different octave without peak recovery in attack band', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 1,
      minNoteFrames: 1,
      retriggerGuardFrames: 6,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      repeatPeakRecoveryMaxDropDb: 6,
      onsetImmediateConfidence: 2,
      releaseLevelDb: -35,
    });
    tracker.setExpectedPitchCandidates(1 << 2, [74], 1 << 2);
    const d5 = (attackDb: number): PitchFrame => ({
      prediction: 74,
      confidence: 0.9,
      volume: 0.01,
      attackDb,
      attackMidi: 74,
    });
    const d5Held = (attackDb: number): PitchFrame => ({
      prediction: 74,
      confidence: 0.9,
      volume: 0.004,
      attackDb,
      attackMidi: 74,
    });
    const d5Dip = (attackDb: number): PitchFrame => ({
      prediction: 74,
      confidence: 0.9,
      volume: 0.004,
      attackDb,
      attackMidi: 74,
    });
    const silent: PitchFrame = { prediction: 0, confidence: 0, volume: 1e-8, attackDb: -50 };
    const d4 = (attackDb: number): PitchFrame => ({
      prediction: 62,
      confidence: 0.9,
      volume: 0.01,
      attackDb,
      attackMidi: 74,
    });
    const noteOns = collectNoteOns(tracker, [
      { frame: d5(-18), index: 0 },
      { frame: d5(-18), index: 1 },
      { frame: d5Held(-30), index: 2 },
      { frame: d5Dip(-32), index: 3 },
      { frame: silent, index: 4 },
      { frame: d4(-26), index: 10 },
      { frame: d4(-26), index: 11 },
    ]);
    expect(noteOns).toEqual([74, 62]);
  });

  it('switches octave while holding the previous octave under repeat mask without peak recovery', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 6,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      repeatPeakRecoveryMaxDropDb: 6,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 2, [74], 1 << 2);
    const d5 = (attackDb: number): PitchFrame => ({
      prediction: 74,
      confidence: 0.9,
      volume: 0.01,
      attackDb,
      attackMidi: 74,
    });
    const d4 = (attackDb: number): PitchFrame => ({
      prediction: 62,
      confidence: 0.9,
      volume: 0.01,
      attackDb,
      attackMidi: 74,
    });
    const noteOns = collectNoteOns(tracker, [
      { frame: d5(-18), index: 0 },
      { frame: d5(-18), index: 1 },
      { frame: d5(-32), index: 2 },
      { frame: d5(-32), index: 3 },
      { frame: d4(-26), index: 7 },
      { frame: d4(-26), index: 8 },
    ]);
    expect(noteOns).toEqual([74, 62]);
  });

  it('does not retrigger on decay-tail bounce when only sustaining without confidence', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      repeatPeakRecoveryMaxDropDb: 6,
      onsetImmediateConfidence: 2,
      onsetLevelDb: -35,
      releaseLevelDb: -45,
      minConfidence: 0.5,
    });
    tracker.setExpectedPitchCandidates(1 << 2, [62], 1 << 2);
    const peak: PitchFrame = {
      prediction: 62,
      confidence: 0.9,
      volume: 0.01,
      attackDb: -18,
    };
    const decay: PitchFrame = {
      prediction: 62,
      confidence: 0.05,
      volume: 0.00004,
      attackDb: -52,
    };
    const bounce: PitchFrame = {
      prediction: 62,
      confidence: 0.05,
      volume: 0.00004,
      attackDb: -46,
    };
    const noteOns = collectNoteOns(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      ...Array.from({ length: 8 }, (_, offset) => ({ frame: decay, index: 2 + offset })),
      ...Array.from({ length: 4 }, (_, offset) => ({ frame: bounce, index: 10 + offset })),
    ]);
    expect(noteOns).toEqual([62]);
  });

  it('does not retrigger during neighbor-semitone wobble on decay tail without confidence', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      onsetImmediateConfidence: 2,
      onsetLevelDb: -35,
      releaseLevelDb: -45,
      minConfidence: 0.5,
    });
    tracker.setExpectedPitchCandidates(1 << 2, [62], 1 << 2);
    const peak: PitchFrame = {
      prediction: 62,
      confidence: 0.9,
      volume: 0.01,
      attackDb: -18,
    };
    const wobbleSharp: PitchFrame = {
      prediction: 63,
      confidence: 0.05,
      volume: 0.00004,
      attackDb: -50,
    };
    const returnHome: PitchFrame = {
      prediction: 62,
      confidence: 0.05,
      volume: 0.00004,
      attackDb: -44,
    };
    const noteOns = collectNoteOns(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: wobbleSharp, index: 2 },
      { frame: wobbleSharp, index: 3 },
      { frame: returnHome, index: 4 },
      { frame: returnHome, index: 5 },
    ]);
    expect(noteOns).toEqual([62]);
  });

  it('keeps one strike during octave wobble, then accepts a fresh octave-reported attack', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, retriggerGuardFrames: 6 });
    tracker.setExpectedPitchCandidates(1 << 5, [65], 1 << 5);
    const frame = (prediction: number, attackDb: number): PitchFrame => ({
      prediction, confidence: 0.99, volume: 0.01, attackDb,
    });
    const notes = collectNoteOns(tracker, [
      { frame: frame(65, -20), index: 0 },
      { frame: frame(65, -20), index: 1 },
      { frame: frame(65, -30), index: 2 },
      // 同音再アタックのガード内でオクターブだけ変わっても受理しない。
      { frame: frame(77, -20), index: 3 },
      { frame: frame(77, -20), index: 8 },
      { frame: frame(77, -32), index: 9 },
      { frame: frame(77, -20), index: 10 },
    ]);
    expect(notes).toEqual([65, 65]);
    expect(tracker.getAttackReferenceNote()).toBe(65);
  });

  it('does not compare envelope levels from different measurement bands', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, retriggerGuardFrames: 2 });
    tracker.setExpectedPitchCandidates(1 << 5, [65], 1 << 5);
    const frame = (attackDb: number, attackMidi: number): PitchFrame => ({
      prediction: 65, confidence: 0.99, volume: 0.01, attackDb, attackMidi,
    });
    const notes = collectNoteOns(tracker, [
      { frame: frame(-20, 72), index: 0 },
      { frame: frame(-20, 72), index: 1 },
      { frame: frame(-35, 72), index: 2 },
      { frame: frame(-20, 65), index: 3 },
      { frame: frame(-20, 65), index: 4 },
      { frame: frame(-35, 65), index: 5 },
      { frame: frame(-20, 65), index: 6 },
    ]);
    expect(notes).toEqual([65, 65]);
  });

  it('expires an old trough across missing PCM, including a released same-pitch return', () => {
    for (const release of [false, true]) {
      const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, releaseFrames: 1, minNoteFrames: 1 });
      tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
      const frame = (attackDb: number): PitchFrame => ({
        prediction: 60, confidence: 0.99, volume: 0.01, attackDb,
      });
      const notes = collectNoteOns(tracker, [
        { frame: frame(-20), index: 0 },
        { frame: frame(-20), index: 1 },
        { frame: release ? { prediction: 0, confidence: 0, volume: 1e-8, attackDb: -35 } : frame(-35), index: 2 },
        { frame: frame(-20), index: 30 },
        { frame: frame(-20), index: 31 },
        { frame: frame(-35), index: 32 },
        { frame: frame(-20), index: 33 },
      ]);
      expect(notes).toEqual([60, 60]);
    }
  });

  it('allows a written semitone step while suppressing an unexpected neighboring pitch', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, fastResponse: true });
    tracker.setExpectedPitchCandidates(1 << 0, [60]);
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.01 }, 0);
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.01 }, 1);
    expect(tracker.processFrame({ prediction: 61, confidence: 0.99, volume: 0.01 }, 2)).toEqual([]);
    tracker.setExpectedPitchCandidates((1 << 0) | (1 << 1), [60, 61]);
    expect(tracker.processFrame({ prediction: 61, confidence: 0.99, volume: 0.01 }, 3))
      .toContainEqual(expect.objectContaining({ type: 'noteOn', note: 61 }));
  });

  it('backdates a stable onset to the first real observation across missing PCM', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 2 });
    tracker.setExpectedPitchCandidates(1 << 0, [60]);
    const frame = { prediction: 60, confidence: 0.99, volume: 0.01 };
    expect(tracker.processFrame(frame, 1)).toEqual([]);
    expect(tracker.processFrame(frame, 9)).toEqual([
      { type: 'noteOn', note: 60, frameIndex: 9, onsetFrameIndex: 1 },
    ]);
  });

  it('retains the full attack window while the initial retrigger guard is active', () => {
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1, retriggerGuardFrames: 6 });
    tracker.setExpectedPitchCandidates(1 << 5, [65]);
    const levels = [-20, -20, -32, -31, -30, -29, -28, -27, -26];
    const notes = collectNoteOns(tracker, levels.map((attackDb, index) => ({
      frame: { prediction: 65, confidence: 0.99, volume: 0.01, attackDb }, index,
    })));
    expect(notes).toEqual([65, 65]);
  });

  it('rejects a broadband-only attack while Pitchy still reports the previous piano note', () => {
    const frames = [
      { frame: { prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -15 }, index: 0 },
      { frame: { prediction: 60, confidence: 0.99, volume: 0.001, attackDb: -16 }, index: 1 },
      // A new key raises total energy before the rolling pitch window changes.
      { frame: { prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -16 }, index: 2 },
      { frame: { prediction: 63, confidence: 0.99, volume: 0.01, attackDb: -17 }, index: 3 },
      { frame: { prediction: 63, confidence: 0.99, volume: 0.01, attackDb: -17 }, index: 4 },
    ];
    const config = { pitchStableFrames: 1, retriggerGuardFrames: 2 };
    expect(collectNoteOns(new PitchOnsetTracker({
      ...config, retriggerRequiresPitchBandRise: true,
    }), frames)).toEqual([60, 63]);
    // PESTO retains its existing broadband retrigger behavior.
    expect(collectNoteOns(new PitchOnsetTracker(config), frames)).toEqual([60, 60, 63]);
  });

  it('accepts a real same-note attack without adding a confirmation delay', () => {
    const tracker = new PitchOnsetTracker({
      pitchStableFrames: 1, retriggerGuardFrames: 2, retriggerRequiresPitchBandRise: true,
    });
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -15 }, 0);
    tracker.processFrame({ prediction: 60, confidence: 0.99, volume: 0.001, attackDb: -25 }, 1);
    expect(tracker.processFrame({
      prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -15,
    }, 2)).toContainEqual(expect.objectContaining({ type: 'noteOn', note: 60, frameIndex: 2 }));
  });

  it('does not turn a pitch-band fluctuation into an attack without a broadband rise', () => {
    const tracker = new PitchOnsetTracker({
      pitchStableFrames: 1, retriggerGuardFrames: 2, retriggerRequiresPitchBandRise: true,
    });
    expect(collectNoteOns(tracker, [-15, -25, -15].map((attackDb, index) => ({
      frame: { prediction: 60, confidence: 0.99, volume: 0.01, attackDb }, index,
    })))).toEqual([60]);
  });

  it('allows legato to expected pitch class while holding repeat pitch at loop boundary', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      fastResponse: true,
      fastLegatoConfidence: 0.5,
      onsetImmediateConfidence: 2,
    });
    const mask = (1 << 2) | (1 << 4);
    tracker.setExpectedPitchCandidates(mask, [62, 76], 0);
    const holdMi: PitchFrame = { prediction: 76, confidence: 0.99, volume: 0.01 };
    expect(collectNoteOns(tracker, [
      { frame: holdMi, index: 0 },
      { frame: holdMi, index: 1 },
    ])).toEqual([76]);
    const d5: PitchFrame = { prediction: 74, confidence: 0.99, volume: 0.01 };
    expect(collectNoteOns(tracker, [
      { frame: d5, index: 2 },
      { frame: d5, index: 3 },
    ])).toContain(74);

    const holdAgain = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      onsetImmediateConfidence: 2,
    });
    holdAgain.setExpectedPitchCandidates(mask, [62, 76], 0);
    collectNoteOns(holdAgain, [
      { frame: holdMi, index: 0 },
      { frame: holdMi, index: 1 },
    ]);
    const f4: PitchFrame = { prediction: 71, confidence: 0.99, volume: 0.01 };
    expect(collectNoteOns(holdAgain, [
      { frame: f4, index: 2 },
      { frame: f4, index: 3 },
    ])).toEqual([]);
    expect(holdAgain.getCurrentNote()).toBe(76);
  });

  it('emits noteOff when rawLevelDb drops releaseRawDropDb below peak', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 2,
      minNoteFrames: 2,
      releaseLevelDb: -100,
      releaseRawDropDb: 30,
    });
    const on: PitchFrame = {
      prediction: 60, confidence: 0.99, volume: 0.01, rawLevelDb: -20,
    };
    const tail: PitchFrame = {
      prediction: 60, confidence: 0.05, volume: 0.0001, rawLevelDb: -55,
    };
    tracker.processFrame(on, 0);
    tracker.processFrame(on, 1);
    tracker.processFrame(tail, 2);
    const events = tracker.processFrame(tail, 3);
    expect(events.some((event) => event.type === 'noteOff')).toBe(true);
  });

  it('does not use raw release when rawLevelDb is omitted', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      releaseFrames: 2,
      releaseLevelDb: -100,
      releaseRawDropDb: 30,
    });
    const on: PitchFrame = { prediction: 60, confidence: 0.99, volume: 0.01 };
    const quiet: PitchFrame = { prediction: 60, confidence: 0.05, volume: 0.0001 };
    tracker.processFrame(on, 0);
    tracker.processFrame(on, 1);
    tracker.processFrame(quiet, 2);
    expect(tracker.processFrame(quiet, 3)).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(60);
  });

  it('suppresses repeat retrigger within repeatRetriggerGuardMs but accepts after', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatRetriggerGuardMs: 80,
      frameDurationMs: 5,
      repeatDipDb: 3,
      repeatRiseDb: 6,
      repeatPeakRecoveryMaxDropDb: 6,
      onsetImmediateConfidence: 2,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const peak = (attackDb: number): PitchFrame => ({
      prediction: 67, confidence: 0.99, volume: 0.01, attackDb,
    });
    collectNoteOns(tracker, [
      { frame: peak(-18), index: 0 },
      { frame: peak(-18), index: 1 },
    ]);
    const early = collectNoteOns(tracker, [
      ...Array.from({ length: 6 }, (_, offset) => ({ frame: peak(-24), index: 2 + offset })),
      ...Array.from({ length: 4 }, (_, offset) => ({ frame: peak(-16), index: 8 + offset })),
    ]);
    expect(early).toEqual([]);
    const late = collectNoteOns(tracker, [
      ...Array.from({ length: 8 }, (_, offset) => ({ frame: peak(-26), index: 12 + offset })),
      ...Array.from({ length: 6 }, (_, offset) => ({ frame: peak(-14), index: 20 + offset })),
    ]);
    expect(late.length).toBeGreaterThanOrEqual(1);
  });

  const legatoReturnGuardConfig = {
    ...DEFAULT_ONSET_CONFIG,
    pitchStableFrames: 1,
    fastResponse: true,
    fastLegatoConfidence: 0.5,
    onsetImmediateConfidence: 2,
    legatoReturnGuardMs: 100,
    frameDurationMs: 5,
    minNoteFrames: 2,
  };

  const highConfidenceVoiced = (prediction: number): PitchFrame => ({
    prediction, confidence: 0.99, volume: 0.01,
  });

  it('suppresses sustaining pitch return after legato within legatoReturnGuardMs', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    const noteOns = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
      { frame: highConfidenceVoiced(74), index: 2 },
      { frame: highConfidenceVoiced(74), index: 3 },
      { frame: highConfidenceVoiced(76), index: 4 },
      { frame: highConfidenceVoiced(76), index: 5 },
      { frame: highConfidenceVoiced(76), index: 6 },
    ]);
    expect(noteOns).toEqual([76, 74]);
    expect(tracker.getCurrentNote()).toBe(74);
  });

  it('blocks phrase-advance chain from sustaining pitch returns', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    const sequence = [64, 64, 62, 62, 63, 63, 64, 63, 62];
    const events: Array<{ type: string; note: number }> = [];
    sequence.forEach((prediction, index) => {
      for (const event of tracker.processFrame(highConfidenceVoiced(prediction), index)) {
        events.push(event);
      }
    });
    const noteOns = events.filter((event) => event.type === 'noteOn').map((event) => event.note);
    expect(noteOns).toEqual([64, 62, 63]);
    expect(tracker.getCurrentNote()).toBe(62);
    expect(events.some((event) => event.type === 'noteOff' && event.note === 63)).toBe(true);
  });

  it('allows pitch return after legatoReturnGuardMs elapses', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
      { frame: highConfidenceVoiced(74), index: 2 },
      { frame: highConfidenceVoiced(74), index: 3 },
    ]);
    const later = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(74), index: 24 },
      { frame: highConfidenceVoiced(76), index: 25 },
      { frame: highConfidenceVoiced(76), index: 26 },
    ]);
    expect(later).toEqual([76]);
  });

  it('emits noteOn on sustaining return when legatoReturnGuardMs is zero', () => {
    const tracker = new PitchOnsetTracker({
      ...legatoReturnGuardConfig,
      legatoReturnGuardMs: 0,
    });
    const noteOns = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
      { frame: highConfidenceVoiced(74), index: 2 },
      { frame: highConfidenceVoiced(74), index: 3 },
      { frame: highConfidenceVoiced(76), index: 4 },
      { frame: highConfidenceVoiced(76), index: 5 },
    ]);
    expect(noteOns).toEqual([76, 74, 76]);
  });

  it('allows legato to F when holding unaccepted expected pitch class', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    tracker.setExpectedPitchCandidates(1 << 4, [76], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
    ]);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(77), index: 2 },
      { frame: highConfidenceVoiced(77), index: 3 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 5, [77], 0);
    const toF = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(79), index: 4 },
      { frame: highConfidenceVoiced(79), index: 5 },
    ]);
    expect(toF).toContain(79);
  });

  it('allows legato after legatoReturn wobble resume without repeat-hold trap', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    tracker.setExpectedPitchCandidates(1 << 4, [76], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(77), index: 0 },
      { frame: highConfidenceVoiced(77), index: 1 },
      { frame: highConfidenceVoiced(76), index: 2 },
      { frame: highConfidenceVoiced(76), index: 3 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 5, [77], 0);
    const toFa = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(77), index: 4 },
      { frame: highConfidenceVoiced(77), index: 5 },
    ]);
    expect(toFa).toContain(77);
    expect(tracker.getCurrentNote()).toBe(77);
  });

  it('emits noteOn for expected pitch after unaccepted wobble within legatoReturnGuardMs', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    tracker.setExpectedPitchCandidates(1 << 4, [76], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
      { frame: highConfidenceVoiced(77), index: 2 },
      { frame: highConfidenceVoiced(77), index: 3 },
      { frame: highConfidenceVoiced(76), index: 4 },
      { frame: highConfidenceVoiced(76), index: 5 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 5, [77], 0);
    const toFa = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(77), index: 6 },
      { frame: highConfidenceVoiced(77), index: 7 },
    ]);
    expect(toFa).toContain(77);
  });

  it('emits noteOn for expected pitch after rejected flash within legatoReturnGuardMs', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    tracker.setExpectedPitchCandidates(1 << 7, [79], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(79), index: 0 },
      { frame: highConfidenceVoiced(79), index: 1 },
      { frame: highConfidenceVoiced(76), index: 2 },
      { frame: highConfidenceVoiced(76), index: 3 },
      { frame: highConfidenceVoiced(79), index: 4 },
      { frame: highConfidenceVoiced(79), index: 5 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 4, [76], 0);
    const toMi = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 6 },
      { frame: highConfidenceVoiced(76), index: 7 },
    ]);
    expect(toMi).toContain(76);
  });

  it('still suppresses sustaining return of accepted pitch within legatoReturnGuardMs', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    tracker.setExpectedPitchCandidates(1 << 4, [76], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 5, [77], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(77), index: 2 },
      { frame: highConfidenceVoiced(77), index: 3 },
    ]);
    const backToMi = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 4 },
      { frame: highConfidenceVoiced(76), index: 5 },
    ]);
    expect(backToMi).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(77);
  });

  it('accepts a written return with a fresh attack inside legatoReturnGuardMs', () => {
    const tracker = new PitchOnsetTracker({
      ...legatoReturnGuardConfig,
      pitchStableFrames: 2,
      fastResponse: true,
    });
    const struck = (
      prediction: number,
      attackDb: number,
      transientRiseDb: number,
    ): PitchFrame => ({
      prediction,
      confidence: 0.99,
      volume: 0.01,
      attackDb,
      rawLevelDb: attackDb,
      transientRiseDb,
      periodicity: { midi: prediction, clarity: 0.95, upperHarmonicsDominate: false },
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 0);
    collectNoteOns(tracker, [
      { frame: struck(60, -12, 0), index: 0 },
      { frame: struck(60, -12, 0), index: 1 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 2, [62], 0);
    collectNoteOns(tracker, [
      { frame: struck(62, -28, 8), index: 8 },
      { frame: struck(62, -14, 7), index: 9 },
      { frame: struck(62, -13, 1), index: 10 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 0, [60], 0);
    const backToDo = collectNoteOns(tracker, [
      { frame: struck(60, -27, 8), index: 16 },
      { frame: struck(60, -13, 7), index: 17 },
      { frame: struck(60, -12, 1), index: 18 },
    ]);
    expect(backToDo).toContain(60);
  });

  it('emits a written semitone return after the pitch arrives before the attack', () => {
    const tracker = new PitchOnsetTracker({
      ...legatoReturnGuardConfig,
      pitchStableFrames: 2,
      fastResponse: true,
    });
    const struck = (
      prediction: number,
      attackDb: number,
      transientRiseDb: number,
    ): PitchFrame => ({
      prediction,
      confidence: 0.99,
      volume: 0.01,
      attackDb,
      rawLevelDb: attackDb,
      transientRiseDb,
      periodicity: { midi: prediction, clarity: 0.95, upperHarmonicsDominate: false },
    });
    tracker.setExpectedPitchCandidates(1 << 11, [71], 0);
    collectNoteOns(tracker, [
      { frame: struck(71, -12, 0), index: 0 },
      { frame: struck(71, -12, 0), index: 1 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 0, [72], 0);
    collectNoteOns(tracker, [
      { frame: struck(72, -14, 7), index: 8 },
      { frame: struck(72, -13, 1), index: 9 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 11, [71], 0);
    const backToSi = collectNoteOns(tracker, [
      { frame: struck(71, -8, 0), index: 16 },
      { frame: struck(71, -11, 0), index: 17 },
      { frame: struck(71, -6, 7), index: 18 },
      { frame: struck(71, -3, 2), index: 19 },
    ]);
    expect(backToSi).toContain(71);
  });

  it('still suppresses a written return without a fresh attack inside legatoReturnGuardMs', () => {
    const tracker = new PitchOnsetTracker(legatoReturnGuardConfig);
    tracker.setExpectedPitchCandidates(1 << 0, [60], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(60), index: 0 },
      { frame: highConfidenceVoiced(60), index: 1 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 2, [62], 0);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(62), index: 2 },
      { frame: highConfidenceVoiced(62), index: 3 },
    ]);
    tracker.setExpectedPitchCandidates(1 << 0, [60], 0);
    const backToDo = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(60), index: 4 },
      { frame: highConfidenceVoiced(60), index: 5 },
    ]);
    expect(backToDo).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(62);
  });

  it('still holds unexpected pitch during accepted same-pitch repeat wait', () => {
    const tracker = new PitchOnsetTracker({
      ...legatoReturnGuardConfig,
      repeatRetriggerGuardMs: 80,
    });
    tracker.setExpectedPitchCandidates((1 << 4) | (1 << 5), [76, 77], 1 << 4);
    collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(76), index: 0 },
      { frame: highConfidenceVoiced(76), index: 1 },
    ]);
    const toSo = collectNoteOns(tracker, [
      { frame: highConfidenceVoiced(79), index: 2 },
      { frame: highConfidenceVoiced(79), index: 3 },
    ]);
    expect(toSo).toEqual([]);
    expect(tracker.getCurrentNote()).toBe(76);
  });

  it('uses a periodicity break to separate a held note from a same-pitch restrike', () => {
    type Point = readonly [number, number];
    const interp = (points: readonly Point[], timeMs: number): number => {
      if (timeMs <= points[0][0]) return points[0][1];
      for (let index = 1; index < points.length; index += 1) {
        if (timeMs <= points[index][0]) {
          const [startMs, startDb] = points[index - 1];
          const [endMs, endDb] = points[index];
          return startDb + (endDb - startDb) * (timeMs - startMs) / (endMs - startMs);
        }
      }
      return points[points.length - 1][1];
    };
    const cases: Record<string, { env: readonly Point[]; strikes: readonly number[]; expected: number }> = {
      sustain: { env: [[0, -60], [20, -10], [600, -14]], strikes: [20], expected: 1 },
      steepDip: { env: [[0, -60], [20, -10], [290, -11], [300, -18], [310, -11.5], [600, -13]], strikes: [20], expected: 1 },
      slowDip: { env: [[0, -60], [20, -10], [250, -11], [290, -18], [330, -11], [600, -13]], strikes: [20], expected: 1 },
      smallRise: { env: [[0, -60], [20, -10], [290, -12], [300, -16], [315, -11.5], [600, -13]], strikes: [20, 305], expected: 2 },
      clearRepeat: { env: [[0, -60], [20, -10], [280, -12], [300, -24], [315, -10], [600, -13]], strikes: [20, 305], expected: 2 },
      weakRepeat: { env: [[0, -60], [20, -10], [280, -14], [300, -28], [315, -18], [600, -21]], strikes: [20, 305], expected: 2 },
    };
    for (const [name, fixture] of Object.entries(cases)) {
      const tracker = new PitchOnsetTracker({
        ...scaleOnsetConfigForSensitivity(3),
        repeatRetriggerGuardMs: 80,
        legatoReturnGuardMs: 100,
      });
      tracker.setExpectedPitchCandidates(1, [60], 1);
      const noteOns: number[] = [];
      for (let frameIndex = 0; frameIndex < 120; frameIndex += 1) {
        const timeMs = frameIndex * 5;
        const levelDb = interp(fixture.env, timeMs);
        const sinceStrike = Math.min(
          ...fixture.strikes.map((strike) => timeMs - strike).filter((age) => age >= 0),
          1e9,
        );
        const events = tracker.processFrame({
          prediction: 60,
          confidence: levelDb > -40 ? 0.9 : 0.1,
          volume: 10 ** (levelDb / 10),
          attackDb: levelDb,
          attackMidi: tracker.getAttackReferenceNote(),
          rawLevelDb: levelDb - 20,
          periodicity: {
            midi: 60,
            clarity: sinceStrike < 20 ? 0.6 : 0.99,
            upperHarmonicsDominate: false,
          },
        }, frameIndex);
        for (const event of events) {
          if (event.type === 'noteOn') noteOns.push(timeMs);
        }
      }
      expect(noteOns, name).toHaveLength(fixture.expected);
    }
  });

  it('keeps the volume-only repeat gate when periodicity is absent', () => {
    const tracker = new PitchOnsetTracker({
      ...DEFAULT_ONSET_CONFIG,
      pitchStableFrames: 1,
      retriggerGuardFrames: 2,
      repeatDipDb: 2,
      repeatRiseDb: 4,
      onsetImmediateConfidence: 2,
      frameDurationMs: 10,
    });
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const peak: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.01 };
    const dip: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.0063 };
    const rise: PitchFrame = { prediction: 60, confidence: 0.9, volume: 0.016 };
    expect(collectNoteOns(tracker, [
      { frame: peak, index: 0 },
      { frame: peak, index: 1 },
      { frame: peak, index: 2 },
      { frame: dip, index: 3 },
      { frame: dip, index: 4 },
      { frame: rise, index: 5 },
      { frame: rise, index: 6 },
    ])).toEqual([60, 60]);
  });

  it('uses transient rise and sustained instrument family thresholds in periodic repeat mode', () => {
    const runCase = (instrumentFamily: 'piano' | 'sustained', clarity: number, transientRiseDb: number): number => {
      const tracker = new PitchOnsetTracker({
        ...scaleOnsetConfigForSensitivity(3),
        repeatRetriggerGuardMs: 80,
        legatoReturnGuardMs: 100,
        instrumentFamily,
      });
      tracker.setExpectedPitchCandidates(1, [60], 1);
      let count = 0;
      for (let i = 0; i < 100; i += 1) {
        const ms = i * 5;
        let levelDb = -10;
        if (ms < 20) levelDb = -60 + (ms / 20) * 50;
        else if (ms >= 290 && ms <= 300) levelDb = -18;
        else if (ms > 300 && ms <= 315) levelDb = -10;
        const strikeWindow = ms >= 300 && ms <= 315;
        const events = tracker.processFrame({
          prediction: 60,
          confidence: levelDb > -40 ? 0.9 : 0.1,
          volume: 10 ** (levelDb / 10),
          attackDb: levelDb,
          rawLevelDb: levelDb - 20,
          transientRiseDb: strikeWindow ? transientRiseDb : 0,
          periodicity: {
            midi: 60,
            clarity: strikeWindow ? clarity : 0.99,
            upperHarmonicsDominate: false,
          },
        }, i);
        count += events.filter((e) => e.type === 'noteOn').length;
      }
      return count;
    };
    // High-frequency transient alone (with clarity 0.98) triggers on piano.
    expect(runCase('piano', 0.98, 7)).toBe(2);
    // Mild clarity dip (0.93) without transient triggers on piano, rejected on sustained (vibrato guard).
    expect(runCase('piano', 0.93, 0)).toBe(2);
    expect(runCase('sustained', 0.93, 0)).toBe(1);
    // Volume-only dip (clarity 0.99, no transient) never retriggers.
    expect(runCase('piano', 0.99, 0)).toBe(1);
  });

  it('suppresses periodic repeat inside 80ms guard and accepts after 80ms', () => {
    const runStrikeAt = (strikeMs: number): number => {
      const tracker = new PitchOnsetTracker({
        ...scaleOnsetConfigForSensitivity(3),
        repeatRetriggerGuardMs: 80,
        legatoReturnGuardMs: 100,
      });
      tracker.setExpectedPitchCandidates(1, [60], 1);
      let count = 0;
      for (let i = 0; i < 80; i += 1) {
        const ms = i * 5;
        let levelDb = -10;
        if (ms < 20) levelDb = -60 + (ms / 20) * 50;
        else if (ms >= strikeMs - 10 && ms <= strikeMs) levelDb = -20;
        else if (ms > strikeMs && ms <= strikeMs + 15) levelDb = -10;
        const strikeWindow = ms >= strikeMs && ms <= strikeMs + 15;
        const events = tracker.processFrame({
          prediction: 60,
          confidence: levelDb > -40 ? 0.9 : 0.1,
          volume: 10 ** (levelDb / 10),
          attackDb: levelDb,
          rawLevelDb: levelDb - 20,
          periodicity: {
            midi: 60,
            clarity: strikeWindow ? 0.6 : 0.99,
            upperHarmonicsDominate: false,
          },
        }, i);
        count += events.filter((e) => e.type === 'noteOn').length;
      }
      return count;
    };
    expect(runStrikeAt(70)).toBe(1);
    expect(runStrikeAt(180)).toBe(2);
  });

  it('recovers a clear strike observed during audio hops without emitting on sustain', () => {
    const makeTracker = () => {
      const tracker = new PitchOnsetTracker({
        ...scaleOnsetConfigForSensitivity(3),
        repeatRetriggerGuardMs: 80,
        legatoReturnGuardMs: 100,
      });
      tracker.setExpectedPitchCandidates(0, [], 0);
      for (let i = 0; i < 30; i += 1) {
        const levelDb = i < 4 ? -60 + i * 12.5 : -10;
        tracker.processFrame({
          prediction: 60,
          confidence: 0.9,
          volume: 10 ** (levelDb / 10),
          attackDb: levelDb,
          rawLevelDb: levelDb - 20,
          periodicity: { midi: 60, clarity: 0.99, upperHarmonicsDominate: false },
        }, i);
      }
      return tracker;
    };

    const sustained = makeTracker();
    for (let i = 30; i < 35; i += 1) {
      sustained.observeAudioHop(-30, { midi: 60, clarity: 0.99, upperHarmonicsDominate: false }, 0, i);
    }
    let sustainOns = 0;
    for (let i = 35; i < 55; i += 1) {
      const evs = sustained.processFrame({
        prediction: 60, confidence: 0.9, volume: 0.1, attackDb: -10, rawLevelDb: -30,
        periodicity: { midi: 60, clarity: 0.99, upperHarmonicsDominate: false },
      }, i);
      sustainOns += evs.filter((e) => e.type === 'noteOn').length;
    }
    expect(sustainOns).toBe(0);

    const struck = makeTracker();
    struck.observeAudioHop(-42, { midi: 60, clarity: 0.65, upperHarmonicsDominate: false }, 8, 30);
    struck.observeAudioHop(-44, { midi: 60, clarity: 0.65, upperHarmonicsDominate: false }, 8, 31);
    struck.observeAudioHop(-36, { midi: 60, clarity: 0.72, upperHarmonicsDominate: false }, 8, 32);
    struck.observeAudioHop(-30, { midi: 60, clarity: 0.85, upperHarmonicsDominate: false }, 4, 33);
    struck.observeAudioHop(-30, { midi: 60, clarity: 0.95, upperHarmonicsDominate: false }, 0, 34);
    let struckOns = 0;
    for (let i = 35; i < 45; i += 1) {
      const evs = struck.processFrame({
        prediction: 60, confidence: 0.9, volume: 0.1, attackDb: -10, rawLevelDb: -30,
        periodicity: { midi: 60, clarity: 0.98, upperHarmonicsDominate: false },
      }, i);
      struckOns += evs.filter((e) => e.type === 'noteOn').length;
    }
    expect(struckOns).toBe(1);
  });

  it('recovers player ソソ after speaker cue ソ at sensitivity 5 without suspendedNote trap', () => {
    const config = {
      ...scaleOnsetConfigForSensitivity(5),
      repeatRetriggerGuardMs: 80,
      legatoReturnGuardMs: 100,
    };
    expect(config.expectedAssistConfidence).toBeCloseTo(0.24, 6);
    const tracker = new PitchOnsetTracker(config);
    const makeFrame = (levelDb: number, clarity: number, conf: number, transientRiseDb = 0): PitchFrame => ({
      prediction: 67,
      confidence: conf,
      volume: 10 ** (levelDb / 10),
      attackDb: levelDb,
      rawLevelDb: levelDb - 20,
      transientRiseDb,
      attackMidi: tracker.getAttackReferenceNote(),
      periodicity: { midi: 67, clarity, upperHarmonicsDominate: false },
    });

    const cueNotes: number[] = [];
    // Speaker cue: expectedPitchMask = 0, loud G4 (-15 dB)
    for (let i = 0; i < 16; i += 1) {
      for (const ev of tracker.processFrame(makeFrame(-15, 0.99, 0.95), i)) {
        if (ev.type === 'noteOn') cueNotes.push(ev.note);
      }
    }
    expect(cueNotes).toEqual([67]);
    // Short gap (40ms -> noteOff happens, suspendedNote is still 67, expectedAtOnset = false)
    for (let i = 16; i < 24; i += 1) {
      tracker.processFrame(makeFrame(-70, 0.1, 0.05), i);
    }

    // Player turn: ソソ (mask 1<<7, midis [67], repeat 1<<7), soft (-38 dB)
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const playerNotes: number[] = [];
    const runPlayer = (frameIdx: number, levelDb: number, clarity: number, conf = 0.85, transient = 0) => {
      for (const ev of tracker.processFrame(makeFrame(levelDb, clarity, conf, transient), frameIdx)) {
        if (ev.type === 'noteOn') playerNotes.push(ev.note);
      }
    };
    // Strike 1 at frames 24..49 (sustained at -38 dB)
    for (let i = 24; i < 50; i += 1) {
      runPlayer(i, i < 27 ? -46 + (i - 24) * 3 : -38, i < 27 ? 0.65 : 0.99, 0.85, i === 25 ? 8 : 0);
    }
    // Dip + break + Strike 2 at frames 50..70 (softer at -36..-40 dB)
    runPlayer(50, -42, 0.72, 0.6, 8);
    runPlayer(51, -43, 0.68, 0.6, 8);
    runPlayer(52, -38, 0.78, 0.8, 6);
    for (let i = 53; i < 72; i += 1) {
      runPlayer(i, -38, 0.99, 0.85, 0);
    }
    expect(playerNotes).toEqual([67, 67]);
  });

  it('detects singing voice with vibrato (clarity 0.72, confidence 0.88) on both guided and free paths', () => {
    const runVoice = (guided: boolean): number[] => {
      const tracker = new PitchOnsetTracker({
        ...scaleOnsetConfigForSensitivity(5),
        instrumentFamily: 'piano',
        repeatRetriggerGuardMs: 80,
        legatoReturnGuardMs: 100,
      });
      if (guided) tracker.setExpectedPitchCandidates(1 << 0, [60], 0);
      const notes: number[] = [];
      for (let i = 0; i < 40; i += 1) {
        const levelDb = i < 6 ? -52 + i * 3.5 : -30;
        const vibrato = Math.sin(i * 0.5) * 0.2; // ±20 cents
        const events = tracker.processFrame({
          prediction: 60 + vibrato,
          confidence: 0.88,
          volume: 10 ** (levelDb / 10),
          attackDb: levelDb,
          rawLevelDb: levelDb - 20,
          attackMidi: tracker.getAttackReferenceNote(),
          periodicity: { midi: 60 + vibrato, clarity: 0.72, upperHarmonicsDominate: false },
        }, i);
        for (const ev of events) if (ev.type === 'noteOn') notes.push(ev.note);
      }
      return notes;
    };
    expect(runVoice(true)).toEqual([60]);
    expect(runVoice(false)).toEqual([60]);
  });

  it('accepts quiet sensitivity-5 expected notes (confidence 0.28, -44 dB) for non-repeat and repeat', () => {
    const config = {
      ...scaleOnsetConfigForSensitivity(5),
      repeatRetriggerGuardMs: 80,
      legatoReturnGuardMs: 100,
    };
    const tracker = new PitchOnsetTracker(config);
    tracker.setExpectedPitchCandidates(1 << 0, [60], 1 << 0);
    const notes: number[] = [];
    const push = (i: number, levelDb: number, clarity: number, transient = 0) => {
      const events = tracker.processFrame({
        prediction: 60,
        confidence: 0.28,
        volume: 10 ** (levelDb / 10),
        attackDb: levelDb,
        rawLevelDb: levelDb - 20,
        transientRiseDb: transient,
        attackMidi: tracker.getAttackReferenceNote(),
        periodicity: { midi: 60, clarity, upperHarmonicsDominate: false },
      }, i);
      for (const ev of events) if (ev.type === 'noteOn') notes.push(ev.note);
    };
    for (let i = 0; i < 26; i += 1) push(i, -44, i < 3 ? 0.65 : 0.99);
    push(26, -48, 0.7, 7);
    push(27, -48, 0.68, 7);
    push(28, -43.5, 0.85, 6);
    for (let i = 29; i < 40; i += 1) push(i, -43.5, 0.99);
    expect(notes).toEqual([60, 60]);
  });

  it('detects vocal repeat with voiceless /s/ and 95ms slow vowel rise under speaker backing', () => {
    const tracker = new PitchOnsetTracker({
      ...scaleOnsetConfigForSensitivity(5),
      repeatRetriggerGuardMs: 80,
      legatoReturnGuardMs: 100,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const notes: number[] = [];
    const push = (i: number, levelDb: number, confidence: number) => {
      const events = tracker.processFrame({
        prediction: 67,
        confidence,
        volume: 10 ** (levelDb / 10),
        attackDb: levelDb,
        rawLevelDb: levelDb - 20,
        attackMidi: tracker.getAttackReferenceNote(),
        periodicity: { midi: 67, clarity: 0.97, upperHarmonicsDominate: false },
      }, i);
      for (const ev of events) if (ev.type === 'noteOn') notes.push(ev.note);
    };
    // First "ソ"
    for (let i = 0; i < 30; i += 1) push(i, -21, 0.88);
    // Voiceless /s/ (40ms = 8 frames) with speaker backing keeping clarity 0.97 and levelDb > releaseLevelDb
    for (let i = 30; i < 38; i += 1) push(i, -40, 0.08);
    // 95ms (19 frames) slow vowel rise from -40 dB to -21 dB
    for (let i = 38; i < 57; i += 1) {
      const levelDb = -40 + ((i - 38) / 18) * 19;
      push(i, levelDb, 0.85);
    }
    for (let i = 57; i < 70; i += 1) push(i, -21, 0.88);
    expect(notes).toEqual([67, 67]);
  });

  it('detects flat sustained vocal repeat with shallow 2.2 dB dip and confidence drop', () => {
    const tracker = new PitchOnsetTracker({
      ...scaleOnsetConfigForSensitivity(5),
      repeatRetriggerGuardMs: 80,
      legatoReturnGuardMs: 100,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const notes: number[] = [];
    const push = (i: number, levelDb: number, confidence: number) => {
      const events = tracker.processFrame({
        prediction: 67,
        confidence,
        volume: 10 ** (levelDb / 10),
        attackDb: levelDb,
        rawLevelDb: levelDb - 20,
        attackMidi: tracker.getAttackReferenceNote(),
        periodicity: { midi: 67, clarity: 0.97, upperHarmonicsDominate: false },
      }, i);
      for (const ev of events) if (ev.type === 'noteOn') notes.push(ev.note);
    };
    for (let i = 0; i < 30; i += 1) push(i, -20, 0.88);
    for (let i = 30; i < 34; i += 1) push(i, -22.2, 0.28);
    for (let i = 34; i < 50; i += 1) push(i, -20.1, 0.85);
    expect(notes).toEqual([67, 67]);
  });

  it('does not retrigger on sustained vibrato singing with ±1.5 dB wobble', () => {
    const tracker = new PitchOnsetTracker({
      ...scaleOnsetConfigForSensitivity(5),
      repeatRetriggerGuardMs: 80,
      legatoReturnGuardMs: 100,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const notes: number[] = [];
    for (let i = 0; i < 120; i += 1) {
      const vibrato = Math.sin(i * 0.45) * 0.2;
      const levelDb = -20 + Math.sin(i * 0.45) * 1.5;
      const events = tracker.processFrame({
        prediction: 67 + vibrato,
        confidence: 0.88,
        volume: 10 ** (levelDb / 10),
        attackDb: levelDb,
        rawLevelDb: levelDb - 20,
        attackMidi: tracker.getAttackReferenceNote(),
        periodicity: { midi: 67 + vibrato, clarity: 0.72, upperHarmonicsDominate: false },
      }, i);
      for (const ev of events) if (ev.type === 'noteOn') notes.push(ev.note);
    }
    expect(notes).toEqual([67]);
  });

});

describe('MKL assisted guided repeats', () => {
  // Only model output is mocked. The 48 kHz envelope and periodicity use the same PCM.
  function replay(enabled: boolean, repeats: boolean) {
    const tracker = new PitchOnsetTracker({ repeatRetriggerGuardMs: 80, pitchStableFrames: 4 });
    tracker.setExpectedPitchCandidates(1 << 9, [69], 1 << 9);
    const envelope = new PitchAttackEnvelope();
    const periodicity = new PestoPeriodicity();
    const onsets: number[] = [];
    let detectedTransient = false;
    for (let frame = 0; frame < 60; frame++) {
      const samples = Float32Array.from({ length: 240 }, (_, offset) => {
        const sample = frame * 240 + offset;
        // 3000 samples = 62.5 ms. Second strike is about 9 dB softer.
        const strike = repeats ? Math.min(3, Math.floor(sample / 3000)) : 0;
        const time = (sample - strike * 3000) / 48000;
        const phase = 2 * Math.PI * 440 * time;
        const amplitude = (strike === 1 ? 0.07 : 0.2) * Math.exp(-time / (repeats ? 0.03 : 0.12));
        const click = !repeats && sample === 3000 ? 0.75 : 0;
        return amplitude * (Math.sin(phase) + 0.25 * Math.sin(2 * phase)) + click;
      });
      envelope.pushSamples(samples);
      periodicity.push(samples);
      const attackMidi = tracker.getAttackReferenceNote();
      const age = envelope.computeMklOnsetAgeMs();
      if (frame > 8 && age < 15) detectedTransient = true;
      const events = tracker.processFrame({
        prediction: 69, confidence: 0.9, volume: 0.01, periodicity,
        attackMidi, attackDb: envelope.computeAttackDb(attackMidi),
        rawLevelDb: envelope.computeBroadbandDb(),
        transientRiseDb: envelope.computeTransientRiseDb(),
        mklOnsetAgeMs: enabled ? age : Infinity,
      }, frame);
      for (const event of events) {
        if (event.type === 'noteOn') onsets.push(event.frameIndex);
      }
    }
    return { onsets, detectedTransient };
  }

  it('confirms four strikes once each, including a softer second strike', () => {
    const { onsets } = replay(true, true);
    expect(onsets).toHaveLength(4);
    onsets.forEach((frame, index) => {
      const latencyMs = (frame + 1) * 5 - index * 62.5;
      expect(latencyMs).toBeGreaterThanOrEqual(0);
      expect(latencyMs).toBeLessThanOrEqual(30);
    });
    expect(replay(false, true).onsets.length).toBeLessThan(onsets.length);
  });

  it('does not count a broadband click over a decaying tone', () => {
    const { onsets, detectedTransient } = replay(true, false);
    expect(detectedTransient).toBe(true);
    expect(onsets).toHaveLength(1);
    expect(onsets).toEqual(replay(false, false).onsets);
  });

  it.each([
    { wobble: 2, dip: 10, clarity: 0.93, confidence: 0.95, count: 2 },
    { wobble: 3, dip: 10, clarity: 0.93, confidence: 0.95, count: 1 },
    { wobble: 2, dip: 6, clarity: 0.93, confidence: 0.95, count: 1 },
    { wobble: 2, dip: 10, clarity: 0.88, confidence: 0.95, count: 1 },
    { wobble: 2, dip: 10, clarity: 0.93, confidence: 0.80, count: 1 },
  ])('checks the returning pitch before accepting a weak strike %o', ({ wobble, dip, clarity, confidence, count }) => {
    const tracker = new PitchOnsetTracker({ repeatRetriggerGuardMs: 80 });
    tracker.setExpectedPitchCandidates(1 << 9, [69], 1 << 9);
    const frames: number[] = [];
    for (let i = 0; i < 16; i++) {
      const events = tracker.processFrame({
        prediction: i >= 10 && i < 10 + wobble ? 69.71 : 69,
        confidence: i < 10 ? 0.95 : confidence, volume: 0.01,
        attackMidi: 69, attackDb: i < 8 ? -10 : -10 - dip + (i >= 11 ? 1.7 : 0),
        periodicity: { midi: 69.2, clarity, upperHarmonicsDominate: false },
        mklOnsetAgeMs: i < 9 ? Infinity : (i - 9) * 5,
      }, i);
      for (const event of events) {
        if (event.type === 'noteOn') frames.push(i);
      }
    }
    expect(frames).toHaveLength(count);
    if (count === 2) expect(frames[1]).toBe(12);
  });

  it.each(['gap', 'other pitch', 'sustained', 'period mismatch'])('rejects a candidate after %s', reason => {
    const tracker = new PitchOnsetTracker({
      repeatRetriggerGuardMs: 80,
      instrumentFamily: reason === 'sustained' ? 'sustained' : 'piano',
    });
    tracker.setExpectedPitchCandidates(1 << 9, [69], 1 << 9);
    const notes: number[] = [];
    for (let i = 0; i < 16; i++) {
      if (reason === 'gap' && i === 10) continue;
      const events = tracker.processFrame({
        prediction: reason === 'other pitch' && i === 10 ? 72 : 69,
        confidence: 0.95, volume: 0.01,
        attackMidi: 69, attackDb: i < 8 ? -10 : i < 12 ? -20 : -13,
        periodicity: {
          midi: reason === 'period mismatch' ? 72 : 69,
          clarity: 0.99, upperHarmonicsDominate: false,
        },
        mklOnsetAgeMs: i < 9 ? Infinity : (i - 9) * 5,
      }, i);
      for (const event of events) {
        if (event.type === 'noteOn') notes.push(event.note);
      }
    }
    expect(notes).toEqual([69]);
  });
});

describe('guided expected pitch', () => {
  const replay = (midi: number, clarity = 0.72, guided = true, change = false, mklStart = -1, periodMidi?: number) => {
    const repeat = mklStart >= 0;
    const tracker = new PitchOnsetTracker({
      ...scaleOnsetConfigForSensitivity(5), instrumentFamily: 'piano', repeatRetriggerGuardMs: 80,
    });
    if (guided) tracker.setExpectedPitchCandidates(1, [60], repeat ? 1 : 0);
    const notes: number[] = [];
    for (let i = 0; i < 40; i++) {
      if (change && i === 12) tracker.setExpectedPitchCandidates(2, [61], 0);
      const pitch = repeat && i >= 10 && i < 16 ? 60.6 : midi;
      const events = tracker.processFrame({
        prediction: pitch, confidence: 0.88, volume: 0.01,
        attackMidi: 60, attackDb: repeat && i >= 8 ? (i < 17 ? -20 : -18.3) : -10,
        rawLevelDb: repeat ? -20 : undefined,
        periodicity: clarity ? { midi: periodMidi ?? pitch, clarity, upperHarmonicsDominate: false } : undefined,
        mklOnsetAgeMs: repeat && i >= mklStart ? (i - mklStart) * 5 : Infinity,
      }, i);
      for (const event of events) if (event.type === 'noteOn') notes.push(event.note);
    }
    return notes;
  };

  it.each([60.7, 59.3])('counts held %f once', midi => expect(replay(midi)).toEqual([60]));
  it.each([60.71, 59.29])('excludes %f', midi => expect(replay(midi)).not.toContain(60));
  it.each([61, 59])('preserves %f', midi => expect(replay(midi)).toEqual([midi]));
  it('requires matching periodicity', () => expect(replay(60.7, 0.72, true, false, -1, 61)).not.toContain(60));
  it.each([false, true])('requires a raw return for a G4 restrike: %s', restrike => {
    const tracker = new PitchOnsetTracker({
      ...scaleOnsetConfigForSensitivity(5), instrumentFamily: 'piano', repeatRetriggerGuardMs: 80,
    });
    tracker.setExpectedPitchCandidates(1 << 7, [67], 1 << 7);
    const notes: number[] = [];
    for (let i = 0; i < 48; i++) {
      const midi = i < 10 || (restrike && i >= 36) ? 67 : i < 13 ? 68 : 67.67;
      const events = tracker.processFrame({
        prediction: midi, confidence: 0.95, volume: 0.01, attackMidi: 67,
        attackDb: (i >= 10 && i < 18) || (i >= 30 && i < 36) ? -28 : -10,
        periodicity: { midi, clarity: 0.93, upperHarmonicsDominate: false },
      }, i);
      for (const event of events) if (event.type === 'noteOn') notes.push(event.note);
    }
    expect(notes).toEqual(restrike ? [67, 67] : [67]);
  });
  it('requires guided periodicity', () => {
    expect(replay(60.7, 0.69)).not.toContain(60);
    expect(replay(60.7, 0)).not.toContain(60);
    expect(replay(60.7, 0.72, false)).not.toContain(60);
  });
  it('protects held C', () => expect(replay(60.35, 0.72, true, true)).toEqual([60]));
  it('confirms MKL at 40 ms', () => expect(replay(60, 0.93, true, false, 9)).toEqual([60, 60]));
  it('rejects MKL starting during a snap', () => expect(replay(60, 0.93, true, false, 10)).toEqual([60]));
  it('keeps MKL when periodic assist confirms the held pitch', () => {
    expect(replay(60, 0.93, true, false, 10, 60.2)).toEqual([60, 60]);
  });
});
