export const capturedVoiceInputChannelCount = (stream: MediaStream): number | null => {
  const track = stream.getAudioTracks()[0];
  if (!track || typeof track.getSettings !== 'function') return null;
  const count = track.getSettings().channelCount;
  return typeof count === 'number' && Number.isFinite(count) && count > 0 ? count : null;
};

export const capturedVoiceInputMaxChannels = (stream: MediaStream): number | null => {
  const track = stream.getAudioTracks()[0];
  if (!track) return null;
  const settingsCount = capturedVoiceInputChannelCount(stream);
  let capabilityMax: number | null = null;
  if (typeof track.getCapabilities === 'function') {
    try {
      const caps = track.getCapabilities();
      const maxVal = caps?.channelCount?.max;
      if (typeof maxVal === 'number' && Number.isFinite(maxVal) && maxVal > 0) {
        capabilityMax = maxVal;
      }
    } catch {
      // Safari / Firefox の一部環境では getCapabilities が未対応または例外を送出する場合がある
    }
  }
  if (settingsCount !== null && capabilityMax !== null) {
    return Math.max(settingsCount, capabilityMax);
  }
  return capabilityMax ?? settingsCount;
};

export const capturedVoiceInputEchoCancellation = (stream: MediaStream): boolean | null => {
  const track = stream.getAudioTracks()[0];
  if (!track || typeof track.getSettings !== 'function') return null;
  const value = track.getSettings().echoCancellation;
  return typeof value === 'boolean' ? value : null;
};

export const voiceInputChannelUnavailableMessage = (
  inputChannel: number,
  detectedChannels?: number | null,
): string => {
  if (typeof detectedChannels === 'number' && detectedChannels > 0) {
    return `入力${inputChannel}を選択できません（ブラウザが取得できたチャンネル数: ${detectedChannels}ch）。入力1または別の入力デバイスを選択してください。`;
  }
  return `入力${inputChannel}を選択できません。ブラウザから${inputChannel}チャンネル以上の音声を取得できていません。入力1または別の入力デバイスを選択してください。`;
};
