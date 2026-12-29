import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, vi } from 'vitest';
import { VoiceEchoCancellationControl } from '../VoiceEchoCancellationControl';
import { VoiceInputChannelControl } from '../VoiceInputChannelControl';
import { VoiceRecognitionSensitivityControl } from '../VoiceRecognitionSensitivityControl';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import { useGameStore } from '@/stores/gameStore';

const { connect, disconnect, setSensitivity } = vi.hoisted(() => ({
  connect: vi.fn().mockResolvedValue(true),
  disconnect: vi.fn().mockResolvedValue(undefined),
  setSensitivity: vi.fn(),
}));

vi.mock('@/utils/pitchInput/gameVoiceInput', () => ({
  GameVoiceInput: class {
    connect = connect;

    disconnect = disconnect;

    setExpectedPitchClassMask = vi.fn();

    setInstrumentFamily = vi.fn();

    setLowRegister = vi.fn();

    setSensitivity = setSensitivity;
  },
}));
vi.mock('@/utils/pitchInput/voiceMicrophoneSupport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/pitchInput/voiceMicrophoneSupport')>();
  return {
    ...actual,
    isVoiceMicrophoneSupported: () => true,
    voiceMicrophoneConstraints: () => ({}),
  };
});
vi.mock('@/utils/MidiController', () => ({
  updateGlobalVolume: vi.fn(),
  MIDIController: class {
    setConnectionChangeCallback() {}
    setKeyHighlightCallback() {}
    initialize() {}
    disconnect() {}
    destroy() {}
  },
}));
vi.mock('@/utils/ensureBattlePianoAudio', () => ({ ensureBattlePianoAudio: async () => undefined }));
vi.mock('@/utils/iosbridge', () => ({ isIOSWebView: () => false }));

const InputSession = () => {
  useStandaloneNoteInput({ onNoteOn: () => undefined });
  return <><VoiceEchoCancellationControl isEnglishCopy={false} /><VoiceInputChannelControl isEnglishCopy={false} /></>;
};

describe('VoiceEchoCancellationControl with a microphone session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.getState().resetSettings();
    useGameStore.getState().updateSettings({ inputMethod: 'voice', selectedAudioDevice: 'external-mic' });
  });

  afterEach(() => {
    cleanup();
    useGameStore.getState().resetSettings();
  });

  it('reconnects with OFF and ON, retains the selection on remount, and does not reconnect for volume changes', async () => {
    const view = render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', true, 1, 3, 'chord'));
    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: 'エコーキャンセル' }));
    });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', false, 1, 3, 'chord'));
    expect(connect).toHaveBeenCalledTimes(2);
    expect(useGameStore.getState().settings.voiceEchoCancellation).toBe(false);
    await act(async () => {
      useGameStore.getState().updateSettings({ midiVolume: 0.4 });
    });
    expect(connect).toHaveBeenCalledTimes(2);
    view.unmount();
    expect(disconnect).toHaveBeenCalled();
    render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(3));
    expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', false, 1, 3, 'chord');
    expect(screen.getByRole('checkbox', { name: 'エコーキャンセル' })).not.toBeChecked();
    await act(async () => {
      fireEvent.click(screen.getByRole('checkbox', { name: 'エコーキャンセル' }));
    });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', true, 1, 3, 'chord'));
    expect(connect).toHaveBeenCalledTimes(4);
  });

  it('reconnects on channel selection and keeps Input 2 on remount', async () => {
    const view = render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', true, 1, 3, 'chord'));
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'マイク入力チャンネル' }), { target: { value: '2' } });
    });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', true, 2, 3, 'chord'));
    expect(connect).toHaveBeenCalledTimes(2);
    view.unmount();
    render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(3));
    expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', true, 2, 3, 'chord');
    expect(screen.getByRole('combobox', { name: 'マイク入力チャンネル' })).toHaveValue('2');
  });

  it('updates recognition sensitivity without reconnecting the microphone', async () => {
    const SessionWithSensitivity = () => {
      useStandaloneNoteInput({ onNoteOn: () => undefined });
      return <VoiceRecognitionSensitivityControl isEnglishCopy={false} />;
    };
    render(<SessionWithSensitivity />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    await act(async () => {
      fireEvent.change(screen.getByRole('slider', { name: '認識感度' }), { target: { value: '5' } });
    });
    expect(useGameStore.getState().settings.voiceSensitivity).toBe(5);
    expect(setSensitivity).toHaveBeenCalledWith(5);
    expect(connect).toHaveBeenCalledTimes(1);
  });
});
