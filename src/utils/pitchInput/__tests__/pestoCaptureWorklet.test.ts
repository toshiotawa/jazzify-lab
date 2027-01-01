import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { resolve } from 'node:path';
import { isArrayBuffer } from 'node:util/types';
import type { CapturedChunk } from '@/utils/pitchInput/pitchInputTypes';

type ControlHandler = (event: { data: unknown }) => void;
interface CapturePort {
  onmessage?: ControlHandler;
  postMessage: (chunk: CapturedChunk, transfer: ArrayBuffer[]) => void;
}
interface CaptureProcessor {
  port: { onmessage: ControlHandler };
  pool: Float32Array[];
  active: Float32Array | null;
  pendingChunks: CapturedChunk[];
  inFlight: number;
  historyPool: Float32Array[];
  process: (inputs: Float32Array[][]) => boolean;
}

const createCapture = (inputChannel: 1 | 2 = 1, checkEchoInput = false) => {
  const report = vi.fn();
  const context = {
    Float32Array,
    ArrayBuffer: structuredClone(new ArrayBuffer(0)).constructor,
    sampleRate: 48_000,
    currentTime: 0,
    AudioWorkletProcessor: class { port = { postMessage: report }; },
    registerProcessor: () => undefined,
  };
  const source = readFileSync(resolve(process.cwd(), 'public/js/audio/pesto-capture-worklet.js'), 'utf8');
  const Processor: new (options: { processorOptions: { inputChannel: number; checkEchoInput: boolean } }) => CaptureProcessor = runInNewContext(`${source}\nPestoCaptureProcessor;`, context);
  const processor = new Processor({ processorOptions: { inputChannel: inputChannel - 1, checkEchoInput } });
  const chunks: CapturedChunk[] = [];
  let onChunk: ((chunk: CapturedChunk) => void) | undefined;
  const port: CapturePort = { postMessage: (message, transfer) => {
    // 実際のMessagePortと同様に送り手のArrayBufferをdetachする。
    const chunk = structuredClone(message, { transfer });
    chunks.push(chunk);
    onChunk?.(chunk);
  } };
  processor.port.onmessage({ data: { type: 'connectWorker', port } });
  const feedChannels = (channels: Float32Array[]) => {
    processor.process([channels]);
    context.currentTime += (channels[0]?.length ?? 0) / 48_000;
  };
  const feedInput = (input: Float32Array) => feedChannels([input]);
  const feed = (samples = 128) => feedInput(new Float32Array(samples).fill(0.1));
  const recycle = (chunk: CapturedChunk) => {
    if (chunk.recoveryCache) {
      const buffer = chunk.recoveryCache.buffer;
      if (!isArrayBuffer(buffer)) throw new Error('unexpected history buffer');
      port.onmessage?.({ data: structuredClone({ type: 'recycleHistory', buffer }, { transfer: [buffer] }) });
    }
    const buffer = chunk.samples.buffer;
    if (!isArrayBuffer(buffer)) throw new Error('unexpected buffer');
    port.onmessage?.({ data: structuredClone({ type: 'recycle', buffer }, { transfer: [buffer] }) });
  };
  return { report, processor, chunks, feed, feedInput, feedChannels, context, recycle, setOnChunk: (handler: typeof onChunk) => { onChunk = handler; } };
};

describe('PESTO capture with the iOS queue limit', () => {
  it('reports a silent echo-cancelled mic once, including an empty bus', () => {
    const { context, feedChannels, feedInput, report } = createCapture(1, true);
    feedInput(new Float32Array(480));
    expect(report).not.toHaveBeenCalledWith({ type: 'silentEchoInput' });
    report.mockClear();
    context.currentTime = 2;
    feedChannels([]);
    feedChannels([]);
    expect(report).toHaveBeenCalledExactlyOnceWith({ type: 'silentEchoInput' });
  });

  it('keeps echo cancellation for very quiet signals and never checks raw inputs', () => {
    for (const enabled of [false, true]) {
      const { context, feedChannels, feedInput, report } = createCapture(1, enabled);
      feedInput(new Float32Array(480).fill(enabled ? 1e-10 : 0));
      context.currentTime = 3;
      feedChannels([]);
      expect(report).not.toHaveBeenCalledWith({ type: 'silentEchoInput' });
    }
  });

  it.each<1 | 2>([1, 2])('captures only Input %s for PCM, level measurements and gap recovery', (inputChannel) => {
    const { feedChannels, chunks, recycle, setOnChunk } = createCapture(inputChannel);
    const left = new Float32Array(128).fill(-0.5);
    const right = new Float32Array(128).fill(0.125);
    const expected = inputChannel === 1 ? -0.5 : 0.125;
    let consumed = 0;
    let recovered = 0;
    setOnChunk((chunk) => {
      expect(chunk.samples.every((sample) => sample === expected)).toBe(true);
      expect(chunk.rawRmsDbfs).toBeCloseTo(20 * Math.log10(Math.abs(expected)), 6);
      if (chunk.recoveryCache) {
        recovered += 1;
        chunk.recoveryCache.forEach((sample, index) => {
          expect(sample).toBe(chunk.sourceStartSample - 3976 + index < 0 ? 0 : expected);
        });
      }
    });
    for (let render = 0; render < 120; render += 1) {
      feedChannels([left, right]);
      if (render % 40 >= 20) {
        while (consumed < chunks.length) recycle(chunks[consumed++]);
      }
    }
    while (consumed < chunks.length) recycle(chunks[consumed++]);
    expect(chunks.length).toBeGreaterThan(10);
    expect(recovered).toBeGreaterThan(0);
  });

  it('does not substitute Input 1 when Input 2 is missing', () => {
    const { feed, chunks } = createCapture(2);
    for (let render = 0; render < 20; render += 1) feed();
    expect(chunks).toHaveLength(0);
  });

  it('preserves continuous PCM and all buffers when inference keeps up', () => {
    const { processor, chunks, feed, recycle } = createCapture();
    let consumed = 0;
    for (let render = 0; render < 4500; render += 1) {
      feed();
      while (consumed < chunks.length) recycle(chunks[consumed++]);
    }
    expect(chunks).toHaveLength(2400);
    for (let index = 0; index < chunks.length; index += 1) {
      expect(chunks[index].sequence).toBe(index);
      expect(chunks[index].sourceStartSample).toBe(index * 240);
    }
    expect(processor.pool.length + (processor.active ? 1 : 0)).toBe(16);
    expect(processor.inFlight).toBe(0);
    expect(processor.pendingChunks).toHaveLength(0);
    expect(processor.historyPool).toHaveLength(2);
    expect(chunks.every((chunk) => chunk.recoveryCache === undefined)).toBe(true);
  });

  it('bounds transport before the blocked Worker receives messages and discards old pending audio at 40ms', () => {
    const { processor, chunks, feed, recycle } = createCapture();
    for (let render = 0; render < 24; render += 1) {
      feed();
      expect(processor.pendingChunks.length).toBeLessThanOrEqual(8);
      expect(processor.pool.length).toBeGreaterThanOrEqual(5);
    }
    expect(chunks).toHaveLength(2);
    expect(processor.inFlight).toBe(2);
    recycle(chunks[0]);
    expect(chunks).toHaveLength(3);
    expect(chunks[2].sequence).toBe(9);
    expect(chunks[2].sourceStartSample).toBe(2160);
    expect(chunks[2].captureQueueAgeMs).toBeLessThanOrEqual(40);
    // 欠落は240サンプル単位。128量子の末尾だけが消える現象を避ける。
    expect(chunks[2].sourceStartSample - chunks[1].sourceEndSample).toBe(7 * 240);
  });

  it('keeps bounded latency under two minutes of 5.3ms inference and recovers after stalls', () => {
    const { processor, feed, context, recycle, setOnChunk, chunks } = createCapture();
    const transport: CapturedChunk[] = [];
    let clockMs = 0;
    let completed = 0;
    let active: { chunk: CapturedChunk; doneAt: number } | null = null;
    const startNext = () => {
      if (active) return;
      const chunk = transport.shift();
      if (chunk) {
        // 10秒おきに60ms止まる。取り込み側はその間も進み続ける。
        const stall = completed > 0 && completed % 1800 === 0 ? 60 : 0;
        active = { chunk, doneAt: clockMs + 5.3 + stall };
      }
    };
    const completeBefore = (deadline: number) => {
      while (active && active.doneAt <= deadline) {
        const finished = active;
        clockMs = finished.doneAt;
        active = null;
        completed += 1;
        recycle(finished.chunk);
        startNext();
      }
    };
    setOnChunk((chunk) => { transport.push(chunk); });
    for (let render = 0; render < 45000; render += 1) {
      const captureMs = context.currentTime * 1000;
      completeBefore(captureMs);
      clockMs = captureMs;
      feed();
      startNext();
      expect(processor.pendingChunks.length).toBeLessThanOrEqual(8);
      expect(processor.inFlight).toBeLessThanOrEqual(2);
      expect(processor.pool.length).toBeGreaterThanOrEqual(5);
    }
    // 最後に処理が速くなれば、古い2分間の音声を処理し続けず即追いつく。
    completeBefore(clockMs + 150);
    expect(processor.pendingChunks).toHaveLength(0);
    expect(processor.inFlight).toBe(0);
    expect(completed).toBeGreaterThan(22000);
    expect(processor.pool.length + (processor.active ? 1 : 0)).toBe(16);
    expect(processor.historyPool).toHaveLength(2);
    let gaps = 0;
    for (let index = 1; index < chunks.length; index += 1) {
      const gap = chunks[index].sourceStartSample - chunks[index - 1].sourceEndSample;
      if (gap > 0) gaps += 1;
      expect(gap % 240).toBe(0);
      expect(chunks[index].captureQueueAgeMs).toBeLessThanOrEqual(40);
    }
    expect(gaps).toBeGreaterThan(0);
  });

  it('recycles pending old-generation buffers and preserves the transfer limit through reset', () => {
    const { processor, feed, chunks, recycle } = createCapture();
    for (let render = 0; render < 12; render += 1) feed();
    expect(processor.pendingChunks.length).toBeGreaterThan(0);
    processor.port.onmessage({ data: { type: 'resetCapture', generationId: 2 } });
    expect(processor.pendingChunks).toHaveLength(0);
    expect(processor.inFlight).toBe(2);
    feed(240);
    expect(chunks).toHaveLength(2);
    recycle(chunks[0]);
    expect(chunks[2].generationId).toBe(2);
    expect(chunks[2].sequence).toBe(0);
    expect(chunks[2].sourceStartSample).toBe(0);
    expect(processor.inFlight).toBe(2);
    recycle(chunks[1]);
    recycle(chunks[2]);
    expect(processor.pool.length + (processor.active ? 1 : 0)).toBe(16);
    expect(processor.historyPool).toHaveLength(2);
  });

  it('restores the exact PCM preceding retained chunks, including dropped audio and ring wrap', () => {
    const { feedInput, chunks, recycle, processor, setOnChunk } = createCapture();
    let received = 0;
    let restored = 0;
    const sampleAt = (sample: number) => Math.fround(Math.sin(sample / 37) * 0.1);
    setOnChunk((chunk) => {
      const history = chunk.recoveryCache;
      if (!history) return;
      restored += 1;
      expect(history).toHaveLength(3976);
      for (let i = 0; i < history.length; i += 1) {
        const sample = chunk.sourceStartSample - history.length + i;
        expect(history[i]).toBe(sample < 0 ? 0 : sampleAt(sample));
      }
    });
    for (let render = 0; render < 600; render += 1) {
      const input = Float32Array.from({ length: 128 }, (_, i) => sampleAt(render * 128 + i));
      feedInput(input);
      // 通常は即返却し、20量子ごとに40ms以上停止して欠落を起こす。
      if (render % 50 >= 20) {
        while (received < chunks.length) recycle(chunks[received++]);
      }
    }
    while (received < chunks.length) recycle(chunks[received++]);
    expect(restored).toBeGreaterThan(10);
    expect(processor.historyPool).toHaveLength(2);
    expect(processor.inFlight).toBe(0);
    expect(processor.pool.length + (processor.active ? 1 : 0)).toBe(16);
  });

  it('uses zero padding before a new generation and never copies previous-generation PCM', () => {
    const { feed, chunks, recycle, processor, setOnChunk } = createCapture();
    let received = 0;
    for (let render = 0; render < 100; render += 1) {
      feed();
      while (received < chunks.length) recycle(chunks[received++]);
    }
    processor.port.onmessage({ data: { type: 'resetCapture', generationId: 2 } });
    let restored = false;
    setOnChunk((chunk) => {
      if (!chunk.recoveryCache) return;
      restored = true;
      expect(chunk.generationId).toBe(2);
      for (let i = 0; i < chunk.recoveryCache.length; i += 1) {
        const sample = chunk.sourceStartSample - 3976 + i;
        expect(chunk.recoveryCache[i]).toBe(sample < 0 ? 0 : Math.fround(0.1));
      }
    });
    for (let render = 0; render < 24; render += 1) feed();
    while (received < chunks.length) recycle(chunks[received++]);
    expect(restored).toBe(true);
    expect(processor.historyPool).toHaveLength(2);
  });
});
