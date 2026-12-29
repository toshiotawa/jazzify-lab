const RING_SIZE = 64;

const percentile = (values: readonly number[], p: number): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length));
  return sorted[idx] ?? null;
};

export interface PolyPitchLatencySample {
  readonly captureQueueAgeMs: number;
  readonly workerQueueAgeMs: number;
  readonly processMs: number;
  readonly noteDeliveryMs: number | null;
}

export interface PolyPitchLatencyStats {
  readonly captureQueueAgeMs: number | null;
  readonly workerQueueAgeMs: number | null;
  readonly processMs: number | null;
  readonly noteDeliveryMs: number | null;
  readonly captureQueueAgeMsP95: number | null;
  readonly workerQueueAgeMsP95: number | null;
  readonly processMsP95: number | null;
  readonly noteDeliveryMsP95: number | null;
  readonly firstNoteDeliveryMs: number | null;
}

export class PolyPitchLatencyTracker {
  private readonly captureAges: number[] = [];
  private readonly workerAges: number[] = [];
  private readonly processTimes: number[] = [];
  private readonly deliveryTimes: number[] = [];
  private lastSample: PolyPitchLatencySample | null = null;
  private firstNoteDeliveryMs: number | null = null;

  reset(): void {
    this.captureAges.length = 0;
    this.workerAges.length = 0;
    this.processTimes.length = 0;
    this.deliveryTimes.length = 0;
    this.lastSample = null;
    this.firstNoteDeliveryMs = null;
  }

  record(sample: PolyPitchLatencySample): void {
    this.lastSample = sample;
    this.push(this.captureAges, sample.captureQueueAgeMs);
    this.push(this.workerAges, sample.workerQueueAgeMs);
    this.push(this.processTimes, sample.processMs);
    if (sample.noteDeliveryMs !== null) {
      this.push(this.deliveryTimes, sample.noteDeliveryMs);
      if (this.firstNoteDeliveryMs === null) {
        this.firstNoteDeliveryMs = sample.noteDeliveryMs;
      }
    }
  }

  snapshot(): PolyPitchLatencyStats {
    const last = this.lastSample;
    return {
      captureQueueAgeMs: last?.captureQueueAgeMs ?? null,
      workerQueueAgeMs: last?.workerQueueAgeMs ?? null,
      processMs: last?.processMs ?? null,
      noteDeliveryMs: last?.noteDeliveryMs ?? null,
      captureQueueAgeMsP95: percentile(this.captureAges, 0.95),
      workerQueueAgeMsP95: percentile(this.workerAges, 0.95),
      processMsP95: percentile(this.processTimes, 0.95),
      noteDeliveryMsP95: percentile(this.deliveryTimes, 0.95),
      firstNoteDeliveryMs: this.firstNoteDeliveryMs,
    };
  }

  private push(target: number[], value: number): void {
    if (!Number.isFinite(value)) return;
    target.push(value);
    if (target.length > RING_SIZE) {
      target.shift();
    }
  }
}
