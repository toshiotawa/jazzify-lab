import { buildLessonRequirementLaunchHash } from '@/utils/lessonRequirementLaunch';
import type { CoachingDayTask, CoachingDayTaskType } from '@/platform/supabaseCoachingHub';
import type { ClearConditions } from '@/types';

export interface CoachingSlideEmbeddedGameTaskBlock {
  readonly id: string;
  readonly taskType: CoachingDayTaskType;
  readonly title: string;
  readonly titleEn: string;
  readonly description: string;
  readonly descriptionEn: string;
  readonly targetRefId: string | null;
  readonly launchConfig: Record<string, unknown>;
  readonly clearConditions: Record<string, unknown>;
}

const VALID_GAME_TASK_TYPES = new Set<CoachingDayTaskType>([
  'defense',
  'ear_training',
  'survival',
  'training',
  'training_goal_set',
  'balloon_rush',
  'video_lesson',
  'fantasy',
  'input_tutorial',
]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const parseCoachingSlideEmbeddedGameTaskBlock = (
  raw: unknown,
): CoachingSlideEmbeddedGameTaskBlock | null => {
  if (!isRecord(raw) || raw.type !== 'game_task') {
    return null;
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  const taskTypeRaw = typeof raw.task_type === 'string' ? raw.task_type.trim() : '';
  if (!id || !VALID_GAME_TASK_TYPES.has(taskTypeRaw as CoachingDayTaskType)) {
    return null;
  }
  const taskType = taskTypeRaw as CoachingDayTaskType;
  return {
    id,
    taskType,
    title: typeof raw.title === 'string' ? raw.title : '',
    titleEn: typeof raw.title_en === 'string' ? raw.title_en : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    descriptionEn: typeof raw.description_en === 'string' ? raw.description_en : '',
    targetRefId: typeof raw.target_ref_id === 'string' ? raw.target_ref_id : null,
    launchConfig: isRecord(raw.launch_config) ? raw.launch_config : {},
    clearConditions: isRecord(raw.clear_conditions) ? raw.clear_conditions : {},
  };
};

const coachingTaskQuery = (taskId: string): string => {
  const params = new URLSearchParams();
  params.set('coachingTaskId', taskId);
  params.set('returnTo', 'coaching');
  return params.toString();
};

const appendQueryParams = (hash: string, extra: Record<string, string>): string => {
  const [path, query = ''] = hash.split('?');
  const params = new URLSearchParams(query);
  for (const [key, value] of Object.entries(extra)) {
    params.set(key, value);
  }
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

export interface CoachingSlideEmbeddedReturnContext {
  readonly slideId: string;
  readonly blockId: string;
  readonly coachingTaskId: string | null;
}

export const resolveCoachingSlideEmbeddedReturn = (
  search: string,
  hash: string,
): CoachingSlideEmbeddedReturnContext | null => {
  const searchParams = new URLSearchParams(search);
  const hashQuery = hash.includes('?') ? hash.split('?')[1] : '';
  const hashParams = new URLSearchParams(hashQuery);
  const slideId = searchParams.get('slideId') ?? hashParams.get('slideId');
  const blockId = searchParams.get('slideBlockId') ?? hashParams.get('slideBlockId');
  if (!slideId || !blockId) {
    return null;
  }
  const coachingTaskId =
    searchParams.get('coachingTaskId') ?? hashParams.get('coachingTaskId') ?? null;
  return { slideId, blockId, coachingTaskId };
};

export const coachingReturnHash = (
  slideContext?: CoachingSlideEmbeddedReturnContext | null,
): string => {
  if (slideContext) {
    const params = new URLSearchParams();
    params.set('tab', 'slides');
    params.set('slideId', slideContext.slideId);
    if (slideContext.coachingTaskId) {
      params.set('coachingTaskId', slideContext.coachingTaskId);
    }
    return `#coaching?${params.toString()}`;
  }
  return '#coaching';
};

const buildCoachingSlideTaskHash = (slideId: string, taskId: string): string =>
  `#coaching?tab=slides&slideId=${encodeURIComponent(slideId)}&coachingTaskId=${encodeURIComponent(taskId)}`;

const buildGameRequirementHash = (input: {
  readonly taskType: CoachingDayTaskType;
  readonly targetRefId: string | null;
  readonly launchConfig: Record<string, unknown>;
  readonly clearConditions: Record<string, unknown>;
}): string | null => {
  const config = input.launchConfig;
  const lessonId = typeof config.lessonId === 'string' ? config.lessonId : '';
  const lessonSongId = typeof config.lessonSongId === 'string' ? config.lessonSongId : '';
  const stageId =
    typeof config.stageId === 'string'
      ? config.stageId
      : input.targetRefId;
  const trainingId =
    typeof config.trainingId === 'string'
      ? config.trainingId
      : input.targetRefId;
  const goalSetId =
    typeof config.goalSetId === 'string'
      ? config.goalSetId
      : input.targetRefId;

  const defaultConditions = {
    key: 0,
    speed: 1,
    rank: 'S',
    count: 1,
    notation_setting: 'default',
  };
  const mergedConditions = {
    ...defaultConditions,
    ...(input.clearConditions as Partial<ClearConditions>),
  };
  const reqInput = {
    lesson_id: lessonId,
    lesson_song_id: lessonSongId,
    song_id: lessonSongId,
    clear_conditions: mergedConditions,
    is_defense: input.taskType === 'defense',
    is_ear_training: input.taskType === 'ear_training',
    is_survival: input.taskType === 'survival',
    is_survival_tutorial: config.is_survival_tutorial === true,
    is_training: input.taskType === 'training',
    is_training_goal_set: input.taskType === 'training_goal_set',
    is_balloon_rush: input.taskType === 'balloon_rush',
    is_video_lesson: input.taskType === 'video_lesson',
    is_fantasy: input.taskType === 'fantasy',
    is_input_tutorial: input.taskType === 'input_tutorial',
    defense_stage_id: stageId,
    ear_training_stage_id: stageId,
    balloon_rush_stage_id: stageId,
    video_lesson_stage_id: stageId,
    fantasy_stage_id: stageId,
    training_id: trainingId,
    training_goal_set_id: goalSetId,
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

  return buildLessonRequirementLaunchHash(reqInput);
};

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

  const baseHash = buildGameRequirementHash({
    taskType: task.task_type,
    targetRefId: task.target_ref_id,
    launchConfig: task.launch_config,
    clearConditions: task.clear_conditions,
  });
  if (!baseHash) {
    return `#coaching?${coachingTaskQuery(task.id)}`;
  }
  return appendQueryParams(baseHash, {
    coachingTaskId: task.id,
    returnTo: 'coaching',
  });
};

export const buildCoachingSlideEmbeddedTaskLaunchHash = (input: {
  readonly slideId: string;
  readonly block: CoachingSlideEmbeddedGameTaskBlock;
  readonly coachingTaskId?: string | null;
}): string | null => {
  const baseHash = buildGameRequirementHash({
    taskType: input.block.taskType,
    targetRefId: input.block.targetRefId,
    launchConfig: input.block.launchConfig,
    clearConditions: input.block.clearConditions,
  });
  if (!baseHash) {
    return null;
  }
  const extra: Record<string, string> = {
    slideId: input.slideId,
    slideBlockId: input.block.id,
    returnTo: 'coaching-slide',
  };
  if (input.coachingTaskId) {
    extra.coachingTaskId = input.coachingTaskId;
  }
  return appendQueryParams(baseHash, extra);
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