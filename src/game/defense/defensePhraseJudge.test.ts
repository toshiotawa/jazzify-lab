import { PitchOnsetTracker } from '@/utils/pitchInput/pitchOnsetTracker';
import {
  createPolyOnsetTracker,
  scalePolyOnsetForSensitivity,
  stepPolyOnsetTracker,
} from '@/utils/pitchInput/polyPitchActiveSet';
import {
  createInitialPhraseJudgeState,
  evaluateDefensePhraseNoteOn,
  getDefenseExpectedPitchCandidates,
  getDefensePhraseKeyboardHints,
  isDefenseWaitingForSamePitchRepeat,
  nextPhraseIndex,
  resetDefensePhraseProgressForNextCycle,
} from '@/game/defense/defensePhraseJudge';
import type { DefensePhrase } from '@/game/defense/defenseTypes';

const phraseA: DefensePhrase = {
  id: 'a',
  orderIndex: 0,
  title: 'A',
  audioUrl: 'https://example.com/a.mp3',
  loopStartMeasure: null,
  loopEndMeasure: null,
  keyFifths: null,
  requiredCompletionCount: null,
  chords: [
    {
      id: 'c0',
      orderIndex: 0,
      chordName: 'Dm7',
      measureNumber: 1,
      notes: [
        { orderIndex: 0, pitchMidi: 62, pitchClass: 2, noteName: 'D4', staff: 1, stepIndex: 0 },
        { orderIndex: 1, pitchMidi: 64, pitchClass: 4, noteName: 'E4', staff: 1, stepIndex: 1 },
      ],
    },
    {
      id: 'c1',
      orderIndex: 1,
      chordName: 'G7',
      measureNumber: 2,
      notes: [
        { orderIndex: 0, pitchMidi: 67, pitchClass: 7, noteName: 'G4', staff: 1, stepIndex: 0 },
      ],
    },
  ],
};

describe('defensePhraseJudge', () => {
  it('fires attack on each correct note in note mode', () => {
    let state = createInitialPhraseJudgeState(0);
    const phrases = [phraseA];

    const first = evaluateDefensePhraseNoteOn(phrases, 1, state, 2);
    expect(first.attack).toBe(true);
    expect(first.phraseCompleted).toBe(false);
    expect(first.measureCompleted).toBe(false);
    state = first.nextState;

    const second = evaluateDefensePhraseNoteOn(phrases, 1, state, 4);
    expect(second.attack).toBe(true);
    expect(second.phraseCompleted).toBe(false);
    expect(second.measureCompleted).toBe(true);
    state = second.nextState;

    const third = evaluateDefensePhraseNoteOn(phrases, 1, state, 7);
    expect(third.attack).toBe(true);
    expect(third.phraseCompleted).toBe(true);
    expect(third.measureCompleted).toBe(true);
    expect(third.completionCount).toBe(1);
    expect(third.pendingSwitch).toBe(true);
  });

  it('fires attack only on measure complete in measure mode', () => {
    let state = createInitialPhraseJudgeState(0);
    const phrases = [phraseA];

    const first = evaluateDefensePhraseNoteOn(phrases, 1, state, 2, false, 'measure');
    expect(first.attack).toBe(false);
    expect(first.phraseCompleted).toBe(false);
    expect(first.measureCompleted).toBe(false);
    state = first.nextState;

    const second = evaluateDefensePhraseNoteOn(phrases, 1, state, 4, false, 'measure');
    expect(second.attack).toBe(true);
    expect(second.phraseCompleted).toBe(false);
    expect(second.measureCompleted).toBe(true);
    state = second.nextState;

    const third = evaluateDefensePhraseNoteOn(phrases, 1, state, 7, false, 'measure');
    expect(third.attack).toBe(true);
    expect(third.phraseCompleted).toBe(true);
    expect(third.measureCompleted).toBe(true);
    expect(third.completionCount).toBe(1);
    expect(third.pendingSwitch).toBe(true);
  });

  it('ignores wrong notes', () => {
    const state = createInitialPhraseJudgeState(0);
    const result = evaluateDefensePhraseNoteOn([phraseA], 1, state, 0);
    expect(result.attack).toBe(false);
    expect(result.nextState).toBe(state);
  });

  it('nextPhraseIndex wraps', () => {
    expect(nextPhraseIndex([phraseA, { ...phraseA, id: 'b', orderIndex: 1 }], 1)).toBe(0);
  });

  it('does not set pendingSwitch when autoAdvance is false', () => {
    let state = createInitialPhraseJudgeState(0);
    const phrases = [phraseA];

    const first = evaluateDefensePhraseNoteOn(phrases, 1, state, 2, false, 'note', false);
    state = first.nextState;
    const second = evaluateDefensePhraseNoteOn(phrases, 1, state, 4, false, 'note', false);
    state = second.nextState;
    const third = evaluateDefensePhraseNoteOn(phrases, 1, state, 7, false, 'note', false);

    expect(third.phraseCompleted).toBe(true);
    expect(third.completionCount).toBe(1);
    expect(third.pendingSwitch).toBe(false);
    expect(third.nextState.pendingSwitch).toBe(false);
  });

  it('rejects G7-only pitch classes before Dm7 is complete', () => {
    const grandStaffPhrase: DefensePhrase = {
      id: 'grand',
      orderIndex: 0,
      title: 'Dm7 | G7',
      audioUrl: 'https://example.com/grand.mp3',
      loopStartMeasure: null,
      loopEndMeasure: null,
      keyFifths: null,
      requiredCompletionCount: null,
      chords: [
        {
          id: 'dm7',
          orderIndex: 0,
          chordName: 'Dm7',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 50, pitchClass: 2, noteName: 'D3', staff: 2, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 57, pitchClass: 9, noteName: 'A3', staff: 2, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 60, pitchClass: 0, noteName: 'C4', staff: 1, stepIndex: 0 },
            { orderIndex: 4, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 0 },
          ],
        },
        {
          id: 'g7',
          orderIndex: 1,
          chordName: 'G7',
          measureNumber: 2,
          notes: [
            { orderIndex: 0, pitchMidi: 43, pitchClass: 7, noteName: 'G2', staff: 2, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 59, pitchClass: 11, noteName: 'B3', staff: 2, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 62, pitchClass: 2, noteName: 'D4', staff: 1, stepIndex: 0 },
            { orderIndex: 4, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 0 },
          ],
        },
      ],
    };
    const phrases = [grandStaffPhrase];
    const initial = createInitialPhraseJudgeState(0);

    const gOnly = evaluateDefensePhraseNoteOn(phrases, 1, initial, 7);
    expect(gOnly.attack).toBe(false);
    expect(gOnly.nextState).toBe(initial);

    const bOnly = evaluateDefensePhraseNoteOn(phrases, 1, initial, 11);
    expect(bOnly.attack).toBe(false);
    expect(bOnly.nextState).toBe(initial);

    const commonF = evaluateDefensePhraseNoteOn(phrases, 1, initial, 5);
    expect(commonF.attack).toBe(true);
    expect(commonF.nextState.chordIndex).toBe(0);
    expect(commonF.nextState.correctNoteIndices).toEqual(new Set([1, 4]));
    expect(commonF.nextState.correctNoteIndices.has(0)).toBe(false);

    let state = commonF.nextState;
    for (const pc of [2, 9] as const) {
      const step = evaluateDefensePhraseNoteOn(phrases, 1, state, pc);
      expect(step.nextState.chordIndex).toBe(0);
      state = step.nextState;
    }
    const afterDm7 = evaluateDefensePhraseNoteOn(phrases, 1, state, 0);
    expect(afterDm7.measureCompleted).toBe(true);
    expect(afterDm7.nextState.chordIndex).toBe(1);
    expect(afterDm7.nextState.correctNoteIndices.size).toBe(0);
  });

  it('fires attack only when voicing completes in chord voicing mode', () => {
    const voicingPhrase: DefensePhrase = {
      ...phraseA,
      chords: [
        {
          id: 'cv0',
          orderIndex: 0,
          chordName: 'Gm7(9)',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 58, pitchClass: 10, noteName: 'Bb3', staff: 2, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 62, pitchClass: 2, noteName: 'D4', staff: 1, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 69, pitchClass: 9, noteName: 'A4', staff: 1, stepIndex: 0 },
          ],
        },
      ],
    };
    const phrases = [voicingPhrase];
    const initial = createInitialPhraseJudgeState(0);
    const cvOpts = ['measure', true, 'chord_voicing', true] as const;

    const first = evaluateDefensePhraseNoteOn(phrases, 1, initial, 5, false, ...cvOpts);
    expect(first.attack).toBe(false);
    let state = first.nextState;

    const second = evaluateDefensePhraseNoteOn(phrases, 1, state, 10, false, ...cvOpts);
    expect(second.attack).toBe(false);
    state = second.nextState;

    const third = evaluateDefensePhraseNoteOn(phrases, 1, state, 2, false, ...cvOpts);
    expect(third.attack).toBe(false);
    state = third.nextState;

    const complete = evaluateDefensePhraseNoteOn(phrases, 1, state, 9, false, ...cvOpts);
    expect(complete.attack).toBe(true);
    expect(complete.measureCompleted).toBe(true);
  });

  it('fires attack on voicing complete even when attack_trigger is note', () => {
    const voicingPhrase: DefensePhrase = {
      ...phraseA,
      chords: [
        {
          id: 'cv0',
          orderIndex: 0,
          chordName: 'Gm7(9)',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 58, pitchClass: 10, noteName: 'Bb3', staff: 2, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 62, pitchClass: 2, noteName: 'D4', staff: 1, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 69, pitchClass: 9, noteName: 'A4', staff: 1, stepIndex: 0 },
          ],
        },
      ],
    };
    const phrases = [voicingPhrase];
    const initial = createInitialPhraseJudgeState(0);

    const first = evaluateDefensePhraseNoteOn(
      phrases, 1, initial, 5, false, 'note', true, 'chord_voicing', true,
    );
    expect(first.attack).toBe(false);
    let state = first.nextState;

    const second = evaluateDefensePhraseNoteOn(
      phrases, 1, state, 10, false, 'note', true, 'chord_voicing', true,
    );
    expect(second.attack).toBe(false);
    state = second.nextState;

    const third = evaluateDefensePhraseNoteOn(
      phrases, 1, state, 2, false, 'note', true, 'chord_voicing', true,
    );
    expect(third.attack).toBe(false);
    state = third.nextState;

    const complete = evaluateDefensePhraseNoteOn(
      phrases, 1, state, 9, false, 'note', true, 'chord_voicing', true,
    );
    expect(complete.attack).toBe(true);
  });

  it('fires attack per step when one measure has multiple voicings', () => {
    const twoStepPhrase: DefensePhrase = {
      ...phraseA,
      chords: [
        {
          id: 'dm7-g7',
          orderIndex: 0,
          chordName: 'Dm7 | G7',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 50, pitchClass: 2, noteName: 'D3', staff: 2, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 57, pitchClass: 9, noteName: 'A3', staff: 2, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 60, pitchClass: 0, noteName: 'C4', staff: 1, stepIndex: 0 },
            { orderIndex: 4, pitchMidi: 43, pitchClass: 7, noteName: 'G2', staff: 2, stepIndex: 1 },
            { orderIndex: 5, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 1 },
            { orderIndex: 6, pitchMidi: 59, pitchClass: 11, noteName: 'B3', staff: 2, stepIndex: 1 },
            { orderIndex: 7, pitchMidi: 62, pitchClass: 2, noteName: 'D4', staff: 1, stepIndex: 1 },
          ],
        },
      ],
    };
    const phrases = [twoStepPhrase];
    let state = createInitialPhraseJudgeState(0);
    const cvOpts = ['measure', true, 'chord_voicing', true] as const;

    for (const pc of [2, 5, 9] as const) {
      const step = evaluateDefensePhraseNoteOn(phrases, 1, state, pc, false, ...cvOpts);
      expect(step.attack).toBe(false);
      state = step.nextState;
    }

    const dm7Complete = evaluateDefensePhraseNoteOn(phrases, 1, state, 0, false, ...cvOpts);
    expect(dm7Complete.attack).toBe(true);
    expect(dm7Complete.measureCompleted).toBe(false);
    state = dm7Complete.nextState;

    for (const pc of [7, 5, 11] as const) {
      const step = evaluateDefensePhraseNoteOn(phrases, 1, state, pc, false, ...cvOpts);
      expect(step.attack).toBe(false);
      state = step.nextState;
    }

    const g7Complete = evaluateDefensePhraseNoteOn(phrases, 1, state, 2, false, ...cvOpts);
    expect(g7Complete.attack).toBe(true);
    expect(g7Complete.measureCompleted).toBe(true);
  });

  it('plays root only when labeled voicing completes in chord voicing mode', () => {
    const voicingPhrase: DefensePhrase = {
      ...phraseA,
      chords: [
        {
          id: 'cv0',
          orderIndex: 0,
          chordName: 'Gm7(9)',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 53, pitchClass: 5, noteName: 'F3', staff: 2, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 58, pitchClass: 10, noteName: 'Bb3', staff: 2, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 62, pitchClass: 2, noteName: 'D4', staff: 1, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 69, pitchClass: 9, noteName: 'A4', staff: 1, stepIndex: 0 },
          ],
        },
      ],
    };
    const phrases = [voicingPhrase];
    const initial = createInitialPhraseJudgeState(0);

    const first = evaluateDefensePhraseNoteOn(
      phrases,
      1,
      initial,
      5,
      false,
      'measure',
      true,
      'chord_voicing',
      true,
    );
    expect(first.playRootMidi).toBeNull();

    let state = first.nextState;
    const second = evaluateDefensePhraseNoteOn(
      phrases,
      1,
      state,
      10,
      false,
      'measure',
      true,
      'chord_voicing',
      true,
    );
    expect(second.playRootMidi).toBeNull();
    state = second.nextState;

    const third = evaluateDefensePhraseNoteOn(
      phrases,
      1,
      state,
      2,
      false,
      'measure',
      true,
      'chord_voicing',
      true,
    );
    expect(third.playRootMidi).toBeNull();
    state = third.nextState;

    const complete = evaluateDefensePhraseNoteOn(
      phrases,
      1,
      state,
      9,
      false,
      'measure',
      true,
      'chord_voicing',
      true,
    );
    expect(complete.playRootMidi).not.toBeNull();
    expect(complete.measureCompleted).toBe(true);
  });

  it('voice sequential requires lowest MIDI first in a simultaneous chord', () => {
    const chordPhrase: DefensePhrase = {
      ...phraseA,
      chords: [
        {
          id: 'c-sim',
          orderIndex: 0,
          chordName: 'C',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 67, pitchClass: 7, noteName: 'G4', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 60, pitchClass: 0, noteName: 'C4', staff: 1, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 64, pitchClass: 4, noteName: 'E4', staff: 1, stepIndex: 0 },
          ],
        },
      ],
    };
    const phrases = [chordPhrase];
    const initial = createInitialPhraseJudgeState(0);

    const skipHigh = evaluateDefensePhraseNoteOn(phrases, 1, initial, 7, true);
    expect(skipHigh.attack).toBe(false);
    expect(skipHigh.nextState).toBe(initial);

    const anyOrderMidi = evaluateDefensePhraseNoteOn(phrases, 1, initial, 7, false);
    expect(anyOrderMidi.nextState.correctNoteIndices.size).toBe(1);

    const lowest = evaluateDefensePhraseNoteOn(phrases, 1, initial, 0, true);
    expect(lowest.nextState.correctNoteIndices.size).toBe(1);
    expect(lowest.attack).toBe(true);

    const middle = evaluateDefensePhraseNoteOn(phrases, 1, lowest.nextState, 4, true);
    expect(middle.nextState.correctNoteIndices.size).toBe(2);
    expect(middle.attack).toBe(true);

    const top = evaluateDefensePhraseNoteOn(phrases, 1, middle.nextState, 7, true);
    expect(top.attack).toBe(true);
    expect(top.phraseCompleted).toBe(true);

    const hints = getDefensePhraseKeyboardHints(phrases, initial, true);
    expect(hints.nextMidi).toBe(60);
    expect(hints.pendingMidis).toEqual(expect.arrayContaining([64, 67]));
    expect(hints.completedMidis).toEqual([]);
  });

  it('sets repeat mask when next expected pitch matches last accepted', () => {
    const sameNotePhrase: DefensePhrase = {
      id: 'repeat',
      orderIndex: 0,
      title: 'Repeat',
      audioUrl: 'https://example.com/repeat.mp3',
      loopStartMeasure: null,
      loopEndMeasure: null,
      keyFifths: null,
      requiredCompletionCount: null,
      chords: [
        {
          id: 'f-repeat',
          orderIndex: 0,
          chordName: 'F',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 1 },
            { orderIndex: 2, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 2 },
          ],
        },
        {
          id: 'c-repeat',
          orderIndex: 1,
          chordName: 'C',
          measureNumber: 2,
          notes: [
            { orderIndex: 0, pitchMidi: 72, pitchClass: 0, noteName: 'C5', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 72, pitchClass: 0, noteName: 'C5', staff: 1, stepIndex: 1 },
          ],
        },
      ],
    };
    let state = createInitialPhraseJudgeState(0);
    const afterFirst = evaluateDefensePhraseNoteOn([sameNotePhrase], 1, state, 5, true);
    state = afterFirst.nextState;
    expect(isDefenseWaitingForSamePitchRepeat([sameNotePhrase], state, true)).toBe(true);
    const candidates = getDefenseExpectedPitchCandidates([sameNotePhrase], state, true);
    expect(candidates.repeatPitchClassMask).toBe(1 << 5);

    const afterSecond = evaluateDefensePhraseNoteOn([sameNotePhrase], 1, state, 5, true);
    state = afterSecond.nextState;
    expect(isDefenseWaitingForSamePitchRepeat([sameNotePhrase], state, true)).toBe(true);
    expect(getDefenseExpectedPitchCandidates([sameNotePhrase], state, true).repeatPitchClassMask).toBe(1 << 5);

    const afterThird = evaluateDefensePhraseNoteOn([sameNotePhrase], 1, state, 5, true);
    state = afterThird.nextState;
    expect(isDefenseWaitingForSamePitchRepeat([sameNotePhrase], state, true)).toBe(false);
    expect(getDefenseExpectedPitchCandidates([sameNotePhrase], state, true).repeatPitchClassMask).toBe(0);

    const afterC = evaluateDefensePhraseNoteOn([sameNotePhrase], 1, state, 0, true);
    state = afterC.nextState;
    expect(isDefenseWaitingForSamePitchRepeat([sameNotePhrase], state, true)).toBe(true);
    expect(getDefenseExpectedPitchCandidates([sameNotePhrase], state, true).repeatPitchClassMask).toBe(1 << 0);
  });

  it('getDefenseExpectedPitchCandidates はフレーズ末尾でループ先頭も含める', () => {
    const state = {
      ...createInitialPhraseJudgeState(0),
      chordIndex: 1,
      targetStepIndex: 0,
      correctNoteIndices: new Set<number>(),
    };
    const candidates = getDefenseExpectedPitchCandidates([phraseA], state, true);
    expect(candidates.midis).toEqual(expect.arrayContaining([67, 62]));
  });
  it('requires seven separate strikes across a D E F G E D loop boundary', () => {
    const midis = [62, 64, 65, 67, 64, 62];
    const phrase: DefensePhrase = {
      ...phraseA,
      chords: [{
        ...phraseA.chords[0],
        notes: midis.map((pitchMidi, stepIndex) => ({
          orderIndex: stepIndex, pitchMidi, pitchClass: pitchMidi % 12,
          noteName: '', staff: 1, stepIndex,
        })),
      }],
    };
    let state = createInitialPhraseJudgeState(0);
    const tracker = new PitchOnsetTracker({ pitchStableFrames: 1 });
    let accepted = 0;
    const feed = (prediction: number, attackDb: number, frameIndex: number): void => {
      const candidates = getDefenseExpectedPitchCandidates([phrase], state, true);
      tracker.setExpectedPitchCandidates(candidates.pitchClassMask, candidates.midis, candidates.repeatPitchClassMask);
      for (const event of tracker.processFrame({ prediction, confidence: 0.99, volume: 0.01, attackDb }, frameIndex)) {
        if (event.type !== 'noteOn') continue;
        const result = evaluateDefensePhraseNoteOn([phrase], 100, state, event.note % 12, true);
        if (result.nextState !== state) accepted += 1;
        state = result.nextState;
      }
    };
    midis.forEach((midi, index) => {
      feed(midi, -20, index * 20);
      feed(midi, -20, index * 20 + 1);
    });
    expect(accepted).toBe(6);
    expect(state.targetStepIndex).toBe(0);
    expect(state.completionCount).toBe(1);
    for (let frameIndex = 102; frameIndex <= 115; frameIndex += 1) feed(74, -20, frameIndex);
    expect(accepted).toBe(6);
    feed(74, -32, 116);
    feed(74, -20, 117);
    expect(accepted).toBe(7);
    expect(state.targetStepIndex).toBe(1);

    const boundary = { ...state, targetStepIndex: 5, lastAcceptedPitchClass: 4 };
    expect(getDefenseExpectedPitchCandidates([phrase], boundary, true).repeatPitchClassMask).toBe(1 << 2);
  });

  it('sets pendingSwitch after three phrase completions', () => {
    let state = createInitialPhraseJudgeState(0);
    const phrases = [phraseA];
    const completeOnce = (): void => {
      state = evaluateDefensePhraseNoteOn(phrases, 3, state, 2).nextState;
      state = evaluateDefensePhraseNoteOn(phrases, 3, state, 4).nextState;
      state = evaluateDefensePhraseNoteOn(phrases, 3, state, 7).nextState;
    };
    completeOnce();
    expect(state.completionCount).toBe(1);
    expect(state.pendingSwitch).toBe(false);
    completeOnce();
    expect(state.completionCount).toBe(2);
    completeOnce();
    expect(state.pendingSwitch).toBe(true);
  });

  it('resetDefensePhraseProgressForNextCycle keeps completion metadata', () => {
    const state = {
      ...createInitialPhraseJudgeState(0),
      chordIndex: 1,
      targetStepIndex: 1,
      correctNoteIndices: new Set([0]),
      revealedNoteIndices: new Set([0]),
      completionCount: 3,
      pendingSwitch: true,
      lastAcceptedPitchClass: 2,
    };
    const reset = resetDefensePhraseProgressForNextCycle(state);
    expect(reset.completionCount).toBe(3);
    expect(reset.pendingSwitch).toBe(true);
    expect(reset.chordIndex).toBe(0);
    expect(reset).not.toBe(state);
  });

  it('preserveClearedStateOnPendingSwitch keeps final measure cleared and blocks double-advance', () => {
    const phraseB: DefensePhrase = { ...phraseA, id: 'b', orderIndex: 1 };
    const phrases = [phraseA, phraseB];
    let state = createInitialPhraseJudgeState(0);

    state = evaluateDefensePhraseNoteOn(phrases, 1, state, 2, false, 'note', true, 'phrase', false, true).nextState;
    state = evaluateDefensePhraseNoteOn(phrases, 1, state, 4, false, 'note', true, 'phrase', false, true).nextState;
    const cleared = evaluateDefensePhraseNoteOn(phrases, 1, state, 7, false, 'note', true, 'phrase', false, true);

    expect(cleared.phraseCompleted).toBe(true);
    expect(cleared.pendingSwitch).toBe(true);
    expect(cleared.nextState.phraseIndex).toBe(0);
    expect(cleared.nextState.chordIndex).toBe(1);
    expect(cleared.nextState.targetStepIndex).toBe(1);
    expect(cleared.nextState.correctNoteIndices).toEqual(new Set([0]));
    expect(cleared.nextState.revealedNoteIndices).toEqual(new Set([0]));
    expect(cleared.nextState.pendingSwitch).toBe(true);

    // Keyboard hints and voice expected candidates are empty while cleared and awaiting switch.
    expect(getDefensePhraseKeyboardHints(phrases, cleared.nextState, false)).toEqual({
      nextMidi: null,
      pendingMidis: [],
      completedMidis: [],
    });
    expect(getDefenseExpectedPitchCandidates(phrases, cleared.nextState, true).midis).toEqual([]);

    // Any extra note while pendingSwitch stays a no-op (no extra attack or double-advance).
    const extra = evaluateDefensePhraseNoteOn(
      phrases,
      1,
      cleared.nextState,
      2,
      false,
      'note',
      true,
      'phrase',
      false,
      true,
    );
    expect(extra.attack).toBe(false);
    expect(extra.phraseCompleted).toBe(false);
    expect(extra.nextState).toBe(cleared.nextState);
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

    const pendingMask = (phrases: readonly DefensePhrase[], state: ReturnType<typeof createInitialPhraseJudgeState>, ordered: boolean): number => {
      let mask = 0;
      for (const midi of getDefensePhraseKeyboardHints(phrases, state, ordered).pendingMidis) {
        mask |= 1 << (((midi % 12) + 12) % 12);
      }
      return mask;
    };

    it('guards held shared tones across horizontal_unordered voicing switch (manual practice and auto-advance)', () => {
      const voicingA: DefensePhrase = {
        ...phraseA,
        id: 'v-a',
        orderIndex: 0,
        chords: [{
          id: 'va-c0',
          orderIndex: 0,
          chordName: 'C',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 60, pitchClass: 0, noteName: 'C4', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 64, pitchClass: 4, noteName: 'E4', staff: 1, stepIndex: 0 },
          ],
        }],
      };
      const voicingB: DefensePhrase = {
        ...phraseA,
        id: 'v-b',
        orderIndex: 1,
        chords: [{
          id: 'vb-c0',
          orderIndex: 0,
          chordName: 'Cmaj7',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 60, pitchClass: 0, noteName: 'C4', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 64, pitchClass: 4, noteName: 'E4', staff: 1, stepIndex: 0 },
            { orderIndex: 2, pitchMidi: 67, pitchClass: 7, noteName: 'G4', staff: 1, stepIndex: 0 },
            { orderIndex: 3, pitchMidi: 71, pitchClass: 11, noteName: 'B4', staff: 1, stepIndex: 0 },
          ],
        }],
      };

      const runSwitch = (manualPracticeSwitch: boolean): void => {
        const phrases = [voicingA, voicingB];
        const tracker = createPolyOnsetTracker();
        const { thresholds, config } = scalePolyOnsetForSensitivity(3);
        let state = createInitialPhraseJudgeState(0);
        let accepted = 0;

        const feed = (
          entries: readonly (readonly [number, number])[],
          evidence: Parameters<typeof stepPolyOnsetTracker>[7],
        ): void => {
          const mask = pendingMask(phrases, state, false);
          stepPolyOnsetTracker(
            tracker,
            stubLevels(entries),
            thresholds,
            config,
            (midi) => {
              const res = evaluateDefensePhraseNoteOn(
                phrases,
                1,
                state,
                midi % 12,
                false,
                'note',
                !manualPracticeSwitch,
                'phrase',
                false,
                false,
                true,
              );
              if (res.nextState === state) return;
              accepted += 1;
              state = res.pendingSwitch || (manualPracticeSwitch && res.phraseCompleted)
                ? createInitialPhraseJudgeState(1)
                : res.nextState;
            },
            () => undefined,
            mask,
            evidence,
          );
        };

        const aPeaks = bitMask([60, 64]);
        for (let i = 0; i < 3; i += 1) {
          feed([[60, 0.95], [64, 0.95]], {
            dominantMidi: 60, attackMidi: i === 0 ? 60 : -1, peakDb: -32, riseDb: i === 0 ? 12 : 1, chordAttack: i === 0,
            peakMaskLo: aPeaks.lo, peakMaskHi: aPeaks.hi,
            brightMaskLo: aPeaks.lo, brightMaskHi: aPeaks.hi,
            riseMaskLo: i === 0 ? aPeaks.lo : 0, riseMaskHi: i === 0 ? aPeaks.hi : 0,
          });
        }
        expect(state.phraseIndex).toBe(1);
        expect(state.correctNoteIndices.size).toBe(0);
        accepted = 0;

        // Sustain C4/E4 with wobble/dip while voicingB expects all four pitch classes.
        for (let i = 0; i < 6; i += 1) {
          feed([[60, 0.85], [64, 0.85]], {
            dominantMidi: 60, attackMidi: -1, peakDb: -35, riseDb: 0, chordAttack: false,
            peakMaskLo: aPeaks.lo, peakMaskHi: aPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
          });
        }
        feed([[60, 0.58], [64, 0.58]], {
          dominantMidi: 60, attackMidi: -1, peakDb: -36, riseDb: 0, chordAttack: false,
          peakMaskLo: aPeaks.lo, peakMaskHi: aPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
        });
        feed([[60, 0.25], [64, 0.25]], {
          dominantMidi: 60, attackMidi: -1, peakDb: -40, riseDb: 0, chordAttack: false,
          peakMaskLo: aPeaks.lo, peakMaskHi: aPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
        });
        feed([[60, 0.92], [64, 0.92]], {
          dominantMidi: 60, attackMidi: -1, peakDb: -35, riseDb: 0, chordAttack: false,
          peakMaskLo: aPeaks.lo, peakMaskHi: aPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
        });
        expect(accepted).toBe(0);
        expect(state.correctNoteIndices.size).toBe(0);

        // Strike ONLY G4 and B4 while holding C4 and E4.
        feed([[60, 0.58], [64, 0.58]], {
          dominantMidi: 60, attackMidi: -1, peakDb: -36, riseDb: 0, chordAttack: false,
          peakMaskLo: aPeaks.lo, peakMaskHi: aPeaks.hi, riseMaskLo: 0, riseMaskHi: 0,
        });
        const allPeaks = bitMask([60, 64, 67, 71]);
        const newRise = bitMask([67, 71]);
        for (let i = 0; i < 3; i += 1) {
          feed([[60, 0.82], [64, 0.82], [67, 0.96], [71, 0.95]], {
            dominantMidi: 67, attackMidi: i === 0 ? 67 : -1, peakDb: -28, riseDb: i === 0 ? 11 : 1, chordAttack: i === 0,
            peakMaskLo: allPeaks.lo, peakMaskHi: allPeaks.hi,
            brightMaskLo: allPeaks.lo, brightMaskHi: allPeaks.hi,
            riseMaskLo: i === 0 ? newRise.lo : 0, riseMaskHi: i === 0 ? newRise.hi : 0,
          });
        }
        // Only G4 (idx 2) and B4 (idx 3) accepted once each.
        expect(accepted).toBe(2);
        expect([...state.correctNoteIndices].sort((a, b) => a - b)).toEqual([2, 3]);

        // Re-strike C4 and E4 -> both accepted once and measure completes.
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
          riseMaskLo: aPeaks.lo, riseMaskHi: aPeaks.hi,
        });
        expect(accepted).toBe(4);
      };

      runSwitch(true);
      runSwitch(false);
    });

    it('guards held final note across sequential phrase switch while allowing genuine intra- and cross-phrase repeats', () => {
      const p1: DefensePhrase = {
        ...phraseA,
        id: 'seq-1',
        orderIndex: 0,
        chords: [{
          id: 's1-c0',
          orderIndex: 0,
          chordName: 'F',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 65, pitchClass: 5, noteName: 'F4', staff: 1, stepIndex: 1 },
            { orderIndex: 2, pitchMidi: 67, pitchClass: 7, noteName: 'G4', staff: 1, stepIndex: 2 },
          ],
        }],
      };
      const p2: DefensePhrase = {
        ...phraseA,
        id: 'seq-2',
        orderIndex: 1,
        chords: [{
          id: 's2-c0',
          orderIndex: 0,
          chordName: 'G',
          measureNumber: 1,
          notes: [
            { orderIndex: 0, pitchMidi: 67, pitchClass: 7, noteName: 'G4', staff: 1, stepIndex: 0 },
            { orderIndex: 1, pitchMidi: 69, pitchClass: 9, noteName: 'A4', staff: 1, stepIndex: 1 },
          ],
        }],
      };
      const phrases = [p1, p2];
      const tracker = createPolyOnsetTracker();
      const { thresholds, config } = scalePolyOnsetForSensitivity(3);
      let state = createInitialPhraseJudgeState(0);
      const feed = (
        entries: readonly (readonly [number, number])[],
        evidence: Parameters<typeof stepPolyOnsetTracker>[7],
      ): void => {
        const mask = pendingMask(phrases, state, true);
        stepPolyOnsetTracker(
          tracker,
          stubLevels(entries),
          thresholds,
          config,
          (midi) => {
            const res = evaluateDefensePhraseNoteOn(phrases, 1, state, midi % 12, true);
            if (res.nextState === state) return;
            state = res.pendingSwitch ? createInitialPhraseJudgeState(1) : res.nextState;
          },
          () => undefined,
          mask,
          evidence,
        );
      };

      const fMask = bitMask([65]);
      const gMask = bitMask([67]);
      // Intra-phrase same-note repeat: F4 -> F4.
      feed([[65, 0.96]], { dominantMidi: 65, attackMidi: 65, peakDb: -34, riseDb: 10, riseMaskHi: fMask.hi });
      expect(state.targetStepIndex).toBe(1);
      for (let i = 0; i < 6; i += 1) {
        feed([[65, 0.9]], { dominantMidi: 65, attackMidi: -1, peakDb: -36, riseDb: 0, riseMaskHi: 0 });
      }
      feed([[65, 0.25]], { dominantMidi: 65, attackMidi: -1, peakDb: -40, riseDb: 0, riseMaskHi: 0 });
      feed([[65, 0.96]], { dominantMidi: 65, attackMidi: -1, peakDb: -36, riseDb: 0, riseMaskHi: 0 });
      expect(state.targetStepIndex).toBe(1);
      feed([[65, 0.96]], { dominantMidi: 65, attackMidi: 65, peakDb: -34, riseDb: 10, riseMaskHi: fMask.hi });
      expect(state.targetStepIndex).toBe(2);

      // Complete p1 on G4 -> auto-advances to p2 starting on G4.
      feed([[67, 0.96]], { dominantMidi: 67, attackMidi: 67, peakDb: -34, riseDb: 10, riseMaskHi: gMask.hi });
      expect(state.phraseIndex).toBe(1);
      expect(state.targetStepIndex).toBe(0);

      // Hold G4 with wobble/dip across phrase switch -> must NOT auto-clear p2 step 0.
      for (let i = 0; i < 6; i += 1) {
        feed([[67, 0.9]], { dominantMidi: 67, attackMidi: -1, peakDb: -36, riseDb: 0, riseMaskHi: 0 });
      }
      feed([[67, 0.25]], { dominantMidi: 67, attackMidi: -1, peakDb: -40, riseDb: 0, riseMaskHi: 0 });
      feed([[67, 0.96]], { dominantMidi: 67, attackMidi: -1, peakDb: -36, riseDb: 0, riseMaskHi: 0 });
      expect(state.targetStepIndex).toBe(0);

      // Genuine cross-phrase re-strike on G4 advances p2 step 0 once.
      feed([[67, 0.96]], { dominantMidi: 67, attackMidi: 67, peakDb: -34, riseDb: 10, riseMaskHi: gMask.hi });
      expect(state.targetStepIndex).toBe(1);
    });
  });
});
