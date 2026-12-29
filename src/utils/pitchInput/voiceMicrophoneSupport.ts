const MAX_VOICE_INPUT_CHANNELS = 32;

export const normalizeVoiceInputChannel = (value: unknown): number => {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  const floored = Math.floor(value);
  if (floored < 1) return 1;
  if (floored > MAX_VOICE_INPUT_CHANNELS) return MAX_VOICE_INPUT_CHANNELS;
  return floored;
};

/**
 * 2チャンネル目以降を指定する場合、ブラウザの AEC (echoCancellation: true) は
 * モノラル合成や OverconstrainedError を引き起こすため、制約上は false を強制する。
 */
export const resolveEffectiveVoiceEchoCancellation = (
  echoCancellation: boolean,
  inputChannel: number,
): boolean => (normalizeVoiceInputChannel(inputChannel) > 1 ? false : echoCancellation);

const microphoneConstraints = (
  deviceId?: string,
  echoCancellation = true,
  inputChannel = 1,
): MediaTrackConstraints => {
  const channel = normalizeVoiceInputChannel(inputChannel);
  const effectiveEchoCancellation = resolveEffectiveVoiceEchoCancellation(echoCancellation, channel);
  const base: MediaTrackConstraints = {
    deviceId: deviceId ? { exact: deviceId } : undefined,
    echoCancellation: effectiveEchoCancellation,
    noiseSuppression: false,
    autoGainControl: false,
  };
  if (channel > 1) {
    return { ...base, channelCount: { min: channel } };
  }
  if (!effectiveEchoCancellation || Boolean(deviceId)) {
    return { ...base, channelCount: { ideal: 2 } };
  }
  return base;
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
