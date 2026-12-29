export type VoiceOutputRoute = 'speaker' | 'headphones';

export const DEFAULT_VOICE_OUTPUT_ROUTE: VoiceOutputRoute = 'speaker';

/** スピーカー時の OSMD 伴奏（フレーズ MP3・補助ドラム・カウントイン）減衰。 */
export const OSMD_VOICE_SPEAKER_ACCOMPANIMENT_DUCK = 0.7;

const isVoiceOutputRoute = (value: unknown): value is VoiceOutputRoute => (
  value === 'speaker' || value === 'headphones'
);

export const normalizeVoiceOutputRoute = (value: unknown): VoiceOutputRoute => (
  isVoiceOutputRoute(value) ? value : DEFAULT_VOICE_OUTPUT_ROUTE
);

export const resolveOsmdVoiceAccompanimentVolume = (
  musicVolume: number,
  masterVolume: number,
  inputMethod: string,
  outputRoute: VoiceOutputRoute,
): number => {
  const base = Math.max(0, musicVolume) * Math.max(0, masterVolume);
  if (inputMethod === 'voice' && outputRoute === 'speaker') {
    return base * OSMD_VOICE_SPEAKER_ACCOMPANIMENT_DUCK;
  }
  return base;
};
