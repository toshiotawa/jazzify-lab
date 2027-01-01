const MAX_VOICE_INPUT_CHANNELS = 32;

export const normalizeVoiceInputChannel = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  const floored = Math.floor(value);
  if (floored < 1) return 1;
  if (floored > MAX_VOICE_INPUT_CHANNELS) return MAX_VOICE_INPUT_CHANNELS;
  return floored;
};

const resolveVoiceEchoCancellation = (
  requested: boolean,
  inputChannel = 1,
): boolean => requested && normalizeVoiceInputChannel(inputChannel) <= 1;

const microphoneConstraints = (
  deviceId?: string,
  inputChannel = 1,
  echoCancellation = false,
): MediaTrackConstraints => {
  const channel = normalizeVoiceInputChannel(inputChannel);
  const base: MediaTrackConstraints = {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    echoCancellation: resolveVoiceEchoCancellation(echoCancellation, channel),
    noiseSuppression: false,
    autoGainControl: false,
  };
  if (channel > 1) {
    return { ...base, channelCount: { min: channel } };
  }
  return { ...base, channelCount: { ideal: echoCancellation && isIOSVoiceCapture() ? 1 : 2 } };
};

export const isVoiceMicrophoneSupported = (): boolean =>
  typeof navigator !== 'undefined'
  && typeof window !== 'undefined'
  && Boolean(navigator.mediaDevices?.getUserMedia)
  && typeof AudioWorkletNode !== 'undefined';

export const extractVoiceConstraintName = (error: unknown): string | null => {
  if (typeof error !== 'object' || error === null) return null;
  if ('constraint' in error && typeof error.constraint === 'string') {
    return error.constraint;
  }
  return null;
};

export const isVoiceDeviceNotFoundConstraintError = (error: unknown): boolean => {
  if (error instanceof DOMException) {
    if (error.name === 'NotFoundError') return true;
    if (error.name === 'OverconstrainedError') {
      return extractVoiceConstraintName(error) === 'deviceId';
    }
  }
  if (typeof error === 'object' && error !== null && 'name' in error) {
    if (error.name === 'NotFoundError') return true;
    if (error.name === 'OverconstrainedError' && extractVoiceConstraintName(error) === 'deviceId') {
      return true;
    }
  }
  return false;
};

export const voiceMicrophoneConstraints = microphoneConstraints;

export const isIOSVoiceCapture = (): boolean =>
  typeof navigator !== 'undefined' && (
    /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
