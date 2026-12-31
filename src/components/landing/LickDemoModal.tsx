import React, { useEffect, useRef, useState } from 'react';
import EarTrainingBattleCanvas from '@/components/earTraining/EarTrainingBattleCanvas';
import EarTrainingChordOSMDScore, {
  type EarTrainingChordOSMDScoreHandle,
} from '@/components/earTraining/EarTrainingChordOSMDScore';
import DeferredEarTrainingPianoOverlay, {
  type EarTrainingPianoOverlayHandle,
} from '@/components/earTraining/DeferredEarTrainingPianoOverlay';
import type {
  EarTrainingBattleCallbacks,
  EarTrainingBattleSceneHandle,
  EarTrainingBattleSnapshot,
} from '@/game/earTraining/types';
import { EAR_TRAINING_OSMD_STAFF_BAND } from '@/game/earTraining/canvas/earTrainingBattleLayout';
import { resolveOsuApproachCirclePhraseTiming } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleTiming';
import { resolveOsuCircleColorIndex } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleColors';
import { resolveOsuCircleNoteLabels } from '@/game/earTraining/canvas/earTrainingBattleOsuCircleNoteLabels';
import type { AppLocale } from '@/i18n/locales';
import type { EarTrainingPhrase } from '@/types';
import { fetchCachedFullAudioBuffer } from '@/utils/audioFetchCache';
import { toCdnProxyUrl } from '@/utils/cdnProxy';
import {
  buildChordOsmdRhythmTargets,
  chordOsmdApproachLeadSec,
  collectChordOsmdMusicXmlAttacks,
  type ChordOsmdRhythmTarget,
} from '@/utils/earTrainingChordOsmd';
import {
  computeChordOsmdScoreMaxMeasure,
  computeOsmdActiveMeasureFromTimeline,
} from '@/utils/earTrainingChordOsmdTimeline';
import {
  EAR_TRAINING_ENEMY_AVATAR_URLS,
  EAR_TRAINING_PLAYER_AVATAR_URL,
} from '@/utils/constants';
import { fetchEarTrainingMusicXml } from '@/utils/prefetchEarTrainingLobbyAssets';
import { getLickDemoAudioContext, unlockLickDemoAudioContext } from '@/utils/lickDemoAudioContext';
import {
  lickDemoLandscapeLayout,
  lickDemoLoopDurationSec,
  type LickDemo,
} from '@/components/landing/lickDemos';
import {
  createLickDemoCursor,
  lickDemoHammerTravelSec,
  lickDemoLoopIndex,
  lickDemoPhraseTimeSec,
  takeDueLickDemoApproaches,
  takeDueLickDemoHammers,
  takeDueLickDemoParries,
} from '@/components/landing/lickDemoTimeline';

interface LickDemoLabels {
  readonly close: string;
  readonly retry: string;
  readonly loading: string;
  readonly error: string;
  readonly demoNote: string;
}

interface LickDemoModalProps {
  demo: LickDemo;
  locale: AppLocale;
  labels: LickDemoLabels;
  onClose: () => void;
}

const ENEMY_MAX_HP = 100;
const PARRY_DAMAGE = 4;

const noop = (): void => undefined;

const battleCallbacks: EarTrainingBattleCallbacks = {
  onStart: noop,
  onBack: noop,
  onOpenSettings: noop,
  onPracticeModeChange: noop,
  onPianoKeyDown: noop,
  onPianoKeyUp: noop,
  onEffectImpact: noop,
};

const hudLabels = {
  settings: '',
  backShort: '',
  practiceBadge: '',
  battleMode: '',
  practiceMode: '',
  lobbyBack: '',
  resultWin: '',
  resultLose: '',
  resultTimeOver: '',
};

const buildSnapshot = (demo: LickDemo, enemyHp: number, phraseRunId: number): EarTrainingBattleSnapshot => ({
  gameState: 'playingPhrase',
  resultState: null,
  stageTitle: demo.category,
  statusText: '',
  hudLabels,
  phraseIntroLine: '',
  resultRankLine: null,
  timeLabel: '',
  timeLabelHidden: true,
  practiceMode: false,
  isMidiConnected: false,
  playerHp: 100,
  playerMaxHp: 100,
  enemyHp,
  enemyMaxHp: ENEMY_MAX_HP,
  enemyName: demo.category,
  enemyAvatarUrl: EAR_TRAINING_ENEMY_AVATAR_URLS[0] ?? EAR_TRAINING_PLAYER_AVATAR_URL,
  enemyAvatarFlipX: false,
  playerAvatarUrl: EAR_TRAINING_PLAYER_AVATAR_URL,
  phraseIndex: 0,
  phraseRunId,
  phraseIntroSeq: 0,
  totalPhrases: 1,
  activeLoop: 1,
  maxLoops: 1,
  demoLoopActive: true,
  enemyAttackGaugePercent: 0,
  attackGaugeHidden: true,
  chordHudHidden: true,
  chords: [],
  phraseSlotsHidden: true,
  phraseSlots: [],
  revealedNotes: [],
  currentNoteIndex: 0,
  slotKind: 'circle',
  chordCompleted: [],
  countInValue: 0,
  lastRank: null,
  showLobbyControls: false,
  canChangePracticeMode: false,
  startButtonLabel: '',
  lessonProgressText: null,
  fixedCharacterPositions: true,
  hidePlayerHpBar: false,
  hideSettingsButton: true,
  hideBackButton: true,
  hideMidiStatus: true,
  staffBand: EAR_TRAINING_OSMD_STAFF_BAND,
});

const midiRange = (targets: readonly ChordOsmdRhythmTarget[]): { minMidi: number; maxMidi: number } => {
  let minMidi = 60;
  let maxMidi = 72;
  let seen = false;
  for (const target of targets) {
    for (const item of target.midiCounts) {
      if (!seen) {
        minMidi = item.midi;
        maxMidi = item.midi;
        seen = true;
      } else {
        minMidi = Math.min(minMidi, item.midi);
        maxMidi = Math.max(maxMidi, item.midi);
      }
    }
  }
  return {
    minMidi: Math.max(36, minMidi - 5),
    maxMidi: Math.min(96, maxMidi + 5),
  };
};

const LickDemoModal: React.FC<LickDemoModalProps> = ({ demo, locale, labels, onClose }) => {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const battleRef = useRef<EarTrainingBattleSceneHandle | null>(null);
  const scoreRef = useRef<EarTrainingChordOSMDScoreHandle | null>(null);
  const pianoRef = useRef<EarTrainingPianoOverlayHandle | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [musicXmlText, setMusicXmlText] = useState<string | null>(null);
  const [retryToken, setRetryToken] = useState(0);
  const [keyboard, setKeyboard] = useState({ minMidi: 48, maxMidi: 84 });
  const [activeMeasureNumber, setActiveMeasureNumber] = useState(1);
  const activeMeasureRef = useRef(1);
  const loopDurationSec = lickDemoLoopDurationSec(demo);
  const clockRef = useRef({ startCtxTime: 0, running: false, loopDurationSec });
  clockRef.current.loopDurationSec = loopDurationSec;
  const measureDurationSec = (demo.beatsPerMeasure * 60) / demo.bpm;
  const battleSnapshotRef = useRef(buildSnapshot(demo, ENEMY_MAX_HP, 1));
  if (battleSnapshotRef.current.enemyName !== demo.category) {
    battleSnapshotRef.current = buildSnapshot(demo, ENEMY_MAX_HP, 1);
  }
  const [viewportSize, setViewportSize] = useState(() => ({
    width: typeof window === 'undefined' ? 1280 : window.innerWidth,
    height: typeof window === 'undefined' ? 800 : window.innerHeight,
  }));
  const [headerHeight, setHeaderHeight] = useState(64);
  const landscapeLayout = lickDemoLandscapeLayout(
    viewportSize.width,
    viewportSize.height,
    headerHeight,
  );

  useEffect(() => {
    const updateOrientation = (): void => {
      setViewportSize({ width: window.innerWidth, height: window.innerHeight });
      const measuredHeader = headerRef.current?.offsetHeight ?? 0;
      if (measuredHeader > 0) {
        setHeaderHeight(measuredHeader);
      }
    };
    updateOrientation();
    window.addEventListener('resize', updateOrientation);
    window.addEventListener('orientationchange', updateOrientation);
    return () => {
      window.removeEventListener('resize', updateOrientation);
      window.removeEventListener('orientationchange', updateOrientation);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return undefined;
    }
    if (!dialog.open) {
      dialog.showModal();
    }
    const onBackdropClick = (event: MouseEvent): void => {
      if (event.target === dialog) {
        onCloseRef.current();
      }
    };
    dialog.addEventListener('click', onBackdropClick);
    return () => {
      dialog.removeEventListener('click', onBackdropClick);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const cursor = createLickDemoCursor();
    const hammerIds = new Map<number, number>();
    const approachIds = new Map<number, number>();
    const highlightTimers: number[] = [];
    let source: AudioBufferSourceNode | null = null;
    let raf = 0;
    let effectId = 1;
    let phraseRunId = 1;
    let enemyHp = ENEMY_MAX_HP;
    let loopIndex = 0;
    let targets: ChordOsmdRhythmTarget[] = [];
    let maxMeasure = demo.measures;
    clockRef.current.running = false;
    clockRef.current.startCtxTime = 0;
    activeMeasureRef.current = 1;
    setActiveMeasureNumber(1);
    battleSnapshotRef.current = buildSnapshot(demo, ENEMY_MAX_HP, 1);

    const snapshot = (): EarTrainingBattleSnapshot => buildSnapshot(demo, enemyHp, phraseRunId);

    const publishSnapshot = (): void => {
      const next = snapshot();
      battleSnapshotRef.current = next;
      battleRef.current?.updateSnapshot(next);
    };

    const resetLoopVisuals = (): void => {
      cursor.hammerIndex = 0;
      cursor.approachIndex = 0;
      cursor.parryIndex = 0;
      hammerIds.clear();
      approachIds.clear();
      enemyHp = ENEMY_MAX_HP;
      phraseRunId += 1;
      publishSnapshot();
    };

    const highlight = (target: ChordOsmdRhythmTarget): void => {
      for (const item of target.midiCounts) {
        pianoRef.current?.highlightKey(item.midi, true);
        const midi = item.midi;
        highlightTimers.push(window.setTimeout(() => {
          pianoRef.current?.highlightKey(midi, false);
        }, 180));
      }
    };

    const tick = (): void => {
      raf = window.requestAnimationFrame(tick);
      const ctx = getLickDemoAudioContext();
      if (!ctx || !clockRef.current.running || document.hidden) {
        return;
      }
      const elapsed = ctx.currentTime - clockRef.current.startCtxTime;
      const nextLoop = lickDemoLoopIndex(elapsed, loopDurationSec);
      if (nextLoop !== loopIndex) {
        loopIndex = nextLoop;
        resetLoopVisuals();
      }
      const timeSec = lickDemoPhraseTimeSec(elapsed, loopDurationSec);
      const measureNumber = computeOsmdActiveMeasureFromTimeline(timeSec, measureDurationSec, maxMeasure);
      if (measureNumber !== activeMeasureRef.current) {
        activeMeasureRef.current = measureNumber;
        setActiveMeasureNumber(measureNumber);
      }
      scoreRef.current?.syncPlayhead({
        phraseTimelineSec: timeSec,
        activeMeasureNumber: measureNumber,
        animating: true,
      });

      const battle = battleRef.current;
      if (!battle) {
        return;
      }
      for (const index of takeDueLickDemoHammers(targets, timeSec, cursor, demo.bpm, demo.beatsPerMeasure)) {
        const target = targets[index];
        if (!target) continue;
        const id = effectId;
        effectId += 1;
        hammerIds.set(index, id);
        battle.triggerEffect({
          id,
          kind: 'osmdHammer',
          travelDurationSec: lickDemoHammerTravelSec(target.targetTimeSec, timeSec),
        });
      }
      for (const index of takeDueLickDemoApproaches(targets, timeSec, cursor, demo.bpm)) {
        const target = targets[index];
        if (!target) continue;
        const id = effectId;
        effectId += 1;
        approachIds.set(index, id);
        const timing = resolveOsuApproachCirclePhraseTiming(
          target.targetTimeSec,
          chordOsmdApproachLeadSec(demo.bpm),
        );
        battle.triggerEffect({
          id,
          kind: 'osmdApproachCircle',
          approachStartPhraseSec: timing.approachStartPhraseSec,
          judgedPhraseSec: timing.judgedPhraseSec,
          osuCircleLayoutIndex: index,
          osuCircleNoteLabels: resolveOsuCircleNoteLabels(
            target.midiCounts.map((item) => item.midi),
            target.noteSpellings,
          ),
          osuCircleColorIndex: resolveOsuCircleColorIndex(target.measureNumber, demo.measures),
        });
      }
      for (const index of takeDueLickDemoParries(targets, timeSec, cursor)) {
        const target = targets[index];
        if (!target) continue;
        const approachId = approachIds.get(index);
        if (approachId !== undefined) {
          battle.triggerEffect({
            id: effectId,
            kind: 'osmdApproachCircleBurst',
            relatedEffectId: approachId,
          });
          effectId += 1;
        }
        const next = targets[index + 1];
        battle.triggerEffect({
          id: effectId,
          kind: 'osmdHammerReflect',
          relatedEffectId: hammerIds.get(index),
          damage: PARRY_DAMAGE,
          hitPhraseTimeSec: timeSec,
          effectiveBpm: demo.bpm,
          isSwing: demo.swing,
          nextTargetPhraseTimeSec: next?.targetTimeSec,
          parryFinishOnly: !next || next.measureNumber !== target.measureNumber,
        });
        effectId += 1;
        enemyHp = Math.max(1, enemyHp - PARRY_DAMAGE);
        publishSnapshot();
        highlight(target);
      }
    };

    const stopPlayback = (): void => {
      clockRef.current.running = false;
      if (raf) {
        window.cancelAnimationFrame(raf);
        raf = 0;
      }
      if (source) {
        try {
          source.stop();
        } catch {
          // already stopped
        }
        source.disconnect();
        source = null;
      }
      for (const timer of highlightTimers) {
        window.clearTimeout(timer);
      }
      highlightTimers.length = 0;
    };

    const onVisibility = (): void => {
      const ctx = getLickDemoAudioContext();
      if (!ctx) return;
      if (document.hidden) {
        void ctx.suspend();
      } else if (clockRef.current.running) {
        void ctx.resume();
      }
    };

    const start = async (): Promise<void> => {
      setStatus('loading');
      setMusicXmlText(null);
      unlockLickDemoAudioContext();
      try {
        const [xml, audioBytes] = await Promise.all([
          fetchEarTrainingMusicXml(demo.xmlUrl),
          fetchCachedFullAudioBuffer(toCdnProxyUrl(demo.audioUrl)),
        ]);
        if (cancelled) return;
        if (!xml) {
          throw new Error('missing xml');
        }
        const ctx = unlockLickDemoAudioContext();
        if (!ctx) {
          throw new Error('missing audio');
        }
        const buffer = await ctx.decodeAudioData(audioBytes.slice(0));
        if (cancelled) return;
        const attacks = collectChordOsmdMusicXmlAttacks(xml);
        const phrase: EarTrainingPhrase = {
          id: demo.category,
          stage_id: 'lick-demo',
          order_index: 0,
          audio_url: demo.audioUrl,
          music_xml_url: demo.xmlUrl,
          loop_duration_sec: loopDurationSec,
          audio_duration_sec: buffer.duration,
          note_count: attacks.length,
          chords: [],
        };
        targets = buildChordOsmdRhythmTargets(
          phrase,
          demo.bpm,
          demo.beatsPerMeasure,
          attacks,
          true,
          0,
          null,
          demo.swing,
          xml,
        );
        if (targets.length === 0) {
          throw new Error('missing targets');
        }
        maxMeasure = computeChordOsmdScoreMaxMeasure(
          loopDurationSec,
          demo.bpm,
          demo.beatsPerMeasure,
          demo.measures,
          targets,
        );
        setKeyboard(midiRange(targets));
        setMusicXmlText(xml);
        const node = ctx.createBufferSource();
        node.buffer = buffer;
        node.loop = true;
        node.loopStart = 0;
        node.loopEnd = Math.min(buffer.duration, loopDurationSec);
        node.connect(ctx.destination);
        source = node;
        clockRef.current.startCtxTime = ctx.currentTime + 0.05;
        node.start(clockRef.current.startCtxTime);
        clockRef.current.running = true;
        setStatus('ready');
        raf = window.requestAnimationFrame(tick);
      } catch {
        if (!cancelled) {
          stopPlayback();
          setStatus('error');
        }
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    void start();
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stopPlayback();
      const ctx = getLickDemoAudioContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume();
      }
    };
  }, [demo, loopDurationSec, measureDurationSec, retryToken]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={demo.category}
      className="lick-demo-modal relative m-0 h-dvh max-h-dvh w-screen max-w-none overflow-hidden border-0 bg-slate-950 p-0 text-white backdrop:bg-black/70"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div
        className="flex flex-col"
        style={landscapeLayout.rotate || landscapeLayout.scale !== 1 ? {
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: `${landscapeLayout.widthPx}px`,
          height: `${landscapeLayout.heightPx}px`,
          transform: landscapeLayout.rotate
            ? `translate(-50%, -50%) rotate(90deg) scale(${landscapeLayout.scale})`
            : `translate(-50%, -50%) scale(${landscapeLayout.scale})`,
          transformOrigin: 'center center',
        } : { height: '100%' }}
      >
        <header
          ref={headerRef}
          className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3"
        >
          <div className="min-w-0">
            <p className="truncate text-base font-semibold">{demo.category}</p>
            <p className="text-xs text-slate-300">{demo.bpm} BPM · {demo.keyLabel}</p>
            <p className="mt-1 text-xs leading-snug text-slate-300">{labels.demoNote}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={labels.close}
            className="inline-flex h-10 w-10 items-center justify-center rounded-full text-xl hover:bg-white/10"
          >
            <span aria-hidden="true">×</span>
          </button>
        </header>
        <div className="relative min-h-0 flex-1">
          {status === 'loading' && (
            <p className="absolute inset-0 z-20 grid place-items-center text-sm text-slate-200">{labels.loading}</p>
          )}
          {status === 'error' && (
            <div className="absolute inset-0 z-20 grid place-items-center gap-3 bg-slate-950/80 px-6 text-center">
              <p role="alert">{labels.error}</p>
              <button
                type="button"
                className="rounded-lg border border-white/20 px-4 py-2"
                onClick={() => setRetryToken((value) => value + 1)}
              >
                {labels.retry}
              </button>
            </div>
          )}
          <EarTrainingBattleCanvas
            ref={battleRef}
            snapshot={battleSnapshotRef.current}
            effectCommand={null}
            callbacks={battleCallbacks}
            className="absolute inset-0"
            disableCorrectSe
            battleMode="chord_osmd"
            getPhraseTimelineSec={() => {
              const ctx = getLickDemoAudioContext();
              const clock = clockRef.current;
              if (!ctx || !clock.running) {
                return null;
              }
              return lickDemoPhraseTimeSec(ctx.currentTime - clock.startCtxTime, clock.loopDurationSec);
            }}
          />
          {musicXmlText && (
            <EarTrainingChordOSMDScore
              ref={scoreRef}
              musicXmlText={musicXmlText}
              activeMeasureNumber={activeMeasureNumber}
              measureDurationSec={measureDurationSec}
              countInDurationSec={0}
              scrollActive
              renderKeyValue={retryToken}
              isEnglishCopy={locale === 'en'}
              locale={locale}
              useImperativePlayhead
              notationInstrumentId="piano"
              notationOctaveShift={0}
            />
          )}
          <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20">
            <DeferredEarTrainingPianoOverlay
              ref={pianoRef}
              minMidi={keyboard.minMidi}
              maxMidi={keyboard.maxMidi}
              onPianoKeyDown={noop}
              onPianoKeyUp={noop}
            />
          </div>
        </div>
      </div>
    </dialog>
  );
};

export default LickDemoModal;
