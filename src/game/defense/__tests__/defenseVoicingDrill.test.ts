import { describe, expect, it } from 'vitest';
import {
  createDefenseVoicingDrillRun,
  defenseVoicingDrillPhrases,
  defenseVoicingDrillPracticeItems,
  parseDefenseVoicingDrill,
} from '@/game/defense/defenseVoicingDrill';
import type { DefenseStage, DefenseVoicingDrill } from '@/game/defense/defenseTypes';
import { createInitialPhraseJudgeState, evaluateDefensePhraseNoteOn } from '@/game/defense/defensePhraseJudge';

const testStage = (voicingDrill?: DefenseVoicingDrill): DefenseStage => ({
  id: 'stage', slug: 'test', stageNumber: 1, title: 'test', titleEn: 'test',
  bpm: 100, beatsPerBar: 4, phraseBars: 3, progressionBars: null,
  audioRegistrationMode: 'single_source', audioUrl: 'drums.wav', melodyAudioUrl: null,
  staffLayout: 'grand', attackTrigger: 'measure', keyFifths: 0,
  requiredCompletionCount: 2, difficultyLevel: 3, surviveSeconds: 120, playerHp: 20,
  productionStaffHintMode: 'always', productionKeyboardHintMode: 'always',
  playStyle: 'chord_voicing', voicingKeyMode: 'order', voicingLowestKey: 'C',
  voicingStartKey: 'C', voicingMinLowestNote: 'C3', playRootOnChordChange: true, progressionChords: [],
  voicingDrill,
  phrases: [{
    id: 'phrase', orderIndex: 0, title: '251', audioUrl: 'drums.wav', loopStartMeasure: 1,
    loopEndMeasure: 3, keyFifths: 0, requiredCompletionCount: null,
    chords: [['Dm7', 'F3', 53], ['G7', 'B3', 59], ['Cmaj7', 'E3', 52]].map(([name, noteName, midi], i) => ({
      id: String(i), orderIndex: i, measureNumber: i + 1, chordName: String(name),
      notes: [{ orderIndex: 0, pitchMidi: Number(midi), pitchClass: Number(midi) % 12, noteName: String(noteName), staff: 2 }],
    })),
  }],
});

describe('configured chord-voicing rounds', () => {
  it('covers four requested keys exactly once per round and never transposes to any other key', () => {
    const stage = testStage({ mode: 'keys', rounds: 4, keys: ['C', 'F', 'Bb', 'Eb'] });
    const run = createDefenseVoicingDrillRun(stage, () => 0.8);
    expect(run?.items).toHaveLength(16);
    for (let i = 0; i < 16; i += 4) {
      const round = run?.items.slice(i, i + 4) ?? [];
      expect(round.map((x) => x.kind === 'key' ? x.key : null).sort()).toEqual(['Bb', 'C', 'Eb', 'F']);
      if (i > 0) expect(round[0]).not.toEqual(run?.items[i - 1]);
    }
    const f = defenseVoicingDrillPracticeItems(stage)[1];
    if (!f) throw new Error('missing F');
    const phrases = defenseVoicingDrillPhrases(stage, f);
    expect(phrases[0]?.chords.map((x) => x.chordName)).toEqual(['Gm7', 'C7', 'Fmaj7']);
    let judge = createInitialPhraseJudgeState(0);
    for (let round = 0; round < 2; round += 1) {
      for (const [i, chord] of (phrases[0]?.chords ?? []).entries()) {
        const result = evaluateDefensePhraseNoteOn(phrases, 2, judge, chord.notes[0]?.pitchClass ?? -1, false, 'measure', true, 'chord_voicing');
        expect(result.attack).toBe(true);
        expect(result.pendingSwitch).toBe(round === 1 && i === 2);
        judge = result.nextState;
      }
    }
  });

  it('shuffles fixed recorded pitch targets once per round, preserving exact notes and one completion per item', () => {
    const stage = testStage({ mode: 'chords', rounds: 3 });
    const run = createDefenseVoicingDrillRun(stage, () => 0.4);
    expect(run?.items).toHaveLength(9);
    for (let i = 0; i < 9; i += 3) {
      const entries = run?.items.slice(i, i + 3) ?? [];
      const pitches = entries.map((item) => {
        const phrases = defenseVoicingDrillPhrases(stage, item);
        const pitch = phrases[0]?.chords[0]?.notes[0]?.pitchMidi ?? -1;
        expect(phrases[0]?.chords).toHaveLength(1);
        const empty = createInitialPhraseJudgeState(0);
        const miss = evaluateDefensePhraseNoteOn(phrases, 2, empty, (pitch + 1) % 12, false, 'measure', true, 'chord_voicing');
        expect(miss.pendingSwitch).toBe(false);
        const hit = evaluateDefensePhraseNoteOn(phrases, 2, empty, pitch % 12, false, 'measure', true, 'chord_voicing');
        expect(hit.pendingSwitch).toBe(true);
        const practice = evaluateDefensePhraseNoteOn(phrases, 2, empty, pitch % 12, false, 'measure', false, 'chord_voicing');
        expect(practice.pendingSwitch).toBe(false);
        return pitch;
      });
      expect(pitches.sort()).toEqual([52, 53, 59]);
    }
  });

  it('handles one candidate, keeps legacy separate, and rejects malformed datasets', () => {
    const stage = testStage({ mode: 'keys', rounds: 2, keys: ['C'] });
    expect(createDefenseVoicingDrillRun(stage)?.items).toEqual([{ kind: 'key', key: 'C' }, { kind: 'key', key: 'C' }]);
    expect(createDefenseVoicingDrillRun(testStage())).toBeNull();
    expect(createDefenseVoicingDrillRun({ ...stage, phrases: [] })).toBeNull();
    expect(parseDefenseVoicingDrill({ mode: 'keys', rounds: 1, keys: ['C', 'C'] })).toBeNull();
    expect(parseDefenseVoicingDrill({ mode: 'keys', rounds: 1, keys: ['H'] })).toBeNull();
    expect(parseDefenseVoicingDrill({ mode: 'chords', rounds: 0 })).toBeNull();
    expect(parseDefenseVoicingDrill({ mode: 'chords', rounds: 1, keys: [] })).toBeNull();
  });
});
