import {
  computeChordOsmdCalibratedPhraseLoopEndSec,
} from '@/utils/earTrainingChordOsmdTimeline';
import type { ChordOsmdRhythmTarget } from '@/utils/earTrainingChordOsmd';
import { scalePracticePhraseLoopEndSec } from '@/utils/earTrainingPracticeSpeed';

export interface OsmdSeamlessPhraseEligibility {
  phraseCount: number;
  selfPaced: boolean;
  tutorial: boolean;
  timingCalibrationMode: boolean;
}

/** 複数譜面のテンポ連結再生（初回のみカウントイン）を使うか */
export const shouldUseOsmdMultiPhraseSeamlessPlayback = (
  opts: OsmdSeamlessPhraseEligibility,
): boolean => (
  opts.phraseCount > 1
  && !opts.selfPaced
  && !opts.tutorial
  && !opts.timingCalibrationMode
);

export const resolveOsmdPhraseSafeLoopDurationSec = (
  loopDurationSec: number,
  bpm: number,
  beatsPerMeasure: number,
  loopMeasures: number,
): number => {
  const measureDurationSec = (60 / Math.max(1, bpm)) * Math.max(1, beatsPerMeasure);
  const fromField = Number(loopDurationSec);
  if (Number.isFinite(fromField) && fromField > 0) {
    return fromField;
  }
  return measureDurationSec * Math.max(1, loopMeasures);
};

/** 音楽上のフレーズ尺（テンポ連結の境界。判定余白は含めない） */
export const computeOsmdPhraseMusicalDurationSec = (
  loopDurationSec: number,
  speedPercent: number,
): number => scalePracticePhraseLoopEndSec(
  Math.max(0, loopDurationSec),
  speedPercent,
);

/** 判定・演出用の終了秒（既存ロジックのラッパー） */
export const computeOsmdPhraseJudgmentEndSec = (
  loopDurationSec: number,
  targets: readonly Pick<ChordOsmdRhythmTarget, 'targetTimeSec'>[],
  timingAdjustmentMs: number,
  speedPercent: number,
): number => scalePracticePhraseLoopEndSec(
  computeChordOsmdCalibratedPhraseLoopEndSec(
    loopDurationSec,
    targets,
    timingAdjustmentMs,
  ),
  speedPercent,
);

const snapToBeatGridSec = (
  offsetSec: number,
  beatDurationSec: number,
): number => {
  if (beatDurationSec <= 0) {
    return offsetSec;
  }
  const beats = Math.round(offsetSec / beatDurationSec);
  return Math.max(0, beats * beatDurationSec);
};

/**
 * セッション先頭の可聴フレーズ頭からの累積秒を、グリッド上の次フレーズ頭にそろえる。
 */
export const computeOsmdSeamlessNextPhraseOffsetSec = (
  priorPhraseMusicalDurationsSec: readonly number[],
  beatDurationSec: number,
): number => {
  const sum = priorPhraseMusicalDurationsSec.reduce((acc, sec) => acc + Math.max(0, sec), 0);
  return snapToBeatGridSec(sum, beatDurationSec);
};

/** 連結先の AudioContext 予約時刻（秒） */
export const computeOsmdSeamlessPhraseStartCtxTime = (
  sessionPhraseAnchorCtxTime: number,
  priorPhraseMusicalDurationsSec: readonly number[],
  beatDurationSec: number,
): number => (
  sessionPhraseAnchorCtxTime
  + computeOsmdSeamlessNextPhraseOffsetSec(priorPhraseMusicalDurationsSec, beatDurationSec)
);

/** 次フレーズ先読みを開始する余裕（秒） */
export const OSMD_SEAMLESS_PRE_SCHEDULE_LEAD_SEC = 1.25;

export const shouldBeginOsmdSeamlessPreSchedule = (
  phraseTimelineSec: number,
  musicalDurationSec: number,
  leadSec: number = OSMD_SEAMLESS_PRE_SCHEDULE_LEAD_SEC,
): boolean => (
  musicalDurationSec > 0
  && phraseTimelineSec + leadSec + 1e-9 >= musicalDurationSec
);

/** 2フレーズ目以降はステージのカウントイン拍数を使わない */
export const osmdSeamlessCountInBeatsForPhrase = (
  seamless: boolean,
  phraseIndex: number,
  stageCountInBeats: number,
): number => {
  const beats = Math.max(0, Math.min(32, stageCountInBeats));
  if (!seamless) {
    return beats;
  }
  if (phraseIndex > 0) {
    return 0;
  }
  return beats;
};

/** 連結ハンドオフ後の終了処理では、既に鳴っている次フレーズを止めない */
export const shouldRestartOsmdPhraseAfterFinish = (
  seamless: boolean,
  didChainHandoff: boolean,
): boolean => !(seamless && didChainHandoff);