/**
 * PitchInputController - PESTO v2 ONNX による音声入力コントローラー
 */

import { log } from '@/utils/logger';
import { normalizeOnsetSensitivity, type PitchSensitivityScale } from '@/utils/pitchInput/pitchOnsetTracker';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { isPitchDiagnosticsEnabled } from '@/utils/pitchInput/pitchInputDevFlags';
import { pitchDiagnosticRecording } from '@/utils/pitchInput/pitchDiagnosticRecording';
import {
  downloadPitchFrameTrace,
  downloadPitchFrameTraceEntries,
  type PitchFrameTraceColumns,
  type PitchFrameTraceEntry,
} from '@/utils/pitchInput/pitchFrameTrace';
import {
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';
import type {
  MainDeliveryDelaySummary,
  PitchInputDiagnosticSnapshot,
  PestoShiftSemitones,
  PitchEngine,
} from '@/utils/pitchInput/pitchInputTypes';
import { monotonicNowMs } from '@/utils/pitchInput/pitchInputTypes';
import { FixedLatencyHistogram } from '@/utils/pitchInput/pitchInputDiagnostics';
import {
  createPestoSabBuffer,
  isPestoSabSupported,
} from '@/utils/pitchInput/pestoSabRingBuffer';
import type { PolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import {
  capturedVoiceInputChannelCount,
  voiceInputChannelUnavailableMessage,
} from '@/utils/pitchInput/polyPitchCaptureStream';
import {
  isVoiceDeviceNotFoundConstraintError,
  normalizeVoiceInputChannel,
  voiceMicrophoneConstraints,
} from '@/utils/pitchInput/voiceMicrophoneSupport';
import { updateVoiceInputRuntimeStatus } from '@/utils/pitchInput/voiceInputRuntimeStatus';
import { useGameStore } from '@/stores/gameStore';

const voiceUserMessage = (ja: string, en: string): string =>
  shouldUseEnglishCopy() ? en : ja;

export interface PitchInputCallbacks {
  onNoteOn: (note: number, velocity?: number, domTimeStampMs?: number) => void;
  onNoteOff: (note: number) => void;
  onConnectionChange?: (connected: boolean) => void;
  onError?: (error: string) => void;
}

interface AudioDeviceInfo {
  deviceId: string;
  label: string;
}

interface GetAudioDevicesOptions {
  requestPermission?: boolean;
}

export interface PitchInputLatencyStats {
  inputChannel: number | null;
  captureChannelCount: number | null;
  inputError: string | null;
  captureIntervalMs: number | null;
  inferenceMs: number | null;
  inputLevelDb: number | null;
  captureQueueAgeMs: number | null;
  workerQueueAgeMs: number | null;
  diagnostics: PitchInputDiagnosticSnapshot | null;
  mainDeliveryDelayMs?: MainDeliveryDelaySummary | null;
  maxBurstCount?: number;
}

const isVoiceInputSupported = (): boolean =>
  typeof navigator !== 'undefined' &&
  typeof window !== 'undefined' &&
  Boolean(navigator.mediaDevices?.getUserMedia);

export class PitchInputController {
  private static readonly activeControllers = new Set<PitchInputController>();

  static getActiveControllerCount(): number {
    return PitchInputController.activeControllers.size;
  }

  static isSafariDesktop(): boolean {
    if (typeof navigator === 'undefined') return false;
    const ua = navigator.userAgent;
    return /Macintosh|Mac OS X/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\//.test(ua);
  }

  static setDiagnosticRecording(enabled: boolean): void {
    if (enabled) pitchDiagnosticRecording.start();
    else pitchDiagnosticRecording.stop();
    for (const controller of PitchInputController.activeControllers) {
      controller.configureDiagnostics();
      controller.recordDiagnostic('recordingState');
    }
  }

  static async downloadDiagnostics(): Promise<void> {
    const requests: Promise<void>[] = [];
    for (const controller of PitchInputController.activeControllers) {
      controller.recordDiagnostic('exportState', {
        mainDeliveryDelayMs: controller.deliveryDelayHist.getCount() > 0
          ? controller.deliveryDelayHist.deliveryDelaySummary()
          : null,
        maxBurstCount: controller.maxBurstCount,
      }, true);
      requests.push(controller.requestDiagnosticState());
    }
    await Promise.all(requests);
    pitchDiagnosticRecording.download();
  }

  private requestDiagnosticState(): Promise<void> {
    const worker = this.worker;
    if (!worker || !pitchDiagnosticRecording.hasRecording) return Promise.resolve();
    return new Promise((resolve) => {
      const finish = (): void => {
        clearTimeout(timeout);
        worker.removeEventListener('message', onMessage);
        resolve();
      };
      const onMessage = (event: MessageEvent<{ type?: string }>): void => {
        if (event.data?.type !== 'diagnosticState') return;
        this.recordDiagnostic('workerState', { state: event.data }, true);
        finish();
      };
      // A stalled Worker must not prevent downloading the history already collected.
      const timeout = setTimeout(() => {
        this.recordDiagnostic('workerStateTimeout', undefined, true);
        finish();
      }, 1500);
      worker.addEventListener('message', onMessage);
      worker.postMessage({ type: 'dumpDiagnostics' });
    });
  }

  private async dumpDiagnosticsBeforeWorkerShutdown(): Promise<void> {
    if (!pitchDiagnosticRecording.hasRecording || !this.worker) {
      return;
    }
    await this.requestDiagnosticState();
  }

  private retainMediaStreamForReuse(): void {
    if (!this.mediaStream) {
      return;
    }
    const tracks = this.mediaStream.getAudioTracks();
    const isAlive = tracks.length > 0 && tracks[0].readyState === 'live';
    if (!isAlive) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
      return;
    }
    if (PitchInputController._cachedStream && PitchInputController._cachedStream !== this.mediaStream) {
      PitchInputController._cachedStream.getTracks().forEach((track) => track.stop());
    }
    PitchInputController._cachedStream = this.mediaStream;
    PitchInputController._cachedEchoCancellation = this.echoCancellation;
    PitchInputController._permissionGranted = true;
    this.mediaStream = null;
  }

  private static _permissionGranted = false;
  private static _cachedStream: MediaStream | null = null;
  private static _cachedEchoCancellation = false;
  private static sharedPestoWorker: Worker | null = null;
  private static sharedPestoReady: Promise<void> | null = null;
  private static sharedPestoPrepareToken = 0;
  private static _latestLatencyStats: PitchInputLatencyStats = {
    inputChannel: null,
    captureChannelCount: null,
    inputError: null,
    captureIntervalMs: null,
    inferenceMs: null,
    inputLevelDb: null,
    captureQueueAgeMs: null,
    workerQueueAgeMs: null,
    diagnostics: null,
    mainDeliveryDelayMs: null,
    maxBurstCount: 0,
  };

  static isPermissionGranted(): boolean {
    return PitchInputController._permissionGranted;
  }

  /** デバイス列挙・権限確認後に残った一時ストリームを解放する（権限済みフラグは維持） */
  static releaseCachedStream(): void {
    if (PitchInputController._cachedStream) {
      PitchInputController._cachedStream.getTracks().forEach((track) => track.stop());
      PitchInputController._cachedStream = null;
      PitchInputController._cachedEchoCancellation = false;
    }
  }

  static getLatencyStats(): PitchInputLatencyStats {
    return PitchInputController._latestLatencyStats;
  }

  /** 診断・多声ラボで共有ストリームを取得する（接続中のみ） */
  getActiveMediaStream(): MediaStream | null {
    return this.mediaStream;
  }

  static downloadFrameTrace(): void {
    downloadPitchFrameTrace();
  }

  async requestFrameTraceDump(): Promise<void> {
    const worker = this.worker;
    if (!worker || !isPitchDiagnosticsEnabled()) {
      downloadPitchFrameTrace();
      return;
    }
    await new Promise<void>((resolve) => {
      const onMessage = (event: MessageEvent<{ type?: string; entries?: PitchFrameTraceColumns | PitchFrameTraceEntry[] }>): void => {
        if (event.data?.type !== 'frameTrace') {
          return;
        }
        worker.removeEventListener('message', onMessage);
        downloadPitchFrameTraceEntries(event.data.entries ?? []);
        resolve();
      };
      worker.addEventListener('message', onMessage);
      worker.postMessage({ type: 'dumpFrameTrace' });
    });
  }

  private static resetLatencyStats(): void {
    PitchInputController._latestLatencyStats = {
      inputChannel: null,
      captureChannelCount: null,
      inputError: null,
      captureIntervalMs: null,
      inferenceMs: null,
      inputLevelDb: null,
      captureQueueAgeMs: null,
      workerQueueAgeMs: null,
      diagnostics: null,
      mainDeliveryDelayMs: null,
      maxBurstCount: 0,
    };
  }

  static clearCachedPermission(): void {
    if (PitchInputController._cachedStream) {
      PitchInputController._cachedStream.getTracks().forEach((t) => t.stop());
      PitchInputController._cachedStream = null;
    }
    PitchInputController._cachedEchoCancellation = false;
    PitchInputController._permissionGranted = false;
  }

  static prepareSharedPestoWorker(): Promise<void> {
    if (PitchInputController.sharedPestoReady) {
      return PitchInputController.sharedPestoReady;
    }
    const token = PitchInputController.sharedPestoPrepareToken + 1;
    PitchInputController.sharedPestoPrepareToken = token;
    const worker = new Worker(
      new URL('../workers/pestoPitchWorker.ts', import.meta.url),
      { type: 'module' },
    );
    PitchInputController.sharedPestoWorker = worker;
    PitchInputController.sharedPestoReady = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Worker init timeout'));
      }, 30000);
      const onMessage = (event: MessageEvent): void => {
        if (event.data?.type === 'ready') {
          clearTimeout(timeout);
          worker.removeEventListener('message', onMessage);
          resolve();
          return;
        }
        if (event.data?.type === 'error') {
          clearTimeout(timeout);
          worker.removeEventListener('message', onMessage);
          reject(new Error(
            typeof event.data.message === 'string' ? event.data.message : 'Worker init failed',
          ));
        }
      };
      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', () => {
        clearTimeout(timeout);
        reject(new Error('Worker init failed'));
      });
      worker.postMessage({
        type: 'init',
        pitchEngine: 'pesto',
        warmup: true,
        sensitivity: 3,
        sensitivityScale: 'ui5',
        generationId: 0,
        shiftSemitones: 0,
        config: {
          pitchStableFrames: 2,
          fastResponse: true,
        },
      });
    }).catch((error: unknown) => {
      if (PitchInputController.sharedPestoPrepareToken === token) {
        worker.terminate();
        PitchInputController.sharedPestoWorker = null;
        PitchInputController.sharedPestoReady = null;
      }
      throw error;
    });
    return PitchInputController.sharedPestoReady;
  }

  static disposeSharedPestoWorker(): void {
    PitchInputController.sharedPestoPrepareToken += 1;
    PitchInputController.sharedPestoWorker?.terminate();
    PitchInputController.sharedPestoWorker = null;
    PitchInputController.sharedPestoReady = null;
  }

  private onNoteOn: (note: number, velocity?: number, domTimeStampMs?: number) => void;
  private onNoteOff: (note: number) => void;
  private onConnectionChange?: (connected: boolean) => void;
  private onError?: (error: string) => void;
  private trackedAudioTrack: MediaStreamTrack | null = null;

  private audioContext: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private silentGainNode: GainNode | null = null;
  private worker: Worker | null = null;
  private workerChannel: MessageChannel | null = null;
  private sabBuffer: SharedArrayBuffer | null = null;
  private currentDeviceId: string | null = null;
  private isProcessing = false;
  private echoCancellation = false;
  private inputChannel = 1;
  private usingSharedWorker = false;
  private workerMessageHandler: ((event: MessageEvent) => void) | null = null;
  private pitchEngine: PitchEngine = 'pesto';
  private instrumentFamily: PolyOnsetInstrumentFamily = 'piano';
  private captureChannelCount: number | null = null;
  private sensitivityLevel = 3;
  private sensitivityScale: PitchSensitivityScale = 'ui5';
  private pitchStableFrames = 2;
  private expectedPitchMask = 0;
  private expectedPitchMidis: number[] = [];
  private repeatPitchClassMask = 0;
  private currentNote = -1;
  private cachedInputLatencySec = 0;
  private generationId = 0;
  private shiftSemitones: PestoShiftSemitones = 0;
  private diagnosticTrack: MediaStreamTrack | null = null;
  private lastMonitorAtMs: number | null = null;
  private lastNoteAtMs: number | null = null;
  private lastNoteOnReceivedAtMs: number | null = null;
  private noteOnBurstCount = 0;
  private maxBurstCount = 0;
  private readonly deliveryDelayHist = new FixedLatencyHistogram();
  private readonly diagnosticCleanups: (() => void)[] = [];

  private recordDiagnostic(event: string, details?: object, force = false): void {
    if (!pitchDiagnosticRecording.enabled && !force) return;
    const now = performance.now();
    pitchDiagnosticRecording.record(event, {
      generationId: this.generationId,
      audioContextState: this.audioContext?.state ?? null,
      audioContextTime: this.audioContext?.currentTime ?? null,
      trackState: this.diagnosticTrack?.readyState ?? null,
      trackMuted: this.diagnosticTrack?.muted ?? null,
      visibility: document.visibilityState,
      processing: this.isProcessing,
      monitorAgeMs: this.lastMonitorAtMs === null ? null : now - this.lastMonitorAtMs,
      noteAgeMs: this.lastNoteAtMs === null ? null : now - this.lastNoteAtMs,
      currentNote: this.currentNote,
      echoCancellation: this.echoCancellation,
      inputChannel: this.inputChannel,
      captureChannelCount: this.captureChannelCount,
      sensitivity: this.sensitivityLevel,
      sensitivityScale: this.sensitivityScale,
      stableFrames: this.pitchStableFrames,
      shiftSemitones: this.shiftSemitones,
      pitchEngine: this.pitchEngine,
      expectedPitchMask: this.expectedPitchMask,
      expectedPitchMidis: this.expectedPitchMidis,
      repeatPitchClassMask: this.repeatPitchClassMask,
      ...details,
    }, force);
  }

  private configureDiagnostics(): void {
    const settings = this.diagnosticTrack?.getSettings();
    this.worker?.postMessage({
      type: 'setDiagnostics',
      config: isPitchDiagnosticsEnabled() || pitchDiagnosticRecording.enabled
        ? {
            deviceLabel: this.diagnosticTrack?.label ?? null,
            sampleRate: settings?.sampleRate ?? this.audioContext?.sampleRate ?? null,
            requestedEchoCancellation: this.echoCancellation,
            actualEchoCancellation: settings?.echoCancellation ?? null,
            shiftSemitones: this.shiftSemitones,
            generationId: this.generationId,
          }
        : null,
    });
  }

  private watchDiagnosticEvents(target: EventTarget, events: readonly string[], prefix: string): void {
    for (const event of events) {
      const listener = (): void => this.recordDiagnostic(`${prefix}:${event}`);
      target.addEventListener(event, listener);
      this.diagnosticCleanups.push(() => target.removeEventListener(event, listener));
    }
  }
  /**
   * connect / disconnect は AudioContext と Worker（ONNX セッション 17MB）を作り直すため、
   * 並行実行すると孤児リソースが残る。直列化して必ず順番に処理する。
   */
  private opChain: Promise<void> = Promise.resolve();

  private destroyed = false;

  constructor(callbacks: PitchInputCallbacks) {
    this.onNoteOn = callbacks.onNoteOn;
    this.onNoteOff = callbacks.onNoteOff;
    this.onConnectionChange = callbacks.onConnectionChange;
    this.onError = callbacks.onError;
  }

  static isSupported(): boolean {
    return isVoiceInputSupported();
  }

  static isIOS(): boolean {
    if (typeof navigator === 'undefined' || typeof window === 'undefined') {
      return false;
    }
    const ua = navigator.userAgent;
    return /iPad|iPhone|iPod/.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  static async getAudioDevices(options?: GetAudioDevicesOptions): Promise<AudioDeviceInfo[]> {
    if (!navigator.mediaDevices?.enumerateDevices) {
      return [];
    }

    try {
      if (options?.requestPermission && !PitchInputController._permissionGranted) {
        const ok = await PitchInputController.requestMicrophonePermission();
        if (!ok) return [];
      }

      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((device) => device.kind === 'audioinput')
        .map((device) => ({
          deviceId: device.deviceId,
          label: device.label || `Microphone ${device.deviceId.slice(0, 4)}`,
        }));
    } catch (error) {
      log.warn('オーディオデバイスリストの取得に失敗:', error);
      return [];
    }
  }

  static async requestMicrophonePermission(deviceId?: string): Promise<boolean> {
    if (!isVoiceInputSupported() || !navigator.mediaDevices?.getUserMedia) {
      return false;
    }

    if (PitchInputController._permissionGranted) {
      return true;
    }

    if (navigator.permissions?.query) {
      try {
        const status = await navigator.permissions.query({
          name: 'microphone' as PermissionName,
        });
        if (status.state === 'granted') {
          PitchInputController._permissionGranted = true;
          return true;
        }
      } catch {
        // Safari 等は未対応
      }
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: voiceMicrophoneConstraints(deviceId),
        video: false,
      });
      if (PitchInputController._cachedStream) {
        PitchInputController._cachedStream.getTracks().forEach((t) => t.stop());
      }
      PitchInputController._cachedStream = stream;
      PitchInputController._cachedEchoCancellation = false;
      PitchInputController._permissionGranted = true;
      return true;
    } catch (error) {
      log.warn('マイク権限の取得に失敗:', error);
      return false;
    }
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const result = this.opChain.then(task, task);
    this.opChain = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async connect(
    deviceId?: string,
    inputChannel = 1,
    pitchEngine: PitchEngine = 'pesto',
    echoCancellation = false,
  ): Promise<boolean> {
    return this.enqueue(() => this.connectInternal(deviceId, inputChannel, pitchEngine, echoCancellation));
  }

  private async connectInternal(
    deviceId: string | undefined,
    inputChannel: number,
    pitchEngine: PitchEngine,
    echoCancellation: boolean,
  ): Promise<boolean> {
    if (this.destroyed) {
      return false;
    }
    if (!PitchInputController.isSupported()) {
      this.onError?.(
        voiceUserMessage(
          '音声入力はこのブラウザでサポートされていません',
          'Voice input is not supported in this browser.',
        ),
      );
      return false;
    }

    let channelUnavailable = false;
    try {
      await this.disconnectInternal(false, true);
      this.pitchEngine = pitchEngine;
      const normalizedChannel = normalizeVoiceInputChannel(inputChannel);
      this.inputChannel = normalizedChannel;
      this.echoCancellation = echoCancellation && normalizedChannel <= 1;
      this.captureChannelCount = null;
      PitchInputController.activeControllers.add(this);
      this.recordDiagnostic('connectStarted');

      const cached = PitchInputController._cachedStream;
      if (cached) {
        const tracks = cached.getAudioTracks();
        const cachedDeviceId = tracks[0]?.getSettings().deviceId;
        const isAlive = tracks.length > 0 && tracks[0].readyState === 'live';
        const deviceMatch = !deviceId || cachedDeviceId === deviceId;
        const echoMatch = PitchInputController._cachedEchoCancellation === this.echoCancellation;
        if (isAlive && deviceMatch && echoMatch) {
          this.mediaStream = cached;
          PitchInputController._cachedStream = null;
          await tracks[0].applyConstraints(
            voiceMicrophoneConstraints(deviceId, this.inputChannel, this.echoCancellation),
          );
        } else {
          cached.getTracks().forEach((t) => t.stop());
          PitchInputController._cachedStream = null;
          PitchInputController._cachedEchoCancellation = false;
        }
      }

      if (!this.mediaStream) {
        try {
          this.mediaStream = await navigator.mediaDevices.getUserMedia({
            audio: voiceMicrophoneConstraints(deviceId, this.inputChannel, this.echoCancellation),
            video: false,
          });
        } catch (error) {
          if (deviceId && isVoiceDeviceNotFoundConstraintError(error)) {
            this.echoCancellation = false;
            useGameStore.getState().setVoiceEchoCancellation(false);
            this.mediaStream = await navigator.mediaDevices.getUserMedia({
              audio: voiceMicrophoneConstraints(undefined, this.inputChannel, false),
              video: false,
            });
          } else {
            throw error;
          }
        }
        PitchInputController._permissionGranted = true;
      }

      this.captureChannelCount = capturedVoiceInputChannelCount(this.mediaStream);
      if (this.inputChannel > 1 && this.captureChannelCount !== null && this.captureChannelCount < this.inputChannel) {
        channelUnavailable = true;
        throw new Error(voiceInputChannelUnavailableMessage(this.inputChannel, this.captureChannelCount));
      }

      const AudioContextClass =
        window.AudioContext ||
        (window as typeof window & { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextClass) {
        throw new Error('AudioContext is not supported');
      }

      try {
        this.audioContext = new AudioContextClass({
          sampleRate: 48000,
          latencyHint: 'interactive',
        });
        this.audioContext.createMediaStreamSource(this.mediaStream).disconnect();
      } catch {
        if (this.audioContext) {
          await this.audioContext.close().catch(() => undefined);
        }
        this.audioContext = new AudioContextClass({
          latencyHint: 'interactive',
        });
      }
      this.diagnosticTrack = this.mediaStream.getAudioTracks()[0] ?? null;
      this.trackedAudioTrack = this.diagnosticTrack;
      this.trackedAudioTrack?.addEventListener('ended', this.onTrackEnded);
      this.watchDiagnosticEvents(this.audioContext, ['statechange'], 'audioContext');
      if (this.diagnosticTrack) {
        this.watchDiagnosticEvents(this.diagnosticTrack, ['mute', 'unmute', 'ended'], 'track');
      }
      this.watchDiagnosticEvents(document, ['visibilitychange'], 'document');
      this.watchDiagnosticEvents(window, ['pagehide', 'pageshow', 'offline', 'online'], 'window');

      if (this.audioContext.state === 'suspended' || (this.audioContext.state as string) === 'interrupted') {
        await this.audioContext.resume();
      }
      document.addEventListener('visibilitychange', this.resumeAudioContext);
      window.addEventListener('pointerdown', this.resumeAudioContext);
      this.diagnosticCleanups.push(() => {
        document.removeEventListener('visibilitychange', this.resumeAudioContext);
        window.removeEventListener('pointerdown', this.resumeAudioContext);
      });

      this.cachedInputLatencySec = this.resolveCachedInputLatencySec();

      await this.setupWorker();
      this.configureDiagnostics();
      await this.setupWorklet();

      const tracks = this.mediaStream.getAudioTracks();
      if (tracks.length > 0) {
        this.currentDeviceId = tracks[0].getSettings().deviceId ?? deviceId ?? null;
      }

      this.isProcessing = true;
      if (pitchDiagnosticRecording.enabled) {
        const settings = this.diagnosticTrack?.getSettings();
        this.recordDiagnostic('connected', { trackSettings: {
          sampleRate: settings?.sampleRate,
          channelCount: settings?.channelCount,
          echoCancellation: settings?.echoCancellation,
          noiseSuppression: settings?.noiseSuppression,
          autoGainControl: settings?.autoGainControl,
        } });
      }
      updateVoiceInputRuntimeStatus({
        connected: true,
        activeInputChannel: this.inputChannel,
        detectedChannelCount: this.captureChannelCount,
        maxChannelCount: this.captureChannelCount,
        sampleRate: this.audioContext.sampleRate,
        actualEchoCancellation: this.diagnosticTrack?.getSettings().echoCancellation ?? null,
        lastError: null,
      });
      this.onConnectionChange?.(true);
      log.info('音声入力接続完了:', this.pitchEngine);
      return true;
    } catch (error) {
      this.recordDiagnostic('connectError', { message: error instanceof Error ? error.message : String(error) });
      await this.disconnectInternal(false, false);
      log.error('音声入力接続エラー:', this.pitchEngine, error);
      const inputError = channelUnavailable || (error instanceof Error && error.name === 'OverconstrainedError'
        && 'constraint' in error && error.constraint === 'channelCount')
        ? voiceInputChannelUnavailableMessage(this.inputChannel, this.captureChannelCount)
        : voiceUserMessage(
          'マイクへのアクセスに失敗しました。権限を確認してください。',
          'Could not access the microphone. Please check permissions.',
        );
      PitchInputController._latestLatencyStats = {
        ...PitchInputController._latestLatencyStats,
        inputError,
      };
      updateVoiceInputRuntimeStatus({
        connected: false,
        activeInputChannel: this.inputChannel,
        lastError: inputError,
      });
      this.onError?.(inputError);
      return false;
    }
  }

  private readonly resumeAudioContext = (): void => {
    const ctx = this.audioContext;
    if (!ctx || document.visibilityState === 'hidden') {
      return;
    }
    const state = ctx.state as string;
    if (state === 'suspended' || state === 'interrupted') {
      void ctx.resume().catch(() => undefined);
    }
  };

  private readonly onTrackEnded = (): void => {
    const message = voiceUserMessage(
      'マイク入力が切断されました。デバイス接続を確認してください。',
      'The microphone was disconnected. Check the device connection.',
    );
    useGameStore.getState().setVoiceEchoCancellation(false);
    updateVoiceInputRuntimeStatus({ connected: false, lastError: message });
    this.onError?.(message);
    void this.disconnect();
  };

  private resolveCachedInputLatencySec(): number {
    const track = this.mediaStream?.getAudioTracks()[0];
    if (track) {
      const settings = track.getSettings() as MediaTrackSettings & { latency?: number };
      if (
        typeof settings.latency === 'number'
        && Number.isFinite(settings.latency)
        && settings.latency > 0
      ) {
        return settings.latency;
      }
    }
    const ctx = this.audioContext;
    if (ctx && typeof ctx.baseLatency === 'number' && Number.isFinite(ctx.baseLatency)) {
      return ctx.baseLatency;
    }
    return 0;
  }

  private resolveDomTimeStampMs(audioContextTime: number | undefined): number | undefined {
    if (typeof audioContextTime !== 'number' || !Number.isFinite(audioContextTime)) {
      return undefined;
    }
    const ctx = this.audioContext;
    if (!ctx) return undefined;
    const adjustedCtxTime = audioContextTime - this.cachedInputLatencySec;
    const deltaSec = adjustedCtxTime - ctx.currentTime;
    return performance.now() + deltaSec * 1000;
  }

  private detachWorkerListeners(): void {
    if (this.worker && this.workerMessageHandler) {
      this.worker.removeEventListener('message', this.workerMessageHandler);
    }
    this.workerMessageHandler = null;
  }

  private handleWorkerMessage(event: MessageEvent): void {
    const data = event.data;
    if (data?.type === 'noteOn') {
      if (this.currentNote !== -1 && this.currentNote !== data.note) {
        this.onNoteOff(this.currentNote);
      }
      this.currentNote = data.note;
      const receivedAtMs = performance.now();
      const receivedEpochMs = monotonicNowMs();
      this.lastNoteAtMs = receivedAtMs;
      const postedEpochMs = typeof data.postedEpochMs === 'number' && Number.isFinite(data.postedEpochMs)
        ? data.postedEpochMs
        : null;
      const postedAtMs = typeof data.postedAtMs === 'number' && Number.isFinite(data.postedAtMs)
        ? data.postedAtMs
        : null;
      const deliveryDelayMs = postedEpochMs !== null
        ? Math.max(0, receivedEpochMs - postedEpochMs)
        : postedAtMs !== null
          ? Math.max(0, receivedAtMs - postedAtMs)
          : null;
      if (deliveryDelayMs !== null) {
        this.deliveryDelayHist.record(deliveryDelayMs);
      }
      const burstWindowMs = 20;
      if (
        this.lastNoteOnReceivedAtMs !== null
        && receivedAtMs - this.lastNoteOnReceivedAtMs <= burstWindowMs
      ) {
        this.noteOnBurstCount += 1;
      } else {
        this.noteOnBurstCount = 1;
      }
      if (this.noteOnBurstCount > this.maxBurstCount) {
        this.maxBurstCount = this.noteOnBurstCount;
      }
      this.lastNoteOnReceivedAtMs = receivedAtMs;
      if (pitchDiagnosticRecording.enabled) {
        this.recordDiagnostic('noteOn', {
          note: data.note,
          audioContextTimeOfNote: data.audioContextTime,
          workerPostedAtMs: postedAtMs,
          workerPostedEpochMs: postedEpochMs,
          deliveryDelayMs,
          burstCount: this.noteOnBurstCount,
        });
      }
      const domTimeStampMs = this.resolveDomTimeStampMs(data.audioContextTime);
      this.onNoteOn(data.note, 64, domTimeStampMs);
    } else if (data?.type === 'noteOff') {
      if (pitchDiagnosticRecording.enabled) this.recordDiagnostic('noteOff', { note: data.note });
      if (this.currentNote === data.note) {
        this.onNoteOff(data.note);
        this.currentNote = -1;
      }
    } else if (data?.type === 'monitor') {
      if (pitchDiagnosticRecording.enabled) this.recordDiagnostic('monitor', { monitor: data });
      this.lastMonitorAtMs = performance.now();
      PitchInputController._latestLatencyStats = {
        inputChannel: this.inputChannel,
        captureChannelCount: this.captureChannelCount,
        inputError: null,
        captureIntervalMs: typeof data.captureIntervalMs === 'number'
          ? data.captureIntervalMs
          : null,
        inferenceMs: typeof data.inferenceMs === 'number'
          ? data.inferenceMs
          : null,
        inputLevelDb: typeof data.inputLevelDb === 'number' && Number.isFinite(data.inputLevelDb)
          ? data.inputLevelDb
          : null,
        captureQueueAgeMs: typeof data.captureQueueAgeMs === 'number' && Number.isFinite(data.captureQueueAgeMs)
          ? data.captureQueueAgeMs
          : null,
        workerQueueAgeMs: typeof data.workerQueueAgeMs === 'number' && Number.isFinite(data.workerQueueAgeMs)
          ? data.workerQueueAgeMs
          : null,
        diagnostics: (isPitchDiagnosticsEnabled() || pitchDiagnosticRecording.enabled) && data.diagnostics
          ? data.diagnostics as PitchInputDiagnosticSnapshot
          : null,
        mainDeliveryDelayMs: this.deliveryDelayHist.getCount() > 0
          ? this.deliveryDelayHist.deliveryDelaySummary()
          : null,
        maxBurstCount: this.maxBurstCount,
      };
    } else if (data?.type === 'error') {
      this.recordDiagnostic('inferenceError', { message: data.message });
      this.onError?.(data.message);
    }
  }

  private async setupWorker(): Promise<void> {
    const sharedWorker = PitchInputController.sharedPestoWorker;
    if (sharedWorker && this.pitchEngine === 'pesto') {
      await PitchInputController.sharedPestoReady;
      this.worker = sharedWorker;
      this.usingSharedWorker = true;
    } else {
      this.worker = new Worker(
        new URL('../workers/pestoPitchWorker.ts', import.meta.url),
        { type: 'module' },
      );
      this.usingSharedWorker = false;
      this.worker.addEventListener('error', (event: ErrorEvent) => {
        this.recordDiagnostic('workerError', { message: event.message });
      });
      this.worker.addEventListener('messageerror', () => this.recordDiagnostic('workerMessageError'));
    }

    this.workerChannel = new MessageChannel();
    this.sabBuffer = this.pitchEngine === 'pesto' && isPestoSabSupported()
      ? createPestoSabBuffer()
      : null;
    this.worker.postMessage(
      this.sabBuffer
        ? { type: 'connectPort', sharedBuffer: this.sabBuffer }
        : { type: 'connectPort' },
      [this.workerChannel.port1],
    );

    this.detachWorkerListeners();
    this.workerMessageHandler = (event: MessageEvent): void => {
      this.handleWorkerMessage(event);
    };
    this.worker.addEventListener('message', this.workerMessageHandler);

    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Worker init timeout')), 30000);
      const onReady = (event: MessageEvent): void => {
        if (event.data?.type === 'ready') {
          clearTimeout(timeout);
          this.worker?.removeEventListener('message', onReady);
          resolve();
        } else if (event.data?.type === 'error') {
          clearTimeout(timeout);
          this.worker?.removeEventListener('message', onReady);
          reject(new Error(event.data.message));
        }
      };
      this.worker?.addEventListener('message', onReady);
      this.generationId += 1;
      const track = this.mediaStream?.getAudioTracks()[0];
      const settings = track?.getSettings();
      this.worker?.postMessage({
        type: 'init',
        pitchEngine: this.pitchEngine,
        sensitivity: this.sensitivityLevel,
        sensitivityScale: this.sensitivityScale,
        generationId: this.generationId,
        shiftSemitones: this.shiftSemitones,
        config: {
          pitchStableFrames: this.pitchStableFrames,
          fastResponse: this.pitchStableFrames <= 2,
        },
        instrumentFamily: this.instrumentFamily,
        expectedPitchMask: this.expectedPitchMask,
        expectedPitchMidis: this.expectedPitchMidis,
        repeatPitchClassMask: this.repeatPitchClassMask,
        diagnostics: isPitchDiagnosticsEnabled() || pitchDiagnosticRecording.enabled
          ? {
              deviceLabel: track?.label ?? null,
              sampleRate: typeof settings?.sampleRate === 'number' ? settings.sampleRate : null,
              requestedEchoCancellation: this.echoCancellation,
              actualEchoCancellation: typeof settings?.echoCancellation === 'boolean'
                ? settings.echoCancellation
                : null,
            }
          : undefined,
      });
    });
  }

  private async setupWorklet(): Promise<void> {
    if (!this.audioContext || !this.mediaStream || !this.workerChannel) {
      throw new Error('AudioContext, mediaStream, or worker channel not initialized');
    }

    await this.audioContext.audioWorklet.addModule('/js/audio/pesto-capture-worklet.js?v=input-channel-3');
    this.workletNode = new AudioWorkletNode(
      this.audioContext,
      'pesto-capture-processor',
      {
        channelCountMode: 'max',
        channelInterpretation: 'discrete',
        processorOptions: { inputChannel: this.inputChannel - 1 },
      },
    );
    this.workletNode.addEventListener('processorerror', () => this.recordDiagnostic('workletProcessorError'));

    this.workletNode.port.postMessage(
      this.sabBuffer
        ? { type: 'connectWorker', port: this.workerChannel.port2, sharedBuffer: this.sabBuffer }
        : { type: 'connectWorker', port: this.workerChannel.port2 },
      [this.workerChannel.port2],
    );
    this.workletNode.port.postMessage({
      type: 'resetCapture',
      generationId: this.generationId,
    });

    if (!this.silentGainNode) {
      this.silentGainNode = this.audioContext.createGain();
      this.silentGainNode.gain.value = 0;
      this.silentGainNode.connect(this.audioContext.destination);
    }

    const source = this.audioContext.createMediaStreamSource(this.mediaStream);
    source.connect(this.workletNode);
    this.workletNode.connect(this.silentGainNode);
  }

  setSensitivity(level: number, scale: PitchSensitivityScale = 'ui5'): void {
    this.sensitivityScale = scale;
    this.sensitivityLevel = normalizeOnsetSensitivity(level, scale);
    this.recordDiagnostic('sensitivityChanged');
    this.worker?.postMessage({
      type: 'setSensitivity',
      sensitivity: this.sensitivityLevel,
      sensitivityScale: this.sensitivityScale,
    });
    this.postOnsetConfig();
  }

  setPitchStableFrames(frames: number): void {
    this.pitchStableFrames = Math.max(1, Math.min(8, Math.round(frames)));
    this.recordDiagnostic('stableFramesChanged');
    this.postOnsetConfig();
  }

  setInstrumentFamily(family: PolyOnsetInstrumentFamily): void {
    this.instrumentFamily = family;
    this.worker?.postMessage({
      type: 'setInstrumentFamily',
      instrumentFamily: family,
    });
  }

  /** Phrase Defense の期待 pitch class。0 で補助オフ。自由演奏では 0 のまま。 */
  setExpectedPitchMask(mask: number): void {
    this.setExpectedPitchCandidates({
      ...EMPTY_EXPECTED_PITCH_CANDIDATES,
      pitchClassMask: mask,
    });
  }

  setExpectedPitchCandidates(candidates: ExpectedPitchCandidates): void {
    this.expectedPitchMask = candidates.pitchClassMask & 0xfff;
    this.expectedPitchMidis = candidates.midis.map((midi) => Math.round(midi));
    this.repeatPitchClassMask = candidates.repeatPitchClassMask & 0xfff;
    this.worker?.postMessage({
      type: 'setExpectedPitchCandidates',
      mask: this.expectedPitchMask,
      midis: this.expectedPitchMidis,
      repeatPitchClassMask: this.repeatPitchClassMask,
    });
  }

  private postOnsetConfig(): void {
    this.worker?.postMessage({
      type: 'setOnsetConfig',
      config: {
        pitchStableFrames: this.pitchStableFrames,
        fastResponse: this.pitchStableFrames <= 2,
      },
    });
  }

  /** 低音読み取り。接続中の切替はキャッシュを捨てて新しい世代で再開する。 */
  setLowRegister(enabled: boolean): void {
    const next: PestoShiftSemitones = enabled ? 12 : 0;
    const changed = this.shiftSemitones !== next;
    this.shiftSemitones = next;
    if (changed) this.recordDiagnostic('lowRegisterChanged');
    if (!changed || !this.worker) return;
    this.generationId += 1;
    this.worker.postMessage({
      type: 'setShiftSemitones',
      shiftSemitones: next,
      generationId: this.generationId,
    });
    this.workletNode?.port.postMessage({
      type: 'resetCapture',
      generationId: this.generationId,
    });
  }

  getSensitivity(): number {
    return this.sensitivityLevel;
  }

  isConnected(): boolean {
    return this.isProcessing && this.mediaStream !== null;
  }

  getCurrentDeviceId(): string | null {
    return this.currentDeviceId;
  }

  async disconnect(options?: { retainStream?: boolean }): Promise<void> {
    await this.enqueue(() => this.disconnectInternal(true, options?.retainStream ?? false));
  }

  private async disconnectInternal(notify: boolean, retainStream = true): Promise<void> {
    if (this.audioContext || this.worker) {
      this.recordDiagnostic('disconnect', undefined, pitchDiagnosticRecording.hasRecording);
    }
    await this.dumpDiagnosticsBeforeWorkerShutdown();
    PitchInputController.activeControllers.delete(this);
    for (const cleanup of this.diagnosticCleanups) cleanup();
    this.diagnosticCleanups.length = 0;
    this.trackedAudioTrack?.removeEventListener('ended', this.onTrackEnded);
    this.trackedAudioTrack = null;
    this.diagnosticTrack = null;
    this.lastMonitorAtMs = null;
    this.lastNoteAtMs = null;
    this.isProcessing = false;
    this.cachedInputLatencySec = 0;
    PitchInputController.resetLatencyStats();

    if (this.workletNode) {
      this.workletNode.disconnect();
      this.workletNode.port.close();
      this.workletNode = null;
    }

    // port1/port2 は Worker と Worklet へ transfer 済みで detach されている。
    // 参照を捨てるだけでよく、close() を呼ぶ意味はない。
    this.workerChannel = null;
    this.sabBuffer = null;

    this.detachWorkerListeners();
    if (this.worker) {
      if (!this.usingSharedWorker) {
        this.worker.terminate();
      }
      this.worker = null;
    }
    this.usingSharedWorker = false;

    if (this.silentGainNode) {
      try {
        this.silentGainNode.disconnect();
      } catch {
        // ignore
      }
      this.silentGainNode = null;
    }

    if (retainStream) {
      this.retainMediaStreamForReuse();
    } else if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    if (this.audioContext) {
      try {
        await this.audioContext.close();
      } catch {
        // ignore
      }
      this.audioContext = null;
    }

    if (this.currentNote !== -1) {
      this.onNoteOff(this.currentNote);
      this.currentNote = -1;
    }
    this.lastNoteOnReceivedAtMs = null;
    this.noteOnBurstCount = 0;
    this.maxBurstCount = 0;
    this.deliveryDelayHist.reset();

    this.currentDeviceId = null;
    updateVoiceInputRuntimeStatus({ connected: false });
    if (notify) {
      this.onConnectionChange?.(false);
    }
  }

  destroy(): void {
    this.destroyed = true;
    void this.disconnect();
  }
}
