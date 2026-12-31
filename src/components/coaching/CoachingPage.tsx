import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { isIOSWebView } from '@/utils/iosbridge';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { canAccessCoaching } from '@/utils/coachingAccess';
import {
  fetchMyPracticeDiaryDestination,
  shareCoachingPracticeNote,
  startDiscordLink,
  type PracticeDiaryDestination,
} from '@/platform/supabaseDiscord';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import {
  advanceCoachingReviewItem,
  ensureCoachingOnboarding,
  fetchCoachingCycles,
  fetchCoachingDaysForUser,
  fetchCoachingDayTasks,
  fetchCoachingSlideCatalogAudience,
  getOrInitCoachingReviewState,
  recordCoachingDayTaskClear,
  skipCoachingDayTask,
  syncCoachingTimezoneIfMissing,
  type CoachingBlockReviewState,
  type CoachingCompletionStatus,
  type CoachingCycle,
  type CoachingDay,
  type CoachingDayTask,
  type CoachingReviewItem,
  type CoachingSlideCatalogAudience,
} from '@/platform/supabaseCoachingHub';
import {
  coachingBlockAllReleasedStepsCompleted,
  coachingDayAccessState,
  coachingDefaultFocusDayId,
  coachingSelectNextPracticeAction,
  resolveCoachingUserTimezone,
  type CoachingDayProgressInput,
} from '@/utils/coachingProgression';
import {
  buildCoachingReviewItemLaunchHash,
  buildCoachingTaskLaunchHash,
} from '@/utils/coachingTaskLaunch';
import { consumePendingCoachingStepCelebration } from '@/utils/coachingTaskClearBridge';
import { parseBalloonConfig } from '@/platform/balloonLongTone';
import { CoachingBalloon, type BalloonAssignment } from './CoachingBalloon';
import CoachingSlidesPanel from '@/components/coaching/CoachingSlidesPanel';
import CoachingMessagesPanel from '@/components/coaching/CoachingMessagesPanel';
import CoachingPlanPanel from '@/components/coaching/CoachingPlanPanel';
import CoachingStepCelebrationModal from '@/components/coaching/CoachingStepCelebrationModal';
import CoachingReadOnlyPanel from './CoachingReadOnlyPanel';
import {
  fetchCoachingReadOnly,
  GUEST_COACHING_OWNER,
  type CoachingReadOnly,
} from '@/platform/coachingReadOnly';
import { cn } from '@/utils/cn';

type CoachingTab = 'today' | 'slides' | 'messages';

interface StepCelebrationState {
  readonly dayId: string;
  readonly cycleId: string;
  readonly stepNumber: number;
  readonly completionStatus: CoachingCompletionStatus;
}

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

const readReviewReturnParams = (): { focusReview: boolean; cycleId: string | null } => {
  const params = getAppRouteSearchParams(window.location);
  return {
    focusReview: params.get('focus') === 'review',
    cycleId: params.get('cycleId'),
  };
};

const dayProgressFromRows = (rows: readonly CoachingDay[]): CoachingDayProgressInput[] =>
  rows.map((day) => ({
    id: day.id,
    dayNumber: day.day_number,
    scheduledDate: day.scheduled_date,
    isCompleted: day.is_completed,
    completionStatus: day.completion_status,
    clearSource: day.clear_source,
  }));

const CoachingPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching', path: '/main/coaching' });
  const userId = useAuthStore().profile?.id;
  return <CoachingSession key={userId ?? 'guest'} open={open} />;
};

const CoachingSession: React.FC<{ open: boolean }> = ({ open }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { profile, session } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale: AppLocale = isEnglishCopy
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  const { t } = useTranslation(audienceLocale, 'coaching');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [readOnly, setReadOnly] = useState<CoachingReadOnly | null>(null);
  const [entitlementError, setEntitlementError] = useState(false);
  const [accessReloadNonce, setAccessReloadNonce] = useState(0);
  const [tab, setTab] = useState<CoachingTab>(() => readTabFromLocation());
  const [cycles, setCycles] = useState<CoachingCycle[]>([]);
  const [allDays, setAllDays] = useState<CoachingDay[]>([]);
  const [selectedDayId, setSelectedDayId] = useState<string | null>(null);
  const [tasks, setTasks] = useState<CoachingDayTask[]>([]);
  const [loadingToday, setLoadingToday] = useState(true);
  const [skipBusyTaskId, setSkipBusyTaskId] = useState<string | null>(null);
  const [reportDrafts, setReportDrafts] = useState<Record<string, string>>({});
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);
  const [appOnlyReports, setAppOnlyReports] = useState<Readonly<Record<string, boolean>>>({});
  const [sharePracticeTasks, setSharePracticeTasks] = useState<Readonly<Record<string, boolean>>>({});
  const [reportDiscordNotice, setReportDiscordNotice] = useState<string | null>(null);
  const [diaryLink, setDiaryLink] = useState<{ userId: string; destination: PracticeDiaryDestination } | null>(null);
  const diaryDestination = diaryLink?.userId === profile?.id ? diaryLink?.destination ?? null : null;
  const [diaryReady, setDiaryReady] = useState(false);
  const [discordLinking, setDiscordLinking] = useState(false);
  useEffect(() => {
    if (!open || allowed !== true || !profile?.id || tab !== 'today') return;
    const userId = profile.id;
    let active = true;
    setDiaryLink(null);
    setDiaryReady(false);
    void fetchMyPracticeDiaryDestination().then((destination) => {
      if (!active) return;
      if (destination) setDiaryLink({ userId, destination });
      setDiaryReady(true);
    }).catch(() => {
      if (active) setDiaryReady(true);
    });
    return () => { active = false; };
  }, [open, allowed, profile?.id, tab]);
  const [slideAudience, setSlideAudience] = useState<CoachingSlideCatalogAudience | null>(null);

  const [reviewState, setReviewState] = useState<CoachingBlockReviewState | null>(null);
  const [balloon, setBalloon] = useState<BalloonAssignment | null>(null);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewFocusNonce, setReviewFocusNonce] = useState(0);
  const [celebration, setCelebration] = useState<StepCelebrationState | null>(null);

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

  const selectedDay = useMemo(
    () => allDays.find((day) => day.id === selectedDayId) ?? null,
    [allDays, selectedDayId],
  );

  const selectedCycle = useMemo(() => {
    if (selectedDay) {
      return cycles.find((cycle) => cycle.id === selectedDay.cycle_id) ?? activeCycle;
    }
    return activeCycle;
  }, [activeCycle, cycles, selectedDay]);

  const selectedCycleDayProgress = useMemo(() => {
    if (!selectedCycle) {
      return [];
    }
    return dayProgressFromRows(allDays.filter((day) => day.cycle_id === selectedCycle.id));
  }, [selectedCycle, allDays]);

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

  const showReviewSection = useMemo(
    () => coachingBlockAllReleasedStepsCompleted(selectedCycleDayProgress, userToday),
    [selectedCycleDayProgress, userToday],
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
    if (!open) {
      setAllowed(null);
      setBalloon(null);
      setReadOnly(null);
      return;
    }
    let cancelled = false;
    setEntitlementError(false);
    setAllowed(null);
    setReadOnly(null);
    void (async () => {
      try {
        if (!profile?.id) {
          const [audience, view] = await Promise.all([
            fetchCoachingSlideCatalogAudience().catch(
              (): CoachingSlideCatalogAudience => 'admins_only',
            ),
            fetchCoachingReadOnly(GUEST_COACHING_OWNER, isEnglishCopy),
          ]);
          if (cancelled) return;
          setSlideAudience(audience);
          setReadOnly(view);
          setAllowed(false);
          return;
        }
        const userId = profile.id;
        const [audience, entitlement] = await Promise.all([
          fetchCoachingSlideCatalogAudience().catch(
            (): CoachingSlideCatalogAudience => 'admins_only',
          ),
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
        const canOpen = canAccessCoaching({
          isAdmin: profile.isAdmin,
          rank: profile.rank,
          coachingEntitlementState: entitlement.entitlementState,
        });
        if (!canOpen) {
          const view = await fetchCoachingReadOnly(userId, isEnglishCopy);
          if (cancelled) return;
          setReadOnly(view);
        }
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
  }, [open, profile?.id, profile?.isAdmin, profile?.rank, accessReloadNonce, isEnglishCopy]);

  const loadTodayStructure = useCallback(async (): Promise<{
    loadedCycles: CoachingCycle[];
    loadedDays: CoachingDay[];
  }> => {
    setLoadingToday(true);
    try {
      const [loadedCycles, loadedDays] = await Promise.all([
        fetchCoachingCycles(),
        fetchCoachingDaysForUser(),
      ]);
      setCycles(loadedCycles);
      setAllDays(loadedDays);

      const { focusReview, cycleId: reviewCycleId } = readReviewReturnParams();
      if (focusReview && reviewCycleId) {
        const targetCycleDays = dayProgressFromRows(
          loadedDays.filter((day) => day.cycle_id === reviewCycleId),
        );
        const reviewCycleFocusDayId = coachingDefaultFocusDayId(targetCycleDays, userToday);
        if (reviewCycleFocusDayId) {
          setSelectedDayId(reviewCycleFocusDayId);
          setReviewFocusNonce((n) => n + 1);
        }
      } else {
        const active =
          loadedCycles.find((cycle) => cycle.status === 'active') ??
          loadedCycles[loadedCycles.length - 1] ??
          null;
        if (!active) {
          setSelectedDayId(null);
        } else {
          const progress = dayProgressFromRows(
            loadedDays.filter((day) => day.cycle_id === active.id),
          );
          const focusId = coachingDefaultFocusDayId(progress, userToday);
          setSelectedDayId((current) =>
            current && loadedDays.some((day) => day.id === current) ? current : focusId,
          );
        }
      }

      const pendingCelebration = consumePendingCoachingStepCelebration();
      if (pendingCelebration) {
        const completedDay = loadedDays.find((day) => day.id === pendingCelebration.dayId);
        if (completedDay) {
          setSelectedDayId(completedDay.id);
          setCelebration({
            dayId: completedDay.id,
            cycleId: completedDay.cycle_id,
            stepNumber: completedDay.day_number,
            completionStatus: pendingCelebration.completionStatus,
          });
        }
      }

      return { loadedCycles, loadedDays };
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
    if (!allowed || !selectedDayId || tab !== 'today') {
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
  }, [allowed, selectedDayId, tab]);

  const loadReviewForCycle = useCallback(async (cycleId: string): Promise<void> => {
    setReviewLoading(true);
    setReviewError(null);
    try {
      const state = await getOrInitCoachingReviewState(cycleId);
      setReviewState(state);
    } catch {
      setReviewState(null);
      setReviewError(t('review.loadFailed'));
    } finally {
      setReviewLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (
      !open ||
      allowed !== true ||
      !onboardingReady ||
      tab !== 'today' ||
      !showReviewSection ||
      !selectedCycle
    ) {
      setReviewState(null);
      setReviewError(null);
      return;
    }
    void loadReviewForCycle(selectedCycle.id);
  }, [allowed, loadReviewForCycle, onboardingReady, open, selectedCycle, showReviewSection, tab]);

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
          completionStatus: day.completion_status,
          clearSource: day.clear_source,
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

  const handleReturnToCurrentStep = (): void => {
    if (todayFocusDayId) {
      selectDay(todayFocusDayId);
    }
  };

  const triggerStepCelebrationIfNeeded = (
    dayId: string,
    completionStatus: CoachingCompletionStatus,
    loadedDays: readonly CoachingDay[],
  ): void => {
    const day = loadedDays.find((entry) => entry.id === dayId);
    if (!day) {
      return;
    }
    setCelebration({
      dayId: day.id,
      cycleId: day.cycle_id,
      stepNumber: day.day_number,
      completionStatus,
    });
  };

  const handleSkipTask = async (task: CoachingDayTask): Promise<void> => {
    setSkipBusyTaskId(task.id);
    setReportError(null);
    try {
      const result = await skipCoachingDayTask(task.id);
      const { loadedDays } = await loadTodayStructure();
      if (selectedDayId) {
        const refreshed = await fetchCoachingDayTasks(selectedDayId);
        setTasks(refreshed);
      }
      if (result.day_just_completed && result.day_id) {
        triggerStepCelebrationIfNeeded(
          result.day_id,
          result.day_completion_status ?? 'partial',
          loadedDays,
        );
      }
    } catch {
      setReportError(t('plan.skipFailed'));
    } finally {
      setSkipBusyTaskId(null);
    }
  };

  const launchTask = (task: CoachingDayTask): void => {
    if (task.task_type === 'training' && task.launch_config.miniGame === 'balloon_long_tone') {
      const config = parseBalloonConfig(task.launch_config);
      setReportError(config ? null : t('common.loadError'));
      if (config) setBalloon({ config, query: new URLSearchParams({ coachingTaskId: task.id }).toString(), review: false });
      return;
    }
    const hash = buildCoachingTaskLaunchHash(task);
    if (hash) {
      if (task.task_type === 'slide') {
        setTab('slides');
      }
      window.location.hash = hash;
    }
  };

  const handleSubmitTextReport = async (task: CoachingDayTask, shareToDiscord: boolean, includePracticeTasks: boolean): Promise<void> => {
    const note = (reportDrafts[task.id] ?? '').trim();
    const requireNote = task.launch_config.requireNote === true;
    if (requireNote && !note) {
      setReportError(t('report.requireNoteError'));
      return;
    }
    if (reportBusyId) return;
    setReportBusyId(task.id);
    setReportError(null);
    setReportDiscordNotice(null);
    let saved = false;
    try {
      const result = await recordCoachingDayTaskClear(task.id, 'done', note ? { note } : {});
      saved = true;
      setReportDrafts((prev) => ({ ...prev, [task.id]: '' }));
      if (shareToDiscord && diaryDestination && (note || includePracticeTasks)) {
        const status = await shareCoachingPracticeNote(task.id, note, diaryDestination, includePracticeTasks);
        setReportDiscordNotice(status === 'posted'
          ? t('report.savedAndPosted')
          : status === 'not_posted'
            ? t('report.savedNotPosted')
            : t('report.savedUnconfirmed'));
      }
      const { loadedDays } = await loadTodayStructure();
      if (selectedDayId) {
        const refreshed = await fetchCoachingDayTasks(selectedDayId);
        setTasks(refreshed);
      }
      if (result.day_just_completed && result.day_id) {
        triggerStepCelebrationIfNeeded(
          result.day_id,
          result.day_completion_status ?? 'full',
          loadedDays,
        );
      }
    } catch {
      setReportError(
        saved ? t('report.savedRefreshFailed') : t('report.submitFailed'),
      );
    } finally {
      setReportBusyId(null);
    }
  };

  const handleLaunchReviewItem = (item: CoachingReviewItem): void => {
    if (!selectedCycle) {
      return;
    }
    if (item.task_type === 'training' && item.launch_config.miniGame === 'balloon_long_tone') {
      const config = parseBalloonConfig(item.launch_config);
      setReviewError(config ? null : t('common.loadError'));
      const query = new URLSearchParams({
        coachingReviewCycleId: selectedCycle.id, coachingReviewItemKey: item.item_key,
      }).toString();
      if (config) setBalloon({ config, query, review: true });
      return;
    }
    const hash = buildCoachingReviewItemLaunchHash(selectedCycle.id, item);
    if (hash) {
      window.location.hash = hash;
    }
  };

  const handleSkipReviewItem = async (item: CoachingReviewItem): Promise<void> => {
    if (!selectedCycle) {
      return;
    }
    setReviewBusy(true);
    setReviewError(null);
    try {
      const result = await advanceCoachingReviewItem(selectedCycle.id, item.item_key, 'skip');
      if (result.state) {
        setReviewState(result.state);
      } else {
        await loadReviewForCycle(selectedCycle.id);
      }
    } catch {
      setReviewError(t('review.skipFailed'));
    } finally {
      setReviewBusy(false);
    }
  };

  const handleSlideStepJustCompleted = useCallback(
    async (dayId: string, completionStatus: CoachingCompletionStatus): Promise<void> => {
      const { loadedDays } = await loadTodayStructure();
      const completedDay = loadedDays.find((day) => day.id === dayId);
      if (completedDay) {
        setSelectedDayId(completedDay.id);
        setCelebration({
          dayId: completedDay.id,
          cycleId: completedDay.cycle_id,
          stepNumber: completedDay.day_number,
          completionStatus,
        });
      }
    },
    [loadTodayStructure],
  );

  const handleContinuePracticeFromCelebration = (): void => {
    if (!celebration) {
      return;
    }
    const targetCycleDays = dayProgressFromRows(
      allDays.filter((day) => day.cycle_id === celebration.cycleId),
    );
    const nextAction = coachingSelectNextPracticeAction(targetCycleDays, userToday);
    setCelebration(null);
    if (tab !== 'today') {
      setTabAndHash('today');
    }
    if (nextAction.kind === 'step') {
      setReportError(null);
      setSelectedDayId(nextAction.dayId);
      return;
    }
    // Next step is locked / block finished -> focus review section for this block
    void loadReviewForCycle(celebration.cycleId);
    setReviewFocusNonce((n) => n + 1);
  };

  const handleFinishPracticeFromCelebration = (): void => {
    setCelebration(null);
    if (tab !== 'today') {
      setTabAndHash('today');
    }
  };

  const tabLabel = (key: CoachingTab): string => {
    if (key === 'today') {
      return t('tabs.today');
    }
    if (key === 'slides') {
      return t('tabs.slides');
    }
    return t('tabs.messages');
  };

  if (!open) {
    return null;
  }

  if (entitlementError) {
    return (
      <div className="w-full h-full flex flex-col bg-gradient-game text-white">
        <GameHeader />
        <div className="flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center text-gray-300">
          <p>{t('common.loadError')}</p>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => setAccessReloadNonce((n) => n + 1)}
          >
            {t('common.retry')}
          </button>
        </div>
      </div>
    );
  }

  if (allowed === null) {
    return (
      <div className="w-full h-full flex flex-col bg-gradient-game text-white">
        <GameHeader />
        <p role="status" className="m-auto text-slate-300">
          {t('common.loadingCoaching')}
        </p>
      </div>
    );
  }

  if (!allowed && !readOnly) {
    return (
      <div className="w-full h-full flex flex-col bg-gradient-game text-white">
        <GameHeader />
        <div className="flex-1 flex items-center justify-center p-6 text-center text-gray-300">
          {t('common.subscribersOnly')}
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
      {readOnly ? (
        <CoachingReadOnlyPanel
          view={readOnly}
          english={isEnglishCopy}
          tab={tab}
          startTrial={getAppRouteSearchParams(window.location).get('startTrial') === '1'}
          onInfo={() => {
            if (!profile?.id) {
              const params = new URLSearchParams(location.search);
              params.set('auth', 'login');
              navigate({ pathname: location.pathname, search: `?${params.toString()}` });
              return;
            }
            if (isIOSWebView()) window.location.hash = '#coaching-info';
            else navigate('/main/coaching-info');
          }}
        />
      ) : (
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
              skipBusyTaskId={skipBusyTaskId}
              reportDrafts={reportDrafts}
              reportBusyId={reportBusyId}
              reportError={reportError}
              reportDiscordNotice={reportDiscordNotice}
              diaryChannelName={diaryDestination?.channelName}
              onConnectDiscord={diaryReady && !diaryDestination ? () => {
                const accessToken = session?.access_token;
                if (!accessToken || discordLinking) return;
                setDiscordLinking(true);
                void startDiscordLink(accessToken, audienceLocale)
                  .then((authorizeUrl) => {
                    window.location.href = authorizeUrl;
                  })
                  .catch(() => {
                    setDiscordLinking(false);
                  });
              } : undefined}
              discordLinking={discordLinking}
              appOnlyReports={appOnlyReports}
              sharePracticeTasks={sharePracticeTasks}
              onSharePracticeTasksChange={(taskId, share) => setSharePracticeTasks((prev) => ({ ...prev, [taskId]: share }))}
              onShareToDiscordChange={(taskId, share) => setAppOnlyReports((prev) => ({ ...prev, [taskId]: !share }))}
              showReviewSection={showReviewSection}
              reviewState={reviewState}
              reviewLoading={reviewLoading}
              reviewBusy={reviewBusy}
              reviewError={reviewError}
              reviewFocusNonce={reviewFocusNonce}
              onSelectDay={(dayId) => selectDay(dayId)}
              onReturnToCurrentStep={handleReturnToCurrentStep}
              onLaunchTask={launchTask}
              onSkipTask={(task) => void handleSkipTask(task)}
              onReportDraftChange={(taskId, value) => {
                setReportError(null);
                setReportDrafts((prev) => ({ ...prev, [taskId]: value }));
              }}
              onSubmitTextReport={(task, share, includeTasks) => void handleSubmitTextReport(task, share, includeTasks)}
              onLaunchReviewItem={handleLaunchReviewItem}
              onSkipReviewItem={(item) => void handleSkipReviewItem(item)}
            />
          ) : null}
          {tab === 'slides' ? (
            <CoachingSlidesPanel
              isEnglishCopy={isEnglishCopy}
              onboardingReady={onboardingReady}
              onReturnToPlan={() => setTabAndHash('today')}
              onStepJustCompleted={(dayId, status) =>
                void handleSlideStepJustCompleted(dayId, status)
              }
            />
          ) : null}
          {tab === 'messages' ? (
            <CoachingMessagesPanel
              isEnglishCopy={isEnglishCopy}
              locale={audienceLocale}
              onboardingReady={onboardingReady}
            />
          ) : null}
        </div>
      )}
      {allowed && balloon ? (
        <CoachingBalloon
          assignment={balloon}
          onClose={() => setBalloon(null)}
          onError={() => (balloon.review ? setReviewError : setReportError)(t('report.submitFailed'))}
          onCleared={async () => {
            await loadTodayStructure();
            if (selectedDayId) setTasks(await fetchCoachingDayTasks(selectedDayId));
            if (balloon.review && selectedCycle) await loadReviewForCycle(selectedCycle.id);
          }}
        />
      ) : null}
      {allowed && !balloon && celebration ? (
        <CoachingStepCelebrationModal
          stepNumber={celebration.stepNumber}
          completionStatus={celebration.completionStatus}
          isEnglishCopy={isEnglishCopy}
          locale={audienceLocale}
          onFinish={handleFinishPracticeFromCelebration}
          onContinuePractice={handleContinuePracticeFromCelebration}
        />
      ) : null}
    </div>
  );
};

export default CoachingPage;
