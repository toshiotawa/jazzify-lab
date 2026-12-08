import { buildLessonRequirementLaunchHash } from '@/utils/lessonRequirementLaunch';
import type {
  CoachingDayTask,
  CoachingDayTaskType,
  CoachingReviewItem,
} from '@/platform/supabaseCoachingHub';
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
  readonly earTrainingMode?: string | null;
  readonly resolvedTargetRank?: string | null;
}

const RANK_SCORE_MAP: Readonly<Record<string, number>> = {
  SS: 7,
  S: 6,
  A: 5,
  B: 4,
  C: 3,
  D: 2,
  E: 1,
  F: 0,
};

const PRECISION_RANKS = new Set(['S', 'A', 'B', 'C']);

const normalizeRankToken = (raw: unknown): string | null => {
  if (typeof raw !== 'string') {
    return null;
  }
  const upper = raw.trim().toUpperCase();
  return upper in RANK_SCORE_MAP ? upper : null;
};

export const coachingRankMeetsTarget = (
  achievedRank: string | null | undefined,
  requiredRank: string | null | undefined,
): boolean => {
  const req = normalizeRankToken(requiredRank);
  if (!req) {
    return true;
  }
  const ach = normalizeRankToken(achievedRank);
  if (!ach) {
    return false;
  }
  return RANK_SCORE_MAP[ach] >= RANK_SCORE_MAP[req];
};

export const summarizeGoalSetTargetRanks = (ranks: readonly string[]): string | null => {
  const valid = ranks
    .map((r) => normalizeRankToken(r))
    .filter((r): r is string => r !== null);
  if (valid.length === 0) {
    return null;
  }
  let minRank = valid[0];
  let maxRank = valid[0];
  for (const token of valid) {
    if (RANK_SCORE_MAP[token] < RANK_SCORE_MAP[minRank]) {
      minRank = token;
    }
    if (RANK_SCORE_MAP[token] > RANK_SCORE_MAP[maxRank]) {
      maxRank = token;
    }
  }
  return minRank === maxRank ? minRank : `${minRank}〜${maxRank}`;
};

export const resolveCoachingTaskTargetRank = (input: {
  readonly taskType: CoachingDayTaskType;
  readonly clearConditions?: Record<string, unknown> | null;
  readonly launchConfig?: Record<string, unknown> | null;
  readonly earTrainingMode?: string | null;
  readonly resolvedTargetRank?: string | null;
  readonly goalSetRankSummary?: string | null;
}): string | null => {
  const rawRank = normalizeRankToken(input.clearConditions?.rank);

  if (input.taskType === 'training') {
    const preResolved = normalizeRankToken(input.resolvedTargetRank);
    return preResolved ?? rawRank ?? 'C';
  }

  if (input.taskType === 'training_goal_set') {
    const pre = input.resolvedTargetRank?.trim() || input.goalSetRankSummary?.trim() || rawRank;
    return pre || 'GOAL_SET';
  }

  if (input.taskType === 'ear_training') {
    const configMode =
      typeof input.launchConfig?.earTrainingMode === 'string'
        ? input.launchConfig.earTrainingMode
        : typeof input.launchConfig?.mode === 'string'
          ? input.launchConfig.mode
          : null;
    const mode = (input.earTrainingMode ?? configMode ?? '').trim();
    if (mode !== 'chord_precision') {
      return null;
    }
    const preResolved = normalizeRankToken(input.resolvedTargetRank);
    if (preResolved && PRECISION_RANKS.has(preResolved)) {
      return preResolved;
    }
    if (rawRank && PRECISION_RANKS.has(rawRank)) {
      return rawRank;
    }
    return 'B';
  }

  // Phrase Defense (`defense`) and all other modes have no target rank
  return null;
};

export const coachingTargetRankBadgeText = (
  targetRank: string | null,
  isEnglishCopy: boolean,
): string | null => {
  if (!targetRank) {
    return null;
  }
  if (targetRank === 'GOAL_SET') {
    return isEnglishCopy ? 'Target ranks' : '目標ランクあり';
  }
  return isEnglishCopy ? `Target: ${targetRank}` : `目標ランク ${targetRank}`;
};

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
    earTrainingMode: typeof raw.ear_training_mode === 'string' ? raw.ear_training_mode : null,
    resolvedTargetRank:
      typeof raw.resolved_target_rank === 'string' ? raw.resolved_target_rank : null,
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

export interface CoachingReviewReturnContext {
  readonly cycleId: string;
  readonly itemKey: string;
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

export const resolveCoachingReviewReturn = (
  search: string,
  hash: string,
): CoachingReviewReturnContext | null => {
  const searchParams = new URLSearchParams(search);
  const hashQuery = hash.includes('?') ? hash.split('?')[1] : '';
  const hashParams = new URLSearchParams(hashQuery);
  const cycleId =
    searchParams.get('coachingReviewCycleId') ?? hashParams.get('coachingReviewCycleId');
  const itemKey =
    searchParams.get('coachingReviewItemKey') ?? hashParams.get('coachingReviewItemKey');
  if (!cycleId || !itemKey) {
    return null;
  }
  return { cycleId, itemKey };
};

export const coachingReturnHash = (
  slideContext?: CoachingSlideEmbeddedReturnContext | null,
  reviewContext?: CoachingReviewReturnContext | null,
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
  if (reviewContext) {
    const params = new URLSearchParams();
    params.set('tab', 'today');
    params.set('focus', 'review');
    params.set('cycleId', reviewContext.cycleId);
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
  readonly earTrainingMode?: string | null;
  readonly resolvedTargetRank?: string | null;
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

  const targetRank = resolveCoachingTaskTargetRank({
    taskType: input.taskType,
    clearConditions: input.clearConditions,
    launchConfig: input.launchConfig,
    earTrainingMode: input.earTrainingMode,
    resolvedTargetRank: input.resolvedTargetRank,
  });
  const normalizedTargetRank = normalizeRankToken(targetRank);

  const rawConditions = input.clearConditions as Partial<ClearConditions>;
  const mergedConditions = {
    key: typeof rawConditions.key === 'number' ? rawConditions.key : 0,
    speed: typeof rawConditions.speed === 'number' ? rawConditions.speed : 1,
    rank: normalizedTargetRank ?? '',
    count: typeof rawConditions.count === 'number' ? rawConditions.count : 1,
    notation_setting:
      typeof rawConditions.notation_setting === 'string'
        ? rawConditions.notation_setting
        : 'default',
    ...(typeof rawConditions.requires_days === 'boolean'
      ? { requires_days: rawConditions.requires_days }
      : {}),
    ...(typeof rawConditions.daily_count === 'number'
      ? { daily_count: rawConditions.daily_count }
      : {}),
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
    earTrainingMode: task.ear_training_mode,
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
    earTrainingMode: input.block.earTrainingMode,
    resolvedTargetRank: input.block.resolvedTargetRank,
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

export const buildCoachingReviewItemLaunchHash = (
  cycleId: string,
  item: CoachingReviewItem,
): string | null => {
  const baseHash = buildGameRequirementHash({
    taskType: item.task_type,
    targetRefId: item.target_ref_id,
    launchConfig: item.launch_config,
    clearConditions: item.clear_conditions,
    earTrainingMode: item.ear_training_mode,
    resolvedTargetRank: item.resolved_target_rank,
  });
  if (!baseHash) {
    return null;
  }
  return appendQueryParams(baseHash, {
    coachingReviewCycleId: cycleId,
    coachingReviewItemKey: item.item_key,
    returnTo: 'coaching-review',
  });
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