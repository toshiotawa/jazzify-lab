/** 鍵盤ボイシングヒントの同一内容判定用（順序は入力順を維持）。 */
export const buildEarTrainingVoicingHintSignature = (hintMidis: readonly number[]): string => (
  hintMidis.length > 0 ? hintMidis.join(',') : ''
);