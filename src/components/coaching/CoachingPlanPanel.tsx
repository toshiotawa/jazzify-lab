import React, { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaCalendarAlt, FaCheck, FaChevronDown, FaChevronRight, FaTimes } from 'react-icons/fa';
import type { CoachingCycle, CoachingDay, CoachingDayTask } from '@/platform/supabaseCoachingHub';
import {
  coachingBlockDayDate,
  coachingBlockNumberLabel,
  coachingCompletionCountLabel,
  coachingDayProgressLabel,
  coachingNextLaunchTask,
  coachingPracticeSectionHeading,
  coachingPrimaryLaunchLabel,
  coachingTaskCompletionSummary,
  formatCoachingBlockDateRange,
  formatCoachingDayHeadingDate,
} from '@/utils/coachingPlanLayout';
import {
  coachingDayAccessState,
  coachingShowsRestUntilTomorrow,
  type CoachingDayProgressInput,
} from '@/utils/coachingProgression';
import { coachingTaskTypeLabel } from '@/utils/coachingTaskLaunch';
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

  const completion = useMemo(() => coachingTaskCompletionSummary(tasks), [tasks]);
  const nextTask = useMemo(() => coachingNextLaunchTask(tasks), [tasks]);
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

        {nextTask && !selectedDayLocked ? (
          <NextTaskCard
            task={nextTask}
            isEnglishCopy={isEnglishCopy}
            onLaunch={() => onLaunchTask(nextTask)}
          />
        ) : null}

        <ul className="space-y-2">
          {sortedTasks.map((task) => {
            const isNext = nextTask?.id === task.id;
            const isTextReport = task.task_type === 'text_report';
            const taskTitle = isEnglishCopy ? task.title_en || task.title : task.title;
            const taskDescription = isEnglishCopy
              ? task.description_en || task.description
              : task.description;

            if (isNext) {
              return null;
            }

            if (isTextReport) {
              return (
                <li key={task.id}>
                  <TextReportRow
                    task={task}
                    taskTitle={taskTitle}
                    isEnglishCopy={isEnglishCopy}
                    reportDraft={reportDrafts[task.id] ?? ''}
                    reportBusy={reportBusyId === task.id}
                    onDraftChange={(value) => onReportDraftChange(task.id, value)}
                    onSubmit={() => onSubmitTextReport(task)}
                  />
                </li>
              );
            }

            return (
              <li
                key={task.id}
                className={cn(
                  'flex items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-900/40 px-3 py-2.5',
                  task.is_completed && 'opacity-90',
                )}
              >
                {task.is_completed ? (
                  <FaCheck className="text-emerald-400 shrink-0 text-sm" aria-hidden />
                ) : (
                  <span className="w-3.5 shrink-0" aria-hidden />
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-gray-100">{taskTitle}</p>
                  {!task.is_completed && taskDescription ? (
                    <p className="text-xs text-gray-400 mt-0.5 line-clamp-2">
                      <LinkedText text={taskDescription} />
                    </p>
                  ) : null}
                </div>
                {task.is_completed && !selectedDayLocked ? (
                  <button
                    type="button"
                    className="text-xs text-gray-400 hover:text-gray-200 shrink-0 flex items-center gap-0.5"
                    onClick={() => onLaunchTask(task)}
                  >
                    {isEnglishCopy ? 'Review' : '復習'}
                    <FaChevronRight className="text-[10px]" aria-hidden />
                  </button>
                ) : null}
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
              ? 'That is all for today. The next day opens tomorrow.'
              : '今日はここまで。続きは明日開放されます。'}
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
      </div>
      {scheduleSheet}
    </>
  );
};

const NextTaskCard: React.FC<{
  readonly task: CoachingDayTask;
  readonly isEnglishCopy: boolean;
  readonly onLaunch: () => void;
}> = ({ task, isEnglishCopy, onLaunch }) => {
  const taskTitle = isEnglishCopy ? task.title_en || task.title : task.title;
  const taskDescription = isEnglishCopy
    ? task.description_en || task.description
    : task.description;
  const typeLabel = coachingTaskTypeLabel(task.task_type, isEnglishCopy);

  return (
    <div className="rounded-xl border border-violet-500/35 bg-slate-900/60 p-4 space-y-3">
      <p className="text-xs font-semibold text-violet-300">
        {isEnglishCopy ? 'Next task' : '次の課題'}
        <span className="text-gray-500 font-normal"> | </span>
        {typeLabel}
      </p>
      <h4 className="text-lg font-bold leading-snug">{taskTitle}</h4>
      {taskDescription ? (
        <p className="text-sm text-gray-300 whitespace-pre-line">
          <LinkedText text={taskDescription} />
        </p>
      ) : null}
      <button
        type="button"
        className="btn w-full border-0 bg-violet-600 hover:bg-violet-500 text-white font-bold"
        onClick={onLaunch}
      >
        {coachingPrimaryLaunchLabel(task.task_type, isEnglishCopy)}
        <span className="ml-1" aria-hidden>
          →
        </span>
      </button>
    </div>
  );
};

const TextReportRow: React.FC<{
  readonly task: CoachingDayTask;
  readonly taskTitle: string;
  readonly isEnglishCopy: boolean;
  readonly reportDraft: string;
  readonly reportBusy: boolean;
  readonly onDraftChange: (value: string) => void;
  readonly onSubmit: () => void;
}> = ({ task, taskTitle, isEnglishCopy, reportDraft, reportBusy, onDraftChange, onSubmit }) => {
  const label =
    isEnglishCopy ? "Today's practice note" : '今日の練習メモ';

  if (task.is_completed) {
    return (
      <div className="space-y-1">
        <div className="flex items-center gap-3 rounded-lg border border-slate-700/80 bg-slate-900/40 px-3 py-2.5">
          <FaCheck className="text-emerald-400 shrink-0 text-sm" aria-hidden />
          <span className="flex-1 text-sm font-medium text-gray-200">{label}</span>
          {task.completion_note ? (
            <span className="text-xs text-gray-400 flex items-center gap-0.5 shrink-0">
              {isEnglishCopy ? 'View note' : 'メモを見る'}
              <FaChevronRight className="text-[10px]" aria-hidden />
            </span>
          ) : (
            <span className="text-xs text-gray-500">{isEnglishCopy ? 'Not entered' : '未入力'}</span>
          )}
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
        <span className="text-xs text-gray-500">{isEnglishCopy ? 'Optional' : '未入力'}</span>
      </div>
      {!taskTitle ? null : (
        <p className="text-xs text-gray-400">{taskTitle}</p>
      )}
      <textarea
        rows={2}
        value={reportDraft}
        onChange={(event) => onDraftChange(event.target.value)}
        placeholder={
          isEnglishCopy
            ? 'Optional practice note…'
            : '練習メモ（任意：テンポや気づきなど）…'
        }
        className="textarea textarea-bordered textarea-sm w-full bg-slate-950/70 text-sm"
      />
      <button
        type="button"
        className="btn btn-sm bg-violet-600 hover:bg-violet-500 border-0 text-white"
        disabled={reportBusy}
        onClick={onSubmit}
      >
        {reportBusy
          ? '…'
          : isEnglishCopy
            ? 'Save note'
            : '完了報告する'}
      </button>
    </div>
  );
};

export default CoachingPlanPanel;