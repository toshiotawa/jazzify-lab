import React, { useEffect, useMemo, useState } from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import { FaChevronDown, FaChevronUp, FaLock } from 'react-icons/fa';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import type { CoachingCycle, CoachingDay } from '@/platform/supabaseCoachingHub';
import type { CoachingDayProgressInput } from '@/utils/coachingProgression';
import {
  buildCoachingBlockDaySlots,
  coachingBlockNumberLabel,
  coachingBlockStepProgress,
  coachingBlockStepProgressLabel,
  coachingCycleStatusBadge,
  coachingUnpublishedNote,
  coachingUnpublishedNoteText,
  type CoachingBlockDaySlot,
} from '@/utils/coachingPlanLayout';
import { cn } from '@/utils/cn';

interface CoachingBlockScheduleProps {
  readonly cycles: readonly CoachingCycle[];
  readonly allDays: readonly CoachingDay[];
  readonly userTodayIso: string;
  readonly selectedDayId: string | null;
  readonly currentLessonDayId: string | null;
  readonly isEnglishCopy: boolean;
  readonly locale?: AppLocale;
  readonly onSelectDay: (dayId: string) => void;
  readonly layout: 'sidebar' | 'sheet';
}

const dayProgressFromRows = (rows: readonly CoachingDay[]): CoachingDayProgressInput[] =>
  rows.map((day) => ({
    id: day.id,
    dayNumber: day.day_number,
    scheduledDate: day.scheduled_date,
    isCompleted: day.is_completed,
    completionStatus: day.completion_status,
    clearSource: day.clear_source,
  }));

const CoachingDayGrid: React.FC<{
  readonly slots: readonly CoachingBlockDaySlot[];
  readonly selectedDayId: string | null;
  readonly currentLessonDayId: string | null;
  readonly userTodayIso: string;
  readonly locale: AppLocale;
  readonly onSelectDay: (dayId: string) => void;
}> = ({ slots, selectedDayId, currentLessonDayId, userTodayIso, locale, onSelectDay }) => {
  const { t } = useTranslation(locale, 'coaching');
  const note = coachingUnpublishedNote(slots, userTodayIso);
  const selectable = (slot: CoachingBlockDaySlot): boolean =>
    slot.dayId !== null &&
    (slot.slotState === 'available' ||
      slot.slotState === 'completed' ||
      slot.dayId === currentLessonDayId);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between text-xs text-gray-400">
        <span>{t('schedule.pickStep')}</span>
        <span>{t('schedule.totalSteps')}</span>
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {slots.map((slot) => {
          const isSelected = slot.dayId !== null && slot.dayId === selectedDayId;
          const isCurrentLesson =
            slot.dayId !== null &&
            slot.dayId === currentLessonDayId &&
            slot.slotState === 'available';
          const canSelect = selectable(slot);
          const isFullCleared =
            slot.slotState === 'completed' && slot.completionStatus === 'full';
          const isPartialCleared =
            slot.slotState === 'completed' && slot.completionStatus === 'partial';
          return (
            <button
              key={slot.dayNumber}
              type="button"
              disabled={!canSelect}
              aria-label={`STEP ${slot.dayNumber}`}
              onClick={() => {
                if (slot.dayId) {
                  onSelectDay(slot.dayId);
                }
              }}
              className={cn(
                'relative flex flex-col items-center justify-center rounded-lg border py-2 min-h-[3.25rem] text-sm font-bold transition-colors',
                isSelected
                  ? 'border-violet-400 bg-violet-950/50 text-white'
                  : 'border-slate-600/80 bg-slate-900/40 text-gray-200',
                !canSelect && 'opacity-45 cursor-not-allowed',
                isFullCleared && !isSelected && 'text-emerald-200 border-emerald-500/40',
                isPartialCleared && !isSelected && 'text-amber-200 border-amber-500/40',
              )}
            >
              <span>{slot.dayNumber}</span>
              {isFullCleared ? (
                <span className="text-[11px] font-extrabold text-emerald-400 leading-none mt-0.5" aria-hidden>
                  ○
                </span>
              ) : null}
              {isPartialCleared ? (
                <span className="text-[11px] font-extrabold text-amber-300 leading-none mt-0.5" aria-hidden>
                  △
                </span>
              ) : null}
              {isCurrentLesson ? (
                <span
                  className={cn(
                    'text-[9px] font-semibold mt-0.5 leading-none',
                    isSelected ? 'text-violet-200' : 'text-violet-300',
                  )}
                >
                  {t('schedule.now')}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
      {note ? (
        <p className="flex items-center gap-2 text-xs text-gray-400">
          <FaLock className="shrink-0 opacity-70" aria-hidden />
          {coachingUnpublishedNoteText(note, locale)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-400">
        <span className="inline-flex items-center gap-1">
          <span className="font-extrabold text-emerald-400" aria-hidden>○</span>
          {t('schedule.cleared')}
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="font-extrabold text-amber-300" aria-hidden>△</span>
          {t('schedule.partial')}
        </span>
      </div>
    </div>
  );
};

const CoachingBlockSchedule: React.FC<CoachingBlockScheduleProps> = ({
  cycles,
  allDays,
  userTodayIso,
  selectedDayId,
  currentLessonDayId,
  isEnglishCopy,
  locale,
  onSelectDay,
  layout,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'coaching');
  const orderedCycles = useMemo(
    () => [...cycles].sort((a, b) => b.cycle_number - a.cycle_number),
    [cycles],
  );
  const activeCycleId =
    cycles.find((cycle) => cycle.status === 'active')?.id ??
    cycles[cycles.length - 1]?.id ??
    null;

  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!activeCycleId || Object.keys(expanded).length > 0) {
      return;
    }
    setExpanded({ [activeCycleId]: true });
  }, [activeCycleId, expanded]);

  const toggleCycle = (cycleId: string): void => {
    setExpanded((prev) => ({ ...prev, [cycleId]: !prev[cycleId] }));
  };

  const daysForCycle = (cycleId: string): CoachingDay[] =>
    allDays.filter((day) => day.cycle_id === cycleId);

  const sidebarTitle = t('schedule.title');

  return (
    <div className={cn(layout === 'sidebar' && 'space-y-3')}>
      {layout === 'sidebar' ? (
        <h2 className="text-sm font-bold text-gray-200 px-1">{sidebarTitle}</h2>
      ) : null}
      <div className="space-y-2">
        {orderedCycles.map((cycle) => {
          const rows = daysForCycle(cycle.id);
          const progress = dayProgressFromRows(rows);
          const slots = buildCoachingBlockDaySlots(cycle.start_date, progress, userTodayIso);
          const stepProgress = coachingBlockStepProgress(progress, userTodayIso);
          const isOpen = expanded[cycle.id] === true;
          const statusBadge = coachingCycleStatusBadge(cycle.status, resolvedLocale);
          const goal = isEnglishCopy
            ? cycle.goal_summary_en || cycle.goal_summary
            : cycle.goal_summary;

          return (
            <div
              key={cycle.id}
              className="rounded-xl border border-slate-700 bg-slate-800/70 overflow-hidden"
            >
              <button
                type="button"
                className="w-full text-left px-3 py-3 flex items-start gap-2"
                onClick={() => toggleCycle(cycle.id)}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold">
                      {coachingBlockNumberLabel(cycle.cycle_number, resolvedLocale)}
                    </span>
                    {statusBadge ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-600/30 text-violet-200">
                        {statusBadge}
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-gray-400 mt-0.5">
                    {coachingBlockStepProgressLabel(stepProgress, resolvedLocale)}
                  </p>
                  {isOpen ? (
                    <p className="text-xs text-gray-300 mt-2 leading-snug">{goal}</p>
                  ) : (
                    <p className="text-xs text-gray-400 mt-1 line-clamp-2 leading-snug">{goal}</p>
                  )}
                </div>
                {isOpen ? (
                  <FaChevronUp className="text-gray-500 mt-1 shrink-0" aria-hidden />
                ) : (
                  <FaChevronDown className="text-gray-500 mt-1 shrink-0" aria-hidden />
                )}
              </button>
              {isOpen ? (
                <div className="px-3 pb-3 border-t border-slate-700/80 pt-3">
                  <CoachingDayGrid
                    slots={slots}
                    selectedDayId={selectedDayId}
                    currentLessonDayId={currentLessonDayId}
                    userTodayIso={userTodayIso}
                    locale={resolvedLocale}
                    onSelectDay={onSelectDay}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default CoachingBlockSchedule;
