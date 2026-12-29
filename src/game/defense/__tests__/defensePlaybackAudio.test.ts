import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@soundtouchjs/audio-worklet', () => ({ processOffline: vi.fn() }));
vi.mock('@/utils/audioFetchCache', () => ({ fetchCachedFullAudioBuffer: vi.fn() }));

const installMockAudioContext = (
  initialState: AudioContextState = 'suspended',
): { resume: ReturnType<typeof vi.fn>; getState: () => AudioContextState } => {
  let state: AudioContextState = initialState;
  const resume = vi.fn(async () => {
    state = 'running';
  });
  vi.stubGlobal('AudioContext', class {
    get state() {
      return state;
    }

    resume = resume;
  });
  return { resume, getState: () => state };
};

describe('defensePlaybackAudio', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('shares one playback context across defense backing decks', async () => {
    installMockAudioContext('running');
    const playback = await import('../defensePlaybackAudio');
    const backing = await import('../defenseBackingDeck');
    const shared = await import('../defenseSharedProgressionDeck');

    playback.unlockDefensePlaybackAudio();

    const ctx = playback.getDefensePlaybackAudioContext();
    expect(backing.defenseBackingDeck.getAudioContextState()).toBe(ctx.state);
    expect(shared.defenseSharedProgressionDeck.getAudioContextState()).toBe(ctx.state);
    expect(playback.peekDefensePlaybackAudioContext()).toBe(ctx);
  });

  it('resumes a suspended context from a user unlock and waits until running', async () => {
    const mock = installMockAudioContext('suspended');
    const playback = await import('../defensePlaybackAudio');

    playback.unlockDefensePlaybackAudio();
    expect(mock.resume).toHaveBeenCalledTimes(1);

    const state = await playback.ensureDefensePlaybackAudioRunning();
    expect(state).toBe('running');
    expect(mock.getState()).toBe('running');
  });

  it('keeps a pending resume from starting a second overlapping resume', async () => {
    let resolveResume: (() => void) | undefined;
    let state: AudioContextState = 'suspended';
    const resume = vi.fn(() => new Promise<void>((resolve) => {
      resolveResume = () => {
        state = 'running';
        resolve();
      };
    }));
    vi.stubGlobal('AudioContext', class {
      get state() {
        return state;
      }

      resume = resume;
    });
    const playback = await import('../defensePlaybackAudio');
    const first = playback.ensureDefensePlaybackAudioRunning();
    const second = playback.ensureDefensePlaybackAudioRunning();
    expect(resume).toHaveBeenCalledTimes(1);
    resolveResume?.();
    await expect(first).resolves.toBe('running');
    await expect(second).resolves.toBe('running');
  });

  it('requests the playback audio session without touching play-and-record', async () => {
    installMockAudioContext('running');
    const audioSession = { type: 'auto' };
    vi.stubGlobal('navigator', { audioSession });
    const playback = await import('../defensePlaybackAudio');
    playback.unlockDefensePlaybackAudio();
    expect(audioSession.type).toBe('playback');

    audioSession.type = 'play-and-record';
    playback.unlockDefensePlaybackAudio();
    expect(audioSession.type).toBe('play-and-record');
  });
});
