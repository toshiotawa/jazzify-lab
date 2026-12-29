import { describe, expect, it, vi, afterEach } from 'vitest';
import {
  PestoSabRingBuffer,
  SAB_CACHE_SIZE,
  SAB_CHUNK_SIZE,
  createPestoSabBuffer,
  isPestoSabSupported,
} from '@/utils/pitchInput/pestoSabRingBuffer';

const makeSamples = (value: number): Float32Array => new Float32Array(SAB_CHUNK_SIZE).fill(value);

describe('PestoSabRingBuffer', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('transfers continuous chunks and wakes only on idle-to-active transition', () => {
    const buffer = createPestoSabBuffer();
    const producer = new PestoSabRingBuffer(buffer);
    const consumer = new PestoSabRingBuffer(buffer);
    const scratch = new Float32Array(SAB_CHUNK_SIZE);

    expect(producer.writeChunk({
      generationId: 1, sequence: 0, sourceStartSample: 0, sourceEndSample: 240,
      sourceEndTimeSec: 0.005, rawRmsDbfs: -20, rawPeak: 0.2, clipCount: 0,
      postEpochMs: 100, captureQueueAgeMs: 0,
    }, makeSamples(0.25))).toBe(true);

    expect(producer.writeChunk({
      generationId: 1, sequence: 1, sourceStartSample: 240, sourceEndSample: 480,
      sourceEndTimeSec: 0.01, rawRmsDbfs: -18, rawPeak: 0.3, clipCount: 0,
      postEpochMs: 105, captureQueueAgeMs: 0,
    }, makeSamples(0.5))).toBe(false);

    const first = consumer.readNext(scratch);
    expect(first?.sequence).toBe(0);
    expect(first?.droppedSlotsBefore).toBe(0);
    expect(first?.samples[0]).toBeCloseTo(0.25);
    expect(consumer.markIdleIfEmpty()).toBe(true);

    const second = consumer.readNext(scratch);
    expect(second?.sequence).toBe(1);
    expect(second?.samples[0]).toBeCloseTo(0.5);
    expect(consumer.markIdleIfEmpty()).toBe(false);
  });

  it('discards audio older than 40ms (8 slots) and restores 3976-sample recovery cache from shared history', () => {
    const buffer = createPestoSabBuffer();
    const producer = new PestoSabRingBuffer(buffer);
    const consumer = new PestoSabRingBuffer(buffer);
    const scratch = new Float32Array(SAB_CHUNK_SIZE);

    for (let seq = 0; seq < 12; seq += 1) {
      producer.writeChunk({
        generationId: 1, sequence: seq, sourceStartSample: seq * 240, sourceEndSample: (seq + 1) * 240,
        sourceEndTimeSec: ((seq + 1) * 240) / 48_000, rawRmsDbfs: -20, rawPeak: 0.5, clipCount: 0,
        postEpochMs: 1000 + seq * 5, captureQueueAgeMs: 0,
      }, makeSamples((seq + 1) * 0.01));
    }

    const read = consumer.readNext(scratch);
    expect(read?.droppedSlotsBefore).toBe(4);
    expect(read?.sequence).toBe(4);
    const recovery = new Float32Array(SAB_CACHE_SIZE);
    expect(consumer.readRecoveryCache(read?.sourceStartSample ?? 0, recovery)).toBe(true);
    // Tail of recovery cache holds samples from sequence 3 (value 0.04).
    expect(recovery[SAB_CACHE_SIZE - 1]).toBeCloseTo(0.04, 5);
    // Earlier samples before sourceStartSample = 0 are zero-padded.
    expect(recovery[0]).toBe(0);
  });

  it('clears queued slots on generation reset', () => {
    const buffer = createPestoSabBuffer();
    const producer = new PestoSabRingBuffer(buffer);
    const consumer = new PestoSabRingBuffer(buffer);
    const scratch = new Float32Array(SAB_CHUNK_SIZE);

    producer.writeChunk({
      generationId: 1, sequence: 0, sourceStartSample: 0, sourceEndSample: 240,
      sourceEndTimeSec: 0.005, rawRmsDbfs: -20, rawPeak: 0.2, clipCount: 0,
      postEpochMs: 100, captureQueueAgeMs: 0,
    }, makeSamples(0.2));

    producer.reset(2);
    expect(producer.getGenerationId()).toBe(2);
    expect(consumer.readNext(scratch)).toBeNull();
  });

  it('reports SAB unsupported when crossOriginIsolated is false', () => {
    vi.stubGlobal('crossOriginIsolated', false);
    expect(isPestoSabSupported()).toBe(false);
  });
});
