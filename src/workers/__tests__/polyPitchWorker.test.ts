import { vi } from 'vitest';
import { MIDI_PIANO_MIN } from '@/utils/pitchInput/polyPitchActiveSet';

const workerEngineMocks = vi.hoisted(() => {
  const push = vi.fn();
  const setSensitivity = vi.fn();
  const initPolyPitchWorkerEngine = vi.fn(
    async (inputRate = 48_000, _initialSensitivity = 5) => ({
      detector: { push, setSensitivity },
      kernelId: 'test-kernel',
      inputRate,
    }),
  );
  return { push, setSensitivity, initPolyPitchWorkerEngine };
});

vi.mock('@/utils/pitchInput/polyPitchPleaseWorkerEngine', () => ({
  initPolyPitchWorkerEngine: workerEngineMocks.initPolyPitchWorkerEngine,
}));

interface WorkerHarness {
  onmessage: ((event: { data: unknown; ports: unknown[] }) => Promise<void>) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

interface PortHarness {
  onmessage: ((event: { data: unknown }) => void) | null;
  postMessage: ReturnType<typeof vi.fn>;
}

describe('polyPitchWorker', () => {
  let worker: WorkerHarness;
  let port: PortHarness;

  const control = async (data: unknown, ports: unknown[] = []) => {
    if (!worker.onmessage) throw new Error('worker not initialized');
    await worker.onmessage({ data, ports });
  };

  const send = (sequence: number, start = sequence * 240, activeGeneration = 1) => {
    const samples = new Float32Array(240).fill(0.1);
    if (!port.onmessage) throw new Error('port not connected');
    port.onmessage({
      data: {
        type: 'audioChunk',
        generationId: activeGeneration,
        sequence,
        sourceStartSample: start,
        sourceEndSample: start + 240,
        sourceEndTimeSec: (start + 240) / 48_000,
        samples,
        rawRmsDbfs: -20,
        rawPeak: 0.1,
        clipCount: 0,
      },
    });
    return samples.buffer;
  };

  const recycled = () => port.postMessage.mock.calls.map(([message]) => message.buffer).filter(Boolean);

  beforeEach(async () => {
    vi.resetModules();
    workerEngineMocks.push.mockReset().mockImplementation(() => {
      const probs = new Float32Array(88);
      probs[64 - MIDI_PIANO_MIN] = 0.95;
      return [{ probs }];
    });
    workerEngineMocks.setSensitivity.mockReset();
    workerEngineMocks.initPolyPitchWorkerEngine.mockClear();
    worker = { onmessage: null, postMessage: vi.fn() };
    port = { onmessage: null, postMessage: vi.fn() };
    vi.stubGlobal('self', worker);
    await import('../polyPitchWorker');
    await control({ type: 'connectPort' }, [port]);
    await control({
      type: 'init',
      generationId: 1,
      expectedPitchClassMask: 0,
    });
    worker.postMessage.mockClear();
  });

  afterEach(() => vi.unstubAllGlobals());

  it('recycles buffers and emits noteOn from PitchPlease frames', async () => {
    const buffer = send(0);
    await vi.waitFor(() => expect(recycled()).toContain(buffer));
    const noteOn = worker.postMessage.mock.calls.find(
      ([message]) => message.type === 'noteOn',
    );
    expect(noteOn?.[0]).toMatchObject({ note: 64 });
  });

  it('drops audio from stale generations', () => {
    send(0, 0, 2);
    expect(recycled()).toHaveLength(1);
    expect(workerEngineMocks.push).not.toHaveBeenCalled();
  });

  it('noteOn に frame.t を反映した audioContextTime を付与する', () => {
    workerEngineMocks.push.mockImplementation(() => {
      const probs = new Float32Array(88);
      probs[64 - MIDI_PIANO_MIN] = 0.95;
      return [{ probs, t: 0.04 }];
    });
    send(0, 0, 1);
    const noteOn = worker.postMessage.mock.calls.find(
      ([message]) => message.type === 'noteOn',
    );
    expect(noteOn?.[0]).toMatchObject({
      note: 64,
      audioContextTime: 0.04,
      level: 95,
    });
    expect(typeof noteOn?.[0].captureQueueAgeMs).toBe('number');
    expect(typeof noteOn?.[0].workerQueueAgeMs).toBe('number');
    expect(typeof noteOn?.[0].processMs).toBe('number');
  });

  it('無音が一定時間続くと推論をスキップし、音量復帰で即座に推論を再開する', () => {
    workerEngineMocks.push.mockImplementation(() => []);
    const sendSilent = (sequence: number, rawRmsDbfs: number) => {
      const start = sequence * 480;
      const samples = new Float32Array(480);
      port.onmessage?.({
        data: {
          type: 'audioChunk',
          generationId: 1,
          sequence,
          sourceStartSample: start,
          sourceEndSample: start + 480,
          sourceEndTimeSec: (start + 480) / 48_000,
          samples,
          rawRmsDbfs,
          rawPeak: 0,
          clipCount: 0,
        },
      });
    };

    // 40チャンク (400ms) まではホールド、それ以降の無音は推論スキップ
    for (let i = 0; i < 50; i += 1) {
      sendSilent(i, -90);
    }
    expect(workerEngineMocks.push.mock.calls.length).toBeLessThan(50);

    const callsBeforeWake = workerEngineMocks.push.mock.calls.length;
    sendSilent(50, -25);
    expect(workerEngineMocks.push.mock.calls.length).toBe(callsBeforeWake + 1);
  });

  it('診断ONでも無音スキップの判定は変えない', async () => {
    workerEngineMocks.push.mockImplementation(() => []);
    await control({ type: 'setDiagnostics', enabled: true });
    const sendSilent = (sequence: number) => {
      const start = sequence * 480;
      port.onmessage?.({
        data: {
          type: 'audioChunk',
          generationId: 1,
          sequence,
          sourceStartSample: start,
          sourceEndSample: start + 480,
          sourceEndTimeSec: (start + 480) / 48_000,
          samples: new Float32Array(480),
          rawRmsDbfs: -90,
          rawPeak: 0,
          clipCount: 0,
        },
      });
    };
    for (let i = 0; i < 50; i += 1) {
      sendSilent(i);
    }
    expect(workerEngineMocks.push.mock.calls.length).toBeLessThan(50);
  });

  it('ドロップ後の frame.t が永久ドリフトせず最新チャンク基準で計算される', () => {
    workerEngineMocks.push.mockImplementation(() => {
      const probs = new Float32Array(88);
      probs[64 - MIDI_PIANO_MIN] = 0.95;
      return [{ probs, t: 0.01 }];
    });
    // sequence 0 (0..480) 後に 0.5秒 (24000 samples) ドロップした想定で sequence 51 を送信
    const samples = new Float32Array(480).fill(0.1);
    port.onmessage?.({
      data: {
        type: 'audioChunk',
        generationId: 1,
        sequence: 51,
        sourceStartSample: 24_000,
        sourceEndSample: 24_480,
        sourceEndTimeSec: 24_480 / 48_000,
        samples,
        rawRmsDbfs: -20,
        rawPeak: 0.1,
        clipCount: 0,
      },
    });
    const noteOn = worker.postMessage.mock.calls.find(
      ([message]) => message.type === 'noteOn',
    );
    // pushedSamplesToDetector=480 (0.01s), sourceEndTimeSec=0.51s => effectiveStart=0.50s, frame.t=0.01s => 0.51s
    expect(noteOn?.[0]?.audioContextTime).toBeCloseTo(24_480 / 48_000, 5);
  });

  it('init の voiceSensitivity をエンジン初期化と setSensitivity に渡す', async () => {
    expect(workerEngineMocks.initPolyPitchWorkerEngine).toHaveBeenCalledWith(48_000, 3);
    expect(workerEngineMocks.setSensitivity).toHaveBeenCalledWith(3);
  });

  it('setSensitivity メッセージで detector を更新する', async () => {
    await control({ type: 'setSensitivity', level: 5 });
    expect(workerEngineMocks.setSensitivity).toHaveBeenCalledWith(5);
  });

  it('setInstrumentFamily でも感度スケールを再適用する', async () => {
    await control({ type: 'setInstrumentFamily', family: 'sustained' });
    expect(workerEngineMocks.setSensitivity).toHaveBeenCalledWith(3);
  });
});

describe('polyPitchWorker init voiceSensitivity', () => {
  let worker: WorkerHarness;
  let port: PortHarness;

  const control = async (data: unknown, ports: unknown[] = []) => {
    if (!worker.onmessage) throw new Error('worker not initialized');
    await worker.onmessage({ data, ports });
  };

  beforeEach(async () => {
    vi.resetModules();
    workerEngineMocks.push.mockReset().mockImplementation(() => {
      const probs = new Float32Array(88);
      probs[64 - MIDI_PIANO_MIN] = 0.95;
      return [{ probs }];
    });
    workerEngineMocks.setSensitivity.mockReset();
    workerEngineMocks.initPolyPitchWorkerEngine.mockClear();
    worker = { onmessage: null, postMessage: vi.fn() };
    port = { onmessage: null, postMessage: vi.fn() };
    vi.stubGlobal('self', worker);
    await import('../polyPitchWorker');
    await control({ type: 'connectPort' }, [port]);
    await control({
      type: 'init',
      generationId: 7,
      expectedPitchClassMask: 0,
      voiceSensitivity: 5,
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it('非デフォルト voiceSensitivity をエンジン初期化と setSensitivity に渡す', () => {
    expect(workerEngineMocks.initPolyPitchWorkerEngine).toHaveBeenCalledWith(48_000, 5);
    expect(workerEngineMocks.setSensitivity).toHaveBeenCalledWith(5);
  });
});