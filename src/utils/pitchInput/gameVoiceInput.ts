import type { PolyOnsetInstrumentFamily } from '@/utils/pitchInput/polyOnsetInstrumentFamily';
import type { VoiceRecognitionMode } from '@/utils/pitchInput/voiceRecognitionMode';
import { normalizeVoiceRecognitionMode } from '@/utils/pitchInput/voiceRecognitionMode';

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
    echoCancellation: boolean,
    inputChannel: number,
    voiceSensitivity: number,
  ) => Promise<boolean>;
  disconnect: () => Promise<void>;
  setSensitivity: (level: number) => void;
  setExpectedPitchClassMask: (mask: number) => void;
  setInstrumentFamily: (family: PolyOnsetInstrumentFamily) => void;
  setLowRegister: (enabled: boolean) => void;
}

// Transient LP trial, never written to the user's recognition preferences.
export type HeadphoneTrial = 'pesto' | 'signalsmith';
type InputMode = VoiceRecognitionMode | 'signalsmith';

const createSingleEngine = async (engine: HeadphoneTrial): Promise<VoiceEngineHandle> => {
  const { PitchInputController } = await import('@/utils/PitchInputController');
  let controller: InstanceType<typeof PitchInputController> | null = null;
  return {
    connect: async (callbacks, deviceId, echoCancellation, inputChannel, voiceSensitivity) => {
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
      return controller.connect(deviceId, echoCancellation, inputChannel, engine);
    },
    disconnect: async () => {
      const current = controller;
      controller = null;
      await current?.disconnect();
    },
    setSensitivity: (level) => {
      controller?.setSensitivity(level);
    },
    setExpectedPitchClassMask: (mask) => {
      controller?.setExpectedPitchMask(mask);
    },
    setInstrumentFamily: () => undefined,
    setLowRegister: (enabled) => {
      controller?.setLowRegister(enabled);
    },
  };
};

const createPitchPleaseEngine = async (): Promise<VoiceEngineHandle> => {
  const { PolyPitchVoiceInput } = await import('@/utils/pitchInput/polyPitchVoiceInput');
  const input = new PolyPitchVoiceInput();
  return {
    connect: (callbacks, deviceId, echoCancellation, inputChannel, voiceSensitivity) => (
      input.connect(callbacks, deviceId, echoCancellation, inputChannel, voiceSensitivity)
    ),
    disconnect: () => input.disconnect(),
    setSensitivity: (level) => {
      input.setSensitivity(level);
    },
    setExpectedPitchClassMask: (mask) => {
      input.setExpectedPitchClassMask(mask);
    },
    setInstrumentFamily: (family) => {
      input.setInstrumentFamily(family);
    },
    setLowRegister: () => undefined,
  };
};

/** 単音は標準で PESTO、和音は PitchPlease。切替時は旧方式の停止と離音が終わってから次を始める。 */
export class GameVoiceInput {
  private engine: VoiceEngineHandle | null = null;
  private mode: InputMode | null = null;
  private operation: Promise<void> = Promise.resolve();
  private sessionId = 0;
  private expectedPitchClassMask = 0;
  private instrumentFamily: PolyOnsetInstrumentFamily = 'piano';
  private lowRegister = false;
  private sensitivity = 3;

  async connect(
    callbacks: GameVoiceInputCallbacks,
    deviceId: string | undefined,
    echoCancellation: boolean,
    inputChannel: number,
    voiceSensitivity: number,
    mode: InputMode,
  ): Promise<boolean> {
    const sessionId = this.sessionId + 1;
    this.sessionId = sessionId;
    const nextMode = mode === 'signalsmith' ? mode : normalizeVoiceRecognitionMode(mode);
    const safe = Number.isFinite(voiceSensitivity) ? voiceSensitivity : 3;
    this.sensitivity = Math.max(1, Math.min(5, Math.round(safe)));
    return this.enqueue(async () => {
      if (sessionId !== this.sessionId) return false;
      if (this.engine && this.mode !== nextMode) {
        await this.engine.disconnect();
        this.engine = null;
        this.mode = null;
      }
      if (!this.engine) {
        this.engine = nextMode === 'chord'
          ? await createPitchPleaseEngine()
          : await createSingleEngine(nextMode === 'signalsmith' ? 'signalsmith' : 'pesto');
        this.mode = nextMode;
      }
      if (sessionId !== this.sessionId) return false;
      this.engine.setLowRegister(this.lowRegister);
      this.engine.setExpectedPitchClassMask(this.expectedPitchClassMask);
      this.engine.setInstrumentFamily(this.instrumentFamily);
      this.engine.setSensitivity(this.sensitivity);
      const ok = await this.engine.connect(
        callbacks,
        deviceId,
        echoCancellation,
        inputChannel,
        this.sensitivity,
      );
      if (sessionId !== this.sessionId) {
        await this.engine.disconnect();
        return false;
      }
      this.engine.setLowRegister(this.lowRegister);
      this.engine.setExpectedPitchClassMask(this.expectedPitchClassMask);
      this.engine.setInstrumentFamily(this.instrumentFamily);
      this.engine.setSensitivity(this.sensitivity);
      return ok;
    });
  }

  async disconnect(): Promise<void> {
    this.sessionId += 1;
    return this.enqueue(async () => {
      const current = this.engine;
      this.engine = null;
      this.mode = null;
      await current?.disconnect();
    });
  }

  setSensitivity(level: number): void {
    const safe = Number.isFinite(level) ? level : 3;
    this.sensitivity = Math.max(1, Math.min(5, Math.round(safe)));
    this.engine?.setSensitivity(this.sensitivity);
  }

  setExpectedPitchClassMask(mask: number): void {
    this.expectedPitchClassMask = mask;
    this.engine?.setExpectedPitchClassMask(mask);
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
