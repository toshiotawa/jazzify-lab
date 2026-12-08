import {
  coachingDayAccessState,
  resolveCoachingDayCompletionStatus,
  resolveCoachingTaskCompletionStatus,
  type CoachingDayProgressInput,
} from '@/utils/coachingProgression';
import type {
  CoachingCompletionStatus,
  CoachingDayTaskType,
  CoachingTaskClearSource,
} from '@/platform/supabaseCoachingHub';

type CoachingBlockDaySlotState = 'completed' | 'available' | 'locked' | 'unpublished';

export interface CoachingBlockDaySlot {
  readonly dayNumber: number;
  readonly scheduledDate: string;
  readonly dayId: string | null;
  readonly slotState: CoachingBlockDaySlotState;
  readonly completionStatus: CoachingCompletionStatus;
}

interface CoachingUnpublishedNote {
  readonly fromDayNumber: number;
  readonly isAwaitingPlan?: boolean;
}

interface CoachingTaskCompletionSummary {
  readonly completed: number;
  readonly fullCleared: number;
  readonly partialCleared: number;
  readonly total: number;
}

interface CoachingBlockStepProgressSummary {
  readonly completedSteps: number;
  readonly fullClearedSteps: number;
  readonly partialClearedSteps: number;
  readonly totalSteps: number;
}

const TOTAL_BLOCK_STEPS = 14;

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

const addDaysToIsoDate = (isoDate: string, days: number): string => {
  const base = parseDateOnly(isoDate);
  base.setDate(base.getDate() + days);
  return formatIsoDateOnly(base);
};

/** 内部スケジュール解放判定用：行が無いステップは直前の実在ステップの翌日から数える。 */
const coachingBlockDayDate = (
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
  for (let dayNumber = 1; dayNumber <= TOTAL_BLOCK_STEPS; dayNumber += 1) {
    const scheduledDate = coachingBlockDayDate(startDate, days, dayNumber);
    const row = byNumber.get(dayNumber);
    if (!row) {
      slots.push({
        dayNumber,
        scheduledDate,
        dayId: null,
        slotState: 'unpublished',
        completionStatus: 'incomplete',
      });
      continue;
    }
    const access = coachingDayAccessState(row, days, userTodayIso);
    const slotState: CoachingBlockDaySlotState =
      access === 'completed' ? 'completed' : access === 'available' ? 'available' : 'locked';
    const completionStatus: CoachingCompletionStatus =
      slotState === 'completed' ? resolveCoachingDayCompletionStatus(row) : 'incomplete';
    slots.push({
      dayNumber,
      scheduledDate: row.scheduledDate,
      dayId: row.id,
      slotState,
      completionStatus,
    });
  }
  return slots;
};

export const coachingBlockStepProgress = (
  days: readonly CoachingDayProgressInput[],
  userTodayIso: string,
): CoachingBlockStepProgressSummary => {
  let completedSteps = 0;
  let fullClearedSteps = 0;
  let partialClearedSteps = 0;

  for (const day of days) {
    if (coachingDayAccessState(day, days, userTodayIso) !== 'completed') {
      continue;
    }
    completedSteps += 1;
    if (resolveCoachingDayCompletionStatus(day) === 'partial') {
      partialClearedSteps += 1;
    } else {
      fullClearedSteps += 1;
    }
  }

  return {
    completedSteps,
    fullClearedSteps,
    partialClearedSteps,
    totalSteps: TOTAL_BLOCK_STEPS,
  };
};

export const coachingBlockStepProgressLabel = (
  progress: CoachingBlockStepProgressSummary,
  isEnglishCopy: boolean,
): string =>
  isEnglishCopy
    ? `${progress.completedSteps} / ${progress.totalSteps} steps`
    : `${progress.completedSteps} / ${progress.totalSteps} ステップ`;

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
    return true;
  });
  if (!firstFutureOrUnpublished) {
    return null;
  }
  const isAwaitingPlan =
    firstFutureOrUnpublished.slotState === 'unpublished' &&
    (userTodayIso ? firstFutureOrUnpublished.scheduledDate <= userTodayIso : false);
  return {
    fromDayNumber: firstFutureOrUnpublished.dayNumber,
    isAwaitingPlan,
  };
};

export const coachingUnpublishedNoteText = (
  note: CoachingUnpublishedNote,
  isEnglishCopy: boolean,
): string => {
  if (note.isAwaitingPlan) {
    if (isEnglishCopy) {
      return `STEP ${note.fromDayNumber} and later are being prepared`;
    }
    return `STEP ${note.fromDayNumber} 以降のプランは準備中です`;
  }
  if (isEnglishCopy) {
    return `STEP ${note.fromDayNumber} and later unlock sequentially`;
  }
  return `STEP ${note.fromDayNumber} 以降は順次解放されます`;
};

export const coachingStepLabel = (dayNumber: number): string => `STEP ${dayNumber}`;

export const coachingStepProgressLabel = (dayNumber: number): string =>
  `STEP ${dayNumber} / ${TOTAL_BLOCK_STEPS}`;

export const coachingPracticeSectionHeading = (
  dayNumber: number,
  isEnglishCopy: boolean,
): string =>
  isEnglishCopy ? `STEP ${dayNumber} practice` : `STEP ${dayNumber} の練習`;

export const coachingTaskCompletionSummary = (
  tasks: readonly {
    readonly is_completed: boolean;
    readonly clear_source?: CoachingTaskClearSource;
  }[],
): CoachingTaskCompletionSummary => {
  const total = tasks.length;
  let completed = 0;
  let fullCleared = 0;
  let partialCleared = 0;
  for (const task of tasks) {
    const status = resolveCoachingTaskCompletionStatus(task);
    if (status === 'full') {
      completed += 1;
      fullCleared += 1;
    } else if (status === 'partial') {
      completed += 1;
      partialCleared += 1;
    }
  }
  return { completed, fullCleared, partialCleared, total };
};

export const canSkipCoachingDayTask = (task: {
  readonly task_type: CoachingDayTaskType;
  readonly is_completed: boolean;
  readonly slide_course_slug?: string | null;
}): boolean => {
  if (task.is_completed) {
    return false;
  }
  if (task.task_type === 'text_report') {
    return false;
  }
  if (task.task_type === 'slide' && task.slide_course_slug === 'onboarding-questionnaire') {
    return false;
  }
  return true;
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

export const coachingPracticeNotePlaceholder = (isEnglishCopy: boolean): string =>
  isEnglishCopy
    ? 'Share how this practice felt and how the difficulty was (e.g., too easy or too hard).'
    : '今回の感想や課題の難易度を教えてください。簡単すぎる/難しすぎるなどあれば教えてください。';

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
  readonly dayNumber: number | null;
  readonly slideAlreadyCleared: boolean;
  readonly taskCompleted: boolean;
  readonly taskCompletionStatus?: CoachingCompletionStatus;
  readonly isEnglishCopy: boolean;
}): string => {
  const stepLabel = input.dayNumber !== null ? `STEP ${input.dayNumber}` : null;
  if (input.taskCompleted) {
    if (input.taskCompletionStatus === 'partial') {
      if (input.isEnglishCopy) {
        return stepLabel
          ? `${stepLabel} assignment is partially cleared (△). Clear skipped game challenges to achieve ○.`
          : 'This assignment is partially cleared (△). Clear skipped game challenges to achieve ○.';
      }
      return stepLabel
        ? `${stepLabel} の課題は一部クリア（△）です。スキップしたゲーム課題をクリアすると○になります。`
        : 'この課題は一部クリア（△）です。スキップしたゲーム課題をクリアすると○になります。';
    }
    if (input.isEnglishCopy) {
      return stepLabel
        ? `Your ${stepLabel} assignment is complete.`
        : 'This practice plan assignment is complete.';
    }
    return stepLabel ? `${stepLabel} の課題はクリア済みです。` : 'このステップの課題はクリア済みです。';
  }
  if (input.slideAlreadyCleared) {
    if (input.isEnglishCopy) {
      return stepLabel
        ? `Please complete this again for your ${stepLabel} assignment.`
        : 'Please complete this again for your practice plan assignment.';
    }
    return stepLabel
      ? `${stepLabel} の課題として、再度クリアしてください。`
      : '練習プランの課題として、再度クリアしてください。';
  }
  if (input.isEnglishCopy) {
    return stepLabel
      ? `Complete this for your ${stepLabel} assignment.`
      : 'Complete this for your practice plan assignment.';
  }
  return stepLabel
    ? `${stepLabel} の課題としてクリアしてください。`
    : '練習プランの課題としてクリアしてください。';
};

export const coachingCompletionCountLabel = (
  summary: CoachingTaskCompletionSummary,
  isEnglishCopy: boolean,
): string =>
  isEnglishCopy
    ? `${summary.completed} / ${summary.total} done`
    : `${summary.completed} / ${summary.total}件完了`;
