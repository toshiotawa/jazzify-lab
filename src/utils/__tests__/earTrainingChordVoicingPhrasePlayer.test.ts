import { fetchCachedFullAudioBuffer } from '@/utils/audioFetchCache';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHORD_VOICING_PHRASE_PLAYER_LEAD_IN_SEC,
  CHORD_VOICING_PHRASE_SEAMLESS_SCHEDULE_LEAD_SEC,
  EarTrainingChordVoicingPhrasePlayer,
} from '@/utils/earTrainingChordVoicingPhrasePlayer';

vi.mock('@/utils/audioFetchCache', () => ({
  fetchCachedFullAudioBuffer: vi.fn().mockResolvedValue(new ArrayBuffer(8)),
}));

const processOfflinePhraseBufferMock = vi.hoisted(() =>
  vi.fn(async (buffer: AudioBuffer) => buffer),
);

vi.mock('@/utils/earTrainingPhrasePitchShift', () => ({
  buildPhrasePrepareCacheKey: (url: string, semitones: number, speedPercent = 100) =>
    `${url}\0${semitones}\0${speedPercent}`,
  processOfflinePhraseBuffer: processOfflinePhraseBufferMock,
}));

const phraseStarts: number[] = [];
let decodeCallCount = 0;

class MockAudioParam {
  value = 1;
  setValueAtTime = vi.fn();
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}

class MockOscillatorNode {
  type: OscillatorType = 'sine';
  frequency = new MockAudioParam();
  connect = vi.fn();
  start = vi.fn();
  stop = vi.fn();
}

class MockGainNode {
  gain = new MockAudioParam();
  connect = vi.fn();
}

const fakePhraseBuffer: AudioBuffer = {
  duration: 8,
  sampleRate: 44100,
  length: 352800,
  numberOfChannels: 2,
  getChannelData: () => new Float32Array(0),
  copyFromChannel: () => undefined,
  copyToChannel: () => undefined,
};

const fakeClickBuffer: AudioBuffer = {
  duration: 0.6,
  sampleRate: 44100,
  length: 26460,
  numberOfChannels: 2,
  getChannelData: () => new Float32Array(0),
  copyFromChannel: () => undefined,
  copyToChannel: () => undefined,
};

class MockBufferSourceNode {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  connect = vi.fn();
  start = vi.fn((when?: number) => {
    if (typeof when === 'number' && this.buffer === fakePhraseBuffer) {
      phraseStarts.push(when);
    }
  });
  stop = vi.fn();
}

class MockAudioContext {
  currentTime = 0;
  destination: object = {};

  resume = vi.fn().mockResolvedValue(undefined);
  close = vi.fn().mockResolvedValue(undefined);

  decodeAudioData = vi.fn().mockImplementation(() => {
    decodeCallCount += 1;
    return Promise.resolve(decodeCallCount === 1 ? fakeClickBuffer : fakePhraseBuffer);
  });

  createOscillator = (): MockOscillatorNode => new MockOscillatorNode();
  createGain = (): MockGainNode => new MockGainNode();
  createBufferSource = (): MockBufferSourceNode => new MockBufferSourceNode();
}

describe('EarTrainingChordVoicingPhrasePlayer', () => {
  const originalFetch = globalThis.fetch;

  const flushPromises = async (): Promise<void> => {
    for (let i = 0; i < 8; i += 1) {
      await Promise.resolve();
    }
  };

  beforeEach(() => {
    phraseStarts.length = 0;
    decodeCallCount = 0;
    processOfflinePhraseBufferMock.mockClear();
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)),
    }) as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.useRealTimers();
  });

  const makePlayer = (): {
    player: EarTrainingChordVoicingPhrasePlayer;
    mockCtx: MockAudioContext;
  } => {
    const mockCtx = new MockAudioContext();
    const player = new EarTrainingChordVoicingPhrasePlayer({
      createAudioContext: () => mockCtx as unknown as AudioContext,
    });
    return { player, mockCtx };
  };

  it('音源取得失敗をキャッシュせず同じURLを再準備できる', async () => {
    const { player } = makePlayer();
    const url = 'https://example.com/retry-phrase.mp3';
    vi.mocked(fetchCachedFullAudioBuffer).mockRejectedValueOnce(new Error('offline'));
    await expect(player.prepare(url)).rejects.toThrow();
    await expect(player.prepare(url)).resolves.toMatchObject({ url });
  });

  it('再生開始の失敗を通知し、フレーズを開始しない', async () => {
    const { player, mockCtx } = makePlayer();
    const onPlaybackError = vi.fn();
    vi.spyOn(mockCtx, 'resume').mockRejectedValueOnce(new Error('blocked'));
    player.playPrepared({ prepared: { url: 'test', buffer: fakePhraseBuffer }, onPlaybackError });
    await flushPromises();
    expect(onPlaybackError).toHaveBeenCalledOnce();
    expect(phraseStarts).toEqual([]);
  });

  it('schedulePreparedPhraseWithCountIn: フレーズは firstClick + beats * spb で start される', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    mockCtx.currentTime = 0;
    const prepared = {
      url: 'https://example.com/a.mp3',
      buffer: fakePhraseBuffer,
    };
    player.schedulePreparedPhraseWithCountIn({
      prepared,
      countInBeats: 4,
      bpm: 60,
      beatGain: 1,
    });
    await flushPromises();
    const leadIn = CHORD_VOICING_PHRASE_PLAYER_LEAD_IN_SEC;
    const spb = 1;
    const firstClick = mockCtx.currentTime + leadIn;
    const expectedPhraseStart = firstClick + 4 * spb;
    expect(phraseStarts).toEqual([expectedPhraseStart]);
    player.dispose();
  });

  it('onBeat が各クリック時に 4→1 の表示拍を通知し、onInputWindowStart はフレーズ頭の半拍前に1回', async () => {
    vi.useFakeTimers();
    const { player } = makePlayer();
    const onBeat = vi.fn();
    const onInputWindowStart = vi.fn();
    const prepared = {
      url: 'https://example.com/b.mp3',
      buffer: fakePhraseBuffer,
    };
    player.schedulePreparedPhraseWithCountIn({
      prepared,
      countInBeats: 4,
      bpm: 60,
      beatGain: 1,
      onBeat,
      onInputWindowStart,
    });
    await flushPromises();
    await vi.advanceTimersByTimeAsync(Math.ceil(CHORD_VOICING_PHRASE_PLAYER_LEAD_IN_SEC * 1000));
    expect(onBeat).toHaveBeenLastCalledWith(4);
    await vi.advanceTimersByTimeAsync(4000);
    expect(onBeat.mock.calls.map(call => call[0])).toEqual([4, 3, 2, 1]);
    await vi.advanceTimersByTimeAsync(520);
    expect(onInputWindowStart).toHaveBeenCalledTimes(1);
    player.dispose();
  });

  it('prepare は同一 URL で decodeAudioData を1回だけ呼ぶ', async () => {
    const { player } = makePlayer();
    const url = 'https://example.com/c.mp3';
    await player.prepare(url);
    await player.prepare(url);
    expect(decodeCallCount).toBe(1);
    player.dispose();
  });

  it('setPitchShiftSemitones 後の prepare は processOfflinePhraseBuffer を呼ぶ', async () => {
    const { player } = makePlayer();
    player.setPitchShiftSemitones(2);
    await player.prepare('https://example.com/shift.mp3');
    expect(processOfflinePhraseBufferMock).toHaveBeenCalledTimes(1);
    player.dispose();
  });

  it('getPitchShiftLatencySec は常に 0', () => {
    const { player } = makePlayer();
    player.setPitchShiftSemitones(3);
    expect(player.getPitchShiftLatencySec()).toBe(0);
    player.dispose();
  });

  it('schedulePreparedPhraseWithCountIn: source は phraseGain に同期 connect される', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    const createdSources: MockBufferSourceNode[] = [];
    mockCtx.createBufferSource = vi.fn((): MockBufferSourceNode => {
      const source = new MockBufferSourceNode();
      createdSources.push(source);
      return source;
    });
    mockCtx.currentTime = 0;
    player.schedulePreparedPhraseWithCountIn({
      prepared: { url: 'https://example.com/connect.mp3', buffer: fakePhraseBuffer },
      countInBeats: 1,
      bpm: 60,
      beatGain: 1,
    });
    await flushPromises();
    const phraseSource = createdSources.find(source => source.buffer === fakePhraseBuffer);
    expect(phraseSource?.connect).toHaveBeenCalledTimes(1);
    player.dispose();
  });

  it('getAudioContext は prepare 前は null、prepare 後は注入したコンテキスト', async () => {
    const { player, mockCtx } = makePlayer();
    expect(player.getAudioContext()).toBeNull();
    await player.prepare('https://example.com/e.mp3');
    expect(player.getAudioContext()).toBe(mockCtx as unknown as AudioContext);
    player.dispose();
  });

  it('getCurrentTime はフレーズ頭までは 0、再生後は経過秒を返す', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    mockCtx.currentTime = 0;
    const prepared = {
      url: 'https://example.com/d.mp3',
      buffer: fakePhraseBuffer,
    };
    player.schedulePreparedPhraseWithCountIn({
      prepared,
      countInBeats: 1,
      bpm: 60,
      beatGain: 1,
    });
    await flushPromises();
    expect(player.getCurrentTime()).toBe(0);
    const phraseStart = CHORD_VOICING_PHRASE_PLAYER_LEAD_IN_SEC + 1;
    mockCtx.currentTime = phraseStart + 0.5;
    expect(player.getCurrentTime()).toBeCloseTo(0.5, 5);
    player.dispose();
  });

  it('playPrepared: phraseGain 0 でフレーズ用 Gain の値が 0', async () => {
    const { player, mockCtx } = makePlayer();
    const createdGains: MockGainNode[] = [];
    mockCtx.createGain = vi.fn((): MockGainNode => {
      const g = new MockGainNode();
      createdGains.push(g);
      return g;
    });
    mockCtx.currentTime = 0;
    const prepared = { url: 'https://example.com/a.mp3', buffer: fakePhraseBuffer };
    player.playPrepared({ prepared, phraseGain: 0 });
    await Promise.resolve();
    await Promise.resolve();
    expect(createdGains.length).toBeGreaterThanOrEqual(1);
    expect(createdGains[0].gain.value).toBe(0);
    player.dispose();
  });

  it('stop 後は getCurrentTime が 0', () => {
    const { player } = makePlayer();
    player.stop();
    expect(player.getCurrentTime()).toBe(0);
    player.dispose();
  });

  it('連結予約中に stop すると未開始の次フレーズも止まる', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    const createdSources: MockBufferSourceNode[] = [];
    mockCtx.createBufferSource = vi.fn((): MockBufferSourceNode => {
      const source = new MockBufferSourceNode();
      createdSources.push(source);
      return source;
    });
    mockCtx.currentTime = 1;
    player.schedulePreparedPhraseChainAt({
      whenCtxTime: 2,
      prepared: { url: 'https://example.com/chain.mp3', buffer: fakePhraseBuffer },
    });
    await flushPromises();
    expect(createdSources).toHaveLength(1);
    expect(createdSources[0].start).toHaveBeenCalled();
    player.stop();
    expect(createdSources[0].stop).toHaveBeenCalled();
    player.dispose();
  });

  it('連結予約は過去時刻を最小リードまで遅らせる', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    mockCtx.currentTime = 5;
    player.schedulePreparedPhraseChainAt({
      whenCtxTime: 4,
      prepared: { url: 'https://example.com/late-chain.mp3', buffer: fakePhraseBuffer },
    });
    await flushPromises();
    expect(phraseStarts.at(-1)).toBeCloseTo(5 + CHORD_VOICING_PHRASE_SEAMLESS_SCHEDULE_LEAD_SEC, 5);
    player.dispose();
  });

  it('getPhraseTimelineSec はフレーズ開始前に負の秒を返す（getCurrentTime は 0）', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    mockCtx.currentTime = 0;
    const prepared = {
      url: 'https://example.com/timeline.mp3',
      buffer: fakePhraseBuffer,
    };
    player.schedulePreparedPhraseWithCountIn({
      prepared,
      countInBeats: 1,
      bpm: 60,
      beatGain: 1,
    });
    await flushPromises();
    const phraseStart = CHORD_VOICING_PHRASE_PLAYER_LEAD_IN_SEC + 1;
    mockCtx.currentTime = phraseStart - 0.05;
    expect(player.getCurrentTime()).toBe(0);
    expect(player.getPhraseTimelineSec()).toBeCloseTo(-0.05, 5);
    player.dispose();
  });

  it('resumeLoopSessionFromTimelineSec: 周回途中から再開するとバッファも途中から鳴る', async () => {
    vi.useFakeTimers();
    const { player, mockCtx } = makePlayer();
    const createdSources: MockBufferSourceNode[] = [];
    mockCtx.createBufferSource = vi.fn((): MockBufferSourceNode => {
      const source = new MockBufferSourceNode();
      createdSources.push(source);
      return source;
    });
    mockCtx.currentTime = 0;
    player.startLoopSession({
      buffersBySemitone: new Map([[0, fakePhraseBuffer]]),
      semitoneForCycle: () => 0,
      loopStartSec: 2,
      loopDurationSec: 4,
      phraseGain: 1,
      countInBeats: 0,
      bpm: 60,
      beatGain: 1,
    });
    await flushPromises();

    const anchor = CHORD_VOICING_PHRASE_PLAYER_LEAD_IN_SEC;
    expect(createdSources[0].start).toHaveBeenCalledWith(anchor, 2, 4);

    const scheduledBeforeResume = createdSources.length;
    mockCtx.currentTime = anchor + 5;
    expect(player.pause()).toBeCloseTo(5, 5);
    player.resumeLoopSessionFromTimelineSec(5);

    // 周回1の1秒地点から再開: 開始は即時、バッファは 2 + 1 秒目、残り 3 秒だけ鳴らす。
    const resumed = createdSources[scheduledBeforeResume];
    expect(resumed.start).toHaveBeenCalledWith(anchor + 5, 3, 3);
    expect(player.getLoopTimelineSec()).toBeCloseTo(5, 5);
    player.dispose();
  });
});
