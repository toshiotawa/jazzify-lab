import { buildLessonRequirementLaunchHash } from '@/utils/lessonRequirementLaunch';
import type { CoachingDayTask, CoachingDayTaskType } from '@/platform/supabaseCoachingHub';
import type { ClearConditions } from '@/types';

const coachingTaskQuery = (taskId: string): string => {
  const params = new URLSearchParams();
  params.set('coachingTaskId', taskId);
  params.set('returnTo', 'coaching');
  return params.toString();
};

const appendCoachingQuery = (hash: string, taskId: string): string => {
  const [path, query = ''] = hash.split('?');
  const params = new URLSearchParams(query);
  params.set('coachingTaskId', taskId);
  params.set('returnTo', 'coaching');
  return `${path}?${params.toString()}`;
};

export const isCoachingTaskReturn = (search: string, hash: string): string | null => {
  const fromSearch = new URLSearchParams(search).get('coachingTaskId');
  if (fromSearch) {
    return fromSearch;
  }
  const hashQuery = hash.includes('?') ? hash.split('?')[1] : '';
  return new URLSearchParams(hashQuery).get('coachingTaskId');
};

export const coachingReturnHash = (): string => '#coaching';

const buildCoachingSlideTaskHash = (slideId: string, taskId: string): string =>
  `#coaching?tab=slides&slideId=${encodeURIComponent(slideId)}&coachingTaskId=${encodeURIComponent(taskId)}`;

export const buildCoachingTaskLaunchHash = (task: CoachingDayTask): string | null => {
  if (task.task_type === 'text_report') {
    return null;
  }
  if (task.task_type === 'slide') {
    if (!task.slide_id) {
      return null;
    }
    return buildCoachingSlideTaskHash(task.slide_id, task.id);
  }

  const config = task.launch_config;
  const lessonId = typeof config.lessonId === 'string' ? config.lessonId : '';
  const lessonSongId = typeof config.lessonSongId === 'string' ? config.lessonSongId : '';

  const defaultConditions = {
    key: 0,
    speed: 1,
    rank: 'S',
    count: 1,
    notation_setting: 'default',
  };
  const mergedConditions = {
    ...defaultConditions,
    ...(task.clear_conditions as Partial<ClearConditions>),
  };
  const reqInput = {
    lesson_id: lessonId,
    lesson_song_id: lessonSongId,
    song_id: lessonSongId,
    clear_conditions: mergedConditions,
    is_defense: task.task_type === 'defense',
    is_ear_training: task.task_type === 'ear_training',
    is_survival: task.task_type === 'survival',
    is_survival_tutorial: config.is_survival_tutorial === true,
    is_training: task.task_type === 'training',
    is_training_goal_set: task.task_type === 'training_goal_set',
    is_balloon_rush: task.task_type === 'balloon_rush',
    is_video_lesson: task.task_type === 'video_lesson',
    is_fantasy: task.task_type === 'fantasy',
    is_input_tutorial: task.task_type === 'input_tutorial',
    defense_stage_id: typeof config.stageId === 'string' ? config.stageId : null,
    ear_training_stage_id: typeof config.stageId === 'string' ? config.stageId : null,
    balloon_rush_stage_id: typeof config.stageId === 'string' ? config.stageId : null,
    video_lesson_stage_id: typeof config.stageId === 'string' ? config.stageId : null,
    fantasy_stage_id: typeof config.stageId === 'string' ? config.stageId : null,
    training_id: typeof config.trainingId === 'string' ? config.trainingId : null,
    training_goal_set_id: typeof config.goalSetId === 'string' ? config.goalSetId : null,
    survival_stage_number: typeof config.stageNumber === 'number' ? config.stageNumber : undefined,
    survival_map_category:
      config.mapCategory === 'basic' ||
      config.mapCategory === 'songs' ||
      config.mapCategory === 'phrases' ||
      config.mapCategory === 'lesson'
        ? config.mapCategory
        : null,
    coaching_only: true,
  } satisfies Parameters<typeof buildLessonRequirementLaunchHash>[0];

  const baseHash = buildLessonRequirementLaunchHash(reqInput);
  if (!baseHash) {
    return `#coaching?${coachingTaskQuery(task.id)}`;
  }
  return appendCoachingQuery(baseHash, task.id);
};

export const coachingTaskTypeLabel = (
  taskType: CoachingDayTaskType,
  isEnglishCopy: boolean,
): string => {
  const labels: Record<CoachingDayTaskType, { ja: string; en: string }> = {
    slide: { ja: 'スライド', en: 'Slide' },
    text_report: { ja: '完了報告', en: 'Report' },
    defense: { ja: 'フレーズディフェンス', en: 'Phrase Defense' },
    ear_training: { ja: '譜面バトル', en: 'Staff battle' },
    survival: { ja: 'サバイバル', en: 'Survival' },
    training: { ja: 'トレーニング', en: 'Training' },
    training_goal_set: { ja: 'トレーニング目標', en: 'Training goals' },
    balloon_rush: { ja: 'バルーンラッシュ', en: 'Balloon Rush' },
    video_lesson: { ja: '動画', en: 'Video' },
    fantasy: { ja: 'ファンタジー', en: 'Fantasy' },
    input_tutorial: { ja: '入力チュートリアル', en: 'Input tutorial' },
  };
  return isEnglishCopy ? labels[taskType].en : labels[taskType].ja;
};