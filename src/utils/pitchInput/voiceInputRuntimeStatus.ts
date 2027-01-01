interface VoiceInputRuntimeStatus {
  readonly connected: boolean;
  readonly activeInputChannel: number;
  readonly detectedChannelCount: number | null;
  readonly maxChannelCount: number | null;
  readonly sampleRate: number | null;
  readonly actualEchoCancellation: boolean | null;
  readonly lastError: string | null;
  readonly noteHeard: boolean;
}

const initialStatus: VoiceInputRuntimeStatus = {
  connected: false,
  activeInputChannel: 1,
  detectedChannelCount: null,
  maxChannelCount: null,
  sampleRate: null,
  actualEchoCancellation: null,
  lastError: null,
  noteHeard: false,
};

let currentStatus: VoiceInputRuntimeStatus = initialStatus;
const listeners = new Set<() => void>();

const emit = (): void => {
  for (const listener of listeners) {
    listener();
  }
};

export const getVoiceInputRuntimeStatus = (): VoiceInputRuntimeStatus => currentStatus;

export const subscribeVoiceInputRuntimeStatus = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const updateVoiceInputRuntimeStatus = (patch: Partial<VoiceInputRuntimeStatus>): void => {
  const next: VoiceInputRuntimeStatus = { ...currentStatus, ...patch };
  if (
    next.connected === currentStatus.connected
    && next.activeInputChannel === currentStatus.activeInputChannel
    && next.detectedChannelCount === currentStatus.detectedChannelCount
    && next.maxChannelCount === currentStatus.maxChannelCount
    && next.sampleRate === currentStatus.sampleRate
    && next.actualEchoCancellation === currentStatus.actualEchoCancellation
    && next.lastError === currentStatus.lastError
    && next.noteHeard === currentStatus.noteHeard
  ) {
    return;
  }
  currentStatus = next;
  emit();
};

export const resetVoiceInputRuntimeStatus = (): void => {
  currentStatus = initialStatus;
  emit();
};
