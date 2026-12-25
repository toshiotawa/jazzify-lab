import React, { useCallback, useEffect, useRef, useState } from 'react';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import type { AppLocale } from '@/i18n/locales';
import { useTranslation } from '@/i18n/useTranslation';

import { downloadTrainingResultImage } from '@/components/training/trainingResultImage';
import { computeTrainingGoalProgress } from '@/game/training/trainingGoalProgress';
import { scoreToTrainingRank } from '@/game/training/trainingRank';
import type { TrainingGoalSet, TrainingKind, TrainingScoreSummary } from '@/game/training/trainingTypes';
import type { TrainingLetterRank } from '@/game/training/trainingRank';
import {
  formatTrainingWeakDuration,
  type TrainingAnswerLogPayload,
  type TrainingWeakSummaryItem,
} from '@/game/training/trainingWeakItems';
import { upsertTrainingScore } from '@/platform/supabaseTraining';
import type { CoachingGameplayLocationSnapshot } from '@/utils/coachingTaskClearBridge';
import { useAuthStore } from '@/stores/authStore';
import { cn } from '@/utils/cn';

interface TrainingResultProps {
  readonly trainingTitle: string;
  readonly trainingId: string;
  readonly trainingKind: TrainingKind;
  readonly score: number;
  readonly practiceMode: boolean;
  readonly onRetry: () => void;
  readonly onRanking: () => void;
  readonly onExit: () => void;
  readonly coachingGoalLessonSongId?: string | null;
  readonly coachingGoalSet?: TrainingGoalSet | null;
  readonly isEnglishCopy?: boolean;
  readonly locale?: AppLocale;
  readonly weakItems?: readonly TrainingWeakSummaryItem[];
  readonly answerLogsPayload?: readonly TrainingAnswerLogPayload[];
  readonly onStartWeakReview?: () => void;
}

type TrainingPersistResult = { bestScore: number; bestRank: TrainingLetterRank; isNewBest: boolean };

type TrainingPostSaveOutcome =
  | { readonly status: 'persist_failed' }
  | { readonly status: 'saved'; readonly rankPosition: number | null };

interface TrainingPostSaveParams {
  readonly persist: Promise<TrainingPersistResult>;
  readonly trainingId: string;
  readonly score: number;
  readonly rank: TrainingLetterRank;
  readonly coachingGoalLessonSongId: string | null;
  readonly coachingGoalSet: TrainingGoalSet | null;
  readonly location: CoachingGameplayLocationSnapshot;
  readonly playId: string;
}

const captureTrainingPlayLocation = (): CoachingGameplayLocationSnapshot => (
  typeof window === 'undefined'
    ? { search: '', hash: '' }
    : { search: window.location.search, hash: window.location.hash }
);

const createTrainingPlayId = (): string => {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return cryptoApi.randomUUID();
  }
  // p_play_id は uuid 型のため、randomUUID が無い環境でも UUID v4 形式で発行する
  const bytes = new Uint8Array(16);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = Math.floor(Math.random() * 256);
  }
  if (cryptoApi && typeof cryptoApi.getRandomValues === 'function') {
    cryptoApi.getRandomValues(bytes);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};

/**
 * スコア保存後の順位取得・コーチング目標セットの達成/未達記録。
 * コンポーネントのライフサイクルから切り離して最後まで実行する（結果画面を閉じても記録が欠けない）。
 * 呼び出し側は 1 プレイにつき 1 回だけ起動し、返り値は UI 更新にのみ使う。
 */
const runTrainingResultPostSave = async (
  params: TrainingPostSaveParams,
): Promise<TrainingPostSaveOutcome> => {
  try {
    await params.persist;
  } catch {
    return { status: 'persist_failed' };
  }
  let rankPosition: number | null = null;
  try {
    const {
      isCoachingGameplayContextAt,
      reportCoachingTaskAttemptForLocation,
      reportCoachingTaskClearForLocation,
    } = await import('@/utils/coachingTaskClearBridge');
    const inCoachingContext = isCoachingGameplayContextAt(params.location);
    if (!inCoachingContext && params.coachingGoalLessonSongId) {
      const { recordCoachingGoalSetLessonClear } = await import('@/platform/supabaseLessonRequirements');
      await recordCoachingGoalSetLessonClear(params.coachingGoalLessonSongId);
    }
    const { fetchMyTrainingSummary } = await import('@/platform/supabaseTraining');
    const summary = await fetchMyTrainingSummary();
    rankPosition = summary.find((row) => row.trainingId === params.trainingId)?.rankPosition ?? null;
    const goalSet = params.coachingGoalSet;
    if (goalSet) {
      const summaryMap = new Map<string, TrainingScoreSummary>(
        summary.map((row) => [row.trainingId, row]),
      );
      const goalProgress = computeTrainingGoalProgress(goalSet, summaryMap);
      if (goalProgress.isComplete) {
        await reportCoachingTaskClearForLocation(params.location, 'S', { playId: params.playId });
      } else if (inCoachingContext) {
        await reportCoachingTaskAttemptForLocation(params.location, {
          outcome: 'condition_failed',
          taskType: 'training_goal_set',
          achievedRank: params.rank,
          score: params.score,
          metrics: {
            goal_set_id: goalSet.id,
            training_id: params.trainingId,
            score: params.score,
            rank: params.rank,
            cleared_count: goalProgress.cleared,
            total_count: goalProgress.total,
          },
        });
      }
    }
  } catch {
    /* スコア保存は完了済みのため順位取得・コーチング記録失敗で saved/persistRef を巻き戻さない */
  }
  return { status: 'saved', rankPosition };
};

export const TrainingResult: React.FC<TrainingResultProps> = ({
  trainingTitle,
  trainingId,
  trainingKind,
  score,
  practiceMode,
  onRetry,
  onRanking,
  onExit,
  coachingGoalLessonSongId = null,
  coachingGoalSet = null,
  isEnglishCopy = false,
  locale,
  weakItems = [],
  answerLogsPayload,
  onStartWeakReview,
}) => {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  const { t } = useTranslation(resolvedLocale, 'game');
  const profile = useAuthStore((state) => state.profile);
  const userName = profile?.nickname ?? 'Player';
  const rank = scoreToTrainingRank(score, trainingKind);
  const [savedRank, setSavedRank] = useState<TrainingLetterRank>(rank);
  const [rankPosition, setRankPosition] = useState<number | null>(null);
  const [isHighScore, setIsHighScore] = useState(false);
  const [saved, setSaved] = useState(practiceMode);
  const persistRef = useRef<{
    key: string;
    promise: Promise<TrainingPersistResult>;
  } | null>(null);
  const postSaveRef = useRef<{
    key: string;
    promise: Promise<TrainingPostSaveOutcome>;
  } | null>(null);
  // プレイ終了（= 結果画面の表示）時点のコーチング文脈と冪等キーを確定する。
  // 結果画面を閉じて hash が変わっても、この値で記録を最後まで行う。
  const playLocationRef = useRef<CoachingGameplayLocationSnapshot | null>(null);
  if (playLocationRef.current === null) {
    playLocationRef.current = captureTrainingPlayLocation();
  }
  const playIdRef = useRef<string | null>(null);
  if (playIdRef.current === null) {
    playIdRef.current = createTrainingPlayId();
  }

  useEffect(() => {
    if (practiceMode) return undefined;
    let cancelled = false;
    const key = `${trainingId}|${score}`;
    if (persistRef.current?.key !== key) {
      persistRef.current = {
        key,
        promise: upsertTrainingScore(trainingId, score, answerLogsPayload),
      };
    }
    const activePersist = persistRef.current;
    if (postSaveRef.current?.key !== key) {
      // 記録処理はアンマウントで中断しない（1 プレイにつき 1 回だけ起動する）
      postSaveRef.current = {
        key,
        promise: runTrainingResultPostSave({
          persist: activePersist.promise,
          trainingId,
          score,
          rank,
          coachingGoalLessonSongId,
          coachingGoalSet,
          location: playLocationRef.current ?? captureTrainingPlayLocation(),
          playId: playIdRef.current ?? createTrainingPlayId(),
        }),
      };
    }
    const activePostSave = postSaveRef.current;

    const syncUi = async () => {
      let result: TrainingPersistResult;
      try {
        result = await activePersist.promise;
      } catch {
        if (persistRef.current?.key === key) {
          persistRef.current = null;
        }
        if (postSaveRef.current?.key === key) {
          postSaveRef.current = null;
        }
        if (!cancelled) setSaved(false);
        return;
      }
      if (cancelled) return;
      setSavedRank(result.bestRank);
      setIsHighScore(result.isNewBest);
      setSaved(true);

      const outcome = await activePostSave.promise;
      if (cancelled || outcome.status !== 'saved') return;
      setRankPosition(outcome.rankPosition);
    };
    void syncUi();
    return () => {
      // 画面更新だけを止める。保存・コーチング記録は runTrainingResultPostSave 側で継続する
      cancelled = true;
    };
  }, [practiceMode, trainingId, score, rank, coachingGoalLessonSongId, coachingGoalSet, answerLogsPayload]);

  const handleSaveImage = useCallback(() => {
    downloadTrainingResultImage({
      trainingTitle,
      userName,
      rank: savedRank,
      score,
      rankPosition: practiceMode ? null : rankPosition,
      isHighScore: !practiceMode && isHighScore,
    });
  }, [trainingTitle, userName, savedRank, score, practiceMode, rankPosition, isHighScore]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/75 p-4 sm:items-center">
      <div className="my-4 w-full max-h-[90dvh] max-w-md overflow-y-auto rounded-2xl bg-gradient-to-b from-indigo-950 to-slate-900 p-8 text-center shadow-2xl sm:my-0">
        <p className="text-sm uppercase tracking-widest text-indigo-300">{t('training.resultTitle')}</p>
        <h2 className="mt-2 break-words px-1 text-xl font-bold leading-tight text-white sm:text-2xl">{trainingTitle}</h2>
        <p className="mt-1 text-slate-300">{userName}</p>
        {!practiceMode && isHighScore && (
          <p className="mt-4 text-2xl font-black tracking-wide text-amber-300">{t('training.highScoreBanner')}</p>
        )}
        <p className="mt-6 text-7xl font-black text-amber-300">{savedRank}</p>
        <p className="mt-2 text-5xl font-bold text-white">{score}</p>
        {!practiceMode && rankPosition != null && (
          <p className="mt-4 text-sm text-indigo-200">
            {t('training.yourRank', { rank: rankPosition })}
          </p>
        )}
        {!practiceMode && (
          <p className="mt-2 text-xs text-slate-500">{saved
              ? (t('training.scoreSaved'))
              : (t('controls.saving'))}</p>
        )}
        {!practiceMode && weakItems.length > 0 && (
          <section
            data-testid="training-weak-items"
            className="mt-5 rounded-xl border border-amber-400/25 bg-slate-950/55 p-3 text-left"
          >
            <p className="text-xs font-bold tracking-wide text-amber-300">
              {t('training.weakItems')}
            </p>
            <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {weakItems.map((item, index) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-white/5 px-2.5 py-1.5 text-sm"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="shrink-0 text-xs font-bold text-slate-400">{index + 1}.</span>
                    <span className="truncate font-semibold text-white">{item.label}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-1.5 text-xs">
                    {item.timedOut && (
                      <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-semibold text-rose-300">
                        {t('training.timedOut')}
                      </span>
                    )}
                    <span className="font-bold tabular-nums text-amber-300">
                      {formatTrainingWeakDuration(item.durationMs, isEnglishCopy)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="mt-8 grid grid-cols-2 gap-3">
          {!practiceMode && weakItems.length > 0 && onStartWeakReview && (
            <button
              type="button"
              className={cn(actionBtn, 'col-span-2 bg-amber-600 hover:bg-amber-500')}
              onClick={onStartWeakReview}
            >
              {t('training.replayWeak', { count: weakItems.length })}
            </button>
          )}
          <button type="button" className={actionBtn} onClick={onRetry}>
            {t('training.retry')}
          </button>
          <button type="button" className={actionBtn} onClick={onRanking}>
            {t('training.viewRanking')}
          </button>
          <button type="button" className={cn(actionBtn, 'col-span-2 bg-emerald-700 hover:bg-emerald-600')} onClick={handleSaveImage}>
            {t('controls.saveImage')}
          </button>
          <button type="button" className={cn(actionBtn, 'col-span-2 bg-slate-700 hover:bg-slate-600')} onClick={onExit}>
            {t('controls.exit')}
          </button>
        </div>
      </div>
    </div>
  );
};

const actionBtn = 'rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500';
