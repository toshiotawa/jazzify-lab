import {
  PESTO_QUEUE_LIMIT_MS,
  PESTO_TARGET_SAMPLE_RATE,
  type CapturedChunk,
} from '@/utils/pitchInput/pitchInputTypes';

export type EnqueueResult =
  | { ok: true }
  | { ok: false; reason: 'sequenceGap' | 'sampleGap' | 'queueOverflow' | 'generationMismatch' };

export class PitchChunkQueue {
  private queue: Array<CapturedChunk | undefined> = [];
  private head = 0;
  private expectedSequence = 0;
  private activeGenerationId = 0;
  private expectedSourceSample: number | null = null;

  constructor(private readonly queueLimitMs = PESTO_QUEUE_LIMIT_MS) {}

  reset(generationId: number, nextSequence = 0): void {
    this.queue = [];
    this.head = 0;
    this.expectedSequence = nextSequence;
    this.expectedSourceSample = null;
    this.activeGenerationId = generationId;
  }

  enqueue(chunk: CapturedChunk): EnqueueResult {
    if (chunk.generationId !== this.activeGenerationId) {
      return { ok: false, reason: 'generationMismatch' };
    }
    if (chunk.sequence !== this.expectedSequence) {
      return { ok: false, reason: 'sequenceGap' };
    }
    if (this.expectedSourceSample !== null && chunk.sourceStartSample !== this.expectedSourceSample) {
      return { ok: false, reason: 'sampleGap' };
    }
    this.expectedSequence = chunk.sequence + 1;
    this.expectedSourceSample = chunk.sourceEndSample;

    const oldest = this.peekOldest();
    if (oldest) {
      const depthMs =
        ((chunk.sourceEndSample - oldest.sourceStartSample) / PESTO_TARGET_SAMPLE_RATE) * 1000;
      if (depthMs > this.queueLimitMs) {
        return { ok: false, reason: 'queueOverflow' };
      }
    }

    this.queue.push(chunk);
    return { ok: true };
  }

  dequeue(): CapturedChunk | null {
    if (this.head >= this.queue.length) return null;
    const item = this.queue[this.head] ?? null;
    this.queue[this.head] = undefined;
    this.head += 1;
    if (this.head >= this.queue.length) {
      this.queue.length = 0;
      this.head = 0;
    } else if (this.head >= 32) {
      this.queue = this.queue.slice(this.head);
      this.head = 0;
    }
    return item;
  }

  peekOldest(): CapturedChunk | null {
    return this.head < this.queue.length ? (this.queue[this.head] ?? null) : null;
  }

  depthMs(): number {
    if (this.size() < 2) return 0;
    const oldest = this.peekOldest();
    const newest = this.queue[this.queue.length - 1];
    if (!oldest || !newest) return 0;
    return ((newest.sourceEndSample - oldest.sourceStartSample) / PESTO_TARGET_SAMPLE_RATE) * 1000;
  }

  size(): number {
    return this.queue.length - this.head;
  }

  clear(): void {
    this.queue = [];
    this.head = 0;
  }
}
