import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { MidiDeviceSelector } from '@/components/ui/MidiDeviceManager';
import { VoiceOutputRouteControl } from '@/components/ui/VoiceOutputRouteControl';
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
import type { GameVoiceInput, HeadphoneTrial } from '@/utils/pitchInput/gameVoiceInput';
import { resolvePolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import {
  DEFAULT_VOICE_OUTPUT_ROUTE,
  type VoiceOutputRoute,
} from '@/utils/voiceOutputRoute';
import { DEFAULT_AVATAR_URL } from '@/utils/constants';

const LazyOsmdScreen = React.lazy(
  () => import('@/components/earTraining/EarTrainingChordOSMDScreen'),
);

type EmbedPhase = 'setup' | 'play' | 'great' | 'talk' | 'result';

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
  const [voiceSensitivity, setVoiceSensitivity] = useState(3);
  const [voiceOutputRoute, setVoiceOutputRoute] = useState<VoiceOutputRoute>(
    DEFAULT_VOICE_OUTPUT_ROUTE,
  );
  const [trialEngine, setTrialEngine] = useState<HeadphoneTrial>('pesto');
  const headphoneTrial = embedFrom === 'lp' && inputMethod === 'voice' && voiceOutputRoute === 'headphones'
    ? trialEngine : undefined;
  const micGeneration = useRef(0);
  const [detectedConcertMidi, setDetectedConcertMidi] = useState<number | null>(null);
  const [scorePercent, setScorePercent] = useState(0);
  const [talkIndex, setTalkIndex] = useState(0);
  const [playKey, setPlayKey] = useState(0);
  const polyRef = useRef<GameVoiceInput | null>(null);
  const midiCheckRef = useRef<MIDIController | null>(null);
  const greatTimerRef = useRef<number | null>(null);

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
    setPhase('setup');
  }, [clearGreatTimer]);

  useEffect(() => installDvhViewport(), []);

  useEffect(() => () => {
    clearGreatTimer();
    micGeneration.current += 1;
    void polyRef.current?.disconnect();
    void midiCheckRef.current?.destroy();
  }, [clearGreatTimer]);

  const stopMicCheck = useCallback(async () => {
    micGeneration.current += 1;
    const poly = polyRef.current;
    polyRef.current = null;
    setDetectedConcertMidi(null);
    if (poly) {
      await poly.disconnect();
    }
  }, []);

  const stopMidiCheck = useCallback(async () => {
    const midi = midiCheckRef.current;
    midiCheckRef.current = null;
    if (midi) {
      await midi.destroy();
    }
  }, []);

  const resetMicCheck = (): void => {
    setMicReady(false);
    setMicStatus(null);
    void stopMicCheck();
  };

  const startMicCheck = useCallback(async () => {
    markAudioUserInteraction();
    setMicReady(false);
    setMicStatus(copy.micPrompt);
    if (!isVoiceMicrophoneSupported()) {
      setMicStatus(copy.micFailed);
      return;
    }
    const stopping = stopMicCheck();
    const generation = micGeneration.current;
    await stopping;
    const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
    if (generation !== micGeneration.current) return;
    const poly = new GameVoiceInput();
    polyRef.current = poly;
    poly.setLowRegister(isLowRegisterNotationInstrument(instrumentId));
    const ok = await poly.connect({
      onNoteOn: (note) => {
        if (generation !== micGeneration.current) return;
        setDetectedConcertMidi(note);
        setMicReady(true);
        setMicStatus(copy.micHeard);
      },
      onNoteOff: () => undefined,
    }, undefined, !headphoneTrial, 1, voiceSensitivity, headphoneTrial === 'signalsmith' ? 'signalsmith' : 'single');
    if (generation !== micGeneration.current) return;
    if (ok) {
      poly.setInstrumentFamily(resolvePolyOnsetInstrumentFamily(instrumentId));
    } else {
      setMicStatus(copy.micFailed);
    }
  }, [
    copy.micFailed,
    copy.micHeard,
    copy.micPrompt,
    headphoneTrial,
    instrumentId,
    stopMicCheck,
    voiceSensitivity,
  ]);

  useEffect(() => {
    polyRef.current?.setSensitivity(voiceSensitivity);
  }, [voiceSensitivity]);

  useEffect(() => {
    polyRef.current?.setInstrumentFamily(resolvePolyOnsetInstrumentFamily(instrumentId));
    polyRef.current?.setLowRegister(isLowRegisterNotationInstrument(instrumentId));
  }, [instrumentId]);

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
    await stopMicCheck();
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
        voiceOutputRoute,
        voiceRecognitionMode: 'single',
        headphoneTrial,
        voiceLowRegister: isLowRegisterNotationInstrument(instrumentId),
      },
    }),
    [
      handleSceneComplete,
      headphoneTrial,
      inputMethod,
      instrumentId,
      isEnglishCopy,
      locale,
      midiDeviceId,
      returnToSetup,
      voiceOutputRoute,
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
              setMidiReady(false);
              setMidiStatus(null);
              void stopMicCheck();
              void stopMidiCheck();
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
              void stopMicCheck();
            }}
            className={`min-h-11 flex-1 rounded-lg px-4 py-2 text-sm font-medium ${
              inputMethod === 'midi' ? 'bg-blue-600 text-white' : 'bg-gray-700 text-gray-300'
            }`}
          >
            {copy.inputMidi}
          </button>
        </div>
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
            <VoiceOutputRouteControl
              isEnglishCopy={isEnglishCopy}
              locale={locale}
              value={voiceOutputRoute}
              onChange={(route) => {
                if (route === voiceOutputRoute) return;
                if (embedFrom === 'lp') resetMicCheck();
                setVoiceOutputRoute(route);
              }}
            />
            {headphoneTrial && (
              <fieldset className="space-y-1">
                <legend className="text-sm text-purple-200">{tCommon('voice.recognitionMode')}</legend>
                <div className="flex gap-2">
                  {(['pesto', 'signalsmith'] satisfies HeadphoneTrial[]).map((engine) => (
                    <button
                      key={engine}
                      type="button"
                      aria-pressed={trialEngine === engine}
                      className={`min-h-11 flex-1 rounded-lg px-2 text-sm font-medium ${
                        trialEngine === engine ? 'bg-purple-600 text-white' : 'bg-gray-700 text-gray-300'
                      }`}
                      onClick={() => {
                        if (trialEngine === engine) return;
                        resetMicCheck();
                        setTrialEngine(engine);
                      }}
                    >
                      {engine === 'pesto' ? 'PESTO' : 'Signalsmith β'}
                    </button>
                  ))}
                </div>
              </fieldset>
            )}
            <button
              type="button"
              onClick={() => {
                void startMicCheck();
              }}
              className="min-h-11 w-full rounded-xl bg-slate-700 px-4 py-3 text-sm font-bold hover:bg-slate-600"
            >
              {copy.micCheck}
            </button>
            {micStatus ? <p className="text-center text-sm text-slate-200">{micStatus}</p> : null}
            {detectedNoteNames ? (
              <p className="text-center text-sm text-slate-100">
                {tCommon('voice.detectedNote')}
                {': '}
                {detectedNoteNames.written
                  ? `${tCommon('voice.detectedConcert', { note: detectedNoteNames.concert })} / ${tCommon('voice.detectedWritten', { note: detectedNoteNames.written })}`
                  : detectedNoteNames.concert}
              </p>
            ) : null}
          </div>
        ) : null}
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
        <button
          type="button"
          disabled={!canStart}
          onClick={() => {
            void beginPlay();
          }}
          className="min-h-11 w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-bold text-white hover:bg-emerald-500 disabled:cursor-default disabled:opacity-45"
        >
          {copy.start}
        </button>
      </div>
    </div>
  );
};

export default EmbedDoSolPage;
