import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { minScoreForTrainingRank } from '@/game/training/trainingRank';
import type { TrainingLetterRank } from '@/game/training/trainingRank';
import type { TrainingGoalSet, TrainingRow } from '@/game/training/trainingTypes';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export const formatTrainingGoalInstrument = (
  instrument: TrainingGoalSet['targetInstrument'],
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  if (instrument === 'piano') {
    return translate(resolvedLocale, 'game', 'training.instPiano');
  }
  return translate(resolvedLocale, 'game', 'training.instAll');
};

export const formatTrainingGoalLevel = (
  level: TrainingGoalSet['targetLevel'],
  isEnglish: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglish, locale);
  switch (level) {
    case 'intermediate':
      return translate(resolvedLocale, 'game', 'training.levelTrainee');
    case 'advanced':
      return translate(resolvedLocale, 'game', 'training.levelMaster');
    default:
      return translate(resolvedLocale, 'game', 'training.levelBeginner');
  }
};

export const formatTrainingGoalRank = (
  rank: TrainingLetterRank,
  questionCount: number,
  isEnglish: boolean,
  locale?: AppLocale,
): string => translate(resolveFallbackAppLocale(isEnglish, locale), 'game', 'training.goalRankWithCount', {
  rank,
  count: questionCount,
});

export interface TrainingGoalRankInfo {
  readonly rank: TrainingLetterRank;
  readonly questionCount: number;
}

export const resolveTrainingGoalRankInfo = (
  goalSet: TrainingGoalSet,
  trainingById: ReadonlyMap<string, TrainingRow>,
): TrainingGoalRankInfo | null => {
  const firstItem = goalSet.items[0];
  if (!firstItem) {
    return null;
  }
  const training = trainingById.get(firstItem.trainingId);
  if (!training) {
    return null;
  }
  return {
    rank: firstItem.targetRank,
    questionCount: minScoreForTrainingRank(firstItem.targetRank, training.kind),
  };
};
