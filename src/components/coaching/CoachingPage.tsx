import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { isIOSWebView } from '@/utils/iosbridge';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { canAccessCoaching, canShowCoachingMenu } from '@/utils/coachingAccess';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import {
  ensureCoachingOnboarding,
  fetchCoachingCycles,
  fetchCoachingDaysForUser,
  fetchCoachingDayTasks,
  fetchCoachingSlideCatalogAudience,
  type CoachingSlideCatalogAudience,
  forceClearCoachingDay,
  recordCoachingDayTaskClear,
  syncCoachingTimezoneIfMissing,
  type CoachingCycle,
  type CoachingDay,
  type CoachingDayTask,
} from '@/platform/supabaseCoachingHub';
import {
  coachingDayAccessState,
  coachingDefaultFocusDayId,
  resolveCoachingUserTimezone,
} from '@/utils/coachingProgression';
import { coachingTodayDayId } from '@/utils/coachingPlanLayout';
import { buildCoachingTaskLaunchHash } from '@/utils/coachingTaskLaunch';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';
import CoachingMessagesPanel from '@/components/coaching/CoachingMessagesPanel';
import CoachingPlanPanel from '@/components/coaching/CoachingPlanPanel';
import { cn } from '@/utils/cn';

type CoachingTab = 'today' | 'slides' | 'messages';

const todayIsoInTimezone = (timezone: string): string => {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    return formatter.format(new Date());
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  }
};

const readTabFromLocation = (): CoachingTab => {
  const params = getAppRouteSearchParams(window.location);
  const tab = params.get('tab');
  if (tab === 'slides' || tab === 'messages') {
    return tab;
  }
  return 'today';
};

const dayProgressFromRows = (
  rows: readonly CoachingDay[],
): Array<{ id: string; dayNumber: number; scheduledDate: string; isCompleted: boolean }> =>
  rows.map((day) => ({
    id: day.id,
    dayNumber: day.day_number,
    scheduledDate: day.scheduled_date,
    isCompleted: day.is_completed,
  }));

const CoachingPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching', path: '/main/coaching' });
  const location = useLocation();
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [entitlementError, setEntitlementError] = useState(false);
  const [accessReloadNonce, setAccessReloadNonce] = useState(0);
  const [tab, setTab] = useState<CoachingTab>(() => readTabFromLocation());
  const [cycles, setCycles] = useState<CoachingCycle[]>([]);
  const [allDays, setAllDays] = useState<CoachingDay[]>([]);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<CoachingDayTask[]>([]);
  const [loadingToday, setLoadingToday] = useState(true);
  const [forceBusy, setForceBusy] = useState(false);
  const [reportDrafts, setReportDrafts] = useState<Record<string, string>>({});
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [slideAudience, setSlideAudience] = useState<CoachingSlideCatalogAudience | null>(null);

  const timezone = resolveCoachingUserTimezone(profile ?? undefined);
  const slidesVisible = profile?.isAdmin === true || slideAudience === 'subscribers';
  const tabs = (['today', 'slides', 'messages'] as const).filter(
    (key) => key !== 'slides' || slidesVisible,
  );
  const [userToday, setUserToday] = useState<string>(() => todayIsoInTimezone(timezone));
  const [onboardingReady, setOnboardingReady] = useState(false);

  useEffect(() => {
    setUserToday(todayIsoInTimezone(timezone));
    const refreshToday = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      const next = todayIsoInTimezone(timezone);
      setUserToday((prev) => (prev === next ? prev : next));
    };
    window.addEventListener('focus', refreshToday);
    document.addEventListener('visibilitychange', refreshToday);
    return () => {
      window.removeEventListener('focus', refreshToday);
      document.removeEventListener('visibilitychange', refreshToday);
    };
  }, [timezone]);

  const activeCycle = useMemo(
    () =>
      cycles.find((cycle) => cycle.status === 'active') ??
      cycles[cycles.length - 1] ??
      null,
    [cycles],
  );

  const activeCycleDayProgress = useMemo(() => {
    if (!activeCycle) {
      return [];
    }
    return dayProgressFromRows(allDays.filter((day) => day.cycle_id === activeCycle.id));
  }, [activeCycle, allDays]);

  const todayFocusDayId = useMemo(
    () => coachingDefaultFocusDayId(activeCycleDayProgress, userToday),
    [activeCycleDayProgress, userToday],
  );

  useEffect(() => {
    if (slideAudience === null || slidesVisible || tab !== 'slides') {
      return;
    }
    const params = getAppRouteSearchParams(window.location);
    if (params.has('coachingTaskId')) {
      return;
    }
    setTab('today');
    if (isIOSWebView()) {
      window.location.hash = '#coaching?tab=today';
    } else {
      navigate('/main/coaching?tab=today', { replace: true });
    }
  }, [navigate, slideAudience, slidesVisible, tab]);

  useEffect(() => {
    if (!open || !profile?.id) {
      return;
    }
    let cancelled = false;
    setEntitlementError(false);
    void (async () => {
      try {
        const [audience, entitlement] = await Promise.all([
          fetchCoachingSlideCatalogAudience(),
          fetchOwnCoachingEntitlementState(),
        ]);
        if (cancelled) {
          return;
        }
        setSlideAudience(audience);
        if (entitlement.failed) {
          setEntitlementError(true);
          setAllowed(null);
          return;
        }
        const canOpen =
          canShowCoachingMenu({ isAdmin: profile.isAdmin, audience }) &&
          canAccessCoaching({
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            coachingEntitlementState: entitlement.entitlementState,
          });
        setAllowed(canOpen);
      } catch {
        if (!cancelled) {
          setEntitlementError(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, profile?.id, profile?.isAdmin, profile?.rank, accessReloadNonce]);

  const loadTodayStructure = useCallback(async (): Promise<void> => {
    setLoadingToday(true);
    try {
      const [loadedCycles, loadedDays] = await Promise.all([
        fetchCoachingCycles(),
        fetchCoachingDaysForUser(),
      ]);
      setCycles(loadedCycles);
      setAllDays(loadedDays);
      const active =
        loadedCycles.find((cycle) => cycle.status === 'active') ??
        loadedCycles[loadedCycles.length - 1] ??
        null;
      if (!active) {
        setSelectedDayId(null);
        return;
      }
      const progress = dayProgressFromRows(
        loadedDays.filter((day) => day.cycle_id === active.id),
      );
      const focusId = coachingDefaultFocusDayId(progress, userToday);
      setSelectedDayId((current) =>
        current && loadedDays.some((day) => day.id === current) ? current : focusId,
      );
    } finally {
      setLoadingToday(false);
    }
  }, [userToday]);

  useEffect(() => {
    if (!open || allowed !== true || !profile?.id) {
      setOnboardingReady(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      if (!profile.timezone?.trim()) {
        await syncCoachingTimezoneIfMissing(profile.id, timezone);
      }
      await ensureCoachingOnboarding();
      if (!cancelled) {
        setOnboardingReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [allowed, open, profile?.id, profile?.timezone, timezone]);

  useEffect(() => {
    if (!open || allowed !== true || !onboardingReady || tab !== 'today') {
      return;
    }
    void loadTodayStructure();
  }, [allowed, loadTodayStructure, onboardingReady, open, tab]);

  useEffect(() => {
    if (!selectedDayId || tab !== 'today') {
      setTasks([]);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const loadedTasks = await fetchCoachingDayTasks(selectedDayId);
        if (!cancelled) {
          setTasks(loadedTasks);
        }
      } catch {
        if (!cancelled) {
          setTasks([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selectedDayId, tab]);

  useEffect(() => {
    setTab(readTabFromLocation());
  }, [location.pathname, location.search, location.hash]);

  useEffect(() => {
    const onHash = (): void => {
      setTab(readTabFromLocation());
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const setTabAndHash = (next: CoachingTab): void => {
    setTab(next);
    if (isIOSWebView()) {
      window.location.hash = `#coaching?tab=${next}`;
    } else {
      navigate(`/main/coaching?tab=${next}`);
    }
  };

  const selectDay = (dayId: string): void => {
    const day = allDays.find((entry) => entry.id === dayId);
    if (!day) {
      return;
    }
    const progress = dayProgressFromRows(
      allDays.filter((entry) => entry.cycle_id === day.cycle_id),
    );
    if (
      coachingDayAccessState(
        {
          id: day.id,
          dayNumber: day.day_number,
          scheduledDate: day.scheduled_date,
          isCompleted: day.is_completed,
        },
        progress,
        userToday,
      ) === 'locked'
    ) {
      return;
    }
    setReportError(null);
    setSelectedDayId(dayId);
  };

  const handleReturnToToday = (): void => {
    const focusId =
      todayFocusDayId ?? coachingTodayDayId(activeCycleDayProgress, userToday);
    if (focusId) {
      selectDay(focusId);
    }
  };

  const handleForceClearDay = async (): Promise<void> => {
    if (!profile?.id || !selectedDayId) {
      return;
    }
    setForceBusy(true);
    setReportError(null);
    try {
      await forceClearCoachingDay(profile.id, selectedDayId);
      await loadTodayStructure();
      const refreshed = await fetchCoachingDayTasks(selectedDayId);
      setTasks(refreshed);
    } catch {
      setReportError(
        isEnglishCopy ? 'Could not force-clear this day.' : 'この日の強制クリアに失敗しました。',
      );
    } finally {
      setForceBusy(false);
    }
  };

  const launchTask = (task: CoachingDayTask): void => {
    const hash = buildCoachingTaskLaunchHash(task);
    if (hash) {
      if (task.task_type === 'slide') {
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

  const tabLabel = (key: CoachingTab): string => {
    if (key === 'today') {
      return isEnglishCopy ? 'Practice plan' : '練習プラン';
    }
    if (key === 'slides') {
      return isEnglishCopy ? 'Slides' : 'スライド';
    }
    return isEnglishCopy ? 'Messages' : 'メッセージ';
  };

  if (!open) {
    return null;
  }

  if (entitlementError) {
    return (
      <div className="w-full h-full flex flex-col bg-gradient-game text-white">
        <GameHeader />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center text-gray-300">
          <p>
            {isEnglishCopy
              ? 'Could not verify your coaching subscription. Please try again.'
              : 'コーチング契約状況の確認に失敗しました。再度お試しください。'}
          </p>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setAccessReloadNonce((n) => n + 1)}
          >
            {isEnglishCopy ? 'Retry' : '再試行'}
          </button>
        </div>
      </div>
    );
  }

  if (allowed === null) {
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
      <div className="border-b border-slate-700 px-3 sm:px-6">
        <div className="max-w-6xl mx-auto flex gap-1 sm:gap-4 overflow-x-auto">
          {tabs.map((key) => (
            <button
              key={key}
              type="button"
              className={cn(
                'px-3 sm:px-4 py-3 text-sm font-bold whitespace-nowrap border-b-2 -mb-px transition-colors',
                tab === key
                  ? 'border-violet-400 text-white'
                  : 'border-transparent text-gray-400 hover:text-gray-200',
              )}
              onClick={() => setTabAndHash(key)}
            >
              {tabLabel(key)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4 sm:p-6 pb-6">
        {tab === 'today' ? (
          <CoachingPlanPanel
            cycles={cycles}
            allDays={allDays}
            selectedDayId={selectedDayId}
            currentLessonDayId={todayFocusDayId}
            tasks={tasks}
            userTodayIso={userToday}
            isEnglishCopy={isEnglishCopy}
            loading={loadingToday}
            forceBusy={forceBusy}
            reportDrafts={reportDrafts}
            reportBusyId={reportBusyId}
            reportError={reportError}
            onSelectDay={(dayId) => selectDay(dayId)}
            onReturnToToday={handleReturnToToday}
            onLaunchTask={launchTask}
            onReportDraftChange={(taskId, value) => {
              setReportError(null);
              setReportDrafts((prev) => ({ ...prev, [taskId]: value }));
            }}
            onSubmitTextReport={(task) => void handleSubmitTextReport(task)}
            onForceClearDay={() => void handleForceClearDay()}
          />
        ) : null}
        {tab === 'slides' ? (
          <CoachingSlidesPanel
            isEnglishCopy={isEnglishCopy}
            onboardingReady={onboardingReady}
            onReturnToPlan={() => setTabAndHash('today')}
          />
        ) : null}
        {tab === 'messages' ? (
          <CoachingMessagesPanel isEnglishCopy={isEnglishCopy} onboardingReady={onboardingReady} />
        ) : null}
      </div>
    </div>
  );
};

export default CoachingPage;