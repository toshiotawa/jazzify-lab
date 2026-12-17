import { describe, expect, it } from 'vitest';
import { createInitialPhraseJudgeState } from '@/game/defense/defensePhraseJudge';
import {
  buildDefenseQuestionWeakQueue,
  getDefenseQuestionWeakItems,
  isDefenseQuestionMiss,
  recordDefenseQuestionWeakAttempt,
  type QuestionWeakItem,
} from '@/game/defense/defenseQuestionWeakReview';
import type { DefensePhraseChord, DefenseStage } from '@/game/defense/defenseTypes';

const chordAt = (index: number): DefensePhraseChord => ({
  id: 'c' + index, orderIndex: index, measureNumber: 1,
  chordName: ['C ♭9', 'B 9'][index] ?? 'Prompt ' + index,
  // Different prompts sharing a pitch class must be separate weak questions.
  notes: [{ orderIndex: 0, pitchMidi: 61, pitchClass: 1, noteName: 'Db4', stepIndex: 0, staff: 1 }],
});

const stage: Pick<DefenseStage, 'playStyle' | 'phrases'> = {
  playStyle: 'chord_voicing',
  phrases: [{
    id: 'phrase', orderIndex: 0, title: 'P', requiredCompletionCount: 1,
    audioUrl: 'audio.wav', loopStartMeasure: null, loopEndMeasure: null, keyFifths: 0,
    chords: Array.from({ length: 15 }, (_, index) => chordAt(index)),
  }],
};

describe('Defense per-question weak reviews', () => {
  it('uses the ten-second boundary and never reports an unshown question', () => {
    const log = new Map<string, QuestionWeakItem>();
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 0, startedAtSec: 5, missCount: 0 }, 14.99);
    expect(getDefenseQuestionWeakItems(log)).toEqual([]);
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 0, startedAtSec: 5, missCount: 0 }, 15);
    expect(getDefenseQuestionWeakItems(log)).toMatchObject([{ label: 'C ♭9', missCount: 0, durationSec: 10 }]);
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 99, startedAtSec: 0, missCount: 2 }, 12);
    expect(getDefenseQuestionWeakItems(log)).toHaveLength(1);
  });

  it('combines attempts by candidate, not note, and ranks misses ahead of time', () => {
    const log = new Map<string, QuestionWeakItem>();
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 0, startedAtSec: 0, missCount: 1 }, 2);
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 1, startedAtSec: 2, missCount: 3 }, 3);
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 0, startedAtSec: 3, missCount: 1 }, 12);
    recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: 0, startedAtSec: 12, missCount: 0 }, 21.5);
    const items = getDefenseQuestionWeakItems(log);
    expect(items).toMatchObject([
      { questionIndex: 1, label: 'B 9', missCount: 3, durationSec: 1 },
      { questionIndex: 0, label: 'C ♭9', missCount: 2, durationSec: 9.5 },
    ]);
    expect(buildDefenseQuestionWeakQueue(stage, [...items, ...items])?.items).toEqual(items);
    expect(buildDefenseQuestionWeakQueue(stage, items.map((item) => ({ ...item, id: 'wrong' })))).toBeNull();
  });

  it('caps review but neither repeats a candidate nor marks an already accepted key as a miss', () => {
    const log = new Map<string, QuestionWeakItem>();
    for (let i = 14; i >= 0; i -= 1) {
      recordDefenseQuestionWeakAttempt(log, stage, { questionIndex: i, startedAtSec: 0, missCount: 1 }, 2);
    }
    expect(getDefenseQuestionWeakItems(log).map((item) => item.questionIndex)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const judge = { ...createInitialPhraseJudgeState(0), correctNoteIndices: new Set([0]) };
    expect(isDefenseQuestionMiss(chordAt(0), judge, 1)).toBe(false);
    expect(isDefenseQuestionMiss(chordAt(0), judge, 2)).toBe(true);
    expect(isDefenseQuestionMiss(undefined, judge, 2)).toBe(false);
    expect(isDefenseQuestionMiss(chordAt(0), { ...judge, pendingSwitch: true }, 2)).toBe(false);
  });
});
