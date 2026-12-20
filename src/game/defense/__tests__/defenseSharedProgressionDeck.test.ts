import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DefensePhrase, DefenseStage } from '@/game/defense/defenseTypes';

const mockFetchCachedFullAudioBuffer = vi.fn<[string], Promise<ArrayBuffer>>();
const mockProcessOffline = vi.fn<[{ input: AudioBuffer; playbackRate: number }], Promise<AudioBuffer>>();

vi.mock('@/utils/audioFetchCache', () => ({
  fetchCachedFullAudioBuffer: (url: string) => mockFetchCachedFullAudioBuffer(url),
}));

vi.mock('@soundtouchjs/audio-worklet', () => ({
  processOffline: (opts: { input: AudioBuffer; playbackRate: number }) => mockProcessOffline(opts),
}));

vi.mock('@soundtouchjs/audio-worklet/processor?url', () => ({
  default: '/mock-soundtouch-processor.js',
}));

const createDeferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const makeBuffer = (durationSec: number, sampleRate = 48000, tag?: string): AudioBuffer => {
  const length = Math.round(durationSec * sampleRate);
  const channelData = new Float32Array(length);
  return {
    duration: durationSec,
    length,
    sampleRate,
    numberOfChannels: 1,
    getChannelData: () => channelData,
    copyFromChannel: vi.fn(),
    copyToChannel: vi.fn(),
    __tag: tag,
  } as unknown as AudioBuffer;
};

const installMockAudioContext = (
  decodeImpl: (arrayBuffer: ArrayBuffer) => Promise<AudioBuffer>,
): { startedSources: Array<{ buffer: AudioBuffer | null }> } => {
  const startedSources: Array<{ buffer: AudioBuffer | null }> = [];
  class MockGain {
    gain = { value: 1, setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
    connect = vi.fn();
    disconnect = vi.fn();
  }
  class MockSource {
    loop = false;
    loopStart = 0;
    loopEnd = 0;
    buffer: AudioBuffer | null = null;
    connect = vi.fn();
    disconnect = vi.fn();
    stop = vi.fn();
    start = vi.fn(() => {
      startedSources.push(this);
    });
  }
  vi.stubGlobal('AudioContext', class {
    state: AudioContextState = 'running';
    currentTime = 1;
    outputLatency = 0;
    destination = {};
    resume = vi.fn(async () => undefined);
    createGain() {
      return new MockGain();
    }
    createBufferSource() {
      return new MockSource();
    }
    createBuffer(channels: number, length: number, sampleRate: number) {
      return makeBuffer(length / sampleRate, sampleRate);
    }
    decodeAudioData = vi.fn(decodeImpl);
  });
  return { startedSources };
};

const makeStage = (phraseCount: number, overrideUrls?: Array<string>): DefenseStage => {
  const phrases: DefensePhrase[] = Array.from({ length: phraseCount }, (_, index) => ({
    id: `phrase-${index}`,
    orderIndex: index,
    title: `Phrase ${index}`,
    audioUrl: overrideUrls ? overrideUrls[index] : `https://example.com/audio-${index}.mp3`,
    loopStartMeasure: null,
    loopEndMeasure: null,
    keyFifths: null,
    requiredCompletionCount: 1,
    chords: [],
  }));
  return {
    id: 'stage-shared',
    slug: 'stage-shared',
    stageNumber: 1,
    title: 'Shared Stage',
    titleEn: 'Shared Stage',
    bpm: 120,
    beatsPerBar: 4,
    phraseBars: 1,
    progressionBars: 4, // 4 bars @ 120bpm 4/4 = 8.0s
    audioRegistrationMode: 'shared_progression',
    audioUrl: null,
    melodyAudioUrl: null,
    staffLayout: 'single',
    attackTrigger: 'chord',
    keyFifths: 0,
    requiredCompletionCount: 1,
    difficultyLevel: 1,
    surviveSeconds: 60,
    playerHp: 100,
    productionStaffHintMode: 'none',
    productionKeyboardHintMode: 'none',
    playStyle: 'chord',
    voicingKeyMode: 'all',
    voicingDrill: null,
    questionDrill: null,
    answerLayout: null,
    voicingLowestKey: null,
    voicingStartKey: null,
    voicingMinLowestNote: null,
    playRootOnChordChange: false,
    audioLoopBars: null,
    callResponseBars: null,
    callResponseResponseBars: null,
    callResponseLaps: null,
    phrases,
  };
};

describe('defenseSharedProgressionDeck.prepare parallel execution', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
    mockFetchCachedFullAudioBuffer.mockReset();
    mockProcessOffline.mockReset();
  });

  it('最大4並列でデコードしつつ、完了順序に関わらずフレーズインデックス整合性を維持する', async () => {
    let activeFetches = 0;
    let maxActiveFetches = 0;
    const deferreds = Array.from({ length: 6 }, () => createDeferred<ArrayBuffer>());

    mockFetchCachedFullAudioBuffer.mockImplementation(async (url) => {
      const idxMatch = /audio-(\d+)\.mp3/.exec(url);
      const idx = idxMatch ? Number(idxMatch[1]) : 0;
      activeFetches += 1;
      maxActiveFetches = Math.max(maxActiveFetches, activeFetches);
      try {
        return await deferreds[idx].promise;
      } finally {
        activeFetches -= 1;
      }
    });

    const { startedSources } = installMockAudioContext(async (ab) => {
      const idx = new Uint8Array(ab)[0];
      return makeBuffer(8, 48000, `phrase-${idx}`);
    });

    const { defenseSharedProgressionDeck } = await import('../defenseSharedProgressionDeck');
    const stage = makeStage(6);
    const preparePromise = defenseSharedProgressionDeck.prepare(stage, 1);

    // 初回は最大4並列ワーカー分のみフェッチが開始されている
    await vi.waitFor(() => {
      expect(mockFetchCachedFullAudioBuffer).toHaveBeenCalledTimes(4);
    });
    expect(maxActiveFetches).toBe(4);

    // あえて逆順 (3, 2, 1, 0) に完了させる
    for (const idx of [3, 2, 1, 0]) {
      deferreds[idx].resolve(new Uint8Array([idx]).buffer);
    }
    await vi.waitFor(() => {
      expect(mockFetchCachedFullAudioBuffer).toHaveBeenCalledTimes(6);
    });
    deferreds[5].resolve(new Uint8Array([5]).buffer);
    deferreds[4].resolve(new Uint8Array([4]).buffer);

    await preparePromise;
    expect(maxActiveFetches).toBeLessThanOrEqual(4);

    // start(0) と start(5) でそれぞれのインデックスに対応した buffer が使われる
    defenseSharedProgressionDeck.start(0);
    expect((startedSources[0].buffer as unknown as { __tag?: string }).__tag).toBe('phrase-0');
    defenseSharedProgressionDeck.start(5);
    expect((startedSources[1].buffer as unknown as { __tag?: string }).__tag).toBe('phrase-5');
  });

  it('speedRatio != 1 の場合も並列で applyPlaybackRate してインデックスごとに格納する', async () => {
    mockFetchCachedFullAudioBuffer.mockImplementation(async (url) => {
      const idxMatch = /audio-(\d+)\.mp3/.exec(url);
      const idx = idxMatch ? Number(idxMatch[1]) : 0;
      return new Uint8Array([idx]).buffer;
    });
    mockProcessOffline.mockImplementation(async ({ input, playbackRate }) => {
      const tag = (input as unknown as { __tag?: string }).__tag;
      // 4 bars @ 120bpm / 0.5x = 16.0s
      return makeBuffer(8 / playbackRate, 48000, `${tag}-x${playbackRate}`);
    });
    const { startedSources } = installMockAudioContext(async (ab) => {
      const idx = new Uint8Array(ab)[0];
      return makeBuffer(8, 48000, `phrase-${idx}`);
    });

    const { defenseSharedProgressionDeck } = await import('../defenseSharedProgressionDeck');
    await defenseSharedProgressionDeck.prepare(makeStage(3), 0.5);

    expect(mockProcessOffline).toHaveBeenCalledTimes(3);
    defenseSharedProgressionDeck.start(2);
    expect((startedSources[0].buffer as unknown as { __tag?: string }).__tag).toBe('phrase-2-x0.5');
  });

  it('URL 欠損フレーズがある場合はフェッチ開始前にエラーを投げる', async () => {
    installMockAudioContext(async () => makeBuffer(8, 48000));
    const { defenseSharedProgressionDeck } = await import('../defenseSharedProgressionDeck');
    const stage = makeStage(2, ['https://example.com/audio-0.mp3', '']);

    await expect(defenseSharedProgressionDeck.prepare(stage, 1)).rejects.toThrow(
      'Missing audio URL for phrase 1',
    );
    expect(mockFetchCachedFullAudioBuffer).not.toHaveBeenCalled();
  });

  it('長さ検証に失敗した場合はエラーで reject する', async () => {
    mockFetchCachedFullAudioBuffer.mockResolvedValue(new Uint8Array([0]).buffer);
    installMockAudioContext(async () => makeBuffer(2, 48000));

    const { defenseSharedProgressionDeck } = await import('../defenseSharedProgressionDeck');
    await expect(defenseSharedProgressionDeck.prepare(makeStage(2), 1)).rejects.toThrow(
      /Invalid shared progression audio length for phrase/,
    );
  });

  it('prepare 途中で stop() が呼ばれた場合は stale 結果を書き込まない', async () => {
    const deferred0 = createDeferred<ArrayBuffer>();
    mockFetchCachedFullAudioBuffer.mockReturnValue(deferred0.promise);
    installMockAudioContext(async () => makeBuffer(8, 48000, 'stale'));

    const { defenseSharedProgressionDeck } = await import('../defenseSharedProgressionDeck');
    const preparePromise = defenseSharedProgressionDeck.prepare(makeStage(1), 1);

    await vi.waitFor(() => {
      expect(mockFetchCachedFullAudioBuffer).toHaveBeenCalledTimes(1);
    });

    defenseSharedProgressionDeck.stop();
    deferred0.resolve(new Uint8Array([0]).buffer);
    await preparePromise;

    expect(() => defenseSharedProgressionDeck.start(0)).toThrow(
      'Missing prepared playback for phrase 0',
    );
  });
});
