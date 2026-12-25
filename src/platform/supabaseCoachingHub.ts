import { getSupabaseClient, fetchWithCache, clearSupabaseCache } from '@/platform/supabaseClient';
import { requireUserId } from '@/platform/authHelpers';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import type { LocalizedI18nMap } from '@/i18n/locales';
import { summarizeGoalSetTargetRanks } from '@/utils/coachingTaskLaunch';
import {
  isMissingRpcFunction,
  isMissingSlideAudienceColumn,
  type CoachingSlideAudience,
} from '@/utils/coachingAccess';

type CoachingDashboardBannerPlatform = 'web' | 'ios';
type CoachingDashboardAudienceState = 'subscribed' | 'unsubscribed';

export interface CoachingDashboardBanner {
  id: string;
  platform: CoachingDashboardBannerPlatform;
  locale: 'ja' | 'en';
  audience_state: CoachingDashboardAudienceState;
  badge_text: string;
  title: string;
  body: string;
  action_label: string;
  action_target: string;
  is_published: boolean;
}

export interface CoachingCycle {
  id: string;
  user_id: string;
  cycle_number: number;
  title: string;
  title_en: string;
  goal_summary: string;
  goal_summary_en: string;
  start_date: string;
  end_date: string;
  status: 'active' | 'completed' | 'upcoming';
}

export type CoachingCompletionStatus = 'incomplete' | 'partial' | 'full';
export type CoachingTaskClearSource = 'play' | 'skip' | 'partial' | 'force' | null;

export interface CoachingDay {
  id: string;
  cycle_id: string;
  user_id: string;
  day_number: number;
  scheduled_date: string;
  title: string;
  title_en: string;
  coach_message: string;
  coach_message_en: string;
  is_completed: boolean;
  completed_at: string | null;
  clear_source: 'play' | 'partial' | 'force' | 'skip' | null;
  completion_status?: CoachingCompletionStatus | null;
}

export type CoachingDayTaskType =
  | 'slide'
  | 'text_report'
  | 'defense'
  | 'ear_training'
  | 'survival'
  | 'training'
  | 'training_goal_set'
  | 'balloon_rush'
  | 'video_lesson'
  | 'fantasy'
  | 'input_tutorial';

export interface CoachingDayTask {
  id: string;
  day_id: string;
  user_id: string;
  order_index: number;
  task_type: CoachingDayTaskType;
  title: string;
  title_en: string;
  description: string;
  description_en: string;
  slide_id: string | null;
  slide_title?: string | null;
  slide_title_en?: string | null;
  slide_i18n?: LocalizedI18nMap | null;
  slide_course_slug?: string | null;
  target_ref_id: string | null;
  launch_config: Record<string, unknown>;
  clear_conditions: Record<string, unknown>;
  is_required: boolean;
  is_completed: boolean;
  completed_at: string | null;
  clear_source?: CoachingTaskClearSource;
  best_rank: string | null;
  completion_note?: string | null;
  ear_training_mode?: string | null;
  goal_set_target_rank_summary?: string | null;
}

export interface CoachingDayTaskContext {
  id: string;
  day_id: string;
  slide_id: string | null;
  is_completed: boolean;
  clear_source: CoachingTaskClearSource;
  scheduled_date: string | null;
  day_number: number | null;
}

interface CoachingDayTaskActionResult {
  ok: boolean;
  task_id?: string;
  clear_source?: CoachingTaskClearSource;
  day_id?: string;
  day_is_completed?: boolean;
  day_completion_status?: CoachingCompletionStatus;
  day_just_completed?: boolean;
  reason?: string;
}

export interface CoachingReviewItem {
  item_key: string;
  source_type: 'day_task' | 'slide_embedded';
  source_task_id: string | null;
  slide_id: string | null;
  block_id: string | null;
  task_type: CoachingDayTaskType;
  title: string;
  title_en: string;
  description: string;
  description_en: string;
  target_ref_id: string | null;
  launch_config: Record<string, unknown>;
  clear_conditions: Record<string, unknown>;
  ear_training_mode: string | null;
  resolved_target_rank: string | null;
  has_unmastered_source: boolean;
}

export interface CoachingBlockReviewState {
  ok: boolean;
  cycle_id: string;
  has_items: boolean;
  total_count: number;
  position: number;
  cycle_round: number;
  current_item: CoachingReviewItem | null;
}

interface CoachingReviewAdvanceResult {
  ok: boolean;
  advanced: boolean;
  already_advanced?: boolean;
  reason?: string;
  upgraded_step_numbers: number[];
  state: CoachingBlockReviewState | null;
}

interface CoachingSlideCourse {
  id: string;
  slug: string;
  title: string;
  title_en: string;
  description: string;
  description_en: string;
  category?: string;
  category_en?: string;
  i18n?: LocalizedI18nMap | null;
  order_index: number;
  audience: CoachingSlideAudience | null;
  is_published: boolean;
}

export interface CoachingSlideSummary {
  id: string;
  course_id: string;
  order_index: number;
  title: string;
  title_en: string;
  i18n?: LocalizedI18nMap | null;
  is_cleared: boolean;
  completion_status: CoachingCompletionStatus;
  is_directly_unlocked?: boolean;
  is_onboarding_default?: boolean;
  max_unlocked_order: number;
}

export interface CoachingSlideCourseWithSlides {
  course: CoachingSlideCourse;
  max_unlocked_order: number;
  slides: CoachingSlideSummary[];
  allowsDefaultUnlock?: boolean;
}

export interface CoachingSlideQuizSubmitResult {
  all_correct: boolean;
  correct_count: number;
  total_count: number;
  cleared: boolean;
  completion_status?: CoachingCompletionStatus;
  results: Array<{
    question_id: string;
    correct: boolean;
    correct_option_id?: string | null;
  }>;
  embedded_tasks_satisfied: boolean;
  embedded_tasks_fully_satisfied?: boolean;
  remaining_embedded_count: number;
  day_just_completed?: boolean;
  day_completion_status?: CoachingCompletionStatus;
}

interface CoachingSlideQuestionnaireOption {
  id: string;
  label: string;
  label_en?: string;
}

interface CoachingSlideQuestionnaireQuestion {
  id: string;
  type: 'single_choice' | 'multi_choice' | 'text' | 'textarea';
  prompt: string;
  prompt_en?: string;
  placeholder?: string;
  placeholder_en?: string;
  required?: boolean;
  options?: CoachingSlideQuestionnaireOption[];
}

export interface CoachingSlideQuestionnaireSubmitResult {
  ok: boolean;
  response_id?: string;
  cleared: boolean;
  completion_status?: CoachingCompletionStatus;
  embedded_tasks_satisfied: boolean;
  embedded_tasks_fully_satisfied?: boolean;
  remaining_embedded_count: number;
  day_just_completed?: boolean;
  day_completion_status?: CoachingCompletionStatus;
}

interface CoachingSlideCompleteResult {
  ok: boolean;
  cleared: boolean;
  completion_status?: CoachingCompletionStatus;
  reason?: string;
  remaining_embedded_count: number;
  day_just_completed?: boolean;
  day_completion_status?: CoachingCompletionStatus;
}

interface CoachingSlideEmbeddedTaskClearResult {
  ok: boolean;
  block_id: string;
  clear_source?: 'play' | 'skip';
  embedded_tasks_total_count: number;
  embedded_tasks_completed_count: number;
  embedded_tasks_full_completed_count?: number;
  embedded_tasks_skipped_count?: number;
  embedded_tasks_effective_required_count: number;
  embedded_tasks_satisfied: boolean;
  embedded_tasks_fully_satisfied?: boolean;
}

export interface CoachingSlideDetail {
  locked: boolean;
  id?: string;
  course_id?: string;
  order_index?: number;
  title?: string;
  title_en?: string;
  i18n?: LocalizedI18nMap | null;
  /**
   * JSONB content blocks.
   * Image blocks: `{ type: 'image', url, caption?, url_en?, caption_en? }`
   * (`url_en` / `caption_en` are optional English overrides; resolved by `resolveCoachingSlideImageCopy`).
   */
  blocks?: unknown[];
  quiz_questions?: Array<{
    id: string;
    prompt: string;
    prompt_en?: string | null;
    options: Array<{ id: string; label: string; label_en?: string | null }>;
  }>;
  questionnaire_questions?: CoachingSlideQuestionnaireQuestion[];
  completed_embedded_task_ids?: string[];
  full_completed_embedded_task_ids?: string[];
  skipped_embedded_task_ids?: string[];
  embedded_tasks_required_count?: number | null;
  embedded_tasks_total_count?: number;
  embedded_tasks_completed_count?: number;
  embedded_tasks_full_completed_count?: number;
  embedded_tasks_skipped_count?: number;
  embedded_tasks_effective_required_count?: number;
  embedded_tasks_satisfied?: boolean;
  embedded_tasks_fully_satisfied?: boolean;
  slide_completion_status?: CoachingCompletionStatus;
  questionnaire_submission_count?: number;
  questionnaire_answered_in_context?: boolean;
  quiz_attempted_in_context?: boolean;
  latest_questionnaire_submitted_at?: string | null;
}

export type CoachingSlideCatalogAudience = CoachingSlideAudience;

const isSlideCatalogAudience = (value: unknown): value is CoachingSlideCatalogAudience =>
  value === 'admins_only' || value === 'subscribers';

export interface CoachingMessageRow {
  id: string;
  user_id: string;
  sender_id: string;
  sender_role: 'student' | 'coach' | 'ai';
  body: string;
  attachment_type: 'image' | 'audio' | null;
  attachment_path: string | null;
  attachment_name: string | null;
  deleted_at: string | null;
  created_at: string;
}

export const fetchCoachingDashboardBanner = async (
  platform: CoachingDashboardBannerPlatform,
  locale: 'ja' | 'en',
  audienceState: CoachingDashboardAudienceState,
): Promise<CoachingDashboardBanner | null> => {
  const cacheKey = `coaching_banner:${platform}:${locale}:${audienceState}`;
  const { data, error } = await fetchWithCache(
    cacheKey,
    async () =>
      await getSupabaseClient()
        .from('coaching_dashboard_banners')
        .select('*')
        .eq('platform', platform)
        .eq('locale', locale)
        .eq('audience_state', audienceState)
        .eq('is_published', true)
        .maybeSingle(),
    1000 * 60 * 5,
  );
  if (error) {
    throw new Error(error.message);
  }
  return data ?? null;
};

export const fetchCoachingCycles = async (): Promise<CoachingCycle[]> => {
  const userId = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from('coaching_cycles')
    .select('*')
    .eq('user_id', userId)
    .order('cycle_number', { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
};

export const fetchCoachingDaysForCycle = async (cycleId: string): Promise<CoachingDay[]> => {
  const userId = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from('coaching_days')
    .select('*')
    .eq('cycle_id', cycleId)
    .eq('user_id', userId)
    .order('day_number', { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
};

export const fetchCoachingDaysForUser = async (): Promise<CoachingDay[]> => {
  const userId = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from('coaching_days')
    .select('*')
    .eq('user_id', userId)
    .order('day_number', { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  const rows = data ?? [];
  return [...rows].sort((a, b) => {
    if (a.cycle_id !== b.cycle_id) {
      return a.cycle_id.localeCompare(b.cycle_id);
    }
    return a.day_number - b.day_number;
  });
};

const parseCompletionStatus = (
  value: unknown,
  fallbackCleared = false,
): CoachingCompletionStatus => {
  if (value === 'full' || value === 'partial' || value === 'incomplete') {
    return value;
  }
  return fallbackCleared ? 'full' : 'incomplete';
};

const parseTaskClearSource = (value: unknown): CoachingTaskClearSource => {
  if (value === 'play' || value === 'skip' || value === 'partial' || value === 'force') {
    return value;
  }
  return null;
};

const isPlainRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const parseReviewItem = (raw: unknown): CoachingReviewItem | null => {
  if (!isPlainRecord(raw)) {
    return null;
  }
  const itemKey = typeof raw.item_key === 'string' ? raw.item_key : '';
  const taskType = typeof raw.task_type === 'string' ? raw.task_type : '';
  if (!itemKey || !taskType) {
    return null;
  }
  return {
    item_key: itemKey,
    source_type: raw.source_type === 'slide_embedded' ? 'slide_embedded' : 'day_task',
    source_task_id: typeof raw.source_task_id === 'string' ? raw.source_task_id : null,
    slide_id: typeof raw.slide_id === 'string' ? raw.slide_id : null,
    block_id: typeof raw.block_id === 'string' ? raw.block_id : null,
    task_type: taskType as CoachingDayTaskType,
    title: typeof raw.title === 'string' ? raw.title : '',
    title_en: typeof raw.title_en === 'string' ? raw.title_en : '',
    description: typeof raw.description === 'string' ? raw.description : '',
    description_en: typeof raw.description_en === 'string' ? raw.description_en : '',
    target_ref_id: typeof raw.target_ref_id === 'string' ? raw.target_ref_id : null,
    launch_config: isPlainRecord(raw.launch_config) ? raw.launch_config : {},
    clear_conditions: isPlainRecord(raw.clear_conditions) ? raw.clear_conditions : {},
    ear_training_mode: typeof raw.ear_training_mode === 'string' ? raw.ear_training_mode : null,
    resolved_target_rank:
      typeof raw.resolved_target_rank === 'string' ? raw.resolved_target_rank : null,
    has_unmastered_source: raw.has_unmastered_source === true,
  };
};

const parseBlockReviewState = (raw: unknown, fallbackCycleId: string): CoachingBlockReviewState => {
  if (!isPlainRecord(raw)) {
    return {
      ok: false,
      cycle_id: fallbackCycleId,
      has_items: false,
      total_count: 0,
      position: 0,
      cycle_round: 1,
      current_item: null,
    };
  }
  const currentItem = parseReviewItem(raw.current_item);
  return {
    ok: raw.ok !== false,
    cycle_id: typeof raw.cycle_id === 'string' ? raw.cycle_id : fallbackCycleId,
    has_items: raw.has_items === true && currentItem !== null,
    total_count: typeof raw.total_count === 'number' ? raw.total_count : 0,
    position: typeof raw.position === 'number' ? raw.position : 0,
    cycle_round: typeof raw.cycle_round === 'number' ? raw.cycle_round : 1,
    current_item: currentItem,
  };
};

export const fetchCoachingDayTaskContext = async (
  taskId: string,
): Promise<CoachingDayTaskContext | null> => {
  const userId = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from('coaching_day_tasks')
    .select('id, day_id, slide_id, is_completed, clear_source, day:coaching_days(scheduled_date, day_number)')
    .eq('id', taskId)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    return null;
  }
  const dayRaw = Array.isArray(data.day) ? data.day[0] : data.day;
  const scheduledDate =
    dayRaw && typeof dayRaw === 'object' && 'scheduled_date' in dayRaw && typeof dayRaw.scheduled_date === 'string'
      ? dayRaw.scheduled_date
      : null;
  const dayNumber =
    dayRaw && typeof dayRaw === 'object' && 'day_number' in dayRaw && typeof dayRaw.day_number === 'number'
      ? dayRaw.day_number
      : null;
  return {
    id: data.id,
    day_id: data.day_id,
    slide_id: data.slide_id ?? null,
    is_completed: data.is_completed === true,
    clear_source: parseTaskClearSource(data.clear_source),
    scheduled_date: scheduledDate,
    day_number: dayNumber,
  };
};

const enrichCoachingDayTasksMeta = async (
  rows: CoachingDayTask[],
): Promise<CoachingDayTask[]> => {
  if (rows.length === 0) {
    return rows;
  }
  const supabase = getSupabaseClient();
  const earStageIds = new Set<string>();
  const goalSetIds = new Set<string>();

  for (const row of rows) {
    if (row.task_type === 'ear_training') {
      const stageId =
        typeof row.launch_config?.stageId === 'string' && row.launch_config.stageId.trim()
          ? row.launch_config.stageId.trim()
          : row.target_ref_id?.trim() ?? '';
      if (stageId) {
        earStageIds.add(stageId);
      }
    } else if (row.task_type === 'training_goal_set') {
      const goalSetId =
        typeof row.launch_config?.goalSetId === 'string' && row.launch_config.goalSetId.trim()
          ? row.launch_config.goalSetId.trim()
          : row.target_ref_id?.trim() ?? '';
      if (goalSetId) {
        goalSetIds.add(goalSetId);
      }
    }
  }

  const earModeById = new Map<string, string>();
  const goalRanksById = new Map<string, string[]>();

  await Promise.all([
    earStageIds.size > 0
      ? (async () => {
          const { data } = await supabase
            .from('ear_training_stages')
            .select('id, mode')
            .in('id', Array.from(earStageIds));
          for (const stage of data ?? []) {
            if (typeof stage.id === 'string' && typeof stage.mode === 'string') {
              earModeById.set(stage.id, stage.mode);
            }
          }
        })()
      : Promise.resolve(),
    goalSetIds.size > 0
      ? (async () => {
          const { data } = await supabase
            .from('training_goal_set_items')
            .select('goal_set_id, target_rank')
            .in('goal_set_id', Array.from(goalSetIds));
          for (const item of data ?? []) {
            if (typeof item.goal_set_id === 'string' && typeof item.target_rank === 'string') {
              const list = goalRanksById.get(item.goal_set_id) ?? [];
              list.push(item.target_rank);
              goalRanksById.set(item.goal_set_id, list);
            }
          }
        })()
      : Promise.resolve(),
  ]);

  return rows.map((row) => {
    if (row.task_type === 'ear_training') {
      const stageId =
        typeof row.launch_config?.stageId === 'string' && row.launch_config.stageId.trim()
          ? row.launch_config.stageId.trim()
          : row.target_ref_id?.trim() ?? '';
      const mode = stageId ? (earModeById.get(stageId) ?? null) : null;
      return { ...row, ear_training_mode: mode };
    }
    if (row.task_type === 'training_goal_set') {
      const goalSetId =
        typeof row.launch_config?.goalSetId === 'string' && row.launch_config.goalSetId.trim()
          ? row.launch_config.goalSetId.trim()
          : row.target_ref_id?.trim() ?? '';
      const ranks = goalSetId ? (goalRanksById.get(goalSetId) ?? []) : [];
      return { ...row, goal_set_target_rank_summary: summarizeGoalSetTargetRanks(ranks) };
    }
    return row;
  });
};

export const fetchCoachingDayTasks = async (dayId: string): Promise<CoachingDayTask[]> => {
  const userId = await requireUserId();
  const supabase = getSupabaseClient();
  const joinedWithCourse = await supabase
    .from('coaching_day_tasks')
    .select('*, slide:coaching_slides(title, title_en, i18n, course:coaching_slide_courses(slug))')
    .eq('day_id', dayId)
    .eq('user_id', userId)
    .order('order_index', { ascending: true });
  if (!joinedWithCourse.error) {
    const mapped = (joinedWithCourse.data ?? []).map((row) => {
      const slideRaw = Array.isArray(row.slide) ? row.slide[0] : row.slide;
      const slideTitle =
        slideRaw && typeof slideRaw === 'object' && 'title' in slideRaw && typeof slideRaw.title === 'string'
          ? slideRaw.title
          : null;
      const slideTitleEn =
        slideRaw && typeof slideRaw === 'object' && 'title_en' in slideRaw && typeof slideRaw.title_en === 'string'
          ? slideRaw.title_en
          : null;
      const slideI18n =
        slideRaw && typeof slideRaw === 'object' && 'i18n' in slideRaw
          ? parseLocalizedI18nMap(slideRaw.i18n)
          : null;
      const courseRaw =
        slideRaw && typeof slideRaw === 'object' && 'course' in slideRaw
          ? Array.isArray(slideRaw.course)
            ? slideRaw.course[0]
            : slideRaw.course
          : null;
      const slideCourseSlug =
        courseRaw && typeof courseRaw === 'object' && 'slug' in courseRaw && typeof courseRaw.slug === 'string'
          ? courseRaw.slug
          : null;
      const { slide: _ignoredSlide, ...rest } = row;
      return {
        ...rest,
        slide_title: slideTitle,
        slide_title_en: slideTitleEn,
        slide_i18n: slideI18n,
        slide_course_slug: slideCourseSlug,
      } as CoachingDayTask;
    });
    return enrichCoachingDayTasksMeta(mapped);
  }
  const joined = await supabase
    .from('coaching_day_tasks')
    .select('*, slide:coaching_slides(title, title_en, i18n)')
    .eq('day_id', dayId)
    .eq('user_id', userId)
    .order('order_index', { ascending: true });
  if (!joined.error) {
    const mapped = (joined.data ?? []).map((row) => {
      const slideRaw = Array.isArray(row.slide) ? row.slide[0] : row.slide;
      const slideTitle =
        slideRaw && typeof slideRaw === 'object' && 'title' in slideRaw && typeof slideRaw.title === 'string'
          ? slideRaw.title
          : null;
      const slideTitleEn =
        slideRaw && typeof slideRaw === 'object' && 'title_en' in slideRaw && typeof slideRaw.title_en === 'string'
          ? slideRaw.title_en
          : null;
      const slideI18n =
        slideRaw && typeof slideRaw === 'object' && 'i18n' in slideRaw
          ? parseLocalizedI18nMap(slideRaw.i18n)
          : null;
      const { slide: _ignoredSlide, ...rest } = row;
      return {
        ...rest,
        slide_title: slideTitle,
        slide_title_en: slideTitleEn,
        slide_i18n: slideI18n,
      } as CoachingDayTask;
    });
    return enrichCoachingDayTasksMeta(mapped);
  }
  const fallback = await supabase
    .from('coaching_day_tasks')
    .select('*')
    .eq('day_id', dayId)
    .eq('user_id', userId)
    .order('order_index', { ascending: true });
  if (fallback.error) {
    throw new Error(fallback.error.message);
  }
  return enrichCoachingDayTasksMeta(fallback.data ?? []);
};

export const ensureCoachingOnboarding = async (): Promise<void> => {
  const { error } = await getSupabaseClient().rpc('ensure_coaching_onboarding');
  if (error) {
    // Non-fatal if migration not yet applied or user not entitled
    return;
  }
};

export const syncCoachingTimezoneIfMissing = async (
  userId: string,
  timezone: string,
): Promise<void> => {
  const trimmed = timezone.trim();
  if (!trimmed) {
    return;
  }
  await getSupabaseClient()
    .from('profiles')
    .update({ timezone: trimmed })
    .eq('id', userId)
    .is('timezone', null);
};

const parseDayTaskActionResult = (data: unknown): CoachingDayTaskActionResult => {
  if (!isPlainRecord(data)) {
    return { ok: true };
  }
  return {
    ok: data.ok !== false,
    task_id: typeof data.task_id === 'string' ? data.task_id : undefined,
    clear_source: parseTaskClearSource(data.clear_source),
    day_id: typeof data.day_id === 'string' ? data.day_id : undefined,
    day_is_completed: typeof data.day_is_completed === 'boolean' ? data.day_is_completed : undefined,
    day_completion_status:
      data.day_completion_status === 'full' ||
      data.day_completion_status === 'partial' ||
      data.day_completion_status === 'incomplete'
        ? data.day_completion_status
        : undefined,
    day_just_completed: data.day_just_completed === true,
    reason: typeof data.reason === 'string' ? data.reason : undefined,
  };
};

export const recordCoachingDayTaskClear = async (
  taskId: string,
  rank: string,
  metadata: Record<string, unknown> = {},
): Promise<CoachingDayTaskActionResult> => {
  const { data, error } = await getSupabaseClient().rpc('record_coaching_day_task_clear', {
    p_task_id: taskId,
    p_rank: rank,
    p_metadata: metadata,
  });
  if (error) {
    throw new Error(error.message);
  }
  const parsed = parseDayTaskActionResult(data);
  if (!parsed.ok) {
    throw new Error(parsed.reason ?? 'clear failed');
  }
  clearSupabaseCache();
  return parsed;
};

type CoachingTaskAttemptScope = 'day_task' | 'slide_embedded' | 'review_item';

export type CoachingTaskAttemptOutcome =
  | 'cleared'
  | 'condition_failed'
  | 'game_over'
  | 'abandoned';

export interface RecordCoachingTaskAttemptParams {
  readonly scope: CoachingTaskAttemptScope;
  readonly coachingTaskId?: string | null;
  readonly slideId?: string | null;
  readonly blockId?: string | null;
  readonly cycleId?: string | null;
  readonly reviewItemKey?: string | null;
  readonly taskType?: CoachingDayTaskType | string | null;
  readonly outcome: CoachingTaskAttemptOutcome;
  readonly achievedRank?: string | null;
  readonly score?: number | null;
  readonly metrics?: Record<string, unknown>;
}

export const recordCoachingTaskAttempt = async (
  params: RecordCoachingTaskAttemptParams,
): Promise<{ ok: boolean; attempt_id?: string }> => {
  const { data, error } = await getSupabaseClient().rpc('record_coaching_task_attempt', {
    p_scope: params.scope,
    p_coaching_task_id: params.coachingTaskId ?? null,
    p_slide_id: params.slideId ?? null,
    p_block_id: params.blockId ?? null,
    p_cycle_id: params.cycleId ?? null,
    p_review_item_key: params.reviewItemKey ?? null,
    p_task_type: params.taskType ?? null,
    p_outcome: params.outcome,
    p_achieved_rank: params.achievedRank ?? null,
    p_score: params.score ?? null,
    p_metrics: params.metrics ?? {},
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!isPlainRecord(data)) {
    return { ok: true };
  }
  return {
    ok: data.ok !== false,
    attempt_id: typeof data.attempt_id === 'string' ? data.attempt_id : undefined,
  };
};

export const skipCoachingDayTask = async (
  taskId: string,
): Promise<CoachingDayTaskActionResult> => {
  const { data, error } = await getSupabaseClient().rpc('skip_coaching_day_task', {
    p_task_id: taskId,
  });
  if (error) {
    throw new Error(error.message);
  }
  const parsed = parseDayTaskActionResult(data);
  if (!parsed.ok) {
    throw new Error(parsed.reason ?? 'skip failed');
  }
  clearSupabaseCache();
  return parsed;
};

export const skipCoachingSlideEmbeddedTask = async (
  slideId: string,
  blockId: string,
  coachingTaskId?: string | null,
): Promise<CoachingSlideEmbeddedTaskClearResult> => {
  const { data, error } = await getSupabaseClient().rpc('skip_coaching_slide_embedded_task', {
    p_slide_id: slideId,
    p_block_id: blockId,
    p_coaching_task_id: coachingTaskId ?? null,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (!isPlainRecord(data)) {
    throw new Error('invalid skip embedded task response');
  }
  clearSupabaseCache();
  return {
    ok: data.ok === true,
    block_id: typeof data.block_id === 'string' ? data.block_id : blockId,
    clear_source: data.clear_source === 'play' ? 'play' : 'skip',
    embedded_tasks_total_count:
      typeof data.embedded_tasks_total_count === 'number' ? data.embedded_tasks_total_count : 0,
    embedded_tasks_completed_count:
      typeof data.embedded_tasks_completed_count === 'number'
        ? data.embedded_tasks_completed_count
        : 0,
    embedded_tasks_full_completed_count:
      typeof data.embedded_tasks_full_completed_count === 'number'
        ? data.embedded_tasks_full_completed_count
        : undefined,
    embedded_tasks_skipped_count:
      typeof data.embedded_tasks_skipped_count === 'number'
        ? data.embedded_tasks_skipped_count
        : undefined,
    embedded_tasks_effective_required_count:
      typeof data.embedded_tasks_effective_required_count === 'number'
        ? data.embedded_tasks_effective_required_count
        : 0,
    embedded_tasks_satisfied: data.embedded_tasks_satisfied !== false,
    embedded_tasks_fully_satisfied:
      typeof data.embedded_tasks_fully_satisfied === 'boolean'
        ? data.embedded_tasks_fully_satisfied
        : undefined,
  };
};

export const getOrInitCoachingReviewState = async (
  cycleId: string,
): Promise<CoachingBlockReviewState> => {
  const { data, error } = await getSupabaseClient().rpc('get_or_init_coaching_review_state', {
    p_cycle_id: cycleId,
  });
  if (error) {
    throw new Error(error.message);
  }
  return parseBlockReviewState(data, cycleId);
};

/**
 * PostgREST が「その引数の組み合わせの関数が無い」と返したか。
 * p_play_id 付きの新シグネチャが未適用の DB（マイグレーション前）へのフォールバック判定に使う。
 */
const isMissingRpcSignatureError = (error: { code?: string; message?: string } | null): boolean => {
  if (!error) return false;
  if (error.code === 'PGRST202') return true;
  const message = error.message ?? '';
  return /could not find the function/i.test(message);
};

export const advanceCoachingReviewItem = async (
  cycleId: string,
  expectedItemKey: string,
  action: 'clear' | 'skip',
  rank = 'S',
  playId?: string | null,
): Promise<CoachingReviewAdvanceResult> => {
  const baseParams = {
    p_cycle_id: cycleId,
    p_expected_item_key: expectedItemKey,
    p_action: action,
    p_rank: rank,
  };
  const client = getSupabaseClient();
  let response = await client.rpc(
    'advance_coaching_review_item',
    playId ? { ...baseParams, p_play_id: playId } : baseParams,
  );
  if (response.error && playId && isMissingRpcSignatureError(response.error)) {
    // 旧 DB（p_play_id 未対応）でも従来どおり進行できるようにする
    response = await client.rpc('advance_coaching_review_item', baseParams);
  }
  const { data, error } = response;
  if (error) {
    throw new Error(error.message);
  }
  if (!isPlainRecord(data)) {
    throw new Error('invalid review advance response');
  }
  const ok = data.ok !== false;
  const upgraded = Array.isArray(data.upgraded_step_numbers)
    ? data.upgraded_step_numbers.filter((n): n is number => typeof n === 'number')
    : [];
  const nextState = isPlainRecord(data.state) ? parseBlockReviewState(data.state, cycleId) : null;
  if (ok) {
    clearSupabaseCache();
  }
  return {
    ok,
    advanced: data.advanced === true,
    already_advanced: data.already_advanced === true,
    reason: typeof data.reason === 'string' ? data.reason : undefined,
    upgraded_step_numbers: upgraded,
    state: nextState,
  };
};

export const fetchCoachingLaunchModalEnabled = async (): Promise<boolean> => {
  const { data, error } = await getSupabaseClient()
    .from('coaching_settings')
    .select('enabled')
    .eq('key', 'launch_modal')
    .maybeSingle();
  if (error || data?.enabled !== true) {
    return false;
  }
  return true;
};

export const fetchCoachingGlobalSlideAudience = async (): Promise<CoachingSlideCatalogAudience> => {
  const { data, error } = await getSupabaseClient()
    .from('coaching_settings')
    .select('audience')
    .eq('key', 'slide_courses_audience')
    .maybeSingle();
  if (error || !isSlideCatalogAudience(data?.audience)) {
    return 'admins_only';
  }
  return data.audience;
};

/** Menu gate: 'subscribers' when any published course is effectively open. Falls back to the global setting if the RPC is unavailable. */
export const fetchCoachingSlideCatalogAudience = async (): Promise<CoachingSlideCatalogAudience> => {
  const functionName = 'fetch_coaching_slide_effective_audience';
  const { data, error } = await getSupabaseClient().rpc(functionName);
  if (!error && isSlideCatalogAudience(data)) {
    return data;
  }
  if (error && isMissingRpcFunction(error, functionName)) {
    return fetchCoachingGlobalSlideAudience();
  }
  return 'admins_only';
};

export const updateCoachingSlideCourseAudience = async (
  courseId: string,
  audience: CoachingSlideCatalogAudience | null,
): Promise<void> => {
  const { data, error } = await getSupabaseClient()
    .from('coaching_slide_courses')
    .update({ audience, updated_at: new Date().toISOString() })
    .eq('id', courseId)
    .select('id')
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  if (!data) {
    throw new Error('Failed to update course audience');
  }
};

const isMissingCategoryColumn = (
  error: { code?: string | null; message?: string | null } | null | undefined,
): boolean =>
  !!error &&
  typeof error.message === 'string' &&
  error.message.includes('category') &&
  !error.message.includes('audience');

const fetchCoachingSlideCourseRows = async (): Promise<{
  rows: CoachingSlideCourse[];
  errorMessage: string | null;
}> => {
  const supabase = getSupabaseClient();
  const withCategoryAndAudience = await supabase
    .from('coaching_slide_courses')
    .select(
      'id, slug, title, title_en, description, description_en, category, category_en, i18n, order_index, audience, is_published',
    )
    .eq('is_published', true)
    .order('order_index', { ascending: true });
  if (!withCategoryAndAudience.error) {
    return {
      rows: (withCategoryAndAudience.data ?? []).map((course) => ({
        ...course,
        category: typeof course.category === 'string' ? course.category : '',
        category_en: typeof course.category_en === 'string' ? course.category_en : '',
        i18n: parseLocalizedI18nMap(course.i18n),
        audience: isSlideCatalogAudience(course.audience) ? course.audience : null,
        is_published: course.is_published === true,
      })),
      errorMessage: null,
    };
  }
  if (isMissingCategoryColumn(withCategoryAndAudience.error)) {
    const withoutCategory = await supabase
      .from('coaching_slide_courses')
      .select(
        'id, slug, title, title_en, description, description_en, i18n, order_index, audience, is_published',
      )
      .eq('is_published', true)
      .order('order_index', { ascending: true });
    if (!withoutCategory.error) {
      return {
        rows: (withoutCategory.data ?? []).map((course) => ({
          ...course,
          category: '',
          category_en: '',
          i18n: parseLocalizedI18nMap(course.i18n),
          audience: isSlideCatalogAudience(course.audience) ? course.audience : null,
          is_published: course.is_published === true,
        })),
        errorMessage: null,
      };
    }
    if (!isMissingSlideAudienceColumn(withoutCategory.error)) {
      return { rows: [], errorMessage: withoutCategory.error.message };
    }
  } else if (!isMissingSlideAudienceColumn(withCategoryAndAudience.error)) {
    return { rows: [], errorMessage: withCategoryAndAudience.error.message };
  }
  const legacy = await supabase
    .from('coaching_slide_courses')
    .select('id, slug, title, title_en, description, description_en, i18n, order_index')
    .eq('is_published', true)
    .order('order_index', { ascending: true });
  if (legacy.error) {
    return { rows: [], errorMessage: legacy.error.message };
  }
  return {
    rows: (legacy.data ?? []).map((course) => ({
      ...course,
      category: '',
      category_en: '',
      i18n: parseLocalizedI18nMap(course.i18n),
      audience: null,
      is_published: true,
    })),
    errorMessage: null,
  };
};

export const fetchCoachingSlideCatalog = async (): Promise<CoachingSlideCourseWithSlides[]> => {
  const userId = await requireUserId();
  const supabase = getSupabaseClient();
  const [coursesResult, slidesResult, unlocksResult, progressResult, directUnlocksResult] =
    await Promise.all([
      fetchCoachingSlideCourseRows(),
      supabase
        .from('coaching_slides')
        .select('id, course_id, order_index, title, title_en, i18n')
        .eq('is_published', true)
        .order('order_index', { ascending: true }),
      supabase
        .from('coaching_user_slide_unlocks')
        .select('course_id, max_unlocked_order')
        .eq('user_id', userId),
      supabase
        .from('coaching_user_slide_progress')
        .select('slide_id, is_cleared, completion_status')
        .eq('user_id', userId),
      supabase
        .from('coaching_user_slide_direct_unlocks')
        .select('slide_id')
        .eq('user_id', userId),
    ]);
  if (coursesResult.errorMessage !== null) {
    throw new Error(coursesResult.errorMessage);
  }
  if (slidesResult.error) {
    throw new Error(slidesResult.error.message);
  }
  const unlockMap = new Map<string, number>();
  for (const row of unlocksResult.data ?? []) {
    unlockMap.set(row.course_id, row.max_unlocked_order);
  }
  const progressStatusMap = new Map<string, { cleared: boolean; status: CoachingCompletionStatus }>();
  for (const row of progressResult.data ?? []) {
    const cleared = row.is_cleared === true;
    const status = parseCompletionStatus(
      'completion_status' in row ? row.completion_status : undefined,
      cleared,
    );
    progressStatusMap.set(row.slide_id, { cleared, status });
  }
  const directUnlockSet = new Set<string>(
    (directUnlocksResult.data ?? []).map((row) => row.slide_id),
  );
  const courseSlugById = new Map(
    coursesResult.rows.map((course) => [course.id, course.slug]),
  );
  const slidesByCourse = new Map<string, CoachingSlideSummary[]>();
  for (const slide of slidesResult.data ?? []) {
    const maxOrder = unlockMap.get(slide.course_id) ?? 0;
    const isOnboardingDefault =
      courseSlugById.get(slide.course_id) === 'onboarding-questionnaire' && slide.order_index === 1;
    const progress = progressStatusMap.get(slide.id);
    const list = slidesByCourse.get(slide.course_id) ?? [];
    list.push({
      ...slide,
      i18n: parseLocalizedI18nMap(slide.i18n),
      is_cleared: progress?.cleared === true,
      completion_status: progress?.status ?? 'incomplete',
      is_directly_unlocked: directUnlockSet.has(slide.id),
      is_onboarding_default: isOnboardingDefault,
      max_unlocked_order: maxOrder,
    });
    slidesByCourse.set(slide.course_id, list);
  }
  // Onboarding is visible to members even when the regular catalog is restricted.
  const needsInheritedOnboardingAudience = coursesResult.rows.some((course) =>
    course.slug === 'onboarding-questionnaire' && course.audience === null &&
    slidesByCourse.get(course.id)?.some((slide) => slide.order_index >= 2 && slide.order_index <= 5),
  );
  const inheritedOnboardingAudience = needsInheritedOnboardingAudience
    ? await fetchCoachingGlobalSlideAudience()
    : 'admins_only';
  return coursesResult.rows.map((course) => ({
    course,
    allowsDefaultUnlock: course.slug === 'onboarding-questionnaire'
      ? (course.audience ?? inheritedOnboardingAudience) === 'subscribers'
      : course.audience !== 'admins_only',
    max_unlocked_order: unlockMap.get(course.id) ?? 0,
    slides: slidesByCourse.get(course.id) ?? [],
  }));
};

export const fetchCoachingSlideDetail = async (
  slideId: string,
  coachingTaskId?: string | null,
): Promise<CoachingSlideDetail> => {
  const { data, error } = await getSupabaseClient().rpc('fetch_coaching_slide_detail', {
    p_slide_id: slideId,
    p_coaching_task_id: coachingTaskId ?? null,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data !== 'object' || data === null) {
    return { locked: true };
  }
  return data as CoachingSlideDetail;
};

export const submitCoachingSlideQuiz = async (
  slideId: string,
  answers: Record<string, string>,
  coachingTaskId?: string | null,
  markCleared = false,
): Promise<CoachingSlideQuizSubmitResult> => {
  const { data, error } = await getSupabaseClient().rpc('submit_coaching_slide_quiz', {
    p_slide_id: slideId,
    p_answers: answers,
    p_coaching_task_id: coachingTaskId ?? null,
    p_mark_cleared: markCleared,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data !== 'object' || data === null) {
    throw new Error('invalid quiz response');
  }
  const payload = data as Partial<CoachingSlideQuizSubmitResult>;
  const results = payload.results ?? [];
  const totalCount =
    typeof payload.total_count === 'number' ? payload.total_count : results.length;
  const correctCount =
    typeof payload.correct_count === 'number'
      ? payload.correct_count
      : results.filter((row) => row.correct).length;
  return {
    all_correct: payload.all_correct === true,
    correct_count: correctCount,
    total_count: totalCount,
    cleared: payload.cleared === true,
    completion_status: parseCompletionStatus(payload.completion_status, payload.cleared === true),
    results,
    embedded_tasks_satisfied: payload.embedded_tasks_satisfied !== false,
    embedded_tasks_fully_satisfied:
      typeof payload.embedded_tasks_fully_satisfied === 'boolean'
        ? payload.embedded_tasks_fully_satisfied
        : undefined,
    remaining_embedded_count:
      typeof payload.remaining_embedded_count === 'number' ? payload.remaining_embedded_count : 0,
    day_just_completed: payload.day_just_completed === true,
    day_completion_status:
      payload.day_completion_status === 'full' ||
      payload.day_completion_status === 'partial' ||
      payload.day_completion_status === 'incomplete'
        ? payload.day_completion_status
        : undefined,
  };
};

export const submitCoachingSlideQuestionnaire = async (
  slideId: string,
  answers: Record<string, string | string[]>,
  coachingTaskId?: string | null,
): Promise<CoachingSlideQuestionnaireSubmitResult> => {
  const { data, error } = await getSupabaseClient().rpc('submit_coaching_slide_questionnaire', {
    p_slide_id: slideId,
    p_answers: answers,
    p_coaching_task_id: coachingTaskId ?? null,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data !== 'object' || data === null) {
    throw new Error('invalid questionnaire response');
  }
  const payload = data as Partial<CoachingSlideQuestionnaireSubmitResult>;
  clearSupabaseCache();
  return {
    ok: payload.ok === true,
    response_id: typeof payload.response_id === 'string' ? payload.response_id : undefined,
    cleared: payload.cleared === true,
    completion_status: parseCompletionStatus(payload.completion_status, payload.cleared === true),
    embedded_tasks_satisfied: payload.embedded_tasks_satisfied !== false,
    embedded_tasks_fully_satisfied:
      typeof payload.embedded_tasks_fully_satisfied === 'boolean'
        ? payload.embedded_tasks_fully_satisfied
        : undefined,
    remaining_embedded_count:
      typeof payload.remaining_embedded_count === 'number' ? payload.remaining_embedded_count : 0,
    day_just_completed: payload.day_just_completed === true,
    day_completion_status:
      payload.day_completion_status === 'full' ||
      payload.day_completion_status === 'partial' ||
      payload.day_completion_status === 'incomplete'
        ? payload.day_completion_status
        : undefined,
  };
};

export const completeCoachingSlide = async (
  slideId: string,
  coachingTaskId?: string | null,
): Promise<CoachingSlideCompleteResult> => {
  const { data, error } = await getSupabaseClient().rpc('complete_coaching_slide', {
    p_slide_id: slideId,
    p_coaching_task_id: coachingTaskId ?? null,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data !== 'object' || data === null) {
    throw new Error('invalid slide complete response');
  }
  const payload = data as Partial<CoachingSlideCompleteResult>;
  clearSupabaseCache();
  return {
    ok: payload.ok === true,
    cleared: payload.cleared === true,
    completion_status: parseCompletionStatus(payload.completion_status, payload.cleared === true),
    reason: typeof payload.reason === 'string' ? payload.reason : undefined,
    remaining_embedded_count:
      typeof payload.remaining_embedded_count === 'number' ? payload.remaining_embedded_count : 0,
    day_just_completed: payload.day_just_completed === true,
    day_completion_status:
      payload.day_completion_status === 'full' ||
      payload.day_completion_status === 'partial' ||
      payload.day_completion_status === 'incomplete'
        ? payload.day_completion_status
        : undefined,
  };
};

export const recordCoachingSlideEmbeddedTaskClear = async (
  slideId: string,
  blockId: string,
  coachingTaskId?: string | null,
  rank = 'S',
): Promise<CoachingSlideEmbeddedTaskClearResult> => {
  const { data, error } = await getSupabaseClient().rpc('record_coaching_slide_embedded_task_clear', {
    p_slide_id: slideId,
    p_block_id: blockId,
    p_coaching_task_id: coachingTaskId ?? null,
    p_rank: rank,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data !== 'object' || data === null) {
    throw new Error('invalid embedded task clear response');
  }
  const payload = data as Partial<CoachingSlideEmbeddedTaskClearResult>;
  clearSupabaseCache();
  return {
    ok: payload.ok === true,
    block_id: typeof payload.block_id === 'string' ? payload.block_id : blockId,
    embedded_tasks_total_count:
      typeof payload.embedded_tasks_total_count === 'number'
        ? payload.embedded_tasks_total_count
        : 0,
    embedded_tasks_completed_count:
      typeof payload.embedded_tasks_completed_count === 'number'
        ? payload.embedded_tasks_completed_count
        : 0,
    embedded_tasks_effective_required_count:
      typeof payload.embedded_tasks_effective_required_count === 'number'
        ? payload.embedded_tasks_effective_required_count
        : 0,
    embedded_tasks_satisfied: payload.embedded_tasks_satisfied !== false,
  };
};

export const fetchCoachingMessages = async (): Promise<CoachingMessageRow[]> => {
  const userId = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from('coaching_messages')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: true });
  if (error) {
    throw new Error(error.message);
  }
  return data ?? [];
};

export const sendCoachingMessage = async (body: string): Promise<void> => {
  const userId = await requireUserId();
  const trimmed = body.trim();
  if (!trimmed) {
    return;
  }
  const { error } = await getSupabaseClient().from('coaching_messages').insert({
    user_id: userId,
    sender_id: userId,
    sender_role: 'student',
    body: trimmed,
  });
  if (error) {
    throw new Error(error.message);
  }
};

export const unsendCoachingMessage = async (messageId: string): Promise<void> => {
  const supabase = getSupabaseClient();
  const { data, error } = await supabase.rpc('unsend_coaching_message', {
    p_message_id: messageId,
  });
  if (error) {
    throw new Error(error.message);
  }
  const attachmentPath =
    data &&
    typeof data === 'object' &&
    'attachment_path' in data &&
    typeof (data as { attachment_path?: unknown }).attachment_path === 'string'
      ? (data as { attachment_path: string }).attachment_path
      : null;
  if (attachmentPath) {
    await supabase.storage
      .from('coaching-messages')
      .remove([attachmentPath])
      .catch(() => undefined);
  }
};

export const createCoachingMessageSignedUrl = async (path: string): Promise<string> => {
  const { data, error } = await getSupabaseClient()
    .storage
    .from('coaching-messages')
    .createSignedUrl(path, 60 * 60);
  if (error || !data?.signedUrl) {
    throw new Error(error?.message ?? 'signed url failed');
  }
  return data.signedUrl;
};

export const uploadCoachingMessageAttachment = async (
  file: File,
  messageId: string,
  attachmentType: 'image' | 'audio',
): Promise<{ path: string; name: string }> => {
  const userId = await requireUserId();
  const safeName = file.name
    .replace(/\.{2,}/g, '_')
    .replace(/[^\w.-]+/g, '_')
    .replace(/^\.+/, '') || 'attachment';
  const path = `${userId}/${messageId}/${safeName}`;
  const supabase = getSupabaseClient();
  const { error } = await supabase
    .storage
    .from('coaching-messages')
    .upload(path, file, { upsert: false });
  if (error) {
    throw new Error(error.message);
  }
  const { error: insertError } = await supabase.from('coaching_messages').insert({
    user_id: userId,
    sender_id: userId,
    sender_role: 'student',
    body: '',
    attachment_type: attachmentType,
    attachment_path: path,
    attachment_name: file.name,
    id: messageId,
  });
  if (insertError) {
    await supabase.storage
      .from('coaching-messages')
      .remove([path])
      .catch(() => undefined);
    throw new Error(insertError.message);
  }
  return { path, name: file.name };
};