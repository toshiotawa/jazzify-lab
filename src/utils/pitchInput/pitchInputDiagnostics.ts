import type {
  CompactLatencyHistogramSummary,
  IntervalHistogramSummary,
  LatencyHistogramSummary,
  MainDeliveryDelaySummary,
  PitchInputDiagnosticSnapshot,
  PitchObservation,
  PestoShiftSemitones,
  TrackerRejectReason,
} from '@/utils/pitchInput/pitchInputTypes';
import { PESTO_MODEL_ID, PESTO_TARGET_SAMPLE_RATE } from '@/utils/pitchInput/pitchInputTypes';

const RING_SIZE = 128;
const HIST_BUCKET_COUNT = 202;
const HIST_STEP_MS = 0.5;
const HIST_MAX_MS = 100;
const HIST_OVERFLOW_BUCKET = HIST_BUCKET_COUNT - 1;

/** ゼロ割当の固定幅レイテンシヒストグラム（0〜100ms を 0.5ms 刻み + 超過バケット）。 */
export class FixedLatencyHistogram {
  private readonly buckets = new Uint32Array(HIST_BUCKET_COUNT);
  private count = 0;
  private sum = 0;
  private max = 0;
  private spikesOver30Ms = 0;
  private spikesOver50Ms = 0;

  reset(): void {
    this.buckets.fill(0);
    this.count = 0;
    this.sum = 0;
    this.max = 0;
    this.spikesOver30Ms = 0;
    this.spikesOver50Ms = 0;
  }

  record(ms: number): void {
    if (!Number.isFinite(ms)) return;
    const clamped = ms < 0 ? 0 : ms;
    const idx = clamped > HIST_MAX_MS
      ? HIST_OVERFLOW_BUCKET
      : Math.min(HIST_OVERFLOW_BUCKET - 1, Math.floor(clamped / HIST_STEP_MS));
    this.buckets[idx] += 1;
    this.count += 1;
    this.sum += clamped;
    if (clamped > this.max) this.max = clamped;
    if (clamped > 30) this.spikesOver30Ms += 1;
    if (clamped > 50) this.spikesOver50Ms += 1;
  }

  getCount(): number {
    return this.count;
  }

  percentile(p: number): number {
    if (this.count === 0) return 0;
    const clampedP = Math.max(0, Math.min(1, p));
    const rank = Math.max(1, Math.ceil(this.count * clampedP));
    let cumulative = 0;
    for (let i = 0; i < HIST_BUCKET_COUNT; i += 1) {
      cumulative += this.buckets[i];
      if (cumulative >= rank) {
        if (i === HIST_OVERFLOW_BUCKET) return this.max;
        return Math.min(this.max, HIST_MAX_MS, (i + 1) * HIST_STEP_MS);
      }
    }
    return this.max;
  }

  summary(): LatencyHistogramSummary {
    return {
      mean: this.count > 0 ? this.sum / this.count : 0,
      p50: this.percentile(0.5),
      p95: this.percentile(0.95),
      p99: this.percentile(0.99),
      max: this.max,
      count: this.count,
    };
  }

  intervalSummary(): IntervalHistogramSummary {
    const base = this.summary();
    return {
      ...base,
      spikesOver30Ms: this.spikesOver30Ms,
      spikesOver50Ms: this.spikesOver50Ms,
    };
  }

  compactSummary(): CompactLatencyHistogramSummary {
    return {
      p50: this.percentile(0.5),
      p95: this.percentile(0.95),
      p99: this.percentile(0.99),
      max: this.max,
    };
  }

  deliveryDelaySummary(): MainDeliveryDelaySummary {
    return {
      ...this.compactSummary(),
      spikesOver30Ms: this.spikesOver30Ms,
    };
  }
}

const percentile = (values: number[], p: number): number => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.floor(p * sorted.length));
  return sorted[idx] ?? 0;
};

export interface PitchInputDiagnosticsConfig {
  deviceLabel: string | null;
  sampleRate: number | null;
  requestedEchoCancellation: boolean;
  actualEchoCancellation: boolean | null;
  shiftSemitones: PestoShiftSemitones;
  generationId: number;
  inferenceIntervalMs?: number;
  wasmThreads?: number;
  modelId?: string;
}

export class PitchInputDiagnostics {
  private readonly ring: PitchObservation[] = Array.from({ length: RING_SIZE }, () => ({
    generationId: 0, sourceStartSample: 0, sourceEndSample: 0, sourceEndTimeSec: 0,
    shiftSemitones: 0, modelMidi: null, concertMidi: null, confidence: 0,
    modelVolume: 0, rawRmsDbfs: -120, inferenceMs: 0, queueAgeMs: 0,
    discontinuity: false, rejectReason: 'none',
  }));
  private observationCount = 0;
  private writeIndex = 0;
  private droppedSamples = 0;
  private processedSamples = 0;
  private discontinuities = 0;
  private lastDiscontinuityReason: string | null = null;
  private lastGapMs = 0;
  private modelResetCount = 0;
  private cacheRecoveryCount = 0;
  private inferenceCount = 0;
  private lowInputFrames = 0;
  private confidenceRejectedFrames = 0;
  private readonly processingDurations = new Float32Array(RING_SIZE);
  private processingWriteIndex = 0;
  private processingCount = 0;
  private readonly sessionInferenceHist = new FixedLatencyHistogram();
  private readonly sessionCaptureIntervalHist = new FixedLatencyHistogram();
  private readonly sessionQueueAgeHist = new FixedLatencyHistogram();
  private readonly sessionPortTransitHist = new FixedLatencyHistogram();
  private config: PitchInputDiagnosticsConfig;
  private warmupFramesRemaining = 0;
  private lastRejectReason: TrackerRejectReason = 'none';

  constructor(config: PitchInputDiagnosticsConfig) {
    this.config = config;
  }

  updateConfig(partial: Partial<PitchInputDiagnosticsConfig>): void {
    this.config = { ...this.config, ...partial };
  }

  setWarmupFrames(frames: number): void {
    this.warmupFramesRemaining = Math.max(0, frames);
  }

  tickWarmup(): void {
    if (this.warmupFramesRemaining > 0) {
      this.warmupFramesRemaining -= 1;
    }
  }

  recordDrop(sampleCount: number): void {
    this.droppedSamples += sampleCount;
  }

  recordProcessedSamples(sampleCount: number): void {
    if (sampleCount > 0) this.processedSamples += sampleCount;
  }

  recordCaptureInterval(intervalMs: number): void {
    this.sessionCaptureIntervalHist.record(intervalMs);
  }

  recordDiscontinuity(reason: string, sourceGapSamples = 0): void {
    this.discontinuities += 1;
    this.lastDiscontinuityReason = reason;
    this.recordSourceGap(sourceGapSamples);
  }

  recordSourceGap(sampleCount: number): void {
    this.lastGapMs = sampleCount / PESTO_TARGET_SAMPLE_RATE * 1000;
  }

  recordModelReset(): void {
    this.modelResetCount += 1;
  }

  recordCacheRecovery(): void {
    this.cacheRecoveryCount += 1;
  }

  recordInference(): void {
    this.inferenceCount += 1;
  }

  recordProcessingDuration(durationMs: number): void {
    this.processingDurations[this.processingWriteIndex] = durationMs;
    this.processingWriteIndex = (this.processingWriteIndex + 1) % RING_SIZE;
    this.processingCount = Math.min(RING_SIZE, this.processingCount + 1);
  }

  recordObservation(obs: PitchObservation): void {
    this.lastRejectReason = obs.rejectReason;
    if (obs.rawRmsDbfs < -60) this.lowInputFrames += 1;
    if (obs.rejectReason === 'confidence') this.confidenceRejectedFrames += 1;
    this.sessionInferenceHist.record(obs.inferenceMs);
    this.sessionQueueAgeHist.record(obs.queueAgeMs);
    if (obs.portTransitMs !== undefined) {
      this.sessionPortTransitHist.record(obs.portTransitMs);
    }
    Object.assign(this.ring[this.writeIndex], obs);
    this.writeIndex = (this.writeIndex + 1) % RING_SIZE;
    this.observationCount = Math.min(RING_SIZE, this.observationCount + 1);
  }

  snapshot(queueDepthMs: number): PitchInputDiagnosticSnapshot {
    const observations = this.ring.slice(0, this.observationCount);
    const queueAges = observations.map((o) => o.queueAgeMs);
    const inferenceMs = observations.map((o) => o.inferenceMs);
    const last = this.observationCount > 0
      ? this.ring[(this.writeIndex - 1 + this.ring.length) % this.ring.length]
      : undefined;

    return {
      deviceLabel: this.config.deviceLabel,
      sampleRate: this.config.sampleRate,
      requestedEchoCancellation: this.config.requestedEchoCancellation,
      actualEchoCancellation: this.config.actualEchoCancellation,
      modelId: this.config.modelId ?? PESTO_MODEL_ID,
      inferenceIntervalMs: this.config.inferenceIntervalMs ?? 5,
      wasmThreads: this.config.wasmThreads,
      inferenceCount: this.inferenceCount,
      lowInputFrames: this.lowInputFrames,
      confidenceRejectedFrames: this.confidenceRejectedFrames,
      shiftSemitones: this.config.shiftSemitones,
      generationId: this.config.generationId,
      droppedSamples: this.droppedSamples,
      discontinuities: this.discontinuities,
      lastDiscontinuityReason: this.lastDiscontinuityReason,
      lastGapMs: this.lastGapMs,
      modelResetCount: this.modelResetCount,
      cacheRecoveryCount: this.cacheRecoveryCount,
      processingMsP95: percentile(Array.from(this.processingDurations.subarray(0, this.processingCount)), 0.95),
      queueDepthMs,
      queueAgeMsP50: percentile(queueAges, 0.5),
      queueAgeMsP95: percentile(queueAges, 0.95),
      captureQueueAgeMsP95: percentile(observations.map((o) => o.captureQueueAgeMs ?? 0), 0.95),
      workerQueueAgeMsP95: percentile(observations.map((o) => o.workerQueueAgeMs ?? 0), 0.95),
      inferenceMsP50: percentile(inferenceMs, 0.5),
      inferenceMsP95: percentile(inferenceMs, 0.95),
      preprocessMsP50: percentile(observations.map((o) => o.preprocessMs ?? 0), 0.5),
      preprocessMsP95: percentile(observations.map((o) => o.preprocessMs ?? 0), 0.95),
      lastModelMidi: last?.modelMidi ?? null,
      lastConcertMidi: last?.concertMidi ?? null,
      lastConfidence: last?.confidence ?? 0,
      lastRawRmsDbfs: last?.rawRmsDbfs ?? null,
      lastModelVolume: last?.modelVolume ?? null,
      lastSourceEndTimeSec: last?.sourceEndTimeSec ?? null,
      lastRejectReason: this.lastRejectReason,
      warmupFramesRemaining: this.warmupFramesRemaining,
      sessionInferenceMs: this.sessionInferenceHist.summary(),
      sessionCaptureIntervalMs: this.sessionCaptureIntervalHist.intervalSummary(),
      sessionQueueAgeMs: this.sessionQueueAgeHist.compactSummary(),
      sessionPortTransitMs: this.sessionPortTransitHist.compactSummary(),
      totalSourceSamples: this.processedSamples + this.droppedSamples,
      dropRate: (this.processedSamples + this.droppedSamples) > 0
        ? this.droppedSamples / (this.processedSamples + this.droppedSamples)
        : 0,
    };
  }
}
