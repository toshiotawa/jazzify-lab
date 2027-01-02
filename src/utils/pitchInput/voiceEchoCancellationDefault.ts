interface VoiceRouteDevice {
  readonly kind: string;
  readonly deviceId: string;
  readonly label: string;
}

const HEADPHONE_LABEL = /headphone|headset|earphone|airpods?|earpods?|buds|bluetooth|イヤホン|ヘッドホン|ヘッドセット/i;
const SPEAKER_LABEL = /speaker|スピーカー|lautsprecher|haut-parleur|altoparlante|altavoz/i;

const normalizeDeviceId = (deviceId: string | null | undefined): string => (
  deviceId && deviceId !== 'default' ? deviceId : 'default'
);

const findDevice = (
  devices: readonly VoiceRouteDevice[],
  kind: string,
  deviceId: string,
): VoiceRouteDevice | undefined => (
  devices.find((device) => device.kind === kind && device.deviceId === deviceId)
  ?? devices.find((device) => device.kind === kind && device.deviceId === 'default')
);

const isHeadphoneRouteLabel = (label: string): boolean => HEADPHONE_LABEL.test(label);

export const resolveMicSpeakerEchoDefault = (
  devices: readonly VoiceRouteDevice[],
  selectedInputId: string | null | undefined,
  selectedOutputId: string | null | undefined,
): boolean => {
  const input = findDevice(devices, 'audioinput', normalizeDeviceId(selectedInputId));
  const output = findDevice(devices, 'audiooutput', normalizeDeviceId(selectedOutputId));
  const inputLabel = input?.label ?? '';
  const outputLabel = output?.label ?? '';
  if (isHeadphoneRouteLabel(inputLabel) || isHeadphoneRouteLabel(outputLabel)) {
    return false;
  }
  if (SPEAKER_LABEL.test(outputLabel) || outputLabel === '' || normalizeDeviceId(selectedOutputId) === 'default') {
    return true;
  }
  return SPEAKER_LABEL.test(outputLabel);
};

export const voiceRouteSnapshot = (devices: readonly VoiceRouteDevice[]): string => (
  devices
    .filter((device) => device.kind === 'audioinput' || device.kind === 'audiooutput')
    .map((device) => `${device.kind}:${device.deviceId}:${device.label}`)
    .sort()
    .join('|')
);

export const readVoiceRouteDevices = async (): Promise<VoiceRouteDevice[]> => {
  const mediaDevices = navigator.mediaDevices;
  if (!mediaDevices?.enumerateDevices) {
    return [];
  }
  const devices = await mediaDevices.enumerateDevices();
  return devices.map((device) => ({
    kind: device.kind,
    deviceId: device.deviceId,
    label: device.label,
  }));
};
