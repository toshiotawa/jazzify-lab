import React, { useCallback, useEffect, useRef, useState } from 'react';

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
  readonly weakItems?: readonly TrainingWeakSummaryItem[];
  readonly answerLogsPayload?: readonly TrainingAnswerLogPayload[];
  readonly onStartWeakReview?: () => void;
}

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
  weakItems = [],
  answerLogsPayload,
  onStartWeakReview,
}) => {
  const profile = useAuthStore((state) => state.profile);
  const userName = profile?.nickname ?? 'Player';
  const rank = scoreToTrainingRank(score, trainingKind);
  const [savedRank, setSavedRank] = useState<TrainingLetterRank>(rank);
  const [rankPosition, setRankPosition] = useState<number | null>(null);
  const [isHighScore, setIsHighScore] = useState(false);
  const [saved, setSaved] = useState(practiceMode);
  const persistRef = useRef<{
    key: string;
    promise: Promise<{ bestScore: number; bestRank: TrainingLetterRank; isNewBest: boolean }>;
  } | null>(null);
  const attemptReportedKeyRef = useRef<string | null>(null);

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
    const persistAndSync = async () => {
      let result: { bestScore: number; bestRank: TrainingLetterRank; isNewBest: boolean };
      try {
        result = await activePersist.promise;
      } catch {
        if (persistRef.current?.key === key) {
          persistRef.current = null;
        }
        if (!cancelled) setSaved(false);
        return;
      }
      if (cancelled) return;
      setSavedRank(result.bestRank);
      setIsHighScore(result.isNewBest);
      setSaved(true);

      try {
        const {
          isCoachingGameplayContext,
          reportCoachingTaskAttemptIfNeeded,
          reportCoachingTaskClearIfNeeded,
        } = await import('@/utils/coachingTaskClearBridge');
        if (cancelled) return;
        if (!isCoachingGameplayContext() && coachingGoalLessonSongId) {
          const { recordCoachingGoalSetLessonClear } = await import('@/platform/supabaseLessonRequirements');
          if (cancelled) return;
          await recordCoachingGoalSetLessonClear(coachingGoalLessonSongId);
          if (cancelled) return;
        }
        const { fetchMyTrainingSummary } = await import('@/platform/supabaseTraining');
        if (cancelled) return;
        const summary = await fetchMyTrainingSummary();
        if (cancelled) return;
        if (coachingGoalSet) {
          const summaryMap = new Map<string, TrainingScoreSummary>(
            summary.map((row) => [row.trainingId, row]),
          );
          const goalProgress = computeTrainingGoalProgress(coachingGoalSet, summaryMap);
          if (goalProgress.isComplete) {
            await reportCoachingTaskClearIfNeeded('S');
            if (cancelled) return;
          } else if (isCoachingGameplayContext() && attemptReportedKeyRef.current !== key) {
            attemptReportedKeyRef.current = key;
            void reportCoachingTaskAttemptIfNeeded({
              outcome: 'condition_failed',
              taskType: 'training_goal_set',
              achievedRank: rank,
              score,
              metrics: {
                goal_set_id: coachingGoalSet.id,
                training_id: trainingId,
                score,
                rank,
                cleared_count: goalProgress.cleared,
                total_count: goalProgress.total,
              },
            });
          }
        }
        const mine = summary.find((row) => row.trainingId === trainingId);
        setRankPosition(mine?.rankPosition ?? null);
      } catch {
        /* スコア保存は完了済みのため順位取得・コーチング記録失敗で saved/persistRef を巻き戻さない */
      }
    };
    void persistAndSync();
    return () => {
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
        <p className="text-sm uppercase tracking-widest text-indigo-300">Training Result</p>
        <h2 className="mt-2 break-words px-1 text-xl font-bold leading-tight text-white sm:text-2xl">{trainingTitle}</h2>
        <p className="mt-1 text-slate-300">{userName}</p>
        {!practiceMode && isHighScore && (
          <p className="mt-4 text-2xl font-black tracking-wide text-amber-300">High Score!!</p>
        )}
        <p className="mt-6 text-7xl font-black text-amber-300">{savedRank}</p>
        <p className="mt-2 text-5xl font-bold text-white">{score}</p>
        {!practiceMode && rankPosition != null && (
          <p className="mt-4 text-sm text-indigo-200">
            {isEnglishCopy ? `Your rank … #${rankPosition}` : `あなたの順位 … ${rankPosition}位`}
          </p>
        )}
        {!practiceMode && (
          <p className="mt-2 text-xs text-slate-500">{saved
              ? (isEnglishCopy ? 'Score saved' : 'スコアを保存しました')
              : (isEnglishCopy ? 'Saving…' : '保存中…')}</p>
        )}
        {!practiceMode && weakItems.length > 0 && (
          <section
            data-testid="training-weak-items"
            className="mt-5 rounded-xl border border-amber-400/25 bg-slate-950/55 p-3 text-left"
          >
            <p className="text-xs font-bold tracking-wide text-amber-300">
              {isEnglishCopy ? 'Weak items (3.1s+)' : '苦手な問題（3.1秒以上）'}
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
                        {isEnglishCopy ? '(Timed out)' : '(時間切れ)'}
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
              {isEnglishCopy
                ? `Replay weak items (${weakItems.length})`
                : `苦手な問題だけ再プレイ（${weakItems.length}件）`}
            </button>
          )}
          <button type="button" className={actionBtn} onClick={onRetry}>
            {isEnglishCopy ? 'Retry' : '再挑戦'}
          </button>
          <button type="button" className={actionBtn} onClick={onRanking}>
            {isEnglishCopy ? 'View ranking' : 'ランキングを見る'}
          </button>
          <button type="button" className={cn(actionBtn, 'col-span-2 bg-emerald-700 hover:bg-emerald-600')} onClick={handleSaveImage}>
            {isEnglishCopy ? 'Save image' : '画像保存'}
          </button>
          <button type="button" className={cn(actionBtn, 'col-span-2 bg-slate-700 hover:bg-slate-600')} onClick={onExit}>
            {isEnglishCopy ? 'Exit' : '終了'}
          </button>
        </div>
      </div>
    </div>
  );
};

const actionBtn = 'rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white hover:bg-indigo-500';
