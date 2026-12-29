/**
 * pestoPitchWorker.ts - PESTO ONNX 推論 + オンセット検出 Worker
 */

import * as ort from 'onnxruntime-web/wasm';
import { PitchyEstimator, PITCHY_MODEL_ID, PITCHY_WINDOW_SIZE } from '@/utils/pitchInput/pitchyEstimator';
import { getPestoWasmThreadCount } from '@/utils/pitchInput/pestoRuntime';
import { loadPestoWebModel } from '@/utils/pitchInput/pestoWebModel';
import { PitchDecimationBuffer } from '@/utils/pitchInput/pitchDecimationBuffer';
import { PitchChunkQueue } from '@/utils/pitchInput/pitchChunkQueue';
import { PitchInputDiagnostics, type PitchInputDiagnosticsConfig } from '@/utils/pitchInput/pitchInputDiagnostics';
import {
  createPestoDecimatorState,
  feedPestoDecimator,
  resetPestoDecimator,
} from '@/utils/pitchInput/pestoDecimator';
import {
  PitchOnsetTracker,
  type PitchSensitivityScale,
  scaleOnsetConfigForSensitivity,
  type PitchOnsetTrackerConfig,
} from '@/utils/pitchInput/pitchOnsetTracker';
import { PestoPeriodicity } from '@/utils/pitchInput/pestoPeriodicity';
import {
  PestoSabRingBuffer,
  SAB_CACHE_SIZE,
  SAB_CHUNK_SIZE,
  SAB_SLOT_COUNT,
} from '@/utils/pitchInput/pestoSabRingBuffer';
import {
  normalizePolyOnsetInstrumentFamily,
  type PolyOnsetInstrumentFamily,
} from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import { PitchAttackEnvelope } from '@/utils/pitchInput/pitchAttackEnvelope';
import {
  ensurePitchFrameTraceBuffer,
  resetPitchFrameTraceBuffer,
} from '@/utils/pitchInput/pitchFrameTrace';
import { isPitchDiagnosticsEnabled } from '@/utils/pitchInput/pitchInputDevFlags';
import { restoreConcertMidi } from '@/utils/pitchInput/pitchShiftRestore';
import {
  PESTO_BASE_FRAME_SEC,
  PESTO_CHUNK_SIZE,
  PESTO_WARMUP_FRAMES,
  PESTO_MODEL_ID,
  type PitchEngine,
  decimationFactorForShift,
  frameDurationMsForShift,
  monotonicNowMs,
  type CapturedChunk,
  type PestoShiftSemitones,
  type TrackerRejectReason,
  type PitchObservation,
} from '@/utils/pitchInput/pitchInputTypes';

ort.env.wasm.numThreads = getPestoWasmThreadCount();
ort.env.wasm.simd = true;
// Bypass immutable pre-COEP script responses cached by existing clients.
ort.env.wasm.wasmPaths = {
  mjs: '/ort/ort-wasm-simd-threaded.mjs?coep=credentialless-v1',
  wasm: '/ort/ort-wasm-simd-threaded.wasm',
};

interface WorkerInitMessage {
  type: 'init';
  pitchEngine?: PitchEngine;
  sensitivity: number;
  sensitivityScale?: PitchSensitivityScale;
  generationId: number;
  shiftSemitones: PestoShiftSemitones;
  config?: Partial<PitchOnsetTrackerConfig>;
  instrumentFamily?: PolyOnsetInstrumentFamily;
  expectedPitchMask?: number;
  expectedPitchMidis?: number[];
  repeatPitchClassMask?: number;
  warmup?: boolean;
  diagnostics?: {
    deviceLabel: string | null;
    sampleRate: number | null;
    requestedEchoCancellation: boolean;
    actualEchoCancellation: boolean | null;
  };
}

interface WorkerAudioMessage {
  type: 'audioChunk';
  generationId: number;
  sequence: number;
  sourceStartSample: number;
  sourceEndSample: number;
  sourceEndTimeSec: number;
  samples: Float32Array;
  recoveryCache?: Float32Array;
  rawRmsDbfs: number;
  rawPeak: number;
  clipCount: number;
  captureQueueAgeMs?: number;
  postEpochMs?: number;
}

interface WorkerSabWakeMessage {
  type: 'sabWake';
}

interface WorkerSetInstrumentFamilyMessage {
  type: 'setInstrumentFamily';
  instrumentFamily: PolyOnsetInstrumentFamily;
}

interface WorkerControlMessage {
  type: 'setSensitivity';
  sensitivity: number;
  sensitivityScale?: PitchSensitivityScale;
}

interface WorkerSetOnsetConfigMessage {
  type: 'setOnsetConfig';
  config: Partial<PitchOnsetTrackerConfig>;
}

interface WorkerSetExpectedPitchMaskMessage {
  type: 'setExpectedPitchMask';
  mask: number;
}

interface WorkerSetExpectedPitchCandidatesMessage {
  type: 'setExpectedPitchCandidates';
  mask: number;
  midis: number[];
  repeatPitchClassMask?: number;
}

interface WorkerSetShiftMessage {
  type: 'setShiftSemitones';
  shiftSemitones: PestoShiftSemitones;
  generationId: number;
}

interface WorkerDumpTraceMessage {
  type: 'dumpFrameTrace';
}

interface WorkerConnectPortMessage {
  type: 'connectPort';
  sharedBuffer?: SharedArrayBuffer;
}

interface WorkerDiagnosticControlMessage {
  type: 'setDiagnostics';
  config: PitchInputDiagnosticsConfig | null;
}

interface WorkerDiagnosticDumpMessage {
  type: 'dumpDiagnostics';
}

type WorkerInbound =
  | WorkerInitMessage
  | WorkerControlMessage
  | WorkerSetOnsetConfigMessage
  | WorkerSetInstrumentFamilyMessage
  | WorkerSetExpectedPitchMaskMessage
  | WorkerSetExpectedPitchCandidatesMessage
  | WorkerSetShiftMessage
  | WorkerDumpTraceMessage
  | WorkerDiagnosticControlMessage
  | WorkerDiagnosticDumpMessage
  | WorkerConnectPortMessage;

interface NoteEventMessage {
  type: 'noteOn' | 'noteOff';
  note: number;
  audioContextTime: number;
  postedAtMs?: number;
  postedEpochMs?: number;
}

interface WorkerReadyMessage {
  type: 'ready';
}

interface WorkerErrorMessage {
  type: 'error';
  message: string;
}

interface WorkerMonitorMessage {
  type: 'monitor';
  captureIntervalMs: number;
  inferenceMs: number;
  inputLevelDb: number | null;
  captureQueueAgeMs?: number;
  workerQueueAgeMs?: number;
  diagnostics?: ReturnType<PitchInputDiagnostics['snapshot']>;
}

interface WorkerFrameTraceMessage {
  type: 'frameTrace';
  entries: ReturnType<ReturnType<typeof ensurePitchFrameTraceBuffer>['snapshot']>;
}

interface WorkerDiagnosticStateMessage {
  type: 'diagnosticState';
  isInferring: boolean;
  captureAgeMs: number | null;
  sourceEndSample: number;
  processedSourceEndSample: number | null;
  diagnostics?: ReturnType<PitchInputDiagnostics['snapshot']>;
  frameTrace?: ReturnType<ReturnType<typeof ensurePitchFrameTraceBuffer>['snapshot']>;
}

type WorkerOutbound =
  | NoteEventMessage
  | WorkerReadyMessage
  | WorkerErrorMessage
  | WorkerMonitorMessage
  | WorkerFrameTraceMessage
  | WorkerDiagnosticStateMessage;

let pitchEngine: PitchEngine = 'pesto';
let pitchy: PitchyEstimator | null = null;
let session: ort.InferenceSession | null = null;
let cacheTensor: ort.Tensor | null = null;
let audioTensor: ort.Tensor | null = null;
let cacheData: Float32Array | null = null;
let audioData: Float32Array | null = null;
let tracker: PitchOnsetTracker | null = null;
let frameIndex = 0;
let audioPort: MessagePort | null = null;
let sabRing: PestoSabRingBuffer | null = null;
const sabPool: Float32Array[] = [];
const sabBuffers = new WeakSet<Float32Array>();
const sabRecoveryCache = new Float32Array(SAB_CACHE_SIZE);
let lastSabSourceEndSample = 0;
let isInferring = false;
const idleWaiters: Array<() => void> = [];
let resetBeforeNextInference = false;
let lastProcessedSourceEndSample: number | null = null;
let lastChunkTime = 0;
let lastSourceEndSample = 0;
let latestInputLevelDb: number | null = null;
let emaCaptureIntervalMs = 0;
let emaInferenceMs = 0;
let lastCaptureQueueAgeMs = 0;
let lastWorkerQueueAgeMs = 0;
let monitorFrameCounter = 0;
let sensitivityLevel = 3;
let sensitivityScale: PitchSensitivityScale = 'ui5';
let trackerConfig = scaleOnsetConfigForSensitivity(sensitivityLevel);
let pitchStableFramesOverride = 2;
let fastResponseEnabled = true;
let instrumentFamily: PolyOnsetInstrumentFamily = 'piano';
let expectedPitchMask = 0;
let expectedPitchMidis: number[] = [];
let repeatPitchClassMask = 0;
let generationId = 0;
let shiftSemitones: PestoShiftSemitones = 0;
let frameDurationSec = PESTO_BASE_FRAME_SEC;
let warmupFramesRemaining = 0;
let suppressTracker = false;
let cacheEpoch = 0;

const chunkQueue = new PitchChunkQueue();
const decimationBuffer = new PitchDecimationBuffer(1);
let decimatorState = createPestoDecimatorState(1);
let diagnostics: PitchInputDiagnostics | null = null;
const observation: PitchObservation = {
  generationId: 0, sourceStartSample: 0, sourceEndSample: 0, sourceEndTimeSec: 0,
  shiftSemitones: 0, modelMidi: null, concertMidi: null, confidence: 0,
  modelVolume: 0, rawRmsDbfs: -120, inferenceMs: 0, queueAgeMs: 0,
  discontinuity: false, rejectReason: 'none',
  preprocessMs: 0, captureQueueAgeMs: 0, workerQueueAgeMs: 0, portTransitMs: 0,
};
const attackEnvelope = new PitchAttackEnvelope();
const isMklEnabled = (): boolean => pitchEngine === 'pesto' && shiftSemitones === 0
  && instrumentFamily !== 'sustained' && (expectedPitchMask | repeatPitchClassMask) !== 0;
let periodicity: PestoPeriodicity | undefined;
let frameTraceEnabled = isPitchDiagnosticsEnabled();

const refreshFrameTraceEnabled = (): void => {
  const nextEnabled = isPitchDiagnosticsEnabled() || diagnostics !== null;
  if (nextEnabled && !frameTraceEnabled) {
    resetPitchFrameTraceBuffer();
  }
  frameTraceEnabled = nextEnabled;
};

const LATENCY_EMA_ALPHA = 0.1;
const MONITOR_POST_INTERVAL = 60;
const CACHE_SIZE = 3976;
// activations は判定に使わない。iOSと同じ4出力だけを取得する。
const INFERENCE_OUTPUTS = ['prediction', 'confidence', 'volume', 'cache_out'];

const post = (message: WorkerOutbound): void => {
  self.postMessage(message);
};

const recycle = (samples: Float32Array, type: 'recycle' | 'recycleHistory' = 'recycle'): void => {
  if (sabBuffers.has(samples)) {
    if (type === 'recycle') sabPool.push(samples);
    return;
  }
  const port = audioPort;
  const buffer = samples.buffer;
  if (!port || !(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) return;
  port.postMessage({ type, buffer }, [buffer]);
};

const recycleChunk = (chunk: Pick<CapturedChunk, 'samples' | 'recoveryCache'>): void => {
  // 音声の転送枠を開ける前に、復元用プールへ返す。
  if (chunk.recoveryCache) recycle(chunk.recoveryCache, 'recycleHistory');
  recycle(chunk.samples);
};

const restoreCaptureCache = (chunk: CapturedChunk, gapSamples: number): boolean => {
  if (pitchEngine === 'pitchy') return false;
  const history = chunk.recoveryCache;
  // 低音モードのcacheはフィルタ・間引き後のPCM。原音で上書きしない。
  if (shiftSemitones !== 0 || !cacheData || !history || history.length !== CACHE_SIZE) return false;
  let check = 0;
  for (let i = 0; i < history.length; i += 1) {
    check += history[i] * 0;
  }
  if (!Number.isFinite(check)) return false;
  cacheData.set(history);
  // 完全なPCM履歴は連続推論と同じ入力。冷起動のwarmupを繰り返さない。
  // 判定器の持続音・同音待ちも保持し、復帰そのものを発音にしない。
  warmupFramesRemaining = 0;
  suppressTracker = false;
  diagnostics?.setWarmupFrames(0);
  attackEnvelope.reset();
  periodicity?.reset();
  const canScanGap = gapSamples >= PESTO_CHUNK_SIZE
    && gapSamples <= 1920
    && lastProcessedSourceEndSample !== null;
  if (canScanGap) {
    const missedHops = Math.floor(gapSamples / PESTO_CHUNK_SIZE);
    const missedSamples = missedHops * PESTO_CHUNK_SIZE;
    const seedLen = Math.max(0, CACHE_SIZE - missedSamples);
    if (seedLen > 0) {
      const seed = history.subarray(0, seedLen);
      attackEnvelope.pushSamples(seed, isMklEnabled());
      periodicity?.push(seed);
    }
    for (let h = 0; h < missedHops; h += 1) {
      const hopStart = seedLen + h * PESTO_CHUNK_SIZE;
      const hop = history.subarray(hopStart, hopStart + PESTO_CHUNK_SIZE);
      attackEnvelope.pushSamples(hop, isMklEnabled());
      periodicity?.push(hop);
      const hopEndSample = chunk.sourceStartSample - (missedHops - 1 - h) * PESTO_CHUNK_SIZE;
      const hopFrameIndex = Math.round(hopEndSample / PESTO_CHUNK_SIZE);
      tracker?.observeAudioHop(
        attackEnvelope.computeBroadbandDb(),
        periodicity,
        attackEnvelope.computeTransientRiseDb(),
        hopFrameIndex,
      );
    }
  } else {
    attackEnvelope.pushSamples(history, isMklEnabled());
    periodicity?.push(history);
  }
  attackEnvelope.clearMklOnset();
  diagnostics?.recordCacheRecovery();
  return true;
};

const updateEma = (current: number, sample: number): number =>
  current <= 0 ? sample : current * (1 - LATENCY_EMA_ALPHA) + sample * LATENCY_EMA_ALPHA;

const recordCaptureInterval = (): void => {
  const now = performance.now();
  if (lastChunkTime > 0) {
    const intervalMs = now - lastChunkTime;
    emaCaptureIntervalMs = updateEma(emaCaptureIntervalMs, intervalMs);
    diagnostics?.recordCaptureInterval(intervalMs);
  }
  lastChunkTime = now;
};

const maybePostMonitor = (): void => {
  monitorFrameCounter += frameDurationSec / PESTO_BASE_FRAME_SEC;
  if (monitorFrameCounter < MONITOR_POST_INTERVAL) return;
  monitorFrameCounter = 0;
  if (emaCaptureIntervalMs <= 0 && emaInferenceMs <= 0 && !diagnostics) return;
  post({
    type: 'monitor',
    captureIntervalMs: emaCaptureIntervalMs,
    inferenceMs: emaInferenceMs,
    inputLevelDb: latestInputLevelDb,
    captureQueueAgeMs: lastCaptureQueueAgeMs,
    workerQueueAgeMs: lastWorkerQueueAgeMs,
    diagnostics: diagnostics?.snapshot(chunkQueue.depthMs()),
  });
};

const resetLatencyStats = (): void => {
  lastChunkTime = 0;
  latestInputLevelDb = null;
  emaCaptureIntervalMs = 0;
  emaInferenceMs = 0;
  lastCaptureQueueAgeMs = 0;
  lastWorkerQueueAgeMs = 0;
  monitorFrameCounter = 0;
};

const applyShiftMode = (shift: PestoShiftSemitones): void => {
  shiftSemitones = shift;
  if (pitchEngine === 'pesto' && (shift === 0 || shift === 12)) {
    periodicity = periodicity ?? new PestoPeriodicity();
    periodicity.setProfile(shift === 12 ? 'low24k' : 'default');
  } else {
    periodicity = undefined;
  }
  const factor = decimationFactorForShift(shift);
  decimationBuffer.reset();
  decimatorState = createPestoDecimatorState(factor);
  const modelFrameMs = frameDurationMsForShift(shift);
  frameDurationSec = modelFrameMs / 1000;
  applyTrackerConfig();
};

const buildTrackerConfig = (): PitchOnsetTrackerConfig => {
  const scale = pitchEngine === 'pitchy' ? 'pitchy5' : sensitivityScale;
  const base = scaleOnsetConfigForSensitivity(sensitivityLevel, undefined, scale);
  const factor = decimationFactorForShift(shiftSemitones);
  return {
    ...base,
    onsetImmediateConfidence: pitchEngine === 'pitchy' ? 0.95 : base.onsetImmediateConfidence,
    fastLegatoConfidence: pitchEngine === 'pitchy' ? 0.95 : base.fastLegatoConfidence,
    retriggerRequiresPitchBandRise: pitchEngine === 'pitchy',
    pitchStableFrames: pitchStableFramesOverride,
    fastResponse: fastResponseEnabled,
    frameDurationMs: frameDurationSec * 1000,
    // Keep time-based guards in source time; stability still requires distinct observations.
    releaseFrames: base.releaseFrames,
    minNoteFrames: base.minNoteFrames,
    retriggerGuardFrames: base.retriggerGuardFrames,
    retriggerLookbackFrames: base.retriggerLookbackFrames,
    repeatRetriggerGuardMs: 80,
    legatoReturnGuardMs: 100,
    allowImmediateFirstFrame: factor <= 1,
    instrumentFamily,
  };
};

const applyTrackerConfig = (): void => {
  trackerConfig = buildTrackerConfig();
  tracker?.setConfig(trackerConfig);
};

const resetInferenceState = (): void => {
  cacheEpoch += 1;
  cacheData?.fill(0);
  pitchy?.reset();
  periodicity?.reset();
  frameIndex = 0;
  const warmupFrames = pitchEngine === 'pitchy' ? Math.ceil(PITCHY_WINDOW_SIZE / PESTO_CHUNK_SIZE) : PESTO_WARMUP_FRAMES;
  warmupFramesRemaining = warmupFrames;
  suppressTracker = warmupFramesRemaining > 0;
  diagnostics?.setWarmupFrames(warmupFramesRemaining);
  diagnostics?.recordModelReset();
  decimationBuffer.reset();
  resetPestoDecimator(decimatorState);
};

const flushActiveNote = (audioContextTime: number, preserveRepeatGate = false): void => {
  if (!tracker) return;
  const events = tracker.flushActiveNote(frameIndex, preserveRepeatGate);
  for (const event of events) {
    if (event.type === 'noteOff') {
      post({ type: 'noteOff', note: event.note, audioContextTime });
    }
  }
};

// reset() だけでは transfer 済みバッファを失い、Worklet のプールが枯渇する。
const resetChunkQueue = (nextSequence = 0): void => {
  let discarded = chunkQueue.dequeue();
  while (discarded) {
    diagnostics?.recordDrop(discarded.sourceEndSample - discarded.sourceStartSample);
    recycleChunk(discarded);
    discarded = chunkQueue.dequeue();
  }
  chunkQueue.reset(generationId, nextSequence);
};

const handleDiscontinuity = (chunk: CapturedChunk, reason: string, sourceGapSamples: number): void => {
  // iOSと同じく、欠番・上限超過後は待機音声を捨てて次の推論前に初期化する。
  // 実行中の正常な推論のcacheは書き換えない。
  diagnostics?.recordDiscontinuity(reason, sourceGapSamples);
  resetBeforeNextInference = true;
  resetChunkQueue(chunk.sequence);
  const enqueued = chunkQueue.enqueue(chunk);
  if (!enqueued.ok) {
    recycleChunk(chunk);
    return;
  }
  void drainQueue();
};

const initSession = async (): Promise<void> => {
  session = await ort.InferenceSession.create(await loadPestoWebModel(), {
    executionProviders: ['wasm'],
    graphOptimizationLevel: 'all',
    executionMode: 'sequential',
    enableCpuMemArena: true,
    enableMemPattern: true,
  });

  cacheData = new Float32Array(CACHE_SIZE);
  cacheTensor = new ort.Tensor('float32', cacheData, [1, CACHE_SIZE]);
  audioData = new Float32Array(PESTO_CHUNK_SIZE);
  audioTensor = new ort.Tensor('float32', audioData, [1, PESTO_CHUNK_SIZE]);
};

const notifyIdle = (): void => {
  const waiters = idleWaiters.splice(0, idleWaiters.length);
  for (const resolve of waiters) {
    resolve();
  }
};

const waitUntilIdle = (): Promise<void> => {
  if (!isInferring) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    idleWaiters.push(resolve);
  });
};

const warmupSilentInference = async (): Promise<void> => {
  if (!session || !audioData || !cacheData || !audioTensor || !cacheTensor) {
    return;
  }
  audioData.fill(0);
  cacheData.fill(0);
  const outputs = await session.run(
    { audio: audioTensor, cache: cacheTensor },
    INFERENCE_OUTPUTS,
  );
  for (const name in outputs) {
    outputs[name].dispose();
  }
  cacheData.fill(0);
};

const resolveRejectReason = (
  modelMidi: number | null,
  concertMidi: number | null,
  confidence: number,
  volume: number,
  config: PitchOnsetTrackerConfig,
): TrackerRejectReason => {
  if (suppressTracker) return 'warmup';
  const levelDb = 10 * Math.log10(Math.max(volume, 1e-12));
  if (levelDb <= config.onsetLevelDb) return 'volume';
  if (confidence < config.minConfidence) return 'confidence';
  if (modelMidi === null || concertMidi === null) return 'invalidPitch';
  return 'voiced';
};

const formatTraceEvent = (
  events: ReturnType<PitchOnsetTracker['processFrame']>,
): string | null => {
  if (events.length === 0) {
    return null;
  }
  const parts: string[] = [];
  for (const event of events) {
    if (event.type === 'noteOn') {
      parts.push(`noteOn:${event.note}`);
    } else if (event.type === 'noteOff') {
      parts.push(`noteOff:${event.note}`);
    }
  }
  return parts.length > 0 ? parts.join('|') : null;
};

const emitTrackerEvents = (
  frame: { prediction: number; confidence: number; volume: number },
  attackDb: number,
  attackMidi: number,
  chunk: CapturedChunk,
  inferenceMs: number,
  queueAgeMs: number,
  modelMidi: number,
  concertMidi: number | null,
): void => {
  if (!tracker) return;
  // 欠落した PCM の時間もゲート・包絡の lookback 時計に反映する。
  frameIndex = Math.round(chunk.sourceEndTimeSec / frameDurationSec);

  const rejectReason = resolveRejectReason(
    modelMidi,
    concertMidi,
    frame.confidence,
    frame.volume,
    trackerConfig,
  );

  if (diagnostics) {
    observation.generationId = chunk.generationId;
    observation.sourceStartSample = chunk.sourceStartSample;
    observation.sourceEndSample = chunk.sourceEndSample;
    observation.sourceEndTimeSec = chunk.sourceEndTimeSec;
    observation.shiftSemitones = shiftSemitones;
    observation.modelMidi = modelMidi;
    observation.concertMidi = concertMidi;
    observation.confidence = frame.confidence;
    observation.modelVolume = frame.volume;
    observation.rawRmsDbfs = chunk.rawRmsDbfs;
    observation.inferenceMs = inferenceMs;
    observation.queueAgeMs = queueAgeMs;
    observation.portTransitMs = chunk.portTransitMs ?? 0;
    observation.rejectReason = suppressTracker ? 'warmup' : rejectReason;
    diagnostics.recordObservation(observation);
  }

  if (suppressTracker) {
    attackEnvelope.clearMklOnset();
    if (warmupFramesRemaining > 0) {
      warmupFramesRemaining -= 1;
      diagnostics?.tickWarmup();
      if (warmupFramesRemaining <= 0) {
        suppressTracker = false;
      }
    }
    frameIndex += 1;
    maybePostMonitor();
    return;
  }

  const trackerFrame = {
    prediction: concertMidi ?? 0,
    confidence: frame.confidence,
    volume: frame.volume,
    attackDb,
    attackMidi,
    rawLevelDb: attackEnvelope.computeBroadbandDb(),
    transientRiseDb: attackEnvelope.computeTransientRiseDb(),
    mklOnsetAgeMs: isMklEnabled() ? attackEnvelope.computeMklOnsetAgeMs() : Infinity,
    periodicity,
  };

  const events = tracker.processFrame(trackerFrame, frameIndex);
  if (frameTraceEnabled) {
    ensurePitchFrameTraceBuffer().record(
      frameIndex,
      trackerFrame.prediction,
      trackerFrame.confidence,
      10 * Math.log10(Math.max(frame.volume, 1e-12)),
      attackDb,
      trackerFrame.rawLevelDb,
      expectedPitchMask,
      repeatPitchClassMask,
      tracker.getCurrentNote(),
      formatTraceEvent(events),
    );
  }
  frameIndex += 1;
  maybePostMonitor();

  for (const event of events) {
    if (event.type === 'noteOn') {
      const backdatedFrames = event.frameIndex - event.onsetFrameIndex;
      const onsetAudioContextTime = chunk.sourceEndTimeSec - backdatedFrames * frameDurationSec;
      post({
        type: 'noteOn',
        note: event.note,
        audioContextTime: onsetAudioContextTime,
        postedAtMs: performance.now(),
        postedEpochMs: monotonicNowMs(),
      });
    } else {
      post({ type: 'noteOff', note: event.note, audioContextTime: chunk.sourceEndTimeSec });
    }
  }
};

const runInference = async (chunk: CapturedChunk): Promise<void> => {
  let outputs: ort.InferenceSession.ReturnType | null = null;
  const processingStart = diagnostics ? performance.now() : 0;
  try {
    if (!tracker || (pitchEngine === 'pitchy' ? !pitchy : !session || !cacheTensor || !audioTensor || !cacheData || !audioData)) {
      return;
    }

    const workerQueueAgeMs = chunk.receivedTimeMs === undefined
      ? 0
      : Math.max(0, performance.now() - chunk.receivedTimeMs);
    lastCaptureQueueAgeMs = chunk.captureQueueAgeMs ?? 0;
    lastWorkerQueueAgeMs = workerQueueAgeMs;
    const queueAgeMs = lastCaptureQueueAgeMs + workerQueueAgeMs;
    const preprocessStart = performance.now();
    // All captured PCM reaches the attack window, including non-inferred/decimated frames.
    attackEnvelope.pushSamples(chunk.samples, isMklEnabled());
    if (shiftSemitones === 0) periodicity?.push(chunk.samples);
    const accumulated = decimationBuffer.push(chunk.samples);
    if (!accumulated) {
      return;
    }

    const modelInput = feedPestoDecimator(accumulated, decimatorState);
    if (!modelInput) {
      return;
    }
    if (shiftSemitones === 12) periodicity?.push(modelInput);

    pitchy?.push(modelInput);
    if (diagnostics) {
      observation.preprocessMs = performance.now() - preprocessStart;
      observation.captureQueueAgeMs = chunk.captureQueueAgeMs ?? 0;
      observation.workerQueueAgeMs = workerQueueAgeMs;
    }
    const inferenceStart = performance.now();
    if (pitchEngine === 'pitchy' && pitchy) {
      const frame = pitchy.estimate();
      const inferenceMs = performance.now() - inferenceStart;
      emaInferenceMs = updateEma(emaInferenceMs, inferenceMs);
      diagnostics?.recordInference();
      const attackMidi = tracker.getAttackReferenceNote();
      emitTrackerEvents(
        frame, attackEnvelope.computeAttackDb(attackMidi), attackMidi, chunk,
        inferenceMs, queueAgeMs, frame.prediction,
        restoreConcertMidi(frame.prediction, shiftSemitones),
      );
      return;
    }
    if (!session || !cacheTensor || !audioTensor || !cacheData || !audioData) return;
    const epochAtStart = cacheEpoch;
    const generationAtStart = generationId;
    audioData.set(modelInput);

    outputs = await session.run({
      audio: audioTensor,
      cache: cacheTensor,
    }, INFERENCE_OUTPUTS);

    if (epochAtStart !== cacheEpoch || generationAtStart !== generationId || chunk.generationId !== generationId) {
      return;
    }

    const inferenceMs = performance.now() - inferenceStart;
    emaInferenceMs = updateEma(emaInferenceMs, inferenceMs);

    const predictionArr = outputs.prediction.data as Float32Array;
    const confidenceArr = outputs.confidence.data as Float32Array;
    const volumeArr = outputs.volume.data as Float32Array;
    const cacheOut = outputs.cache_out.data as Float32Array;
    // iOS同様、非有限値を再帰cacheへ持ち越さない。分岐なしで全要素を検証。
    let cacheCheck = 0;
    for (let i = 0; i < cacheOut.length; i += 1) {
      cacheCheck += cacheOut[i] * 0;
    }
    if (!Number.isFinite(cacheCheck)) throw new Error('Invalid PESTO cache');
    const rawPrediction = predictionArr[0] ?? 0;
    const confidence = confidenceArr[0] ?? 0;
    const volume = volumeArr[0] ?? 0;
    if (!Number.isFinite(rawPrediction) || !Number.isFinite(confidence)
        || !Number.isFinite(volume) || volume < 0) {
      throw new Error('Invalid PESTO output');
    }
    cacheData.set(cacheOut);
    const modelMidi = Number.isFinite(rawPrediction) && rawPrediction > 0 ? rawPrediction : 0;
    const concertMidi = restoreConcertMidi(modelMidi, shiftSemitones);
    diagnostics?.recordInference();
    const attackMidi = tracker?.getAttackReferenceNote() ?? -1;
    const attackDb = attackEnvelope.computeAttackDb(attackMidi);

    emitTrackerEvents(
      {
        prediction: rawPrediction,
        confidence,
        volume,
      },
      attackDb,
      attackMidi,
      chunk,
      inferenceMs,
      queueAgeMs,
      modelMidi,
      concertMidi,
    );
  } finally {
    if (outputs) {
      for (const name in outputs) outputs[name].dispose();
    }
    recycleChunk(chunk);
    diagnostics?.recordProcessingDuration(performance.now() - processingStart);
  }
};

const drainQueue = async (): Promise<void> => {
  if (isInferring) return;
  isInferring = true;
  try {
    let next = chunkQueue.dequeue();
    while (next) {
      try {
        const gapSamples = lastProcessedSourceEndSample === null
          ? 0
          : next.sourceStartSample - lastProcessedSourceEndSample;
        if (gapSamples !== 0) diagnostics?.recordSourceGap(gapSamples);
        if (resetBeforeNextInference || gapSamples !== 0) {
          resetBeforeNextInference = false;
          // cacheは隠れ状態ではなく実PCMの履歴。復元できれば判定を継続する。
          // 原音で復元できない低音モード・不正な履歴だけ従来の冷起動へ戻す。
          if (!restoreCaptureCache(next, gapSamples)) {
            flushActiveNote(next.sourceEndTimeSec, true);
            resetInferenceState();
            attackEnvelope.reset();
          }
        }
        lastProcessedSourceEndSample = next.sourceEndSample;
        await runInference(next);
        diagnostics?.recordProcessedSamples(next.sourceEndSample - next.sourceStartSample);
      } catch (error) {
        diagnostics?.recordDrop(next.sourceEndSample - next.sourceStartSample);
        diagnostics?.recordDiscontinuity('inferenceError');
        flushActiveNote(next.sourceEndTimeSec, true);
        resetInferenceState();
        attackEnvelope.reset();
        post({ type: 'error', message: error instanceof Error ? error.message : String(error) });
      }
      next = chunkQueue.dequeue();
    }
  } finally {
    isInferring = false;
    notifyIdle();
  }
};

const handleAudioChunk = (message: WorkerAudioMessage): void => {
  if (message.generationId !== generationId) {
    recycleChunk(message);
    return;
  }

  const sourceGapSamples = Math.max(0, message.sourceStartSample - lastSourceEndSample);
  diagnostics?.recordDrop(sourceGapSamples);
  lastSourceEndSample = message.sourceEndSample;
  latestInputLevelDb = Number.isFinite(message.rawRmsDbfs) ? message.rawRmsDbfs : null;

  const receivedEpochMs = monotonicNowMs();
  const portTransitMs = typeof message.postEpochMs === 'number' && Number.isFinite(message.postEpochMs)
    ? Math.max(0, receivedEpochMs - message.postEpochMs)
    : undefined;

  const chunk: CapturedChunk = {
    generationId: message.generationId,
    sequence: message.sequence,
    sourceStartSample: message.sourceStartSample,
    sourceEndSample: message.sourceEndSample,
    sourceEndTimeSec: message.sourceEndTimeSec,
    samples: message.samples,
    recoveryCache: message.recoveryCache,
    receivedTimeMs: performance.now(),
    captureQueueAgeMs: message.captureQueueAgeMs,
    postEpochMs: message.postEpochMs,
    portTransitMs,
    rawRmsDbfs: message.rawRmsDbfs,
    rawPeak: message.rawPeak,
    clipCount: message.clipCount,
  };

  const enqueued = chunkQueue.enqueue(chunk);
  if (!enqueued.ok) {
    handleDiscontinuity(chunk, enqueued.reason, sourceGapSamples);
    return;
  }

  void drainQueue();
};

const drainSabRing = (): void => {
  const ring = sabRing;
  if (!ring) return;
  do {
    let sampleBuf = sabPool.pop();
    if (!sampleBuf) {
      sampleBuf = new Float32Array(SAB_CHUNK_SIZE);
      sabBuffers.add(sampleBuf);
    }
    const read = ring.readNext(sampleBuf);
    if (!read) {
      sabPool.push(sampleBuf);
      continue;
    }
    recordCaptureInterval();
    const hasGap = read.droppedSlotsBefore > 0
      || (lastSabSourceEndSample !== 0 && read.sourceStartSample !== lastSabSourceEndSample);
    let recoveryCache: Float32Array | undefined;
    if (hasGap && shiftSemitones === 0 && ring.readRecoveryCache(read.sourceStartSample, sabRecoveryCache)) {
      recoveryCache = sabRecoveryCache;
    }
    lastSabSourceEndSample = read.sourceEndSample;
    handleAudioChunk({
      type: 'audioChunk',
      generationId: read.generationId,
      sequence: read.sequence,
      sourceStartSample: read.sourceStartSample,
      sourceEndSample: read.sourceEndSample,
      sourceEndTimeSec: read.sourceEndTimeSec,
      samples: read.samples,
      recoveryCache,
      rawRmsDbfs: read.rawRmsDbfs,
      rawPeak: read.rawPeak,
      clipCount: read.clipCount,
      captureQueueAgeMs: read.captureQueueAgeMs,
      postEpochMs: read.postEpochMs > 0 ? read.postEpochMs : undefined,
    });
  } while (ring.markIdleIfEmpty());
};

self.onmessage = async (event: MessageEvent<WorkerInbound>) => {
  const data = event.data;
  try {
    if (data.type === 'connectPort') {
      const port = event.ports[0];
      if (!port) return;
      audioPort = port;
      sabRing = null;
      lastSabSourceEndSample = 0;
      if (typeof SharedArrayBuffer !== 'undefined' && data.sharedBuffer instanceof SharedArrayBuffer) {
        sabRing = new PestoSabRingBuffer(data.sharedBuffer);
        sabBuffers.add(sabRecoveryCache);
        if (sabPool.length === 0) {
          for (let i = 0; i < SAB_SLOT_COUNT; i += 1) {
            const buf = new Float32Array(SAB_CHUNK_SIZE);
            sabBuffers.add(buf);
            sabPool.push(buf);
          }
        }
      }
      audioPort.onmessage = (portEvent: MessageEvent<WorkerAudioMessage | WorkerSabWakeMessage>) => {
        if (portEvent.data?.type === 'sabWake') {
          drainSabRing();
          return;
        }
        if (portEvent.data?.type === 'audioChunk') {
          recordCaptureInterval();
          handleAudioChunk(portEvent.data);
        }
      };
      return;
    }

    if (data.type === 'setDiagnostics') {
      diagnostics = data.config ? new PitchInputDiagnostics({
        ...data.config,
        modelId: pitchEngine === 'pitchy' ? PITCHY_MODEL_ID : PESTO_MODEL_ID,
        wasmThreads: pitchEngine === 'pesto' ? ort.env.wasm.numThreads : undefined,
        inferenceIntervalMs: frameDurationSec * 1000,
      }) : null;
      refreshFrameTraceEnabled();
      return;
    }

    if (data.type === 'dumpDiagnostics') {
      post({
        type: 'diagnosticState',
        isInferring,
        captureAgeMs: lastChunkTime > 0 ? performance.now() - lastChunkTime : null,
        sourceEndSample: lastSourceEndSample,
        processedSourceEndSample: lastProcessedSourceEndSample,
        diagnostics: diagnostics?.snapshot(chunkQueue.depthMs()),
        frameTrace: frameTraceEnabled ? ensurePitchFrameTraceBuffer().snapshot() : undefined,
      });
      return;
    }

    if (data.type === 'init') {
      await waitUntilIdle();
      pitchEngine = data.pitchEngine === 'pitchy' ? 'pitchy' : 'pesto';
      if (pitchEngine === 'pitchy') {
        pitchy = new PitchyEstimator();
      } else {
        pitchy = null;
        const createdSession = !session;
        if (!session) await initSession();
        if (createdSession || data.warmup) {
          await warmupSilentInference();
        }
      }
      generationId = data.generationId;
      sensitivityLevel = data.sensitivity;
      sensitivityScale = data.sensitivityScale ?? 'ui5';
      pitchStableFramesOverride = data.config?.pitchStableFrames ?? 2;
      fastResponseEnabled = data.config?.fastResponse ?? pitchStableFramesOverride <= 2;
      instrumentFamily = normalizePolyOnsetInstrumentFamily(data.instrumentFamily);
      expectedPitchMask = data.expectedPitchMask ?? 0;
      expectedPitchMidis = data.expectedPitchMidis ?? [];
      repeatPitchClassMask = data.repeatPitchClassMask ?? 0;
      applyShiftMode(data.shiftSemitones ?? 0);
      tracker = new PitchOnsetTracker(trackerConfig);
      tracker.setExpectedPitchCandidates(expectedPitchMask, expectedPitchMidis, repeatPitchClassMask);
      resetChunkQueue();
      lastSourceEndSample = 0;
      lastSabSourceEndSample = 0;
      lastProcessedSourceEndSample = null;
      resetBeforeNextInference = false;
      isInferring = false;
      resetLatencyStats();
      resetInferenceState();
      attackEnvelope.reset();
      resetPitchFrameTraceBuffer();
      sabRing?.reset(generationId);
      if (data.diagnostics) {
        diagnostics = new PitchInputDiagnostics({
          ...data.diagnostics,
          modelId: pitchEngine === 'pitchy' ? PITCHY_MODEL_ID : PESTO_MODEL_ID,
          wasmThreads: pitchEngine === 'pesto' ? ort.env.wasm.numThreads : undefined,
          shiftSemitones,
          generationId,
          inferenceIntervalMs: frameDurationSec * 1000,
        });
      } else {
        diagnostics = null;
      }
      refreshFrameTraceEnabled();
      diagnostics?.setWarmupFrames(warmupFramesRemaining);
      audioPort?.postMessage({ type: 'resetCapture', generationId });
      post({ type: 'ready' });
      return;
    }

    if (data.type === 'setShiftSemitones') {
      generationId = data.generationId;
      flushActiveNote(performance.now() / 1000);
      tracker?.reset();
      resetChunkQueue();
      lastSourceEndSample = 0;
      lastSabSourceEndSample = 0;
      lastProcessedSourceEndSample = null;
      resetBeforeNextInference = false;
      applyShiftMode(data.shiftSemitones);
      resetInferenceState();
      attackEnvelope.reset();
      sabRing?.reset(generationId);
      diagnostics?.updateConfig({ shiftSemitones, generationId, inferenceIntervalMs: frameDurationSec * 1000 });
      audioPort?.postMessage({ type: 'resetCapture', generationId });
      return;
    }

    if (data.type === 'setInstrumentFamily') {
      instrumentFamily = normalizePolyOnsetInstrumentFamily(data.instrumentFamily);
      applyTrackerConfig();
      return;
    }

    if (data.type === 'setSensitivity') {
      sensitivityLevel = data.sensitivity;
      sensitivityScale = data.sensitivityScale ?? 'ui5';
      applyTrackerConfig();
      return;
    }

    if (data.type === 'setOnsetConfig') {
      if (typeof data.config.pitchStableFrames === 'number') {
        pitchStableFramesOverride = data.config.pitchStableFrames;
      }
      if (typeof data.config.fastResponse === 'boolean') {
        fastResponseEnabled = data.config.fastResponse;
      } else if (typeof data.config.pitchStableFrames === 'number') {
        fastResponseEnabled = pitchStableFramesOverride <= 2;
      }
      applyTrackerConfig();
      return;
    }

    if (data.type === 'setExpectedPitchMask') {
      expectedPitchMask = data.mask & 0xfff;
      expectedPitchMidis = [];
      repeatPitchClassMask = 0;
      tracker?.setExpectedPitchCandidates(expectedPitchMask, expectedPitchMidis, repeatPitchClassMask);
      return;
    }

    if (data.type === 'setExpectedPitchCandidates') {
      expectedPitchMask = data.mask & 0xfff;
      expectedPitchMidis = data.midis.map((midi) => Math.round(midi));
      repeatPitchClassMask = data.repeatPitchClassMask ?? 0;
      tracker?.setExpectedPitchCandidates(
        expectedPitchMask,
        expectedPitchMidis,
        repeatPitchClassMask,
      );
      return;
    }

    if (data.type === 'dumpFrameTrace') {
      post({ type: 'frameTrace', entries: ensurePitchFrameTraceBuffer().snapshot() });
      return;
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    post({ type: 'error', message });
  }
};

export {};
