import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import {
  FaBars,
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaGamepad,
  FaLock,
  FaTimes,
} from 'react-icons/fa';
import {
  completeCoachingSlide,
  fetchCoachingDayTaskContext,
  fetchCoachingGlobalSlideAudience,
  fetchCoachingSlideCatalog,
  fetchCoachingSlideDetail,
  skipCoachingSlideEmbeddedTask,
  submitCoachingSlideQuestionnaire,
  submitCoachingSlideQuiz,
  updateCoachingSlideCourseAudience,
  type CoachingCompletionStatus,
  type CoachingDayTaskContext,
  type CoachingSlideCatalogAudience,
  type CoachingSlideCourseWithSlides,
  type CoachingSlideDetail,
  type CoachingSlideQuestionnaireSubmitResult,
  type CoachingSlideQuizSubmitResult,
  type CoachingSlideSummary,
} from '@/platform/supabaseCoachingHub';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import { parseBalloonConfig } from '@/platform/balloonLongTone';
import { CoachingBalloon, type BalloonAssignment } from './CoachingBalloon';
import {
  resolveCatalogEffectiveAudience,
  resolveCourseEffectiveAudience,
} from '@/utils/coachingAccess';
import { coachingSlideAssignmentNotice } from '@/utils/coachingPlanLayout';
import {
  coachingSlideStatus,
  resolveCoachingTaskCompletionStatus,
  type CoachingSlideStatus,
} from '@/utils/coachingProgression';
import {
  buildCoachingSlideEmbeddedTaskLaunchHash,
  coachingTargetRankBadgeText,
  coachingTaskTypeLabel,
  parseCoachingSlideEmbeddedGameTaskBlock,
  resolveCoachingTaskTargetRank,
  type CoachingSlideEmbeddedGameTaskBlock,
} from '@/utils/coachingTaskLaunch';
import { resolveCoachingSlideImageCopy } from '@/utils/coachingSlideImage';
import {
  groupCoachingCourses,
  resolveCoachingCourseDisplay,
} from '@/utils/coachingCourseGroups';
import { LinkedText } from '@/components/ui/LinkedText';
import { cn } from '@/utils/cn';

interface CoachingSlidesPanelProps {
  readonly isEnglishCopy: boolean;
  readonly onboardingReady?: boolean;
  readonly onReturnToPlan?: () => void;
  readonly onStepJustCompleted?: (dayId: string, completionStatus: CoachingCompletionStatus) => void;
}

type SlideViewMode = 'courses' | 'course' | 'slide';

const readSlideRouteParams = (): { slideId: string | null; coachingTaskId: string | null } => {
  const params = getAppRouteSearchParams(window.location);
  return {
    slideId: params.get('slideId'),
    coachingTaskId: params.get('coachingTaskId'),
  };
};

const isSafeMediaUrl = (url: string): boolean =>
  url.startsWith('https://') || url.startsWith('/');

const resolveSlideObjectField = (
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

const CoachingSlidesPanel: React.FC<CoachingSlidesPanelProps> = ({
  isEnglishCopy,
  onboardingReady = true,
  onReturnToPlan,
  onStepJustCompleted,
}) => {
  const isAdmin = useAuthStore((state) => state.profile?.isAdmin === true);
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
  const { t } = useTranslation(audienceLocale, 'coaching');
  const location = useLocation();

  const [catalog, setCatalog] = useState<CoachingSlideCourseWithSlides[]>([]);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [globalAudience, setGlobalAudience] = useState<CoachingSlideCatalogAudience | null>(null);
  const [audienceBusyCourseIds, setAudienceBusyCourseIds] = useState<ReadonlySet<string>>(
    () => new Set<string>(),
  );
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [view, setView] = useState<SlideViewMode>('courses');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    () => readSlideRouteParams().coachingTaskId,
  );
  const [activeTaskContext, setActiveTaskContext] = useState<CoachingDayTaskContext | null>(null);
  const [detail, setDetail] = useState<CoachingSlideDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const slideRequestSeqRef = useRef(0);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<CoachingSlideQuizSubmitResult | null>(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  const [questionnaireAnswers, setQuestionnaireAnswers] = useState<Record<string, string | string[]>>({});
  const [questionnaireResult, setQuestionnaireResult] =
    useState<CoachingSlideQuestionnaireSubmitResult | null>(null);
  const [questionnaireBusy, setQuestionnaireBusy] = useState(false);
  const [questionnaireError, setQuestionnaireError] = useState<string | null>(null);

  const [completeBusy, setCompleteBusy] = useState(false);
  const [completeError, setCompleteError] = useState<string | null>(null);
  const [completedByButton, setCompletedByButton] = useState(false);
  const [lastCompletionStatus, setLastCompletionStatus] =
    useState<CoachingCompletionStatus | null>(null);
  const [skipEmbeddedBusyId, setSkipEmbeddedBusyId] = useState<string | null>(null);
  const [embeddedError, setEmbeddedError] = useState<string | null>(null);
  const [embeddedBalloon, setEmbeddedBalloon] = useState<{
    readonly assignment: BalloonAssignment;
    readonly slideId: string;
    readonly coachingTaskId: string | null;
  } | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedCourseIds, setExpandedCourseIds] = useState<Record<string, boolean>>({});
  const [zoomImage, setZoomImage] = useState<{ url: string; caption: string } | null>(null);

  const getSlideStatus = useCallback(
    (
      slide: CoachingSlideSummary,
      entry: CoachingSlideCourseWithSlides,
    ): CoachingSlideStatus =>
      coachingSlideStatus(
        {
          slideId: slide.id,
          orderIndex: slide.order_index,
          isCleared: slide.is_cleared,
          completionStatus: slide.completion_status,
          isDirectlyUnlocked: slide.is_directly_unlocked,
          isOnboardingDefault: slide.is_onboarding_default,
        },
        entry.slides.map((row) => ({
          slideId: row.id,
          orderIndex: row.order_index,
          isCleared: row.is_cleared,
          completionStatus: row.completion_status,
          isDirectlyUnlocked: row.is_directly_unlocked,
          isOnboardingDefault: row.is_onboarding_default,
        })),
        entry.max_unlocked_order,
        { isAdmin, allowsDefaultUnlock: entry.allowsDefaultUnlock },
      ),
    [isAdmin],
  );

  const openSlideById = useCallback(
    async (
      courseId: string | null,
      slideId: string,
      options?: { readonly taskId?: string | null },
    ): Promise<void> => {
      const requestSeq = slideRequestSeqRef.current + 1;
      slideRequestSeqRef.current = requestSeq;
      const nextTaskId = options?.taskId ?? null;
      setSelectedCourseId(courseId);
      setActiveSlideId(slideId);
      setDetail(null);
      setDetailError(null);
      setView('slide');
      if (courseId) {
        setExpandedCourseIds((prev) => ({ ...prev, [courseId]: true }));
      }
      setMenuOpen(false);
      setAnswers({});
      setQuizResult(null);
      setQuizError(null);
      setQuestionnaireAnswers({});
      setQuestionnaireResult(null);
      setQuestionnaireError(null);
      setCompleteError(null);
      setCompletedByButton(false);
      setLastCompletionStatus(null);
      setEmbeddedError(null);
      setEmbeddedBalloon(null);
      setActiveTaskId(nextTaskId);
      if (!nextTaskId) {
        setActiveTaskContext(null);
      }
      setLoadingDetail(true);
      try {
        const [loadedDetail, loadedTaskContext] = await Promise.all([
          fetchCoachingSlideDetail(slideId, nextTaskId),
          nextTaskId ? fetchCoachingDayTaskContext(nextTaskId) : Promise.resolve(null),
        ]);
        if (requestSeq !== slideRequestSeqRef.current) {
          return;
        }
        setDetail(loadedDetail);
        if (!courseId && loadedDetail.course_id) {
          setSelectedCourseId(loadedDetail.course_id);
        }
        setActiveTaskContext(loadedTaskContext);
      } catch {
        if (requestSeq === slideRequestSeqRef.current) {
          setDetailError(
            t('slides.loadFailed'),
          );
        }
      } finally {
        if (requestSeq === slideRequestSeqRef.current) {
          setLoadingDetail(false);
        }
      }
    },
    [isEnglishCopy],
  );

  const refreshCatalog = useCallback(async (): Promise<CoachingSlideCourseWithSlides[]> => {
    const loaded = await fetchCoachingSlideCatalog();
    setCatalog(loaded);
    return loaded;
  }, []);

  useEffect(() => {
    if (!onboardingReady) {
      return;
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setCatalogError(null);
      try {
        const loaded = await fetchCoachingSlideCatalog();
        if (cancelled) {
          return;
        }
        setCatalog(loaded);
        const { slideId, coachingTaskId } = readSlideRouteParams();
        if (slideId) {
          const foundCourse = loaded.find((entry) =>
            entry.slides.some((slide) => slide.id === slideId),
          );
          if (foundCourse || coachingTaskId) {
            await openSlideById(foundCourse?.course.id ?? null, slideId, { taskId: coachingTaskId });
            return;
          }
        }
        if (loaded[0]) {
          setExpandedCourseIds({ [loaded[0].course.id]: true });
        }
      } catch {
        if (!cancelled) {
          setCatalogError(
            t('slides.coursesLoadFailed'),
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isEnglishCopy, onboardingReady, openSlideById]);

  useEffect(() => {
    if (!isAdmin) {
      return;
    }
    let cancelled = false;
    void fetchCoachingGlobalSlideAudience()
      .then((audience) => {
        if (!cancelled) {
          setGlobalAudience(audience);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setGlobalAudience('admins_only');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  const handleCourseAudienceChange = async (courseId: string, rawValue: string): Promise<void> => {
    const next: CoachingSlideCatalogAudience | null =
      rawValue === 'admins_only' || rawValue === 'subscribers' ? rawValue : null;
    setAudienceBusyCourseIds((prev) => new Set(prev).add(courseId));
    setAudienceError(null);
    try {
      await updateCoachingSlideCourseAudience(courseId, next);
      setCatalog((prev) =>
        prev.map((entry) =>
          entry.course.id === courseId
            ? { ...entry, course: { ...entry.course, audience: next } }
            : entry,
        ),
      );
    } catch {
      setAudienceError(
        t('slides.audienceUpdateFailed'),
      );
    } finally {
      setAudienceBusyCourseIds((prev) => {
        const nextIds = new Set(prev);
        nextIds.delete(courseId);
        return nextIds;
      });
    }
  };

  useEffect(() => {
    const syncFromRoute = (): void => {
      const { slideId, coachingTaskId } = readSlideRouteParams();
      if (!slideId) {
        return;
      }
      if (slideId === activeSlideId && coachingTaskId === activeTaskId && view === 'slide') {
        return;
      }
      const foundCourse = catalog.find((entry) =>
        entry.slides.some((slide) => slide.id === slideId),
      );
      if (foundCourse || coachingTaskId) {
        void openSlideById(foundCourse?.course.id ?? null, slideId, { taskId: coachingTaskId });
      }
    };
    syncFromRoute();
    window.addEventListener('hashchange', syncFromRoute);
    return () => window.removeEventListener('hashchange', syncFromRoute);
  }, [activeSlideId, activeTaskId, catalog, location.hash, location.search, openSlideById, view]);

  useEffect(() => {
    if (!menuOpen && !zoomImage) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setZoomImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, zoomImage]);

  const selectedCourseEntry = useMemo(
    () => catalog.find((entry) => entry.course.id === selectedCourseId) ?? null,
    [catalog, selectedCourseId],
  );

  const groupedCatalog = useMemo(
    () =>
      groupCoachingCourses(catalog, (entry) => ({
        title: resolveSlideObjectField(entry.course, 'title', audienceLocale),
        category: resolveSlideObjectField(entry.course, 'category', audienceLocale),
      })),
    [catalog, audienceLocale],
  );

  const selectedCourseDisplay = useMemo(() => {
    if (!selectedCourseEntry) {
      return null;
    }
    return resolveCoachingCourseDisplay({
      title: resolveSlideObjectField(selectedCourseEntry.course, 'title', audienceLocale),
      category: resolveSlideObjectField(selectedCourseEntry.course, 'category', audienceLocale),
    });
  }, [selectedCourseEntry, audienceLocale]);

  const activeSlideSummary = useMemo(
    () =>
      selectedCourseEntry?.slides.find((slide) => slide.id === activeSlideId) ?? null,
    [selectedCourseEntry, activeSlideId],
  );

  const adjacentSlides = useMemo(() => {
    if (!selectedCourseEntry || !activeSlideSummary) {
      return { prev: null, next: null, prevLocked: false, nextLocked: false };
    }
    const list = selectedCourseEntry.slides;
    const idx = list.findIndex((slide) => slide.id === activeSlideSummary.id);
    const prev = idx > 0 ? list[idx - 1] : null;
    const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
    const prevStatus = prev
      ? getSlideStatus(prev, selectedCourseEntry)
      : 'locked';
    const nextStatus = next
      ? getSlideStatus(next, selectedCourseEntry)
      : 'locked';
    return {
      prev,
      next,
      prevLocked: prev !== null && prevStatus === 'locked',
      nextLocked: next !== null && nextStatus === 'locked',
    };
  }, [selectedCourseEntry, activeSlideSummary, getSlideStatus]);

  const openCourse = (courseId: string): void => {
    slideRequestSeqRef.current += 1;
    setEmbeddedBalloon(null);
    setSelectedCourseId(courseId);
    setActiveSlideId(null);
    setActiveTaskId(null);
    setActiveTaskContext(null);
    setDetail(null);
    setDetailError(null);
    setView('course');
    setExpandedCourseIds((prev) => ({ ...prev, [courseId]: true }));
    setMenuOpen(false);
  };

  const openCoursesHome = (): void => {
    slideRequestSeqRef.current += 1;
    setEmbeddedBalloon(null);
    setView('courses');
    setActiveSlideId(null);
    setActiveTaskId(null);
    setActiveTaskContext(null);
    setDetail(null);
    setDetailError(null);
    setMenuOpen(false);
  };

  const handleGradeQuiz = async (): Promise<void> => {
    if (!activeSlideId || !detail) {
      return;
    }
    const questions = detail.quiz_questions ?? [];
    const unanswered = questions.filter((question) => !answers[question.id]);
    if (unanswered.length > 0) {
      setQuizError(
        t('slides.quizSelectAllError'),
      );
      return;
    }
    setQuizBusy(true);
    setQuizError(null);
    try {
      const result = await submitCoachingSlideQuiz(activeSlideId, answers, activeTaskId, false);
      setQuizResult(result);
      if (result.cleared) {
        const nextStatus = result.completion_status ?? 'full';
        setLastCompletionStatus(nextStatus);
        setActiveTaskContext((prev) =>
          prev
            ? {
                ...prev,
                is_completed: true,
                clear_source: nextStatus === 'partial' ? 'partial' : 'play',
              }
            : prev,
        );
        await refreshCatalog();
        if (result.day_just_completed && activeTaskContext?.day_id && onStepJustCompleted) {
          onStepJustCompleted(
            activeTaskContext.day_id,
            result.day_completion_status ?? nextStatus,
          );
        }
      }
    } catch {
      setQuizError(
        t('slides.gradeFailed'),
      );
    } finally {
      setQuizBusy(false);
    }
  };

  const handleMarkClearedAnyway = async (): Promise<void> => {
    if (!activeSlideId) {
      return;
    }
    setQuizBusy(true);
    setQuizError(null);
    try {
      const result = await submitCoachingSlideQuiz(activeSlideId, answers, activeTaskId, true);
      setQuizResult(result);
      if (result.cleared) {
        const nextStatus = result.completion_status ?? 'full';
        setLastCompletionStatus(nextStatus);
        setActiveTaskContext((prev) =>
          prev
            ? {
                ...prev,
                is_completed: true,
                clear_source: nextStatus === 'partial' ? 'partial' : 'play',
              }
            : prev,
        );
        if (result.day_just_completed && activeTaskContext?.day_id && onStepJustCompleted) {
          onStepJustCompleted(
            activeTaskContext.day_id,
            result.day_completion_status ?? nextStatus,
          );
        }
      }
      await refreshCatalog();
    } catch {
      setQuizError(
        t('slides.markClearedFailed'),
      );
    } finally {
      setQuizBusy(false);
    }
  };

  const handleRetryQuiz = (): void => {
    setAnswers({});
    setQuizResult(null);
    setQuizError(null);
  };

  const handleSubmitQuestionnaire = async (): Promise<void> => {
    if (!activeSlideId || !detail) {
      return;
    }
    const qList = detail.questionnaire_questions ?? [];
    for (const q of qList) {
      if (!q.required) {
        continue;
      }
      const val = questionnaireAnswers[q.id];
      const missing =
        q.type === 'multi_choice'
          ? !Array.isArray(val) || val.length === 0
          : typeof val !== 'string' || val.trim().length === 0;
      if (missing) {
        setQuestionnaireError(
          t('slides.questionnaireRequiredError'),
        );
        return;
      }
    }
    setQuestionnaireBusy(true);
    setQuestionnaireError(null);
    try {
      const result = await submitCoachingSlideQuestionnaire(
        activeSlideId,
        questionnaireAnswers,
        activeTaskId,
      );
      setQuestionnaireResult(result);
      if (result.cleared) {
        const nextStatus = result.completion_status ?? 'full';
        setLastCompletionStatus(nextStatus);
        setActiveTaskContext((prev) =>
          prev
            ? {
                ...prev,
                is_completed: true,
                clear_source: nextStatus === 'partial' ? 'partial' : 'play',
              }
            : prev,
        );
        if (result.day_just_completed && activeTaskContext?.day_id && onStepJustCompleted) {
          onStepJustCompleted(
            activeTaskContext.day_id,
            result.day_completion_status ?? nextStatus,
          );
        }
      }
      const refreshedDetail = await fetchCoachingSlideDetail(activeSlideId, activeTaskId);
      setDetail(refreshedDetail);
      await refreshCatalog();
    } catch {
      setQuestionnaireError(
        t('slides.questionnaireSubmitFailed'),
      );
    } finally {
      setQuestionnaireBusy(false);
    }
  };

  const handleCompleteSlide = async (): Promise<void> => {
    if (!activeSlideId) {
      return;
    }
    setCompleteBusy(true);
    setCompleteError(null);
    try {
      const result = await completeCoachingSlide(activeSlideId, activeTaskId);
      if (result.cleared) {
        const nextStatus = result.completion_status ?? 'full';
        setCompletedByButton(true);
        setLastCompletionStatus(nextStatus);
        setActiveTaskContext((prev) =>
          prev
            ? {
                ...prev,
                is_completed: true,
                clear_source: nextStatus === 'partial' ? 'partial' : 'play',
              }
            : prev,
        );
        const refreshedDetail = await fetchCoachingSlideDetail(activeSlideId, activeTaskId);
        setDetail(refreshedDetail);
        await refreshCatalog();
        if (result.day_just_completed && activeTaskContext?.day_id && onStepJustCompleted) {
          onStepJustCompleted(
            activeTaskContext.day_id,
            result.day_completion_status ?? nextStatus,
          );
        }
      } else if (result.reason === 'embedded_tasks_incomplete') {
        setCompleteError(
          t('slides.completeNeedEmbedded', { count: result.remaining_embedded_count }),
        );
      } else if (result.reason === 'questionnaire_required') {
        setCompleteError(
          t('slides.completeNeedQuestionnaire'),
        );
      } else if (result.reason === 'quiz_required') {
        setCompleteError(
          t('slides.completeNeedQuiz'),
        );
      } else {
        setCompleteError(
          t('slides.completeFailed'),
        );
      }
    } catch {
      setCompleteError(
        t('slides.completeFailed'),
      );
    } finally {
      setCompleteBusy(false);
    }
  };

  const handleLaunchEmbeddedGameTask = (block: CoachingSlideEmbeddedGameTaskBlock): void => {
    if (!activeSlideId) {
      return;
    }
    if (block.taskType === 'training' && block.launchConfig.miniGame === 'balloon_long_tone') {
      const config = parseBalloonConfig(block.launchConfig);
      if (!config) {
        setEmbeddedError(t('common.loadError'));
        return;
      }
      setEmbeddedError(null);
      const query = new URLSearchParams({
        slideId: activeSlideId,
        slideBlockId: block.id,
        ...(activeTaskId ? { coachingTaskId: activeTaskId } : {}),
      }).toString();
      setEmbeddedBalloon({
        assignment: { config, query, review: false },
        slideId: activeSlideId,
        coachingTaskId: activeTaskId,
      });
      return;
    }
    const hash = buildCoachingSlideEmbeddedTaskLaunchHash({
      slideId: activeSlideId,
      block,
      coachingTaskId: activeTaskId,
    });
    if (hash) {
      window.location.hash = hash;
    }
  };

  const handleEmbeddedBalloonCleared = async (
    slideId: string,
    coachingTaskId: string | null,
  ): Promise<void> => {
    const requestSeq = slideRequestSeqRef.current;
    const [refreshedDetail, refreshedTaskContext] = await Promise.all([
      fetchCoachingSlideDetail(slideId, coachingTaskId),
      coachingTaskId ? fetchCoachingDayTaskContext(coachingTaskId) : Promise.resolve(null),
    ]);
    if (requestSeq === slideRequestSeqRef.current) {
      setDetail(refreshedDetail);
      if (coachingTaskId) {
        setActiveTaskContext(refreshedTaskContext);
      }
    }
    await refreshCatalog();
  };

  const handleSkipEmbeddedGameTask = async (
    block: CoachingSlideEmbeddedGameTaskBlock,
  ): Promise<void> => {
    if (!activeSlideId) {
      return;
    }
    setSkipEmbeddedBusyId(block.id);
    setEmbeddedError(null);
    try {
      await skipCoachingSlideEmbeddedTask(activeSlideId, block.id, activeTaskId);
      const refreshedDetail = await fetchCoachingSlideDetail(activeSlideId, activeTaskId);
      setDetail(refreshedDetail);
      await refreshCatalog();
    } catch {
      setEmbeddedError(
        t('plan.skipFailed'),
      );
    } finally {
      setSkipEmbeddedBusyId(null);
    }
  };

  const toggleMultiChoice = (questionId: string, optionId: string): void => {
    setQuestionnaireAnswers((prev) => {
      const current = Array.isArray(prev[questionId]) ? prev[questionId] : [];
      const next = current.includes(optionId)
        ? current.filter((item) => item !== optionId)
        : [...current, optionId];
      return { ...prev, [questionId]: next };
    });
  };

  const toggleCourseAccordion = (courseId: string): void => {
    setExpandedCourseIds((prev) => ({ ...prev, [courseId]: !prev[courseId] }));
  };

  if (loading) {
    return (
      <p className="text-gray-400 max-w-4xl mx-auto">
        {t('slides.loading')}
      </p>
    );
  }

  if (catalog.length === 0 && view !== 'slide') {
    return (
      <p className="text-gray-400 max-w-4xl mx-auto">
        {t('slides.noCourses')}
      </p>
    );
  }

  const questions = detail?.quiz_questions ?? [];
  const questionnaireQuestions = detail?.questionnaire_questions ?? [];
  const completedEmbeddedSet = new Set(detail?.completed_embedded_task_ids ?? []);
  const fullCompletedEmbeddedSet = new Set(
    detail?.full_completed_embedded_task_ids ?? detail?.completed_embedded_task_ids ?? [],
  );
  const skippedEmbeddedSet = new Set(detail?.skipped_embedded_task_ids ?? []);
  const embeddedGameBlocks = (detail?.blocks ?? [])
    .map((block) => parseCoachingSlideEmbeddedGameTaskBlock(block))
    .filter((block): block is CoachingSlideEmbeddedGameTaskBlock => block !== null);
  const embeddedTotalCount = detail?.embedded_tasks_total_count ?? embeddedGameBlocks.length;
  const embeddedCompletedCount =
    detail?.embedded_tasks_completed_count ??
    embeddedGameBlocks.filter((block) => completedEmbeddedSet.has(block.id)).length;
  const embeddedFullCompletedCount =
    detail?.embedded_tasks_full_completed_count ??
    embeddedGameBlocks.filter((block) => fullCompletedEmbeddedSet.has(block.id)).length;
  const embeddedEffectiveRequiredCount =
    detail?.embedded_tasks_effective_required_count ??
    (embeddedTotalCount === 0
      ? 0
      : detail?.embedded_tasks_required_count == null
        ? embeddedTotalCount
        : Math.min(detail.embedded_tasks_required_count, embeddedTotalCount));
  const embeddedTasksSatisfied =
    detail?.embedded_tasks_satisfied ??
    embeddedCompletedCount >= embeddedEffectiveRequiredCount;
  const embeddedTasksFullySatisfied =
    detail?.embedded_tasks_fully_satisfied ??
    embeddedFullCompletedCount >= embeddedEffectiveRequiredCount;
  const remainingEmbeddedCount = Math.max(
    embeddedEffectiveRequiredCount - embeddedCompletedCount,
    0,
  );
  const taskCompletionStatus: CoachingCompletionStatus =
    activeTaskId === null
      ? 'incomplete'
      : lastCompletionStatus !== null
        ? lastCompletionStatus
        : activeTaskContext
          ? resolveCoachingTaskCompletionStatus({
              is_completed: activeTaskContext.is_completed,
              clear_source: activeTaskContext.clear_source,
            })
          : completedByButton || quizResult?.cleared === true || questionnaireResult?.cleared === true
            ? 'full'
            : 'incomplete';
  const coachingTaskCleared = activeTaskId !== null && taskCompletionStatus !== 'incomplete';
  const currentCompletionStatus: CoachingCompletionStatus =
    activeTaskId !== null
      ? taskCompletionStatus
      : lastCompletionStatus ??
        detail?.slide_completion_status ??
        activeSlideSummary?.completion_status ??
        (activeSlideSummary?.is_cleared === true ? 'full' : 'incomplete');
  const isCurrentCleared = currentCompletionStatus !== 'incomplete';

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* 上部ナビゲーションバー（パンくず + 右アコーディオンメニューボタン） */}
      <nav
        aria-label={t('slides.navAria')}
        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-800/90 px-3 py-2.5"
      >
        <ol className="flex flex-wrap items-center gap-1.5 text-sm min-w-0">
          <li>
            <button
              type="button"
              onClick={openCoursesHome}
              className={cn(
                'px-2 py-1 rounded-md transition-colors',
                view === 'courses'
                  ? 'font-bold text-emerald-300 bg-emerald-950/60'
                  : 'text-gray-300 hover:text-white hover:bg-slate-700/70',
              )}
            >
              {t('slides.courses')}
            </button>
          </li>
          {selectedCourseEntry && view !== 'courses' ? (
            <>
              <li className="text-gray-500" aria-hidden>
                <FaChevronRight className="text-[10px]" />
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => openCourse(selectedCourseEntry.course.id)}
                  className={cn(
                    'px-2 py-1 rounded-md transition-colors truncate max-w-[180px] sm:max-w-[260px]',
                    view === 'course'
                      ? 'font-bold text-emerald-300 bg-emerald-950/60'
                      : 'text-gray-300 hover:text-white hover:bg-slate-700/70',
                  )}
                >
                  {selectedCourseDisplay?.compactTitle ??
                    resolveSlideObjectField(selectedCourseEntry.course, 'title', audienceLocale)}
                </button>
              </li>
            </>
          ) : null}
          {view === 'slide' && (activeSlideSummary || detail?.title) ? (
            <>
              <li className="text-gray-500" aria-hidden>
                <FaChevronRight className="text-[10px]" />
              </li>
              <li className="px-2 py-1 rounded-md font-bold text-emerald-300 bg-emerald-950/60 flex items-center gap-1.5 max-w-[200px] sm:max-w-[340px] lg:max-w-[480px]">
                <span className="shrink-0">
                  #{activeSlideSummary?.order_index ?? detail?.order_index ?? ''}
                </span>
                <span className="hidden sm:inline truncate">
                  {resolveLocalizedRecordField(
                    {
                      title: activeSlideSummary?.title ?? detail?.title ?? '',
                      title_en: activeSlideSummary?.title_en ?? detail?.title_en ?? '',
                      i18n: activeSlideSummary?.i18n ?? detail?.i18n ?? null,
                    },
                    'title',
                    audienceLocale,
                  )}
                </span>
              </li>
            </>
          ) : null}
        </ol>

        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-600 bg-slate-900/70 hover:bg-slate-700 text-xs sm:text-sm font-semibold text-gray-200 transition-colors"
        >
          <FaBars aria-hidden />
          <span>{t('slides.courseMenu')}</span>
        </button>
      </nav>

      {catalogError ? (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
          {catalogError}
        </div>
      ) : null}

      {/* 階層1: コース一覧 */}
      {view === 'courses' && !catalogError ? (
        <div className="space-y-6">
          {isAdmin ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-300">
              {globalAudience !== null ? (
              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-600">
                {resolveCatalogEffectiveAudience({
                  courses: catalog.map((entry) => ({
                    isPublished: entry.course.is_published,
                    audience: entry.course.audience,
                  })),
                  globalAudience,
                }) === 'subscribers'
                  ? t('slides.menuMembers') : t('slides.menuAdmins')}
              </span>
              ) : null}
              {audienceError ? <span className="text-rose-300">{audienceError}</span> : null}
            </div>
          ) : null}

          {groupedCatalog.map((group) => {
            const groupTotalSlides = group.items.reduce(
              (sum, { item }) => sum + item.slides.length,
              0,
            );
            const groupClearedSlides = group.items.reduce(
              (sum, { item }) =>
                sum + item.slides.filter((slide) => slide.is_cleared).length,
              0,
            );
            return (
              <section key={group.key} className="space-y-2.5">
                {group.category ? (
                  <header className="flex items-center justify-between gap-3 px-0.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-4 w-1 rounded-full bg-emerald-400 shrink-0"
                        aria-hidden
                      />
                      <h2 className="text-sm sm:text-base font-bold text-slate-100 truncate">
                        {group.category}
                      </h2>
                    </div>
                    <span className="shrink-0 text-xs font-medium text-slate-400 tabular-nums">
                      {group.items.length === 1 ? t('slides.groupProgressSingular', { cleared: groupClearedSlides, total: groupTotalSlides }) : t('slides.groupProgress', { courses: group.items.length, cleared: groupClearedSlides, total: groupTotalSlides })}
                    </span>
                  </header>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-2">
                  {group.items.map(({ item: entry, display }) => {
                    const totalCount = entry.slides.length;
                    const fullClearedCount = entry.slides.filter(
                      (slide) => slide.is_cleared && slide.completion_status !== 'partial',
                    ).length;
                    const partialClearedCount = entry.slides.filter(
                      (slide) => slide.is_cleared && slide.completion_status === 'partial',
                    ).length;
                    const clearedCount = fullClearedCount + partialClearedCount;
                    const accessibleCount = entry.slides.filter(
                      (slide) => getSlideStatus(slide, entry) !== 'locked',
                    ).length;
                    const progressPercent =
                      totalCount > 0 ? Math.round((clearedCount / totalCount) * 100) : 0;
                    const isCourseCompleted = totalCount > 0 && clearedCount >= totalCount;

                    return (
                      <div
                        key={entry.course.id}
                        className={cn(
                          'rounded-xl border-2 bg-slate-800/80 transition-colors flex flex-col',
                          isCourseCompleted
                            ? 'border-emerald-400/70 hover:border-emerald-300'
                            : 'border-slate-500 hover:border-emerald-300 hover:bg-slate-800',
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => openCourse(entry.course.id)}
                          className="w-full flex-1 text-left p-4 flex flex-col justify-between gap-3 cursor-pointer active:scale-[0.99]"
                        >
                          <div className="space-y-2">
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex items-start gap-2.5 min-w-0">
                                {display.number ? (
                                  <span
                                    className={cn(
                                      'mt-0.5 inline-flex h-6 min-w-6 px-1.5 items-center justify-center rounded-md text-xs font-extrabold tabular-nums shrink-0 border',
                                      isCourseCompleted
                                        ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-300'
                                        : 'bg-slate-900/90 border-slate-600 text-slate-200',
                                    )}
                                  >
                                    {display.number}
                                  </span>
                                ) : null}
                                <h3 className="text-base font-bold text-white leading-snug">
                                  {display.shortTitle}
                                </h3>
                              </div>
                              <span className="shrink-0 rounded-md border border-emerald-300/70 bg-emerald-600/80 px-2.5 py-1 text-[11px] font-bold text-white">
                                {t('slides.open')}
                              </span>
                            </div>
                            {(() => {
                              const courseDescription = resolveSlideObjectField(
                                entry.course,
                                'description',
                                audienceLocale,
                              );
                              return courseDescription ? (
                                <p className="text-xs text-gray-300/90 line-clamp-2 whitespace-pre-line leading-relaxed">
                                  {courseDescription}
                                </p>
                              ) : null;
                            })()}
                          </div>

                          <div className="space-y-2">
                            {totalCount > 0 ? (
                              <div className="h-1.5 w-full rounded-full bg-slate-900/90 overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-400/85 transition-[width]"
                                  style={{ width: `${progressPercent}%` }}
                                />
                              </div>
                            ) : null}
                            <div className="flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold tabular-nums">
                                {t('slides.clearedProgressSpaced', { cleared: clearedCount, total: totalCount })}
                              </span>
                              {partialClearedCount > 0 ? (
                                <span className="px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-500/40 text-amber-200 font-semibold tabular-nums">
                                  {t('slides.partialProgressCount', { count: partialClearedCount })}
                                </span>
                              ) : null}
                              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-600 text-gray-300 tabular-nums">
                                {accessibleCount > 0
                                  ? t('slides.availableProgressSpaced', { accessible: accessibleCount, total: totalCount }) : t('slides.locked')}
                              </span>
                            </div>
                          </div>
                        </button>
                        {isAdmin ? (
                          <div className="flex flex-wrap items-center gap-2 border-t border-slate-700 px-4 py-2 text-xs text-gray-300">
                            <select
                              value={entry.course.audience ?? ''}
                              disabled={audienceBusyCourseIds.has(entry.course.id)}
                              onChange={(event) => {
                                void handleCourseAudienceChange(entry.course.id, event.target.value);
                              }}
                              aria-label={t('slides.courseAudienceAria')}
                              className="rounded-md border border-slate-600 bg-slate-900 px-2 py-1 text-gray-100"
                            >
                              <option value="">{t('slides.audienceInherit')}</option>
                              <option value="admins_only">{t('slides.audienceAdminsOnly')}</option>
                              <option value="subscribers">{t('slides.audienceMembers')}</option>
                            </select>
                            {globalAudience !== null ? (
                              <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-600">
                                {resolveCourseEffectiveAudience({
                                  courseAudience: entry.course.audience,
                                  globalAudience,
                                }) === 'subscribers'
                                  ? t('slides.effectiveMembers') : t('slides.effectiveAdmins')}
                              </span>
                            ) : null}
                            {entry.course.slug === 'onboarding-questionnaire' ? (
                              <span className="text-amber-200">
                                {t('slides.onboardingException')}
                              </span>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {/* 階層2: コース内スライド番号一覧 */}
      {view === 'course' && selectedCourseEntry ? (
        <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4 space-y-4">
          <div className="space-y-1">
            {selectedCourseDisplay?.category ? (
              <span className="inline-flex items-center rounded-full border border-emerald-500/35 bg-emerald-950/50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">
                {selectedCourseDisplay.category}
              </span>
            ) : null}
            <h2 className="text-lg font-bold text-white">
              {selectedCourseDisplay?.compactTitle ??
                resolveSlideObjectField(selectedCourseEntry.course, 'title', audienceLocale)}
            </h2>
            {(() => {
              const courseDescription = resolveSlideObjectField(
                selectedCourseEntry.course,
                'description',
                audienceLocale,
              );
              return courseDescription ? (
                <p className="text-sm text-gray-300 mt-1 whitespace-pre-line">
                  {courseDescription}
                </p>
              ) : null;
            })()}
          </div>

          {selectedCourseEntry.slides.length === 0 ? (
            <p className="text-sm text-gray-400">
              {t('slides.noSlidesInCourse')}
            </p>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {selectedCourseEntry.slides.map((slide) => {
                const status = getSlideStatus(slide, selectedCourseEntry);
                const locked = status === 'locked';
                return (
                  <li key={slide.id}>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => void openSlideById(selectedCourseEntry.course.id, slide.id)}
                      className={cn(
                        'w-full text-left rounded-xl border-2 p-3.5 transition-colors flex items-center gap-3',
                        locked
                          ? 'border-slate-700/70 bg-slate-900/40 opacity-50 cursor-not-allowed'
                          : 'border-slate-400/80 bg-slate-900/60 hover:border-emerald-300 hover:bg-slate-900 cursor-pointer active:scale-[0.99]',
                      )}
                    >
                      <span
                        className={cn(
                          'w-9 h-9 rounded-lg flex items-center justify-center text-sm font-extrabold shrink-0',
                          status === 'cleared'
                            ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
                            : status === 'partial'
                              ? 'bg-amber-600/25 text-amber-200 border border-amber-500/50'
                              : status === 'unlocked'
                                ? 'bg-slate-800 text-white border border-slate-500'
                                : 'bg-slate-800/60 text-gray-500 border border-slate-700',
                        )}
                      >
                        #{slide.order_index}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-white truncate">
                          {resolveSlideObjectField(slide, 'title', audienceLocale)}
                        </p>
                        <p className="text-xs mt-0.5 text-gray-400">
                          {status === 'cleared'
                            ? t('slides.statusFullAria') : status === 'partial' ? t('slides.statusPartialAria') : status === 'unlocked' ? t('slides.available') : t('readOnly.locked')}
                        </p>
                      </div>
                      {status === 'cleared' ? (
                        <span
                          className="text-emerald-400 font-extrabold text-base shrink-0"
                          aria-label={t('schedule.cleared')}
                        >
                          ○
                        </span>
                      ) : status === 'partial' ? (
                        <span
                          className="text-amber-300 font-extrabold text-base shrink-0"
                          aria-label={t('schedule.partial')}
                        >
                          △
                        </span>
                      ) : locked ? (
                        <span className="inline-flex items-center gap-1 shrink-0 text-slate-400 text-xs font-semibold">
                          <FaLock aria-hidden />
                          {t('readOnly.locked')}
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-md border border-emerald-300/70 bg-emerald-600/80 px-2.5 py-1 text-[11px] font-bold text-white">
                          {t('slides.open')}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}

      {/* 階層3: スライド本文ページ */}
      {view === 'slide' ? (
        <section className="rounded-xl border border-slate-700 bg-slate-800/80 p-4 sm:p-6 space-y-5">
          {loadingDetail ? (
            <p className="text-gray-400">{t('slides.loadingOne')}</p>
          ) : detailError ? (
            <div className="space-y-3 py-6 text-center">
              <p className="text-rose-300 text-sm">{detailError}</p>
              {activeSlideId ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() =>
                    void openSlideById(selectedCourseId, activeSlideId, { taskId: activeTaskId })
                  }
                >
                  {t('common.retry')}
                </button>
              ) : null}
            </div>
          ) : !detail || detail.locked ? (
            <div className="space-y-3 py-6 text-center">
              <p className="text-gray-300">
                {t('slides.lockedSlide')}
              </p>
              {selectedCourseEntry ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => openCourse(selectedCourseEntry.course.id)}
                >
                  {t('slides.backToSlideList')}
                </button>
              ) : null}
            </div>
          ) : (
            <>
              <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700 pb-3">
                <div className="min-w-0">
                  {activeSlideSummary ? (
                    <p className="text-xs font-semibold text-emerald-300">
                      {selectedCourseEntry
                        ? `${selectedCourseDisplay?.category ? `${selectedCourseDisplay.category} · ` : ''}${selectedCourseDisplay?.compactTitle ?? resolveSlideObjectField(selectedCourseEntry.course, 'title', audienceLocale)} · #${activeSlideSummary.order_index}`
                        : `#${activeSlideSummary.order_index}`}
                    </p>
                  ) : null}
                  <h2 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                    {resolveSlideObjectField(detail, 'title', audienceLocale)}
                  </h2>
                </div>
                {currentCompletionStatus === 'full' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                    <span aria-hidden>○</span>
                    {t('schedule.cleared')}
                  </span>
                ) : currentCompletionStatus === 'partial' ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-950/70 border border-amber-500/45 text-amber-200 text-xs font-bold">
                    <span aria-hidden>△</span>
                    {t('schedule.partial')}
                  </span>
                ) : null}
              </header>

              {/* 練習プランからの遷移時のみ表示する課題コンテキストバナー */}
              {activeTaskId ? (
                <div
                  className={cn(
                    'rounded-xl border px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm',
                    taskCompletionStatus === 'full'
                      ? 'border-emerald-500/45 bg-emerald-950/35 text-emerald-200'
                      : taskCompletionStatus === 'partial'
                        ? 'border-amber-500/45 bg-amber-950/35 text-amber-100'
                        : 'border-violet-500/50 bg-violet-950/35 text-violet-100',
                  )}
                >
                  <p className="font-semibold">
                    {coachingSlideAssignmentNotice({
                      dayNumber: activeTaskContext?.day_number ?? null,
                      slideAlreadyCleared: activeSlideSummary?.is_cleared === true,
                      taskCompleted: coachingTaskCleared,
                      taskCompletionStatus,
                      isEnglishCopy,
                      locale: audienceLocale,
                    })}
                  </p>
                  {onReturnToPlan ? (
                    <button
                      type="button"
                      className="text-xs font-bold underline underline-offset-2 hover:opacity-80 shrink-0"
                      onClick={onReturnToPlan}
                    >
                      {t('slides.backToPlan')}
                    </button>
                  ) : null}
                </div>
              ) : null}

              {/* ゲーム課題クリア条件サマリー（全部 or N個 / 通常クリア vs スキップ） */}
              {embeddedTotalCount > 0 ? (
                <div
                  className={cn(
                    'rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2',
                    embeddedTasksFullySatisfied
                      ? 'border-emerald-500/45 bg-emerald-950/25 text-emerald-200'
                      : embeddedTasksSatisfied
                        ? 'border-amber-500/45 bg-amber-950/25 text-amber-100'
                        : 'border-amber-500/45 bg-amber-950/25 text-amber-100',
                  )}
                >
                  <span className="font-semibold">
                    {embeddedEffectiveRequiredCount === 0
                      ? t('slides.embeddedOptionalSummary', { full: embeddedFullCompletedCount, total: embeddedTotalCount })
                      : embeddedTasksFullySatisfied
                        ? t('slides.embeddedMetSummary', { full: embeddedFullCompletedCount, required: embeddedEffectiveRequiredCount })
                        : embeddedTasksSatisfied
                          ? t('slides.embeddedMetWithSkipSummary', { full: embeddedFullCompletedCount, skipped: embeddedCompletedCount - embeddedFullCompletedCount })
                          : embeddedEffectiveRequiredCount < embeddedTotalCount
                            ? t('slides.embeddedNeedSubsetSummary', { total: embeddedTotalCount, required: embeddedEffectiveRequiredCount, completed: embeddedCompletedCount })
                            : t('slides.embeddedNeedAllSummary', { required: embeddedEffectiveRequiredCount, completed: embeddedCompletedCount })}
                  </span>
                </div>
              ) : null}

              {embeddedError ? <p className="text-xs text-rose-300">{embeddedError}</p> : null}

              {/* スライド本文ブロック */}
              <div className="space-y-4">
                {(detail.blocks ?? []).map((block, index) => {
                  const embeddedTask = parseCoachingSlideEmbeddedGameTaskBlock(block);
                  if (embeddedTask) {
                    const isFullCleared = fullCompletedEmbeddedSet.has(embeddedTask.id);
                    const isSkipped = !isFullCleared && skippedEmbeddedSet.has(embeddedTask.id);
                    const isSkippingThis = skipEmbeddedBusyId === embeddedTask.id;
                    const embeddedI18n =
                      typeof block === 'object' && block !== null
                        ? parseLocalizedI18nMap(Reflect.get(block, 'i18n'))
                        : null;
                    const title = resolveLocalizedRecordField(
                      {
                        title: embeddedTask.title,
                        title_en: embeddedTask.titleEn,
                        i18n: embeddedI18n,
                      },
                      'title',
                      audienceLocale,
                    );
                    const description = resolveLocalizedRecordField(
                      {
                        description: embeddedTask.description,
                        description_en: embeddedTask.descriptionEn,
                        i18n: embeddedI18n,
                      },
                      'description',
                      audienceLocale,
                    );
                    const typeLabel = coachingTaskTypeLabel(embeddedTask.taskType, audienceLocale);
                    const targetRankBadge = coachingTargetRankBadgeText(
                      resolveCoachingTaskTargetRank({
                        taskType: embeddedTask.taskType,
                        clearConditions: embeddedTask.clearConditions,
                        launchConfig: embeddedTask.launchConfig,
                        earTrainingMode: embeddedTask.earTrainingMode,
                        resolvedTargetRank: embeddedTask.resolvedTargetRank,
                      }),
                      audienceLocale,
      );
                    return (
                      <div
                        key={embeddedTask.id}
                        className={cn(
                          'rounded-xl border p-4 space-y-2.5',
                          isFullCleared
                            ? 'border-emerald-500/45 bg-emerald-950/20'
                            : isSkipped
                              ? 'border-amber-500/50 bg-amber-950/20'
                              : 'border-violet-500/45 bg-slate-900/65',
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-violet-300">
                              <FaGamepad aria-hidden />
                              {typeLabel}
                            </span>
                            {targetRankBadge ? (
                              <span className="inline-flex items-center rounded-full border border-amber-400/45 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                                {targetRankBadge}
                              </span>
                            ) : null}
                          </div>
                          {isFullCleared ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
                              <span aria-hidden>○</span>
                              {t('slides.embeddedClearedBadge')}
                            </span>
                          ) : isSkipped ? (
                            <span className="inline-flex items-center gap-1 text-xs font-bold text-amber-200">
                              <span aria-hidden>△</span>
                              {t('schedule.skipped')}
                            </span>
                          ) : null}
                        </div>
                        {title ? <h4 className="text-base font-bold text-white">{title}</h4> : null}
                        {description ? (
                          <p className="text-xs sm:text-sm text-gray-300 whitespace-pre-line">
                            <LinkedText text={description} />
                          </p>
                        ) : null}
                        <div className="flex flex-wrap items-center gap-3">
                          <button
                            type="button"
                            onClick={() => handleLaunchEmbeddedGameTask(embeddedTask)}
                            className={cn(
                              'btn btn-sm font-bold',
                              isFullCleared
                                ? 'btn-outline border-slate-600 text-gray-200 hover:bg-slate-700'
                                : isSkipped
                                  ? 'bg-amber-600 hover:bg-amber-500 border-0 text-white'
                                  : 'bg-violet-600 hover:bg-violet-500 border-0 text-white',
                            )}
                          >
                            {isFullCleared
                              ? t('slides.embeddedPlayAgain') : isSkipped ? t('slides.embeddedRetry') : t('slides.embeddedStart')}
                          </button>
                          {!isFullCleared && !isSkipped ? (
                            <button
                              type="button"
                              disabled={skipEmbeddedBusyId !== null}
                              onClick={() => void handleSkipEmbeddedGameTask(embeddedTask)}
                              className="text-xs text-gray-400 hover:text-gray-200 underline underline-offset-2 disabled:opacity-50"
                            >
                              {isSkippingThis
                                ? t('plan.skipping') : t('plan.skipTask')}
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  }
                  const entry = block as Record<string, unknown>;
                  const type = typeof entry.type === 'string' ? entry.type : 'text';
                  if (type === 'link' && typeof entry.url === 'string' && entry.url.startsWith('https://')) {
                    const resolvedCaption = resolveSlideObjectField(
                      entry,
                      'caption',
                      audienceLocale,
                    );
                    const label = resolvedCaption.length > 0 ? resolvedCaption : entry.url;
                    return (
                      <p key={index}>
                        <a
                          href={entry.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline text-sky-300 break-all"
                        >
                          {label}
                        </a>
                      </p>
                    );
                  }
                  if (type === 'text' && typeof entry.text === 'string') {
                    const textBody = resolveSlideObjectField(entry, 'text', audienceLocale);
                    return (
                      <p key={index} className="text-sm sm:text-base leading-relaxed text-gray-200 whitespace-pre-line">
                        <LinkedText text={textBody} />
                      </p>
                    );
                  }
                  if (type === 'youtube' && typeof entry.url === 'string') {
                    const match = entry.url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{6,})/);
                    const videoId = match?.[1];
                    if (!videoId) {
                      return null;
                    }
                    return (
                      <div key={index} className="aspect-video w-full rounded-lg overflow-hidden bg-black">
                        <iframe
                          title="YouTube"
                          className="w-full h-full"
                          src={`https://www.youtube.com/embed/${videoId}`}
                          referrerPolicy="strict-origin-when-cross-origin"
                          allowFullScreen
                        />
                      </div>
                    );
                  }
                  if (type === 'video' && typeof entry.url === 'string' && isSafeMediaUrl(entry.url)) {
                    return (
                      <video key={index} controls className="w-full rounded-lg bg-black" src={entry.url}>
                        <track kind="captions" />
                      </video>
                    );
                  }
                  if (type === 'audio' && typeof entry.url === 'string' && isSafeMediaUrl(entry.url)) {
                    return <audio key={index} controls className="w-full" src={entry.url} />;
                  }
                  if (type === 'image') {
                    const resolvedImage = resolveCoachingSlideImageCopy(
                      entry,
                      isEnglishCopy,
                      audienceLocale,
                    );
                    if (!resolvedImage || !isSafeMediaUrl(resolvedImage.url)) {
                      return null;
                    }
                    const { url: imageUrl, caption } = resolvedImage;
                    return (
                      <figure key={index} className="space-y-1.5">
                        <button
                          type="button"
                          aria-label={
                            caption || t('readOnly.enlargeImage')
                          }
                          onClick={() => setZoomImage({ url: imageUrl, caption })}
                          className="block w-full group"
                        >
                          <img
                            src={imageUrl}
                            alt={caption}
                            className="w-full rounded-lg border border-slate-700 group-hover:opacity-95 transition-opacity"
                          />
                        </button>
                        {caption ? <figcaption className="text-xs text-gray-400">{caption}</figcaption> : null}
                      </figure>
                    );
                  }
                  return null;
                })}
              </div>

              {/* アンケート形式（選択肢・自由入力 / 毎回新規保存 / 何回でも入力可） */}
              {questionnaireQuestions.length > 0 ? (
                <div className="space-y-4 border-t border-slate-600 pt-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-bold text-base">
                      {t('slides.questionnaire')}
                    </h3>
                    {(detail.questionnaire_submission_count ?? 0) > 0 ? (
                      <span className="text-xs text-emerald-300 font-semibold">
                        {t('slides.questionnaireSavedCount', { count: detail.questionnaire_submission_count ?? 0 })}
                      </span>
                    ) : null}
                  </div>

                  {questionnaireQuestions.map((question, qIndex) => {
                    const promptText = resolveSlideObjectField(question, 'prompt', audienceLocale);
                    const placeholderText = resolveSlideObjectField(
                      question,
                      'placeholder',
                      audienceLocale,
                    );
                    const currentVal = questionnaireAnswers[question.id];
                    return (
                      <fieldset
                        key={question.id}
                        className="rounded-lg border border-slate-700 bg-slate-900/40 p-3.5 space-y-2.5"
                      >
                        <legend className="text-sm font-semibold px-1 text-white">
                          Q{qIndex + 1}. {promptText}
                          {question.required ? (
                            <span className="ml-1.5 text-xs text-amber-300">
                              {t('slides.requiredBadge')}
                            </span>
                          ) : null}
                        </legend>

                        {question.type === 'single_choice' && question.options ? (
                          <div className="space-y-2">
                            {question.options.map((option) => (
                              <label
                                key={option.id}
                                className="flex items-center gap-2.5 text-sm text-gray-200 cursor-pointer"
                              >
                                <input
                                  type="radio"
                                  name={`q_${question.id}`}
                                  checked={currentVal === option.id}
                                  onChange={() =>
                                    setQuestionnaireAnswers((prev) => ({
                                      ...prev,
                                      [question.id]: option.id,
                                    }))
                                  }
                                />
                                <span>{resolveSlideObjectField(option, 'label', audienceLocale)}</span>
                              </label>
                            ))}
                          </div>
                        ) : null}

                        {question.type === 'multi_choice' && question.options ? (
                          <div className="space-y-2">
                            {question.options.map((option) => {
                              const checked =
                                Array.isArray(currentVal) && currentVal.includes(option.id);
                              return (
                                <label
                                  key={option.id}
                                  className="flex items-center gap-2.5 text-sm text-gray-200 cursor-pointer"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleMultiChoice(question.id, option.id)}
                                  />
                                  <span>{resolveSlideObjectField(option, 'label', audienceLocale)}</span>
                                </label>
                              );
                            })}
                          </div>
                        ) : null}

                        {question.type === 'text' ? (
                          <input
                            type="text"
                            value={typeof currentVal === 'string' ? currentVal : ''}
                            onChange={(event) =>
                              setQuestionnaireAnswers((prev) => ({
                                ...prev,
                                [question.id]: event.target.value,
                              }))
                            }
                            placeholder={placeholderText}
                            className="input input-bordered input-sm w-full bg-slate-950/70 text-sm"
                          />
                        ) : null}

                        {question.type === 'textarea' ? (
                          <textarea
                            rows={3}
                            value={typeof currentVal === 'string' ? currentVal : ''}
                            onChange={(event) =>
                              setQuestionnaireAnswers((prev) => ({
                                ...prev,
                                [question.id]: event.target.value,
                              }))
                            }
                            placeholder={placeholderText}
                            className="textarea textarea-bordered textarea-sm w-full bg-slate-950/70 text-sm"
                          />
                        ) : null}
                      </fieldset>
                    );
                  })}

                  {questionnaireError ? (
                    <p className="text-xs text-rose-300">{questionnaireError}</p>
                  ) : null}

                  {questionnaireResult ? (
                    <div
                      className={cn(
                        'rounded-xl border p-4 space-y-2',
                        questionnaireResult.cleared
                          ? 'border-emerald-500/50 bg-emerald-950/35'
                          : 'border-amber-500/50 bg-amber-950/30',
                      )}
                    >
                      <p className="text-sm font-bold text-white">
                        {questionnaireResult.cleared
                          ? t('slides.questionnaireSavedCleared') : t('slides.questionnaireSavedNeedEmbedded', { count: questionnaireResult.remaining_embedded_count })}
                      </p>
                      <button
                        type="button"
                        className="btn btn-xs btn-outline"
                        onClick={() => {
                          setQuestionnaireAnswers({});
                          setQuestionnaireResult(null);
                        }}
                      >
                        {t('slides.submitAnotherResponse')}
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={questionnaireBusy}
                    onClick={() => void handleSubmitQuestionnaire()}
                  >
                    {questionnaireBusy
                      ? '…'
                      : t('slides.submitQuestionnaire')}
                  </button>
                </div>
              ) : null}

              {/* クイズ（最後にまとめて判定 + 正解数表示 + 全問正解でなくてもクリア可能） */}
              {questions.length > 0 ? (
                <div className="space-y-4 border-t border-slate-600 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-base">
                      {t('slides.checkQuiz')}
                    </h3>
                    <span className="text-xs text-gray-400">
                      {t('slides.quizQuestionCount', { count: questions.length })}
                    </span>
                  </div>

                  {questions.map((question, qIndex) => {
                    const feedback = quizResult?.results.find(
                      (row) => row.question_id === question.id,
                    );
                    return (
                      <fieldset
                        key={question.id}
                        className={cn(
                          'rounded-lg border p-3.5 space-y-2.5',
                          feedback
                            ? feedback.correct
                              ? 'border-emerald-500/50 bg-emerald-950/20'
                              : 'border-rose-500/50 bg-rose-950/20'
                            : 'border-slate-700 bg-slate-900/40',
                        )}
                      >
                        <legend className="text-sm font-semibold px-1 text-white">
                          Q{qIndex + 1}. {resolveSlideObjectField(question, 'prompt', audienceLocale)}
                        </legend>
                        <div className="space-y-2">
                          {question.options.map((option) => {
                            const isCorrectChoice =
                              feedback !== undefined &&
                              !feedback.correct &&
                              feedback.correct_option_id === option.id;
                            return (
                              <label
                                key={option.id}
                                className={cn(
                                  'flex items-center gap-2.5 text-sm text-gray-200',
                                  feedback ? 'cursor-default' : 'cursor-pointer',
                                  isCorrectChoice &&
                                    'w-fit rounded-full border-2 border-emerald-300 px-3 py-1 text-emerald-100',
                                )}
                              >
                                <input
                                  type="radio"
                                  name={question.id}
                                  checked={answers[question.id] === option.id}
                                  disabled={feedback !== undefined}
                                  onChange={() => {
                                    setAnswers((prev) => ({ ...prev, [question.id]: option.id }));
                                  }}
                                />
                                <span>{resolveSlideObjectField(option, 'label', audienceLocale)}</span>
                              </label>
                            );
                          })}
                        </div>
                        {feedback ? (
                          <p
                            className={cn(
                              'text-xs font-bold pt-1',
                              feedback.correct ? 'text-emerald-300' : 'text-rose-300',
                            )}
                          >
                            {feedback.correct
                              ? t('slides.correct') : t('slides.incorrect')}
                          </p>
                        ) : null}
                      </fieldset>
                    );
                  })}

                  {quizError ? <p className="text-xs text-rose-300">{quizError}</p> : null}

                  {/* 判定結果サマリー（最後に表示） */}
                  {quizResult ? (
                    <div
                      className={cn(
                        'rounded-xl border p-4 space-y-3',
                        quizResult.all_correct
                          ? 'border-emerald-500/50 bg-emerald-950/35'
                          : 'border-amber-500/50 bg-amber-950/30',
                      )}
                    >
                      <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <p className="text-base font-extrabold text-white">
                          {t('slides.quizScore', { correct: quizResult.correct_count, total: quizResult.total_count })}
                        </p>
                        {quizResult.cleared ? (
                          <span className="text-xs font-bold text-emerald-300">
                            {t('slides.slideCleared')}
                          </span>
                        ) : !quizResult.embedded_tasks_satisfied ? (
                          <span className="text-xs font-bold text-amber-300">
                            {t('slides.remainingEmbeddedForComplete', { count: quizResult.remaining_embedded_count })}
                          </span>
                        ) : null}
                      </div>

                      {quizResult.cleared ? (
                        <button
                          type="button"
                          className="btn btn-sm btn-outline"
                          disabled={quizBusy}
                          onClick={handleRetryQuiz}
                        >
                          {t('slides.playAgain')}
                        </button>
                      ) : null}

                      {!quizResult.cleared ? (
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            className="btn btn-sm btn-outline"
                            disabled={quizBusy}
                            onClick={handleRetryQuiz}
                          >
                            {t('slides.tryAgain')}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={quizBusy || !embeddedTasksSatisfied}
                            onClick={() => void handleMarkClearedAnyway()}
                          >
                            {quizBusy
                              ? '…'
                              : t('slides.markCleared')}
                          </button>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      disabled={quizBusy}
                      onClick={() => void handleGradeQuiz()}
                    >
                      {quizBusy
                        ? '…'
                        : t('slides.checkAnswers')}
                    </button>
                  )}
                </div>
              ) : null}

              {/* 独立したスライド完了ボタン（ゲーム課題の必要数完了で有効化、△から○への昇格も対応） */}
              {(!isCurrentCleared ||
                (currentCompletionStatus === 'partial' && embeddedTasksFullySatisfied)) &&
              ((questions.length === 0 && questionnaireQuestions.length === 0) ||
                (questionnaireQuestions.length > 0 &&
                  (questionnaireResult !== null ||
                    detail.questionnaire_answered_in_context === true) &&
                  (embeddedTotalCount > 0 || currentCompletionStatus === 'partial')) ||
                (questions.length > 0 &&
                  (quizResult !== null || detail.quiz_attempted_in_context === true) &&
                  (embeddedTotalCount > 0 || currentCompletionStatus === 'partial'))) ? (
                <div className="border-t border-slate-600 pt-4 space-y-2.5">
                  {!embeddedTasksSatisfied ? (
                    <p className="text-xs sm:text-sm text-amber-200 font-semibold">
                      {t('slides.remainingEmbeddedNotice', { count: remainingEmbeddedCount })}
                    </p>
                  ) : null}
                  {completeError ? <p className="text-xs text-rose-300">{completeError}</p> : null}
                  <button
                    type="button"
                    className={cn(
                      'btn btn-sm font-bold',
                      embeddedTasksSatisfied
                        ? 'bg-emerald-600 hover:bg-emerald-500 border-0 text-white'
                        : 'btn-disabled opacity-50 cursor-not-allowed',
                    )}
                    disabled={completeBusy || !embeddedTasksSatisfied}
                    onClick={() => void handleCompleteSlide()}
                  >
                    {completeBusy
                      ? '…'
                      : currentCompletionStatus === 'partial'
                        ? t('slides.completeForFull') : activeTaskId ? t('slides.completeStepTask') : t('slides.completeSlide')}
                  </button>
                </div>
              ) : null}

              {/* 前へ・次へスライド移動（PC版ではタイトルも表示、モバイルは番号のみ） */}
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-4">
                {(() => {
                  const prevSlide = adjacentSlides.prev;
                  if (!prevSlide || !selectedCourseEntry) {
                    return <span />;
                  }
                  const targetCourseId = selectedCourseEntry.course.id;
                  const prevTitle = resolveSlideObjectField(prevSlide, 'title', audienceLocale);
                  return (
                    <button
                      type="button"
                      disabled={adjacentSlides.prevLocked}
                      className={cn(
                        'btn btn-sm gap-1 max-w-full sm:max-w-[48%]',
                        adjacentSlides.prevLocked ? 'btn-disabled opacity-50' : 'btn-outline',
                      )}
                      onClick={() => void openSlideById(targetCourseId, prevSlide.id)}
                    >
                      <FaChevronLeft className="text-xs shrink-0" aria-hidden />
                      <span className="truncate">
                        {adjacentSlides.prevLocked
                          ? t('slides.lockedSlideIndex', { index: prevSlide.order_index }) : t('slides.prevSlide', { index: prevSlide.order_index })}
                      </span>
                      {!adjacentSlides.prevLocked && prevTitle ? (
                        <span className="hidden md:inline truncate text-xs font-normal opacity-80">
                          {prevTitle}
                        </span>
                      ) : null}
                    </button>
                  );
                })()}

                {(() => {
                  const nextSlide = adjacentSlides.next;
                  if (!nextSlide || !selectedCourseEntry) {
                    return null;
                  }
                  const targetCourseId = selectedCourseEntry.course.id;
                  const nextTitle = resolveSlideObjectField(nextSlide, 'title', audienceLocale);
                  return (
                    <button
                      type="button"
                      disabled={adjacentSlides.nextLocked}
                      className={cn(
                        'btn btn-sm gap-1 max-w-full sm:max-w-[48%]',
                        adjacentSlides.nextLocked ? 'btn-disabled opacity-50' : 'btn-primary',
                      )}
                      onClick={() => void openSlideById(targetCourseId, nextSlide.id)}
                    >
                      <span className="truncate">
                        {adjacentSlides.nextLocked
                          ? t('slides.lockedSlideIndex', { index: nextSlide.order_index }) : t('slides.nextSlide', { index: nextSlide.order_index })}
                      </span>
                      {!adjacentSlides.nextLocked && nextTitle ? (
                        <span className="hidden md:inline truncate text-xs font-normal opacity-90">
                          {nextTitle}
                        </span>
                      ) : null}
                      <FaChevronRight className="text-xs shrink-0" aria-hidden />
                    </button>
                  );
                })()}
              </footer>
            </>
          )}
        </section>
      ) : null}

      {menuOpen
        ? createPortal(
            <div className="fixed inset-0 z-[75] flex justify-end bg-black/65" role="presentation">
          <button
            type="button"
            aria-label={t('slides.closeMenu')}
            className="flex-1 cursor-default"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="w-full max-w-sm h-full bg-slate-900 border-l border-slate-700 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
              <h3 className="font-bold text-sm text-white">
                {t('slides.coursesAndSlides')}
              </h3>
              <button
                type="button"
                aria-label={t('common.close')}
                className="p-1.5 rounded-lg text-gray-300 hover:text-white hover:bg-slate-800"
                onClick={() => setMenuOpen(false)}
              >
                <FaTimes aria-hidden />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-2">
              <button
                type="button"
                onClick={openCoursesHome}
                className="w-full text-left px-3 py-2 rounded-lg text-xs font-bold text-emerald-300 bg-emerald-950/50 border border-emerald-500/30 hover:bg-emerald-950"
              >
                {t('slides.allCourses')}
              </button>

              {groupedCatalog.map((group) => (
                <div key={group.key} className="space-y-1.5 pt-1">
                  {group.category ? (
                    <p className="px-1.5 pt-1.5 text-[11px] font-bold tracking-wide text-emerald-300/90">
                      {group.category}
                    </p>
                  ) : null}
                  {group.items.map(({ item: entry, display }) => {
                    const expanded = expandedCourseIds[entry.course.id] === true;
                    const clearedCount = entry.slides.filter((slide) => slide.is_cleared).length;
                    return (
                      <div
                        key={entry.course.id}
                        className="rounded-lg border border-slate-700 bg-slate-800/60 overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={() => toggleCourseAccordion(entry.course.id)}
                          className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-slate-800 transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-white truncate">
                              {display.compactTitle}
                            </p>
                            <p className="text-[11px] text-gray-400 tabular-nums">
                              {clearedCount} / {entry.slides.length}
                            </p>
                          </div>
                          {expanded ? (
                            <FaChevronDown className="text-xs text-gray-400 shrink-0" aria-hidden />
                          ) : (
                            <FaChevronRight className="text-xs text-gray-400 shrink-0" aria-hidden />
                          )}
                        </button>
                        {expanded ? (
                          <div className="border-t border-slate-700/80 p-2 space-y-1 bg-slate-900/40">
                            <button
                              type="button"
                              onClick={() => openCourse(entry.course.id)}
                              className="w-full text-left px-2.5 py-1.5 rounded-md text-xs text-emerald-300 hover:bg-slate-800"
                            >
                              {t('slides.viewSlideList')}
                            </button>
                            {entry.slides.map((slide) => {
                              const status = getSlideStatus(slide, entry);
                              const locked = status === 'locked';
                              const active = activeSlideId === slide.id && view === 'slide';
                              return (
                                <button
                                  key={slide.id}
                                  type="button"
                                  disabled={locked}
                                  onClick={() => void openSlideById(entry.course.id, slide.id)}
                                  className={cn(
                                    'w-full flex items-center gap-2 text-left px-2.5 py-2 rounded-md text-xs transition-colors',
                                    active
                                      ? 'bg-emerald-900/50 text-emerald-200 font-bold border border-emerald-500/50'
                                      : locked
                                        ? 'text-gray-500 opacity-50 cursor-not-allowed'
                                        : 'text-gray-200 hover:bg-slate-800',
                                  )}
                                >
                                  <span className="font-mono text-[11px] text-gray-400 w-6 shrink-0">
                                    #{slide.order_index}
                                  </span>
                                  <span className="flex-1 truncate">
                                    {resolveSlideObjectField(slide, 'title', audienceLocale)}
                                  </span>
                                  {status === 'cleared' ? (
                                    <span
                                      className="text-emerald-400 font-extrabold shrink-0"
                                      aria-label={t('schedule.cleared')}
                                    >
                                      ○
                                    </span>
                                  ) : status === 'partial' ? (
                                    <span
                                      className="text-amber-300 font-extrabold shrink-0"
                                      aria-label={t('schedule.partial')}
                                    >
                                      △
                                    </span>
                                  ) : locked ? (
                                    <FaLock className="text-gray-500 shrink-0 text-[10px]" aria-hidden />
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </aside>
            </div>,
            document.body,
          )
        : null}
      {zoomImage
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label={t('readOnly.enlargedImage')}
            >
              <button
                type="button"
                aria-label={t('common.close')}
                className="absolute inset-0 cursor-default"
                onClick={() => setZoomImage(null)}
              />
              <button
                type="button"
                aria-label={t('common.close')}
                className="absolute top-4 right-4 z-10 btn btn-sm btn-circle bg-slate-900/90 border-slate-600 text-white"
                onClick={() => setZoomImage(null)}
              >
                <FaTimes aria-hidden />
              </button>
              <img
                src={zoomImage.url}
                alt={zoomImage.caption}
                className="relative z-10 max-w-full max-h-full rounded-lg"
              />
            </div>,
            document.body,
          )
        : null}
      {embeddedBalloon ? (
        <CoachingBalloon
          assignment={embeddedBalloon.assignment}
          onClose={() => setEmbeddedBalloon(null)}
          onError={() => setEmbeddedError(t('report.submitFailed'))}
          onCleared={() =>
            handleEmbeddedBalloonCleared(embeddedBalloon.slideId, embeddedBalloon.coachingTaskId)}
        />
      ) : null}
    </div>
  );
};

export default CoachingSlidesPanel;
