import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useQuestCompleteJingleOnStageClear } from '@/hooks/useQuestCompleteJingle';
import EarTrainingSettingsModal from './EarTrainingSettingsModal';
import EarTrainingChordOSMDScore, {
  type EarTrainingChordOSMDScoreHandle,
} from './EarTrainingChordOSMDScore';
import EarTrainingPrecisionLoopOsmdScore, {
  type EarTrainingPrecisionLoopOsmdScoreHandle,
} from './EarTrainingPrecisionLoopOsmdScore';
import PrecisionNotesRenderer, {
  type PrecisionNotesRendererInstance,
} from '@/components/piano/PrecisionNotesRenderer';
import type {
  ClearConditions,
  EarTrainingGameState,
  EarTrainingPhrase,
  EarTrainingStage,
  PrecisionLessonRank,
} from '@/types';
import { useGameStore } from '@/stores/gameStore';
import { resolveCurrentSignupDeviceContext } from '@/utils/analytics/deviceContext';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import { cn } from '@/utils/cn';
import LoadProgressBar from '@/components/ui/LoadProgressBar';
import {
  markAudioUserInteraction,
  playNote,
  stopNote,
  updateGlobalVolume,
} from '@/utils/MidiController';
import type { GameMidiBindings } from '@/hooks/useGameMidiSession';
import { toCdnProxyUrl } from '@/utils/cdnProxy';
import {
  fetchEarTrainingMidi,
  fetchEarTrainingMusicXml,
  getCachedEarTrainingMusicXml,
  getCachedEarTrainingMidi,
  prefetchEarTrainingLobbyAssetsFromStage,
  storeEarTrainingMidi,
} from '@/utils/prefetchEarTrainingLobbyAssets';
import { resolveEarTrainingMusicXmlLoad } from '@/utils/resolveEarTrainingMusicXmlLoad';
import {
  preloadBattleCountInClick,
  preloadBattleGmPiano,
  ensureBattlePianoAudio,
} from '@/utils/ensureBattlePianoAudio';
import { getEarTrainingGameCopy } from '@/utils/earTrainingUiCopy';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { buildEarTrainingTimingAdjustmentHash } from '@/utils/earTrainingTimingAdjustmentLaunch';
import { useNavigateAppHash } from '@/hooks/useNavigateAppHash';
import { getEarTrainingLessonClearConditionText } from '@/utils/earTrainingLessonClearCondition';
import { EarTrainingChordVoicingPhrasePlayer } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import {
  computeChordOsmdScoreMaxMeasure,
  computeOsmdActiveMeasureFromTimeline,
} from '@/utils/earTrainingChordOsmdTimeline';
import {
  collectChordOsmdScoreLyricEvents,
  musicXmlIgnoresOctave,
  readBetweenStaffDistanceStaffHeightsFromMusicXml,
  joinScoreLyricVerseTexts,
  resolveActiveScoreLyricTextAtTime,
  type ChordOsmdScoreLyricEvent,
} from '@/utils/earTrainingChordOsmd';
import { ensureMusicXmlDeclaration } from '@/utils/musicXmlMapper';
import {
  applyPracticeTransposeToMusicXml,
  clampPracticeTransposeOffset,
  fifthsToPreferredKeyName,
  getPracticeTransposeTargetKeyName,
  readKeyFifthsFromMusicXml,
} from '@/utils/earTrainingPracticeTranspose';
import {
  clampPracticeSpeedPercent,
  effectivePracticeBpm,
  scalePracticePhraseLoopEndSec,
  scalePracticeTargetTimeSec,
  scalePracticeTimingWindowSec,
} from '@/utils/earTrainingPracticeSpeed';
import { detectMaxStaffLayersFromMusicXml } from '@/utils/earTrainingOsmdMusicXmlStaff';
import {
  clampPrecisionScoreBandHeightPx,
  hasSavedPrecisionScoreBandHeightPx,
  loadPrecisionScoreBandHeightPx,
  PRECISION_SCORE_BAND_DEFAULT_HEIGHT_PX,
  PRECISION_SCORE_BAND_MULTI_STAFF_DEFAULT_HEIGHT_PX,
  savePrecisionScoreBandHeightPx,
} from '@/utils/earTrainingPrecisionScorePreferences';
import { OSMD_SCROLL_LAYOUT_PRECISION } from '@/utils/earTrainingChordOsmdScoreScroll';
import {
  clampEarTrainingOsmdTimingAdjustmentMs,
  loadEarTrainingOsmdTimingAdjustmentMs,
  resolveOsmdCalibratedTargetTimeSec,
  resolveOsmdPlayheadTimelineSec,
  saveEarTrainingOsmdTimingAdjustmentMs,
} from '@/utils/earTrainingOsmdTimingAdjustment';
import {
  buildCanonicalPhraseNotes,
  canonicalNotesToPrecisionNotes,
  type EarTrainingTimingSource,
} from '@/utils/earTrainingCanonicalPhraseNotes';
import { logEarTrainingInputTimingTelemetry, logEarTrainingSamePitchGateRejectedTelemetry, logEarTrainingUnmatchedInputTimingTelemetry, resolveEarTrainingInputPhraseTimeSec } from '@/utils/earTrainingInputTimingTelemetry';
import {
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  expectedPitchCandidatesEqual,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import { isTooSoonForSamePitchRepeat } from '@/utils/pitchInput/samePitchRepeatGate';
import {
  calibratePrecisionNotes,
  resolvePrecisionDisplayKeyboardRange,
  type PrecisionKeyboardRange,
  type PrecisionNote,
} from '@/utils/earTrainingPrecisionNotes';
import {
  collectPrecisionExpectedPitchCandidates,
  createPrecisionRuntimeStates,
  findPrecisionNoteForInput,
  findNearestPendingPrecisionNote,
  isPrecisionWaitingForSamePitchRepeat,
  resolvePrecisionSamePitchRepeatMinIntervalMs,
  isPrecisionClearRank,
  mapPrecisionRankToLessonRank,
  markExpiredPrecisionNotesAsMiss,
  PRECISION_JUDGMENT_WINDOW_SEC,
  VOICE_JUDGMENT_ARRIVAL_GRACE_SEC,
  precisionGoodRate,
  precisionRankForGoodRate,
  resetPrecisionRuntimeStatesFromTime,
  shouldFinishPrecisionPhraseOnAudioEnded,
  type PrecisionNoteRuntimeState,
} from '@/utils/earTrainingPrecisionJudge';
import {
  loadEarTrainingPrecisionAutoPlayEnabled,
  PrecisionAutoPlayScheduler,
  saveEarTrainingPrecisionAutoPlayEnabled,
  type PrecisionAutoPlayCallbacks,
} from '@/utils/earTrainingPrecisionAutoPlay';
import { coachingRankMeetsTarget } from '@/utils/coachingTaskLaunch';
import {
  isCoachingGameplayContext,
  type EarTrainingStageFailurePayload,
} from '@/utils/coachingTaskClearBridge';
import {
  buildLoopWindowNotes,
  globalToLoopPosition,
  loopCycleWindowSize,
  loopOsmdTimelineSec,
  loopPracticeUniqueSemitones,
  loopSemitoneForCycle,
  resolveLoopWindow,
  type LoopTransposeDirection,
  type PrecisionLoopWindow,
} from '@/utils/earTrainingPrecisionLoop';
import { buildPrecisionNotesBySemitone } from '@/utils/earTrainingPrecisionLoopPreload';
import {
  isPrecisionPracticeRunMode,
  type PrecisionRunMode,
} from '@/utils/earTrainingPrecisionRunMode';
import { resolvePhraseBufferPrimingOffsetSec } from '@/utils/earTrainingPhrasePitchShiftPriming';

interface EarTrainingLessonContext {
  lessonId: string;
  lessonSongId: string;
  clearConditions: ClearConditions;
}

interface EarTrainingPrecisionScreenProps {
  stage: EarTrainingStage;
  lessonContext: EarTrainingLessonContext | null;
  initialPracticeMode: boolean;
  initialRunMode?: PrecisionRunMode;
  onLessonStageClear: (lessonRank: 'S' | 'A' | 'B' | 'C') => Promise<void>;
  onLessonStageFail?: (payload: EarTrainingStageFailurePayload) => void;
  onBack: () => void;
  onPracticeModeRestartFromSettings?: (nextPracticeMode: boolean) => void;
  onRunModeRestartFromSettings?: (nextRunMode: PrecisionRunMode) => void;
  earMidi: GameMidiBindings;
}

const INPUT_COOLDOWN_MS = 20;
const PIANO_HEIGHT = 96;
const TRANSPORT_HEIGHT = 112;
const SEEK_SLIDER_UI_UPDATE_INTERVAL_MS = 200;
/** ループ内シークが次の周回（＝別キー）へ飛ばないよう末尾に残す余白。 */
const LOOP_SEEK_TAIL_MARGIN_SEC = 0.02;
/** ループ1周目の基準キー選択肢（半音オフセット）。 */
const LOOP_BASE_SEMITONE_MIN = -6;
const LOOP_BASE_SEMITONE_MAX = 5;

const parseLoopTransposeDirection = (value: string): LoopTransposeDirection => {
  if (value === 'up' || value === 'fourthUp' || value === 'none') {
    return value;
  }
  return 'down';
};

const resolveInitialRunMode = (
  initialRunMode: PrecisionRunMode | undefined,
  initialPracticeMode: boolean,
): PrecisionRunMode => {
  if (initialRunMode) {
    return initialRunMode;
  }
  return initialPracticeMode ? 'practice' : 'performance';
};

const EarTrainingPrecisionScreen: React.FC<EarTrainingPrecisionScreenProps> = ({
  stage,
  lessonContext,
  initialPracticeMode,
  initialRunMode,
  onLessonStageClear,
  onLessonStageFail,
  onBack,
  onPracticeModeRestartFromSettings,
  onRunModeRestartFromSettings,
  earMidi,
}) => {
  const navigateAppHash = useNavigateAppHash();
  const { settings, updateSettings } = useGameStore();
  const { profile } = useAuthStore(state => ({ profile: state.profile }));
  const isAdmin = profile?.isAdmin === true;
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
  const ensureMinTwoOctaves = useMemo(() => {
    const { signup_device_category: category } = resolveCurrentSignupDeviceContext();
    return category !== 'mobile';
  }, []);

  const phrases = useMemo(
    () => (stage.phrases ?? []).slice().sort((a, b) => a.order_index - b.order_index),
    [stage.phrases],
  );
  const phrase = phrases[0] ?? null;

  const [runMode, setRunMode] = useState<PrecisionRunMode>(
    () => resolveInitialRunMode(initialRunMode, initialPracticeMode),
  );
  const runModeRef = useRef(runMode);
  const practiceMode = isPrecisionPracticeRunMode(runMode);
  const practiceModeRef = useRef(practiceMode);
  const [gameState, setGameState] = useState<EarTrainingGameState | 'paused'>('idle');
  const [musicXmlText, setMusicXmlText] = useState<string | null>(null);
  const [baseMusicXmlText, setBaseMusicXmlText] = useState<string | null>(null);
  const [scoreErrorText, setScoreErrorText] = useState<string | null>(null);
  const [practiceSpeedPercent, setPracticeSpeedPercent] = useState(100);
  const [timingAdjustmentMs, setTimingAdjustmentMs] = useState(
    () => loadEarTrainingOsmdTimingAdjustmentMs(),
  );
  const [precisionAutoPlayEnabled, setPrecisionAutoPlayEnabled] = useState(
    () => isAdmin && loadEarTrainingPrecisionAutoPlayEnabled(),
  );
  const [precisionNotes, setPrecisionNotes] = useState<PrecisionNote[]>([]);
  const [keyboardRange, setKeyboardRange] = useState<PrecisionKeyboardRange>({ minMidi: 60, maxMidi: 83 });
  const [activeMeasureNumber, setActiveMeasureNumber] = useState(1);
  const [scoreTimelineArmed, setScoreTimelineArmed] = useState(false);
  const [phraseRunId, setPhraseRunId] = useState(0);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [progressSaved, setProgressSaved] = useState(false);
  const [lastRank, setLastRank] = useState<PrecisionLessonRank | null>(null);
  const [lastGoodRate, setLastGoodRate] = useState<number | null>(null);
  const [activeLyricText, setActiveLyricText] = useState('');
  const [seekSliderSec, setSeekSliderSec] = useState(0);
  const [seekPreviewSec, setSeekPreviewSec] = useState(0);
  const [isSeekDragging, setIsSeekDragging] = useState(false);
  const [phraseDurationSec, setPhraseDurationSec] = useState(1);
  const [loopStartMeasure, setLoopStartMeasure] = useState(1);
  const [loopEndMeasure, setLoopEndMeasure] = useState(() => Math.max(1, stage.loop_measures));
  const [loopTransposeDirection, setLoopTransposeDirection] = useState<LoopTransposeDirection>('none');
  const [loopBaseSemitone, setLoopBaseSemitone] = useState(0);
  const [loopCycleIndex, setLoopCycleIndex] = useState(0);
  const [loopActiveSemitone, setLoopActiveSemitone] = useState(0);
  const [loopPreloadProgress, setLoopPreloadProgress] = useState<string | null>(null);
  const [loopPreloadRatio, setLoopPreloadRatio] = useState<number | undefined>(undefined);
  const [loopScoreXmlBySemitone, setLoopScoreXmlBySemitone] = useState<Map<number, string>>(new Map());
  const loopScoreXmlBySemitoneRef = useRef<Map<number, string>>(new Map());
  const notesViewportRef = useRef<HTMLDivElement | null>(null);
  const osmdScoreRef = useRef<EarTrainingChordOSMDScoreHandle | null>(null);
  const loopOsmdScoreRef = useRef<EarTrainingPrecisionLoopOsmdScoreHandle | null>(null);
  const maxOsmdMeasureRef = useRef(1);
  const [notesViewportSize, setNotesViewportSize] = useState({ width: 390, height: 400 });
  const [scoreBandHeightPx, setScoreBandHeightPx] = useState(() => {
    const saved = loadPrecisionScoreBandHeightPx();
    if (saved !== null && typeof window !== 'undefined') {
      return clampPrecisionScoreBandHeightPx(saved, window.innerHeight, { practiceMode });
    }
    return PRECISION_SCORE_BAND_DEFAULT_HEIGHT_PX;
  });
  const scoreBandResizeRafRef = useRef<number | null>(null);
  const scoreBandResizeDragRef = useRef<{ startY: number; startHeight: number } | null>(null);

  const phrasePlayerRef = useRef<EarTrainingChordVoicingPhrasePlayer | null>(null);
  const preparedRef = useRef<Awaited<ReturnType<EarTrainingChordVoicingPhrasePlayer['prepare']>> | null>(null);
  const notesRendererRef = useRef<PrecisionNotesRendererInstance | null>(null);
  const gameStateRef = useRef<EarTrainingGameState | 'paused'>('idle');
  const phraseRunIdRef = useRef(0);
  const loadedMusicXmlUrlRef = useRef<string | null>(null);
  const musicXmlTextRef = useRef<string | null>(null);
  const notesRef = useRef<PrecisionNote[]>([]);
  const timingSourceRef = useRef<EarTrainingTimingSource>('musicxml');
  const runtimeStatesRef = useRef<Map<string, PrecisionNoteRuntimeState>>(new Map());
  const phraseScoreLyricsRef = useRef<readonly ChordOsmdScoreLyricEvent[]>([]);
  const nextLyricIndexRef = useRef(0);
  const phraseLoopDurationSecRef = useRef(0);
  const phraseLoopEndSecRef = useRef(0);
  const phraseEndingRef = useRef(false);
  const progressSaveStartedRef = useRef(false);
  const lastInputAtByNoteRef = useRef<Map<number, number>>(new Map());
  const lastVoiceAcceptedAtMsRef = useRef<number | null>(null);
  const lastVoiceAcceptedPitchClassRef = useRef<number | null>(null);
  const voiceExpectedPitchCandidatesRef = useRef<ExpectedPitchCandidates>(EMPTY_EXPECTED_PITCH_CANDIDATES);
  const activeGoodNotesByMidiRef = useRef<Map<number, string>>(new Map());
  const practiceSpeedPercentRef = useRef(100);
  const timingAdjustmentMsRef = useRef(loadEarTrainingOsmdTimingAdjustmentMs());
  const handleNoteInputRef = useRef<(note: number, domTimeStampMs?: number) => void>(() => undefined);
  const handleNoteReleaseRef = useRef<(note: number) => void>(() => undefined);
  const finishPhraseRef = useRef<() => void>(() => undefined);
  const phraseTimeSecRef = useRef(0);
  const baseMidiDataRef = useRef<Uint8Array | null>(null);
  const seekSliderSecRef = useRef(0);
  const lastSeekSliderUiUpdateMsRef = useRef(0);
  const isSeekDraggingRef = useRef(false);
  const wasPlayingBeforeSeekRef = useRef(false);
  const activeMeasureNumberRef = useRef(1);
  const hasSyncedPhraseStartPlayheadRef = useRef(false);
  const precisionAutoPlayEnabledRef = useRef(precisionAutoPlayEnabled);
  const autoPlaySchedulerRef = useRef(new PrecisionAutoPlayScheduler());
  const autoPlayCallbacksRef = useRef<PrecisionAutoPlayCallbacks>({
    onNoteOn: () => undefined,
    onNoteOff: () => undefined,
  });
  const autoPlayHoldCountRef = useRef<Map<number, number>>(new Map());
  const loopBuffersRef = useRef<Map<number, AudioBuffer>>(new Map());
  const notesBySemitoneRef = useRef<Map<number, PrecisionNote[]>>(new Map());
  const loopWindowRef = useRef<PrecisionLoopWindow>(resolveLoopWindow({
    startMeasure: 1,
    endMeasure: Math.max(1, stage.loop_measures),
    measureDurationSec: 2,
  }));
  const loopCycleWindowSizeRef = useRef(2);
  const lastLoopCycleIndexRef = useRef(-1);
  const loopTransposeDirectionRef = useRef<LoopTransposeDirection>('none');
  const loopBaseSemitoneRef = useRef(0);
  const loopStartMeasureRef = useRef(1);
  const loopEndMeasureRef = useRef(Math.max(1, stage.loop_measures));
  const startBattleRef = useRef<() => void>(() => undefined);
  useQuestCompleteJingleOnStageClear(
    gameState === 'paused' ? 'playingPhrase' : gameState as EarTrainingGameState,
  );

  useEffect(() => {
    notesRendererRef.current?.setPracticeKeyboardHighlight(practiceMode);
  }, [practiceMode]);

  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => { runModeRef.current = runMode; }, [runMode]);
  useEffect(() => { practiceModeRef.current = practiceMode; }, [practiceMode]);
  useEffect(() => { loopTransposeDirectionRef.current = loopTransposeDirection; }, [loopTransposeDirection]);
  useEffect(() => { loopBaseSemitoneRef.current = loopBaseSemitone; }, [loopBaseSemitone]);
  useEffect(() => {
    loopScoreXmlBySemitoneRef.current = loopScoreXmlBySemitone;
  }, [loopScoreXmlBySemitone]);
  useEffect(() => { loopStartMeasureRef.current = loopStartMeasure; }, [loopStartMeasure]);
  useEffect(() => { loopEndMeasureRef.current = loopEndMeasure; }, [loopEndMeasure]);
  useEffect(() => { practiceSpeedPercentRef.current = practiceSpeedPercent; }, [practiceSpeedPercent]);
  useEffect(() => { timingAdjustmentMsRef.current = timingAdjustmentMs; }, [timingAdjustmentMs]);
  useEffect(() => { precisionAutoPlayEnabledRef.current = precisionAutoPlayEnabled; }, [precisionAutoPlayEnabled]);
  useEffect(() => { notesRef.current = precisionNotes; }, [precisionNotes]);
  useEffect(() => {
    autoPlaySchedulerRef.current.setNotes(precisionNotes);
  }, [precisionNotes]);

  useEffect(() => {
    updateGlobalVolume(settings.midiVolume ?? 0.8);
  }, [settings.midiVolume]);

  useEffect(() => {
    phrasePlayerRef.current?.setVolume(settings.musicVolume * settings.masterVolume);
  }, [settings.masterVolume, settings.musicVolume]);

  const measureDurationSec = useMemo(
    () => (60 / Math.max(1, effectivePracticeBpm(stage.bpm, practiceMode ? practiceSpeedPercent : 100)))
      * Math.max(1, stage.beats_per_measure),
    [practiceMode, practiceSpeedPercent, stage.beats_per_measure, stage.bpm],
  );

  const countInDurationSec = useMemo(
    () => (60 / Math.max(1, effectivePracticeBpm(stage.bpm, practiceMode ? practiceSpeedPercent : 100)))
      * Math.max(0, stage.count_in_beats),
    [practiceMode, practiceSpeedPercent, stage.bpm, stage.count_in_beats],
  );


  useEffect(() => {
    const element = notesViewportRef.current;
    if (!element || typeof ResizeObserver === 'undefined') {
      return undefined;
    }
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) {
        return;
      }
      const { width, height } = entry.contentRect;
      if (width <= 0 || height <= 0) {
        return;
      }
      setNotesViewportSize(current => (
        current.width === width && current.height === height
          ? current
          : { width, height }
      ));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    void prefetchEarTrainingLobbyAssetsFromStage(stage);
    void preloadBattleGmPiano();
    void preloadBattleCountInClick();
  }, [stage]);

  const resolveEffectiveTargetTimeSec = useCallback((targetTimeSec: number): number => {
    if (!practiceModeRef.current) {
      return targetTimeSec;
    }
    return scalePracticeTargetTimeSec(targetTimeSec, practiceSpeedPercentRef.current);
  }, []);

  const resolveCalibratedTargetTimeSec = useCallback((targetTimeSec: number): number => (
    resolveOsmdCalibratedTargetTimeSec(
      resolveEffectiveTargetTimeSec(targetTimeSec),
      timingAdjustmentMsRef.current,
    )
  ), [resolveEffectiveTargetTimeSec]);

  const resolveEffectiveTimingWindowSec = useCallback((baseSec: number): number => {
    if (!practiceModeRef.current) {
      return baseSec;
    }
    return scalePracticeTimingWindowSec(baseSec, practiceSpeedPercentRef.current);
  }, []);

  const resolveEffectivePracticeBpm = useCallback((): number => (
    effectivePracticeBpm(stage.bpm, practiceModeRef.current ? practiceSpeedPercentRef.current : 100)
  ), [stage.bpm]);

  const refreshMaxOsmdMeasure = useCallback((): void => {
    maxOsmdMeasureRef.current = computeChordOsmdScoreMaxMeasure(
      phraseLoopDurationSecRef.current,
      resolveEffectivePracticeBpm(),
      stage.beats_per_measure,
      stage.loop_measures,
      notesRef.current,
    );
  }, [resolveEffectivePracticeBpm, stage.beats_per_measure, stage.loop_measures]);

  const applyLoopCycleTransition = useCallback((cycleIndex: number): void => {
    const semitone = loopSemitoneForCycle(
      cycleIndex,
      loopTransposeDirectionRef.current,
      loopBaseSemitoneRef.current,
    );
    const windowNotes = buildLoopWindowNotes({
      notesBySemitone: notesBySemitoneRef.current,
      cycleIndex,
      windowSize: loopCycleWindowSizeRef.current,
      loopWindow: loopWindowRef.current,
      direction: loopTransposeDirectionRef.current,
      baseSemitone: loopBaseSemitoneRef.current,
      resolveCalibratedStartSec: resolveCalibratedTargetTimeSec,
    });
    runtimeStatesRef.current = createPrecisionRuntimeStates(windowNotes);
    notesRef.current = windowNotes;
    setPrecisionNotes(windowNotes);
    const displayRange = resolvePrecisionDisplayKeyboardRange(
      windowNotes.map(note => note.midi),
      settings.webKeyboardDisplayMode ?? 'questionRangeFit',
      { ensureMinTwoOctaves },
    );
    setKeyboardRange(displayRange);
    setLoopCycleIndex(cycleIndex);
    setLoopActiveSemitone(semitone);
    notesRendererRef.current?.setNotes(windowNotes);
    notesRendererRef.current?.setKeyboardRange(displayRange.minMidi, displayRange.maxMidi);
    notesRendererRef.current?.setRuntimeStates(runtimeStatesRef.current);
    autoPlaySchedulerRef.current.setNotes(windowNotes);
    autoPlaySchedulerRef.current.reset();
  }, [
    ensureMinTwoOctaves,
    resolveCalibratedTargetTimeSec,
    settings.webKeyboardDisplayMode,
  ]);

  const syncPlayheadForTimeline = useCallback((phraseTimeSec: number, animating?: boolean): void => {
    const isAnimating = animating ?? (
      gameStateRef.current === 'countIn' || gameStateRef.current === 'playingPhrase'
    );
    let measureNumber: number;
    let timelineForOsmd = phraseTimeSec;

    if (practiceModeRef.current && phraseTimeSec >= 0) {
      const { localSec, cycleIndex } = globalToLoopPosition(
        phraseTimeSec,
        loopWindowRef.current.durationSec,
      );
      if (cycleIndex !== lastLoopCycleIndexRef.current) {
        lastLoopCycleIndexRef.current = cycleIndex;
        applyLoopCycleTransition(cycleIndex);
      }
      const osmdTimeline = loopOsmdTimelineSec(
        localSec,
        measureDurationSec,
        loopWindowRef.current,
      );
      timelineForOsmd = resolveOsmdPlayheadTimelineSec(
        osmdTimeline.phraseTimelineSec,
        timingAdjustmentMsRef.current,
      );
      measureNumber = computeOsmdActiveMeasureFromTimeline(
        Math.max(0, timelineForOsmd),
        measureDurationSec,
        maxOsmdMeasureRef.current,
      );
    } else {
      timelineForOsmd = resolveOsmdPlayheadTimelineSec(
        phraseTimeSec,
        timingAdjustmentMsRef.current,
      );
      measureNumber = computeOsmdActiveMeasureFromTimeline(
        timelineForOsmd,
        measureDurationSec,
        maxOsmdMeasureRef.current,
      );
    }

    if (measureNumber !== activeMeasureNumberRef.current) {
      activeMeasureNumberRef.current = measureNumber;
      setActiveMeasureNumber(measureNumber);
    }
    const scoreHandle = practiceModeRef.current && loopScoreXmlBySemitoneRef.current.size > 0
      ? loopOsmdScoreRef.current
      : osmdScoreRef.current;
    scoreHandle?.syncPlayhead({
      phraseTimelineSec: timelineForOsmd,
      activeMeasureNumber: measureNumber,
      animating: isAnimating,
    });
  }, [applyLoopCycleTransition, measureDurationSec]);

  const ensurePhrasePlayer = useCallback((): EarTrainingChordVoicingPhrasePlayer => {
    if (!phrasePlayerRef.current) {
      phrasePlayerRef.current = new EarTrainingChordVoicingPhrasePlayer();
    }
    return phrasePlayerRef.current;
  }, []);

  const stopPhraseAudio = useCallback((): void => {
    phrasePlayerRef.current?.stop();
  }, []);

  const syncRendererTime = useCallback((phraseTimeSec: number): void => {
    phraseTimeSecRef.current = phraseTimeSec;
    notesRendererRef.current?.setPhraseTimeSec(phraseTimeSec);
  }, []);

  const syncRendererStates = useCallback((): void => {
    notesRendererRef.current?.setRuntimeStates(runtimeStatesRef.current);
  }, []);

  const syncRenderer = useCallback((phraseTimeSec: number): void => {
    syncRendererTime(phraseTimeSec);
    syncRendererStates();
  }, [syncRendererStates, syncRendererTime]);

  /** ループ中はシークバーを周回内の位置で扱うため、グローバル秒から周回頭の秒を求める。 */
  const loopCycleBaseSec = useCallback((globalSec: number): number => {
    if (!practiceModeRef.current) {
      return 0;
    }
    const durationSec = Math.max(1e-6, loopWindowRef.current.durationSec);
    return Math.floor(Math.max(0, globalSec) / durationSec) * durationSec;
  }, []);

  const updateSeekSliderUi = useCallback((phraseTimeSec: number, force = false): void => {
    seekSliderSecRef.current = phraseTimeSec;
    const now = performance.now();
    if (!force && now - lastSeekSliderUiUpdateMsRef.current < SEEK_SLIDER_UI_UPDATE_INTERVAL_MS) {
      return;
    }
    lastSeekSliderUiUpdateMsRef.current = now;
    setSeekSliderSec(phraseTimeSec - loopCycleBaseSec(phraseTimeSec));
  }, [loopCycleBaseSec]);

  const beginLoopSessionFromPreloadedBuffers = useCallback((runId: number): void => {
    const player = phrasePlayerRef.current;
    const buffersBySemitone = loopBuffersRef.current;
    if (!player || buffersBySemitone.size === 0) {
      return;
    }
    const loopWindow = loopWindowRef.current;
    const primingOffsetSec = resolvePhraseBufferPrimingOffsetSec([...buffersBySemitone.values()]);
    phraseLoopDurationSecRef.current = loopWindow.durationSec;
    phraseLoopEndSecRef.current = loopWindow.durationSec;
    setPhraseDurationSec(loopWindow.durationSec);
    refreshMaxOsmdMeasure();
    lastLoopCycleIndexRef.current = -1;
    applyLoopCycleTransition(0);

    setScoreTimelineArmed(true);
    activeMeasureNumberRef.current = loopWindow.startMeasure;
    setActiveMeasureNumber(loopWindow.startMeasure);
    phraseTimeSecRef.current = 0;
    updateSeekSliderUi(0, true);
    syncPlayheadForTimeline(0, false);
    gameStateRef.current = 'countIn';
    setGameState('countIn');

    player.startLoopSession({
      buffersBySemitone,
      semitoneForCycle: (cycleIndex) => loopSemitoneForCycle(
        cycleIndex,
        loopTransposeDirectionRef.current,
        loopBaseSemitoneRef.current,
      ),
      // 実効BPMに速度が織り込まれているため、ループ窓の秒はそのまま処理済みバッファの秒になる。
      loopStartSec: loopWindow.startSec,
      loopDurationSec: loopWindow.durationSec,
      loopPrimingOffsetSec: primingOffsetSec,
      phraseGain: settings.musicVolume * settings.masterVolume,
      countInBeats: stage.count_in_beats,
      bpm: resolveEffectivePracticeBpm(),
      beatGain: settings.musicVolume * settings.masterVolume,
      onPhraseStarted: () => {
        if (phraseRunIdRef.current !== runId) {
          return;
        }
        gameStateRef.current = 'playingPhrase';
        setGameState('playingPhrase');
      },
    });
  }, [
    applyLoopCycleTransition,
    refreshMaxOsmdMeasure,
    resolveEffectivePracticeBpm,
    settings.masterVolume,
    settings.musicVolume,
    stage.count_in_beats,
    syncPlayheadForTimeline,
    updateSeekSliderUi,
  ]);

  const applyLoopRangeAndRestart = useCallback((): void => {
    if (!practiceModeRef.current) {
      return;
    }
    const direction = loopTransposeDirectionRef.current;
    const baseSemitone = loopBaseSemitoneRef.current;
    const neededSemitones = loopPracticeUniqueSemitones(direction, baseSemitone);
    const canReusePreload = neededSemitones.every(
      (semitone) => loopBuffersRef.current.has(semitone) && notesBySemitoneRef.current.has(semitone),
    );

    if (!canReusePreload) {
      startBattleRef.current();
      return;
    }

    const localMeasureDurationSec = (60 / Math.max(1, effectivePracticeBpm(
      stage.bpm,
      practiceSpeedPercentRef.current,
    ))) * Math.max(1, stage.beats_per_measure);
    const loopWindow = resolveLoopWindow({
      startMeasure: loopStartMeasureRef.current,
      endMeasure: loopEndMeasureRef.current,
      measureDurationSec: localMeasureDurationSec,
    });
    loopWindowRef.current = loopWindow;
    loopCycleWindowSizeRef.current = loopCycleWindowSize(loopWindow.durationSec);
    lastLoopCycleIndexRef.current = -1;

    markAudioUserInteraction();
    const runId = phraseRunIdRef.current;
    phrasePlayerRef.current?.stop();
    beginLoopSessionFromPreloadedBuffers(runId);
  }, [beginLoopSessionFromPreloadedBuffers, stage.beats_per_measure, stage.bpm]);

  const rebuildPrecisionNotes = useCallback((xmlText: string | null): void => {
    const classificationBpm = resolveEffectivePracticeBpm();
    const isSwing = stage.is_swing === true;
    const canonical = buildCanonicalPhraseNotes({
      musicXmlText: xmlText,
      midiData: baseMidiDataRef.current,
      bpm: stage.bpm,
      beatsPerMeasure: stage.beats_per_measure,
      isSwing,
      transposeOffset: 0,
      audioAnchorMs: phrase?.audio_anchor_ms,
    });
    timingSourceRef.current = canonical.timingSource;
    const builtNotes = canonicalNotesToPrecisionNotes(canonical.notes, classificationBpm);
    const calibratedNotes = calibratePrecisionNotes(builtNotes, {
      resolveCalibratedStartSec: resolveCalibratedTargetTimeSec,
      practiceMode: practiceModeRef.current,
      practiceSpeedPercent: practiceSpeedPercentRef.current,
      classificationBpm,
    });
    const displayRange = resolvePrecisionDisplayKeyboardRange(
      calibratedNotes.map(note => note.midi),
      settings.webKeyboardDisplayMode ?? 'questionRangeFit',
      { ensureMinTwoOctaves },
    );
    setPrecisionNotes(calibratedNotes);
    setKeyboardRange(displayRange);
    runtimeStatesRef.current = createPrecisionRuntimeStates(calibratedNotes);
    refreshMaxOsmdMeasure();
    notesRendererRef.current?.setNotes(calibratedNotes);
    notesRendererRef.current?.setKeyboardRange(displayRange.minMidi, displayRange.maxMidi);
    syncRenderer(phrasePlayerRef.current?.getPhraseTimelineSec() ?? 0);
    autoPlaySchedulerRef.current.setNotes(calibratedNotes);
    autoPlaySchedulerRef.current.reset();
  }, [
    phrase?.audio_anchor_ms,
    resolveCalibratedTargetTimeSec,
    resolveEffectivePracticeBpm,
    refreshMaxOsmdMeasure,
    stage.beats_per_measure,
    stage.bpm,
    stage.is_swing,
    syncRenderer,
    settings.webKeyboardDisplayMode,
    ensureMinTwoOctaves,
  ]);

  const loadPrecisionMidi = useCallback(async (
    targetPhrase: EarTrainingPhrase,
    runId: number,
  ): Promise<Uint8Array | null> => {
    const rawUrl = targetPhrase.midi_url?.trim();
    if (!rawUrl) {
      baseMidiDataRef.current = null;
      return null;
    }
    const cached = getCachedEarTrainingMidi(rawUrl);
    if (cached) {
      baseMidiDataRef.current = cached;
      return cached;
    }
    try {
      const data = await fetchEarTrainingMidi(rawUrl);
      if (phraseRunIdRef.current !== runId) {
        return null;
      }
      if (!data) {
        baseMidiDataRef.current = null;
        return null;
      }
      storeEarTrainingMidi(rawUrl, data);
      baseMidiDataRef.current = data;
      return data;
    } catch {
      baseMidiDataRef.current = null;
      return null;
    }
  }, []);

  useEffect(() => {
    musicXmlTextRef.current = musicXmlText;
  }, [musicXmlText]);

  const loadMusicXml = useCallback(async (targetPhrase: EarTrainingPhrase, runId: number): Promise<string | null> => {
    const rawUrl = targetPhrase.music_xml_url?.trim();
    if (!rawUrl) {
      setMusicXmlText(null);
      setBaseMusicXmlText(null);
      loadedMusicXmlUrlRef.current = null;
      setScoreErrorText(t('earTraining.musicXmlMissing'));
      return null;
    }
    const resolveDisplayXml = (normalizedBase: string): string => {
      const offset = practiceModeRef.current ? loopBaseSemitoneRef.current : 0;
      return applyPracticeTransposeToMusicXml(normalizedBase, offset);
    };
    const fetched = await fetchEarTrainingMusicXml(rawUrl);
    if (phraseRunIdRef.current !== runId) {
      return null;
    }
    const resolved = resolveEarTrainingMusicXmlLoad({
      rawUrl,
      fetched,
      cachedText: getCachedEarTrainingMusicXml(rawUrl),
      existingLoadedUrl: loadedMusicXmlUrlRef.current,
      existingMusicXmlText: musicXmlTextRef.current,
    });
    if (resolved.keepExistingDisplay) {
      return musicXmlTextRef.current;
    }
    if (resolved.shouldShowFetchError) {
      setMusicXmlText(null);
      setBaseMusicXmlText(null);
      loadedMusicXmlUrlRef.current = null;
      setScoreErrorText(t('earTraining.musicXmlLoadFailed'));
      return null;
    }
    if (!resolved.normalizedBase) {
      return null;
    }
    const normalizedText = ensureMusicXmlDeclaration(resolved.normalizedBase);
    setBaseMusicXmlText(normalizedText);
    const displayXml = resolveDisplayXml(normalizedText);
    setMusicXmlText(displayXml);
    setScoreErrorText(null);
    loadedMusicXmlUrlRef.current = rawUrl;
    return displayXml;
  }, [isEnglishCopy]);

  const requiredLessonRank = useMemo(() => {
    const raw = lessonContext?.clearConditions?.rank;
    if (typeof raw === 'string' && raw.trim()) {
      return raw.trim().toUpperCase();
    }
    return isCoachingGameplayContext() ? 'B' : null;
  }, [lessonContext?.clearConditions?.rank]);

  const finishStageClear = useCallback(async (rank: PrecisionLessonRank, goodRate: number) => {
    setLastRank(rank);
    setLastGoodRate(goodRate);
    setGameState('stageClear');
    if (
      practiceMode ||
      !lessonContext ||
      progressSaveStartedRef.current
    ) {
      return;
    }
    if (!isPrecisionClearRank(rank) || !coachingRankMeetsTarget(rank, requiredLessonRank)) {
      progressSaveStartedRef.current = true;
      onLessonStageFail?.({
        outcome: 'condition_failed',
        achievedRank: rank,
        score: Math.round(goodRate * 100),
        metrics: {
          result: 'rank_not_met',
          good_rate: Math.round(goodRate * 100),
          rank,
          required_rank: requiredLessonRank,
        },
      });
      return;
    }
    progressSaveStartedRef.current = true;
    await onLessonStageClear(mapPrecisionRankToLessonRank(rank));
    setProgressSaved(true);
  }, [lessonContext, onLessonStageClear, onLessonStageFail, practiceMode, requiredLessonRank]);

  const tryFinishPhraseOnAudioEnded = useCallback((): void => {
    const phraseTimeSec = phrasePlayerRef.current?.getPhraseTimelineSec() ?? null;
    if (shouldFinishPrecisionPhraseOnAudioEnded(phraseTimeSec, phraseLoopEndSecRef.current)) {
      finishPhraseRef.current();
    }
  }, []);

  const finishPhrase = useCallback(() => {
    if (phraseEndingRef.current) {
      return;
    }
    phraseEndingRef.current = true;
    if (precisionAutoPlayEnabledRef.current) {
      autoPlaySchedulerRef.current.releaseAllActive(autoPlayCallbacksRef.current);
      autoPlaySchedulerRef.current.reset();
      for (const midi of autoPlayHoldCountRef.current.keys()) {
        notesRendererRef.current?.highlightKey(midi, false);
        void stopNote(midi);
      }
      autoPlayHoldCountRef.current.clear();
    }
    markExpiredPrecisionNotesAsMiss(
      notesRef.current,
      runtimeStatesRef.current,
      phraseLoopEndSecRef.current,
      resolveEffectiveTimingWindowSec(PRECISION_JUDGMENT_WINDOW_SEC),
    );
    stopPhraseAudio();
    if (settings.inputMethod === 'voice') {
      voiceExpectedPitchCandidatesRef.current = EMPTY_EXPECTED_PITCH_CANDIDATES;
      earMidi.setExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    }
    const rate = precisionGoodRate(notesRef.current, runtimeStatesRef.current);
    const rank = precisionRankForGoodRate(rate);
    if (practiceModeRef.current) {
      const endSec = phraseLoopEndSecRef.current;
      updateSeekSliderUi(endSec, true);
      syncRenderer(endSec);
      syncPlayheadForTimeline(endSec, false);
      gameStateRef.current = 'paused';
      setGameState('paused');
      phraseEndingRef.current = false;
      return;
    }
    void finishStageClear(rank, rate);
  }, [
    earMidi,
    finishStageClear,
    resolveEffectiveTimingWindowSec,
    settings.inputMethod,
    stopPhraseAudio,
    syncPlayheadForTimeline,
    syncRenderer,
    updateSeekSliderUi,
  ]);

  useEffect(() => {
    finishPhraseRef.current = finishPhrase;
  }, [finishPhrase]);

  const resetRuntimeStatesForSeekTime = useCallback((clamped: number): void => {
    resetPrecisionRuntimeStatesFromTime(
      notesRef.current,
      runtimeStatesRef.current,
      clamped,
      resolveEffectiveTimingWindowSec(PRECISION_JUDGMENT_WINDOW_SEC),
    );
    autoPlaySchedulerRef.current.syncAfterSeek(clamped, runtimeStatesRef.current);
    activeGoodNotesByMidiRef.current.clear();
    autoPlayHoldCountRef.current.clear();
    nextLyricIndexRef.current = 0;
    setActiveLyricText(resolveActiveScoreLyricTextAtTime(
      phraseScoreLyricsRef.current,
      clamped,
      resolveCalibratedTargetTimeSec,
    ));
    for (let i = 0; i < phraseScoreLyricsRef.current.length; i += 1) {
      const lyric = phraseScoreLyricsRef.current[i];
      if (lyric && resolveCalibratedTargetTimeSec(lyric.targetTimeSec) <= clamped) {
        nextLyricIndexRef.current = i + 1;
      }
    }
  }, [resolveCalibratedTargetTimeSec, resolveEffectiveTimingWindowSec]);

  const beginSeekInteraction = useCallback((): void => {
    if (isSeekDraggingRef.current) {
      return;
    }
    isSeekDraggingRef.current = true;
    setIsSeekDragging(true);
    wasPlayingBeforeSeekRef.current = gameStateRef.current === 'playingPhrase'
      || gameStateRef.current === 'countIn';
    if (wasPlayingBeforeSeekRef.current) {
      const player = phrasePlayerRef.current;
      if (player && (preparedRef.current || player.isLoopSessionActive())) {
        const pausedAt = player.pause();
        gameStateRef.current = 'paused';
        setGameState('paused');
        updateSeekSliderUi(pausedAt, true);
        syncRenderer(pausedAt);
        syncPlayheadForTimeline(pausedAt, false);
        setSeekPreviewSec(pausedAt - loopCycleBaseSec(pausedAt));
      }
    } else {
      const currentSec = seekSliderSecRef.current;
      setSeekPreviewSec(currentSec - loopCycleBaseSec(currentSec));
    }
  }, [loopCycleBaseSec, syncPlayheadForTimeline, syncRenderer, updateSeekSliderUi]);

  /** targetSec はシークバー上の値（ループ中は周回内の秒）。 */
  const updateSeekPreview = useCallback((targetSec: number): void => {
    if (!isSeekDraggingRef.current) {
      return;
    }
    setSeekPreviewSec(Math.max(0, Math.min(phraseLoopEndSecRef.current, targetSec)));
  }, []);

  /** targetSec はグローバルなフレーズタイムライン秒。 */
  const commitSeekPosition = useCallback((targetSec: number, resumePlayback: boolean): void => {
    isSeekDraggingRef.current = false;
    setIsSeekDragging(false);
    const player = phrasePlayerRef.current;
    if (practiceModeRef.current && player?.isLoopSessionActive()) {
      const durationSec = Math.max(1e-6, loopWindowRef.current.durationSec);
      const cycleBase = loopCycleBaseSec(seekSliderSecRef.current);
      const clamped = Math.min(
        Math.max(targetSec, cycleBase),
        cycleBase + Math.max(0, durationSec - LOOP_SEEK_TAIL_MARGIN_SEC),
      );
      resetRuntimeStatesForSeekTime(clamped);
      updateSeekSliderUi(clamped, true);
      syncRenderer(clamped);
      hasSyncedPhraseStartPlayheadRef.current = clamped >= 0;
      syncPlayheadForTimeline(clamped, resumePlayback);
      if (resumePlayback) {
        player.resumeLoopSessionFromTimelineSec(clamped);
        gameStateRef.current = 'playingPhrase';
        setGameState('playingPhrase');
      } else {
        gameStateRef.current = 'paused';
        setGameState('paused');
      }
      return;
    }
    const clamped = Math.max(0, Math.min(phraseLoopEndSecRef.current, targetSec));
    const prepared = preparedRef.current;
    if (!player || !prepared) {
      phraseTimeSecRef.current = clamped;
      updateSeekSliderUi(clamped, true);
      return;
    }
    resetRuntimeStatesForSeekTime(clamped);
    player.stop();
    updateSeekSliderUi(clamped, true);
    syncRenderer(clamped);
    hasSyncedPhraseStartPlayheadRef.current = clamped >= 0;
    syncPlayheadForTimeline(clamped, resumePlayback);

    if (resumePlayback) {
      player.playPrepared({
        prepared,
        phraseGain: settings.musicVolume * settings.masterVolume,
        startOffsetSec: clamped,
        onPhraseStarted: () => {
          gameStateRef.current = 'playingPhrase';
          setGameState('playingPhrase');
        },
        onEnded: () => tryFinishPhraseOnAudioEnded(),
      });
    } else {
      gameStateRef.current = 'paused';
      setGameState('paused');
    }
  }, [
    loopCycleBaseSec,
    resetRuntimeStatesForSeekTime,
    tryFinishPhraseOnAudioEnded,
    settings.masterVolume,
    settings.musicVolume,
    syncPlayheadForTimeline,
    syncRenderer,
    updateSeekSliderUi,
  ]);

  /** targetSec はシークバー上の値（ループ中は周回内の秒）。 */
  const endSeekInteraction = useCallback((targetSec: number): void => {
    const cycleBase = loopCycleBaseSec(seekSliderSecRef.current);
    commitSeekPosition(cycleBase + targetSec, wasPlayingBeforeSeekRef.current);
  }, [commitSeekPosition, loopCycleBaseSec]);

  const seekBySeconds = useCallback((deltaSec: number): void => {
    const base = gameStateRef.current === 'playingPhrase' || gameStateRef.current === 'countIn'
      ? (phrasePlayerRef.current?.getPhraseTimelineSec() ?? seekSliderSecRef.current)
      : seekSliderSecRef.current;
    const resume = gameStateRef.current === 'playingPhrase' || gameStateRef.current === 'countIn';
    commitSeekPosition(base + deltaSec, resume);
  }, [commitSeekPosition]);

  const handlePhraseTimelineTick = useCallback(() => {
    const state = gameStateRef.current;
    if (state !== 'countIn' && state !== 'playingPhrase') {
      return;
    }
    const phraseTimeSec = phrasePlayerRef.current?.getPhraseTimelineSec();
    if (phraseTimeSec == null || !Number.isFinite(phraseTimeSec)) {
      return;
    }
    if (phraseTimeSec < 0) {
      hasSyncedPhraseStartPlayheadRef.current = false;
      syncPlayheadForTimeline(phraseTimeSec, true);
    } else {
      hasSyncedPhraseStartPlayheadRef.current = true;
      syncPlayheadForTimeline(phraseTimeSec, true);
    }
    const windowSec = resolveEffectiveTimingWindowSec(PRECISION_JUDGMENT_WINDOW_SEC);
    const newlyMissed = markExpiredPrecisionNotesAsMiss(
      notesRef.current,
      runtimeStatesRef.current,
      phraseTimeSec,
      windowSec,
      settings.inputMethod === 'voice' ? VOICE_JUDGMENT_ARRIVAL_GRACE_SEC : 0,
    );
    if (newlyMissed > 0) {
      syncRendererStates();
    }
    if (settings.inputMethod === 'voice') {
      const nextCandidates = collectPrecisionExpectedPitchCandidates(
        notesRef.current,
        runtimeStatesRef.current,
        phraseTimeSec,
        windowSec,
      );
      if (!expectedPitchCandidatesEqual(voiceExpectedPitchCandidatesRef.current, nextCandidates)) {
        voiceExpectedPitchCandidatesRef.current = nextCandidates;
        earMidi.setExpectedPitchCandidates(nextCandidates);
      }
    }
    if (precisionAutoPlayEnabledRef.current) {
      const autoPlayChanged = autoPlaySchedulerRef.current.tick(
        phraseTimeSec,
        runtimeStatesRef.current,
        autoPlayCallbacksRef.current,
      );
      if (autoPlayChanged) {
        syncRendererStates();
      }
    }
    while (
      nextLyricIndexRef.current < phraseScoreLyricsRef.current.length
      && phraseTimeSec + 1e-9 >= resolveCalibratedTargetTimeSec(
        phraseScoreLyricsRef.current[nextLyricIndexRef.current]?.targetTimeSec ?? 0,
      )
    ) {
      const batchStartIndex = nextLyricIndexRef.current;
      const batchTime = resolveCalibratedTargetTimeSec(
        phraseScoreLyricsRef.current[batchStartIndex]?.targetTimeSec ?? 0,
      );
      const batchLyrics: ChordOsmdScoreLyricEvent[] = [];
      while (
        nextLyricIndexRef.current < phraseScoreLyricsRef.current.length
        && Math.abs(
          resolveCalibratedTargetTimeSec(
            phraseScoreLyricsRef.current[nextLyricIndexRef.current]?.targetTimeSec ?? 0,
          ) - batchTime,
        ) < 1e-9
      ) {
        const lyric = phraseScoreLyricsRef.current[nextLyricIndexRef.current];
        if (lyric) {
          batchLyrics.push(lyric);
        }
        nextLyricIndexRef.current += 1;
      }
      const pickedText = joinScoreLyricVerseTexts(batchLyrics);
      if (pickedText.length > 0) {
        setActiveLyricText(pickedText);
      }
    }
    updateSeekSliderUi(phraseTimeSec);
    syncRendererTime(phraseTimeSec);
    if (
      !practiceModeRef.current
      && state === 'playingPhrase'
      && phraseTimeSec >= phraseLoopEndSecRef.current
    ) {
      finishPhraseRef.current();
    }
  }, [
    earMidi,
    settings.inputMethod,
    syncPlayheadForTimeline,
    resolveCalibratedTargetTimeSec,
    resolveEffectiveTimingWindowSec,
    syncRendererStates,
    syncRendererTime,
    updateSeekSliderUi,
  ]);

  useEffect(() => {
    if (gameState !== 'countIn' && gameState !== 'playingPhrase') {
      return undefined;
    }
    let rafId = 0;
    const tick = (): void => {
      handlePhraseTimelineTick();
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
      if (settings.inputMethod === 'voice') {
        voiceExpectedPitchCandidatesRef.current = EMPTY_EXPECTED_PITCH_CANDIDATES;
        earMidi.setExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
      }
    };
  }, [earMidi, gameState, handlePhraseTimelineTick, settings.inputMethod]);

  const startBattle = useCallback(() => {
    if (!phrase) {
      return;
    }
    markAudioUserInteraction();
    void ensureBattlePianoAudio({
      midiVolume: settings.midiVolume,
      soundEffectVolume: settings.soundEffectVolume,
      rootSoundVolume: settings.rootSoundVolume,
    });
    updateGlobalVolume(settings.midiVolume ?? 0.8);

    const runId = phraseRunIdRef.current + 1;
    phraseRunIdRef.current = runId;
    setPhraseRunId(runId);
    hasSyncedPhraseStartPlayheadRef.current = false;
    phraseEndingRef.current = false;
    progressSaveStartedRef.current = false;
    setProgressSaved(false);
    setLastRank(null);
    setLastGoodRate(null);
    setActiveLyricText('');
    phraseScoreLyricsRef.current = [];
    nextLyricIndexRef.current = 0;
    activeGoodNotesByMidiRef.current.clear();
    autoPlayHoldCountRef.current.clear();
    autoPlaySchedulerRef.current.reset();
    setGameState('countIn');

    const player = ensurePhrasePlayer();
    player.setVolume(settings.musicVolume * settings.masterVolume);
    player.setPitchShiftSemitones(0);
    player.setPlaybackSpeedPercent(
      practiceModeRef.current ? practiceSpeedPercentRef.current : 100,
    );

    void (async () => {
      const xmlText = await loadMusicXml(phrase, runId);
      if (phraseRunIdRef.current !== runId) {
        return;
      }
      if (phrase.midi_url?.trim()) {
        await loadPrecisionMidi(phrase, runId);
      }
      if (phraseRunIdRef.current !== runId) {
        return;
      }
      if (!xmlText) {
        setGameState('idle');
        return;
      }

      if (practiceModeRef.current) {
        setLoopPreloadRatio(undefined);
        setLoopPreloadProgress(
          t('earTraining.loadingPractice'),
        );
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 0);
        });
        if (phraseRunIdRef.current !== runId) {
          return;
        }
        try {
          const localMeasureDurationSec = (60 / Math.max(1, effectivePracticeBpm(
            stage.bpm,
            practiceSpeedPercentRef.current,
          ))) * Math.max(1, stage.beats_per_measure);
          const loopWindow = resolveLoopWindow({
            startMeasure: loopStartMeasureRef.current,
            endMeasure: loopEndMeasureRef.current,
            measureDurationSec: localMeasureDurationSec,
          });
        loopWindowRef.current = loopWindow;
        loopCycleWindowSizeRef.current = loopCycleWindowSize(loopWindow.durationSec);
        lastLoopCycleIndexRef.current = -1;

        const rawXmlUrl = phrase.music_xml_url?.trim() ?? '';
        const baseXml = getCachedEarTrainingMusicXml(rawXmlUrl) ?? xmlText;
        const isSwing = stage.is_swing === true;

        const notesBySemitone = buildPrecisionNotesBySemitone({
          xmlText: baseXml,
          midiData: baseMidiDataRef.current,
          bpm: stage.bpm,
          beatsPerMeasure: stage.beats_per_measure,
          isSwing,
          direction: loopTransposeDirectionRef.current,
          baseSemitone: loopBaseSemitoneRef.current,
          resolveCalibratedStartSec: resolveCalibratedTargetTimeSec,
          practiceMode: true,
          practiceSpeedPercent: practiceSpeedPercentRef.current,
          classificationBpm: resolveEffectivePracticeBpm(),
        });
        notesBySemitoneRef.current = notesBySemitone;

        const scoreXmlEntries = loopPracticeUniqueSemitones(
          loopTransposeDirectionRef.current,
          loopBaseSemitoneRef.current,
        );
        const scoreXmlBySemitone = new Map<number, string>();
        for (const semitone of scoreXmlEntries) {
          scoreXmlBySemitone.set(semitone, applyPracticeTransposeToMusicXml(baseXml, semitone));
        }
        setLoopScoreXmlBySemitone(scoreXmlBySemitone);

        const semitones = loopPracticeUniqueSemitones(
          loopTransposeDirectionRef.current,
          loopBaseSemitoneRef.current,
        );
        player.setPlaybackSpeedPercent(practiceSpeedPercentRef.current);
        const buffersBySemitone = await player.prepareAllSemitones(
          toCdnProxyUrl(phrase.audio_url),
          semitones,
          {
            speedPercent: practiceSpeedPercentRef.current,
            onProgress: ({ completed, total }) => {
              setLoopPreloadRatio(total > 0 ? completed / total : undefined);
              setLoopPreloadProgress(
                t('earTraining.loadingAudioProgress', { completed, total }),
              );
            },
          },
        );
        if (phraseRunIdRef.current !== runId) {
          return;
        }
        loopBuffersRef.current = buffersBySemitone;
        setLoopPreloadProgress(null);
        setLoopPreloadRatio(undefined);

        beginLoopSessionFromPreloadedBuffers(runId);
        } catch {
          setLoopPreloadProgress(null);
          setLoopPreloadRatio(undefined);
          setGameState('idle');
        }
        return;
      }

      rebuildPrecisionNotes(xmlText);
      if (notesRef.current.length === 0) {
        setGameState('idle');
        return;
      }
      const scoreLyrics = collectChordOsmdScoreLyricEvents(
        xmlText,
        resolveEffectivePracticeBpm(),
        stage.beats_per_measure,
        stage.is_swing === true,
      );
      phraseScoreLyricsRef.current = scoreLyrics;

      let prepared;
      try {
        prepared = await player.prepare(toCdnProxyUrl(phrase.audio_url));
      } catch {
        setGameState('idle');
        return;
      }
      if (phraseRunIdRef.current !== runId) {
        return;
      }
      preparedRef.current = prepared;

      const loopDurationSec = Number(phrase.loop_duration_sec);
      const measureDuration = (60 / Math.max(1, stage.bpm)) * Math.max(1, stage.beats_per_measure);
      const safeLoopDurationSec = Number.isFinite(loopDurationSec) && loopDurationSec > 0
        ? loopDurationSec
        : measureDuration * Math.max(1, stage.loop_measures);
      phraseLoopDurationSecRef.current = practiceModeRef.current
        ? scalePracticePhraseLoopEndSec(safeLoopDurationSec, practiceSpeedPercentRef.current)
        : safeLoopDurationSec;
      const lastNoteEnd = notesRef.current.reduce(
        (max, note) => Math.max(max, note.startSec + note.durationSec),
        0,
      );
      phraseLoopEndSecRef.current = Math.max(
        scalePracticePhraseLoopEndSec(safeLoopDurationSec, practiceModeRef.current ? practiceSpeedPercentRef.current : 100),
        lastNoteEnd + 0.25,
      );
      setPhraseDurationSec(phraseLoopEndSecRef.current);
      refreshMaxOsmdMeasure();

      setScoreTimelineArmed(true);
      const initialMeasure = Math.max(1, notesRef.current[0]?.measureNumber ?? 1);
      activeMeasureNumberRef.current = initialMeasure;
      setActiveMeasureNumber(initialMeasure);
      phraseTimeSecRef.current = 0;
      updateSeekSliderUi(0, true);
      syncPlayheadForTimeline(0, false);

      player.schedulePreparedPhraseWithCountIn({
        prepared,
        countInBeats: stage.count_in_beats,
        bpm: resolveEffectivePracticeBpm(),
        beatGain: settings.musicVolume * settings.masterVolume,
        onPhraseStarted: () => {
          if (phraseRunIdRef.current !== runId) {
            return;
          }
          gameStateRef.current = 'playingPhrase';
          setGameState('playingPhrase');
        },
        onEnded: () => tryFinishPhraseOnAudioEnded(),
      });
    })();
  }, [
    beginLoopSessionFromPreloadedBuffers,
    tryFinishPhraseOnAudioEnded,
    ensurePhrasePlayer,
    isEnglishCopy,
    loadMusicXml,
    loadPrecisionMidi,
    phrase,
    rebuildPrecisionNotes,
    refreshMaxOsmdMeasure,
    resolveCalibratedTargetTimeSec,
    resolveEffectivePracticeBpm,
    syncPlayheadForTimeline,
    settings.masterVolume,
    settings.musicVolume,
    stage.beats_per_measure,
    stage.bpm,
    stage.count_in_beats,
    stage.is_swing,
    stage.loop_measures,
  ]);

  useEffect(() => {
    startBattleRef.current = startBattle;
  }, [startBattle]);

  const handleNoteInput = useCallback((note: number, domTimeStampMs?: number) => {
    const now = performance.now();
    const midiNote = Math.round(note);
    const inputPitchClass = ((midiNote % 12) + 12) % 12;
    if (settings.inputMethod === 'voice') {
      const phraseTime = resolveEarTrainingInputPhraseTimeSec(phrasePlayerRef.current, domTimeStampMs);
      if (phraseTime != null && Number.isFinite(phraseTime)) {
        const windowSec = resolveEffectiveTimingWindowSec(PRECISION_JUDGMENT_WINDOW_SEC);
        if (isPrecisionWaitingForSamePitchRepeat(
          notesRef.current,
          runtimeStatesRef.current,
          phraseTime,
          windowSec,
        )) {
          const minIntervalMs = resolvePrecisionSamePitchRepeatMinIntervalMs(
            notesRef.current,
            runtimeStatesRef.current,
            phraseTime,
            windowSec,
          );
          const inputTimeMs = domTimeStampMs ?? now;
          if (minIntervalMs != null && isTooSoonForSamePitchRepeat(
            inputPitchClass,
            lastVoiceAcceptedPitchClassRef.current,
            lastVoiceAcceptedAtMsRef.current,
            inputTimeMs,
            minIntervalMs,
          )) {
            const lastAcceptedAtMs = lastVoiceAcceptedAtMsRef.current;
            if (lastAcceptedAtMs != null) {
              logEarTrainingSamePitchGateRejectedTelemetry({
                mode: 'chord_precision',
                slug: stage.slug,
                timingSource: timingSourceRef.current,
                midi: midiNote,
                intervalMs: inputTimeMs - lastAcceptedAtMs,
                minIntervalMs,
              });
            }
            return;
          }
        }
      }
    }
    const lastInputAt = lastInputAtByNoteRef.current.get(midiNote) ?? 0;
    if (now - lastInputAt < INPUT_COOLDOWN_MS) {
      return;
    }
    lastInputAtByNoteRef.current.set(midiNote, now);
    if (gameStateRef.current !== 'playingPhrase' && gameStateRef.current !== 'countIn') {
      return;
    }
    const phraseTime = resolveEarTrainingInputPhraseTimeSec(phrasePlayerRef.current, domTimeStampMs);
    if (phraseTime == null || !Number.isFinite(phraseTime)) {
      return;
    }
    const windowSec = resolveEffectiveTimingWindowSec(PRECISION_JUDGMENT_WINDOW_SEC);
    const ignoreOctave = musicXmlText != null && musicXmlIgnoresOctave(musicXmlText);
    const matched = findPrecisionNoteForInput(
      notesRef.current,
      runtimeStatesRef.current,
      midiNote,
      phraseTime,
      windowSec,
      ignoreOctave,
    );
    if (!matched) {
      const nearest = findNearestPendingPrecisionNote(
        notesRef.current,
        runtimeStatesRef.current,
        midiNote,
        phraseTime,
        ignoreOctave,
      );
      logEarTrainingUnmatchedInputTimingTelemetry({
        mode: 'chord_precision',
        slug: stage.slug,
        timingSource: timingSourceRef.current,
        inputSec: phraseTime,
        midi: midiNote,
        nearestTargetSec: nearest?.note.startSec ?? null,
        nearestDeltaMs: nearest != null ? Math.round(nearest.deltaSec * 1000 * 10) / 10 : null,
      });
      return;
    }
    logEarTrainingInputTimingTelemetry({
      mode: 'chord_precision',
      slug: stage.slug,
      timingSource: timingSourceRef.current,
      nominalTargetSec: matched.startSec,
      inputSec: phraseTime,
      midi: midiNote,
    });
    const state = runtimeStatesRef.current.get(matched.id);
    if (!state) {
      return;
    }
    state.judgment = 'good';
    state.hitAtSec = phraseTime;
    if (ignoreOctave) {
      lastVoiceAcceptedPitchClassRef.current = inputPitchClass;
      lastVoiceAcceptedAtMsRef.current = domTimeStampMs ?? now;
    }
    if (matched.isShortNote) {
      state.hiddenFromLane = true;
    }
    activeGoodNotesByMidiRef.current.set(midiNote, matched.id);
    notesRendererRef.current?.highlightKey(midiNote, true);
    syncRendererStates();
  }, [resolveEffectiveTimingWindowSec, settings.inputMethod, stage.slug, syncRendererStates]);

  const handleNoteRelease = useCallback((note: number) => {
    const midiNote = Math.round(note);
    notesRendererRef.current?.highlightKey(midiNote, false);
    const noteId = activeGoodNotesByMidiRef.current.get(midiNote);
    if (!noteId) {
      return;
    }
    activeGoodNotesByMidiRef.current.delete(midiNote);
    const state = runtimeStatesRef.current.get(noteId);
    const matched = notesRef.current.find(item => item.id === noteId);
    if (!state || !matched) {
      return;
    }
    const phraseTime = phrasePlayerRef.current?.getPhraseTimelineSec() ?? 0;
    if (phraseTime < matched.startSec + matched.durationSec - 0.01) {
      state.hiddenFromLane = true;
      syncRendererStates();
    }
  }, [syncRendererStates]);

  useEffect(() => {
    handleNoteInputRef.current = handleNoteInput;
    handleNoteReleaseRef.current = handleNoteRelease;
  }, [handleNoteInput, handleNoteRelease]);

  useEffect(() => {
    return earMidi.registerNoteHandler((note, domTimeStampMs) => {
      handleNoteInputRef.current(note, domTimeStampMs);
    });
  }, [earMidi]);

  useEffect(() => {
    return earMidi.registerNoteOffHandler((note) => {
      handleNoteReleaseRef.current(note);
    });
  }, [earMidi]);

  useEffect(() => {
    return earMidi.registerKeyHighlightHandler((note, active) => {
      notesRendererRef.current?.highlightKey(note, active);
    });
  }, [earMidi]);

  const handleMidiDeviceChange = useCallback((deviceId: string | null) => {
    updateSettings({ selectedMidiDevice: deviceId });
  }, [updateSettings]);

  useEffect(() => {
    if (gameState !== 'idle' || !phrase) {
      return undefined;
    }
    void loadMusicXml(phrase, phraseRunIdRef.current).then(async xml => {
      if (phrase.midi_url?.trim()) {
        await loadPrecisionMidi(phrase, phraseRunIdRef.current);
      }
      if (xml) {
        rebuildPrecisionNotes(xml);
      }
    });
    return undefined;
  }, [gameState, loadMusicXml, loadPrecisionMidi, phrase, rebuildPrecisionNotes]);

  useEffect(() => () => {
    stopPhraseAudio();
    phrasePlayerRef.current?.dispose();
    phrasePlayerRef.current = null;
  }, [stopPhraseAudio]);

  const applyPracticePlaybackAndRestart = useCallback((params: {
    speedPercent: number;
    transposeOffset: number;
  }) => {
    const clampedSpeed = clampPracticeSpeedPercent(params.speedPercent);
    practiceSpeedPercentRef.current = clampedSpeed;
    setPracticeSpeedPercent(clampedSpeed);
    const player = ensurePhrasePlayer();
    player.setPlaybackSpeedPercent(clampedSpeed);
    stopPhraseAudio();
    setIsSettingsOpen(false);
    startBattle();
  }, [ensurePhrasePlayer, startBattle, stopPhraseAudio]);

  const originalKeyFifths = useMemo(
    () => (baseMusicXmlText ? readKeyFifthsFromMusicXml(baseMusicXmlText) : 0),
    [baseMusicXmlText],
  );
  const originalKeyName = useMemo(
    () => (baseMusicXmlText ? fifthsToPreferredKeyName(originalKeyFifths) : '—'),
    [baseMusicXmlText, originalKeyFifths],
  );
  const loopCurrentKeyName = useMemo(
    () => getPracticeTransposeTargetKeyName(originalKeyFifths, loopActiveSemitone),
    [loopActiveSemitone, originalKeyFifths],
  );
  const loopBaseKeyOptions = useMemo(() => {
    const options: { offset: number; label: string }[] = [];
    for (let offset = LOOP_BASE_SEMITONE_MIN; offset <= LOOP_BASE_SEMITONE_MAX; offset += 1) {
      options.push({
        offset,
        label: getPracticeTransposeTargetKeyName(originalKeyFifths, offset),
      });
    }
    return options;
  }, [originalKeyFifths]);
  const maxLoopMeasure = Math.max(stage.loop_measures, loopEndMeasure, 1);

  useEffect(() => {
    if (!practiceMode || !baseMusicXmlText || loopScoreXmlBySemitone.size > 0) {
      return;
    }
    setMusicXmlText(applyPracticeTransposeToMusicXml(baseMusicXmlText, loopBaseSemitone));
  }, [baseMusicXmlText, loopBaseSemitone, loopScoreXmlBySemitone.size, practiceMode]);

  const handleRunModeSelection = useCallback((nextRunMode: PrecisionRunMode) => {
    if (onRunModeRestartFromSettings) {
      onRunModeRestartFromSettings(nextRunMode);
      return;
    }
    setRunMode(nextRunMode);
  }, [onRunModeRestartFromSettings]);

  const practiceSpeedConfig = useMemo(
    () => ({
      practiceMode,
      appliedSpeedPercent: practiceSpeedPercent,
      onApplyAndRestart: applyPracticePlaybackAndRestart,
    }),
    [applyPracticePlaybackAndRestart, practiceMode, practiceSpeedPercent],
  );

  const handleTimingAdjustmentChange = useCallback((nextMs: number) => {
    const clamped = clampEarTrainingOsmdTimingAdjustmentMs(nextMs);
    timingAdjustmentMsRef.current = clamped;
    setTimingAdjustmentMs(clamped);
    saveEarTrainingOsmdTimingAdjustmentMs(clamped);
    if (precisionAutoPlayEnabledRef.current) {
      autoPlaySchedulerRef.current.releaseAllActive(autoPlayCallbacksRef.current);
      for (const midi of autoPlayHoldCountRef.current.keys()) {
        notesRendererRef.current?.highlightKey(midi, false);
        void stopNote(midi);
      }
      autoPlayHoldCountRef.current.clear();
    }
    rebuildPrecisionNotes(musicXmlText);
    const phraseTimeSec = phraseTimeSecRef.current;
    if (
      gameStateRef.current === 'playingPhrase'
      || gameStateRef.current === 'countIn'
      || gameStateRef.current === 'paused'
    ) {
      resetRuntimeStatesForSeekTime(
        Math.max(0, Math.min(phraseLoopEndSecRef.current, phraseTimeSec)),
      );
      syncRenderer(phraseTimeSec);
      syncPlayheadForTimeline(
        phraseTimeSec,
        gameStateRef.current === 'countIn' || gameStateRef.current === 'playingPhrase',
      );
    }
  }, [
    musicXmlText,
    rebuildPrecisionNotes,
    resetRuntimeStatesForSeekTime,
    syncPlayheadForTimeline,
    syncRenderer,
  ]);

  const handleLaunchTimingAdjustment = useCallback(() => {
    const hash = buildEarTrainingTimingAdjustmentHash({
      entry: 'settings',
      returnContext: {
        stageId: stage.id,
        lessonId: lessonContext?.lessonId,
        lessonSongId: lessonContext?.lessonSongId,
        practiceMode,
        clearConditions: lessonContext
          ? JSON.stringify(lessonContext.clearConditions)
          : undefined,
      },
    });
    navigateAppHash(hash);
  }, [lessonContext, navigateAppHash, practiceMode, stage.id]);

  const handlePrecisionAutoPlayChange = useCallback((enabled: boolean) => {
    if (!enabled) {
      autoPlaySchedulerRef.current.releaseAllActive(autoPlayCallbacksRef.current);
      autoPlaySchedulerRef.current.reset();
      for (const midi of autoPlayHoldCountRef.current.keys()) {
        notesRendererRef.current?.highlightKey(midi, false);
        void stopNote(midi);
      }
      autoPlayHoldCountRef.current.clear();
    }
    setPrecisionAutoPlayEnabled(enabled);
    precisionAutoPlayEnabledRef.current = enabled;
    saveEarTrainingPrecisionAutoPlayEnabled(enabled);
  }, []);

  const handleAutoPlayNoteOn = useCallback((midi: number, noteId: string) => {
    const holdCount = autoPlayHoldCountRef.current.get(midi) ?? 0;
    autoPlayHoldCountRef.current.set(midi, holdCount + 1);
    activeGoodNotesByMidiRef.current.set(midi, noteId);
    if (holdCount === 0) {
      notesRendererRef.current?.highlightKey(midi, true);
      void playNote(midi, 100);
    }
  }, []);

  const handleAutoPlayNoteOff = useCallback((midi: number, noteId: string) => {
    const holdCount = autoPlayHoldCountRef.current.get(midi) ?? 0;
    if (holdCount <= 1) {
      autoPlayHoldCountRef.current.delete(midi);
      activeGoodNotesByMidiRef.current.delete(midi);
      notesRendererRef.current?.highlightKey(midi, false);
      void stopNote(midi);
    } else {
      autoPlayHoldCountRef.current.set(midi, holdCount - 1);
      if (activeGoodNotesByMidiRef.current.get(midi) === noteId) {
        activeGoodNotesByMidiRef.current.delete(midi);
      }
    }
  }, []);

  useEffect(() => {
    autoPlayCallbacksRef.current = {
      onNoteOn: handleAutoPlayNoteOn,
      onNoteOff: handleAutoPlayNoteOff,
    };
  }, [handleAutoPlayNoteOff, handleAutoPlayNoteOn]);

  const togglePause = useCallback(() => {
    const player = phrasePlayerRef.current;
    if (!player) {
      return;
    }
    if (practiceModeRef.current && player.isLoopSessionActive()) {
      if (gameStateRef.current === 'playingPhrase' || gameStateRef.current === 'countIn') {
        const pausedAt = player.pause();
        gameStateRef.current = 'paused';
        setGameState('paused');
        updateSeekSliderUi(pausedAt, true);
        syncRenderer(pausedAt);
        syncPlayheadForTimeline(pausedAt, false);
        return;
      }
      if (gameStateRef.current === 'paused') {
        const offset = seekSliderSecRef.current;
        hasSyncedPhraseStartPlayheadRef.current = offset >= 0;
        syncPlayheadForTimeline(offset, true);
        player.resumeLoopSessionFromTimelineSec(offset);
        gameStateRef.current = 'playingPhrase';
        setGameState('playingPhrase');
      }
      return;
    }
    if (!preparedRef.current) {
      return;
    }
    if (gameStateRef.current === 'playingPhrase' || gameStateRef.current === 'countIn') {
      const pausedAt = player.pause();
      gameStateRef.current = 'paused';
      setGameState('paused');
      updateSeekSliderUi(pausedAt, true);
      syncRenderer(pausedAt);
      syncPlayheadForTimeline(pausedAt, false);
      return;
    }
    if (gameStateRef.current === 'paused') {
      const offset = seekSliderSecRef.current;
      hasSyncedPhraseStartPlayheadRef.current = offset >= 0;
      syncPlayheadForTimeline(offset, true);
      player.playPrepared({
        prepared: preparedRef.current,
        phraseGain: settings.musicVolume * settings.masterVolume,
        startOffsetSec: offset,
        onPhraseStarted: () => {
          gameStateRef.current = 'playingPhrase';
          setGameState('playingPhrase');
        },
        onEnded: () => tryFinishPhraseOnAudioEnded(),
      });
    }
  }, [
    settings.masterVolume,
    settings.musicVolume,
    syncPlayheadForTimeline,
    syncRenderer,
    tryFinishPhraseOnAudioEnded,
    updateSeekSliderUi,
  ]);

  const handlePianoKeyDown = useCallback((midiNote: number) => {
    markAudioUserInteraction();
    void playNote(midiNote, 100);
    handleNoteInputRef.current(midiNote);
  }, []);

  const handlePianoKeyUp = useCallback((midiNote: number) => {
    void stopNote(midiNote);
    handleNoteReleaseRef.current(midiNote);
  }, []);

  const handleRendererReady = useCallback((renderer: PrecisionNotesRendererInstance | null) => {
    notesRendererRef.current = renderer;
    if (!renderer) {
      return;
    }
    renderer.setPracticeKeyboardHighlight(practiceModeRef.current);
    renderer.setKeyCallbacks(handlePianoKeyDown, handlePianoKeyUp);
    if (notesRef.current.length > 0) {
      renderer.setNotes(notesRef.current);
      renderer.setRuntimeStates(runtimeStatesRef.current);
    }
    syncRenderer(phraseTimeSecRef.current);
  }, [handlePianoKeyDown, handlePianoKeyUp, syncRenderer]);

  useEffect(() => {
    notesRendererRef.current?.setKeyCallbacks(handlePianoKeyDown, handlePianoKeyUp);
  }, [handlePianoKeyDown, handlePianoKeyUp]);

  useEffect(() => {
    if (loadPrecisionScoreBandHeightPx() !== null || !musicXmlText) {
      return;
    }
    const maxStaff = detectMaxStaffLayersFromMusicXml(musicXmlText);
    if (maxStaff < 2) {
      return;
    }
    setScoreBandHeightPx((current) => {
      if (current !== PRECISION_SCORE_BAND_DEFAULT_HEIGHT_PX) {
        return current;
      }
      return clampPrecisionScoreBandHeightPx(
        PRECISION_SCORE_BAND_MULTI_STAFF_DEFAULT_HEIGHT_PX,
        window.innerHeight,
        { practiceMode },
      );
    });
  }, [musicXmlText, practiceMode]);

  const handleOsmdContentHeightFit = useCallback((heightPx: number) => {
    if (hasSavedPrecisionScoreBandHeightPx()) {
      return;
    }
    const state = gameStateRef.current;
    if (state === 'countIn' || state === 'playingPhrase') {
      return;
    }
    setScoreBandHeightPx((current) => {
      const next = clampPrecisionScoreBandHeightPx(
        heightPx,
        window.innerHeight,
        { practiceMode: practiceModeRef.current },
      );
      if (Math.abs(next - current) < 4) {
        return current;
      }
      return next;
    });
  }, []);

  useEffect(() => () => {
    if (scoreBandResizeRafRef.current !== null) {
      cancelAnimationFrame(scoreBandResizeRafRef.current);
    }
  }, []);

  const handleScoreBandResizePointerDown = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    scoreBandResizeDragRef.current = {
      startY: event.clientY,
      startHeight: scoreBandHeightPx,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }, [scoreBandHeightPx]);

  const handleScoreBandResizePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = scoreBandResizeDragRef.current;
    if (!drag) {
      return;
    }
    const nextHeight = clampPrecisionScoreBandHeightPx(
      drag.startHeight + (event.clientY - drag.startY),
      window.innerHeight,
      { practiceMode },
    );
    if (scoreBandResizeRafRef.current !== null) {
      cancelAnimationFrame(scoreBandResizeRafRef.current);
    }
    scoreBandResizeRafRef.current = requestAnimationFrame(() => {
      scoreBandResizeRafRef.current = null;
      setScoreBandHeightPx(nextHeight);
    });
  }, [practiceMode]);

  const handleScoreBandResizePointerUp = useCallback((event: React.PointerEvent<HTMLDivElement>): void => {
    const drag = scoreBandResizeDragRef.current;
    if (!drag) {
      return;
    }
    scoreBandResizeDragRef.current = null;
    if (scoreBandResizeRafRef.current !== null) {
      cancelAnimationFrame(scoreBandResizeRafRef.current);
      scoreBandResizeRafRef.current = null;
    }
    const finalHeight = clampPrecisionScoreBandHeightPx(
      drag.startHeight + (event.clientY - drag.startY),
      window.innerHeight,
      { practiceMode },
    );
    setScoreBandHeightPx(finalHeight);
    savePrecisionScoreBandHeightPx(finalHeight);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }, [practiceMode]);

  const canChangePracticeMode = gameState === 'idle' || gameState === 'stageClear';
  const showLobby = canChangePracticeMode;
  const scoreScrollActive = scoreTimelineArmed
    && (gameState === 'countIn' || gameState === 'playingPhrase' || gameState === 'paused');
  const clearConditionLine = getEarTrainingLessonClearConditionText(stage, isEnglishCopy);

  return (
    <div className="relative flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-950 text-white">
      <header className="relative z-40 flex shrink-0 items-center justify-between px-3 py-2">
        <button
          type="button"
          className="rounded-lg bg-slate-800/90 px-3 py-1.5 text-sm"
          onClick={onBack}
        >
          {t('controls.back')}
        </button>
        <div className="text-center">
          <div className="text-sm font-semibold">{stage.title}</div>
          <div className="text-xs text-slate-400">{clearConditionLine}</div>
        </div>
        <button
          type="button"
          className="rounded-lg bg-slate-800/90 px-3 py-1.5 text-sm"
          onClick={() => setIsSettingsOpen(true)}
        >
          {t('controls.settings')}
        </button>
      </header>

      <div className="relative shrink-0 overflow-hidden" style={{ height: scoreBandHeightPx }}>
        {practiceMode && loopScoreXmlBySemitone.size > 0 ? (
          <EarTrainingPrecisionLoopOsmdScore
            ref={loopOsmdScoreRef}
            scoreXmlBySemitone={loopScoreXmlBySemitone}
            activeSemitone={loopActiveSemitone}
            activeMeasureNumber={activeMeasureNumber}
            measureDurationSec={measureDurationSec}
            countInDurationSec={countInDurationSec}
            scrollActive={scoreScrollActive}
            renderKeyValue={phraseRunId}
            isEnglishCopy={isEnglishCopy}
            hidden={false}
            scoreZClassName="z-10"
            fillParent
            manualScrollEnabled={practiceMode && (gameState === 'paused' || showLobby)}
            showScoreLyrics={stage.show_score_lyrics_in_battle === true}
            drawMeasureNumbers
            scrollLayout={OSMD_SCROLL_LAYOUT_PRECISION}
            onContentHeightFit={handleOsmdContentHeightFit}
          />
        ) : musicXmlText ? (
          <EarTrainingChordOSMDScore
            ref={osmdScoreRef}
            musicXmlText={musicXmlText}
            activeMeasureNumber={activeMeasureNumber}
            measureDurationSec={measureDurationSec}
            countInDurationSec={countInDurationSec}
            scrollActive={scoreScrollActive}
            renderKeyValue={phraseRunId}
            isEnglishCopy={isEnglishCopy}
            hidden={false}
            scoreZClassName="z-10"
            useImperativePlayhead
            fillParent
            manualScrollEnabled={practiceMode && (gameState === 'paused' || showLobby)}
            showScoreLyrics={stage.show_score_lyrics_in_battle === true}
            drawMeasureNumbers={practiceMode}
            scrollLayout={OSMD_SCROLL_LAYOUT_PRECISION}
            onContentHeightFit={handleOsmdContentHeightFit}
          />
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-sm text-slate-400">
            <p>{scoreErrorText ?? t('earTraining.loadingScore')}</p>
            {!scoreErrorText ? (
              <LoadProgressBar value={0.2} showPercent trackClassName="bg-slate-700" className="max-w-xs" />
            ) : null}
          </div>
        )}
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
      <div ref={notesViewportRef} className="relative min-h-0 flex-1">
        <div className="absolute inset-0">
          <PrecisionNotesRenderer
            width={notesViewportSize.width}
            height={notesViewportSize.height}
            minMidi={keyboardRange.minMidi}
            maxMidi={keyboardRange.maxMidi}
            pianoHeight={PIANO_HEIGHT}
            className="absolute inset-0 h-full w-full"
            ariaLabel={t('earTraining.precisionKeyboardAria')}
            onReady={handleRendererReady}
          />

          {!showLobby && activeLyricText ? (
            <div className="pointer-events-none absolute inset-x-0 bottom-[calc(96px+18%)] z-20 flex justify-center px-4">
              <div className="max-w-[92%] whitespace-pre-line rounded-xl bg-slate-900/75 px-4 py-2 text-center text-base leading-relaxed text-white">
                {activeLyricText}
              </div>
            </div>
          ) : null}
        </div>

        <div
          role="separator"
          aria-orientation="horizontal"
          aria-label={t('earTraining.resizeScoreAria')}
          className="absolute left-1/2 top-0 z-40 flex h-7 w-11 -translate-x-1/2 -translate-y-1/2 cursor-row-resize items-center justify-center rounded-full border border-white/22 bg-white/18 text-xs font-semibold leading-none text-white/85"
          style={{ touchAction: 'none' }}
          onPointerDown={handleScoreBandResizePointerDown}
          onPointerMove={handleScoreBandResizePointerMove}
          onPointerUp={handleScoreBandResizePointerUp}
          onPointerCancel={handleScoreBandResizePointerUp}
        >
          ≡
        </div>
        </div>

        {showLobby ? (
          <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-slate-950/75 px-6 text-center">
            <div className="text-lg font-bold">
              {t('earTraining.precisionMode')}
            </div>
            <div className="text-sm text-slate-300">
              {practiceMode
                ? t('earTraining.precisionPracticeDesc')
                : t('earTraining.precisionPerfDesc')}
            </div>
            <div className="text-xs text-slate-400">{originalKeyName}</div>
            <div className="flex items-center gap-2 text-xs">
              <span
                className={cn(
                  'inline-block h-2 w-2 rounded-full',
                  earMidi.isMidiConnected ? 'bg-emerald-400' : 'bg-slate-500',
                )}
                aria-hidden
              />
              <span className="text-slate-400">
                {earMidi.isMidiConnected
                  ? t('earTraining.midiConnected')
                  : t('earTraining.midiNotConnected')}
              </span>
            </div>
            <button
              type="button"
              className="rounded-xl bg-emerald-500 px-8 py-3 text-lg font-bold text-slate-950"
              onClick={startBattle}
            >
              {gameState === 'idle' ? 'START' : 'RETRY'}
            </button>
            {canChangePracticeMode ? (
              <div className="flex flex-col items-center gap-2 text-sm">
                <div className="flex flex-wrap justify-center gap-2">
                  {([
                    ['performance', t('controls.performance')],
                    ['practice', t('controls.practice')],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      disabled={!canChangePracticeMode}
                      className={cn(
                        'rounded-lg px-3 py-1.5',
                        runMode === mode ? 'bg-emerald-500 text-slate-950' : 'bg-slate-800 text-white',
                      )}
                      onClick={() => handleRunModeSelection(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {loopPreloadProgress ? (
          <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-3 bg-slate-950/85 px-6 text-center text-sm text-slate-200">
            <p>{loopPreloadProgress}</p>
            <LoadProgressBar
              value={loopPreloadRatio}
              showPercent={loopPreloadRatio !== undefined}
              className="max-w-xs"
              trackClassName="bg-slate-700"
            />
          </div>
        ) : null}

        {gameState === 'stageClear' && lastRank ? (
          <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-white/95 text-slate-950">
            <div className="text-6xl font-black">{lastRank}</div>
            {lastGoodRate != null ? (
              <div className="text-2xl font-semibold">
                {Math.round(lastGoodRate * 100)}%
              </div>
            ) : null}
            <div className="text-sm">
              {lessonContext && !practiceMode
                ? !isPrecisionClearRank(lastRank) || !coachingRankMeetsTarget(lastRank, requiredLessonRank)
                  ? (
                    <span className="font-semibold text-amber-700">
                      {requiredLessonRank
                        ? t('earTraining.needTargetRank', { rank: requiredLessonRank })
                        : t('earTraining.needRankC')}
                    </span>
                  )
                  : (progressSaved
                    ? t('earTraining.progressSaved')
                    : t('controls.saving'))
                : null}
            </div>
            <button
              type="button"
              className="rounded-xl bg-slate-900 px-6 py-2 text-white"
              onClick={onBack}
            >
              {t('controls.close')}
            </button>
          </div>
        ) : null}
      </div>

      {practiceMode ? (
        <div
          className="relative z-40 shrink-0 border-t border-slate-800 bg-slate-950/95 px-3 py-2"
          style={{ height: TRANSPORT_HEIGHT }}
        >
          <div className="mb-1 flex items-center justify-between text-xs text-slate-300">
            <span>
              {t('earTraining.loop')}
              {' '}
              {loopCycleIndex + 1}
            </span>
            <span>
              {t('earTraining.key')}
              {' '}
              {loopCurrentKeyName}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <div className="flex shrink-0 flex-wrap items-center gap-2 text-xs text-slate-300">
                <label className="flex items-center gap-1">
                  {t('earTraining.pointA')}
                  <input
                    type="number"
                    min={1}
                    max={loopEndMeasure}
                    value={loopStartMeasure}
                    className="w-12 rounded bg-slate-800 px-1.5 py-1 text-center"
                    onChange={(event) => {
                      const next = Math.max(1, Math.min(loopEndMeasure, Number(event.target.value) || 1));
                      setLoopStartMeasure(next);
                    }}
                  />
                </label>
                <label className="flex items-center gap-1">
                  {t('earTraining.pointB')}
                  <input
                    type="number"
                    min={loopStartMeasure}
                    max={maxLoopMeasure}
                    value={loopEndMeasure}
                    className="w-12 rounded bg-slate-800 px-1.5 py-1 text-center"
                    onChange={(event) => {
                      const next = Math.max(
                        loopStartMeasure,
                        Math.min(maxLoopMeasure, Number(event.target.value) || loopStartMeasure),
                      );
                      setLoopEndMeasure(next);
                    }}
                  />
                </label>
                <label className="flex items-center gap-1">
                  {t('earTraining.key')}
                  <select
                    value={loopBaseSemitone}
                    className="rounded bg-slate-800 px-1.5 py-1"
                    onChange={(event) => {
                      setLoopBaseSemitone(clampPracticeTransposeOffset(Number(event.target.value)));
                    }}
                  >
                    {loopBaseKeyOptions.map(({ offset, label }) => (
                      <option key={offset} value={offset}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex items-center gap-1">
                  {t('earTraining.transposeLabel')}
                  <select
                    value={loopTransposeDirection}
                    className="rounded bg-slate-800 px-1.5 py-1"
                    onChange={(event) => {
                      setLoopTransposeDirection(parseLoopTransposeDirection(event.target.value));
                    }}
                  >
                    <option value="down">{t('earTraining.transposeDown')}</option>
                    <option value="up">{t('earTraining.transposeUp')}</option>
                    <option value="fourthUp">{t('earTraining.transposeFourthUp')}</option>
                    <option value="none">{t('earTraining.transposeNone')}</option>
                  </select>
                </label>
                <button
                  type="button"
                  className="rounded bg-slate-800 px-2 py-1 text-xs text-white disabled:opacity-40"
                  disabled={Boolean(loopPreloadProgress)}
                  onClick={applyLoopRangeAndRestart}
                >
                  {t('earTraining.applyBtn')}
                </button>
            </div>
            <button
              type="button"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white disabled:opacity-40"
              onClick={() => seekBySeconds(-1)}
              disabled={!preparedRef.current && !phrasePlayerRef.current?.isLoopSessionActive()}
              aria-label={t('earTraining.back1sAria')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
                <path d="M6 6h2v12H6V6zm3.5 6 8.5 6V6l-8.5 6z" />
              </svg>
            </button>
            <button
              type="button"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white disabled:opacity-40"
              onClick={togglePause}
              disabled={gameState !== 'playingPhrase' && gameState !== 'countIn' && gameState !== 'paused'}
              aria-label={
                gameState === 'paused'
                  ? t('earTraining.play')
                  : t('earTraining.pause')
              }
            >
              {gameState === 'paused' ? (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
                  <path d="M8 5v14l11-7L8 5z" />
                </svg>
              ) : (
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
                  <path d="M6 5h4v14H6V5zm8 0h4v14h-4V5z" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-slate-800 text-white disabled:opacity-40"
              onClick={() => seekBySeconds(1)}
              disabled={!preparedRef.current && !phrasePlayerRef.current?.isLoopSessionActive()}
              aria-label={t('earTraining.forward1sAria')}
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="h-5 w-5" aria-hidden>
                <path d="M16 6h2v12h-2V6zM6 18l8.5-6L6 6v12z" />
              </svg>
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(1, phraseDurationSec)}
              step={0.05}
              value={Math.min(isSeekDragging ? seekPreviewSec : seekSliderSec, phraseDurationSec)}
              className="min-w-0 flex-1"
              onPointerDown={() => {
                beginSeekInteraction();
              }}
              onChange={(event) => {
                updateSeekPreview(Number(event.target.value));
              }}
              onPointerUp={(event) => {
                endSeekInteraction(Number(event.currentTarget.value));
              }}
              onPointerCancel={(event) => {
                endSeekInteraction(Number(event.currentTarget.value));
              }}
              disabled={!preparedRef.current && !phrasePlayerRef.current?.isLoopSessionActive()}
            />
          </div>
        </div>
      ) : null}

      <EarTrainingSettingsModal
        isOpen={isSettingsOpen}
        isEnglishCopy={isEnglishCopy}
        scope="battle"
        onClose={() => setIsSettingsOpen(false)}
        onRestartFromBeginning={() => {
          setIsSettingsOpen(false);
          startBattle();
        }}
        midiDeviceId={settings.selectedMidiDevice}
        onMidiDeviceChange={handleMidiDeviceChange}
        isMidiConnected={earMidi.isMidiConnected}
        practiceRunMode={
          onPracticeModeRestartFromSettings
            ? {
                practiceMode,
                onApplyPracticeModeAndRestart: onPracticeModeRestartFromSettings,
              }
            : undefined
        }
        practiceSpeed={practiceSpeedConfig}
        osmdTimingAdjustment={{
          appliedOffsetMs: timingAdjustmentMs,
          onChange: handleTimingAdjustmentChange,
        }}
        onLaunchTimingAdjustment={handleLaunchTimingAdjustment}
        precisionAutoPlay={
          isAdmin
            ? {
                enabled: precisionAutoPlayEnabled,
                onChange: handlePrecisionAutoPlayChange,
              }
            : undefined
        }
      />
    </div>
  );
};

export default EarTrainingPrecisionScreen;
