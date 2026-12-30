import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from '@/i18n/useTranslation';
import { createPortal } from 'react-dom';
import { useParams, useSearchParams } from 'react-router-dom';
import { Course, Lesson } from '@/types';
import { fetchCourseById, canAccessCourse, fetchUserCompletedCourses } from '@/platform/supabaseCourses';
import { fetchLessonsByCourse } from '@/platform/supabaseLessons';
import { fetchUserLessonProgress, unlockLesson, LessonProgress } from '@/platform/supabaseLessonProgress';
import { subscribeRealtime } from '@/platform/supabaseClient';
import { useAuthStore } from '@/stores/authStore';
import { useToast } from '@/stores/toastStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { courseDisplayDescription, courseDisplayTitle } from '@/utils/courseCopy';
import { useGeoStore } from '@/stores/geoStore';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { shouldIncludeDeveloperLessonCoursesForUser } from '@/utils/environment';
import { FaArrowLeft } from 'react-icons/fa';
import GameHeader from '@/components/ui/GameHeader';
import { LinkedText } from '@/components/ui/LinkedText';
import { LessonRequirementProgress, fetchAggregatedRequirementsProgress } from '@/platform/supabaseLessonRequirements';
import { buildLessonDetailHash, clearNavigationCacheForCourse } from '@/utils/lessonNavigation';
import { buildLessonAccessGraph, LessonAccessGraph } from '@/utils/lessonAccess';
import { applySoftLandingFreeTierLocks, isSequentialCourse, isSoftLandingCourse } from '@/utils/softLanding';
import { applyMainQuestFreeTierLocks, isMainQuestBlockPlayable } from '@/utils/mainQuestFreeTier';
import { buildMainQuestSummary } from '@/utils/mainQuestSummary';
import LessonJourneyMap from './journey/LessonJourneyMap';
import MainQuestDashboard from './MainQuestDashboard';
import WebPaywallModal from '@/components/ui/WebPaywallModal';
import { useQuestPhoneLayout } from '@/utils/questPhoneLayout';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { useAppHashNavigate } from '@/hooks/useAppHashNavigate';

const CoursePage: React.FC = () => {
  const { courseId: routeCourseId } = useParams<{ courseId?: string }>();
  const [searchParams] = useSearchParams();
  const openFromRoute = useAppRouteOpen({
    hash: '#course',
    path: (pathname) => pathname.startsWith('/main/courses/'),
  });
  const [hashCourseId, setHashCourseId] = useState<string | null>(null);
  const courseId = routeCourseId ?? hashCourseId;
  const open = openFromRoute && Boolean(courseId);
  const [focusLessonId, setFocusLessonId] = useState<string | null>(null);
  const [course, setCourse] = useState<Course | null>(null);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [progress, setProgress] = useState<Record<string, LessonProgress>>({});
  const [lessonRequirementsProgress, setLessonRequirementsProgress] = useState<Record<string, LessonRequirementProgress[]>>({});
  const [loading, setLoading] = useState(true);
  const [showPaywall, setShowPaywall] = useState(false);
  const goHash = useAppHashNavigate();

  const { profile } = useAuthStore();
  const toast = useToast();
  const geoCountry = useGeoStore(s => s.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'learning');
  const { effectiveRank, isPremiumMember } = useBillingAwareMembership(audienceLocale);
  const phoneLayout = useQuestPhoneLayout();

  useEffect(() => {
    if (routeCourseId) {
      setFocusLessonId(searchParams.get('focus'));
      return undefined;
    }
    const checkHash = (): void => {
      const hash = window.location.hash;
      const base = hash.split('?')[0];
      if (base === '#course') {
        const params = new URLSearchParams(hash.split('?')[1] || '');
        setHashCourseId(params.get('id'));
        setFocusLessonId(params.get('focus'));
      } else {
        setHashCourseId(null);
        setFocusLessonId(null);
      }
    };
    checkHash();
    window.addEventListener('hashchange', checkHash);
    return () => window.removeEventListener('hashchange', checkHash);
  }, [routeCourseId, searchParams]);

  useEffect(() => {
    if (!open || !courseId || !profile) return;
    let cancelled = false;

    const loadCourseData = async () => {
      setLoading(true);
      try {
        const includeDevCourses = shouldIncludeDeveloperLessonCoursesForUser(profile.isAdmin);
        const [courseData, completedCourses] = await Promise.all([
          fetchCourseById(courseId, { includeDeveloperCourses: includeDevCourses }),
          fetchUserCompletedCourses(profile.id, { includeDeveloperCourses: includeDevCourses }),
        ]);

        if (cancelled) return;
        if (!courseData) {
          toast.error(t('courses.notFound'));
          goHash('#lessons');
          return;
        }

        const accessResult = canAccessCourse(
          courseData,
          effectiveRank,
          completedCourses,
          isEnglishCopy,
          audienceLocale,
        );
        if (accessResult.kind === 'denied') {
          toast.warning(accessResult.reason || (t('courses.cannotAccess')));
          goHash('#lessons');
          return;
        }

        setCourse(courseData);
        clearNavigationCacheForCourse(courseId);

        const forceLessonRefresh = courseData.is_developer_only === true;
        const [lessonsData, progressData] = await Promise.all([
          fetchLessonsByCourse(courseId, { forceRefresh: forceLessonRefresh }),
          fetchUserLessonProgress(courseId),
        ]);

        if (cancelled) return;
        setLessons(lessonsData);

        const progressMap: Record<string, LessonProgress> = {};
        progressData.forEach((p: LessonProgress) => {
          progressMap[p.lesson_id] = p;
        });

        const sortedForUnlock = [...lessonsData].sort((a, b) => {
          const blockA = a.block_number ?? 1;
          const blockB = b.block_number ?? 1;
          if (blockA !== blockB) return blockA - blockB;
          return a.order_index - b.order_index;
        });
        const firstUnlockLessons = isSequentialCourse(courseData)
          ? sortedForUnlock.slice(0, 1)
          : lessonsData.filter(l => (l.block_number || 1) === 1);
        for (const lesson of firstUnlockLessons) {
          if (!progressMap[lesson.id]) {
            try {
              await unlockLesson(lesson.id, courseId);
            } catch {
              // ignore
            }
          }
        }

        const updatedProgressData = await fetchUserLessonProgress(courseId);
        if (cancelled) return;

        const updatedMap: Record<string, LessonProgress> = {};
        updatedProgressData.forEach((p: LessonProgress) => {
          updatedMap[p.lesson_id] = p;
        });
        setProgress(updatedMap);

        const lessonIds = lessonsData.map(l => l.id);
        const reqMap = await fetchAggregatedRequirementsProgress(lessonIds);
        if (!cancelled) setLessonRequirementsProgress(reqMap);
      } catch {
        toast.error(t('courses.dataLoadFailed'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void loadCourseData();
    return () => { cancelled = true; };
  }, [open, courseId, profile?.id, profile?.isAdmin, isEnglishCopy, effectiveRank, audienceLocale, goHash, toast]);

  useEffect(() => {
    if (!open || !courseId) return;
    const shouldMonitor = profile?.isAdmin || effectiveRank === 'premium' || effectiveRank === 'platinum' || effectiveRank === 'black';
    if (!shouldMonitor) return;

    const unsubLessons = subscribeRealtime('lesson-changes', 'lessons', '*', () => {
      if (courseId) void reloadLessons(courseId);
    }, { clearCache: false });

    const unsubSongs = subscribeRealtime('lesson-songs-changes', 'lesson_songs', '*', () => {
      if (courseId) void reloadLessons(courseId);
    }, { clearCache: false });

    const unsubReqs = subscribeRealtime('lesson-reqs-progress', 'user_lesson_requirements_progress', '*', async () => {
      if (!courseId) return;
      try {
        const { clearCacheByPattern } = await import('@/platform/supabaseClient');
        clearCacheByPattern(/lesson_req_progress:/);
        const lessonList = await fetchLessonsByCourse(courseId);
        const map = await fetchAggregatedRequirementsProgress(lessonList.map(l => l.id), { forceRefresh: true });
        setLessonRequirementsProgress(map);
      } catch { /* ignore */ }
    }, { clearCache: false });

    return () => { unsubLessons(); unsubSongs(); unsubReqs(); };
  }, [open, courseId, profile?.isAdmin, effectiveRank]);

  const reloadLessons = async (cId: string) => {
    try {
      const [lessonsData, progressData] = await Promise.all([
        fetchLessonsByCourse(cId, { forceRefresh: true }),
        fetchUserLessonProgress(cId),
      ]);
      setLessons(lessonsData);
      const map: Record<string, LessonProgress> = {};
      progressData.forEach((p: LessonProgress) => { map[p.lesson_id] = p; });
      setProgress(map);
    } catch { /* ignore */ }
  };

  const lessonAccessGraph = useMemo<LessonAccessGraph>(() => {
    if (lessons.length === 0) return { lessonStates: {}, blockStates: {} };
    const baseGraph = buildLessonAccessGraph({
      lessons,
      progressMap: progress as Record<string, LessonProgress | undefined>,
      userRank: effectiveRank,
      enforceSequentialWithinBlocks: course ? isSequentialCourse(course) : false,
    });
    if (!course || isPremiumMember) {
      return baseGraph;
    }
    if (course.is_main_course === true) {
      return applyMainQuestFreeTierLocks(baseGraph, lessons, isPremiumMember);
    }
    if (isSoftLandingCourse(course)) {
      return applySoftLandingFreeTierLocks(baseGraph, lessons, isPremiumMember);
    }
    return baseGraph;
  }, [lessons, progress, effectiveRank, course, isPremiumMember]);

  const handleStartLesson = useCallback((lessonId: string) => {
    const state = lessonAccessGraph.lessonStates[lessonId];
    if (!state?.isUnlocked) {
      toast.warning(
        t('courses.questLocked'),
      );
      return;
    }
    goHash(`#lesson-detail?id=${lessonId}`);
  }, [goHash, lessonAccessGraph, toast, isEnglishCopy]);

  const progressRows = useMemo(
    () => Object.values(progress).map((p) => ({
      lesson_id: p.lesson_id,
      course_id: p.course_id,
      completed: p.completed,
    })),
    [progress],
  );

  const mainQuestSummary = useMemo(
    () => (course?.is_main_course === true
      ? buildMainQuestSummary(course, lessons, progressRows, isEnglishCopy, isPremiumMember)
      : null),
    [course, lessons, progressRows, isEnglishCopy, isPremiumMember],
  );

  const handleOpenMainQuestLesson = useCallback((lessonId: string) => {
    const mqLesson = lessons.find((l) => l.id === lessonId);
    if (mqLesson !== undefined && !isMainQuestBlockPlayable(mqLesson.block_number ?? 1, isPremiumMember)) {
      setShowPaywall(true);
      return;
    }
    goHash(buildLessonDetailHash(lessonId, { autoStart: true }));
  }, [goHash, lessons, isPremiumMember]);

  if (!open) return null;

  if (!profile) {
    return createPortal(
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gradient-game">
        <div className="bg-slate-900 p-6 rounded-lg text-white space-y-4 max-w-md border border-slate-700 shadow-2xl">
          <h4 className="text-lg font-bold text-center">
            {t('courses.loginRequired')}
          </h4>
          <button
            className="btn btn-sm btn-primary w-full"
            onClick={() => { goHash('#login'); }}
          >
            {t('courses.loginButton')}
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  const completedLessons = Object.values(progress).filter(p => p.completed).length;
  const totalLessons = lessons.length;
  const courseProgress = totalLessons > 0 ? Math.round((completedLessons / totalLessons) * 100) : 0;
  const courseDesc = course ? courseDisplayDescription(course, isEnglishCopy, audienceLocale) : undefined;
  const showPhoneMap = phoneLayout && course?.is_main_course !== true;
  const courseTitle = course ? courseDisplayTitle(course, isEnglishCopy, audienceLocale) : '...';

  const journeyMap = course ? (
    <LessonJourneyMap
      course={course}
      lessons={lessons}
      accessGraph={lessonAccessGraph}
      requirementsProgress={lessonRequirementsProgress}
      isEnglishCopy={isEnglishCopy}
      focusLessonId={focusLessonId}
      onStartLesson={handleStartLesson}
    />
  ) : null;

  return (
    <div
      className="w-full h-full flex flex-col text-white"
      style={{
        background: 'linear-gradient(to top, #050315 0%, #0b0624 45%, #150a32 100%)',
      }}
    >
      <GameHeader />
      {showPhoneMap ? (
        <div className="flex min-h-0 flex-1 flex-col">
          <nav className="flex shrink-0 items-center gap-2 px-3 py-2 text-sm text-violet-200/75">
            <button
              type="button"
              className="hover:text-violet-100 transition-colors flex items-center gap-1.5"
              onClick={() => { goHash('#lessons'); }}
            >
              <FaArrowLeft className="text-xs" />
              {t('quests.title')}
            </button>
            <span className="opacity-50">/</span>
            <span className="min-w-0 truncate text-violet-50">{courseTitle}</span>
          </nav>
          {loading ? (
            <div className="flex flex-1 items-center justify-center">
              <div className="flex flex-col items-center gap-3">
                <div className="w-8 h-8 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />
                <p className="text-sm text-violet-200/75">
                  {t('courses.loading')}
                </p>
              </div>
            </div>
          ) : (
            <div className="min-h-0 flex-1 px-2 pb-2">
              {journeyMap}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto" style={{ WebkitOverflowScrolling: 'touch' }}>
          <div className="max-w-[1700px] mx-auto px-3 sm:px-5 py-4 space-y-4">
            <nav className="flex items-center gap-2 text-sm text-violet-200/75">
              <button
                className="hover:text-violet-100 transition-colors flex items-center gap-1.5"
                onClick={() => { goHash('#lessons'); }}
              >
                <FaArrowLeft className="text-xs" />
                {t('quests.title')}
              </button>
              <span className="opacity-50">/</span>
              <span className="text-violet-50 truncate">
                {courseTitle}
              </span>
            </nav>

            {loading ? (
              <div className="flex items-center justify-center py-20">
                <div className="flex flex-col items-center gap-3">
                  <div className="w-8 h-8 border-2 border-violet-400 border-t-transparent rounded-full animate-spin" />
                  <p className="text-sm text-violet-200/75">
                    {t('courses.loading')}
                  </p>
                </div>
              </div>
            ) : course ? (
              course.is_main_course === true && mainQuestSummary ? (
                <MainQuestDashboard
                  summary={mainQuestSummary}
                  isEnglishCopy={isEnglishCopy}
                  isPremiumMember={isPremiumMember}
                  onOpenLesson={handleOpenMainQuestLesson}
                  onShowPaywall={() => { setShowPaywall(true); }}
                />
              ) : (
                <>
                  <div className="rounded-2xl border border-violet-400/20 bg-[rgba(15,8,42,0.6)] backdrop-blur-sm p-4 sm:p-5">
                    <div className="flex items-start justify-between gap-4 mb-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 mb-1">
                          {course.is_tutorial && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold border border-cyan-500/30">
                              {t('lesson.diffTutorial')}
                            </span>
                          )}
                          {isSoftLandingCourse(course) ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-400/20 text-emerald-200 font-bold border border-emerald-400/30">
                              {t('courses.block1Free')}
                            </span>
                          ) : course.premium_only ? (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-400 text-amber-950 font-bold">
                              {t('courses.premiumBadge')}
                            </span>
                          ) : null}
                        </div>
                        <h1 className="text-xl font-bold text-violet-50 truncate">
                          {courseTitle}
                        </h1>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-2xl font-bold text-amber-200">{courseProgress}%</span>
                        <p className="text-xs text-violet-200/70">
                          {t('courses.completedCount', { completed: completedLessons, total: totalLessons })}
                        </p>
                      </div>
                    </div>
                    {courseDesc && (
                      <p className="text-sm text-violet-100/75 whitespace-pre-line">
                        <LinkedText text={courseDesc} />
                      </p>
                    )}
                    <div className="mt-3 h-1.5 bg-slate-900/60 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{
                          width: `${courseProgress}%`,
                          background: courseProgress === 100
                            ? 'linear-gradient(to right, #7de3a7, #3ecf9b)'
                            : 'linear-gradient(to right, #c4b5fd, #8b5cf6)',
                        }}
                      />
                    </div>
                  </div>

                  {journeyMap}
                </>
              )
            ) : null}
          </div>
        </div>
      )}
      <WebPaywallModal
        open={showPaywall}
        onClose={() => { setShowPaywall(false); }}
        isEnglishCopy={isEnglishCopy}
        source="lesson_list"
      />
    </div>
  );
};

export default CoursePage;
