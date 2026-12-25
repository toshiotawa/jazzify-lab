import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { parseProgressionChordRoot } from '@/game/training/trainingProgression';
import type {
  TrainingProgressionUnit,
  TrainingQuestion,
} from '@/game/training/trainingTypes';

const TRAINING_WEAK_THRESHOLD_MS = 3000;
const DEFAULT_MAX_ANSWER_LOG_ITEMS = 300;

const FIFTHS_TO_MAJOR_KEY = [
  'Cb',
  'Gb',
  'Db',
  'Ab',
  'Eb',
  'Bb',
  'F',
  'C',
  'G',
  'D',
  'A',
  'E',
  'B',
  'F#',
  'C#',
] as const;

export interface TrainingAnswerLogEntry {
  readonly questionKey: string;
  readonly label: string;
  readonly durationMs: number;
  readonly completed: boolean;
  readonly unitIndex: number | null;
  readonly unitAttemptId: number | null;
  readonly keyFifths: number | null;
  readonly keyLabel: string | null;
  readonly questionSnapshot: TrainingQuestion;
}

export interface TrainingAnswerLogPayload {
  readonly q: string;
  readonly label: string;
  readonly ms: number;
  readonly completed: boolean;
  readonly unit_index: number | null;
  readonly key_fifths: number | null;
  readonly key_label: string | null;
}

export interface TrainingWeakSummaryItem {
  readonly id: string;
  readonly label: string;
  readonly durationMs: number;
  readonly timedOut: boolean;
  readonly unitIndex: number | null;
  readonly questions: readonly TrainingQuestion[];
}

export interface TrainingWeakReviewQueue {
  readonly items: readonly TrainingWeakSummaryItem[];
}

/**
 * 苦手判定は「回答（または時間切れ）までの所要時間が 3,000ms を超えたか」だけで決める。
 * 時間切れは独立した抽出条件ではない: 時間切れでも所要 3,000ms 以下（制限時間の直前に出題され、
 * 考える時間がほとんど無かった問題）は意図的に除外する。表示は 0.1 秒単位の切り上げなので
 * 3,001ms は「3.1秒」と表示され、見出し「苦手な問題（3.1秒以上）」と一致する。iOS
 * `TrainingWeakItems.isWeakDuration` と同じ規則。
 */
const isWeakTrainingDuration = (durationMs: number): boolean => (
  Math.round(durationMs) > TRAINING_WEAK_THRESHOLD_MS
);

const formatWeakDurationTenths = (durationMs: number): number => (
  Math.floor((Math.max(0, Math.round(durationMs)) + 99) / 100)
);

export const formatTrainingWeakDuration = (
  durationMs: number,
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const tenths = formatWeakDurationTenths(durationMs);
  const whole = Math.floor(tenths / 10);
  const frac = tenths % 10;
  return translate(
    resolveFallbackAppLocale(isEnglish, locale),
    'game',
    'training.weakDurationSec',
    { whole, frac },
  );
};

export const resolveTrainingQuestionDisplayLabel = (question: TrainingQuestion): string => {
  const prompt = question.promptLabel.trim();
  if (prompt.length > 0) {
    return prompt;
  }
  if (question.questionKey.startsWith('note:')) {
    const parts = question.questionKey.split(':');
    const written = parts[2]?.trim();
    if (written && written.length > 0) {
      return written;
    }
  }
  return question.notes[0]?.noteName ?? question.questionKey;
};

export const deriveProgressionUnitKeyLabel = (unit: TrainingProgressionUnit): string => {
  const lastChord = unit.questions[unit.questions.length - 1]?.promptLabel ?? '';
  const root = parseProgressionChordRoot(lastChord);
  if (root != null) {
    const rest = lastChord.trim().slice(root.length);
    const isMinor = rest.startsWith('m') && !rest.startsWith('maj');
    return isMinor ? `${root}m` : root;
  }
  const mapped = FIFTHS_TO_MAJOR_KEY[unit.keyFifths + 7];
  if (mapped) {
    return mapped;
  }
  return `Unit ${unit.unitIndex + 1}`;
};

export const isProgressionKeyAggregation = (
  units: readonly TrainingProgressionUnit[] | null,
): boolean => (
  units != null && units.length > 1 && units.some((unit) => unit.questions.length > 1)
);

interface SingleQuestionAccumulator {
  readonly firstSeenOrder: number;
  durationMs: number;
  completed: boolean;
  label: string;
  unitIndex: number | null;
  questionSnapshot: TrainingQuestion;
}

interface UnitAttemptAccumulator {
  readonly attemptKey: string;
  readonly unitIndex: number;
  readonly firstSeenOrder: number;
  totalDurationMs: number;
  timedOut: boolean;
  keyLabel: string | null;
  fallbackQuestions: TrainingQuestion[];
}

interface UnitBestAccumulator {
  readonly unitIndex: number;
  durationMs: number;
  timedOut: boolean;
  keyLabel: string | null;
  fallbackQuestions: TrainingQuestion[];
}

const buildUnitWeakItems = (
  logs: readonly TrainingAnswerLogEntry[],
  progressionUnits: readonly TrainingProgressionUnit[] | null,
): readonly TrainingWeakSummaryItem[] => {
  const attemptsByKey = new Map<string, UnitAttemptAccumulator>();
  logs.forEach((entry, order) => {
    if (entry.unitIndex == null) return;
    const attemptToken = entry.unitAttemptId ?? order;
    const attemptKey = `${entry.unitIndex}:${attemptToken}`;
    const ms = Math.max(0, Math.round(entry.durationMs));
    const existing = attemptsByKey.get(attemptKey);
    if (existing) {
      existing.totalDurationMs += ms;
      if (!entry.completed) {
        existing.timedOut = true;
      }
      if (!existing.keyLabel && entry.keyLabel) {
        existing.keyLabel = entry.keyLabel;
      }
      existing.fallbackQuestions.push(entry.questionSnapshot);
      return;
    }
    attemptsByKey.set(attemptKey, {
      attemptKey,
      unitIndex: entry.unitIndex,
      firstSeenOrder: order,
      totalDurationMs: ms,
      timedOut: !entry.completed,
      keyLabel: entry.keyLabel,
      fallbackQuestions: [entry.questionSnapshot],
    });
  });

  const bestByUnit = new Map<number, UnitBestAccumulator>();
  for (const attempt of attemptsByKey.values()) {
    const existing = bestByUnit.get(attempt.unitIndex);
    if (!existing) {
      bestByUnit.set(attempt.unitIndex, {
        unitIndex: attempt.unitIndex,
        durationMs: attempt.totalDurationMs,
        timedOut: attempt.timedOut,
        keyLabel: attempt.keyLabel,
        fallbackQuestions: attempt.fallbackQuestions,
      });
      continue;
    }
    const shouldReplace = attempt.totalDurationMs > existing.durationMs
      || (attempt.totalDurationMs === existing.durationMs && attempt.timedOut && !existing.timedOut);
    if (shouldReplace) {
      existing.durationMs = attempt.totalDurationMs;
      existing.timedOut = attempt.timedOut;
      if (attempt.keyLabel) {
        existing.keyLabel = attempt.keyLabel;
      }
      existing.fallbackQuestions = attempt.fallbackQuestions;
    }
  }

  const weakItems: TrainingWeakSummaryItem[] = [];
  for (const best of bestByUnit.values()) {
    if (!isWeakTrainingDuration(best.durationMs)) continue;
    const unit = progressionUnits?.find((candidate) => candidate.unitIndex === best.unitIndex);
    const keyLabel = unit
      ? deriveProgressionUnitKeyLabel(unit)
      : (best.keyLabel ?? `Unit ${best.unitIndex + 1}`);
    const questions = unit && unit.questions.length > 0
      ? unit.questions
      : best.fallbackQuestions;
    weakItems.push({
      id: `unit:${best.unitIndex}`,
      label: `Key of ${keyLabel}`,
      durationMs: best.durationMs,
      timedOut: best.timedOut,
      unitIndex: best.unitIndex,
      questions,
    });
  }

  weakItems.sort((a, b) => (
    b.durationMs - a.durationMs || (a.unitIndex ?? 0) - (b.unitIndex ?? 0)
  ));
  return weakItems;
};

const buildSingleWeakItems = (
  logs: readonly TrainingAnswerLogEntry[],
): readonly TrainingWeakSummaryItem[] => {
  const bestByKey = new Map<string, SingleQuestionAccumulator>();
  logs.forEach((entry, order) => {
    const ms = Math.max(0, Math.round(entry.durationMs));
    const existing = bestByKey.get(entry.questionKey);
    if (!existing) {
      bestByKey.set(entry.questionKey, {
        firstSeenOrder: order,
        durationMs: ms,
        completed: entry.completed,
        label: entry.label,
        unitIndex: entry.unitIndex,
        questionSnapshot: entry.questionSnapshot,
      });
      return;
    }
    const shouldReplace = ms > existing.durationMs
      || (ms === existing.durationMs && !entry.completed && existing.completed);
    if (shouldReplace) {
      existing.durationMs = ms;
      existing.completed = entry.completed;
      existing.label = entry.label;
      existing.unitIndex = entry.unitIndex;
      existing.questionSnapshot = entry.questionSnapshot;
    }
  });

  const entries = Array.from(bestByKey.entries())
    .filter(([, acc]) => isWeakTrainingDuration(acc.durationMs));
  entries.sort(([, a], [, b]) => (
    b.durationMs - a.durationMs || a.firstSeenOrder - b.firstSeenOrder
  ));

  return entries.map(([questionKey, acc]) => ({
    id: questionKey,
    label: acc.label,
    durationMs: acc.durationMs,
    timedOut: !acc.completed,
    unitIndex: acc.unitIndex,
    questions: [acc.questionSnapshot],
  }));
};

export const buildTrainingWeakItems = (
  logs: readonly TrainingAnswerLogEntry[],
  options: {
    readonly aggregateByUnit: boolean;
    readonly progressionUnits: readonly TrainingProgressionUnit[] | null;
  },
): readonly TrainingWeakSummaryItem[] => {
  if (options.aggregateByUnit) {
    return buildUnitWeakItems(logs, options.progressionUnits);
  }
  return buildSingleWeakItems(logs);
};

export const buildTrainingWeakReviewQueue = (
  weakItems: readonly TrainingWeakSummaryItem[],
): TrainingWeakReviewQueue | null => {
  const validItems = weakItems.filter((item) => item.questions.length > 0);
  if (validItems.length === 0) {
    return null;
  }
  return { items: validItems };
};

export const serializeTrainingAnswerLogs = (
  logs: readonly TrainingAnswerLogEntry[],
  maxItems = DEFAULT_MAX_ANSWER_LOG_ITEMS,
): readonly TrainingAnswerLogPayload[] => {
  const limit = Math.max(0, maxItems);
  return logs.slice(0, limit).map((entry) => ({
    q: entry.questionKey,
    label: entry.label,
    ms: Math.max(0, Math.round(entry.durationMs)),
    completed: entry.completed,
    unit_index: entry.unitIndex,
    key_fifths: entry.keyFifths,
    key_label: entry.keyLabel,
  }));
};
