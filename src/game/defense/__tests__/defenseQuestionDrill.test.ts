import { describe, expect, it } from 'vitest';
import { createDefenseVoicingDrillRun, defenseVoicingDrillPhrases, repeatDefenseQuestionBag } from '@/game/defense/defenseVoicingDrill';
import { parseDefenseQuestionDrill, prepareDefenseQuestionStage, validateDefenseQuestionStage } from '@/game/defense/defenseQuestionDrill';
import { createInitialPhraseJudgeState, evaluateDefensePhraseNoteOn } from '@/game/defense/defensePhraseJudge';
import { buildDefenseStaffGroups } from '@/game/defense/defenseStaffGroups';
import { computeDefenseKeyboardMidis } from '@/game/defense/defenseStageMidis';
import type { DefensePhraseChord, DefenseStage } from '@/game/defense/defenseTypes';

const testStage = (): DefenseStage => ({
  id: 'stage', slug: 'test', stageNumber: 1, title: 'test', titleEn: 'test',
  bpm: 100, beatsPerBar: 4, phraseBars: 3, progressionBars: null,
  audioRegistrationMode: 'single_source', audioUrl: 'drums.wav', melodyAudioUrl: null,
  staffLayout: 'grand', attackTrigger: 'measure', keyFifths: 0,
  requiredCompletionCount: 2, difficultyLevel: 3, surviveSeconds: 120, playerHp: 20,
  productionStaffHintMode: 'always', productionKeyboardHintMode: 'always',
  playStyle: 'chord_voicing', voicingKeyMode: 'order', voicingLowestKey: 'C',
  voicingStartKey: 'C', voicingMinLowestNote: 'C3', playRootOnChordChange: true, progressionChords: [],
  phrases: [{
    id: 'phrase', orderIndex: 0, title: '251', audioUrl: 'drums.wav', loopStartMeasure: 1,
    loopEndMeasure: 3, keyFifths: 0, requiredCompletionCount: null,
    chords: [['Dm7', 'F3', 53], ['G7', 'B3', 59], ['Cmaj7', 'E3', 52]].map(([name, noteName, midi], i) => ({
      id: String(i), orderIndex: i, measureNumber: i + 1, chordName: String(name),
      notes: [{ orderIndex: 0, pitchMidi: Number(midi), pitchClass: Number(midi) % 12, noteName: String(noteName), staff: 2 }],
    })),
  }],
});

const row = (separateSteps: boolean): DefensePhraseChord => ({
  id: 'ordered-scale', orderIndex: 0, measureNumber: 1, chordName: 'C',
  notes: [60, 64, 72].map((midi, index) => ({
    pitchMidi: midi, pitchClass: midi % 12, noteName: ['C4', 'E4', 'C5'][index],
    stepIndex: separateSteps ? index : 0, orderIndex: index, staff: 1,
  })),
});

describe('Defense sampled question drills', () => {
  it('generates tension questions from roots and degrees, without phrase rows', () => {
    const questionDrill = parseDefenseQuestionDrill({
      mode: 'tension', roots: ['C', 'F', 'Bb'], degrees: ['b9', '9', '#9', '11', '#11', 'b13', '13'], target_kos: 8, sample_size: 4,
    });
    if (!questionDrill) throw new Error('invalid configuration');
    const stage = prepareDefenseQuestionStage({ ...testStage(), questionDrill, phrases: [] });
    expect(validateDefenseQuestionStage(stage)).toBe(true);
    expect(stage.playRootOnChordChange).toBe(false);
    expect(stage.phrases[0].chords).toHaveLength(21);
    expect(stage.phrases[0].chords.map((question) => [question.chordName, question.notes[0].pitchClass]).slice(0, 7))
      .toEqual([['C ♭9', 1], ['C 9', 2], ['C ♯9', 3], ['C 11', 5], ['C ♯11', 6], ['C ♭13', 8], ['C 13', 9]]);
    expect(stage.phrases[0].chords[14]?.chordName).toBe('B♭ ♭9');
    expect(stage.phrases[0].chords[14]?.notes[0]?.pitchClass).toBe(11);
    expect(computeDefenseKeyboardMidis(stage, [])).toEqual([48, 71]);
    expect(prepareDefenseQuestionStage(stage)).toBe(stage);
  });

  it('samples a fixed authored subset without replacement and avoids the last item when refilling', () => {
    const stage: DefenseStage = { ...testStage(), questionDrill: { mode: 'authored', targetKos: 4, sampleSize: 2 } };
    const run = createDefenseVoicingDrillRun(stage, () => 0.8);
    if (!run) throw new Error('missing question run');
    expect(run.items).toHaveLength(2);
    expect(new Set(run.items).size).toBe(2);
    const repeated = repeatDefenseQuestionBag({ ...run, cursor: 1 }, () => 0);
    expect(new Set(repeated.items)).toEqual(new Set(run.items));
    expect(repeated.items[0]).not.toBe(run.items[1]);
    expect(defenseVoicingDrillPhrases(stage, run.items[0])[0].chords).toHaveLength(1);
    expect(createDefenseVoicingDrillRun({ ...stage, questionDrill: { mode: 'authored', targetKos: 1, sampleSize: 4 } })).toBeNull();
  });

  it.each([
    { mode: 'authored', target_kos: 0 },
    { mode: 'authored', target_kos: 101 },
    { mode: 'authored', target_kos: 8, sample_size: 257 },
    { mode: 'tension', target_kos: 8, roots: ['H'], degrees: ['9'] },
    { mode: 'tension', target_kos: 8, roots: ['C'], degrees: ['constructor'] },
    { mode: 'tension', target_kos: 8, roots: ['C', 'C'], degrees: ['9'] },
    { mode: 'tension', target_kos: 8, roots: ['C'], degrees: ['9'], sample_size: 2 },
  ])('rejects malformed configurations %j', (config) => {
    expect(parseDefenseQuestionDrill(config)).toBeNull();
  });

  it('accepts the octave repeat as a separately authored ordered step, not an unordered duplicate', () => {
    const stage = testStage();
    const make = (separate: boolean) => [{ ...stage.phrases[0], requiredCompletionCount: 1, chords: [row(separate)] }];
    expect(validateDefenseQuestionStage({ ...stage, answerLayout: 'horizontal_ordered', phrases: make(true) })).toBe(true);
    expect(validateDefenseQuestionStage({ ...stage, answerLayout: 'horizontal_ordered', phrases: make(false) })).toBe(false);
    expect(validateDefenseQuestionStage({ ...stage, answerLayout: 'horizontal_unordered', phrases: make(false) })).toBe(false);

    const notes = [0, 4, 0];
    let judge = createInitialPhraseJudgeState(0);
    for (const [index, note] of notes.entries()) {
      const result = evaluateDefensePhraseNoteOn(make(true), 1, judge, note, true, 'measure', true, 'chord_voicing', false, false, true);
      expect(result.attack).toBe(index === notes.length - 1);
      expect(result.pendingSwitch).toBe(index === notes.length - 1);
      judge = result.nextState;
    }
  });

  it('draws one note per horizontal slot without changing unordered step grouping', () => {
    const chord: DefensePhraseChord = { ...row(false), notes: row(false).notes.slice(0, 2) };
    const stages = [{ ...testStage().phrases[0], requiredCompletionCount: 1, chords: [chord] }];
    const initial = createInitialPhraseJudgeState(0);
    const wrong = evaluateDefensePhraseNoteOn(stages, 1, initial, 1, false, 'measure', true, 'chord_voicing', false, false, true);
    expect(wrong.nextState).toBe(initial);
    const partial = evaluateDefensePhraseNoteOn(stages, 1, initial, 4, false, 'measure', true, 'chord_voicing', false, false, true);
    expect(partial.attack).toBe(false);
    expect(partial.pendingSwitch).toBe(false);
    const groups = buildDefenseStaffGroups(chord, partial.nextState.correctNoteIndices, partial.nextState.revealedNoteIndices, 0, true, 'horizontal_unordered');
    expect(groups.groups.map((slot) => slot.voicing)).toEqual([['C4'], ['E4']]);
    expect(groups.correctPitchClassesByGroupId.get('m0-s0-n1')).toEqual([4]);
    expect(groups.activeGroupId).toBeNull();
    const done = evaluateDefensePhraseNoteOn(stages, 1, partial.nextState, 0, false, 'measure', true, 'chord_voicing', false, false, true);
    expect(done.attack).toBe(true);
    expect(done.pendingSwitch).toBe(true);
  });
});
