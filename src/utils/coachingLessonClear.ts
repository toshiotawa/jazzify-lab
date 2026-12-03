export type LessonRequirementClearScope = 'requirement' | 'shared_content';

/**
 * コーチングコースの課題は、同じ曲・ステージ・トレーニングを別コースでクリアしていても未クリアから始まる。
 * それ以外のコースは従来どおり、共有の成績から課題クリアを引き継ぐ。
 */
export const lessonRequirementClearScope = (
  coachingOnly: boolean,
): LessonRequirementClearScope => (coachingOnly ? 'requirement' : 'shared_content');

export interface CoachingGoalSetDisplay {
  readonly cleared: number;
  readonly total: number;
  readonly percent: number;
}

/**
 * コーチングの目標セット表示は、他コースのトレーニング成績を進捗にしない。
 * この課題行がクリア済みのときだけ満了にする。
 */
export const coachingGoalSetDisplayProgress = (
  requirementCompleted: boolean,
  itemCount: number,
): CoachingGoalSetDisplay => {
  const total = itemCount > 0 ? itemCount : 1;
  return {
    cleared: requirementCompleted ? total : 0,
    total,
    percent: requirementCompleted ? 100 : 0,
  };
};
