/**
 * pesto-capture-worklet.js
 * 状態保持リサンプル + 任意チャンネル抽出 + 連番/サンプル位置付きチャンクを Worker へ転送。
 */

const DEFAULT_TARGET_CHUNK = 240;
const TARGET_RATE = 48000;
const DEFAULT_POOL_SIZE = 16;
const DEFAULT_QUEUE_LIMIT_MS = 40;
const DEFAULT_MAX_IN_FLIGHT = 2;
const RESAMPLE_SCRATCH = 4096;
// PESTO モデルの cache は直前 3976 個の PCM。欠落時だけ実音声で復元する（PitchPlease では不要）。
const CACHE_SIZE = 3976;
const HISTORY_SIZE = 8192;

// SAB SPSC layout (mirrors src/utils/pitchInput/pestoSabRingBuffer.ts).
const SAB_SLOT_COUNT = 32;
const SAB_SLOT_MASK = SAB_SLOT_COUNT - 1;
const SAB_HEADER_INT32_COUNT = 16;
const SAB_SLOT_SEQ_OFFSET = SAB_HEADER_INT32_COUNT * 4;
const SAB_META_DOUBLES_PER_SLOT = 10;
const SAB_META_OFFSET = SAB_SLOT_SEQ_OFFSET + SAB_SLOT_COUNT * 4;
const SAB_SAMPLES_OFFSET = SAB_META_OFFSET + SAB_SLOT_COUNT * SAB_META_DOUBLES_PER_SLOT * 8;
const SAB_HISTORY_OFFSET = SAB_SAMPLES_OFFSET + SAB_SLOT_COUNT * DEFAULT_TARGET_CHUNK * 4;
const SAB_TOTAL_BYTES = SAB_HISTORY_OFFSET + HISTORY_SIZE * 4;
const SAB_H_WRITE_IDX = 0;
const SAB_H_READ_IDX = 1;
const SAB_H_WAKE_FLAG = 2;
const SAB_H_GENERATION_ID = 3;
const SAB_H_DROPPED_SLOTS = 4;

const fillChunkMetrics = (samples, target) => {
  let sumSq = 0;
  let peak = 0;
  let clipCount = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const v = samples[i];
    sumSq += v * v;
    const abs = Math.abs(v);
    if (abs > peak) peak = abs;
    if (abs >= 0.999) clipCount += 1;
  }
  const rms = Math.sqrt(sumSq / Math.max(1, samples.length));
  target.rmsDbfs = 20 * Math.log10(Math.max(rms, 1e-12));
  target.peak = peak;
  target.clipCount = clipCount;
};

class PestoCaptureProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const opts = options?.processorOptions ?? {};
    const rawChannel = Number(opts.inputChannel);
    this.inputChannel = Number.isFinite(rawChannel) && rawChannel > 0 ? Math.floor(rawChannel) : 0;

    const rawChunk = Number(opts.chunkSize);
    this.targetChunk = Number.isFinite(rawChunk) && rawChunk >= 128
      ? Math.floor(rawChunk)
      : DEFAULT_TARGET_CHUNK;

    const rawQueueLimitMs = Number(opts.queueLimitMs);
    const queueLimitMs = Number.isFinite(rawQueueLimitMs) && rawQueueLimitMs >= 20
      ? rawQueueLimitMs
      : DEFAULT_QUEUE_LIMIT_MS;
    this.queueLimitSamples = Math.round((TARGET_RATE * queueLimitMs) / 1000);

    const rawMaxInFlight = Number(opts.maxInFlight);
    this.maxInFlight = Number.isFinite(rawMaxInFlight) && rawMaxInFlight >= 1
      ? Math.floor(rawMaxInFlight)
      : DEFAULT_MAX_IN_FLIGHT;

    this.enableRecoveryCache = opts.enableRecoveryCache !== false;
    this.echoCheckUntil = opts.checkEchoInput ? currentTime + 2 : 0;

    this.workerPort = null;
    this.generationId = 0;
    this.sequence = 0;
    this.totalSourceSamples = 0;
    this.streamStartTimeSec = null;
    this.resampleRatio = sampleRate / TARGET_RATE;
    this.resamplePhase = 0;
    this.prevSourceSample = 0;
    this.hasPrevSourceSample = false;
    this.lpfState = 0;
    this.lpfAlpha = this.resampleRatio > 1.05
      ? Math.min(1, 0.85 / this.resampleRatio)
      : 1;
    this.accumulatedLength = 0;
    this.resampleScratch = new Float32Array(RESAMPLE_SCRATCH);
    this.metricsScratch = { rmsDbfs: -120, peak: 0, clipCount: 0 };
    this.reportedChannelCount = -1;
    this.reportedChannelUnavailable = false;
    this.pool = [];
    this.pendingChunks = [];
    this.inFlight = 0;
    this.history = this.enableRecoveryCache ? new Float32Array(HISTORY_SIZE) : null;
    this.historyWriteIndex = 0;
    this.historyPool = [];
    this.lastSentSourceEndSample = 0;
    this.sabHeader = null;
    this.sabSlotSeq = null;
    this.sabMeta = null;
    this.sabSlots = null;
    this.sabHistory = null;
    this.sabEnabled = false;

    if (this.enableRecoveryCache) {
      for (let i = 0; i < this.maxInFlight; i += 1) {
        this.historyPool.push(new Float32Array(CACHE_SIZE));
      }
    }

    const poolSize = Math.max(
      DEFAULT_POOL_SIZE,
      Math.ceil(this.queueLimitSamples / this.targetChunk) + this.maxInFlight + 4,
    );
    for (let i = 0; i < poolSize; i += 1) {
      this.pool.push(new Float32Array(this.targetChunk));
    }
    this.active = this.pool.pop();

    this.port.onmessage = (event) => {
      const data = event.data;
      if (data?.type === 'connectWorker' && data.port) {
        this.workerPort = data.port;
        this.attachSharedBuffer(data.sharedBuffer);
        this.workerPort.onmessage = (workerEvent) => {
          const payload = workerEvent.data;
          if (payload?.type === 'recycle' && payload.buffer instanceof ArrayBuffer
              && payload.buffer.byteLength === this.targetChunk * 4) {
            this.pool.push(new Float32Array(payload.buffer));
            this.inFlight = Math.max(0, this.inFlight - 1);
            this.sendPendingChunks();
          }
          if (this.enableRecoveryCache && payload?.type === 'recycleHistory'
              && payload.buffer instanceof ArrayBuffer
              && payload.buffer.byteLength === CACHE_SIZE * 4) {
            this.historyPool.push(new Float32Array(payload.buffer));
            this.sendPendingChunks();
          }
          if (payload?.type === 'resetCapture' && typeof payload.generationId === 'number') {
            this.resetCapture(payload.generationId);
          }
        };
      }
      if (data?.type === 'resetCapture' && typeof data.generationId === 'number') {
        this.resetCapture(data.generationId);
      }
    };
  }

  attachSharedBuffer(sharedBuffer) {
    this.sabHeader = null;
    this.sabSlotSeq = null;
    this.sabMeta = null;
    this.sabSlots = null;
    this.sabHistory = null;
    this.sabEnabled = false;
    if (
      typeof SharedArrayBuffer === 'undefined'
      || typeof Atomics === 'undefined'
      || typeof Int32Array === 'undefined'
      || typeof Float64Array === 'undefined'
      || !(sharedBuffer instanceof SharedArrayBuffer)
      || sharedBuffer.byteLength < SAB_TOTAL_BYTES
      || this.targetChunk !== DEFAULT_TARGET_CHUNK
    ) {
      return;
    }
    this.sabHeader = new Int32Array(sharedBuffer, 0, SAB_HEADER_INT32_COUNT);
    this.sabSlotSeq = new Int32Array(sharedBuffer, SAB_SLOT_SEQ_OFFSET, SAB_SLOT_COUNT);
    this.sabMeta = new Float64Array(sharedBuffer, SAB_META_OFFSET, SAB_SLOT_COUNT * SAB_META_DOUBLES_PER_SLOT);
    this.sabSlots = new Float32Array(sharedBuffer, SAB_SAMPLES_OFFSET, SAB_SLOT_COUNT * DEFAULT_TARGET_CHUNK);
    this.sabHistory = new Float32Array(sharedBuffer, SAB_HISTORY_OFFSET, HISTORY_SIZE);
    this.sabEnabled = true;
  }

  clearPendingChunks() {
    for (const chunk of this.pendingChunks) this.pool.push(chunk.samples);
    this.pendingChunks.length = 0;
  }

  resetCapture(generationId) {
    this.clearPendingChunks();
    this.generationId = generationId;
    this.sequence = 0;
    this.totalSourceSamples = 0;
    this.streamStartTimeSec = null;
    this.resamplePhase = 0;
    this.prevSourceSample = 0;
    this.hasPrevSourceSample = false;
    this.lpfState = 0;
    this.accumulatedLength = 0;
    this.historyWriteIndex = 0;
    this.lastSentSourceEndSample = 0;
    if (this.sabEnabled && this.sabHeader && typeof Atomics !== 'undefined') {
      Atomics.store(this.sabHeader, SAB_H_GENERATION_ID, generationId | 0);
      const writeIdx = Atomics.load(this.sabHeader, SAB_H_WRITE_IDX);
      Atomics.store(this.sabHeader, SAB_H_READ_IDX, writeIdx);
      Atomics.store(this.sabHeader, SAB_H_WAKE_FLAG, 0);
      Atomics.store(this.sabHeader, SAB_H_DROPPED_SLOTS, 0);
    }
  }

  sendPendingChunks() {
    while (this.workerPort && this.inFlight < this.maxInFlight && this.pendingChunks.length > 0) {
      const next = this.pendingChunks[0];
      const hasGap = this.enableRecoveryCache
        && next.sourceStartSample !== this.lastSentSourceEndSample;
      if (hasGap && this.historyPool.length === 0) return;
      const chunk = this.pendingChunks.shift();
      if (!chunk) return;
      chunk.captureQueueAgeMs = (this.totalSourceSamples - chunk.sourceEndSample) / TARGET_RATE * 1000;
      if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
        chunk.postEpochMs = (typeof performance.timeOrigin === 'number' ? performance.timeOrigin : 0)
          + performance.now();
      }
      this.inFlight += 1;
      this.lastSentSourceEndSample = chunk.sourceEndSample;
      if (hasGap && this.history) {
        const history = this.historyPool.pop();
        const start = chunk.sourceStartSample - CACHE_SIZE;
        for (let i = 0; i < CACHE_SIZE; i += 1) {
          const sample = start + i;
          history[i] = sample < 0 ? 0 : this.history[sample & (HISTORY_SIZE - 1)];
        }
        chunk.recoveryCache = history;
        this.workerPort.postMessage(chunk, [chunk.samples.buffer, history.buffer]);
      } else {
        this.workerPort.postMessage(chunk, [chunk.samples.buffer]);
      }
    }
  }

  resampleTo48k(input) {
    if (Math.abs(this.resampleRatio - 1) < 0.001) {
      return { source: input, length: input.length };
    }

    const useLpf = this.lpfAlpha < 1;
    let lpf = this.lpfState;
    const alpha = this.lpfAlpha;
    const prev = this.hasPrevSourceSample ? this.prevSourceSample : (input[0] ?? 0);

    // 高レート入力（96kHz/192kHz 等）はダウンサンプル前に1次 LPF で折り返しノイズを低減。
    let filtered = input;
    if (useLpf) {
      if (!this.lpfScratch || this.lpfScratch.length < input.length) {
        this.lpfScratch = new Float32Array(input.length);
      }
      for (let i = 0; i < input.length; i += 1) {
        lpf += alpha * (input[i] - lpf);
        this.lpfScratch[i] = lpf;
      }
      this.lpfState = lpf;
      filtered = this.lpfScratch;
    }

    let outLen = 0;
    let phase = this.resamplePhase;
    // phase は [-1, input.length - 1] の範囲を取り、-1 は直前量子の末尾サンプルを参照する。
    while (phase < input.length - 1 && outLen < this.resampleScratch.length) {
      const idx = Math.floor(phase);
      const frac = phase - idx;
      const s0 = idx < 0 ? prev : filtered[idx];
      const s1 = filtered[idx + 1];
      this.resampleScratch[outLen] = s0 + (s1 - s0) * frac;
      outLen += 1;
      phase += this.resampleRatio;
    }
    this.resamplePhase = phase - input.length;
    this.prevSourceSample = filtered[input.length - 1] ?? 0;
    this.hasPrevSourceSample = true;
    return { source: this.resampleScratch, length: outLen };
  }

  sendChunk() {
    const chunk = this.active;
    this.active = null;
    this.accumulatedLength = 0;
    if (!chunk || !this.workerPort) {
      if (chunk) this.pool.push(chunk);
      return;
    }

    const sourceEndSample = this.totalSourceSamples;
    const sourceStartSample = sourceEndSample - this.targetChunk;
    const sourceEndTimeSec = this.streamStartTimeSec + sourceEndSample / TARGET_RATE;
    fillChunkMetrics(chunk, this.metricsScratch);
    // Any non-zero PCM, including a quiet room, proves that capture has started.
    if (this.echoCheckUntil && this.metricsScratch.peak > 0) this.echoCheckUntil = 0;

    if (this.sabEnabled && this.sabHeader && this.sabSlotSeq && this.sabMeta && this.sabSlots && this.sabHistory
        && typeof Atomics !== 'undefined') {
      const writeIdx = Atomics.load(this.sabHeader, SAB_H_WRITE_IDX);
      const slot = writeIdx & SAB_SLOT_MASK;
      const prevSeq = Atomics.load(this.sabSlotSeq, slot);
      Atomics.store(this.sabSlotSeq, slot, (prevSeq + 1) | 0);

      for (let i = 0; i < chunk.length; i += 1) {
        this.sabHistory[(sourceStartSample + i) & (HISTORY_SIZE - 1)] = chunk[i];
      }
      this.sabSlots.set(chunk, slot * DEFAULT_TARGET_CHUNK);

      const postEpochMs = (typeof performance !== 'undefined' && typeof performance.now === 'function')
        ? (typeof performance.timeOrigin === 'number' ? performance.timeOrigin : 0) + performance.now()
        : 0;
      const base = slot * SAB_META_DOUBLES_PER_SLOT;
      this.sabMeta[base] = this.generationId;
      this.sabMeta[base + 1] = this.sequence;
      this.sabMeta[base + 2] = sourceStartSample;
      this.sabMeta[base + 3] = sourceEndSample;
      this.sabMeta[base + 4] = sourceEndTimeSec;
      this.sabMeta[base + 5] = this.metricsScratch.rmsDbfs;
      this.sabMeta[base + 6] = this.metricsScratch.peak;
      this.sabMeta[base + 7] = this.metricsScratch.clipCount;
      this.sabMeta[base + 8] = postEpochMs;
      this.sabMeta[base + 9] = 0;

      Atomics.store(this.sabSlotSeq, slot, (prevSeq + 2) | 0);
      Atomics.store(this.sabHeader, SAB_H_WRITE_IDX, (writeIdx + 1) | 0);
      this.lastSentSourceEndSample = sourceEndSample;
      this.sequence += 1;
      this.pool.push(chunk);
      if (Atomics.compareExchange(this.sabHeader, SAB_H_WAKE_FLAG, 0, 1) === 0) {
        this.workerPort.postMessage({ type: 'sabWake' });
      }
      return;
    }

    const oldest = this.pendingChunks[0];
    const pendingLimitSamples = this.queueLimitSamples
      - Math.max(0, this.inFlight - 1) * this.targetChunk;
    if (oldest && sourceEndSample - oldest.sourceStartSample > pendingLimitSamples) {
      this.clearPendingChunks();
    }
    this.pendingChunks.push(
      {
        type: 'audioChunk',
        generationId: this.generationId,
        sequence: this.sequence,
        sourceStartSample,
        sourceEndSample,
        sourceEndTimeSec,
        samples: chunk,
        rawRmsDbfs: this.metricsScratch.rmsDbfs,
        rawPeak: this.metricsScratch.peak,
        clipCount: this.metricsScratch.clipCount,
      },
    );
    this.sequence += 1;
    this.sendPendingChunks();
  }

  process(inputs) {
    if (this.echoCheckUntil && currentTime >= this.echoCheckUntil) {
      this.echoCheckUntil = 0;
      this.port.postMessage({ type: 'silentEchoInput' });
    }
    const inputBus = inputs[0];
    if (!inputBus || inputBus.length === 0) {
      return true;
    }

    if (inputBus.length !== this.reportedChannelCount) {
      this.reportedChannelCount = inputBus.length;
      this.port?.postMessage?.({
        type: 'channelInfo',
        channelCount: inputBus.length,
        inputChannel: this.inputChannel,
      });
    }

    const input = inputBus[this.inputChannel];
    if (!input || input.length === 0) {
      if (this.inputChannel >= inputBus.length && !this.reportedChannelUnavailable) {
        this.reportedChannelUnavailable = true;
        this.port?.postMessage?.({
          type: 'channelUnavailable',
          channelCount: inputBus.length,
          inputChannel: this.inputChannel,
        });
      }
      return true;
    }

    if (this.streamStartTimeSec === null) {
      this.streamStartTimeSec = currentTime;
    }

    const resampled = this.resampleTo48k(input);
    const source = resampled.source;
    const length = resampled.length;
    const history = this.history;

    let offset = 0;
    while (offset < length) {
      if (!this.active) {
        this.active = this.pool.pop() ?? null;
        if (!this.active) {
          if (history) {
            for (let i = offset; i < length; i += 1) {
              history[this.historyWriteIndex] = source[i];
              this.historyWriteIndex = (this.historyWriteIndex + 1) & (HISTORY_SIZE - 1);
            }
          }
          this.totalSourceSamples += length - offset;
          this.sequence += 1;
          this.accumulatedLength = 0;
          return true;
        }
      }

      const toCopy = Math.min(this.targetChunk - this.accumulatedLength, length - offset);
      const base = this.accumulatedLength;
      if (history) {
        for (let i = 0; i < toCopy; i += 1) {
          const sample = source[offset + i];
          this.active[base + i] = sample;
          history[this.historyWriteIndex] = sample;
          this.historyWriteIndex = (this.historyWriteIndex + 1) & (HISTORY_SIZE - 1);
        }
      } else {
        this.active.set(source.subarray(offset, offset + toCopy), base);
      }
      this.accumulatedLength += toCopy;
      offset += toCopy;
      this.totalSourceSamples += toCopy;

      if (this.accumulatedLength >= this.targetChunk) {
        this.sendChunk();
      }
    }

    return true;
  }
}

registerProcessor('pesto-capture-processor', PestoCaptureProcessor);
