import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

import EarTrainingSettingsModal from '@/components/earTraining/EarTrainingSettingsModal';
import { TrainingCanvas, type TrainingCanvasHandle } from '@/components/training/TrainingCanvas';
import { TrainingStaff } from '@/components/training/TrainingStaff';
import DeferredEarTrainingPianoOverlay, {
  type EarTrainingPianoOverlayHandle,
} from '@/components/earTraining/DeferredEarTrainingPianoOverlay';
import { PIANO_OVERLAY_HEIGHT } from '@/game/earTraining/canvas/earTrainingBattleLayout';
import {
  trainingStaffHeightRatio,
  trainingStaffNoteOpacity,
} from '@/game/training/trainingStaffLayout';
import {
  evaluateTrainingNoteOn,
  getTrainingKeyboardHintMidis,
  getTrainingKeyboardReferenceMidis,
  getTrainingSequentialKeyboardHints,
  performTrainingDefeat,
  isFirstAcceptedInTrainingGroup,
  rootMidiForTrainingGroup,
  shouldPlayTrainingRootOnCorrect,
  shouldUseTrainingSequentialKeyboardHints,
  tickTrainingEnemy,
  tickTrainingTimer,
} from '@/game/training/trainingEngine';
import { applySequentialSurvivalVoicingHints } from '@/utils/survivalStaffHintOpacity';
import { computeTrainingStageMidis } from '@/game/training/trainingKeyboardRange';
import type { MutableTrainingSceneHud } from '@/game/training/trainingSceneHud';
import {
  createTrainingRestartHud,
  createTrainingRestartRuntime,
  resolveTrainingRestartPracticeMode,
} from '@/game/training/trainingRestartState';
import {
  buildTrainingQuestion,
  getTrainingConcertStaffBottom,
} from '@/game/training/trainingQuestionBuilder';
import {
  advanceTrainingProgressionCursor,
  buildTrainingProgressionUnits,
  pickInitialProgressionCursor,
  questionAtProgressionCursor,
  trainingUsesProgressionUnits,
} from '@/game/training/trainingProgression';
import type {
  TrainingProgressionCursor,
  TrainingProgressionUnit,
  TrainingQuestion,
  TrainingRow,
  TrainingRuntime,
} from '@/game/training/trainingTypes';
import {
  TRAINING_COUNTDOWN_SEC,
  TRAINING_GAME_DURATION_SEC,
  TRAINING_GUARD_POSE_SEC,
  TRAINING_HUD_HEIGHT_PX,
} from '@/game/training/trainingTypes';
import { useResolvedWebKeyboardRange } from '@/hooks/useResolvedWebKeyboardRange';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { useGeoStore } from '@/stores/geoStore';
import { EarTrainingChordVoicingDrumLoop, CHORD_VOICING_SELF_PACED_DRUM_LOOP_URL } from '@/utils/earTrainingChordVoicingDrumLoop';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { FantasySoundManager } from '@/utils/FantasySoundManager';
import { markAudioUserInteraction, playNote, stopNote } from '@/utils/MidiController';
import { cn } from '@/utils/cn';

export interface TrainingQaHookHandle {
  readonly mountId: string;
  readonly forceClear: () => void;
  readonly forceGameOver: () => void;
  readonly answerCurrentQuestion: () => boolean;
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

interface TrainingGameScreenProps {
  readonly training: TrainingRow;
  readonly practiceMode: boolean;
  readonly onFinished: (score: number) => void;
  readonly onApplyPracticeModeAndRestart: (nextPracticeMode: boolean) => void;
  readonly onExit: () => void;
  readonly renderResult?: (params: {
    readonly score: number;
    readonly practiceMode: boolean;
    readonly onRetry: () => void;
  }) => React.ReactNode;
  readonly qaHookRef?: React.MutableRefObject<TrainingQaHookHandle | null>;
  readonly onQaMount?: (mountId: string) => void;
}

type Phase = 'countdown' | 'playing' | 'finished';

const STAFF_BAND_MARGIN_PX = 16;

export const TrainingGameScreen: React.FC<TrainingGameScreenProps> = ({
  training,
  practiceMode,
  onFinished,
  onApplyPracticeModeAndRestart,
  onExit,
  renderResult,
  qaHookRef,
  onQaMount,
}) => {
  const runtimeRef = useRef<TrainingRuntime>(createTrainingRestartRuntime(practiceMode));
  const canvasRef = useRef<TrainingCanvasHandle | null>(null);
  const pianoRef = useRef<EarTrainingPianoOverlayHandle | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef<number | null>(null);
  const bgmRef = useRef<EarTrainingChordVoicingDrumLoop | null>(null);
  const bgmAudioCtxRef = useRef<AudioContext | null>(null);
  const bgmPreparePromiseRef = useRef<Promise<void> | null>(null);
  const prevQuestionKeyRef = useRef<string | null>(null);
  const progressionUnitsRef = useRef<readonly TrainingProgressionUnit[] | null>(null);
  const progressionCursorRef = useRef<TrainingProgressionCursor | null>(null);
  const onFinishedRef = useRef(onFinished);
  const isSettingsOpenRef = useRef(false);
  const practiceModeRef = useRef(practiceMode);
  practiceModeRef.current = practiceMode;
  const hudRef = useRef<MutableTrainingSceneHud>(createTrainingRestartHud(practiceMode));

  const profile = useAuthStore((state) => state.profile);
  const geoCountry = useGeoStore((state) => state.country);
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const settings = useGameStore((state) => state.settings);
  const updateSettings = useGameStore((state) => state.updateSettings);
  const notationInstrumentId = settings.notationInstrumentId;
  const voiceSequential = false;

  const [phase, setPhase] = useState<Phase>('countdown');
  const phaseRef = useRef<Phase>('countdown');
  phaseRef.current = phase;
  const [countdownSec, setCountdownSec] = useState(TRAINING_COUNTDOWN_SEC);
  const [finalScore, setFinalScore] = useState<number | null>(null);
  const [runId, setRunId] = useState(0);
  const runIdRef = useRef(0);
  runIdRef.current = runId;
  const qaMountIdRef = useRef<string | null>(null);
  const handleNoteOnRef = useRef<(midiNote: number) => void>(() => undefined);
  const [question, setQuestion] = useState<TrainingQuestion | null>(null);
  const [correctIndices, setCorrectIndices] = useState<readonly number[]>([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  useEffect(() => {
    onFinishedRef.current = onFinished;
  }, [onFinished]);

  isSettingsOpenRef.current = isSettingsOpen;

  const ignoreNotationInstrument = training.clefMode === 'bass_concert' || training.clefMode === 'grand_concert';
  const usesProgressionUnits = trainingUsesProgressionUnits(training);
  const progressionShuffleUnits = training.config.shuffleUnits === true;
  const progressionUnits = useMemo(
    () => (
      usesProgressionUnits
        ? buildTrainingProgressionUnits(training, {
          concertStaffBottom: getTrainingConcertStaffBottom(
            training,
            notationInstrumentId,
            ignoreNotationInstrument,
          ),
        })
        : null
    ),
    [usesProgressionUnits, training, notationInstrumentId, ignoreNotationInstrument],
  );
  progressionUnitsRef.current = progressionUnits;
  const showHints = practiceMode;
  const staffNoteOpacity = trainingStaffNoteOpacity(
    practiceMode,
    training.kind,
    training.config.scorePerVoicing === true,
  );
  const staffBandHeight = useMemo(
    () => `calc((100dvh - ${TRAINING_HUD_HEIGHT_PX + PIANO_OVERLAY_HEIGHT + STAFF_BAND_MARGIN_PX}px) * ${trainingStaffHeightRatio(training.clefMode)})`,
    [training.clefMode],
  );

  const spawnQuestion = useCallback((): TrainingQuestion => {
    let built: TrainingQuestion;
    if (usesProgressionUnits) {
      const units = progressionUnitsRef.current;
      if (!units || units.length === 0) {
        throw new Error(`Training ${training.slug}: progression units missing`);
      }
      if (progressionCursorRef.current == null) {
        progressionCursorRef.current = pickInitialProgressionCursor(units, progressionShuffleUnits);
      }
      built = questionAtProgressionCursor(units, progressionCursorRef.current);
    } else {
      built = buildTrainingQuestion({
        training,
        notationInstrumentId,
        ignoreNotationInstrument,
        previousQuestionKey: prevQuestionKeyRef.current,
      });
    }
    prevQuestionKeyRef.current = built.questionKey;
    runtimeRef.current.question = built;
    runtimeRef.current.correctTargetIndices = [];
    runtimeRef.current.enemy.fadeAlpha = 1;
    setQuestion(built);
    setCorrectIndices([]);
    return built;
  }, [
    training,
    notationInstrumentId,
    ignoreNotationInstrument,
    usesProgressionUnits,
    progressionShuffleUnits,
  ]);

  const advanceProgressionAfterCorrect = useCallback((): void => {
    const units = progressionUnitsRef.current;
    const cursor = progressionCursorRef.current;
    if (!units || !cursor) return;
    progressionCursorRef.current = advanceTrainingProgressionCursor(
      units,
      cursor,
      progressionShuffleUnits,
    );
  }, [progressionShuffleUnits]);

  useEffect(() => {
    progressionCursorRef.current = null;
    spawnQuestion();
  }, [spawnQuestion]);

  const restartInPlace = useCallback((requestedPracticeMode?: boolean): void => {
    const nextMode = resolveTrainingRestartPracticeMode(requestedPracticeMode, practiceModeRef.current);
    practiceModeRef.current = nextMode;
    bgmRef.current?.stop();
    runtimeRef.current = createTrainingRestartRuntime(nextMode);
    hudRef.current = createTrainingRestartHud(nextMode);
    lastFrameRef.current = null;
    prevQuestionKeyRef.current = null;
    progressionCursorRef.current = null;
    spawnQuestion();
    setFinalScore(null);
    setCountdownSec(TRAINING_COUNTDOWN_SEC);
    setPhase('countdown');
    setIsSettingsOpen(false);
    setRunId((id) => id + 1);
    if (requestedPracticeMode !== undefined) {
      onApplyPracticeModeAndRestart(nextMode);
    }
  }, [onApplyPracticeModeAndRestart, spawnQuestion]);

  useEffect(() => {
    FantasySoundManager.enableRootSound(
      training.playRootOnCorrect && (
        training.kind === 'chord'
        || training.kind === 'voicing'
        || training.kind === 'progression'
        || training.kind === 'scale'
      ),
    );
  }, [training.kind, training.playRootOnCorrect]);

  useEffect(() => {
    if (isSettingsOpen) return undefined;
    if (phase !== 'countdown') return undefined;
    if (countdownSec <= 0) {
      setPhase('playing');
      runtimeRef.current.elapsedSec = 0;
      return undefined;
    }
    const timer = window.setTimeout(() => {
      setCountdownSec((prev) => prev - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [phase, countdownSec, isSettingsOpen, runId]);

  useEffect(() => {
    const ctx = new AudioContext();
    bgmAudioCtxRef.current = ctx;
    const loop = new EarTrainingChordVoicingDrumLoop();
    bgmRef.current = loop;
    bgmPreparePromiseRef.current = loop.prepare(
      training.bgmUrl || CHORD_VOICING_SELF_PACED_DRUM_LOOP_URL,
      ctx,
    ).catch(() => undefined);
    return () => {
      loop.dispose();
      bgmRef.current = null;
      bgmPreparePromiseRef.current = null;
      bgmAudioCtxRef.current = null;
      void ctx.close().catch(() => undefined);
    };
  }, [training.bgmUrl]);

  useEffect(() => {
    if (phase !== 'playing') return undefined;
    let cancelled = false;
    void (async () => {
      if (bgmPreparePromiseRef.current) {
        await bgmPreparePromiseRef.current;
      }
      if (cancelled) return;
      const loop = bgmRef.current;
      if (!loop) return;
      loop.setVolume(0.45);
      loop.start();
    })();
    return () => {
      cancelled = true;
      bgmRef.current?.stop();
    };
  }, [phase, runId]);

  const hintMidis = useMemo(
    () => (question ? getTrainingKeyboardHintMidis(question, correctIndices, showHints) : []),
    [question, correctIndices, showHints],
  );
  const sequentialKeyboardHints = useMemo(
    () => (
      question && showHints && shouldUseTrainingSequentialKeyboardHints(question, training.kind, voiceSequential)
        ? getTrainingSequentialKeyboardHints(question, correctIndices, voiceSequential)
        : null
    ),
    [question, correctIndices, showHints, training.kind, voiceSequential],
  );
  const referenceMidis = useMemo(
    () => (question ? getTrainingKeyboardReferenceMidis(question) : []),
    [question],
  );

  const stageKeyboardMidis = useMemo(
    () => computeTrainingStageMidis(training, {
      notationInstrumentId,
      ignoreNotationInstrument,
    }),
    [training, notationInstrumentId, ignoreNotationInstrument],
  );
  const keyboardRange = useResolvedWebKeyboardRange(stageKeyboardMidis);

  useEffect(() => {
    const piano = pianoRef.current;
    if (!piano) return;
    if (sequentialKeyboardHints) {
      applySequentialSurvivalVoicingHints(piano, sequentialKeyboardHints, 1);
      return;
    }
    piano.setVoicingHints(hintMidis, [], referenceMidis);
  }, [sequentialKeyboardHints, hintMidis, referenceMidis]);

  const handleNoteOn = useCallback((midiNote: number) => {
    if (isSettingsOpenRef.current) return;
    if (phase !== 'playing' || runtimeRef.current.result !== 'playing') return;
    const current = runtimeRef.current.question;
    if (!current) return;

    const previousCorrectIndices = runtimeRef.current.correctTargetIndices;
    const result = evaluateTrainingNoteOn(
      current,
      previousCorrectIndices,
      midiNote,
      voiceSequential,
    );
    if (!result.accepted) return;

    runtimeRef.current.correctTargetIndices = result.newCorrectIndices;
    setCorrectIndices(result.newCorrectIndices);

    const playRootOnFirstCorrect = current.playRootOnFirstCorrect === true;
    const playRootOnFirstVoicingComplete = training.config.playRootOnFirstVoicingComplete === true;
    if (
      playRootOnFirstCorrect
      && !playRootOnFirstVoicingComplete
      && training.playRootOnCorrect
      && result.matchedGroupIndex != null
    ) {
      if (isFirstAcceptedInTrainingGroup(current, previousCorrectIndices, result.matchedGroupIndex)) {
        const rootMidi = rootMidiForTrainingGroup(current, result.matchedGroupIndex);
        if (rootMidi != null) {
          FantasySoundManager.playBassMidiNote(rootMidi);
        }
      }
    }

    const scorePerVoicing = current.scorePerVoicing === true;
    if (scorePerVoicing) {
      if (result.voicingCompleted) {
        if (
          playRootOnFirstVoicingComplete
          && training.playRootOnCorrect
          && result.matchedGroupIndex === 0
        ) {
          const rootMidi = rootMidiForTrainingGroup(current, 0);
          if (rootMidi != null) {
            FantasySoundManager.playBassMidiNote(rootMidi);
          }
        }
        performTrainingDefeat(runtimeRef.current, runtimeRef.current.elapsedSec, TRAINING_GUARD_POSE_SEC);
        runtimeRef.current.score += 1;
      }
      if (!result.completed) return;
      if (usesProgressionUnits) {
        advanceProgressionAfterCorrect();
      }
      spawnQuestion();
      return;
    }

    if (!result.completed) return;

    const rootMidi = current.rootMidi;
    if (shouldPlayTrainingRootOnCorrect(
      training.kind,
      training.playRootOnCorrect,
      result.completed,
      rootMidi,
      playRootOnFirstCorrect,
    ) && rootMidi != null) {
      FantasySoundManager.playBassMidiNote(rootMidi);
    }

    performTrainingDefeat(runtimeRef.current, runtimeRef.current.elapsedSec, TRAINING_GUARD_POSE_SEC);
    runtimeRef.current.score += 1;
    if (usesProgressionUnits) {
      advanceProgressionAfterCorrect();
    }
    spawnQuestion();
  }, [
    phase,
    spawnQuestion,
    training.kind,
    training.playRootOnCorrect,
    voiceSequential,
    usesProgressionUnits,
    advanceProgressionAfterCorrect,
  ]);
  handleNoteOnRef.current = handleNoteOn;

  const handlePianoKeyDown = useCallback((midiNote: number) => {
    markAudioUserInteraction();
    void playNote(midiNote, 100);
    handleNoteOn(midiNote);
  }, [handleNoteOn]);

  const handlePianoKeyUp = useCallback((midiNote: number) => {
    void stopNote(midiNote);
  }, []);

  const handleMidiDeviceChange = useCallback((deviceId: string | null) => {
    updateSettings({ selectedMidiDevice: deviceId });
  }, [updateSettings]);

  const { isConnected: isMidiConnected } = useStandaloneNoteInput({
    onNoteOn: (note) => handleNoteOn(note),
    onKeyHighlight: (note, active) => {
      pianoRef.current?.highlightKey(note, active);
    },
  });

  useEffect(() => {
    if (isSettingsOpen) return undefined;
    if (phase !== 'playing' && phase !== 'countdown') return undefined;
    lastFrameRef.current = null;
    let lastDrawNow = 0;
    let lastRemainSec = -1;
    let lastScore = -1;
    let lastCountdownSec = -1;
    let lastPhaseDrawn: string = '';

    const tick = (now: number): void => {
      const last = lastFrameRef.current ?? now;
      const dt = Math.min(0.05, (now - last) / 1000);
      lastFrameRef.current = now;

      const runtime = runtimeRef.current;
      const hud = hudRef.current;

      if (phase === 'countdown') {
        hud.phase = 'countdown';
        hud.countdownSec = countdownSec;
        hud.remainSec = practiceMode ? 0 : TRAINING_GAME_DURATION_SEC;
        hud.endless = practiceMode;
        hud.score = runtime.score;
      } else {
        const finished = tickTrainingTimer(runtime, dt);
        tickTrainingEnemy(runtime, runtime.elapsedSec, dt);

        hud.phase = 'playing';
        hud.countdownSec = 0;
        hud.endless = practiceMode;
        hud.remainSec = practiceMode
          ? 0
          : Math.max(0, Math.ceil(runtime.durationSec - runtime.elapsedSec));
        hud.score = runtime.score;

        if (finished) {
          runtime.result = 'finished';
          setPhase('finished');
          setFinalScore(runtime.score);
          bgmRef.current?.stop();
          FantasySoundManager.playStageClear();
          onFinishedRef.current(runtime.score);
          canvasRef.current?.draw(runtime, hudRef.current);
          return;
        }
      }

      // スラッシュ/ガード演出や敵の移動中、または HUD 数値変化時は即描画。
      // 静止待機中は 120ms 間隔 (~8fps) に間引き、画面録画時の不要な 60fps 全面再描画を防ぐ。
      const hasActiveAction =
        runtime.enemy.slashUntilSec > runtime.elapsedSec
        || runtime.dyingEnemy.active
        || runtime.enemy.fadeAlpha < 1
        || runtime.guardPoseUntilSec > runtime.elapsedSec;
      const hudChanged =
        hud.remainSec !== lastRemainSec
        || hud.score !== lastScore
        || hud.countdownSec !== lastCountdownSec
        || hud.phase !== lastPhaseDrawn;

      if (hasActiveAction || hudChanged || now - lastDrawNow >= 120) {
        lastDrawNow = now;
        lastRemainSec = hud.remainSec;
        lastScore = hud.score;
        lastCountdownSec = hud.countdownSec;
        lastPhaseDrawn = hud.phase;
        canvasRef.current?.draw(runtime, hudRef.current);
      }

      rafRef.current = window.requestAnimationFrame(tick);
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current != null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      lastFrameRef.current = null;
    };
  }, [phase, countdownSec, isSettingsOpen, practiceMode, runId]);

  useEffect(() => {
    if (!import.meta.env.DEV || !qaHookRef) {
      return undefined;
    }
    if (qaMountIdRef.current === null) {
      qaMountIdRef.current = `training-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      onQaMount?.(qaMountIdRef.current);
    }
    const mountId = qaMountIdRef.current;
    qaHookRef.current = {
      mountId,
      forceClear: () => {
        const runtime = runtimeRef.current;
        if (phaseRef.current !== 'playing' || runtime.result !== 'playing') return;
        if (!Number.isFinite(runtime.durationSec)) {
          runtime.durationSec = runtime.elapsedSec;
        } else {
          runtime.elapsedSec = Math.max(runtime.elapsedSec, runtime.durationSec);
        }
      },
      forceGameOver: () => {
        const runtime = runtimeRef.current;
        if (phaseRef.current !== 'playing' || runtime.result !== 'playing') return;
        if (!Number.isFinite(runtime.durationSec)) {
          runtime.durationSec = runtime.elapsedSec;
        } else {
          runtime.elapsedSec = Math.max(runtime.elapsedSec, runtime.durationSec);
        }
      },
      answerCurrentQuestion: () => {
        const current = runtimeRef.current.question;
        if (phaseRef.current !== 'playing' || !current) return false;
        const targetMidis: number[] = [];
        current.notes.forEach((note, index) => {
          if (note.isTarget && !runtimeRef.current.correctTargetIndices.includes(index)) {
            targetMidis.push(note.midi);
          }
        });
        if (targetMidis.length === 0) return false;
        for (const midi of targetMidis) {
          handleNoteOnRef.current(midi);
        }
        return true;
      },
      getSnapshot: () => ({
        phase: phaseRef.current,
        runGeneration: runIdRef.current,
        practiceMode: practiceModeRef.current,
        audioContextState: bgmAudioCtxRef.current?.state ?? 'none',
        isPlaying: bgmAudioCtxRef.current?.state === 'running' && phaseRef.current === 'playing' && !isSettingsOpenRef.current,
        isPaused: bgmAudioCtxRef.current?.state === 'suspended',
        speedRatio: 1,
        preparedRatio: 1,
        score: runtimeRef.current.score,
        elapsedSec: runtimeRef.current.elapsedSec,
      }),
    };
    return () => {
      qaHookRef.current = null;
    };
  }, [qaHookRef, onQaMount]);

  return (
    <div className="training-game-screen fixed inset-0 z-[70] overflow-hidden bg-slate-950">
      <TrainingCanvas ref={canvasRef} className="absolute inset-0 h-full w-full" />

      {question && phase !== 'countdown' && (
        <div
          className="pointer-events-none absolute left-1/2 z-20 flex w-[min(720px,82vw)] -translate-x-1/2 flex-col items-center"
          style={{
            top: TRAINING_HUD_HEIGHT_PX + 8,
            height: staffBandHeight,
          }}
        >
          {question.promptLabel !== '' && (
            <p className={cn(
              'neon-game-prompt-label mb-1 shrink-0 text-center',
              'text-2xl leading-tight sm:text-[28px]',
            )}
            >
              {question.promptLabel}
            </p>
          )}
          <div className="flex min-h-0 w-full flex-1 items-center justify-center">
            <TrainingStaff
              question={question}
              correctIndices={correctIndices}
              showHints={showHints}
              kind={training.kind}
              unpressedNoteOpacity={staffNoteOpacity}
              clefMode={training.clefMode}
              fitParentHeight
              className="h-full w-full"
            />
          </div>
        </div>
      )}

      {phase === 'countdown' && (
        <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center bg-black/40">
          <span className="text-6xl font-bold text-white">{countdownSec}</span>
        </div>
      )}

      <div className="absolute right-3 top-3 z-40 flex gap-2">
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
          onClick={() => {
            markAudioUserInteraction();
            onExit();
          }}
        >
          {isEnglishCopy ? 'Exit' : '終了'}
        </button>
      </div>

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

      <EarTrainingSettingsModal
        isOpen={isSettingsOpen}
        isEnglishCopy={isEnglishCopy}
        onClose={() => setIsSettingsOpen(false)}
        midiDeviceId={settings.selectedMidiDevice}
        onMidiDeviceChange={handleMidiDeviceChange}
        isMidiConnected={isMidiConnected}
        practiceRunMode={{
          practiceMode,
          onApplyPracticeModeAndRestart: (nextMode) => restartInPlace(nextMode),
        }}
      />

      {phase === 'finished' && finalScore !== null && renderResult
        ? renderResult({
          score: finalScore,
          practiceMode,
          onRetry: () => restartInPlace(),
        })
        : null}
    </div>
  );
};
