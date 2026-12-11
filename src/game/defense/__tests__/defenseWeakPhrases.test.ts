import { describe, expect, it } from 'vitest';

import type { DefensePhrase, DefenseStage } from '@/game/defense/defenseTypes';
import {
  buildDefenseWeakPhrases,
  buildDefenseWeakReviewQueue,
  computeDefenseLoopsTaken,
  DEFENSE_PHRASE_LOOP_LOGS_MAX_ITEMS,
  resolveDefenseBarSec,
  resolveDefensePhraseDisplayLabel,
  resolveDefensePhraseLoopBars,
  serializeDefensePhraseLoopLogs,
  type DefensePhraseLoopLogEntry,
} from '@/game/defense/defenseWeakPhrases';

const makePhrase = (overrides?: Partial<DefensePhrase>): DefensePhrase => ({
  id: 'phrase-1',
  orderIndex: 0,
  title: 'Phrase 1',
  audioUrl: 'https://example.com/p1.mp3',
  loopStartMeasure: null,
  loopEndMeasure: null,
  keyFifths: 0,
  requiredCompletionCount: 1,
  chords: [],
  ...overrides,
});

const makeStage = (overrides?: Partial<DefenseStage>): DefenseStage => ({
  id: 'stage-1',
  slug: 'stage-1',
  stageNumber: 1,
  title: 'テストステージ',
  titleEn: 'Test Stage',
  bpm: 120,
  beatsPerBar: 4,
  audioRegistrationMode: 'per_phrase',
  audioUrl: null,
  melodyAudioUrl: null,
  progressionBars: null,
  phraseBars: 2,
  staffLayout: 'treble',
  attackTrigger: 'note',
  keyFifths: 0,
  requiredCompletionCount: 1,
  difficultyLevel: 1,
  surviveSeconds: 60,
  playerHp: 5,
  productionStaffHintMode: 'always',
  productionKeyboardHintMode: 'always',
  playStyle: 'phrase',
  voicingKeyMode: null,
  voicingLowestKey: null,
  voicingStartKey: null,
  voicingMinLowestNote: null,
  playRootOnChordChange: false,
  phrases: [
    makePhrase({ id: 'p0', orderIndex: 0, title: 'Phrase 1' }),
    makePhrase({ id: 'p1', orderIndex: 1, title: 'Phrase 2' }),
    makePhrase({ id: 'p2', orderIndex: 2, title: 'Phrase 3' }),
  ],
  progressionChords: [],
  ...overrides,
});

describe('defenseWeakPhrases', () => {
  it('computes loops taken with boundary and invalid guards', () => {
    expect(computeDefenseLoopsTaken(0, 2)).toBe(1);
    expect(computeDefenseLoopsTaken(1.98, 2)).toBe(1);
    expect(computeDefenseLoopsTaken(2.0, 2)).toBe(2);
    expect(computeDefenseLoopsTaken(4.0, 2)).toBe(3);
    expect(computeDefenseLoopsTaken(-1, 2)).toBe(1);
    expect(computeDefenseLoopsTaken(Number.NaN, 2)).toBe(1);
    expect(computeDefenseLoopsTaken(Number.POSITIVE_INFINITY, 2)).toBe(1);
    expect(computeDefenseLoopsTaken(3, 0)).toBe(4);
  });

  it('resolves bar seconds and phrase loop bars with priority and fallbacks', () => {
    expect(resolveDefenseBarSec(120, 1, 4)).toBeCloseTo(2);
    expect(resolveDefenseBarSec(120, 0.5, 4)).toBeCloseTo(4);
    expect(resolveDefenseBarSec(0, 0, 0)).toBeCloseTo(60);

    const withMeasures = makePhrase({ loopStartMeasure: 3, loopEndMeasure: 6 });
    expect(resolveDefensePhraseLoopBars({ phraseBars: 2 }, withMeasures)).toBe(4);

    const withChords = makePhrase({
      chords: [
        { id: 'c1', orderIndex: 0, chordName: 'Cmaj7', measureNumber: 1, notes: [] },
        { id: 'c2', orderIndex: 1, chordName: 'Dm7', measureNumber: 2, notes: [] },
        { id: 'c3', orderIndex: 2, chordName: 'G7', measureNumber: 3, notes: [] },
      ],
    });
    expect(resolveDefensePhraseLoopBars({ phraseBars: 2 }, withChords)).toBe(3);
    expect(resolveDefensePhraseLoopBars({ phraseBars: 4 }, withChords)).toBe(4);
    expect(resolveDefensePhraseLoopBars({ phraseBars: 0 }, null)).toBe(1);
  });

  it('resolves display labels for chord_voicing, named phrases, and empty titles', () => {
    expect(resolveDefensePhraseDisplayLabel({
      playStyle: 'chord_voicing',
      phraseTitle: 'Db',
      phraseIndex: 0,
      voicingKey: 'Db',
      isEnglish: false,
    })).toBe('Key of Db');

    expect(resolveDefensePhraseDisplayLabel({
      playStyle: 'phrase',
      phraseTitle: '  II-V Lick  ',
      phraseIndex: 1,
      voicingKey: null,
      isEnglish: false,
    })).toBe('II-V Lick');

    expect(resolveDefensePhraseDisplayLabel({
      playStyle: 'phrase',
      phraseTitle: '   ',
      phraseIndex: 2,
      voicingKey: null,
      isEnglish: false,
    })).toBe('フレーズ3');

    expect(resolveDefensePhraseDisplayLabel({
      playStyle: 'phrase',
      phraseTitle: '',
      phraseIndex: 2,
      voicingKey: null,
      isEnglish: true,
    })).toBe('Phrase 3');
  });

  it('builds weak phrases sorted descending with tie-break, max aggregation, and switched=false support', () => {
    const logs: DefensePhraseLoopLogEntry[] = [
      { phraseId: 'p0', phraseIndex: 0, label: 'Phrase 1', voicingKey: null, loopsTaken: 2, switched: true },
      { phraseId: 'p1', phraseIndex: 1, label: 'Phrase 2', voicingKey: null, loopsTaken: 3, switched: true },
      { phraseId: 'p2', phraseIndex: 2, label: 'Phrase 3', voicingKey: null, loopsTaken: 5, switched: true },
      { phraseId: 'p3', phraseIndex: 3, label: 'Phrase 4', voicingKey: null, loopsTaken: 3, switched: false },
      { phraseId: 'p1', phraseIndex: 1, label: 'Phrase 2', voicingKey: null, loopsTaken: 2, switched: true },
      { phraseId: 'p0', phraseIndex: 0, label: 'Phrase 1', voicingKey: null, loopsTaken: 1, switched: true },
    ];

    const weak = buildDefenseWeakPhrases(logs, false);
    expect(weak.map((item) => ({ label: item.label, loops: item.maxLoopsTaken }))).toEqual([
      { label: 'Phrase 3', loops: 5 },
      { label: 'Phrase 2', loops: 3 },
      { label: 'Phrase 4', loops: 3 },
    ]);

    const repeatedWeak = buildDefenseWeakPhrases([
      { phraseId: 'p1', phraseIndex: 1, label: '', voicingKey: null, loopsTaken: 3, switched: true },
      { phraseId: 'p1', phraseIndex: 1, label: '', voicingKey: null, loopsTaken: 4, switched: false },
    ], true);
    expect(repeatedWeak).toEqual([
      {
        id: 'phrase:p1',
        phraseId: 'p1',
        phraseIndex: 1,
        label: 'Phrase 2',
        voicingKey: null,
        maxLoopsTaken: 4,
      },
    ]);
  });

  it('aggregates chord_voicing logs by voicingKey and preserves Key of X labels', () => {
    const logs: DefensePhraseLoopLogEntry[] = [
      { phraseId: 'tmpl', phraseIndex: 0, label: 'Key of C', voicingKey: 'C', loopsTaken: 2, switched: true },
      { phraseId: 'tmpl', phraseIndex: 0, label: 'Key of Db', voicingKey: 'Db', loopsTaken: 4, switched: true },
      { phraseId: 'tmpl', phraseIndex: 0, label: 'Key of F', voicingKey: 'F', loopsTaken: 3, switched: false },
      { phraseId: 'tmpl', phraseIndex: 0, label: 'Key of Db', voicingKey: 'Db', loopsTaken: 2, switched: true },
    ];

    const weak = buildDefenseWeakPhrases(logs, true);
    expect(weak).toEqual([
      {
        id: 'voicing:Db',
        phraseId: 'tmpl',
        phraseIndex: 0,
        label: 'Key of Db',
        voicingKey: 'Db',
        maxLoopsTaken: 4,
      },
      {
        id: 'voicing:F',
        phraseId: 'tmpl',
        phraseIndex: 0,
        label: 'Key of F',
        voicingKey: 'F',
        maxLoopsTaken: 3,
      },
    ]);
  });

  it('builds weak review queue for regular phrases and chord_voicing stages', () => {
    const stage = makeStage();
    expect(buildDefenseWeakReviewQueue(stage, [])).toBeNull();

    const phraseQueue = buildDefenseWeakReviewQueue(stage, [
      { id: 'phrase:p2', phraseId: 'p2', phraseIndex: 2, label: 'Phrase 3', voicingKey: null, maxLoopsTaken: 5 },
      { id: 'phrase:p1', phraseId: 'p1', phraseIndex: 1, label: 'Phrase 2', voicingKey: null, maxLoopsTaken: 3 },
    ]);
    expect(phraseQueue).not.toBeNull();
    expect(phraseQueue?.playStyle).toBe('phrase');
    expect(phraseQueue?.items.map((item) => item.phraseIndex)).toEqual([2, 1]);

    const voicingStage = makeStage({ playStyle: 'chord_voicing' });
    const voicingQueue = buildDefenseWeakReviewQueue(voicingStage, [
      { id: 'voicing:Db', phraseId: 'p0', phraseIndex: 0, label: 'Key of Db', voicingKey: 'Db', maxLoopsTaken: 4 },
      { id: 'voicing:F', phraseId: 'p0', phraseIndex: 0, label: 'Key of F', voicingKey: 'F', maxLoopsTaken: 3 },
    ]);
    expect(voicingQueue?.playStyle).toBe('chord_voicing');
    expect(voicingQueue?.items.map((item) => item.voicingKey)).toEqual(['Db', 'F']);
  });

  it('serializes phrase loop logs in snake_case and truncates to 200 items', () => {
    const logs: DefensePhraseLoopLogEntry[] = Array.from(
      { length: DEFENSE_PHRASE_LOOP_LOGS_MAX_ITEMS + 25 },
      (_, index) => ({
        phraseId: `p-${index}`,
        phraseIndex: index,
        label: `Phrase ${index + 1}`,
        voicingKey: index % 2 === 0 ? null : 'Eb',
        loopsTaken: (index % 5) + 1,
        switched: index < 224,
      }),
    );

    const payload = serializeDefensePhraseLoopLogs(logs);
    expect(payload).toHaveLength(DEFENSE_PHRASE_LOOP_LOGS_MAX_ITEMS);
    expect(payload[0]).toEqual({
      phrase_id: 'p-0',
      phrase_index: 0,
      label: 'Phrase 1',
      voicing_key: null,
      loops: 1,
      switched: true,
    });
    expect(payload[1]).toEqual({
      phrase_id: 'p-1',
      phrase_index: 1,
      label: 'Phrase 2',
      voicing_key: 'Eb',
      loops: 2,
      switched: true,
    });
  });
});
