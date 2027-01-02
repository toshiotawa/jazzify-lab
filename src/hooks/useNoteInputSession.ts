import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PIXINotesRendererInstance } from '@/components/piano/PIXINotesRenderer';
import { useGameStore } from '@/stores/gameStore';
import { MIDIController, updateGlobalVolume } from '@/utils/MidiController';
import type { GameVoiceInput } from '@/utils/pitchInput/gameVoiceInput';
import { isVoiceMicrophoneSupported } from '@/utils/pitchInput/voiceMicrophoneSupport';
import { updateVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { normalizeVoiceRecognitionMode } from '@/utils/pitchInput/voiceRecognitionMode';
import {
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import { ensureBattlePianoAudio } from '@/utils/ensureBattlePianoAudio';
import { ensureSurvivalBattleAudio } from '@/utils/ensureSurvivalBattleAudio';
import { isIOSWebView } from '@/utils/iosbridge';

export type GameMidiAudioProfile = 'survival' | 'battle';

interface NoteInputSessionOptions {
  readonly enabled?: boolean;
}

export type NoteInputBindings = {
  registerNoteHandler: (handler: (note: number, domTimeStampMs?: number) => void) => () => void;
  registerNoteOffHandler: (handler: (note: number) => void) => () => void;
  registerKeyHighlightHandler: (handler: (note: number, active: boolean) => void) => () => void;
  registerKeyHighlightTarget: (getRenderer: () => PIXINotesRendererInstance | null) => () => void;
  isInputConnected: boolean;
  isInputInitialized: boolean;
  /** @deprecated use isInputConnected */
  isMidiConnected: boolean;
  /** @deprecated use isInputInitialized */
  isMidiInitialized: boolean;
  getMidiController: () => MIDIController | null;
  prepareBattleAudio: () => Promise<void>;
  setExpectedPitchCandidates: (candidates: ExpectedPitchCandidates) => void;
};

export type GameMidiBindings = NoteInputBindings;

const initBattleAudio = async (): Promise<void> => {
  const { soundEffectVolume, rootSoundVolume, midiVolume } = useGameStore.getState().settings;
  await ensureBattlePianoAudio({
    midiVolume: midiVolume ?? 0.8,
    soundEffectVolume: soundEffectVolume ?? 0.8,
    rootSoundVolume: rootSoundVolume ?? 0.7,
  });
};

export const useNoteInputSession = (
  audioProfile: GameMidiAudioProfile,
  options?: NoteInputSessionOptions,
): NoteInputBindings => {
  const enabled = options?.enabled ?? true;
  const settings = useGameStore((state) => state.settings);
  const voiceEchoCancellation = useGameStore((state) => state.voiceEchoCancellation);
  const [isInputConnected, setIsInputConnected] = useState(false);
  const [isInputInitialized, setIsInputInitialized] = useState(false);
  const midiControllerRef = useRef<MIDIController | null>(null);
  const polyRef = useRef<GameVoiceInput | null>(null);
  const expectedPitchCandidatesRef = useRef<ExpectedPitchCandidates>(EMPTY_EXPECTED_PITCH_CANDIDATES);
  const activeVoiceKeyRef = useRef<string | null>(null);
  const initPromiseRef = useRef<Promise<void> | null>(null);
  const noteHandlerRef = useRef<(note: number, domTimeStampMs?: number) => void>(() => undefined);
  const noteOffHandlerRef = useRef<(note: number) => void>(() => undefined);
  const keyHighlightHandlerRef = useRef<(note: number, active: boolean) => void>(() => undefined);

  useEffect(() => {
    const midiController = new MIDIController({
      // ハイライトは setKeyHighlightCallback 経由で on/off 両方が届くため、ここでは呼ばない
      onNoteOn: (note: number, _velocity?: number, domTimeStampMs?: number) => {
        noteHandlerRef.current(note, domTimeStampMs);
      },
      onNoteOff: (note: number) => {
        noteOffHandlerRef.current(note);
      },
      playMidiSound: true,
    });
    midiController.setConnectionChangeCallback((connected) => {
      if (useGameStore.getState().settings.inputMethod === 'midi') {
        setIsInputConnected(connected);
      }
    });
    midiController.setKeyHighlightCallback((note, active) => {
      keyHighlightHandlerRef.current(note, active);
    });
    midiControllerRef.current = midiController;

    if (audioProfile === 'battle') {
      const initPromise = (async () => {
        try {
          await initBattleAudio();
          if (!isIOSWebView()) {
            await midiController.initialize();
          }
          setIsInputInitialized(true);
        } catch {
          setIsInputInitialized(true);
        }
      })();
      initPromiseRef.current = initPromise;
    }

    return () => {
      void midiController.destroy();
      void polyRef.current?.disconnect();
      midiControllerRef.current = null;
      polyRef.current = null;
      activeVoiceKeyRef.current = null;
      initPromiseRef.current = null;
      setIsInputInitialized(false);
      setIsInputConnected(false);
    };
  }, [audioProfile]);

  const prepareBattleAudio = useCallback(async (): Promise<void> => {
    if (audioProfile === 'battle') {
      if (initPromiseRef.current) {
        await initPromiseRef.current;
      }
      return;
    }

    if (initPromiseRef.current) {
      return initPromiseRef.current;
    }

    const controller = midiControllerRef.current;
    const initPromise = (async () => {
      try {
        await ensureSurvivalBattleAudio();
        if (controller && !isIOSWebView()) {
          await controller.initialize();
        }
        setIsInputInitialized(true);
      } catch {
        setIsInputInitialized(true);
      }
    })();
    initPromiseRef.current = initPromise;
    return initPromise;
  }, [audioProfile]);

  const recognitionMode = normalizeVoiceRecognitionMode(settings.voiceRecognitionMode);

  useEffect(() => {
    if (!enabled || settings.inputMethod !== 'voice' || recognitionMode !== 'single') {
      return;
    }
    let cancelled = false;
    void import('@/utils/PitchInputController')
      .then((mod) => {
        if (cancelled) return;
        const controller = mod.PitchInputController;
        if (typeof controller?.prepareSharedPestoWorker === 'function') {
          void controller.prepareSharedPestoWorker().catch(() => undefined);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [enabled, settings.inputMethod, recognitionMode]);

  useEffect(() => {
    let cancelled = false;
    const connect = async () => {
      const midi = midiControllerRef.current;
      if (!midi) return;

      if (!enabled) {
        midi.disconnect();
        activeVoiceKeyRef.current = null;
        await polyRef.current?.disconnect();
        if (!cancelled) setIsInputConnected(false);
        return;
      }

      if (initPromiseRef.current) {
        await initPromiseRef.current;
      }
      if (cancelled) return;

      if (settings.inputMethod === 'voice') {
        midi.disconnect();
        if (!isVoiceMicrophoneSupported()) {
          activeVoiceKeyRef.current = null;
          setIsInputConnected(false);
          return;
        }
        const latestState = useGameStore.getState();
        const latest = latestState.settings;
        const deviceId = latest.selectedAudioDevice && latest.selectedAudioDevice !== 'default'
          ? latest.selectedAudioDevice
          : undefined;
        const inputChannel = latest.voiceInputChannel ?? 1;
        const recognitionMode = normalizeVoiceRecognitionMode(latest.voiceRecognitionMode);
        const lowRegister = Boolean(latest.voiceLowRegister);
        const echoCancellation = latestState.voiceEchoCancellation;
        const voiceKey = `${deviceId ?? ''}|${inputChannel}|${recognitionMode}|${lowRegister ? 1 : 0}|${echoCancellation ? 1 : 0}`;
        if (activeVoiceKeyRef.current === voiceKey && polyRef.current) {
          return;
        }
        const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
        if (cancelled) return;
        const poly = polyRef.current ?? new GameVoiceInput();
        polyRef.current = poly;
        activeVoiceKeyRef.current = voiceKey;
        updateVoiceInputRuntimeStatus({ noteHeard: false });
        poly.setLowRegister(lowRegister);
        poly.setExpectedPitchCandidates(expectedPitchCandidatesRef.current);
        const ok = await poly.connect({
          onNoteOn: (note, domTimeStampMs) => {
            updateVoiceInputRuntimeStatus({ noteHeard: true });
            noteHandlerRef.current(note, domTimeStampMs);
            keyHighlightHandlerRef.current(note, true);
          },
          onNoteOff: (note) => {
            noteOffHandlerRef.current(note);
            keyHighlightHandlerRef.current(note, false);
          },
          onConnectionChange: (connected) => {
            if (useGameStore.getState().settings.inputMethod === 'voice') {
              setIsInputConnected(connected);
            }
          },
        }, deviceId, inputChannel, latest.voiceSensitivity ?? 3, recognitionMode, echoCancellation);
        if (!ok && activeVoiceKeyRef.current === voiceKey) {
          activeVoiceKeyRef.current = null;
        }
        if (!cancelled) setIsInputConnected(ok);
        return;
      }

      activeVoiceKeyRef.current = null;
      await polyRef.current?.disconnect();
      const deviceId = settings.selectedMidiDevice;
      if (deviceId) {
        await midi.connectDevice(deviceId);
      } else {
        midi.disconnect();
      }
    };
    void connect();
    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    settings.selectedMidiDevice,
    settings.selectedAudioDevice,
    settings.voiceInputChannel,
    settings.voiceRecognitionMode,
    settings.voiceLowRegister,
    settings.inputMethod,
    isInputInitialized,
    voiceEchoCancellation,
  ]);

  useEffect(() => {
    if (settings.inputMethod !== 'voice') return;
    polyRef.current?.setSensitivity(settings.voiceSensitivity ?? 3);
  }, [settings.inputMethod, settings.voiceSensitivity]);

  useEffect(() => {
    updateGlobalVolume(settings.midiVolume ?? 0.8);
    midiControllerRef.current?.updateVolume(settings.midiVolume ?? 0.8);
  }, [settings.midiVolume]);

  const registerNoteHandler = useCallback((handler: (note: number, domTimeStampMs?: number) => void) => {
    noteHandlerRef.current = handler;
    return () => {
      if (noteHandlerRef.current === handler) {
        noteHandlerRef.current = () => undefined;
      }
    };
  }, []);

  const registerNoteOffHandler = useCallback((handler: (note: number) => void) => {
    noteOffHandlerRef.current = handler;
    return () => {
      if (noteOffHandlerRef.current === handler) {
        noteOffHandlerRef.current = () => undefined;
      }
    };
  }, []);

  const registerKeyHighlightHandler = useCallback(
    (handler: (note: number, active: boolean) => void) => {
      keyHighlightHandlerRef.current = handler;
      return () => {
        if (keyHighlightHandlerRef.current === handler) {
          keyHighlightHandlerRef.current = () => undefined;
        }
      };
    },
    [],
  );

  const registerKeyHighlightTarget = useCallback(
    (getRenderer: () => PIXINotesRendererInstance | null) => {
      const handler = (note: number, active: boolean) => {
        getRenderer()?.highlightKey(note, active);
      };
      keyHighlightHandlerRef.current = handler;
      return () => {
        if (keyHighlightHandlerRef.current === handler) {
          keyHighlightHandlerRef.current = () => undefined;
        }
      };
    },
    [],
  );

  const getMidiController = useCallback(() => midiControllerRef.current, []);

  const setExpectedPitchCandidates = useCallback((candidates: ExpectedPitchCandidates) => {
    expectedPitchCandidatesRef.current = candidates;
    polyRef.current?.setExpectedPitchCandidates(candidates);
  }, []);

  return useMemo(
    () => ({
      registerNoteHandler,
      registerNoteOffHandler,
      registerKeyHighlightHandler,
      registerKeyHighlightTarget,
      isInputConnected,
      isInputInitialized,
      isMidiConnected: isInputConnected,
      isMidiInitialized: isInputInitialized,
      getMidiController,
      prepareBattleAudio,
      setExpectedPitchCandidates,
    }),
    [
      registerNoteHandler,
      registerNoteOffHandler,
      registerKeyHighlightHandler,
      registerKeyHighlightTarget,
      isInputConnected,
      isInputInitialized,
      getMidiController,
      prepareBattleAudio,
      setExpectedPitchCandidates,
    ],
  );
};
