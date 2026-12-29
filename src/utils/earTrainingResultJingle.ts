/**
 * クリア／ゲームオーバーのジングルを、伴奏と同じ AudioContext で鳴らす。
 * Safari はマイク使用中に別の AudioContext や HTMLAudio が動き出すと出力を組み直し、
 * 直後のリトライで伴奏が途切れるため、出力経路を増やさない。
 */

import { useGameStore } from '@/stores/gameStore';
import { fetchCachedFullAudioBuffer } from '@/utils/audioFetchCache';
import { unlockEarTrainingPhraseAudioContext } from '@/utils/earTrainingChordVoicingPhrasePlayer';
import {
  buildPublicAssetUrl,
  GAMEOVER_JINGLE_RELATIVE,
  QUEST_COMPLETE_JINGLE_RELATIVE,
} from '@/utils/questJingleAssets';

const bufferByPath = new Map<string, Promise<AudioBuffer>>();

const loadJingle = (ctx: AudioContext, relativePath: string): Promise<AudioBuffer> => {
  const cached = bufferByPath.get(relativePath);
  if (cached) {
    return cached;
  }
  const url = buildPublicAssetUrl(import.meta.env.BASE_URL || '/', relativePath);
  const promise = fetchCachedFullAudioBuffer(url)
    .then(data => ctx.decodeAudioData(data.slice(0)));
  bufferByPath.set(relativePath, promise);
  void promise.catch(() => bufferByPath.delete(relativePath));
  return promise;
};

const playJingle = async (relativePath: string): Promise<void> => {
  const ctx = unlockEarTrainingPhraseAudioContext();
  if (!ctx) {
    return;
  }
  try {
    const buffer = await loadJingle(ctx, relativePath);
    const gain = ctx.createGain();
    gain.gain.value = useGameStore.getState().settings.soundEffectVolume;
    gain.connect(ctx.destination);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(gain);
    source.onended = () => gain.disconnect();
    source.start();
  } catch {
    // ジングルは補助のみ。失敗しても進行は止めない
  }
};

/** ロビー表示中に取得とデコードを済ませ、演奏中・リトライ直後の負荷を避ける。 */
export const preloadEarTrainingResultJingles = (): void => {
  const ctx = unlockEarTrainingPhraseAudioContext();
  if (!ctx) {
    return;
  }
  void loadJingle(ctx, QUEST_COMPLETE_JINGLE_RELATIVE).catch(() => undefined);
  void loadJingle(ctx, GAMEOVER_JINGLE_RELATIVE).catch(() => undefined);
};

export const playEarTrainingClearJingle = (): void => {
  void playJingle(QUEST_COMPLETE_JINGLE_RELATIVE);
};

export const playEarTrainingGameOverJingle = (): void => {
  void playJingle(GAMEOVER_JINGLE_RELATIVE);
};
