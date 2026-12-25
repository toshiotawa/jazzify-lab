import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { FaCheckCircle, FaGamepad, FaLock, FaTimes } from 'react-icons/fa';
import {
  fetchCoachingFreePreviewSlide,
  type CoachingFreePreviewSlide,
  type CoachingReadOnly,
  type CoachingReadOnlyLesson,
} from '@/platform/coachingReadOnly';
import { LinkedText } from '@/components/ui/LinkedText';
import { groupCoachingCourses } from '@/utils/coachingCourseGroups';
import { resolveCoachingSlideImageCopy } from '@/utils/coachingSlideImage';
import {
  coachingTargetRankBadgeText,
  coachingTaskTypeLabel,
  parseCoachingSlideEmbeddedGameTaskBlock,
  resolveCoachingTaskTargetRank,
} from '@/utils/coachingTaskLaunch';
import CoachingMessagesPanel from './CoachingMessagesPanel';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { resolveLocalizedRecordField, type AppLocale } from '@/i18n/locales';
import { parseLocalizedI18nMap } from '@/platform/localizedI18n';
import {
  readCoachingCopyHostname,
  resolveCoachingCopyInJapan,
} from '@/utils/coachingRegionCopy';

interface Props {
  view: CoachingReadOnly;
  english: boolean;
  tab: 'today' | 'slides' | 'messages';
  onInfo: () => void;
}

const isSafeMediaUrl = (url: string): boolean =>
  url.startsWith('https://') || url.startsWith('/');

const formatDayCount = (dayNumber: number, totalDays?: number): string =>
  totalDays && totalDays > 0 ? `Day ${dayNumber} / ${totalDays}` : `Day ${dayNumber}`;

const readNonEmptyString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const resolveReadOnlyField = (
  record: object,
  field: string,
  locale: AppLocale,
): string => {
  const rawBase: unknown = Reflect.get(record, field);
  const baseValue = typeof rawBase === 'string' ? rawBase : '';
  const i18n = parseLocalizedI18nMap(Reflect.get(record, 'i18n'));
  const directLocalized = readNonEmptyString(i18n?.[locale]?.[field]);
  if (directLocalized !== null) {
    return directLocalized;
  }
  if (locale === 'ja') {
    return readNonEmptyString(Reflect.get(record, `${field}_ja`)) ?? baseValue;
  }
  const enValue = readNonEmptyString(Reflect.get(record, `${field}_en`));
  return resolveLocalizedRecordField(
    {
      [field]: baseValue,
      ...(enValue !== null ? { [`${field}_en`]: enValue } : {}),
      i18n,
    },
    field,
    locale,
  );
};

const CoachingReadOnlyPanel: React.FC<Props> = ({ view, english, tab, onInfo }) => {
  // 既存テストのストア mock はセレクタ無し呼び出しのため、セレクタを使わない。
  const profile = useAuthStore().profile;
  const profileCountry = profile?.country;
  const geoCountry = useGeoStore().country;
  const resolvedLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profileCountry ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale: AppLocale = english
    ? (resolvedLocale === 'ja' ? 'en' : resolvedLocale)
    : 'ja';
  // 講師による調整の記載は日本向けのみ。海外向けは講師を明記しない中立表現に揃える。
  const coachingInJapan = resolveCoachingCopyInJapan(
    profileCountry,
    geoCountry,
    readCoachingCopyHostname(),
  );
  const [selectedId, setSelectedId] = useState(view.days[0]?.id);
  const [previewActive, setPreviewActive] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewSlide, setPreviewSlide] = useState<CoachingFreePreviewSlide | null>(null);
  const [zoomImage, setZoomImage] = useState<{ url: string; caption: string } | null>(null);
  const previewRequestSeqRef = useRef(0);

  const day = view.days.find((item) => item.id === selectedId) ?? view.days[0];
  const groupedCourses = useMemo(
    () =>
      groupCoachingCourses(view.courses, (course) => ({
        title: resolveReadOnlyField(course, 'title', audienceLocale),
        category: resolveReadOnlyField(course, 'category', audienceLocale),
      })),
    [view.courses, audienceLocale],
  );
  const t = (ja: string, en: string): string => (english ? en : ja);

  useEffect(() => {
    if (tab !== 'slides') {
      previewRequestSeqRef.current += 1;
      setPreviewActive(false);
      setPreviewLoading(false);
      setPreviewError(null);
      setPreviewSlide(null);
      setZoomImage(null);
    }
  }, [tab]);

  useEffect(() => {
    if (!zoomImage) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setZoomImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [zoomImage]);

  const handleOpenFreePreview = async (lesson: CoachingReadOnlyLesson): Promise<void> => {
    if (!lesson.free_preview || !lesson.id) {
      return;
    }
    const requestSeq = previewRequestSeqRef.current + 1;
    previewRequestSeqRef.current = requestSeq;
    setPreviewActive(true);
    setPreviewLoading(true);
    setPreviewError(null);
    setPreviewSlide(null);
    try {
      const slide = await fetchCoachingFreePreviewSlide(lesson.id);
      if (requestSeq !== previewRequestSeqRef.current) {
        return;
      }
      setPreviewSlide(slide);
    } catch {
      if (requestSeq === previewRequestSeqRef.current) {
        setPreviewError(
          t('無料公開スライドの読み込みに失敗しました。', 'Could not load this free preview slide.'),
        );
      }
    } finally {
      if (requestSeq === previewRequestSeqRef.current) {
        setPreviewLoading(false);
      }
    }
  };

  const handleBackToCourses = (): void => {
    previewRequestSeqRef.current += 1;
    setPreviewActive(false);
    setPreviewLoading(false);
    setPreviewError(null);
    setPreviewSlide(null);
    setZoomImage(null);
  };

  const renderPreviewBlock = (block: Record<string, unknown>, index: number): React.ReactNode => {
    const embeddedTask = parseCoachingSlideEmbeddedGameTaskBlock(block);
    if (embeddedTask) {
      const embeddedI18n = parseLocalizedI18nMap(Reflect.get(block, 'i18n'));
      const title = resolveLocalizedRecordField(
        { title: embeddedTask.title, title_en: embeddedTask.titleEn, i18n: embeddedI18n },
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
      const typeLabel = coachingTaskTypeLabel(embeddedTask.taskType, english);
      const targetRankBadge = coachingTargetRankBadgeText(
        resolveCoachingTaskTargetRank({
          taskType: embeddedTask.taskType,
          clearConditions: embeddedTask.clearConditions,
          launchConfig: embeddedTask.launchConfig,
          earTrainingMode: embeddedTask.earTrainingMode,
          resolvedTargetRank: embeddedTask.resolvedTargetRank,
        }),
        english,
      );
      return (
        <div
          key={embeddedTask.id}
          className="rounded-xl border border-violet-500/45 bg-slate-900/65 p-4 space-y-2.5"
        >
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
          {title ? <h4 className="text-base font-bold text-white">{title}</h4> : null}
          {description ? (
            <p className="text-xs sm:text-sm text-gray-300 whitespace-pre-line">
              <LinkedText text={description} />
            </p>
          ) : null}
          <div className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-300">
            <FaLock className="shrink-0 text-slate-400" aria-hidden />
            <span>
              {t(
                'コーチング契約で課題に挑戦できます',
                'Subscribe to Coaching to play this challenge',
              )}
            </span>
          </div>
        </div>
      );
    }

    const type = typeof block.type === 'string' ? block.type : 'text';
    if (type === 'link' && typeof block.url === 'string' && block.url.startsWith('https://')) {
      const resolvedCaption = resolveReadOnlyField(block, 'caption', audienceLocale);
      const label = resolvedCaption.length > 0 ? resolvedCaption : block.url;
      return (
        <p key={index}>
          <a
            href={block.url}
            target="_blank"
            rel="noopener noreferrer"
            className="underline text-sky-300 break-all"
          >
            {label}
          </a>
        </p>
      );
    }
    if (type === 'text' && typeof block.text === 'string') {
      const textBody = resolveReadOnlyField(block, 'text', audienceLocale);
      return (
        <p
          key={index}
          className="text-sm sm:text-base leading-relaxed text-gray-200 whitespace-pre-line"
        >
          <LinkedText text={textBody} />
        </p>
      );
    }
    if (type === 'youtube' && typeof block.url === 'string') {
      const match = block.url.match(/(?:youtu\.be\/|v=|embed\/|shorts\/|live\/)([\w-]{6,})/);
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
    if (type === 'video' && typeof block.url === 'string' && isSafeMediaUrl(block.url)) {
      return (
        <video key={index} controls className="w-full rounded-lg bg-black" src={block.url}>
          <track kind="captions" />
        </video>
      );
    }
    if (type === 'audio' && typeof block.url === 'string' && isSafeMediaUrl(block.url)) {
      return <audio key={index} controls className="w-full" src={block.url} />;
    }
    if (type === 'image') {
      const resolvedImage = resolveCoachingSlideImageCopy(block, english, audienceLocale);
      if (!resolvedImage || !isSafeMediaUrl(resolvedImage.url)) {
        return null;
      }
      const { url: imageUrl, caption } = resolvedImage;
      return (
        <figure key={index} className="space-y-1.5">
          <button
            type="button"
            aria-label={caption || t('画像を拡大表示', 'Enlarge image')}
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
  };

  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-4 py-3">
        {view.archive ? (
          <div className="rounded-xl border border-violet-500/40 bg-violet-950/35 px-4 py-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <p className="text-sm font-bold text-violet-100">
                  {t('コーチングは現在お休み中です', 'Coaching is currently paused')}
                </p>
                <p className="text-xs sm:text-sm text-violet-200/90 leading-relaxed">
                  {t(
                    'これまでの練習記録は保存されています。再開すると、これまでの進捗を引き継いで練習できます。',
                    'Your practice history is saved. Resume anytime to continue right where you left off.',
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={onInfo}
                className="shrink-0 rounded-full bg-emerald-700 hover:bg-emerald-600 px-4 py-2 text-xs sm:text-sm font-bold text-white transition-colors"
              >
                {t('コーチングを再開する', 'Resume coaching')}
              </button>
            </div>
          </div>
        ) : (
          <div className="text-sm text-violet-200">
            {t('コーチング体験版 · 架空の受講者の例です。', 'Coaching preview · Example student')}
          </div>
        )}
      </div>

      <div key={tab} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        <div className="max-w-3xl mx-auto space-y-3">
          {tab === 'today' &&
            (day ? (
              <>
                <select
                  className="w-full rounded-lg bg-slate-800 border border-slate-600 px-3 py-2"
                  aria-label={t('練習日', 'Practice day')}
                  value={day.id}
                  onChange={(event) => setSelectedId(event.target.value)}
                >
                  {view.days.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.date ? `${item.date} · ` : ''}
                      {t('ブロック', 'Block ')}
                      {item.cycle} · {formatDayCount(item.number, item.total_days)}
                    </option>
                  ))}
                </select>
                <section className="rounded-xl bg-slate-800 p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-violet-200">
                    <span>
                      {t('ブロック', 'Block ')}
                      {day.cycle} · {formatDayCount(day.number, day.total_days)}
                    </span>
                    {day.date ? <span className="text-slate-400">({day.date})</span> : null}
                  </div>
                  {day.goal ? (
                    <p className="text-sm font-semibold text-emerald-300">
                      <span className="mr-1.5">{t('🎯 今回の目標', '🎯 Current Goal')}</span>
                      <span className="text-emerald-200 font-normal">{day.goal}</span>
                    </p>
                  ) : null}
                  <h2 className="text-lg font-bold">
                    {day.title || formatDayCount(day.number, day.total_days)}
                  </h2>
                  {day.comment ? (
                    <p className="text-sm text-slate-200 whitespace-pre-wrap">{day.comment}</p>
                  ) : null}
                  {day.tasks.map((task, i) => (
                    <div
                      key={i}
                      className={`flex items-start gap-3 border-t border-slate-700 pt-3 ${
                        task.done ? '' : 'text-slate-400'
                      }`}
                    >
                      {task.done ? (
                        <FaCheckCircle
                          className="mt-1 shrink-0 text-emerald-300"
                          title={t('完了', 'Completed')}
                        />
                      ) : (
                        <FaLock
                          className="mt-1 shrink-0 text-gray-400"
                          title={t('ロック中', 'Locked')}
                        />
                      )}
                      <div className="min-w-0 break-words">
                        <p className={task.done ? 'font-semibold text-white' : 'font-semibold text-slate-300'}>
                          {task.title}
                        </p>
                        {task.note ? (
                          <p className="mt-1 text-slate-300 whitespace-pre-wrap">{task.note}</p>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </section>
                {!view.archive ? (
                  <button
                    type="button"
                    onClick={onInfo}
                    className="w-full rounded-xl border border-emerald-500/50 bg-emerald-950/35 hover:bg-emerald-900/45 px-4 py-3 text-sm font-bold text-emerald-200 transition-colors"
                  >
                    {t(
                      '自分専用の練習プランを作ってもらう',
                      'Get your personalized practice plan',
                    )}
                  </button>
                ) : null}
              </>
            ) : (
              <p>{t('練習記録はまだありません。', 'No practice history yet.')}</p>
            ))}

          {tab === 'slides' &&
            (previewActive ? (
              <section className="rounded-xl border border-slate-700 bg-slate-800/90 p-4 sm:p-6 space-y-5">
                <button
                  type="button"
                  onClick={handleBackToCourses}
                  className="text-sm font-semibold text-emerald-300 hover:text-emerald-200 underline underline-offset-4"
                >
                  {t('← コース一覧に戻る', '← Back to courses')}
                </button>

                {previewLoading ? (
                  <p className="text-sm text-gray-300">
                    {t('スライドを読み込み中…', 'Loading slide…')}
                  </p>
                ) : previewError ? (
                  <p className="text-sm text-rose-300">{previewError}</p>
                ) : previewSlide ? (
                  <>
                    <header className="space-y-1.5 border-b border-slate-700 pb-3">
                      <span className="inline-flex items-center rounded-full border border-emerald-400/50 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-200">
                        {t('無料公開', 'Free preview')}
                      </span>
                      <h2 className="text-lg sm:text-xl font-bold text-white">
                        {resolveReadOnlyField(previewSlide, 'title', audienceLocale)}
                      </h2>
                    </header>

                    <div className="space-y-4">
                      {previewSlide.blocks.map((block, index) => renderPreviewBlock(block, index))}
                    </div>

                    {previewSlide.quiz_questions.length > 0 ? (
                      <div className="space-y-4 border-t border-slate-600 pt-5">
                        <h3 className="font-bold text-base text-white">
                          {t('確認クイズ', 'Check Quiz')}
                        </h3>
                        {previewSlide.quiz_questions.map((question, qIndex) => (
                          <fieldset
                            key={question.id}
                            className="rounded-lg border border-slate-700 bg-slate-900/40 p-3.5 space-y-2.5"
                          >
                            <legend className="text-sm font-semibold px-1 text-white">
                              Q{qIndex + 1}. {resolveReadOnlyField(question, 'prompt', audienceLocale)}
                            </legend>
                            <div className="space-y-2">
                              {question.options.map((option) => (
                                <label
                                  key={option.id}
                                  className="flex items-center gap-2.5 text-sm text-slate-300"
                                >
                                  <input type="radio" name={`preview_${question.id}`} disabled />
                                  <span>{resolveReadOnlyField(option, 'label', audienceLocale)}</span>
                                </label>
                              ))}
                            </div>
                          </fieldset>
                        ))}
                        <div className="inline-flex items-center gap-2 rounded-lg border border-slate-600 bg-slate-900/60 px-3 py-2 text-xs font-semibold text-slate-300">
                          <FaLock className="shrink-0 text-slate-400" aria-hidden />
                          <span>
                            {t(
                              'コーチング契約でクイズの採点・進捗記録ができます',
                              'Subscribe to Coaching to grade this quiz and save progress',
                            )}
                          </span>
                        </div>
                      </div>
                    ) : null}

                    <div className="border-t border-slate-700 pt-4 text-center">
                      <button
                        type="button"
                        onClick={onInfo}
                        className="w-full max-w-md rounded-full bg-emerald-700 hover:bg-emerald-600 py-3 font-bold text-white transition-colors"
                      >
                        {view.archive
                          ? t('コーチングを再開する', 'Resume coaching')
                          : t('コーチングの詳細を見る', 'Explore coaching')}
                      </button>
                    </div>
                  </>
                ) : null}
              </section>
            ) : (
              <>
                {!view.courses.length ? (
                  <p>{t('公開中のコースはありません。', 'No courses available.')}</p>
                ) : null}
                {groupedCourses.map((group) => (
                  <section key={group.key} className="space-y-2.5">
                    {group.category ? (
                      <header className="flex items-center justify-between gap-2 px-0.5 pt-1">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="h-4 w-1 rounded-full bg-emerald-400 shrink-0"
                            aria-hidden
                          />
                          <h2 className="text-sm font-bold text-slate-100 truncate">
                            {group.category}
                          </h2>
                        </div>
                        <span className="shrink-0 text-xs font-medium text-slate-400 tabular-nums">
                          {english
                            ? `${group.items.length} ${group.items.length === 1 ? 'course' : 'courses'}`
                            : `${group.items.length}コース`}
                        </span>
                      </header>
                    ) : null}

                    <div className="space-y-2">
                      {group.items.map(({ item: course, display }) => {
                        const courseDescription = resolveReadOnlyField(
                          course,
                          'description',
                          audienceLocale,
                        );
                        const hasFreePreview = course.lessons.some(
                          (lesson) => lesson.free_preview && lesson.id.length > 0,
                        );
                        return (
                          <details
                            key={course.id}
                            className="rounded-xl border border-slate-700/80 bg-slate-800/90 px-4"
                          >
                            <summary className="cursor-pointer py-3.5 font-bold list-none flex items-center justify-between gap-2.5">
                              <span className="flex items-center gap-2.5 min-w-0">
                                {display.number ? (
                                  <span className="inline-flex h-6 min-w-6 px-1.5 items-center justify-center rounded-md border border-slate-600 bg-slate-900/90 text-xs font-extrabold text-slate-200 tabular-nums shrink-0">
                                    {display.number}
                                  </span>
                                ) : null}
                                <span className="truncate text-white">{display.shortTitle}</span>
                              </span>
                              <span className="flex items-center gap-2 shrink-0">
                                {hasFreePreview ? (
                                  <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                                    {t('無料公開あり', 'Free preview')}
                                  </span>
                                ) : null}
                                <span className="text-xs font-medium text-slate-400 tabular-nums">
                                  ({course.lessons.length})
                                </span>
                              </span>
                            </summary>
                            {courseDescription.trim().length > 0 ? (
                              <p className="border-t border-slate-700/80 py-2.5 text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                                {courseDescription}
                              </p>
                            ) : null}
                            {course.lessons.map((lesson, i) => {
                              const lessonTitle = resolveReadOnlyField(
                                lesson,
                                'title',
                                audienceLocale,
                              );
                              const canOpenFreePreview = lesson.free_preview && lesson.id.length > 0;
                              if (canOpenFreePreview) {
                                return (
                                  <button
                                    key={lesson.id || i}
                                    type="button"
                                    onClick={() => void handleOpenFreePreview(lesson)}
                                    className="w-full flex items-center justify-between gap-3 border-t border-slate-700 py-3 text-left text-white hover:text-emerald-200 transition-colors"
                                  >
                                    <span className="flex items-center gap-2.5 min-w-0">
                                      <span className="shrink-0 rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                                        {t('無料公開', 'Free preview')}
                                      </span>
                                      <span className="truncate font-semibold">{lessonTitle}</span>
                                    </span>
                                    <span className="shrink-0 text-xs text-emerald-300">→</span>
                                  </button>
                                );
                              }
                              return (
                                <div
                                  key={lesson.id || i}
                                  className="flex items-center justify-between gap-3 border-t border-slate-700 py-3 text-slate-300"
                                >
                                  <span className="flex items-center gap-3 min-w-0">
                                    <FaLock
                                      className="shrink-0 text-gray-400"
                                      title={t('ロック中', 'Locked')}
                                    />
                                    <span className="truncate">{lessonTitle}</span>
                                  </span>
                                  {view.archive && (lesson.cleared || lesson.unlocked) ? (
                                    <span className="shrink-0 rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-semibold text-violet-200">
                                      {lesson.cleared
                                        ? t('クリア履歴あり', 'Cleared')
                                        : t('解放履歴あり', 'Unlocked previously')}
                                    </span>
                                  ) : null}
                                </div>
                              );
                            })}
                          </details>
                        );
                      })}
                    </div>
                  </section>
                ))}
              </>
            ))}

          {tab === 'messages' &&
            (view.archive ? (
              <CoachingMessagesPanel isEnglishCopy={english} readOnly />
            ) : (
              <>
                {view.examples.map((body, i) => (
                  <div
                    key={i}
                    className={i % 2 === 0 ? 'ml-auto w-fit max-w-[85%]' : 'w-fit max-w-[85%]'}
                  >
                    <p className="mb-1 text-xs text-violet-200">
                      {i % 2 === 0 ? t('受講者', 'Student') : t('コーチ', 'Coach')}
                    </p>
                    <p
                      className={
                        'rounded-xl px-4 py-3 ' + (i % 2 === 0 ? 'bg-emerald-800' : 'bg-slate-700')
                      }
                    >
                      {body}
                    </p>
                  </div>
                ))}
                <div className="mt-4 rounded-xl border border-slate-600/80 bg-slate-800/70 px-4 py-3 text-xs text-slate-300 leading-relaxed">
                  {coachingInJapan
                    ? t(
                        '※架空の会話例です。メッセージの返信は1日1回をめどに行い、約2週間に1度、ブロックが変わるタイミングで永吉俊雄がカリキュラムの調整や個別の返信も行います。',
                        '* Fictional example conversation. Messages are answered once a day, and your plan and assignments are updated roughly every two weeks (at each block transition).',
                      )
                    : t(
                        '※架空の会話例です。メッセージの返信は1日1回をめどに行い、約2週間（ブロック切替）ごとにプラン・課題が調整されます。',
                        '* Fictional example conversation. Messages are answered once a day, and your plan and assignments are updated roughly every two weeks (at each block transition).',
                      )}
                </div>
              </>
            ))}
        </div>
      </div>

      <div className="border-t border-slate-700 px-4 py-3 text-center">
        <button
          type="button"
          onClick={onInfo}
          className="w-full max-w-md rounded-full bg-emerald-700 hover:bg-emerald-600 py-3 font-bold"
        >
          {view.archive
            ? t('コーチングを再開する', 'Resume coaching')
            : t('コーチングの詳細を見る', 'Explore coaching')}
        </button>
      </div>

      {zoomImage
        ? createPortal(
            <div
              className="fixed inset-0 z-[80] bg-black/85 flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-label={t('拡大画像', 'Enlarged image')}
            >
              <button
                type="button"
                aria-label={t('閉じる', 'Close image')}
                className="absolute inset-0 cursor-default"
                onClick={() => setZoomImage(null)}
              />
              <button
                type="button"
                aria-label={t('閉じる', 'Close image')}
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
    </>
  );
};

export default CoachingReadOnlyPanel;
