/**
 * 風船ラッシュ — レッスン課題専用エントリ（URL ハッシュから stage / lesson を解決）
 * 準備・ゲーム画面はサバイバルモードの UI を流用する。
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GameHeader from '@/components/ui/GameHeader';
import LoadingScreen from '@/components/ui/LoadingScreen';
import { getWindow } from '@/platform';
import { fetchBalloonRushStageById } from '@/platform/supabaseBalloonRush';
import { updateLessonRequirementProgress } from '@/platform/supabaseLessonRequirements';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import type { ClearConditions, LessonContext, ProductionHintMode } from '@/types';
import { fetchLessonSongById } from '@/platform/supabaseLessons';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { buildReturnFromAssignmentHash } from '@/utils/lessonNavigation';
import {
  exitGameplayToCoachingOr,
  reportCoachingTaskAttemptIfNeeded,
  reportCoachingTaskClearIfNeeded,
} from '@/utils/coachingTaskClearBridge';
import type { BalloonRushResolvedStage } from '@/utils/balloonRushStageDefinitions';
import { resolveBalloonRushAllowedChordIds } from '@/utils/balloonRushStageDefinitions';
import {
  applyLessonRandomChords,
  parseSurvivalLessonRandomChords,
} from '@/utils/survivalLessonRandomChords';
import type { ChordDefinition } from '@/components/fantasy/FantasyGameEngine';
import type { DifficultyConfig } from '@/components/survival/SurvivalTypes';
import {
  balloonRushDifficultyConfig,
  balloonRushLessonRuntime,
  balloonRushToStageDefinition,
} from '@/utils/balloonRushSurvivalBridge';
import BalloonRushGameScreen from '@/components/balloonRush/BalloonRushGameScreen';
import SurvivalRunPrepModal from '@/components/survival/SurvivalRunPrepModal';
import OrientationLandscapePrompt from '@/components/ui/OrientationLandscapePrompt';
import type { SurvivalCharacter } from '@/components/survival/SurvivalTypes';
import { recordAssignmentStartFireAndForget } from '@/utils/analytics/assignmentStarts';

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
    return {
      ...defaultClearConditions,
      ...parsed,
    };
  } catch {
    return defaultClearConditions;
  }
};

type Screen = 'prep' | 'game';

const readRouteParams = (): URLSearchParams => getAppRouteSearchParams(getWindow().location);

const BalloonRushMain: React.FC = () => {
  const { profile } = useAuthStore(state => ({ profile: state.profile }));
  const geoCountry = useGeoStore(state => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });

  const [hashNonce, setHashNonce] = useState(0);
  useEffect(() => {
    const onHash = (): void => {
      setHashNonce(n => n + 1);
    };
    getWindow().addEventListener('hashchange', onHash);
    return () => getWindow().removeEventListener('hashchange', onHash);
  }, []);

  const params = useMemo(() => readRouteParams(), [hashNonce]);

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
      sourceType: 'balloon_rush',
    };
  }, [params]);

  const stageIdFromUrl = params.get('stageId');

  const [screen, setScreen] = useState<Screen>('prep');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [resolvedStage, setResolvedStage] = useState<BalloonRushResolvedStage | null>(null);
  const [hintMode, setHintMode] = useState(false);
  const [gameNonce, setGameNonce] = useState(0);
  const lessonClearedThisSessionRef = useRef(false);
  const assignmentStartRecordedForNonceRef = useRef<number | null>(null);
  const [gameConfigOverride, setGameConfigOverride] = useState<DifficultyConfig | null>(null);
  const [lessonRandomChordOverrides, setLessonRandomChordOverrides] = useState<
    ReadonlyMap<string, ChordDefinition> | undefined
  >(undefined);
  const [lessonProductionHintOverrides, setLessonProductionHintOverrides] = useState<{
    staff?: ProductionHintMode | null;
    keyboard?: ProductionHintMode | null;
  } | undefined>(undefined);

  const demoCharacter = useMemo((): SurvivalCharacter | null => {
    try {
      const w = getWindow() as unknown as { localStorage?: { getItem: (key: string) => string | null } };
      const raw = w.localStorage?.getItem('selectedCharacter');
      if (!raw) return null;
      return JSON.parse(raw) as SurvivalCharacter;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async (): Promise<void> => {
      setLoading(true);
      setError(null);

      const stageIdTrimmed = typeof stageIdFromUrl === 'string' ? stageIdFromUrl.trim() : '';

      const missingId =
        stageIdTrimmed === ''
          ? isEnglishCopy
            ? 'Missing stage ID in URL.'
            : 'URL に stageId がありません。'
          : null;

      if (missingId !== null) {
        setResolvedStage(null);
        setError(missingId);
        setLoading(false);
        return;
      }

      try {
        const st = await fetchBalloonRushStageById(stageIdTrimmed);
        if (cancelled) return;
        if (!st?.id) {
          setResolvedStage(null);
          setError(
            isEnglishCopy ? 'Balloon rush stage could not be loaded.' : '風船ラッシュステージを読み込めませんでした。',
          );
        } else {
          let nextConfig: DifficultyConfig | null = null;
          let nextOverrides: ReadonlyMap<string, ChordDefinition> | undefined;
          let nextHints: {
            staff?: ProductionHintMode | null;
            keyboard?: ProductionHintMode | null;
          } | undefined;
          if (lessonContext?.lessonSongId) {
            try {
              const lessonSong = await fetchLessonSongById(lessonContext.lessonSongId);
              if (cancelled) return;
              const entries = parseSurvivalLessonRandomChords(lessonSong.survival_random_chords);
              const baseAllowed = resolveBalloonRushAllowedChordIds(st);
              const applied = applyLessonRandomChords(
                baseAllowed,
                entries,
                st.stageType,
              );
              const baseConfig = balloonRushDifficultyConfig(st);
              nextConfig = {
                ...baseConfig,
                allowedChords: applied.allowedChordIds.length > 0
                  ? [...applied.allowedChordIds]
                  : [...baseConfig.allowedChords],
              };
              nextOverrides = applied.overrides.size > 0 ? applied.overrides : undefined;
              nextHints = {
                staff: lessonSong.override_production_staff_hint_mode ?? null,
                keyboard: lessonSong.override_production_keyboard_hint_mode ?? null,
              };
            } catch {
              if (cancelled) return;
            }
          }
          setResolvedStage(st);
          setGameConfigOverride(nextConfig);
          setLessonRandomChordOverrides(nextOverrides);
          setLessonProductionHintOverrides(nextHints);
          setScreen(lessonContext ? 'prep' : 'game');
          setHintMode(false);
          setGameNonce(n => n + 1);
        }
      } catch {
        if (!cancelled) {
          setResolvedStage(null);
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
  }, [stageIdFromUrl, lessonContext, isEnglishCopy]);

  const handleBack = useCallback(() => {
    exitGameplayToCoachingOr(() => {
      getWindow().location.hash = buildReturnFromAssignmentHash({
        lessonId: lessonContext?.lessonId,
        justClearedLessonSongId: lessonClearedThisSessionRef.current
          ? lessonContext?.lessonSongId
          : undefined,
      });
    });
  }, [lessonContext]);

  const handleLessonClear = useCallback(async (): Promise<void> => {
    const coachingCleared = await reportCoachingTaskClearIfNeeded('S');
    if (coachingCleared) {
      lessonClearedThisSessionRef.current = true;
      return;
    }
    if (!lessonContext) return;
    const completed = await updateLessonRequirementProgress(
      lessonContext.lessonId,
      lessonContext.lessonSongId,
      'S',
      lessonContext.clearConditions,
      { sourceType: 'balloon_rush', lessonSongId: lessonContext.lessonSongId },
    );
    if (completed) {
      lessonClearedThisSessionRef.current = true;
    }
  }, [lessonContext]);

  const handleLessonFail = useCallback(
    (detail: {
      readonly elapsedSec: number;
      readonly enemiesDefeated: number;
      readonly playerHp: number;
    }): void => {
      void reportCoachingTaskAttemptIfNeeded({
        outcome: 'game_over',
        taskType: 'balloon_rush',
        score: detail.enemiesDefeated,
        metrics: {
          elapsed_sec: detail.elapsedSec,
          enemies_defeated: detail.enemiesDefeated,
          player_hp: detail.playerHp,
        },
      });
    },
    [],
  );

  useEffect(() => {
    if (!lessonContext || !profile?.id || screen !== 'game' || loading || error !== null) {
      return;
    }
    if (!resolvedStage) {
      return;
    }
    if (assignmentStartRecordedForNonceRef.current === gameNonce) {
      return;
    }
    assignmentStartRecordedForNonceRef.current = gameNonce;
    recordAssignmentStartFireAndForget(profile.id, {
      lessonId: lessonContext.lessonId,
      lessonSongId: lessonContext.lessonSongId,
      isPractice: false,
    });
  }, [
    lessonContext,
    profile?.id,
    screen,
    loading,
    error,
    resolvedStage,
    gameNonce,
  ]);

  const prepStageDefinition = useMemo(() => {
    if (!resolvedStage) {
      return null;
    }
    const base = balloonRushToStageDefinition(resolvedStage);
    const allowed = gameConfigOverride?.allowedChords;
    if (!allowed || allowed.length === 0) {
      return base;
    }
    return { ...base, allowedChords: [...allowed] };
  }, [gameConfigOverride?.allowedChords, resolvedStage]);
  const prepLessonRuntime = useMemo(
    () => (resolvedStage ? balloonRushLessonRuntime(resolvedStage) : undefined),
    [resolvedStage],
  );

  if (loading) {
    return <LoadingScreen message={isEnglishCopy ? 'Loading balloon rush…' : '読み込み中…'} />;
  }

  if (error !== null || !resolvedStage) {
    return (
      <div className="flex min-h-[100dvh] flex-col bg-slate-950 text-white">
        <GameHeader />
        <div className="grid flex-1 place-items-center p-6 text-center">
          <div className="max-w-md rounded-2xl border border-red-500/30 bg-red-950/30 p-6">
            <p className="mb-4 text-sm text-red-100">{error ?? ''}</p>
            <button type="button" onClick={handleBack} className="btn btn-primary">
              {isEnglishCopy ? 'Back' : '戻る'}
            </button>
          </div>
        </div>
        <OrientationLandscapePrompt isEnglishCopy={isEnglishCopy} />
      </div>
    );
  }

  if (lessonContext !== null && screen === 'prep') {
    return (
      <>
        <GameHeader />
        <div
          className="relative flex min-h-screen items-center justify-center overflow-hidden fantasy-game-screen"
          style={{
            background:
              'radial-gradient(ellipse at top, #1b1228 0%, #0d0818 45%, #050309 100%)',
          }}
        >
          <SurvivalRunPrepModal
            isOpen
            variant="balloon_rush"
            stage={prepStageDefinition}
            lessonRuntime={prepLessonRuntime}
            isEnglishCopy={isEnglishCopy}
            initialHintMode={false}
            onCancel={handleBack}
            onConfirm={(hint) => {
              setHintMode(hint);
              setGameNonce(n => n + 1);
              setScreen('game');
            }}
          />
        </div>
        <OrientationLandscapePrompt isEnglishCopy={isEnglishCopy} />
      </>
    );
  }

  return (
    <>
      <BalloonRushGameScreen
        key={`${resolvedStage.slug}-${hintMode}-${gameNonce}`}
        stage={resolvedStage}
        hintMode={hintMode}
        character={demoCharacter}
        lessonContext={lessonContext}
        isEnglishCopy={isEnglishCopy}
        configOverride={gameConfigOverride ?? undefined}
        lessonRandomChordOverrides={lessonRandomChordOverrides}
        lessonProductionHintOverrides={lessonProductionHintOverrides}
        onLessonClear={handleLessonClear}
        onLessonFail={handleLessonFail}
        onBack={handleBack}
      />
      <OrientationLandscapePrompt isEnglishCopy={isEnglishCopy} />
    </>
  );
};

export default BalloonRushMain;
