import {
  evaluateTrainingNoteOn,
  getTrainingKeyboardHintMidis,
  getTrainingKeyboardReferenceMidis,
  getTrainingSequentialKeyboardHints,
  performTrainingDefeat,
  shouldPlayTrainingRootOnCorrect,
  shouldUseTrainingSequentialKeyboardHints,
  tickTrainingEnemy,
  tickTrainingTimer,
} from '@/game/training/trainingEngine';
import { createInitialTrainingRuntime } from '@/game/training/trainingQuestionBuilder';
import type { TrainingQuestion } from '@/game/training/trainingTypes';
import {
  createPolyOnsetTracker,
  scalePolyOnsetForSensitivity,
  stepPolyOnsetTracker,
} from '@/utils/pitchInput/polyPitchActiveSet';

const makeQuestion = (overrides?: Partial<TrainingQuestion>): TrainingQuestion => ({
  questionKey: 'test',
  promptLabel: 'Test',
  notes: [
    { noteName: 'C4', midi: 60, pitchClass: 0, staff: 1, isTarget: true },
    { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
    { noteName: 'G4', midi: 67, pitchClass: 7, staff: 1, isTarget: true },
  ],
  layout: 'stacked',
  ordered: false,
  keyFifths: 0,
  rootMidi: 60,
  ...overrides,
});

describe('trainingEngine', () => {
  it('shouldPlayTrainingRootOnCorrect is true only for completed chord/voicing with rootMidi', () => {
    expect(shouldPlayTrainingRootOnCorrect('chord', true, true, 48)).toBe(true);
    expect(shouldPlayTrainingRootOnCorrect('voicing', true, true, 35)).toBe(true);
    expect(shouldPlayTrainingRootOnCorrect('chord', true, false, 48)).toBe(false);
    expect(shouldPlayTrainingRootOnCorrect('chord', false, true, 48)).toBe(false);
    expect(shouldPlayTrainingRootOnCorrect('chord', true, true, null)).toBe(false);
    expect(shouldPlayTrainingRootOnCorrect('note_reading', true, true, 60)).toBe(false);
    expect(shouldPlayTrainingRootOnCorrect('interval', true, true, 60)).toBe(false);
    expect(shouldPlayTrainingRootOnCorrect('scale', true, true, 60)).toBe(false);
  });

  it('accepts chord notes in any order when not sequential', () => {
    const q = makeQuestion();
    const first = evaluateTrainingNoteOn(q, [], 67, false);
    expect(first.accepted).toBe(true);
    const second = evaluateTrainingNoteOn(q, first.newCorrectIndices, 60, false);
    expect(second.accepted).toBe(true);
  });

  it('voice sequential accepts four-note voicing bottom-up (Gm7: F3 Bb3 D4 A4)', () => {
    const q = makeQuestion({
      promptLabel: 'Gm7',
      notes: [
        { noteName: 'F3', midi: 53, pitchClass: 5, staff: 2, isTarget: true },
        { noteName: 'Bb3', midi: 58, pitchClass: 10, staff: 2, isTarget: true },
        { noteName: 'D4', midi: 62, pitchClass: 2, staff: 1, isTarget: true },
        { noteName: 'A4', midi: 69, pitchClass: 9, staff: 1, isTarget: true },
      ],
    });
    const first = evaluateTrainingNoteOn(q, [], 53, true);
    expect(first.accepted).toBe(true);
    const second = evaluateTrainingNoteOn(q, first.newCorrectIndices, 58, true);
    expect(second.accepted).toBe(true);
    const skipThird = evaluateTrainingNoteOn(q, first.newCorrectIndices, 62, true);
    expect(skipThird.accepted).toBe(false);
    const third = evaluateTrainingNoteOn(q, second.newCorrectIndices, 62, true);
    expect(third.accepted).toBe(true);
    const fourth = evaluateTrainingNoteOn(q, third.newCorrectIndices, 69, true);
    expect(fourth.accepted).toBe(true);
    expect(fourth.completed).toBe(true);
  });

  it('voice sequential uses MIDI order even when note array is not sorted', () => {
    const q = makeQuestion({
      promptLabel: 'Gm7',
      notes: [
        { noteName: 'A4', midi: 69, pitchClass: 9, staff: 1, isTarget: true },
        { noteName: 'D4', midi: 62, pitchClass: 2, staff: 1, isTarget: true },
        { noteName: 'Bb3', midi: 58, pitchClass: 10, staff: 2, isTarget: true },
        { noteName: 'F3', midi: 53, pitchClass: 5, staff: 2, isTarget: true },
      ],
    });
    const wrong = evaluateTrainingNoteOn(q, [], 69, true);
    expect(wrong.accepted).toBe(false);
    const first = evaluateTrainingNoteOn(q, [], 53, true);
    expect(first.accepted).toBe(true);
  });

  it('requires ordered inversion chord input bottom to top', () => {
    const q = makeQuestion({
      ordered: true,
      notes: [
        { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
        { noteName: 'G4', midi: 67, pitchClass: 7, staff: 1, isTarget: true },
        { noteName: 'C5', midi: 72, pitchClass: 0, staff: 1, isTarget: true },
      ],
    });
    const wrong = evaluateTrainingNoteOn(q, [], 67, false);
    expect(wrong.accepted).toBe(false);
    const first = evaluateTrainingNoteOn(q, [], 64, false);
    expect(first.accepted).toBe(true);
    const second = evaluateTrainingNoteOn(q, first.newCorrectIndices, 67, false);
    expect(second.accepted).toBe(true);
    const third = evaluateTrainingNoteOn(q, second.newCorrectIndices, 72, false);
    expect(third.completed).toBe(true);
  });

  it('requires ordered scale input left to right', () => {
    const q = makeQuestion({
      ordered: true,
      notes: [
        { noteName: 'C4', midi: 60, pitchClass: 0, staff: 1, isTarget: true },
        { noteName: 'D4', midi: 62, pitchClass: 2, staff: 1, isTarget: true },
      ],
      layout: 'horizontal',
    });
    const wrong = evaluateTrainingNoteOn(q, [], 62, false);
    expect(wrong.accepted).toBe(false);
    const right = evaluateTrainingNoteOn(q, [], 60, false);
    expect(right.accepted).toBe(true);
  });

  it('ignores wrong notes', () => {
    const q = makeQuestion();
    const wrong = evaluateTrainingNoteOn(q, [], 61, false);
    expect(wrong.accepted).toBe(false);
    expect(wrong.completed).toBe(false);
  });

  it('activates dying slot and spawns next enemy immediately on defeat', () => {
    const runtime = createInitialTrainingRuntime();
    performTrainingDefeat(runtime, 1.5, 1);
    expect(runtime.dyingEnemy.active).toBe(true);
    expect(runtime.dyingEnemy.typeIndex).toBe(0);
    expect(runtime.dyingEnemy.alpha).toBe(1);
    expect(runtime.dyingEnemy.offsetX).toBe(0);
    expect(runtime.dyingEnemy.slashUntilSec).toBeGreaterThan(1.5);
    expect(runtime.enemy.slashUntilSec).toBe(0);
    expect(runtime.guardPoseUntilSec).toBeCloseTo(2.5);
    expect(runtime.enemy.typeIndex).toBe(1);
    expect(runtime.enemy.fadeAlpha).toBe(1);
  });

  it('fades dying enemy and deactivates when alpha reaches zero', () => {
    const runtime = createInitialTrainingRuntime();
    performTrainingDefeat(runtime, 1.5, 0);
    tickTrainingEnemy(runtime, 1.6, 0.5);
    expect(runtime.dyingEnemy.alpha).toBeLessThan(1);
    expect(runtime.dyingEnemy.offsetX).toBeGreaterThan(0);
    tickTrainingEnemy(runtime, 2.0, 0.5);
    expect(runtime.dyingEnemy.active).toBe(false);
  });

  it('advances elapsedSec in practice mode without finishing when durationSec is infinite', () => {
    const runtime = createInitialTrainingRuntime();
    runtime.durationSec = Number.POSITIVE_INFINITY;
    runtime.elapsedSec = 0;
    const finished = tickTrainingTimer(runtime, 0.5);
    expect(finished).toBe(false);
    expect(runtime.result).toBe('playing');
    expect(runtime.elapsedSec).toBeCloseTo(0.5);
  });

  it('uses sequential keyboard hints for ordered inversions and voice input', () => {
    const ordered = makeQuestion({
      ordered: true,
      notes: [
        { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
        { noteName: 'G4', midi: 67, pitchClass: 7, staff: 1, isTarget: true },
        { noteName: 'C5', midi: 72, pitchClass: 0, staff: 1, isTarget: true },
      ],
    });
    expect(shouldUseTrainingSequentialKeyboardHints(ordered, 'chord', false)).toBe(true);
    expect(getTrainingSequentialKeyboardHints(ordered, [], false)).toEqual({
      nextMidi: 64,
      pendingMidis: [67, 72],
      completedMidis: [],
    });
    expect(getTrainingSequentialKeyboardHints(ordered, [0], false)).toEqual({
      nextMidi: 67,
      pendingMidis: [72],
      completedMidis: [64],
    });

    const chord = makeQuestion();
    expect(shouldUseTrainingSequentialKeyboardHints(chord, 'chord', true)).toBe(true);
    expect(getTrainingSequentialKeyboardHints(chord, [], true)).toEqual({
      nextMidi: 60,
      pendingMidis: [64, 67],
      completedMidis: [],
    });
    expect(getTrainingSequentialKeyboardHints(chord, [0], true)).toEqual({
      nextMidi: 64,
      pendingMidis: [67],
      completedMidis: [60],
    });
  });

  it('keeps interval keyboard hints non-sequential even with voice input', () => {
    const interval = makeQuestion({
      notes: [
        { noteName: 'C4', midi: 60, pitchClass: 0, staff: 1, isTarget: false },
        { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
      ],
    });
    expect(shouldUseTrainingSequentialKeyboardHints(interval, 'interval', true)).toBe(false);
  });

  it('completes grouped voicings sequentially and scores per voicing', () => {
    const q = makeQuestion({
      layout: 'grouped',
      scorePerVoicing: true,
      playRootOnFirstCorrect: true,
      voicingGroupCount: 2,
      promptLabel: 'Cm7',
      notes: [
        { noteName: 'D3', midi: 50, pitchClass: 2, staff: 2, isTarget: true, groupIndex: 0 },
        { noteName: 'G3', midi: 55, pitchClass: 7, staff: 2, isTarget: true, groupIndex: 0 },
        { noteName: 'Bb3', midi: 58, pitchClass: 10, staff: 2, isTarget: true, groupIndex: 0 },
        { noteName: 'F4', midi: 65, pitchClass: 5, staff: 1, isTarget: true, groupIndex: 0 },
        { noteName: 'C3', midi: 48, pitchClass: 0, staff: 2, isTarget: true, groupIndex: 1 },
        { noteName: 'Eb4', midi: 63, pitchClass: 3, staff: 1, isTarget: true, groupIndex: 1 },
      ],
    });
    const first = evaluateTrainingNoteOn(q, [], 50, false);
    expect(first.accepted).toBe(true);
    expect(first.voicingCompleted).toBe(false);
    expect(first.matchedGroupIndex).toBe(0);

    const groupOneDone = evaluateTrainingNoteOn(q, [0, 1, 2], 65, false);
    expect(groupOneDone.voicingCompleted).toBe(true);
    expect(groupOneDone.completed).toBe(false);

    const wrongGroup = evaluateTrainingNoteOn(q, [0, 1, 2, 3], 48, false);
    expect(wrongGroup.accepted).toBe(true);
    expect(wrongGroup.voicingCompleted).toBe(false);

    const allDone = evaluateTrainingNoteOn(q, [0, 1, 2, 3, 4], 63, false);
    expect(allDone.voicingCompleted).toBe(true);
    expect(allDone.completed).toBe(true);
  });

  it('highlights interval reference keys in both modes and target keys only in practice', () => {
    const q = makeQuestion({
      notes: [
        { noteName: 'C4', midi: 60, pitchClass: 0, staff: 1, isTarget: false },
        { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
      ],
    });
    expect(getTrainingKeyboardReferenceMidis(q)).toEqual([60]);
    expect(getTrainingKeyboardHintMidis(q, [], true)).toEqual([64]);
    expect(getTrainingKeyboardHintMidis(q, [], false)).toEqual([]);
    expect(getTrainingKeyboardHintMidis(q, [1], true)).toEqual([]);
  });

  describe('mic sustained note carry-over integration', () => {
    const stubLevels = (entries: readonly (readonly [number, number])[]): Float32Array => {
      const levels = new Float32Array(128);
      for (const [midi, level] of entries) levels[midi] = level;
      return levels;
    };

    const bitMask = (midis: readonly number[]): { lo: number; hi: number } => {
      let lo = 0;
      let hi = 0;
      for (const m of midis) {
        if (m >= 32 && m < 64) lo |= 1 << (m & 31);
        else if (m >= 64 && m < 96) hi |= 1 << (m & 31);
      }
      return { lo, hi };
    };

    it('does not auto-clear next scale question first note from held final note wobble or short dropout', () => {
      const scaleQ1 = makeQuestion({
        questionKey: 'scale-1',
        layout: 'horizontal',
        ordered: true,
        notes: [
          { noteName: 'F4', midi: 65, pitchClass: 5, staff: 1, isTarget: true },
          { noteName: 'G4', midi: 67, pitchClass: 7, staff: 1, isTarget: true },
        ],
      });
      const scaleQ2 = makeQuestion({
        questionKey: 'scale-2',
        layout: 'horizontal',
        ordered: true,
        notes: [
          { noteName: 'G4', midi: 67, pitchClass: 7, staff: 1, isTarget: true },
          { noteName: 'A4', midi: 69, pitchClass: 9, staff: 1, isTarget: true },
        ],
      });
      const tracker = createPolyOnsetTracker();
      const { thresholds, config } = scalePolyOnsetForSensitivity(3);
      let activeQuestion = scaleQ1;
      let correctIndices: number[] = [];
      const feed = (
        entries: readonly (readonly [number, number])[],
        evidence?: Parameters<typeof stepPolyOnsetTracker>[7],
      ): void => {
        stepPolyOnsetTracker(
          tracker,
          stubLevels(entries),
          thresholds,
          config,
          (midi) => {
            const evalResult = evaluateTrainingNoteOn(activeQuestion, correctIndices, midi, false);
            if (!evalResult.accepted) return;
            correctIndices = evalResult.newCorrectIndices;
            if (evalResult.completed) {
              activeQuestion = scaleQ2;
              correctIndices = [];
            }
          },
          () => undefined,
          0,
          evidence,
        );
      };

      const gMask = bitMask([67]);
      feed([[65, 0.96]], { dominantMidi: 65, attackMidi: 65, peakDb: -35, riseDb: 10, riseMaskLo: 0, riseMaskHi: bitMask([65]).hi });
      feed([[67, 0.96]], { dominantMidi: 67, attackMidi: 67, peakDb: -35, riseDb: 10, riseMaskLo: 0, riseMaskHi: gMask.hi });
      expect(activeQuestion.questionKey).toBe('scale-2');
      expect(correctIndices).toEqual([]);

      // Hold G4 with wobble and brief dip -> must NOT advance scale-2.
      for (let i = 0; i < 6; i += 1) {
        feed([[67, 0.9]], { dominantMidi: 67, attackMidi: -1, peakDb: -38, riseDb: 0, riseMaskLo: 0, riseMaskHi: 0 });
      }
      feed([[67, 0.55]], { dominantMidi: 67, attackMidi: -1, peakDb: -39, riseDb: 0, riseMaskLo: 0, riseMaskHi: 0 });
      feed([[67, 0.25]], { dominantMidi: 67, attackMidi: -1, peakDb: -42, riseDb: 0, riseMaskLo: 0, riseMaskHi: 0 });
      feed([[67, 0.96]], { dominantMidi: 67, attackMidi: -1, peakDb: -36, riseDb: 0, riseMaskLo: 0, riseMaskHi: 0 });
      expect(correctIndices).toEqual([]);

      // Genuine re-strike on G4 advances index 0 once.
      feed([[67, 0.96]], { dominantMidi: 67, attackMidi: 67, peakDb: -34, riseDb: 10, riseMaskLo: 0, riseMaskHi: gMask.hi });
      expect(correctIndices).toEqual([0]);
    });

    it('advances only newly struck notes when holding shared tones across unordered voicing switch', () => {
      const voicingQ1 = makeQuestion({
        questionKey: 'voicing-1',
        layout: 'stacked',
        ordered: false,
        notes: [
          { noteName: 'C4', midi: 60, pitchClass: 0, staff: 1, isTarget: true },
          { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
        ],
      });
      const voicingQ2 = makeQuestion({
        questionKey: 'voicing-2',
        layout: 'stacked',
        ordered: false,
        notes: [
          { noteName: 'C4', midi: 60, pitchClass: 0, staff: 1, isTarget: true },
          { noteName: 'E4', midi: 64, pitchClass: 4, staff: 1, isTarget: true },
          { noteName: 'G4', midi: 67, pitchClass: 7, staff: 1, isTarget: true },
          { noteName: 'B4', midi: 71, pitchClass: 11, staff: 1, isTarget: true },
        ],
      });
      const tracker = createPolyOnsetTracker();
      const { thresholds, config } = scalePolyOnsetForSensitivity(3);
      let activeQuestion = voicingQ1;
      let correctIndices: number[] = [];
      const feed = (
        entries: readonly (readonly [number, number])[],
        evidence: Parameters<typeof stepPolyOnsetTracker>[7],
      ): void => {
        stepPolyOnsetTracker(
          tracker,
          stubLevels(entries),
          thresholds,
          config,
          (midi) => {
            const evalResult = evaluateTrainingNoteOn(activeQuestion, correctIndices, midi, false);
            if (!evalResult.accepted) return;
            correctIndices = evalResult.newCorrectIndices;
            if (evalResult.completed) {
              activeQuestion = voicingQ2;
              correctIndices = [];
            }
          },
          () => undefined,
          0,
          evidence,
        );
      };

      const q1Peaks = bitMask([60, 64]);
      for (let i = 0; i < 3; i += 1) {
        feed([[60, 0.95], [64, 0.95]], {
          dominantMidi: 60, attackMidi: i === 0 ? 60 : -1, peakDb: -32, riseDb: i === 0 ? 12 : 1, chordAttack: i === 0,
          peakMaskLo: q1Peaks.lo, peakMaskHi: q1Peaks.hi,
          brightMaskLo: q1Peaks.lo, brightMaskHi: q1Peaks.hi,
          riseMaskLo: i === 0 ? q1Peaks.lo : 0, riseMaskHi: i === 0 ? q1Peaks.hi : 0,
        });
      }
      expect(activeQuestion.questionKey).toBe('voicing-2');
      expect(correctIndices).toEqual([]);

      // Sustain C4/E4 long enough to wobble and set recentDip.
      for (let i = 0; i < 6; i += 1) {
        feed([[60, 0.85], [64, 0.85]], {
          dominantMidi: 60, attackMidi: -1, peakDb: -35, riseDb: 0, chordAttack: false,
          peakMaskLo: q1Peaks.lo, peakMaskHi: q1Peaks.hi, riseMaskLo: 0, riseMaskHi: 0,
        });
      }
      feed([[60, 0.58], [64, 0.58]], {
        dominantMidi: 60, attackMidi: -1, peakDb: -36, riseDb: 0, chordAttack: false,
        peakMaskLo: q1Peaks.lo, peakMaskHi: q1Peaks.hi, riseMaskLo: 0, riseMaskHi: 0,
      });

      // Strike ONLY G4 and B4 while holding C4 and E4.
      const allPeaks = bitMask([60, 64, 67, 71]);
      const newRise = bitMask([67, 71]);
      feed([[60, 0.82], [64, 0.82], [67, 0.96], [71, 0.95]], {
        dominantMidi: 67, attackMidi: 67, peakDb: -28, riseDb: 11, chordAttack: true,
        peakMaskLo: allPeaks.lo, peakMaskHi: allPeaks.hi,
        brightMaskLo: allPeaks.lo, brightMaskHi: allPeaks.hi,
        riseMaskLo: newRise.lo, riseMaskHi: newRise.hi,
      });
      // Only G4 (index 2) and B4 (index 3) advance; held C4 (0) and E4 (1) do not.
      expect([...correctIndices].sort((a, b) => a - b)).toEqual([2, 3]);

      // Re-striking C4 and E4 with per-note rise advances both once and completes the voicing.
      feed([[60, 0.6], [64, 0.6], [67, 0.85], [71, 0.85]], {
        dominantMidi: 67, attackMidi: -1, peakDb: -35, riseDb: 0, chordAttack: false,
        peakMaskLo: allPeaks.lo, peakMaskHi: allPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
      });
      const restrike = bitMask([60, 64]);
      for (let i = 0; i < 6; i += 1) {
        feed([[60, 0.85], [64, 0.85], [67, 0.85], [71, 0.85]], {
          dominantMidi: 60, attackMidi: -1, peakDb: -35, riseDb: 0, chordAttack: false,
          peakMaskLo: allPeaks.lo, peakMaskHi: allPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
        });
      }
      feed([[60, 0.58], [64, 0.58], [67, 0.85], [71, 0.85]], {
        dominantMidi: 60, attackMidi: -1, peakDb: -36, riseDb: 0, chordAttack: false,
        peakMaskLo: allPeaks.lo, peakMaskHi: allPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
      });
      feed([[60, 0.92], [64, 0.92], [67, 0.85], [71, 0.85]], {
        dominantMidi: 60, attackMidi: 60, peakDb: -28, riseDb: 11, chordAttack: true,
        peakMaskLo: allPeaks.lo, peakMaskHi: allPeaks.hi,
        brightMaskLo: allPeaks.lo, brightMaskHi: allPeaks.hi,
        riseMaskLo: restrike.lo, riseMaskHi: restrike.hi,
      });
      expect(correctIndices).toEqual([]);
      expect(activeQuestion.questionKey).toBe('voicing-2');
    });
  });
});
