import React, { useCallback, useEffect, useMemo, useState } from 'react';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { canAccessCoaching, canShowCoachingMenu } from '@/utils/coachingAccess';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import {
  fetchCoachingCycles,
  fetchCoachingDaysForCycle,
  fetchCoachingDayTasks,
  fetchCoachingSlideCatalogAudience,
  type CoachingSlideCatalogAudience,
  forceClearCoachingDay,
  recordCoachingDayTaskClear,
  type CoachingCycle,
  type CoachingDay,
  type CoachingDayTask,
} from '@/platform/supabaseCoachingHub';
import {
  coachingDayAccessState,
  coachingDefaultFocusDayId,
  coachingShowsRestUntilTomorrow,
} from '@/utils/coachingProgression';
import { resolveUserTimezone } from '@/utils/trainingActivity';
import { buildCoachingTaskLaunchHash, coachingTaskTypeLabel } from '@/utils/coachingTaskLaunch';
import { LinkedText } from '@/components/ui/LinkedText';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';
import CoachingMessagesPanel from '@/components/coaching/CoachingMessagesPanel';
import { cn } from '@/utils/cn';

type CoachingTab = 'today' | 'slides' | 'messages';

const todayIsoInTimezone = (timezone: string): string => {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(new Date());
};

const readTabFromHash = (): CoachingTab => {
  const query = window.location.hash.split('?')[1] ?? '';
  const tab = new URLSearchParams(query).get('tab');
  if (tab === 'slides' || tab === 'messages') {
    return tab;
  }
  return 'today';
};

const CoachingPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching', path: '/main/coaching' });
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<CoachingTab>(() => readTabFromHash());
  const [cycles, setCycles] = useState<CoachingCycle[]>([]);
  const [activeCycleId, setActiveCycleId] = useState<string | null>(null);
  const [days, setDays] = useState<CoachingDay[]>([]);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<CoachingDayTask[]>([]);
  const [loadingToday, setLoadingToday] = useState(true);
  const [forceBusy, setForceBusy] = useState(false);
  const [reportDrafts, setReportDrafts] = useState<Record<string, string>>({});
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [slideAudience, setSlideAudience] = useState<CoachingSlideCatalogAudience | null>(null);

  const timezone = resolveUserTimezone(profile ?? undefined);
  const slidesVisible = profile?.isAdmin === true || slideAudience === 'subscribers';
  const tabs = (['today', 'slides', 'messages'] as const).filter(
    (key) => key !== 'slides' || slidesVisible,
  );
  const userToday = useMemo(() => todayIsoInTimezone(timezone), [timezone]);
  const dayProgress = useMemo(
    () =>
      days.map((day) => ({
        id: day.id,
        dayNumber: day.day_number,
        scheduledDate: day.scheduled_date,
        isCompleted: day.is_completed,
      })),
    [days],
  );
  const orderedDays = useMemo(
    () => [...days].sort((a, b) => a.day_number - b.day_number),
    [days],
  );

  useEffect(() => {
    if (slideAudience === null || slidesVisible || tab !== 'slides') {
      return;
    }
    setTab('today');
    window.location.hash = '#coaching?tab=today';
  }, [slideAudience, slidesVisible, tab]);

  useEffect(() => {
    if (!open || !profile?.id) {
      return;
    }
    let cancelled = false;
    void (async () => {
      const [audience, entitlement] = await Promise.all([
        fetchCoachingSlideCatalogAudience(),
        fetchOwnCoachingEntitlementState(),
      ]);
      const canOpen =
        canShowCoachingMenu({ isAdmin: profile.isAdmin, audience }) &&
        !entitlement.failed &&
        canAccessCoaching({
          isAdmin: profile.isAdmin,
          rank: profile.rank,
          coachingEntitlementState: entitlement.entitlementState,
        });
      if (!cancelled) {
        setSlideAudience(audience);
        setAllowed(canOpen);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, profile?.id, profile?.isAdmin, profile?.rank]);

  const loadTodayStructure = useCallback(async (): Promise<void> => {
    setLoadingToday(true);
    try {
      const loadedCycles = await fetchCoachingCycles();
      setCycles(loadedCycles);
      const active =
        loadedCycles.find((cycle) => cycle.status === 'active') ??
        loadedCycles[loadedCycles.length - 1] ??
        null;
      setActiveCycleId(active?.id ?? null);
      if (!active) {
        setDays([]);
        setSelectedDayId(null);
        return;
      }
      const loadedDays = await fetchCoachingDaysForCycle(active.id);
      setDays(loadedDays);
      const focusId = coachingDefaultFocusDayId(
        loadedDays.map((day) => ({
          id: day.id,
          dayNumber: day.day_number,
          scheduledDate: day.scheduled_date,
          isCompleted: day.is_completed,
        })),
        userToday,
      );
      setSelectedDayId((current) => current ?? focusId);
    } finally {
      setLoadingToday(false);
    }
  }, [userToday]);

  useEffect(() => {
    if (!open || allowed !== true || tab !== 'today') {
      return;
    }
    void loadTodayStructure();
  }, [allowed, loadTodayStructure, open, tab]);

  useEffect(() => {
    if (!selectedDayId || tab !== 'today') {
      setTasks([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      const loadedTasks = await fetchCoachingDayTasks(selectedDayId);
      if (!cancelled) {
        setTasks(loadedTasks);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedDayId, tab]);

  useEffect(() => {
    const onHash = (): void => {
      setTab(readTabFromHash());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const setTabAndHash = (next: CoachingTab): void => {
    setTab(next);
    window.location.hash = `#coaching?tab=${next}`;
  };

  const selectDay = async (dayId: string): Promise<void> => {
    setSelectedDayId(dayId);
    const loadedTasks = await fetchCoachingDayTasks(dayId);
    setTasks(loadedTasks);
  };

  const activeCycle = cycles.find((cycle) => cycle.id === activeCycleId) ?? null;
  const selectedDay = days.find((day) => day.id === selectedDayId) ?? null;

  const handleForceClearDay = async (): Promise<void> => {
    if (!profile?.id || !selectedDayId) {
      return;
    }
    setForceBusy(true);
    try {
      await forceClearCoachingDay(profile.id, selectedDayId);
      await loadTodayStructure();
    } finally {
      setForceBusy(false);
    }
  };

  const launchTask = (task: CoachingDayTask): void => {
    const hash = buildCoachingTaskLaunchHash(task);
    if (hash) {
      if (task.task_type === 'slide') {
        if (!slidesVisible) {
          return;
        }
        setTab('slides');
      }
      window.location.hash = hash;
    }
  };

  const handleSubmitTextReport = async (task: CoachingDayTask): Promise<void> => {
    const note = (reportDrafts[task.id] ?? '').trim();
    const requireNote = task.launch_config.requireNote === true;
    if (requireNote && !note) {
      setReportError(
        isEnglishCopy ? 'Please enter a short note before submitting.' : '完了メモを入力してください。',
      );
      return;
    }
    setReportBusyId(task.id);
    setReportError(null);
    try {
      await recordCoachingDayTaskClear(task.id, 'done', note ? { note } : {});
      setReportDrafts((prev) => ({ ...prev, [task.id]: '' }));
      await loadTodayStructure();
      if (selectedDayId) {
        const refreshed = await fetchCoachingDayTasks(selectedDayId);
        setTasks(refreshed);
      }
    } catch {
      setReportError(
        isEnglishCopy ? 'Could not submit your completion report.' : '完了報告の送信に失敗しました。',
      );
    } finally {
      setReportBusyId(null);
    }
  };

  if (!open || allowed === null) {
    return null;
  }

  if (
    allowed === false &&
    !canShowCoachingMenu({ isAdmin: profile?.isAdmin, audience: slideAudience })
  ) {
    return null;
  }

  if (allowed === false) {
    return (
      <div className="w-full h-full flex flex-col bg-gradient-game text-white">
        <GameHeader />
        <div className="flex-1 flex items-center justify-center p-6 text-center text-gray-300">
          {isEnglishCopy
            ? 'Coaching is available to coaching subscribers.'
            : 'コーチングは契約中の会員向けです。'}
        </div>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="border-b border-slate-700 px-3 py-2 hidden sm:block">
        <div className="max-w-4xl mx-auto flex gap-2">
          {tabs.map((key) => (
            <button
              key={key}
              type="button"
              className={cn(
                'px-4 py-2 rounded-lg text-sm font-bold',
                tab === key ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-gray-300',
              )}
              onClick={() => setTabAndHash(key)}
            >
              {key === 'today'
                ? (isEnglishCopy ? 'Today' : '今日やること')
                : key === 'slides'
                  ? (isEnglishCopy ? 'Slides' : 'スライド')
                  : (isEnglishCopy ? 'Messages' : 'メッセージ')}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-20 sm:pb-6">
        {tab === 'today' ? (
          <div className="max-w-4xl mx-auto space-y-5">
            {activeCycle ? (
              <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4">
                <p className="text-xs text-emerald-300 font-semibold mb-1">
                  {isEnglishCopy ? '2-week block' : '2週間ブロック'}
                </p>
                <h2 className="text-lg font-bold">
                  {isEnglishCopy ? activeCycle.title_en || activeCycle.title : activeCycle.title}
                </h2>
                <p className="text-sm text-gray-300 mt-2 whitespace-pre-line">
                  {isEnglishCopy
                    ? activeCycle.goal_summary_en || activeCycle.goal_summary
                    : activeCycle.goal_summary}
                </p>
              </div>
            ) : null}
            {loadingToday ? (
              <p className="text-gray-400">{isEnglishCopy ? 'Loading…' : '読み込み中…'}</p>
            ) : days.length === 0 ? (
              <p className="text-gray-400">
                {isEnglishCopy ? 'Your coaching plan will appear here.' : 'コーチングプランはここに表示されます。'}
              </p>
            ) : (
              <>
                <div className="flex flex-wrap gap-2">
                  {days.map((day) => {
                    const state = coachingDayAccessState(
                      {
                        id: day.id,
                        dayNumber: day.day_number,
                        scheduledDate: day.scheduled_date,
                        isCompleted: day.is_completed,
                      },
                      dayProgress,
                      userToday,
                    );
                    const disabled = state === 'locked';
                    return (
                      <button
                        key={day.id}
                        type="button"
                        disabled={disabled}
                        onClick={() => void selectDay(day.id)}
                        className={cn(
                          'min-w-[3rem] px-3 py-2 rounded-lg text-sm font-bold border',
                          selectedDayId === day.id
                            ? 'border-emerald-400 bg-emerald-900/40'
                            : 'border-slate-600 bg-slate-800',
                          disabled && 'opacity-40 cursor-not-allowed',
                          state === 'completed' && 'text-emerald-300',
                        )}
                      >
                        {day.day_number}
                      </button>
                    );
                  })}
                </div>
                {selectedDay ? (
                  <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4 space-y-4">
                    <div>
                      <p className="text-xs font-semibold text-emerald-300">
                        {selectedDay.scheduled_date === userToday
                          ? isEnglishCopy
                            ? `Today · ${selectedDay.scheduled_date}`
                            : `今日 · ${selectedDay.scheduled_date}`
                          : selectedDay.scheduled_date}
                      </p>
                      <h3 className="text-base font-bold mt-1">
                        {isEnglishCopy
                          ? selectedDay.title_en || selectedDay.title
                          : selectedDay.title}
                      </h3>
                      {(isEnglishCopy ? selectedDay.coach_message_en : selectedDay.coach_message) ? (
                        <p className="text-sm text-gray-300 mt-2 whitespace-pre-line">
                          <LinkedText
                            text={
                              isEnglishCopy
                                ? selectedDay.coach_message_en || selectedDay.coach_message
                                : selectedDay.coach_message
                            }
                          />
                        </p>
                      ) : null}
                    </div>
                    {reportError ? (
                      <p className="text-xs text-rose-300">{reportError}</p>
                    ) : null}
                    <ul className="space-y-3">
                      {tasks.map((task) => {
                        const taskDescription = isEnglishCopy
                          ? task.description_en || task.description
                          : task.description;
                        const isTextReport = task.task_type === 'text_report';
                        return (
                          <li
                            key={task.id}
                            className="rounded-lg border border-slate-600 bg-slate-900/50 p-3 space-y-2.5"
                          >
                            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                              <div className="flex-1 min-w-0">
                                <p className="text-xs text-emerald-300">
                                  {coachingTaskTypeLabel(task.task_type, isEnglishCopy)}
                                </p>
                                <p className="font-semibold">
                                  {isEnglishCopy ? task.title_en || task.title : task.title}
                                </p>
                                {taskDescription ? (
                                  <p className="text-xs text-gray-300 mt-1 whitespace-pre-line">
                                    <LinkedText text={taskDescription} />
                                  </p>
                                ) : null}
                              </div>
                              {task.is_completed ? (
                                <div className="flex items-center gap-2 shrink-0">
                                  <span className="text-sm text-emerald-300 font-bold">
                                    {isEnglishCopy ? 'Done' : '完了'}
                                  </span>
                                  {!isTextReport ? (
                                    <button
                                      type="button"
                                      className="btn btn-sm btn-outline"
                                      onClick={() => launchTask(task)}
                                    >
                                      {isEnglishCopy ? 'Play again' : 'もう一度'}
                                    </button>
                                  ) : null}
                                </div>
                              ) : !isTextReport ? (
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary shrink-0"
                                  onClick={() => launchTask(task)}
                                >
                                  {isEnglishCopy ? 'Start' : '始める'}
                                </button>
                              ) : null}
                            </div>

                            {isTextReport && !task.is_completed ? (
                              <div className="space-y-2 pt-1 border-t border-slate-700/70">
                                <textarea
                                  rows={2}
                                  value={reportDrafts[task.id] ?? ''}
                                  onChange={(event) =>
                                    setReportDrafts((prev) => ({
                                      ...prev,
                                      [task.id]: event.target.value,
                                    }))
                                  }
                                  placeholder={
                                    isEnglishCopy
                                      ? 'Optional practice note (e.g. tempo, what felt tricky)…'
                                      : '練習メモ（任意：テンポや気づきなど）…'
                                  }
                                  className="textarea textarea-bordered textarea-sm w-full bg-slate-950/70 text-sm"
                                />
                                <button
                                  type="button"
                                  className="btn btn-sm btn-primary"
                                  disabled={reportBusyId === task.id}
                                  onClick={() => void handleSubmitTextReport(task)}
                                >
                                  {reportBusyId === task.id
                                    ? '…'
                                    : isEnglishCopy
                                      ? 'Submit completion report'
                                      : '完了報告する'}
                                </button>
                              </div>
                            ) : null}

                            {isTextReport && task.is_completed && task.completion_note ? (
                              <p className="text-xs text-gray-300 bg-slate-800/80 rounded-md px-2.5 py-1.5 whitespace-pre-line">
                                {task.completion_note}
                              </p>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                    {(() => {
                      const selectedIndex = orderedDays.findIndex((day) => day.id === selectedDay.id);
                      const previousDay = selectedIndex > 0 ? orderedDays[selectedIndex - 1] : null;
                      const nextDay =
                        selectedIndex >= 0 && selectedIndex < orderedDays.length - 1
                          ? orderedDays[selectedIndex + 1]
                          : null;
                      const previousLocked =
                        previousDay !== null &&
                        coachingDayAccessState(
                          {
                            id: previousDay.id,
                            dayNumber: previousDay.day_number,
                            scheduledDate: previousDay.scheduled_date,
                            isCompleted: previousDay.is_completed,
                          },
                          dayProgress,
                          userToday,
                        ) === 'locked';
                      const nextLocked =
                        nextDay !== null &&
                        coachingDayAccessState(
                          {
                            id: nextDay.id,
                            dayNumber: nextDay.day_number,
                            scheduledDate: nextDay.scheduled_date,
                            isCompleted: nextDay.is_completed,
                          },
                          dayProgress,
                          userToday,
                        ) === 'locked';
                      return (
                        <div className="flex gap-2">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline flex-1"
                            disabled={previousDay === null || previousLocked}
                            onClick={() => {
                              if (previousDay) {
                                void selectDay(previousDay.id);
                              }
                            }}
                          >
                            {isEnglishCopy ? 'Previous day' : '前の日'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-outline flex-1"
                            disabled={nextDay === null || nextLocked}
                            onClick={() => {
                              if (nextDay) {
                                void selectDay(nextDay.id);
                              }
                            }}
                          >
                            {isEnglishCopy ? 'Next day' : '次の日'}
                          </button>
                        </div>
                      );
                    })()}
                    {coachingShowsRestUntilTomorrow(
                      selectedDay.scheduled_date,
                      selectedDay.is_completed,
                      userToday,
                    ) ? (
                      <p className="text-sm text-gray-300">
                        {isEnglishCopy
                          ? 'That is all for today. The next day opens tomorrow.'
                          : '今日はここまで。続きは明日開放されます。'}
                      </p>
                    ) : null}
                    {!selectedDay.is_completed ? (
                      <button
                        type="button"
                        className="btn btn-sm btn-outline w-full sm:w-auto"
                        disabled={forceBusy}
                        onClick={() => void handleForceClearDay()}
                      >
                        {isEnglishCopy ? 'Force clear day' : 'この日を強制クリア'}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </>
            )}
          </div>
        ) : null}
        {tab === 'slides' && slidesVisible ? <CoachingSlidesPanel isEnglishCopy={isEnglishCopy} /> : null}
        {tab === 'messages' ? <CoachingMessagesPanel isEnglishCopy={isEnglishCopy} /> : null}
      </div>
      <div
        className={cn(
          'sm:hidden fixed bottom-0 inset-x-0 border-t border-slate-700 bg-slate-900/95 backdrop-blur px-2 py-2 grid gap-1',
          tabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {tabs.map((key) => (
          <button
            key={key}
            type="button"
            className={cn(
              'py-2 rounded-lg text-xs font-bold',
              tab === key ? 'bg-emerald-600' : 'text-gray-400',
            )}
            onClick={() => setTabAndHash(key)}
          >
            {key === 'today'
              ? (isEnglishCopy ? 'Today' : '今日')
              : key === 'slides'
                ? (isEnglishCopy ? 'Slides' : 'スライド')
                : (isEnglishCopy ? 'Chat' : 'メッセージ')}
          </button>
        ))}
      </div>
    </div>
  );
};

export default CoachingPage;