import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OsmdFeedbackRun } from '@/utils/osmdFeedbackRun';
import { useQuestCompleteJingleOnStageClear, useGameOverJingleOnGameOver } from '@/hooks/useQuestCompleteJingle';
import EarTrainingSettingsModal from './EarTrainingSettingsModal';
import EarTrainingBattleRenderer from './EarTrainingBattleRenderer';
import DeferredEarTrainingPianoOverlay, { type EarTrainingPianoOverlayHandle } from './DeferredEarTrainingPianoOverlay';
import { useOsmdPhraseWindow } from './useOsmdPhraseWindow';
import { loadEarTrainingOsmdUserZoom } from '@/utils/earTrainingOsmdScorePreferences';
import { resolveCurrentSignupDeviceContext } from '@/utils/analytics/deviceContext';
import { resolvePolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import { getVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { isLowRegisterNotationInstrument } from '@/utils/notationInstrument';
import { resolveOsmdVoiceAccompanimentVolume } from '@/utils/voiceOutputRoute';
import EarTrainingChordOSMDScore, { type EarTrainingChordOSMDScoreHandle } from './EarTrainingChordOSMDScore';
import type {
  ClearConditions,
  EarTrainingGameState,
  EarTrainingPhrase,
  EarTrainingRank,
  EarTrainingStage,
} from '@/types';
import type { EarTrainingBattleEnemy } from '@/utils/earTrainingBattleAvatar';
import type {
  EarTrainingBattleEffectCommand,
  EarTrainingBattleEffectKind,
  EarTrainingBattleSceneHandle,
  EarTrainingBattleSnapshot,
} from '@/game/earTraining/types';
import {
  EAR_TRAINING_OSMD_STAFF_BAND,
  isShortLandscapeBattleViewport,
  readBattleSafeAreaInsets,
  resolveShortLandscapeBattleLayout,
  type EarTrainingShortLandscapeLayout,
} from '@/game/earTraining/canvas/earTrainingBattleLayout';
import { resolveOsuApproachCirclePhraseTiming } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleTiming';
import { resolveOsuCircleNoteLabels } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleNoteLabels';
import { resolveOsuCircleColorIndex } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleColors';
import { useResolvedWebKeyboardRange } from '@/hooks/useResolvedWebKeyboardRange';
import { collectMidisFromMusicXmlText, computeEarTrainingStageMidiMidis } from '@/utils/webKeyboardDisplayRange';
import { cn } from '@/utils/cn';
import { GameStartPanel } from '@/components/ui/GameStartPanel';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import {
  playEarTrainingClearJingle,
  playEarTrainingGameOverJingle,
  preloadEarTrainingResultJingles,
} from '@/utils/earTrainingResultJingle';
import {
  markAudioUserInteraction,
  playNote,
  stopNote,
  updateGlobalVolume,
} from '@/utils/MidiController';
import { buildEarTrainingVoicingHintSignature } from '@/utils/earTrainingVoicingHintSignature';
import { toCdnProxyUrl } from '@/utils/cdnProxy';
import { preloadEarTrainingPianoOverlay } from '@/utils/preloadEarTrainingPianoOverlay';
import {
  fetchEarTrainingMidi,
  fetchEarTrainingMusicXml,
  getCachedEarTrainingMidi,
  getCachedEarTrainingMusicXml,
  prefetchEarTrainingLobbyAssetsFromStage,
  storeEarTrainingMidi,
} from '@/utils/prefetchEarTrainingLobbyAssets';
import { resolveEarTrainingMusicXmlLoad } from '@/utils/resolveEarTrainingMusicXmlLoad';
import {
  preloadBattleCountInClick,
  preloadBattleGmPiano,
} from '@/utils/ensureBattlePianoAudio';
import {
  getCompletionDamage,
  getNextPhraseIndex,
  mapEarTrainingRankToLessonRank,
} from '@/utils/earTrainingEngine';
import {
  getEarTrainingBattleHudLabels,
  getEarTrainingGameCopy,
  getEarTrainingRhythmBattleStartCopy,
  getEarTrainingTimingAdjustmentCopy,
} from '@/utils/earTrainingUiCopy';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import { buildEarTrainingTimingAdjustmentHash } from '@/utils/earTrainingTimingAdjustmentLaunch';
import { useNavigateAppHash } from '@/hooks/useNavigateAppHash';
import {
  buildEarTrainingEnemyBattleSourceKey,
  EAR_TRAINING_PLAYER_AVATAR_URL,
  resolveEarTrainingEnemyAvatarFromBattleSourceKey,
} from '@/utils/earTrainingBattleAvatar';
import { useAuthStore } from '@/stores/authStore';
import { useGameStore } from '@/stores/gameStore';
import { useGeoStore } from '@/stores/geoStore';
import {
  combineGrades,
  finalizedGrade,
  libraryCombatHpFromGrade,
  libraryCombatMaxHp,
  musicalDurationSec,
  nextIndex as nextLibraryIndex,
  responseTargets,
  type LibraryRun,
} from '@/components/phraseLibrary/practice';
import { countEarTrainingOsmdLibraryResponseTargets } from '@/utils/countEarTrainingOsmdStageTargetsPerLoop';
import { getEarTrainingLessonClearConditionText } from '@/utils/earTrainingLessonClearCondition';
import type { EarTrainingStageFailurePayload } from '@/utils/coachingTaskClearBridge';
import {
  EarTrainingChordVoicingPhrasePlayer,
  unlockEarTrainingPhraseAudioContext,
} from '@/utils/earTrainingChordVoicingPhrasePlayer';
import {
  CHORD_VOICING_SELF_PACED_DRUM_LOOP_URL,
  EarTrainingChordVoicingDrumLoop,
  resolveChordVoicingSelfPacedPhraseClockUrl,
} from '@/utils/earTrainingChordVoicingDrumLoop';
import {
  computeChordOsmdActiveMeasureNumber,
  shouldFinishOsmdPhraseOnAudioEnded,
  shouldStartTutorialOsmdDrumLoop,
} from '@/utils/earTrainingChordOsmdTimeline';
import {
  computeOsmdPhraseJudgmentEndSec,
  computeOsmdPhraseMusicalDurationSec,
  computeOsmdSeamlessPhraseStartCtxTime,
  osmdSeamlessCountInBeatsForPhrase,
  resolveOsmdPhraseSafeLoopDurationSec,
  collectOsmdSeamlessHandoffCleanup,
  libraryJudgmentTimelineSec,
  shouldBeginOsmdSeamlessPreSchedule,
  shouldFinalizeLibraryPendingGrade,
  shouldRestartOsmdPhraseAfterFinish,
  shouldSkipPhraseLeadInOnRestart,
  shouldUseOsmdMultiPhraseSeamlessPlayback,
} from '@/utils/earTrainingOsmdSeamlessPhrase';
import {
  CHORD_OSMD_HAMMER_LEAD_MEASURES_DEFAULT,
  resolveChordOsmdParrySpanState,
  type ChordOsmdParrySpanAnchor,
  areAllChordOsmdTargetsCompleted,
  collectChordOsmdMusicXmlAttacks,
  collectChordOsmdMusicXmlLyrics,
  findFirstIncompleteChordOsmdTarget,
  CHORD_OSMD_HAMMER_IMPACT_OFFSET_SEC,
  chordOsmdApproachLeadSec,
  chordOsmdHammerLeadSec,
  CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC,
  CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC,
  CHORD_OSMD_VOICING_HINT_DURATION_SEC,
  collectChordOsmdExpectedPitchCandidates,
  musicXmlIgnoresOctave,
  isChordOsmdWaitingForSamePitchRepeat,
  resolveChordOsmdSamePitchRepeatMinIntervalMs,
  hasChordOsmdJudgmentWindowExpired,
  VOICE_JUDGMENT_ARRIVAL_GRACE_SEC,
  pickEarliestChordOsmdTargetIndex,
  pickNearestChordOsmdTargetIndex,
  findNearestPendingChordOsmdTarget,
  isPhraseTimeInChordOsmdVoicingHintWindow,
  chordOsmdNoteHitRatio,
  chordOsmdRankForAccuracy,
  chordOsmdTargetIsComplete,
  chordOsmdTargetCanConsumeInput,
  consumeChordOsmdMidi,
  createChordOsmdRemainingCounts,
  earTrainingOsmdUsesScoreTargets,
  getChordOsmdTotalNoteCount,
  type ChordOsmdLyricEvent,
  type ChordOsmdRhythmTarget,
} from '@/utils/earTrainingChordOsmd';
import {
  applyPracticeTransposeToMusicXml,
  clampPracticeTransposeOffset,
  fifthsToPreferredKeyName,
  readKeyFifthsFromMusicXml,
} from '@/utils/earTrainingPracticeTranspose';
import {
  clampPracticeSpeedPercent,
  effectivePracticeBpm,
  scalePracticePhraseLoopEndSec,
  scalePracticeTargetTimeSec,
  scalePracticeTimingWindowSec,
} from '@/utils/earTrainingPracticeSpeed';
import {
  clampEarTrainingOsmdTimingAdjustmentMs,
  loadEarTrainingOsmdTimingAdjustmentMs,
  resolveOsmdCalibratedTargetTimeSec,
  resolveOsmdPlayheadTimelineSec,
  saveEarTrainingOsmdTimingAdjustmentMs,
} from '@/utils/earTrainingOsmdTimingAdjustment';
import { logEarTrainingInputTimingTelemetry, logEarTrainingSamePitchGateRejectedTelemetry, logEarTrainingUnmatchedInputTimingTelemetry, resolveEarTrainingInputPhraseTimeSec } from '@/utils/earTrainingInputTimingTelemetry';
import {
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  expectedPitchCandidatesEqual,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import {
  isTooSoonForSamePitchRepeat,
  minIntervalMsForEighthNote,
} from '@/utils/pitchInput/samePitchRepeatGate';
import {
  buildChordOsmdRhythmTargetsWithMeta,
  type EarTrainingTimingSource,
} from '@/utils/earTrainingCanonicalPhraseNotes';
import { applyTutorialBattleSnapshot } from '@/components/earTraining/tutorial/applyTutorialBattleSnapshot';
import {
  clampTutorialPlayerHp,
  isEarTrainingTutorialNoCombat,
  shouldTutorialBlockGameOver,
} from '@/components/earTraining/tutorial/earTrainingTutorialBindings';
import { writtenCircleLabel } from '@/embed/doSolOctaveFit';
import { doSolCopy } from '@/embed/doSolCopy';
import { getNotationInstrumentPreset, getWrittenSemitoneOffset } from '@/utils/notationInstrument';
import {
  CONCERT_KEYBOARD_MIN_MIDI,
  concertKeyboardRangeForFirstMidi,
  foldMidiToConcertKeyboard,
} from '@/utils/concertKeyboard';
import type { EarTrainingTutorialOsmdSceneResult } from '@/components/earTraining/tutorial/earTrainingTutorialScriptTypes';
import type { EarTrainingTutorialOsmdConfig } from '@/components/earTraining/tutorial/earTrainingTutorialSceneConfig';
import {
  scheduleOsmdTimedLinesForLoop,
  type DialogueScheduleHandle,
} from '@/components/earTraining/tutorial/scheduleTimedDialogueLines';
import { shouldAutoStartTutorialOsmdBattle } from './tutorial/earTrainingTutorialOsmdAutoStart';
import EarTrainingTimingAdjustmentSlider from './EarTrainingTimingAdjustmentSlider';
import { countEarTrainingOsmdStageTargetsPerLoop } from '@/utils/countEarTrainingOsmdStageTargetsPerLoop';
import {
  osmdEnemyMaxHpForTargetCount,
  OSMD_COMBAT_MISS_DAMAGE,
  resolveEarTrainingOsmdHpPasses,
  rollOsmdHitDamage,
  usesEarTrainingOsmdAutoCombatStats,
} from '@/utils/earTrainingOsmdCombatStats';

interface EarTrainingLessonContext {
  lessonId: string;
  lessonSongId: string;
  clearConditions: ClearConditions;
}

interface EarTrainingChordOSMDScreenProps {
  library?: LibraryRun;
  stage: EarTrainingStage;
  enemy: EarTrainingBattleEnemy | null;
  lessonContext: EarTrainingLessonContext | null;
  initialPracticeMode: boolean;
  onLessonStageClear: (lessonRank: 'S' | 'A' | 'B' | 'C') => Promise<void>;
  onLessonStageFail?: (payload: EarTrainingStageFailurePayload) => void;
  onBack: () => void;
  onPracticeModeRestartFromSettings?: (nextPracticeMode: boolean) => void;
  onPerformanceStart?: () => void;
  /** タイミング調整から戻ったときなど、ロビーを出さずにバトルを開始する */
  autoStartBattle?: boolean;
  tutorial?: EarTrainingTutorialOsmdConfig & {
    drumLoopUrl?: string;
    onSceneComplete: (result?: EarTrainingTutorialOsmdSceneResult) => void;
  };
}

interface RuntimeTargetState {
  remainingCounts: Map<number, number>;
  completed: boolean;
  failed: boolean;
  hammerEffectId?: number;
  osuCircleEffectId?: number;
}

type PendingImpactHandler = () => void;

interface SeamlessPhraseGradeSnapshot {
  targets: ChordOsmdRhythmTarget[];
  runtime: Map<string, RuntimeTargetState>;
}

interface LibraryPendingJudgment {
  targets: ChordOsmdRhythmTarget[];
  runtime: Map<string, RuntimeTargetState>;
  judgmentEndSec: number;
  nextIndex: number;
  nextTargets: ChordOsmdRhythmTarget[];
  nextPhrase: EarTrainingPhrase;
  nextXml: string;
  nextAttacks: ReturnType<typeof collectChordOsmdMusicXmlAttacks>;
}

const cloneOsmdRuntimeByTargetId = (
  source: Map<string, RuntimeTargetState>,
): Map<string, RuntimeTargetState> => {
  const next = new Map<string, RuntimeTargetState>();
  source.forEach((state, id) => {
    next.set(id, {
      ...state,
      remainingCounts: new Map(state.remainingCounts),
    });
  });
  return next;
};

const INPUT_COOLDOWN_MS = 20;
/** 正解連打時の statusText 更新間隔（React 再レンダリング抑制） */
const STATUS_TEXT_THROTTLE_MS = 400;
const NO_DAMAGE_CONFIG = {
  perCorrectNote: 0,
  good: 0,
  great: 0,
  perfect: 0,
  miss: 0,
  fail: 0,
};

const EarTrainingChordOSMDScreen: React.FC<EarTrainingChordOSMDScreenProps> = ({
  stage,
  library,
  enemy,
  lessonContext,
  initialPracticeMode,
  onLessonStageClear,
  onLessonStageFail,
  onBack,
  onPracticeModeRestartFromSettings,
  onPerformanceStart,
  autoStartBattle = false,
  tutorial,
}) => {
  const navigateAppHash = useNavigateAppHash();
  const tutorialUi = tutorial?.bindings.ui;
  const timingCalibrationMode = tutorial?.bindings.timingCalibrationMode === true;
  const battleRootRef = useRef<HTMLDivElement | null>(null);
  const [shortLandscapeLayout, setShortLandscapeLayout] = useState<EarTrainingShortLandscapeLayout | null>(null);
  const playSession = tutorial?.bindings.playSession;
  const playSessionWrittenOffset = playSession
    ? getWrittenSemitoneOffset(
      getNotationInstrumentPreset(playSession.notationInstrumentId),
      playSession.notationOctaveShift,
    )
    : 0;
  const tutorialNoCombat = isEarTrainingTutorialNoCombat(tutorialUi);
  const usesOsmdAutoCombat = !library && usesEarTrainingOsmdAutoCombatStats(stage, Boolean(tutorial));
  const osmdHpPasses = usesOsmdAutoCombat ? resolveEarTrainingOsmdHpPasses(stage) : null;
  const tutorialOsmdLoopRef = useRef(0);
  const tutorialAutoStartedRef = useRef(false);
  const tutorialDialogueHandleRef = useRef<DialogueScheduleHandle | null>(null);
  const tutorialDrumLoopRef = useRef<EarTrainingChordVoicingDrumLoop | null>(null);
  const selfPacedDrumLoopRef = useRef<EarTrainingChordVoicingDrumLoop | null>(null);
  const tutorialOsmdDrumLoopPrepareUrl = useMemo((): string | null => {
    if (!tutorial) {
      return null;
    }
    const raw = tutorial.drumLoopUrl?.trim();
    return raw && raw.length > 0 ? raw : CHORD_VOICING_SELF_PACED_DRUM_LOOP_URL;
  }, [tutorial]);
  useEffect(() => {
    if (!timingCalibrationMode) {
      return;
    }
    tutorial?.bindings.onBattleReady?.();
  }, [timingCalibrationMode, tutorial]);
  const { settings, updateSettings } = useGameStore();
  const judgmentInputMethod = playSession?.inputMethod ?? settings.inputMethod;
  const notationInstrumentId = playSession?.notationInstrumentId ?? settings.notationInstrumentId;
  const voiceInstrumentFamily = resolvePolyOnsetInstrumentFamily(notationInstrumentId);
  const voiceSensitivity = playSession?.voiceSensitivity ?? settings.voiceSensitivity ?? 3;
  const accompanimentVolume = resolveOsmdVoiceAccompanimentVolume(
    settings.musicVolume,
    settings.masterVolume,
    judgmentInputMethod,
  );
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
  const timingAdjustmentCopy = useMemo(
    () => getEarTrainingTimingAdjustmentCopy(isEnglishCopy),
    [isEnglishCopy],
  );
  const osmdSelfPaced = useMemo(
    () => stage.mode === 'chord_osmd' && Boolean(stage.chord_voicing_self_paced),
    [stage.chord_voicing_self_paced, stage.mode],
  );
  const phrases = useMemo(
    () => (stage.phrases ?? []).slice().sort((a, b) => a.order_index - b.order_index),
    [stage.phrases],
  );
  const osmdSeamlessPlayback = useMemo(
    () => library
      ? !osmdSelfPaced && !tutorial && !timingCalibrationMode
      : shouldUseOsmdMultiPhraseSeamlessPlayback({
        phraseCount: phrases.length,
        selfPaced: osmdSelfPaced,
        tutorial: Boolean(tutorial),
        timingCalibrationMode,
      }),
    [library, phrases.length, osmdSelfPaced, tutorial, timingCalibrationMode],
  );

  useEffect(() => {
    osmdSeamlessPlaybackRef.current = osmdSeamlessPlayback;
  }, [osmdSeamlessPlayback]);
  const [practiceMode, setPracticeMode] = useState(initialPracticeMode);
  const practiceModeRef = useRef(initialPracticeMode);
  const showKeyboardHintsInBattle = stage.show_keyboard_hints_in_battle === true;
  const showKeyboardHintsInBattleRef = useRef(showKeyboardHintsInBattle);
  const damageConfig = useMemo(
    () => (
      usesOsmdAutoCombat
        ? {
          perCorrectNote: 0,
          good: 0,
          great: 0,
          perfect: 0,
          miss: OSMD_COMBAT_MISS_DAMAGE,
          fail: 0,
        }
        : {
          perCorrectNote: stage.per_correct_note_damage,
          good: stage.good_completion_damage,
          great: stage.great_completion_damage,
          perfect: stage.perfect_completion_damage,
          miss: stage.miss_damage,
          fail: stage.fail_damage,
        }
    ),
    [stage, usesOsmdAutoCombat],
  );
  const activeDamageConfig = useMemo(() => {
    if (practiceMode) {
      return NO_DAMAGE_CONFIG;
    }
    if (tutorialNoCombat) {
      return {
        ...damageConfig,
        miss: 0,
        fail: 0,
      };
    }
    return damageConfig;
  }, [damageConfig, practiceMode, tutorialNoCombat]);

  const [statusText, setStatusText] = useState(
    () => getEarTrainingRhythmBattleStartCopy(isEnglishCopy, osmdSelfPaced),
  );
  const [gameState, setGameState] = useState<EarTrainingGameState>('idle');
  const [phraseIndex, setPhraseIndex] = useState(0);
  const [phraseRunId, setPhraseRunId] = useState(0);
  const [phraseIntroSeq, setPhraseIntroSeq] = useState(0);
  const [osmdAutoEnemyMaxHp, setOsmdAutoEnemyMaxHp] = useState<number | null>(null);
  const osmdAutoEnemyMaxHpRef = useRef<number | null>(null);
  const resolvedEnemyMaxHp = usesOsmdAutoCombat
    ? (osmdAutoEnemyMaxHp ?? 0)
    : stage.enemy_hp;
  const [enemyHp, setEnemyHp] = useState(() => (
    usesOsmdAutoCombat ? 0 : stage.enemy_hp
  ));
  const [playerHp, setPlayerHp] = useState(stage.player_hp);
  const libraryFiniteCombat = Boolean(library && Number.isFinite(library.rounds) && library.rounds >= 1);
  const [libraryMaxHp, setLibraryMaxHp] = useState<number | null>(null);
  const [libraryCountSettled, setLibraryCountSettled] = useState(!libraryFiniteCombat);
  const libraryMaxHpRef = useRef<number | null>(null);
  useEffect(() => {
    if (typeof performance !== 'undefined' && performance.mark) {
      performance.mark('ear-training:osmd-screen-mounted');
    }
    preloadEarTrainingPianoOverlay();
  }, []);

  useEffect(() => {
    osmdAutoEnemyMaxHpRef.current = osmdAutoEnemyMaxHp;
  }, [osmdAutoEnemyMaxHp]);

  useEffect(() => {
    if (!libraryFiniteCombat || !library) {
      libraryMaxHpRef.current = null;
      setLibraryMaxHp(null);
      setLibraryCountSettled(true);
      return undefined;
    }
    let cancelled = false;
    setLibraryCountSettled(false);
    void countEarTrainingOsmdLibraryResponseTargets(stage, library.sectionMeasures).then((count) => {
      if (cancelled) {
        return;
      }
      const maxHp = libraryCombatMaxHp(count, library.rounds);
      libraryMaxHpRef.current = maxHp;
      setLibraryMaxHp(maxHp);
      setLibraryCountSettled(true);
      if (maxHp != null) {
        enemyHpRef.current = maxHp;
        playerHpRef.current = maxHp;
        setEnemyHp(maxHp);
        setPlayerHp(maxHp);
      }
    }).catch(() => {
      if (cancelled) {
        return;
      }
      libraryMaxHpRef.current = null;
      setLibraryMaxHp(null);
      setLibraryCountSettled(true);
    });
    return () => {
      cancelled = true;
    };
  }, [library, libraryFiniteCombat, stage]);

  useEffect(() => {
    if (!usesOsmdAutoCombat) {
      setOsmdAutoEnemyMaxHp(null);
      return undefined;
    }
    let cancelled = false;
    void countEarTrainingOsmdStageTargetsPerLoop(stage).then((targetCount) => {
      if (cancelled) {
        return;
      }
      setOsmdAutoEnemyMaxHp(osmdEnemyMaxHpForTargetCount(targetCount, osmdHpPasses));
    });
    return () => {
      cancelled = true;
    };
  }, [osmdHpPasses, stage, usesOsmdAutoCombat]);

  useQuestCompleteJingleOnStageClear(gameState, 'stageClear', playEarTrainingClearJingle);
  useGameOverJingleOnGameOver(gameState, 'gameOver', playEarTrainingGameOverJingle);
  const [activeMeasureNumber, setActiveMeasureNumber] = useState(1);
  const [scoreTimelineArmed, setScoreTimelineArmed] = useState(false);
  const [feedbackRun, setFeedbackRun] = useState<OsmdFeedbackRun | null>(null);
  const feedbackRunRef = useRef<OsmdFeedbackRun | null>(null);
  const osmdScoreRef = useRef<EarTrainingChordOSMDScoreHandle | null>(null);
  const audioAnchorSecRef = useRef(0);
  const activeMeasureNumberRef = useRef(1);
  const [musicXmlText, setMusicXmlText] = useState<string | null>(null);
  const ignoreOctaveRef = useRef(false);
  useEffect(() => {
    ignoreOctaveRef.current = musicXmlText != null && musicXmlIgnoresOctave(musicXmlText);
  }, [musicXmlText]);
  const [baseMusicXmlText, setBaseMusicXmlText] = useState<string | null>(null);
  const [practiceTransposeOffset, setPracticeTransposeOffset] = useState(0);
  const [practiceSpeedPercent, setPracticeSpeedPercent] = useState(100);
  const [timingAdjustmentMs, setTimingAdjustmentMs] = useState(
    () => loadEarTrainingOsmdTimingAdjustmentMs(),
  );
  const [loopConfirmVisible, setLoopConfirmVisible] = useState(false);
  const measureDurationSec = useMemo(
    () => (60 / Math.max(1, effectivePracticeBpm(stage.bpm, practiceMode ? practiceSpeedPercent : 100)))
      * Math.max(1, stage.beats_per_measure),
    [practiceMode, practiceSpeedPercent, stage.beats_per_measure, stage.bpm],
  );
  const countInDurationSec = useMemo(() => {
    const beats = Math.max(0, Math.min(32, stage.count_in_beats));
    if (beats <= 0) {
      return 0;
    }
    return (60 / Math.max(1, effectivePracticeBpm(stage.bpm, practiceMode ? practiceSpeedPercent : 100))) * beats;
  }, [practiceMode, practiceSpeedPercent, stage.bpm, stage.count_in_beats]);
  const [scoreErrorText, setScoreErrorText] = useState<string | null>(null);
  const chordOsmdXmlAttacks = useMemo(
    () => (musicXmlText ? collectChordOsmdMusicXmlAttacks(musicXmlText) : null),
    [musicXmlText],
  );
  const [targets, setTargets] = useState<ChordOsmdRhythmTarget[]>([]);
  const [completedTargetCount, setCompletedTargetCount] = useState(0);
  const [lastRank, setLastRank] = useState<EarTrainingRank | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isMidiConnected, setIsMidiConnected] = useState(false);
  const [feedback, setFeedback] = useState<'correct' | 'miss' | 'clear' | null>(null);
  const [progressSaved, setProgressSaved] = useState(false);
  const [scoreZoom, setScoreZoom] = useState(() => loadEarTrainingOsmdUserZoom({
    mobileDefault: Boolean(playSession)
      && resolveCurrentSignupDeviceContext().signup_device_category === 'mobile',
  }));
  const monophonicVoice = judgmentInputMethod === 'voice'
    && musicXmlText != null
    && musicXmlIgnoresOctave(musicXmlText);

  const phrasePlayerRef = useRef<EarTrainingChordVoicingPhrasePlayer | null>(null);
  const phaserGameRef = useRef<EarTrainingBattleSceneHandle | null>(null);
  const pianoOverlayRef = useRef<EarTrainingPianoOverlayHandle | null>(null);
  const handleNoteInputRef = useRef<(note: number, domTimeStampMs?: number) => void>(() => undefined);
  const completeTargetRef = useRef<(target: ChordOsmdRhythmTarget, state: RuntimeTargetState, hitPhraseTimeSec: number) => void>(() => undefined);
  const battlePianoAudioPromiseRef = useRef<Promise<void> | null>(null);
  const startPhraseRef = useRef<(nextPhraseIndex: number) => void>(() => undefined);
  const gameStateRef = useRef<EarTrainingGameState>('idle');
  const phraseIndexRef = useRef(0);
  const phraseRunIdRef = useRef(0);
  const loadedMusicXmlUrlRef = useRef<string | null>(null);
  const musicXmlTextRef = useRef<string | null>(null);
  const baseMidiDataRef = useRef<Uint8Array | null>(null);
  const timingSourceRef = useRef<EarTrainingTimingSource>('musicxml');
  const [midiLoadToken, setMidiLoadToken] = useState(0);
  const enemyHpRef = useRef(usesOsmdAutoCombat ? 0 : stage.enemy_hp);
  const playerHpRef = useRef(stage.player_hp);
  const targetsRef = useRef<ChordOsmdRhythmTarget[]>([]);
  const writtenCircleLabelsRef = useRef<Map<string, readonly string[]>>(new Map());
  useEffect(() => {
    const labels = new Map<string, readonly string[]>();
    for (const target of targets) {
      const concertLabels = resolveOsuCircleNoteLabels(
        target.midiCounts.map((item) => item.midi),
        target.noteSpellings,
      );
      labels.set(
        target.id,
        playSessionWrittenOffset % 12 === 0
          ? concertLabels
          : concertLabels.map((label) => writtenCircleLabel(label, playSessionWrittenOffset)),
      );
    }
    writtenCircleLabelsRef.current = labels;
  }, [playSessionWrittenOffset, targets]);
  const runtimeByTargetIdRef = useRef<Map<string, RuntimeTargetState>>(new Map());
  const timersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const pendingImpactHandlersRef = useRef<Map<number, PendingImpactHandler>>(new Map());
  const lastStatusUpdateAtRef = useRef(0);
  const lastInputAtByNoteRef = useRef<Map<number, number>>(new Map());
  const lastVoiceAcceptedAtMsRef = useRef<number | null>(null);
  const lastVoiceAcceptedPitchClassRef = useRef<number | null>(null);
  const lastVoicingHintSignatureRef = useRef('');
  const resetVoicingHintDisplay = useCallback(() => {
    lastVoicingHintSignatureRef.current = '';
    pianoOverlayRef.current?.clearVoicingHints();
  }, []);
  const applyVoicingHintMidis = useCallback((hintMidis: readonly number[]) => {
    const signature = buildEarTrainingVoicingHintSignature(hintMidis);
    if (signature === lastVoicingHintSignatureRef.current) {
      return;
    }
    lastVoicingHintSignatureRef.current = signature;
    if (hintMidis.length === 0) {
      pianoOverlayRef.current?.clearVoicingHints();
    } else {
      pianoOverlayRef.current?.setVoicingHintsByIntensity([...hintMidis], [], [], []);
    }
  }, []);
  const voiceExpectedPitchCandidatesRef = useRef<ExpectedPitchCandidates>(EMPTY_EXPECTED_PITCH_CANDIDATES);
  const setStandaloneExpectedPitchCandidatesRef = useRef<(candidates: ExpectedPitchCandidates) => void>(() => undefined);
  const sendVoiceExpectedPitchCandidates = useCallback((nextCandidates: ExpectedPitchCandidates) => {
    if (!expectedPitchCandidatesEqual(voiceExpectedPitchCandidatesRef.current, nextCandidates)) {
      voiceExpectedPitchCandidatesRef.current = nextCandidates;
      setStandaloneExpectedPitchCandidatesRef.current(nextCandidates);
    }
  }, []);
  const battleEffectIdRef = useRef(0);
  const parryChainAnchorRef = useRef<ChordOsmdParrySpanAnchor | null>(null);
  const progressSaveStartedRef = useRef(false);
  const phraseEndingRef = useRef(false);
  const totalCompletedTargetsRef = useRef(0);
  const totalJudgedTargetsRef = useRef(0);
  const libraryCount = useRef(0);
  const libraryStarted = useRef(false);
  const [resumeMessage, setResumeMessage] = useState('');
  const lastRankRef = useRef<EarTrainingRank | null>(null);
  const phraseLyricsRef = useRef<readonly ChordOsmdLyricEvent[]>([]);
  const phraseLoopDurationSecRef = useRef(0);
  const phraseLoopEndSecRef = useRef(0);
  const phraseMusicalEndSecRef = useRef(0);
  const osmdSeamlessPlaybackRef = useRef(false);
  const seamlessMusicalDurationsRef = useRef<number[]>([]);
  const seamlessPreScheduleKeyRef = useRef<string | null>(null);
  const seamlessChainHandoffRef = useRef(false);
  const seamlessPendingGradeRef = useRef<SeamlessPhraseGradeSnapshot | null>(null);
  const libraryPendingJudgmentRef = useRef<LibraryPendingJudgment | null>(null);
  const libraryJudgmentOffsetSecRef = useRef(0);
  const finalizeLibraryPendingGradeRef = useRef<() => void>(() => undefined);
  const nextHammerTargetIndexRef = useRef(0);
  const nextApproachTargetIndexRef = useRef(0);
  const nextMissTargetIndexRef = useRef(0);
  const nextAutoCompleteTargetIndexRef = useRef(0);
  const nextLyricQuoteIndexRef = useRef(0);
  const finishCurrentPhraseRef = useRef<(runId: number) => void>(() => undefined);
  const autoCompleteDueTargetsInTimingCalibrationRef = useRef<(phraseTimeSec: number) => void>(
    () => undefined,
  );
  const replaySelfPacedPhraseClockRef = useRef<() => void>(() => undefined);
  const osmdSelfPacedRef = useRef(osmdSelfPaced);
  const practiceTransposeOffsetRef = useRef(0);
  const practiceSpeedPercentRef = useRef(100);
  const timingAdjustmentMsRef = useRef(loadEarTrainingOsmdTimingAdjustmentMs());
  const practiceTransposeEnabled = stage.practice_transpose === true;

  useEffect(() => { gameStateRef.current = gameState; }, [gameState]);
  useEffect(() => { phraseIndexRef.current = phraseIndex; }, [phraseIndex]);
  useEffect(() => { enemyHpRef.current = enemyHp; }, [enemyHp]);
  useEffect(() => { playerHpRef.current = playerHp; }, [playerHp]);
  useEffect(() => { practiceModeRef.current = practiceMode; }, [practiceMode]);
  useEffect(() => { showKeyboardHintsInBattleRef.current = showKeyboardHintsInBattle; }, [showKeyboardHintsInBattle]);
  useEffect(() => { practiceTransposeOffsetRef.current = practiceTransposeOffset; }, [practiceTransposeOffset]);
  useEffect(() => { practiceSpeedPercentRef.current = practiceSpeedPercent; }, [practiceSpeedPercent]);
  useEffect(() => { timingAdjustmentMsRef.current = timingAdjustmentMs; }, [timingAdjustmentMs]);
  useEffect(() => { activeMeasureNumberRef.current = activeMeasureNumber; }, [activeMeasureNumber]);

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

  const resolveEffectivePracticeBpm = useCallback((): number => {
    if (!practiceModeRef.current) {
      return stage.bpm;
    }
    return effectivePracticeBpm(stage.bpm, practiceSpeedPercentRef.current);
  }, [stage.bpm]);

  useEffect(() => {
    if (!practiceMode) {
      if (practiceTransposeOffsetRef.current !== 0) {
        practiceTransposeOffsetRef.current = 0;
        setPracticeTransposeOffset(0);
        phrasePlayerRef.current?.setPitchShiftSemitones(0);
        if (baseMusicXmlText) {
          setMusicXmlText(baseMusicXmlText);
        }
      }
      if (practiceSpeedPercentRef.current !== 100) {
        practiceSpeedPercentRef.current = 100;
        setPracticeSpeedPercent(100);
        phrasePlayerRef.current?.setPlaybackSpeedPercent(100);
      }
      return;
    }
    if (!practiceTransposeEnabled && practiceTransposeOffsetRef.current !== 0) {
      practiceTransposeOffsetRef.current = 0;
      setPracticeTransposeOffset(0);
      phrasePlayerRef.current?.setPitchShiftSemitones(0);
      if (baseMusicXmlText) {
        setMusicXmlText(baseMusicXmlText);
      }
    }
  }, [baseMusicXmlText, practiceMode, practiceTransposeEnabled]);

  useEffect(() => {
    preloadBattleCountInClick();
    if (judgmentInputMethod !== 'voice') {
      preloadBattleGmPiano();
    }
    prefetchEarTrainingLobbyAssetsFromStage(stage);
  }, [judgmentInputMethod, stage]);

  const usesResultJingles = !tutorial && !library;
  useEffect(() => {
    if (usesResultJingles) {
      preloadEarTrainingResultJingles();
    }
  }, [usesResultJingles]);

  useEffect(() => {
    if (!practiceMode && !showKeyboardHintsInBattle) {
      resetVoicingHintDisplay();
    }
  }, [practiceMode, resetVoicingHintDisplay, showKeyboardHintsInBattle]);

  useEffect(() => {
    updateGlobalVolume(settings.midiVolume ?? 0.8);
  }, [settings.midiVolume]);

  const ensurePhrasePlayer = useCallback((): EarTrainingChordVoicingPhrasePlayer => {
    if (!phrasePlayerRef.current) {
      phrasePlayerRef.current = new EarTrainingChordVoicingPhrasePlayer();
    }
    return phrasePlayerRef.current;
  }, []);

  useEffect(() => {
    phrasePlayerRef.current?.setVolume(accompanimentVolume);
  }, [accompanimentVolume]);

  const showLobbyControls = gameState === 'idle' || gameState === 'stageClear' || gameState === 'gameOver';
  const activeScoreIndex = showLobbyControls && !library ? 0 : phraseIndex;
  const { indices: scoreIndices, scores, ready: windowReady, failed: windowFailed,
    retry: retryWindow, waitForScore, waitForScoreRendered, onRenderState, prepareScore } = useOsmdPhraseWindow({
    phrases,
    activeIndex: activeScoreIndex,
    waitOnlyForActive: Boolean(library),
    transpose: practiceMode && practiceTransposeEnabled ? practiceTransposeOffset : 0,
    speed: practiceMode ? practiceSpeedPercent : 100,
    selfPaced: osmdSelfPaced,
    countIn: stage.count_in_beats > 0,
    getPlayer: ensurePhrasePlayer,
  });
  const [battleAudioReady, setBattleAudioReady] = useState(judgmentInputMethod === 'voice');
  const lobbyReady = windowReady
    && (!usesOsmdAutoCombat || osmdAutoEnemyMaxHp !== null)
    && (judgmentInputMethod === 'voice' || battleAudioReady)
    && libraryCountSettled;

  const clearScheduledTimers = useCallback(() => {
    timersRef.current.forEach(timer => clearTimeout(timer));
    timersRef.current.clear();
    phaserGameRef.current?.setPlayerQuote(null);
  }, []);

  const scheduleTimer = useCallback((handler: () => void, delayMs: number) => {
    const timer = setTimeout(() => {
      timersRef.current.delete(timer);
      handler();
    }, Math.max(0, delayMs));
    timersRef.current.add(timer);
    return timer;
  }, []);

  const publishTargetStates = useCallback(() => {
    let completed = 0;
    runtimeByTargetIdRef.current.forEach(state => {
      if (state.completed) {
        completed += 1;
      }
    });
    setCompletedTargetCount(completed);
  }, []);

  const isTargetIncomplete = useCallback((targetId: string): boolean => {
    const state = runtimeByTargetIdRef.current.get(targetId);
    return Boolean(state && !state.completed && !state.failed);
  }, []);

  const isTargetCompleted = useCallback((targetId: string): boolean => (
    runtimeByTargetIdRef.current.get(targetId)?.completed === true
  ), []);

  const ensureSelfPacedDrumLoop = useCallback((): EarTrainingChordVoicingDrumLoop => {
    if (!selfPacedDrumLoopRef.current) {
      selfPacedDrumLoopRef.current = new EarTrainingChordVoicingDrumLoop();
    }
    return selfPacedDrumLoopRef.current;
  }, []);

  const stopSelfPacedDrumLoop = useCallback(() => {
    selfPacedDrumLoopRef.current?.stop();
  }, []);

  const syncSelfPacedMeasureAndHints = useCallback(() => {
    const firstTarget = findFirstIncompleteChordOsmdTarget(
      targetsRef.current,
      isTargetIncomplete,
    );
    const nextMeasure = firstTarget?.measureNumber
      ?? targetsRef.current[targetsRef.current.length - 1]?.measureNumber
      ?? 1;
    setActiveMeasureNumber(current => (current === nextMeasure ? current : nextMeasure));

    if (!showKeyboardHintsInBattleRef.current) {
      resetVoicingHintDisplay();
      return;
    }
    if (!firstTarget) {
      resetVoicingHintDisplay();
      return;
    }
    const state = runtimeByTargetIdRef.current.get(firstTarget.id);
    if (!state) {
      resetVoicingHintDisplay();
      return;
    }
    const hintMidis: number[] = [];
    state.remainingCounts.forEach((count, midi) => {
      if (count > 0) {
        hintMidis.push(midi);
      }
    });
    applyVoicingHintMidis(hintMidis);
  }, [applyVoicingHintMidis, isTargetIncomplete, resetVoicingHintDisplay]);

  const syncPracticeVoicingHints = useCallback(() => {
    if (osmdSelfPacedRef.current) {
      syncSelfPacedMeasureAndHints();
      return;
    }
    if (!practiceModeRef.current && !showKeyboardHintsInBattleRef.current) {
      resetVoicingHintDisplay();
      return;
    }
    const player = phrasePlayerRef.current;
    const phraseT = player?.getPhraseTimelineSec();
    if (phraseT == null || !Number.isFinite(phraseT)) {
      resetVoicingHintDisplay();
      return;
    }
    const hintDurationSec = resolveEffectiveTimingWindowSec(CHORD_OSMD_VOICING_HINT_DURATION_SEC);
    const hintMidis: number[] = [];
    for (const target of targetsRef.current) {
      const state = runtimeByTargetIdRef.current.get(target.id);
      if (!state || state.completed || state.failed) {
        continue;
      }
      const judged = resolveCalibratedTargetTimeSec(target.targetTimeSec);
      if (!isPhraseTimeInChordOsmdVoicingHintWindow(phraseT, judged, hintDurationSec)) {
        continue;
      }
      state.remainingCounts.forEach((count, midi) => {
        if (count > 0 && !hintMidis.includes(midi)) {
          hintMidis.push(midi);
        }
      });
    }
    applyVoicingHintMidis(hintMidis);
  }, [
    applyVoicingHintMidis,
    resetVoicingHintDisplay,
    syncSelfPacedMeasureAndHints,
    resolveCalibratedTargetTimeSec,
    resolveEffectiveTimingWindowSec,
  ]);

  useEffect(() => {
    const stopPulse = () => feedbackRunRef.current?.stop();
    document.addEventListener('visibilitychange', stopPulse);
    return () => document.removeEventListener('visibilitychange', stopPulse);
  }, []);

  const stopPhraseAudio = useCallback(() => {
    feedbackRunRef.current?.stop();
    phrasePlayerRef.current?.stop();
    stopSelfPacedDrumLoop();
    tutorialDrumLoopRef.current?.stop();
  }, [stopSelfPacedDrumLoop]);

  const triggerFeedback = useCallback((value: 'correct' | 'miss' | 'clear') => {
    setFeedback(value);
    scheduleTimer(() => setFeedback(null), 220);
  }, [scheduleTimer]);

  const triggerBattleEffect = useCallback((
    kind: EarTrainingBattleEffectKind,
    options: {
      label?: string;
      damage?: number;
      phraseNoteCount?: number;
      relatedEffectId?: number;
      travelDurationSec?: number;
      approachStartPhraseSec?: number;
      judgedPhraseSec?: number;
      parryFinishOnly?: boolean;
      hitPhraseTimeSec?: number;
      effectiveBpm?: number;
      isSwing?: boolean;
      nextTargetPhraseTimeSec?: number;
      extendParryVisualSlow?: boolean;
      clearParryVisualSlow?: boolean;
      visualSlowSustainMs?: number;
      justParryEffectDurationMs?: number;
      osuCircleLayoutIndex?: number;
      osuCircleNoteLabels?: readonly string[];
      osuCircleColorIndex?: number;
    } = {},
  ): number => {
    battleEffectIdRef.current += 1;
    const effectId = battleEffectIdRef.current;
    const command: EarTrainingBattleEffectCommand = {
      id: effectId,
      kind,
      label: options.label,
      damage: options.damage,
      phraseNoteCount: options.phraseNoteCount,
      relatedEffectId: options.relatedEffectId,
      travelDurationSec: options.travelDurationSec,
      approachStartPhraseSec: options.approachStartPhraseSec,
      judgedPhraseSec: options.judgedPhraseSec,
      parryFinishOnly: options.parryFinishOnly,
      hitPhraseTimeSec: options.hitPhraseTimeSec,
      effectiveBpm: options.effectiveBpm,
      isSwing: options.isSwing,
      nextTargetPhraseTimeSec: options.nextTargetPhraseTimeSec,
      extendParryVisualSlow: options.extendParryVisualSlow,
      clearParryVisualSlow: options.clearParryVisualSlow,
      visualSlowSustainMs: options.visualSlowSustainMs,
      justParryEffectDurationMs: options.justParryEffectDurationMs,
      osuCircleLayoutIndex: options.osuCircleLayoutIndex,
      osuCircleNoteLabels: options.osuCircleNoteLabels,
      osuCircleColorIndex: options.osuCircleColorIndex,
    };
    phaserGameRef.current?.triggerEffect(command);
    return effectId;
  }, []);

  const clearParryVisualSlow = useCallback(() => {
    triggerBattleEffect('clearParryVisualSlow');
  }, [triggerBattleEffect]);

  const dismissOsuCircleForState = useCallback((state: RuntimeTargetState) => {
    if (state.osuCircleEffectId === undefined) {
      return;
    }
    triggerBattleEffect('osmdApproachCircleDismiss', {
      relatedEffectId: state.osuCircleEffectId,
    });
    state.osuCircleEffectId = undefined;
  }, [triggerBattleEffect]);

  const syncLibraryHp = useCallback(() => {
    const hp = libraryCombatHpFromGrade(
      libraryMaxHpRef.current,
      { correct: totalCompletedTargetsRef.current, judged: totalJudgedTargetsRef.current },
      finalizedGrade(runtimeByTargetIdRef.current.values()),
    );
    if (!hp) {
      return;
    }
    if (enemyHpRef.current !== hp.enemyHp) {
      enemyHpRef.current = hp.enemyHp;
      setEnemyHp(hp.enemyHp);
    }
    if (playerHpRef.current !== hp.playerHp) {
      playerHpRef.current = hp.playerHp;
      setPlayerHp(hp.playerHp);
    }
  }, []);

  const failTargetIfNeeded = useCallback((targetId: string) => {
    const state = runtimeByTargetIdRef.current.get(targetId);
    if (!state || state.completed) {
      return;
    }
    dismissOsuCircleForState(state);
    if (state.failed) {
      return;
    }
    state.failed = true;
    parryChainAnchorRef.current = null;
    clearParryVisualSlow();
    syncPracticeVoicingHints();
    triggerFeedback('miss');
    setStatusText(t('earTraining.miss'));
    syncLibraryHp();
  }, [clearParryVisualSlow, dismissOsuCircleForState, isEnglishCopy, syncLibraryHp, syncPracticeVoicingHints, triggerFeedback]);

  const syncActiveOsuApproachCircleTimings = useCallback(() => {
    const approachLeadSec = chordOsmdApproachLeadSec(resolveEffectivePracticeBpm());
    const updates: {
      commandId: number;
      approachStartPhraseSec: number;
      judgedPhraseSec: number;
    }[] = [];
    targetsRef.current.forEach(target => {
      const state = runtimeByTargetIdRef.current.get(target.id);
      if (!state || state.completed || state.failed || state.osuCircleEffectId === undefined) {
        return;
      }
      const judged = resolveCalibratedTargetTimeSec(target.targetTimeSec);
      const timing = resolveOsuApproachCirclePhraseTiming(judged, approachLeadSec);
      updates.push({
        commandId: state.osuCircleEffectId,
        approachStartPhraseSec: timing.approachStartPhraseSec,
        judgedPhraseSec: timing.judgedPhraseSec,
      });
    });
    if (updates.length > 0) {
      phaserGameRef.current?.resyncOsuApproachCircles(updates);
    }
  }, [resolveCalibratedTargetTimeSec, resolveEffectivePracticeBpm]);

  const registerBattleEffectImpact = useCallback((effectId: number, handler: PendingImpactHandler) => {
    pendingImpactHandlersRef.current.set(effectId, handler);
  }, []);

  const handleBattleEffectImpact = useCallback((effectId: number) => {
    const handler = pendingImpactHandlersRef.current.get(effectId);
    if (!handler) {
      return;
    }
    pendingImpactHandlersRef.current.delete(effectId);
    handler();
  }, []);

    const finishStageClear = useCallback(async (rank: EarTrainingRank) => {
    pendingImpactHandlersRef.current.clear();
    clearScheduledTimers();
    runtimeByTargetIdRef.current.forEach((state) => {
      if (state.osuCircleEffectId !== undefined) {
        dismissOsuCircleForState(state);
      }
    });
    gameStateRef.current = 'stageClear';
    stopPhraseAudio();
    tutorialDrumLoopRef.current?.stop();
    lastRankRef.current = rank;
    setLastRank(rank);
    setGameState('stageClear');
    setStatusText(copy.stageClear);
    triggerFeedback('clear');

    if (practiceMode || !lessonContext || progressSaveStartedRef.current) {
      return;
    }

    progressSaveStartedRef.current = true;
    const lessonRank = mapEarTrainingRankToLessonRank(rank);
    await onLessonStageClear(lessonRank);
    setProgressSaved(true);
  }, [
    clearScheduledTimers,
    copy.stageClear,
    dismissOsuCircleForState,
    lessonContext,
    onLessonStageClear,
    practiceMode,
    stopPhraseAudio,
    triggerFeedback,
  ]);

  const finishGameOver = useCallback((message: string, failureReason?: 'lose' | 'time_over') => {
    pendingImpactHandlersRef.current.clear();
    clearScheduledTimers();
    runtimeByTargetIdRef.current.forEach((state) => {
      if (state.osuCircleEffectId !== undefined) {
        dismissOsuCircleForState(state);
      }
    });
    if (library) {
      // A load failure or background interruption discards only the unfinished response.
      phraseRunIdRef.current += 1;
      stopPhraseAudio();
      gameStateRef.current = 'idle';
      setGameState('idle');
      setScoreTimelineArmed(false);
      setResumeMessage(message);
      return;
    }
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
  }, [clearScheduledTimers, dismissOsuCircleForState, lessonContext, library, onLessonStageFail, practiceMode, stopPhraseAudio]);

  useEffect(() => {
    if (!library) return;
    const pause = () => {
      if (document.hidden && gameStateRef.current !== 'idle') finishGameOver('');
    };
    document.addEventListener('visibilitychange', pause);
    return () => document.removeEventListener('visibilitychange', pause);
  }, [finishGameOver, library]);

  const applyEnemyDamage = useCallback((damage: number, rankForClear: EarTrainingRank | null) => {
    if (library || damage <= 0 || practiceMode) {
      return;
    }
    const nextEnemyHp = Math.max(0, enemyHpRef.current - damage);
    enemyHpRef.current = nextEnemyHp;
    setEnemyHp(nextEnemyHp);
    if (nextEnemyHp <= 0) {
      void finishStageClear(rankForClear ?? lastRankRef.current ?? 'Good');
    }
  }, [finishStageClear, library, practiceMode]);

  const applyPlayerDamage = useCallback((damage: number) => {
    if (library || damage <= 0 || practiceMode || tutorialNoCombat) {
      return;
    }
    const nextPlayerHp = clampTutorialPlayerHp(
      playerHpRef.current,
      damage,
      Boolean(tutorialUi?.playerInvincible),
    );
    playerHpRef.current = nextPlayerHp;
    setPlayerHp(nextPlayerHp);
    if (
      nextPlayerHp <= 0
      && !shouldTutorialBlockGameOver(nextPlayerHp, Boolean(tutorialUi?.playerInvincible))
    ) {
      finishGameOver(copy.gameOver, 'lose');
    }
  }, [copy.gameOver, finishGameOver, library, practiceMode, tutorialNoCombat, tutorialUi?.playerInvincible]);

  useEffect(() => {
    musicXmlTextRef.current = musicXmlText;
  }, [musicXmlText]);

  const loadMusicXml = useCallback(async (phrase: EarTrainingPhrase, runId: number): Promise<string | null> => {
    const rawUrl = phrase.music_xml_url?.trim();
    if (!rawUrl) {
      setMusicXmlText(null);
      setBaseMusicXmlText(null);
      loadedMusicXmlUrlRef.current = null;
      setScoreErrorText(t('earTraining.musicXmlMissing'));
      return null;
    }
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
    const offset = practiceTransposeEnabled && practiceModeRef.current ? practiceTransposeOffsetRef.current : 0;
    const { base, xml } = prepareScore(rawUrl, resolved.normalizedBase, offset);
    setBaseMusicXmlText(base);
    setMusicXmlText(xml);
    setScoreErrorText(null);
    loadedMusicXmlUrlRef.current = rawUrl;
    return xml;
  }, [isEnglishCopy, practiceTransposeEnabled, prepareScore]);

  const loadMidiData = useCallback(async (
    phrase: EarTrainingPhrase,
    runId: number,
  ): Promise<Uint8Array | null> => {
    const rawUrl = phrase.midi_url?.trim();
    if (!rawUrl) {
      baseMidiDataRef.current = null;
      setMidiLoadToken(token => token + 1);
      return null;
    }
    const cached = getCachedEarTrainingMidi(rawUrl);
    if (cached) {
      baseMidiDataRef.current = cached;
      setMidiLoadToken(token => token + 1);
      return cached;
    }
    try {
      const data = await fetchEarTrainingMidi(rawUrl);
      if (phraseRunIdRef.current !== runId) {
        return null;
      }
      if (!data) {
        baseMidiDataRef.current = null;
        setMidiLoadToken(token => token + 1);
        return null;
      }
      storeEarTrainingMidi(rawUrl, data);
      baseMidiDataRef.current = data;
      setMidiLoadToken(token => token + 1);
      return data;
    } catch {
      baseMidiDataRef.current = null;
      setMidiLoadToken(token => token + 1);
      return null;
    }
  }, []);


  useEffect(() => {
    if (gameState !== 'idle' || phrases.length === 0) {
      return undefined;
    }
    const runId = phraseRunIdRef.current;
    if (windowFailed) return undefined;
    void loadMusicXml(phrases[activeScoreIndex], runId);
    void loadMidiData(phrases[activeScoreIndex], runId);
    return undefined;
  }, [activeScoreIndex, gameState, loadMidiData, loadMusicXml, phrases, windowFailed]);

  useEffect(() => {
    const firstPhrase = phrases[activeScoreIndex];
    if (gameState === 'idle' && firstPhrase) {
      const transposeOffset = practiceMode && practiceTransposeEnabled
        ? practiceTransposeOffset
        : 0;
      const built = buildChordOsmdRhythmTargetsWithMeta(
        firstPhrase,
        stage.bpm,
        stage.beats_per_measure,
        chordOsmdXmlAttacks,
        earTrainingOsmdUsesScoreTargets(stage),
        transposeOffset,
        null,
        stage.is_swing === true,
        musicXmlText ?? undefined,
        baseMidiDataRef.current,
        firstPhrase.audio_anchor_ms,
      );
      timingSourceRef.current = built.timingSource;
      const initialTargets = library ? responseTargets(built.targets, stage.loop_measures, library.sectionMeasures) : built.targets;
      targetsRef.current = initialTargets;
      setTargets(initialTargets);
      setCompletedTargetCount(0);
    }
  }, [
    activeScoreIndex,
    library,
    chordOsmdXmlAttacks,
    gameState,
    midiLoadToken,
    phrases,
    practiceMode,
    practiceTransposeEnabled,
    practiceTransposeOffset,
    stage,
    stage.bpm,
    stage.beats_per_measure,
    stage.is_swing,
  ]);

  const resetPhraseTimelineIndices = useCallback(() => {
    nextHammerTargetIndexRef.current = 0;
    nextApproachTargetIndexRef.current = 0;
    nextMissTargetIndexRef.current = 0;
    nextAutoCompleteTargetIndexRef.current = 0;
    nextLyricQuoteIndexRef.current = 0;
    parryChainAnchorRef.current = null;
  }, []);

  const switchFeedbackRun = useCallback((run: OsmdFeedbackRun | null) => {
    feedbackRunRef.current?.attach(null);
    feedbackRunRef.current = run;
    setFeedbackRun(run);
  }, []);

  const resetPhraseRuntime = useCallback((nextTargets: readonly ChordOsmdRhythmTarget[]) => {
    runtimeByTargetIdRef.current.forEach((state) => {
      if (state.osuCircleEffectId !== undefined) {
        dismissOsuCircleForState(state);
      }
    });
    const runtime = new Map<string, RuntimeTargetState>();
    nextTargets.forEach(target => {
      runtime.set(target.id, {
        remainingCounts: createChordOsmdRemainingCounts(target),
        completed: false,
        failed: false,
      });
    });
    targetsRef.current = [...nextTargets];
    runtimeByTargetIdRef.current = runtime;
    switchFeedbackRun(timingCalibrationMode || !nextTargets.length
      ? null
      : new OsmdFeedbackRun(targetsRef.current, runtime, resolveCalibratedTargetTimeSec));
    resetPhraseTimelineIndices();
    resetVoicingHintDisplay();
    sendVoiceExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    setTargets([...nextTargets]);
    setCompletedTargetCount(0);
    syncLibraryHp();
  }, [
    dismissOsuCircleForState, resetPhraseTimelineIndices, resetVoicingHintDisplay,
    resolveCalibratedTargetTimeSec, sendVoiceExpectedPitchCandidates, switchFeedbackRun,
    syncLibraryHp, timingCalibrationMode,
  ]);

  const resolveHammerLeadMeasures = useCallback(
    (): number => Math.max(1, stage.hammer_lead_measures ?? CHORD_OSMD_HAMMER_LEAD_MEASURES_DEFAULT),
    [stage.hammer_lead_measures],
  );

  const applyMissedHammerDamage = useCallback(() => {
    if (!tutorialNoCombat) {
      applyPlayerDamage(activeDamageConfig.miss);
    }
  }, [activeDamageConfig.miss, applyPlayerDamage, tutorialNoCombat]);

  const handleHammerImpact = useCallback((targetId: string) => {
    const state = runtimeByTargetIdRef.current.get(targetId);
    if (!state || state.completed) {
      return;
    }
    dismissOsuCircleForState(state);
    if (!state.failed) {
      state.failed = true;
    }
    parryChainAnchorRef.current = null;
    clearParryVisualSlow();
    applyMissedHammerDamage();
    syncLibraryHp();
  }, [applyMissedHammerDamage, clearParryVisualSlow, dismissOsuCircleForState, syncLibraryHp]);

  /** ターゲット差し替え前に、残っている円を消し、未判定をミス確定し、飛行中ハンマーを旧フレーズから切り離す。 */
  const retireTargetsForSeamlessHandoff = useCallback(() => {
    const phraseTargets = targetsRef.current;
    const cleanup = collectOsmdSeamlessHandoffCleanup(
      phraseTargets.map((target) => {
        const state = runtimeByTargetIdRef.current.get(target.id);
        return {
          completed: state?.completed === true,
          failed: state?.failed === true,
          osuCircleEffectId: state?.osuCircleEffectId,
          hammerEffectId: state?.hammerEffectId,
        };
      }),
    );
    for (const circleId of cleanup.dismissCircleEffectIds) {
      const target = phraseTargets.find(item => (
        runtimeByTargetIdRef.current.get(item.id)?.osuCircleEffectId === circleId
      ));
      const state = target ? runtimeByTargetIdRef.current.get(target.id) : undefined;
      if (state) {
        dismissOsuCircleForState(state);
      }
    }
    if (cleanup.failTargetIndices.length > 0) {
      for (const index of cleanup.failTargetIndices) {
        const target = phraseTargets[index];
        if (!target) {
          continue;
        }
        const state = runtimeByTargetIdRef.current.get(target.id);
        if (!state || state.completed || state.failed) {
          continue;
        }
        state.failed = true;
      }
      parryChainAnchorRef.current = null;
      clearParryVisualSlow();
      syncPracticeVoicingHints();
      triggerFeedback('miss');
      setStatusText(t('earTraining.miss'));
    }
    for (const hammerId of cleanup.retargetHammerEffectIds) {
      if (!pendingImpactHandlersRef.current.has(hammerId)) {
        continue;
      }
      pendingImpactHandlersRef.current.set(hammerId, applyMissedHammerDamage);
    }
  }, [
    applyMissedHammerDamage,
    clearParryVisualSlow,
    dismissOsuCircleForState,
    syncPracticeVoicingHints,
    t,
    triggerFeedback,
  ]);

  const finishCurrentPhrase = useCallback((runId: number) => {
    if (
      phraseRunIdRef.current !== runId
      || gameStateRef.current === 'stageClear'
      || gameStateRef.current === 'gameOver'
      || phraseEndingRef.current
    ) {
      return;
    }
    phraseEndingRef.current = true;
    const didChainHandoff = seamlessChainHandoffRef.current;
    if (didChainHandoff) {
      seamlessChainHandoffRef.current = false;
    } else {
      stopPhraseAudio();
    }
    clearParryVisualSlow();

    const pendingGrade = seamlessPendingGradeRef.current;
    const phraseTargets = pendingGrade?.targets ?? targetsRef.current;
    const gradeRuntime = pendingGrade?.runtime ?? runtimeByTargetIdRef.current;
  seamlessPendingGradeRef.current = null;

    let completed = 0;
    phraseTargets.forEach((target) => {
      const state = gradeRuntime.get(target.id);
      if (!state) {
        return;
      }
      if (state.completed) {
        completed += 1;
      } else {
        if (!state.failed) {
          state.failed = true;
        }
        dismissOsuCircleForState(state);
      }
    });
    resetVoicingHintDisplay();
    sendVoiceExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    publishTargetStates();
    const phraseTotal = Math.max(1, phraseTargets.length);
    const accuracy = completed / phraseTotal;
    totalCompletedTargetsRef.current += completed;
    totalJudgedTargetsRef.current += phraseTotal;
    if (library) {
      libraryCount.current += 1;
      const next = nextLibraryIndex(libraryCount.current, phrases.length, library.rounds);
      if (next === null) {
        library.onFinish({ correct: totalCompletedTargetsRef.current, judged: totalJudgedTargetsRef.current }, true);
      } else {
        pendingImpactHandlersRef.current.clear();
        startPhraseRef.current(next);
      }
      return;
    }
    const rank = chordOsmdRankForAccuracy(accuracy);
    lastRankRef.current = rank;
    setLastRank(rank);
    const completionDamage = practiceMode ? 0 : getCompletionDamage(rank, activeDamageConfig);
    const playerFailDamage = !practiceMode && rank === 'Fail' ? activeDamageConfig.fail : 0;

    gameStateRef.current = 'phraseComplete';
    setGameState('phraseComplete');
    setStatusText(t('earTraining.phraseAccuracy', { pct: Math.round(accuracy * 100) }));
    if (!shouldRestartOsmdPhraseAfterFinish(osmdSeamlessPlaybackRef.current, didChainHandoff)) {
      phraseEndingRef.current = false;
      seamlessPreScheduleKeyRef.current = null;
      gameStateRef.current = 'playingPhrase';
      setGameState('playingPhrase');
    }

    const pendingPhraseImpacts =
      (completionDamage > 0 ? 1 : 0) + (playerFailDamage > 0 ? 1 : 0);

    const advanceAfterPhraseBattleEffects = (): void => {
      if (tutorial) {
        tutorialOsmdLoopRef.current += 1;
        if (tutorialOsmdLoopRef.current >= tutorial.scene.requiredLoops) {
          if (timingCalibrationMode) {
            setLoopConfirmVisible(true);
            return;
          }
          const noteHitRatio = chordOsmdNoteHitRatio(
            phraseTargets,
            runtimeByTargetIdRef.current,
          );
          tutorial.onSceneComplete({
            noteHitPercent: Math.round(noteHitRatio * 100),
          });
          return;
        }
        const nextIndex = getNextPhraseIndex(phraseIndexRef.current, phrases.length);
        if (osmdSeamlessPlaybackRef.current && phraseIndexRef.current === nextIndex) {
          phraseEndingRef.current = false;
          seamlessPreScheduleKeyRef.current = null;
          return;
        }
        startPhraseRef.current(nextIndex);
        return;
      }
      if (!practiceMode && enemyHpRef.current <= 0) {
        return;
      }
      if (!practiceMode && playerHpRef.current <= 0) {
        return;
      }
      const nextIndex = getNextPhraseIndex(phraseIndexRef.current, phrases.length);
      if (!shouldRestartOsmdPhraseAfterFinish(osmdSeamlessPlaybackRef.current, didChainHandoff)) {
        phraseEndingRef.current = false;
        seamlessPreScheduleKeyRef.current = null;
        gameStateRef.current = 'playingPhrase';
        setGameState('playingPhrase');
        setStatusText(copy.phraseLabel(phraseIndexRef.current + 1));
        return;
      }
      if (osmdSeamlessPlaybackRef.current && phraseIndexRef.current === nextIndex) {
        phraseEndingRef.current = false;
        seamlessPreScheduleKeyRef.current = null;
        return;
      }
      startPhraseRef.current(nextIndex);
    };

    if (pendingPhraseImpacts === 0) {
      if (!practiceMode && enemyHpRef.current - completionDamage <= 0) {
        return;
      }
      if (!practiceMode && playerHpRef.current - playerFailDamage <= 0) {
        return;
      }
      advanceAfterPhraseBattleEffects();
      return;
    }

    let phraseImpactRemainder = pendingPhraseImpacts;
    const onPhraseBattleEffectImpactDone = (): void => {
      phraseImpactRemainder -= 1;
      if (phraseImpactRemainder > 0) {
        return;
      }
      advanceAfterPhraseBattleEffects();
    };

    if (completionDamage > 0) {
      const effectId = triggerBattleEffect(
        rank === 'Perfect' ? 'osmdMeteor' : 'complete',
        {
          label: rank,
          damage: completionDamage,
          phraseNoteCount: getChordOsmdTotalNoteCount(phraseTargets),
        },
      );
      registerBattleEffectImpact(effectId, () => {
        applyEnemyDamage(completionDamage, rank);
        onPhraseBattleEffectImpactDone();
      });
    }

    if (playerFailDamage > 0) {
      const effectId = triggerBattleEffect('fail', {
        label: 'Fail',
        damage: playerFailDamage,
      });
      registerBattleEffectImpact(effectId, () => {
        applyPlayerDamage(playerFailDamage);
        onPhraseBattleEffectImpactDone();
      });
    }
  }, [
    activeDamageConfig,
    applyEnemyDamage,
    applyPlayerDamage,
    copy,
    isEnglishCopy,
    phrases.length,
    library,
    tutorial,
    practiceMode,
    publishTargetStates,
    registerBattleEffectImpact,
    clearParryVisualSlow,
    stopPhraseAudio,
    triggerBattleEffect,
    dismissOsuCircleForState,
    resetVoicingHintDisplay,
  ]);

  const throwDueHammers = useCallback((phraseTimeSec: number) => {
    const hammerLeadSec = chordOsmdHammerLeadSec(
      resolveEffectivePracticeBpm(),
      stage.beats_per_measure,
      resolveHammerLeadMeasures(),
    );
    const phraseTargets = targetsRef.current;
    while (nextHammerTargetIndexRef.current < phraseTargets.length) {
      const target = phraseTargets[nextHammerTargetIndexRef.current];
      const throwTime = resolveCalibratedTargetTimeSec(target.targetTimeSec) - hammerLeadSec;
      if (phraseTimeSec + 1e-9 < throwTime) {
        break;
      }
      const state = runtimeByTargetIdRef.current.get(target.id);
      if (!state || state.completed || state.failed) {
        nextHammerTargetIndexRef.current += 1;
        continue;
      }
      const impactTimeSec = resolveCalibratedTargetTimeSec(target.targetTimeSec) + CHORD_OSMD_HAMMER_IMPACT_OFFSET_SEC;
      const travelDurationSec = Math.max(0.12, impactTimeSec - phraseTimeSec);
      const effectId = triggerBattleEffect('osmdHammer', {
        travelDurationSec,
        damage: libraryMaxHpRef.current != null ? 1 : undefined,
      });
      state.hammerEffectId = effectId;
      const targetId = target.id;
      registerBattleEffectImpact(effectId, () => {
        handleHammerImpact(targetId);
      });
      nextHammerTargetIndexRef.current += 1;
    }
  }, [handleHammerImpact, registerBattleEffectImpact, resolveCalibratedTargetTimeSec, resolveEffectivePracticeBpm, resolveHammerLeadMeasures, stage.beats_per_measure, triggerBattleEffect]);

  const spawnDueApproachCircles = useCallback((phraseTimeSec: number) => {
    const approachLeadSec = chordOsmdApproachLeadSec(resolveEffectivePracticeBpm());
    const phraseTargets = targetsRef.current;
    while (nextApproachTargetIndexRef.current < phraseTargets.length) {
      const target = phraseTargets[nextApproachTargetIndexRef.current];
      const judged = resolveCalibratedTargetTimeSec(target.targetTimeSec);
      const spawnTime = judged - approachLeadSec;
      if (phraseTimeSec + 1e-9 < spawnTime) {
        break;
      }
      const state = runtimeByTargetIdRef.current.get(target.id);
      if (!state || state.completed || state.failed) {
        nextApproachTargetIndexRef.current += 1;
        continue;
      }
      const timing = resolveOsuApproachCirclePhraseTiming(judged, approachLeadSec);
      const effectId = triggerBattleEffect('osmdApproachCircle', {
        approachStartPhraseSec: timing.approachStartPhraseSec,
        judgedPhraseSec: timing.judgedPhraseSec,
        osuCircleLayoutIndex: nextApproachTargetIndexRef.current,
        osuCircleNoteLabels: writtenCircleLabelsRef.current.get(target.id) ?? resolveOsuCircleNoteLabels(
          target.midiCounts.map(item => item.midi),
          target.noteSpellings,
        ),
        osuCircleColorIndex: resolveOsuCircleColorIndex(
          target.measureNumber,
          stage.loop_measures,
        ),
      });
      state.osuCircleEffectId = effectId;
      nextApproachTargetIndexRef.current += 1;
    }
  }, [resolveCalibratedTargetTimeSec, resolveEffectivePracticeBpm, stage.loop_measures, triggerBattleEffect]);

  const failExpiredTargets = useCallback((phraseTimeSec: number) => {
    const phraseTargets = targetsRef.current;
    const arrivalGraceSec = judgmentInputMethod === 'voice' ? VOICE_JUDGMENT_ARRIVAL_GRACE_SEC : 0;
    while (nextMissTargetIndexRef.current < phraseTargets.length) {
      const target = phraseTargets[nextMissTargetIndexRef.current];
      const judged = resolveCalibratedTargetTimeSec(target.targetTimeSec);
      const lateW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC);
      if (!hasChordOsmdJudgmentWindowExpired(phraseTimeSec, judged, lateW, arrivalGraceSec)) {
        break;
      }
      failTargetIfNeeded(target.id);
      nextMissTargetIndexRef.current += 1;
    }
  }, [failTargetIfNeeded, judgmentInputMethod, resolveCalibratedTargetTimeSec, resolveEffectiveTimingWindowSec]);

  const applyMusicXmlLyricQuotes = useCallback((phraseTimeSec: number) => {
    const lyrics = phraseLyricsRef.current;
    while (
      nextLyricQuoteIndexRef.current < lyrics.length
      && phraseTimeSec + 1e-9 >= resolveCalibratedTargetTimeSec(lyrics[nextLyricQuoteIndexRef.current].targetTimeSec)
    ) {
      phaserGameRef.current?.setPlayerQuote(lyrics[nextLyricQuoteIndexRef.current].text);
      nextLyricQuoteIndexRef.current += 1;
    }
  }, [resolveCalibratedTargetTimeSec]);

  const updateActiveMeasureForPhraseTime = useCallback((phraseTimeSec: number) => {
    if (phraseTimeSec < 0) {
      return 1;
    }
    const nextMeasure = computeChordOsmdActiveMeasureNumber(
      phraseTimeSec,
      resolveEffectivePracticeBpm(),
      stage.beats_per_measure,
      phraseLoopDurationSecRef.current,
      stage.loop_measures,
      targetsRef.current,
    );
    activeMeasureNumberRef.current = nextMeasure;
    setActiveMeasureNumber(current => (current === nextMeasure ? current : nextMeasure));
    return nextMeasure;
  }, [resolveEffectivePracticeBpm, stage.beats_per_measure, stage.loop_measures]);

  const syncOsmdPlayhead = useCallback((phraseTimeSec: number, animating: boolean): void => {
    const playheadTimeSec = resolveOsmdPlayheadTimelineSec(
      phraseTimeSec - audioAnchorSecRef.current,
      timingAdjustmentMsRef.current,
    );
    const measureNumber = playheadTimeSec < 0
      ? 1
      : updateActiveMeasureForPhraseTime(playheadTimeSec);
    osmdScoreRef.current?.syncPlayhead({
      phraseTimelineSec: playheadTimeSec,
      activeMeasureNumber: measureNumber,
      animating,
    });
  }, [updateActiveMeasureForPhraseTime]);

  const applySeamlessPhraseMetrics = useCallback((
    phrase: EarTrainingPhrase,
    phraseTargets: ChordOsmdRhythmTarget[],
    xmlText: string | null,
    attacks: ReturnType<typeof collectChordOsmdMusicXmlAttacks>,
  ): void => {
    const safeLoopDurationSec = library
      ? musicalDurationSec(stage.bpm, stage.beats_per_measure, stage.loop_measures)
      : resolveOsmdPhraseSafeLoopDurationSec(
        Number(phrase.loop_duration_sec),
        stage.bpm,
        stage.beats_per_measure,
        stage.loop_measures,
      );
    const speed = practiceModeRef.current ? practiceSpeedPercentRef.current : 100;
    phraseLoopDurationSecRef.current = practiceModeRef.current
      ? scalePracticePhraseLoopEndSec(safeLoopDurationSec, speed)
      : safeLoopDurationSec;
    phraseMusicalEndSecRef.current = computeOsmdPhraseMusicalDurationSec(safeLoopDurationSec, speed);
    phraseLoopEndSecRef.current = computeOsmdPhraseJudgmentEndSec(
      safeLoopDurationSec,
      phraseTargets,
      timingAdjustmentMsRef.current,
      speed,
    );
    phraseLyricsRef.current = xmlText
      ? collectChordOsmdMusicXmlLyrics(xmlText, stage.bpm, stage.beats_per_measure, stage.is_swing === true)
      : [];
    audioAnchorSecRef.current = earTrainingOsmdUsesScoreTargets(stage) && attacks.length > 0
      ? resolveEffectiveTargetTimeSec((phrase.audio_anchor_ms ?? 0) / 1000) : 0;
  }, [
    resolveEffectiveTargetTimeSec,
    library,
    stage.beats_per_measure,
    stage.bpm,
    stage.is_swing,
    stage.loop_measures,
  ]);

  const maybePreScheduleSeamlessNext = useCallback((phraseTimeSec: number, runId: number): void => {
    if (!osmdSeamlessPlaybackRef.current || osmdSelfPacedRef.current) {
      return;
    }
    if (gameStateRef.current !== 'playingPhrase' || phraseEndingRef.current) {
      return;
    }
  const musicalEnd = phraseMusicalEndSecRef.current;
    if (!shouldBeginOsmdSeamlessPreSchedule(phraseTimeSec, musicalEnd)) {
      return;
    }
    const currentIndex = phraseIndexRef.current;
    const nextIndex = library
      ? nextLibraryIndex(libraryCount.current + 1, phrases.length, library.rounds)
      : getNextPhraseIndex(currentIndex, phrases.length);
    if (nextIndex === null) {
      return;
    }
    const preKey = `${runId}:${currentIndex}->${nextIndex}`;
    if (seamlessPreScheduleKeyRef.current === preKey) {
      return;
    }
    seamlessPreScheduleKeyRef.current = preKey;
    const player = phrasePlayerRef.current;
    if (!player) {
      seamlessPreScheduleKeyRef.current = null;
      return;
    }
    const anchor = player.getSessionMusicalAnchor() ?? player.getPhraseStartCtxTime();
    if (anchor == null) {
      seamlessPreScheduleKeyRef.current = null;
      return;
    }
    void (async () => {
      const nextPhrase = phrases[nextIndex];
      if (!nextPhrase || phraseRunIdRef.current !== runId) {
        return;
      }
      const xmlText = scores.get(nextIndex) ?? null;
      const midiUrl = nextPhrase.midi_url?.trim() ?? '';
      let nextMidi: Uint8Array | null = midiUrl ? (getCachedEarTrainingMidi(midiUrl) ?? null) : null;
      if (midiUrl && !nextMidi) {
        nextMidi = await fetchEarTrainingMidi(midiUrl);
        if (nextMidi) {
          storeEarTrainingMidi(midiUrl, nextMidi);
        }
      }
      if (phraseRunIdRef.current !== runId) {
        return;
      }
      if (!xmlText || !await waitForScoreRendered(nextIndex, xmlText)) {
        seamlessPreScheduleKeyRef.current = null;
        return;
      }
      const attacks = collectChordOsmdMusicXmlAttacks(xmlText);
      const transposeOffset = practiceTransposeEnabled && practiceModeRef.current
        ? practiceTransposeOffsetRef.current
        : 0;
      const built = buildChordOsmdRhythmTargetsWithMeta(
        nextPhrase,
        stage.bpm,
        stage.beats_per_measure,
        attacks,
        earTrainingOsmdUsesScoreTargets(stage),
        transposeOffset,
        null,
        stage.is_swing === true,
        xmlText,
        nextMidi,
        nextPhrase.audio_anchor_ms,
      );
      const nextTargets = library
        ? responseTargets(built.targets, stage.loop_measures, library.sectionMeasures)
        : built.targets;
      if (phraseRunIdRef.current !== runId || nextTargets.length === 0) {
        seamlessPreScheduleKeyRef.current = null;
        return;
      }
      let prepared;
      try {
        prepared = await player.prepare(toCdnProxyUrl(nextPhrase.audio_url.trim()));
      } catch {
        seamlessPreScheduleKeyRef.current = null;
        return;
      }
      if (phraseRunIdRef.current !== runId) {
        return;
      }
      const beatDurationSec = 60 / Math.max(1, resolveEffectivePracticeBpm());
      const priorMusical = [
        ...seamlessMusicalDurationsRef.current,
        phraseMusicalEndSecRef.current,
      ];
      const whenCtxTime = computeOsmdSeamlessPhraseStartCtxTime(
        anchor,
        priorMusical,
        beatDurationSec,
      );
      player.schedulePreparedPhraseChainAt({
        whenCtxTime,
        prepared,
        onPhraseStarted: () => {
          if (phraseRunIdRef.current !== runId) {
            return;
          }
          seamlessMusicalDurationsRef.current.push(phraseMusicalEndSecRef.current);
          seamlessChainHandoffRef.current = true;
          setPhraseIndex(nextIndex);
          phraseIndexRef.current = nextIndex;
          timingSourceRef.current = built.timingSource;
          if (library) {
            // The new score is already visible during the previous response’s late window.
            switchFeedbackRun(null);
            libraryPendingJudgmentRef.current = {
              targets: targetsRef.current,
              runtime: runtimeByTargetIdRef.current,
              judgmentEndSec: phraseLoopEndSecRef.current,
              nextIndex,
              nextTargets,
              nextPhrase,
              nextXml: xmlText,
              nextAttacks: attacks,
            };
            libraryJudgmentOffsetSecRef.current = phraseMusicalEndSecRef.current;
            setMusicXmlText(xmlText);
            setStatusText(copy.phraseLabel(nextIndex + 1));
            seamlessPreScheduleKeyRef.current = null;
            return;
          }
          retireTargetsForSeamlessHandoff();
          seamlessPendingGradeRef.current = {
            targets: targetsRef.current,
            runtime: cloneOsmdRuntimeByTargetId(runtimeByTargetIdRef.current),
          };
          resetPhraseRuntime(nextTargets);
          applySeamlessPhraseMetrics(nextPhrase, nextTargets, xmlText, attacks);
          const initialMeasure = Math.max(1, nextTargets[0]?.measureNumber ?? 1);
          activeMeasureNumberRef.current = initialMeasure;
          setActiveMeasureNumber(initialMeasure);
          nextHammerTargetIndexRef.current = 0;
          nextApproachTargetIndexRef.current = 0;
          nextMissTargetIndexRef.current = 0;
          nextAutoCompleteTargetIndexRef.current = 0;
          nextLyricQuoteIndexRef.current = 0;
          setStatusText(copy.phraseLabel(nextIndex + 1));
          seamlessPreScheduleKeyRef.current = null;
        },
        onEnded: () => {
          if (libraryPendingJudgmentRef.current) {
            return;
          }
          const phraseTime = phrasePlayerRef.current?.getPhraseTimelineSec() ?? null;
          if (shouldFinishOsmdPhraseOnAudioEnded(phraseTime, phraseLoopEndSecRef.current)) {
            finishCurrentPhraseRef.current(phraseRunIdRef.current);
          }
        },
        onPlaybackError: () => {
          seamlessPreScheduleKeyRef.current = null;
        },
      });
    })();
  }, [
    applySeamlessPhraseMetrics,
    copy,
    phrases,
    practiceTransposeEnabled,
    resetPhraseRuntime,
    switchFeedbackRun,
    resolveEffectivePracticeBpm,
    retireTargetsForSeamlessHandoff,
    scores,
    stage,
    waitForScoreRendered,
    library,
    stage.loop_measures,
  ]);

  const finalizeLibraryPendingGrade = useCallback(() => {
    const pending = libraryPendingJudgmentRef.current;
    if (!pending || !library) {
      return;
    }
    pending.targets.forEach((target) => {
      const state = pending.runtime.get(target.id);
      if (!state) {
        return;
      }
      if (!state.completed && !state.failed) {
        state.failed = true;
        dismissOsuCircleForState(state);
      }
    });
    const grade = finalizedGrade(pending.runtime.values());
    totalCompletedTargetsRef.current += grade.correct;
    totalJudgedTargetsRef.current += grade.judged;
    libraryCount.current += 1;
    libraryPendingJudgmentRef.current = null;
    libraryJudgmentOffsetSecRef.current = 0;
    const next = nextLibraryIndex(libraryCount.current, phrases.length, library.rounds);
    if (next === null) {
      stopPhraseAudio();
      library.onFinish({
        correct: totalCompletedTargetsRef.current,
        judged: totalJudgedTargetsRef.current,
      }, true);
      return;
    }
    resetPhraseRuntime(pending.nextTargets);
    applySeamlessPhraseMetrics(pending.nextPhrase, pending.nextTargets, pending.nextXml, pending.nextAttacks);
    const initialMeasure = Math.max(1, pending.nextTargets[0]?.measureNumber ?? 1);
    activeMeasureNumberRef.current = initialMeasure;
    setActiveMeasureNumber(initialMeasure);
    nextHammerTargetIndexRef.current = 0;
    nextApproachTargetIndexRef.current = 0;
    nextMissTargetIndexRef.current = 0;
    nextAutoCompleteTargetIndexRef.current = 0;
    nextLyricQuoteIndexRef.current = 0;
    phraseEndingRef.current = false;
    seamlessChainHandoffRef.current = false;
    gameStateRef.current = 'playingPhrase';
    setGameState('playingPhrase');
  }, [
    applySeamlessPhraseMetrics,
    dismissOsuCircleForState,
    library,
    phrases.length,
    resetPhraseRuntime,
    stopPhraseAudio,
  ]);

  useEffect(() => {
    finalizeLibraryPendingGradeRef.current = finalizeLibraryPendingGrade;
  }, [finalizeLibraryPendingGrade]);

  const handlePhraseTimelineTick = useCallback(() => {
    if (phraseEndingRef.current) {
      return;
    }
    const state = gameStateRef.current;
    if (state !== 'countIn' && state !== 'playingPhrase') {
      return;
    }

    if (osmdSelfPacedRef.current) {
      if (state === 'playingPhrase') {
        syncSelfPacedMeasureAndHints();
        if (areAllChordOsmdTargetsCompleted(targetsRef.current, isTargetCompleted)) {
          finishCurrentPhraseRef.current(phraseRunIdRef.current);
        }
      }
      return;
    }

    const audioTimeSec = phrasePlayerRef.current?.getPhraseTimelineSec();
    if (audioTimeSec == null || !Number.isFinite(audioTimeSec)) {
      return;
    }
    const phraseTimeSec = libraryJudgmentTimelineSec(audioTimeSec, libraryJudgmentOffsetSecRef.current);

    maybePreScheduleSeamlessNext(audioTimeSec, phraseRunIdRef.current);
    syncOsmdPlayhead(audioTimeSec, true);
    if (!document.hidden) feedbackRunRef.current?.tick(phraseTimeSec);
    throwDueHammers(phraseTimeSec);
    spawnDueApproachCircles(phraseTimeSec);
    autoCompleteDueTargetsInTimingCalibrationRef.current(phraseTimeSec);
    failExpiredTargets(phraseTimeSec);
    if (judgmentInputMethod === 'voice') {
      const earlyW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC);
      const lateW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC);
      const phraseTargets = targetsRef.current;
      const resolveRuntime = (index: number) => {
        const target = phraseTargets[index];
        const targetState = runtimeByTargetIdRef.current.get(target.id);
        if (!targetState) {
          return null;
        }
        return {
          completed: targetState.completed,
          failed: targetState.failed,
          remainingCounts: targetState.remainingCounts,
        };
      };
      const resolveTargetMidis = (index: number) => (
        phraseTargets[index]?.midiCounts.map((entry) => entry.midi) ?? []
      );
      const nextCandidates = collectChordOsmdExpectedPitchCandidates(
        phraseTargets.length,
        phraseTimeSec,
        (index) => resolveCalibratedTargetTimeSec(phraseTargets[index].targetTimeSec),
        resolveRuntime,
        earlyW,
        lateW,
        resolveTargetMidis,
      );
      sendVoiceExpectedPitchCandidates(nextCandidates);
    } else {
      sendVoiceExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    }
    applyMusicXmlLyricQuotes(phraseTimeSec);
    syncPracticeVoicingHints();

    if (state !== 'playingPhrase') {
      return;
    }
    const pending = libraryPendingJudgmentRef.current;
    if (pending) {
      if (shouldFinalizeLibraryPendingGrade(phraseTimeSec, pending.judgmentEndSec)) {
        finalizeLibraryPendingGradeRef.current();
      }
      return;
    }
    if (audioTimeSec >= phraseLoopEndSecRef.current) {
      finishCurrentPhraseRef.current(phraseRunIdRef.current);
    }
  }, [
    applyMusicXmlLyricQuotes,
    failExpiredTargets,
    isTargetCompleted,
    resolveCalibratedTargetTimeSec,
    resolveEffectiveTimingWindowSec,
    judgmentInputMethod,
    sendVoiceExpectedPitchCandidates,
    syncPracticeVoicingHints,
    syncSelfPacedMeasureAndHints,
    spawnDueApproachCircles,
    throwDueHammers,
    maybePreScheduleSeamlessNext,
    syncOsmdPlayhead,
  ]);

  useEffect(() => {
    if (gameState !== 'countIn' && gameState !== 'playingPhrase') {
      return undefined;
    }
    let rafId = 0;
    let frameSkip = 0;
    const tick = (): void => {
      frameSkip += 1;
      if (frameSkip >= 2) {
        frameSkip = 0;
        handlePhraseTimelineTick();
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [gameState, handlePhraseTimelineTick]);

  const replaySelfPacedPhraseClock = useCallback(() => {
    if (!osmdSelfPacedRef.current || gameStateRef.current !== 'playingPhrase') {
      return;
    }
    const phrase = phrases[phraseIndexRef.current];
    if (!phrase) {
      return;
    }
    const phraseClockUrl = resolveChordVoicingSelfPacedPhraseClockUrl(phrase.audio_url);
    const player = ensurePhrasePlayer();
    void (async () => {
      try {
        const prepared = await player.prepare(toCdnProxyUrl(phraseClockUrl));
        player.playPrepared({
          prepared,
          phraseGain: 0,
          onPhraseStarted: () => {
            ensureSelfPacedDrumLoop().start();
            syncSelfPacedMeasureAndHints();
          },
          onEnded: () => {
            replaySelfPacedPhraseClockRef.current();
          },
        });
      } catch {
        setStatusText(copy.audioFailed);
      }
    })();
  }, [copy.audioFailed, ensurePhrasePlayer, ensureSelfPacedDrumLoop, phrases, syncSelfPacedMeasureAndHints]);

  useEffect(() => {
    replaySelfPacedPhraseClockRef.current = replaySelfPacedPhraseClock;
  }, [replaySelfPacedPhraseClock]);

  const startPhrase = useCallback((nextPhraseIndex: number) => {
    const phrase = phrases[nextPhraseIndex];
    if (!phrase) {
      finishGameOver(copy.noPhrases);
      return;
    }

    clearScheduledTimers();
    phraseEndingRef.current = false;
    if (osmdSeamlessPlaybackRef.current && nextPhraseIndex === 0 && libraryCount.current === 0) {
      seamlessMusicalDurationsRef.current = [];
      seamlessPreScheduleKeyRef.current = null;
      seamlessPendingGradeRef.current = null;
      seamlessChainHandoffRef.current = false;
      libraryPendingJudgmentRef.current = null;
      libraryJudgmentOffsetSecRef.current = 0;
    }
    if (!seamlessChainHandoffRef.current) {
      stopPhraseAudio();
    }
    seamlessChainHandoffRef.current = false;

    phraseRunIdRef.current += 1;
    const runId = phraseRunIdRef.current;
    setPhraseIndex(nextPhraseIndex);
    phraseIndexRef.current = nextPhraseIndex;
    setPhraseRunId(runId);
    setPhraseIntroSeq(current => current + 1);
    setLastRank(null);
    const seamlessResume = osmdSeamlessPlaybackRef.current && nextPhraseIndex > 0;
    setStatusText(
      library
        ? t('controls.loading')
        : osmdSelfPaced || seamlessResume
          ? copy.phraseLabel(nextPhraseIndex + 1)
          : copy.countIn,
    );
    gameStateRef.current = seamlessResume ? 'playingPhrase' : 'countIn';
    setGameState(seamlessResume ? 'playingPhrase' : 'countIn');
    activeMeasureNumberRef.current = 1;
    setActiveMeasureNumber(1);

    resetPhraseRuntime([]);
    setScoreTimelineArmed(false);

    const beats = library && !resumeMessage && libraryCount.current > 0 ? 0 : osmdSeamlessCountInBeatsForPhrase(
      osmdSeamlessPlaybackRef.current,
      nextPhraseIndex,
      Math.max(0, Math.min(32, stage.count_in_beats)),
    );
    const player = ensurePhrasePlayer();
    player.setVolume(accompanimentVolume);
    player.setPitchShiftSemitones(
      practiceTransposeEnabled && practiceModeRef.current
        ? practiceTransposeOffsetRef.current
        : 0,
    );
    player.setPlaybackSpeedPercent(
      practiceModeRef.current ? practiceSpeedPercentRef.current : 100,
    );

    void (async () => {
      const [xmlText] = await Promise.all([
        loadMusicXml(phrase, runId),
        loadMidiData(phrase, runId),
      ]);
      if (phraseRunIdRef.current !== runId) {
        return;
      }

      if (!xmlText || !await waitForScore(nextPhraseIndex, xmlText)) {
        if (phraseRunIdRef.current === runId) {
          finishGameOver(t('earTraining.prepareScoreFailed'));
        }
        return;
      }
      if (phraseRunIdRef.current !== runId) return;
      const attacks = collectChordOsmdMusicXmlAttacks(xmlText);
      const transposeOffset = practiceTransposeEnabled && practiceModeRef.current
        ? practiceTransposeOffsetRef.current
        : 0;
      const built = buildChordOsmdRhythmTargetsWithMeta(
        phrase,
        stage.bpm,
        stage.beats_per_measure,
        attacks,
        earTrainingOsmdUsesScoreTargets(stage),
        transposeOffset,
        null,
        stage.is_swing === true,
        xmlText ?? undefined,
        baseMidiDataRef.current,
        phrase.audio_anchor_ms,
      );
      timingSourceRef.current = built.timingSource;
      const phraseTargets = library ? responseTargets(built.targets, stage.loop_measures, library.sectionMeasures) : built.targets;
      if (phraseTargets.length === 0) {
        finishGameOver(t('earTraining.noChordTimings'));
        return;
      }

      resetPhraseRuntime(phraseTargets);
      const initialMeasureNumber = osmdSelfPaced ? Math.max(1, phraseTargets[0]?.measureNumber ?? 1) : 1;
      const onPlaybackError = (): void => {
        if (phraseRunIdRef.current === runId) finishGameOver(copy.audioFailed);
      };

      if (osmdSelfPacedRef.current) {
        const phraseClockUrl = resolveChordVoicingSelfPacedPhraseClockUrl(phrase.audio_url);
        let preparedSelfPaced;
        try {
          preparedSelfPaced = await player.prepare(toCdnProxyUrl(phraseClockUrl));
        } catch {
          if (phraseRunIdRef.current === runId) {
            finishGameOver(copy.audioFailed);
          }
          return;
        }
        if (phraseRunIdRef.current !== runId) {
          return;
        }
        const phraseCtx = player.getAudioContext();
        if (phraseCtx) {
          try {
            const drum = ensureSelfPacedDrumLoop();
            await drum.prepare(CHORD_VOICING_SELF_PACED_DRUM_LOOP_URL, phraseCtx);
            drum.setVolume(accompanimentVolume);
          } catch {
            // ドラム取得失敗時はフレーズ時計のみ
          }
        }
        if (phraseRunIdRef.current !== runId) return;
        setScoreTimelineArmed(true);
        activeMeasureNumberRef.current = initialMeasureNumber;
        setActiveMeasureNumber(initialMeasureNumber);
        player.playPrepared({
          prepared: preparedSelfPaced,
          onPlaybackError,
          phraseGain: 0,
          onPhraseStarted: () => {
            if (phraseRunIdRef.current !== runId) {
              return;
            }
            gameStateRef.current = 'playingPhrase';
            setGameState('playingPhrase');
            ensureSelfPacedDrumLoop().start();
            syncSelfPacedMeasureAndHints();
          },
          onEnded: () => {
            replaySelfPacedPhraseClockRef.current();
          },
        });
        return;
      }

      let prepared;
      try {
        prepared = await player.prepare(toCdnProxyUrl(phrase.audio_url.trim()));
      } catch {
        if (phraseRunIdRef.current === runId) {
          finishGameOver(copy.audioFailed);
        }
        return;
      }
      if (phraseRunIdRef.current !== runId) {
        return;
      }

      setScoreTimelineArmed(true);
      activeMeasureNumberRef.current = initialMeasureNumber;
      setActiveMeasureNumber(initialMeasureNumber);
      if (library) setStatusText(beats <= 0 ? copy.phraseLabel(nextPhraseIndex + 1) : copy.countIn);

      applySeamlessPhraseMetrics(phrase, phraseTargets, xmlText, attacks);
      if (tutorial) {
        tutorialDialogueHandleRef.current?.cancel();
        tutorialDialogueHandleRef.current = scheduleOsmdTimedLinesForLoop({
          bpm: resolveEffectivePracticeBpm(),
          beatsPerMeasure: stage.beats_per_measure,
          countInBeats: stage.count_in_beats,
          loopMeasures: stage.loop_measures,
          phraseLoopDurationSec: phraseLoopDurationSecRef.current,
          timedLines: tutorial.scene.timedLines ?? [],
          isEnglishCopy,
          onLine: (text) => {
            phaserGameRef.current?.setPlayerQuote(text);
          },
          loopIndex: tutorialOsmdLoopRef.current,
          skipCountInForLoop: loopIdx => loopIdx > 0,
        });
      }
      const drumUrl = tutorialOsmdDrumLoopPrepareUrl;
      const shouldPlayTutorialDrumLoop = Boolean(
        drumUrl && shouldStartTutorialOsmdDrumLoop(phrase.audio_url, drumUrl),
      );
      if (shouldPlayTutorialDrumLoop && drumUrl) {
        try {
          const ctx = player.getAudioContext();
          if (ctx && phraseRunIdRef.current === runId) {
            const loop = tutorialDrumLoopRef.current ?? new EarTrainingChordVoicingDrumLoop();
            tutorialDrumLoopRef.current = loop;
            await loop.prepare(drumUrl, ctx);
            loop.setVolume(accompanimentVolume * 0.35);
          }
        } catch {
          // tutorial BGM は補助のみ
        }
        if (phraseRunIdRef.current !== runId) {
          return;
        }
      }
      const onPhraseStarted = (): void => {
        if (phraseRunIdRef.current !== runId) {
          return;
        }
        gameStateRef.current = 'playingPhrase';
        setGameState('playingPhrase');
        setStatusText(copy.phraseLabel(nextPhraseIndex + 1));
        if (osmdSeamlessPlaybackRef.current) {
          const anchor = player.getPhraseStartCtxTime();
          if (anchor != null && (nextPhraseIndex === 0 || player.getSessionMusicalAnchor() == null)) {
            player.setSessionMusicalAnchor(anchor);
            if (nextPhraseIndex > 0) {
              seamlessMusicalDurationsRef.current = [];
            }
          }
        }
        if (shouldPlayTutorialDrumLoop) {
          tutorialDrumLoopRef.current?.start();
        }
      };
      const onEnded = (): void => {
        const phraseTimeSec = phrasePlayerRef.current?.getPhraseTimelineSec() ?? null;
        if (shouldFinishOsmdPhraseOnAudioEnded(phraseTimeSec, phraseLoopEndSecRef.current)) {
          finishCurrentPhrase(runId);
        }
      };

      if (beats <= 0) {
        player.playPrepared({
          immediate: shouldSkipPhraseLeadInOnRestart(nextPhraseIndex, libraryCount.current),
          prepared,
          onPlaybackError,
          onPhraseStarted,
          onEnded,
        });
        return;
      }
      player.schedulePreparedPhraseWithCountIn({
        prepared,
        onPlaybackError,
        countInBeats: beats,
        bpm: resolveEffectivePracticeBpm(),
        beatGain: accompanimentVolume,
        inputWindowLeadSec: resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC),
        onPhraseStarted,
        onEnded,
      });
    })();
  }, [
    applySeamlessPhraseMetrics,
    clearScheduledTimers,
    copy,
    ensurePhrasePlayer,
    ensureSelfPacedDrumLoop,
    finishCurrentPhrase,
    finishGameOver,
    isEnglishCopy,
    library,
    resumeMessage,
    loadMidiData,
    loadMusicXml,
    waitForScore,
    resolveEffectiveTargetTimeSec,
    osmdSelfPaced,
    phrases,
    practiceTransposeEnabled,
    resetPhraseRuntime,
    accompanimentVolume,
    resolveEffectivePracticeBpm,
    resolveEffectiveTimingWindowSec,
    stage.beats_per_measure,
    stage.bpm,
    stage.count_in_beats,
    stage.is_swing,
    stage.loop_measures,
    practiceSpeedPercent,
    stopPhraseAudio,
    syncSelfPacedMeasureAndHints,
    tutorial,
    tutorialOsmdDrumLoopPrepareUrl,
    t,
  ]);

  useEffect(() => {
    finishCurrentPhraseRef.current = finishCurrentPhrase;
  }, [finishCurrentPhrase]);

  useEffect(() => {
    startPhraseRef.current = startPhrase;
  }, [startPhrase]);

  const ensureBattlePianoAudioLazy = useCallback((): void => {
    if (battlePianoAudioPromiseRef.current) {
      return;
    }
    battlePianoAudioPromiseRef.current = import('@/utils/ensureBattlePianoAudio')
      .then(({ ensureBattlePianoAudio }) =>
        ensureBattlePianoAudio({
          midiVolume: settings.midiVolume,
          soundEffectVolume: settings.soundEffectVolume,
          rootSoundVolume: settings.rootSoundVolume,
        }),
      )
      .catch(() => undefined);
  }, [
    settings.midiVolume,
    settings.rootSoundVolume,
    settings.soundEffectVolume,
  ]);

  const handleMidiNoteOn = useCallback((note: number, domTimeStampMs?: number) => {
    // 音声入力は発音しない。演奏中にピアノ用 AudioContext を作ると Safari で伴奏が途切れる。
    if (judgmentInputMethod !== 'voice') {
      ensureBattlePianoAudioLazy();
    }
    handleNoteInputRef.current(note, domTimeStampMs);
  }, [ensureBattlePianoAudioLazy, judgmentInputMethod]);

  const ensureBattleAudioReady = useCallback(async (): Promise<void> => {
    ensureBattlePianoAudioLazy();
    if (battlePianoAudioPromiseRef.current) {
      await battlePianoAudioPromiseRef.current;
    }
  }, [ensureBattlePianoAudioLazy]);

  useEffect(() => {
    if (judgmentInputMethod === 'voice') {
      setBattleAudioReady(true);
      return;
    }
    if (!showLobbyControls) {
      return;
    }
    let cancelled = false;
    setBattleAudioReady(false);
    void ensureBattleAudioReady()
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) {
          setBattleAudioReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ensureBattleAudioReady, judgmentInputMethod, showLobbyControls]);

  const startBattle = useCallback(() => {
    if (showLobbyControls && !lobbyReady) {
      if (windowFailed) retryWindow();
      return;
    }
    if (!playSession && judgmentInputMethod === 'voice' && !getVoiceInputRuntimeStatus().noteHeard) {
      return;
    }
    if (!practiceMode) {
      onPerformanceStart?.();
    }
    if (phrases.length === 0) {
      finishGameOver(copy.noPhrases);
      return;
    }
    pendingImpactHandlersRef.current.clear();
    markAudioUserInteraction();
    unlockEarTrainingPhraseAudioContext();
    if (judgmentInputMethod !== 'voice') {
      ensureBattlePianoAudioLazy();
      void ensureBattleAudioReady()
        .then(() => {
          if (typeof performance !== 'undefined' && performance.mark) {
            performance.mark('ear-training:start-ready');
          }
        })
        .catch(() => setIsMidiConnected(false));
    }
    progressSaveStartedRef.current = false;
    setProgressSaved(false);
    lastInputAtByNoteRef.current.clear();
    if (library) {
      if (!libraryStarted.current) library.onStart();
      libraryStarted.current = true;
      setResumeMessage('');
    } else {
      totalCompletedTargetsRef.current = 0;
      totalJudgedTargetsRef.current = 0;
    }
    lastRankRef.current = null;
    const libraryHp = libraryMaxHpRef.current;
    const enemyStartHp = libraryHp != null
      ? libraryHp
      : usesOsmdAutoCombat
        ? (osmdAutoEnemyMaxHpRef.current ?? 0)
        : stage.enemy_hp;
    const playerStartHp = libraryHp ?? stage.player_hp;
    if (usesOsmdAutoCombat && enemyStartHp <= 0) {
      finishGameOver(t('earTraining.noEvalTargets'));
      return;
    }
    setEnemyHp(enemyStartHp);
    setPlayerHp(playerStartHp);
    enemyHpRef.current = enemyStartHp;
    playerHpRef.current = playerStartHp;
    if (libraryHp != null) {
      syncLibraryHp();
    }
    startPhrase(library ? phraseIndexRef.current : 0);
  }, [
    library,
    copy.noPhrases,
    showLobbyControls,
    lobbyReady,
    judgmentInputMethod,
    windowFailed,
    retryWindow,
    ensureBattleAudioReady,
    ensureBattlePianoAudioLazy,
    finishGameOver,
    isEnglishCopy,
    phrases.length,
    stage.enemy_hp,
    stage.player_hp,
    startPhrase,
    syncLibraryHp,
    usesOsmdAutoCombat,
    practiceMode,
    onPerformanceStart,
    playSession,
  ]);

  const applyPracticePlaybackAndRestart = useCallback((params: {
    speedPercent: number;
    transposeOffset: number;
  }) => {
    const clampedSpeed = clampPracticeSpeedPercent(params.speedPercent);
    practiceSpeedPercentRef.current = clampedSpeed;
    setPracticeSpeedPercent(clampedSpeed);
    const clampedOffset = practiceTransposeEnabled
      ? clampPracticeTransposeOffset(params.transposeOffset)
      : 0;
    practiceTransposeOffsetRef.current = clampedOffset;
    setPracticeTransposeOffset(clampedOffset);
    const player = ensurePhrasePlayer();
    player.setPitchShiftSemitones(clampedOffset);
    player.setPlaybackSpeedPercent(clampedSpeed);
    stopPhraseAudio();
    clearScheduledTimers();
    if (baseMusicXmlText) {
      setMusicXmlText(applyPracticeTransposeToMusicXml(baseMusicXmlText, clampedOffset));
    }
    setIsSettingsOpen(false);
    startBattle();
  }, [baseMusicXmlText, clearScheduledTimers, ensurePhrasePlayer, practiceTransposeEnabled, startBattle, stopPhraseAudio]);

  const originalKeyFifths = useMemo(
    () => (baseMusicXmlText ? readKeyFifthsFromMusicXml(baseMusicXmlText) : 0),
    [baseMusicXmlText],
  );
  const stageMidiMidis = useMemo(() => {
    const midis = computeEarTrainingStageMidiMidis(stage);
    if (!baseMusicXmlText) {
      return midis;
    }
    return [...midis, ...collectMidisFromMusicXmlText(baseMusicXmlText)];
  }, [baseMusicXmlText, stage]);
  const resolvedKeyboardRange = useResolvedWebKeyboardRange(stageMidiMidis);
  const playSessionKeyboardStart = playSession
    ? (targets[0]?.midiCounts[0]?.midi ?? CONCERT_KEYBOARD_MIN_MIDI)
    : CONCERT_KEYBOARD_MIN_MIDI;
  const keyboardRange = playSession
    ? concertKeyboardRangeForFirstMidi(playSessionKeyboardStart)
    : resolvedKeyboardRange;
  const originalKeyName = useMemo(
    () => (baseMusicXmlText ? fifthsToPreferredKeyName(originalKeyFifths) : '—'),
    [baseMusicXmlText, originalKeyFifths],
  );

  const practiceTransposeConfig = useMemo(
    () => (
      practiceTransposeEnabled
        ? {
            enabled: true,
            practiceMode,
            originalKeyFifths,
            originalKeyName,
            appliedOffset: practiceTransposeOffset,
          }
        : undefined
    ),
    [
      originalKeyFifths,
      originalKeyName,
      practiceMode,
      practiceTransposeEnabled,
      practiceTransposeOffset,
    ],
  );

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
    feedbackRunRef.current?.stop();
    setTimingAdjustmentMs(clamped);
    saveEarTrainingOsmdTimingAdjustmentMs(clamped);
    syncActiveOsuApproachCircleTimings();
    const phraseTimeSec = phrasePlayerRef.current?.getPhraseTimelineSec();
    if (phraseTimeSec == null || !Number.isFinite(phraseTimeSec)) {
      return;
    }
    const state = gameStateRef.current;
    if (state === 'countIn' || state === 'playingPhrase') {
      syncOsmdPlayhead(phraseTimeSec, true);
    }
  }, [syncActiveOsuApproachCircleTimings, syncOsmdPlayhead]);

  const restartTimingCalibrationLoop = useCallback(() => {
    setLoopConfirmVisible(false);
    tutorialOsmdLoopRef.current = 0;
    startBattle();
  }, [startBattle]);

  const handleLoopConfirmOk = useCallback(() => {
    if (!tutorial) {
      setLoopConfirmVisible(false);
      return;
    }
    setLoopConfirmVisible(false);
    tutorial.onSceneComplete(undefined);
  }, [tutorial]);

  const handleLoopConfirmRetry = useCallback(() => {
    restartTimingCalibrationLoop();
  }, [restartTimingCalibrationLoop]);

  const handleLaunchTimingAdjustment = useCallback(() => {
    const tutorialReturn = tutorial?.timingReturnContext;
    const hash = buildEarTrainingTimingAdjustmentHash({
      entry: 'settings',
      returnContext: tutorialReturn
        ? {
            tutorialScriptId: tutorialReturn.scriptId,
            tutorialSceneIndex: tutorialReturn.sceneIndex,
            lessonId: tutorialReturn.lessonId,
            lessonSongId: tutorialReturn.lessonSongId,
            clearConditions: tutorialReturn.clearConditions,
          }
        : {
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
  }, [lessonContext, navigateAppHash, practiceMode, stage.id, tutorial?.timingReturnContext]);

  const osmdTimingAdjustmentConfig = useMemo(
    () => ({
      appliedOffsetMs: timingAdjustmentMs,
      onChange: handleTimingAdjustmentChange,
    }),
    [handleTimingAdjustmentChange, timingAdjustmentMs],
  );

  const completeTarget = useCallback((
    target: ChordOsmdRhythmTarget,
    state: RuntimeTargetState,
    hitPhraseTimeSec: number,
  ) => {
    state.completed = true;
    const run = feedbackRunRef.current;
    if (run && runtimeByTargetIdRef.current.get(target.id) === state) {
      osmdScoreRef.current?.hit(run, target.id);
    }
    syncPracticeVoicingHints();
    if (state.hammerEffectId !== undefined) {
      pendingImpactHandlersRef.current.delete(state.hammerEffectId);
    }
    const statusNow = performance.now();
    if (statusNow - lastStatusUpdateAtRef.current >= STATUS_TEXT_THROTTLE_MS) {
      lastStatusUpdateAtRef.current = statusNow;
      setStatusText(copy.chordCompleted(target.label));
    }
    const damage = libraryMaxHpRef.current != null
      ? 1
      : practiceMode || tutorialNoCombat
        ? 0
        : usesOsmdAutoCombat
          ? rollOsmdHitDamage()
          : activeDamageConfig.perCorrectNote;
    if (state.osuCircleEffectId !== undefined) {
      triggerBattleEffect('osmdApproachCircleBurst', {
        relatedEffectId: state.osuCircleEffectId,
      });
      state.osuCircleEffectId = undefined;
    }
    for (const midiCount of target.midiCounts) {
      phaserGameRef.current?.highlightKey(midiCount.midi, true);
      scheduleTimer(() => {
        phaserGameRef.current?.highlightKey(midiCount.midi, false);
      }, 180);
    }
    const nextTarget = findFirstIncompleteChordOsmdTarget(
      targetsRef.current,
      isTargetIncomplete,
    );
    const leadMeasures = resolveHammerLeadMeasures();
    const spanState = resolveChordOsmdParrySpanState(
      targetsRef.current,
      target,
      parryChainAnchorRef.current,
      leadMeasures,
      resolveEffectivePracticeBpm(),
      stage.beats_per_measure,
      stage.is_swing === true,
    );
    parryChainAnchorRef.current = spanState.anchor;
    const { isFinish } = spanState;
    let justParryEffectDurationMs: number | undefined;
    if (isFinish) {
      const bpm = resolveEffectivePracticeBpm();
      justParryEffectDurationMs = Math.max(1, Math.round(60_000 / Math.max(1, bpm)));
    }
    const effectId = triggerBattleEffect('osmdHammerReflect', {
      label: target.label,
      damage,
      relatedEffectId: state.hammerEffectId,
      parryFinishOnly: isFinish,
      clearParryVisualSlow: false,
      justParryEffectDurationMs,
      hitPhraseTimeSec,
      effectiveBpm: resolveEffectivePracticeBpm(),
      isSwing: stage.is_swing === true,
      nextTargetPhraseTimeSec: nextTarget
        ? resolveCalibratedTargetTimeSec(nextTarget.targetTimeSec)
        : undefined,
    });
    if (isFinish) {
      parryChainAnchorRef.current = null;
    }
    registerBattleEffectImpact(effectId, () => {
      applyEnemyDamage(damage, lastRankRef.current);
    });
    syncLibraryHp();
  }, [
    activeDamageConfig.perCorrectNote,
    applyEnemyDamage,
    copy,
    practiceMode,
    syncLibraryHp,
    tutorialNoCombat,
    usesOsmdAutoCombat,
    isTargetIncomplete,
    registerBattleEffectImpact,
    resolveCalibratedTargetTimeSec,
    resolveEffectivePracticeBpm,
    resolveEffectiveTimingWindowSec,
    resolveHammerLeadMeasures,
    scheduleTimer,
    stage.beats_per_measure,
    stage.is_swing,
    syncPracticeVoicingHints,
    triggerBattleEffect,
  ]);

  useEffect(() => {
    completeTargetRef.current = completeTarget;
  }, [completeTarget]);

  const autoCompleteDueTargetsInTimingCalibration = useCallback((phraseTimeSec: number) => {
    if (!timingCalibrationMode) {
      return;
    }
    const phraseTargets = targetsRef.current;
    while (nextAutoCompleteTargetIndexRef.current < phraseTargets.length) {
      const target = phraseTargets[nextAutoCompleteTargetIndexRef.current];
      const judged = resolveCalibratedTargetTimeSec(target.targetTimeSec);
      if (phraseTimeSec + 1e-9 < judged) {
        break;
      }
      const state = runtimeByTargetIdRef.current.get(target.id);
      if (state && !state.completed && !state.failed) {
        completeTarget(target, state, judged);
      }
      nextAutoCompleteTargetIndexRef.current += 1;
    }
  }, [completeTarget, resolveCalibratedTargetTimeSec, timingCalibrationMode]);

  useEffect(() => {
    autoCompleteDueTargetsInTimingCalibrationRef.current = autoCompleteDueTargetsInTimingCalibration;
  }, [autoCompleteDueTargetsInTimingCalibration]);

  const handleNoteInput = useCallback((note: number, domTimeStampMs?: number) => {
    const now = performance.now();
    const midiNote = Math.round(note);
    const inputPitchClass = ((midiNote % 12) + 12) % 12;
    if (monophonicVoice) {
      const phraseTargets = targetsRef.current;
      const rawPhraseTime = resolveEarTrainingInputPhraseTimeSec(phrasePlayerRef.current, domTimeStampMs);
      const phraseTime = rawPhraseTime == null || !Number.isFinite(rawPhraseTime)
        ? rawPhraseTime
        : libraryJudgmentTimelineSec(rawPhraseTime, libraryJudgmentOffsetSecRef.current);
      if (phraseTime != null && Number.isFinite(phraseTime)) {
        const earlyW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC);
        const lateW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC);
        const resolveRuntime = (index: number) => {
          const target = phraseTargets[index];
          const targetState = runtimeByTargetIdRef.current.get(target.id);
          if (!targetState) {
            return null;
          }
          return {
            completed: targetState.completed,
            failed: targetState.failed,
            remainingCounts: targetState.remainingCounts,
          };
        };
        const resolveTargetMidis = (index: number) => (
          phraseTargets[index]?.midiCounts.map((entry) => entry.midi) ?? []
        );
        if (isChordOsmdWaitingForSamePitchRepeat(
          phraseTargets.length,
          phraseTime,
          (index) => resolveCalibratedTargetTimeSec(phraseTargets[index].targetTimeSec),
          resolveRuntime,
          resolveTargetMidis,
          earlyW,
          lateW,
        )) {
          const minIntervalMs = osmdSelfPacedRef.current
            ? minIntervalMsForEighthNote(
              effectivePracticeBpm(stage.bpm, practiceSpeedPercentRef.current),
            )
            : resolveChordOsmdSamePitchRepeatMinIntervalMs(
              phraseTargets.length,
              phraseTime,
              (index) => resolveCalibratedTargetTimeSec(phraseTargets[index].targetTimeSec),
              resolveRuntime,
              resolveTargetMidis,
              earlyW,
              lateW,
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
                mode: 'chord_osmd',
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
    const allowPitchClass = ignoreOctaveRef.current;

    if (osmdSelfPacedRef.current) {
      if (gameStateRef.current !== 'playingPhrase') {
        return;
      }
      const firstTarget = findFirstIncompleteChordOsmdTarget(
        targetsRef.current,
        isTargetIncomplete,
      );
      if (!firstTarget) {
        return;
      }
      const state = runtimeByTargetIdRef.current.get(firstTarget.id);
      if (!state || state.completed || state.failed) {
        return;
      }
      const nextRemaining = consumeChordOsmdMidi(
        state.remainingCounts,
        midiNote,
        allowPitchClass,
      );
      if (!nextRemaining) {
        return;
      }
      state.remainingCounts = nextRemaining;
      if (allowPitchClass) {
        lastVoiceAcceptedPitchClassRef.current = inputPitchClass;
        lastVoiceAcceptedAtMsRef.current = domTimeStampMs ?? now;
      }
      syncSelfPacedMeasureAndHints();
      if (chordOsmdTargetIsComplete(nextRemaining)) {
        completeTarget(firstTarget, state, Number.NaN);
        if (areAllChordOsmdTargetsCompleted(targetsRef.current, isTargetCompleted)) {
          finishCurrentPhraseRef.current(phraseRunIdRef.current);
        }
      }
      return;
    }

    const rawPhraseT = resolveEarTrainingInputPhraseTimeSec(phrasePlayerRef.current, domTimeStampMs);
    const phraseT = rawPhraseT == null || !Number.isFinite(rawPhraseT)
      ? rawPhraseT
      : libraryJudgmentTimelineSec(rawPhraseT, libraryJudgmentOffsetSecRef.current);
    if (phraseT == null || !Number.isFinite(phraseT)) {
      return;
    }
    const earlyW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_EARLY_SEC);
    const lateW = resolveEffectiveTimingWindowSec(CHORD_OSMD_JUDGMENT_WINDOW_LATE_SEC);
    const phraseTargets = targetsRef.current;
    const canMatchTarget = (index: number) => {
      const target = phraseTargets[index];
      const state = runtimeByTargetIdRef.current.get(target.id);
      if (!state || state.completed || state.failed) {
        return false;
      }
      return chordOsmdTargetCanConsumeInput(state.remainingCounts, midiNote, allowPitchClass);
    };
    const resolveJudgedTargetTimeSec = (index: number) => (
      resolveCalibratedTargetTimeSec(phraseTargets[index].targetTimeSec)
    );
    const matchedIndex = allowPitchClass
      ? pickEarliestChordOsmdTargetIndex(
        phraseTargets.length,
        phraseT,
        resolveJudgedTargetTimeSec,
        canMatchTarget,
        earlyW,
        lateW,
      )
      : pickNearestChordOsmdTargetIndex(
        phraseTargets.length,
        phraseT,
        resolveJudgedTargetTimeSec,
        canMatchTarget,
        earlyW,
        lateW,
      );
    if (matchedIndex === null) {
      const nearest = findNearestPendingChordOsmdTarget(
        phraseTargets.length,
        phraseT,
        (index) => resolveCalibratedTargetTimeSec(phraseTargets[index].targetTimeSec),
        (index) => {
          const target = phraseTargets[index];
          const state = runtimeByTargetIdRef.current.get(target.id);
          if (!state || state.completed || state.failed) {
            return false;
          }
          return chordOsmdTargetCanConsumeInput(state.remainingCounts, midiNote, allowPitchClass);
        },
      );
      logEarTrainingUnmatchedInputTimingTelemetry({
        mode: 'chord_osmd',
        slug: stage.slug,
        timingSource: timingSourceRef.current,
        inputSec: phraseT,
        midi: midiNote,
        nearestTargetSec: nearest?.judgedTargetSec ?? null,
        nearestDeltaMs: nearest != null ? Math.round(nearest.deltaSec * 1000 * 10) / 10 : null,
      });
      return;
    }
    const target = phraseTargets[matchedIndex];
    const state = runtimeByTargetIdRef.current.get(target.id);
    if (!state) {
      return;
    }
    logEarTrainingInputTimingTelemetry({
      mode: 'chord_osmd',
      slug: stage.slug,
      timingSource: timingSourceRef.current,
      nominalTargetSec: resolveCalibratedTargetTimeSec(target.targetTimeSec),
      inputSec: phraseT,
      midi: midiNote,
      targetIndex: matchedIndex,
    });
    const nextRemaining = consumeChordOsmdMidi(
      state.remainingCounts,
      midiNote,
      allowPitchClass,
    );
    if (!nextRemaining) {
      return;
    }
    state.remainingCounts = nextRemaining;
    if (allowPitchClass) {
      lastVoiceAcceptedPitchClassRef.current = inputPitchClass;
      lastVoiceAcceptedAtMsRef.current = domTimeStampMs ?? now;
    }
    if (practiceModeRef.current) {
      syncPracticeVoicingHints();
    }
    if (chordOsmdTargetIsComplete(nextRemaining)) {
      completeTarget(target, state, phraseT);
    }
  }, [completeTarget, isTargetCompleted, isTargetIncomplete, monophonicVoice, resolveCalibratedTargetTimeSec, resolveEffectiveTimingWindowSec, stage.bpm, stage.slug, syncPracticeVoicingHints, syncSelfPacedMeasureAndHints]);

  useEffect(() => {
    handleNoteInputRef.current = handleNoteInput;
  }, [handleNoteInput]);

  const {
    isConnected: isStandaloneInputConnected,
    connectionStatus: standaloneInputStatus,
    setExpectedPitchCandidates: setStandaloneExpectedPitchCandidates,
  } = useStandaloneNoteInput({
    onNoteOn: (note, domTimeStampMs) => {
      handleMidiNoteOn(note, domTimeStampMs);
    },
    onKeyHighlight: (note, active) => {
      pianoOverlayRef.current?.highlightKey(
        playSession ? foldMidiToConcertKeyboard(note, playSessionKeyboardStart) : note,
        active,
      );
    },
    inputMethod: playSession?.inputMethod,
    midiDeviceIdOverride: playSession ? playSession.midiDeviceId : undefined,
    voiceSensitivityOverride: playSession ? voiceSensitivity : undefined,
    instrumentFamily: judgmentInputMethod === 'voice' ? voiceInstrumentFamily : 'piano',
    voiceRecognitionModeOverride: playSession?.voiceRecognitionMode,
    voiceLowRegisterOverride: playSession
      ? (playSession.voiceLowRegister ?? isLowRegisterNotationInstrument(playSession.notationInstrumentId))
      : undefined,
    audioDeviceIdOverride: playSession ? (playSession.voiceAudioDeviceId ?? 'default') : undefined,
    voiceInputChannelOverride: playSession ? (playSession.voiceInputChannel ?? 1) : undefined,
    voiceEchoCancellationOverride: playSession?.voiceEchoCancellation,
    shouldRetainVoiceStream: playSession?.shouldRetainVoiceStream,
  });
  setStandaloneExpectedPitchCandidatesRef.current = setStandaloneExpectedPitchCandidates;
  useEffect(() => {
    if (judgmentInputMethod !== 'voice') {
      sendVoiceExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    }
  }, [judgmentInputMethod, sendVoiceExpectedPitchCandidates]);
  useEffect(() => (
    () => {
      sendVoiceExpectedPitchCandidates(EMPTY_EXPECTED_PITCH_CANDIDATES);
    }
  ), [sendVoiceExpectedPitchCandidates]);
  const playSessionInputReady = !playSession
    || playSession.inputMethod === 'touch'
    || standaloneInputStatus === 'ready';
  const playSessionCopy = playSession ? doSolCopy(audienceLocale) : null;

  useEffect(() => {
    setIsMidiConnected(isStandaloneInputConnected);
  }, [isStandaloneInputConnected]);

  const handleMidiDeviceChange = useCallback((deviceId: string | null) => {
    updateSettings({ selectedMidiDevice: deviceId });
  }, [updateSettings]);

  const handlePianoKeyDown = useCallback((midiNote: number) => {
    markAudioUserInteraction();
    ensureBattlePianoAudioLazy();
    void playNote(midiNote, 100);
    handleNoteInputRef.current(midiNote);
  }, [ensureBattlePianoAudioLazy]);

  const handlePianoKeyUp = useCallback((midiNote: number) => {
    void stopNote(midiNote);
  }, []);

  useEffect(() => {
    return () => {
      phraseRunIdRef.current += 1;
      tutorialDrumLoopRef.current?.stop();
      selfPacedDrumLoopRef.current?.dispose();
      selfPacedDrumLoopRef.current = null;
      pendingImpactHandlersRef.current.clear();
      timersRef.current.forEach((timer) => window.clearTimeout(timer));
      timersRef.current.clear();
      phrasePlayerRef.current?.stop();
      phrasePlayerRef.current?.dispose();
      phrasePlayerRef.current = null;
    };
  }, []);

  const enemyName = enemy?.name ?? 'Random Rival';
  const enemyBattleKey = buildEarTrainingEnemyBattleSourceKey(stage.id, enemy ?? { id: 'enemy', name: null });
  const { url: enemyAvatar, flipX: enemyAvatarFlipX } =
    resolveEarTrainingEnemyAvatarFromBattleSourceKey(enemyBattleKey);
  const canChangePracticeMode = showLobbyControls && !library;
  const startButtonDisabled = showLobbyControls && !lobbyReady && !windowFailed;
  const startButtonLabel = startButtonDisabled ? t('earTraining.loadingUpper')
    : windowFailed ? t('earTraining.reloadUpper')
    : gameState === 'idle' ? 'START' : 'RETRY';
  const stageStatusText = windowFailed && showLobbyControls
    ? t('earTraining.scoreOrAudioFailed')
    : statusText;
  const resultState = gameState === 'stageClear'
    ? 'win'
    : gameState === 'gameOver'
      ? 'lose'
      : null;
  const lessonProgressText = lessonContext && gameState === 'stageClear'
    ? progressSaved ? copy.lessonSaved : copy.lessonSaving
    : null;
  const phraseIntroLine = '';
  const resultRankLine = null;
  const clearConditionLine = library
    ? (windowFailed ? stageStatusText : resumeMessage || library.detail)
    : getEarTrainingLessonClearConditionText(stage, isEnglishCopy);
  const timeLabel = library
    ? phrases[phraseIndex]?.title ?? ''
    : practiceMode
    ? '∞'
    : `${Math.min(phraseIndex + 1, Math.max(1, phrases.length))}/${Math.max(1, phrases.length)}`;

  const startBattleRef = useRef(startBattle);
  startBattleRef.current = startBattle;

  useEffect(() => {
    const hideLobby = tutorial?.bindings.ui.hideLobby === true;
    if (!shouldAutoStartTutorialOsmdBattle({
      hideLobby,
      autoStartBattle,
      alreadyStarted: tutorialAutoStartedRef.current,
      gameState,
      hasMusicXml: Boolean(musicXmlText),
      scoreErrorText,
      audioPrepared: lobbyReady,
      targetCount: targets.length,
      inputReady: playSessionInputReady,
    })) {
      return undefined;
    }
    tutorialAutoStartedRef.current = true;
    tutorialOsmdLoopRef.current = 0;
    startBattleRef.current();
    return undefined;
  }, [
    autoStartBattle,
    gameState,
    lobbyReady,
    musicXmlText,
    playSessionInputReady,
    scoreErrorText,
    targets.length,
    tutorial?.bindings.ui.hideLobby,
  ]);

  const battleSnapshot: EarTrainingBattleSnapshot = useMemo(() => applyTutorialBattleSnapshot({
    gameState,
    resultState,
    stageTitle: stage.title,
    statusText: stageStatusText,
    hudLabels,
    phraseIntroLine,
    phraseIntroEmphasis: false,
    resultRankLine,
    timeLabel,
    timeLabelHidden: !library,
    practiceMode,
    isMidiConnected,
    voiceInputActive: judgmentInputMethod === 'voice',
    playerHp,
    playerMaxHp: libraryMaxHp ?? stage.player_hp,
    enemyHp,
    enemyMaxHp: libraryMaxHp ?? resolvedEnemyMaxHp,
    enemyName,
    enemyAvatarUrl: enemyAvatar,
    enemyAvatarFlipX,
    playerAvatarUrl: EAR_TRAINING_PLAYER_AVATAR_URL,
    phraseIndex,
    phraseRunId,
    phraseIntroSeq,
    totalPhrases: phrases.length,
    activeLoop: 1,
    maxLoops: 1,
    demoLoopActive: false,
    enemyAttackGaugePercent: 0,
    attackGaugeHidden: true,
    chordHudHidden: true,
    chords: [],
    phraseSlotsHidden: true,
    phraseSlots: [],
    revealedNotes: [],
    currentNoteIndex: Math.min(completedTargetCount, Math.max(0, targets.length - 1)),
    slotKind: 'circle',
    chordCompleted: [],
    countInValue: 0,
    lastRank,
    showLobbyControls,
    canChangePracticeMode,
    startButtonLabel,
    startButtonDisabled,
    lessonProgressText,
    fixedCharacterPositions: true,
    quizRulesLine: windowFailed ? stageStatusText : tutorial ? undefined : clearConditionLine,
    ...(timingCalibrationMode ? {
      timingCalibrationLayout: true,
    } : {
      staffBand: EAR_TRAINING_OSMD_STAFF_BAND,
    }),
  }, tutorialUi ?? {
    hidePlayerHpBar: Boolean(library) && libraryMaxHp == null,
    hideSettingsButton: false,
    hideBackButton: false,
    hideLobby: false,
    hideMidiToggle: false,
    hidePhraseIntroQuota: false,
    showExitButton: false,
    playerInvincible: false,
    disableEnemyAttacks: false,
    keyboardHintsDefault: false,
  }, {
    timingCalibrationMode,
    forceHideSettingsButton: playSession?.hideSettingsButton === true,
  }), [
    library,
    canChangePracticeMode,
    clearConditionLine,
    completedTargetCount,
    enemyAvatar,
    enemyAvatarFlipX,
    enemyHp,
    enemyName,
    gameState,
    hudLabels,
    isMidiConnected,
    judgmentInputMethod,
    lastRank,
    lessonProgressText,
    libraryMaxHp,
    phraseIndex,
    phraseIntroLine,
    phraseIntroSeq,
    phraseRunId,
    phrases.length,
    playerHp,
    practiceMode,
    resultRankLine,
    resultState,
    showLobbyControls,
    resolvedEnemyMaxHp,
    stage.player_hp,
    stage.title,
    stageStatusText,
    startButtonLabel,
    startButtonDisabled,
    windowFailed,
    targets.length,
    timeLabel,
    timingCalibrationMode,
    playSession?.hideSettingsButton,
  ]);

  const practiceRunModeConfig = useMemo(
    () => (
      onPracticeModeRestartFromSettings
        ? {
            practiceMode,
            onApplyPracticeModeAndRestart: onPracticeModeRestartFromSettings,
          }
        : undefined
    ),
    [onPracticeModeRestartFromSettings, practiceMode],
  );

  const scoreScrollActive = scoreTimelineArmed
    && (gameState === 'countIn' || gameState === 'playingPhrase');

  const getPhraseTimelineSec = useCallback(() => {
    const audioTimeSec = phrasePlayerRef.current?.getPhraseTimelineSec() ?? null;
    if (audioTimeSec == null || !Number.isFinite(audioTimeSec)) {
      return audioTimeSec;
    }
    return libraryJudgmentTimelineSec(audioTimeSec, libraryJudgmentOffsetSecRef.current);
  }, []);

  const handleBack = useCallback(() => {
    if (!library || !libraryStarted.current) return onBack();
    const pending = libraryPendingJudgmentRef.current;
    if (pending) {
      const pendingGrade = finalizedGrade(pending.runtime.values());
      libraryPendingJudgmentRef.current = null;
      libraryJudgmentOffsetSecRef.current = 0;
      library.onFinish(combineGrades({
        correct: totalCompletedTargetsRef.current,
        judged: totalJudgedTargetsRef.current,
      }, pendingGrade), false);
      return;
    }
    const partial = gameStateRef.current === 'playingPhrase'
      ? finalizedGrade(runtimeByTargetIdRef.current.values())
      : { correct: 0, judged: 0 };
    library.onFinish(combineGrades({
      correct: totalCompletedTargetsRef.current,
      judged: totalJudgedTargetsRef.current,
    }, partial), false);
  }, [library, onBack]);

  const battleCallbacks = useMemo(() => ({
    onStart: startBattle,
    onBack: handleBack,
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
    handleBack,
    startBattle,
  ]);

  useEffect(() => {
    const root = battleRootRef.current;
    if (!root || timingCalibrationMode) {
      setShortLandscapeLayout(null);
      return undefined;
    }
    const update = (): void => {
      const width = root.clientWidth;
      const height = root.clientHeight;
      const insets = readBattleSafeAreaInsets();
      const next = isShortLandscapeBattleViewport(width, height)
        ? resolveShortLandscapeBattleLayout(width, height, insets.right, insets.top)
        : null;
      setShortLandscapeLayout((current) => {
        if (current === next) return current;
        if (
          current
          && next
          && current.width === next.width
          && current.height === next.height
          && current.pianoHeight === next.pianoHeight
          && current.scoreTop === next.scoreTop
          && current.scoreHeight === next.scoreHeight
          && current.controlTop === next.controlTop
          && current.zoomRightPx === next.zoomRightPx
        ) {
          return current;
        }
        return next;
      });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(root);
    return () => observer.disconnect();
  }, [timingCalibrationMode]);

  return (
    <div
      ref={battleRootRef}
      className={cn(
      'relative h-[100dvh] w-full overflow-hidden bg-slate-950 text-white',
      feedback === 'miss' && 'bg-red-950',
      feedback === 'clear' && 'bg-white text-slate-950',
    )}>
      <div className={cn('relative h-full w-full', showLobbyControls ? 'z-30' : 'z-0')}>
        <EarTrainingBattleRenderer
          ref={phaserGameRef}
          snapshot={battleSnapshot}
          effectCommand={null}
          callbacks={battleCallbacks}
          className="h-full w-full"
          disableCorrectSe
          battleMode="chord_osmd"
          getPhraseTimelineSec={getPhraseTimelineSec}
          allowShortLandscapeLayout={!timingCalibrationMode}
        />
      </div>

      {scoreIndices.map(index => {
        const xml = scores.get(index);
        if (!xml) return null;
        const active = index === activeScoreIndex;
        return (
          <EarTrainingChordOSMDScore
            key={index}
            ref={active ? osmdScoreRef : null}
            feedbackRun={active && !timingCalibrationMode ? feedbackRun : null}
            musicXmlText={xml}
            activeMeasureNumber={active ? activeMeasureNumber : 1}
            measureDurationSec={measureDurationSec}
            countInDurationSec={countInDurationSec}
            scrollActive={active && scoreScrollActive}
            renderKeyValue={index}
            isEnglishCopy={isEnglishCopy}
            hidden={!active || showLobbyControls || timingCalibrationMode}
            scoreZClassName={showLobbyControls ? 'z-0' : 'z-10'}
            sharedZoom={scoreZoom}
            onZoomChange={setScoreZoom}
            onRenderState={onRenderState}
            useImperativePlayhead
            showScoreLyrics={stage.show_score_lyrics_in_battle === true}
            notationInstrumentId={playSession?.notationInstrumentId}
            notationOctaveShift={playSession?.notationOctaveShift}
            shortLandscapeLayout={shortLandscapeLayout}
          />
        );
      })}
      {gameState === 'idle' && tutorial?.bindings.ui.hideLobby !== true ? (
        <GameStartPanel
          title={stage.title}
          detail={clearConditionLine}
          practiceMode={practiceMode}
          canChangePracticeMode={canChangePracticeMode}
          onPracticeModeChange={setPracticeMode}
          startLabel={startButtonLabel}
          startDisabled={
            startButtonDisabled
            || (settings.inputMethod === 'voice' && standaloneInputStatus !== 'ready')
          }
          onStart={startBattle}
          onBack={handleBack}
          backLabel={t('controls.back')}
          midiDeviceId={settings.selectedMidiDevice}
          onMidiDeviceChange={(deviceId) => {
            updateSettings({ selectedMidiDevice: deviceId });
          }}
          isMidiConnected={isMidiConnected}
          isEnglishCopy={isEnglishCopy}
          locale={audienceLocale}
        />
      ) : null}

      {windowFailed && showLobbyControls && tutorial?.bindings.ui.hideLobby && (
        <button type="button" onClick={retryWindow} className="absolute inset-0 z-40 bg-slate-950/90">
          {stageStatusText} · {startButtonLabel}
        </button>
      )}

      {playSession && playSessionCopy && gameState === 'idle' && !playSessionInputReady ? (
        <div className="absolute inset-0 z-[60] flex flex-col items-center justify-center gap-4 bg-slate-950/80 px-4 text-center text-white">
          <p className="text-base font-bold">
            {standaloneInputStatus === 'error' ? playSessionCopy.inputFailed : playSessionCopy.inputPreparing}
          </p>
          {standaloneInputStatus === 'error' ? (
            <button
              type="button"
              onClick={onBack}
              className="rounded-lg bg-white/15 px-4 py-2 text-sm font-bold"
            >
              {playSessionCopy.backToSetup}
            </button>
          ) : null}
        </div>
      ) : null}

      {!timingCalibrationMode ? (
        <DeferredEarTrainingPianoOverlay
          ref={pianoOverlayRef}
          minMidi={keyboardRange.minMidi}
          maxMidi={keyboardRange.maxMidi}
          onPianoKeyDown={handlePianoKeyDown}
          onPianoKeyUp={handlePianoKeyUp}
          pianoHeight={shortLandscapeLayout?.pianoHeight}
        />
      ) : null}

      {timingCalibrationMode ? (
        <EarTrainingTimingAdjustmentSlider
          copy={timingAdjustmentCopy}
          appliedOffsetMs={timingAdjustmentMs}
          onChange={handleTimingAdjustmentChange}
        />
      ) : null}

      {timingCalibrationMode && loopConfirmVisible ? (
        <div className="pointer-events-auto absolute inset-0 z-[120] flex items-center justify-center bg-black/60 px-4">
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-xl border border-white/15 bg-slate-900 p-6 text-white shadow-xl"
          >
            <p className="mb-6 text-center text-base font-semibold text-white">{timingAdjustmentCopy.loopConfirmTitle}</p>
            <div className="flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                onClick={handleLoopConfirmRetry}
                className="flex-1 rounded-lg border border-white/20 bg-slate-800 py-3 text-sm font-bold text-white hover:bg-slate-700"
              >
                {timingAdjustmentCopy.loopConfirmRetry}
              </button>
              <button
                type="button"
                onClick={handleLoopConfirmOk}
                className="flex-1 rounded-lg bg-purple-600 py-3 text-sm font-bold text-white hover:bg-purple-500"
              >
                {timingAdjustmentCopy.loopConfirmOk}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <EarTrainingSettingsModal
        isOpen={isSettingsOpen}
        isEnglishCopy={isEnglishCopy}
        scope={tutorial ? 'tutorial' : 'battle'}
        onClose={() => setIsSettingsOpen(false)}
        onRestartFromBeginning={tutorial ? () => {
          setIsSettingsOpen(false);
          startBattle();
        } : undefined}
        midiDeviceId={settings.selectedMidiDevice}
        onMidiDeviceChange={handleMidiDeviceChange}
        isMidiConnected={isMidiConnected}
        practiceRunMode={tutorial || library ? undefined : practiceRunModeConfig}
        practiceTranspose={tutorial || library ? undefined : practiceTransposeConfig}
        practiceSpeed={tutorial || library ? undefined : practiceSpeedConfig}
        osmdTimingAdjustment={osmdTimingAdjustmentConfig}
        onLaunchTimingAdjustment={timingCalibrationMode || library ? undefined : handleLaunchTimingAdjustment}
        showRecordingLightweightOption={!tutorial}
      />
    </div>
  );
};

export default EarTrainingChordOSMDScreen;
