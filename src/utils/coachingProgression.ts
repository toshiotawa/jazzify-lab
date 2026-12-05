import { countryToTimezone, detectBrowserTimezone } from '@/utils/trainingActivity';

export interface CoachingDayProgressInput {
  readonly id: string;
  readonly dayNumber: number;
  readonly scheduledDate: string;
  readonly isCompleted: boolean;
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
  readonly isDirectlyUnlocked?: boolean;
  readonly isOnboardingDefault?: boolean;
}

type CoachingDayAccessState = 'locked' | 'available' | 'completed';

export type CoachingSlideStatus = 'locked' | 'unlocked' | 'cleared';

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

/** 今日の課題を終えたとき、続きは明日まで閉じておく案内を出す。 */
export const coachingShowsRestUntilTomorrow = (
  scheduledDate: string,
  isCompleted: boolean,
  userTodayIso: string,
): boolean => scheduledDate === userTodayIso && isCompleted;

/**
 * 開いたときに出す日。日付が来ている日のうち、未完了のいちばん若い日。
 * それが無ければ今日の日。未来の日（例: 12/5）は今日として開かない。
 */
export const coachingDefaultFocusDayId = (
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): string | null => {
  const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const reached = sorted.filter((day) => day.scheduledDate <= userTodayIso);
  const firstIncomplete = reached.find((day) => !day.isCompleted);
  if (firstIncomplete) {
    return firstIncomplete.id;
  }
  const today = [...reached].reverse().find((day) => day.scheduledDate === userTodayIso);
  return today?.id ?? reached[reached.length - 1]?.id ?? null;
};

export const coachingSlideStatus = (
  slide: CoachingSlideProgressInput,
  slides: readonly CoachingSlideProgressInput[],
  maxUnlockedOrder: number,
  options?: { readonly isAdmin?: boolean },
): CoachingSlideStatus => {
  if (slide.isCleared) {
    return 'cleared';
  }
  if (options?.isAdmin === true || slide.isOnboardingDefault === true) {
    return 'unlocked';
  }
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