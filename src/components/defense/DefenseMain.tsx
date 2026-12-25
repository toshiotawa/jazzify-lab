/**
 * ディフェンス — レッスン課題専用エントリ（URL ハッシュから stage / lesson を解決）
 * `#defense-lesson?lessonId=&lessonSongId=&stageId=&clearConditions=`
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { DefenseGameScreen } from '@/components/defense/DefenseGameScreen';
import { DefenseRunPrepPanel } from '@/components/defense/DefenseRunPrepPanel';
import GameHeader from '@/components/ui/GameHeader';
import LoadingScreen from '@/components/ui/LoadingScreen';
import { resolveDefenseCallResponseGuardedDifficulty } from '@/game/defense/defenseCallResponseCombat';
import { clampDefenseCallResponseTierLevel } from '@/game/defense/defenseCallResponseTier';
import type { DefenseDifficulty, DefenseStage } from '@/game/defense/defenseTypes';
import { unlockDefenseBackingAudioContext } from '@/game/defense/defenseBackingDeck';
import { getWindow } from '@/platform';
import {
  fetchDefenseStageClearSummary,
  fetchDefenseStageDetail,
  type DefenseStageClearSummary,
} from '@/platform/supabaseDefense';
import { updateLessonRequirementProgress } from '@/platform/supabaseLessonRequirements';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import type { ClearConditions, LessonContext } from '@/types';
import { recordAssignmentStartFireAndForget } from '@/utils/analytics/assignmentStarts';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { buildReturnFromAssignmentHash } from '@/utils/lessonNavigation';
import {
  exitGameplayToCoachingOr,
  reportCoachingTaskAttemptIfNeeded,
  reportCoachingTaskClearIfNeeded,
} from '@/utils/coachingTaskClearBridge';
import { markAudioUserInteraction } from '@/utils/MidiController';

const defaultClearConditions: ClearConditions = {
  count: 1,
  rank: 'S',
};

const parseClearConditions = (raw: string | null): ClearConditions => {
  if (!raw) {
    return defaultClearConditions;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<ClearConditions>;
    return { ...defaultClearConditions, ...parsed };
  } catch {
    return defaultClearConditions;
  }
};

interface LoadedStage {
  readonly stage: DefenseStage;
  readonly difficulty: DefenseDifficulty;
  readonly clearSummary: DefenseStageClearSummary | null;
}

interface ActiveSession {
  readonly practiceMode: boolean;
}

const DefenseMain: React.FC = () => {
  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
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

  const params = useMemo(() => getAppRouteSearchParams(getWindow().location), []);
  const stageId = params.get('stageId')?.trim() ?? '';
  const lessonContext = useMemo<LessonContext | null>(() => {
    const lessonId = params.get('lessonId');
    const lessonSongId = params.get('lessonSongId');
    if (!lessonId || !lessonSongId) {
      return null;
    }
    return {
      lessonId,
      lessonSongId,
      clearConditions: parseClearConditions(params.get('clearConditions')),
      sourceType: 'defense',
    };
  }, [params]);

  const [loaded, setLoaded] = useState<LoadedStage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [session, setSession] = useState<ActiveSession | null>(null);
  const lessonClearedThisSessionRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      if (!stageId) {
        setError(isEnglishCopy ? 'Missing stage ID in URL.' : 'URL に stageId がありません。');
        setLoading(false);
        return;
      }
      try {
        const [detail, clearSummary] = await Promise.all([
          fetchDefenseStageDetail(stageId),
          fetchDefenseStageClearSummary(stageId),
        ]);
        if (cancelled) return;
        if (!detail || detail.phrases.length === 0) {
          setError(isEnglishCopy ? 'Defense stage could not be loaded.' : 'ディフェンスステージを読み込めませんでした。');
          return;
        }
        const tierLevel = clampDefenseCallResponseTierLevel(detail.difficultyLevel);
        const difficulty = resolveDefenseCallResponseGuardedDifficulty(detail, detail.phrases, {
          tierLevel,
          bpm: detail.bpm,
          beatsPerBar: detail.beatsPerBar,
          phraseBars: detail.phraseBars,
          attackTrigger: detail.attackTrigger,
          phrases: detail.phrases,
        });
        setLoaded({ stage: detail, difficulty, clearSummary });
      } catch {
        if (!cancelled) {
          setError(isEnglishCopy ? 'Failed to load stage.' : 'ステージ取得に失敗しました。');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [stageId, isEnglishCopy]);

  const handleBackToLesson = useCallback(() => {
    exitGameplayToCoachingOr(() => {
      getWindow().location.hash = buildReturnFromAssignmentHash({
        lessonId: lessonContext?.lessonId,
        justClearedLessonSongId: lessonClearedThisSessionRef.current
          ? lessonContext?.lessonSongId
          : undefined,
      });
    });
  }, [lessonContext]);

  const startSession = useCallback((practiceMode: boolean) => {
    markAudioUserInteraction();
    unlockDefenseBackingAudioContext();
    setSession({ practiceMode });
    if (!practiceMode && lessonContext && profile?.id) {
      recordAssignmentStartFireAndForget(profile.id, {
        lessonId: lessonContext.lessonId,
        lessonSongId: lessonContext.lessonSongId,
        isPractice: false,
      });
    }
  }, [lessonContext, profile?.id]);

  const handleRetry = useCallback(() => {
    /* in-place restart is handled inside DefenseGameScreen */
  }, []);

  const reloadClearSummary = useCallback(async () => {
    if (!stageId) return;
    const clearSummary = await fetchDefenseStageClearSummary(stageId);
    setLoaded((prev) => (prev ? { ...prev, clearSummary } : prev));
  }, [stageId]);

  const handleExitGame = useCallback(() => {
    setSession(null);
    void reloadClearSummary();
  }, [reloadClearSummary]);

  const handleLessonClear = useCallback(() => {
    void (async () => {
      try {
        const coachingCleared = await reportCoachingTaskClearIfNeeded('S');
        if (coachingCleared) {
          lessonClearedThisSessionRef.current = true;
          return;
        }
        if (!lessonContext) {
          return;
        }
        const completed = await updateLessonRequirementProgress(
          lessonContext.lessonId,
          lessonContext.lessonSongId,
          'S',
          lessonContext.clearConditions,
          { sourceType: 'defense', lessonSongId: lessonContext.lessonSongId },
        );
        if (completed) {
          lessonClearedThisSessionRef.current = true;
        }
      } catch {
        /* ignore */
      }
    })();
  }, [lessonContext]);

  const handleLessonGameOver = useCallback(
    (detail: {
      readonly surviveSec: number;
      readonly enemiesDefeated: number;
      readonly targetEnemies: number;
      readonly playerHp: number;
    }) => {
      void reportCoachingTaskAttemptIfNeeded({
        outcome: 'game_over',
        taskType: 'defense',
        score: detail.enemiesDefeated,
        metrics: {
          survive_sec: detail.surviveSec,
          enemies_defeated: detail.enemiesDefeated,
          target_enemies: detail.targetEnemies,
          player_hp: detail.playerHp,
        },
      });
    },
    [],
  );

  if (session && loaded) {
    return (
      <DefenseGameScreen
        stage={loaded.stage}
        difficulty={loaded.difficulty}
        practiceMode={session.practiceMode}
        onExit={handleExitGame}
        onRetry={handleRetry}
        onApplyPracticeModeAndRestart={startSession}
        onClear={handleLessonClear}
        onGameOver={handleLessonGameOver}
        onResultBack={handleBackToLesson}
        resultBackLabel={isEnglishCopy ? 'Back to quest' : 'クエストに戻る'}
        useCallResponseTierRecording
      />
    );
  }

  return (
    <div className="min-h-[100dvh] bg-slate-950 text-white">
      <GameHeader />
      <main className="mx-auto max-w-lg px-4 py-6">
        <h1 className="text-2xl font-bold">{isEnglishCopy ? 'Defense' : 'ディフェンス'}</h1>

        {loading && <LoadingScreen compact />}
        {error && (
          <p className="mt-4 rounded bg-red-900/40 px-3 py-2 text-sm text-red-200">{error}</p>
        )}

        {loaded && (
          <div className="mt-6">
            <DefenseRunPrepPanel
              stage={loaded.stage}
              isEnglishCopy={isEnglishCopy}
              audienceLocale={audienceLocale}
              bestStarRank={loaded.clearSummary?.bestStarRank ?? null}
              bestEndlessEnemiesDefeated={loaded.clearSummary?.bestEndlessEnemiesDefeated ?? null}
              onStartPractice={() => startSession(true)}
              onStartPerformance={() => startSession(false)}
            />
          </div>
        )}

        <button
          type="button"
          className="mt-6 text-sm text-slate-400 underline hover:text-slate-200"
          onClick={handleBackToLesson}
        >
          {isEnglishCopy ? 'Back to quest' : 'クエストに戻る'}
        </button>
      </main>
    </div>
  );
};

export default DefenseMain;