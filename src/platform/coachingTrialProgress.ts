import { getSupabaseClient } from '@/platform/supabaseClient';

type CoachingTrialEvent = 'intro_seen' | 'completed';

interface CoachingTrialProgress {
  introSeenAt: string | null;
  completedAt: string | null;
}

interface CoachingTrialProgressLoad {
  progress: CoachingTrialProgress;
  loaded: boolean;
}

interface PendingCoachingTrialEvents {
  introSeen: boolean;
  completed: boolean;
}

const EMPTY_PROGRESS: CoachingTrialProgress = {
  introSeenAt: null,
  completedAt: null,
};

const EMPTY_PENDING: PendingCoachingTrialEvents = {
  introSeen: false,
  completed: false,
};

const PENDING_STAMP = 'pending';

const pendingStorageKey = (userId: string): string => `coaching_trial_pending:${userId}`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const readTimestamp = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const parseProgressRow = (value: unknown): CoachingTrialProgress | null => {
  if (!isRecord(value)) {
    return null;
  }
  return {
    introSeenAt: readTimestamp(value.intro_seen_at),
    completedAt: readTimestamp(value.completed_at),
  };
};

const readPendingEvents = (userId: string): PendingCoachingTrialEvents => {
  if (typeof localStorage === 'undefined') {
    return EMPTY_PENDING;
  }
  const raw = localStorage.getItem(pendingStorageKey(userId));
  if (!raw) {
    return EMPTY_PENDING;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) {
      return EMPTY_PENDING;
    }
    return {
      introSeen: parsed.introSeen === true,
      completed: parsed.completed === true,
    };
  } catch {
    return EMPTY_PENDING;
  }
};

const writePendingEvents = (userId: string, pending: PendingCoachingTrialEvents): void => {
  if (typeof localStorage === 'undefined') {
    return;
  }
  if (!pending.introSeen && !pending.completed) {
    localStorage.removeItem(pendingStorageKey(userId));
    return;
  }
  localStorage.setItem(pendingStorageKey(userId), JSON.stringify(pending));
};

const rememberPendingCoachingTrialEvent = (
  userId: string,
  event: CoachingTrialEvent,
): void => {
  const pending = readPendingEvents(userId);
  writePendingEvents(userId, {
    introSeen: pending.introSeen || event === 'intro_seen' || event === 'completed',
    completed: pending.completed || event === 'completed',
  });
};

const clearPendingCoachingTrialEvent = (
  userId: string,
  event: CoachingTrialEvent,
): void => {
  const pending = readPendingEvents(userId);
  writePendingEvents(userId, {
    introSeen: event === 'intro_seen' ? false : pending.introSeen,
    completed: event === 'completed' ? false : pending.completed,
  });
};

const mergePendingCoachingTrialProgress = (
  progress: CoachingTrialProgress,
  pending: PendingCoachingTrialEvents,
): CoachingTrialProgress => ({
  introSeenAt: progress.introSeenAt ?? (pending.introSeen || pending.completed ? PENDING_STAMP : null),
  completedAt: progress.completedAt ?? (pending.completed ? PENDING_STAMP : null),
});

const fetchCoachingTrialProgress = async (
  userId: string,
): Promise<CoachingTrialProgress> => {
  const { data, error } = await getSupabaseClient()
    .from('coaching_trial_progress')
    .select('intro_seen_at, completed_at')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) {
    throw new Error(error.message);
  }
  return parseProgressRow(data) ?? EMPTY_PROGRESS;
};

const recordCoachingTrialEvent = async (
  event: CoachingTrialEvent,
): Promise<CoachingTrialProgress> => {
  const { data, error } = await getSupabaseClient().rpc('record_coaching_trial_event', {
    p_event: event,
  });
  if (error) {
    throw new Error(error.message);
  }
  return parseProgressRow(data) ?? EMPTY_PROGRESS;
};

export const persistCoachingTrialEvent = async (
  userId: string,
  event: CoachingTrialEvent,
): Promise<CoachingTrialProgress> => {
  try {
    const progress = await recordCoachingTrialEvent(event);
    clearPendingCoachingTrialEvent(userId, event);
    if (event === 'completed') {
      clearPendingCoachingTrialEvent(userId, 'intro_seen');
    }
    return progress;
  } catch (error) {
    rememberPendingCoachingTrialEvent(userId, event);
    throw error;
  }
};

export const loadCoachingTrialProgress = async (
  userId: string,
): Promise<CoachingTrialProgressLoad> => {
  let loaded = false;
  let progress = EMPTY_PROGRESS;
  try {
    progress = await fetchCoachingTrialProgress(userId);
    loaded = true;
  } catch {
    progress = EMPTY_PROGRESS;
  }

  const pending = readPendingEvents(userId);
  if (pending.completed && progress.completedAt == null) {
    try {
      progress = await persistCoachingTrialEvent(userId, 'completed');
      loaded = true;
    } catch {
      /* keep the local pending stamp */
    }
  } else if (pending.introSeen && progress.introSeenAt == null) {
    try {
      progress = await persistCoachingTrialEvent(userId, 'intro_seen');
      loaded = true;
    } catch {
      /* keep the local pending stamp */
    }
  }

  return {
    progress: mergePendingCoachingTrialProgress(progress, readPendingEvents(userId)),
    loaded,
  };
};

export const recordCoachingTrialEventFireAndForget = (
  userId: string,
  event: CoachingTrialEvent,
): void => {
  void persistCoachingTrialEvent(userId, event).catch(() => {
    /* trial progress must not block the experience */
  });
};
