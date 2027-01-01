import { vi } from 'vitest';
import { pitchDiagnosticRecording } from '@/utils/pitchInput/pitchDiagnosticRecording';
import { PitchInputController } from '@/utils/PitchInputController';

vi.mock('@/utils/logger', () => ({ log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('@/utils/globalAudience', () => ({ shouldUseEnglishCopy: () => false }));

const constraints = {
  deviceId: { exact: 'external-mic' },
  channelCount: { ideal: 2 },
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

describe('PitchInputController microphone setup', () => {
  const applyConstraints = vi.fn().mockResolvedValue(undefined);
  const stop = vi.fn();
  const getUserMedia = vi.fn();
  const getSettings = vi.fn<() => MediaTrackSettings>();
  const postMessage = vi.fn();
  const createWorklet = vi.fn();
  let controller: PitchInputController;
  let worker: EventTarget;
  let respondToDiagnosticDump = false;

  beforeEach(() => {
    vi.clearAllMocks();
    respondToDiagnosticDump = true;
    PitchInputController.clearCachedPermission();
    applyConstraints.mockResolvedValue(undefined);
    getSettings.mockReturnValue({ deviceId: 'external-mic', echoCancellation: true });
    const track = Object.assign(new EventTarget(), { readyState: 'live', getSettings, applyConstraints, stop });
    getUserMedia.mockResolvedValue({ getAudioTracks: () => [track], getTracks: () => [track] });
    vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
    vi.stubGlobal('MessageChannel', class { port1 = {}; port2 = {}; });
    worker = new EventTarget();
    vi.stubGlobal('Worker', class {
      addEventListener(...args: Parameters<EventTarget['addEventListener']>) { worker.addEventListener(...args); }
      removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { worker.removeEventListener(...args); }
      postMessage(message: { type: string }) {
        postMessage(message);
        if (message.type === 'init') {
          queueMicrotask(() => worker.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' } })));
        } else if (message.type === 'dumpDiagnostics' && respondToDiagnosticDump) {
          queueMicrotask(() => worker.dispatchEvent(new MessageEvent('message', {
            data: { type: 'diagnosticState', isInferring: false, sourceEndSample: 120 },
          })));
        }
      }
      terminate() {}
    });
    vi.stubGlobal('AudioWorkletNode', class extends EventTarget {
      constructor(...args: unknown[]) { super(); createWorklet(...args); }
      port = { postMessage: () => undefined, close: () => undefined };
      connect() {}
      disconnect() {}
    });
    vi.stubGlobal('AudioContext', class extends EventTarget {
      state = 'running';
      baseLatency = 0;
      sampleRate = 48000;
      audioWorklet = { addModule: async () => undefined };
      createGain() { return { gain: { value: 0 }, connect: () => undefined, disconnect: () => undefined }; }
      createMediaStreamSource() { return { connect: () => undefined, disconnect: () => undefined }; }
      async close() {}
    });
    controller = new PitchInputController({ onNoteOn: vi.fn(), onNoteOff: vi.fn() });
  });

  afterEach(async () => {
    await controller.disconnect();
    PitchInputController.disposeSharedPestoWorker();
    PitchInputController.clearCachedPermission();
    PitchInputController.setDiagnosticRecording(false);
    vi.unstubAllGlobals();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('passes the selected sensitivity scale on initialization and on live changes', async () => {
    controller.setSensitivity(9, 'mono10');
    expect(await controller.connect('external-mic')).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'init', sensitivity: 9, sensitivityScale: 'mono10',
    }));
    controller.setSensitivity(12, 'mono10');
    expect(postMessage).toHaveBeenCalledWith({ type: 'setSensitivity', sensitivity: 12, sensitivityScale: 'mono10' });
    controller.setSensitivity(15, 'mono10');
    expect(postMessage).toHaveBeenCalledWith({ type: 'setSensitivity', sensitivity: 12, sensitivityScale: 'mono10' });
    controller.setSensitivity(4);
    expect(postMessage).toHaveBeenCalledWith({ type: 'setSensitivity', sensitivity: 4, sensitivityScale: 'ui5' });
    expect(controller.getSensitivity()).toBe(4);
  });

  it('rejects connect after destroy', async () => {
    controller.destroy();
    expect(await controller.connect('external-mic')).toBe(false);
    expect(controller.isConnected()).toBe(false);
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it('uses the same AGC/NS settings for permission capture and fresh connections', async () => {
    expect(await PitchInputController.requestMicrophonePermission('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenLastCalledWith({ audio: constraints, video: false });
    expect(await controller.connect('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(applyConstraints).toHaveBeenCalledWith(constraints);
    await controller.disconnect();
    expect(stop).toHaveBeenCalled();
    expect(await controller.connect('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenLastCalledWith({ audio: constraints, video: false });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it('releases a cached microphone when applying its constraints fails', async () => {
    await PitchInputController.requestMicrophonePermission('external-mic');
    applyConstraints.mockRejectedValueOnce(new Error('constraints failed'));
    expect(await controller.connect('external-mic')).toBe(false);
    expect(stop).toHaveBeenCalled();
    expect(controller.isConnected()).toBe(false);
  });

  it('captures stereo and configures the Worklet to read only Input 2, including cached permission streams', async () => {
    getSettings.mockReturnValue({ deviceId: 'external-mic', channelCount: 2 });
    await PitchInputController.requestMicrophonePermission('external-mic');
    PitchInputController.setDiagnosticRecording(true);
    expect(await controller.connect('external-mic', 2)).toBe(true);
    expect(applyConstraints).toHaveBeenLastCalledWith({ ...constraints, echoCancellation: false, channelCount: { min: 2 } });
    expect(createWorklet).toHaveBeenLastCalledWith(expect.anything(), 'pesto-capture-processor', {
      channelCountMode: 'max', channelInterpretation: 'discrete', processorOptions: { inputChannel: 1 },
    });
    expect(pitchDiagnosticRecording.snapshot().entries.find((entry) => entry.event === 'connected')?.details).toMatchObject({
      inputChannel: 2, captureChannelCount: 2,
    });
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'monitor' } }));
    expect(PitchInputController.getLatencyStats()).toMatchObject({ inputChannel: 2, captureChannelCount: 2 });
    expect(await controller.connect('external-mic', 2)).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(applyConstraints).toHaveBeenLastCalledWith({ ...constraints, echoCancellation: false, channelCount: { min: 2 } });
  });

  it('rejects Input 2 when actual channel count is 1 and releases the microphone', async () => {
    getSettings.mockReturnValue({ deviceId: 'external-mic', channelCount: 1 });
    expect(await controller.connect('external-mic', 2)).toBe(false);
    expect(controller.isConnected()).toBe(false);
    expect(stop).toHaveBeenCalled();
    expect(createWorklet).not.toHaveBeenCalled();
    expect(PitchInputController.getLatencyStats().inputError).toContain('入力2を選択できません');
  });

  it('connects Input 3 when the browser reports enough channels', async () => {
    getSettings.mockReturnValue({ deviceId: 'external-mic', channelCount: 4 });
    expect(await controller.connect('external-mic', 3)).toBe(true);
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { ...constraints, echoCancellation: false, channelCount: { min: 3 } },
      video: false,
    });
    expect(createWorklet).toHaveBeenLastCalledWith(expect.anything(), 'pesto-capture-processor', {
      channelCountMode: 'max', channelInterpretation: 'discrete', processorOptions: { inputChannel: 2 },
    });
  });

  it('reports unsupported stereo capture separately from microphone permission errors', async () => {
    getUserMedia.mockRejectedValueOnce(Object.assign(new Error('unsupported'), { name: 'OverconstrainedError', constraint: 'channelCount' }));
    expect(await controller.connect('external-mic', 2)).toBe(false);
    expect(PitchInputController.getLatencyStats().inputError).toContain('入力2を選択できません');
  });

  it('always requests echo cancellation off and retains a cached permission stream on reconnection', async () => {
    await PitchInputController.requestMicrophonePermission('external-mic');
    expect(await controller.connect('external-mic')).toBe(true);
    expect(applyConstraints).toHaveBeenLastCalledWith(constraints);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(await controller.connect('external-mic')).toBe(true);
    expect(applyConstraints).toHaveBeenLastCalledWith(constraints);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('requests permission with echo cancellation off', async () => {
    expect(await PitchInputController.requestMicrophonePermission('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: constraints, video: false,
    });
  });

  it('requests echo cancellation when enabled and reacquires the cached microphone after a toggle', async () => {
    await PitchInputController.requestMicrophonePermission('external-mic');
    expect(await controller.connect('external-mic', 1, 'pesto', true)).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { ...constraints, echoCancellation: true },
      video: false,
    });
    expect(stop).toHaveBeenCalled();
    expect(await controller.connect('external-mic', 1, 'pesto', true)).toBe(true);
    expect(applyConstraints).toHaveBeenLastCalledWith({ ...constraints, echoCancellation: true });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
    expect(await controller.connect('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenLastCalledWith({ audio: constraints, video: false });
  });

  it('does not keep echo cancellation when a saved microphone falls back to the default input', async () => {
    const { useGameStore } = await import('@/stores/gameStore');
    useGameStore.getState().resetSettings();
    useGameStore.getState().updateSettings({ inputMethod: 'voice' });
    useGameStore.getState().setVoiceEchoCancellation(true);
    getUserMedia.mockRejectedValueOnce(
      Object.assign(new DOMException('device not found', 'OverconstrainedError'), { constraint: 'deviceId' }),
    );
    expect(await controller.connect('missing-mic', 1, 'pesto', true)).toBe(true);
    expect(getUserMedia).toHaveBeenLastCalledWith({
      audio: { ...constraints, deviceId: undefined, echoCancellation: false },
      video: false,
    });
    expect(useGameStore.getState().voiceEchoCancellation).toBe(false);
  });

  it('records requested and actual echo cancellation separately, including after recording starts', async () => {
    getSettings.mockReturnValue({ deviceId: 'external-mic', echoCancellation: true });
    await controller.connect('external-mic');
    PitchInputController.setDiagnosticRecording(true);
    expect(postMessage).toHaveBeenLastCalledWith({
      type: 'setDiagnostics',
      config: expect.objectContaining({ requestedEchoCancellation: false, actualEchoCancellation: true }),
    });
    getSettings.mockReturnValue({ deviceId: 'external-mic', echoCancellation: false });
    await controller.connect('external-mic', 1, 'pesto', true);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'init',
      diagnostics: expect.objectContaining({ requestedEchoCancellation: true, actualEchoCancellation: false }),
    }));
    expect(pitchDiagnosticRecording.snapshot().entries.filter((entry) => entry.event === 'connected').at(-1)?.details).toMatchObject({
      echoCancellation: true, trackSettings: { echoCancellation: false },
    });
  });

  it('retains monitor and lifecycle history after disconnecting', async () => {
    PitchInputController.setDiagnosticRecording(true);
    await controller.connect('external-mic');
    worker.dispatchEvent(new MessageEvent('message', { data: {
      type: 'monitor', captureIntervalMs: 50, inferenceMs: 40, inputLevelDb: -20,
    } }));
    document.dispatchEvent(new Event('visibilitychange'));
    worker.dispatchEvent(new MessageEvent('error', { data: {} }));
    await controller.disconnect();
    const entries = pitchDiagnosticRecording.snapshot().entries;
    expect(entries.map((entry) => entry.event)).toEqual(expect.arrayContaining([
      'connectStarted', 'connected', 'monitor', 'document:visibilitychange', 'workerError', 'disconnect',
    ]));
    expect(entries.find((entry) => entry.event === 'monitor')?.details).toMatchObject({
      monitor: { inputLevelDb: -20, inferenceMs: 40 },
    });
    const length = entries.length;
    document.dispatchEvent(new Event('visibilitychange'));
    expect(pitchDiagnosticRecording.snapshot().entries).toHaveLength(length);
  });

  it('reports measured audio level independently of inference duration', async () => {
    await controller.connect('external-mic');
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'monitor', captureIntervalMs: 5, inferenceMs: 30, inputLevelDb: -42 } }));
    expect(PitchInputController.getLatencyStats().inputLevelDb).toBe(-42);
    worker.dispatchEvent(new MessageEvent('message', { data: { type: 'monitor', captureIntervalMs: 5, inferenceMs: 1, inputLevelDb: -42 } }));
    expect(PitchInputController.getLatencyStats().inputLevelDb).toBe(-42);
    await controller.disconnect();
    expect(PitchInputController.getLatencyStats().inputLevelDb).toBeNull();
  });

  it('downloads collected history even when the Worker cannot answer the state request', async () => {
    respondToDiagnosticDump = false;
    PitchInputController.setDiagnosticRecording(true);
    await controller.connect('external-mic');
    const download = vi.spyOn(pitchDiagnosticRecording, 'download').mockImplementation(() => undefined);
    vi.useFakeTimers();
    const request = PitchInputController.downloadDiagnostics();
    expect(download).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1500);
    await request;
    expect(download).toHaveBeenCalledOnce();
    expect(pitchDiagnosticRecording.snapshot().entries.map((entry) => entry.event)).toContain('workerStateTimeout');
    vi.useRealTimers();
  });

  it('records workerState after stopping when downloading diagnostics', async () => {
    respondToDiagnosticDump = true;
    PitchInputController.setDiagnosticRecording(true);
    await controller.connect('external-mic');
    PitchInputController.setDiagnosticRecording(false);
    const download = vi.spyOn(pitchDiagnosticRecording, 'download').mockImplementation(() => undefined);
    await PitchInputController.downloadDiagnostics();
    expect(download).toHaveBeenCalledOnce();
    const events = pitchDiagnosticRecording.snapshot().entries.map((entry) => entry.event);
    expect(events).toContain('exportState');
    expect(events).toContain('workerState');
  });

  const stubCountingWorkers = (): { count: () => number; terminated: () => number } => {
    let workerCount = 0;
    let terminateCount = 0;
    vi.stubGlobal('Worker', class {
      private readonly target = new EventTarget();
      constructor() { workerCount += 1; }
      addEventListener(...args: Parameters<EventTarget['addEventListener']>) { this.target.addEventListener(...args); }
      removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { this.target.removeEventListener(...args); }
      postMessage(message: { type: string }) {
        postMessage(message);
        if (message.type === 'init') {
          queueMicrotask(() => this.target.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' } })));
        } else if (message.type === 'dumpDiagnostics') {
          queueMicrotask(() => this.target.dispatchEvent(new MessageEvent('message', {
            data: { type: 'diagnosticState', isInferring: false, sourceEndSample: 0 },
          })));
        }
      }
      terminate() { terminateCount += 1; }
    });
    return { count: () => workerCount, terminated: () => terminateCount };
  };

  it('hands the prepared PESTO worker to one connection and terminates it on disconnect', async () => {
    const workers = stubCountingWorkers();

    await PitchInputController.prepareSharedPestoWorker();
    expect(workers.count()).toBe(1);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'init', warmup: true }));

    expect(await controller.connect('external-mic')).toBe(true);
    expect(workers.count()).toBe(1);
    await controller.disconnect();
    expect(workers.terminated()).toBe(1);

    // The next stage prepares its own worker instead of inheriting the previous one.
    await PitchInputController.prepareSharedPestoWorker();
    expect(workers.count()).toBe(2);
    expect(await controller.connect('external-mic')).toBe(true);
    expect(workers.count()).toBe(2);
    await controller.disconnect();
    expect(workers.terminated()).toBe(2);
  });

  it('gives overlapping connections separate PESTO workers', async () => {
    const workers = stubCountingWorkers();
    const next = new PitchInputController({ onNoteOn: vi.fn(), onNoteOff: vi.fn() });

    await PitchInputController.prepareSharedPestoWorker();
    expect(await controller.connect('external-mic')).toBe(true);
    // The previous screen has not finished disconnecting when the next one connects.
    expect(await next.connect('external-mic')).toBe(true);
    expect(workers.count()).toBe(2);

    await controller.disconnect();
    expect(workers.terminated()).toBe(1);
    expect(next.isConnected()).toBe(true);
    await next.disconnect();
    expect(workers.terminated()).toBe(2);
  });

  it('terminates a claimed PESTO worker whose preparation fails and connects the next one', async () => {
    let workerCount = 0;
    let terminateCount = 0;
    let failPreparation: () => void = () => undefined;
    vi.stubGlobal('Worker', class {
      private readonly target = new EventTarget();
      private readonly index: number;
      constructor() {
        workerCount += 1;
        this.index = workerCount;
        if (this.index === 1) {
          failPreparation = () => this.target.dispatchEvent(new ErrorEvent('error', { message: 'boom' }));
        }
      }
      addEventListener(...args: Parameters<EventTarget['addEventListener']>) { this.target.addEventListener(...args); }
      removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { this.target.removeEventListener(...args); }
      postMessage(message: { type: string }) {
        postMessage(message);
        if (message.type === 'init' && this.index > 1) {
          queueMicrotask(() => this.target.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' } })));
        } else if (message.type === 'dumpDiagnostics') {
          queueMicrotask(() => this.target.dispatchEvent(new MessageEvent('message', {
            data: { type: 'diagnosticState', isInferring: false, sourceEndSample: 0 },
          })));
        }
      }
      terminate() { terminateCount += 1; }
    });

    const prepared = PitchInputController.prepareSharedPestoWorker();
    const connecting = controller.connect('external-mic');
    // Let the connection claim the still-preparing worker before it fails.
    await vi.waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await new Promise((resolve) => { setTimeout(resolve, 0); });
    failPreparation();
    expect(await connecting).toBe(false);
    await expect(prepared).rejects.toThrow('Worker init failed');
    expect(terminateCount).toBe(1);
    expect(workerCount).toBe(1);

    expect(await controller.connect('external-mic')).toBe(true);
    expect(workerCount).toBe(2);
  });

  it('reuses the prepared PESTO worker across reconnects only while keepAlive is requested', async () => {
    const workers = stubCountingWorkers();

    await PitchInputController.prepareSharedPestoWorker({ keepAlive: true });
    expect(await controller.connect('external-mic')).toBe(true);
    await controller.disconnect();
    expect(await controller.connect('external-mic')).toBe(true);
    await controller.disconnect();
    expect(workers.count()).toBe(1);
    expect(workers.terminated()).toBe(0);

    PitchInputController.disposeSharedPestoWorker();
    expect(workers.terminated()).toBe(1);

    // Disposing also ends keepAlive, so later connections go back to one worker each.
    await PitchInputController.prepareSharedPestoWorker();
    expect(await controller.connect('external-mic')).toBe(true);
    await controller.disconnect();
    expect(workers.terminated()).toBe(2);
  });

  it('sends score candidates on init and restores them after reconnecting', async () => {
    const candidates = { pitchClassMask: 1, midis: [60], repeatPitchClassMask: 1 };
    controller.setExpectedPitchCandidates(candidates);
    expect(await controller.connect('external-mic')).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'init',
      expectedPitchMask: 1,
      expectedPitchMidis: [60],
      repeatPitchClassMask: 1,
    }));
    await controller.disconnect();
    postMessage.mockClear();
    expect(await controller.connect('external-mic')).toBe(true);
    expect(postMessage).toHaveBeenCalledWith(expect.objectContaining({
      type: 'init',
      expectedPitchMask: 1,
      expectedPitchMidis: [60],
      repeatPitchClassMask: 1,
    }));
  });

  it('records worker delivery delay and burst size when diagnostic recording is on', async () => {
    PitchInputController.setDiagnosticRecording(true);
    expect(await controller.connect('external-mic')).toBe(true);
    const postedAtMs = performance.now() - 4;
    worker.dispatchEvent(new MessageEvent('message', {
      data: { type: 'noteOn', note: 60, audioContextTime: 1, postedAtMs },
    }));
    worker.dispatchEvent(new MessageEvent('message', {
      data: { type: 'noteOn', note: 60, audioContextTime: 1.1, postedAtMs: postedAtMs + 1 },
    }));
    const noteOns = pitchDiagnosticRecording.snapshot().entries.filter((entry) => entry.event === 'noteOn');
    expect(noteOns).toHaveLength(2);
    expect(noteOns[0]?.details).toMatchObject({
      note: 60,
      workerPostedAtMs: postedAtMs,
      burstCount: 1,
    });
    expect(noteOns[0]?.details).toEqual(expect.objectContaining({
      deliveryDelayMs: expect.any(Number),
    }));
    expect(noteOns[1]?.details).toMatchObject({ burstCount: 2 });
  });

  it('prefers postedEpochMs for cross-thread deliveryDelayMs and exports histogram stats', async () => {
    PitchInputController.setDiagnosticRecording(true);
    expect(await controller.connect('external-mic')).toBe(true);
    const timeOrigin = typeof performance.timeOrigin === 'number' ? performance.timeOrigin : 0;
    const postedEpochMs = timeOrigin + performance.now() - 12;
    worker.dispatchEvent(new MessageEvent('message', {
      data: { type: 'noteOn', note: 60, audioContextTime: 1, postedEpochMs, postedAtMs: 0 },
    }));
    worker.dispatchEvent(new MessageEvent('message', {
      data: { type: 'monitor', captureIntervalMs: 5, inferenceMs: 4, inputLevelDb: -20 },
    }));
    const stats = PitchInputController.getLatencyStats();
    expect(stats.maxBurstCount).toBe(1);
    expect(stats.mainDeliveryDelayMs?.p95).toBeGreaterThanOrEqual(10);
    const download = vi.spyOn(pitchDiagnosticRecording, 'download').mockImplementation(() => undefined);
    await PitchInputController.downloadDiagnostics();
    expect(download).toHaveBeenCalledOnce();
    const exportEntry = pitchDiagnosticRecording.snapshot().entries.find((e) => e.event === 'exportState');
    expect(exportEntry?.details).toMatchObject({
      maxBurstCount: 1,
      mainDeliveryDelayMs: expect.objectContaining({ p95: expect.any(Number) }),
    });
  });

  it('disposes and recreates the shared PESTO worker after a fatal error event', async () => {
    let workerCount = 0;
    const terminate = vi.fn();
    let activeTarget = new EventTarget();
    vi.stubGlobal('Worker', class {
      private readonly target: EventTarget;
      constructor() {
        workerCount += 1;
        this.target = new EventTarget();
        activeTarget = this.target;
      }
      addEventListener(...args: Parameters<EventTarget['addEventListener']>) { this.target.addEventListener(...args); }
      removeEventListener(...args: Parameters<EventTarget['removeEventListener']>) { this.target.removeEventListener(...args); }
      postMessage(message: { type: string }) {
        postMessage(message);
        if (message.type === 'init') {
          if (workerCount === 1) {
            queueMicrotask(() => this.target.dispatchEvent(new ErrorEvent('error', { message: 'boom' })));
          } else {
            queueMicrotask(() => this.target.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' } })));
          }
        }
      }
      terminate() { terminate(); }
    });
    await expect(PitchInputController.prepareSharedPestoWorker()).rejects.toThrow('Worker init failed');
    expect(terminate).toHaveBeenCalledTimes(1);
    await PitchInputController.prepareSharedPestoWorker();
    expect(workerCount).toBe(2);
    expect(activeTarget).toBeDefined();
  });

  it('retains MediaStream across disconnect when retainStream is true and stops it on releaseCachedStream', async () => {
    getUserMedia.mockClear();
    expect(await controller.connect('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    await controller.disconnect({ retainStream: true });
    expect(stop).not.toHaveBeenCalled();

    // Next connect reuses retained stream without calling getUserMedia again
    expect(await controller.connect('external-mic')).toBe(true);
    expect(getUserMedia).toHaveBeenCalledTimes(1);

    await controller.disconnect();
    expect(stop).toHaveBeenCalledTimes(1);

    // Explicitly releasing cached stream when retained
    stop.mockClear();
    expect(await controller.connect('external-mic')).toBe(true);
    await controller.disconnect({ retainStream: true });
    expect(stop).not.toHaveBeenCalled();
    PitchInputController.releaseCachedStream();
    expect(stop).toHaveBeenCalledTimes(1);
  });

});
