/**
 * Lock-free SPSC ring buffer backed by SharedArrayBuffer for AudioWorklet -> Worker audio transfer.
 * Layout is mirrored inside public/js/audio/pesto-capture-worklet.js.
 */

export const SAB_SLOT_COUNT = 32;
export const SAB_SLOT_MASK = SAB_SLOT_COUNT - 1;
export const SAB_CHUNK_SIZE = 240;
export const SAB_HISTORY_SIZE = 8192;
export const SAB_HISTORY_MASK = SAB_HISTORY_SIZE - 1;
export const SAB_CACHE_SIZE = 3976;
export const SAB_MAX_QUEUE_SLOTS = 8; // 8 * 5ms = 40ms

const HEADER_INT32_COUNT = 16;
const HEADER_BYTES = HEADER_INT32_COUNT * 4; // 64
const SLOT_SEQ_OFFSET = HEADER_BYTES;
const SLOT_SEQ_BYTES = SAB_SLOT_COUNT * 4; // 128
const META_DOUBLES_PER_SLOT = 10;
const META_OFFSET = SLOT_SEQ_OFFSET + SLOT_SEQ_BYTES; // 192 (8-byte aligned)
const META_BYTES = SAB_SLOT_COUNT * META_DOUBLES_PER_SLOT * 8; // 2560
const SAMPLES_OFFSET = META_OFFSET + META_BYTES; // 2752 (4-byte aligned)
const SAMPLES_BYTES = SAB_SLOT_COUNT * SAB_CHUNK_SIZE * 4; // 30720
const HISTORY_OFFSET = SAMPLES_OFFSET + SAMPLES_BYTES; // 33472
const HISTORY_BYTES = SAB_HISTORY_SIZE * 4; // 32768
export const SAB_TOTAL_BYTES = HISTORY_OFFSET + HISTORY_BYTES; // 66240

const H_WRITE_IDX = 0;
const H_READ_IDX = 1;
const H_WAKE_FLAG = 2;
const H_GENERATION_ID = 3;
const H_DROPPED_SLOTS = 4;
const H_SLOT_COUNT = 5;
const H_CHUNK_SIZE = 6;
const H_HISTORY_SIZE = 7;

const M_GENERATION_ID = 0;
const M_SEQUENCE = 1;
const M_SOURCE_START = 2;
const M_SOURCE_END = 3;
const M_SOURCE_END_TIME_SEC = 4;
const M_RAW_RMS_DBFS = 5;
const M_RAW_PEAK = 6;
const M_CLIP_COUNT = 7;
const M_POST_EPOCH_MS = 8;
const M_CAPTURE_QUEUE_AGE_MS = 9;

export interface SabChunkMeta {
  generationId: number;
  sequence: number;
  sourceStartSample: number;
  sourceEndSample: number;
  sourceEndTimeSec: number;
  rawRmsDbfs: number;
  rawPeak: number;
  clipCount: number;
  postEpochMs: number;
  captureQueueAgeMs: number;
}

export interface SabReadChunk extends SabChunkMeta {
  samples: Float32Array;
  droppedSlotsBefore: number;
}

export const isPestoSabSupported = (): boolean => (
  typeof globalThis !== 'undefined'
  && globalThis.crossOriginIsolated === true
  && typeof SharedArrayBuffer !== 'undefined'
  && typeof Atomics !== 'undefined'
);

export const createPestoSabBuffer = (): SharedArrayBuffer => {
  const buffer = new SharedArrayBuffer(SAB_TOTAL_BYTES);
  const header = new Int32Array(buffer, 0, HEADER_INT32_COUNT);
  header[H_SLOT_COUNT] = SAB_SLOT_COUNT;
  header[H_CHUNK_SIZE] = SAB_CHUNK_SIZE;
  header[H_HISTORY_SIZE] = SAB_HISTORY_SIZE;
  return buffer;
};

export class PestoSabRingBuffer {
  readonly buffer: SharedArrayBuffer;
  private readonly header: Int32Array;
  private readonly slotSeq: Int32Array;
  private readonly meta: Float64Array;
  private readonly slots: Float32Array;
  private readonly history: Float32Array;
  private localReadIdx = 0;
  private readonly maxQueueSlots: number;

  constructor(buffer: SharedArrayBuffer, maxQueueSlots = SAB_MAX_QUEUE_SLOTS) {
    if (buffer.byteLength < SAB_TOTAL_BYTES) {
      throw new Error(`Invalid PESTO SAB buffer size: ${buffer.byteLength}`);
    }
    this.buffer = buffer;
    this.header = new Int32Array(buffer, 0, HEADER_INT32_COUNT);
    this.slotSeq = new Int32Array(buffer, SLOT_SEQ_OFFSET, SAB_SLOT_COUNT);
    this.meta = new Float64Array(buffer, META_OFFSET, SAB_SLOT_COUNT * META_DOUBLES_PER_SLOT);
    this.slots = new Float32Array(buffer, SAMPLES_OFFSET, SAB_SLOT_COUNT * SAB_CHUNK_SIZE);
    this.history = new Float32Array(buffer, HISTORY_OFFSET, SAB_HISTORY_SIZE);
    this.maxQueueSlots = Math.max(1, Math.min(SAB_SLOT_COUNT - 1, maxQueueSlots));
    this.localReadIdx = Atomics.load(this.header, H_READ_IDX);
  }

  reset(generationId: number): void {
    Atomics.store(this.header, H_GENERATION_ID, generationId | 0);
    const writeIdx = Atomics.load(this.header, H_WRITE_IDX);
    Atomics.store(this.header, H_READ_IDX, writeIdx);
    Atomics.store(this.header, H_WAKE_FLAG, 0);
    Atomics.store(this.header, H_DROPPED_SLOTS, 0);
    this.localReadIdx = writeIdx;
  }

  getGenerationId(): number {
    return Atomics.load(this.header, H_GENERATION_ID);
  }

  availableCount(): number {
    const writeIdx = Atomics.load(this.header, H_WRITE_IDX);
    return Math.max(0, writeIdx - this.localReadIdx);
  }

  /**
   * Append a chunk from the producer side (Worklet or tests).
   * Returns true if the consumer should be sent a lightweight wake message.
   */
  writeChunk(meta: SabChunkMeta, samples: Float32Array): boolean {
    const writeIdx = Atomics.load(this.header, H_WRITE_IDX);
    const slot = writeIdx & SAB_SLOT_MASK;
    const prevSeq = Atomics.load(this.slotSeq, slot);
    // Odd version marks an in-progress write for tear detection.
    Atomics.store(this.slotSeq, slot, (prevSeq + 1) | 0);

    const sampleStart = Math.round(meta.sourceStartSample);
    const len = Math.min(SAB_CHUNK_SIZE, samples.length);
    for (let i = 0; i < len; i += 1) {
      this.history[(sampleStart + i) & SAB_HISTORY_MASK] = samples[i];
    }
    this.slots.set(samples.subarray(0, len), slot * SAB_CHUNK_SIZE);

    const metaBase = slot * META_DOUBLES_PER_SLOT;
    this.meta[metaBase + M_GENERATION_ID] = meta.generationId;
    this.meta[metaBase + M_SEQUENCE] = meta.sequence;
    this.meta[metaBase + M_SOURCE_START] = meta.sourceStartSample;
    this.meta[metaBase + M_SOURCE_END] = meta.sourceEndSample;
    this.meta[metaBase + M_SOURCE_END_TIME_SEC] = meta.sourceEndTimeSec;
    this.meta[metaBase + M_RAW_RMS_DBFS] = meta.rawRmsDbfs;
    this.meta[metaBase + M_RAW_PEAK] = meta.rawPeak;
    this.meta[metaBase + M_CLIP_COUNT] = meta.clipCount;
    this.meta[metaBase + M_POST_EPOCH_MS] = meta.postEpochMs;
    this.meta[metaBase + M_CAPTURE_QUEUE_AGE_MS] = meta.captureQueueAgeMs;

    Atomics.store(this.slotSeq, slot, (prevSeq + 2) | 0);
    Atomics.store(this.header, H_WRITE_IDX, (writeIdx + 1) | 0);
    return Atomics.compareExchange(this.header, H_WAKE_FLAG, 0, 1) === 0;
  }

  /**
   * Read the next chunk into `outSamples`, skipping slots older than maxQueueSlots (40ms).
   * Returns null if empty.
   */
  readNext(outSamples: Float32Array): SabReadChunk | null {
    for (let attempts = 0; attempts < 4; attempts += 1) {
      const writeIdx = Atomics.load(this.header, H_WRITE_IDX);
      let readIdx = this.localReadIdx;
      const sharedReadIdx = Atomics.load(this.header, H_READ_IDX);
      if (sharedReadIdx > readIdx) readIdx = sharedReadIdx;
      if (readIdx >= writeIdx) {
        this.localReadIdx = readIdx;
        return null;
      }

      let droppedSlotsBefore = 0;
      if (writeIdx - readIdx > this.maxQueueSlots) {
        const nextRead = writeIdx - this.maxQueueSlots;
        droppedSlotsBefore = nextRead - readIdx;
        readIdx = nextRead;
        Atomics.add(this.header, H_DROPPED_SLOTS, droppedSlotsBefore);
      }

      const slot = readIdx & SAB_SLOT_MASK;
      const v1 = Atomics.load(this.slotSeq, slot);
      if ((v1 & 1) !== 0) {
        this.localReadIdx = readIdx;
        continue;
      }

      const sampleBase = slot * SAB_CHUNK_SIZE;
      outSamples.set(this.slots.subarray(sampleBase, sampleBase + SAB_CHUNK_SIZE));
      const metaBase = slot * META_DOUBLES_PER_SLOT;
      const result: SabReadChunk = {
        generationId: this.meta[metaBase + M_GENERATION_ID],
        sequence: this.meta[metaBase + M_SEQUENCE],
        sourceStartSample: this.meta[metaBase + M_SOURCE_START],
        sourceEndSample: this.meta[metaBase + M_SOURCE_END],
        sourceEndTimeSec: this.meta[metaBase + M_SOURCE_END_TIME_SEC],
        rawRmsDbfs: this.meta[metaBase + M_RAW_RMS_DBFS],
        rawPeak: this.meta[metaBase + M_RAW_PEAK],
        clipCount: this.meta[metaBase + M_CLIP_COUNT],
        postEpochMs: this.meta[metaBase + M_POST_EPOCH_MS],
        captureQueueAgeMs: this.meta[metaBase + M_CAPTURE_QUEUE_AGE_MS],
        samples: outSamples,
        droppedSlotsBefore,
      };

      const v2 = Atomics.load(this.slotSeq, slot);
      if (v1 !== v2) {
        // Producer overwrote this slot while we copied; advance past stale entries.
        this.localReadIdx = Math.max(readIdx + 1, Atomics.load(this.header, H_WRITE_IDX) - this.maxQueueSlots);
        continue;
      }

      this.localReadIdx = readIdx + 1;
      Atomics.store(this.header, H_READ_IDX, this.localReadIdx);
      return result;
    }
    return null;
  }

  /**
   * Mark consumer idle if empty. Returns true if new data raced in and consumer must keep draining.
   */
  markIdleIfEmpty(): boolean {
    const writeIdx = Atomics.load(this.header, H_WRITE_IDX);
    if (writeIdx > this.localReadIdx) {
      return true;
    }
    Atomics.store(this.header, H_WAKE_FLAG, 0);
    const afterWriteIdx = Atomics.load(this.header, H_WRITE_IDX);
    if (afterWriteIdx > this.localReadIdx) {
      return Atomics.compareExchange(this.header, H_WAKE_FLAG, 0, 1) === 0 || true;
    }
    return false;
  }

  /** Copy the 3976 PCM samples immediately preceding `sourceStartSample` from the shared history ring. */
  readRecoveryCache(sourceStartSample: number, out: Float32Array): boolean {
    if (out.length < SAB_CACHE_SIZE) return false;
    const start = Math.round(sourceStartSample) - SAB_CACHE_SIZE;
    for (let i = 0; i < SAB_CACHE_SIZE; i += 1) {
      const sample = start + i;
      out[i] = sample < 0 ? 0 : this.history[sample & SAB_HISTORY_MASK];
    }
    return true;
  }
}
