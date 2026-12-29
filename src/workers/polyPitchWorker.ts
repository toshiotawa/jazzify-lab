/**
 * polyPitchWorker.ts — PitchPlease piano inference + poly onset tracking (off the audio thread).
 */

import {
  DEFAULT_POLY_ONSET_CONFIG,
  PITCH_PLEASE_PIANO_THRESHOLDS,
  createPolyOnsetTracker,
  fillLevelsFromPitchPleaseProbs,
  resetPolyOnsetTracker,
  scalePolyOnsetForSensitivity,
  snapshotPolyLevelsForDiagnostics,
  stepPolyOnsetTracker,
  type PolyOnsetThresholds,
  type PolyOnsetTrackerConfig,
} from '@/utils/pitchInput/polyPitchActiveSet';
import {
  applyPolyOnsetInstrumentFamily,
  normalizePolyOnsetInstrumentFamily,
  type PolyOnsetInstrumentFamily,
} from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import {
  initPolyPitchWorkerEngine,
  type PolyPitchFrame,
  type PolyPitchWorkerEngine,
} from '@/utils/pitchInput/polyPitchPleaseWorkerEngine';
import { PitchChunkQueue } from '@/utils/pitchInput/pitchChunkQueue';
import {
  POLY_PITCH_QUEUE_LIMIT_MS,
  PESTO_TARGET_SAMPLE_RATE,
  type CapturedChunk,
} from '@/utils/pitchInput/pitchInputTypes';

interface WorkerAudioMessage {
  type: 'audioChunk';
  generationId: number;
  sequence: number;
  sourceStartSample: number;
  sourceEndSample: number;
  sourceEndTimeSec: number;
  samples: Float32Array;
  recoveryCache?: Float32Array;
  captureQueueAgeMs?: number;
  rawRmsDbfs: number;
  rawPeak: number;
  clipCount: number;
}

interface WorkerInitMessage {
  type: 'init';
  generationId: number;
  diagnosticsEnabled?: boolean;
  expectedPitchClassMask?: number;
  voiceSensitivity?: number;
  instrumentFamily?: string;
}

interface WorkerSetSensitivityMessage {
  type: 'setSensitivity';
  level: number;
}

interface WorkerSetInstrumentFamilyMessage {
  type: 'setInstrumentFamily';
  family: string;
}

interface WorkerSetMaskMessage {
  type: 'setExpectedPitchClassMask';
  mask: number;
}

interface WorkerSetDiagnosticsMessage {
  type: 'setDiagnostics';
  enabled: boolean;
}

interface WorkerConnectPortMessage {
  type: 'connectPort';
}

type WorkerInbound =
  | WorkerInitMessage
  | WorkerSetMaskMessage
  | WorkerSetDiagnosticsMessage
  | WorkerSetSensitivityMessage
  | WorkerSetInstrumentFamilyMessage
  | WorkerConnectPortMessage;

interface NoteEventMessage {
  type: 'noteOn' | 'noteOff';
  note: number;
  audioContextTime?: number;
  level?: number;
  captureQueueAgeMs?: number;
  workerQueueAgeMs?: number;
  processMs?: number;
}

interface WorkerReadyMessage {
  type: 'ready';
  kernel: string | null;
  sampleRate: number;
}

interface WorkerErrorMessage {
  type: 'error';
  message: string;
}

interface PolyDiagFrameMessage {
  type: 'polyDiagFrame';
  levels: number[][];
  inputDb: number | null;
}

type WorkerOutbound =
  | NoteEventMessage
  | WorkerReadyMessage
  | WorkerErrorMessage
  | PolyDiagFrameMessage;

const SILENCE_GATE_DBFS = -82;
const SILENCE_HOLD_SAMPLES = Math.round(PESTO_TARGET_SAMPLE_RATE * 0.4);

let audioPort: MessagePort | null = null;
let engine: PolyPitchWorkerEngine | null = null;
let generationId = 0;
let expectedPitchClassMask = 0;
let diagnosticsEnabled = false;
let lastSourceEndSample = 0;
let pushedSamplesToDetector = 0;
let consecutiveSilentSamples = 0;
let activeNoteCount = 0;
let lastCaptureQueueAgeMs = 0;
let lastWorkerQueueAgeMs = 0;
let lastProcessMs = 0;

const tracker = createPolyOnsetTracker();
const levels = new Float32Array(128);
const chunkQueue = new PitchChunkQueue(POLY_PITCH_QUEUE_LIMIT_MS);

let polyThresholds: PolyOnsetThresholds = PITCH_PLEASE_PIANO_THRESHOLDS;
let polyOnsetConfig: PolyOnsetTrackerConfig = DEFAULT_POLY_ONSET_CONFIG;
let currentVoiceSensitivity = 3;
let currentInstrumentFamily: PolyOnsetInstrumentFamily = 'piano';

const normalizeVoiceSensitivity = (level: number): number => {
  if (!Number.isFinite(level)) return 3;
  return Math.max(1, Math.min(5, Math.round(level)));
};

const applyVoiceSensitivity = (level: number): void => {
  currentVoiceSensitivity = normalizeVoiceSensitivity(level);
  const scaled = scalePolyOnsetForSensitivity(currentVoiceSensitivity);
  polyThresholds = scaled.thresholds;
  polyOnsetConfig = applyPolyOnsetInstrumentFamily(scaled.config, currentInstrumentFamily);
  engine?.detector.setSensitivity?.(currentVoiceSensitivity);
};

const applyInstrumentFamily = (family: unknown): void => {
  currentInstrumentFamily = normalizePolyOnsetInstrumentFamily(family);
  applyVoiceSensitivity(currentVoiceSensitivity);
};

const post = (message: WorkerOutbound): void => {
  self.postMessage(message);
};

const recycle = (samples: Float32Array, type: 'recycle' | 'recycleHistory' = 'recycle'): void => {
  const port = audioPort;
  const buffer = samples.buffer;
  if (!port || !(buffer instanceof ArrayBuffer) || buffer.byteLength === 0) return;
  port.postMessage({ type, buffer }, [buffer]);
};

const recycleChunk = (chunk: Pick<CapturedChunk, 'samples' | 'recoveryCache'>): void => {
  if (chunk.recoveryCache) recycle(chunk.recoveryCache, 'recycleHistory');
  recycle(chunk.samples);
};

const resetChunkQueue = (nextSequence = 0): void => {
  while (chunkQueue.peekOldest()) {
    const dropped = chunkQueue.dequeue();
    if (dropped) recycleChunk(dropped);
  }
  chunkQueue.reset(generationId, nextSequence);
};

const dropOldestUntilEnqueueable = (chunk: CapturedChunk): boolean => {
  for (let attempt = 0; attempt < 64; attempt += 1) {
    const enqueued = chunkQueue.enqueue(chunk);
    if (enqueued.ok) return true;
    if (enqueued.reason !== 'queueOverflow') return false;
    const dropped = chunkQueue.dequeue();
    if (!dropped) return false;
    recycleChunk(dropped);
  }
  return false;
};

const recordDiagFrame = (rawRmsDbfs: number): void => {
  if (!diagnosticsEnabled) return;
  post({
    type: 'polyDiagFrame',
    levels: snapshotPolyLevelsForDiagnostics(levels),
    inputDb: Number.isFinite(rawRmsDbfs) ? rawRmsDbfs : null,
  });
};

const emitPolyNotes = (audioContextTime: number, frame: PolyPitchFrame): void => {
  stepPolyOnsetTracker(
    tracker,
    levels,
    polyThresholds,
    polyOnsetConfig,
    (midi) => {
      activeNoteCount += 1;
      post({
        type: 'noteOn',
        note: midi,
        audioContextTime,
        level: Math.round(levels[midi] * 100),
        captureQueueAgeMs: lastCaptureQueueAgeMs,
        workerQueueAgeMs: lastWorkerQueueAgeMs,
        processMs: lastProcessMs,
      });
    },
    (midi) => {
      activeNoteCount = Math.max(0, activeNoteCount - 1);
      post({
        type: 'noteOff',
        note: midi,
        level: Math.round(levels[midi] * 100),
      });
    },
    expectedPitchClassMask,
    frame,
  );
};

const shouldSkipSilentChunk = (chunk: CapturedChunk): boolean => {
  if (activeNoteCount > 0) {
    consecutiveSilentSamples = 0;
    return false;
  }
  if (Number.isFinite(chunk.rawRmsDbfs) && chunk.rawRmsDbfs < SILENCE_GATE_DBFS) {
    consecutiveSilentSamples += chunk.samples.length;
    return consecutiveSilentSamples > SILENCE_HOLD_SAMPLES;
  }
  consecutiveSilentSamples = 0;
  return false;
};

const processChunk = (chunk: CapturedChunk): void => {
  if (!engine) {
    recycleChunk(chunk);
    return;
  }
  const processStart = performance.now();
  lastCaptureQueueAgeMs = chunk.captureQueueAgeMs ?? 0;
  lastWorkerQueueAgeMs = chunk.receivedTimeMs === undefined
    ? 0
    : Math.max(0, processStart - chunk.receivedTimeMs);
  if (shouldSkipSilentChunk(chunk)) {
    lastProcessMs = 0;
    recycleChunk(chunk);
    return;
  }
  pushedSamplesToDetector += chunk.samples.length;
  // detector の内部時刻 frame.t は実際に push された累計サンプル数ベースのため、
  // ドロップや無音スキップ後のズレを防ぐよう pushedSamplesToDetector で基準時刻を補正する。
  const effectiveStreamStartSec = chunk.sourceEndTimeSec
    - pushedSamplesToDetector / PESTO_TARGET_SAMPLE_RATE;
  try {
    const frames = engine.detector.push(chunk.samples);
    lastProcessMs = Math.max(0, performance.now() - processStart);
    for (const frame of frames) {
      fillLevelsFromPitchPleaseProbs(levels, frame.probs);
      recordDiagFrame(chunk.rawRmsDbfs);
      const frameTimeSec = typeof frame.t === 'number' && Number.isFinite(frame.t)
        ? effectiveStreamStartSec + frame.t
        : chunk.sourceEndTimeSec;
      emitPolyNotes(frameTimeSec, frame);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    post({ type: 'error', message });
    recycleChunk(chunk);
    return;
  }
  recycleChunk(chunk);
};

const drainQueue = (): void => {
  for (;;) {
    const next = chunkQueue.dequeue();
    if (!next) break;
    processChunk(next);
  }
};

const handleDiscontinuity = (
  chunk: CapturedChunk,
  reason: string,
  sourceGapSamples: number,
): void => {
  void reason;
  void sourceGapSamples;
  resetChunkQueue(chunk.sequence);
  if (!dropOldestUntilEnqueueable(chunk)) {
    recycleChunk(chunk);
    return;
  }
  drainQueue();
};

const handleAudioChunk = (message: WorkerAudioMessage): void => {
  if (message.generationId !== generationId) {
    recycleChunk(message);
    return;
  }

  const sourceGapSamples = Math.max(0, message.sourceStartSample - lastSourceEndSample);
  lastSourceEndSample = message.sourceEndSample;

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
    rawRmsDbfs: message.rawRmsDbfs,
    rawPeak: message.rawPeak,
    clipCount: message.clipCount,
  };

  const enqueued = chunkQueue.enqueue(chunk);
  if (!enqueued.ok) {
    handleDiscontinuity(chunk, enqueued.reason, sourceGapSamples);
    return;
  }
  drainQueue();
};

self.onmessage = async (event: MessageEvent<WorkerInbound>) => {
  const data = event.data;
  try {
    if (data.type === 'connectPort') {
      const port = event.ports[0];
      if (!port) return;
      audioPort = port;
      audioPort.onmessage = (portEvent: MessageEvent<WorkerAudioMessage>) => {
        if (portEvent.data?.type === 'audioChunk') {
          handleAudioChunk(portEvent.data);
        }
      };
      return;
    }

    if (data.type === 'setDiagnostics') {
      diagnosticsEnabled = data.enabled;
      return;
    }

    if (data.type === 'setExpectedPitchClassMask') {
      expectedPitchClassMask = data.mask & 0xfff;
      return;
    }

    if (data.type === 'setSensitivity') {
      applyVoiceSensitivity(data.level);
      return;
    }

    if (data.type === 'setInstrumentFamily') {
      applyInstrumentFamily(data.family);
      return;
    }

    if (data.type === 'init') {
      generationId = data.generationId;
      expectedPitchClassMask = data.expectedPitchClassMask ?? 0;
      diagnosticsEnabled = data.diagnosticsEnabled ?? false;
      currentVoiceSensitivity = normalizeVoiceSensitivity(data.voiceSensitivity ?? 3);
      currentInstrumentFamily = normalizePolyOnsetInstrumentFamily(data.instrumentFamily);
      const scaled = scalePolyOnsetForSensitivity(currentVoiceSensitivity);
      polyThresholds = scaled.thresholds;
      polyOnsetConfig = applyPolyOnsetInstrumentFamily(scaled.config, currentInstrumentFamily);
      resetPolyOnsetTracker(tracker);
      levels.fill(0);
      lastSourceEndSample = 0;
      pushedSamplesToDetector = 0;
      consecutiveSilentSamples = 0;
      activeNoteCount = 0;
      resetChunkQueue();
      if (!engine) {
        engine = await initPolyPitchWorkerEngine(
          PESTO_TARGET_SAMPLE_RATE,
          currentVoiceSensitivity,
        );
      }
      engine.detector.setSensitivity?.(currentVoiceSensitivity);
      audioPort?.postMessage({ type: 'resetCapture', generationId });
      post({
        type: 'ready',
        kernel: engine.kernelId,
        sampleRate: engine.inputRate,
      });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    post({ type: 'error', message });
  }
};
