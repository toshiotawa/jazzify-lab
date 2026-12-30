import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GameHeader from '@/components/ui/GameHeader';
import LoadingScreen from '@/components/ui/LoadingScreen';
import type { ClearConditions, EarTrainingStage } from '@/types';
import {
  fetchEarTrainingStages,
} from '@/platform/supabaseEarTraining';
import { fetchEarTrainingStageDetailCached } from '@/platform/earTrainingStageDetailCache';
import { updateLessonRequirementProgress } from '@/platform/supabaseLessonRequirements';
import { getWindow } from '@/platform';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import {
  EAR_TRAINING_STAGE_NOT_FOUND_MESSAGE_JA,
  getEarTrainingMainCopy,
} from '@/utils/earTrainingUiCopy';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import {
  resolveEarTrainingBattleEnemy,
  type EarTrainingBattleEnemy,
} from '@/utils/earTrainingBattleAvatar';
import { getAppRouteSearchParams } from '@/utils/appPaths';
import { buildReturnFromAssignmentHash } from '@/utils/lessonNavigation';
import {
  exitGameplayToCoachingOr,
  isCoachingGameplayContext,
  reportCoachingTaskAttemptIfNeeded,
  reportCoachingTaskClearIfNeeded,
  type EarTrainingStageFailurePayload,
} from '@/utils/coachingTaskClearBridge';
import { coachingRankMeetsTarget } from '@/utils/coachingTaskLaunch';
import { useGameMidiSession } from '@/hooks/useGameMidiSession';
import { markAudioUserInteraction } from '@/utils/MidiController';
import { recordAssignmentStartFireAndForget } from '@/utils/analytics/assignmentStarts';
import {
  isPrecisionPracticeRunMode,
  precisionRunModeFromPracticeParam,
  type PrecisionRunMode,
} from '@/utils/earTrainingPrecisionRunMode';
interface EarTrainingLessonContext {
  lessonId: string;
  lessonSongId: string;
  clearConditions: ClearConditions;
  bgmUrl?: string | null;
}

const EarTrainingGameScreen = React.lazy(() => import('./EarTrainingGameScreen'));
const EarTrainingChordVoicingScreen = React.lazy(() => import('./EarTrainingChordVoicingScreen'));
const EarTrainingChordQuizScreen = React.lazy(() => import('./EarTrainingChordQuizScreen'));
const EarTrainingChordOSMDScreen = React.lazy(() => import('./EarTrainingChordOSMDScreen'));
const EarTrainingPrecisionScreen = React.lazy(() => import('./EarTrainingPrecisionScreen'));
const EarTrainingAdlibScreen = React.lazy(() => import('./EarTrainingAdlibScreen'));
const EarTrainingPhrasePairAdlibScreen = React.lazy(() => import('./EarTrainingPhrasePairAdlibScreen'));
const EarTrainingAdlibCallResponseScreen = React.lazy(() => import('./EarTrainingAdlibCallResponseScreen'));

const defaultClearConditions: ClearConditions = {
  count: 1,
  rank: 'B',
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

const EarTrainingMain: React.FC = () => {
  const { profile } = useAuthStore(state => ({ profile: state.profile }));
  const geoCountry = useGeoStore(state => state.country);
  const audienceContext = useMemo(
    () => ({
      rank: profile?.rank,
      country: profile?.country ?? geoCountry,
      preferredLocale: profile?.preferred_locale,
    }),
    [profile?.rank, profile?.country, profile?.preferred_locale, geoCountry],
  );
  const isEnglishCopy = shouldUseEnglishCopy(audienceContext);
  const audienceLocale = resolveAudienceLocale(audienceContext);
  const mainCopy = useMemo(() => getEarTrainingMainCopy(isEnglishCopy, audienceLocale), [isEnglishCopy, audienceLocale]);

  const [stage, setStage] = useState<EarTrainingStage | null>(null);
  const [stages, setStages] = useState<EarTrainingStage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [stagePicked, setStagePicked] = useState(false);

  const params = useMemo(() => getAppRouteSearchParams(getWindow().location), []);
  const isCoachingContext = useMemo(() => isCoachingGameplayContext(), []);
  const lessonContext = useMemo<EarTrainingLessonContext | null>(() => {
    const lessonId = params.get('lessonId') || (isCoachingContext ? 'coaching' : '');
    const lessonSongId = params.get('lessonSongId') || (isCoachingContext ? 'coaching' : '');
    if (!lessonId || !lessonSongId) {
      return null;
    }
    const bgmUrlRaw = params.get('bgmUrl');
    return {
      lessonId,
      lessonSongId,
      clearConditions: parseClearConditions(params.get('clearConditions')),
      bgmUrl: bgmUrlRaw && bgmUrlRaw.length > 0 ? bgmUrlRaw : null,
    };
  }, [params, isCoachingContext]);
  const initialRunMode = useMemo(
    () => precisionRunModeFromPracticeParam(params.get('practice')),
    [params],
  );
  const initialPracticeMode = useMemo(
    () => isPrecisionPracticeRunMode(initialRunMode),
    [initialRunMode],
  );
  const restartFromTimingAdjustment = useMemo(
    () => params.get('restart') === '1',
    [params],
  );

  const [confirmedRunMode, setConfirmedRunMode] = useState<PrecisionRunMode>(initialRunMode);
  const [confirmedPracticeMode, setConfirmedPracticeMode] = useState(initialPracticeMode);
  const [earSessionNonce, setEarSessionNonce] = useState(() => (
    restartFromTimingAdjustment ? 1 : 0
  ));
  const lessonClearedThisSessionRef = useRef(false);
  const assignmentStartRecordedForNonceRef = useRef<number | null>(null);

  useEffect(() => {
    if (lessonContext) {
      setConfirmedRunMode(initialRunMode);
      setConfirmedPracticeMode(initialPracticeMode);
      if (!restartFromTimingAdjustment) {
        setEarSessionNonce(0);
      }
      lessonClearedThisSessionRef.current = false;
    }
  }, [lessonContext?.lessonId, lessonContext?.lessonSongId, initialPracticeMode, initialRunMode, lessonContext, restartFromTimingAdjustment]);

  const effectiveRunMode = lessonContext ? confirmedRunMode : initialRunMode;
  const effectivePracticeMode = isPrecisionPracticeRunMode(effectiveRunMode);
  // 独自に useStandaloneNoteInput を持つ 6 モードでは親の earMidi を無効化し、
  // マイク・AudioContext・PitchPlease Worker の二重起動を防ぐ。
  const usesParentEarMidi = !loading && stage !== null && (
    stage.mode !== 'chord_voicing'
    && stage.mode !== 'chord_quiz'
    && stage.mode !== 'chord_osmd'
    && stage.mode !== 'adlib_call_response'
    && stage.mode !== 'adlib'
    && stage.mode !== 'phrase_pair_adlib'
  );
  const earMidi = useGameMidiSession('battle', { enabled: usesParentEarMidi });

  const handlePerformanceStart = useCallback(() => {
    if (!lessonContext || !profile?.id || isCoachingContext) {
      return;
    }
    if (assignmentStartRecordedForNonceRef.current === earSessionNonce) {
      return;
    }
    assignmentStartRecordedForNonceRef.current = earSessionNonce;
    recordAssignmentStartFireAndForget(profile.id, {
      lessonId: lessonContext.lessonId,
      lessonSongId: lessonContext.lessonSongId,
      isPractice: false,
    });
  }, [earSessionNonce, isCoachingContext, lessonContext, profile?.id]);

  const handlePracticeModeRestartFromSettings = useCallback((nextPracticeMode: boolean) => {
    setConfirmedPracticeMode(nextPracticeMode);
    setConfirmedRunMode(nextPracticeMode ? 'practice' : 'performance');
    setEarSessionNonce(n => n + 1);
  }, []);

  const handleRunModeRestartFromSettings = useCallback((nextRunMode: PrecisionRunMode) => {
    setConfirmedRunMode(nextRunMode);
    setConfirmedPracticeMode(isPrecisionPracticeRunMode(nextRunMode));
    setEarSessionNonce(n => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError(null);
      const copy = getEarTrainingMainCopy(isEnglishCopy, audienceLocale);
      try {
        const stageId = params.get('stageId');
        const [stageData, stageList] = await Promise.all([
          stageId ? fetchEarTrainingStageDetailCached(stageId) : Promise.resolve(null),
          stageId ? Promise.resolve<EarTrainingStage[]>([]) : fetchEarTrainingStages(),
        ]);

        if (cancelled) {
          return;
        }

        const selectedStage = stageData ?? stageList[0] ?? null;
        setStage(selectedStage);
        setStages(stageList);

        if (!selectedStage) {
          setError(copy.noStagesRegistered);
        }
      } catch (loadError) {
        if (!cancelled) {
          const raw = loadError instanceof Error ? loadError.message : '';
          const resolved = raw === EAR_TRAINING_STAGE_NOT_FOUND_MESSAGE_JA
            ? copy.stageNotFoundFromFetch
            : (raw || copy.loadFailedDefault);
          setError(resolved);
        }
      } finally {
        if (!cancelled) {
          if (typeof performance !== 'undefined' && performance.mark) {
            performance.mark('ear-training:main-loaded');
          }
          setLoading(false);
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [isEnglishCopy, params]);

  useEffect(() => {
    if (loading || error || !stage || !lessonContext || !profile?.id || isCoachingContext) {
      return;
    }
    if (stage.mode === 'chord_osmd' || stage.mode === 'chord_precision') {
      return;
    }
    if (!params.get('stageId') && stages.length > 1 && !stagePicked) {
      return;
    }
    if (assignmentStartRecordedForNonceRef.current === earSessionNonce) {
      return;
    }
    assignmentStartRecordedForNonceRef.current = earSessionNonce;
    recordAssignmentStartFireAndForget(profile.id, {
      lessonId: lessonContext.lessonId,
      lessonSongId: lessonContext.lessonSongId,
      isPractice: effectivePracticeMode,
    });
  }, [
    loading,
    error,
    stage,
    lessonContext,
    profile?.id,
    earSessionNonce,
    effectivePracticeMode,
    params,
    stages.length,
    stagePicked,
    stage?.mode,
  ]);

  const enemy = useMemo<EarTrainingBattleEnemy | null>(
    () => (stage ? resolveEarTrainingBattleEnemy(stage, isEnglishCopy) : null),
    [stage, isEnglishCopy],
  );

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

  const handleLessonStageClear = useCallback(async (lessonRank: 'S' | 'A' | 'B' | 'C') => {
    if (isCoachingContext) {
      if (stage?.mode === 'chord_precision') {
        const requiredRank = lessonContext?.clearConditions?.rank || 'B';
        if (!coachingRankMeetsTarget(lessonRank, requiredRank)) {
          void reportCoachingTaskAttemptIfNeeded({
            outcome: 'condition_failed',
            taskType: 'ear_training',
            achievedRank: lessonRank,
            metrics: {
              mode: 'chord_precision',
              result: 'rank_not_met',
              rank: lessonRank,
              required_rank: requiredRank,
            },
          });
          return;
        }
      }
      const coachingCleared = await reportCoachingTaskClearIfNeeded(lessonRank);
      if (coachingCleared) {
        lessonClearedThisSessionRef.current = true;
      }
      return;
    }
    if (!lessonContext) {
      return;
    }
    const completed = await updateLessonRequirementProgress(
      lessonContext.lessonId,
      lessonContext.lessonSongId,
      lessonRank,
      lessonContext.clearConditions,
      { sourceType: 'ear_training', lessonSongId: lessonContext.lessonSongId },
    );
    if (completed) {
      lessonClearedThisSessionRef.current = true;
    }
  }, [isCoachingContext, lessonContext, stage?.mode]);

  const handleLessonStageFail = useCallback(
    (payload: EarTrainingStageFailurePayload) => {
      if (!isCoachingContext) {
        return;
      }
      void reportCoachingTaskAttemptIfNeeded({
        outcome: payload.outcome,
        taskType: 'ear_training',
        achievedRank: payload.achievedRank ?? null,
        score: payload.score ?? null,
        metrics: {
          mode: stage?.mode ?? 'unknown',
          ...(payload.metrics ?? {}),
        },
      });
    },
    [isCoachingContext, stage?.mode],
  );

  const lessonRestartProps =
    lessonContext !== null
      ? { onPracticeModeRestartFromSettings: handlePracticeModeRestartFromSettings }
      : {};

  if (loading) {
    return <LoadingScreen message={mainCopy.loading} />;
  }

  if (error || !stage) {
    return (
      <div className="flex h-[100dvh] flex-col bg-slate-950 text-white">
        <GameHeader />
        <div className="grid flex-1 place-items-center p-6 text-center">
          <div className="max-w-md rounded-2xl border border-red-500/30 bg-red-950/30 p-6">
            <h1 className="mb-3 text-xl font-bold">{mainCopy.title}</h1>
            <p className="mb-4 text-sm text-red-100">{error ?? mainCopy.stageNotFound}</p>
            <button type="button" onClick={handleBack} className="btn btn-primary">
              {mainCopy.back}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!params.get('stageId') && stages.length > 1 && !stagePicked) {
    return (
      <div className="flex h-[100dvh] flex-col overflow-hidden bg-slate-950 text-white">
        <GameHeader />
        <div className="mx-auto w-full max-w-4xl flex-1 overflow-y-auto p-4">
          <h1 className="mb-4 text-2xl font-bold">{mainCopy.title}</h1>
          <div className="grid gap-3 sm:grid-cols-2">
            {stages.map(item => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  markAudioUserInteraction();
                  setStage(item);
                  setStagePicked(true);
                }}
                className="rounded-2xl border border-slate-700 bg-slate-900 p-4 text-left hover:border-blue-400"
              >
                <div className="font-bold">{item.title}</div>
                <div className="mt-1 text-sm text-slate-400">{item.description}</div>
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (stage.mode === 'chord_voicing') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingChordVoicingScreen
          stage={stage}
          enemy={enemy}
          lessonContext={lessonContext}
          initialPracticeMode={stage.chord_voicing_composite_phrase ? false : effectivePracticeMode}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  if (stage.mode === 'chord_quiz') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingChordQuizScreen
          stage={stage}
          enemy={enemy}
          lessonContext={lessonContext}
          initialPracticeMode={effectivePracticeMode}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  if (stage.mode === 'chord_osmd') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingChordOSMDScreen
          stage={stage}
          enemy={enemy}
          lessonContext={lessonContext}
          initialPracticeMode={effectivePracticeMode}
          autoStartBattle={restartFromTimingAdjustment}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          onPerformanceStart={handlePerformanceStart}
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  if (stage.mode === 'adlib_call_response') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingAdlibCallResponseScreen
          stage={stage}
          enemy={enemy}
          lessonContext={lessonContext}
          initialPracticeMode={effectivePracticeMode}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  if (stage.mode === 'chord_precision') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingPrecisionScreen
          stage={stage}
          lessonContext={lessonContext}
          initialRunMode={effectiveRunMode}
          initialPracticeMode={effectivePracticeMode}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          earMidi={earMidi}
          onPerformanceStart={handlePerformanceStart}
          onRunModeRestartFromSettings={
            lessonContext ? handleRunModeRestartFromSettings : undefined
          }
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  if (stage.mode === 'adlib') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingAdlibScreen
          stage={stage}
          enemy={enemy}
          lessonContext={lessonContext}
          initialPracticeMode={effectivePracticeMode}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  if (stage.mode === 'phrase_pair_adlib') {
    return (
      <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
        <EarTrainingPhrasePairAdlibScreen
          stage={stage}
          enemy={enemy}
          lessonContext={lessonContext}
          initialPracticeMode={effectivePracticeMode}
          onLessonStageClear={handleLessonStageClear}
          onLessonStageFail={handleLessonStageFail}
          onBack={handleBack}
          {...lessonRestartProps}
        />
      </React.Suspense>
    );
  }

  return (
    <React.Suspense key={`${stage.id}-${earSessionNonce}`} fallback={<LoadingScreen message={mainCopy.preparing} />}>
      <EarTrainingGameScreen
        stage={stage}
        enemy={enemy}
        lessonContext={lessonContext}
        initialPracticeMode={effectivePracticeMode}
        onLessonStageClear={handleLessonStageClear}
        onLessonStageFail={handleLessonStageFail}
        onBack={handleBack}
        earMidi={earMidi}
        {...lessonRestartProps}
      />
    </React.Suspense>
  );
};

export default EarTrainingMain;
