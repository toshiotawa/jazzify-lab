import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import type { EarTrainingStage } from '@/types';
import { resolveEarTrainingOsmdHpPasses } from '@/utils/earTrainingOsmdCombatStats';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

/** `EarTrainingChordQuizScreen` の本番既定 `quiz_required_correct_count ?? 80` と同一 */
const DEFAULT_QUIZ_REQUIRED_CORRECT = 80;

export type EarTrainingLessonClearConditionInput = Pick<EarTrainingStage, 'mode'> &
  Partial<Pick<EarTrainingStage, 'quiz_duration_seconds' | 'quiz_required_correct_count' | 'osmd_hp_passes'>>;

export const getEarTrainingLessonClearConditionText = (
  stage: EarTrainingLessonClearConditionInput | null | undefined,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): string => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const mode = stage?.mode;

  if (mode === 'chord_quiz') {
    const required = Math.max(1, stage?.quiz_required_correct_count ?? DEFAULT_QUIZ_REQUIRED_CORRECT);
    return translate(resolvedLocale, 'learning', 'lessonReq.earClear.quiz', { count: required });
  }

  if (mode === 'chord_precision') {
    return translate(resolvedLocale, 'learning', 'lessonReq.earClear.precision');
  }

  if (mode === 'chord_osmd') {
    const passes = resolveEarTrainingOsmdHpPasses(stage);
    if (passes != null && passes !== 2) {
      return translate(resolvedLocale, 'learning', 'lessonReq.earClear.osmdPasses', { passes });
    }
    return translate(resolvedLocale, 'learning', 'lessonReq.earClear.osmdTwoPasses');
  }

  return translate(resolvedLocale, 'learning', 'lessonReq.earClear.default');
};
