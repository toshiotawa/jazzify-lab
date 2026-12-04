import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  FaBars,
  FaCheckCircle,
  FaChevronDown,
  FaChevronLeft,
  FaChevronRight,
  FaLock,
  FaTimes,
} from 'react-icons/fa';
import {
  fetchCoachingDayTaskById,
  fetchCoachingSlideCatalog,
  fetchCoachingSlideDetail,
  submitCoachingSlideQuiz,
  type CoachingSlideCourseWithSlides,
  type CoachingSlideDetail,
  type CoachingSlideQuizSubmitResult,
  type CoachingSlideSummary,
} from '@/platform/supabaseCoachingHub';
import { useAuthStore } from '@/stores/authStore';
import { coachingSlideStatus, type CoachingSlideStatus } from '@/utils/coachingProgression';
import { LinkedText } from '@/components/ui/LinkedText';
import { cn } from '@/utils/cn';

interface CoachingSlidesPanelProps {
  readonly isEnglishCopy: boolean;
}

type SlideViewMode = 'courses' | 'course' | 'slide';

const readSlideHashParams = (): { slideId: string | null; coachingTaskId: string | null } => {
  const query = window.location.hash.split('?')[1] ?? '';
  const params = new URLSearchParams(query);
  return {
    slideId: params.get('slideId'),
    coachingTaskId: params.get('coachingTaskId'),
  };
};

const CoachingSlidesPanel: React.FC<CoachingSlidesPanelProps> = ({ isEnglishCopy }) => {
  const isAdmin = useAuthStore((state) => state.profile?.isAdmin === true);

  const [catalog, setCatalog] = useState<CoachingSlideCourseWithSlides[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<SlideViewMode>('courses');
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [activeSlideId, setActiveSlideId] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(
    () => readSlideHashParams().coachingTaskId,
  );
  const [activeTaskCompleted, setActiveTaskCompleted] = useState<boolean | null>(null);
  const [detail, setDetail] = useState<CoachingSlideDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [quizResult, setQuizResult] = useState<CoachingSlideQuizSubmitResult | null>(null);
  const [quizBusy, setQuizBusy] = useState(false);
  const [quizError, setQuizError] = useState<string | null>(null);

  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedCourseIds, setExpandedCourseIds] = useState<Record<string, boolean>>({});
  const [zoomUrl, setZoomUrl] = useState<string | null>(null);

  const getSlideStatus = useCallback(
    (
      slide: CoachingSlideSummary,
      courseSlides: readonly CoachingSlideSummary[],
      maxUnlockedOrder: number,
    ): CoachingSlideStatus =>
      coachingSlideStatus(
        { slideId: slide.id, orderIndex: slide.order_index, isCleared: slide.is_cleared },
        courseSlides.map((row) => ({
          slideId: row.id,
          orderIndex: row.order_index,
          isCleared: row.is_cleared,
        })),
        maxUnlockedOrder,
        { isAdmin },
      ),
    [isAdmin],
  );

  const openSlideById = useCallback(
    async (
      courseId: string,
      slideId: string,
      options?: { readonly taskId?: string | null },
    ): Promise<void> => {
      setSelectedCourseId(courseId);
      setActiveSlideId(slideId);
      setView('slide');
      setExpandedCourseIds((prev) => ({ ...prev, [courseId]: true }));
      setMenuOpen(false);
      setAnswers({});
      setQuizResult(null);
      setQuizError(null);
      setActiveTaskId(options?.taskId ?? null);
      setLoadingDetail(true);
      try {
        const loadedDetail = await fetchCoachingSlideDetail(slideId);
        setDetail(loadedDetail);
      } finally {
        setLoadingDetail(false);
      }
    },
    [],
  );

  const refreshCatalog = useCallback(async (): Promise<CoachingSlideCourseWithSlides[]> => {
    const loaded = await fetchCoachingSlideCatalog();
    setCatalog(loaded);
    return loaded;
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      try {
        const loaded = await fetchCoachingSlideCatalog();
        if (cancelled) {
          return;
        }
        setCatalog(loaded);
        const { slideId, coachingTaskId } = readSlideHashParams();
        if (slideId) {
          const foundCourse = loaded.find((entry) =>
            entry.slides.some((slide) => slide.id === slideId),
          );
          if (foundCourse) {
            await openSlideById(foundCourse.course.id, slideId, { taskId: coachingTaskId });
            return;
          }
        }
        if (loaded[0]) {
          setExpandedCourseIds({ [loaded[0].course.id]: true });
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
  }, [openSlideById]);

  useEffect(() => {
    if (!activeTaskId) {
      setActiveTaskCompleted(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      const task = await fetchCoachingDayTaskById(activeTaskId);
      if (!cancelled) {
        setActiveTaskCompleted(task?.is_completed === true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTaskId]);

  useEffect(() => {
    const onHashChange = (): void => {
      const { slideId, coachingTaskId } = readSlideHashParams();
      if (!slideId) {
        return;
      }
      const foundCourse = catalog.find((entry) =>
        entry.slides.some((slide) => slide.id === slideId),
      );
      if (foundCourse) {
        void openSlideById(foundCourse.course.id, slideId, { taskId: coachingTaskId });
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [catalog, openSlideById]);

  useEffect(() => {
    if (!menuOpen && !zoomUrl) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        setZoomUrl(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, zoomUrl]);

  const selectedCourseEntry = useMemo(
    () => catalog.find((entry) => entry.course.id === selectedCourseId) ?? null,
    [catalog, selectedCourseId],
  );

  const activeSlideSummary = useMemo(
    () =>
      selectedCourseEntry?.slides.find((slide) => slide.id === activeSlideId) ?? null,
    [selectedCourseEntry, activeSlideId],
  );

  const adjacentSlides = useMemo(() => {
    if (!selectedCourseEntry || !activeSlideSummary) {
      return { prev: null, next: null, nextLocked: false };
    }
    const list = selectedCourseEntry.slides;
    const idx = list.findIndex((slide) => slide.id === activeSlideSummary.id);
    const prev = idx > 0 ? list[idx - 1] : null;
    const next = idx >= 0 && idx < list.length - 1 ? list[idx + 1] : null;
    const nextStatus = next
      ? getSlideStatus(next, list, selectedCourseEntry.max_unlocked_order)
      : 'locked';
    return { prev, next, nextLocked: next !== null && nextStatus === 'locked' };
  }, [selectedCourseEntry, activeSlideSummary, getSlideStatus]);

  const openCourse = (courseId: string): void => {
    setSelectedCourseId(courseId);
    setActiveSlideId(null);
    setDetail(null);
    setView('course');
    setExpandedCourseIds((prev) => ({ ...prev, [courseId]: true }));
    setMenuOpen(false);
  };

  const openCoursesHome = (): void => {
    setView('courses');
    setActiveSlideId(null);
    setDetail(null);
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
        isEnglishCopy
          ? 'Please select an answer for every question before grading.'
          : 'すべての設問を選択してから判定してください。',
      );
      return;
    }
    setQuizBusy(true);
    setQuizError(null);
    try {
      const result = await submitCoachingSlideQuiz(activeSlideId, answers, activeTaskId, false);
      setQuizResult(result);
      if (result.cleared) {
        setActiveTaskCompleted(true);
        await refreshCatalog();
      }
    } catch {
      setQuizError(
        isEnglishCopy ? 'Could not grade your answers.' : '採点に失敗しました。もう一度お試しください。',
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
        setActiveTaskCompleted(true);
      }
      await refreshCatalog();
    } catch {
      setQuizError(
        isEnglishCopy ? 'Could not mark this slide cleared.' : 'クリア記録に失敗しました。',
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

  const toggleCourseAccordion = (courseId: string): void => {
    setExpandedCourseIds((prev) => ({ ...prev, [courseId]: !prev[courseId] }));
  };

  const localized = (ja: string, en: string): string => (isEnglishCopy ? en || ja : ja);

  if (loading) {
    return (
      <p className="text-gray-400 max-w-4xl mx-auto">
        {isEnglishCopy ? 'Loading slides…' : 'スライドを読み込み中…'}
      </p>
    );
  }

  if (catalog.length === 0) {
    return (
      <p className="text-gray-400 max-w-4xl mx-auto">
        {isEnglishCopy ? 'No slide courses are published yet.' : '公開中のスライドコースはまだありません。'}
      </p>
    );
  }

  const questions = detail?.quiz_questions ?? [];
  const coachingTaskCleared =
    activeTaskId !== null &&
    (activeTaskCompleted === true || quizResult?.cleared === true);
  const isCurrentCleared =
    activeTaskId !== null
      ? coachingTaskCleared
      : activeSlideSummary?.is_cleared === true || quizResult?.cleared === true;

  return (
    <div className="max-w-4xl mx-auto space-y-4">
      {/* 上部ナビゲーションバー（パンくず + 右アコーディオンメニューボタン） */}
      <nav
        aria-label={isEnglishCopy ? 'Slide navigation' : 'スライドナビゲーション'}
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
              {isEnglishCopy ? 'Courses' : 'コース一覧'}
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
                  {localized(
                    selectedCourseEntry.course.title,
                    selectedCourseEntry.course.title_en,
                  )}
                </button>
              </li>
            </>
          ) : null}
          {view === 'slide' && activeSlideSummary ? (
            <>
              <li className="text-gray-500" aria-hidden>
                <FaChevronRight className="text-[10px]" />
              </li>
              <li className="px-2 py-1 rounded-md font-bold text-emerald-300 bg-emerald-950/60">
                #{activeSlideSummary.order_index}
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
          <span>{isEnglishCopy ? 'Course menu' : 'コース一覧メニュー'}</span>
        </button>
      </nav>

      {/* 階層1: コース一覧 */}
      {view === 'courses' ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {catalog.map((entry) => {
            const totalCount = entry.slides.length;
            const clearedCount = entry.slides.filter((slide) => slide.is_cleared).length;
            const unlockedLimit = isAdmin
              ? totalCount
              : Math.min(entry.max_unlocked_order, totalCount);
            return (
              <button
                key={entry.course.id}
                type="button"
                onClick={() => openCourse(entry.course.id)}
                className="text-left rounded-xl border border-slate-700 bg-slate-800/80 hover:border-emerald-400/70 hover:bg-slate-800 p-4 transition-colors space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-base font-bold text-white">
                    {localized(entry.course.title, entry.course.title_en)}
                  </h3>
                  <FaChevronRight className="text-xs text-gray-400 shrink-0 mt-1" aria-hidden />
                </div>
                {(entry.course.description || entry.course.description_en) ? (
                  <p className="text-xs text-gray-300 line-clamp-2 whitespace-pre-line">
                    {localized(entry.course.description, entry.course.description_en)}
                  </p>
                ) : null}
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 font-semibold">
                    {isEnglishCopy
                      ? `Cleared ${clearedCount} / ${totalCount}`
                      : `クリア ${clearedCount} / ${totalCount}`}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-600 text-gray-300">
                    {unlockedLimit > 0
                      ? isEnglishCopy
                        ? `Unlocked up to #${unlockedLimit}`
                        : `#${unlockedLimit} まで解放`
                      : isEnglishCopy
                        ? 'Locked'
                        : '未解放'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      ) : null}

      {/* 階層2: コース内スライド番号一覧 */}
      {view === 'course' && selectedCourseEntry ? (
        <div className="rounded-xl border border-slate-700 bg-slate-800/80 p-4 space-y-4">
          <div>
            <h2 className="text-lg font-bold text-white">
              {localized(selectedCourseEntry.course.title, selectedCourseEntry.course.title_en)}
            </h2>
            {(selectedCourseEntry.course.description || selectedCourseEntry.course.description_en) ? (
              <p className="text-sm text-gray-300 mt-1 whitespace-pre-line">
                {localized(
                  selectedCourseEntry.course.description,
                  selectedCourseEntry.course.description_en,
                )}
              </p>
            ) : null}
          </div>

          {selectedCourseEntry.slides.length === 0 ? (
            <p className="text-sm text-gray-400">
              {isEnglishCopy ? 'No slides in this course yet.' : 'このコースにスライドはまだありません。'}
            </p>
          ) : (
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {selectedCourseEntry.slides.map((slide) => {
                const status = getSlideStatus(
                  slide,
                  selectedCourseEntry.slides,
                  selectedCourseEntry.max_unlocked_order,
                );
                const locked = status === 'locked';
                return (
                  <li key={slide.id}>
                    <button
                      type="button"
                      disabled={locked}
                      onClick={() => void openSlideById(selectedCourseEntry.course.id, slide.id)}
                      className={cn(
                        'w-full text-left rounded-xl border p-3.5 transition-colors flex items-center gap-3',
                        locked
                          ? 'border-slate-700/60 bg-slate-900/40 opacity-50 cursor-not-allowed'
                          : 'border-slate-600 bg-slate-900/60 hover:border-emerald-400/80 hover:bg-slate-900',
                      )}
                    >
                      <span
                        className={cn(
                          'w-9 h-9 rounded-lg flex items-center justify-center text-sm font-extrabold shrink-0',
                          status === 'cleared'
                            ? 'bg-emerald-600/30 text-emerald-300 border border-emerald-500/50'
                            : status === 'unlocked'
                              ? 'bg-slate-800 text-white border border-slate-500'
                              : 'bg-slate-800/60 text-gray-500 border border-slate-700',
                        )}
                      >
                        #{slide.order_index}
                      </span>
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-sm text-white truncate">
                          {localized(slide.title, slide.title_en)}
                        </p>
                        <p className="text-xs mt-0.5 text-gray-400">
                          {status === 'cleared'
                            ? isEnglishCopy
                              ? 'Cleared'
                              : 'クリア済み'
                            : status === 'unlocked'
                              ? isEnglishCopy
                                ? 'Available'
                                : '閲覧可能'
                              : isEnglishCopy
                                ? 'Locked'
                                : 'ロック中'}
                        </p>
                      </div>
                      {status === 'cleared' ? (
                        <FaCheckCircle className="text-emerald-400 shrink-0" aria-hidden />
                      ) : locked ? (
                        <FaLock className="text-gray-500 shrink-0 text-xs" aria-hidden />
                      ) : (
                        <FaChevronRight className="text-gray-400 shrink-0 text-xs" aria-hidden />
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
            <p className="text-gray-400">{isEnglishCopy ? 'Loading slide…' : 'スライドを読み込み中…'}</p>
          ) : !detail || detail.locked ? (
            <div className="space-y-3 py-6 text-center">
              <p className="text-gray-300">
                {isEnglishCopy
                  ? 'This slide is currently locked.'
                  : 'このスライドはまだ解放されていません。'}
              </p>
              {selectedCourseEntry ? (
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={() => openCourse(selectedCourseEntry.course.id)}
                >
                  {isEnglishCopy ? 'Back to slide list' : 'スライド一覧へ戻る'}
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
                        ? `${localized(selectedCourseEntry.course.title, selectedCourseEntry.course.title_en)} · #${activeSlideSummary.order_index}`
                        : `#${activeSlideSummary.order_index}`}
                    </p>
                  ) : null}
                  <h2 className="text-lg sm:text-xl font-bold text-white mt-0.5">
                    {localized(detail.title ?? '', detail.title_en ?? '')}
                  </h2>
                </div>
                {isCurrentCleared ? (
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/40 text-emerald-300 text-xs font-bold">
                    <FaCheckCircle aria-hidden />
                    {isEnglishCopy ? 'Cleared' : 'クリア済み'}
                  </span>
                ) : null}
              </header>

              {/* スライド本文ブロック */}
              <div className="space-y-4">
                {(detail.blocks ?? []).map((block, index) => {
                  const entry = block as Record<string, unknown>;
                  const type = typeof entry.type === 'string' ? entry.type : 'text';
                  if (type === 'link' && typeof entry.url === 'string' && entry.url.startsWith('https://')) {
                    const label =
                      typeof entry.caption === 'string' && entry.caption.length > 0
                        ? entry.caption
                        : entry.url;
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
                    return (
                      <p key={index} className="text-sm sm:text-base leading-relaxed text-gray-200 whitespace-pre-line">
                        <LinkedText text={entry.text} />
                      </p>
                    );
                  }
                  if (type === 'youtube' && typeof entry.url === 'string') {
                    const match = entry.url.match(/(?:youtu\.be\/|v=|embed\/)([\w-]+)/);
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
                          allowFullScreen
                        />
                      </div>
                    );
                  }
                  if (type === 'video' && typeof entry.url === 'string') {
                    return (
                      <video key={index} controls className="w-full rounded-lg bg-black" src={entry.url}>
                        <track kind="captions" />
                      </video>
                    );
                  }
                  if (type === 'audio' && typeof entry.url === 'string') {
                    return <audio key={index} controls className="w-full" src={entry.url} />;
                  }
                  if (type === 'image' && typeof entry.url === 'string') {
                    const imageUrl = entry.url;
                    const caption = typeof entry.caption === 'string' ? entry.caption : '';
                    return (
                      <figure key={index} className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => setZoomUrl(imageUrl)}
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

              {/* クイズ（最後にまとめて判定 + 正解数表示 + 全問正解でなくてもクリア可能） */}
              {questions.length > 0 ? (
                <div className="space-y-4 border-t border-slate-600 pt-5">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-bold text-base">
                      {isEnglishCopy ? 'Check Quiz' : '確認クイズ'}
                    </h3>
                    <span className="text-xs text-gray-400">
                      {isEnglishCopy
                        ? `${questions.length} question${questions.length === 1 ? '' : 's'}`
                        : `全 ${questions.length} 問`}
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
                          Q{qIndex + 1}. {question.prompt}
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
                                <span>{option.label}</span>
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
                              ? isEnglishCopy
                                ? '✓ Correct'
                                : '○ 正解'
                              : isEnglishCopy
                                ? '✕ Incorrect'
                                : '× 不正解'}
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
                          {isEnglishCopy
                            ? `Score: ${quizResult.correct_count} / ${quizResult.total_count} correct`
                            : `結果：${quizResult.total_count}問中 ${quizResult.correct_count}問 正解`}
                        </p>
                        {quizResult.cleared ? (
                          <span className="text-xs font-bold text-emerald-300">
                            {isEnglishCopy ? 'Slide cleared!' : 'このスライドをクリアしました！'}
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
                          {isEnglishCopy ? 'Play again' : 'もう一度'}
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
                            {isEnglishCopy ? 'Try again' : 'もう一度挑戦する'}
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm btn-primary"
                            disabled={quizBusy}
                            onClick={() => void handleMarkClearedAnyway()}
                          >
                            {quizBusy
                              ? '…'
                              : isEnglishCopy
                                ? 'Mark cleared and continue'
                                : 'このままクリアにする'}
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
                        : isEnglishCopy
                          ? 'Check answers'
                          : '回答を判定する'}
                    </button>
                  )}
                </div>
              ) : !isCurrentCleared ? (
                <div className="border-t border-slate-600 pt-4">
                  <button
                    type="button"
                    className="btn btn-sm btn-primary"
                    disabled={quizBusy}
                    onClick={() => void handleMarkClearedAnyway()}
                  >
                    {quizBusy
                      ? '…'
                      : activeTaskId
                        ? isEnglishCopy
                          ? 'Mark this day’s task complete'
                          : 'この日の課題をクリアにする'
                        : isEnglishCopy
                          ? 'Mark slide cleared'
                          : 'このスライドをクリアにする'}
                  </button>
                </div>
              ) : null}

              {/* 前へ・次へスライド移動 */}
              <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700 pt-4">
                {(() => {
                  const prevSlide = adjacentSlides.prev;
                  if (!prevSlide || !selectedCourseEntry) {
                    return <span />;
                  }
                  const targetCourseId = selectedCourseEntry.course.id;
                  return (
                    <button
                      type="button"
                      className="btn btn-sm btn-outline gap-1"
                      onClick={() => void openSlideById(targetCourseId, prevSlide.id)}
                    >
                      <FaChevronLeft className="text-xs" aria-hidden />
                      <span>
                        {isEnglishCopy
                          ? `Prev (#${prevSlide.order_index})`
                          : `前へ (#${prevSlide.order_index})`}
                      </span>
                    </button>
                  );
                })()}

                {(() => {
                  const nextSlide = adjacentSlides.next;
                  if (!nextSlide || !selectedCourseEntry) {
                    return null;
                  }
                  const targetCourseId = selectedCourseEntry.course.id;
                  return (
                    <button
                      type="button"
                      disabled={adjacentSlides.nextLocked}
                      className={cn(
                        'btn btn-sm gap-1',
                        adjacentSlides.nextLocked ? 'btn-disabled opacity-50' : 'btn-primary',
                      )}
                      onClick={() => void openSlideById(targetCourseId, nextSlide.id)}
                    >
                      <span>
                        {adjacentSlides.nextLocked
                          ? isEnglishCopy
                            ? `Locked (#${nextSlide.order_index})`
                            : `ロック中 (#${nextSlide.order_index})`
                          : isEnglishCopy
                            ? `Next (#${nextSlide.order_index})`
                            : `次へ (#${nextSlide.order_index})`}
                      </span>
                      <FaChevronRight className="text-xs" aria-hidden />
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
            aria-label={isEnglishCopy ? 'Close menu' : 'メニューを閉じる'}
            className="flex-1 cursor-default"
            onClick={() => setMenuOpen(false)}
          />
          <aside className="w-full max-w-sm h-full bg-slate-900 border-l border-slate-700 flex flex-col shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-slate-700">
              <h3 className="font-bold text-sm text-white">
                {isEnglishCopy ? 'Courses & Slides' : 'コース・スライドメニュー'}
              </h3>
              <button
                type="button"
                aria-label={isEnglishCopy ? 'Close' : '閉じる'}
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
                {isEnglishCopy ? 'All courses' : 'コース一覧トップへ'}
              </button>

              {catalog.map((entry) => {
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
                          {localized(entry.course.title, entry.course.title_en)}
                        </p>
                        <p className="text-[11px] text-gray-400">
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
                          {isEnglishCopy ? 'View slide list →' : 'このコースの一覧を見る →'}
                        </button>
                        {entry.slides.map((slide) => {
                          const status = getSlideStatus(
                            slide,
                            entry.slides,
                            entry.max_unlocked_order,
                          );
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
                                {localized(slide.title, slide.title_en)}
                              </span>
                              {status === 'cleared' ? (
                                <FaCheckCircle className="text-emerald-400 shrink-0" aria-hidden />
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
          </aside>
            </div>,
            document.body,
          )
        : null}
      {zoomUrl
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-4"
              role="presentation"
              onClick={() => setZoomUrl(null)}
            >
              <img src={zoomUrl} alt="" className="max-w-full max-h-full rounded-lg" />
            </div>,
            document.body,
          )
        : null}
    </div>
  );
};

export default CoachingSlidesPanel;
