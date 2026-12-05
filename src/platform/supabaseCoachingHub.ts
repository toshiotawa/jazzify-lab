import { getSupabaseClient, fetchWithCache, clearSupabaseCache } from '@/platform/supabaseClient';
import { requireUserId } from '@/platform/authHelpers';
import { summarizeGoalSetTargetRanks } from '@/utils/coachingTaskLaunch';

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
  clear_source: 'play' | 'force' | null;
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
  target_ref_id: string | null;
  launch_config: Record<string, unknown>;
  clear_conditions: Record<string, unknown>;
  is_required: boolean;
  is_completed: boolean;
  completed_at: string | null;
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
  scheduled_date: string | null;
  day_number: number | null;
}

interface CoachingSlideCourse {
  id: string;
  slug: string;
  title: string;
  title_en: string;
  description: string;
  description_en: string;
  order_index: number;
}

export interface CoachingSlideSummary {
  id: string;
  course_id: string;
  order_index: number;
  title: string;
  title_en: string;
  is_cleared: boolean;
  is_directly_unlocked?: boolean;
  is_onboarding_default?: boolean;
  max_unlocked_order: number;
}

export interface CoachingSlideCourseWithSlides {
  course: CoachingSlideCourse;
  max_unlocked_order: number;
  slides: CoachingSlideSummary[];
}

export interface CoachingSlideQuizSubmitResult {
  all_correct: boolean;
  correct_count: number;
  total_count: number;
  cleared: boolean;
  results: Array<{
    question_id: string;
    correct: boolean;
    correct_option_id?: string | null;
  }>;
  embedded_tasks_satisfied: boolean;
  remaining_embedded_count: number;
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
  embedded_tasks_satisfied: boolean;
  remaining_embedded_count: number;
}

interface CoachingSlideCompleteResult {
  ok: boolean;
  cleared: boolean;
  reason?: string;
  remaining_embedded_count: number;
}

interface CoachingSlideEmbeddedTaskClearResult {
  ok: boolean;
  block_id: string;
  embedded_tasks_total_count: number;
  embedded_tasks_completed_count: number;
  embedded_tasks_effective_required_count: number;
  embedded_tasks_satisfied: boolean;
}

export interface CoachingSlideDetail {
  locked: boolean;
  id?: string;
  course_id?: string;
  order_index?: number;
  title?: string;
  title_en?: string;
  blocks?: unknown[];
  quiz_questions?: Array<{
    id: string;
    prompt: string;
    options: Array<{ id: string; label: string }>;
  }>;
  questionnaire_questions?: CoachingSlideQuestionnaireQuestion[];
  completed_embedded_task_ids?: string[];
  embedded_tasks_required_count?: number | null;
  embedded_tasks_total_count?: number;
  embedded_tasks_completed_count?: number;
  embedded_tasks_effective_required_count?: number;
  embedded_tasks_satisfied?: boolean;
  questionnaire_submission_count?: number;
  questionnaire_answered_in_context?: boolean;
  quiz_attempted_in_context?: boolean;
  latest_questionnaire_submitted_at?: string | null;
}

export type CoachingSlideCatalogAudience = 'admins_only' | 'subscribers';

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

export const fetchCoachingDayTaskContext = async (
  taskId: string,
): Promise<CoachingDayTaskContext | null> => {
  const userId = await requireUserId();
  const { data, error } = await getSupabaseClient()
    .from('coaching_day_tasks')
    .select('id, day_id, slide_id, is_completed, day:coaching_days(scheduled_date, day_number)')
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
  const joined = await supabase
    .from('coaching_day_tasks')
    .select('*, slide:coaching_slides(title, title_en)')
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
      const { slide: _ignoredSlide, ...rest } = row;
      return {
        ...rest,
        slide_title: slideTitle,
        slide_title_en: slideTitleEn,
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

export const recordCoachingDayTaskClear = async (
  taskId: string,
  rank: string,
  metadata: Record<string, unknown> = {},
): Promise<void> => {
  const { data, error } = await getSupabaseClient().rpc('record_coaching_day_task_clear', {
    p_task_id: taskId,
    p_rank: rank,
    p_metadata: metadata,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data === 'object' && data !== null && 'ok' in data && data.ok !== true) {
    throw new Error('clear failed');
  }
  clearSupabaseCache();
};

export const forceClearCoachingDay = async (
  targetUserId: string,
  dayId: string,
): Promise<void> => {
  const { data, error } = await getSupabaseClient().rpc('force_clear_coaching_day', {
    p_target_user_id: targetUserId,
    p_day_id: dayId,
  });
  if (error) {
    throw new Error(error.message);
  }
  if (typeof data === 'object' && data !== null && 'ok' in data && data.ok !== true) {
    throw new Error('not allowed');
  }
  clearSupabaseCache();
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

export const fetchCoachingSlideCatalogAudience = async (): Promise<CoachingSlideCatalogAudience> => {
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

export const fetchCoachingSlideCatalog = async (): Promise<CoachingSlideCourseWithSlides[]> => {
  const userId = await requireUserId();
  const supabase = getSupabaseClient();
  const [coursesResult, slidesResult, unlocksResult, progressResult, directUnlocksResult] =
    await Promise.all([
      supabase
        .from('coaching_slide_courses')
        .select('id, slug, title, title_en, description, description_en, order_index')
        .eq('is_published', true)
        .order('order_index', { ascending: true }),
      supabase
        .from('coaching_slides')
        .select('id, course_id, order_index, title, title_en')
        .eq('is_published', true)
        .order('order_index', { ascending: true }),
      supabase
        .from('coaching_user_slide_unlocks')
        .select('course_id, max_unlocked_order')
        .eq('user_id', userId),
      supabase
        .from('coaching_user_slide_progress')
        .select('slide_id, is_cleared')
        .eq('user_id', userId),
      supabase
        .from('coaching_user_slide_direct_unlocks')
        .select('slide_id')
        .eq('user_id', userId),
    ]);
  if (coursesResult.error) {
    throw new Error(coursesResult.error.message);
  }
  if (slidesResult.error) {
    throw new Error(slidesResult.error.message);
  }
  const unlockMap = new Map<string, number>();
  for (const row of unlocksResult.data ?? []) {
    unlockMap.set(row.course_id, row.max_unlocked_order);
  }
  const clearedSet = new Set(
    (progressResult.data ?? []).filter((row) => row.is_cleared).map((row) => row.slide_id),
  );
  const directUnlockSet = new Set<string>(
    (directUnlocksResult.data ?? []).map((row) => row.slide_id),
  );
  const courseSlugById = new Map(
    (coursesResult.data ?? []).map((course) => [course.id, course.slug]),
  );
  const slidesByCourse = new Map<string, CoachingSlideSummary[]>();
  for (const slide of slidesResult.data ?? []) {
    const maxOrder = unlockMap.get(slide.course_id) ?? 0;
    const isOnboardingDefault =
      courseSlugById.get(slide.course_id) === 'onboarding-questionnaire' && slide.order_index === 1;
    const list = slidesByCourse.get(slide.course_id) ?? [];
    list.push({
      ...slide,
      is_cleared: clearedSet.has(slide.id),
      is_directly_unlocked: directUnlockSet.has(slide.id),
      is_onboarding_default: isOnboardingDefault,
      max_unlocked_order: maxOrder,
    });
    slidesByCourse.set(slide.course_id, list);
  }
  return (coursesResult.data ?? []).map((course) => ({
    course,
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
    results,
    embedded_tasks_satisfied: payload.embedded_tasks_satisfied !== false,
    remaining_embedded_count:
      typeof payload.remaining_embedded_count === 'number' ? payload.remaining_embedded_count : 0,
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
    embedded_tasks_satisfied: payload.embedded_tasks_satisfied !== false,
    remaining_embedded_count:
      typeof payload.remaining_embedded_count === 'number' ? payload.remaining_embedded_count : 0,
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
    reason: typeof payload.reason === 'string' ? payload.reason : undefined,
    remaining_embedded_count:
      typeof payload.remaining_embedded_count === 'number' ? payload.remaining_embedded_count : 0,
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