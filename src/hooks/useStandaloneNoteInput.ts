/**
 * 画面内で MIDIController を直接持つ耳コピ等向けの入力セッション。
 * 音声は設定の単音（PESTO）または和音（PitchPlease）で note on/off にする。
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { useGameStore } from '@/stores/gameStore';
import type { InputMethod } from '@/types';
import { MIDIController, updateGlobalVolume } from '@/utils/MidiController';
import { ensureBattlePianoAudio } from '@/utils/ensureBattlePianoAudio';
import { isIOSWebView } from '@/utils/iosbridge';
import { midiToNoteName } from '@/utils/musicXmlOrnamentExpander';
import { isVoiceMicrophoneSupported } from '@/utils/pitchInput/voiceMicrophoneSupport';
import { updateVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
import type { GameVoiceInput } from '@/utils/pitchInput/gameVoiceInput';
import type { PolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import {
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  expectedPitchCandidatesEqual,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import {
  normalizeVoiceRecognitionMode,
  type VoiceRecognitionMode,
} from '@/utils/pitchInput/voiceRecognitionMode';

export type StandaloneInputConnectionStatus =
  | 'idle'
  | 'requesting'
  | 'preparing'
  | 'ready'
  | 'disconnected'
  | 'error';

interface UseStandaloneNoteInputOptions {
  onNoteOn: (note: number, domTimeStampMs?: number) => void;
  onNoteOff?: (note: number) => void;
  onKeyHighlight?: (note: number, active: boolean) => void;
  playMidiSound?: boolean;
  masterVolume?: number;
  enabled?: boolean;
  inputMethod?: InputMethod;
  /** 指定時は gameStore の MIDI デバイスを使わない。undefined はストア参照。 */
  midiDeviceIdOverride?: string | null;
  /** 譜面が待つ期待音。PESTO には実音と同音待ちも渡す。 */
  expectedPitchCandidates?: ExpectedPitchCandidates;
  /** true のときだけ検出音名ラベルを React state に反映する（チュートリアル入力設定など）。 */
  trackDetectedNoteLabel?: boolean;
  /** 指定時は gameStore の感度を使わない。 */
  voiceSensitivityOverride?: number;
  /** 指定時はピアノ既定の再発音判定を楽器ファミリー向けに切り替える。 */
  instrumentFamily?: PolyOnsetInstrumentFamily;
  /** 指定時は gameStore の単音/和音設定を使わない。 */
  voiceRecognitionModeOverride?: VoiceRecognitionMode;
  /** 指定時は gameStore の低音読み取りを使わない。 */
  voiceLowRegisterOverride?: boolean;
  /** 指定時は gameStore のマイクを使わない。undefined はストア参照。 */
  audioDeviceIdOverride?: string | null;
  /** 指定時は gameStore の入力チャンネルを使わない。 */
  voiceInputChannelOverride?: number;
  /** 指定時は gameStore のエコーキャンセルを使わない。 */
  voiceEchoCancellationOverride?: boolean;
  /** アンマウント時に true を返すと、マイクを止めずに次の接続へ引き継ぐ。解放は呼び出し側が行う。 */
  shouldRetainVoiceStream?: () => boolean;
}

interface UseStandaloneNoteInputResult {
  readonly isConnected: boolean;
  readonly connectionStatus: StandaloneInputConnectionStatus;
  readonly detectedNoteLabel: string | null;
  readonly setExpectedPitchCandidates: (candidates: ExpectedPitchCandidates) => void;
}

export const useStandaloneNoteInput = ({
  onNoteOn,
  onNoteOff,
  onKeyHighlight,
  playMidiSound = true,
  masterVolume = 1,
  enabled = true,
  inputMethod: inputMethodOverride,
  midiDeviceIdOverride,
  expectedPitchCandidates = EMPTY_EXPECTED_PITCH_CANDIDATES,
  trackDetectedNoteLabel = false,
  voiceSensitivityOverride,
  instrumentFamily = 'piano',
  voiceRecognitionModeOverride,
  voiceLowRegisterOverride,
  audioDeviceIdOverride,
  voiceInputChannelOverride,
  voiceEchoCancellationOverride,
  shouldRetainVoiceStream,
}: UseStandaloneNoteInputOptions): UseStandaloneNoteInputResult => {
  const settings = useGameStore((state) => state.settings);
  const voiceEchoCancellation = useGameStore((state) => state.voiceEchoCancellation);
  const effectiveMethod = inputMethodOverride ?? settings.inputMethod;
  const selectedMidiDevice = midiDeviceIdOverride !== undefined
    ? midiDeviceIdOverride
    : settings.selectedMidiDevice;
  const [isConnected, setIsConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<StandaloneInputConnectionStatus>('idle');
  const [detectedNoteLabel, setDetectedNoteLabel] = useState<string | null>(null);
  const midiRef = useRef<MIDIController | null>(null);
  const polyRef = useRef<GameVoiceInput | null>(null);
  const polyActiveCountRef = useRef(0);
  const onNoteOnRef = useRef(onNoteOn);
  const onNoteOffRef = useRef(onNoteOff);
  const onKeyHighlightRef = useRef(onKeyHighlight);
  const connectGenerationRef = useRef(0);
  const expectedPitchCandidatesRef = useRef(expectedPitchCandidates);
  const masterVolumeRef = useRef(masterVolume);
  const voiceSensitivityOverrideRef = useRef(voiceSensitivityOverride);
  const instrumentFamilyRef = useRef(instrumentFamily);
  const voiceRecognitionModeOverrideRef = useRef(voiceRecognitionModeOverride);
  const voiceLowRegisterOverrideRef = useRef(voiceLowRegisterOverride);
  const shouldRetainVoiceStreamRef = useRef(shouldRetainVoiceStream);
  const voiceEchoCancellationOverrideRef = useRef(voiceEchoCancellationOverride);
  const effectiveRecognitionMode = voiceRecognitionModeOverride
    ?? normalizeVoiceRecognitionMode(settings.voiceRecognitionMode);
  masterVolumeRef.current = masterVolume;
  voiceSensitivityOverrideRef.current = voiceSensitivityOverride;
  instrumentFamilyRef.current = instrumentFamily;
  voiceRecognitionModeOverrideRef.current = voiceRecognitionModeOverride;
  voiceLowRegisterOverrideRef.current = voiceLowRegisterOverride;
  shouldRetainVoiceStreamRef.current = shouldRetainVoiceStream;
  voiceEchoCancellationOverrideRef.current = voiceEchoCancellationOverride;

  useEffect(() => {
    onNoteOnRef.current = onNoteOn;
  }, [onNoteOn]);
  useEffect(() => {
    onNoteOffRef.current = onNoteOff;
  }, [onNoteOff]);
  useEffect(() => {
    onKeyHighlightRef.current = onKeyHighlight;
  }, [onKeyHighlight]);

  useEffect(() => {
    const midi = new MIDIController({
      onNoteOn: (note, _vel, domTimeStampMs) => {
        onNoteOnRef.current(note, domTimeStampMs);
      },
      onNoteOff: (note) => {
        onNoteOffRef.current?.(note);
      },
      playMidiSound,
    });
    midi.setConnectionChangeCallback((connected) => {
      const method = inputMethodOverride ?? useGameStore.getState().settings.inputMethod;
      if (method === 'midi') {
        setIsConnected(connected);
        setConnectionStatus(connected ? 'ready' : 'disconnected');
      }
    });
    midi.setKeyHighlightCallback((note, active) => {
      onKeyHighlightRef.current?.(note, active);
    });
    midiRef.current = midi;

    return () => {
      connectGenerationRef.current += 1;
      void midi.destroy();
      void polyRef.current?.disconnect({
        retainStream: shouldRetainVoiceStreamRef.current?.() ?? false,
      });
      midiRef.current = null;
      polyRef.current = null;
    };
  }, [playMidiSound, inputMethodOverride]);

  useEffect(() => {
    if (!enabled || effectiveMethod !== 'midi') {
      return;
    }
    const midi = midiRef.current;
    if (!midi) {
      return;
    }
    let cancelled = false;
    const initMidi = async (): Promise<void> => {
      try {
        if (playMidiSound) {
          const { midiVolume, soundEffectVolume, rootSoundVolume } = useGameStore.getState().settings;
          await ensureBattlePianoAudio({
            midiVolume: midiVolume * masterVolumeRef.current,
            soundEffectVolume,
            rootSoundVolume,
          });
          if (cancelled) return;
          const latestSettings = useGameStore.getState().settings;
          updateGlobalVolume(latestSettings.midiVolume * masterVolumeRef.current);
        }
        if (!isIOSWebView() && !cancelled) {
          await midi.initialize();
        }
      } catch {
        // MIDI 初期化失敗は無視
      }
    };
    void initMidi();
    return () => {
      cancelled = true;
    };
  }, [enabled, effectiveMethod, playMidiSound]);

  useEffect(() => {
    updateGlobalVolume((settings.midiVolume ?? 0.8) * masterVolume);
  }, [settings.midiVolume, masterVolume]);

  const connect = useCallback(async () => {
    const generation = connectGenerationRef.current + 1;
    connectGenerationRef.current = generation;
    const midi = midiRef.current;
    if (!midi) return;

    if (!enabled || effectiveMethod === 'touch') {
      midi.disconnect();
      await polyRef.current?.disconnect();
      setIsConnected(false);
      setConnectionStatus('idle');
      setDetectedNoteLabel(null);
      return;
    }

    setConnectionStatus('preparing');

    if (effectiveMethod === 'voice') {
      midi.disconnect();
      const { GameVoiceInput } = await import('@/utils/pitchInput/gameVoiceInput');
      if (connectGenerationRef.current !== generation) return;
      const poly = polyRef.current ?? new GameVoiceInput();
      polyRef.current = poly;
      polyActiveCountRef.current = 0;
      if (!isVoiceMicrophoneSupported()) {
        setIsConnected(false);
        setConnectionStatus('error');
        return;
      }
      setConnectionStatus('requesting');
      updateVoiceInputRuntimeStatus({ noteHeard: false });
      const latestState = useGameStore.getState();
      const latest = latestState.settings;
      const selectedDevice = audioDeviceIdOverride !== undefined
        ? audioDeviceIdOverride
        : latest.selectedAudioDevice;
      const deviceId = selectedDevice && selectedDevice !== 'default'
        ? selectedDevice
        : undefined;
      const inputChannel = voiceInputChannelOverride ?? latest.voiceInputChannel ?? 1;
      const echoCancellation = voiceEchoCancellationOverrideRef.current ?? latestState.voiceEchoCancellation;
      poly.setLowRegister(voiceLowRegisterOverrideRef.current ?? Boolean(latest.voiceLowRegister));
      const ok = await poly.connect({
        onNoteOn: (note, domTimeStampMs) => {
          updateVoiceInputRuntimeStatus({ noteHeard: true });
          polyActiveCountRef.current += 1;
          onNoteOnRef.current(note, domTimeStampMs);
          onKeyHighlightRef.current?.(note, true);
          if (trackDetectedNoteLabel) {
            setDetectedNoteLabel(midiToNoteName(note));
          }
        },
        onNoteOff: (note) => {
          polyActiveCountRef.current = Math.max(0, polyActiveCountRef.current - 1);
          onNoteOffRef.current?.(note);
          onKeyHighlightRef.current?.(note, false);
          if (trackDetectedNoteLabel && polyActiveCountRef.current === 0) {
            setDetectedNoteLabel(null);
          }
        },
        onConnectionChange: (connected) => {
          if (connectGenerationRef.current !== generation) return;
          const method = inputMethodOverride ?? useGameStore.getState().settings.inputMethod;
          if (method !== 'voice') return;
          if (!connected) {
            updateVoiceInputRuntimeStatus({ noteHeard: false, connected: false });
          }
          setIsConnected(connected);
          setConnectionStatus((current) => {
            if (!connected && current === 'error') return current;
            return connected ? 'ready' : 'disconnected';
          });
        },
        onError: () => {
          if (connectGenerationRef.current !== generation) return;
          const method = inputMethodOverride ?? useGameStore.getState().settings.inputMethod;
          if (method !== 'voice') return;
          setIsConnected(false);
          setConnectionStatus('error');
        },
      }, deviceId, inputChannel, voiceSensitivityOverrideRef.current ?? latest.voiceSensitivity ?? 3, voiceRecognitionModeOverrideRef.current ?? normalizeVoiceRecognitionMode(latest.voiceRecognitionMode), echoCancellation);
      if (connectGenerationRef.current !== generation) return;
      poly.setExpectedPitchCandidates(expectedPitchCandidatesRef.current);
      poly.setInstrumentFamily(instrumentFamilyRef.current);
      poly.setLowRegister(voiceLowRegisterOverrideRef.current ?? Boolean(latest.voiceLowRegister));
      setIsConnected(ok);
      setConnectionStatus(ok ? 'ready' : 'error');
      return;
    }

    await polyRef.current?.disconnect();
    setDetectedNoteLabel(null);
    if (selectedMidiDevice) {
      const ok = await midi.connectDevice(selectedMidiDevice);
      if (connectGenerationRef.current !== generation) return;
      setIsConnected(Boolean(ok));
      setConnectionStatus(ok ? 'ready' : 'disconnected');
    } else {
      midi.disconnect();
      setIsConnected(false);
      setConnectionStatus('disconnected');
    }
  }, [
    enabled,
    effectiveMethod,
    selectedMidiDevice,
    settings.selectedAudioDevice,
    settings.voiceInputChannel,
    audioDeviceIdOverride,
    voiceInputChannelOverride,
    settings.voiceRecognitionMode,
    settings.voiceLowRegister,
    inputMethodOverride,
    trackDetectedNoteLabel,
    voiceRecognitionModeOverride,
    voiceLowRegisterOverride,
    voiceEchoCancellation,
    voiceEchoCancellationOverride,
  ]);

  useEffect(() => {
    void connect();
  }, [connect]);

  useEffect(() => {
    if (!enabled || effectiveMethod !== 'voice' || effectiveRecognitionMode !== 'single') {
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
  }, [enabled, effectiveMethod, effectiveRecognitionMode]);

  useEffect(() => {
    if (expectedPitchCandidatesEqual(expectedPitchCandidatesRef.current, expectedPitchCandidates)) {
      return;
    }
    expectedPitchCandidatesRef.current = expectedPitchCandidates;
    polyRef.current?.setExpectedPitchCandidates(expectedPitchCandidates);
  }, [expectedPitchCandidates]);

  const setExpectedPitchCandidates = useCallback((candidates: ExpectedPitchCandidates) => {
    if (expectedPitchCandidatesEqual(expectedPitchCandidatesRef.current, candidates)) {
      return;
    }
    expectedPitchCandidatesRef.current = candidates;
    polyRef.current?.setExpectedPitchCandidates(candidates);
  }, []);

  useEffect(() => {
    if (effectiveMethod !== 'voice') return;
    const sensitivity = voiceSensitivityOverride
      ?? useGameStore.getState().settings.voiceSensitivity
      ?? 3;
    polyRef.current?.setSensitivity(sensitivity);
  }, [effectiveMethod, settings.voiceSensitivity, voiceSensitivityOverride]);

  useEffect(() => {
    if (effectiveMethod !== 'voice') return;
    polyRef.current?.setInstrumentFamily(instrumentFamily);
  }, [effectiveMethod, instrumentFamily]);

  useEffect(() => {
    if (effectiveMethod !== 'voice') return;
    polyRef.current?.setLowRegister(
      voiceLowRegisterOverride ?? Boolean(useGameStore.getState().settings.voiceLowRegister),
    );
  }, [effectiveMethod, settings.voiceLowRegister, voiceLowRegisterOverride]);

  return {
    isConnected,
    connectionStatus,
    detectedNoteLabel,
    setExpectedPitchCandidates,
  };
};
