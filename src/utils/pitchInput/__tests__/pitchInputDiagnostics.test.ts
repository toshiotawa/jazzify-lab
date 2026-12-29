import type { PitchObservation } from '../pitchInputTypes';
import { FixedLatencyHistogram, PitchInputDiagnostics } from '@/utils/pitchInput/pitchInputDiagnostics';

const createDiagnostics = () => new PitchInputDiagnostics({
  deviceLabel: 'test mic', sampleRate: 48_000,
  requestedEchoCancellation: true, actualEchoCancellation: true,
  shiftSemitones: 0, generationId: 1,
});

describe('PitchInputDiagnostics', () => {
  it('distinguishes repeated small source gaps from actual model resets', () => {
    const diagnostics = createDiagnostics();
    for (let i = 0; i < 100; i += 1) {
      diagnostics.recordDiscontinuity('sequenceGap', 128);
      diagnostics.recordDrop(128);
    }
    expect(diagnostics.snapshot(0)).toMatchObject({
      droppedSamples: 12800, discontinuities: 100,
      lastDiscontinuityReason: 'sequenceGap', modelResetCount: 0,
    });
    expect(diagnostics.snapshot(0).lastGapMs).toBeCloseTo(128 / 48);
    diagnostics.recordSourceGap(2400);
    diagnostics.recordModelReset();
    expect(diagnostics.snapshot(0)).toMatchObject({ lastGapMs: 50, modelResetCount: 1 });
  });

  it('reports the latest frame before and after ring wraparound without retaining mutable input', () => {
    const diagnostics = createDiagnostics();
    const observation: PitchObservation = {
      generationId: 1, sourceStartSample: 0, sourceEndSample: 240, sourceEndTimeSec: 0.005,
      shiftSemitones: 0, modelMidi: 60, concertMidi: 60, confidence: 0.9,
      modelVolume: 0.01, rawRmsDbfs: -20, inferenceMs: 2, queueAgeMs: 3,
      discontinuity: false, rejectReason: 'voiced',
    };
    diagnostics.recordObservation(observation);
    expect(diagnostics.snapshot(0).lowInputFrames).toBe(0);
    observation.rawRmsDbfs = -70;
    observation.rejectReason = 'confidence';
    diagnostics.recordInference();
    diagnostics.recordObservation(observation);
    diagnostics.updateConfig({ inferenceIntervalMs: 20 });
    expect(diagnostics.snapshot(0)).toMatchObject({
      inferenceIntervalMs: 20, inferenceCount: 1,
      lowInputFrames: 1, confidenceRejectedFrames: 1,
    });
    observation.rawRmsDbfs = -20;
    diagnostics.recordObservation(observation);
    observation.concertMidi = 65;
    expect(diagnostics.snapshot(0)).toMatchObject({
      lastConcertMidi: 60, lastRawRmsDbfs: -20, lastModelVolume: 0.01, lastSourceEndTimeSec: 0.005,
    });
    for (let index = 0; index < 150; index += 1) {
      observation.concertMidi = index;
      diagnostics.recordObservation(observation);
    }
    expect(diagnostics.snapshot(0).lastConcertMidi).toBe(149);
  });

  it('reports recent total processing duration and expires old slow samples', () => {
    const diagnostics = createDiagnostics();
    for (let i = 0; i < 128; i += 1) diagnostics.recordProcessingDuration(20);
    expect(diagnostics.snapshot(0).processingMsP95).toBe(20);
    for (let i = 0; i < 128; i += 1) diagnostics.recordProcessingDuration(4.25);
    expect(diagnostics.snapshot(0).processingMsP95).toBe(4.25);
  });
  it('keeps capture waiting, Worker waiting, preprocessing and inference separate after wraparound', () => {
    const diagnostics = createDiagnostics();
    const frame: PitchObservation = {
      generationId: 1, sourceStartSample: 0, sourceEndSample: 240, sourceEndTimeSec: 0.005,
      shiftSemitones: 0, modelMidi: 60, concertMidi: 60, confidence: 0.9,
      modelVolume: 0.01, rawRmsDbfs: -20, inferenceMs: 3, queueAgeMs: 12,
      preprocessMs: 0.25, captureQueueAgeMs: 8, workerQueueAgeMs: 4,
      discontinuity: false, rejectReason: 'voiced',
    };
    for (let i = 0; i < 129; i += 1) diagnostics.recordObservation(frame);
    frame.preprocessMs = 99;
    expect(diagnostics.snapshot(0)).toMatchObject({
      inferenceMsP50: 3, inferenceMsP95: 3, preprocessMsP50: 0.25, preprocessMsP95: 0.25,
      queueAgeMsP95: 12, captureQueueAgeMsP95: 8, workerQueueAgeMsP95: 4,
    });
  });

  it('aggregates session-wide latency percentiles, spikes and drop rate without losing old samples', () => {
    const hist = new FixedLatencyHistogram();
    for (let i = 1; i <= 100; i += 1) hist.record(i);
    hist.record(140);
    expect(hist.intervalSummary()).toMatchObject({
      count: 101,
      max: 140,
      spikesOver30Ms: 71,
      spikesOver50Ms: 51,
    });
    expect(hist.percentile(0.5)).toBeCloseTo(51.5, 1);
    expect(hist.percentile(0.95)).toBeCloseTo(96.5, 1);
    expect(hist.percentile(0.99)).toBeCloseTo(100, 1);

    const diagnostics = createDiagnostics();
    diagnostics.recordCaptureInterval(12);
    diagnostics.recordCaptureInterval(35);
    diagnostics.recordCaptureInterval(60);
    diagnostics.recordProcessedSamples(760);
    diagnostics.recordDrop(240);
    const frame: PitchObservation = {
      generationId: 1, sourceStartSample: 0, sourceEndSample: 240, sourceEndTimeSec: 0.005,
      shiftSemitones: 0, modelMidi: 60, concertMidi: 60, confidence: 0.9,
      modelVolume: 0.01, rawRmsDbfs: -20, inferenceMs: 4.5, queueAgeMs: 9,
      portTransitMs: 1.5, discontinuity: false, rejectReason: 'voiced',
    };
    for (let i = 0; i < 150; i += 1) diagnostics.recordObservation(frame);
    const snap = diagnostics.snapshot(0);
    expect(snap.sessionInferenceMs?.count).toBe(150);
    expect(snap.sessionInferenceMs?.p95).toBeCloseTo(4.5, 0.5);
    expect(snap.sessionCaptureIntervalMs).toMatchObject({ spikesOver30Ms: 2, spikesOver50Ms: 1 });
    expect(snap.sessionQueueAgeMs?.p50).toBeCloseTo(9, 0.5);
    expect(snap.sessionPortTransitMs?.p50).toBeCloseTo(1.5, 0.5);
    expect(snap.totalSourceSamples).toBe(1000);
    expect(snap.dropRate).toBeCloseTo(0.24, 6);
  });

});
