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

import './DefenseCallResponseLayout.css';
import { useTranslation } from '@/i18n/useTranslation';

import { DefenseCanvas, type DefenseCanvasHandle } from '@/components/defense/DefenseCanvas';
import { DefenseChordProgressionHud } from '@/components/defense/DefenseChordProgressionHud';
import {
  clampDefenseOctaveShift,
  DefenseOctaveStepper,
  DefensePracticeHud,
  DefenseSpeedStepper,
} from '@/components/defense/DefensePracticeHud';
import { DefensePhraseStaff } from '@/components/defense/DefensePhraseStaff';
import {
  resolveDefenseListenMeasure,
  type DefenseListenDisplay,
} from '@/game/defense/defenseListenDisplay';
import { DefenseTutorialStaff } from '@/components/defense/tutorial/DefenseTutorialStaff';
import type { ChordVoicingStaffGroup } from '@/components/earTraining/ChordVoicingStaff';
import { DefenseResult } from '@/components/defense/DefenseResult';
import { WeakReviewCompleteOverlay } from '@/components/common/WeakReviewCompleteOverlay';
import EarTrainingSettingsModal from '@/components/earTraining/EarTrainingSettingsModal';
import { GameStartPanel } from '@/components/ui/GameStartPanel';
import { useVoiceNoteHeard } from '@/hooks/useVoiceNoteHeard';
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
  updateDefenseEnemies,
} from '@/game/defense/defenseEngine';
import {
  finalizeDefenseEndlessRecord,
  recordDefenseClearV2,
  recordDefensePhraseLoopLogs,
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
import { defenseBackingDeck } from '@/game/defense/defenseBackingDeck';
import { defenseSeparateTracksDeck } from '@/game/defense/defenseSeparateTracksDeck';
import { defenseSharedProgressionDeck } from '@/game/defense/defenseSharedProgressionDeck';
import {
  ensureDefensePlaybackAudioRunning,
  getDefensePlaybackAudioState,
  unlockDefensePlaybackAudio,
} from '@/game/defense/defensePlaybackAudio';
import { resolveDefensePlaybackGate } from '@/game/defense/defensePlaybackGate';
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
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  buildExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import {
  createInitialPhraseJudgeState,
  evaluateDefensePhraseNoteOn,
  getDefenseExpectedPitchCandidates,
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
  isDefenseMajorKey,
  stepVoicingKey,
  type DefenseVoicingKeyState,
} from '@/game/defense/defenseVoicingKeys';
import type { MajorKey } from '@/utils/twoHandVoicingIntermediateCourse';
import { createDefenseVoicingDrillRun, defenseVoicingDrillPhrases, defenseVoicingDrillPracticeItems, repeatDefenseQuestionBag, type DefenseVoicingDrillRun } from '@/game/defense/defenseVoicingDrill';
import {
  buildDefenseWeakPhrases,
  buildDefenseWeakReviewQueue,
  resolveDefenseWeakReviewAdvance,
  computeDefenseLoopsTaken,
  resolveDefenseBarSec,
  resolveDefensePhraseDisplayLabel,
  resolveDefensePhraseLoopBars,
  serializeDefensePhraseLoopLogs,
  type DefensePhraseLoopLogEntry,
  type DefenseWeakPhraseItem,
  type DefenseWeakReviewQueue,
} from '@/game/defense/defenseWeakPhrases';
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
import {
  buildDefenseQuestionWeakQueue,
  getDefenseQuestionWeakItems,
  isDefenseQuestionMiss,
  recordDefenseQuestionWeakAttempt,
  type DefenseQuestionAttempt,
  type QuestionWeakItem,
} from '@/game/defense/defenseQuestionWeakReview';
import { prepareDefenseQuestionStage } from '@/game/defense/defenseQuestionDrill';
import { computeDefenseKeyboardMidis } from '@/game/defense/defenseStageMidis';
import {
  buildDefenseProgressionChips,
  resolveDefenseFormBarCount,
  resolveDefensePhraseProgressionChords,
  resolveDefenseProgressionActiveIndexFromPrevious,
  type DefenseStageProgressionChord,
} from '@/game/defense/defenseProgressionTimeline';
import {
  BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS,
  shouldSkipCanvasDrawForInterval,
} from '@/utils/canvasOptimizations';
import { isRecordingLightweightPerformanceMode } from '@/utils/gamePerformanceMode';
import type { MutableDefenseSceneHud } from '@/game/defense/defenseSceneHud';
import { DEFENSE_HUD_HEIGHT_PX, DEFENSE_PLAYER_X_RATIO } from '@/game/defense/defenseSceneLayout';
import { createDefenseRuntime } from '@/game/defense/defenseTypes';
import { CHARACTER_DISPLAY_SIZE, PIANO_OVERLAY_HEIGHT } from '@/game/earTraining/canvas/earTrainingBattleLayout';
import { useResolvedWebKeyboardRange } from '@/hooks/useResolvedWebKeyboardRange';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { useGeoStore } from '@/stores/geoStore';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { defenseStageDisplayTitle } from '@/utils/defenseCopy';
import {
  getNotationInstrumentPreset,
  getWrittenSemitoneOffset,
  type NotationInstrumentClef,
} from '@/utils/notationInstrument';
import { transposeChordLabelPitchClass } from '@/utils/earTrainingPracticeTranspose';
import { FantasySoundManager } from '@/utils/FantasySoundManager';
import { pitchDiagnosticRecording } from '@/utils/pitchInput/pitchDiagnosticRecording';
import { getVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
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
  readonly seedWeakPhraseLoops: () => void;
  readonly completeCurrentPhrase: () => boolean;
  /** 実際の音符判定処理に 1 音入力する（QA 用）。判定状態が変わったら true */
  readonly pressNote: (midiNote: number) => boolean;
  readonly completeWeakReview: () => void;
  readonly simulateEnemyHit: () => void;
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
    readonly isWeakReview: boolean;
    readonly weakReviewRemaining: number | null;
    readonly weakReviewTotal: number | null;
    readonly weakReviewCompleted: boolean;
    readonly weakPhraseCount: number;
    readonly playerHp: number;
    readonly playerMaxHp: number;
    readonly judgePhraseIndex: number;
    readonly backingSwitchPending: boolean;
  };
}

interface DefenseGameScreenProps {
  readonly stage: DefenseStage;
  readonly difficulty: DefenseDifficulty;
  readonly practiceMode: boolean;
  readonly onExit: () => void;
  readonly onRetry: () => void;
  readonly onApplyPracticeModeAndRestart: (nextPracticeMode: boolean) => void;
  readonly onPerformanceStart?: () => void;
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
  readonly weakPhrases: readonly DefenseWeakPhraseItem[];
}

const LISTEN_NOTE_INDICES: ReadonlySet<number> = new Set();

/** fade_15s は 15 秒で完了するため、それ以降は秒カウンタの再レンダーを止める */
const HINT_FADE_TRACK_LIMIT_SEC = 16;
const DEFAULT_TUTORIAL_CONCERT_MIDIS: readonly [number, number, number] = [60, 62, 64];

type DefenseGamePhase = 'ready' | 'loading' | 'loadError' | 'audioBlocked' | 'countdown' | 'playing';

export const DefenseGameScreen: React.FC<DefenseGameScreenProps> = ({
  stage: suppliedStage,
  difficulty,
  practiceMode,
  onExit,
  onRetry,
  onApplyPracticeModeAndRestart,
  onPerformanceStart,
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
  const stage = useMemo(() => prepareDefenseQuestionStage(suppliedStage), [suppliedStage]);
  const isTensionQuestion = stage.questionDrill?.mode === 'tension';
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
  const phaseRef = useRef<DefenseGamePhase>('ready');
  const pendingPlaybackRef = useRef<DefensePhraseBackingPlayback | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const lastCanvasDrawMsRef = useRef(0);
  const recordingLightweightRef = useRef(false);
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
  const phraseLoopLogsRef = useRef<DefensePhraseLoopLogEntry[]>([]);
  const mainRunLoopLogsFrozenRef = useRef(false);
  const currentPhraseLoggedRef = useRef(false);
  const currentCallResponseMaxLoopsRef = useRef(1);
  const phraseStartedAtElapsedSecRef = useRef(0);
  const phraseAccumulatedBarsRef = useRef(0);
  const weakReviewQueueRef = useRef<DefenseWeakReviewQueue | null>(null);
  const questionAttemptRef = useRef<DefenseQuestionAttempt | null>(null);
  const [weakQuestionLog] = useState(() => new Map<string, QuestionWeakItem>());
  const frozenWeakQuestionItemsRef = useRef<readonly DefenseWeakPhraseItem[] | null>(null);
  const weakReviewCursorRef = useRef(0);
  const isWeakReviewRef = useRef(false);
  const loopLogsPersistedRef = useRef(false);
  const [isWeakReview, setIsWeakReview] = useState(false);
  const [weakReviewCompleted, setWeakReviewCompleted] = useState(false);
  const weakReviewCompletedRef = useRef(false);
  weakReviewCompletedRef.current = weakReviewCompleted;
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

  const [drillRun, setDrillRun] = useState<DefenseVoicingDrillRun | null>(() => {
    const run = createDefenseVoicingDrillRun(stage);
    return run && practiceMode ? { ...run, items: defenseVoicingDrillPracticeItems(stage), cursor: 0 } : run;
  });
  const drillRunRef = useRef(drillRun);
  drillRunRef.current = drillRun;

  const activePhrases = useMemo(() => {
    const item = drillRun?.items[drillRun.cursor];
    if (item) return defenseVoicingDrillPhrases(stage, item);
    if (!isChordVoicingStage || voicingKeyState == null) {
      return stage.phrases;
    }
    return buildTransposedVoicingPhrases(stage, voicingKeyState);
  }, [stage, isChordVoicingStage, voicingKeyState, drillRun]);
  const activePhrasesRef = useRef(activePhrases);
  activePhrasesRef.current = activePhrases;
  const applyDrillRun = useCallback((next: DefenseVoicingDrillRun): void => {
    const item = next.items[next.cursor];
    if (!item) return;
    drillRunRef.current = next;
    activePhrasesRef.current = defenseVoicingDrillPhrases(stage, item);
    judgeRef.current = createInitialPhraseJudgeState(0);
    setJudgeSnapshot(judgeRef.current);
    setDrillRun(next);
  }, [stage]);
  const endlessAccelCap = useMemo((): DefenseEndlessAccelCap | null => {
    if (!useCallResponseTierRecording || isTutorialSession || stage.questionDrill) {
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
  const [phase, setPhase] = useState<DefenseGamePhase>('ready');
  const [callResponseDisplay, setCallResponseDisplay] = useState<DefenseListenDisplay | null>(null);
  const callResponseDisplayRef = useRef<DefenseListenDisplay | null>(null);
  const updateCallResponseDisplay = useCallback((
    cue: DefenseListenDisplay['cue'] | null,
    measure: number | null = null,
    beat: number | null = null,
  ) => {
    const prev = callResponseDisplayRef.current;
    if (cue === null ? prev === null : (
      prev?.cue === cue && prev.measure === measure && prev.beat === beat
    )) return;
    const next = cue === null ? null : { cue, measure, beat };
    callResponseDisplayRef.current = next;
    setCallResponseDisplay(next);
  }, []);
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
  const pendingBeginAfterUnlockRef = useRef(false);
  const playbackUnlockInFlightRef = useRef(false);
  const beginPlayRef = useRef<() => void>(() => undefined);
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
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const { t } = useTranslation(audienceLocale, 'game');
  const localizedStageTitle = useMemo(
    () => defenseStageDisplayTitle(stage, audienceLocale),
    [audienceLocale, stage],
  );
  const isEnglishCopyRef = useRef(isEnglishCopy);
  isEnglishCopyRef.current = isEnglishCopy;

  const isCallResponseBackingStage = callResponseConfig != null
    && !isSharedProgressionStage
    && !isSeparateTracksStage;

  const computeCurrentSegmentBars = useCallback((speedRatio: number): number => {
    const useBackingTransport = !isSharedProgressionStage
      && !isSeparateTracksStage
      && !isChordVoicingStage;
    if (useBackingTransport) {
      const elapsed = defenseBackingDeck.getElapsedFromTransportStart();
      const barSec = defenseBackingDeck.getBarSec();
      if (elapsed !== null && barSec > 0) {
        return Math.max(0, elapsed) / barSec;
      }
    }
    const barSec = resolveDefenseBarSec(stage.bpm, speedRatio, stage.beatsPerBar);
    return Math.max(0, runtimeRef.current.elapsedSec - phraseStartedAtElapsedSecRef.current) / barSec;
  }, [isSharedProgressionStage, isSeparateTracksStage, isChordVoicingStage, stage.bpm, stage.beatsPerBar]);

  const computeCurrentPhraseLoopsTaken = useCallback((): number => {
    const phrase = isChordVoicingStage
      ? stage.phrases[0]
      : (stage.phrases[judgeRef.current.phraseIndex] ?? stage.phrases[0]);
    if (isCallResponseBackingStage && callResponseConfig != null) {
      const elapsedFromStart = defenseBackingDeck.getElapsedFromTransportStart();
      let liveLoopIndex = lastCallResponseLoopIndexRef.current;
      if (elapsedFromStart !== null) {
        const snapshot = resolveDefenseCallResponseState({
          config: callResponseConfig,
          elapsedFromPhraseStartSec: elapsedFromStart,
          barSec: defenseBackingDeck.getBarSec(),
          beatsPerBar: stage.beatsPerBar,
          transitionWaitUntilElapsedSec: null,
          forceTransitionWait: pendingCallResponseSwitchRef.current !== null,
        }, callResponseScratchRef.current);
        liveLoopIndex = snapshot.loopIndex;
      }
      return Math.max(1, currentCallResponseMaxLoopsRef.current, liveLoopIndex + 1);
    }
    const loopBars = resolveDefensePhraseLoopBars(stage, phrase);
    const speedRatio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
    const totalBars = phraseAccumulatedBarsRef.current + computeCurrentSegmentBars(speedRatio);
    return computeDefenseLoopsTaken(totalBars, loopBars);
  }, [isChordVoicingStage, stage, isCallResponseBackingStage, callResponseConfig, computeCurrentSegmentBars]);

  const accumulateBarsBeforeSpeedChange = useCallback((oldSpeedPercent: number): void => {
    if (
      practiceModeRef.current
      || isTutorialSession
      || isWeakReviewRef.current
      || mainRunLoopLogsFrozenRef.current
      || phaseRef.current !== 'playing'
      || isCallResponseBackingStage
    ) {
      return;
    }
    const oldRatio = defensePracticeSpeedRatio(oldSpeedPercent);
    phraseAccumulatedBarsRef.current += computeCurrentSegmentBars(oldRatio);
    phraseStartedAtElapsedSecRef.current = runtimeRef.current.elapsedSec;
  }, [isTutorialSession, isCallResponseBackingStage, computeCurrentSegmentBars]);

  const resetCurrentPhraseLoopCounters = useCallback((): void => {
    currentCallResponseMaxLoopsRef.current = 1;
    phraseAccumulatedBarsRef.current = 0;
    phraseStartedAtElapsedSecRef.current = runtimeRef.current.elapsedSec;
    currentPhraseLoggedRef.current = false;
  }, []);

  const recordCurrentPhraseLoop = useCallback((switched: boolean): void => {
    if (
      practiceModeRef.current
      || isTutorialSession
      || isWeakReviewRef.current
      || drillRunRef.current != null
      || mainRunLoopLogsFrozenRef.current
      || currentPhraseLoggedRef.current
    ) {
      return;
    }
    if (isChordVoicingStage) {
      const template = stage.phrases[0];
      if (!template) return;
      const keyState = voicingKeyStateRef.current;
      const voicingKey = keyState != null ? currentVoicingKey(keyState) : null;
      const loopsTaken = computeCurrentPhraseLoopsTaken();
      const label = resolveDefensePhraseDisplayLabel({
        playStyle: stage.playStyle,
        phraseTitle: template.title,
        phraseIndex: 0,
        voicingKey,
        isEnglish: isEnglishCopyRef.current,
      });
      phraseLoopLogsRef.current.push({
        phraseId: template.id,
        phraseIndex: 0,
        label,
        voicingKey,
        loopsTaken,
        switched,
      });
      currentPhraseLoggedRef.current = true;
      return;
    }
    const idx = judgeRef.current.phraseIndex;
    const phrase = stage.phrases[idx];
    if (!phrase) return;
    const loopsTaken = computeCurrentPhraseLoopsTaken();
    const label = resolveDefensePhraseDisplayLabel({
      playStyle: stage.playStyle,
      phraseTitle: phrase.title,
      phraseIndex: idx,
      voicingKey: null,
      isEnglish: isEnglishCopyRef.current,
    });
    phraseLoopLogsRef.current.push({
      phraseId: phrase.id,
      phraseIndex: idx,
      label,
      voicingKey: null,
      loopsTaken,
      switched,
    });
    currentPhraseLoggedRef.current = true;
  }, [isTutorialSession, isChordVoicingStage, stage.phrases, stage.playStyle, computeCurrentPhraseLoopsTaken]);

  const beginQuestionAttempt = useCallback((): void => {
    const run = drillRunRef.current;
    const candidate = run?.items[run.cursor];
    if (stage.questionDrill && candidate?.kind === 'chord' && !practiceModeRef.current
      && !isWeakReviewRef.current && !isTutorialSession && !runtimeRef.current.endlessMode) {
      questionAttemptRef.current = {
        questionIndex: candidate.index,
        startedAtSec: runtimeRef.current.elapsedSec,
        missCount: 0,
      };
    }
  }, [stage.questionDrill, isTutorialSession]);

  const finishQuestionAttempt = useCallback((): void => {
    const attempt = questionAttemptRef.current;
    if (!attempt) return;
    questionAttemptRef.current = null;
    recordDefenseQuestionWeakAttempt(weakQuestionLog, stage, attempt, runtimeRef.current.elapsedSec);
  }, [stage, weakQuestionLog]);

  const freezeMainRunLoopLogs = useCallback((): readonly DefenseWeakPhraseItem[] => {
    if (practiceModeRef.current || isTutorialSession || isWeakReviewRef.current) {
      return [];
    }
    if (stage.questionDrill) {
      if (frozenWeakQuestionItemsRef.current == null) {
        finishQuestionAttempt();
        frozenWeakQuestionItemsRef.current = getDefenseQuestionWeakItems(weakQuestionLog);
      }
      return frozenWeakQuestionItemsRef.current;
    }
    if (!mainRunLoopLogsFrozenRef.current) {
      if (!currentPhraseLoggedRef.current) {
        recordCurrentPhraseLoop(false);
      }
      mainRunLoopLogsFrozenRef.current = true;
    }
    return buildDefenseWeakPhrases(phraseLoopLogsRef.current, isEnglishCopyRef.current);
  }, [isTutorialSession, recordCurrentPhraseLoop, stage.questionDrill, finishQuestionAttempt, weakQuestionLog]);

  const persistFrozenLoopLogsIfNeeded = useCallback((
    finalResult: 'clear' | 'gameover',
    playRecordId: string | null,
  ): void => {
    if (practiceModeRef.current || isTutorialSession || isWeakReviewRef.current) {
      return;
    }
    if (loopLogsPersistedRef.current || phraseLoopLogsRef.current.length === 0) {
      return;
    }
    loopLogsPersistedRef.current = true;
    const payload = serializeDefensePhraseLoopLogs(phraseLoopLogsRef.current);
    void recordDefensePhraseLoopLogs({
      stageId: stage.id,
      nodeId: playMapNodeId ?? null,
      playRecordId,
      result: finalResult,
      phraseLogs: payload,
    }).catch(() => undefined);
  }, [isTutorialSession, stage.id, playMapNodeId]);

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

  const finishWeakReview = useCallback((): void => {
    pauseBackingForResult();
    FantasySoundManager.playStageClear();
    runtimeRef.current.result = 'clear';
    hudRef.current.weakReviewRemaining = 0;
    weakReviewCompletedRef.current = true;
    setWeakReviewCompleted(true);
  }, [pauseBackingForResult]);

  const finishWeakReviewRef = useRef(finishWeakReview);
  finishWeakReviewRef.current = finishWeakReview;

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
      const weakPhrases = freezeMainRunLoopLogs();
      const capturedRunGen = runGenerationRef.current;
      const commitPromise = clearCommitPromiseRef.current;
      void (async () => {
        if (commitPromise) {
          await commitPromise;
        }
        if (runGenerationRef.current !== capturedRunGen) return;
        persistFrozenLoopLogsIfNeeded('clear', playRecordIdRef.current);
        setFinalStats({
          result: 'clear',
          surviveSec,
          enemiesDefeated,
          starRank,
          enteredEndless: false,
          weakPhrases,
        });
      })();
    }
  }, [freezeMainRunLoopLogs, persistFrozenLoopLogsIfNeeded]);

  const continueIntoEndless = useCallback(() => {
    const runtime = runtimeRef.current;
    runtime.awaitingEndlessChoice = false;
    runtime.endlessMode = true;
    const currentDrillRun = drillRunRef.current;
    if (currentDrillRun) {
      const fresh = stage.questionDrill
        ? repeatDefenseQuestionBag(currentDrillRun)
        : createDefenseVoicingDrillRun(stage);
      if (fresh) applyDrillRun(fresh);
    }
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
      updateCallResponseDisplay('listen');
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
    updateCallResponseDisplay,
    callResponseConfig,
    isSeparateTracksStage,
    isSharedProgressionStage,
    resumeBackingAfterPause,
    stage,
    applyDrillRun,
  ]);

  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);
  useEffect(() => {
    recordingLightweightRef.current = isRecordingLightweightPerformanceMode(settings.performanceMode);
  }, [settings.performanceMode]);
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
    if (resolveDefensePlaybackGate(getDefensePlaybackAudioState()) !== 'ready') {
      pendingBeginAfterUnlockRef.current = true;
      phaseRef.current = 'audioBlocked';
      setPhase('audioBlocked');
      return;
    }
    pendingBeginAfterUnlockRef.current = false;
    const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
    const activePracticeMode = practiceModeRef.current;
    const activeWeakReview = isWeakReviewRef.current;
    const startPhraseIndex = judgeRef.current.phraseIndex;

    if (isSeparateTracksStage) {
      pendingPlaybackRef.current = null;
      void defenseSeparateTracksDeck.start(
        stage,
        startPhraseIndex,
        ratio,
      );
    } else if (isSharedProgressionStage) {
      pendingPlaybackRef.current = null;
      defenseSharedProgressionDeck.start(startPhraseIndex);
    } else {
      const startPhrase = stage.phrases[startPhraseIndex] ?? stage.phrases[0];
      const playback = pendingPlaybackRef.current
        ?? (startPhrase ? defenseBackingDeck.getCachedPhraseBacking(stage, startPhrase, ratio) : null);
      pendingPlaybackRef.current = null;
      if (playback) {
        defenseBackingDeck.resume();
        defenseBackingDeck.setTransportConfig(stage.bpm * ratio, stage.beatsPerBar);
        defenseBackingDeck.start(playback);
        setBackingPhraseIndex(startPhraseIndex);
      } else if (startPhrase) {
        const generation = backingRestartGenerationRef.current + 1;
        backingRestartGenerationRef.current = generation;
        const capturedRunGen = runGenerationRef.current;
        void defenseBackingDeck.preparePhraseBacking(stage, startPhrase, ratio)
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
            setBackingPhraseIndex(startPhraseIndex);
          })
          .catch(() => undefined);
      }
    }

    runtimeRef.current.elapsedSec = 0;
    runtimeRef.current.weakReviewMode = activeWeakReview;
    elapsedIntRef.current = 0;
    lastFrameRef.current = null;
    pendingCallResponseSwitchRef.current = null;
    lastCallResponsePhaseRef.current = 'call';
    lastCallResponseLoopIndexRef.current = 0;
    phraseStartedAtElapsedSecRef.current = 0;
    phraseAccumulatedBarsRef.current = 0;
    currentCallResponseMaxLoopsRef.current = 1;
    currentPhraseLoggedRef.current = false;

    const eligibleForClear = !activePracticeMode && !activeWeakReview && !isTutorialSession;
    const coverageRun = eligibleForClear && stage.voicingDrill != null && drillRunRef.current != null;
    runtimeRef.current.coverageClearOnly = coverageRun;
    const killClearTarget = !eligibleForClear ? 0
      : stage.questionDrill?.targetKos ?? (
        useCallResponseTierRecording || callResponseConfig != null
          ? computeDefenseCallResponseClearTarget(stage, coverageRun ? stage.phrases.slice(0, 1) : activePhrases, effectiveDifficulty) ?? 0
          : 0
      );
    runtimeRef.current.targetEnemiesDefeated = killClearTarget;
    runtimeRef.current.enemiesDefeated = 0;
    runtimeRef.current.callResponseActive = callResponseConfig != null && !isTutorialSession;
    runtimeRef.current.endlessPromptEnabled = Boolean(
      useCallResponseTierRecording
      && !activePracticeMode
      && !activeWeakReview
      && !isTutorialSession
      && (coverageRun || killClearTarget > 0),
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

    updateCallResponseDisplay(null);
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
    } else if (killClearTarget > 0 && (useCallResponseTierRecording || stage.questionDrill)) {
      runtimeRef.current.spawnTimerSec = 0;
    }

    phaseRef.current = 'playing';
    setPhase('playing');
    beginQuestionAttempt();

    if (
      !isTutorialSession
      && !isSharedProgressionStage
      && !isSeparateTracksStage
      && (activePracticeMode || activeWeakReview || callResponseConfig != null)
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
    updateCallResponseDisplay,
    stage,
    effectiveDifficulty,
    callResponseConfig,
    isTutorialSession,
    useCallResponseTierRecording,
    isSharedProgressionStage,
    isSeparateTracksStage,
    activePhrases,
    beginQuestionAttempt,
  ]);
  beginPlayRef.current = beginPlay;

  const trackElapsedForHints = !practiceMode && (
    stage.productionStaffHintMode === 'fade_15s'
    || stage.productionKeyboardHintMode === 'fade_15s'
  );

  const currentPhrase = activePhrases[judgeSnapshot.phraseIndex] ?? activePhrases[0] ?? null;
  const usesCallResponseDisplay = callResponseConfig != null && !isSharedProgressionStage && !isSeparateTracksStage;
  const visibleCallResponse = phase === 'playing' && !showEndlessModal && !finalStats
    && usesCallResponseDisplay ? callResponseDisplay : null;
  const listenMeasure = visibleCallResponse?.measure ?? null;
  const listenChord = useMemo(() => (
    listenMeasure === null ? null : resolveDefenseListenMeasure(currentPhrase?.chords ?? [], listenMeasure)
  ), [currentPhrase, listenMeasure]);
  const drillItem = drillRun?.items[drillRun.cursor];
  const activeVoicingKey = drillItem ? (drillItem.kind === 'key' ? drillItem.key : (currentPhrase?.chords[0]?.chordName ?? null))
    : voicingKeyState != null ? currentVoicingKey(voicingKeyState) : null;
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
    progressionActiveIndexRef.current = -1;
  }, [effectiveProgressionChords]);

  const orderedAnswer = stage.answerLayout == null ? voiceSequential : stage.answerLayout === 'horizontal_ordered';
  const keyboardHints = useMemo(
    () => getDefensePhraseKeyboardHints(activePhrases, judgeSnapshot, orderedAnswer),
    [activePhrases, judgeSnapshot, orderedAnswer],
  );

  const voiceExpectedPitchCandidates = useMemo(() => {
    if (!voiceInput || isTutorialSession || stage.playStyle !== 'phrase' || phase !== 'playing') {
      return EMPTY_EXPECTED_PITCH_CANDIDATES;
    }
    if (orderedAnswer) {
      return getDefenseExpectedPitchCandidates(activePhrases, judgeSnapshot, true);
    }
    const pendingMidis = keyboardHints.pendingMidis;
    return buildExpectedPitchCandidates(pendingMidis);
  }, [
    voiceInput,
    isTutorialSession,
    stage.playStyle,
    phase,
    orderedAnswer,
    activePhrases,
    judgeSnapshot,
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

  const showTargetHints = !isTensionQuestion && (practiceMode || staffHintOpacity > 0);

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
    const run = drillRunRef.current;
    if (run) {
      applyDrillRun({ ...run, cursor: (run.cursor + delta + run.items.length) % run.items.length });
      return;
    }
    const keyState = voicingKeyStateRef.current;
    if (!isChordVoicingStage || keyState == null) return;
    const nextKeyState = stepVoicingKey(keyState, delta);
    voicingKeyStateRef.current = nextKeyState;
    setVoicingKeyState(nextKeyState);
    applyImmediatePhraseSwitch(0);
  }, [isChordVoicingStage, applyImmediatePhraseSwitch, applyDrillRun]);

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
    const oldSpeed = practiceSpeedPercentRef.current;
    const nextSpeed = stepDefensePracticeSpeedPercent(oldSpeed, -1);
    if (nextSpeed === oldSpeed) return;
    accumulateBarsBeforeSpeedChange(oldSpeed);
    setPracticeSpeedPercent(nextSpeed);
    void restartBackingForPhrase(judgeRef.current.phraseIndex, nextSpeed, 'speed');
  }, [accumulateBarsBeforeSpeedChange, restartBackingForPhrase]);

  const handleSpeedUp = useCallback((): void => {
    const oldSpeed = practiceSpeedPercentRef.current;
    const nextSpeed = stepDefensePracticeSpeedPercent(oldSpeed, 1);
    if (nextSpeed === oldSpeed) return;
    accumulateBarsBeforeSpeedChange(oldSpeed);
    setPracticeSpeedPercent(nextSpeed);
    void restartBackingForPhrase(judgeRef.current.phraseIndex, nextSpeed, 'speed');
  }, [accumulateBarsBeforeSpeedChange, restartBackingForPhrase]);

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
    resetCurrentPhraseLoopCounters();

    const weakQueue = isWeakReviewRef.current ? weakReviewQueueRef.current : null;
    const nextIndex = weakQueue
      ? weakQueue.items[weakReviewCursorRef.current + 1]?.phraseIndex
      : nextPhraseIndex(stage.phrases, phraseIndex);
    if (nextIndex != null) {
      const preloadUrls = resolveDefensePhrasePreloadUrls(stage, [nextIndex]);
      if (preloadUrls.length > 0) {
        void defenseBackingDeck.preload(preloadUrls);
      }
      const nextPhrase = stage.phrases[nextIndex];
      if (nextPhrase) {
        const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
        void defenseBackingDeck.preparePhraseBacking(stage, nextPhrase, ratio).catch(() => undefined);
      }
    }
  }, [stage, applyImmediatePhraseSwitch, resetCurrentPhraseLoopCounters]);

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
      activePhrasesRef.current,
      stage.requiredCompletionCount,
      judgeRef.current,
      pitchClass,
      stage.answerLayout == null ? sequential : stage.answerLayout === 'horizontal_ordered',
      stage.attackTrigger,
      autoAdvance,
      stage.playStyle,
      !isTensionQuestion && stage.playRootOnChordChange,
      preserveClearedStateOnPendingSwitch,
      stage.answerLayout != null,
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
    if (evaluation.nextState === judgeRef.current) {
      const attempt = questionAttemptRef.current;
      if (attempt) {
        const currentJudge = judgeRef.current;
        const chord = activePhrasesRef.current[currentJudge.phraseIndex]?.chords[currentJudge.chordIndex];
        if (isDefenseQuestionMiss(chord, currentJudge, pitchClass)) attempt.missCount += 1;
      }
      return;
    }
    if (stage.questionDrill && evaluation.phraseCompleted) finishQuestionAttempt();

    judgeRef.current = evaluation.nextState;
    setJudgeSnapshot(evaluation.nextState);
    if (voiceSequential && effectiveInputMethod === 'voice') {
      lastVoiceAcceptedAtMsRef.current = domTimeStampMs ?? performance.now();
    }

    if (evaluation.phraseCompleted && isTutorialSession && !tutorialPhraseSucceededRef.current) {
      tutorialPhraseSucceededRef.current = true;
      onTutorialPhraseSucceededRef.current?.();
    }

    if (stage.questionDrill && isWeakReviewRef.current) {
      if (!evaluation.phraseCompleted) return;
      const review = drillRunRef.current;
      const cursor = weakReviewCursorRef.current + 1;
      if (!review || cursor >= review.items.length) {
        finishWeakReview();
      } else {
        weakReviewCursorRef.current = cursor;
        hudRef.current.weakReviewRemaining = review.items.length - cursor;
        applyDrillRun({ ...review, cursor });
      }
      return;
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

    if (
      (runtime.awaitingEndlessChoice || (runtime.result as DefenseGameResult) === 'clear')
      && !practiceMode
      && !isTutorialSession
      && !isWeakReviewRef.current
      && !mainRunLoopLogsFrozenRef.current
    ) {
      recordCurrentPhraseLoop(evaluation.pendingSwitch);
      mainRunLoopLogsFrozenRef.current = true;
    }

    if (runtime.awaitingEndlessChoice) {
      if (!stage.questionDrill && !isTutorialSession && !practiceMode && evaluation.pendingSwitch) {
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
    if (runtime.result !== 'playing') {
      return;
    }

    const drill = drillRunRef.current;
    if (drill && !isWeakReviewRef.current && !isTutorialSession && !practiceMode && evaluation.phraseCompleted && evaluation.pendingSwitch) {
      const cursor = drill.cursor + 1;
      if (!stage.questionDrill && cursor >= drill.items.length && !runtime.endlessMode) {
        hudRef.current.coverageCompleted = drill.items.length;
        if (useCallResponseTierRecording) runtime.awaitingEndlessChoice = true;
        else runtime.result = 'clear';
        return;
      }
      if (cursor >= drill.items.length) {
        const fresh = stage.questionDrill ? repeatDefenseQuestionBag(drill) : createDefenseVoicingDrillRun(stage);
        if (fresh) applyDrillRun(fresh);
      } else {
        applyDrillRun({ ...drill, cursor });
      }
      resetCurrentPhraseLoopCounters();
      beginQuestionAttempt();
      return;
    }

    if (!isTutorialSession && !practiceMode && evaluation.pendingSwitch) {
      const activeWeakQueue = isWeakReviewRef.current ? weakReviewQueueRef.current : null;
      let targetNextIndex: number;
      if (activeWeakQueue != null) {
        // 伴奏切替の確定前に次の完了が来ても、復習の位置・残件数を進めない（iOS と同じ切替待ちガード）。
        // ここで進めると、判定中のフレーズとキュー位置がずれて最後の復習を弾かずに完了してしまう。
        const decision = resolveDefenseWeakReviewAdvance({
          queueLength: activeWeakQueue.items.length,
          cursor: weakReviewCursorRef.current,
          waitsForBackingSwitch: !isSharedProgressionStage && !isSeparateTracksStage && !isChordVoicingStage,
          backingSwitchPending: scheduledNextPhraseIndexRef.current !== null
            || pendingCallResponseSwitchRef.current !== null,
        });
        if (decision.kind === 'wait_for_backing_switch') {
          return;
        }
        if (decision.kind === 'finish') {
          finishWeakReview();
          return;
        }
        const nextCursor = decision.nextCursor;
        weakReviewCursorRef.current = nextCursor;
        hudRef.current.weakReviewRemaining = activeWeakQueue.items.length - nextCursor;
        if (isChordVoicingStage && voicingKeyStateRef.current != null) {
          const nextKeyState: DefenseVoicingKeyState = {
            ...voicingKeyStateRef.current,
            index: nextCursor,
          };
          voicingKeyStateRef.current = nextKeyState;
          setVoicingKeyState(nextKeyState);
          judgeRef.current = createInitialPhraseJudgeState(0);
          setJudgeSnapshot(judgeRef.current);
          return;
        }
        targetNextIndex = activeWeakQueue.items[nextCursor]?.phraseIndex ?? 0;
      } else {
        recordCurrentPhraseLoop(true);
        if (isChordVoicingStage && voicingKeyStateRef.current != null) {
          const nextKeyState = advanceVoicingKey(voicingKeyStateRef.current);
          voicingKeyStateRef.current = nextKeyState;
          setVoicingKeyState(nextKeyState);
          judgeRef.current = createInitialPhraseJudgeState(0);
          setJudgeSnapshot(judgeRef.current);
          resetCurrentPhraseLoopCounters();
          return;
        }
        targetNextIndex = nextPhraseIndex(stage.phrases, judgeRef.current.phraseIndex);
      }

      const nextIndex = targetNextIndex;
      const nextPhrase = stage.phrases[nextIndex];
      if (!nextPhrase) {
        if (activeWeakQueue != null) {
          finishWeakReview();
        }
        return;
      }

      if (isSeparateTracksStage) {
        applyImmediatePhraseSwitch(nextIndex);
        resetCurrentPhraseLoopCounters();
        separateTracksRequestRevisionRef.current += 1;
        defenseSeparateTracksDeck.requestPhrase(
          nextIndex,
          separateTracksRequestRevisionRef.current,
        );
      } else if (isSharedProgressionStage) {
        applyImmediatePhraseSwitch(nextIndex);
        resetCurrentPhraseLoopCounters();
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
    isTensionQuestion,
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
    finishWeakReview,
    recordCurrentPhraseLoop,
    resetCurrentPhraseLoopCounters,
    applyDrillRun,
    beginQuestionAttempt,
    finishQuestionAttempt,
    useCallResponseTierRecording,
  ]);

  const handlePianoKeyDown = useCallback((midiNote: number) => {
    if (isTutorialSession && effectiveInputMethod !== 'touch') return;
    markAudioUserInteraction();
    const velocity = Math.round((settings.midiVolume ?? 0.8) * 100);
    void playNote(midiNote, velocity);
    handleNoteOn(midiNote, false);
  }, [handleNoteOn, isTutorialSession, effectiveInputMethod, settings.midiVolume]);

  const handleNoteOnRef = useRef(handleNoteOn);
  handleNoteOnRef.current = handleNoteOn;

  const handlePianoKeyUp = useCallback((midiNote: number) => {
    void stopNote(midiNote);
  }, []);

  const handleMidiDeviceChange = useCallback((deviceId: string | null) => {
    updateSettings({ selectedMidiDevice: deviceId });
  }, [updateSettings]);

  const {
    connectionStatus: standaloneInputStatus,
    setExpectedPitchCandidates: setStandaloneExpectedPitchCandidates,
  } = useStandaloneNoteInput({
    enabled: !isTutorialSession
      || effectiveInputMethod === 'midi'
      || effectiveInputMethod === 'voice',
    inputMethod: effectiveInputMethod,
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
  const voiceNoteHeard = useVoiceNoteHeard();
  const startInputReady = effectiveInputMethod !== 'voice'
    || (standaloneInputStatus === 'ready' && voiceNoteHeard);

  useEffect(() => {
    setStandaloneExpectedPitchCandidates(voiceExpectedPitchCandidates);
  }, [setStandaloneExpectedPitchCandidates, voiceExpectedPitchCandidates]);

  useEffect(() => (
    () => {
      setStandaloneExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    }
  ), [setStandaloneExpectedPitchCandidates]);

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

  const enterCountdownOrBlockAudio = useCallback(async (loadGen: number): Promise<boolean> => {
    const state = await ensureDefensePlaybackAudioRunning();
    if (audioLoadGenRef.current !== loadGen) return false;
    if (resolveDefensePlaybackGate(state) !== 'ready') {
      pendingBeginAfterUnlockRef.current = false;
      phaseRef.current = 'audioBlocked';
      setPhase('audioBlocked');
      return false;
    }
    return true;
  }, []);

  const startCountdownPhase = useCallback((): void => {
    phaseRef.current = 'countdown';
    setPhase('countdown');
    setCountdownSec(defenseStartCountdownDisplaySec(DEFENSE_START_COUNTDOWN_SEC));
    setRunId((id) => id + 1);
  }, []);

  const retryPlaybackUnlock = useCallback((): void => {
    if (playbackUnlockInFlightRef.current) return;
    playbackUnlockInFlightRef.current = true;
    markAudioUserInteraction();
    unlockDefensePlaybackAudio();
    const loadGen = audioLoadGenRef.current;
    void (async () => {
      try {
        const ready = await enterCountdownOrBlockAudio(loadGen);
        if (!ready || audioLoadGenRef.current !== loadGen) return;
        if (pendingBeginAfterUnlockRef.current) {
          beginPlayRef.current();
          return;
        }
        startCountdownPhase();
      } finally {
        playbackUnlockInFlightRef.current = false;
      }
    })();
  }, [enterCountdownOrBlockAudio, startCountdownPhase]);

  const prepareAndStartCountdown = useCallback((): void => {
    if (effectiveInputMethod === 'voice' && !getVoiceInputRuntimeStatus().noteHeard) {
      return;
    }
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
      unlockDefensePlaybackAudio();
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
        if (!(await enterCountdownOrBlockAudio(loadGen))) return;
        startCountdownPhase();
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
        if (!(await enterCountdownOrBlockAudio(loadGen))) return;
        startCountdownPhase();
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
      if (!(await enterCountdownOrBlockAudio(loadGen))) return;
      startCountdownPhase();
    })();
  }, [
    stage,
    isTutorialSession,
    isSharedProgressionStage,
    isSeparateTracksStage,
    useCallResponseTierRecording,
    enterCountdownOrBlockAudio,
    startCountdownPhase,
    effectiveInputMethod,
  ]);

  useEffect(() => {
    if (isTutorialSession || qaHookRef) {
      prepareAndStartCountdown();
    } else {
      phaseRef.current = 'ready';
      setPhase('ready');
    }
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
  }, [prepareAndStartCountdown, isSharedProgressionStage, isSeparateTracksStage, tutorialConcertMidis, isTutorialSession, qaHookRef, voiceNoteHeard]);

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
    const freshDrill = createDefenseVoicingDrillRun(stage);
    if (freshDrill) {
      applyDrillRun(nextMode ? { ...freshDrill, items: defenseVoicingDrillPracticeItems(stage), cursor: 0 } : freshDrill);
    } else {
      drillRunRef.current = null;
      setDrillRun(null);
    }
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

    isWeakReviewRef.current = false;
    weakReviewQueueRef.current = null;
    weakReviewCursorRef.current = 0;
    questionAttemptRef.current = null;
    weakQuestionLog.clear();
    frozenWeakQuestionItemsRef.current = null;
    phraseLoopLogsRef.current = [];
    mainRunLoopLogsFrozenRef.current = false;
    currentPhraseLoggedRef.current = false;
    currentCallResponseMaxLoopsRef.current = 1;
    phraseStartedAtElapsedSecRef.current = 0;
    phraseAccumulatedBarsRef.current = 0;
    loopLogsPersistedRef.current = false;
    weakReviewCompletedRef.current = false;

    setIsWeakReview(false);
    setWeakReviewCompleted(false);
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
    unlockDefensePlaybackAudio();
    if (audioPlan.shouldResumeBackingDeck) {
      defenseBackingDeck.resume();
    }
    if (audioPlan.shouldReprepare) {
      prepareAndStartCountdown();
    } else {
      const firstPhrase = stage.phrases[0];
      pendingPlaybackRef.current = !isSharedProgressionStage && !isSeparateTracksStage && firstPhrase
        ? defenseBackingDeck.getCachedPhraseBacking(stage, firstPhrase, ratio)
        : null;
      if (resolveDefensePlaybackGate(getDefensePlaybackAudioState()) !== 'ready') {
        pendingBeginAfterUnlockRef.current = false;
        phaseRef.current = 'audioBlocked';
        setPhase('audioBlocked');
      } else {
        startCountdownPhase();
      }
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
    applyDrillRun,
    weakQuestionLog,
    startCountdownPhase,
  ]);

  const startWeakReview = useCallback((queue: DefenseWeakReviewQueue): void => {
    const questionConfig = stage.questionDrill;
    if (isTutorialSession || (!questionConfig && drillRunRef.current)) return;
    const questionReviewRun: DefenseVoicingDrillRun | null = questionConfig ? {
      config: questionConfig,
      items: queue.items.flatMap((item) => item.questionIndex == null ? [] : [{ kind: 'chord' as const, index: item.questionIndex }]),
      cursor: 0,
    } : null;
    if (questionReviewRun && questionReviewRun.items.length !== queue.items.length) return;
    const firstItem = queue.items[0];
    if (!firstItem) return;

    runGenerationRef.current += 1;
    backingRestartGenerationRef.current += 1;
    audioLoadGenRef.current += 1;
    sharedProgressionRequestRevisionRef.current = 0;
    separateTracksRequestRevisionRef.current = 0;
    practiceModeRef.current = false;
    isWeakReviewRef.current = true;
    weakReviewQueueRef.current = queue;
    weakReviewCursorRef.current = 0;
    questionAttemptRef.current = null;
    pauseBackingForResult();

    const initialPhraseIndex = queue.playStyle === 'chord_voicing' ? 0 : firstItem.phraseIndex;
    const reviewVoicingKeys = queue.items
      .map((item) => item.voicingKey)
      .filter((key): key is MajorKey => key != null && isDefenseMajorKey(key));
    const voicingOverride: DefenseVoicingKeyState | null = isChordVoicingStage && reviewVoicingKeys.length > 0
      ? { mode: 'order', keys: reviewVoicingKeys, index: 0 }
      : null;

    const snapshot = createDefenseRestartSnapshot({
      stage,
      effectiveDifficulty,
      practiceMode: false,
      tutorialOptions: null,
      weakReviewMode: true,
      initialPhraseIndex,
      voicingKeyStateOverride: voicingOverride,
      weakReviewTotal: queue.items.length,
      isEnglishCopy: isEnglishCopyRef.current,
    });

    runtimeRef.current = snapshot.runtime;
    hudRef.current = snapshot.hud;
    judgeRef.current = snapshot.judge;
    voicingKeyStateRef.current = snapshot.voicingKeyState;
    if (questionReviewRun) applyDrillRun(questionReviewRun);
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

    phraseLoopLogsRef.current = [];
    mainRunLoopLogsFrozenRef.current = true;
    currentPhraseLoggedRef.current = false;
    currentCallResponseMaxLoopsRef.current = 1;
    phraseStartedAtElapsedSecRef.current = 0;
    phraseAccumulatedBarsRef.current = 0;
    loopLogsPersistedRef.current = false;
    weakReviewCompletedRef.current = false;

    setIsWeakReview(true);
    setWeakReviewCompleted(false);
    setVoicingKeyState(snapshot.voicingKeyState);
    setJudgeSnapshot(snapshot.judge);
    setFinalStats(null);
    setShowEndlessModal(false);
    setElapsedInt(0);
    setProgressionActiveIndex(-1);
    setBackingPhraseIndex(initialPhraseIndex);
    setIsSettingsOpen(false);

    const ratio = defensePracticeSpeedRatio(practiceSpeedPercentRef.current);
    const audioPlan = resolveDefenseRestartAudioPlan({
      preparedAudio: preparedAudioRef.current,
      isSharedProgressionStage,
      isSeparateTracksStage,
      preparedRatio: preparedRatioRef.current,
      nextRatio: ratio,
    });
    unlockDefensePlaybackAudio();
    if (audioPlan.shouldResumeBackingDeck) {
      defenseBackingDeck.resume();
    }
    if (audioPlan.shouldReprepare) {
      prepareAndStartCountdown();
    } else {
      const initialPhrase = stage.phrases[initialPhraseIndex];
      pendingPlaybackRef.current = !isSharedProgressionStage && !isSeparateTracksStage && initialPhrase
        ? defenseBackingDeck.getCachedPhraseBacking(stage, initialPhrase, ratio)
        : null;
      if (resolveDefensePlaybackGate(getDefensePlaybackAudioState()) !== 'ready') {
        pendingBeginAfterUnlockRef.current = false;
        phaseRef.current = 'audioBlocked';
        setPhase('audioBlocked');
      } else {
        startCountdownPhase();
      }
    }
  }, [
    isTutorialSession,
    pauseBackingForResult,
    isChordVoicingStage,
    stage,
    effectiveDifficulty,
    isSharedProgressionStage,
    isSeparateTracksStage,
    prepareAndStartCountdown,
    applyDrillRun,
    startCountdownPhase,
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
    if (phase === 'ready' || phase === 'loading' || phase === 'loadError' || phase === 'audioBlocked') return undefined;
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
            updateCallResponseDisplay(snapshot.cue, snapshot.listenMeasure, snapshot.listenBeat);
            runtime.danceBeatPhase = snapshot.danceBeatPhase;
            const prevLoopIndex = lastCallResponseLoopIndexRef.current;
            if (
              snapshot.loopIndex > prevLoopIndex
              && !judgeRef.current.pendingSwitch
              && pendingCallResponseSwitchRef.current === null
            ) {
              if (
                !practiceMode
                && !isWeakReviewRef.current
                && !runtime.endlessMode
                && !mainRunLoopLogsFrozenRef.current
              ) {
                currentCallResponseMaxLoopsRef.current = Math.max(
                  currentCallResponseMaxLoopsRef.current,
                  snapshot.loopIndex + 1,
                );
              }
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

        if (!runtime.awaitingEndlessChoice && !(stage.questionDrill && isWeakReviewRef.current)) {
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
          void freezeMainRunLoopLogs();
          if (clearCommitPromiseRef.current) {
            void clearCommitPromiseRef.current.then(() => {
              if (runGenerationRef.current !== capturedRunGen) return;
              persistFrozenLoopLogsIfNeeded('clear', playRecordIdRef.current);
            });
          } else {
            persistFrozenLoopLogsIfNeeded('clear', playRecordIdRef.current);
          }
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
          const nextActiveIndex = resolveDefenseProgressionActiveIndexFromPrevious(
            hudProgressionChords,
            progressionActiveIndexRef.current,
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
      hud.targetEnemiesDefeated = runtime.targetEnemiesDefeated > 0 && !practiceMode && !isWeakReviewRef.current && !runtime.coverageClearOnly
        ? runtime.targetEnemiesDefeated
        : 0;
      hud.enemiesDefeated = runtime.enemiesDefeated;
      hud.coverageCompleted = runtime.coverageClearOnly && !runtime.endlessMode
        ? (runtime.awaitingEndlessChoice || runtime.result === 'clear'
          ? drillRunRef.current?.items.length ?? 0
          : drillRunRef.current?.cursor ?? 0)
        : null;
      hud.coverageTotal = runtime.coverageClearOnly && !runtime.endlessMode ? (drillRunRef.current?.items.length ?? 0) : null;
      hud.wave = practiceMode || isWeakReviewRef.current ? 0 : runtime.waveIndex + 1;
      hud.endlessMode = runtime.endlessMode;
      const activeWeakQueue = isWeakReviewRef.current ? weakReviewQueueRef.current : null;
      hud.weakReviewTotal = activeWeakQueue ? activeWeakQueue.items.length : null;
      hud.weakReviewRemaining = activeWeakQueue
        ? Math.max(0, activeWeakQueue.items.length - weakReviewCursorRef.current)
        : null;
      hud.isEnglishCopy = isEnglishCopyRef.current;
      const forceDefenseCanvasDraw = lastCanvasDrawMsRef.current <= 0;
      const skipCanvasDraw = recordingLightweightRef.current
        && shouldSkipCanvasDrawForInterval(
          lastCanvasDrawMsRef.current,
          now,
          BATTLE_LIGHTWEIGHT_DRAW_INTERVAL_MS,
          forceDefenseCanvasDraw,
        );
      if (!skipCanvasDraw) {
        canvasRef.current?.draw(runtime, hudRef.current);
        lastCanvasDrawMsRef.current = now;
      }

      if (runtime.result !== 'playing' && !runtime.awaitingEndlessChoice) {
        if (isWeakReviewRef.current) {
          rafRef.current = null;
          return;
        }
        const result = runtime.result;
        if (!finalStatsCommittedRef.current) {
          finalStatsCommittedRef.current = true;
          pauseBackingForResult();
          const enteredEndless = runtime.endlessMode;
          const finalSurviveSec = Math.floor(runtime.elapsedSec);
          const finalDefeated = runtime.enemiesDefeated;
          const weakPhrases = freezeMainRunLoopLogs();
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
            persistFrozenLoopLogsIfNeeded(
              enteredEndless ? 'clear' : result,
              playRecordIdRef.current,
            );
            setFinalStats({
              result,
              surviveSec: finalSurviveSec,
              enemiesDefeated: finalDefeated,
              starRank: confirmedStarRankRef.current ?? undefined,
              enteredEndless,
              improvedEndlessBest,
              weakPhrases,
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
    updateCallResponseDisplay,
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
    freezeMainRunLoopLogs,
    persistFrozenLoopLogsIfNeeded,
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
    if (orderedAnswer) {
      applySequentialSurvivalVoicingHints(overlay, keyboardHints, keyboardHintOpacity);
      return;
    }
    applySurvivalVoicingHintsWithOpacity(
      overlay,
      keyboardHints.pendingMidis.map((midi) => Math.round(midi)),
      keyboardHints.completedMidis.map((midi) => Math.round(midi)),
      keyboardHintOpacity,
    );
  }, [keyboardHints, showTargetHints, keyboardHintOpacity, orderedAnswer]);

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
        if (phaseRef.current !== 'playing' || runtime.coverageClearOnly) return;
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
        if (!runtime.endlessPromptEnabled || runtime.practiceMode || runtime.coverageClearOnly) return;
        runtime.enemiesDefeated = Math.max(runtime.enemiesDefeated, runtime.targetEnemiesDefeated);
        runtime.awaitingEndlessChoice = true;
      },
      seedWeakPhraseLoops: () => {
        if (practiceModeRef.current || isTutorialSession || isWeakReviewRef.current) return;
        const p0 = stage.phrases[0];
        const p1 = stage.phrases[1];
        const p2 = stage.phrases[2];
        const p3 = stage.phrases[3];
        const makeSeedEntry = (
          phrase: typeof p0,
          index: number,
          loopsTaken: number,
          switched: boolean,
        ): DefensePhraseLoopLogEntry => ({
          phraseId: phrase?.id ?? `qa-phrase-${index + 1}`,
          phraseIndex: index,
          label: resolveDefensePhraseDisplayLabel({
            playStyle: stage.playStyle,
            phraseTitle: phrase?.title ?? `QA Phrase ${index + 1}`,
            phraseIndex: index,
            voicingKey: null,
            isEnglish: isEnglishCopyRef.current,
          }),
          voicingKey: null,
          loopsTaken,
          switched,
        });
        phraseLoopLogsRef.current = [
          makeSeedEntry(p0, 0, 2, true),
          makeSeedEntry(p1, 1, 3, true),
          makeSeedEntry(p2, 2, 5, true),
          makeSeedEntry(p3, 3, 3, false),
        ];
        mainRunLoopLogsFrozenRef.current = false;
        currentPhraseLoggedRef.current = true;
      },
      completeCurrentPhrase: () => {
        if (phaseRef.current !== 'playing' || runtimeRef.current.result !== 'playing') {
          return false;
        }
        const startPhraseIndex = judgeRef.current.phraseIndex;
        const startVoicingIndex = voicingKeyStateRef.current?.index ?? -1;
        const startRunGen = runGenerationRef.current;
        let acceptedAny = false;
        for (let step = 0; step < 128; step += 1) {
          if (
            phaseRef.current !== 'playing'
            || runtimeRef.current.result !== 'playing'
            || runGenerationRef.current !== startRunGen
            || weakReviewCompletedRef.current
          ) {
            break;
          }
          if (
            judgeRef.current.phraseIndex !== startPhraseIndex
            || (voicingKeyStateRef.current?.index ?? -1) !== startVoicingIndex
          ) {
            break;
          }
          const hints = getDefensePhraseKeyboardHints(
            activePhrasesRef.current,
            judgeRef.current,
            false,
          );
          const nextMidi = hints.nextMidi ?? hints.pendingMidis[0];
          if (nextMidi === undefined) {
            break;
          }
          const prevJudge = judgeRef.current;
          handleNoteOnRef.current(nextMidi, false);
          if (judgeRef.current === prevJudge) {
            break;
          }
          acceptedAny = true;
        }
        return acceptedAny;
      },
      pressNote: (midiNote: number) => {
        if (phaseRef.current !== 'playing' || runtimeRef.current.result !== 'playing') {
          return false;
        }
        const prevJudge = judgeRef.current;
        handleNoteOnRef.current(midiNote, false);
        return judgeRef.current !== prevJudge;
      },
      completeWeakReview: () => {
        if (!isWeakReviewRef.current || phaseRef.current !== 'playing') return;
        finishWeakReviewRef.current();
      },
      simulateEnemyHit: () => {
        const runtime = runtimeRef.current;
        if (phaseRef.current !== 'playing' || runtime.result !== 'playing') return;
        const enemy = runtime.enemies[0];
        if (!enemy) return;
        if (!enemy.active) {
          enemy.active = true;
          runtime.activeEnemyCount += 1;
        }
        enemy.x = runtime.playerX + 10;
        enemy.attackRangePx = Math.max(enemy.attackRangePx, 48);
        enemy.damage = Math.max(1, enemy.damage);
        enemy.lastAttackAt = runtime.elapsedSec - 1;
        enemy.attackHitPending = true;
        runtime.enemyBehavior = 'approach';
        updateDefenseEnemies(runtime, 0);
      },
      getSnapshot: () => {
        const runtime = runtimeRef.current;
        const reportedPhase = weakReviewCompletedRef.current
          ? 'result'
          : finalStatsRef.current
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
          isWeakReview: isWeakReviewRef.current,
          weakReviewRemaining: hudRef.current.weakReviewRemaining ?? null,
          weakReviewTotal: hudRef.current.weakReviewTotal ?? null,
          weakReviewCompleted: weakReviewCompletedRef.current,
          weakPhraseCount: finalStatsRef.current?.weakPhrases.length ?? 0,
          playerHp: runtime.playerHp,
          playerMaxHp: runtime.playerMaxHp,
          judgePhraseIndex: judgeRef.current.phraseIndex,
          backingSwitchPending: scheduledNextPhraseIndexRef.current !== null
            || pendingCallResponseSwitchRef.current !== null,
        };
      },
    };
    return () => {
      qaHookRef.current = null;
    };
  }, [qaHookRef, onQaMount, isSeparateTracksStage, isSharedProgressionStage, isTutorialSession, stage.phrases, stage.playStyle]);

  return (
    <div className="defense-game-screen relative h-[100dvh] overflow-hidden bg-slate-950 text-white">
      {showEndlessModal && (
        <DefenseEndlessContinueModal
          isEnglishCopy={isEnglishCopy}
          locale={audienceLocale}
          starRankLabel={formatDefenseStarRank(confirmedStarRank)}
          onContinueEndless={continueIntoEndless}
          onFinish={finishAfterClearWithoutEndless}
        />
      )}
      <DefenseCanvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {!isTensionQuestion && progressionChips.length > 0 && (
        <div
          className="pointer-events-none absolute left-0 right-0 z-20"
          style={{ top: DEFENSE_HUD_HEIGHT_PX + 4 }}
        >
          <DefenseChordProgressionHud chips={progressionChips} />
        </div>
      )}

      {isTensionQuestion && !tutorialStaffDisplay ? (
        <p className="pointer-events-none absolute left-1/2 top-[44%] z-20 -translate-x-1/2 text-4xl font-bold text-white">
          {currentPhrase?.chords[judgeSnapshot.chordIndex]?.chordName}
        </p>
      ) : tutorialStaffDisplay || (currentPhrase && currentPhrase.chords.length > 0) ? (
        <div
          className={usesCallResponseDisplay
            ? 'defense-call-response-score pointer-events-none absolute left-1/2 top-[44%] z-20 w-[min(720px,82vw)] -translate-x-1/2 -translate-y-1/2'
            : 'pointer-events-none absolute left-1/2 top-[44%] z-20 w-[min(720px,82vw)] -translate-x-1/2 -translate-y-1/2'}
          data-defense-call-response-score
          data-listen-bar={listenMeasure ?? undefined}
          data-listen-measure={listenChord?.measureNumber}
        >
          {tutorialStaffDisplay ? (
            <DefenseTutorialStaff
              groups={tutorialStaffDisplay.groups}
              keyFifths={phraseKeyFifths}
              clef={tutorialClef}
              activeGroupId={tutorialStaffDisplay.activeGroupId}
              correctPitchClassesByGroupId={tutorialStaffDisplay.correctPitchClassesByGroupId}
            />
          ) : (
            <DefensePhraseStaff
              chord={listenMeasure === null ? currentPhrase?.chords[judgeSnapshot.chordIndex] ?? null : listenChord}
              showEmptyMeasure={listenMeasure !== null}
              keyFifths={phraseKeyFifths}
              staffLayout={stage.staffLayout}
              answerLayout={stage.answerLayout}
              correctNoteIndices={listenMeasure === null ? judgeSnapshot.correctNoteIndices : LISTEN_NOTE_INDICES}
              revealedNoteIndices={listenMeasure === null ? judgeSnapshot.revealedNoteIndices : LISTEN_NOTE_INDICES}
              targetStepIndex={listenMeasure === null ? judgeSnapshot.targetStepIndex : -1}
              showTargetHints={showTargetHints}
              unpressedNoteOpacity={staffHintOpacity}
            />
          )}
          {visibleCallResponse && (
            <div
              className="defense-call-response-cue absolute left-1/2 top-full mt-2 flex -translate-x-1/2 items-center gap-2.5"
              data-defense-call-response-cue={visibleCallResponse.cue}
            >
              <span className="defense-call-response-spacer h-11 w-11 shrink-0" aria-hidden />
              <span
                className={
                  visibleCallResponse.cue === 'listen'
                    ? 'defense-call-response-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-cyan-300 bg-cyan-950/95 px-5 py-1.5 text-lg font-black leading-none tracking-wide text-cyan-100 shadow-[0_0_20px_rgba(34,211,238,0.45)] sm:text-xl'
                    : 'defense-call-response-pill inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border-2 border-emerald-200 bg-emerald-600/95 px-5 py-1.5 text-lg font-black leading-none tracking-wide text-white shadow-[0_0_22px_rgba(52,211,153,0.65)] sm:text-xl'
                }
              >
                {visibleCallResponse.cue === 'listen' ? (
                  <svg
                    className="h-4 w-4 shrink-0 sm:h-5 sm:w-5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                    <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                  </svg>
                ) : (
                  <svg
                    className="h-4 w-4 shrink-0 sm:h-5 sm:w-5"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                    aria-hidden
                  >
                    <path d="M8 5.14v14l11-7-11-7z" />
                  </svg>
                )}
                <span>{visibleCallResponse.cue === 'listen' ? 'Listen!' : 'Play!'}</span>
              </span>
              <span className="defense-call-response-count flex h-11 w-11 shrink-0 items-center justify-center">
                {visibleCallResponse.beat !== null && (
                  <span
                    className="defense-call-response-count-badge flex h-full w-full items-center justify-center rounded-full border-2 border-amber-300 bg-slate-950/95 text-2xl font-black leading-none tabular-nums text-amber-200 shadow-[0_0_16px_rgba(251,191,36,0.55)] sm:text-3xl"
                    data-listen-beat={visibleCallResponse.beat}
                    aria-hidden
                  >
                    {visibleCallResponse.beat}
                  </span>
                )}
              </span>
            </div>
          )}
        </div>
      ) : null}

      {phase === 'ready' && !isTutorialSession ? (
        <GameStartPanel
          title={localizedStageTitle}
          practiceMode={practiceMode}
          canChangePracticeMode
          onPracticeModeChange={onApplyPracticeModeAndRestart}
          startLabel="START"
          startDisabled={!startInputReady}
          onStart={() => {
            if (!practiceMode) {
              onPerformanceStart?.();
            }
            prepareAndStartCountdown();
          }}
          onBack={onExit}
          backLabel={t('controls.back')}
          midiDeviceId={settings.selectedMidiDevice}
          onMidiDeviceChange={(deviceId) => {
            updateSettings({ selectedMidiDevice: deviceId });
          }}
          isMidiConnected={false}
          isEnglishCopy={isEnglishCopy}
          locale={audienceLocale}
        />
      ) : null}

      {phase === 'loading' && (
        <p className="pointer-events-none absolute bottom-[96px] left-1/2 z-30 -translate-x-1/2 text-xs text-slate-400">
          {t('defense.loadingBacking')}
        </p>
      )}

      {phase === 'loadError' && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/60 px-6">
          <p className="text-center text-sm text-slate-200">
            {t('defense.backingLoadFailed')}
          </p>
          <button
            type="button"
            className="rounded-md bg-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-600"
            onClick={() => restartInPlace()}
          >
            {t('controls.retry')}
          </button>
        </div>
      )}

      {phase === 'audioBlocked' && (
        <div className="pointer-events-auto absolute inset-0 z-40 flex flex-col items-center justify-center gap-4 bg-black/60 px-6">
          <button
            type="button"
            className="rounded-md bg-slate-700 px-4 py-2 text-sm text-white hover:bg-slate-600"
            onClick={retryPlaybackUnlock}
          >
            {t('defense.tapToStartAudio')}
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
            phraseIndex={drillRun?.cursor ?? voicingKeyState?.index ?? judgeSnapshot.phraseIndex}
            phraseCount={drillRun?.items.length ?? (isChordVoicingStage ? (voicingKeyState?.keys.length ?? 1) : stage.phrases.length)}
            stepLabel={isTensionQuestion ? undefined : activeVoicingKey ?? undefined}
            isEnglishCopy={isEnglishCopy}
            locale={audienceLocale}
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
              locale={audienceLocale}
              onSpeedDown={handleSpeedDown}
              onSpeedUp={handleSpeedUp}
              disabled={phase !== 'playing'}
            />
          ) : null}
          <DefenseOctaveStepper
            octaveShift={settings.notationOctaveShift}
            isEnglishCopy={isEnglishCopy}
            locale={audienceLocale}
            onOctaveDown={handleOctaveDown}
            onOctaveUp={handleOctaveUp}
            disabled={phase !== 'playing'}
          />
          <button
            type="button"
            className="rounded border border-white/15 bg-slate-950/75 px-3 py-2 text-sm font-black text-slate-100"
            onClick={() => setIsSettingsOpen(true)}
          >
            {t('controls.settings')}
          </button>
          <button
            type="button"
            className="rounded border border-white/15 bg-slate-950/75 px-3 py-2 text-sm font-black text-slate-100"
            onClick={onExit}
          >
            {t('controls.back')}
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
          practiceRunMode={isWeakReview ? undefined : {
            practiceMode,
            onApplyPracticeModeAndRestart: (nextMode) => restartInPlace(nextMode),
          }}
          showRecordingLightweightOption
        />
      ) : null}

      {weakReviewCompleted && weakReviewQueueRef.current && !suppressResultScreen ? (
        <WeakReviewCompleteOverlay
          subtitle={localizedStageTitle}
          summaryText={
            stage.questionDrill ? t('defense.reviewedWeakQuestions', { count: weakReviewQueueRef.current.items.length }) : t('defense.reviewedWeakPhrases', { count: weakReviewQueueRef.current.items.length })
          }
          isEnglishCopy={isEnglishCopy}
          onRetry={() => {
            const queue = weakReviewQueueRef.current;
            if (queue) {
              startWeakReview(queue);
            }
          }}
          onFinish={onResultBack ?? onExit}
        />
      ) : finalStats && !suppressResultScreen ? (
        <DefenseResult
          result={finalStats.result}
          stageId={stage.id}
          stageTitle={localizedStageTitle}
          practiceMode={practiceMode}
          surviveSec={finalStats.surviveSec}
          enemiesDefeated={finalStats.enemiesDefeated}
          starRank={finalStats.starRank}
          enteredEndless={finalStats.enteredEndless}
          improvedEndlessBest={finalStats.improvedEndlessBest}
          skipStageClearPersist={useCallResponseTierRecording}
          backLabel={resultBackLabel}
          isEnglishCopy={isEnglishCopy}
          locale={audienceLocale}
          weakPhrases={practiceMode ? [] : finalStats.weakPhrases}
          weakQuestions={stage.questionDrill != null}
          onStartWeakReview={
            !practiceMode && !stage.voicingDrill && finalStats.weakPhrases.length > 0
              ? () => {
                const queue = stage.questionDrill
                  ? buildDefenseQuestionWeakQueue(stage, finalStats.weakPhrases)
                  : buildDefenseWeakReviewQueue(stage, finalStats.weakPhrases);
                if (queue) {
                  startWeakReview(queue);
                }
              }
              : undefined
          }
          onRetry={() => restartInPlace()}
          onBack={onResultBack ?? onExit}
          nextStepLabel={resultNextStepLabel}
          onNextStep={onResultNextStep}
        />
      ) : null}
    </div>
  );
};
