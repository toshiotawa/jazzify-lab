import type { DefensePhraseChord, DefenseStage } from '@/game/defense/defenseTypes';
import type { DefenseWeakPhraseItem, DefenseWeakReviewQueue } from '@/game/defense/defenseWeakPhrases';
import type { DefensePhraseJudgeState } from '@/game/defense/defensePhraseJudge';
import { getPhraseChordSteps } from '@/utils/phraseChordSteps';

const SLOW_QUESTION_SEC = 10;
const MAX_REVIEW_QUESTIONS = 10;

export interface DefenseQuestionAttempt {
  readonly questionIndex: number;
  readonly startedAtSec: number;
  missCount: number;
}

export type QuestionWeakItem = DefenseWeakPhraseItem & {
  readonly questionIndex: number;
  readonly missCount: number;
  readonly durationSec: number;
};

const questionItemId = (chord: DefensePhraseChord): string => 'question:' + chord.id;

/** A repeat of an already accepted pitch in the current step is not a new miss. */
export const isDefenseQuestionMiss = (
  chord: DefensePhraseChord | undefined,
  judge: DefensePhraseJudgeState,
  pitchClass: number,
): boolean => {
  if (!chord || judge.pendingSwitch) return false;
  const step = getPhraseChordSteps(chord.notes).steps[judge.targetStepIndex];
  if (!step) return false;
  return !step.noteIndices.some((index) => (
    judge.correctNoteIndices.has(index) && chord.notes[index]?.pitchClass === pitchClass
  ));
};

export const recordDefenseQuestionWeakAttempt = (
  log: Map<string, QuestionWeakItem>,
  stage: Pick<DefenseStage, 'phrases'>,
  attempt: DefenseQuestionAttempt,
  endedAtSec: number,
): void => {
  const phrase = stage.phrases[0];
  const chord = phrase?.chords[attempt.questionIndex];
  const elapsed = endedAtSec - attempt.startedAtSec;
  const durationSec = Number.isFinite(elapsed) ? Math.max(0, elapsed) : 0;
  if (!chord) return;
  const id = questionItemId(chord);
  const previous = log.get(id);
  if (!previous && attempt.missCount === 0 && durationSec < SLOW_QUESTION_SEC) return;
  log.set(id, {
    id,
    phraseId: phrase.id,
    phraseIndex: 0,
    label: chord.chordName,
    voicingKey: null,
    maxLoopsTaken: 0,
    questionIndex: attempt.questionIndex,
    missCount: (previous?.missCount ?? 0) + attempt.missCount,
    durationSec: Math.max(previous?.durationSec ?? 0, durationSec),
  });
};

export const getDefenseQuestionWeakItems = (
  log: ReadonlyMap<string, QuestionWeakItem>,
): readonly DefenseWeakPhraseItem[] => [...log.values()]
  .sort((a, b) => b.missCount - a.missCount || b.durationSec - a.durationSec || a.questionIndex - b.questionIndex)
  .slice(0, MAX_REVIEW_QUESTIONS);

export const buildDefenseQuestionWeakQueue = (
  stage: Pick<DefenseStage, 'playStyle' | 'phrases'>,
  weakItems: readonly DefenseWeakPhraseItem[],
): DefenseWeakReviewQueue | null => {
  const template = stage.phrases[0];
  const seen = new Set<string>();
  const items = weakItems.filter((item) => {
    const chord = item.questionIndex == null ? undefined : template?.chords[item.questionIndex];
    if (!chord || questionItemId(chord) !== item.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  return items.length ? { items, playStyle: stage.playStyle } : null;
};
