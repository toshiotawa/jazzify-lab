import {
  advanceCoachingReviewItem,
  recordCoachingDayTaskClear,
  recordCoachingSlideEmbeddedTaskClear,
  recordCoachingTaskAttempt,
  type CoachingCompletionStatus,
  type CoachingTaskAttemptOutcome,
  type RecordCoachingTaskAttemptParams,
} from '@/platform/supabaseCoachingHub';
import { log } from '@/utils/logger';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import {
  coachingReturnHash,
  isCoachingTaskReturn,
  resolveCoachingReviewReturn,
  resolveCoachingSlideEmbeddedReturn,
  type CoachingReviewReturnContext,
  type CoachingSlideEmbeddedReturnContext,
} from '@/utils/coachingTaskLaunch';

const PENDING_CELEBRATION_STORAGE_KEY = 'jazzify_coaching_pending_celebration';

interface PendingCoachingStepCelebration {
  readonly dayId: string;
  readonly completionStatus: CoachingCompletionStatus;
}

const savePendingCoachingStepCelebration = (
  payload: PendingCoachingStepCelebration,
): void => {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.sessionStorage.setItem(PENDING_CELEBRATION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage errors in restricted contexts
  }
};

export const consumePendingCoachingStepCelebration = (): PendingCoachingStepCelebration | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(PENDING_CELEBRATION_STORAGE_KEY);
    if (!raw) {
      return null;
    }
    window.sessionStorage.removeItem(PENDING_CELEBRATION_STORAGE_KEY);
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'dayId' in parsed &&
      typeof parsed.dayId === 'string' &&
      'completionStatus' in parsed &&
      (parsed.completionStatus === 'full' || parsed.completionStatus === 'partial')
    ) {
      return {
        dayId: parsed.dayId,
        completionStatus: parsed.completionStatus,
      };
    }
    return null;
  } catch {
    return null;
  }
};

export const resolveCoachingTaskIdFromLocation = (): string | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  return isCoachingTaskReturn(window.location.search, window.location.hash);
};

const resolveCoachingSlideEmbeddedFromLocation =
  (): CoachingSlideEmbeddedReturnContext | null => {
    if (typeof window === 'undefined') {
      return null;
    }
    return resolveCoachingSlideEmbeddedReturn(window.location.search, window.location.hash);
  };

const resolveCoachingReviewFromLocation = (): CoachingReviewReturnContext | null => {
  if (typeof window === 'undefined') {
    return null;
  }
  return resolveCoachingReviewReturn(window.location.search, window.location.hash);
};

export const isCoachingGameplayContext = (): boolean =>
  resolveCoachingReviewFromLocation() !== null ||
  resolveCoachingSlideEmbeddedFromLocation() !== null ||
  resolveCoachingTaskIdFromLocation() !== null;

/**
 * プレイ終了時点の URL（search / hash）のスナップショット。
 * 結果画面を閉じて hash が変わった後でも、プレイしたコーチング課題へ確実に記録するために使う。
 */
export interface CoachingGameplayLocationSnapshot {
  readonly search: string;
  readonly hash: string;
}

export const captureCoachingGameplayLocation = (): CoachingGameplayLocationSnapshot => {
  if (typeof window === 'undefined') {
    return { search: '', hash: '' };
  }
  return { search: window.location.search, hash: window.location.hash };
};

export const isCoachingGameplayContextAt = (
  location: CoachingGameplayLocationSnapshot,
): boolean =>
  resolveCoachingReviewReturn(location.search, location.hash) !== null ||
  resolveCoachingSlideEmbeddedReturn(location.search, location.hash) !== null ||
  isCoachingTaskReturn(location.search, location.hash) !== null;

/** 1 プレイにつき 1 つ発行する冪等キー（復習進行 RPC の p_play_id）。 */
export const createCoachingPlayId = (): string => {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

export interface CoachingTaskClearOptions {
  /** 同一プレイの再送・同時送信を DB 側で 1 回に畳むための ID。未指定なら呼び出しごとに発行する。 */
  readonly playId?: string;
}

export const reportCoachingTaskClearIfNeeded = async (
  rank: string,
  options: CoachingTaskClearOptions = {},
): Promise<boolean> => reportCoachingTaskClearForLocation(captureCoachingGameplayLocation(), rank, options);

export const reportCoachingTaskClearForLocation = async (
  location: CoachingGameplayLocationSnapshot,
  rank: string,
  options: CoachingTaskClearOptions = {},
): Promise<boolean> => {
  const review = resolveCoachingReviewReturn(location.search, location.hash);
  if (review) {
    const result = await advanceCoachingReviewItem(
      review.cycleId,
      review.itemKey,
      'clear',
      rank,
      options.playId ?? createCoachingPlayId(),
    );
    return result.ok;
  }
  const embedded = resolveCoachingSlideEmbeddedReturn(location.search, location.hash);
  if (embedded) {
    await recordCoachingSlideEmbeddedTaskClear(
      embedded.slideId,
      embedded.blockId,
      embedded.coachingTaskId,
      rank,
    );
    return true;
  }
  const taskId = isCoachingTaskReturn(location.search, location.hash);
  if (!taskId) {
    return false;
  }
  const result = await recordCoachingDayTaskClear(taskId, rank);
  if (
    result.day_just_completed &&
    result.day_id &&
    (result.day_completion_status === 'full' || result.day_completion_status === 'partial')
  ) {
    savePendingCoachingStepCelebration({
      dayId: result.day_id,
      completionStatus: result.day_completion_status,
    });
  }
  return true;
};

export interface CoachingTaskAttemptInput {
  readonly outcome: CoachingTaskAttemptOutcome;
  readonly taskType: string;
  readonly achievedRank?: string | null;
  readonly score?: number | null;
  readonly metrics?: Record<string, unknown>;
}

export interface EarTrainingStageFailurePayload {
  readonly outcome: 'game_over' | 'condition_failed';
  readonly achievedRank?: string | null;
  readonly score?: number | null;
  readonly metrics?: Record<string, unknown>;
}

export const resolveCoachingTaskAttemptParams = (
  search: string,
  hash: string,
  input: CoachingTaskAttemptInput,
): RecordCoachingTaskAttemptParams | null => {
  const normalizedScore =
    typeof input.score === 'number' && Number.isFinite(input.score)
      ? Math.round(input.score)
      : null;
  const base = {
    taskType: input.taskType,
    outcome: input.outcome,
    achievedRank: input.achievedRank ?? null,
    score: normalizedScore,
    metrics: input.metrics ?? {},
  };

  const review = resolveCoachingReviewReturn(search, hash);
  if (review) {
    return {
      ...base,
      scope: 'review_item',
      cycleId: review.cycleId,
      reviewItemKey: review.itemKey,
    };
  }

  const embedded = resolveCoachingSlideEmbeddedReturn(search, hash);
  if (embedded) {
    return {
      ...base,
      scope: 'slide_embedded',
      slideId: embedded.slideId,
      blockId: embedded.blockId,
      coachingTaskId: embedded.coachingTaskId ?? null,
    };
  }

  const taskId = isCoachingTaskReturn(search, hash);
  if (taskId) {
    return {
      ...base,
      scope: 'day_task',
      coachingTaskId: taskId,
    };
  }

  return null;
};

export const reportCoachingTaskAttemptIfNeeded = async (
  input: CoachingTaskAttemptInput,
): Promise<boolean> => {
  if (typeof window === 'undefined') {
    return false;
  }
  return reportCoachingTaskAttemptForLocation(captureCoachingGameplayLocation(), input);
};

export const reportCoachingTaskAttemptForLocation = async (
  location: CoachingGameplayLocationSnapshot,
  input: CoachingTaskAttemptInput,
): Promise<boolean> => {
  const params = resolveCoachingTaskAttemptParams(
    location.search,
    location.hash,
    input,
  );
  if (!params) {
    return false;
  }
  try {
    await recordCoachingTaskAttempt(params);
    return true;
  } catch (error) {
    log.warn('Failed to record coaching task attempt', {
      scope: params.scope,
      taskType: params.taskType,
      outcome: params.outcome,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
};

const navigateAfterCoachingTaskClear = (): void => {
  const embedded = resolveCoachingSlideEmbeddedFromLocation();
  const review = resolveCoachingReviewFromLocation();
  window.location.hash = coachingReturnHash(embedded, review);
};

const shouldReturnToCoachingHub = (): boolean => {
  if (typeof window === 'undefined') {
    return false;
  }
  const params = getAppRouteSearchParams(window.location);
  const returnTo = params.get('returnTo');
  return (
    returnTo === 'coaching' ||
    returnTo === 'coaching-slide' ||
    returnTo === 'coaching-review' ||
    isCoachingGameplayContext()
  );
};

export const exitGameplayToCoachingOr = (fallback: () => void): void => {
  if (shouldReturnToCoachingHub()) {
    navigateAfterCoachingTaskClear();
    return;
  }
  fallback();
};
