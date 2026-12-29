import { vi } from 'vitest';

const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('@/utils/pitchInput/pestoWebModel', () => ({
  loadPestoWebModel: async () => new Uint8Array(0),
}));
vi.mock('onnxruntime-web/wasm', () => ({
  env: { wasm: {} },
  Tensor: class { constructor(public type: string, public data: Float32Array, public dims: number[]) {} },
  InferenceSession: { create: async () => ({ run }) },
}));

interface WorkerHarness {
  onmessage: ((event: { data: unknown; ports: unknown[] }) => Promise<void>) | null;
  postMessage: ReturnType<typeof vi.fn>;
}
interface PortHarness {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

const output = (note = 64) => ({
  prediction: { data: new Float32Array([note]), dispose: vi.fn() },
  confidence: { data: new Float32Array([0.99]), dispose: vi.fn() },
  volume: { data: new Float32Array([0.1]), dispose: vi.fn() },
  cache_out: { data: new Float32Array(3976).fill(1), dispose: vi.fn() },
});

describe('PESTO worker buffer recovery', () => {
  let worker: WorkerHarness;
  let port: PortHarness;
  const control = async (data: unknown) => {
    if (!worker.onmessage) throw new Error('worker not initialized');
    await worker.onmessage({ data, ports: [port] });
  };
  const send = (sequence: number, start = sequence * 240, activeGeneration = 1, captureQueueAgeMs = 0, recoveryCache?: Float32Array, capturedSamples?: Float32Array) => {
    const samples = capturedSamples ?? new Float32Array(240).fill(0.1);
    if (!port.onmessage) throw new Error('port not connected');
    port.onmessage({ data: {
      type: 'audioChunk', generationId: activeGeneration, sequence, captureQueueAgeMs, sourceStartSample: start,
      sourceEndSample: start + 240, sourceEndTimeSec: (start + 240) / 48_000,
      samples, recoveryCache, rawRmsDbfs: -20, rawPeak: 0.1, clipCount: 0,
    } });
    return samples.buffer;
  };
  const recycled = () => port.postMessage.mock.calls.map(([message]) => message.buffer).filter(Boolean);

  beforeEach(async () => {
    vi.resetModules();
    run.mockReset().mockImplementation(async () => output());
    worker = { onmessage: null, postMessage: vi.fn() };
    port = { onmessage: null, postMessage: vi.fn() };
    vi.stubGlobal('self', worker);
    await import('../pestoPitchWorker');
    await control({ type: 'connectPort' });
    await control({ type: 'init', sensitivity: 3, inferenceIntervalMs: 5, generationId: 1, shiftSemitones: 0,
      diagnostics: { deviceLabel: 'test mic', sampleRate: 48_000, requestedEchoCancellation: false, actualEchoCancellation: false },
    });
    run.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it.each([
    { shift: 0, invalid: 127.5 },
    { shift: 12, invalid: 10 },
    { shift: 24, invalid: 24 },
  ] as const)('drops unrestorable model notes and recovers at shift $shift', async ({ shift, invalid }) => {
    await control({ type: 'init', sensitivity: 3, inferenceIntervalMs: 5, generationId: 1, shiftSemitones: shift });
    let prediction: number = invalid;
    run.mockImplementation(async () => output(prediction));
    let sequence = 0;
    const feed = async (count: number) => {
      for (let index = 0; index < count; index += 1) {
        const buffer = send(sequence++);
        await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
      }
    };
    await feed(36);
    const notes = () => worker.postMessage.mock.calls
      .filter(([message]) => message.type === 'noteOn').map(([message]) => message.note);
    expect(notes()).toEqual([]);
    prediction = 36 + shift;
    await feed(24);
    expect(notes()).toEqual([36]);
  });

  it('can toggle diagnostic collection at runtime and dump state while inference is pending', async () => {
    await control({ type: 'setDiagnostics', config: null });
    await control({ type: 'dumpDiagnostics' });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'diagnosticState', diagnostics: undefined,
    }));
    await control({ type: 'setDiagnostics', config: {
      deviceLabel: 'test mic', sampleRate: 48_000, requestedEchoCancellation: true,
      actualEchoCancellation: true, shiftSemitones: 0, generationId: 1,
    } });
    let finish: ((value: ReturnType<typeof output>) => void) | undefined;
    run.mockImplementationOnce(() => new Promise<ReturnType<typeof output>>((resolve) => { finish = resolve; }));
    send(0);
    await control({ type: 'dumpDiagnostics' });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'diagnosticState', isInferring: true, sourceEndSample: 240,
      diagnostics: expect.objectContaining({ deviceLabel: 'test mic' }),
    }));
    if (!finish) throw new Error('inference did not start');
    finish(output());
    await vi.waitFor(() => expect(recycled()).toHaveLength(1));
  });

  it.each([12, 24])('keeps borrowed low-register PCM stable during deferred inference at shift +%s', async (shift) => {
    await control({ type: 'setShiftSemitones', shiftSemitones: shift, generationId: 1 });
    let finish: ((value: ReturnType<typeof output>) => void) | undefined;
    let borrowed: Float32Array | undefined;
    run.mockImplementationOnce((feeds: { audio: { data: Float32Array } }) => {
      borrowed = feeds.audio.data;
      return new Promise<ReturnType<typeof output>>((resolve) => { finish = resolve; });
    });
    const q = shift === 12 ? 2 : 4;
    for (let sequence = 0; sequence < q; sequence += 1) send(sequence);
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    if (!borrowed || !finish) throw new Error('inference did not start');
    const expected = borrowed.slice();
    for (let sequence = q; sequence < q * 3; sequence += 1) send(sequence);
    expect(borrowed).toEqual(expected);
    expect(run).toHaveBeenCalledTimes(1);
    finish(output());
    await vi.waitFor(() => expect(run.mock.calls.length).toBeGreaterThan(1));
  });

  it('fetches only used outputs and releases their tensors after processing', async () => {
    const result = output();
    run.mockResolvedValueOnce(result);
    const buffer = send(0);
    await vi.waitFor(() => expect(recycled()).toContain(buffer));
    expect(run).toHaveBeenCalledWith(expect.anything(), ['prediction', 'confidence', 'volume', 'cache_out']);
    for (const tensor of Object.values(result)) expect(tensor.dispose).toHaveBeenCalledTimes(1);
  });

  it('enables fast repeated strikes when a repeat-only mask is set after warmup', async () => {
    run.mockImplementation(async () => output(69));
    for (let sequence = 0; sequence < 48; sequence++) {
      if (sequence === 4) {
        await control({ type: 'setExpectedPitchCandidates', mask: 0, midis: [], repeatPitchClassMask: 1 << 9 });
      }
      const samples = Float32Array.from({ length: 240 }, (_, offset) => {
        if (sequence < 4) return 0;
        const sample = (sequence - 4) * 240 + offset;
        const strike = Math.min(2, Math.floor(sample / 3000)); // 62.5 ms
        const time = (sample - strike * 3000) / 48000;
        const phase = 2 * Math.PI * 440 * time;
        const level = (strike === 1 ? 0.07 : 0.2) * Math.exp(-time / 0.03);
        return level * (Math.sin(phase) + 0.25 * Math.sin(2 * phase));
      });
      const buffer = send(sequence, sequence * 240, 1, 0, undefined, samples);
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    const notes = worker.postMessage.mock.calls
      .filter(([message]) => message.type === 'noteOn').map(([message]) => message.note);
    expect(notes).toEqual([69, 69, 69]);
  });

  it('keeps a guided pitch change when only the expected mask is set', async () => {
    let prediction = 60;
    run.mockImplementation(async () => output(prediction));
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 0, midis: [60], repeatPitchClassMask: 0 });
    for (let sequence = 0; sequence < 16; sequence += 1) {
      const buffer = send(sequence);
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    prediction = 62;
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 2, midis: [62], repeatPitchClassMask: 0 });
    for (let sequence = 16; sequence < 32; sequence += 1) {
      const buffer = send(sequence);
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    const notes = worker.postMessage.mock.calls
      .filter(([message]) => message.type === 'noteOn').map(([message]) => message.note);
    expect(notes).toEqual([60, 62]);
  });

  it('detects a restrike after the repeat mask turns on during a held expected note', async () => {
    run.mockImplementation(async () => output(69));
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 9, midis: [69], repeatPitchClassMask: 0 });
    for (let sequence = 0; sequence < 48; sequence++) {
      if (sequence === 34) {
        await control({ type: 'setExpectedPitchCandidates', mask: 1 << 9, midis: [69], repeatPitchClassMask: 1 << 9 });
      }
      const samples = Float32Array.from({ length: 240 }, (_, offset) => {
        if (sequence < 4) return 0;
        const sample = (sequence - 4) * 240 + offset;
        const restrikeAt = 36 * 240;
        const local = sample < restrikeAt ? sample : sample - restrikeAt;
        const time = local / 48000;
        const phase = 2 * Math.PI * 440 * time;
        const level = (sample < restrikeAt ? 0.2 : 0.16) * Math.exp(-time / (sample < restrikeAt ? 0.12 : 0.03));
        return level * (Math.sin(phase) + 0.25 * Math.sin(2 * phase));
      });
      const buffer = send(sequence, sequence * 240, 1, 0, undefined, samples);
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    const notes = worker.postMessage.mock.calls
      .filter(([message]) => message.type === 'noteOn').map(([message]) => message.note);
    expect(notes).toEqual([69, 69]);
  });

  it('does not emit another noteOn for a sustained repeat pitch after a sequence gap', async () => {
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 4, midis: [64], repeatPitchClassMask: 1 << 4 });
    for (let sequence = 0; sequence < 10; sequence += 1) {
      const buffer = send(sequence);
      await vi.waitFor(() => expect(recycled()).toContain(buffer));
    }
    const noteOns = () => worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOn');
    expect(noteOns()).toHaveLength(1);
    for (let sequence = 20; sequence < 32; sequence += 1) {
      const buffer = send(sequence);
      await vi.waitFor(() => expect(recycled()).toContain(buffer));
    }
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOff', note: 64 }));
    expect(noteOns()).toHaveLength(1);
  });

  it('does not reset the in-flight cache when later chunks have a gap', async () => {
    const cacheAtRun: number[] = [];
    run.mockImplementation((feeds: { cache: { data: Float32Array } }) => {
      cacheAtRun.push(feeds.cache.data[0]);
      return Promise.resolve(output());
    });
    for (let i = 0; i < 6; i += 1) {
      const buffer = send(i);
      await vi.waitFor(() => expect(recycled()).toContain(buffer));
    }
    let release: (() => void) | undefined;
    let runningCache: Float32Array | undefined;
    const result = output();
    run.mockImplementationOnce((feeds: { cache: { data: Float32Array } }) => {
      runningCache = feeds.cache.data;
      return new Promise((resolve) => { release = () => resolve(result); });
    });
    const first = send(6);
    send(7);
    const resumed = send(30);
    // 欠落より前の推論は、入力cacheも結果もまだ正常。
    expect(runningCache?.[0]).toBe(1);
    if (!release) throw new Error('inference did not start');
    release();
    await vi.waitFor(() => expect(recycled()).toContain(resumed));
    expect(recycled()).toContain(first);
    for (const tensor of Object.values(result)) expect(tensor.dispose).toHaveBeenCalledTimes(1);
    // 新区間を推論するときだけcacheをクリアする。
    expect(cacheAtRun.at(-1)).toBe(0);
  });

  it('discards pending chunks on any sequence gap and resets before resuming like iOS', async () => {
    const cacheAtRun: number[] = [];
    run.mockImplementation((feeds: { cache: { data: Float32Array } }) => {
      cacheAtRun.push(feeds.cache.data[0]);
      return Promise.resolve(output());
    });
    for (let sequence = 0; sequence < 6; sequence += 1) {
      const buffer = send(sequence);
      await vi.waitFor(() => expect(recycled()).toContain(buffer));
    }
    let release: (() => void) | undefined;
    run.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(output()); }));
    const first = send(6);
    const queued = send(7);
    const resumed = send(9);
    expect(recycled()).toContain(queued);
    if (!release) throw new Error('inference did not start');
    release();
    await vi.waitFor(() => expect(recycled()).toContain(resumed));
    for (const buffer of [first, queued, resumed]) {
      expect(recycled().filter((returned) => returned === buffer)).toHaveLength(1);
    }
    expect(cacheAtRun.at(-1)).toBe(0);
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOff' }));
  });

  it.each([1, 128, 480, 481])('resets cache for any missing source samples like iOS: %s', async (gap) => {
    const cacheAtRun: number[] = [];
    run.mockImplementation((feeds: { cache: { data: Float32Array } }) => {
      cacheAtRun.push(feeds.cache.data[0]);
      return Promise.resolve(output());
    });
    const first = send(0);
    await vi.waitFor(() => expect(recycled()).toContain(first));
    const next = send(2, 240 + gap);
    await vi.waitFor(() => expect(recycled()).toContain(next));
    expect(cacheAtRun).toEqual([0, 0]);
    for (let sequence = 3; sequence < 65; sequence += 1) {
      send(sequence, (sequence - 1) * 240 + gap);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn', note: 64 }));
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'monitor', diagnostics: expect.objectContaining({ modelResetCount: 1, warmupFramesRemaining: 0 }),
    }));
  });

  it('includes capture-side waiting time in diagnostics', async () => {
    for (let sequence = 0; sequence < 60; sequence += 1) {
      send(sequence, sequence * 240, 1, 35);
      await Promise.resolve();
      await Promise.resolve();
    }
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'monitor', diagnostics: expect.objectContaining({ queueAgeMsP95: expect.any(Number) }),
    }));
    const monitor = worker.postMessage.mock.calls.find(([message]) => message.type === 'monitor')?.[0];
    expect(monitor.diagnostics.queueAgeMsP95).toBeGreaterThanOrEqual(35);
  });

  it('refills cache from real captured history after repeated gaps without changing generation or shift', async () => {
    const cacheAtRun: Float32Array[] = [];
    run.mockImplementation((feeds: { cache: { data: Float32Array } }) => {
      cacheAtRun.push(feeds.cache.data.slice());
      const result = output();
      // 履歴をゼロにするとconfidenceが下がるモデルの復帰を再現する。
      if (cacheAtRun.at(-1)?.[0] === 0) result.confidence.data[0] = 0.03;
      return Promise.resolve(result);
    });
    let restored = 0;
    for (let sequence = 0; sequence < 240; sequence += 1) {
      if (sequence % 12 === 6) sequence += 7;
      const history = sequence % 12 === 1 && sequence > 1
        ? Float32Array.from({ length: 3976 }, (_, i) => (i + 1) / 10000)
        : undefined;
      if (history) restored += 1;
      const buffer = send(sequence, sequence * 240, 1, 0, history);
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
      if (history) {
        expect(cacheAtRun.at(-1)).toEqual(history);
        expect(port.postMessage).toHaveBeenCalledWith({ type: 'recycleHistory', buffer: history.buffer }, [history.buffer]);
      }
    }
    expect(restored).toBeGreaterThan(5);
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn', note: 64 }));
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'monitor', diagnostics: expect.objectContaining({ cacheRecoveryCount: expect.any(Number), generationId: 1, shiftSemitones: 0 }),
    }));
    expect(port.postMessage.mock.calls.filter(([message]) => message.type === 'resetCapture')).toHaveLength(1);
  });

  it('recognizes expected pitches even when every observation follows a recovered 35ms gap', async () => {
    await control({ type: 'setOnsetConfig', config: { pitchStableFrames: 2, fastResponse: true } });
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 4, midis: [76] });
    run.mockImplementation(async () => output(76));
    for (let index = 1; index <= 12; index += 1) {
      const sequence = index * 8;
      const buffer = send(sequence, sequence * 240, 1, 0, new Float32Array(3976).fill(0.1));
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    const noteOns = worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOn');
    expect(noteOns).toHaveLength(1);
    expect(noteOns[0][0]).toMatchObject({ note: 76 });
    expect(noteOns[0][0].audioContextTime).toBeCloseTo(0.045, 6);
    expect(worker.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOff' }));
    await control({ type: 'dumpDiagnostics' });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      type: 'diagnosticState', diagnostics: expect.objectContaining({
        cacheRecoveryCount: 12, modelResetCount: 0, warmupFramesRemaining: 0, lastRejectReason: 'voiced',
      }),
    }));
  });

  it('does not invent an attack when expected octaves change on a steady captured F', async () => {
    await control({ type: 'setOnsetConfig', config: { pitchStableFrames: 2, fastResponse: true } });
    run.mockImplementation(async () => output(65));
    let sequence = 0;
    const feedTone = async (amplitude: number, count: number) => {
      for (let index = 0; index < count; index += 1) {
        const samples = Float32Array.from({ length: 240 }, (_, sample) =>
          amplitude * Math.sin(2 * Math.PI * 349.228231 * (sequence * 240 + sample) / 48_000));
        const buffer = send(sequence, sequence * 240, 1, 0, undefined, samples);
        sequence += 1;
        await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
      }
    };
    for (const midi of [65, 77, 65]) {
      await control({ type: 'setExpectedPitchCandidates', mask: 1 << 5, midis: [midi], repeatPitchClassMask: 1 << 5 });
      await feedTone(0.1, 16);
    }
    expect(worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOn')).toHaveLength(1);
    await feedTone(0.01, 8);
    await feedTone(0.1, 8);
    expect(worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOn')).toHaveLength(2);
  });

  it('keeps the repeat gate through recovered gaps and accepts a changed pitch without another warmup', async () => {
    await control({ type: 'setOnsetConfig', config: { pitchStableFrames: 2, fastResponse: true } });
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 4, midis: [64], repeatPitchClassMask: 1 << 4 });
    for (let index = 1; index <= 8; index += 1) {
      const sequence = index * 8;
      const buffer = send(sequence, sequence * 240, 1, 0, new Float32Array(3976).fill(0.1));
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    expect(worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOn')).toHaveLength(1);
    await control({ type: 'setExpectedPitchCandidates', mask: 1 << 2, midis: [62] });
    run.mockImplementation(async () => output(62));
    const buffer = send(72, 72 * 240, 1, 0, new Float32Array(3976).fill(0.1));
    await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn', note: 62 }));
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOff', note: 64 }));
  });

  it('releases a sustained note when recovered observations become silent', async () => {
    for (let index = 1; index <= 6; index += 1) {
      const sequence = index * 8;
      const buffer = send(sequence, sequence * 240, 1, 0, new Float32Array(3976).fill(0.1));
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    run.mockImplementation(async () => {
      const result = output(0);
      result.confidence.data[0] = 0;
      result.volume.data[0] = 1e-8;
      return result;
    });
    for (let index = 7; index <= 12; index += 1) {
      const sequence = index * 8;
      const buffer = send(sequence, sequence * 240, 1, 0, new Float32Array(3976));
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    expect(worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOn')).toHaveLength(1);
    expect(worker.postMessage.mock.calls.filter(([message]) => message.type === 'noteOff')).toHaveLength(1);
  });

  it.each([12, 24])('does not replace decimated cache with raw history at shift +%s', async (shift) => {
    await control({ type: 'setShiftSemitones', shiftSemitones: shift, generationId: 2 });
    const cacheAtRun: number[] = [];
    run.mockImplementation((feeds: { cache: { data: Float32Array } }) => {
      cacheAtRun.push(feeds.cache.data[0]);
      return Promise.resolve(output());
    });
    const history = new Float32Array(3976).fill(0.42);
    for (let sequence = 20; sequence < 24; sequence += 1) {
      const buffer = send(sequence, sequence * 240, 2, 0, sequence === 20 ? history : undefined);
      await vi.waitFor(() => expect(recycled()).toContain(buffer));
    }
    expect(cacheAtRun[0]).toBe(0);
    expect(port.postMessage).toHaveBeenCalledWith({ type: 'recycleHistory', buffer: history.buffer }, [history.buffer]);
  });

  it.each(['short', 'nonfinite'])('uses the normal cold reset for %s recovery history', async (invalid) => {
    const history = new Float32Array(invalid === 'short' ? 240 : 3976).fill(0.42);
    if (invalid === 'nonfinite') history[2000] = NaN;
    const cacheAtRun: number[] = [];
    run.mockImplementation((feeds: { cache: { data: Float32Array } }) => {
      cacheAtRun.push(feeds.cache.data[0]);
      return Promise.resolve(output());
    });
    const buffer = send(20, 4800, 1, 0, history);
    await vi.waitFor(() => expect(recycled()).toContain(buffer));
    expect(cacheAtRun).toEqual([0]);
    expect(worker.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn' }));
    await control({ type: 'dumpDiagnostics' });
    expect(worker.postMessage).toHaveBeenLastCalledWith(expect.objectContaining({
      diagnostics: expect.objectContaining({ modelResetCount: 1, cacheRecoveryCount: 0, warmupFramesRemaining: 3 }),
    }));
  });

  it('returns obsolete recovery buffers exactly once on a generation change', async () => {
    let release: (() => void) | undefined;
    run.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(output()); }));
    const history = new Float32Array(3976).fill(0.42);
    const active = send(20, 4800, 1, 0, history);
    await control({ type: 'setShiftSemitones', shiftSemitones: 12, generationId: 2 });
    if (!release) throw new Error('inference did not start');
    release();
    await vi.waitFor(() => expect(recycled()).toContain(active));
    expect(recycled().filter((buffer) => buffer === history.buffer)).toHaveLength(1);
    expect(worker.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn' }));
  });

  it.each([12, 24])('matches iOS low-register accumulation and restores concert pitch at shift +%s', async (shift) => {
    await control({ type: 'init', sensitivity: 3, generationId: 1, shiftSemitones: shift });
    const factor = shift === 12 ? 2 : 4;
    for (let sequence = 0; sequence < 12 * factor; sequence += 1) {
      const buffer = send(sequence);
      await Promise.resolve();
      await Promise.resolve();
      expect(recycled()).toContain(buffer);
      expect(run).toHaveBeenCalledTimes(Math.floor((sequence + 1) / factor));
    }
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn', note: 64 - shift }));
  });

  it('bounds a burst of gaps and processes the retained valid suffix after a slow inference', async () => {
    let release: (() => void) | undefined;
    run.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(output()); }));
    const first = send(0);
    const discarded: ArrayBufferLike[] = [];
    for (let sequence = 2; sequence < 100; sequence += 2) discarded.push(send(sequence));
    const resumed = send(100);
    if (!release) throw new Error('inference did not start');
    release();
    await vi.waitFor(() => expect(recycled()).toContain(resumed));
    // iOS同様、欠番ごとに待機音声を回収し、最新の100から再開する。
    expect(run).toHaveBeenCalledTimes(2);
    for (const buffer of [first, ...discarded, resumed]) {
      expect(recycled().filter((returned) => returned === buffer)).toHaveLength(1);
    }
    for (let sequence = 101; sequence < 107; sequence += 1) {
      const buffer = send(sequence);
      await vi.waitFor(() => expect(recycled()).toContain(buffer));
    }
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn', note: 64 }));
  });

  it.each(['cache', 'prediction', 'confidence', 'volume'])('recovers from non-finite %s without poisoning future frames', async (field) => {
    const invalid = output();
    if (field === 'cache') invalid.cache_out.data[0] = NaN;
    else if (field === 'prediction') invalid.prediction.data[0] = NaN;
    else if (field === 'confidence') invalid.confidence.data[0] = Infinity;
    else invalid.volume.data[0] = NaN;
    run.mockResolvedValueOnce(invalid);
    const failed = send(0);
    const next = send(1);
    await vi.waitFor(() => expect(recycled()).toContain(next));
    expect(recycled()).toContain(failed);
    expect(run).toHaveBeenCalledTimes(2);
    for (const tensor of Object.values(invalid)) expect(tensor.dispose).toHaveBeenCalledTimes(1);
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
  });

  it('recycles obsolete queued and in-flight buffers on a long gap and resumes with a fresh cache', async () => {
    let release: (() => void) | undefined;
    run.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(output()); }));
    const first = send(0);
    const queued = send(1);
    const resumed = send(30);
    expect(recycled()).toContain(queued);
    if (!release) throw new Error('inference did not start');
    release();
    await vi.waitFor(() => expect(recycled()).toContain(resumed));
    expect(recycled().filter((buffer) => buffer === first)).toHaveLength(1);
    expect(recycled().filter((buffer) => buffer === queued)).toHaveLength(1);
    expect(recycled().filter((buffer) => buffer === resumed)).toHaveLength(1);
    for (let sequence = 31; sequence < 37; sequence += 1) {
      send(sequence);
      await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(sequence - 28));
    }
    expect(worker.postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn', note: 64 }));
  });

  it('returns buffers discarded by a generation change', async () => {
    let release: (() => void) | undefined;
    const stale = output();
    run.mockImplementationOnce(() => new Promise((resolve) => { release = () => resolve(stale); }));
    const first = send(0);
    const queued = send(1);
    await control({ type: 'setShiftSemitones', shiftSemitones: 12, generationId: 2 });
    expect(recycled()).toContain(queued);
    if (!release) throw new Error('inference did not start');
    release();
    await vi.waitFor(() => expect(recycled()).toContain(first));
    expect(worker.postMessage).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'noteOn' }));
    for (const tensor of Object.values(stale)) expect(tensor.dispose).toHaveBeenCalledTimes(1);
  });

  it('recycles a failed inference buffer and continues processing', async () => {
    run.mockRejectedValueOnce(new Error('inference failed'));
    const failed = send(0);
    const next = send(1);
    await vi.waitFor(() => expect(recycled()).toContain(next));
    expect(recycled()).toContain(failed);
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'error', message: 'inference failed' });
    expect(run).toHaveBeenCalledTimes(2);
  });

  it('applies the repeat mask supplied at init, including after a shared worker is reused', async () => {
    await control({
      type: 'init', sensitivity: 3, generationId: 2, shiftSemitones: 0,
      expectedPitchMask: 1, expectedPitchMidis: [60], repeatPitchClassMask: 1,
      config: { pitchStableFrames: 1, fastResponse: false },
      diagnostics: { deviceLabel: 'test mic', sampleRate: 48_000, requestedEchoCancellation: false, actualEchoCancellation: false },
    });
    run.mockImplementation(async () => output(60));
    for (let sequence = 0; sequence < 8; sequence += 1) {
      const buffer = send(sequence, sequence * 240, 2);
      await vi.waitFor(() => expect(recycled()).toContain(buffer), { interval: 1 });
    }
    await control({ type: 'dumpDiagnostics' });
    const dump = worker.postMessage.mock.calls.at(-1)?.[0] as {
      frameTrace?: { repeatMask: number[] };
    };
    expect(dump.frameTrace?.repeatMask.at(-1)).toBe(1);
  });

  it('posts ready only after the first silent inference finishes', async () => {
    vi.resetModules();
    let finish: ((value: ReturnType<typeof output>) => void) | undefined;
    run.mockReset().mockImplementation(() => new Promise<ReturnType<typeof output>>((resolve) => {
      finish = resolve;
    }));
    worker = { onmessage: null, postMessage: vi.fn() };
    port = { onmessage: null, postMessage: vi.fn() };
    vi.stubGlobal('self', worker);
    await import('../pestoPitchWorker');
    const initPromise = control({
      type: 'init', sensitivity: 3, generationId: 1, shiftSemitones: 0, warmup: true,
    });
    await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(1));
    expect(worker.postMessage).not.toHaveBeenCalledWith({ type: 'ready' });
    if (!finish) throw new Error('warmup inference did not start');
    finish(output());
    await initPromise;
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'ready' });
  });

  it('scans missed hops during recoveryCache restore without double-firing on sustain and recovers a clear strike', async () => {
    const omega = (2 * Math.PI * 440 * 2 ** ((60 - 69) / 12)) / 48_000;
    const makeToneAt = (amp: number, startSample: number, len: number): Float32Array => (
      Float32Array.from({ length: len }, (_, i) => amp * Math.sin(omega * (startSample + i)))
    );
    await control({
      type: 'init', sensitivity: 3, generationId: 1, shiftSemitones: 0,
      expectedPitchMask: 0, expectedPitchMidis: [], repeatPitchClassMask: 0,
      config: { pitchStableFrames: 4, fastResponse: false },
    });
    run.mockImplementation(async () => output(60));
    for (let seq = 0; seq < 30; seq += 1) {
      const buf = send(seq, seq * 240, 1, 0, undefined, makeToneAt(0.2, seq * 240, 240));
      await vi.waitFor(() => expect(recycled()).toContain(buf), { interval: 1 });
    }
    const noteOnCount = () => worker.postMessage.mock.calls.filter(([m]) => m.type === 'noteOn').length;
    expect(noteOnCount()).toBe(1);

    // Sustained recovery cache across 5 missed hops (1200 samples) -> no double trigger.
    const sustainStart = 35 * 240;
    const sustainHistory = makeToneAt(0.2, sustainStart - 3976, 3976);
    const sustainBuf = send(35, sustainStart, 1, 0, sustainHistory, makeToneAt(0.2, sustainStart, 240));
    await vi.waitFor(() => expect(recycled()).toContain(sustainBuf), { interval: 1 });
    for (let seq = 36; seq < 48; seq += 1) {
      const buf = send(seq, seq * 240, 1, 0, undefined, makeToneAt(0.2, seq * 240, 240));
      await vi.waitFor(() => expect(recycled()).toContain(buf), { interval: 1 });
    }
    expect(noteOnCount()).toBe(1);

    // Recovery cache with a clear dip + transient break + rise inside the 5 missed hops -> recovers noteOn!
    const strikeStart = 53 * 240;
    const strikeHistory = makeToneAt(0.2, strikeStart - 3976, 3976);
    const seedEnd = 3976 - 5 * 240;
    strikeHistory.set(makeToneAt(0.03, strikeStart - 5 * 240, 480), seedEnd);
    const noisyAttack = Float32Array.from({ length: 240 }, (_, i) => (i % 2 === 0 ? 0.15 : -0.15));
    strikeHistory.set(noisyAttack, seedEnd + 480);
    strikeHistory.set(makeToneAt(0.22, strikeStart - 2 * 240, 480), seedEnd + 720);

    const strikeBuf = send(53, strikeStart, 1, 0, strikeHistory, makeToneAt(0.22, strikeStart, 240));
    await vi.waitFor(() => expect(recycled()).toContain(strikeBuf), { interval: 1 });
    for (let seq = 54; seq < 66; seq += 1) {
      const buf = send(seq, seq * 240, 1, 0, undefined, makeToneAt(0.22, seq * 240, 240));
      await vi.waitFor(() => expect(recycled()).toContain(buf), { interval: 1 });
    }
    expect(noteOnCount()).toBe(2);
  });
});
