import { describe, expect, it } from 'vitest';

import {
  buildTrainingWeakItems,
  buildTrainingWeakReviewQueue,
  deriveProgressionUnitKeyLabel,
  formatTrainingWeakDuration,
  isProgressionKeyAggregation,
  resolveTrainingQuestionDisplayLabel,
  serializeTrainingAnswerLogs,
  type TrainingAnswerLogEntry,
} from '@/game/training/trainingWeakItems';
import type {
  TrainingProgressionUnit,
  TrainingQuestion,
} from '@/game/training/trainingTypes';

const makeQuestion = (
  questionKey: string,
  promptLabel: string,
  noteName = 'C4',
  midi = 60,
): TrainingQuestion => ({
  questionKey,
  promptLabel,
  notes: [
    {
      noteName,
      midi,
      pitchClass: ((midi % 12) + 12) % 12,
      staff: 1,
      isTarget: true,
    },
  ],
  layout: 'stacked',
  ordered: false,
  keyFifths: 0,
  rootMidi: midi,
});

const makeLog = (
  question: TrainingQuestion,
  durationMs: number,
  options?: {
    readonly completed?: boolean;
    readonly unitIndex?: number | null;
    readonly unitAttemptId?: number | null;
    readonly keyFifths?: number | null;
    readonly keyLabel?: string | null;
  },
): TrainingAnswerLogEntry => ({
  questionKey: question.questionKey,
  label: resolveTrainingQuestionDisplayLabel(question),
  durationMs,
  completed: options?.completed ?? true,
  unitIndex: options?.unitIndex ?? null,
  unitAttemptId: options?.unitAttemptId ?? null,
  keyFifths: options?.keyFifths ?? null,
  keyLabel: options?.keyLabel ?? null,
  questionSnapshot: question,
});

describe('trainingWeakItems', () => {
  it('applies exact threshold (>3000ms) and tenths ceiling rounding consistently', () => {
    expect(formatTrainingWeakDuration(0, false)).toBe('0.0秒');
    expect(formatTrainingWeakDuration(2999, false)).toBe('3.0秒');
    expect(formatTrainingWeakDuration(3000, false)).toBe('3.0秒');
    expect(formatTrainingWeakDuration(3001, false)).toBe('3.1秒');
    expect(formatTrainingWeakDuration(3099, false)).toBe('3.1秒');
    expect(formatTrainingWeakDuration(3100, false)).toBe('3.1秒');
    expect(formatTrainingWeakDuration(4230, false)).toBe('4.3秒');
    expect(formatTrainingWeakDuration(4230, true)).toBe('4.3s');

    const boundaryItems = [0, 2999, 3000, 3001, 3099, 3100, 4230].map((ms, index) => (
      makeLog(makeQuestion(`chord:B${index}:maj7:0`, `Q${ms}`), ms)
    ));
    const weak = buildTrainingWeakItems(boundaryItems, {
      aggregateByUnit: false,
      progressionUnits: null,
    });
    expect(weak.map((item) => item.durationMs)).toEqual([4230, 3100, 3099, 3001]);
  });

  it('derives display labels including transposed note_reading written spelling', () => {
    const chordQ = makeQuestion('chord:C:maj7:0', 'CM7');
    expect(resolveTrainingQuestionDisplayLabel(chordQ)).toBe('CM7');

    const noteQ = makeQuestion('note:58:C4', '', 'Bb3', 58);
    expect(resolveTrainingQuestionDisplayLabel(noteQ)).toBe('C4');

    const fallbackQ = makeQuestion('other:key', '', 'F#4', 66);
    expect(resolveTrainingQuestionDisplayLabel(fallbackQ)).toBe('F#4');
  });

  it('aggregates single questions by max duration, prefers timed-out on ties, and preserves appearance tiebreak', () => {
    const qA = makeQuestion('chord:A:maj7:0', 'AM7');
    const qB = makeQuestion('chord:B:maj7:0', 'BM7');
    const qC = makeQuestion('chord:C:maj7:0', 'CM7');
    const qFast = makeQuestion('chord:D:maj7:0', 'DM7');

    const logs: TrainingAnswerLogEntry[] = [
      makeLog(qA, 3500),
      makeLog(qB, 4000, { completed: true }),
      makeLog(qC, 4000, { completed: false }),
      makeLog(qA, 5200),
      makeLog(qB, 4000, { completed: false }),
      makeLog(qFast, 3000),
    ];

    const weak = buildTrainingWeakItems(logs, {
      aggregateByUnit: false,
      progressionUnits: null,
    });

    expect(weak.map((item) => item.label)).toEqual(['AM7', 'BM7', 'CM7']);
    expect(weak.map((item) => item.durationMs)).toEqual([5200, 4000, 4000]);
    expect(weak.map((item) => item.timedOut)).toEqual([false, true, true]);
  });

  it('handles timed-out unanswered questions only when >3000ms', () => {
    const qSlowTimeout = makeQuestion('note:67:G4', '', 'G4', 67);
    const qQuickTimeout = makeQuestion('note:60:C4', '', 'C4', 60);

    const weak = buildTrainingWeakItems(
      [
        makeLog(qSlowTimeout, 3001, { completed: false }),
        makeLog(qQuickTimeout, 3000, { completed: false }),
      ],
      { aggregateByUnit: false, progressionUnits: null },
    );

    expect(weak).toHaveLength(1);
    expect(weak[0]?.label).toBe('G4');
    expect(weak[0]?.timedOut).toBe(true);
    expect(weak[0]?.durationMs).toBe(3001);
  });

  it('aggregates multi-key progression by unit attempt sum and never merges separate attempts', () => {
    const unitC: TrainingProgressionUnit = {
      unitIndex: 0,
      keyFifths: 0,
      questions: [
        makeQuestion('progression:0:0:Dm7', 'Dm7'),
        makeQuestion('progression:0:1:G7', 'G7'),
        makeQuestion('progression:0:2:CM7', 'CM7'),
      ],
    };
    const unitF: TrainingProgressionUnit = {
      unitIndex: 1,
      keyFifths: -1,
      questions: [
        makeQuestion('progression:1:0:Gm7', 'Gm7'),
        makeQuestion('progression:1:1:C7', 'C7'),
        makeQuestion('progression:1:2:FM7', 'FM7'),
      ],
    };
    const unitCSharpMinor: TrainingProgressionUnit = {
      unitIndex: 2,
      keyFifths: 4,
      questions: [
        makeQuestion('progression:2:0:D#m7b5', 'D#m7b5'),
        makeQuestion('progression:2:1:G#7', 'G#7'),
        makeQuestion('progression:2:2:C#m6(9)', 'C#m6(9)'),
      ],
    };
    const unitAMinor: TrainingProgressionUnit = {
      unitIndex: 3,
      keyFifths: 0,
      questions: [
        makeQuestion('progression:3:0:Bm7b5', 'Bm7b5'),
        makeQuestion('progression:3:1:E7', 'E7'),
        makeQuestion('progression:3:2:AmM7(omit 6)', 'AmM7(omit 6)'),
      ],
    };
    const units = [unitC, unitF, unitCSharpMinor, unitAMinor];

    expect(isProgressionKeyAggregation(units)).toBe(true);
    expect(deriveProgressionUnitKeyLabel(unitC)).toBe('C');
    expect(deriveProgressionUnitKeyLabel(unitCSharpMinor)).toBe('C#m');
    expect(deriveProgressionUnitKeyLabel(unitAMinor)).toBe('Am');

    const logs: TrainingAnswerLogEntry[] = [
      // Unit 0 (Key of C): attempt 1 = 2000ms, attempt 2 = 2000ms -> max attempt is 2000ms (must NOT sum to 4000ms)
      makeLog(unitC.questions[0]!, 700, { unitIndex: 0, unitAttemptId: 1, keyFifths: 0, keyLabel: 'C' }),
      makeLog(unitC.questions[1]!, 700, { unitIndex: 0, unitAttemptId: 1, keyFifths: 0, keyLabel: 'C' }),
      makeLog(unitC.questions[2]!, 600, { unitIndex: 0, unitAttemptId: 1, keyFifths: 0, keyLabel: 'C' }),
      makeLog(unitC.questions[0]!, 800, { unitIndex: 0, unitAttemptId: 2, keyFifths: 0, keyLabel: 'C' }),
      makeLog(unitC.questions[1]!, 600, { unitIndex: 0, unitAttemptId: 2, keyFifths: 0, keyLabel: 'C' }),
      makeLog(unitC.questions[2]!, 600, { unitIndex: 0, unitAttemptId: 2, keyFifths: 0, keyLabel: 'C' }),
      // Unit 1 (Key of F): 1200 + 1100 + 900 = 3200ms -> weak!
      makeLog(unitF.questions[0]!, 1200, { unitIndex: 1, unitAttemptId: 3, keyFifths: -1, keyLabel: 'F' }),
      makeLog(unitF.questions[1]!, 1100, { unitIndex: 1, unitAttemptId: 3, keyFifths: -1, keyLabel: 'F' }),
      makeLog(unitF.questions[2]!, 900, { unitIndex: 1, unitAttemptId: 3, keyFifths: -1, keyLabel: 'F' }),
      // Unit 2 (Key of C#m): 1500 + 2000 (timed out) = 3500ms -> weak + timedOut!
      makeLog(unitCSharpMinor.questions[0]!, 1500, { unitIndex: 2, unitAttemptId: 4, keyFifths: 4, keyLabel: 'C#m' }),
      makeLog(unitCSharpMinor.questions[1]!, 2000, { completed: false, unitIndex: 2, unitAttemptId: 4, keyFifths: 4, keyLabel: 'C#m' }),
    ];

    const weak = buildTrainingWeakItems(logs, {
      aggregateByUnit: true,
      progressionUnits: units,
    });

    expect(weak.map((item) => item.label)).toEqual(['Key of C#m', 'Key of F']);
    expect(weak.map((item) => item.durationMs)).toEqual([3500, 3200]);
    expect(weak.map((item) => item.timedOut)).toEqual([true, false]);
    expect(weak[0]?.questions).toHaveLength(3);
    expect(weak[1]?.questions).toHaveLength(3);
  });

  it('does not aggregate by key for single-unit songs or unit_size=1 progressions', () => {
    const singleSongUnit: TrainingProgressionUnit[] = [
      {
        unitIndex: 0,
        keyFifths: -1,
        questions: [
          makeQuestion('progression:0:0:F7', 'F7'),
          makeQuestion('progression:0:1:Bb7', 'Bb7'),
        ],
      },
    ];
    expect(isProgressionKeyAggregation(singleSongUnit)).toBe(false);

    const unitSizeOne: TrainingProgressionUnit[] = [
      { unitIndex: 0, keyFifths: 0, questions: [makeQuestion('progression:0:0:CM7', 'CM7')] },
      { unitIndex: 1, keyFifths: -1, questions: [makeQuestion('progression:1:0:FM7', 'FM7')] },
    ];
    expect(isProgressionKeyAggregation(unitSizeOne)).toBe(false);
    expect(isProgressionKeyAggregation(null)).toBe(false);
  });

  it('builds weak review queue and truncates serialized answer logs to 300 entries', () => {
    expect(buildTrainingWeakReviewQueue([])).toBeNull();

    const q = makeQuestion('chord:C:maj7:0', 'CM7');
    const logs = Array.from({ length: 350 }, (_, idx) => makeLog(q, 1000 + idx));
    const serialized = serializeTrainingAnswerLogs(logs);
    expect(serialized).toHaveLength(300);
    expect(serialized[0]).toEqual({
      q: 'chord:C:maj7:0',
      label: 'CM7',
      ms: 1000,
      completed: true,
      unit_index: null,
      key_fifths: null,
      key_label: null,
    });
  });
});
