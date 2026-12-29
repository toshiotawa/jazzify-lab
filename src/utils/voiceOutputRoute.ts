/** マイク使用時の OSMD 伴奏（フレーズ MP3・補助ドラム・カウントイン）減衰。 */
export const OSMD_VOICE_ACCOMPANIMENT_DUCK = 0.7;

export const resolveOsmdVoiceAccompanimentVolume = (
  musicVolume: number,
  masterVolume: number,
  inputMethod: string,
): number => {
  const base = Math.max(0, musicVolume) * Math.max(0, masterVolume);
  if (inputMethod === 'voice') {
    return base * OSMD_VOICE_ACCOMPANIMENT_DUCK;
  }
  return base;
};
