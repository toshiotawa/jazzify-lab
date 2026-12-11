/**
 * Defense mode game screen orchestrator.
 *
 * High-frequency state (runtime simulation) lives in refs and is drawn imperatively;
 * React state only changes on note events, once per second (hint fade), and on result.
 */
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import { DefenseCanvas, type DefenseCanvasHandle } from '@/components/defense/DefenseCanvas';
import { DefenseChordProgressionHud } from '@/components/defense/DefenseChordProgressionHud';
import {
  clampDefenseOctaveShift,
  DefenseOctaveStepper,
  DefensePracticeHud,
  DefenseSpeedStepper,
} from '@/components/defense/DefensePracticeHud';
import { DefensePhraseStaff } from '@/components/defense/DefensePhraseStaff';
import { DefenseTutorialStaff } from '@/components/defense/tutorial/DefenseTutorialStaff';
import type { ChordVoicingStaffGroup } from '@/components/earTraining/ChordVoicingStaff';
import { DefenseResult } from '@/components/defense/DefenseResult';
import EarTrainingSettingsModal from '@/components/earTraining/EarTrainingSettingsModal';
import DeferredEarTrainingPianoOverlay, {
  type EarTrainingPianoOverlayHandle,
} from '@/components/earTraining/DeferredEarTrainingPianoOverlay';
import {
  chargeDefenseSp,
  performDefenseSlash,
  DEFENSE_ENDLESS_WAVE_INDEX,
  spawnCallResponseInitialEnemy,
  spawnTutorialInitialEnemies,
  tickDefenseSimulation,
} from '@/game/defense/defenseEngine';
import {
  finalizeDefenseEndlessRecord,
  recordDefenseClearV2,
  recordDefenseStageClearV2,
  upsertDefenseStageClear,
} from '@/platform/supabaseDefense';
import { resolveDefenseTutorialAudioUrlForMidis } from '@/game/defense/tutorial/buildDefenseTutorialPhrase';
import { buildDefenseTutorialStaffDisplay } from '@/game/defense/tutorial/buildDefenseTutorialStaffDisplay';
import { synthesizeDefenseTutorialCdeBuffer } from '@/game/defense/tutorial/defenseTutorialAudio';
import {
  isDefenseSharedProgressionSeparateTracksStage,
  isDefenseSharedProgressionStage,
} from '@/game/defense/defenseAudioRegistrationMode';
import {
  defenseBackingDeck,
  unlockDefenseBackingAudioContext,
} from '@/game/defense/defenseBackingDeck';
import {
  defenseSeparateTracksDeck,
  unlockDefenseSeparateTracksAudioContext,
} from '@/game/defense/defenseSeparateTracksDeck';
import {
  defenseSharedProgressionDeck,
  unlockDefenseSharedProgressionAudioContext,
} from '@/game/defense/defenseSharedProgressionDeck';
import {
  resolveDefensePhrasePreloadUrls,
  type DefensePhraseBackingPlayback,
} from '@/game/defense/defensePhraseBacking';
import {
  DEFENSE_START_COUNTDOWN_FIRST_STEP_SEC,
  DEFENSE_START_COUNTDOWN_SEC,
  DEFENSE_START_COUNTDOWN_SECOND_STEP_SEC,
  defenseStartCountdownDisplaySec,
} from '@/game/defense/defenseStartCountdown';
import {
  defensePracticeSpeedRatio,
  stepDefensePracticeSpeedPercent,
} from '@/game/defense/defensePracticeSpeed';
import {
  createDefenseCallResponsePendingSwitch,
  createDefenseCallResponseSnapshot,
  getDefenseCallResponseConfig,
  resolveDefenseCallResponseState,
  scheduleDefenseCallResponsePendingSwitch,
  shouldCommitDefenseCallResponsePendingSwitch,
  type DefenseCallResponsePendingSwitch,
  type DefenseCallResponsePhase,
} from '@/game/defense/defenseCallResponse';
import {
  applyDefenseCallResponseDifficulty,
  computeDefenseCallResponseClearTarget,
  computeDefenseEndlessAccel,
  computeDefenseStarRank,
  formatDefenseStarRank,
  resolveDefenseEndlessAccelCap,
} from '@/game/defense/defenseCallResponseCombat';
import {
  computeDefenseEndlessAccelWithCap,
  type DefenseEndlessAccelCap,
} from '@/game/defense/defenseCallResponseTier';
import { DefenseEndlessContinueModal } from '@/components/defense/DefenseEndlessContinueModal';
import {
  createInitialPhraseJudgeState,
  evaluateDefensePhraseNoteOn,
  getDefensePhraseKeyboardHints,
  nextPhraseIndex,
  resetDefensePhraseProgressForNextCycle,
  type DefensePhraseJudgeState,
} from '@/game/defense/defensePhraseJudge';
import {
  advanceVoicingKey,
  buildTransposedVoicingPhrases,
  currentVoicingKey,
  isDefenseChordVoicingStage,
  stepVoicingKey,
  type DefenseVoicingKeyState,
} from '@/game/defense/defenseVoicingKeys';
import {
  commitDefenseCallResponseClear,
  createDefenseInitialVoicingKeyState,
  createDefenseRestartSnapshot,
  resolveDefenseRestartAudioPlan,
  resolveDefenseRestartPracticeMode,
  shouldResetDefenseSpeedOnRestart,
} from '@/game/defense/defenseRestartState';
import type {
  DefenseDifficulty,
  DefenseGameResult,
  DefenseRuntime,
  DefenseStage,
  DefenseTutorialOptions,
} from '@/game/defense/defenseTypes';
import type { InputMethod } from '@/types';
import { computeDefenseKeyboardMidis } from '@/game/defense/defenseStageMidis';
import {
  buildDefenseProgressionChips,
  resolveDefenseFormBarCount,
  resolveDefensePhraseProgressionChords,
  resolveDefenseProgressionActiveIndex,
  type DefenseStageProgressionChord,
} from '@/game/defense/defenseProgressionTimeline';
import type { MutableDefenseSceneHud } from '@/game/defense/defenseSceneHud';
import { DEFENSE_HUD_HEIGHT_PX, DEFENSE_PLAYER_X_RATIO } from '@/game/defense/defenseSceneLayout';
import { createDefenseRuntime } from '@/game/defense/defenseTypes';
import { CHARACTER_DISPLAY_SIZE, PIANO_OVERLAY_HEIGHT } from '@/game/earTraining/canvas/earTrainingBattleLayout';
import { useResolvedWebKeyboardRange } from '@/hooks/useResolvedWebKeyboardRange';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { useGeoStore } from '@/stores/geoStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import {
  getNotationInstrumentPreset,
  getWrittenSemitoneOffset,
  type NotationInstrumentClef,
} from '@/utils/notationInstrument';
import { transposeChordLabelPitchClass } from '@/utils/earTrainingPracticeTranspose';
import { FantasySoundManager } from '@/utils/FantasySoundManager';
import { pitchDiagnosticRecording } from '@/utils/pitchInput/pitchDiagnosticRecording';
import { normalizePitchClass } from '@/utils/phraseStreamMatching';
import { markAudioUserInteraction, playNote, stopNote } from '@/utils/MidiController';
import {
  applySequentialSurvivalVoicingHints,
  applySurvivalVoicingHintsWithOpacity,
  computeKeyboardHintOpacity,
  computeUnpressedNoteOpacity,
} from '@/utils/survivalStaffHintOpacity';

export interface DefenseQaHookHandle {
  readonly mountId: string;
  readonly forceClear: () => void;
  readonly forceGameOver: () => void;
  readonly forceEndlessPrompt: () => void;
  readonly getSnapshot: () => {
    readonly phase: string;
    readonly runGeneration: number;
    readonly practiceMode: boolean;
    readonly audioContextState: AudioContextState | 'none';
    readonly isPlaying: boolean;
    readonly isPaused: boolean;
    readonly speedRatio: number;
    readonly preparedRatio: number;
    readonly score: number;
    readonly elapsedSec: number;
  };
}

interface DefenseGameScreenProps {
  readonly stage: DefenseStage;
  readonly difficulty: DefenseDifficulty;
  readonly practiceMode: boolean;
  readonly onExit: () => void;
  readonly onRetry: () => void;
  readonly onApplyPracticeModeAndRestart: (nextPracticeMode: boolean) => void;
  /** リザルト画面の「マップに戻る」。未指定時は onExit にフォールバック */
  readonly onResultBack?: () => void;
  /** 本番モードでクリアしたときに1回だけ呼ばれる（レッスン進捗の記録用） */
  readonly onClear?: (detail?: { readonly isFirstClear?: boolean }) => void;
  /** 本番モードでゲームオーバーになったときに1回だけ呼ばれる */
  readonly onGameOver?: (detail: {
    readonly surviveSec: number;
    readonly enemiesDefeated: number;
    readonly targetEnemies: number;
    readonly playerHp: number;
  }) => void;
  readonly playMapNodeId?: string;
  readonly useCallResponseTierRecording?: boolean;
  readonly resultBackLabel?: string;
  readonly resultNextStepLabel?: string;
  readonly onResultNextStep?: () => void;
  readonly tutorialOptions?: DefenseTutorialOptions | null;
  readonly tutorialInputMethod?: InputMethod;
  readonly tutorialStaffGroups?: readonly ChordVoicingStaffGroup[];
  readonly tutorialClef?: NotationInstrumentClef;
  readonly tutorialConcertMidis?: readonly [number, number, number];
  readonly onTutorialPhraseSucceeded?: () => void;
  readonly suppressResultScreen?: boolean;
  readonly qaHookRef?: React.MutableRefObject<DefenseQaHookHandle | null>;
  readonly onQaMount?: (mountId: string) => void;
}

interface FinalStats {
  readonly result: Exclude<DefenseGameResult, 'playing'>;
  readonly surviveSec: number;
  readonly enemiesDefeated: number;
  readonly starRank?: 1 | 2 | 3;
  readonly enteredEndless?: boolean;
  readonly improvedEndlessBest?: boolean;
}

/** fade_15s は 15 秒で完了するため、それ以降は秒カウンタの再レンダーを止める */
const HINT_FADE_TRACK_LIMIT_SEC = 16;
const DEFAULT_TUTORIAL_CONCERT_MIDIS: readonly [number, number, number] = [60, 62, 64];

type DefenseGamePhase = 'loading' | 'loadError' | 'countdown' | 'playing';

export const DefenseGameScreen: React.FC<DefenseGameScreenProps> = ({
  stage,
  difficulty,
  practiceMode,
  onExit,
  onRetry,
  onApplyPracticeModeAndRestart,
  onResultBack,
  onClear,
  onGameOver,
  playMapNodeId,
  useCallResponseTierRecording = false,
  resultBackLabel,
  resultNextStepLabel,
  onResultNextStep,
  tutorialOptions = null,
  tutorialInputMethod,
  tutorialStaffGroups,
  tutorialClef = 'treble',
  tutorialConcertMidis: tutorialConcertMidisProp,
  onTutorialPhraseSucceeded,
  suppressResultScreen = false,
  qaHookRef,
  onQaMount,
}) => {
  const tutorialConcertMidis = tutorialConcertMidisProp ?? DEFAULT_TUTORIAL_CONCERT_MIDIS;
  const isTutorialSession = tutorialOptions != null;
  const isChordVoicingStage = isDefenseChordVoicingStage(stage);
  const isSharedProgressionStage = isDefenseSharedProgressionStage(stage);
  const isSeparateTracksStage = isDefenseSharedProgressionSeparateTracksStage(stage);
  const usesProgressionHud = !isChordVoicingStage && (isSharedProgressionStage || isSeparateTracksStage);
  const callResponseConfig = useMemo(() => getDefenseCallResponseConfig(stage), [stage]);
  const effectiveDifficulty = useMemo(() => {
    if (useCallResponseTierRecording) {
      return difficulty;
    }
    if (callResponseConfig == null) {
      return difficulty;
    }
    return applyDefenseCallResponseDifficulty(
      difficulty,
      callResponseConfig.cycleBars,
      callResponseConfig.responseBars,
    );
  }, [callResponseConfig, difficulty, useCallResponseTierRecording]);
  const runtimeRef = useRef<DefenseRuntime>(
    createDefenseRuntime(
      stage.playerHp,
      stage.surviveSeconds,
      tutorialOptions?.maxEnemies ?? difficulty.maxEnemies,
      practiceMode,
      stage.attackTrigger,
      tutorialOptions,
    ),
  );
  const judgeRef = useRef<DefensePhraseJudgeState>(createInitialPhraseJudgeState(0));
  const lastVoiceAcceptedAtMsRef = useRef<number | null>(null);
  const pendingSwitchAtRef = useRef<number | null>(null);
  const pendingCallResponseSwitchRef = useRef<DefenseCallResponsePendingSwitch | null>(null);
  const lastCallResponsePhaseRef = useRef<DefenseCallResponsePhase>('call');
  const lastCallResponseLoopIndexRef = useRef(0);
  const callResponseScratchRef = useRef(createDefenseCallResponseSnapshot());
  const scheduledNextPhraseIndexRef = useRef<number | null>(null);
  const backingRestartGenerationRef = useRef(0);
  const sharedProgressionRequestRevisionRef = useRef(0);
  const separateTracksRequestRevisionRef = useRef(0);
  const practiceSpeedPercentRef = useRef(100);
  const phaseRef = useRef<DefenseGamePhase>('loading');
  const pendingPlaybackRef = useRef<DefensePhraseBackingPlayback | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const elapsedIntRef = useRef(0);
  const pianoRef = useRef<EarTrainingPianoOverlayHandle | null>(null);
  const canvasRef = useRef<DefenseCanvasHandle | null>(null);
  const onClearRef = useRef(onClear);
  const onGameOverRef = useRef(onGameOver);
  const onTutorialPhraseSucceededRef = useRef(onTutorialPhraseSucceeded);
  const tutorialConcertMidisRef = useRef(tutorialConcertMidis);
  tutorialConcertMidisRef.current = tutorialConcertMidis;
  const tutorialPhraseSucceededRef = useRef(false);
  const hudRef = useRef<MutableDefenseSceneHud>({
    playerHp: stage.playerHp,
    playerMaxHp: stage.playerHp,
    remainSec: stage.surviveSeconds,
    targetEnemiesDefeated: 0,
    enemiesDefeated: 0,
    wave: practiceMode ? 0 : 1,
    practiceMode,
    endlessMode: false,
  });
  const clearCommitStartedRef = useRef(false);
  const clearCommitPromiseRef = useRef<Promise<void> | null>(null);
  const finalStatsCommittedRef = useRef(false);
  const playRecordIdRef = useRef<string | null>(null);
  const confirmedStarRankRef = useRef<1 | 2 | 3 | null>(null);
  const runGenerationRef = useRef(0);
  const audioLoadGenRef = useRef(0);
  const preparedAudioRef = useRef(false);
  const preparedRatioRef = useRef(1);
  const practiceModeRef = useRef(practiceMode);
  practiceModeRef.current = practiceMode;
  const [runId, setRunId] = useState(0);
  const [showEndlessModal, setShowEndlessModal] = useState(false);
  const [confirmedStarRank, setConfirmedStarRank] = useState<1 | 2 | 3>(1);

  const [judgeSnapshot, setJudgeSnapshot] = useState<DefensePhraseJudgeState>(
    createInitialPhraseJudgeState(0),
  );
  const [voicingKeyState, setVoicingKeyState] = useState<DefenseVoicingKeyState | null>(() => (
    createDefenseInitialVoicingKeyState(stage)
  ));
  const voicingKeyStateRef = useRef(voicingKeyState);
  voicingKeyStateRef.current = voicingKeyState;

  const activePhrases = useMemo(() => {
    if (!isChordVoicingStage || voicingKeyState == null) {
      return stage.phrases;
    }
    return buildTransposedVoicingPhrases(stage, voicingKeyState);
  }, [stage, isChordVoicingStage, voicingKeyState]);
  const endlessAccelCap = useMemo((): DefenseEndlessAccelCap | null => {
    if (!useCallResponseTierRecording || isTutorialSession) {
      return null;
    }
    return resolveDefenseEndlessAccelCap(stage, activePhrases, effectiveDifficulty);
  }, [
    useCallResponseTierRecording,
    isTutorialSession,
    stage,
    activePhrases,
    effectiveDifficulty,
  ]);
  const [practiceSpeedPercent, setPracticeSpeedPercent] = useState(100);
  const [elapsedInt, setElapsedInt] = useState(0);
  const [phase, setPhase] = useState<DefenseGamePhase>('loading');
  const [countdownSec, setCountdownSec] = useState(
    defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC),
  );
  const [finalStats, setFinalStats] = useState<FinalStats | null>(null);
  const finalStatsRef = useRef<FinalStats | null>(null);
  finalStatsRef.current = finalStats;
  const qaMountIdRef = useRef<string | null>(null);
  const [backingPhraseIndex, setBackingPhraseIndex] = useState(0);
  const [progressionActiveIndex, setProgressionActiveIndex] = useState(-1);
  const progressionActiveIndexRef = useRef(-1);
  const effectiveProgressionChordsRef = useRef<readonly DefenseStageProgressionChord[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const isSettingsOpenRef = useRef(false);
  const profile = useAuthStore((state) => state.profile);
  const userId = useAuthStore((state) => state.user?.id ?? null);
  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const geoCountry = useGeoStore((state) => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });

  const resumeBackingAfterPause = useCallback(() => {
    if (isSeparateTracksStage) {
      defenseSeparateTracksDeck.resume();
    } else if (isSharedProgressionStage) {
      defenseSharedProgressionDeck.resume();
    } else {
      defenseBackingDeck.resume();
    }
  }, [isSeparateTracksStage, isSharedProgressionStage]);

  const finishAfterClearWithoutEndless = useCallback(() => {
    const runtime = runtimeRef.current;
    runtime.awaitingEndlessChoice = false;
    runtime.result = 'clear';
    setShowEndlessModal(false);
    if (!finalStatsCommittedRef.current) {
      finalStatsCommittedRef.current = true;
      const surviveSec = Math.floor(runtime.elapsedSec);
      const enemiesDefeated = runtime.enemiesDefeated;
      const starRank = confirmedStarRankRef.current ?? undefined;
      const capturedRunGen = runGenerationRef.current;
      const commitPromise = clearCommitPromiseRef.current;
      void (async () => {
        if (commitPromise) {
          await commitPromise;
        }
        if (runGenerationRef.current !== capturedRunGen) return;
        setFinalStats({
          result: 'clear',
          surviveSec,
          enemiesDefeated,
          starRank,
          enteredEndless: false,
        });
      })();
    }
  }, []);

  const continueIntoEndless = useCallback(() => {
    const runtime = runtimeRef.current;
    runtime.awaitingEndlessChoice = false;
    runtime.endlessMode = true;
    runtime.waveIndex = DEFENSE_ENDLESS_WAVE_INDEX;
    runtime.waveSpawnCount = 0;
    runtime.endlessElapsedSec = 0;
    setShowEndlessModal(false);

    if (callResponseConfig != null && !isSharedProgressionStage && !isSeparateTracksStage) {
      if (judgeRef.current.pendingSwitch) {
        const nextIndex = nextPhraseIndex(stage.phrases, judgeRef.current.phraseIndex);
        if (stage.phrases[nextIndex]) {
          judgeRef.current = {
            ...createInitialPhraseJudgeState(nextIndex),
            lastAcceptedPitchClass: judgeRef.current.lastAcceptedPitchClass,
          };
          setJudgeSnapshot(judgeRef.current);
        }
      } else {
        const reset = resetDefensePhraseProgressForNextCycle(judgeRef.current);
        if (reset !== judgeRef.current) {
          judgeRef.current = reset;
          setJudgeSnapshot(reset);
        }
      }
      const targetPhraseIndex = judgeRef.current.phraseIndex;
      const targetPhrase = stage.phrases[targetPhraseIndex];
      pendingSwitchAtRef.current = null;
      scheduledNextPhraseIndexRef.current = null;
      pendingCallResponseSwitchRef.current = null;
      lastCallResponsePhaseRef.current = 'call';
      lastCallResponseLoopIndexRef.current = 0;
      runtime.enemyBehavior = 'dance';
      runtime.callResponseCue = 'listen';
      runtime.danceBeatPhase = 0;

      const generation = backingRestartGenerationRef.current + 1;
      backingRestartGenerationRef.current = generation;
      defenseBackingDeck.clearTransportForRestart();

      if (targetPhrase) {
        const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
        void (async () => {
          try {
            const playback = await defenseBackingDeck.preparePhraseBacking(stage, targetPhrase, ratio);
            if (backingRestartGenerationRef.current !== generation) return;
            await defenseBackingDeck.ensureContextRunning();
            defenseBackingDeck.setTransportConfig(stage.bpm * ratio, stage.beatsPerBar);
            defenseBackingDeck.start(playback);
            setBackingPhraseIndex(targetPhraseIndex);

            const nextIndex = nextPhraseIndex(stage.phrases, targetPhraseIndex);
            const preloadUrls = resolveDefensePhrasePreloadUrls(stage, [nextIndex]);
            if (preloadUrls.length > 0) {
              void defenseBackingDeck.preload(preloadUrls);
            }
          } catch {
            defenseBackingDeck.resume();
          }
        })();
        return;
      }
    }

    resumeBackingAfterPause();
  }, [
    callResponseConfig,
    isSeparateTracksStage,
    isSharedProgressionStage,
    resumeBackingAfterPause,
    stage,
  ]);

  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const effectiveInputMethod = tutorialInputMethod ?? settings.inputMethod;
  const voiceInput = effectiveInputMethod === 'voice';
  const voiceSequential = false;
  isSettingsOpenRef.current = isSettingsOpen;

  useEffect(() => {
    onClearRef.current = onClear;
  }, [onClear]);

  useEffect(() => {
    onGameOverRef.current = onGameOver;
  }, [onGameOver]);

  useEffect(() => {
    onTutorialPhraseSucceededRef.current = onTutorialPhraseSucceeded;
  }, [onTutorialPhraseSucceeded]);

  useEffect(() => {
    practiceSpeedPercentRef.current = practiceSpeedPercent;
  }, [practiceSpeedPercent]);

  const beginPlay = useCallback((): void => {
    const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
    const activePracticeMode = practiceModeRef.current;

    if (isSeparateTracksStage) {
      pendingPlaybackRef.current = null;
      void defenseSeparateTracksDeck.start(
        stage,
        judgeRef.current.phraseIndex,
        ratio,
      );
    } else if (isSharedProgressionStage) {
      pendingPlaybackRef.current = null;
      defenseSharedProgressionDeck.start(judgeRef.current.phraseIndex);
    } else {
      const firstPhrase = stage.phrases[0];
      const playback = pendingPlaybackRef.current
        ?? (firstPhrase ? defenseBackingDeck.getCachedPhraseBacking(stage, firstPhrase, ratio) : null);
      pendingPlaybackRef.current = null;
      if (playback) {
        defenseBackingDeck.resume();
        defenseBackingDeck.setTransportConfig(stage.bpm * ratio, stage.beatsPerBar);
        defenseBackingDeck.start(playback);
        setBackingPhraseIndex(0);
      } else if (firstPhrase) {
        const generation = backingRestartGenerationRef.current + 1;
        backingRestartGenerationRef.current = generation;
        const capturedRunGen = runGenerationRef.current;
        void defenseBackingDeck.preparePhraseBacking(stage, firstPhrase, ratio)
          .then((prepared) => {
            if (
              backingRestartGenerationRef.current !== generation
              || runGenerationRef.current !== capturedRunGen
              || phaseRef.current !== 'playing'
            ) {
              return;
            }
            defenseBackingDeck.resume();
            defenseBackingDeck.setTransportConfig(stage.bpm * ratio, stage.beatsPerBar);
            defenseBackingDeck.start(prepared);
            setBackingPhraseIndex(0);
          })
          .catch(() => undefined);
      }
    }

    runtimeRef.current.elapsedSec = 0;
    elapsedIntRef.current = 0;
    lastFrameRef.current = null;
    pendingCallResponseSwitchRef.current = null;
    lastCallResponsePhaseRef.current = 'call';
    lastCallResponseLoopIndexRef.current = 0;

    const killClearTarget = !activePracticeMode && !isTutorialSession
      && (useCallResponseTierRecording || callResponseConfig != null)
      ? computeDefenseCallResponseClearTarget(stage, activePhrases, effectiveDifficulty) ?? 0
      : 0;
    runtimeRef.current.targetEnemiesDefeated = killClearTarget;
    runtimeRef.current.enemiesDefeated = 0;
    runtimeRef.current.callResponseActive = callResponseConfig != null && !isTutorialSession;
    runtimeRef.current.endlessPromptEnabled = Boolean(
      useCallResponseTierRecording
      && !activePracticeMode
      && !isTutorialSession
      && killClearTarget > 0,
    );
    runtimeRef.current.awaitingEndlessChoice = false;
    runtimeRef.current.endlessMode = false;
    runtimeRef.current.endlessElapsedSec = 0;
    runtimeRef.current.endlessSpeedMult = 1;
    runtimeRef.current.endlessSpawnMult = 1;
    runtimeRef.current.endlessHpMult = 1;
    clearCommitStartedRef.current = false;
    clearCommitPromiseRef.current = null;
    finalStatsCommittedRef.current = false;
    playRecordIdRef.current = null;
    confirmedStarRankRef.current = null;
    setShowEndlessModal(false);

    if (callResponseConfig != null) {
      runtimeRef.current.enemyBehavior = 'dance';
      runtimeRef.current.callResponseCue = 'listen';
      runtimeRef.current.danceBeatPhase = 0;
      if (!isTutorialSession) {
        runtimeRef.current.spawnTimerSec = effectiveDifficulty.spawnIntervalSec * 0.8;
      }
    }

    if (isTutorialSession) {
      spawnTutorialInitialEnemies(runtimeRef.current, effectiveDifficulty);
    } else if (callResponseConfig != null) {
      spawnCallResponseInitialEnemy(runtimeRef.current, effectiveDifficulty);
    } else if (useCallResponseTierRecording && killClearTarget > 0) {
      runtimeRef.current.spawnTimerSec = 0;
    }

    phaseRef.current = 'playing';
    setPhase('playing');

    if (
      !isTutorialSession
      && !isSharedProgressionStage
      && !isSeparateTracksStage
      && (activePracticeMode || callResponseConfig != null)
    ) {
      const ratioSnapshot = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
      void (async () => {
        for (const phrase of stage.phrases) {
          try {
            await defenseBackingDeck.preparePhraseBacking(stage, phrase, ratioSnapshot);
          } catch {
            /* skip failed phrase cache */
          }
        }
      })();
    }
  }, [
    stage,
    effectiveDifficulty,
    callResponseConfig,
    isTutorialSession,
    useCallResponseTierRecording,
    isSharedProgressionStage,
    isSeparateTracksStage,
    activePhrases,
  ]);

  const trackElapsedForHints = !practiceMode && (
    stage.productionStaffHintMode === 'fade_15s'
    || stage.productionKeyboardHintMode === 'fade_15s'
  );

  const currentPhrase = activePhrases[judgeSnapshot.phraseIndex] ?? activePhrases[0] ?? null;
  const activeVoicingKey = voicingKeyState != null ? currentVoicingKey(voicingKeyState) : null;
  const phraseKeyFifths = currentPhrase?.keyFifths ?? stage.keyFifths;

  const backingPhrase = stage.phrases[backingPhraseIndex];
  const phraseLoopBarCount = useMemo(() => {
    if (!backingPhrase) {
      return Math.max(1, stage.phraseBars);
    }
    if (
      backingPhrase.loopStartMeasure !== null
      && backingPhrase.loopEndMeasure !== null
    ) {
      return Math.max(
        1,
        backingPhrase.loopEndMeasure - backingPhrase.loopStartMeasure + 1,
      );
    }
    return Math.max(1, backingPhrase.chords.length, stage.phraseBars);
  }, [backingPhrase, stage.phraseBars]);

  const formBarCount = useMemo(
    () => resolveDefenseFormBarCount(
      usesProgressionHud ? stage.progressionBars : null,
      phraseLoopBarCount,
    ),
    [usesProgressionHud, stage.progressionBars, phraseLoopBarCount],
  );

  const effectiveProgressionChords = useMemo(
    () => resolveDefensePhraseProgressionChords({
      stageProgressionChords: stage.progressionChords,
      usesFullStageProgressionHud: usesProgressionHud,
      phraseLoopStartMeasure: backingPhrase?.loopStartMeasure ?? null,
      phraseLoopEndMeasure: backingPhrase?.loopEndMeasure ?? null,
      phraseLoopBarCount,
    }),
    [
      stage.progressionChords,
      usesProgressionHud,
      backingPhrase?.loopStartMeasure,
      backingPhrase?.loopEndMeasure,
      phraseLoopBarCount,
    ],
  );

  const writtenOffset = useMemo(
    () => getWrittenSemitoneOffset(
      getNotationInstrumentPreset(settings.notationInstrumentId),
      settings.notationOctaveShift,
    ),
    [settings.notationInstrumentId, settings.notationOctaveShift],
  );

  const transposeProgressionLabel = useCallback(
    (label: string) => transposeChordLabelPitchClass(label, writtenOffset),
    [writtenOffset],
  );

  const progressionChips = useMemo(
    () => buildDefenseProgressionChips(
      effectiveProgressionChords,
      phase === 'playing' ? progressionActiveIndex : -1,
      transposeProgressionLabel,
    ),
    [effectiveProgressionChords, phase, progressionActiveIndex, transposeProgressionLabel],
  );

  useEffect(() => {
    effectiveProgressionChordsRef.current = effectiveProgressionChords;
  }, [effectiveProgressionChords]);

  const keyboardHints = useMemo(
    () => getDefensePhraseKeyboardHints(activePhrases, judgeSnapshot, voiceSequential),
    [activePhrases, judgeSnapshot, voiceSequential],
  );

  const voicePhrasePitchClassMask = useMemo(() => {
    if (!voiceInput || isTutorialSession || stage.playStyle !== 'phrase' || phase !== 'playing') {
      return 0;
    }
    let mask = 0;
    for (const midi of keyboardHints.pendingMidis) {
      const pitchClass = ((midi % 12) + 12) % 12;
      mask |= 1 << pitchClass;
    }
    return mask;
  }, [
    voiceInput,
    isTutorialSession,
    stage.playStyle,
    phase,
    keyboardHints.pendingMidis,
  ]);

  const tutorialConcertPitchClasses = useMemo(
    () => tutorialConcertMidis.map((midi) => ((midi % 12) + 12) % 12),
    [tutorialConcertMidis],
  );

  const tutorialStaffDisplay = useMemo(() => {
    if (!tutorialStaffGroups) return null;
    return buildDefenseTutorialStaffDisplay(
      tutorialStaffGroups,
      judgeSnapshot,
      tutorialConcertPitchClasses,
    );
  }, [tutorialStaffGroups, judgeSnapshot, tutorialConcertPitchClasses]);

  const stageMidiMidis = useMemo(
    () => computeDefenseKeyboardMidis(stage, activePhrases),
    [stage, activePhrases],
  );

  const keyboardRange = useResolvedWebKeyboardRange(stageMidiMidis);

  const staffHintOpacity = useMemo(() => {
    if (practiceMode) return 1;
    return computeUnpressedNoteOpacity(elapsedInt, {
      hintMode: false,
      hintBuffActive: false,
      productionHintMode: stage.productionStaffHintMode,
      isStageMode: true,
      isPlaying: finalStats === null,
      isGameOver: finalStats !== null,
    });
  }, [practiceMode, elapsedInt, stage.productionStaffHintMode, finalStats]);

  const keyboardHintOpacity = useMemo(() => {
    if (practiceMode) return 1;
    return computeKeyboardHintOpacity(elapsedInt, {
      hintMode: false,
      hintBuffActive: false,
      productionHintMode: stage.productionKeyboardHintMode,
      isStageMode: true,
      isPlaying: finalStats === null,
      isGameOver: finalStats !== null,
    });
  }, [practiceMode, elapsedInt, stage.productionKeyboardHintMode, finalStats]);

  const showTargetHints = practiceMode || staffHintOpacity > 0;

  useEffect(() => {
    hudRef.current.practiceMode = practiceMode;
  }, [practiceMode]);

  const applyImmediatePhraseSwitch = useCallback((phraseIndex: number): void => {
    const nextPhrase = stage.phrases[phraseIndex];
    if (!nextPhrase) return;

    const lastAcceptedPitchClass = judgeRef.current.lastAcceptedPitchClass;
    judgeRef.current = {
      ...createInitialPhraseJudgeState(phraseIndex),
      lastAcceptedPitchClass,
    };
    setJudgeSnapshot(judgeRef.current);
  }, [stage.phrases]);

  const restartBackingForPhrase = useCallback(async (
    phraseIndex: number,
    speedPercent: number,
    intent: 'speed' | 'phrase' = 'phrase',
  ): Promise<void> => {
    const phrase = stage.phrases[phraseIndex];
    if (!phrase) return;

    const generation = backingRestartGenerationRef.current + 1;
    backingRestartGenerationRef.current = generation;
    const previousPendingSwitchAt = pendingSwitchAtRef.current;
    const previousPhraseIndex = scheduledNextPhraseIndexRef.current;
    pendingSwitchAtRef.current = null;
    scheduledNextPhraseIndexRef.current = null;
    pendingCallResponseSwitchRef.current = null;
    lastCallResponsePhaseRef.current = 'call';
    lastCallResponseLoopIndexRef.current = 0;
    if (!isSharedProgressionStage && !isSeparateTracksStage && previousPendingSwitchAt !== null) {
      if (defenseBackingDeck.getOutputTime() >= previousPendingSwitchAt) {
        defenseBackingDeck.commitSwitch();
        if (previousPhraseIndex !== null) setBackingPhraseIndex(previousPhraseIndex);
      } else {
        defenseBackingDeck.cancelPendingSwitch();
      }
    }

    const ratio = defensePracticeSpeedRatio(speedPercent);
    if (isSeparateTracksStage) {
      try {
        if (intent === 'speed') {
          await defenseSeparateTracksDeck.requestTempo(speedPercent);
        } else {
          if (backingRestartGenerationRef.current !== generation) return;
          separateTracksRequestRevisionRef.current += 1;
          defenseSeparateTracksDeck.requestPhrase(
            phraseIndex,
            separateTracksRequestRevisionRef.current,
          );
        }
      } catch {
        /* tempo/phrase request failed */
      }
      return;
    }
    if (isSharedProgressionStage) {
      try {
        if (intent === 'speed') {
          await defenseSharedProgressionDeck.prepare(stage, ratio);
          preparedRatioRef.current = ratio;
          if (backingRestartGenerationRef.current !== generation) return;
          backingRestartGenerationRef.current += 1;
          defenseSharedProgressionDeck.restartFromProgressionStart(phraseIndex, ratio);
        } else {
          await defenseSharedProgressionDeck.prepare(stage, ratio);
          preparedRatioRef.current = ratio;
          if (backingRestartGenerationRef.current !== generation) return;
          sharedProgressionRequestRevisionRef.current += 1;
          defenseSharedProgressionDeck.requestPhrase(
            phraseIndex,
            sharedProgressionRequestRevisionRef.current,
          );
        }
      } catch {
        /* prepare/start failed */
      }
      return;
    }

    try {
      if (intent === 'speed') {
        const livePhrase = stage.phrases[judgeRef.current.phraseIndex] ?? phrase;
        const playback = await defenseBackingDeck.preparePhraseBacking(stage, livePhrase, ratio);
        if (backingRestartGenerationRef.current !== generation) return;
        backingRestartGenerationRef.current += 1;
        defenseBackingDeck.setTransportConfig(stage.bpm * ratio, stage.beatsPerBar);
        defenseBackingDeck.start(playback);
        setBackingPhraseIndex(judgeRef.current.phraseIndex);
      } else {
        scheduledNextPhraseIndexRef.current = phraseIndex;
        const playback = await defenseBackingDeck.preparePhraseBacking(stage, phrase, ratio);
        if (backingRestartGenerationRef.current !== generation) return;
        if (scheduledNextPhraseIndexRef.current !== phraseIndex) return;
        pendingSwitchAtRef.current = defenseBackingDeck.scheduleSwitch(
          playback,
          callResponseConfig != null
            ? {
              forceNextBar: true,
              callResponse: {
                cycleBars: callResponseConfig.cycleBars,
                callBars: callResponseConfig.callBars,
              },
            }
            : undefined,
        );
      }
    } catch {
      /* prepare/start failed; leave current backing as-is */
    }
  }, [stage, callResponseConfig, isSharedProgressionStage, isSeparateTracksStage]);

  const applyVoicingKeyStep = useCallback((delta: -1 | 1): void => {
    const keyState = voicingKeyStateRef.current;
    if (!isChordVoicingStage || keyState == null) return;
    const nextKeyState = stepVoicingKey(keyState, delta);
    voicingKeyStateRef.current = nextKeyState;
    setVoicingKeyState(nextKeyState);
    applyImmediatePhraseSwitch(0);
  }, [isChordVoicingStage, applyImmediatePhraseSwitch]);

  const handlePrevPhrase = useCallback((): void => {
    if (!practiceMode) return;
    if (isChordVoicingStage) {
      applyVoicingKeyStep(-1);
      return;
    }
    if (stage.phrases.length <= 1) return;
    const currentIndex = judgeRef.current.phraseIndex;
    const prevIndex = (currentIndex - 1 + stage.phrases.length) % stage.phrases.length;
    applyImmediatePhraseSwitch(prevIndex);
    void restartBackingForPhrase(prevIndex, practiceSpeedPercentRef.current);
  }, [
    practiceMode,
    isChordVoicingStage,
    applyVoicingKeyStep,
    stage.phrases.length,
    applyImmediatePhraseSwitch,
    restartBackingForPhrase,
  ]);

  const handleNextPhrase = useCallback((): void => {
    if (!practiceMode) return;
    if (isChordVoicingStage) {
      applyVoicingKeyStep(1);
      return;
    }
    if (stage.phrases.length <= 1) return;
    const nextIndex = nextPhraseIndex(stage.phrases, judgeRef.current.phraseIndex);
    applyImmediatePhraseSwitch(nextIndex);
    void restartBackingForPhrase(nextIndex, practiceSpeedPercentRef.current);
  }, [
    practiceMode,
    isChordVoicingStage,
    applyVoicingKeyStep,
    stage.phrases,
    applyImmediatePhraseSwitch,
    restartBackingForPhrase,
  ]);

  const handleSpeedDown = useCallback((): void => {
    const nextSpeed = stepDefensePracticeSpeedPercent(practiceSpeedPercentRef.current, -1);
    if (nextSpeed === practiceSpeedPercentRef.current) return;
    setPracticeSpeedPercent(nextSpeed);
    void restartBackingForPhrase(judgeRef.current.phraseIndex, nextSpeed, 'speed');
  }, [restartBackingForPhrase]);

  const handleSpeedUp = useCallback((): void => {
    const nextSpeed = stepDefensePracticeSpeedPercent(practiceSpeedPercentRef.current, 1);
    if (nextSpeed === practiceSpeedPercentRef.current) return;
    setPracticeSpeedPercent(nextSpeed);
    void restartBackingForPhrase(judgeRef.current.phraseIndex, nextSpeed, 'speed');
  }, [restartBackingForPhrase]);

  const handleOctaveDown = useCallback((): void => {
    const nextShift = clampDefenseOctaveShift(settings.notationOctaveShift - 1);
    if (nextShift === settings.notationOctaveShift) return;
    updateSettings({ notationOctaveShift: nextShift });
  }, [settings.notationOctaveShift, updateSettings]);

  const handleOctaveUp = useCallback((): void => {
    const nextShift = clampDefenseOctaveShift(settings.notationOctaveShift + 1);
    if (nextShift === settings.notationOctaveShift) return;
    updateSettings({ notationOctaveShift: nextShift });
  }, [settings.notationOctaveShift, updateSettings]);

  const commitScheduledAudioSwitch = useCallback((
    phraseIndex: number,
    switchJudgeState = false,
  ): void => {
    defenseBackingDeck.commitSwitch();
    setBackingPhraseIndex(phraseIndex);
    pendingSwitchAtRef.current = null;
    scheduledNextPhraseIndexRef.current = null;
    pendingCallResponseSwitchRef.current = null;
    lastCallResponseLoopIndexRef.current = 0;
    lastCallResponsePhaseRef.current = 'call';

    if (switchJudgeState) {
      applyImmediatePhraseSwitch(phraseIndex);
    }

    const nextIndex = nextPhraseIndex(stage.phrases, phraseIndex);
    const preloadUrls = resolveDefensePhrasePreloadUrls(stage, [nextIndex]);
    if (preloadUrls.length > 0) {
      void defenseBackingDeck.preload(preloadUrls);
    }
    const nextPhrase = stage.phrases[nextIndex];
    if (nextPhrase) {
      const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
      void defenseBackingDeck.preparePhraseBacking(stage, nextPhrase, ratio).catch(() => undefined);
    }
  }, [stage, applyImmediatePhraseSwitch]);

  const handleNoteOn = useCallback((
    midiNote: number,
    sequential = false,
    domTimeStampMs?: number,
  ) => {
    if (isSettingsOpenRef.current) return;
    if (phaseRef.current !== 'playing') return;
    const runtime = runtimeRef.current;
    if (runtime.result !== 'playing' || runtime.awaitingEndlessChoice) return;

    const isCallResponseBacking = callResponseConfig != null
      && !isSharedProgressionStage
      && !isSeparateTracksStage;

    if (isCallResponseBacking) {
      const pendingCr = pendingCallResponseSwitchRef.current;
      if (pendingCr !== null && shouldCommitDefenseCallResponsePendingSwitch(pendingCr, defenseBackingDeck.getOutputTime())) {
        commitScheduledAudioSwitch(pendingCr.targetPhraseIndex, true);
      } else if (pendingCr === null) {
        const pendingAt = pendingSwitchAtRef.current;
        if (pendingAt !== null && defenseBackingDeck.getOutputTime() >= pendingAt) {
          const nextIdx = scheduledNextPhraseIndexRef.current;
          if (nextIdx !== null) {
            commitScheduledAudioSwitch(nextIdx, false);
          }
        }
      }
      const elapsedFromStart = defenseBackingDeck.getElapsedFromTransportStart() ?? 0;
      const barSec = defenseBackingDeck.getBarSec();
      const snapshot = resolveDefenseCallResponseState({
        config: callResponseConfig,
        elapsedFromPhraseStartSec: elapsedFromStart,
        barSec,
        beatsPerBar: stage.beatsPerBar,
        transitionWaitUntilElapsedSec: null,
        forceTransitionWait: pendingCallResponseSwitchRef.current !== null,
      }, callResponseScratchRef.current);
      if (!snapshot.judgeActive) return;
    }

    const pitchClass = normalizePitchClass(midiNote % 12);

    const autoAdvance = isTutorialSession
      ? Boolean(tutorialOptions?.autoAdvancePhrase)
      : !practiceMode;
    const preserveClearedStateOnPendingSwitch = isCallResponseBacking
      && !practiceMode
      && !isTutorialSession;

    const evaluation = evaluateDefensePhraseNoteOn(
      activePhrases,
      stage.requiredCompletionCount,
      judgeRef.current,
      pitchClass,
      sequential,
      stage.attackTrigger,
      autoAdvance,
      stage.playStyle,
      stage.playRootOnChordChange,
      preserveClearedStateOnPendingSwitch,
    );

    if (pitchDiagnosticRecording.enabled && effectiveInputMethod === 'voice') {
      pitchDiagnosticRecording.record('defenseJudge', {
        stageId: stage.id,
        midiNote,
        accepted: evaluation.nextState !== judgeRef.current,
        phraseCompleted: evaluation.phraseCompleted,
        attack: evaluation.attack,
      });
    }
    if (evaluation.nextState === judgeRef.current) return;

    judgeRef.current = evaluation.nextState;
    setJudgeSnapshot(evaluation.nextState);
    if (voiceSequential && effectiveInputMethod === 'voice') {
      lastVoiceAcceptedAtMsRef.current = domTimeStampMs ?? performance.now();
    }

    if (evaluation.phraseCompleted && isTutorialSession && !tutorialPhraseSucceededRef.current) {
      tutorialPhraseSucceededRef.current = true;
      onTutorialPhraseSucceededRef.current?.();
    }

    if (evaluation.attack) {
      const speedRatio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
      const effectiveBpm = stage.bpm > 0 ? stage.bpm * speedRatio : 60;
      const guardPoseSec = 60 / effectiveBpm;
      performDefenseSlash(runtime, guardPoseSec, effectiveDifficulty);
    }

    if (evaluation.playRootMidi != null) {
      FantasySoundManager.playBassMidiNote(evaluation.playRootMidi);
    }

    if (evaluation.measureCompleted && stage.attackTrigger === 'note' && !isChordVoicingStage) {
      chargeDefenseSp(runtime);
    }

    if (runtime.awaitingEndlessChoice) {
      if (!isTutorialSession && !practiceMode && evaluation.pendingSwitch) {
        if (isChordVoicingStage && voicingKeyStateRef.current != null) {
          const nextKeyState = advanceVoicingKey(voicingKeyStateRef.current);
          voicingKeyStateRef.current = nextKeyState;
          setVoicingKeyState(nextKeyState);
          judgeRef.current = createInitialPhraseJudgeState(0);
          setJudgeSnapshot(judgeRef.current);
        } else {
          const nextIndex = nextPhraseIndex(stage.phrases, judgeRef.current.phraseIndex);
          if (stage.phrases[nextIndex]) {
            applyImmediatePhraseSwitch(nextIndex);
          }
        }
      }
      if (callResponseConfig != null && !isSharedProgressionStage && !isSeparateTracksStage) {
        backingRestartGenerationRef.current += 1;
        defenseBackingDeck.cancelPendingSwitch();
        pendingSwitchAtRef.current = null;
        scheduledNextPhraseIndexRef.current = null;
        pendingCallResponseSwitchRef.current = null;
      }
      return;
    }

    if (!isTutorialSession && !practiceMode && evaluation.pendingSwitch) {
      if (isChordVoicingStage && voicingKeyStateRef.current != null) {
        const nextKeyState = advanceVoicingKey(voicingKeyStateRef.current);
        voicingKeyStateRef.current = nextKeyState;
        setVoicingKeyState(nextKeyState);
        judgeRef.current = createInitialPhraseJudgeState(0);
        setJudgeSnapshot(judgeRef.current);
        return;
      }
      const nextIndex = nextPhraseIndex(stage.phrases, judgeRef.current.phraseIndex);
      const nextPhrase = stage.phrases[nextIndex];
      if (!nextPhrase) return;

      if (isSeparateTracksStage) {
        applyImmediatePhraseSwitch(nextIndex);
        separateTracksRequestRevisionRef.current += 1;
        defenseSeparateTracksDeck.requestPhrase(
          nextIndex,
          separateTracksRequestRevisionRef.current,
        );
      } else if (isSharedProgressionStage) {
        applyImmediatePhraseSwitch(nextIndex);
        sharedProgressionRequestRevisionRef.current += 1;
        defenseSharedProgressionDeck.requestPhrase(
          nextIndex,
          sharedProgressionRequestRevisionRef.current,
        );
      } else if (callResponseConfig != null) {
        if (pendingCallResponseSwitchRef.current !== null || scheduledNextPhraseIndexRef.current !== null) {
          return;
        }
        scheduledNextPhraseIndexRef.current = nextIndex;
        runtime.enemyBehavior = 'pause';
        runtime.callResponseCue = null;
        const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
        const cachedPlayback = defenseBackingDeck.getCachedPhraseBacking(stage, nextPhrase, ratio);
        if (cachedPlayback !== null) {
          const switchAt = defenseBackingDeck.scheduleSwitch(cachedPlayback, {
            forceNextBar: true,
            callResponse: {
              cycleBars: callResponseConfig.cycleBars,
              callBars: callResponseConfig.callBars,
            },
          });
          pendingSwitchAtRef.current = switchAt;
          pendingCallResponseSwitchRef.current = createDefenseCallResponsePendingSwitch(
            nextIndex,
            switchAt,
          );
          return;
        }
        pendingCallResponseSwitchRef.current = createDefenseCallResponsePendingSwitch(
          nextIndex,
          null,
        );
        const generation = backingRestartGenerationRef.current;
        void (async () => {
          try {
            const playback = await defenseBackingDeck.preparePhraseBacking(stage, nextPhrase, ratio);
            if (backingRestartGenerationRef.current !== generation) return;
            if (scheduledNextPhraseIndexRef.current !== nextIndex) return;
            const switchAt = defenseBackingDeck.scheduleSwitch(playback, {
              forceNextBar: true,
              callResponse: {
                cycleBars: callResponseConfig.cycleBars,
                callBars: callResponseConfig.callBars,
              },
            });
            pendingSwitchAtRef.current = switchAt;
            pendingCallResponseSwitchRef.current = scheduleDefenseCallResponsePendingSwitch(
              pendingCallResponseSwitchRef.current,
              nextIndex,
              switchAt,
            );
          } catch {
            if (scheduledNextPhraseIndexRef.current === nextIndex) {
              scheduledNextPhraseIndexRef.current = null;
              pendingSwitchAtRef.current = null;
              pendingCallResponseSwitchRef.current = null;
              applyImmediatePhraseSwitch(judgeRef.current.phraseIndex);
            }
          }
        })();
      } else if (scheduledNextPhraseIndexRef.current === null) {
        scheduledNextPhraseIndexRef.current = nextIndex;
        applyImmediatePhraseSwitch(nextIndex);
        const generation = backingRestartGenerationRef.current;
        void (async () => {
          try {
            const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
            const playback = await defenseBackingDeck.preparePhraseBacking(stage, nextPhrase, ratio);
            if (backingRestartGenerationRef.current !== generation) return;
            if (scheduledNextPhraseIndexRef.current !== nextIndex) return;
            pendingSwitchAtRef.current = defenseBackingDeck.scheduleSwitch(playback);
          } catch {
            if (scheduledNextPhraseIndexRef.current === nextIndex) {
              scheduledNextPhraseIndexRef.current = null;
            }
          }
        })();
      }
    }
  }, [
    activePhrases,
    callResponseConfig,
    commitScheduledAudioSwitch,
    effectiveDifficulty,
    stage,
    stage.requiredCompletionCount,
    stage.attackTrigger,
    stage.playStyle,
    stage.playRootOnChordChange,
    stage.bpm,
    practiceMode,
    isTutorialSession,
    isChordVoicingStage,
    tutorialOptions?.autoAdvancePhrase,
    applyImmediatePhraseSwitch,
    isSharedProgressionStage,
    isSeparateTracksStage,
    voiceSequential,
    effectiveInputMethod,
  ]);

  const handlePianoKeyDown = useCallback((midiNote: number) => {
    if (isTutorialSession && effectiveInputMethod !== 'touch') return;
    markAudioUserInteraction();
    const velocity = Math.round((settings.midiVolume ?? 0.8) * 100);
    void playNote(midiNote, velocity);
    handleNoteOn(midiNote, false);
  }, [handleNoteOn, isTutorialSession, effectiveInputMethod, settings.midiVolume]);

  const handlePianoKeyUp = useCallback((midiNote: number) => {
    void stopNote(midiNote);
  }, []);

  const handleMidiDeviceChange = useCallback((deviceId: string | null) => {
    updateSettings({ selectedMidiDevice: deviceId });
  }, [updateSettings]);

  useStandaloneNoteInput({
    enabled: !isTutorialSession
      || effectiveInputMethod === 'midi'
      || effectiveInputMethod === 'voice',
    inputMethod: effectiveInputMethod,
    expectedPitchClassMask: voicePhrasePitchClassMask,
    masterVolume: isTutorialSession ? 1 : settings.masterVolume,
    onNoteOn: (note, domTimeStampMs) => {
      if (pitchDiagnosticRecording.enabled && effectiveInputMethod === 'voice') {
        pitchDiagnosticRecording.record('defenseInput', {
          stageId: stage.id,
          note,
          phase: phaseRef.current,
          settingsOpen: isSettingsOpenRef.current,
          result: runtimeRef.current.result,
          domTimeStampMs,
        });
      }
      if (isTutorialSession && effectiveInputMethod === 'touch') return;
      handleNoteOn(note, voiceSequential, domTimeStampMs);
    },
    onKeyHighlight: (note, active) => {
      pianoRef.current?.highlightKey(note, active);
    },
    playMidiSound: effectiveInputMethod !== 'touch',
  });

  useEffect(() => {
    const volume = isTutorialSession
      ? settings.bgmVolume
      : settings.musicVolume * settings.masterVolume;
    defenseBackingDeck.setVoiceInputDucking(voiceInput);
    defenseBackingDeck.setUserVolume(volume);
    if (isSharedProgressionStage) {
      defenseSharedProgressionDeck.setVoiceInputDucking(voiceInput);
      defenseSharedProgressionDeck.setUserVolume(volume);
    }
    if (isSeparateTracksStage) {
      defenseSeparateTracksDeck.setVoiceInputDucking(voiceInput);
      defenseSeparateTracksDeck.setUserVolume(volume);
    }
    return () => {
      defenseBackingDeck.setVoiceInputDucking(false);
      if (isSharedProgressionStage) {
        defenseSharedProgressionDeck.setVoiceInputDucking(false);
      }
      if (isSeparateTracksStage) {
        defenseSeparateTracksDeck.setVoiceInputDucking(false);
      }
    };
  }, [voiceInput, isTutorialSession, settings.bgmVolume, settings.musicVolume, settings.masterVolume, isSharedProgressionStage, isSeparateTracksStage]);

  const pauseBackingForResult = useCallback((): void => {
    if (isTutorialSession) {
      return;
    }
    if (isSeparateTracksStage) {
      defenseSeparateTracksDeck.pause();
      return;
    }
    if (isSharedProgressionStage) {
      defenseSharedProgressionDeck.pause();
      return;
    }
    backingRestartGenerationRef.current += 1;
    defenseBackingDeck.cancelPendingSwitch();
    defenseBackingDeck.clearTransportForRestart();
  }, [isTutorialSession, isSeparateTracksStage, isSharedProgressionStage]);

  const prepareAndStartCountdown = useCallback((): void => {
    const loadGen = audioLoadGenRef.current + 1;
    audioLoadGenRef.current = loadGen;
    const isStale = (): boolean => audioLoadGenRef.current !== loadGen;

    preparedAudioRef.current = false;
    phaseRef.current = 'loading';
    progressionActiveIndexRef.current = -1;
    setProgressionActiveIndex(-1);
    setBackingPhraseIndex(0);
    setPhase('loading');
    setCountdownSec(defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC));
    pendingPlaybackRef.current = null;

    const initialRatio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
    defenseBackingDeck.setTransportConfig(stage.bpm * initialRatio, stage.beatsPerBar);

    void (async () => {
      unlockDefenseBackingAudioContext();
      if (isSharedProgressionStage) {
        unlockDefenseSharedProgressionAudioContext();
      }
      if (isSeparateTracksStage) {
        unlockDefenseSeparateTracksAudioContext();
      }
      const firstPhrase = stage.phrases[0];
      if (!firstPhrase) return;

      if (isTutorialSession) {
        const midis = tutorialConcertMidisRef.current;
        const pregeneratedUrl = resolveDefenseTutorialAudioUrlForMidis(midis);
        if (pregeneratedUrl !== null && firstPhrase.audioUrl === pregeneratedUrl) {
          defenseBackingDeck.unregisterBufferFactory(firstPhrase.audioUrl);
        } else {
          defenseBackingDeck.registerBufferFactory(
            firstPhrase.audioUrl,
            (ctx) => synthesizeDefenseTutorialCdeBuffer(ctx, midis),
          );
        }
      }

      if (isSeparateTracksStage) {
        try {
          await defenseSeparateTracksDeck.prepare(stage, initialRatio);
        } catch {
          if (isStale()) return;
          phaseRef.current = 'loadError';
          setPhase('loadError');
          return;
        }
        if (isStale()) return;
        preparedAudioRef.current = true;
        preparedRatioRef.current = initialRatio;
        pendingPlaybackRef.current = null;
        phaseRef.current = 'countdown';
        setPhase('countdown');
        setCountdownSec(defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC));
        setRunId((id) => id + 1);
        return;
      }

      if (isSharedProgressionStage) {
        try {
          await defenseSharedProgressionDeck.prepare(stage, initialRatio);
        } catch {
          if (isStale()) return;
          phaseRef.current = 'loadError';
          setPhase('loadError');
          return;
        }
        if (isStale()) return;
        preparedAudioRef.current = true;
        preparedRatioRef.current = initialRatio;
        pendingPlaybackRef.current = null;
        phaseRef.current = 'countdown';
        setPhase('countdown');
        setCountdownSec(defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC));
        setRunId((id) => id + 1);
        return;
      }

      const preloadIndices = practiceModeRef.current || useCallResponseTierRecording
        ? stage.phrases.map((_, index) => index)
        : [0, 1].filter((index) => index < stage.phrases.length);
      const preloadUrls = resolveDefensePhrasePreloadUrls(stage, preloadIndices);
      await defenseBackingDeck.preload(preloadUrls);
      let playback: DefensePhraseBackingPlayback;
      try {
        playback = await defenseBackingDeck.preparePhraseBacking(
          stage,
          firstPhrase,
          initialRatio,
        );
      } catch {
        if (isTutorialSession) {
          const midis = tutorialConcertMidisRef.current;
          defenseBackingDeck.registerBufferFactory(
            firstPhrase.audioUrl,
            (ctx) => synthesizeDefenseTutorialCdeBuffer(ctx, midis),
          );
          try {
            playback = await defenseBackingDeck.preparePhraseBacking(
              stage,
              firstPhrase,
              initialRatio,
            );
          } catch {
            if (isStale()) return;
            phaseRef.current = 'loadError';
            setPhase('loadError');
            return;
          }
        } else {
          if (isStale()) return;
          phaseRef.current = 'loadError';
          setPhase('loadError');
          return;
        }
      }
      if (isStale()) return;
      preparedAudioRef.current = true;
      preparedRatioRef.current = initialRatio;
      pendingPlaybackRef.current = playback;
      phaseRef.current = 'countdown';
      setPhase('countdown');
      setCountdownSec(defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC));
      setRunId((id) => id + 1);
    })();
  }, [
    stage,
    isTutorialSession,
    isSharedProgressionStage,
    isSeparateTracksStage,
    useCallResponseTierRecording,
  ]);

  useEffect(() => {
    prepareAndStartCountdown();
    return () => {
      audioLoadGenRef.current += 1;
      runGenerationRef.current += 1;
      preparedAudioRef.current = false;
      pendingPlaybackRef.current = null;
      defenseBackingDeck.stop();
      if (isSharedProgressionStage) {
        defenseSharedProgressionDeck.stop();
      }
      if (isSeparateTracksStage) {
        defenseSeparateTracksDeck.stop();
      }
    };
  }, [prepareAndStartCountdown, isSharedProgressionStage, isSeparateTracksStage, tutorialConcertMidis]);

  const restartInPlace = useCallback((requestedPracticeMode?: boolean): void => {
    if (isTutorialSession) {
      if (requestedPracticeMode !== undefined) {
        onApplyPracticeModeAndRestart(requestedPracticeMode);
      } else {
        onRetry();
      }
      return;
    }
    const nextMode = resolveDefenseRestartPracticeMode(requestedPracticeMode, practiceModeRef.current);
    const speedWasReset = shouldResetDefenseSpeedOnRestart(nextMode, practiceSpeedPercentRef.current);
    runGenerationRef.current += 1;
    backingRestartGenerationRef.current += 1;
    audioLoadGenRef.current += 1;
    sharedProgressionRequestRevisionRef.current = 0;
    separateTracksRequestRevisionRef.current = 0;
    practiceModeRef.current = nextMode;
    if (speedWasReset) {
      practiceSpeedPercentRef.current = 100;
      setPracticeSpeedPercent(100);
    }
    pauseBackingForResult();

    const snapshot = createDefenseRestartSnapshot({
      stage,
      effectiveDifficulty,
      practiceMode: nextMode,
      tutorialOptions,
    });
    runtimeRef.current = snapshot.runtime;
    hudRef.current = snapshot.hud;
    judgeRef.current = snapshot.judge;
    voicingKeyStateRef.current = snapshot.voicingKeyState;
    clearCommitStartedRef.current = snapshot.recordFlags.clearCommitStarted;
    clearCommitPromiseRef.current = null;
    finalStatsCommittedRef.current = snapshot.recordFlags.finalStatsCommitted;
    playRecordIdRef.current = snapshot.recordFlags.playRecordId;
    confirmedStarRankRef.current = snapshot.recordFlags.confirmedStarRank;
    elapsedIntRef.current = snapshot.recordFlags.elapsedInt;
    progressionActiveIndexRef.current = snapshot.recordFlags.progressionActiveIndex;
    pendingSwitchAtRef.current = snapshot.recordFlags.pendingSwitchAt;
    scheduledNextPhraseIndexRef.current = snapshot.recordFlags.scheduledNextPhraseIndex;
    pendingCallResponseSwitchRef.current = snapshot.recordFlags.pendingCallResponseSwitch;
    lastCallResponsePhaseRef.current = snapshot.recordFlags.lastCallResponsePhase;
    lastCallResponseLoopIndexRef.current = snapshot.recordFlags.lastCallResponseLoopIndex;
    lastVoiceAcceptedAtMsRef.current = snapshot.recordFlags.lastVoiceAcceptedAtMs;

    setVoicingKeyState(snapshot.voicingKeyState);
    setJudgeSnapshot(snapshot.judge);
    setFinalStats(null);
    setShowEndlessModal(false);
    setElapsedInt(0);
    setProgressionActiveIndex(-1);
    setBackingPhraseIndex(0);
    setIsSettingsOpen(false);

    const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
    const audioPlan = resolveDefenseRestartAudioPlan({
      preparedAudio: preparedAudioRef.current,
      isSharedProgressionStage,
      isSeparateTracksStage,
      preparedRatio: preparedRatioRef.current,
      nextRatio: ratio,
    });
    if (audioPlan.deckKind === 'separateTracks') {
      unlockDefenseSeparateTracksAudioContext();
    } else if (audioPlan.deckKind === 'sharedProgression') {
      unlockDefenseSharedProgressionAudioContext();
    } else {
      unlockDefenseBackingAudioContext();
      if (audioPlan.shouldResumeBackingDeck) {
        defenseBackingDeck.resume();
      }
    }
    if (audioPlan.shouldReprepare) {
      prepareAndStartCountdown();
    } else {
      const firstPhrase = stage.phrases[0];
      pendingPlaybackRef.current = !isSharedProgressionStage && !isSeparateTracksStage && firstPhrase
        ? defenseBackingDeck.getCachedPhraseBacking(stage, firstPhrase, ratio)
        : null;
      phaseRef.current = 'countdown';
      setPhase('countdown');
      setCountdownSec(defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC));
      setRunId((id) => id + 1);
    }

    if (requestedPracticeMode !== undefined) {
      onApplyPracticeModeAndRestart(nextMode);
    } else {
      onRetry();
    }
  }, [
    isTutorialSession,
    onApplyPracticeModeAndRestart,
    onRetry,
    pauseBackingForResult,
    stage,
    effectiveDifficulty,
    tutorialOptions,
    isSharedProgressionStage,
    isSeparateTracksStage,
    prepareAndStartCountdown,
  ]);

  useEffect(() => {
    if (isSettingsOpen) return undefined;
    if (phase !== 'countdown') return undefined;
    if (countdownSec <= 0) {
      beginPlay();
      return undefined;
    }
    const delayMs = countdownSec === 2
      ? DEFENSE_START_COUNTDOWN_FIRST_STEP_SEC * 1000
      : DEFENSE_START_COUNTDOWN_SECOND_STEP_SEC * 1000;
    const timer = window.setTimeout(() => {
      setCountdownSec((prev) => (prev <= 1 ? 0 : prev - 1));
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
    };
  }, [phase, countdownSec, isSettingsOpen, beginPlay, runId]);

  useEffect(() => {
    if (isSettingsOpen) return undefined;
    if (phase === 'loading' || phase === 'loadError') return undefined;
    if (phase === 'countdown') {
      lastFrameRef.current = null;
    }
    // rAF ループ: playing 中のみ tick。描画は loading/countdown 中も継続する。
    const loop = (now: number): void => {
      if (runtimeRef.current.result !== 'playing') {
        rafRef.current = null;
        return;
      }
      const runtime = runtimeRef.current;
      const shouldTick = phaseRef.current === 'playing';

      if (shouldTick) {
        const last = lastFrameRef.current ?? now;
        const dt = Math.min(0.05, (now - last) / 1000);
        lastFrameRef.current = now;

        if (isSharedProgressionStage) {
          defenseSharedProgressionDeck.commitDueSwitch();
        } else {
          const pendingCr = pendingCallResponseSwitchRef.current;
          if (pendingCr !== null) {
            if (shouldCommitDefenseCallResponsePendingSwitch(pendingCr, defenseBackingDeck.getOutputTime())) {
              commitScheduledAudioSwitch(pendingCr.targetPhraseIndex, true);
            }
          } else {
            const pendingAt = pendingSwitchAtRef.current;
            if (pendingAt !== null && defenseBackingDeck.getOutputTime() >= pendingAt) {
              const nextIdx = scheduledNextPhraseIndexRef.current;
              if (nextIdx !== null) {
                commitScheduledAudioSwitch(nextIdx, false);
              }
            }
          }
        }

        if (
          callResponseConfig != null
          && !isSharedProgressionStage
          && !isSeparateTracksStage
          && !runtime.awaitingEndlessChoice
        ) {
          const elapsedFromStart = defenseBackingDeck.getElapsedFromTransportStart();
          if (elapsedFromStart !== null) {
            const pendingCr = pendingCallResponseSwitchRef.current;
            if (
              pendingCr !== null
              && judgeRef.current.pendingSwitch
              && judgeRef.current.phraseIndex !== pendingCr.targetPhraseIndex
            ) {
              const raw = resolveDefenseCallResponseState({
                config: callResponseConfig,
                elapsedFromPhraseStartSec: elapsedFromStart,
                barSec: defenseBackingDeck.getBarSec(),
                beatsPerBar: stage.beatsPerBar,
                transitionWaitUntilElapsedSec: null,
                forceTransitionWait: false,
              }, callResponseScratchRef.current);
              if (raw.phase === 'call') {
                applyImmediatePhraseSwitch(pendingCr.targetPhraseIndex);
                setBackingPhraseIndex(pendingCr.targetPhraseIndex);
              }
            }
            const snapshot = resolveDefenseCallResponseState({
              config: callResponseConfig,
              elapsedFromPhraseStartSec: elapsedFromStart,
              barSec: defenseBackingDeck.getBarSec(),
              beatsPerBar: stage.beatsPerBar,
              transitionWaitUntilElapsedSec: null,
              forceTransitionWait: pendingCallResponseSwitchRef.current !== null,
            }, callResponseScratchRef.current);
            runtime.enemyBehavior = snapshot.enemyBehavior;
            runtime.callResponseCue = snapshot.cue;
            runtime.danceBeatPhase = snapshot.danceBeatPhase;
            const prevLoopIndex = lastCallResponseLoopIndexRef.current;
            if (
              snapshot.loopIndex > prevLoopIndex
              && !judgeRef.current.pendingSwitch
              && pendingCallResponseSwitchRef.current === null
            ) {
              const reset = resetDefensePhraseProgressForNextCycle(judgeRef.current);
              if (reset !== judgeRef.current) {
                judgeRef.current = reset;
                setJudgeSnapshot(reset);
              }
              lastCallResponseLoopIndexRef.current = snapshot.loopIndex;
            }
            lastCallResponsePhaseRef.current = snapshot.phase;
            if (runtime.endlessMode && snapshot.phase === 'response') {
              runtime.endlessElapsedSec += dt;
              const accel = endlessAccelCap != null
                ? computeDefenseEndlessAccelWithCap(runtime.endlessElapsedSec, endlessAccelCap)
                : computeDefenseEndlessAccel(runtime.endlessElapsedSec);
              runtime.endlessSpeedMult = accel.speedMult;
              runtime.endlessSpawnMult = accel.spawnMult;
              runtime.endlessHpMult = accel.hpMult;
            }
          }
        } else if (
          runtime.endlessMode
          && !runtime.awaitingEndlessChoice
          && useCallResponseTierRecording
        ) {
          runtime.endlessElapsedSec += dt;
          const accel = endlessAccelCap != null
            ? computeDefenseEndlessAccelWithCap(runtime.endlessElapsedSec, endlessAccelCap)
            : computeDefenseEndlessAccel(runtime.endlessElapsedSec);
          runtime.endlessSpeedMult = accel.speedMult;
          runtime.endlessSpawnMult = accel.spawnMult;
          runtime.endlessHpMult = accel.hpMult;
        }

        if (!runtime.awaitingEndlessChoice) {
          tickDefenseSimulation(runtime, effectiveDifficulty, dt);
        }

        if (
          runtime.awaitingEndlessChoice
          && !clearCommitStartedRef.current
          && !practiceMode
          && useCallResponseTierRecording
        ) {
          clearCommitStartedRef.current = true;
          const starRank = computeDefenseStarRank(runtime.playerHp, runtime.playerMaxHp);
          confirmedStarRankRef.current = starRank;
          setConfirmedStarRank(starRank);
          setShowEndlessModal(true);
          if (isSeparateTracksStage) {
            defenseSeparateTracksDeck.pause();
          } else if (isSharedProgressionStage) {
            defenseSharedProgressionDeck.pause();
          } else {
            if (callResponseConfig != null) {
              const pendingCr = pendingCallResponseSwitchRef.current;
              if (pendingCr !== null) {
                applyImmediatePhraseSwitch(pendingCr.targetPhraseIndex);
              }
              backingRestartGenerationRef.current += 1;
              defenseBackingDeck.cancelPendingSwitch();
              pendingSwitchAtRef.current = null;
              scheduledNextPhraseIndexRef.current = null;
              pendingCallResponseSwitchRef.current = null;
            }
            defenseBackingDeck.pause();
          }
          const commitPayload = {
            stageId: stage.id,
            starRank,
            surviveSec: Math.floor(runtime.elapsedSec),
            enemiesDefeated: runtime.enemiesDefeated,
          };
          const capturedRunGen = runGenerationRef.current;
          clearCommitPromiseRef.current = commitDefenseCallResponseClear(commitPayload, {
            playMapNodeId,
            userId: userIdRef.current,
            capturedRunGen,
            getRunGeneration: () => runGenerationRef.current,
            setPlayRecordId: (recordId) => {
              playRecordIdRef.current = recordId;
            },
            onClear: (detail) => {
              onClearRef.current?.(detail);
            },
            recordDefenseClearV2,
            recordDefenseStageClearV2,
            upsertDefenseStageClear,
          });
        }

        if (trackElapsedForHints) {
          const elapsedFloor = Math.floor(runtime.elapsedSec);
          if (elapsedFloor !== elapsedIntRef.current && elapsedFloor <= HINT_FADE_TRACK_LIMIT_SEC) {
            elapsedIntRef.current = elapsedFloor;
            setElapsedInt(elapsedFloor);
          }
        }

        const hudProgressionChords = effectiveProgressionChordsRef.current;
        if (!isChordVoicingStage && hudProgressionChords.length > 0) {
          const beatInForm = isSeparateTracksStage
            ? defenseSeparateTracksDeck.getBeatInForm()
            : isSharedProgressionStage
              ? defenseSharedProgressionDeck.getBeatInForm()
              : defenseBackingDeck.getBeatInLoop();
          const nextActiveIndex = resolveDefenseProgressionActiveIndex(
            hudProgressionChords,
            beatInForm,
            formBarCount,
            stage.beatsPerBar,
          );
          if (nextActiveIndex !== progressionActiveIndexRef.current) {
            progressionActiveIndexRef.current = nextActiveIndex;
            setProgressionActiveIndex(nextActiveIndex);
          }
        }
      }

      const hud = hudRef.current;
      hud.playerHp = runtime.playerHp;
      hud.playerMaxHp = runtime.playerMaxHp;
      hud.remainSec = Math.max(0, Math.ceil(runtime.surviveSeconds - runtime.elapsedSec));
      hud.targetEnemiesDefeated = runtime.targetEnemiesDefeated > 0 && !practiceMode
        ? runtime.targetEnemiesDefeated
        : 0;
      hud.enemiesDefeated = runtime.enemiesDefeated;
      hud.wave = practiceMode ? 0 : runtime.waveIndex + 1;
      hud.endlessMode = runtime.endlessMode;
      canvasRef.current?.draw(runtime, hudRef.current);

      if (runtime.result !== 'playing' && !runtime.awaitingEndlessChoice) {
        const result = runtime.result;
        if (!finalStatsCommittedRef.current) {
          finalStatsCommittedRef.current = true;
          pauseBackingForResult();
          const enteredEndless = runtime.endlessMode;
          const finalSurviveSec = Math.floor(runtime.elapsedSec);
          const finalDefeated = runtime.enemiesDefeated;
          if (result === 'gameover' && !practiceMode && !enteredEndless) {
            onGameOverRef.current?.({
              surviveSec: finalSurviveSec,
              enemiesDefeated: finalDefeated,
              targetEnemies: runtime.targetEnemiesDefeated,
              playerHp: runtime.playerHp,
            });
          }
          const capturedRunGen = runGenerationRef.current;
          void (async () => {
            let improvedEndlessBest = false;
            if (enteredEndless && result === 'gameover') {
              if (clearCommitPromiseRef.current) {
                await clearCommitPromiseRef.current;
              }
              if (runGenerationRef.current !== capturedRunGen) return;
              if (playRecordIdRef.current) {
                try {
                  const endlessResult = await finalizeDefenseEndlessRecord({
                    recordId: playRecordIdRef.current,
                    enemiesDefeated: finalDefeated,
                    surviveSec: finalSurviveSec,
                  });
                  improvedEndlessBest = endlessResult.improvedEndlessBest;
                } catch {
                  /* non-fatal */
                }
              }
            }
            if (runGenerationRef.current !== capturedRunGen) return;
            setFinalStats({
              result,
              surviveSec: finalSurviveSec,
              enemiesDefeated: finalDefeated,
              starRank: confirmedStarRankRef.current ?? undefined,
              enteredEndless,
              improvedEndlessBest,
            });
          })();
        }
        if (result === 'clear' && !practiceMode && !useCallResponseTierRecording) {
          onClearRef.current?.();
        }
        rafRef.current = null;
        return;
      }

      rafRef.current = requestAnimationFrame(loop);
    };

    rafRef.current = requestAnimationFrame(loop);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [
    effectiveDifficulty,
    callResponseConfig,
    applyImmediatePhraseSwitch,
    commitScheduledAudioSwitch,
    practiceMode,
    trackElapsedForHints,
    isSettingsOpen,
    phase,
    isSharedProgressionStage,
    isSeparateTracksStage,
    stage.beatsPerBar,
    formBarCount,
    isChordVoicingStage,
    useCallResponseTierRecording,
    playMapNodeId,
    stage.id,
    pauseBackingForResult,
    runId,
  ]);

  useEffect(() => {
    if (!isSharedProgressionStage && !isSeparateTracksStage) {
      return undefined;
    }
    if (isSettingsOpen) {
      if (isSeparateTracksStage) {
        defenseSeparateTracksDeck.pause();
      } else {
        defenseSharedProgressionDeck.pause();
      }
      return undefined;
    }
    if (phaseRef.current === 'playing') {
      if (isSeparateTracksStage) {
        defenseSeparateTracksDeck.resume();
      } else {
        defenseSharedProgressionDeck.resume();
      }
    }
    return undefined;
  }, [isSettingsOpen, isSharedProgressionStage, isSeparateTracksStage]);

  useEffect(() => {
    const overlay = pianoRef.current;
    if (!overlay) {
      return;
    }
    if (!showTargetHints || keyboardHintOpacity <= 0) {
      overlay.clearVoicingHints();
      return;
    }
    if (voiceSequential) {
      applySequentialSurvivalVoicingHints(overlay, keyboardHints, keyboardHintOpacity);
      return;
    }
    applySurvivalVoicingHintsWithOpacity(
      overlay,
      keyboardHints.pendingMidis.map((midi) => Math.round(midi)),
      keyboardHints.completedMidis.map((midi) => Math.round(midi)),
      keyboardHintOpacity,
    );
  }, [keyboardHints, showTargetHints, keyboardHintOpacity, voiceSequential]);

  useEffect(() => {
    if (!import.meta.env.DEV || !qaHookRef) {
      return undefined;
    }
    if (qaMountIdRef.current === null) {
      qaMountIdRef.current = `defense-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      onQaMount?.(qaMountIdRef.current);
    }
    const mountId = qaMountIdRef.current;
    qaHookRef.current = {
      mountId,
      forceClear: () => {
        const runtime = runtimeRef.current;
        if (phaseRef.current !== 'playing') return;
        if (!runtime.practiceMode && runtime.targetEnemiesDefeated === 0) {
          runtime.elapsedSec = Math.max(runtime.elapsedSec, runtime.surviveSeconds);
        } else if (
          !runtime.practiceMode
          && runtime.targetEnemiesDefeated > 0
          && !runtime.endlessPromptEnabled
        ) {
          runtime.enemiesDefeated = Math.max(runtime.enemiesDefeated, runtime.targetEnemiesDefeated);
          runtime.result = 'clear';
        } else {
          runtime.awaitingEndlessChoice = false;
          runtime.result = 'clear';
        }
      },
      forceGameOver: () => {
        const runtime = runtimeRef.current;
        if (phaseRef.current !== 'playing') return;
        runtime.awaitingEndlessChoice = false;
        const enemy = runtime.enemies[0];
        if (enemy && !runtime.practiceMode) {
          if (!enemy.active) {
            enemy.active = true;
            runtime.activeEnemyCount += 1;
          }
          enemy.x = runtime.playerX;
          enemy.damage = Math.max(1, runtime.playerHp);
          enemy.lastAttackAt = runtime.elapsedSec - 1;
          enemy.attackHitPending = true;
          runtime.enemyBehavior = 'approach';
          return;
        }
        runtime.playerHp = 0;
        runtime.result = 'gameover';
      },
      forceEndlessPrompt: () => {
        const runtime = runtimeRef.current;
        if (phaseRef.current !== 'playing') return;
        if (!runtime.endlessPromptEnabled || runtime.practiceMode) return;
        runtime.enemiesDefeated = Math.max(runtime.enemiesDefeated, runtime.targetEnemiesDefeated);
        runtime.awaitingEndlessChoice = true;
      },
      getSnapshot: () => {
        const runtime = runtimeRef.current;
        const reportedPhase = finalStatsRef.current
          ? 'result'
          : runtime.awaitingEndlessChoice
            ? 'endlessPrompt'
            : phaseRef.current;
        const audioContextState = isSeparateTracksStage
          ? defenseSeparateTracksDeck.getAudioContextState()
          : isSharedProgressionStage
            ? defenseSharedProgressionDeck.getAudioContextState()
            : defenseBackingDeck.getAudioContextState();
        const isPlaying = isSeparateTracksStage
          ? defenseSeparateTracksDeck.isPlaying()
          : isSharedProgressionStage
            ? defenseSharedProgressionDeck.isPlaying()
            : defenseBackingDeck.isPlaying();
        const isPaused = isSeparateTracksStage
          ? defenseSeparateTracksDeck.isPaused()
          : isSharedProgressionStage
            ? defenseSharedProgressionDeck.isPaused()
            : defenseBackingDeck.isPaused();
        return {
          phase: reportedPhase,
          runGeneration: runGenerationRef.current,
          practiceMode: practiceModeRef.current,
          audioContextState: audioContextState ?? 'none',
          isPlaying,
          isPaused,
          speedRatio: defensePracticeSpeedRatio(practiceSpeedPercentRef.current),
          preparedRatio: preparedRatioRef.current,
          score: runtime.enemiesDefeated,
          elapsedSec: runtime.elapsedSec,
        };
      },
    };
    return () => {
      qaHookRef.current = null;
    };
  }, [qaHookRef, onQaMount, isSeparateTracksStage, isSharedProgressionStage]);

  return (
    <div className="defense-game-screen relative h-[100dvh] overflow-hidden bg-slate-950 text-white">
      {showEndlessModal && (
        <DefenseEndlessContinueModal
          isEnglishCopy={isEnglishCopy}
          starRankLabel={formatDefenseStarRank(confirmedStarRank)}
          onContinueEndless={continueIntoEndless}
          onFinish={finishAfterClearWithoutEndless}
        />
      )}
      <DefenseCanvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {progressionChips.length > 0 && (
        <div
          className="pointer-events-none absolute left-0 right-0 z-20"
          style={{ top: DEFENSE_HUD_HEIGHT_PX + 4 }}
        >
          <DefenseChordProgressionHud chips={progressionChips} />
        </div>
      )}

      {tutorialStaffDisplay ? (
        <div className="pointer-events-none absolute left-1/2 top-[44%] z-20 w-[min(720px,82vw)] -translate-x-1/2 -translate-y-1/2">
          <DefenseTutorialStaff
            groups={tutorialStaffDisplay.groups}
            keyFifths={phraseKeyFifths}
            clef={tutorialClef}
            activeGroupId={tutorialStaffDisplay.activeGroupId}
            correctPitchClassesByGroupId={tutorialStaffDisplay.correctPitchClassesByGroupId}
          />
        </div>
      ) : currentPhrase && currentPhrase.chords.length > 0 ? (
        <div className="pointer-events-none absolute left-1/2 top-[44%] z-20 w-[min(720px,82vw)] -translate-x-1/2 -translate-y-1/2">
          <DefensePhraseStaff
            chord={currentPhrase.chords[judgeSnapshot.chordIndex] ?? null}
            keyFifths={phraseKeyFifths}
            staffLayout={stage.staffLayout}
            correctNoteIndices={judgeSnapshot.correctNoteIndices}
            revealedNoteIndices={judgeSnapshot.revealedNoteIndices}
            targetStepIndex={judgeSnapshot.targetStepIndex}
            showTargetHints={showTargetHints}
            unpressedNoteOpacity={staffHintOpacity}
          />
        </div>
      ) : null}

      {phase === 'loading' && (
        <p className="pointer-events-none absolute bottom-[96px] left-1/2 z-30 -translate-x-1/2 text-xs text-slate-400">
          {isEnglishCopy ? 'Loading backing track…' : '伴奏を読み込み中…'}
        </p>
      )}

      {phase === 'loadError' && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/60 px-6">
          <p className="text-center text-sm text-slate-200">
            {isEnglishCopy ? 'Could not load backing track.' : '伴奏を読み込めませんでした。'}
          </p>
          <button
            type="button"
            className="rounded-md bg-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-600"
            onClick={() => restartInPlace()}
          >
            {isEnglishCopy ? 'Retry' : '再試行'}
          </button>
        </div>
      )}

      {phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/40">
          <span className="text-6xl font-bold text-white">{countdownSec}</span>
        </div>
      )}

      {practiceMode && currentPhrase && (
        <div
          className="absolute z-40"
          style={{
            left: `calc(${DEFENSE_PLAYER_X_RATIO * 100}% + ${CHARACTER_DISPLAY_SIZE / 2 + 12}px)`,
            bottom: PIANO_OVERLAY_HEIGHT + 8,
          }}
        >
          <DefensePracticeHud
            phraseIndex={voicingKeyState?.index ?? judgeSnapshot.phraseIndex}
            phraseCount={isChordVoicingStage ? (voicingKeyState?.keys.length ?? 1) : stage.phrases.length}
            stepLabel={activeVoicingKey ?? undefined}
            isEnglishCopy={isEnglishCopy}
            onPrevPhrase={handlePrevPhrase}
            onNextPhrase={handleNextPhrase}
            disabled={phase !== 'playing'}
          />
        </div>
      )}

      {!isTutorialSession ? (
        <div className="absolute right-3 top-[56px] z-40 flex items-center gap-2">
          {!isChordVoicingStage ? (
            <DefenseSpeedStepper
              speedPercent={practiceSpeedPercent}
              isEnglishCopy={isEnglishCopy}
              onSpeedDown={handleSpeedDown}
              onSpeedUp={handleSpeedUp}
              disabled={phase !== 'playing'}
            />
          ) : null}
          <DefenseOctaveStepper
            octaveShift={settings.notationOctaveShift}
            isEnglishCopy={isEnglishCopy}
            onOctaveDown={handleOctaveDown}
            onOctaveUp={handleOctaveUp}
            disabled={phase !== 'playing'}
          />
          <button
            type="button"
            className="rounded border border-white/15 bg-slate-950/75 px-3 py-2 text-sm font-black text-slate-100"
            onClick={() => setIsSettingsOpen(true)}
          >
            {isEnglishCopy ? 'Settings' : '設定'}
          </button>
          <button
            type="button"
            className="rounded border border-white/15 bg-slate-950/75 px-3 py-2 text-sm font-black text-slate-100"
            onClick={onExit}
          >
            {isEnglishCopy ? 'Back' : '戻る'}
          </button>
        </div>
      ) : null}

      <div
        className="absolute bottom-0 left-0 right-0 z-30"
        style={{ height: PIANO_OVERLAY_HEIGHT }}
      >
        <DeferredEarTrainingPianoOverlay
          ref={pianoRef}
          minMidi={keyboardRange.minMidi}
          maxMidi={keyboardRange.maxMidi}
          onPianoKeyDown={handlePianoKeyDown}
          onPianoKeyUp={handlePianoKeyUp}
        />
      </div>

      {!isTutorialSession ? (
        <EarTrainingSettingsModal
          isOpen={isSettingsOpen}
          isEnglishCopy={isEnglishCopy}
          onClose={() => setIsSettingsOpen(false)}
          midiDeviceId={settings.selectedMidiDevice}
          onMidiDeviceChange={handleMidiDeviceChange}
          isMidiConnected={false}
          practiceRunMode={{
            practiceMode,
            onApplyPracticeModeAndRestart: (nextMode) => restartInPlace(nextMode),
          }}
        />
      ) : null}

      {finalStats && !suppressResultScreen ? (
        <DefenseResult
          result={finalStats.result}
          stageId={stage.id}
          stageTitle={stage.title}
          practiceMode={practiceMode}
          surviveSec={finalStats.surviveSec}
          enemiesDefeated={finalStats.enemiesDefeated}
          starRank={finalStats.starRank}
          enteredEndless={finalStats.enteredEndless}
          improvedEndlessBest={finalStats.improvedEndlessBest}
          skipStageClearPersist={useCallResponseTierRecording}
          backLabel={resultBackLabel}
          isEnglishCopy={isEnglishCopy}
          onRetry={() => restartInPlace()}
          onBack={onResultBack ?? onExit}
          nextStepLabel={resultNextStepLabel}
          onNextStep={onResultNextStep}
        />
      ) : null}
    </div>
  );
};
