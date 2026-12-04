export interface CoachingDayProgressInput {
  readonly id: string;
  readonly dayNumber: number;
  readonly scheduledDate: string;
  readonly isCompleted: boolean;
}

interface CoachingSlideProgressInput {
  readonly slideId: string;
  readonly orderIndex: number;
  readonly isCleared: boolean;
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
  if (day.isCompleted) {
    return 'completed';
  }
  const today = parseDateOnly(userTodayIso);
  const scheduled = parseDateOnly(day.scheduledDate);
  if (scheduled > today) {
    return 'locked';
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
  if (options?.isAdmin === true) {
    return 'unlocked';
  }
  if (maxUnlockedOrder <= 0 || slide.orderIndex > maxUnlockedOrder) {
    return 'locked';
  }
  if (slide.orderIndex > 1) {
    const previous = slides.find((entry) => entry.orderIndex === slide.orderIndex - 1);
    if (previous?.isCleared !== true) {
      return 'locked';
    }
  }
  return 'unlocked';
};