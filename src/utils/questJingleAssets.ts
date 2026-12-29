/** Web / iOS 共通のクエストジングル相対パス（public ルート基準） */
export const QUEST_COMPLETE_JINGLE_RELATIVE = 'attack_icons/クエスト完了.mp3';
export const QUEST_PRE_COMPLETE_JINGLE_RELATIVE = 'attack_icons/課題完了前 クリアモーダル.mp3';
export const GAMEOVER_JINGLE_RELATIVE = 'attack_icons/Gameover.mp3';

/** ゲームオーバー / クリア / クエスト完了ジングルを SE 音量に対して抑える倍率 */
export const RESULT_JINGLE_VOLUME_SCALE = 0.5;

export function resolveResultJingleVolume(seVolume: number): number {
  const clamped = Math.max(0, Math.min(1, seVolume));
  return clamped * RESULT_JINGLE_VOLUME_SCALE;
}

export function buildPublicAssetUrl(baseUrl: string, relativePath: string): string {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const encoded = relativePath.split('/').map((segment) => encodeURIComponent(segment)).join('/');
  return `${normalizedBase}${encoded}`;
}
