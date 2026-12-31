import type { PolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import type { VoiceRecognitionMode } from '@/utils/pitchInput/voiceRecognitionMode';
import { normalizeVoiceRecognitionMode } from '@/utils/pitchInput/voiceRecognitionMode';
import {
  EMPTY_EXPECTED_PITCH_CANDIDATES,
  type ExpectedPitchCandidates,
} from '@/utils/pitchInput/expectedPitchCandidates';

export interface GameVoiceInputCallbacks {
  onNoteOn: (note: number, domTimeStampMs?: number) => void;
  onNoteOff: (note: number) => void;
  onConnectionChange?: (connected: boolean) => void;
  onError?: (error: string) => void;
}

interface VoiceEngineHandle {
  connect: (
    callbacks: GameVoiceInputCallbacks,
    deviceId: string | undefined,
    inputChannel: number,
    voiceSensitivity: number,
    echoCancellation: boolean,
  ) => Promise<boolean>;
  disconnect: (options?: { retainStream?: boolean }) => Promise<void>;
  setSensitivity: (level: number) => void;
  setExpectedPitchCandidates: (candidates: ExpectedPitchCandidates) => void;
  setInstrumentFamily: (family: PolyOnsetInstrumentFamily) => void;
  setLowRegister: (enabled: boolean) => void;
}

const createPestoEngine = async (): Promise<VoiceEngineHandle> => {
  const { PitchInputController } = await import('@/utils/PitchInputController');
  let controller: InstanceType<typeof PitchInputController> | null = null;
  return {
    connect: async (callbacks, deviceId, inputChannel, voiceSensitivity, echoCancellation) => {
      const previous = controller;
      controller = null;
      await previous?.disconnect();
      controller = new PitchInputController({
        onNoteOn: (note, _velocity, domTimeStampMs) => callbacks.onNoteOn(note, domTimeStampMs),
        onNoteOff: callbacks.onNoteOff,
        onConnectionChange: callbacks.onConnectionChange,
        onError: callbacks.onError,
      });
      controller.setSensitivity(voiceSensitivity);
      return controller.connect(deviceId, inputChannel, 'pesto', echoCancellation);
    },
    disconnect: async (options) => {
      const current = controller;
      controller = null;
      await current?.disconnect(options);
    },
    setSensitivity: (level) => {
      controller?.setSensitivity(level);
    },
    setExpectedPitchCandidates: (candidates) => {
      controller?.setExpectedPitchCandidates(candidates);
    },
    setInstrumentFamily: (family) => {
      controller?.setInstrumentFamily(family);
    },
    setLowRegister: (enabled) => {
      controller?.setLowRegister(enabled);
    },
  };
};

const createPitchPleaseEngine = async (): Promise<VoiceEngineHandle> => {
  const { PolyPitchVoiceInput } = await import('@/utils/pitchInput/polyPitchVoiceInput');
  const input = new PolyPitchVoiceInput();
  return {
    connect: (callbacks, deviceId, inputChannel, voiceSensitivity, echoCancellation) => (
      input.connect(callbacks, deviceId, inputChannel, voiceSensitivity, echoCancellation)
    ),
    disconnect: (_options) => input.disconnect(),
    setSensitivity: (level) => {
      input.setSensitivity(level);
    },
    setExpectedPitchCandidates: (candidates) => {
      input.setExpectedPitchClassMask(candidates.pitchClassMask);
    },
    setInstrumentFamily: (family) => {
      input.setInstrumentFamily(family);
    },
    setLowRegister: () => undefined,
  };
};

/** 単音は PESTO、和音は PitchPlease。切替時は旧方式の停止と離音が終わってから次を始める。 */
export class GameVoiceInput {
  private engine: VoiceEngineHandle | null = null;
  private mode: VoiceRecognitionMode | null = null;
  private operation: Promise<void> = Promise.resolve();
  private sessionId = 0;
  private expectedPitchCandidates: ExpectedPitchCandidates = EMPTY_EXPECTED_PITCH_CANDIDATES;
  private instrumentFamily: PolyOnsetInstrumentFamily = 'piano';
  private lowRegister = false;
  private sensitivity = 3;

  async connect(
    callbacks: GameVoiceInputCallbacks,
    deviceId: string | undefined,
    inputChannel: number,
    voiceSensitivity: number,
    mode: VoiceRecognitionMode,
    echoCancellation = false,
  ): Promise<boolean> {
    const sessionId = this.sessionId + 1;
    this.sessionId = sessionId;
    const nextMode = normalizeVoiceRecognitionMode(mode);
    const safe = Number.isFinite(voiceSensitivity) ? voiceSensitivity : 3;
    this.sensitivity = Math.max(1, Math.min(5, Math.round(safe)));
    const requestedEchoCancellation = echoCancellation && inputChannel <= 1;
    return this.enqueue(async () => {
      if (sessionId !== this.sessionId) return false;
      if (this.engine && this.mode !== nextMode) {
        await this.engine.disconnect();
        this.engine = null;
        this.mode = null;
      }
      if (!this.engine) {
        this.engine = nextMode === 'single'
          ? await createPestoEngine()
          : await createPitchPleaseEngine();
        this.mode = nextMode;
      }
      if (sessionId !== this.sessionId) return false;
      this.engine.setLowRegister(this.lowRegister);
      this.engine.setExpectedPitchCandidates(this.expectedPitchCandidates);
      this.engine.setInstrumentFamily(this.instrumentFamily);
      this.engine.setSensitivity(this.sensitivity);
      const ok = await this.engine.connect(
        callbacks,
        deviceId,
        inputChannel,
        this.sensitivity,
        requestedEchoCancellation,
      );
      if (sessionId !== this.sessionId) {
        await this.engine.disconnect();
        return false;
      }
      this.engine.setLowRegister(this.lowRegister);
      this.engine.setExpectedPitchCandidates(this.expectedPitchCandidates);
      this.engine.setInstrumentFamily(this.instrumentFamily);
      this.engine.setSensitivity(this.sensitivity);
      return ok;
    });
  }

  async disconnect(options?: { retainStream?: boolean }): Promise<void> {
    this.sessionId += 1;
    return this.enqueue(async () => {
      const current = this.engine;
      this.engine = null;
      this.mode = null;
      await current?.disconnect(options);
    });
  }

  setSensitivity(level: number): void {
    const safe = Number.isFinite(level) ? level : 3;
    this.sensitivity = Math.max(1, Math.min(5, Math.round(safe)));
    this.engine?.setSensitivity(this.sensitivity);
  }

  setExpectedPitchCandidates(candidates: ExpectedPitchCandidates): void {
    this.expectedPitchCandidates = candidates;
    this.engine?.setExpectedPitchCandidates(candidates);
  }

  setInstrumentFamily(family: PolyOnsetInstrumentFamily): void {
    this.instrumentFamily = family;
    this.engine?.setInstrumentFamily(family);
  }

  setLowRegister(enabled: boolean): void {
    this.lowRegister = enabled;
    this.engine?.setLowRegister(enabled);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.operation.then(task, task);
    this.operation = run.then(() => undefined, () => undefined);
    return run;
  }
}
