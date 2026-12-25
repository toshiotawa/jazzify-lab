import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { fetchLessonByIdForDetail, fetchLessonsByCourse, LESSONS_CACHE_KEY } from '@/platform/supabaseLessons';
import { fetchLessonVideos, fetchLessonRequirements, LessonVideo, LessonRequirement, fetchLessonAttachments, LessonAttachment } from '@/platform/supabaseLessonContent';
import { updateLessonProgress, fetchUserLessonProgress, unlockFollowingContentAfterLessonClear, LessonProgress, LESSON_PROGRESS_CACHE_KEY } from '@/platform/supabaseLessonProgress';
import { awardPlayerXp } from '@/platform/supabasePlayerXp';
import { 
  checkAllRequirementsCompleted,
  fetchLessonRequirementsProgress,
  LessonRequirementProgress,
  fetchAggregatedRequirementsProgress
} from '@/platform/supabaseLessonRequirements';
import { clearSupabaseCache, clearCacheByKey } from '@/platform/supabaseClient';
import { log } from '@/utils/logger';
import { formatDefenseStarRank } from '@/game/defense/defenseCallResponseCombat';
import {
  fetchDefenseStageClearSummary,
  type DefenseStageClearSummary,
} from '@/platform/supabaseDefense';
import { useAuthStore } from '@/stores/authStore';
import { useToast, useToastStore } from '@/stores/toastStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import {
  fantasyStageDisplayDescription,
  lessonDisplayDescription,
  lessonDisplayTitle,
  lessonSongDisplayTitle,
} from '@/utils/lessonCopy';
import {
  buildBalloonRushLessonRequirementDisplay,
  buildEarTrainingLessonRequirementDisplay,
  buildTrainingGoalSetRequirementDisplay,
  buildVideoLessonRequirementDisplay,
  formatTrainingGoalSetProgressLabel,
} from '@/utils/lessonRequirementDisplay';
import { coachingGoalSetDisplayProgress, lessonRequirementClearScope } from '@/utils/coachingLessonClear';
import { computeTrainingGoalSetLessonRequirementProgress } from '@/utils/trainingGoalSetLessonRequirementProgress';
import type { TrainingScoreSummary } from '@/game/training/trainingTypes';
import { isLegendOnlyLessonRequirement } from '@/utils/lessonRequirementFilters';
import { buildLessonRequirementLaunchHash } from '@/utils/lessonRequirementLaunch';
import { useAppHashNavigate } from '@/hooks/useAppHashNavigate';
import { appNavigateHash } from '@/utils/appNavigation';
import { downloadEarTrainingOsmdScorePdf } from '@/utils/exportOsmdScorePdf';
import { isOsmdScoreDownloadMode } from '@/utils/osmdScorePdfExport';
import { useUtcResetInfo } from '@/utils/useUtcResetInfo';
import { useUserStatsStore } from '@/stores/userStatsStore';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { shouldIncludeDeveloperLessonCoursesForUser } from '@/utils/environment';
import { showPlayerXpToasts } from '@/utils/playerXpToast';
import { grantAndToastUserBadges } from '@/utils/badgeToasts';
import { Course, CourseDifficultyTier, Lesson, LessonSong, type BalloonRushStageRow, type DefenseStageRow, type EarTrainingMode, type VideoLessonStageRow } from '@/types';
import { normalizeCourseDifficultyTier } from '@/utils/courseDifficulty';
import {
  getFirstBlock1LessonId,
  getNextIncompleteBlock1LessonId,
  isLessonBlockPlayable,
  isSequentialCourse,
  isSoftLandingCourse,
} from '@/utils/softLanding';
import { markSoftLandingSessionDismissed } from '@/utils/softLandingResume';
import {
  isLessonDetailQuestCompleted,
  lessonCompletionBlockedToastCopy,
  lessonCompletionButtonCopy,
  lessonCompletionCalloutCopy,
  lessonCompletionErrorToastCopy,
  lessonCompletionSectionTitle,
  lessonCompletionSuccessToastCopy,
  lessonCompletionSuccessToastTitleCopy,
  playMapReturnToMapButtonCopy,
  resolveLessonCompletionState,
} from '@/utils/lessonCompletionCopy';
import { fetchCourseById, canAccessCourse, fetchUserCompletedCourses } from '@/platform/supabaseCourses';
import { forceClearCoachingLesson } from '@/platform/supabaseCoaching';
import { fetchAllUsers, type UserProfile } from '@/platform/supabaseAdmin';
import { shouldShowForceClear } from '@/utils/coachingAccess';
import { LinkedText } from '@/components/ui/LinkedText';
import GameHeader from '@/components/ui/GameHeader';
import { 
    FaCheck, 
    FaVideo,
    FaMusic,
    FaCheckCircle,
    FaFlagCheckered,
    FaChevronLeft,
    FaChevronRight,
    FaDownload,
    FaExternalLinkAlt,
    FaHome,
} from 'react-icons/fa';
import {
  getLessonNavigationInfo,
  getNavigationErrorMessage,
  getLessonBlockInfo,
  validateNavigation,
  cleanupLessonNavigationCache,
  clearNavigationCacheForCourse,
  getQuestCompletionModalKind,
  shouldSkipQuestReadyToCompleteForFreeTierPremiumUpsell,
  sortLessonsByOrder,
  buildLessonDetailHash,
  type LessonNavigationInfo,
  type QuestCompletionModalKind,
} from '@/utils/lessonNavigation';
import QuestCompletionModal from '@/components/lesson/QuestCompletionModal';
import QuestReadyToCompleteModal from '@/components/lesson/QuestReadyToCompleteModal';
import TaskClearNextStepModal from '@/components/lesson/TaskClearNextStepModal';
import { shouldShowQuestReadyToCompletePrompt, findNextIncompleteRequirements } from '@/utils/lessonRequirementProgress';
import { resolveJustClearedLessonSongId } from '@/utils/mainQuestJustCleared';
import {
  shouldShowMainQuestTaskAfterClearPrompt,
  shouldShowMainQuestTaskEntryPrompt,
} from '@/utils/mainQuestContinuation';
import type { TaskClearPromptMode } from '@/utils/lessonCompletionCopy';
import { lessonDetailPath } from '@/utils/appNavigation';
import { hasPlayMapNodeClear, recordPlayMapNodeClear, type PlayMapMode } from '@/platform/supabasePlayMap';
import WebPaywallModal from '@/components/ui/WebPaywallModal';
import SoftLandingOfferModal from '@/components/lesson/SoftLandingOfferModal';
import type { PaywallSource } from '@/utils/analytics/paywallSource';
import { isSoftLandingPaywallSource } from '@/utils/analytics/softLandingOffer';
import type { SoftLandingOfferEntry } from '@/utils/analytics/softLandingOffer';
import { useSoftLandingOffer } from '@/hooks/useSoftLandingOffer';
import { recordUserMilestoneFireAndForget } from '@/utils/analytics/milestones';
import { trackEvent } from '@/utils/analytics/ga';
import { SurvivalRequirementDetailLines } from '@/components/lesson/SurvivalRequirementDetailLines';
import {
  lessonSongHasInlineComposite,
} from '@/utils/survivalLessonDisplay';

/**
 * レッスン詳細画面
 * Path: /main/lessons/:lessonId または Hash: #lesson-detail?id=...
 */
const LessonDetailPage: React.FC = () => {
  const { lessonId: routeLessonId } = useParams<{ lessonId?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const goHash = useAppHashNavigate();
  const [hashLessonId, setHashLessonId] = useState<string | null>(null);
  const [hashAutoStart, setHashAutoStart] = useState(false);
  const [hashJustCleared, setHashJustCleared] = useState<string | null>(null);
  const lessonId = routeLessonId ?? hashLessonId;
  const routeAutoStart = searchParams.get('autoStart') === '1';
  const routeJustCleared = searchParams.get('justCleared');
  const routePlayMapNodeId = searchParams.get('playMapNodeId');
  const routePlayMapMode = searchParams.get('playMapMode');
  const [hashPlayMapNodeId, setHashPlayMapNodeId] = useState<string | null>(null);
  const [hashPlayMapMode, setHashPlayMapMode] = useState<PlayMapMode | null>(null);
  const playMapNodeId = routePlayMapNodeId ?? hashPlayMapNodeId;
  const playMapModeRaw = routePlayMapMode ?? hashPlayMapMode;
  const playMapMode: PlayMapMode | null =
    playMapModeRaw === 'code_run' || playMapModeRaw === 'defense' ? playMapModeRaw : null;
  const isPlayMapQuestContext = Boolean(playMapNodeId);
  const playMapReturnPath = playMapMode === 'defense' ? '/main/play' : '/main/courses';
  const autoStartFirstRequirement = routeLessonId ? routeAutoStart : hashAutoStart;
  const justClearedParam = resolveJustClearedLessonSongId({
    routeLessonId,
    routeJustCleared,
    hashJustCleared,
  });
  const open = Boolean(lessonId);
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [lessonProgress, setLessonProgress] = useState<LessonProgress | null>(null);
  const [videos, setVideos] = useState<LessonVideo[]>([]);
  const [requirements, setRequirements] = useState<LessonRequirement[]>([]);
  const [requirementsProgress, setRequirementsProgress] = useState<LessonRequirementProgress[]>([]);
  const [trainingSummaryByTrainingId, setTrainingSummaryByTrainingId] = useState<
    Map<string, TrainingScoreSummary>
  >(() => new Map());
  const [allRequirementsCompleted, setAllRequirementsCompleted] = useState(false);
  const [currentVideoIndex, setCurrentVideoIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [completing, setCompleting] = useState(false);
  const [playMapNodeCleared, setPlayMapNodeCleared] = useState(false);
  const isQuestMarkedComplete = isLessonDetailQuestCompleted({
    isPlayMapQuest: isPlayMapQuestContext,
    playMapNodeCleared,
    lessonCompleted: lessonProgress?.completed === true,
  });
  const [attachments, setAttachments] = useState<LessonAttachment[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadingOsmdScoreKey, setDownloadingOsmdScoreKey] = useState<string | null>(null);
  const [shouldHideVideos, setShouldHideVideos] = useState(false);
  const [courseDifficultyTier, setCourseDifficultyTier] = useState<CourseDifficultyTier | null>(null);
  const [defenseStageClears, setDefenseStageClears] = useState<
    Record<string, DefenseStageClearSummary | null>
  >({});
  const [lessonCourseIsMainQuest, setLessonCourseIsMainQuest] = useState(false);
  const [lessonCourseIsSoftLanding, setLessonCourseIsSoftLanding] = useState(false);
  const [lessonCourseMeta, setLessonCourseMeta] = useState<Course | null>(null);
  const [forceClearTargetUserId, setForceClearTargetUserId] = useState<string | null>(null);
  const [forceClearTargetLabel, setForceClearTargetLabel] = useState('');
  const [forceClearConfirmOpen, setForceClearConfirmOpen] = useState(false);
  const [forceClearBusy, setForceClearBusy] = useState(false);
  const [forceClearPickerOpen, setForceClearPickerOpen] = useState(false);
  const [forceClearUserQuery, setForceClearUserQuery] = useState('');
  const [adminUsers, setAdminUsers] = useState<UserProfile[] | null>(null);
  const [targetLessonCompleted, setTargetLessonCompleted] = useState<boolean | null>(null);
  const [targetLessonClearSource, setTargetLessonClearSource] = useState<string | null>(null);
  const [showSoftLandingOffer, setShowSoftLandingOffer] = useState(false);
  const [softLandingOfferEntry, setSoftLandingOfferEntry] = useState<SoftLandingOfferEntry>('chapter_complete');

  const { profile, user } = useAuthStore();
  const toast = useToast();
  const lessonLoadGenerationRef = useRef(0);
  const navigationFetchGenerationRef = useRef(0);
  const [navigationLoading, setNavigationLoading] = useState(false);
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
  const { isPremiumMember, effectiveRank } = useBillingAwareMembership(isEnglishCopy ? 'en' : 'ja');
  const lessonCourseIsSequential = lessonCourseIsMainQuest || lessonCourseIsSoftLanding;
  const {
    nextCourse: nextSoftLandingCourse,
    reload: reloadSoftLandingOffer,
    setExcludeCourseId: setSoftLandingExcludeCourseId,
    trackOfferViewed,
    trackOfferAccepted,
    trackOfferDismissed,
  } = useSoftLandingOffer({
    userId: profile?.id,
    enabled: !isPremiumMember,
    entry: softLandingOfferEntry,
  });
  const { todayKey, resetLabel } = useUtcResetInfo(isEnglishCopy);

  const practiceCopy = useMemo(
    () => ({
      sectionTitle: isEnglishCopy ? 'Practice tasks' : '実習課題',
      taskFallback: (n: number) => (isEnglishCopy ? `Task ${n}` : `課題 ${n}`),
      progressLabel: isEnglishCopy ? 'Progress' : '進捗',
      dayLabel: (n: number) => (isEnglishCopy ? `Day ${n}` : `${n}日目`),
      todayCleared: isEnglishCopy ? "Today's goal: Cleared" : '本日の課題: クリア済み',
      todayProgress: (cur: number, req: number) =>
        isEnglishCopy
          ? `Today's progress: ${cur}/${req} clears`
          : `本日の進捗: ${cur}/${req}回`,
      remainingClears: (n: number) => (isEnglishCopy ? ` (${n} more)` : ` (あと${n}回)`),
      startPractice: isEnglishCopy ? 'Start practice' : '練習開始',
      retry: isEnglishCopy ? 'Retry' : '再挑戦',
      downloadScore: isEnglishCopy ? 'Download score' : '譜面ダウンロード',
      downloadScoreBusy: isEnglishCopy ? 'Creating PDF…' : 'PDF作成中…',
      downloadScoreFailed: isEnglishCopy ? 'Could not create score PDF.' : '譜面PDFの作成に失敗しました。',
      noTasks: isEnglishCopy ? 'No practice tasks yet.' : '実習課題がありません',
      optionalTaskNotice: isEnglishCopy
        ? 'This task is not required to clear.'
        : 'この課題はクリア必須ではありません。',
      daysProgressFmt: (a: number, b: number, perDay?: number) =>
        perDay !== undefined
          ? isEnglishCopy
            ? `${a} of ${b} days cleared (${perDay} per day)`
            : `${a}日クリア / 必要${b}日（1日${perDay}回）`
          : isEnglishCopy
            ? `${a} of ${b} days cleared`
            : `${a}日クリア / 必要${b}日`,
      countProgressFmt: (a: number, b: number) =>
        isEnglishCopy ? `${a} of ${b} clears` : `${a}回クリア / 必要${b}回`,
      forceClear: isEnglishCopy ? 'Mark lesson cleared' : 'レッスンをクリア扱いにする',
      forceCleared: isEnglishCopy ? 'Marked cleared without XP.' : '強制クリア済み（XPなし）',
      forceClearTitle: isEnglishCopy ? 'Mark this lesson cleared?' : 'このレッスンをクリア扱いにしますか？',
      forceClearBody: isEnglishCopy
        ? 'Tasks stay as they are. This does not add score, XP, or ranking. It cannot be undone.'
        : '課題のクリア状態はそのままです。スコア・XP・ランキングには入りません。この操作は取り消せません。',
      forceClearConfirm: isEnglishCopy ? 'Mark cleared' : 'クリア扱いにする',
      forceClearCancel: isEnglishCopy ? 'Cancel' : 'キャンセル',
      forceClearFailed: isEnglishCopy ? 'Could not mark this lesson cleared.' : 'クリア扱いにできませんでした。',
      forceClearDone: isEnglishCopy ? 'Marked the lesson cleared.' : 'レッスンをクリア扱いにしました。',
      forceClearTarget: isEnglishCopy ? 'Clear for' : 'クリア対象',
      forceClearSelf: isEnglishCopy ? 'You' : '自分',
      forceClearChange: isEnglishCopy ? 'Change' : '変更',
      forceClearPick: isEnglishCopy ? 'Choose a student' : '対象ユーザー',
      forceClearSearch: isEnglishCopy ? 'Name or email' : '名前またはメール',
      forceClearProgressFailed: isEnglishCopy
        ? "Could not load that student's progress."
        : '対象ユーザーの進捗を読み込めませんでした。',
      forceClearUsersFailed: isEnglishCopy ? 'Could not load users.' : 'ユーザー一覧を読み込めませんでした。',
    }),
    [isEnglishCopy],
  );

  useEffect(() => {
    const courseId = lesson?.course_id;
    const lessonId = lesson?.id;
    const targetId = forceClearTargetUserId;
    if (!courseId || !lessonId || !targetId || profile?.isAdmin !== true || targetId === profile.id) {
      setTargetLessonCompleted(null);
      setTargetLessonClearSource(null);
      return;
    }
    let cancelled = false;
    void fetchUserLessonProgress(courseId, targetId, { forceRefresh: true })
      .then((rows) => {
        if (cancelled) return;
        const row = rows.find((progress) => progress.lesson_id === lessonId);
        setTargetLessonCompleted(row?.completed === true);
        setTargetLessonClearSource(row?.clear_source ?? null);
      })
      .catch(() => {
        if (!cancelled) {
          setTargetLessonCompleted(null);
          toast.error(practiceCopy.forceClearProgressFailed);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    forceClearTargetUserId,
    lesson?.course_id,
    lesson?.id,
    practiceCopy.forceClearProgressFailed,
    profile?.id,
    profile?.isAdmin,
    toast,
  ]);

  const applyForceClear = async () => {
    const targetUserId = forceClearTargetUserId ?? profile?.id;
    const lessonId = lesson?.id;
    const courseId = lesson?.course_id;
    if (!targetUserId || !lessonId || !courseId) return;
    setForceClearBusy(true);
    try {
      await forceClearCoachingLesson(targetUserId, lessonId);
      await unlockFollowingContentAfterLessonClear(targetUserId, courseId, lessonId);
      if (targetUserId === profile?.id) {
        setLessonProgress(prev => prev
          ? { ...prev, completed: true, clear_source: 'force', completion_date: new Date().toISOString() }
          : {
              id: '',
              user_id: targetUserId,
              lesson_id: lessonId,
              course_id: courseId,
              completed: true,
              clear_source: 'force',
              completion_date: new Date().toISOString(),
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            });
      } else {
        setTargetLessonCompleted(true);
        setTargetLessonClearSource('force');
      }
      toast.success(practiceCopy.forceClearDone);
      setForceClearConfirmOpen(false);
    } catch {
      toast.error(practiceCopy.forceClearFailed);
    } finally {
      setForceClearBusy(false);
    }
  };

  const openForceClearPicker = () => {
    setForceClearPickerOpen(true);
    if (adminUsers) return;
    void fetchAllUsers()
      .then((users) => setAdminUsers(users))
      .catch(() => {
        toast.error(practiceCopy.forceClearUsersFailed);
      });
  };

  const filteredAdminUsers = useMemo(() => {
    const query = forceClearUserQuery.trim().toLowerCase();
    if (!query || !adminUsers) return [];
    const matches: UserProfile[] = [];
    for (const candidate of adminUsers) {
      if (matches.length >= 20) break;
      const nickname = candidate.nickname.toLowerCase();
      const email = candidate.email.toLowerCase();
      if (nickname.includes(query) || email.includes(query)) {
        matches.push(candidate);
      }
    }
    return matches;
  }, [adminUsers, forceClearUserQuery]);
  const { fetchStats } = useUserStatsStore();

  const visibleAttachments = useMemo(
    () => attachments.filter(att => !att.platinum_only || isPremiumMember),
    [attachments, isPremiumMember]
  );
  const platinumOnlyCount = useMemo(
    () => attachments.filter(att => att.platinum_only).length,
    [attachments]
  );
  const showPlatinumNotice = !isPremiumMember && platinumOnlyCount > 0;
  const shouldDisplayAttachmentsSection = visibleAttachments.length > 0 || showPlatinumNotice;

  const [navigationInfo, setNavigationInfo] = useState<LessonNavigationInfo | null>(null);
  const [isNavigating, setIsNavigating] = useState(false);
  const autoStartConsumedRef = useRef(false);

  useEffect(() => {
    if (routeLessonId) {
      setIsNavigating(false);
      return undefined;
    }
    const syncFromHash = (): void => {
      const hash = window.location.hash;
      if (hash.startsWith('#lesson-detail')) {
        const query = hash.split('?')[1] || '';
        const params = new URLSearchParams(query);
        setHashLessonId(params.get('id'));
        setHashAutoStart(params.get('autoStart') === '1');
        setHashJustCleared(params.get('justCleared'));
        setHashPlayMapNodeId(params.get('playMapNodeId'));
        const mode = params.get('playMapMode');
        setHashPlayMapMode(mode === 'code_run' || mode === 'defense' ? mode : null);
      } else {
        setHashLessonId(null);
        setHashAutoStart(false);
        setHashJustCleared(null);
        setHashPlayMapNodeId(null);
        setHashPlayMapMode(null);
      }
      setIsNavigating(false);
    };
    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => {
      window.removeEventListener('hashchange', syncFromHash);
      if (lesson?.course_id && lessonId) {
        cleanupLessonNavigationCache(lessonId, lesson.course_id);
      }
    };
  }, [lesson?.course_id, lessonId, routeLessonId]);

  useEffect(() => {
    if (!lesson?.lesson_songs || !user?.id) {
      setDefenseStageClears({});
      return undefined;
    }
    const stageIds = lesson.lesson_songs
      .map((ls) => (ls.is_defense ? ls.defense_stage_id : null))
      .filter((id): id is string => Boolean(id));
    if (stageIds.length === 0) {
      setDefenseStageClears({});
      return undefined;
    }
    let cancelled = false;
    void Promise.all(
      stageIds.map(async (stageId) => {
        const summary = await fetchDefenseStageClearSummary(stageId);
        return [stageId, summary] as const;
      }),
    ).then((rows) => {
      if (cancelled) return;
      setDefenseStageClears(Object.fromEntries(rows));
    });
    return () => {
      cancelled = true;
    };
  }, [lesson?.lesson_songs, user?.id]);

  const loadLessonData = useCallback(async (targetLessonId: string) => {
    const loadGen = ++lessonLoadGenerationRef.current;
    const isStale = () => loadGen !== lessonLoadGenerationRef.current;
    const pushToast = useToastStore.getState().push;
    setLessonCourseIsMainQuest(false);
    setNavigationInfo(null);
    setNavigationLoading(true);
    setLoading(true);

    try {
      // レッスン情報、動画、進捗を並行取得
      const [lessonData, videosData, requirementsProgress, allCompleted, attachmentsData, playMapCleared] = await Promise.all([
        fetchLessonByIdForDetail(targetLessonId),
        fetchLessonVideos(targetLessonId, { audience: 'user', useEnglishUi: isEnglishCopy }),
        fetchLessonRequirementsProgress(targetLessonId),
        checkAllRequirementsCompleted(targetLessonId),
        fetchLessonAttachments(targetLessonId, { audience: 'user', useEnglishUi: isEnglishCopy }),
        playMapNodeId
          ? hasPlayMapNodeClear(playMapNodeId).catch(() => false)
          : Promise.resolve(false),
      ]);

      if (isStale()) {
        return;
      }

      setLesson(lessonData);
      setPlayMapNodeCleared(playMapCleared);
      if (lessonData?.course_id) {
        clearCacheByKey(LESSONS_CACHE_KEY(lessonData.course_id));
      }
      setVideos(videosData);
      setAttachments(attachmentsData || []);
      
      // lesson_songsをrequirementsとして設定（後方互換性のため）
      if (lessonData?.lesson_songs) {
        const requirementsFromLessonSongs = lessonData.lesson_songs
          .filter((ls) => !isLegendOnlyLessonRequirement(ls))
          .map(ls => ({
          lesson_id: ls.lesson_id,
          song_id: ls.song_id,
          lesson_song_id: ls.id,
          clear_conditions: ls.clear_conditions,
          is_fantasy: ls.is_fantasy,
          is_survival: ls.is_survival,
          is_survival_tutorial: ls.is_survival_tutorial,
          survival_tutorial_script_id: ls.survival_tutorial_script_id,
          is_ear_training_tutorial: ls.is_ear_training_tutorial,
          ear_training_tutorial_script_id: ls.ear_training_tutorial_script_id,
          survival_random_chords: ls.survival_random_chords,
          survival_stage_number: ls.survival_stage_number,
          survival_map_category: ls.survival_map_category,
          survival_composite_config: ls.survival_composite_config,
          survival_lesson_overrides: ls.survival_lesson_overrides,
          is_ear_training: ls.is_ear_training,
          is_balloon_rush: ls.is_balloon_rush,
          balloon_rush_stage_id: ls.balloon_rush_stage_id,
          balloon_rush_stage: ls.balloon_rush_stage,
          is_video_lesson: ls.is_video_lesson,
          video_lesson_stage_id: ls.video_lesson_stage_id,
          video_lesson_stage: ls.video_lesson_stage,
          is_defense: ls.is_defense,
          is_input_tutorial: ls.is_input_tutorial,
          defense_stage_id: ls.defense_stage_id,
          defense_stage: ls.defense_stage,
          is_training: ls.is_training,
          training_id: ls.training_id,
          training: ls.training,
          is_training_goal_set: ls.is_training_goal_set,
          training_goal_set_id: ls.training_goal_set_id,
          training_goal_set: ls.training_goal_set,
          ear_training_stage: ls.ear_training_stage,
          ear_training_stage_id: ls.ear_training_stage_id,
          fantasy_stage: ls.fantasy_stage,
          fantasy_stage_id: ls.fantasy_stage_id,
          title: ls.title,
          title_en: ls.title_en,
          i18n: ls.i18n,
          is_clear_required: ls.is_clear_required,
        } as LessonRequirement & { is_fantasy?: boolean; is_survival?: boolean; is_balloon_rush?: boolean; is_video_lesson?: boolean; is_defense?: boolean; is_ear_training?: boolean; balloon_rush_stage_id?: string | null; balloon_rush_stage?: BalloonRushStageRow | null; video_lesson_stage_id?: string | null; video_lesson_stage?: VideoLessonStageRow | null; defense_stage_id?: string | null; defense_stage?: DefenseStageRow | null; survival_random_chords?: import('@/types').SurvivalLessonRandomChordEntry[]; survival_stage_number?: number; survival_map_category?: 'basic' | 'songs' | 'phrases' | 'lesson' | null; fantasy_stage?: unknown; fantasy_stage_id?: string; ear_training_stage?: unknown; ear_training_stage_id?: string; lesson_song_id?: string; title?: string | null; title_en?: string | null }));
        setRequirements(requirementsFromLessonSongs);
      }
      
      setRequirementsProgress(requirementsProgress);
      setAllRequirementsCompleted(allCompleted);

      const hasTrainingGoalSetRequirement = lessonData?.lesson_songs?.some(
        (ls) => ls.is_training_goal_set === true && !isLegendOnlyLessonRequirement(ls),
      ) === true;
      if (hasTrainingGoalSetRequirement && profile?.id) {
        try {
          const { fetchMyTrainingSummary } = await import('@/platform/supabaseTraining');
          const summary = await fetchMyTrainingSummary();
          if (isStale()) {
            return;
          }
          setTrainingSummaryByTrainingId(
            new Map(summary.map((row) => [row.trainingId, row])),
          );
        } catch {
          if (!isStale()) {
            setTrainingSummaryByTrainingId(new Map());
          }
        }
      } else if (!isStale()) {
        setTrainingSummaryByTrainingId(new Map());
      }
      
      // 直接アクセス時のコース受講可否ガード（コース・進捗を並列取得）
      let isMainQuestCourse = false;
      let isSoftLandingCourseFlag = false;
      if (lessonData?.course_id && user?.id) {
        const includeDevCourses = shouldIncludeDeveloperLessonCoursesForUser(profile?.isAdmin);
        const [course, completedCourses, userProgress] = await Promise.all([
          fetchCourseById(lessonData.course_id, { includeDeveloperCourses: includeDevCourses }),
          fetchUserCompletedCourses(user.id, { includeDeveloperCourses: includeDevCourses }),
          fetchUserLessonProgress(lessonData.course_id),
        ]);
        if (isStale()) {
          return;
        }
        const thisLessonProgress = userProgress.find(p => p.lesson_id === targetLessonId);
        setLessonProgress(thisLessonProgress || null);
        if (isStale()) {
          return;
        }
        if (course) {
          setShouldHideVideos(false);
          setCourseDifficultyTier(normalizeCourseDifficultyTier(course.difficulty_tier));
          setLessonCourseMeta(course);
          isMainQuestCourse = course.is_main_course === true;
          isSoftLandingCourseFlag = isSoftLandingCourse(course);
          const access = canAccessCourse(
            course,
            effectiveRank,
            completedCourses,
            isEnglishCopy,
            audienceLocale,
          );
          if (access.kind === 'denied') {
            pushToast(
              access.reason
                || (isEnglishCopy ? 'You cannot access this course.' : 'このコースにはアクセスできません'),
              'warning',
            );
            goHash('#lessons');
            return;
          }
          const lessonBlockNum = lessonData.block_number ?? 1;
          if (!isLessonBlockPlayable(course, lessonBlockNum, isPremiumMember)) {
            setPaywallSource(isSoftLandingCourseFlag ? 'soft_landing' : 'main_quest');
            setPaywallRedirectToLessonsOnClose(true);
            setShowPaywall(true);
            return;
          }
          setLessonCourseIsMainQuest(isMainQuestCourse);
          setLessonCourseIsSoftLanding(isSoftLandingCourseFlag);
        } else {
          setCourseDifficultyTier(null);
          setLessonCourseMeta(null);
          setLessonCourseIsMainQuest(false);
          setLessonCourseIsSoftLanding(false);
        }
      }
      
      if (videosData.length > 0) {
        setCurrentVideoIndex(0);
      }
      

      
    } catch (e: unknown) {
      if (!isStale()) {
        pushToast(
          isEnglishCopy ? 'Failed to load quest data.' : 'クエストデータの読み込みに失敗しました',
          'error',
        );
      }
      log.error('Error loading lesson data:', e);
    } finally {
      if (loadGen === lessonLoadGenerationRef.current) {
        setLoading(false);
      }
    }
  }, [isEnglishCopy, isPremiumMember, profile?.isAdmin, user?.id, effectiveRank, playMapNodeId, goHash, audienceLocale]);

  useEffect(() => {
    setNavigationInfo(null);
    setNavigationLoading(true);
  }, [lessonId]);

  useEffect(() => {
    if (!lessonId || !lesson?.course_id || loading) {
      return undefined;
    }
    const fetchGen = ++navigationFetchGenerationRef.current;
    const fetchForLessonId = lessonId;
    const fetchForCourseId = lesson.course_id;
    setNavigationLoading(true);
    void (async () => {
      try {
        const navInfo = await getLessonNavigationInfo(
          fetchForLessonId,
          fetchForCourseId,
          effectiveRank,
          {
            isMainQuest: lessonCourseIsMainQuest,
            isSoftLanding: lessonCourseIsSoftLanding,
            isPremiumMember,
            course: lessonCourseMeta ?? undefined,
          },
        );
        if (
          fetchGen === navigationFetchGenerationRef.current
          && fetchForLessonId === lessonId
        ) {
          setNavigationInfo(navInfo);
        }
      } catch (navError) {
        log.error('Navigation info loading error:', navError);
      } finally {
        if (fetchGen === navigationFetchGenerationRef.current) {
          setNavigationLoading(false);
        }
      }
    })();
    return undefined;
  }, [
    effectiveRank,
    lesson?.course_id,
    lessonCourseIsMainQuest,
    lessonCourseIsSoftLanding,
    lessonCourseMeta,
    lessonId,
    loading,
    isPremiumMember,
  ]);

  useEffect(() => {
    if (open && lessonId) {
      void loadLessonData(lessonId);
    }
  }, [open, lessonId, loadLessonData]);

  useEffect(() => {
    const reloadOnReturn = (): void => {
      if (window.location.hash.startsWith('#lesson-detail') && lessonId) {
        void loadLessonData(lessonId);
      }
    };
    window.addEventListener('hashchange', reloadOnReturn);
    return () => window.removeEventListener('hashchange', reloadOnReturn);
  }, [lessonId, loadLessonData]);

  const prefetchPracticeResources = useCallback((req: LessonRequirement) => {
    const extended = req as LessonRequirement & {
      is_ear_training?: boolean;
      is_ear_training_tutorial?: boolean;
      is_survival?: boolean;
      is_survival_tutorial?: boolean;
      is_fantasy?: boolean;
      is_defense?: boolean;
      ear_training_stage?: { id?: string; mode?: EarTrainingMode };
      ear_training_stage_id?: string;
      lesson_song_id?: string;
      survival_composite_config?: Parameters<typeof lessonSongHasInlineComposite>[0];
    };
    if (extended.is_ear_training && !extended.is_ear_training_tutorial) {
      void import('@/utils/prefetchEarTrainingScreenChunks').then(({ prefetchEarTrainingResourcesForLesson }) => {
        prefetchEarTrainingResourcesForLesson(
          [{
            lessonSongId: extended.lesson_song_id ?? '',
            stageId: extended.ear_training_stage?.id ?? extended.ear_training_stage_id,
            mode: extended.ear_training_stage?.mode,
          }],
          { progress: requirementsProgress },
        );
      }).catch(() => undefined);
    }
    if (
      extended.is_survival
      && !extended.is_survival_tutorial
      && !lessonSongHasInlineComposite(extended.survival_composite_config)
    ) {
      void import('@/components/survival/SurvivalMain').catch(() => undefined);
      void import('@/components/survival/SurvivalStageDefinitions').then(({ fetchAllStages }) => {
        void fetchAllStages();
      }).catch(() => undefined);
    }
    if (extended.is_fantasy) {
      void import('@/components/fantasy/FantasyMain').catch(() => undefined);
    }
    if (extended.is_defense) {
      void import('@/components/defense/DefenseMain').catch(() => undefined);
    }
    if (extended.is_ear_training && !extended.is_ear_training_tutorial) {
      void import('@/components/earTraining/EarTrainingMain').catch(() => undefined);
    }
  }, [requirementsProgress]);

  const launchRequirement = useCallback((req: LessonRequirement) => {
    const extended = req as LessonRequirement & {
      is_fantasy?: boolean;
      is_survival?: boolean;
      is_survival_tutorial?: boolean;
      is_ear_training_tutorial?: boolean;
      is_ear_training?: boolean;
      is_balloon_rush?: boolean;
      is_video_lesson?: boolean;
      is_defense?: boolean;
      is_training?: boolean;
      is_training_goal_set?: boolean;
    };
    const isFantasy = extended.is_fantasy || false;
    const isSurvivalTutorial = extended.is_survival_tutorial || false;
    const isEarTrainingTutorial = extended.is_ear_training_tutorial || false;
    const isSurvival = extended.is_survival || isSurvivalTutorial || false;
    const isEarTraining = extended.is_ear_training || isEarTrainingTutorial || false;
    const isBalloonRush = extended.is_balloon_rush === true;
    const isVideoLesson = extended.is_video_lesson === true;
    const isDefense = extended.is_defense === true;
    const isTraining = extended.is_training === true;
    const isTrainingGoalSet = extended.is_training_goal_set === true;

    if (
      (isFantasy || isSurvival || isEarTraining || isBalloonRush || isVideoLesson || isDefense || isTraining || isTrainingGoalSet)
      && !isPremiumMember
      && !(
        lessonCourseMeta
        && isLessonBlockPlayable(lessonCourseMeta, lesson?.block_number ?? 1, isPremiumMember)
      )
    ) {
      toast.warning(
        isEnglishCopy
          ? 'This task requires Premium.'
          : 'この課題はプレミアム会員のみプレイできます。',
      );
      return;
    }

    void import('@/utils/MidiController').then(({ markAudioUserInteraction }) => {
      markAudioUserInteraction();
    }).catch(() => undefined);
    prefetchPracticeResources(req);

    const launchHash = buildLessonRequirementLaunchHash({
      ...extended,
      coaching_only: lessonCourseMeta?.coaching_only === true,
    }, {
      playMapNodeId: playMapNodeId ?? undefined,
      playMapMode: playMapMode ?? undefined,
    });
    if (!launchHash) {
      if (isBalloonRush) {
        toast.warning(
          isEnglishCopy ? 'Balloon rush stage is not configured.' : '風船ラッシュステージが設定されていません。',
        );
      } else if (isVideoLesson) {
        toast.warning(
          isEnglishCopy ? 'Video lesson stage is not configured.' : '動画視聴ステージが設定されていません。',
        );
      } else if (isDefense) {
        toast.warning(
          isEnglishCopy ? 'Defense stage is not configured.' : 'ディフェンスステージが設定されていません。',
        );
      } else if (isTraining) {
        toast.warning(
          isEnglishCopy ? 'Training is not configured.' : 'トレーニングが設定されていません。',
        );
      } else if (isTrainingGoalSet) {
        toast.warning(
          isEnglishCopy ? 'Training goal set is not configured.' : 'トレーニング目標セットが設定されていません。',
        );
      }
      return;
    }
    appNavigateHash(navigate, launchHash);
  }, [
    isEnglishCopy,
    isPremiumMember,
    lesson?.block_number,
    lessonCourseMeta,
    navigate,
    playMapMode,
    playMapNodeId,
    prefetchPracticeResources,
    toast,
  ]);

  const [showNextLessonPrompt, setShowNextLessonPrompt] = useState(false);
  const [questCompletionModalKind, setQuestCompletionModalKind] = useState<QuestCompletionModalKind>('none');
  const [showPaywall, setShowPaywall] = useState(false);
  const [paywallSource, setPaywallSource] = useState<PaywallSource>('main_quest');
  const [paywallRedirectToLessonsOnClose, setPaywallRedirectToLessonsOnClose] = useState(false);
  const [showReadyToCompletePrompt, setShowReadyToCompletePrompt] = useState(false);
  const [showTaskClearNextStepModal, setShowTaskClearNextStepModal] = useState(false);
  const [nextTaskAfterClear, setNextTaskAfterClear] = useState<LessonRequirement | null>(null);
  const [taskClearPromptMode, setTaskClearPromptMode] = useState<TaskClearPromptMode>('afterClear');
  const justClearedConsumedRef = useRef(false);
  const handleCompleteRef = useRef<(() => Promise<void>) | null>(null);

  const skipReadyModalForFreeTierPremiumUpsell = useMemo(
    () => shouldSkipQuestReadyToCompleteForFreeTierPremiumUpsell({
      isSequentialCourse: lessonCourseIsSequential,
      isPremiumMember,
      currentBlockNumber: lesson?.block_number ?? 1,
      nextLessonBlockNumber: navigationInfo?.nextLesson?.block_number ?? null,
      nextBlockedReason: navigationInfo?.nextBlockedReason ?? null,
    }),
    [
      lessonCourseIsSequential,
      isPremiumMember,
      lesson?.block_number,
      navigationInfo?.nextLesson?.block_number,
      navigationInfo?.nextBlockedReason,
    ],
  );

  const nextIncompleteRequirements = useMemo(
    () => findNextIncompleteRequirements(requirements, requirementsProgress),
    [requirements, requirementsProgress],
  );

  const clearAutoStartFromUrl = useCallback(() => {
    if (!lessonId) {
      return;
    }
    if (routeLessonId) {
      const params = new URLSearchParams(searchParams);
      params.delete('autoStart');
      const remaining = params.toString();
      navigate(`${lessonDetailPath(lessonId)}${remaining ? `?${remaining}` : ''}`, { replace: true });
      return;
    }
    const nextHash = buildLessonDetailHash(lessonId, {
      justCleared: hashJustCleared ?? undefined,
      playMapNodeId: hashPlayMapNodeId ?? undefined,
      playMapMode: hashPlayMapMode ?? undefined,
    });
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
    setHashAutoStart(false);
  }, [lessonId, routeLessonId, hashJustCleared, hashPlayMapNodeId, hashPlayMapMode, searchParams, navigate]);

  const clearJustClearedFromUrl = useCallback(() => {
    if (!lessonId) {
      return;
    }
    if (routeLessonId) {
      const params = new URLSearchParams(searchParams);
      params.delete('justCleared');
      const remaining = params.toString();
      navigate(`${lessonDetailPath(lessonId)}${remaining ? `?${remaining}` : ''}`, { replace: true });
      return;
    }
    const nextHash = buildLessonDetailHash(lessonId, {
      autoStart: hashAutoStart,
      playMapNodeId: hashPlayMapNodeId ?? undefined,
      playMapMode: hashPlayMapMode ?? undefined,
    });
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, '', nextHash);
    }
    setHashJustCleared(null);
  }, [lessonId, routeLessonId, hashAutoStart, hashPlayMapNodeId, hashPlayMapMode, searchParams, navigate]);

  useEffect(() => {
    if (loading) {
      setShowReadyToCompletePrompt(false);
      return;
    }
    if (showTaskClearNextStepModal) {
      setShowReadyToCompletePrompt(false);
      return;
    }
    setShowReadyToCompletePrompt(
      skipReadyModalForFreeTierPremiumUpsell
        ? false
        : shouldShowQuestReadyToCompletePrompt({
          hasRequirements: requirements.length > 0,
          allRequirementsCompleted,
          isLessonCompleted: isQuestMarkedComplete,
        }),
    );
  }, [
    loading,
    requirements.length,
    allRequirementsCompleted,
    isQuestMarkedComplete,
    lessonId,
    showTaskClearNextStepModal,
    skipReadyModalForFreeTierPremiumUpsell,
  ]);

  useEffect(() => {
    justClearedConsumedRef.current = false;
    setShowTaskClearNextStepModal(false);
    setNextTaskAfterClear(null);
    setTaskClearPromptMode('afterClear');
  }, [lessonId]);

  useEffect(() => {
    if (
      loading
      || !justClearedParam
      || justClearedConsumedRef.current
    ) {
      return;
    }

    const { nextRequired } = findNextIncompleteRequirements<LessonRequirement>(
      requirements,
      requirementsProgress,
    );
    justClearedConsumedRef.current = true;
    clearJustClearedFromUrl();

    if (
      nextRequired
      && shouldShowMainQuestTaskAfterClearPrompt({ isMainQuestCourse: lessonCourseIsMainQuest })
    ) {
      setTaskClearPromptMode('afterClear');
      setNextTaskAfterClear(nextRequired);
      setShowTaskClearNextStepModal(true);
      return;
    }

    // 最後の課題クリア後: 無料枠 block1 最終なら完了モーダルへ直行、それ以外は確認モーダル
    if (requirements.length > 0 && !isQuestMarkedComplete) {
      if (skipReadyModalForFreeTierPremiumUpsell) {
        void handleCompleteRef.current?.();
      } else {
        setShowReadyToCompletePrompt(true);
      }
    }
  }, [
    loading,
    justClearedParam,
    requirements,
    requirementsProgress,
    isQuestMarkedComplete,
    clearJustClearedFromUrl,
    skipReadyModalForFreeTierPremiumUpsell,
    lessonCourseIsMainQuest,
  ]);

  useEffect(() => {
    autoStartConsumedRef.current = false;
  }, [lessonId]);

  useEffect(() => {
    if (!autoStartFirstRequirement || loading || requirements.length === 0) {
      return;
    }
    if (autoStartConsumedRef.current) {
      return;
    }
    if (!shouldShowMainQuestTaskEntryPrompt({
      isSequentialCourse: lessonCourseIsSequential,
      isMainQuestCourse: lessonCourseIsMainQuest,
      hasAutoStart: true,
      hasJustCleared: Boolean(justClearedParam),
    })) {
      return;
    }

    const { nextRequired } = findNextIncompleteRequirements(
      requirements,
      requirementsProgress,
    );
    autoStartConsumedRef.current = true;
    clearAutoStartFromUrl();

    if (nextRequired) {
      setTaskClearPromptMode('entry');
      setNextTaskAfterClear(nextRequired);
      setShowTaskClearNextStepModal(true);
    }
  }, [
    autoStartFirstRequirement,
    loading,
    requirements,
    requirementsProgress,
    lessonCourseIsSequential,
    lessonCourseIsMainQuest,
    justClearedParam,
    clearAutoStartFromUrl,
  ]);

  // 完了プロンプト表示時に SE を先行ロード（詳細ページ単体では init されないため）
  useEffect(() => {
    if (!showReadyToCompletePrompt) {
      return;
    }
    void import('@/utils/FantasySoundManager').then(({ FantasySoundManager }) => {
      void FantasySoundManager.init(FantasySoundManager.getVolume()).catch(() => {
        /* 先行ロード失敗は非致命 */
      });
    }).catch(() => undefined);
  }, [showReadyToCompletePrompt]);

  const completionState = resolveLessonCompletionState({
    isCompleted: isQuestMarkedComplete,
    isSubmitting: completing,
    allRequirementsCompleted,
  });
  const completionButtonCopy = lessonCompletionButtonCopy(completionState, isEnglishCopy);
  const completionCalloutCopy = lessonCompletionCalloutCopy(completionState, isEnglishCopy);

  const handleComplete = async () => {
    if (!lessonId || !lesson || isQuestMarkedComplete) return;
    
    // 実習課題が全て完了しているかチェック（全ユーザー対象）
    if (!allRequirementsCompleted) {
      toast.warning(lessonCompletionBlockedToastCopy(isEnglishCopy));
      return;
    }

    // ユーザー操作コンテキスト内で音声を解放・再生（詳細ページ単体では SE 未 init のことがある）
    const [{ FantasySoundManager }, { markAudioUserInteraction }] = await Promise.all([
      import('@/utils/FantasySoundManager'),
      import('@/utils/MidiController'),
    ]);
    markAudioUserInteraction();
    
    setCompleting(true);
    try {
      try {
        await FantasySoundManager.init(FantasySoundManager.getVolume());
        await FantasySoundManager.unlock();
        FantasySoundManager.playQuestPreCompleteJingle();
      } catch {
        /* noop */
      }

      if (isPlayMapQuestContext && playMapNodeId) {
        const clearResult = await recordPlayMapNodeClear(playMapNodeId, {});
        if (clearResult.error) {
          throw new Error(clearResult.error);
        }
        toast.success(
          isEnglishCopy ? 'Quest node cleared!' : 'クエストノードをクリアしました！',
          { duration: 3000 },
        );
        if (clearResult.isFirstClear && clearResult.mode === 'code_run') {
          try {
            const xpAward = await awardPlayerXp('code_run_node_first_clear', playMapNodeId, 80);
            showPlayerXpToasts(toast, xpAward, isEnglishCopy);
          } catch {
            /* noop */
          }
        }
        if (clearResult.isFirstClear && clearResult.mode === 'defense') {
          try {
            const xpAward = await awardPlayerXp('defense_node_first_clear', playMapNodeId, 80);
            showPlayerXpToasts(toast, xpAward, isEnglishCopy);
          } catch {
            /* noop */
          }
        }
        if (clearResult.isFirstClear) {
          try {
            await grantAndToastUserBadges(
              {
                event: 'play_map_node_clear',
                mode: clearResult.mode,
              },
              toast,
              isEnglishCopy,
            );
          } catch {
            /* noop */
          }
        }
        setAllRequirementsCompleted(true);
        setPlayMapNodeCleared(true);
        setShowNextLessonPrompt(false);
        navigate(playMapReturnPath);
        return;
      }

      await updateLessonProgress(lessonId, lesson.course_id, true);

      if (profile?.id) {
        clearCacheByKey(LESSON_PROGRESS_CACHE_KEY(lesson.course_id, profile.id));
      }
      clearSupabaseCache();

      fetchStats().catch(() => {
        /* 統計更新失敗は非致命 */
      });

      toast.success(lessonCompletionSuccessToastCopy(isEnglishCopy), {
        title: lessonCompletionSuccessToastTitleCopy(isEnglishCopy),
        duration: 3000,
      });

      try {
        await grantAndToastUserBadges(
          { event: 'quest_clear' },
          toast,
          isEnglishCopy,
        );
      } catch {
        /* 称号付与失敗はクエスト完了を妨げない */
      }

      try {
        const xpAward = await awardPlayerXp('lesson_first_clear', lessonId, 100);
        showPlayerXpToasts(toast, xpAward, isEnglishCopy);
        if (xpAward.gainedXp > 0) {
          await grantAndToastUserBadges(
            {
              event: 'level_reached',
              playerLevel: xpAward.newLevel,
            },
            toast,
            isEnglishCopy,
          );
        }
      } catch {
        /* RPC 失敗でもクエスト完了は維持 */
      }

      setLessonProgress(prev => prev
        ? { ...prev, completed: true, completion_date: new Date().toISOString() }
        : {
            id: '',
            user_id: profile?.id || '',
            lesson_id: lessonId,
            course_id: lesson.course_id,
            completed: true,
            completion_date: new Date().toISOString(),
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          }
      );
      setAllRequirementsCompleted(true);

      if (lesson.course_id) {
        let freshNavInfo: LessonNavigationInfo | null = null;
        let courseLessons: Lesson[] | null = null;
        for (let attempt = 0; attempt < 2 && !freshNavInfo; attempt += 1) {
          try {
            if (attempt > 0) {
              await new Promise((resolve) => { setTimeout(resolve, 500); });
              clearSupabaseCache();
            }
            clearNavigationCacheForCourse(lesson.course_id);
            const [navInfoResult, lessonsResult] = await Promise.all([
              getLessonNavigationInfo(
                lessonId,
                lesson.course_id,
                effectiveRank,
                {
                  forceRefresh: true,
                  isMainQuest: lessonCourseIsMainQuest,
                  isSoftLanding: lessonCourseIsSoftLanding,
                  isPremiumMember,
                  course: lessonCourseMeta ?? undefined,
                },
              ),
              fetchLessonsByCourse(lesson.course_id),
            ]);
            freshNavInfo = navInfoResult;
            courseLessons = lessonsResult;
          } catch (navError) {
            log.error('Post-completion navigation info loading error:', navError);
          }
        }

        if (freshNavInfo && courseLessons) {
          setNavigationInfo(freshNavInfo);
          const modalKind = getQuestCompletionModalKind(
            lesson,
            sortLessonsByOrder(courseLessons),
            freshNavInfo,
          );
          if (modalKind === 'chapterCompletePremiumUpsell') {
            setQuestCompletionModalKind(modalKind);
            setShowNextLessonPrompt(true);
          } else {
            setQuestCompletionModalKind(modalKind);
            setShowNextLessonPrompt(modalKind !== 'none');
          }
          if (lesson.order_index === 0 && modalKind !== 'none' && profile) {
            recordUserMilestoneFireAndForget(profile.id, 'first_success');
            trackEvent('tutorial_complete', { tutorial_name: 'first_quest' });
          }
        } else {
          // クエスト完了自体は成功しているため、次クエストへの案内のみ諦めてユーザーに伝える
          toast.warning(
            isEnglishCopy
              ? 'Quest completed, but could not load the next quest. Please reopen the quest list.'
              : 'クエストは完了しましたが、次のクエスト情報を読み込めませんでした。クエスト一覧から開き直してください。',
          );
        }
      }
    } catch {
      toast.error(lessonCompletionErrorToastCopy(isEnglishCopy));
    } finally {
      setCompleting(false);
    }
  };
  handleCompleteRef.current = handleComplete;

  const openSoftLandingOfferAfterPaywall = useCallback(async () => {
    const excludeCourseId = lessonCourseIsSoftLanding ? lesson?.course_id ?? undefined : undefined;
    if (excludeCourseId) {
      setSoftLandingExcludeCourseId(excludeCourseId);
    }
    const entry: SoftLandingOfferEntry = paywallSource === 'soft_landing'
      ? 'soft_landing'
      : 'chapter_complete';
    setSoftLandingOfferEntry(entry);
    const next = await reloadSoftLandingOffer({
      forceRefresh: true,
      excludeCourseId,
    });
    if (next) {
      trackOfferViewed(next.course);
      setShowSoftLandingOffer(true);
      return true;
    }
    return false;
  }, [
    lesson?.course_id,
    lessonCourseIsSoftLanding,
    paywallSource,
    reloadSoftLandingOffer,
    setSoftLandingExcludeCourseId,
    trackOfferViewed,
  ]);

  const acceptSoftLandingFromChapterComplete = useCallback(async () => {
    const excludeCourseId = lessonCourseIsSoftLanding ? lesson?.course_id ?? undefined : undefined;
    if (excludeCourseId) {
      setSoftLandingExcludeCourseId(excludeCourseId);
    }
    setSoftLandingOfferEntry('chapter_complete');
    const next = await reloadSoftLandingOffer({
      forceRefresh: true,
      excludeCourseId,
    });
    const nextLessonId = next
      ? getNextIncompleteBlock1LessonId(
        next.course.lessons ?? [],
        next.block1ProgressMap ?? {},
      ) ?? getFirstBlock1LessonId(next.course.lessons ?? [])
      : null;
    if (!next || !nextLessonId) {
      goHash('#lessons');
      return;
    }
    trackOfferViewed(next.course);
    trackOfferAccepted(next.course);
    goHash(buildLessonDetailHash(nextLessonId, { autoStart: true }));
  }, [
    lesson?.course_id,
    lessonCourseIsSoftLanding,
    reloadSoftLandingOffer,
    setSoftLandingExcludeCourseId,
    trackOfferAccepted,
    trackOfferViewed,
  ]);

  const handlePaywallContinueFree = useCallback(() => {
    setShowPaywall(false);
    void acceptSoftLandingFromChapterComplete();
  }, [acceptSoftLandingFromChapterComplete]);

  const handlePaywallClose = useCallback(() => {
    setShowPaywall(false);
    if (paywallRedirectToLessonsOnClose) {
      setPaywallRedirectToLessonsOnClose(false);
      goHash('#lessons');
      return;
    }
    if (!isPremiumMember && isSoftLandingPaywallSource(paywallSource)) {
      void openSoftLandingOfferAfterPaywall().then((shown) => {
        if (!shown) {
          goHash('#lessons');
        }
      });
      return;
    }
  }, [
    isPremiumMember,
    openSoftLandingOfferAfterPaywall,
    paywallRedirectToLessonsOnClose,
    paywallSource,
  ]);

  const handleSoftLandingOfferAccept = useCallback(() => {
    const target = nextSoftLandingCourse;
    if (!target) {
      setShowSoftLandingOffer(false);
      return;
    }
    trackOfferAccepted(target.course);
    setShowSoftLandingOffer(false);
    const nextLessonId = getNextIncompleteBlock1LessonId(
      target.course.lessons ?? [],
      target.block1ProgressMap ?? {},
    ) ?? getFirstBlock1LessonId(target.course.lessons ?? []);
    if (nextLessonId) {
      goHash(buildLessonDetailHash(nextLessonId, { autoStart: true }));
    }
  }, [nextSoftLandingCourse, trackOfferAccepted]);

  const handleSoftLandingOfferDismiss = useCallback(() => {
    if (nextSoftLandingCourse) {
      trackOfferDismissed(nextSoftLandingCourse.course);
    }
    markSoftLandingSessionDismissed();
    setShowSoftLandingOffer(false);
    goHash('#courses');
  }, [nextSoftLandingCourse, trackOfferDismissed]);

  const handleClose = () => {
    if (isPlayMapQuestContext) {
      navigate(playMapReturnPath);
      return;
    }
    goHash('#courses');
  };

  const handleNavigateToPrevious = () => {
    if (isNavigating) {
      toast.warning(
        isEnglishCopy ? 'Navigation in progress. Please wait.' : 'ナビゲーション処理中です。しばらくお待ちください。',
      );
      return;
    }
    
    const validation = validateNavigation('previous', navigationInfo, isEnglishCopy);
    
    if (!validation.canNavigate) {
      toast.warning(validation.errorMessage);
      return;
    }
    
    if (navigationInfo?.previousLesson && lesson?.course_id) {
      setIsNavigating(true);
      cleanupLessonNavigationCache(lessonId || '', lesson.course_id);
      clearSupabaseCache();
      
      // 少し遅延してナビゲーション実行（UIの応答性向上）
      setTimeout(() => {
        goHash(`#lesson-detail?id=${navigationInfo.previousLesson!.id}`);
      }, 100);
    }
  };

  const handleNavigateToNext = () => {
    if (isNavigating) {
      toast.warning(
        isEnglishCopy ? 'Navigation in progress. Please wait.' : 'ナビゲーション処理中です。しばらくお待ちください。',
      );
      return;
    }
    
    const validation = validateNavigation('next', navigationInfo, isEnglishCopy);
    
    if (!validation.canNavigate) {
      toast.warning(validation.errorMessage);
      return;
    }
    
    if (navigationInfo?.nextLesson && lesson?.course_id) {
      setIsNavigating(true);
      cleanupLessonNavigationCache(lessonId || '', lesson.course_id);
      clearSupabaseCache();
      
      // 少し遅延してナビゲーション実行（UIの応答性向上）
      setTimeout(() => {
        goHash(`#lesson-detail?id=${navigationInfo.nextLesson!.id}`);
      }, 100);
    }
  };

  const handleBackToCourse = () => {
    if (isPlayMapQuestContext) {
      navigate(playMapReturnPath);
      return;
    }
    const courseId = lesson?.course_id;
    if (!courseId) {
      goHash('#courses');
      return;
    }
    goHash(`#course?id=${courseId}`);
  };

  const getBunnyEmbedUrl = (vimeoUrl: string): string => {
    // vimeo_urlフィールドにBunny Video IDが格納されている
    // TODO: 環境変数でライブラリIDを管理する
    const BUNNY_LIBRARY_ID = '295659'; // 実際のライブラリIDに置き換えてください
    return `https://iframe.mediadelivery.net/embed/${BUNNY_LIBRARY_ID}/${vimeoUrl}?autoplay=false`;
  };

  const renderVideoPlayer = (video: LessonVideo) => {
    // 拡張カラム経由の直リンク再生が可能なら<video>タグ、そうでなければ従来の埋め込み
    const anyVideo = video as any;
    if (anyVideo.video_url) {
      return (
        <video className="w-full h-full" controls preload="metadata">
          <source src={anyVideo.video_url} type={anyVideo.content_type || 'video/mp4'} />
        </video>
      );
    }
    return (
      <iframe
        src={getBunnyEmbedUrl(video.vimeo_url)}
        className="w-full h-full"
        frameBorder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        title={isEnglishCopy ? 'Quest video' : 'クエスト動画'}
      />
    );
  };

  if (!open) return null;

  return createPortal(
    <div 
      className="fixed inset-0 z-50 bg-gradient-game text-white flex flex-col"
      onClick={() => {}}
    >
      {/* GameHeaderを使用 */}
      <GameHeader />

      {loading ? (
        <div className="flex-1 flex items-center justify-center">
          <p className="text-gray-400">{isEnglishCopy ? 'Loading…' : '読み込み中...'}</p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto">
          {/* ワンカラムレイアウト */}
          <div className="max-w-4xl mx-auto p-4 space-y-6">
            {/* ナビゲーションボタン */}
            {isPlayMapQuestContext ? (
              <div className="flex items-center mb-4">
                <button
                  type="button"
                  onClick={handleClose}
                  className="flex items-center space-x-2 px-4 py-2 bg-slate-600 hover:bg-slate-700 text-white rounded-lg transition-colors"
                >
                  <FaChevronLeft className="w-4 h-4" aria-hidden />
                  <span>{playMapReturnToMapButtonCopy(isEnglishCopy)}</span>
                </button>
              </div>
            ) : navigationInfo ? (
              <div className="flex items-center justify-between gap-4 mb-4">
                <button
                  onClick={handleNavigateToPrevious}
                  disabled={navigationLoading || !navigationInfo.canGoPrevious || isNavigating}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-colors ${
                    navigationInfo.canGoPrevious && !isNavigating && !navigationLoading
                      ? 'bg-blue-600 hover:bg-blue-700 text-white'
                      : 'bg-gray-600 text-gray-400 cursor-not-allowed'
                  }`}
                  title={
                    isNavigating
                      ? (isEnglishCopy ? 'Working…' : '処理中...')
                      : (navigationInfo.previousLesson
                        ? lessonDisplayTitle(navigationInfo.previousLesson, isEnglishCopy, audienceLocale)
                        : (isEnglishCopy ? 'No previous quest' : '前のクエストはありません'))
                  }
                >
                  <FaChevronLeft className="w-4 h-4" />
                  <span className="hidden sm:inline">
                    {isNavigating
                      ? (isEnglishCopy ? 'Working…' : '処理中...')
                      : (isEnglishCopy ? 'Previous quest' : '手前のクエストに戻る')}
                  </span>
                  <span className="sm:hidden">{isNavigating ? (isEnglishCopy ? 'Wait' : '処理中') : (isEnglishCopy ? 'Back' : '前へ')}</span>
                </button>

                  <button
                    onClick={handleBackToCourse}
                    className="flex items-center justify-center px-4 py-2 bg-slate-600 hover:bg-slate-700 text-white rounded-lg transition-colors"
                    title={isEnglishCopy ? 'Back to quest list' : 'クエスト一覧に戻る'}
                    aria-label={isEnglishCopy ? 'Back to lessons' : 'コースに戻る'}
                  >
                    <FaHome className="w-5 h-5 text-slate-100" aria-hidden="true" />
                  </button>

                <button
                  onClick={handleNavigateToNext}
                  disabled={navigationLoading || !navigationInfo.canGoNext || isNavigating}
                  className={`flex items-center space-x-2 px-4 py-2 rounded-lg transition-colors ${
                    navigationInfo.canGoNext && !isNavigating && !navigationLoading
                      ? 'bg-green-600 hover:bg-green-700 text-white'
                      : 'bg-gray-600 text-gray-400 cursor-not-allowed'
                  }`}
                  title={
                    isNavigating
                      ? (isEnglishCopy ? 'Working…' : '処理中...')
                      : (navigationInfo.nextLesson
                        ? lessonDisplayTitle(navigationInfo.nextLesson, isEnglishCopy, audienceLocale)
                        : (isEnglishCopy ? 'No next quest' : '次のクエストはありません'))
                  }
                >
                  <span className="hidden sm:inline">
                    {isNavigating
                      ? (isEnglishCopy ? 'Working…' : '処理中...')
                      : (isEnglishCopy ? 'Next quest' : '次のクエストに進む')}
                  </span>
                  <span className="sm:hidden">{isNavigating ? (isEnglishCopy ? 'Wait' : '処理中') : (isEnglishCopy ? 'Next' : '次へ')}</span>
                  <FaChevronRight className="w-4 h-4" />
                </button>
              </div>
            ) : null}

            {/* レッスンタイトル */}
            <div className="bg-slate-800 rounded-lg p-6">
              <div className="flex items-center justify-between mb-2">
                <h1 className="text-2xl font-bold">
                  {lesson && `${getLessonBlockInfo(lesson, { isEnglishCopy }).lessonDisplayText}: ${lessonDisplayTitle(lesson, isEnglishCopy, audienceLocale)}`}
                </h1>
                {lesson && (
                  <div className="text-sm text-gray-400">
                    {getLessonBlockInfo(lesson, { isEnglishCopy }).displayText}
                  </div>
                )}
              </div>
              <p className="text-gray-200 whitespace-pre-line leading-relaxed">
                <LinkedText text={lesson ? lessonDisplayDescription(lesson, isEnglishCopy) : ''} />
              </p>
            </div>

            {/* 動画セクション（globalプランユーザーはglobal/bothコースで非表示） */}
            {videos.length > 0 && !shouldHideVideos && (
              <div className="bg-slate-800 rounded-lg overflow-hidden">
                {/* ビデオプレイヤー */}
                <div className="aspect-video bg-black">
                  {renderVideoPlayer(videos[currentVideoIndex])}
                </div>

                {/* ビデオナビゲーション */}
                {videos.length > 1 && (
                    <div className="p-4 border-t border-slate-700">
                    <h3 className="text-sm font-medium mb-3">動画一覧</h3>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2">
                      {videos.map((video, index) => (
                        <button
                          key={video.id}
                          onClick={() => setCurrentVideoIndex(index)}
                          className={`p-3 rounded-lg text-left transition-colors ${
                            index === currentVideoIndex
                              ? 'bg-blue-600'
                              : 'bg-slate-700 hover:bg-slate-600'
                          }`}
                        >
                          <div className="flex items-center space-x-2">
                            <FaVideo className="w-4 h-4" />
                            <span className="text-sm font-medium">
                              動画 {index + 1}
                            </span>
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* 実習課題セクション */}
            <div className="bg-slate-800 rounded-lg p-6">
              <h3 className="text-lg font-semibold mb-4">{practiceCopy.sectionTitle}</h3>
              
              {requirements.length > 0 ? (
                <div className="space-y-4">
                  {requirements.map((req: any, index) => {
                    if (isLegendOnlyLessonRequirement(req)) {
                      return null;
                    }
                    const coachingOnlyLesson = lessonRequirementClearScope(
                      lessonCourseMeta?.coaching_only === true,
                    ) === 'requirement';
                    const progress = requirementsProgress.find(p =>
                      p.lesson_song_id === req.lesson_song_id,
                    );
                    const taskTitle = lessonSongDisplayTitle(
                      {
                        title: req.title ?? null,
                        title_en: req.title_en ?? null,
                        i18n: req.i18n ?? null,
                      },
                      isEnglishCopy,
                      audienceLocale,
                    );
                    const isCompleted = progress?.is_completed || false;
                    const isClearRequired = req.is_clear_required !== false;
                    const clearCount = progress?.clear_count || 0;
                    const requiredCount = isClearRequired
                      ? (req.clear_conditions?.count || 1)
                      : 0;
                    const clearDates = progress?.clear_dates || [];
                    const requiresDays = req.clear_conditions?.requires_days || false;
                    const isFantasy = req.is_fantasy || false;
                    const isSurvivalTutorial = req.is_survival_tutorial || false;
                    const isEarTrainingTutorial = req.is_ear_training_tutorial || false;
                    const isSurvival = req.is_survival || isSurvivalTutorial || false;
                    const isEarTraining = req.is_ear_training || isEarTrainingTutorial || false;
                    const isBalloonRush = req.is_balloon_rush === true;
                    const isVideoLesson = req.is_video_lesson === true;
                    const isDefense = req.is_defense === true;
                    const isTraining = req.is_training === true;
                    const isTrainingGoalSet = req.is_training_goal_set === true;
                    const goalSetTitle = isTrainingGoalSet
                      ? (isEnglishCopy
                        ? (req.training_goal_set?.title_en ?? req.training_goal_set?.title_ja ?? '')
                        : (req.training_goal_set?.title_ja ?? req.training_goal_set?.title_en ?? ''))
                      : '';
                    const resolvedTaskTitle = taskTitle || goalSetTitle;
                    const goalSetItemCount = Array.isArray(req.training_goal_set?.training_goal_set_items)
                      ? req.training_goal_set.training_goal_set_items.length
                      : 0;
                    const trainingGoalSetProgress = isTrainingGoalSet
                      ? (coachingOnlyLesson
                        ? coachingGoalSetDisplayProgress(isCompleted, goalSetItemCount)
                        : computeTrainingGoalSetLessonRequirementProgress(
                          req.training_goal_set?.training_goal_set_items,
                          trainingSummaryByTrainingId,
                          isCompleted,
                        ))
                      : null;
                    const trainingGoalSetDisplay = isTrainingGoalSet
                      ? buildTrainingGoalSetRequirementDisplay(isEnglishCopy)
                      : null;
                    
                    return (
                      <div key={`${req.lesson_id}-${req.lesson_song_id ?? req.song_id}`} className={`rounded-lg p-4 relative ${
                        isCompleted
                          ? 'bg-emerald-900/20 border-2 border-emerald-500'
                          : isTrainingGoalSet
                            ? 'border border-indigo-500/40 bg-indigo-950/30'
                            : 'bg-slate-700'
                      }`}>
                        {/* 完了マーク */}
                        {isCompleted && (
                          <div className="absolute top-4 right-4">
                            <FaCheckCircle className="w-6 h-6 text-emerald-500" />
                          </div>
                        )}
                        
                        <div className="mb-3">
                          <h4 className="font-medium">
                            {resolvedTaskTitle
                              ? `${index + 1}. ${resolvedTaskTitle}`
                              : practiceCopy.taskFallback(index + 1)}
                          </h4>
                          {!isClearRequired && (
                            <p className="mt-2 rounded-md border border-amber-300/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-100">
                              {practiceCopy.optionalTaskNotice}
                            </p>
                          )}
                        </div>
                        
                        {(isSurvivalTutorial || isEarTrainingTutorial) && (
                          <div className="mb-3 text-sm">
                            <p className="text-gray-400 text-xs">
                              {isEnglishCopy
                                ? 'Complete the guided experience to clear this task.'
                                : 'ガイド体験を最後まで進めるとクリアになります。'}
                            </p>
                          </div>
                        )}

                        {/* サバイバルステージ情報 */}
                        {isSurvival && !isSurvivalTutorial && (
                          <SurvivalRequirementDetailLines
                            survivalMapCategory={req.survival_map_category}
                            survivalCompositeConfig={req.survival_composite_config}
                            survivalStageNumber={req.survival_stage_number}
                            survivalLessonOverrides={req.survival_lesson_overrides}
                            title={req.title}
                            titleEn={req.title_en}
                            isEnglishCopy={isEnglishCopy}
                          />
                        )}

                        {/* ファンタジーステージ情報 */}
                        {isFantasy && !isSurvival && req.fantasy_stage && (() => {
                          const fs = req.fantasy_stage;
                          const fsDesc = fantasyStageDisplayDescription(fs, isEnglishCopy);
                          if (!fsDesc) {
                            return null;
                          }
                          return (
                            <div className="mb-3 text-sm">
                              <div className="text-gray-400 text-xs">{fsDesc}</div>
                            </div>
                          );
                        })()}

                        {/* 耳コピバトル情報 */}
                        {isEarTraining && !isEarTrainingTutorial && req.ear_training_stage && (() => {
                          const et = req.ear_training_stage;
                          const lines = buildEarTrainingLessonRequirementDisplay(et, isEnglishCopy);
                          return (
                            <div className="mb-3 text-sm">
                              <div className="text-gray-400 text-xs mt-1">{lines.taskTypeLine}</div>
                              <div className="text-gray-400 text-xs mt-1">{lines.clearLine}</div>
                            </div>
                          );
                        })()}

                        {/* 風船ラッシュ */}
                        {isBalloonRush && (() => {
                          const br = req.balloon_rush_stage as BalloonRushStageRow | undefined | null;
                          const lines = buildBalloonRushLessonRequirementDisplay(
                            br
                              ? {
                                stage_type: br.stage_type,
                                time_limit_sec: br.time_limit_sec,
                                pop_quota: br.pop_quota,
                              }
                              : null,
                            isEnglishCopy,
                          );
                          return (
                            <div className="mb-3 text-sm">
                              {lines ? (
                                <>
                                  <div className="text-gray-400 text-xs mt-1">{lines.taskTypeLine}</div>
                                  <div className="text-gray-400 text-xs mt-1">{lines.clearLine}</div>
                                </>
                              ) : (
                                <div className="text-gray-400 text-xs mt-1">
                                  {isEnglishCopy
                                    ? 'Balloon rush — pop the quota before time runs out.'
                                    : '風船ラッシュ — 制限時間内にノルマの風船を割ってください'}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {/* 動画視聴 */}
                        {isVideoLesson && (() => {
                          const vs = req.video_lesson_stage as VideoLessonStageRow | undefined | null;
                          const lines = buildVideoLessonRequirementDisplay(vs, isEnglishCopy);
                          return (
                            <div className="mb-3 text-sm">
                              <div className="text-gray-400 text-xs mt-1">{lines.taskTypeLine}</div>
                              <div className="text-gray-400 text-xs mt-1">{lines.clearLine}</div>
                            </div>
                          );
                        })()}

                        {/* ディフェンス */}
                        {isDefense && (() => {
                          const ds = req.defense_stage as DefenseStageRow | undefined | null;
                          const tierLevel = ds?.difficulty_level != null
                            ? Math.min(5, Math.max(1, ds.difficulty_level))
                            : null;
                          const stageKey = req.defense_stage_id ?? ds?.id ?? '';
                          const clearSummary = !coachingOnlyLesson && stageKey
                            ? defenseStageClears[stageKey] ?? null
                            : null;
                          return (
                            <div className="mb-3 text-sm">
                              <div className="text-gray-400 text-xs mt-1">
                                {isEnglishCopy ? 'Task type: Defense' : '課題タイプ: ディフェンス'}
                                {tierLevel != null ? ` (Lv.${tierLevel})` : ''}
                              </div>
                              <div className="text-gray-400 text-xs mt-1">
                                {isEnglishCopy
                                  ? 'Clear: reach the KO quota in performance mode'
                                  : 'クリア条件: 本番モードで撃破ノルマを達成'}
                              </div>
                              <div className="text-gray-400 text-xs mt-1" aria-hidden>
                                {formatDefenseStarRank(clearSummary?.bestStarRank ?? null)}
                              </div>
                              <div className="text-amber-200/80 text-xs mt-1">
                                {isEnglishCopy ? 'Endless best KO: ' : '自己ベスト撃破数: '}
                                {clearSummary?.bestEndlessEnemiesDefeated ?? '—'}
                              </div>
                            </div>
                          );
                        })()}

                        {/* トレーニング */}
                        {isTraining && (() => {
                          const tr = req.training as { title_ja?: string; title_en?: string | null } | undefined | null;
                          const rank = req.clear_conditions?.rank ?? 'C';
                          return (
                            <div className="mb-3 text-sm">
                              <div className="text-gray-400 text-xs mt-1">
                                {isEnglishCopy ? 'Task type: Training' : '課題タイプ: トレーニング'}
                              </div>
                              <div className="text-gray-400 text-xs mt-1">
                                {isEnglishCopy
                                  ? `Clear: rank ${rank} or better in 1-minute production mode`
                                  : `クリア条件: 本番モード1分でランク${rank}以上`}
                              </div>
                              {tr && (
                                <div className="text-gray-400 text-xs mt-1">
                                  {isEnglishCopy ? (tr.title_en ?? tr.title_ja) : tr.title_ja}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {isTrainingGoalSet && trainingGoalSetDisplay && (
                            <div className="mb-3 text-sm">
                              <span className="inline-block rounded-md border border-indigo-400/40 bg-indigo-500/15 px-2 py-0.5 text-xs font-semibold uppercase tracking-wide text-indigo-200">
                                {trainingGoalSetDisplay.badgeLabel}
                              </span>
                              <div className="mt-2 text-xs text-gray-400">
                                {trainingGoalSetDisplay.clearLine}
                              </div>
                            </div>
                        )}
                        
                        {/* 進捗表示（必須課題のみ） */}
                        {isClearRequired && (
                        <div className="mb-3">
                          <div className="flex justify-between text-sm mb-1">
                            <span className="text-gray-400">{practiceCopy.progressLabel}</span>
                            <span className={`font-semibold tabular-nums ${
                              isCompleted
                                ? 'text-emerald-400'
                                : isTrainingGoalSet
                                  ? 'text-indigo-100'
                                  : 'text-white'
                            }`}>
                              {isTrainingGoalSet && trainingGoalSetProgress
                                ? formatTrainingGoalSetProgressLabel(
                                    trainingGoalSetProgress.percent,
                                    trainingGoalSetProgress.cleared,
                                    trainingGoalSetProgress.total,
                                  )
                                : requiresDays && req.clear_conditions?.daily_count
                                  ? practiceCopy.daysProgressFmt(
                                      clearDates.length,
                                      requiredCount,
                                      req.clear_conditions.daily_count,
                                    )
                                  : requiresDays
                                    ? practiceCopy.daysProgressFmt(clearDates.length, requiredCount)
                                    : practiceCopy.countProgressFmt(clearCount, requiredCount)}
                            </span>
                          </div>
                          
                          {/* 目標セット進捗バー */}
                          {isTrainingGoalSet && trainingGoalSetProgress && (
                            <div className="h-2 bg-slate-600 rounded-full overflow-hidden">
                              <div
                                className={`h-full transition-all duration-300 ${
                                  isCompleted ? 'bg-emerald-500' : 'bg-indigo-500'
                                }`}
                                style={{
                                  width: `${Math.min(100, trainingGoalSetProgress.percent)}%`,
                                }}
                              />
                            </div>
                          )}

                          {/* 通常の進捗バー（回数条件の場合） */}
                          {!isTrainingGoalSet && !requiresDays && requiredCount > 0 && (
                            <div className="h-2 bg-slate-600 rounded-full overflow-hidden">
                              <div 
                                className={`h-full transition-all duration-300 ${
                                  isCompleted ? 'bg-emerald-500' : 'bg-blue-500'
                                }`}
                                style={{ 
                                  width: `${Math.min(100, (clearCount / requiredCount) * 100)}%` 
                                }}
                              />
                            </div>
                          )}
                          
                          {/* 日数条件の進捗バー */}
                          {requiresDays && req.clear_conditions?.daily_count && (
                            <div className="space-y-2">
                              {/* 全体の日数進捗バー */}
                              <div className="h-2 bg-slate-600 rounded-full overflow-hidden">
                                <div 
                                  className={`h-full transition-all duration-300 ${
                                    isCompleted ? 'bg-emerald-500' : 'bg-blue-500'
                                  }`}
                                  style={{ 
                                    width: `${Math.min(100, (clearDates.length / requiredCount) * 100)}%` 
                                  }}
                                />
                              </div>
                              
                              {/* 各日の進捗 */}
                              {(() => {
                                const todayProgress = progress?.daily_progress?.[todayKey];
                                const dailyRequired = req.clear_conditions?.daily_count || 1;
                                const todayCount = todayProgress?.count || 0;
                                const todayDone = todayProgress?.completed || false;
                                const todayAlreadyCounted = clearDates.includes(todayKey);

                                return (
                                  <>
                                    <div className="grid grid-cols-5 gap-1 mt-2">
                                      {Array.from({ length: requiredCount }, (_, dayIndex) => {
                                        const dayNumber = dayIndex + 1;
                                        const dayCompleted = dayIndex < clearDates.length;
                                        const isActiveDaySlot = dayIndex === clearDates.length && !isCompleted && !todayAlreadyCounted;

                                        return (
                                          <div key={dayNumber} className="text-center">
                                            <div className="text-xs mb-1 text-gray-400">{practiceCopy.dayLabel(dayNumber)}</div>
                                            <div className="h-16 bg-slate-700 rounded relative overflow-hidden">
                                              {dayCompleted ? (
                                                <div className="h-full bg-emerald-500 flex items-center justify-center">
                                                  <FaCheck className="text-white" />
                                                </div>
                                              ) : isActiveDaySlot ? (
                                                <>
                                                  <div
                                                    className="absolute bottom-0 left-0 right-0 bg-blue-500 transition-all duration-300"
                                                    style={{
                                                      height: `${Math.min(100, (todayCount / dailyRequired) * 100)}%`
                                                    }}
                                                  />
                                                  <div className="absolute inset-0 flex items-center justify-center">
                                                    <span className="text-xs font-semibold text-white drop-shadow">
                                                      {todayCount}/{dailyRequired}
                                                    </span>
                                                  </div>
                                                </>
                                              ) : (
                                                <div className="h-full flex items-center justify-center">
                                                  <span className="text-xs text-gray-500">0/{dailyRequired}</span>
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                    {/* 本日の課題ステータス */}
                                    {!isCompleted && (
                                      <div className="mt-2 text-sm">
                                        {todayDone ? (
                                          <div className="space-y-1">
                                            <span className="block text-emerald-400 font-medium">
                                              {practiceCopy.todayCleared}
                                            </span>
                                            <span className="block text-xs text-gray-400">
                                              {resetLabel}
                                            </span>
                                          </div>
                                        ) : (
                                          <div className="space-y-1">
                                            <span className="block text-yellow-300">
                                              {practiceCopy.todayProgress(todayCount, dailyRequired)}
                                              {todayCount > 0 &&
                                                practiceCopy.remainingClears(dailyRequired - todayCount)}
                                            </span>
                                            <span className="block text-xs text-gray-400">
                                              {resetLabel}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </div>
                          )}
                          
                          {/* 日数条件だが daily_count が設定されていない場合（後方互換性） */}
                          {requiresDays && !req.clear_conditions?.daily_count && (
                            <div className="h-2 bg-slate-600 rounded-full overflow-hidden">
                              <div 
                                className={`h-full transition-all duration-300 ${
                                  isCompleted ? 'bg-emerald-500' : 'bg-blue-500'
                                }`}
                                style={{ 
                                  width: `${Math.min(100, (clearDates.length / requiredCount) * 100)}%` 
                                }}
                              />
                            </div>
                          )}
                        </div>
                        )}
                        
                        {isEarTraining && !isEarTrainingTutorial && req.ear_training_stage && isOsmdScoreDownloadMode(req.ear_training_stage.mode) && (
                          <div className="mb-3">
                            <button
                              type="button"
                              className={`btn btn-xs btn-outline flex items-center gap-2 ${
                                downloadingOsmdScoreKey === (req.lesson_song_id ?? req.ear_training_stage.id)
                                  ? 'btn-disabled'
                                  : ''
                              }`}
                              disabled={downloadingOsmdScoreKey === (req.lesson_song_id ?? req.ear_training_stage.id)}
                              aria-label={practiceCopy.downloadScore}
                              onClick={async () => {
                                const et = req.ear_training_stage;
                                if (!et?.id) {
                                  return;
                                }
                                const downloadKey = req.lesson_song_id ?? et.id;
                                setDownloadingOsmdScoreKey(downloadKey);
                                try {
                                  await downloadEarTrainingOsmdScorePdf({
                                    stageId: et.id,
                                    chapterNumber: lesson?.block_number ?? 1,
                                    questNumber: (lesson?.order_index ?? 0) + 1,
                                    taskNumber: index + 1,
                                  });
                                } catch {
                                  toast.error(practiceCopy.downloadScoreFailed);
                                } finally {
                                  setDownloadingOsmdScoreKey(null);
                                }
                              }}
                            >
                              <FaDownload aria-hidden />
                              <span>
                                {downloadingOsmdScoreKey === (req.lesson_song_id ?? req.ear_training_stage.id)
                                  ? practiceCopy.downloadScoreBusy
                                  : practiceCopy.downloadScore}
                              </span>
                            </button>
                          </div>
                        )}

                        <button 
                          className={`w-full mt-3 btn btn-sm ${
                            isCompleted ? 'btn-success' : 'btn-primary'
                          }`}
                          onClick={() => {
                            launchRequirement(req);
                          }}
                        >
                          {isCompleted ? practiceCopy.retry : practiceCopy.startPractice}
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="text-center text-gray-400 py-8">
                  <FaMusic className="w-12 h-12 mx-auto mb-3 opacity-50" />
                  <p>{practiceCopy.noTasks}</p>
                </div>
              )}
            </div>

            {/* 課題説明セクション（全プラン共通） */}
            {(lesson?.assignment_description || lesson?.assignment_description_en) && (
              <div className="bg-slate-800 rounded-lg p-6">
                <h3 className="text-lg font-semibold mb-4">
                  {isEnglishCopy ? 'Assignment' : '課題説明'}
                </h3>
                <p className="text-gray-300 whitespace-pre-line">
                  <LinkedText
                    text={
                      (isEnglishCopy
                        ? lesson.assignment_description_en || lesson.assignment_description
                        : lesson.assignment_description) ?? ''
                    }
                  />
                </p>
              </div>
            )}

              {/* 添付ファイルセクション */}
              {shouldDisplayAttachmentsSection && (
                <div className="bg-slate-800 rounded-lg p-6">
                  <h3 className="text-lg font-semibold mb-4">
                    {isEnglishCopy ? 'Attachments' : '添付ファイル'}
                  </h3>
                  {visibleAttachments.length > 0 ? (
                    <ul className="space-y-2">
                      {visibleAttachments.map(att => (
                        <li key={att.id} className="bg-slate-700 p-3 rounded">
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3 min-w-0">
                              <span className="font-medium text-gray-100 break-all">{att.file_name}</span>
                              {att.platinum_only && (
                                <span className="inline-flex items-center shrink-0 rounded-full bg-purple-600 px-2 py-0.5 text-[11px] font-semibold text-white">
                                  {isEnglishCopy ? 'Platinum+' : 'プラチナ以上限定'}
                                </span>
                              )}
                              <span className="text-xs text-gray-400">
                                {att.content_type || ''}
                                {att.size ? ` · ${(att.size / (1024 * 1024)).toFixed(1)}MB` : ''}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 shrink-0">
                              <a
                                href={att.url}
                                target="_blank"
                                rel="noreferrer"
                                className="btn btn-xs btn-outline flex items-center gap-1"
                                aria-label={
                                  isEnglishCopy
                                    ? `Open ${att.file_name} in a new tab`
                                    : `${att.file_name} を新しいタブで開く`
                                }
                              >
                                <FaExternalLinkAlt className="text-[10px]" aria-hidden />
                                <span>{isEnglishCopy ? 'Open' : '開く'}</span>
                              </a>
                              <button
                                type="button"
                                className={`btn btn-xs btn-primary flex items-center gap-1 ${downloadingId === att.id ? 'btn-disabled' : ''}`}
                                disabled={downloadingId === att.id}
                                onClick={async () => {
                                  setDownloadingId(att.id);
                                  try {
                                    const response = await fetch(att.url, { mode: 'cors' });
                                    if (!response.ok) {
                                      window.open(att.url, '_blank', 'noreferrer');
                                      return;
                                    }
                                    const blob = await response.blob();
                                    const blobUrl = URL.createObjectURL(blob);
                                    const anchor = document.createElement('a');
                                    anchor.href = blobUrl;
                                    anchor.download = att.file_name || 'attachment';
                                    document.body.appendChild(anchor);
                                    anchor.click();
                                    anchor.remove();
                                    URL.revokeObjectURL(blobUrl);
                                  } catch {
                                    window.open(att.url, '_blank', 'noreferrer');
                                  } finally {
                                    setDownloadingId(null);
                                  }
                                }}
                                aria-label={
                                  isEnglishCopy
                                    ? `Save ${att.file_name} to your device`
                                    : `${att.file_name} を保存`
                                }
                              >
                                <FaDownload />
                                <span>
                                  {downloadingId === att.id
                                    ? isEnglishCopy
                                      ? 'Preparing…'
                                      : '準備中…'
                                    : isEnglishCopy
                                      ? 'Save'
                                      : '保存'}
                                </span>
                              </button>
                            </div>
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-sm text-gray-400">
                      {isEnglishCopy
                        ? 'There are no attachments available for your current access.'
                        : '現在アクセス可能な添付ファイルはありません。'}
                    </p>
                  )}
                  {showPlatinumNotice && (
                    <p className="mt-4 rounded bg-purple-900/40 px-3 py-2 text-xs text-purple-200">
                      {isEnglishCopy
                        ? `${platinumOnlyCount} attachment(s) are for Platinum or Black members. Upgrade to open or save them.`
                        : `プラチナ/ブラック会員限定の添付ファイルが ${platinumOnlyCount} 件あります。アップグレードすると開く・保存ができます。`}
                    </p>
                  )}
                </div>
              )}

            {/* 完了ボタンセクション */}
            <div className="bg-slate-800 rounded-lg p-6 space-y-4">
              <h3 className="flex items-center gap-2 text-lg font-semibold text-white">
                <FaFlagCheckered className="text-amber-400" aria-hidden />
                {lessonCompletionSectionTitle(isEnglishCopy)}
              </h3>

              <div
                className={`rounded-lg border px-4 py-3 text-sm leading-relaxed ${
                  completionState === 'ready'
                    ? 'border-amber-500/60 bg-amber-950/30 text-amber-100'
                    : completionState === 'completed'
                      ? 'border-emerald-500/50 bg-emerald-950/30 text-emerald-100'
                      : 'border-slate-600 bg-slate-900/50 text-gray-300'
                }`}
              >
                {completionCalloutCopy}
              </div>

              <button
                type="button"
                onClick={handleComplete}
                disabled={completing || isQuestMarkedComplete}
                className={`w-full flex items-center justify-center gap-3 rounded-xl px-4 py-4 text-white transition-colors ${
                  completionState === 'ready'
                    ? 'bg-gradient-to-r from-emerald-600 to-green-600 font-bold shadow-lg ring-2 ring-emerald-400/50 hover:from-emerald-500 hover:to-green-500'
                    : completionState === 'completed'
                      ? 'btn btn-disabled cursor-not-allowed'
                      : 'bg-slate-600 text-slate-300 cursor-not-allowed'
                }`}
              >
                {completing ? (
                  <span className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />
                ) : completionState === 'completed' ? (
                  <FaCheckCircle className="text-lg" aria-hidden />
                ) : (
                  <FaFlagCheckered className="text-lg" aria-hidden />
                )}
                <span className="flex flex-col items-start text-left">
                  <span className="text-base font-semibold">{completionButtonCopy.primary}</span>
                  {completionButtonCopy.secondary ? (
                    <span className="text-xs font-normal text-emerald-100/90">
                      {completionButtonCopy.secondary}
                    </span>
                  ) : null}
                </span>
              </button>
              {lessonCourseMeta?.coaching_only === true && profile?.isAdmin === true && (
                <div className="flex flex-wrap items-center gap-2 text-sm text-gray-300">
                  <span>
                    {practiceCopy.forceClearTarget}:{' '}
                    {forceClearTargetUserId && forceClearTargetUserId !== profile.id
                      ? forceClearTargetLabel
                      : practiceCopy.forceClearSelf}
                  </span>
                  <button type="button" className="btn btn-xs btn-outline" onClick={openForceClearPicker}>
                    {practiceCopy.forceClearChange}
                  </button>
                </div>
              )}
              {shouldShowForceClear({
                coachingOnly: lessonCourseMeta?.coaching_only === true && !isPlayMapQuestContext,
                alreadyCompleted: forceClearTargetUserId && forceClearTargetUserId !== profile?.id
                  ? targetLessonCompleted !== false
                  : isQuestMarkedComplete,
              }) && (
                <button
                  type="button"
                  className="w-full btn btn-outline"
                  onClick={() => setForceClearConfirmOpen(true)}
                >
                  {practiceCopy.forceClear}
                </button>
              )}
              {(
                forceClearTargetUserId && forceClearTargetUserId !== profile?.id
                  ? targetLessonCompleted === true && targetLessonClearSource === 'force'
                  : isQuestMarkedComplete && lessonProgress?.clear_source === 'force'
              ) && (
                <p className="text-xs text-amber-200">{practiceCopy.forceCleared}</p>
              )}
              {isPlayMapQuestContext ? (
                <button
                  type="button"
                  onClick={handleClose}
                  className={`w-full flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-white transition-colors ${
                    completionState === 'completed'
                      ? 'bg-gradient-to-r from-blue-600 to-indigo-600 font-semibold hover:from-blue-500 hover:to-indigo-500'
                      : 'bg-slate-600 hover:bg-slate-500'
                  }`}
                >
                  <FaChevronLeft className="w-4 h-4" aria-hidden />
                  <span>{playMapReturnToMapButtonCopy(isEnglishCopy)}</span>
                </button>
              ) : null}
            </div>

            {showNextLessonPrompt && lesson && questCompletionModalKind !== 'none' ? (
              <QuestCompletionModal
                kind={questCompletionModalKind}
                currentLesson={lesson}
                nextLesson={navigationInfo?.nextLesson ?? null}
                isEnglishCopy={isEnglishCopy}
                onStay={() => {
                  const modalKind = questCompletionModalKind;
                  setShowNextLessonPrompt(false);
                  setQuestCompletionModalKind('none');
                  markSoftLandingSessionDismissed();
                  if (modalKind === 'chapterCompletePremiumUpsell') {
                    goHash('#lessons');
                  }
                }}
                onContinue={
                  navigationInfo?.nextLesson
                    ? () => {
                        setShowNextLessonPrompt(false);
                        setQuestCompletionModalKind('none');
                        if (lesson?.course_id) {
                          cleanupLessonNavigationCache(lessonId || '', lesson.course_id);
                          clearSupabaseCache();
                        }
                        setTimeout(() => {
                          const next = navigationInfo.nextLesson!;
                          const shouldAutoStart = lessonCourseIsSequential
                            && !lessonCourseIsMainQuest;
                          goHash(buildLessonDetailHash(
                            next.id,
                            shouldAutoStart ? { autoStart: true } : undefined,
                          ));
                        }, 100);
                      }
                    : undefined
                }
                onPremium={
                  questCompletionModalKind === 'chapterCompletePremiumUpsell'
                    ? () => {
                        setShowNextLessonPrompt(false);
                        setQuestCompletionModalKind('none');
                        setPaywallSource(lessonCourseIsSoftLanding ? 'soft_landing' : 'chapter_complete');
                        setPaywallRedirectToLessonsOnClose(false);
                        setShowPaywall(true);
                      }
                    : undefined
                }
                onSoftLanding={
                  questCompletionModalKind === 'chapterCompletePremiumUpsell'
                    ? () => {
                        setShowNextLessonPrompt(false);
                        setQuestCompletionModalKind('none');
                        void acceptSoftLandingFromChapterComplete();
                      }
                    : undefined
                }
              />
            ) : null}
            {showReadyToCompletePrompt && !showNextLessonPrompt && !showTaskClearNextStepModal ? (
              <QuestReadyToCompleteModal
                isEnglishCopy={isEnglishCopy}
                hasOptionalRemaining={Boolean(nextIncompleteRequirements.nextOptional)}
                optionalTaskTitle={
                  nextIncompleteRequirements.nextOptional
                    ? lessonSongDisplayTitle(
                      {
                        title: nextIncompleteRequirements.nextOptional.title ?? null,
                        title_en: nextIncompleteRequirements.nextOptional.title_en ?? null,
                        i18n: nextIncompleteRequirements.nextOptional.i18n ?? null,
                      },
                      isEnglishCopy,
                      audienceLocale,
                    ) || practiceCopy.taskFallback(
                      requirements.findIndex(
                        (r) => r.lesson_song_id === nextIncompleteRequirements.nextOptional?.lesson_song_id,
                      ) + 1,
                    )
                    : undefined
                }
                onComplete={() => {
                  setShowReadyToCompletePrompt(false);
                  void handleComplete();
                }}
                onLater={() => {
                  markSoftLandingSessionDismissed();
                  setShowReadyToCompletePrompt(false);
                }}
                onTryOptionalTask={
                  nextIncompleteRequirements.nextOptional
                    ? () => {
                        const optionalTask = nextIncompleteRequirements.nextOptional;
                        if (!optionalTask) {
                          return;
                        }
                        setShowReadyToCompletePrompt(false);
                        launchRequirement(optionalTask);
                      }
                    : undefined
                }
              />
            ) : null}
            {showTaskClearNextStepModal && nextTaskAfterClear ? (
              <TaskClearNextStepModal
                nextTaskTitle={lessonSongDisplayTitle(
                  {
                    title: nextTaskAfterClear.title ?? null,
                    title_en: nextTaskAfterClear.title_en ?? null,
                    i18n: nextTaskAfterClear.i18n ?? null,
                  },
                  isEnglishCopy,
                  audienceLocale,
                ) || practiceCopy.taskFallback(
                  requirements.findIndex(
                    (r) => r.lesson_song_id === nextTaskAfterClear.lesson_song_id,
                  ) + 1,
                )}
                isEnglishCopy={isEnglishCopy}
                mode={taskClearPromptMode}
                onNext={() => {
                  setShowTaskClearNextStepModal(false);
                  const task = nextTaskAfterClear;
                  setNextTaskAfterClear(null);
                  launchRequirement(task);
                }}
                onStopForToday={() => {
                  markSoftLandingSessionDismissed();
                  setShowTaskClearNextStepModal(false);
                  setNextTaskAfterClear(null);
                }}
              />
            ) : null}
            {forceClearConfirmOpen &&
              createPortal(
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60" role="presentation">
                  <div
                    className="relative mx-4 w-full max-w-md rounded-xl border border-slate-600 bg-slate-800 p-6"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="force-clear-title"
                  >
                    <h3 id="force-clear-title" className="text-lg font-semibold text-white">
                      {practiceCopy.forceClearTitle}
                    </h3>
                    {forceClearTargetUserId && forceClearTargetUserId !== profile?.id && (
                      <p className="mt-2 text-sm text-gray-200">{forceClearTargetLabel}</p>
                    )}
                    <p className="mt-2 text-sm text-gray-300">{practiceCopy.forceClearBody}</p>
                    <div className="mt-5 flex gap-2">
                      <button
                        type="button"
                        className="btn btn-primary flex-1"
                        disabled={forceClearBusy}
                        onClick={() => {
                          void applyForceClear();
                        }}
                      >
                        {forceClearBusy ? '…' : practiceCopy.forceClearConfirm}
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline flex-1"
                        disabled={forceClearBusy}
                        onClick={() => setForceClearConfirmOpen(false)}
                      >
                        {practiceCopy.forceClearCancel}
                      </button>
                    </div>
                  </div>
                </div>,
                document.body,
              )}
            {forceClearPickerOpen &&
              createPortal(
                <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60" role="presentation">
                  <div
                    className="relative mx-4 w-full max-w-md rounded-xl border border-slate-600 bg-slate-800 p-5"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="force-clear-picker-title"
                  >
                    <h3 id="force-clear-picker-title" className="text-base font-semibold text-white">
                      {practiceCopy.forceClearPick}
                    </h3>
                    <input
                      className="input input-bordered mt-3 w-full"
                      value={forceClearUserQuery}
                      onChange={(event) => setForceClearUserQuery(event.target.value)}
                      placeholder={practiceCopy.forceClearSearch}
                      aria-label={practiceCopy.forceClearSearch}
                    />
                    <ul className="mt-3 max-h-64 space-y-1 overflow-y-auto">
                      <li>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm w-full justify-start"
                          onClick={() => {
                            setForceClearTargetUserId(null);
                            setForceClearTargetLabel('');
                            setForceClearPickerOpen(false);
                          }}
                        >
                          {practiceCopy.forceClearSelf}
                        </button>
                      </li>
                      {filteredAdminUsers.map((candidate) => (
                        <li key={candidate.id}>
                          <button
                            type="button"
                            className="btn btn-ghost btn-sm w-full justify-start"
                            onClick={() => {
                              setForceClearTargetUserId(candidate.id);
                              setForceClearTargetLabel(candidate.nickname || candidate.email);
                              setForceClearPickerOpen(false);
                            }}
                          >
                            {candidate.nickname} ({candidate.email})
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button
                      type="button"
                      className="btn btn-sm btn-outline mt-3"
                      onClick={() => setForceClearPickerOpen(false)}
                    >
                      {practiceCopy.forceClearCancel}
                    </button>
                  </div>
                </div>,
                document.body,
              )}
            <WebPaywallModal
              open={showPaywall}
              onClose={handlePaywallClose}
              isEnglishCopy={isEnglishCopy}
              source={paywallSource}
              onContinueFree={
                !isPremiumMember && (paywallSource === 'chapter_complete' || paywallSource === 'soft_landing')
                  ? handlePaywallContinueFree
                  : undefined
              }
            />
            <SoftLandingOfferModal
              open={showSoftLandingOffer}
              course={nextSoftLandingCourse?.course ?? null}
              isEnglishCopy={isEnglishCopy}
              entry={softLandingOfferEntry}
              onAccept={handleSoftLandingOfferAccept}
              onDismiss={handleSoftLandingOfferDismiss}
            />
          </div>
        </div>
      )}


    </div>,
    document.body
  );
};

export default LessonDetailPage;
