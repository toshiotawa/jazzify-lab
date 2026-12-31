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

/** ライブラリ連結中は、音の時間軸に前フレーズの音楽尺を足して判定する */
export const libraryJudgmentTimelineSec = (
  audioTimelineSec: number,
  judgmentOffsetSec: number,
): number => audioTimelineSec + Math.max(0, judgmentOffsetSec);

export const shouldFinalizeLibraryPendingGrade = (
  judgmentTimeSec: number,
  pendingJudgmentEndSec: number,
): boolean => (
  Number.isFinite(judgmentTimeSec)
  && Number.isFinite(pendingJudgmentEndSec)
  && judgmentTimeSec + 1e-9 >= pendingJudgmentEndSec
);

export const shouldSkipPhraseLeadInOnRestart = (
  phraseIndex: number,
  libraryCompletedCount: number,
): boolean => phraseIndex > 0 || libraryCompletedCount > 0;

/** フレーズ切替直前のターゲット状態。消す円と、着弾処理を付け替えるハンマーの判定に使う */
interface OsmdSeamlessHandoffTargetState {
  completed: boolean;
  failed: boolean;
  osuCircleEffectId?: number;
  hammerEffectId?: number;
}

interface OsmdSeamlessHandoffCleanup {
  /** まだ判定されていないターゲット。切替時にミス確定する */
  failTargetIndices: number[];
  dismissCircleEffectIds: number[];
  /** 未完了ターゲットのハンマー。切替後は旧フレーズの番号や ID で着弾させない */
  retargetHammerEffectIds: number[];
}

/**
 * 連結切替でターゲット配列を差し替える前に、残っている円と飛行中ハンマーを拾う。
 * 完了済みは対象外。ミス確定済みで着弾前ならハンマーだけを対象にする。
 */
export const collectOsmdSeamlessHandoffCleanup = (
  targets: readonly OsmdSeamlessHandoffTargetState[],
): OsmdSeamlessHandoffCleanup => {
  const failTargetIndices: number[] = [];
  const dismissCircleEffectIds: number[] = [];
  const retargetHammerEffectIds: number[] = [];
  for (let index = 0; index < targets.length; index += 1) {
    const target = targets[index];
    if (target === undefined || target.completed) {
      continue;
    }
    if (!target.failed) {
      failTargetIndices.push(index);
    }
    if (target.osuCircleEffectId !== undefined) {
      dismissCircleEffectIds.push(target.osuCircleEffectId);
    }
    if (target.hammerEffectId !== undefined) {
      retargetHammerEffectIds.push(target.hammerEffectId);
    }
  }
  return { failTargetIndices, dismissCircleEffectIds, retargetHammerEffectIds };
};