import { countryToTimezone, detectBrowserTimezone } from '@/utils/trainingActivity';
import type {
  CoachingCompletionStatus,
  CoachingTaskClearSource,
} from '@/platform/supabaseCoachingHub';

export interface CoachingDayProgressInput {
  readonly id: string;
  readonly dayNumber: number;
  readonly scheduledDate: string;
  readonly isCompleted: boolean;
  readonly completionStatus?: CoachingCompletionStatus | null;
  readonly clearSource?: string | null;
}

export interface CoachingDayNavigationEntry extends CoachingDayProgressInput {
  readonly cycleId: string;
  readonly cycleNumber: number;
}

interface CoachingAdjacentDayTarget {
  readonly id: string;
  readonly dayNumber: number;
  readonly scheduledDate: string;
  readonly locked: boolean;
}

interface CoachingAdjacentDaysResult {
  readonly prev: CoachingAdjacentDayTarget | null;
  readonly next: CoachingAdjacentDayTarget | null;
}

type CoachingNextPracticeAction =
  | { readonly kind: 'step'; readonly dayId: string; readonly dayNumber: number }
  | { readonly kind: 'review' };

export const resolveCoachingDayCompletionStatus = (day: {
  readonly isCompleted: boolean;
  readonly completionStatus?: CoachingCompletionStatus | null;
  readonly clearSource?: string | null;
}): CoachingCompletionStatus => {
  if (!day.isCompleted) {
    return 'incomplete';
  }
  if (day.completionStatus === 'partial' || day.completionStatus === 'full') {
    return day.completionStatus;
  }
  if (
    day.clearSource === 'force' ||
    day.clearSource === 'skip' ||
    day.clearSource === 'partial'
  ) {
    return 'partial';
  }
  return 'full';
};

export const resolveCoachingTaskCompletionStatus = (task: {
  readonly is_completed: boolean;
  readonly clear_source?: CoachingTaskClearSource;
}): CoachingCompletionStatus => {
  if (!task.is_completed) {
    return 'incomplete';
  }
  if (
    task.clear_source === 'skip' ||
    task.clear_source === 'partial' ||
    task.clear_source === 'force'
  ) {
    return 'partial';
  }
  return 'full';
};

/**
 * コーチング用のタイムゾーン解決。
 * 明示設定された profile.timezone を最優先し、未設定なら端末のローカルタイムゾーンを使う
 * （国別マッピングより正確で、米国等の複数タイムゾーンでも 0:00 が現地時刻と一致する）。
 */
export const resolveCoachingUserTimezone = (
  profile: { readonly timezone?: string | null; readonly country?: string | null } | null | undefined,
): string => {
  const explicit = profile?.timezone?.trim();
  if (explicit) {
    return explicit;
  }
  const detected = detectBrowserTimezone();
  if (detected) {
    return detected;
  }
  return countryToTimezone(profile?.country) ?? 'UTC';
};

export const coachingAdjacentDays = (
  entries: readonly CoachingDayNavigationEntry[],
  selectedDayId: string | null,
  userTodayIso: string,
): CoachingAdjacentDaysResult => {
  if (!selectedDayId || entries.length === 0) {
    return { prev: null, next: null };
  }
  const ordered = [...entries].sort((a, b) => {
    if (a.cycleNumber !== b.cycleNumber) {
      return a.cycleNumber - b.cycleNumber;
    }
    return a.dayNumber - b.dayNumber;
  });
  const index = ordered.findIndex((entry) => entry.id === selectedDayId);
  if (index < 0) {
    return { prev: null, next: null };
  }

  const byCycle = new Map<string, CoachingDayNavigationEntry[]>();
  for (const entry of ordered) {
    const list = byCycle.get(entry.cycleId) ?? [];
    list.push(entry);
    byCycle.set(entry.cycleId, list);
  }

  const toTarget = (entry: CoachingDayNavigationEntry | undefined): CoachingAdjacentDayTarget | null => {
    if (!entry) {
      return null;
    }
    const cycleDays = byCycle.get(entry.cycleId) ?? [];
    const access = coachingDayAccessState(entry, cycleDays, userTodayIso);
    return {
      id: entry.id,
      dayNumber: entry.dayNumber,
      scheduledDate: entry.scheduledDate,
      locked: access === 'locked',
    };
  };

  return {
    prev: toTarget(ordered[index - 1]),
    next: toTarget(ordered[index + 1]),
  };
};

interface CoachingSlideProgressInput {
  readonly slideId: string;
  readonly orderIndex: number;
  readonly isCleared: boolean;
  readonly completionStatus?: CoachingCompletionStatus;
  readonly isDirectlyUnlocked?: boolean;
  readonly isOnboardingDefault?: boolean;
}

type CoachingDayAccessState = 'locked' | 'available' | 'completed';

export type CoachingSlideStatus = 'locked' | 'unlocked' | 'partial' | 'cleared';

const parseDateOnly = (isoDate: string): Date => {
  const [y, m, d] = isoDate.split('-').map((part) => Number.parseInt(part, 10));
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

export const coachingDayAccessState = (
  day: CoachingDayProgressInput,
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): CoachingDayAccessState => {
  const today = parseDateOnly(userTodayIso);
  const scheduled = parseDateOnly(day.scheduledDate);
  if (scheduled > today) {
    return 'locked';
  }
  if (day.isCompleted) {
    return 'completed';
  }
  if (day.dayNumber <= 1) {
    return 'available';
  }
  const previous = days.find((entry) => entry.dayNumber === day.dayNumber - 1);
  if (previous?.isCompleted === true) {
    return 'available';
  }
  return 'locked';
};

/**
 * 開いたときに出すステップ。解放済みステップのうち、未完了のいちばん若いステップ。
 * それが無ければ解放済みの最終ステップ。未解放ステップは開かない。
 */
export const coachingDefaultFocusDayId = (
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): string | null => {
  const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const reached = sorted.filter((day) => day.scheduledDate <= userTodayIso);
  const firstAvailable = reached.find(
    (day) => coachingDayAccessState(day, sorted, userTodayIso) === 'available',
  );
  if (firstAvailable) {
    return firstAvailable.id;
  }
  const firstIncomplete = reached.find((day) => !day.isCompleted);
  if (firstIncomplete) {
    return firstIncomplete.id;
  }
  return reached[reached.length - 1]?.id ?? null;
};

/**
 * 選択中ブロックの解放済みステップがすべて完了しているか（復習セクション表示条件）。
 * 解放済みの未完了ステップが1つでもある場合は false（未完了ステップを優先）。
 */
export const coachingBlockAllReleasedStepsCompleted = (
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): boolean => {
  if (days.length === 0) {
    return false;
  }
  const reached = days.filter((day) => day.scheduledDate <= userTodayIso);
  if (reached.length === 0) {
    return false;
  }
  return reached.every((day) => day.isCompleted);
};

/**
 * 達成画面で「もう少し練習する」を選んだときの自動遷移先。
 * 優先順位: 1. 解放済みの未完了ステップ  2. 現在ブロックの復習課題
 */
export const coachingSelectNextPracticeAction = (
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): CoachingNextPracticeAction => {
  const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const nextAvailable = sorted.find(
    (day) => coachingDayAccessState(day, sorted, userTodayIso) === 'available',
  );
  if (nextAvailable) {
    return {
      kind: 'step',
      dayId: nextAvailable.id,
      dayNumber: nextAvailable.dayNumber,
    };
  }
  return { kind: 'review' };
};

export const coachingSlideStatus = (
  slide: CoachingSlideProgressInput,
  slides: readonly CoachingSlideProgressInput[],
  maxUnlockedOrder: number,
  options?: { readonly isAdmin?: boolean; readonly allowsDefaultUnlock?: boolean },
): CoachingSlideStatus => {
  if (slide.isCleared) {
    return slide.completionStatus === 'partial' ? 'partial' : 'cleared';
  }
  if (options?.isAdmin === true || slide.isOnboardingDefault === true) {
    return 'unlocked';
  }
  if (options?.allowsDefaultUnlock !== false && slide.orderIndex >= 1 && slide.orderIndex <= 5) return 'unlocked';
  const withinOrderLimit = maxUnlockedOrder > 0 && slide.orderIndex <= maxUnlockedOrder;
  if (!withinOrderLimit && slide.isDirectlyUnlocked !== true) {
    return 'locked';
  }
  if (slide.orderIndex > 1) {
    const priorSlides = slides.filter((entry) => entry.orderIndex < slide.orderIndex);
    if (priorSlides.length === 0 || priorSlides.some((entry) => !entry.isCleared)) {
      return 'locked';
    }
  }
  return 'unlocked';
};
