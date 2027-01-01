import { act, renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import { getVoiceInputRuntimeStatus, resetVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { useGameStore } from '@/stores/gameStore';

const voiceMocks = vi.hoisted(() => ({
  connect: vi.fn().mockResolvedValue(true),
  disconnect: vi.fn().mockResolvedValue(undefined),
  setSensitivity: vi.fn(),
  setExpectedPitchCandidates: vi.fn(),
  setInstrumentFamily: vi.fn(),
  setLowRegister: vi.fn(),
}));

const controllerMocks = vi.hoisted(() => ({
  prepareSharedPestoWorker: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('@/utils/pitchInput/gameVoiceInput', () => ({
  GameVoiceInput: class {
    connect = voiceMocks.connect;
    disconnect = voiceMocks.disconnect;
    setSensitivity = voiceMocks.setSensitivity;
    setExpectedPitchCandidates = voiceMocks.setExpectedPitchCandidates;
    setInstrumentFamily = voiceMocks.setInstrumentFamily;
    setLowRegister = voiceMocks.setLowRegister;
  },
}));

vi.mock('@/utils/PitchInputController', () => ({
  PitchInputController: {
    prepareSharedPestoWorker: controllerMocks.prepareSharedPestoWorker,
  },
}));

vi.mock('@/utils/pitchInput/voiceMicrophoneSupport', () => ({
  isVoiceMicrophoneSupported: () => true,
}));

const ensureBattlePianoAudioMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));

vi.mock('@/utils/ensureBattlePianoAudio', () => ({
  ensureBattlePianoAudio: ensureBattlePianoAudioMock,
}));

vi.mock('@/utils/MidiController', () => ({
  MIDIController: class {
    setConnectionChangeCallback() {}
    setKeyHighlightCallback() {}
    initialize = vi.fn().mockResolvedValue(undefined);
    disconnect = vi.fn();
    destroy = vi.fn().mockResolvedValue(undefined);
    connectDevice = vi.fn().mockResolvedValue(true);
  },
  updateGlobalVolume: vi.fn(),
}));

describe('useStandaloneNoteInput imperative expectedPitchCandidates', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetVoiceInputRuntimeStatus();
    useGameStore.getState().resetSettings();
    useGameStore.setState((state) => ({
      settings: {
        ...state.settings,
        inputMethod: 'voice',
        voiceRecognitionMode: 'single',
        selectedAudioDevice: 'default',
        voiceInputChannel: 1,
      },
    }));
  });

  it('prewarms shared worker, updates without rerendering, forwards all 3 fields, and resends on reconnect', async () => {
    let renderCount = 0;
    const { result, rerender } = renderHook(
      ({ deviceId }: { deviceId: string | null }) => {
        renderCount += 1;
        return useStandaloneNoteInput({
          onNoteOn: vi.fn(),
          inputMethod: 'voice',
          voiceRecognitionModeOverride: 'single',
          audioDeviceIdOverride: deviceId,
        });
      },
      { initialProps: { deviceId: 'mic-1' as string | null } },
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await waitFor(() => {
      expect(controllerMocks.prepareSharedPestoWorker).toHaveBeenCalledTimes(1);
    });
    const rendersBeforeUpdate = renderCount;
    voiceMocks.setExpectedPitchCandidates.mockClear();

    const next = { pitchClassMask: 1 << 4, midis: [64], repeatPitchClassMask: 1 << 4 };
    act(() => {
      result.current.setExpectedPitchCandidates(next);
    });
    expect(renderCount).toBe(rendersBeforeUpdate);
    expect(voiceMocks.setExpectedPitchCandidates).toHaveBeenCalledTimes(1);
    expect(voiceMocks.setExpectedPitchCandidates).toHaveBeenCalledWith(next);

    // Duplicate update is skipped.
    act(() => {
      result.current.setExpectedPitchCandidates({ ...next, midis: [64] });
    });
    expect(voiceMocks.setExpectedPitchCandidates).toHaveBeenCalledTimes(1);

    // Reconnect resends the latest imperative candidates.
    voiceMocks.setExpectedPitchCandidates.mockClear();
    rerender({ deviceId: 'mic-2' });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(voiceMocks.setExpectedPitchCandidates).toHaveBeenCalledWith(next);
  });

  it('decides at unmount whether the microphone stream is handed over', async () => {
    let retain = false;
    const mount = async (): Promise<() => void> => {
      const { unmount } = renderHook(() => useStandaloneNoteInput({
        onNoteOn: vi.fn(),
        inputMethod: 'voice',
        shouldRetainVoiceStream: () => retain,
      }));
      await waitFor(() => expect(voiceMocks.connect).toHaveBeenCalled());
      voiceMocks.connect.mockClear();
      return unmount;
    };

    (await mount())();
    expect(voiceMocks.disconnect).toHaveBeenLastCalledWith({ retainStream: false });

    const unmount = await mount();
    retain = true;
    unmount();
    expect(voiceMocks.disconnect).toHaveBeenLastCalledWith({ retainStream: true });
  });

  it('skips ensureBattlePianoAudio in voice mode and runs it in midi mode with playMidiSound', async () => {
    const { rerender } = renderHook(
      ({ inputMethod, playMidiSound }: { inputMethod: 'voice' | 'midi' | 'touch'; playMidiSound: boolean }) => (
        useStandaloneNoteInput({
          onNoteOn: vi.fn(),
          inputMethod,
          playMidiSound,
        })
      ),
      { initialProps: { inputMethod: 'voice' as 'voice' | 'midi' | 'touch', playMidiSound: true } },
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ensureBattlePianoAudioMock).not.toHaveBeenCalled();

    rerender({ inputMethod: 'touch', playMidiSound: true });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ensureBattlePianoAudioMock).not.toHaveBeenCalled();

    rerender({ inputMethod: 'midi', playMidiSound: false });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(ensureBattlePianoAudioMock).not.toHaveBeenCalled();

    rerender({ inputMethod: 'midi', playMidiSound: true });
    await waitFor(() => {
      expect(ensureBattlePianoAudioMock).toHaveBeenCalledTimes(1);
    });
  });

  it('treats a connected microphone as waiting until the first note arrives', async () => {
    voiceMocks.connect.mockImplementationOnce(async (callbacks: { onNoteOn: (note: number) => void; onConnectionChange?: (connected: boolean) => void }) => {
      callbacks.onConnectionChange?.(true);
      callbacks.onNoteOn(60);
      return true;
    });
    renderHook(() => useStandaloneNoteInput({
      onNoteOn: vi.fn(),
      inputMethod: 'voice',
    }));
    await waitFor(() => expect(getVoiceInputRuntimeStatus().noteHeard).toBe(true));
  });

  it('reconnects the microphone when speaker echo cancellation changes', async () => {
    renderHook(() => useStandaloneNoteInput({
      onNoteOn: vi.fn(),
      inputMethod: 'voice',
    }));
    await waitFor(() => expect(voiceMocks.connect).toHaveBeenCalledTimes(1));
    expect(voiceMocks.connect).toHaveBeenLastCalledWith(
      expect.any(Object), undefined, 1, 3, 'single', false,
    );

    act(() => {
      useGameStore.getState().setVoiceEchoCancellation(true);
    });
    await waitFor(() => expect(voiceMocks.connect).toHaveBeenCalledTimes(2));
    expect(voiceMocks.connect).toHaveBeenLastCalledWith(
      expect.any(Object), undefined, 1, 3, 'single', true,
    );
  });

  it('hears the first note again after a chord-mode reconnect', async () => {
    useGameStore.setState((state) => ({
      settings: {
        ...state.settings,
        voiceRecognitionMode: 'chord',
      },
    }));
    let latestCallbacks: { onNoteOn: (note: number) => void; onConnectionChange?: (connected: boolean) => void } | null = null;
    voiceMocks.connect.mockImplementation(async (callbacks: { onNoteOn: (note: number) => void; onConnectionChange?: (connected: boolean) => void }) => {
      latestCallbacks = callbacks;
      callbacks.onConnectionChange?.(true);
      return true;
    });
    renderHook(() => useStandaloneNoteInput({
      onNoteOn: vi.fn(),
      inputMethod: 'voice',
    }));
    await waitFor(() => expect(voiceMocks.connect).toHaveBeenCalledTimes(1));
    expect(getVoiceInputRuntimeStatus().noteHeard).toBe(false);

    act(() => {
      useGameStore.getState().setVoiceEchoCancellation(true);
    });
    await waitFor(() => expect(voiceMocks.connect).toHaveBeenCalledTimes(2));
    expect(voiceMocks.connect).toHaveBeenLastCalledWith(
      expect.any(Object), undefined, 1, 3, 'chord', true,
    );
    expect(getVoiceInputRuntimeStatus().noteHeard).toBe(false);
    act(() => {
      latestCallbacks?.onNoteOn(64);
    });
    expect(getVoiceInputRuntimeStatus().noteHeard).toBe(true);
  });
});
