import { coachingDayAccessState, type CoachingDayProgressInput } from '@/utils/coachingProgression';
import type { CoachingDayTaskType } from '@/platform/supabaseCoachingHub';

export type CoachingBlockDaySlotState = 'completed' | 'available' | 'locked' | 'unpublished';

export interface CoachingBlockDaySlot {
  readonly dayNumber: number;
  readonly scheduledDate: string;
  readonly dayId: string | null;
  readonly slotState: CoachingBlockDaySlotState;
  readonly isToday: boolean;
}

export interface CoachingUnpublishedNote {
  readonly fromDayNumber: number;
  readonly nextReleaseDate: string;
  readonly isAwaitingPlan?: boolean;
}

export interface CoachingTaskCompletionSummary {
  readonly completed: number;
  readonly total: number;
}

const parseDateOnly = (isoDate: string): Date => {
  const [y, m, d] = isoDate.split('-').map((part) => Number.parseInt(part, 10));
  return new Date(y, (m ?? 1) - 1, d ?? 1);
};

const formatIsoDateOnly = (date: Date): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

export const addDaysToIsoDate = (isoDate: string, days: number): string => {
  const base = parseDateOnly(isoDate);
  base.setDate(base.getDate() + days);
  return formatIsoDateOnly(base);
};

export const formatCoachingBlockDateRange = (startDate: string, endDate: string): string => {
  const short = (iso: string): string => {
    const parts = iso.split('-');
    const month = Number.parseInt(parts[1] ?? '1', 10);
    const day = Number.parseInt(parts[2] ?? '1', 10);
    return `${month}/${day}`;
  };
  return `${short(startDate)} – ${short(endDate)}`;
};

export const formatCoachingDayHeadingDate = (
  scheduledDate: string,
  isEnglishCopy: boolean,
): string => {
  const date = parseDateOnly(scheduledDate);
  if (isEnglishCopy) {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      weekday: 'short',
    }).format(date);
  }
  const monthDay = new Intl.DateTimeFormat('ja-JP', { month: 'long', day: 'numeric' }).format(date);
  const weekday = new Intl.DateTimeFormat('ja-JP', { weekday: 'short' }).format(date);
  return `${monthDay}（${weekday}）`;
};

export const formatCoachingShortMd = (scheduledDate: string): string => {
  const parts = scheduledDate.split('-');
  const month = Number.parseInt(parts[1] ?? '1', 10);
  const day = Number.parseInt(parts[2] ?? '1', 10);
  return `${month}/${day}`;
};

/** 行が無い日は、直前の実在する日の翌日から続ける。開始日だけから数えない。 */
export const coachingBlockDayDate = (
  startDate: string,
  days: readonly CoachingDayProgressInput[],
  dayNumber: number,
): string => {
  const sorted = [...days].sort((a, b) => a.dayNumber - b.dayNumber);
  const exact = sorted.find((day) => day.dayNumber === dayNumber);
  if (exact) {
    return exact.scheduledDate;
  }
  let previous: CoachingDayProgressInput | null = null;
  for (const day of sorted) {
    if (day.dayNumber < dayNumber) {
      previous = day;
    }
  }
  if (previous) {
    return addDaysToIsoDate(previous.scheduledDate, dayNumber - previous.dayNumber);
  }
  const next = sorted.find((day) => day.dayNumber > dayNumber);
  if (next) {
    return addDaysToIsoDate(next.scheduledDate, dayNumber - next.dayNumber);
  }
  return addDaysToIsoDate(startDate, dayNumber - 1);
};

export const buildCoachingBlockDaySlots = (
  startDate: string,
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): CoachingBlockDaySlot[] => {
  const byNumber = new Map(days.map((day) => [day.dayNumber, day]));
  const slots: CoachingBlockDaySlot[] = [];
  for (let dayNumber = 1; dayNumber <= 14; dayNumber += 1) {
    const scheduledDate = coachingBlockDayDate(startDate, days, dayNumber);
    const row = byNumber.get(dayNumber);
    if (!row) {
      slots.push({
        dayNumber,
        scheduledDate,
        dayId: null,
        slotState: 'unpublished',
        isToday: scheduledDate === userTodayIso,
      });
      continue;
    }
    const access = coachingDayAccessState(row, days, userTodayIso);
    const slotState: CoachingBlockDaySlotState =
      access === 'completed' ? 'completed' : access === 'available' ? 'available' : 'locked';
    slots.push({
      dayNumber,
      scheduledDate: row.scheduledDate,
      dayId: row.id,
      slotState,
      isToday: row.scheduledDate === userTodayIso,
    });
  }
  return slots;
};

export const coachingUnpublishedNote = (
  slots: readonly CoachingBlockDaySlot[],
  userTodayIso?: string,
): CoachingUnpublishedNote | null => {
  const firstFutureOrUnpublished = slots.find((slot) => {
    if (slot.slotState === 'unpublished') {
      return true;
    }
    if (slot.slotState !== 'locked') {
      return false;
    }
    if (userTodayIso) {
      return slot.scheduledDate > userTodayIso;
    }
    return !slot.isToday;
  });
  if (!firstFutureOrUnpublished) {
    return null;
  }
  const isAwaitingPlan =
    firstFutureOrUnpublished.slotState === 'unpublished' &&
    (userTodayIso
      ? firstFutureOrUnpublished.scheduledDate <= userTodayIso
      : firstFutureOrUnpublished.isToday);
  return {
    fromDayNumber: firstFutureOrUnpublished.dayNumber,
    nextReleaseDate: firstFutureOrUnpublished.scheduledDate,
    isAwaitingPlan,
  };
};

export const coachingTodayDayId = (
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): string | null => {
  const todayRow = days.find((day) => day.scheduledDate === userTodayIso);
  return todayRow?.id ?? null;
};

export const coachingPracticeSectionHeading = (
  isCurrentLesson: boolean,
  isEnglishCopy: boolean,
): string => {
  if (isCurrentLesson) {
    return isEnglishCopy ? "Today's practice" : '今日の練習';
  }
  return isEnglishCopy ? "This day's practice" : 'この日の練習';
};

export const coachingTaskCompletionSummary = (
  tasks: readonly { readonly is_completed: boolean }[],
): CoachingTaskCompletionSummary => {
  const total = tasks.length;
  const completed = tasks.filter((task) => task.is_completed).length;
  return { completed, total };
};

export const coachingBlockNumberLabel = (cycleNumber: number, isEnglishCopy: boolean): string =>
  isEnglishCopy ? `Block ${cycleNumber}` : `第${cycleNumber}ブロック`;

export const coachingCycleStatusBadge = (
  status: 'active' | 'completed' | 'upcoming',
  isEnglishCopy: boolean,
): string | null => {
  if (status === 'active') {
    return isEnglishCopy ? 'In progress' : '進行中';
  }
  if (status === 'completed') {
    return isEnglishCopy ? 'Completed' : '完了';
  }
  return null;
};

export const coachingUnpublishedNoteText = (
  note: CoachingUnpublishedNote,
  isEnglishCopy: boolean,
): string => {
  if (note.isAwaitingPlan) {
    if (isEnglishCopy) {
      return `Day ${note.fromDayNumber} and later are being prepared`;
    }
    return `${note.fromDayNumber}日目以降のプランは準備中です`;
  }
  const md = formatCoachingShortMd(note.nextReleaseDate);
  if (isEnglishCopy) {
    return `Day ${note.fromDayNumber} and later unlock on ${md}`;
  }
  return `${note.fromDayNumber}日目以降は未公開（次回 ${md}）`;
};

export const coachingDayProgressLabel = (
  dayNumber: number,
  isEnglishCopy: boolean,
): string =>
  isEnglishCopy ? `Day ${dayNumber} of 14` : `${dayNumber}日目 / 全14日`;

export const coachingPracticeNotePlaceholder = (isEnglishCopy: boolean): string =>
  isEnglishCopy
    ? "Share how today's practice felt and how the difficulty was (e.g., too easy or too hard)."
    : '今日の感想や課題の難易度を教えてください。簡単すぎる/難しすぎるなどあれば教えてください。';

export const coachingTaskDisplayTitle = (
  task: {
    readonly task_type: CoachingDayTaskType;
    readonly title: string;
    readonly title_en: string;
    readonly slide_title?: string | null;
    readonly slide_title_en?: string | null;
  },
  isEnglishCopy: boolean,
): string => {
  if (task.task_type === 'slide') {
    const slideTitle = isEnglishCopy
      ? task.slide_title_en || task.slide_title
      : task.slide_title;
    if (slideTitle && slideTitle.trim().length > 0) {
      return slideTitle.trim();
    }
  }
  return isEnglishCopy ? task.title_en || task.title : task.title;
};

export const coachingSlideAssignmentNotice = (input: {
  readonly scheduledDate: string | null;
  readonly slideAlreadyCleared: boolean;
  readonly taskCompleted: boolean;
  readonly isEnglishCopy: boolean;
}): string => {
  const md = input.scheduledDate ? formatCoachingShortMd(input.scheduledDate) : null;
  if (input.taskCompleted) {
    if (input.isEnglishCopy) {
      return md
        ? `Your ${md} assignment is complete.`
        : 'This practice plan assignment is complete.';
    }
    return md ? `${md}分の課題はクリア済みです。` : 'この日の課題はクリア済みです。';
  }
  if (input.slideAlreadyCleared) {
    if (input.isEnglishCopy) {
      return md
        ? `Please complete this again for your ${md} assignment.`
        : 'Please complete this again for your practice plan assignment.';
    }
    return md
      ? `${md}分の課題として、再度クリアしてください。`
      : '練習プランの課題として、再度クリアしてください。';
  }
  if (input.isEnglishCopy) {
    return md
      ? `Complete this for your ${md} assignment.`
      : 'Complete this for your practice plan assignment.';
  }
  return md
    ? `${md}分の課題としてクリアしてください。`
    : '練習プランの課題としてクリアしてください。';
};

export const coachingCompletionCountLabel = (
  summary: CoachingTaskCompletionSummary,
  isEnglishCopy: boolean,
): string =>
  isEnglishCopy
    ? `${summary.completed} / ${summary.total} done`
    : `${summary.completed} / ${summary.total}件完了`;