import { beforeEach, describe, expect, it, vi } from 'vitest';

const decoded = {} as AudioBuffer;
const start = vi.fn();
const gainNode = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
const ctx = {
  destination: {},
  decodeAudioData: vi.fn().mockResolvedValue(decoded),
  createGain: vi.fn(() => gainNode),
  createBufferSource: vi.fn(() => ({ buffer: null, connect: vi.fn(), start, onended: null })),
};
const fetchAudio = vi.fn();

vi.mock('@/utils/earTrainingChordVoicingPhrasePlayer', () => ({
  unlockEarTrainingPhraseAudioContext: () => ctx,
}));
vi.mock('@/utils/audioFetchCache', () => ({
  fetchCachedFullAudioBuffer: (url: string) => fetchAudio(url),
}));
vi.mock('@/stores/gameStore', () => ({
  useGameStore: { getState: () => ({ settings: { soundEffectVolume: 0.4 } }) },
}));

describe('earTrainingResultJingle', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    fetchAudio.mockResolvedValue(new ArrayBuffer(8));
  });

  it('plays preloaded jingles on the backing-track context without decoding again', async () => {
    const jingle = await import('@/utils/earTrainingResultJingle');
    jingle.preloadEarTrainingResultJingles();
    await vi.waitFor(() => expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2));

    jingle.playEarTrainingClearJingle();
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));
    jingle.playEarTrainingGameOverJingle();
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(2));

    expect(ctx.decodeAudioData).toHaveBeenCalledTimes(2);
    expect(gainNode.gain.value).toBe(0.4);
    expect(gainNode.connect).toHaveBeenCalledWith(ctx.destination);
  });

  it('retries the download after a failed preload', async () => {
    fetchAudio.mockRejectedValueOnce(new Error('offline'));
    const jingle = await import('@/utils/earTrainingResultJingle');
    jingle.playEarTrainingClearJingle();
    await vi.waitFor(() => expect(fetchAudio).toHaveBeenCalledTimes(1));
    await Promise.resolve();
    expect(start).not.toHaveBeenCalled();

    jingle.playEarTrainingClearJingle();
    await vi.waitFor(() => expect(start).toHaveBeenCalledTimes(1));
  });
});
