import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaListOl,
  FaLock,
  FaPlay,
  FaRedoAlt,
  FaTimes,
} from 'react-icons/fa';
import type {
  CoachingBlockReviewState,
  CoachingCycle,
  CoachingDay,
  CoachingDayTask,
  CoachingReviewItem,
} from '@/platform/supabaseCoachingHub';
import {
  canSkipCoachingDayTask,
  coachingBlockNumberLabel,
  coachingBlockStepProgress,
  coachingBlockStepProgressLabel,
  coachingCompletionCountLabel,
  coachingPracticeNotePlaceholder,
  coachingPracticeSectionHeading,
  coachingStepLabel,
  coachingStepProgressLabel,
  coachingTaskCompletionSummary,
} from '@/utils/coachingPlanLayout';
import {
  resolveLocalizedRecordField,
  type AppLocale,
} from '@/i18n/locales';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import {
  coachingAdjacentDays,
  coachingDayAccessState,
  resolveCoachingDayCompletionStatus,
  resolveCoachingTaskCompletionStatus,
  type CoachingDayNavigationEntry,
  type CoachingDayProgressInput,
} from '@/utils/coachingProgression';
import {
  coachingTargetRankBadgeText,
  coachingTaskTypeLabel,
  resolveCoachingTaskTargetRank,
} from '@/utils/coachingTaskLaunch';
import { LinkedText } from '@/components/ui/LinkedText';
import CoachingBlockSchedule from '@/components/coaching/CoachingBlockSchedule';
import { cn } from '@/utils/cn';

const resolveLocalizedObjectField = (
  record: object,
  field: string,
  locale: AppLocale,
): string => {
  const rawBase: unknown = Reflect.get(record, field);
  const rawEn: unknown = Reflect.get(record, `${field}_en`);
  const i18n = parseLocalizedI18nMap(Reflect.get(record, 'i18n'));
  return resolveLocalizedRecordField(
    {
      [field]: typeof rawBase === 'string' ? rawBase : '',
      ...(typeof rawEn === 'string' ? { [`${field}_en`]: rawEn } : {}),
      i18n,
    },
    field,
    locale,
  );
};

const resolveTaskDisplayTitle = (
  task: CoachingDayTask,
  locale: AppLocale,
): string => {
  if (task.task_type === 'slide') {
    const slideTitle = resolveLocalizedRecordField(
      {
        title: task.slide_title ?? '',
        ...(typeof task.slide_title_en === 'string' ? { title_en: task.slide_title_en } : {}),
        i18n: task.slide_i18n ?? null,
      },
      'title',
      locale,
    );
    if (slideTitle.trim().length > 0) {
      return slideTitle.trim();
    }
  }
  return resolveLocalizedObjectField(task, 'title', locale);
};

interface CoachingPlanPanelProps {
  readonly cycles: readonly CoachingCycle[];
  readonly allDays: readonly CoachingDay[];
  readonly selectedDayId: string | null;
  readonly currentLessonDayId: string | null;
  readonly tasks: readonly CoachingDayTask[];
  readonly userTodayIso: string;
  readonly isEnglishCopy: boolean;
  readonly loading: boolean;
  readonly skipBusyTaskId: string | null;
  readonly reportDrafts: Readonly<Record<string, string>>;
  readonly reportBusyId: string | null;
  readonly reportError: string | null;
  readonly reportDiscordNotice?: string | null;
  readonly diaryChannelName?: string | null;
  readonly appOnlyReports?: Readonly<Record<string, boolean>>;
  readonly sharePracticeTasks?: Readonly<Record<string, boolean>>;
  readonly onSharePracticeTasksChange?: (taskId: string, share: boolean) => void;
  readonly onShareToDiscordChange?: (taskId: string, share: boolean) => void;
  readonly showReviewSection: boolean;
  readonly reviewState: CoachingBlockReviewState | null;
  readonly reviewLoading: boolean;
  readonly reviewBusy: boolean;
  readonly reviewError: string | null;
  readonly reviewFocusNonce: number;
  readonly onSelectDay: (dayId: string) => void;
  readonly onReturnToCurrentStep: () => void;
  readonly onLaunchTask: (task: CoachingDayTask) => void;
  readonly onSkipTask: (task: CoachingDayTask) => void;
  readonly onReportDraftChange: (taskId: string, value: string) => void;
  readonly onSubmitTextReport: (task: CoachingDayTask, shareToDiscord: boolean, includePracticeTasks: boolean) => void;
  readonly onLaunchReviewItem: (item: CoachingReviewItem) => void;
  readonly onSkipReviewItem: (item: CoachingReviewItem) => void;
}

const CoachingPlanPanel: React.FC<CoachingPlanPanelProps> = ({
  cycles,
  allDays,
  selectedDayId,
  currentLessonDayId,
  tasks,
  userTodayIso,
  isEnglishCopy,
  loading,
  skipBusyTaskId,
  reportDrafts,
  reportBusyId,
  reportError,
  reportDiscordNotice,
  diaryChannelName,
  appOnlyReports,
  sharePracticeTasks,
  onShareToDiscordChange,
  onSharePracticeTasksChange,
  showReviewSection,
  reviewState,
  reviewLoading,
  reviewBusy,
  reviewError,
  reviewFocusNonce,
  onSelectDay,
  onReturnToCurrentStep,
  onLaunchTask,
  onSkipTask,
  onReportDraftChange,
  onSubmitTextReport,
  onLaunchReviewItem,
  onSkipReviewItem,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale: AppLocale = isEnglishCopy
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const reviewSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (reviewFocusNonce > 0 && showReviewSection && reviewSectionRef.current) {
      reviewSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [reviewFocusNonce, showReviewSection]);

  const selectedDay = useMemo(
    () => allDays.find((day) => day.id === selectedDayId) ?? null,
    [allDays, selectedDayId],
  );

  const selectedCycle = useMemo(() => {
    if (!selectedDay) {
      return null;
    }
    return cycles.find((cycle) => cycle.id === selectedDay.cycle_id) ?? null;
  }, [cycles, selectedDay]);

  const selectedCycleProgress = useMemo((): CoachingDayProgressInput[] => {
    if (!selectedCycle) {
      return [];
    }
    return allDays
      .filter((day) => day.cycle_id === selectedCycle.id)
      .map((day) => ({
        id: day.id,
        dayNumber: day.day_number,
        scheduledDate: day.scheduled_date,
        isCompleted: day.is_completed,
        completionStatus: day.completion_status,
        clearSource: day.clear_source,
      }));
  }, [allDays, selectedCycle]);

  const selectedCycleStepProgress = useMemo(
    () => coachingBlockStepProgress(selectedCycleProgress, userTodayIso),
    [selectedCycleProgress, userTodayIso],
  );

  const selectedDayLocked = useMemo((): boolean => {
    if (!selectedDay || selectedCycleProgress.length === 0) {
      return true;
    }
    return (
      coachingDayAccessState(
        {
          id: selectedDay.id,
          dayNumber: selectedDay.day_number,
          scheduledDate: selectedDay.scheduled_date,
          isCompleted: selectedDay.is_completed,
          completionStatus: selectedDay.completion_status,
          clearSource: selectedDay.clear_source,
        },
        selectedCycleProgress,
        userTodayIso,
      ) === 'locked'
    );
  }, [selectedDay, selectedCycleProgress, userTodayIso]);

  const adjacentDays = useMemo(() => {
    const cycleNumberById = new Map(cycles.map((cycle) => [cycle.id, cycle.cycle_number]));
    const entries: CoachingDayNavigationEntry[] = allDays.map((day) => ({
      id: day.id,
      cycleId: day.cycle_id,
      cycleNumber: cycleNumberById.get(day.cycle_id) ?? 0,
      dayNumber: day.day_number,
      scheduledDate: day.scheduled_date,
      isCompleted: day.is_completed,
      completionStatus: day.completion_status,
      clearSource: day.clear_source,
    }));
    return coachingAdjacentDays(entries, selectedDayId, userTodayIso);
  }, [allDays, cycles, selectedDayId, userTodayIso]);

  const completion = useMemo(() => coachingTaskCompletionSummary(tasks), [tasks]);

  const hasIncompleteCurrentLesson = useMemo(() => {
    if (!currentLessonDayId) {
      return false;
    }
    const focus = allDays.find((day) => day.id === currentLessonDayId);
    return focus !== undefined && !focus.is_completed;
  }, [allDays, currentLessonDayId]);

  const isViewingCurrentLesson =
    selectedDay !== null && selectedDay.id === currentLessonDayId;

  const handleSelectDay = (dayId: string): void => {
    onSelectDay(dayId);
    setScheduleOpen(false);
  };

  const goalText = selectedCycle
    ? resolveLocalizedObjectField(selectedCycle, 'goal_summary', audienceLocale)
    : '';

  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => a.order_index - b.order_index),
    [tasks],
  );

  const renderReviewSection = (): React.ReactNode => {
    if (!showReviewSection) {
      return null;
    }
    const item = reviewState?.current_item ?? null;
    const itemTitle = item
      ? resolveLocalizedObjectField(item, 'title', audienceLocale)
      : '';
    const itemTypeLabel = item ? coachingTaskTypeLabel(item.task_type, isEnglishCopy) : '';
    const targetRankBadge = item
      ? coachingTargetRankBadgeText(
          resolveCoachingTaskTargetRank({
            taskType: item.task_type,
            clearConditions: item.clear_conditions,
            launchConfig: item.launch_config,
            earTrainingMode: item.ear_training_mode,
            resolvedTargetRank: item.resolved_target_rank,
          }),
          isEnglishCopy,
        )
      : null;

    return (
      <div
        ref={reviewSectionRef}
        className="rounded-xl border border-violet-500/50 bg-violet-950/25 p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FaRedoAlt className="text-violet-300 text-sm" aria-hidden />
            <h3 className="text-base font-bold text-white">
              {isEnglishCopy ? 'Review' : '復習'}
            </h3>
          </div>
        </div>

        {reviewError ? <p className="text-xs text-rose-300">{reviewError}</p> : null}

        {reviewLoading ? (
          <p className="text-sm text-gray-300">
            {isEnglishCopy ? 'Preparing review challenge…' : '復習課題を準備中…'}
          </p>
        ) : !item ? (
          <p className="text-sm text-gray-300">
            {isEnglishCopy
              ? 'No reviewable game challenges yet. Wait for the next step to unlock.'
              : '現在復習できるゲーム課題はありません。次のステップの解放をお待ちください。'}
          </p>
        ) : (
          <div className="rounded-lg border border-slate-700/80 bg-slate-900/65 p-3.5 space-y-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm sm:text-base font-bold text-white">{itemTitle}</p>
                <span className="text-[11px] text-gray-400">{itemTypeLabel}</span>
                {targetRankBadge ? (
                  <span className="inline-flex items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                    {targetRankBadge}
                  </span>
                ) : null}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => onLaunchReviewItem(item)}
                className="btn btn-sm bg-violet-600 hover:bg-violet-500 border-0 text-white font-bold gap-1.5"
              >
                <FaPlay className="text-[10px]" aria-hidden />
                {isEnglishCopy ? 'Play' : 'プレイ'}
              </button>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => onSkipReviewItem(item)}
                className="btn btn-sm btn-outline border-slate-600 text-gray-300 hover:bg-slate-800"
              >
                {reviewBusy
                  ? '…'
                  : isEnglishCopy
                    ? 'Skip this task'
                    : 'この課題をスキップ'}
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderDayContent = (): React.ReactNode => {
    if (loading) {
      return <p className="text-gray-400">{isEnglishCopy ? 'Loading…' : '読み込み中…'}</p>;
    }
    if (!selectedDay || !selectedCycle) {
      return (
        <p className="text-gray-400">
          {isEnglishCopy ? 'Your coaching plan will appear here.' : 'コーチングプランはここに表示されます。'}
        </p>
      );
    }

    const dayTitle = resolveLocalizedObjectField(selectedDay, 'title', audienceLocale);
    const coachMessage = resolveLocalizedObjectField(selectedDay, 'coach_message', audienceLocale);
    const stepCompletionStatus = resolveCoachingDayCompletionStatus({
      isCompleted: selectedDay.is_completed,
      completionStatus: selectedDay.completion_status,
      clearSource: selectedDay.clear_source,
    });

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <p className="text-xs font-semibold text-gray-400">
                {coachingStepProgressLabel(selectedDay.day_number)}
              </p>
              {stepCompletionStatus === 'full' ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/45 bg-emerald-950/50 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                  <span aria-hidden>○</span>
                  {isEnglishCopy ? 'Cleared' : '完全クリア'}
                </span>
              ) : stepCompletionStatus === 'partial' ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/45 bg-amber-950/50 px-2 py-0.5 text-[11px] font-bold text-amber-200">
                  <span aria-hidden>△</span>
                  {isEnglishCopy ? 'Partial' : '一部クリア'}
                </span>
              ) : null}
            </div>
            <h3 className="text-base font-bold mt-1">
              {coachingPracticeSectionHeading(selectedDay.day_number, isEnglishCopy)}
            </h3>
          </div>
          <div className="flex flex-col items-end gap-2">
            {!isViewingCurrentLesson && hasIncompleteCurrentLesson ? (
              <button
                type="button"
                className="text-xs font-semibold text-violet-300 hover:text-violet-200 flex items-center gap-1"
                onClick={onReturnToCurrentStep}
              >
                <span aria-hidden>←</span>
                {isEnglishCopy ? 'Back to current step' : '現在のステップに戻る'}
              </button>
            ) : null}
            <span className="text-xs font-semibold text-emerald-300">
              {coachingCompletionCountLabel(completion, isEnglishCopy)}
            </span>
          </div>
        </div>

        {dayTitle ? (
          <p className="text-sm text-gray-300">
            <span className="text-gray-500 font-medium">
              {isEnglishCopy ? 'Theme: ' : '練習テーマ：'}
            </span>
            {dayTitle}
          </p>
        ) : null}

        {coachMessage ? (
          <p className="text-sm text-gray-300 whitespace-pre-line">
            <LinkedText text={coachMessage} />
          </p>
        ) : null}

        {reportError ? <p className="text-xs text-rose-300">{reportError}</p> : null}
        {reportDiscordNotice ? <p role="status" className="text-xs text-slate-300">{reportDiscordNotice}</p> : null}

        <ul className="space-y-2.5">
          {sortedTasks.map((task) => {
            const isTextReport = task.task_type === 'text_report';
            const taskTitle = resolveTaskDisplayTitle(task, audienceLocale);
            const taskDescription = resolveLocalizedObjectField(task, 'description', audienceLocale);

            if (isTextReport) {
              return (
                <li key={task.id}>
                  <TextReportRow
                    task={task}
                    practiceTaskNames={sortedTasks
                      .filter((item) => item.task_type !== 'text_report')
                      .map((item) => resolveTaskDisplayTitle(item, audienceLocale).trim())
                      .filter(Boolean)}
                    isEnglishCopy={isEnglishCopy}
                    disabled={selectedDayLocked}
                    reportDraft={reportDrafts[task.id] ?? ''}
                    reportBusy={reportBusyId === task.id}
                    onDraftChange={(value) => onReportDraftChange(task.id, value)}
                    diaryChannelName={diaryChannelName}
                    shareToDiscord={appOnlyReports?.[task.id] !== true}
                    onShareToDiscordChange={(value) => onShareToDiscordChange?.(task.id, value)}
                    sharePracticeTasks={sharePracticeTasks?.[task.id] === true}
                    onSharePracticeTasksChange={(value) => onSharePracticeTasksChange?.(task.id, value)}
                    onSubmit={(share, includeTasks) => onSubmitTextReport(task, share, includeTasks)}
                  />
                </li>
              );
            }

            const taskStatus = resolveCoachingTaskCompletionStatus(task);
            const typeLabel = coachingTaskTypeLabel(task.task_type, isEnglishCopy);
            const targetRankBadge = coachingTargetRankBadgeText(
              resolveCoachingTaskTargetRank({
                taskType: task.task_type,
                clearConditions: task.clear_conditions,
                launchConfig: task.launch_config,
                earTrainingMode: task.ear_training_mode,
                goalSetRankSummary: task.goal_set_target_rank_summary,
              }),
              isEnglishCopy,
            );
            const actionLabel =
              taskStatus === 'full'
                ? isEnglishCopy
                  ? 'Review'
                  : '復習'
                : taskStatus === 'partial'
                  ? isEnglishCopy
                    ? 'Retry'
                    : '再挑戦'
                  : task.task_type === 'slide'
                    ? isEnglishCopy
                      ? 'Open'
                      : '開く'
                    : isEnglishCopy
                      ? 'Start'
                      : '始める';
            const showSkipButton = !selectedDayLocked && canSkipCoachingDayTask(task);
            const isSkippingThis = skipBusyTaskId === task.id;

            return (
              <li key={task.id} className="space-y-1.5">
                <button
                  type="button"
                  disabled={selectedDayLocked}
                  onClick={() => onLaunchTask(task)}
                  className={cn(
                    'w-full text-left flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                    taskStatus === 'full'
                      ? 'border-emerald-700/60 bg-slate-900/40 hover:border-emerald-500/60 opacity-90'
                      : taskStatus === 'partial'
                        ? 'border-amber-500/50 bg-amber-950/15 hover:border-amber-400/80'
                        : 'border-slate-600/90 bg-slate-900/60 hover:border-violet-400/70 hover:bg-slate-900',
                    selectedDayLocked && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  {taskStatus === 'full' ? (
                    <span
                      className="w-5 text-center font-extrabold text-emerald-400 shrink-0 text-sm"
                      aria-label={isEnglishCopy ? 'Cleared' : '完全クリア'}
                    >
                      ○
                    </span>
                  ) : taskStatus === 'partial' ? (
                    <span
                      className="w-5 text-center font-extrabold text-amber-300 shrink-0 text-sm"
                      aria-label={isEnglishCopy ? 'Partial' : '一部クリア'}
                    >
                      △
                    </span>
                  ) : (
                    <span
                      className="w-3.5 h-3.5 mx-0.5 rounded-full border border-violet-400/80 shrink-0"
                      aria-hidden
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-gray-100">{taskTitle}</p>
                      <span className="text-[11px] text-gray-400">{typeLabel}</span>
                      {taskStatus === 'partial' ? (
                        <span className="inline-flex items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-200">
                          {task.clear_source === 'partial'
                            ? isEnglishCopy
                              ? 'Partial'
                              : '一部クリア'
                            : isEnglishCopy
                              ? 'Skipped'
                              : 'スキップ済み'}
                        </span>
                      ) : null}
                      {targetRankBadge ? (
                        <span className="inline-flex items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                          {targetRankBadge}
                        </span>
                      ) : null}
                    </div>
                    {taskStatus !== 'full' && taskDescription ? (
                      <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">
                        <LinkedText text={taskDescription} />
                      </p>
                    ) : null}
                  </div>
                  {!selectedDayLocked ? (
                    <span
                      className={cn(
                        'text-xs shrink-0 flex items-center gap-0.5 font-semibold',
                        taskStatus === 'full'
                          ? 'text-gray-400'
                          : taskStatus === 'partial'
                            ? 'text-amber-200'
                            : 'text-violet-300',
                      )}
                    >
                      {actionLabel}
                      <FaChevronRight className="text-[10px]" aria-hidden />
                    </span>
                  ) : null}
                </button>
                {showSkipButton ? (
                  <div className="flex justify-end px-1">
                    <button
                      type="button"
                      disabled={skipBusyTaskId !== null}
                      onClick={() => onSkipTask(task)}
                      className="text-xs text-gray-400 hover:text-gray-200 underline underline-offset-2 disabled:opacity-50"
                    >
                      {isSkippingThis
                        ? isEnglishCopy
                          ? 'Skipping…'
                          : 'スキップ中…'
                        : isEnglishCopy
                          ? 'Skip this task and continue'
                          : 'この課題をスキップして進む'}
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        {/* 前のステップ / 次のステップ 移動UI（未解放・ロック中ステップには移動不可） */}
        {(() => {
          const prevStep = adjacentDays.prev && !adjacentDays.prev.locked ? adjacentDays.prev : null;
          const nextStep = adjacentDays.next && !adjacentDays.next.locked ? adjacentDays.next : null;
          return (
            <div className="flex items-center justify-between gap-2 border-t border-slate-700/80 pt-3">
              {prevStep ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline border-slate-600 text-gray-200 hover:bg-slate-700 gap-1"
                  onClick={() => onSelectDay(prevStep.id)}
                >
                  <FaChevronLeft className="text-[11px]" aria-hidden />
                  <span>
                    {isEnglishCopy
                      ? `Prev (${coachingStepLabel(prevStep.dayNumber)})`
                      : `前のステップ（${coachingStepLabel(prevStep.dayNumber)}）`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="btn btn-sm btn-outline border-slate-700/60 text-gray-500 opacity-45 gap-1 cursor-not-allowed"
                >
                  <FaChevronLeft className="text-[11px]" aria-hidden />
                  <span>{isEnglishCopy ? 'Prev step' : '前のステップ'}</span>
                </button>
              )}

              {nextStep ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline border-slate-600 text-gray-200 hover:bg-slate-700 gap-1"
                  onClick={() => onSelectDay(nextStep.id)}
                >
                  <span>
                    {isEnglishCopy
                      ? `Next (${coachingStepLabel(nextStep.dayNumber)})`
                      : `次のステップ（${coachingStepLabel(nextStep.dayNumber)}）`}
                  </span>
                  <FaChevronRight className="text-[11px]" aria-hidden />
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="btn btn-sm btn-outline border-slate-700/60 text-gray-500 opacity-45 gap-1 cursor-not-allowed"
                >
                  <span>
                    {adjacentDays.next
                      ? isEnglishCopy
                        ? `Next (${coachingStepLabel(adjacentDays.next.dayNumber)})`
                        : `次のステップ（${coachingStepLabel(adjacentDays.next.dayNumber)}）`
                      : isEnglishCopy
                        ? 'Next step'
                        : '次のステップ'}
                  </span>
                  {adjacentDays.next?.locked ? (
                    <FaLock className="text-[10px]" aria-hidden />
                  ) : (
                    <FaChevronRight className="text-[11px]" aria-hidden />
                  )}
                </button>
              )}
            </div>
          );
        })()}
      </div>
    );
  };

  const scheduleSheet =
    scheduleOpen && typeof document !== 'undefined'
      ? createPortal(
          <div className="fixed inset-0 z-[75] flex flex-col justify-end bg-black/60 lg:hidden" role="presentation">
            <button
              type="button"
              className="flex-1 w-full cursor-default"
              aria-label={isEnglishCopy ? 'Close' : '閉じる'}
              onClick={() => setScheduleOpen(false)}
            />
            <div className="max-h-[85vh] overflow-y-auto rounded-t-2xl border border-slate-700 bg-slate-900 px-4 pt-3 pb-8">
              <div className="flex justify-center mb-2">
                <span className="w-10 h-1 rounded-full bg-slate-600" aria-hidden />
              </div>
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-base font-bold">
                  {isEnglishCopy ? 'Blocks & steps' : 'ブロックとステップ'}
                </h2>
                <button
                  type="button"
                  className="btn btn-sm btn-circle btn-ghost"
                  aria-label={isEnglishCopy ? 'Close' : '閉じる'}
                  onClick={() => setScheduleOpen(false)}
                >
                  <FaTimes aria-hidden />
                </button>
              </div>
              <CoachingBlockSchedule
                cycles={cycles}
                allDays={allDays}
                userTodayIso={userTodayIso}
                selectedDayId={selectedDayId}
                currentLessonDayId={currentLessonDayId}
                isEnglishCopy={isEnglishCopy}
                onSelectDay={handleSelectDay}
                layout="sheet"
              />
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <>
      <div className="max-w-6xl mx-auto space-y-4">
        {selectedCycle ? (
          <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <span className="text-xs font-semibold text-gray-400">
                {coachingBlockNumberLabel(selectedCycle.cycle_number, isEnglishCopy)}
              </span>
              <span className="text-xs font-semibold text-emerald-300 shrink-0">
                {coachingBlockStepProgressLabel(selectedCycleStepProgress, isEnglishCopy)}
              </span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                {isEnglishCopy ? 'Block goal' : 'ブロックの目標'}
              </p>
              <p className="text-base sm:text-lg font-bold mt-1 leading-snug">{goalText}</p>
            </div>
            <button
              type="button"
              className="lg:hidden w-full flex items-center justify-between gap-2 rounded-lg border border-slate-600 bg-slate-900/50 px-3 py-2.5 text-sm font-semibold text-gray-200"
              onClick={() => setScheduleOpen(true)}
            >
              <span className="flex items-center gap-2">
                <FaListOl className="text-violet-300" aria-hidden />
                {isEnglishCopy ? 'View blocks & steps' : 'ブロックとステップを見る'}
              </span>
              <FaChevronDown className="text-gray-500" aria-hidden />
            </button>
          </div>
        ) : null}

        <div className="lg:grid lg:grid-cols-[minmax(240px,300px)_1fr] lg:gap-6 lg:items-start">
          <div className="hidden lg:block">
            <CoachingBlockSchedule
              cycles={cycles}
              allDays={allDays}
              userTodayIso={userTodayIso}
              selectedDayId={selectedDayId}
              currentLessonDayId={currentLessonDayId}
              isEnglishCopy={isEnglishCopy}
              onSelectDay={onSelectDay}
              layout="sidebar"
            />
          </div>
          <div className="space-y-4">
            {renderReviewSection()}
            <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">
              {renderDayContent()}
            </div>
          </div>
        </div>

        <p className="text-xs text-gray-400 leading-relaxed px-1">
          {isEnglishCopy
            ? 'Note: Step assignments only count as cleared when opened from this Practice plan tab (playing directly from the Slides tab or main menu will not mark an unfinished step task as complete).'
            : '※ 練習プランの課題は、この「練習プラン」タブの各課題から開いてプレイしないとクリア扱いになりません（スライドタブや通常メニューから直接プレイした場合は未完了の課題には反映されません）。'}
        </p>
      </div>
      {scheduleSheet}
    </>
  );
};

const TextReportRow: React.FC<{
  readonly task: CoachingDayTask;
  readonly practiceTaskNames: readonly string[];
  readonly isEnglishCopy: boolean;
  readonly disabled: boolean;
  readonly reportDraft: string;
  readonly reportBusy: boolean;
  readonly onDraftChange: (value: string) => void;
  readonly diaryChannelName?: string | null;
  readonly shareToDiscord: boolean;
  readonly onShareToDiscordChange: (value: boolean) => void;
  readonly sharePracticeTasks: boolean;
  readonly onSharePracticeTasksChange: (value: boolean) => void;
  readonly onSubmit: (shareToDiscord: boolean, includePracticeTasks: boolean) => void;
}> = ({ task, practiceTaskNames, isEnglishCopy, disabled, reportDraft, reportBusy, onDraftChange, diaryChannelName,
  shareToDiscord, onShareToDiscordChange, sharePracticeTasks, onSharePracticeTasksChange, onSubmit }) => {
  const channel = `#${diaryChannelName ?? ''}`;
  const label = isEnglishCopy ? 'Practice note' : '練習メモ';
  const requireNote = task.launch_config.requireNote === true;

  const practiceTasks = practiceTaskNames.length > 0 ? (
    <div aria-label={isEnglishCopy ? 'Practice tasks for this day' : 'この日の練習課題'} className="text-xs text-slate-300">
      <p className="font-medium">{isEnglishCopy ? 'Practice tasks for this day' : 'この日の練習課題'}</p>
      <ul className="list-disc pl-5">
        {practiceTaskNames.map((name, index) => <li key={`${index}-${name}`}>{name}</li>)}
      </ul>
    </div>
  ) : null;

  if (task.is_completed) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-3 rounded-lg border border-emerald-700/60 bg-slate-900/40 px-3 py-2.5">
          <span
            className="w-5 text-center font-extrabold text-emerald-400 shrink-0 text-sm"
            aria-label={isEnglishCopy ? 'Cleared' : '完了'}
          >
            ○
          </span>
          <span className="flex-1 text-sm font-medium text-gray-200">{label}</span>
          {!task.completion_note ? (
            <span className="text-xs text-gray-500">{isEnglishCopy ? 'Not entered' : '未入力'}</span>
          ) : null}
        </div>
        {practiceTasks}
        {task.completion_note ? (
          <p className="text-xs text-gray-400 px-3 whitespace-pre-line">{task.completion_note}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-slate-700/80 bg-slate-900/40 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-medium text-gray-200">{label}</span>
        <span className="text-xs text-gray-500">
          {requireNote
            ? isEnglishCopy
              ? 'Required'
              : '入力必須'
            : isEnglishCopy
              ? 'Optional note'
              : '任意入力'}
        </span>
      </div>
      {practiceTasks}
      <textarea
        rows={3}
        value={reportDraft}
        disabled={disabled || reportBusy}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder={coachingPracticeNotePlaceholder(isEnglishCopy)}
        className="textarea textarea-bordered textarea-sm w-full bg-slate-950/70 text-sm placeholder:text-gray-500/80"
      />
      {diaryChannelName ? (
        <label className="flex items-start gap-2 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={shareToDiscord}
            disabled={disabled || reportBusy}
            onChange={(event) => onShareToDiscordChange(event.target.checked)}
            className="checkbox checkbox-xs mt-0.5"
          />
          <span>{isEnglishCopy
            ? `Also post this note in Discord ${channel} (visible to channel members)`
            : `練習メモをDiscordの${channel}にも投稿する（チャンネルのメンバーに公開）`}</span>
        </label>
      ) : null}
      {diaryChannelName && shareToDiscord && practiceTaskNames.length > 0 ? (
        <label className="flex items-start gap-2 pl-5 text-xs text-slate-300">
          <input
            type="checkbox"
            checked={sharePracticeTasks}
            disabled={disabled || reportBusy}
            onChange={(event) => onSharePracticeTasksChange(event.target.checked)}
            className="checkbox checkbox-xs mt-0.5"
          />
          <span>{isEnglishCopy
            ? 'Also send today’s practice tasks to Discord (task names only)'
            : '今日の練習課題もDiscordに送る（課題名のみ）'}</span>
        </label>
      ) : null}
      <button
        type="button"
        className="btn btn-sm bg-violet-600 hover:bg-violet-500 border-0 text-white"
        disabled={disabled || reportBusy}
        onClick={() => {
          const sharing = Boolean(diaryChannelName && shareToDiscord);
          onSubmit(sharing, sharing && sharePracticeTasks && practiceTaskNames.length > 0);
        }}
      >
        {reportBusy
          ? '…'
          : isEnglishCopy
            ? 'Submit note'
            : '完了報告する'}
      </button>
    </div>
  );
};

export default CoachingPlanPanel;
