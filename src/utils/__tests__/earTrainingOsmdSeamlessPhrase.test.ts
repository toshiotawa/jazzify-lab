import { describe, expect, it } from 'vitest';
import {
  computeOsmdPhraseJudgmentEndSec,
  computeOsmdPhraseMusicalDurationSec,
  computeOsmdSeamlessNextPhraseOffsetSec,
  computeOsmdSeamlessPhraseStartCtxTime,
  osmdSeamlessCountInBeatsForPhrase,
  resolveOsmdPhraseSafeLoopDurationSec,
  shouldBeginOsmdSeamlessPreSchedule,
  shouldRestartOsmdPhraseAfterFinish,
  shouldUseOsmdMultiPhraseSeamlessPlayback,
} from '@/utils/earTrainingOsmdSeamlessPhrase';

describe('shouldUseOsmdMultiPhraseSeamlessPlayback', () => {
  it('enables for multi-phrase tempo-sync battle', () => {
    expect(shouldUseOsmdMultiPhraseSeamlessPlayback({
      phraseCount: 2,
      selfPaced: false,
      tutorial: false,
      timingCalibrationMode: false,
    })).toBe(true);
  });

  it('disables for tutorial and self-paced', () => {
    expect(shouldUseOsmdMultiPhraseSeamlessPlayback({
      phraseCount: 3,
      selfPaced: true,
      tutorial: false,
      timingCalibrationMode: false,
    })).toBe(false);
    expect(shouldUseOsmdMultiPhraseSeamlessPlayback({
      phraseCount: 3,
      selfPaced: false,
      tutorial: true,
      timingCalibrationMode: false,
    })).toBe(false);
  });
});

describe('computeOsmdSeamlessNextPhraseOffsetSec', () => {
  const beat = 0.5;

  it('snaps cumulative musical time to beat grid', () => {
    expect(computeOsmdSeamlessNextPhraseOffsetSec([2.0, 2.0], beat)).toBe(4);
    expect(computeOsmdSeamlessNextPhraseOffsetSec([2.12], beat)).toBe(2);
  });

  it('maps anchor to ctx start time', () => {
    const anchor = 10;
    expect(computeOsmdSeamlessPhraseStartCtxTime(anchor, [2, 2], beat)).toBe(14);
  });
});

describe('musical vs judgment end', () => {
  it('judgment end is not shorter than musical duration', () => {
    const loop = 8;
    const targets = [{ targetTimeSec: 7.5 }];
    const musical = computeOsmdPhraseMusicalDurationSec(loop, 100);
    const judgment = computeOsmdPhraseJudgmentEndSec(loop, targets, 0, 100);
    expect(musical).toBe(8);
    expect(judgment).toBeGreaterThanOrEqual(musical);
  });
});

describe('osmdSeamlessCountInBeatsForPhrase', () => {
  it('keeps count-in only on first phrase when seamless', () => {
    expect(osmdSeamlessCountInBeatsForPhrase(true, 0, 4)).toBe(4);
    expect(osmdSeamlessCountInBeatsForPhrase(true, 1, 4)).toBe(0);
    expect(osmdSeamlessCountInBeatsForPhrase(false, 1, 4)).toBe(4);
  });
});

describe('shouldBeginOsmdSeamlessPreSchedule', () => {
  it('triggers inside lead window', () => {
    expect(shouldBeginOsmdSeamlessPreSchedule(6.8, 8, 1.25)).toBe(true);
    expect(shouldBeginOsmdSeamlessPreSchedule(6, 8, 1.25)).toBe(false);
  });
});

describe('resolveOsmdPhraseSafeLoopDurationSec', () => {
  it('falls back to loop measures when field missing', () => {
    expect(resolveOsmdPhraseSafeLoopDurationSec(0, 120, 4, 24)).toBe(48);
  });
});

describe('shouldRestartOsmdPhraseAfterFinish', () => {
  it('keeps the chained phrase playing after handoff', () => {
    expect(shouldRestartOsmdPhraseAfterFinish(true, true)).toBe(false);
    expect(shouldRestartOsmdPhraseAfterFinish(true, false)).toBe(true);
    expect(shouldRestartOsmdPhraseAfterFinish(false, true)).toBe(true);
  });
});