import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FaCalendarAlt,
  FaCheck,
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaLock,
  FaTimes,
} from 'react-icons/fa';
import type { CoachingCycle, CoachingDay, CoachingDayTask } from '@/platform/supabaseCoachingHub';
import {
  coachingBlockDayDate,
  coachingBlockNumberLabel,
  coachingCompletionCountLabel,
  coachingDayProgressLabel,
  coachingPracticeNotePlaceholder,
  coachingPracticeSectionHeading,
  coachingTaskCompletionSummary,
  coachingTaskDisplayTitle,
  formatCoachingBlockDateRange,
  formatCoachingDayHeadingDate,
  formatCoachingShortMd,
} from '@/utils/coachingPlanLayout';
import {
  coachingAdjacentDays,
  coachingDayAccessState,
  coachingShowsRestUntilTomorrow,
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

interface CoachingPlanPanelProps {
  readonly cycles: readonly CoachingCycle[];
  readonly allDays: readonly CoachingDay[];
  readonly selectedDayId: string | null;
  readonly currentLessonDayId: string | null;
  readonly tasks: readonly CoachingDayTask[];
  readonly userTodayIso: string;
  readonly isEnglishCopy: boolean;
  readonly loading: boolean;
  readonly forceBusy: boolean;
  readonly reportDrafts: Readonly<Record<string, string>>;
  readonly reportBusyId: string | null;
  readonly reportError: string | null;
  readonly onSelectDay: (dayId: string) => void;
  readonly onReturnToToday: () => void;
  readonly onLaunchTask: (task: CoachingDayTask) => void;
  readonly onReportDraftChange: (taskId: string, value: string) => void;
  readonly onSubmitTextReport: (task: CoachingDayTask) => void;
  readonly onForceClearDay: () => void;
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
  forceBusy,
  reportDrafts,
  reportBusyId,
  reportError,
  onSelectDay,
  onReturnToToday,
  onLaunchTask,
  onReportDraftChange,
  onSubmitTextReport,
  onForceClearDay,
}) => {
  const [scheduleOpen, setScheduleOpen] = useState(false);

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
      }));
  }, [allDays, selectedCycle]);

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
    }));
    return coachingAdjacentDays(entries, selectedDayId, userTodayIso);
  }, [allDays, cycles, selectedDayId, userTodayIso]);

  const completion = useMemo(() => coachingTaskCompletionSummary(tasks), [tasks]);
  const isViewingCurrentLesson =
    selectedDay !== null && selectedDay.id === currentLessonDayId;

  const handleSelectDay = (dayId: string): void => {
    onSelectDay(dayId);
    setScheduleOpen(false);
  };

  const goalText = selectedCycle
    ? isEnglishCopy
      ? selectedCycle.goal_summary_en || selectedCycle.goal_summary
      : selectedCycle.goal_summary
    : '';

  const practiceHeading = selectedDay
    ? coachingPracticeSectionHeading(isViewingCurrentLesson, isEnglishCopy)
    : isEnglishCopy
      ? "Today's practice"
      : '今日の練習';

  const sortedTasks = useMemo(
    () => [...tasks].sort((a, b) => a.order_index - b.order_index),
    [tasks],
  );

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

    const dayTitle = isEnglishCopy
      ? selectedDay.title_en || selectedDay.title
      : selectedDay.title;
    const coachMessage = isEnglishCopy
      ? selectedDay.coach_message_en || selectedDay.coach_message
      : selectedDay.coach_message;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs text-gray-400">
              {formatCoachingDayHeadingDate(selectedDay.scheduled_date, isEnglishCopy)}{' '}
              <span className="text-gray-500">|</span>{' '}
              {coachingDayProgressLabel(selectedDay.day_number, isEnglishCopy)}
            </p>
            <h3 className="text-base font-bold mt-1">{practiceHeading}</h3>
          </div>
          <div className="flex flex-col items-end gap-2">
            {!isViewingCurrentLesson && currentLessonDayId ? (
              <button
                type="button"
                className="text-xs font-semibold text-violet-300 hover:text-violet-200 flex items-center gap-1"
                onClick={onReturnToToday}
              >
                <span aria-hidden>←</span>
                {isEnglishCopy ? 'Back to today' : '今日に戻る'}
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

        <ul className="space-y-2">
          {sortedTasks.map((task) => {
            const isTextReport = task.task_type === 'text_report';
            const taskTitle = coachingTaskDisplayTitle(task, isEnglishCopy);
            const taskDescription = isEnglishCopy
              ? task.description_en || task.description
              : task.description;

            if (isTextReport) {
              return (
                <li key={task.id}>
                  <TextReportRow
                    task={task}
                    isEnglishCopy={isEnglishCopy}
                    disabled={selectedDayLocked}
                    reportDraft={reportDrafts[task.id] ?? ''}
                    reportBusy={reportBusyId === task.id}
                    onDraftChange={(value) => onReportDraftChange(task.id, value)}
                    onSubmit={() => onSubmitTextReport(task)}
                  />
                </li>
              );
            }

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
            const actionLabel = task.is_completed
              ? isEnglishCopy
                ? 'Review'
                : '復習'
              : task.task_type === 'slide'
                ? isEnglishCopy
                  ? 'Open'
                  : '開く'
                : isEnglishCopy
                  ? 'Start'
                  : '始める';

            return (
              <li key={task.id}>
                <button
                  type="button"
                  disabled={selectedDayLocked}
                  onClick={() => onLaunchTask(task)}
                  className={cn(
                    'w-full text-left flex items-center gap-3 rounded-lg border px-3 py-2.5 transition-colors',
                    task.is_completed
                      ? 'border-slate-700/80 bg-slate-900/40 hover:border-slate-600 opacity-90'
                      : 'border-slate-600/90 bg-slate-900/60 hover:border-violet-400/70 hover:bg-slate-900',
                    selectedDayLocked && 'opacity-50 cursor-not-allowed',
                  )}
                >
                  {task.is_completed ? (
                    <FaCheck className="text-emerald-400 shrink-0 text-sm" aria-hidden />
                  ) : (
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-violet-400/80 shrink-0"
                      aria-hidden
                    />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="text-sm font-medium text-gray-100">{taskTitle}</p>
                      <span className="text-[11px] text-gray-400">{typeLabel}</span>
                      {targetRankBadge ? (
                        <span className="inline-flex items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                          {targetRankBadge}
                        </span>
                      ) : null}
                    </div>
                    {!task.is_completed && taskDescription ? (
                      <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">
                        <LinkedText text={taskDescription} />
                      </p>
                    ) : null}
                  </div>
                  {!selectedDayLocked ? (
                    <span
                      className={cn(
                        'text-xs shrink-0 flex items-center gap-0.5 font-semibold',
                        task.is_completed ? 'text-gray-400' : 'text-violet-300',
                      )}
                    >
                      {actionLabel}
                      <FaChevronRight className="text-[10px]" aria-hidden />
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>

        {coachingShowsRestUntilTomorrow(
          selectedDay.scheduled_date,
          selectedDay.is_completed,
          userTodayIso,
        ) ? (
          <p className="text-sm text-gray-300">
            {isEnglishCopy
              ? 'That is all for today. The next day unlocks at 0:00 in your timezone.'
              : '今日はここまで。続きはあなたのタイムゾーンの0:00に開放されます。'}
          </p>
        ) : null}

        {!selectedDay.is_completed && !selectedDayLocked ? (
          <button
            type="button"
            className="text-xs text-gray-500 hover:text-gray-300 underline-offset-2 hover:underline"
            disabled={forceBusy}
            onClick={onForceClearDay}
          >
            {forceBusy
              ? isEnglishCopy
                ? 'Working…'
                : '処理中…'
              : isEnglishCopy
                ? 'Force clear day'
                : 'この日を強制クリア'}
          </button>
        ) : null}

        {/* 前の日 / 次の日 移動UI（未来の日・ロック日には移動不可） */}
        {(() => {
          const prevDay = adjacentDays.prev && !adjacentDays.prev.locked ? adjacentDays.prev : null;
          const nextDay = adjacentDays.next && !adjacentDays.next.locked ? adjacentDays.next : null;
          return (
            <div className="flex items-center justify-between gap-2 border-t border-slate-700/80 pt-3">
              {prevDay ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline border-slate-600 text-gray-200 hover:bg-slate-700 gap-1"
                  onClick={() => onSelectDay(prevDay.id)}
                >
                  <FaChevronLeft className="text-[11px]" aria-hidden />
                  <span>
                    {isEnglishCopy
                      ? `Prev day (${formatCoachingShortMd(prevDay.scheduledDate)})`
                      : `前の日（${formatCoachingShortMd(prevDay.scheduledDate)}）`}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  className="btn btn-sm btn-outline border-slate-700/60 text-gray-500 opacity-45 gap-1 cursor-not-allowed"
                >
                  <FaChevronLeft className="text-[11px]" aria-hidden />
                  <span>{isEnglishCopy ? 'Prev day' : '前の日'}</span>
                </button>
              )}

              {nextDay ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline border-slate-600 text-gray-200 hover:bg-slate-700 gap-1"
                  onClick={() => onSelectDay(nextDay.id)}
                >
                  <span>
                    {isEnglishCopy
                      ? `Next day (${formatCoachingShortMd(nextDay.scheduledDate)})`
                      : `次の日（${formatCoachingShortMd(nextDay.scheduledDate)}）`}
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
                        ? `Next day (${formatCoachingShortMd(adjacentDays.next.scheduledDate)})`
                        : `次の日（${formatCoachingShortMd(adjacentDays.next.scheduledDate)}）`
                      : isEnglishCopy
                        ? 'Next day'
                        : '次の日'}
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
                  {isEnglishCopy ? 'Blocks & schedule' : 'ブロックと日程'}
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
              <span className="text-xs text-gray-500 shrink-0">
                {formatCoachingBlockDateRange(
                  coachingBlockDayDate(selectedCycle.start_date, selectedCycleProgress, 1),
                  coachingBlockDayDate(selectedCycle.start_date, selectedCycleProgress, 14),
                )}
              </span>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-gray-500 uppercase tracking-wide">
                {isEnglishCopy ? '14-day goal' : '14日間の目標'}
              </p>
              <p className="text-base sm:text-lg font-bold mt-1 leading-snug">{goalText}</p>
            </div>
            <button
              type="button"
              className="lg:hidden w-full flex items-center justify-between gap-2 rounded-lg border border-slate-600 bg-slate-900/50 px-3 py-2.5 text-sm font-semibold text-gray-200"
              onClick={() => setScheduleOpen(true)}
            >
              <span className="flex items-center gap-2">
                <FaCalendarAlt className="text-violet-300" aria-hidden />
                {isEnglishCopy ? 'View blocks & schedule' : 'ブロックと日程を見る'}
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
          <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">{renderDayContent()}</div>
        </div>

        <p className="text-xs text-gray-400 leading-relaxed px-1">
          {isEnglishCopy
            ? 'Note: Daily assignments only count as cleared when opened from this Practice plan tab (playing directly from the Slides tab or main menu will not mark the daily task as complete).'
            : '※ 練習プランの課題は、この「練習プラン」タブの各課題から開いてプレイしないとクリア扱いになりません（スライドタブや通常メニューから直接プレイした場合は反映されません）。'}
        </p>
      </div>
      {scheduleSheet}
    </>
  );
};

const TextReportRow: React.FC<{
  readonly task: CoachingDayTask;
  readonly isEnglishCopy: boolean;
  readonly disabled: boolean;
  readonly reportDraft: string;
  readonly reportBusy: boolean;
  readonly onDraftChange: (value: string) => void;
  readonly onSubmit: () => void;
}> = ({ task, isEnglishCopy, disabled, reportDraft, reportBusy, onDraftChange, onSubmit }) => {
  const label = isEnglishCopy ? "Today's practice note" : '今日の練習メモ';
  const requireNote = task.launch_config.requireNote === true;

  if (task.is_completed) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-900/40 px-3 py-2.5">
          <FaCheck className="text-emerald-400 shrink-0 text-sm" aria-hidden />
          <span className="flex-1 text-sm font-medium text-gray-200">{label}</span>
          {!task.completion_note ? (
            <span className="text-xs text-gray-500">{isEnglishCopy ? 'Not entered' : '未入力'}</span>
          ) : null}
        </div>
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
      <textarea
        rows={3}
        value={reportDraft}
        disabled={disabled || reportBusy}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder={coachingPracticeNotePlaceholder(isEnglishCopy)}
        className="textarea textarea-bordered textarea-sm w-full bg-slate-950/70 text-sm placeholder:text-gray-500/80"
      />
      <button
        type="button"
        className="btn btn-sm bg-violet-600 hover:bg-violet-500 border-0 text-white"
        disabled={disabled || reportBusy}
        onClick={onSubmit}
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