import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useGameStore } from '@/stores/gameStore';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const midiIo = vi.hoisted(() => ({
  onNoteOn: null as null | (() => void),
}));

const pestoPrepare = vi.hoisted(() => ({
  prepare: vi.fn().mockResolvedValue(undefined),
  dispose: vi.fn(),
}));

const lastPlaySession = vi.hoisted(() => ({
  current: null as null | {
    voiceAudioDeviceId?: string | null;
    voiceInputChannel?: number;
    shouldRetainVoiceStream?: () => boolean;
  },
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
  AudioDeviceSelector: ({
    value,
    onChange,
  }: {
    value: string | null;
    onChange: (deviceId: string | null) => void;
  }) => (
    <select
      aria-label="Microphone"
      value={value ?? 'default'}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="default">Default</option>
      <option value="mic-a">Mic A</option>
    </select>
  ),
}));

vi.mock('@/components/settings/NotationInstrumentSelect', () => ({
  NotationInstrumentSelect: () => <div>instrument</div>,
}));

vi.mock('@/components/earTraining/EarTrainingChordOSMDScreen', () => ({
  default: ({
    tutorial,
  }: {
    tutorial?: {
      onSceneComplete: (result?: { noteHitPercent: number }) => void;
      bindings?: {
        playSession?: {
          voiceAudioDeviceId?: string | null;
          voiceInputChannel?: number;
          shouldRetainVoiceStream?: () => boolean;
        };
      };
    };
  }) => {
    lastPlaySession.current = tutorial?.bindings?.playSession ?? null;
    return (
      <button
        type="button"
        onClick={() => tutorial?.onSceneComplete({ noteHitPercent: 83 })}
      >
        finish-loop
      </button>
    );
  },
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

const voiceConnect = vi.hoisted(() => vi.fn());

vi.mock('@/utils/pitchInput/gameVoiceInput', () => ({
  GameVoiceInput: class {
    connect = voiceConnect;

    disconnect = vi.fn().mockResolvedValue(undefined);

    setSensitivity = vi.fn();

    setInstrumentFamily = vi.fn();

    setLowRegister = vi.fn();
  },
}));

vi.mock('@/utils/PitchInputController', () => ({
  PitchInputController: {
    prepareSharedPestoWorker: pestoPrepare.prepare,
    disposeSharedPestoWorker: pestoPrepare.dispose,
    getAudioDevices: vi.fn().mockResolvedValue([]),
    isPermissionGranted: () => true,
    requestMicrophonePermission: vi.fn().mockResolvedValue(true),
    releaseCachedStream: vi.fn(),
    isIOS: () => false,
    isSafariDesktop: () => false,
    isSupported: () => true,
  },
}));

vi.mock('@/utils/pitchInput/voiceMicrophoneSupport', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/utils/pitchInput/voiceMicrophoneSupport')>();
  return {
    ...actual,
    isVoiceMicrophoneSupported: () => true,
  };
});

const renderPage = async (): Promise<void> => {
  const { default: EmbedDoSolPage } = await import('@/embed/EmbedDoSolPage');
  render(
    <MemoryRouter>
      <EmbedDoSolPage />
    </MemoryRouter>,
  );
  await act(async () => {
    await Promise.resolve();
  });
};

const completeMicTest = async (): Promise<void> => {
  await waitFor(() => expect(screen.getByRole('button', { name: 'Mic test' })).toHaveProperty('disabled', false));
  fireEvent.click(screen.getByRole('button', { name: 'Mic test' }));
  await waitFor(() => expect(voiceConnect).toHaveBeenCalled());
  const callbacks = voiceConnect.mock.calls.at(-1)?.[0] as { onNoteOn: (note: number) => void };
  act(() => {
    callbacks.onNoteOn(60);
  });
};

describe('EmbedDoSolPage', () => {
  beforeEach(() => {
    midiIo.onNoteOn = null;
    lastPlaySession.current = null;
    voiceConnect.mockReset();
    voiceConnect.mockResolvedValue(true);
    pestoPrepare.prepare.mockReset();
    pestoPrepare.prepare.mockResolvedValue(undefined);
    pestoPrepare.dispose.mockReset();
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
    expect(screen.queryByRole('button', { name: 'Speaker' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Headphones' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Finish the mic test to start' })).toHaveProperty('disabled', true);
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

  it('keeps the mic test locked until PESTO is ready', async () => {
    let resolvePrepare: (() => void) | undefined;
    pestoPrepare.prepare.mockImplementation(() => new Promise<void>((resolve) => {
      resolvePrepare = resolve;
    }));
    await renderPage();
    expect(screen.getByRole('button', { name: 'Preparing note recognition…' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Finish the mic test to start' })).toHaveProperty('disabled', true);
    expect(voiceConnect).not.toHaveBeenCalled();
    await act(async () => {
      resolvePrepare?.();
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mic test' })).toHaveProperty('disabled', false));
  });

  it('retries PESTO prepare after a startup failure', async () => {
    pestoPrepare.prepare.mockRejectedValueOnce(new Error('load failed'));
    await renderPage();
    expect(await screen.findByText('Could not prepare note recognition.')).toBeTruthy();
    pestoPrepare.prepare.mockResolvedValueOnce(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Mic test' }));
    await waitFor(() => expect(pestoPrepare.prepare).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mic test' })).toHaveProperty('disabled', false));
  });

  it('enables start only after the microphone test hears a note', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: 'Finish the mic test to start' })).toHaveProperty('disabled', true);
    await completeMicTest();
    expect(screen.getByText('✓ Recognized!')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false);
  });

  it('uses the selected microphone for both the test and play session', async () => {
    await renderPage();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mic test' })).toHaveProperty('disabled', false));
    fireEvent.change(screen.getByRole('combobox', { name: 'Microphone' }), { target: { value: 'mic-a' } });
    await completeMicTest();
    expect(voiceConnect).toHaveBeenLastCalledWith(
      expect.any(Object),
      'mic-a',
      1,
      3,
      'single',
      expect.any(Boolean),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('button', { name: 'finish-loop' })).toBeTruthy();
    expect(lastPlaySession.current).toMatchObject({
      voiceAudioDeviceId: 'mic-a',
      voiceInputChannel: 1,
    });
  });

  it('hands the microphone over to a retry but not to an exit', async () => {
    await renderPage();
    await completeMicTest();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    const finish = await screen.findByRole('button', { name: 'finish-loop' });
    const shouldRetain = (): boolean | undefined => lastPlaySession.current?.shouldRetainVoiceStream?.();
    expect(shouldRetain()).toBe(false);

    fireEvent.click(finish);
    expect(shouldRetain()).toBe(false);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'finish-loop' })).toBeNull(), { timeout: 2000 });
    expect(shouldRetain()).toBe(true);

    while (!screen.queryByRole('button', { name: 'Try again' })) {
      fireEvent.click(screen.getByRole('button'));
    }
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('button', { name: 'finish-loop' })).toBeTruthy();
    expect(shouldRetain()).toBe(false);
  });

  it('shows echo cancellation and retests when it is toggled after a completed test', async () => {
    await renderPage();
    const toggle = await screen.findByRole('checkbox', { name: 'Echo cancellation (built-in speakers)' });
    await completeMicTest();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false);
    fireEvent.click(toggle);
    await waitFor(() => expect(voiceConnect).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Finish the mic test to start' })).toHaveProperty('disabled', true);
  });

  it('retests automatically when the microphone changes after a completed test', async () => {
    await renderPage();
    await completeMicTest();
    expect(screen.getByRole('button', { name: 'Start' })).toHaveProperty('disabled', false);
    fireEvent.change(screen.getByRole('combobox', { name: 'Microphone' }), { target: { value: 'mic-a' } });
    await waitFor(() => expect(voiceConnect).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'Finish the mic test to start' })).toHaveProperty('disabled', true);
    expect(voiceConnect).toHaveBeenLastCalledWith(
      expect.any(Object),
      'mic-a',
      1,
      3,
      'single',
      expect.any(Boolean),
    );
  });

  it('uses single-note recognition even when saved settings prefer chords', async () => {
    useGameStore.getState().updateSettings({ voiceRecognitionMode: 'chord' });
    await renderPage();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mic test' })).toHaveProperty('disabled', false));
    fireEvent.click(screen.getByRole('button', { name: 'Mic test' }));
    await waitFor(() => expect(voiceConnect).toHaveBeenCalled());
    expect(voiceConnect).toHaveBeenLastCalledWith(
      expect.any(Object),
      undefined,
      1,
      3,
      'single',
      expect.any(Boolean),
    );
    expect(useGameStore.getState().settings.voiceRecognitionMode).toBe('chord');
  });

  it('disposes the shared PESTO worker when the demo unmounts', async () => {
    await renderPage();
    cleanup();
    expect(pestoPrepare.dispose).toHaveBeenCalled();
  });
});
