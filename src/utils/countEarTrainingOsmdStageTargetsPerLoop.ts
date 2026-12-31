import type { EarTrainingStage } from '@/types';
import { responseTargets } from '@/components/phraseLibrary/practice';
import { buildChordOsmdRhythmTargetsWithMeta } from '@/utils/earTrainingCanonicalPhraseNotes';
import {
  collectChordOsmdMusicXmlAttacks,
  earTrainingOsmdUsesScoreTargets,
  osmdBattlePhraseXml,
} from '@/utils/earTrainingChordOsmd';
import {
  fetchEarTrainingMidi,
  fetchEarTrainingMusicXml,
} from '@/utils/prefetchEarTrainingLobbyAssets';

/** ステージ1周ぶんの判定ターゲット数（全フレーズ合算）。バトル開始前に一度だけ呼ぶ。 */
export const countEarTrainingOsmdStageTargetsPerLoop = async (
  stage: EarTrainingStage,
): Promise<number> => {
  const phrases = (stage.phrases ?? [])
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  if (phrases.length === 0) {
    return 0;
  }

  const fromScore = earTrainingOsmdUsesScoreTargets(stage);
  let total = 0;

  for (const phrase of phrases) {
    const rawUrl = phrase.music_xml_url?.trim() ?? '';
    if (rawUrl.length === 0) {
      continue;
    }
    const xml = await fetchEarTrainingMusicXml(rawUrl);
    if (!xml) {
      continue;
    }
    const midiUrl = phrase.midi_url?.trim() ?? '';
    const midiData = midiUrl.length > 0 ? await fetchEarTrainingMidi(midiUrl) : null;
    const attacks = collectChordOsmdMusicXmlAttacks(xml);
    const built = buildChordOsmdRhythmTargetsWithMeta(
      phrase,
      stage.bpm,
      stage.beats_per_measure,
      attacks,
      fromScore,
      0,
      null,
      stage.is_swing === true,
      xml,
      midiData,
      phrase.audio_anchor_ms,
    );
    total += built.targets.length;
  }

  return total;
};

/**
 * ライブラリ1周ぶんの応答判定数。本番と同じ譜面正規化と応答区間だけを数える。
 * 1曲でも譜面を取れなければ null を返し、少ない問題数で HP を作らない。
 */
export const countEarTrainingOsmdLibraryResponseTargets = async (
  stage: EarTrainingStage,
  sectionMeasures?: number,
): Promise<number | null> => {
  const phrases = (stage.phrases ?? [])
    .slice()
    .sort((a, b) => a.order_index - b.order_index);
  if (phrases.length === 0) {
    return null;
  }

  const fromScore = earTrainingOsmdUsesScoreTargets(stage);
  let total = 0;

  for (const phrase of phrases) {
    const rawUrl = phrase.music_xml_url?.trim() ?? '';
    if (rawUrl.length === 0) {
      return null;
    }
    const xml = await fetchEarTrainingMusicXml(rawUrl);
    if (!xml) {
      return null;
    }
    const battleXml = osmdBattlePhraseXml(xml);
    const midiUrl = phrase.midi_url?.trim() ?? '';
    const midiData = midiUrl.length > 0 ? await fetchEarTrainingMidi(midiUrl) : null;
    const attacks = collectChordOsmdMusicXmlAttacks(battleXml);
    const built = buildChordOsmdRhythmTargetsWithMeta(
      phrase,
      stage.bpm,
      stage.beats_per_measure,
      attacks,
      fromScore,
      0,
      null,
      stage.is_swing === true,
      battleXml,
      midiData,
      phrase.audio_anchor_ms,
    );
    const response = responseTargets(built.targets, stage.loop_measures, sectionMeasures);
    if (response.length === 0) {
      return null;
    }
    total += response.length;
  }

  return total;
};
