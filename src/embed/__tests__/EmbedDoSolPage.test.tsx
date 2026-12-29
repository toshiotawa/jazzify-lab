import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useGameStore } from '@/stores/gameStore';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const midiIo = vi.hoisted(() => ({
  onNoteOn: null as null | (() => void),
}));

vi.mock('@/components/ui/MidiDeviceManager', () => ({
  MidiDeviceSelector: ({
    onChange,
  }: {
    onChange: (deviceId: string | null) => void;
  }) => (
    <button type="button" onClick={() => onChange('midi-1')}>
      select-midi
    </button>
  ),
}));

vi.mock('@/components/settings/NotationInstrumentSelect', () => ({
  NotationInstrumentSelect: () => <div>instrument</div>,
}));

vi.mock('@/components/earTraining/EarTrainingChordOSMDScreen', () => ({
  default: ({
    tutorial,
  }: {
    tutorial?: { bindings: { playSession?: { headphoneTrial?: string } }; onSceneComplete: (result?: { noteHitPercent: number }) => void };
  }) => (
    <button
      type="button"
      data-trial={tutorial?.bindings.playSession?.headphoneTrial}
      onClick={() => tutorial?.onSceneComplete({ noteHitPercent: 83 })}
    >
      finish-loop
    </button>
  ),
}));

vi.mock('@/utils/MidiController', () => ({
  markAudioUserInteraction: vi.fn(),
  MIDIController: class {
    constructor(options: { onNoteOn: () => void }) {
      midiIo.onNoteOn = options.onNoteOn;
    }

    initialize(): Promise<void> {
      return Promise.resolve();
    }

    connectDevice(): Promise<boolean> {
      return Promise.resolve(true);
    }

    destroy(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

vi.mock('@/utils/analytics/ga', () => ({
  trackEvent: vi.fn(),
}));

const voiceConnect = vi.hoisted(() => vi.fn().mockResolvedValue(true));

vi.mock('@/utils/pitchInput/gameVoiceInput', () => ({
  GameVoiceInput: class {
    connect = voiceConnect;

    disconnect = vi.fn().mockResolvedValue(undefined);

    setSensitivity = vi.fn();

    setInstrumentFamily = vi.fn();

    setLowRegister = vi.fn();
  },
}));

vi.mock('@/utils/pitchInput/voiceMicrophoneSupport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/pitchInput/voiceMicrophoneSupport')>();
  return {
    ...actual,
    isVoiceMicrophoneSupported: () => true,
  };
});

const renderPage = async (url = '/'): Promise<void> => {
  const { default: EmbedDoSolPage } = await import('@/embed/EmbedDoSolPage');
  render(
    <MemoryRouter initialEntries={[url]}>
      <EmbedDoSolPage />
    </MemoryRouter>,
  );
};

describe('EmbedDoSolPage', () => {
  beforeEach(() => {
    midiIo.onNoteOn = null;
    voiceConnect.mockClear();
    useGameStore.getState().resetSettings();
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: vi.fn(),
    });
  });

  afterEach(() => {
    cleanup();
  });

  it('defaults to the microphone even when Web MIDI exists', async () => {
    await renderPage();
    expect(screen.getByText('If the microphone is not picking up your sound')).toBeTruthy();
    expect(screen.getByRole('slider', { name: 'Recognition sensitivity' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Speaker' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Headphones' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'MIDI' }));
    expect(screen.queryByText('If the microphone is not picking up your sound')).toBeNull();
    expect(screen.queryByRole('slider', { name: 'Recognition sensitivity' })).toBeNull();
  });

  it('starts from screen touch without a sound check', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Screen touch' }));
    expect(screen.queryByText('If the microphone is not picking up your sound')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false);
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('button', { name: 'finish-loop' })).toBeTruthy();
    expect(screen.queryByText('Preparing')).toBeNull();
  });

  it('enables start only after the selected MIDI device plays a note', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'MIDI' }));
    const start = screen.getByRole('button', { name: 'Start' });
    expect(start).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('button', { name: 'select-midi' }));
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true);
    act(() => {
      midiIo.onNoteOn?.();
    });
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false);
  });

  it('does not open the closing lines if exit is pressed during Great', async () => {
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'MIDI' }));
    fireEvent.click(screen.getByRole('button', { name: 'select-midi' }));
    await act(async () => {
      await Promise.resolve();
    });
    act(() => {
      midiIo.onNoteOn?.();
    });
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    fireEvent.click(await screen.findByRole('button', { name: 'finish-loop' }));
    expect(screen.getByText('Great!!(83%)')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Leave' }));
    await act(async () => {
      await new Promise((resolve) => {
        window.setTimeout(resolve, 1100);
      });
    });
    expect(screen.queryByText('If you like this, come back tomorrow.')).toBeNull();
    expect(screen.getByRole('button', { name: 'Start' })).toBeTruthy();
  });

  it('keeps the headphone A/B test local to the LP and rejects stale mic results', async () => {
    await renderPage('/embed/do-sol?from=lp&cta=signup');
    const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    expect(screen.queryByText('Signalsmith β')).toBeNull();
    click('Headphones');
    click('Check your sound');
    await waitFor(() => expect(voiceConnect).toHaveBeenCalledTimes(1));
    expect(voiceConnect).toHaveBeenCalledWith(expect.any(Object), undefined, false, 1, 3, 'single');
    const oldMic = voiceConnect.mock.calls[0][0];
    act(() => oldMic.onNoteOn(60));
    click('Signalsmith β');
    act(() => oldMic.onNoteOn(67));
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', true);
    click('Check your sound');
    await waitFor(() => expect(voiceConnect).toHaveBeenCalledTimes(2));
    expect(voiceConnect).toHaveBeenLastCalledWith(expect.any(Object), undefined, false, 1, 3, 'signalsmith');
    act(() => voiceConnect.mock.calls[1][0].onNoteOn(67));
    click('Start');
    expect((await screen.findByText('finish-loop')).getAttribute('data-trial')).toBe('signalsmith');
    expect(useGameStore.getState().settings.voiceRecognitionMode).toBe('chord');
  });

  it('does not expose the experiment on shared embeds', async () => {
    await renderPage('/embed/do-sol?from=share');
    fireEvent.click(screen.getByRole('button', { name: 'Headphones' }));
    expect(screen.queryByText('Signalsmith β')).toBeNull();
  });

  it('uses single-note recognition even when saved settings prefer chords', async () => {
    useGameStore.getState().updateSettings({ voiceRecognitionMode: 'chord' });
    await renderPage();
    fireEvent.click(screen.getByRole('button', { name: 'Check your sound' }));
    await waitFor(() => expect(voiceConnect).toHaveBeenCalled());
    expect(voiceConnect).toHaveBeenLastCalledWith(
      expect.any(Object),
      undefined,
      true,
      1,
      3,
      'single',
    );
    expect(useGameStore.getState().settings.voiceRecognitionMode).toBe('chord');
  });
});
