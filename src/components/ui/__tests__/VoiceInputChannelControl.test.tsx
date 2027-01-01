import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, vi } from 'vitest';
import { VoiceInputChannelControl } from '../VoiceInputChannelControl';
import { VoiceRecognitionSensitivityControl } from '../VoiceRecognitionSensitivityControl';
import { useStandaloneNoteInput } from '@/hooks/useStandaloneNoteInput';
import { resetVoiceInputRuntimeStatus, updateVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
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

    setExpectedPitchCandidates = vi.fn();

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
  return <VoiceInputChannelControl isEnglishCopy={false} />;
};

describe('VoiceInputChannelControl with a microphone session', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useGameStore.getState().resetSettings();
    useGameStore.getState().updateSettings({ inputMethod: 'voice', selectedAudioDevice: 'external-mic' });
  });

  afterEach(() => {
    cleanup();
    resetVoiceInputRuntimeStatus();
    useGameStore.getState().resetSettings();
  });

  it('reconnects on channel selection and keeps Input 2 on remount', async () => {
    const view = render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', 1, 3, 'chord', false));
    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'マイク入力チャンネル' }), { target: { value: '2' } });
    });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', 2, 3, 'chord', false));
    expect(connect).toHaveBeenCalledTimes(2);
    view.unmount();
    render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(3));
    expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', 2, 3, 'chord', false);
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

  it('uses the play-session microphone and channel instead of saved settings', async () => {
    const SessionWithOverride = () => {
      useStandaloneNoteInput({
        onNoteOn: () => undefined,
        audioDeviceIdOverride: 'demo-mic',
        voiceInputChannelOverride: 1,
      });
      return null;
    };
    useGameStore.getState().updateSettings({ selectedAudioDevice: 'saved-mic', voiceInputChannel: 2 });
    render(<SessionWithOverride />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'demo-mic', 1, 3, 'chord', false));
  });

  it('reports a rejected echo setting only when the browser confirms it', () => {
    useGameStore.getState().setVoiceEchoCancellation(true);
    updateVoiceInputRuntimeStatus({ connected: true, actualEchoCancellation: null });
    render(<VoiceInputChannelControl isEnglishCopy={false} />);
    expect(screen.queryByText(/エコーキャンセルが適用されていません/)).toBeNull();
    act(() => { updateVoiceInputRuntimeStatus({ actualEchoCancellation: false }); });
    expect(screen.getByText(/エコーキャンセルが適用されていません/)).toBeInTheDocument();
  });

  it('reconnects when speaker echo cancellation is toggled and blocks it on Input 2', async () => {
    render(<InputSession />);
    await act(async () => { await Promise.resolve(); });
    await waitFor(() => expect(connect).toHaveBeenCalledTimes(1));
    const toggle = screen.getByRole('checkbox', { name: 'エコーキャンセル（本体スピーカー使用時）' });
    expect(toggle).not.toBeChecked();
    await act(async () => {
      fireEvent.click(toggle);
    });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', 1, 3, 'chord', true));
    expect(useGameStore.getState().voiceEchoCancellation).toBe(true);

    await act(async () => {
      fireEvent.change(screen.getByRole('combobox', { name: 'マイク入力チャンネル' }), { target: { value: '2' } });
    });
    await waitFor(() => expect(connect).toHaveBeenLastCalledWith(expect.any(Object), 'external-mic', 2, 3, 'chord', false));
    expect(useGameStore.getState().voiceEchoCancellation).toBe(false);
    expect(screen.getByRole('checkbox', { name: 'エコーキャンセル（本体スピーカー使用時）' })).toBeDisabled();
  });
});
