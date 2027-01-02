import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useQuestCompleteJingleOnStageClear, useGameOverJingleOnGameOver } from '@/hooks/useQuestCompleteJingle';
import EarTrainingSettingsModal from './EarTrainingSettingsModal';
import EarTrainingBattleRenderer from './EarTrainingBattleRenderer';
import DeferredEarTrainingPianoOverlay, { type EarTrainingPianoOverlayHandle } from './DeferredEarTrainingPianoOverlay';
import ChordVoicingStaff, {
  type ChordVoicingCompletionPulse,
  type ChordVoicingStaffGroup,
} from './ChordVoicingStaff';
import type {
  ClearConditions,
  EarTrainingGameState,
  EarTrainingStage,
} from '@/types';
import type { EarTrainingBattleEnemy } from '@/utils/earTrainingBattleAvatar';
import type {
  EarTrainingBattleEffectCommand,
  EarTrainingBattleEffectKind,
  EarTrainingBattleSceneHandle,
  EarTrainingBattleSnapshot,
} from '@/game/earTraining/types';
import { createEarTrainingChordVoicingStaffBand } from '@/game/earTraining/canvas/earTrainingBattleLayout';
import { useResolvedWebKeyboardRange } from '@/hooks/useResolvedWebKeyboardRange';
import { computeEarTrainingStageMidiMidis } from '@/utils/webKeyboardDisplayRange';
import { cn } from '@/utils/cn';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import {
  markAudioUserInteraction,
  playNote,
  stopNote,
  updateGlobalVolume,
} from '@/utils/MidiController';
import { ensureBattlePianoAudio } from '@/utils/ensureBattlePianoAudio';
import { resolveEarTrainingOutcome } from '@/utils/earTrainingEngine';
import {
  applyPhrasePairStepTransition,
  createPhrasePairAdlibWindowState,
  handlePhrasePairAdlibNoteOn,
  type PhrasePairAdlibWindowState,
} from '@/utils/earTrainingPhrasePairBattleEngine';
import {
  createInitialAdlibRuntimeState,
  clearAdlibBufferProgress,
  handleChordChange,
  hasAdlibBufferProgress,
  type AdlibPattern,
  type AdlibRuntimeState,
} from '@/utils/earTrainingPhrasePairEngine';
import { PHRASE_PROGRESS_IDLE_RESET_MS } from '@/utils/phraseProgressIdleReset';
import type { EarTrainingPhrasePairAdlibStep } from '@/utils/earTrainingPhrasePairAdlibAdapter';
import {
  getNextPhrasePairStepBoundarySec,
  getPhrasePairAdlibOverlapStepAtTime,
  getPhrasePairAdlibPatternsForStep,
  getPhrasePairAdlibStepAtTime,
} from '@/utils/earTrainingPhrasePairTimeline';
import {
  formatEarTrainingCountInDisplay,
  getEarTrainingBattleHudLabels,
  getEarTrainingGameCopy,
} from '@/utils/earTrainingUiCopy';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { EarTrainingChordVoicingDrumLoop } from '@/utils/earTrainingChordVoicingDrumLoop';
import { EarTrainingChordVoicingPhrasePlayer } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import {
  buildEarTrainingEnemyBattleSourceKey,
  EAR_TRAINING_PLAYER_AVATAR_URL,
  resolveEarTrainingEnemyAvatarFromBattleSourceKey,
} from '@/utils/earTrainingBattleAvatar';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { useVoiceStartBlocked } from '@/hooks/useVoiceNoteHeard';
import { useGeoStore } from '@/stores/geoStore';
import { getEarTrainingLessonClearConditionText } from '@/utils/earTrainingLessonClearCondition';
import { getPhrasePairStepQuoteDisplayText } from '@/utils/earTrainingPhrasePairQuote';
import { applyTutorialBattleSnapshot } from '@/components/earTraining/tutorial/applyTutorialBattleSnapshot';
import {
  isEarTrainingTutorialNoCombat,
} from '@/components/earTraining/tutorial/earTrainingTutorialBindings';
import type { EarTrainingTutorialPhrasePairAdlibConfig } from '@/components/earTraining/tutorial/earTrainingTutorialSceneConfig';
import {
  scheduleOsmdTimedLinesForLoop,
  type DialogueScheduleHandle,
} from '@/components/earTraining/tutorial/scheduleTimedDialogueLines';
import {
  buildPhrasePairStaffVoicingGroups,
  computePhrasePairStaffCorrectGroupIds,
  pickPhrasePairDisplayPattern,
} from '@/utils/earTrainingPhrasePairStaff';

import type { EarTrainingStageFailurePayload } from '@/utils/coachingTaskClearBridge';
interface EarTrainingLessonContext {
  lessonId: string;
  lessonSongId: string;
  clearConditions: ClearConditions;
}

interface EarTrainingPhrasePairAdlibScreenProps {
  stage: EarTrainingStage;
  enemy: EarTrainingBattleEnemy | null;
  lessonContext: EarTrainingLessonContext | null;
  initialPracticeMode: boolean;
  onLessonStageClear: (lessonRank: 'S' | 'A' | 'B' | 'C') => Promise<void>;
  onLessonStageFail?: (payload: EarTrainingStageFailurePayload) => void;
  onBack: () => void;
  onPracticeModeRestartFromSettings?: (nextPracticeMode: boolean) => void;
  tutorial?: EarTrainingTutorialPhrasePairAdlibConfig & { onSceneComplete: () => void };
}

type PendingImpactHandler = () => void;

const INPUT_COOLDOWN_MS = 20;
const AUDIO_SYNC_EPSILON_SEC = 0.012;
const MIN_AUDIO_SYNC_TIMER_MS = 8;
const BATTLE_EFFECT_DURATION_MS = 720;
const NO_DAMAGE_CONFIG = {
  perCorrectNote: 0,
  good: 0,
  great: 0,
  perfect: 0,
  miss: 0,
  fail: 0,
};

const getLoopTimeSec = (audioTimeSec: number, loopDurationSec: number): number => {
  const loopTimeSec = audioTimeSec % loopDurationSec;
  return loopTimeSec < 0 ? loopTimeSec + loopDurationSec : loopTimeSec;
};

const formatTime = (seconds: number): string => {
  const safe = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(safe / 60);
  const rest = safe % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
};

const EarTrainingPhrasePairAdlibScreen: React.FC<EarTrainingPhrasePairAdlibScreenProps> = ({
  stage,
  enemy,
  lessonContext,
  initialPracticeMode,
  onLessonStageClear,
  onLessonStageFail,
  onBack,
  onPracticeModeRestartFromSettings,
  tutorial,
}) => {
  const bootstrap = stage.phrasePairAdlibBootstrap;
  const tutorialUi = tutorial?.bindings.ui;
  const tutorialNoCombat = isEarTrainingTutorialNoCombat(tutorialUi);
  const { settings, updateSettings } = useGameStore();
  const voiceStartBlocked = useVoiceStartBlocked(settings.inputMethod);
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
  const { t } = useTranslation(audienceLocale, 'game');
  const copy = useMemo(() => getEarTrainingGameCopy(isEnglishCopy, audienceLocale), [isEnglishCopy, audienceLocale]);
  const hudLabels = useMemo(() => getEarTrainingBattleHudLabels(isEnglishCopy, audienceLocale), [isEnglishCopy, audienceLocale]);

  const steps = useMemo(
    () => bootstrap?.steps ?? [],
    [bootstrap?.steps],
  );
  const patternsByGroupId = useMemo(
    () => bootstrap?.patternsByGroupId ?? {},
    [bootstrap?.patternsByGroupId],
  );
  const stageMidiMidis = useMemo(() => computeEarTrainingStageMidiMidis(stage), [stage]);
  const keyboardRange = useResolvedWebKeyboardRange(stageMidiMidis);
  const loopDurationSec = bootstrap?.loopDurationSec ?? 4;

  const [statusText, setStatusText] = useState(copy.idlePrompt);
  const [practiceMode, setPracticeMode] = useState(initialPracticeMode);

  const damageConfig = useMemo(
    () => ({
      perCorrectNote: stage.per_correct_note_damage,
      good: stage.good_completion_damage,
      great: stage.great_completion_damage,
      perfect: stage.perfect_completion_damage,
      miss: stage.miss_damage,
      fail: stage.fail_damage,
    }),
    [stage],
  );
  const activeDamageConfig = useMemo(
    () => (practiceMode ? NO_DAMAGE_CONFIG : damageConfig),
    [damageConfig, practiceMode],
  );

  const [gameState, setGameState] = useState<EarTrainingGameState>('idle');
  useQuestCompleteJingleOnStageClear(gameState);
  useGameOverJingleOnGameOver(gameState);

  const [phraseRunId, setPhraseRunId] = useState(0);
  const [pairWindow, setPairWindow] = useState<PhrasePairAdlibWindowState>(() => createPhrasePairAdlibWindowState());
  const [matcherState, setMatcherState] = useState<AdlibRuntimeState>(() => createInitialAdlibRuntimeState());
  const [enemyHp, setEnemyHp] = useState(stage.enemy_hp);
  const [playerHp, setPlayerHp] = useState(stage.player_hp);
  const [timeRemaining, setTimeRemaining] = useState(stage.time_limit_sec);
  const [countInValue, setCountInValue] = useState(stage.count_in_beats);
  const [activeStep, setActiveStep] = useState<EarTrainingPhrasePairAdlibStep | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMidiConnected, setIsMidiConnected] = useState(false);
  const [feedback, setFeedback] = useState<'correct' | 'miss' | 'clear' | null>(null);
  const [battleEffectCommand, setBattleEffectCommand] = useState<EarTrainingBattleEffectCommand | null>(null);
  const [progressSaved, setProgressSaved] = useState(false);
  const [countInEarlyInputActive, setCountInEarlyInputActive] = useState(false);
  const [completionPulse, setCompletionPulse] = useState<ChordVoicingCompletionPulse | null>(null);
  const completionPulseEventKeyRef = useRef(0);

  const phrasePlayerRef = useRef<EarTrainingChordVoicingPhrasePlayer | null>(null);
  const bgmLoopRef = useRef<EarTrainingChordVoicingDrumLoop | null>(null);
  const phaserGameRef = useRef<EarTrainingBattleSceneHandle | null>(null);
  const phaserContainerRef = useRef<HTMLDivElement | null>(null);
  const pianoOverlayRef = useRef<EarTrainingPianoOverlayHandle | null>(null);
  const handleNoteInputRef = useRef<(note: number) => void>(() => undefined);
  const syncAudioTimelineRef = useRef<(options?: { scheduleNext?: boolean }) => void>(() => undefined);
  const pairWindowRef = useRef(pairWindow);
  const matcherStateRef = useRef(matcherState);
  const activeStepRef = useRef<EarTrainingPhrasePairAdlibStep | null>(null);
  const gameStateRef = useRef<EarTrainingGameState>('idle');
  const enemyHpRef = useRef(stage.enemy_hp);
  const playerHpRef = useRef(stage.player_hp);
  const timeRemainingRef = useRef(stage.time_limit_sec);
  const chordSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tutorialDialogueHandleRef = useRef<DialogueScheduleHandle | null>(null);
  const tutorialScheduledLoopRef = useRef(-1);
  const tutorialSceneCompletedRef = useRef(false);
  const timeLimitTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const countInTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const battleEffectClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const battleEffectIdRef = useRef(0);
  const pendingImpactHandlersRef = useRef<Map<number, PendingImpactHandler>>(new Map());
  const lastInputAtRef = useRef(0);
  const progressSaveStartedRef = useRef(false);
  const countInEarlyInputRef = useRef(false);
  const progressIdleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearProgressIdleTimer = useCallback(() => {
    if (progressIdleTimerRef.current) {
      clearTimeout(progressIdleTimerRef.current);
      progressIdleTimerRef.current = null;
    }
  }, []);

  const resetMatcherBufferIdle = useCallback(() => {
    const current = matcherStateRef.current;
    if (!hasAdlibBufferProgress(current)) {
      return;
    }
    const cleared = clearAdlibBufferProgress(current);
    matcherStateRef.current = cleared;
    setMatcherState(cleared);
  }, []);

  const scheduleProgressIdleReset = useCallback(() => {
    clearProgressIdleTimer();
    progressIdleTimerRef.current = setTimeout(() => {
      progressIdleTimerRef.current = null;
      resetMatcherBufferIdle();
    }, PHRASE_PROGRESS_IDLE_RESET_MS);
  }, [clearProgressIdleTimer, resetMatcherBufferIdle]);

  useEffect(() => { pairWindowRef.current = pairWindow; }, [pairWindow]);
  useEffect(() => { matcherStateRef.current = matcherState; }, [matcherState]);
  useEffect(() => { activeStepRef.current = activeStep; }, [activeStep]);
  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => { enemyHpRef.current = enemyHp; }, [enemyHp]);
  useEffect(() => { playerHpRef.current = playerHp; }, [playerHp]);
  useEffect(() => { timeRemainingRef.current = timeRemaining; }, [timeRemaining]);

  useEffect(() => {
    if (gameState === 'idle') {
      setStatusText(copy.idlePrompt);
    }
  }, [copy.idlePrompt, gameState]);

  useEffect(() => {
    updateGlobalVolume(settings.midiVolume ?? 0.8);
  }, [settings.midiVolume]);

  const ensurePhrasePlayer = useCallback((): EarTrainingChordVoicingPhrasePlayer => {
    if (!phrasePlayerRef.current) {
      phrasePlayerRef.current = new EarTrainingChordVoicingPhrasePlayer();
    }
    return phrasePlayerRef.current;
  }, []);

  const ensureBgmLoop = useCallback((): EarTrainingChordVoicingDrumLoop => {
    if (!bgmLoopRef.current) {
      bgmLoopRef.current = new EarTrainingChordVoicingDrumLoop();
    }
    return bgmLoopRef.current;
  }, []);

  const stopBgmLoop = useCallback(() => {
    bgmLoopRef.current?.stop();
  }, []);

  useEffect(() => {
    phrasePlayerRef.current?.setVolume(settings.musicVolume * settings.masterVolume);
    bgmLoopRef.current?.setVolume(settings.musicVolume * settings.masterVolume);
  }, [settings.masterVolume, settings.musicVolume]);

  const clearChordSyncTimer = useCallback(() => {
    if (chordSyncTimerRef.current) {
      clearTimeout(chordSyncTimerRef.current);
      chordSyncTimerRef.current = null;
    }
  }, []);

  const clearTutorialTimers = useCallback(() => {
    tutorialDialogueHandleRef.current?.cancel();
    tutorialDialogueHandleRef.current = null;
  }, []);

  const schedulePairTutorialDialogue = useCallback(() => {
    if (tutorial?.scene.type !== 'phrase_pair_adlib') {
      return;
    }
    const timedLines = tutorial.scene.timedLines;
    if (!timedLines || timedLines.length === 0) {
      return;
    }
    tutorialDialogueHandleRef.current?.cancel();
    // ループ境界ごとに再スケジュールするため、常にループ先頭からの相対時間（loopIndex: 0）を使う。
    tutorialDialogueHandleRef.current = scheduleOsmdTimedLinesForLoop({
      bpm: stage.bpm,
      beatsPerMeasure: stage.beats_per_measure,
      countInBeats: stage.count_in_beats,
      loopMeasures: stage.loop_measures,
      phraseLoopDurationSec: loopDurationSec,
      timedLines,
      isEnglishCopy,
      onLine: (text) => {
        phaserGameRef.current?.setPlayerQuote(text);
      },
      loopIndex: 0,
      skipCountInForLoop: (idx) => idx > 0,
    });
  }, [
    isEnglishCopy,
    loopDurationSec,
    stage.beats_per_measure,
    stage.bpm,
    stage.count_in_beats,
    stage.loop_measures,
    tutorial,
  ]);

  const maybeCompletePairTutorial = useCallback((loopIndex: number) => {
    if (tutorial?.scene.type !== 'phrase_pair_adlib') {
      return;
    }
    if (tutorialSceneCompletedRef.current) {
      return;
    }
    if (loopIndex < tutorial.scene.requiredLoops) {
      return;
    }
    tutorialSceneCompletedRef.current = true;
    tutorial.onSceneComplete();
  }, [tutorial]);

  const clearTimeLimitTimer = useCallback(() => {
    if (timeLimitTimerRef.current) {
      clearInterval(timeLimitTimerRef.current);
      timeLimitTimerRef.current = null;
    }
  }, []);

  const clearCountInTimer = useCallback(() => {
    if (countInTimerRef.current) {
      clearInterval(countInTimerRef.current);
      countInTimerRef.current = null;
    }
  }, []);

  const clearBattleEffectTimers = useCallback(() => {
    if (battleEffectClearTimerRef.current) {
      clearTimeout(battleEffectClearTimerRef.current);
      battleEffectClearTimerRef.current = null;
    }
  }, []);

  const stopPhraseAudio = useCallback(() => {
    clearCountInTimer();
    clearChordSyncTimer();
    clearTutorialTimers();
    phrasePlayerRef.current?.stop();
    stopBgmLoop();
  }, [clearChordSyncTimer, clearCountInTimer, clearTutorialTimers, stopBgmLoop]);

  const triggerFeedback = useCallback((value: 'correct' | 'miss' | 'clear') => {
    setFeedback(value);
    setTimeout(() => setFeedback(null), 220);
  }, []);

  const triggerCompletionPulse = useCallback((
    groupId: string,
    kind: 'voicingPartial' | 'harmonyComplete',
  ) => {
    completionPulseEventKeyRef.current += 1;
    setCompletionPulse({
      groupId,
      kind,
      eventKey: completionPulseEventKeyRef.current,
    });
  }, []);

  const triggerBattleEffect = useCallback((
    kind: EarTrainingBattleEffectKind,
    label?: string,
    damage?: number,
  ): number => {
    clearBattleEffectTimers();
    battleEffectIdRef.current += 1;
    const effectId = battleEffectIdRef.current;
    setBattleEffectCommand({ id: effectId, kind, label, damage });
    battleEffectClearTimerRef.current = setTimeout(() => {
      setBattleEffectCommand(current => (current?.id === effectId ? null : current));
    }, BATTLE_EFFECT_DURATION_MS);
    return effectId;
  }, [clearBattleEffectTimers]);

  const registerBattleEffectImpact = useCallback((effectId: number, handler: PendingImpactHandler) => {
    pendingImpactHandlersRef.current.set(effectId, handler);
  }, []);

  const handleBattleEffectImpact = useCallback((effectId: number) => {
    const handler = pendingImpactHandlersRef.current.get(effectId);
    if (!handler) return;
    pendingImpactHandlersRef.current.delete(effectId);
    handler();
  }, []);

  const finishStageClear = useCallback(async () => {
    pendingImpactHandlersRef.current.clear();
    clearTimeLimitTimer();
    gameStateRef.current = 'stageClear';
    stopPhraseAudio();
    setGameState('stageClear');
    setStatusText(copy.stageClear);
    triggerFeedback('clear');

    if (practiceMode || !lessonContext || progressSaveStartedRef.current) {
      return;
    }
    progressSaveStartedRef.current = true;
    await onLessonStageClear('B');
    setProgressSaved(true);
  }, [
    clearTimeLimitTimer,
    copy.stageClear,
    lessonContext,
    onLessonStageClear,
    practiceMode,
    stopPhraseAudio,
    triggerFeedback,
  ]);

  const finishGameOver = useCallback((message: string, failureReason?: 'lose' | 'time_over') => {
    pendingImpactHandlersRef.current.clear();
    clearTimeLimitTimer();
    gameStateRef.current = 'gameOver';
    stopPhraseAudio();
    setGameState('gameOver');
    setStatusText(message);
    if (failureReason && !practiceMode && lessonContext && !progressSaveStartedRef.current) {
      progressSaveStartedRef.current = true;
      onLessonStageFail?.({
        outcome: 'game_over',
        metrics: { result: failureReason },
      });
    }
  }, [clearTimeLimitTimer, lessonContext, onLessonStageFail, practiceMode, stopPhraseAudio]);

  const startTimeLimit = useCallback(() => {
    clearTimeLimitTimer();
    if (practiceMode) return;
    timeLimitTimerRef.current = setInterval(() => {
      setTimeRemaining(prev => {
        const next = Math.max(0, prev - 1);
        if (next <= 0) {
          finishGameOver(copy.timeOver, 'time_over');
        }
        return next;
      });
    }, 1000);
  }, [clearTimeLimitTimer, copy.timeOver, finishGameOver, practiceMode]);

  const applyActiveStep = useCallback((
    nextStep: EarTrainingPhrasePairAdlibStep | null,
    patterns: readonly AdlibPattern[],
  ) => {
    const prevStepId = activeStepRef.current?.id ?? null;
    const nextStepId = nextStep?.id ?? null;

    if (nextStepId !== prevStepId) {
      if (nextStep?.inputDisabled) {
        const freshMatcher = createInitialAdlibRuntimeState();
        matcherStateRef.current = freshMatcher;
        setMatcherState(freshMatcher);
      } else {
        const changedMatcher = handleChordChange(matcherStateRef.current, patterns);
        matcherStateRef.current = changedMatcher;
        setMatcherState(changedMatcher);
      }

      const transitioned = applyPhrasePairStepTransition(pairWindowRef.current, nextStepId);
      pairWindowRef.current = transitioned;
      setPairWindow(transitioned);
    }

    if (nextStep?.id !== activeStepRef.current?.id) {
      setActiveStep(nextStep);
      activeStepRef.current = nextStep;
    }
  }, []);

  const startPairBgmLoop = useCallback(async (): Promise<boolean> => {
    const url = bootstrap?.bgmUrl?.trim();
    if (!url) return false;
    const player = ensurePhrasePlayer();
    const ctx = player.ensureAudioContext();
    try {
      const drum = ensureBgmLoop();
      await drum.prepare(url, ctx);
      drum.setVolume(settings.masterVolume * settings.musicVolume);
      drum.start();
      return true;
    } catch {
      return false;
    }
  }, [bootstrap?.bgmUrl, ensureBgmLoop, ensurePhrasePlayer, settings.masterVolume, settings.musicVolume]);

  const scheduleNextAudioTimelineSync = useCallback(() => {
    clearChordSyncTimer();
    if (gameStateRef.current !== 'playingPhrase' || !bootstrap) return;
    const drum = bgmLoopRef.current;
    if (!drum) return;

    const audioTimeSec = drum.getPlaybackTimeSec();
    const loopTimeSec = getLoopTimeSec(audioTimeSec, loopDurationSec);
    const nextBoundary = getNextPhrasePairStepBoundarySec(steps, loopTimeSec, loopDurationSec);
    const loopIndex = Math.max(0, Math.floor(audioTimeSec / loopDurationSec));
    const nextAudioSyncTimeSec = nextBoundary === null
      ? (loopIndex + 1) * loopDurationSec
      : (loopIndex * loopDurationSec) + nextBoundary;
    const delayMs = Math.max(
      MIN_AUDIO_SYNC_TIMER_MS,
      (nextAudioSyncTimeSec - audioTimeSec - AUDIO_SYNC_EPSILON_SEC) * 1000,
    );
    chordSyncTimerRef.current = setTimeout(() => {
      chordSyncTimerRef.current = null;
      syncAudioTimelineRef.current();
    }, delayMs);
  }, [bootstrap, clearChordSyncTimer, loopDurationSec, steps]);

  const syncAudioTimeline = useCallback((options?: { scheduleNext?: boolean }) => {
    if (gameStateRef.current !== 'playingPhrase' || !bootstrap) return;
    const drum = bgmLoopRef.current;
    if (!drum) return;

    const audioTimeSec = drum.getPlaybackTimeSec();
    const loopTimeSec = getLoopTimeSec(audioTimeSec, loopDurationSec);
    const loopIndex = Math.max(0, Math.floor(audioTimeSec / loopDurationSec));
    if (tutorial?.scene.type === 'phrase_pair_adlib') {
      if (loopIndex !== tutorialScheduledLoopRef.current) {
        tutorialScheduledLoopRef.current = loopIndex;
        schedulePairTutorialDialogue();
      }
      maybeCompletePairTutorial(loopIndex);
    }
    const nextStep = getPhrasePairAdlibStepAtTime(steps, loopTimeSec, loopDurationSec);
    const patterns = getPhrasePairAdlibPatternsForStep(nextStep, patternsByGroupId);
    applyActiveStep(nextStep, patterns);

    if (options?.scheduleNext !== false) {
      scheduleNextAudioTimelineSync();
    }
  }, [
    applyActiveStep,
    bootstrap,
    loopDurationSec,
    maybeCompletePairTutorial,
    patternsByGroupId,
    scheduleNextAudioTimelineSync,
    schedulePairTutorialDialogue,
    steps,
    tutorial?.scene.type,
  ]);

  useEffect(() => {
    syncAudioTimelineRef.current = syncAudioTimeline;
  }, [syncAudioTimeline]);

  const handleNoteInput = useCallback((note: number) => {
    const now = performance.now();
    if (now - lastInputAtRef.current < INPUT_COOLDOWN_MS) return;
    lastInputAtRef.current = now;

    const allowEarlyCountIn = gameStateRef.current === 'countIn' && countInEarlyInputRef.current;
    if (gameStateRef.current !== 'playingPhrase' && !allowEarlyCountIn) return;
    if (!allowEarlyCountIn) {
      syncAudioTimelineRef.current({ scheduleNext: false });
      if (gameStateRef.current !== 'playingPhrase') return;
    }

    const step = activeStepRef.current;
    if (!step || !bootstrap) return;

    if (step.inputDisabled) {
      return;
    }

    let patterns = getPhrasePairAdlibPatternsForStep(step, patternsByGroupId);
    if (!allowEarlyCountIn) {
      const drum = bgmLoopRef.current;
      if (drum) {
        const loopTimeSec = getLoopTimeSec(drum.getPlaybackTimeSec(), loopDurationSec);
        const overlapStep = getPhrasePairAdlibOverlapStepAtTime(
          steps,
          loopTimeSec,
          loopDurationSec,
          stage.bpm,
        );
        if (overlapStep && !overlapStep.inputDisabled) {
          const nextPatterns = getPhrasePairAdlibPatternsForStep(overlapStep, patternsByGroupId);
          if (nextPatterns.length > 0) {
            patterns = [...patterns, ...nextPatterns];
          }
        }
      }
    }

    const result = handlePhrasePairAdlibNoteOn(
      matcherStateRef.current,
      pairWindowRef.current,
      patterns,
      note,
      activeDamageConfig,
    );

    if (result.nextMatcherState !== matcherStateRef.current) {
      matcherStateRef.current = result.nextMatcherState;
      setMatcherState(result.nextMatcherState);
    }
    if (result.nextWindow !== pairWindowRef.current) {
      pairWindowRef.current = result.nextWindow;
      setPairWindow(result.nextWindow);
    }

    if (result.evaluation.result === 'miss') {
      return;
    }

    if (
      result.evaluation.result === 'progress'
      || result.evaluation.result === 'complete'
    ) {
      scheduleProgressIdleReset();
    }

    triggerFeedback('correct');
    if (result.evaluation.result === 'complete' && result.evaluation.completedPattern) {
      setStatusText(result.evaluation.completedPattern.label);
      triggerCompletionPulse('pp-complete', 'harmonyComplete');
      triggerBattleEffect('pairComplete', result.evaluation.completedPattern.label);
    }

    if (!result.shouldFire || result.enemyDamage <= 0) return;

    const correctEffectId = triggerBattleEffect('correct', undefined, result.enemyDamage);
    registerBattleEffectImpact(correctEffectId, () => {
      const nextEnemyHp = Math.max(0, enemyHpRef.current - result.enemyDamage);
      setEnemyHp(nextEnemyHp);
      enemyHpRef.current = nextEnemyHp;
      const outcome = resolveEarTrainingOutcome({
        enemyHp: nextEnemyHp,
        playerHp: playerHpRef.current,
        timeRemainingSec: timeRemainingRef.current,
        phraseCompleted: false,
        phraseFailed: false,
      });
      if (outcome === 'stageClear' && !tutorial) {
        void finishStageClear();
      }
    });
  }, [
    activeDamageConfig,
    bootstrap,
    copy.gameOver,
    copy.tryAgain,
    finishGameOver,
    finishStageClear,
    loopDurationSec,
    patternsByGroupId,
    registerBattleEffectImpact,
    scheduleProgressIdleReset,
    stage.bpm,
    steps,
    triggerBattleEffect,
    triggerCompletionPulse,
    triggerFeedback,
  ]);

  useEffect(() => {
    handleNoteInputRef.current = handleNoteInput;
  }, [handleNoteInput]);

  const startCountIn = useCallback(() => {
    if (voiceStartBlocked) {
      return;
    }
    if (!bootstrap || steps.length === 0) {
      finishGameOver(copy.noPhrases);
      return;
    }
    markAudioUserInteraction();
    void ensureBattlePianoAudio({
      midiVolume: settings.midiVolume,
      soundEffectVolume: settings.soundEffectVolume,
      rootSoundVolume: settings.rootSoundVolume,
    }).catch(() => undefined);
    progressSaveStartedRef.current = false;
    setProgressSaved(false);
    countInEarlyInputRef.current = false;
    setCountInEarlyInputActive(false);
    setEnemyHp(stage.enemy_hp);
    setPlayerHp(stage.player_hp);
    setTimeRemaining(stage.time_limit_sec);
    setPhraseRunId(prev => prev + 1);
    setBattleEffectCommand(null);
    pendingImpactHandlersRef.current.clear();
    clearTimeLimitTimer();
    clearChordSyncTimer();
    clearProgressIdleTimer();
    stopPhraseAudio();

    const initialMatcher = createInitialAdlibRuntimeState();
    matcherStateRef.current = initialMatcher;
    setMatcherState(initialMatcher);
    const initialWindow = createPhrasePairAdlibWindowState();
    pairWindowRef.current = initialWindow;
    setPairWindow(initialWindow);
    setActiveStep(null);
    activeStepRef.current = null;

    const beats = Math.max(0, Math.min(32, stage.count_in_beats));
    setCountInValue(beats);

    const scheduleTutorialSession = (): void => {
      if (!tutorial || tutorial.scene.type !== 'phrase_pair_adlib') {
        return;
      }
      clearTutorialTimers();
      tutorialSceneCompletedRef.current = false;
      tutorialScheduledLoopRef.current = -1;
      schedulePairTutorialDialogue();
      tutorialScheduledLoopRef.current = 0;
    };

    const onPhraseBodyStarted = (): void => {
      clearCountInTimer();
      countInEarlyInputRef.current = false;
      setCountInEarlyInputActive(false);
      setCountInValue(0);
      gameStateRef.current = 'playingPhrase';
      setGameState('playingPhrase');
      void startPairBgmLoop().then(ok => {
        if (!ok) {
          setStatusText(copy.audioFailed);
          return;
        }
        if (!tutorial) {
          startTimeLimit();
        }
        scheduleTutorialSession();
        syncAudioTimelineRef.current();
      });
    };

    if (beats <= 0) {
      setCountInValue(0);
      gameStateRef.current = 'playingPhrase';
      setGameState('playingPhrase');
      void startPairBgmLoop().then(ok => {
        if (!ok) {
          setStatusText(copy.audioFailed);
          return;
        }
        if (!tutorial) {
          startTimeLimit();
        }
        scheduleTutorialSession();
        syncAudioTimelineRef.current();
      });
      return;
    }

    gameStateRef.current = 'countIn';
    setGameState('countIn');
    setStatusText(copy.countIn);
    countInEarlyInputRef.current = true;
    setCountInEarlyInputActive(true);
    let remaining = beats;
    setCountInValue(remaining);
    const beatMs = Math.max(1, Math.round(60_000 / stage.bpm));
    clearCountInTimer();
    const countInterval = setInterval(() => {
      remaining -= 1;
      setCountInValue(remaining);
      if (remaining <= 0) {
        clearCountInTimer();
        onPhraseBodyStarted();
      }
    }, beatMs);
    countInTimerRef.current = countInterval;
  }, [
    bootstrap,
    clearChordSyncTimer,
    clearCountInTimer,
    clearTimeLimitTimer,
    copy,
    finishGameOver,
    stage.bpm,
    stage.count_in_beats,
    stage.enemy_hp,
    stage.player_hp,
    stage.time_limit_sec,
    startPairBgmLoop,
    startTimeLimit,
    steps.length,
    stopPhraseAudio,
    tutorial,
    clearTutorialTimers,
    isEnglishCopy,
    loopDurationSec,
    voiceStartBlocked,
  ]);

  useEffect(() => {
    if (!tutorial?.bindings.ui.hideLobby) {
      return;
    }
    if (gameState === 'idle') {
      startCountIn();
    }
  }, [gameState, startCountIn, tutorial?.bindings.ui.hideLobby]);

  const playerQuoteBubbleText = useMemo(
    () => getPhrasePairStepQuoteDisplayText(activeStep),
    [activeStep],
  );

  useEffect(() => {
    phaserGameRef.current?.setPlayerQuote(playerQuoteBubbleText);
  }, [playerQuoteBubbleText]);

  const handlePianoKeyDown = useCallback((midiNote: number) => {
    markAudioUserInteraction();
    void playNote(midiNote, 100);
    handleNoteInputRef.current(midiNote);
  }, []);

  const handlePianoKeyUp = useCallback((midiNote: number) => {
    void stopNote(midiNote);
  }, []);

  const { isConnected: isStandaloneInputConnected } = useStandaloneNoteInput({
    onNoteOn: (note) => handleNoteInputRef.current(note),
    onKeyHighlight: (note, active) => pianoOverlayRef.current?.highlightKey(note, active),
  });

  useEffect(() => {
    setIsMidiConnected(isStandaloneInputConnected);
  }, [isStandaloneInputConnected]);

  const handleMidiDeviceChange = useCallback((deviceId: string | null) => {
    updateSettings({ selectedMidiDevice: deviceId });
  }, [updateSettings]);

  useEffect(() => () => {
    pendingImpactHandlersRef.current.clear();
    clearBattleEffectTimers();
    clearChordSyncTimer();
    clearProgressIdleTimer();
    clearTimeLimitTimer();
    stopPhraseAudio();
    bgmLoopRef.current?.dispose();
    bgmLoopRef.current = null;
    phrasePlayerRef.current?.dispose();
    phrasePlayerRef.current = null;
  }, [
    clearBattleEffectTimers,
    clearChordSyncTimer,
    clearProgressIdleTimer,
    clearTimeLimitTimer,
    stopPhraseAudio,
  ]);

  const stepHudRows = useMemo(
    () => steps.map(step => ({
      id: step.id,
      chordName: step.chordName,
    })),
    [steps],
  );

  const showVoicingTargetHints =
    gameState === 'playingPhrase'
    || (gameState === 'countIn' && countInEarlyInputActive);

  const activeStepPatterns = useMemo(() => {
    if (!activeStep) return [];
    return getPhrasePairAdlibPatternsForStep(activeStep, patternsByGroupId);
  }, [activeStep, patternsByGroupId]);

  const displayPattern = useMemo(
    () => pickPhrasePairDisplayPattern(matcherState.buffer, activeStepPatterns),
    [activeStepPatterns, matcherState.buffer],
  );

  const staffVoicingGroups = useMemo((): readonly ChordVoicingStaffGroup[] => {
    if (!activeStep || activeStep.inputDisabled) return [];
    return buildPhrasePairStaffVoicingGroups(
      displayPattern,
      activeStep.chordName,
      matcherState.buffer.length,
      { keyFifths: bootstrap?.keyFifths ?? 0 },
    );
  }, [activeStep, bootstrap?.keyFifths, displayPattern, matcherState.buffer.length]);

  const showStaff = !!activeStep && !activeStep.inputDisabled;

  const staffCorrectGroupIds = useMemo(
    () => computePhrasePairStaffCorrectGroupIds(
      displayPattern,
      matcherState.buffer,
      bootstrap?.keyFifths ?? 0,
    ),
    [bootstrap?.keyFifths, displayPattern, matcherState.buffer],
  );

  const enemyName = enemy?.name ?? 'Random Rival';
  const enemyBattleKey = useMemo(
    () => buildEarTrainingEnemyBattleSourceKey(stage.id, enemy ?? { id: 'enemy', name: null }),
    [enemy?.id, enemy?.name, stage.id],
  );
  const { url: enemyAvatar, flipX: enemyAvatarFlipX } =
    resolveEarTrainingEnemyAvatarFromBattleSourceKey(enemyBattleKey);
  const timeLabel = practiceMode ? '∞' : formatTime(timeRemaining);
  const canChangePracticeMode = gameState === 'idle' || gameState === 'stageClear' || gameState === 'gameOver';
  const showLobbyControls = tutorial
    ? false
    : gameState === 'idle' || gameState === 'stageClear' || gameState === 'gameOver';
  const startButtonLabel = gameState === 'idle' ? 'START' : 'RETRY';
  const stageStatusText = gameState === 'countIn'
    ? formatEarTrainingCountInDisplay(isEnglishCopy, countInValue)
    : statusText;
  const clearConditionLine = getEarTrainingLessonClearConditionText(stage, isEnglishCopy);
  const lessonProgressText = lessonContext && gameState === 'stageClear'
    ? (progressSaved ? copy.lessonSaved : copy.lessonSaving)
    : null;
  const resultState = gameState === 'stageClear'
    ? 'win' as const
    : gameState === 'gameOver' && statusText === copy.timeOver
      ? 'timeOver' as const
      : gameState === 'gameOver'
        ? 'lose' as const
        : null;

  const currentStepIndex = Math.max(
    0,
    stepHudRows.findIndex(row => row.id === activeStep?.id),
  );

  const battleSnapshot: EarTrainingBattleSnapshot = useMemo(() => applyTutorialBattleSnapshot({
    gameState,
    resultState,
    stageTitle: stage.title,
    statusText: stageStatusText,
    hudLabels,
    phraseIntroLine: '',
    resultRankLine: null,
    timeLabel,
    practiceMode,
    isMidiConnected,
    playerHp,
    playerMaxHp: stage.player_hp,
    enemyHp,
    enemyMaxHp: stage.enemy_hp,
    enemyName,
    enemyAvatarUrl: enemyAvatar,
    enemyAvatarFlipX,
    playerAvatarUrl: EAR_TRAINING_PLAYER_AVATAR_URL,
    phraseIndex: 0,
    phraseRunId,
    phraseIntroSeq: 0,
    totalPhrases: 1,
    activeLoop: 1,
    maxLoops: stage.max_loops_per_phrase,
    demoLoopActive: false,
    enemyAttackGaugePercent: 0,
    attackGaugeHidden: true,
    chords: stepHudRows.map(row => ({
      id: row.id,
      name: row.chordName,
      active: showVoicingTargetHints && row.id === activeStep?.id,
    })),
    phraseSlots: stepHudRows.map(() => '◯'),
    phraseSlotsHidden: true,
    revealedNotes: [],
    currentNoteIndex: currentStepIndex,
    slotKind: 'circle',
    chordCompleted: stepHudRows.map(() => false),
    countInValue: gameState === 'countIn' ? countInValue : 0,
    lastRank: null,
    showLobbyControls,
    canChangePracticeMode,
    startButtonLabel,
    startButtonDisabled: voiceStartBlocked,
    lessonProgressText,
    quizRulesLine: lessonContext ? undefined : clearConditionLine,
    ...(showStaff ? { staffBand: createEarTrainingChordVoicingStaffBand(true) } : {}),
  }, tutorialUi ?? {
    hidePlayerHpBar: false,
    hideSettingsButton: false,
    hideBackButton: false,
    hideLobby: false,
    hideMidiToggle: false,
    hidePhraseIntroQuota: false,
    showExitButton: false,
    playerInvincible: false,
    disableEnemyAttacks: false,
    keyboardHintsDefault: false,
  }), [
    activeStep?.id,
    canChangePracticeMode,
    clearConditionLine,
    countInValue,
    currentStepIndex,
    enemyAvatar,
    enemyAvatarFlipX,
    enemyHp,
    enemyName,
    gameState,
    hudLabels,
    lessonContext,
    lessonProgressText,
    phraseRunId,
    playerHp,
    practiceMode,
    resultState,
    showLobbyControls,
    showVoicingTargetHints,
    stage.enemy_hp,
    stage.max_loops_per_phrase,
    stage.player_hp,
    stage.title,
    stageStatusText,
    startButtonLabel,
    voiceStartBlocked,
    stepHudRows,
    timeLabel,
    isMidiConnected,
    tutorialUi,
    showStaff,
  ]);

  const battleCallbacks = useMemo(() => ({
    onStart: startCountIn,
    onBack,
    onOpenSettings: () => setIsSettingsOpen(true),
    onPracticeModeChange: (nextPracticeMode: boolean) => {
      if (canChangePracticeMode) {
        setPracticeMode(nextPracticeMode);
      }
    },
    onPianoKeyDown: handlePianoKeyDown,
    onPianoKeyUp: handlePianoKeyUp,
    onEffectImpact: handleBattleEffectImpact,
  }), [
    canChangePracticeMode,
    handleBattleEffectImpact,
    handlePianoKeyDown,
    handlePianoKeyUp,
    onBack,
    startCountIn,
  ]);

  if (!bootstrap) {
    return (
      <div className="flex h-[100dvh] items-center justify-center bg-slate-950 text-white">
        <p>{t('earTraining.stageConfigMissing')}</p>
      </div>
    );
  }

  return (
    <div className={cn(
      'relative h-[100dvh] w-full overflow-hidden bg-slate-950 text-white',
      feedback === 'miss' && 'bg-red-950',
      feedback === 'clear' && 'bg-white text-slate-950',
    )}>
      <div
        ref={phaserContainerRef}
        className={cn('relative h-full w-full', showLobbyControls ? 'z-30' : 'z-0')}
      >
        <EarTrainingBattleRenderer
          ref={phaserGameRef}
          snapshot={battleSnapshot}
          effectCommand={battleEffectCommand}
          callbacks={battleCallbacks}
          disableCorrectSe
          className="h-full w-full"
        />
      </div>

      {showStaff && (
        <div
          className={cn(
            'pointer-events-none absolute left-1/2 top-[44%] w-[min(720px,82vw)] -translate-x-1/2 -translate-y-1/2',
            showLobbyControls ? 'z-0' : 'z-10',
          )}
        >
          <ChordVoicingStaff
            voicingGroups={staffVoicingGroups}
            activeGroupId={null}
            correctGroupIds={staffCorrectGroupIds}
            completionPulse={completionPulse}
            showTargetHints={showVoicingTargetHints}
            showEmptyStaff
            singleMeasureLayout
            fadeAllMeasureNotes
            unpressedNoteOpacity={0}
            smuflUseForeignObject
            keyFifths={bootstrap.keyFifths}
          />
        </div>
      )}

      <DeferredEarTrainingPianoOverlay
        ref={pianoOverlayRef}
        minMidi={keyboardRange.minMidi}
        maxMidi={keyboardRange.maxMidi}
        onPianoKeyDown={handlePianoKeyDown}
        onPianoKeyUp={handlePianoKeyUp}
      />

      <EarTrainingSettingsModal
        isOpen={isSettingsOpen}
        isEnglishCopy={isEnglishCopy}
        scope={tutorial ? 'tutorial' : 'battle'}
        onClose={() => setIsSettingsOpen(false)}
        onRestartFromBeginning={tutorial ? () => {
          setIsSettingsOpen(false);
          startCountIn();
        } : undefined}
        midiDeviceId={settings.selectedMidiDevice}
        onMidiDeviceChange={handleMidiDeviceChange}
        isMidiConnected={isMidiConnected}
        practiceRunMode={
          tutorial || !onPracticeModeRestartFromSettings
            ? undefined
            : {
                practiceMode,
                onApplyPracticeModeAndRestart: onPracticeModeRestartFromSettings,
              }
        }
      />
    </div>
  );
};

export default EarTrainingPhrasePairAdlibScreen;
