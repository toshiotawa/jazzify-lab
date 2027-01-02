import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AudioDeviceSelector, MidiDeviceSelector } from '@/components/ui/MidiDeviceManager';
import { VoiceRecognitionSensitivityControl } from '@/components/ui/VoiceRecognitionSensitivityControl';
import { NotationInstrumentSelect } from '@/components/settings/NotationInstrumentSelect';
import {
  OSMD_TIMING_MQ_TUTORIAL_CONTENT_REF,
  buildOsmdTimingAdjustmentV1Script,
  mqOsmdTutorialUi,
} from '@/components/earTraining/tutorial/buildOsmdTimingAdjustmentV1Script';
import { resolveTutorialContentStage } from '@/components/earTraining/tutorial/buildTutorialStageFromContent';
import type { EarTrainingTutorialBindings } from '@/components/earTraining/tutorial/earTrainingTutorialBindings';
import type { EarTrainingTutorialOsmdScene } from '@/components/earTraining/tutorial/earTrainingTutorialScriptTypes';
import { resolveTutorialOsmdDrumLoopUrl } from '@/components/earTraining/tutorial/earTrainingTutorialScriptTypes';
import { EmbedDoSolResult } from '@/embed/EmbedDoSolResult';
import { COACHING_TRIAL_CLOSING_LINES } from '@/embed/coachingTrialClosing';
import { doSolCopy, formatDoSolShareText } from '@/embed/doSolCopy';
import { buildDoSolSharePageUrl, buildDoSolShareUrl, resolveDoSolCtaTarget } from '@/embed/doSolCta';
import { DO_SOL_DEMO_EVENTS, trackDoSolDemoEvent } from '@/embed/doSolAnalytics';
import {
  formatDoSolDetectedNoteNames,
  isDoSolTransposingInstrument,
  resolveDoSolWrittenNotes,
} from '@/embed/doSolOctaveFit';
import {
  canStartDoSolPlay,
  isDoSolWebMidiSupported,
  resolveDoSolDefaultInputMethod,
  type DoSolInputMethod,
} from '@/embed/doSolSetup';
import { rewriteDoSolTimedLines } from '@/embed/doSolTimedLines';
import { useTranslation } from '@/i18n/useTranslation';
import { installDvhViewport } from '@/utils/dvhViewport';
import { resolveEarTrainingBattleEnemy } from '@/utils/earTrainingBattleAvatar';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { MIDIController, markAudioUserInteraction } from '@/utils/MidiController';
import {
  DEFAULT_NOTATION_INSTRUMENT_ID,
  isLowRegisterNotationInstrument,
  type NotationInstrumentId,
} from '@/utils/notationInstrument';
import { isVoiceMicrophoneSupported } from '@/utils/pitchInput/voiceMicrophoneSupport';
import {
  readVoiceRouteDevices,
  resolveMicSpeakerEchoDefault,
  voiceRouteSnapshot,
} from '@/utils/pitchInput/voiceEchoCancellationDefault';
import type { GameVoiceInput } from '@/utils/pitchInput/gameVoiceInput';
import { resolvePolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import { PitchInputController } from '@/utils/PitchInputController';
import { DEFAULT_AVATAR_URL } from '@/utils/constants';

const LazyOsmdScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingChordOSMDScreen'),
);

type EmbedPhase = 'setup' | 'play' | 'great' | 'talk' | 'result';
type PestoPrepareState = 'loading' | 'ready' | 'error';
type MicTestPhase = 'idle' | 'connecting' | 'listening' | 'done' | 'error';

const JAJII_AVATAR_URL = '/default_avater/jajii.webp';
const SCRIPT = buildOsmdTimingAdjustmentV1Script();

const noopSetCharacterText = (_text: string): void => undefined;

const resolveClosingLine = (
  line: (typeof COACHING_TRIAL_CLOSING_LINES)[number] | undefined,
  locale: string,
): string => {
  if (!line) {
    return COACHING_TRIAL_CLOSING_LINES[0]?.ja ?? '';
  }
  if (locale === 'ja') {
    return line.ja;
  }
  if (locale === 'de') return line.de ?? line.en;
  if (locale === 'fr') return line.fr ?? line.en;
  if (locale === 'ko') return line.ko ?? line.en;
  if (locale === 'zh-Hant') return line['zh-Hant'] ?? line.en;
  if (locale === 'it') return line.it ?? line.en;
  if (locale === 'es') return line.es ?? line.en;
  return line.en;
};

const EmbedDoSolPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const embedFrom = searchParams.get('from');
  const locale = resolveAudienceLocale();
  const isEnglishCopy = shouldUseEnglishCopy();
  useTranslation(locale, 'game');
  const { t: tCommon } = useTranslation(locale, 'common');
  const copy = doSolCopy(locale);
  const midiSupported = isDoSolWebMidiSupported();

  const [phase, setPhase] = useState<EmbedPhase>('setup');
  const [inputMethod, setInputMethod] = useState<DoSolInputMethod>(
    () => resolveDoSolDefaultInputMethod(midiSupported),
  );
  const [instrumentId, setInstrumentId] = useState<NotationInstrumentId>(DEFAULT_NOTATION_INSTRUMENT_ID);
  const [midiDeviceId, setMidiDeviceId] = useState<string | null>(null);
  const [midiReady, setMidiReady] = useState(false);
  const [midiStatus, setMidiStatus] = useState<string | null>(null);
  const [micReady, setMicReady] = useState(false);
  const [micStatus, setMicStatus] = useState<string | null>(null);
  const [micTestPhase, setMicTestPhase] = useState<MicTestPhase>('idle');
  const [pestoPrepareState, setPestoPrepareState] = useState<PestoPrepareState>('loading');
  const [pestoPrepareAttempt, setPestoPrepareAttempt] = useState(0);
  const [audioDeviceId, setAudioDeviceId] = useState('default');
  const [echoCancellation, setEchoCancellation] = useState(true);
  const [voiceSensitivity, setVoiceSensitivity] = useState(3);
  const [detectedConcertMidi, setDetectedConcertMidi] = useState<number | null>(null);
  const [scorePercent, setScorePercent] = useState(0);
  const [talkIndex, setTalkIndex] = useState(0);
  const [playKey, setPlayKey] = useState(0);
  const polyRef = useRef<GameVoiceInput | null>(null);
  const midiCheckRef = useRef<MIDIController | null>(null);
  const greatTimerRef = useRef<number | null>(null);
  const micGenerationRef = useRef(0);
  const retainVoiceStreamRef = useRef(false);
  const micTestPhaseRef = useRef<MicTestPhase>('idle');
  const previousAudioDeviceRef = useRef(audioDeviceId);
  const previousEchoRef = useRef(echoCancellation);
  const startMicCheckRef = useRef<() => Promise<void>>(async () => undefined);
  micTestPhaseRef.current = micTestPhase;

  const writtenNotes = useMemo(() => resolveDoSolWrittenNotes(instrumentId), [instrumentId]);
  const detectedNoteNames = useMemo(() => (
    detectedConcertMidi == null
      ? null
      : formatDoSolDetectedNoteNames(
        detectedConcertMidi,
        instrumentId,
        writtenNotes.octaveShift,
      )
  ), [detectedConcertMidi, instrumentId, writtenNotes.octaveShift]);
  const transposing = isDoSolTransposingInstrument(instrumentId);
  const cta = useMemo(
    () => resolveDoSolCtaTarget(searchParams.get('cta'), window.location.origin),
    [searchParams],
  );

  const stage = useMemo(
    () => resolveTutorialContentStage(SCRIPT.content, OSMD_TIMING_MQ_TUTORIAL_CONTENT_REF, isEnglishCopy),
    [isEnglishCopy],
  );
  const enemy = useMemo(
    () => resolveEarTrainingBattleEnemy(stage, isEnglishCopy),
    [isEnglishCopy, stage],
  );

  const scene: EarTrainingTutorialOsmdScene = useMemo(() => {
    const source = SCRIPT.scenes.find((item): item is EarTrainingTutorialOsmdScene => (
      item.type === 'chord_osmd' && item.contentRef === OSMD_TIMING_MQ_TUTORIAL_CONTENT_REF
    ));
    if (!source) {
      throw new Error('Do/Sol OSMD scene missing');
    }
    return {
      ...source,
      requiredLoops: 1,
      timedLines: rewriteDoSolTimedLines(source.timedLines, transposing),
    };
  }, [transposing]);

  const clearGreatTimer = useCallback(() => {
    if (greatTimerRef.current !== null) {
      window.clearTimeout(greatTimerRef.current);
      greatTimerRef.current = null;
    }
  }, []);

  const returnToSetup = useCallback(() => {
    clearGreatTimer();
    retainVoiceStreamRef.current = false;
    PitchInputController.releaseCachedStream();
    setPhase('setup');
  }, [clearGreatTimer]);

  useEffect(() => installDvhViewport(), []);

  useEffect(() => () => {
    clearGreatTimer();
    void polyRef.current?.disconnect();
    void midiCheckRef.current?.destroy();
    PitchInputController.releaseCachedStream();
    PitchInputController.disposeSharedPestoWorker();
  }, [clearGreatTimer]);

  const stopMicCheck = useCallback(async (options?: { retainStream?: boolean }) => {
    micGenerationRef.current += 1;
    const poly = polyRef.current;
    polyRef.current = null;
    setDetectedConcertMidi(null);
    if (poly) {
      await poly.disconnect(options);
    }
  }, []);

  const stopMidiCheck = useCallback(async () => {
    const midi = midiCheckRef.current;
    midiCheckRef.current = null;
    if (midi) {
      await midi.destroy();
    }
  }, []);

  const startMicCheck = useCallback(async () => {
    markAudioUserInteraction();
    setMicReady(false);
    setDetectedConcertMidi(null);
    if (pestoPrepareState !== 'ready') {
      return;
    }
    if (!isVoiceMicrophoneSupported()) {
      setMicTestPhase('error');
      setMicStatus(copy.micFailed);
      return;
    }
    setMicTestPhase('connecting');
    setMicStatus(copy.micConnecting);
    await stopMicCheck();
    const generation = micGenerationRef.current;
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    if (micGenerationRef.current !== generation) {
      return;
    }
    const poly = new GameVoiceInput();
    polyRef.current = poly;
    poly.setLowRegister(isLowRegisterNotationInstrument(instrumentId));
    const deviceId = audioDeviceId === 'default' ? undefined : audioDeviceId;
    const ok = await poly.connect({
      onNoteOn: (note) => {
        if (micGenerationRef.current !== generation) {
          return;
        }
        setDetectedConcertMidi(note);
        setMicReady(true);
        setMicTestPhase('done');
        setMicStatus(copy.micHeard);
      },
      onNoteOff: () => undefined,
      onError: () => {
        if (micGenerationRef.current !== generation) {
          return;
        }
        setMicReady(false);
        setMicTestPhase('error');
        setMicStatus(copy.micFailed);
      },
    }, deviceId, 1, voiceSensitivity, 'single', echoCancellation);
    if (micGenerationRef.current !== generation) {
      return;
    }
    if (ok) {
      poly.setInstrumentFamily(resolvePolyOnsetInstrumentFamily(instrumentId));
      setMicTestPhase('listening');
      setMicStatus(copy.micPrompt);
    } else {
      setMicTestPhase('error');
      setMicStatus(copy.micFailed);
    }
  }, [
    audioDeviceId,
    echoCancellation,
    copy.micConnecting,
    copy.micFailed,
    copy.micHeard,
    copy.micPrompt,
    instrumentId,
    pestoPrepareState,
    stopMicCheck,
    voiceSensitivity,
  ]);
  startMicCheckRef.current = startMicCheck;

  useEffect(() => {
    polyRef.current?.setSensitivity(voiceSensitivity);
  }, [voiceSensitivity]);

  useEffect(() => {
    polyRef.current?.setInstrumentFamily(resolvePolyOnsetInstrumentFamily(instrumentId));
    polyRef.current?.setLowRegister(isLowRegisterNotationInstrument(instrumentId));
  }, [instrumentId]);

  useEffect(() => {
    if (inputMethod !== 'voice') {
      return undefined;
    }
    let cancelled = false;
    setPestoPrepareState('loading');
    void PitchInputController.prepareSharedPestoWorker()
      .then(() => {
        if (!cancelled) {
          setPestoPrepareState('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPestoPrepareState('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [inputMethod, pestoPrepareAttempt]);

  useEffect(() => {
    if (inputMethod !== 'voice') {
      return undefined;
    }
    const mediaDevices = navigator.mediaDevices;
    let cancelled = false;
    let baselineSnapshot: string | null = null;
    const applyDefault = async (onlyWhenRouteChanges: boolean): Promise<void> => {
      const devices = await readVoiceRouteDevices();
      if (cancelled) {
        return;
      }
      const snapshot = voiceRouteSnapshot(devices);
      if (onlyWhenRouteChanges && baselineSnapshot !== null && snapshot === baselineSnapshot) {
        return;
      }
      baselineSnapshot = snapshot;
      setEchoCancellation(resolveMicSpeakerEchoDefault(devices, audioDeviceId, 'default'));
    };
    void applyDefault(false);
    if (!mediaDevices) {
      return () => {
        cancelled = true;
      };
    }
    const handleDeviceChange = () => {
      void applyDefault(true);
    };
    mediaDevices.addEventListener('devicechange', handleDeviceChange);
    return () => {
      cancelled = true;
      mediaDevices.removeEventListener('devicechange', handleDeviceChange);
    };
  }, [audioDeviceId, inputMethod]);

  useEffect(() => {
    if (previousAudioDeviceRef.current === audioDeviceId) {
      return;
    }
    previousAudioDeviceRef.current = audioDeviceId;
    if (micTestPhaseRef.current === 'idle') {
      return;
    }
    setMicReady(false);
    void startMicCheckRef.current();
  }, [audioDeviceId]);

  useEffect(() => {
    if (previousEchoRef.current === echoCancellation) {
      return;
    }
    previousEchoRef.current = echoCancellation;
    if (micTestPhaseRef.current === 'idle') {
      return;
    }
    setMicReady(false);
    void startMicCheckRef.current();
  }, [echoCancellation]);

  useEffect(() => {
    if (phase !== 'setup' || inputMethod !== 'midi' || !midiDeviceId || !midiSupported) {
      setMidiReady(false);
      setMidiStatus(null);
      void stopMidiCheck();
      return undefined;
    }
    let cancelled = false;
    setMidiReady(false);
    setMidiStatus(copy.micPrompt);
    markAudioUserInteraction();
    const midi = new MIDIController({
      playMidiSound: false,
      onNoteOn: () => {
        if (!cancelled) {
          setMidiReady(true);
          setMidiStatus(copy.micHeard);
        }
      },
      onNoteOff: () => undefined,
    });
    midiCheckRef.current = midi;
    void midi.initialize().then(async () => {
      if (cancelled) {
        return;
      }
      const ok = await midi.connectDevice(midiDeviceId);
      if (!cancelled && !ok) {
        setMidiStatus(copy.inputFailed);
      }
    });
    return () => {
      cancelled = true;
      if (midiCheckRef.current === midi) {
        midiCheckRef.current = null;
      }
      void midi.destroy();
    };
  }, [copy.inputFailed, copy.micHeard, copy.micPrompt, inputMethod, midiDeviceId, midiSupported, phase, stopMidiCheck]);

  const canStart = canStartDoSolPlay(inputMethod, midiReady, micReady);

  const beginPlay = useCallback(async () => {
    if (!canStart) {
      return;
    }
    markAudioUserInteraction();
    await stopMicCheck({ retainStream: inputMethod === 'voice' });
    await stopMidiCheck();
    setTalkIndex(0);
    setPhase('play');
    trackDoSolDemoEvent(DO_SOL_DEMO_EVENTS.play, embedFrom, {
      input_method: inputMethod,
      instrument_id: instrumentId,
    });
  }, [canStart, embedFrom, inputMethod, instrumentId, stopMicCheck, stopMidiCheck]);

  const handleSceneComplete = useCallback((result?: { noteHitPercent: number }) => {
    clearGreatTimer();
    setScorePercent(result?.noteHitPercent ?? 0);
    setPhase('great');
    greatTimerRef.current = window.setTimeout(() => {
      greatTimerRef.current = null;
      // 「もう一度」で getUserMedia をやり直すと、Safari で再生直後の伴奏が途切れる。
      retainVoiceStreamRef.current = true;
      setTalkIndex(0);
      setPhase('talk');
    }, 1000);
  }, [clearGreatTimer]);

  const handleTalkAdvance = useCallback(() => {
    if (talkIndex + 1 < COACHING_TRIAL_CLOSING_LINES.length) {
      setTalkIndex((current) => current + 1);
      return;
    }
    setPhase('result');
    trackDoSolDemoEvent(DO_SOL_DEMO_EVENTS.clear, embedFrom, {
      score_percent: scorePercent,
    });
  }, [embedFrom, scorePercent, talkIndex]);

  const handleRetry = useCallback(() => {
    retainVoiceStreamRef.current = false;
    setPlayKey((current) => current + 1);
    setTalkIndex(0);
    setPhase('play');
    trackDoSolDemoEvent(DO_SOL_DEMO_EVENTS.play, embedFrom, {
      input_method: inputMethod,
      instrument_id: instrumentId,
      retry: true,
    });
  }, [embedFrom, inputMethod, instrumentId]);

  const handleShare = useCallback(() => {
    const text = formatDoSolShareText(copy, scorePercent);
    window.open(
      buildDoSolShareUrl(text, buildDoSolSharePageUrl(window.location.origin)),
      '_blank',
      'noopener',
    );
  }, [copy, scorePercent]);

  const handleCtaClick = useCallback(() => {
    trackDoSolDemoEvent(DO_SOL_DEMO_EVENTS.ctaClick, embedFrom, {
      cta_kind: cta.kind,
    });
  }, [cta.kind, embedFrom]);

  const bindings: EarTrainingTutorialBindings = useMemo(
    () => ({
      ui: mqOsmdTutorialUi(),
      isEnglishCopy,
      locale,
      setCharacterText: noopSetCharacterText,
      onSceneComplete: handleSceneComplete,
      onExit: returnToSetup,
      playSession: {
        notationInstrumentId: instrumentId,
        notationOctaveShift: writtenNotes.octaveShift,
        inputMethod,
        midiDeviceId,
        hideSettingsButton: true,
        voiceSensitivity,
        voiceAudioDeviceId: audioDeviceId,
        voiceInputChannel: 1,
        voiceEchoCancellation: echoCancellation,
        voiceRecognitionMode: 'single',
        voiceLowRegister: isLowRegisterNotationInstrument(instrumentId),
        shouldRetainVoiceStream: () => retainVoiceStreamRef.current,
      },
    }),
    [
      audioDeviceId,
      echoCancellation,
      handleSceneComplete,
      inputMethod,
      instrumentId,
      isEnglishCopy,
      locale,
      midiDeviceId,
      returnToSetup,
      voiceSensitivity,
      writtenNotes.octaveShift,
    ],
  );

  if (phase === 'result') {
    return (
      <EmbedDoSolResult
        copy={copy}
        scorePercent={scorePercent}
        cta={cta}
        showMicHelp={inputMethod === 'voice'}
        onRetry={handleRetry}
        onShare={handleShare}
        onCtaClick={handleCtaClick}
      />
    );
  }

  if (phase === 'talk') {
    const lineText = resolveClosingLine(COACHING_TRIAL_CLOSING_LINES[talkIndex], locale);
    return (
      <button
        type="button"
        onClick={handleTalkAdvance}
        className="flex min-h-[var(--dvh,100dvh)] w-full flex-col items-center justify-center gap-6 overflow-y-auto bg-slate-950 px-4 py-8 text-white"
      >
        <div className="flex items-center gap-4">
          <img
            src={DEFAULT_AVATAR_URL}
            alt={copy.fai}
            className="h-16 w-16 rounded-full object-cover"
          />
          <img
            src={JAJII_AVATAR_URL}
            alt={copy.jajii}
            className="h-16 w-16 rounded-full object-cover"
          />
        </div>
        <div className="w-full max-w-md rounded-2xl bg-white px-5 py-4 text-left text-slate-900 shadow-lg">
          <p className="mb-1 text-xs font-bold text-amber-700">{copy.jajii}</p>
          <p className="text-base leading-relaxed">{lineText}</p>
        </div>
        <span className="text-sm text-slate-300">{copy.tap}</span>
      </button>
    );
  }

  if (phase === 'play' || phase === 'great') {
    return (
      <div className="relative h-[var(--dvh,100dvh)] w-full overflow-hidden bg-black">
        <button
          type="button"
          onClick={returnToSetup}
          className="absolute left-3 top-3 z-50 rounded-lg bg-black/60 px-3 py-2 text-xs font-bold text-white"
        >
          {copy.exit}
        </button>
        <Suspense fallback={null}>
          <LazyOsmdScreen
            key={playKey}
            stage={stage}
            enemy={enemy}
            lessonContext={null}
            initialPracticeMode={false}
            onLessonStageClear={async () => undefined}
            onBack={returnToSetup}
            tutorial={{
              scene,
              bindings,
              onSceneComplete: handleSceneComplete,
              drumLoopUrl: resolveTutorialOsmdDrumLoopUrl(
                SCRIPT.content,
                OSMD_TIMING_MQ_TUTORIAL_CONTENT_REF,
              ),
            }}
          />
        </Suspense>
        {phase === 'great' ? (
          <div
            className="pointer-events-none absolute inset-0 z-[110] flex items-center justify-center bg-black/35"
            aria-hidden
          >
            <span className="text-5xl font-black tracking-wide text-[#fde68a] [text-shadow:0_2px_0_rgb(2_6_23),0_4px_24px_rgb(2_6_23)] sm:text-6xl">
              {`${copy.great}(${scorePercent}%)`}
            </span>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="flex min-h-[var(--dvh,100dvh)] w-full items-start justify-center overflow-y-auto bg-slate-950 px-4 py-8 text-white">
      <div className="w-full max-w-md space-y-4">
        <h1 className="text-center text-2xl font-black">{copy.title}</h1>
        <p className="text-center text-sm text-slate-300">{copy.lead}</p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => {
              setInputMethod('voice');
              setMidiReady(false);
              setMidiStatus(null);
              void stopMidiCheck();
            }}
            className={`min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-medium ${
              inputMethod === 'voice' ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
            }`}
          >
            {copy.inputVoice}
          </button>
          <button
            type="button"
            onClick={() => {
              setInputMethod('touch');
              setMicReady(false);
              setMicStatus(null);
              setMicTestPhase('idle');
              setMidiReady(false);
              setMidiStatus(null);
              void stopMicCheck();
              void stopMidiCheck();
              PitchInputController.releaseCachedStream();
            }}
            className={`min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-medium ${
              inputMethod === 'touch' ? 'bg-amber-600 text-white' : 'bg-gray-700 text-gray-300'
            }`}
          >
            {copy.inputTouch}
          </button>
          <button
            type="button"
            onClick={() => {
              setInputMethod('midi');
              setMicReady(false);
              setMicStatus(null);
              setMicTestPhase('idle');
              void stopMicCheck();
              PitchInputController.releaseCachedStream();
            }}
            className={`min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-medium ${
              inputMethod === 'midi' ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300'
            }`}
          >
            {copy.inputMidi}
          </button>
        </div>
        <label className="block text-sm" htmlFor="do-sol-instrument">
          {copy.instrument}
        </label>
        <NotationInstrumentSelect
          id="do-sol-instrument"
          value={instrumentId}
          onChange={setInstrumentId}
          isEnglishCopy={isEnglishCopy}
          locale={locale}
        />
        {inputMethod === 'midi' ? (
          midiSupported ? (
            <div className="space-y-2">
              <MidiDeviceSelector
                value={midiDeviceId}
                onChange={(deviceId) => {
                  setMidiDeviceId(deviceId);
                  setMidiReady(false);
                }}
                className="w-full"
              />
              {midiStatus ? <p className="text-center text-sm text-slate-200">{midiStatus}</p> : null}
            </div>
          ) : (
            <p className="text-center text-sm text-slate-200">{copy.midiUnsupported}</p>
          )
        ) : inputMethod === 'voice' ? (
          <div className="space-y-2">
            <AudioDeviceSelector
              compact
              selectId="do-sol-mic"
              value={audioDeviceId}
              onChange={(deviceId) => {
                setAudioDeviceId(deviceId ?? 'default');
              }}
              className="w-full"
            />
            <div className="space-y-1 text-left text-xs leading-relaxed text-slate-300">
              <p className="font-bold text-slate-200">{copy.micHelpTitle}</p>
              <p>{copy.micHelp1}</p>
              <p>{copy.micHelp2}</p>
            </div>
            <VoiceRecognitionSensitivityControl
              isEnglishCopy={isEnglishCopy}
              locale={locale}
              value={voiceSensitivity}
              onChange={setVoiceSensitivity}
            />
            <label className="flex min-h-11 items-center gap-2 text-left text-sm text-slate-200">
              <input
                type="checkbox"
                className="h-5 w-5"
                checked={echoCancellation}
                onChange={(event) => {
                  setEchoCancellation(event.target.checked);
                }}
              />
              <span>{tCommon('voice.echoCancelLabel')}</span>
            </label>
            <p className="text-left text-xs text-slate-400">{tCommon('voice.echoCancelHint')}</p>
            {micTestPhase === 'done' ? (
              <div className="rounded-xl border border-emerald-500/60 bg-emerald-950/40 px-4 py-3 text-center">
                <p className="text-sm font-bold text-emerald-200">{copy.micHeard}</p>
                {detectedNoteNames ? (
                  <p className="mt-1 text-sm text-slate-100">
                    {tCommon('voice.detectedNote')}
                    {': '}
                    {detectedNoteNames.written
                      ? `${tCommon('voice.detectedConcert', { note: detectedNoteNames.concert })} / ${tCommon('voice.detectedWritten', { note: detectedNoteNames.written })}`
                      : detectedNoteNames.concert}
                  </p>
                ) : null}
              </div>
            ) : (
              <button
                type="button"
                disabled={pestoPrepareState === 'loading' || micTestPhase === 'connecting'}
                onClick={() => {
                  if (pestoPrepareState === 'error') {
                    setPestoPrepareAttempt((current) => current + 1);
                    return;
                  }
                  void startMicCheck();
                }}
                className={`min-h-11 w-full rounded-xl px-4 py-3 text-sm font-bold ${
                  pestoPrepareState === 'ready' && micTestPhase !== 'connecting'
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'bg-slate-700 text-slate-200'
                }`}
              >
                {pestoPrepareState === 'loading' ? (
                  <span className="inline-flex items-center justify-center gap-2">
                    <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    {copy.micEnginePreparing}
                  </span>
                ) : copy.micTest}
              </button>
            )}
            {pestoPrepareState === 'error' ? (
              <p className="text-center text-sm text-rose-300">{copy.micEngineFailed}</p>
            ) : null}
            {micStatus && micTestPhase !== 'done' ? (
              <p className="text-center text-sm text-slate-200">{micStatus}</p>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          disabled={!canStart}
          onClick={() => {
            void beginPlay();
          }}
          className={`min-h-11 w-full rounded-xl px-4 py-3 text-sm font-bold ${
            canStart
              ? 'bg-emerald-600 text-white hover:bg-emerald-500'
              : 'bg-slate-700 text-slate-300'
          }`}
        >
          {inputMethod === 'voice' && !canStart ? (
            <span className="inline-flex items-center justify-center gap-2">
              <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M10 2a4 4 0 0 0-4 4v2H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-1V6a4 4 0 0 0-4-4Zm-2 6V6a2 2 0 1 1 4 0v2H8Z"
                />
              </svg>
              {copy.startLocked}
            </span>
          ) : copy.start}
        </button>
      </div>
    </div>
  );
};

export default EmbedDoSolPage;
