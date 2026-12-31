import { describe, expect, it } from 'vitest';
import {
  collectOsmdSeamlessHandoffCleanup,
  computeOsmdPhraseJudgmentEndSec,
  computeOsmdPhraseMusicalDurationSec,
  computeOsmdSeamlessNextPhraseOffsetSec,
  computeOsmdSeamlessPhraseStartCtxTime,
  osmdSeamlessCountInBeatsForPhrase,
  resolveOsmdPhraseSafeLoopDurationSec,
  libraryJudgmentTimelineSec,
  shouldBeginOsmdSeamlessPreSchedule,
  shouldFinalizeLibraryPendingGrade,
  shouldRestartOsmdPhraseAfterFinish,
  shouldSkipPhraseLeadInOnRestart,
  shouldUseOsmdMultiPhraseSeamlessPlayback,
} from '@/utils/earTrainingOsmdSeamlessPhrase';
import { nextIndex } from '@/components/phraseLibrary/practice';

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

describe('library chain judgment', () => {
  it('keeps the previous phrase timeline until the grace window ends', () => {
    expect(libraryJudgmentTimelineSec(0.1, 6)).toBeCloseTo(6.1);
    expect(shouldFinalizeLibraryPendingGrade(6.24, 6.25)).toBe(false);
    expect(shouldFinalizeLibraryPendingGrade(6.25, 6.25)).toBe(true);
  });

  it('selects the next library phrase across laps and stops after the last lap', () => {
    expect(nextIndex(1, 3, 2)).toBe(1);
    expect(nextIndex(3, 3, 2)).toBe(0);
    expect(nextIndex(6, 3, 2)).toBeNull();
    expect(nextIndex(4, 1, Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('skips the restart lead-in after the first phrase', () => {
    expect(shouldSkipPhraseLeadInOnRestart(0, 0)).toBe(false);
    expect(shouldSkipPhraseLeadInOnRestart(1, 0)).toBe(true);
    expect(shouldSkipPhraseLeadInOnRestart(0, 1)).toBe(true);
  });
});

describe('collectOsmdSeamlessHandoffCleanup', () => {
  it('ignores completed targets even if effect ids remain', () => {
    expect(collectOsmdSeamlessHandoffCleanup([
      {
        completed: true,
        failed: false,
        osuCircleEffectId: 11,
        hammerEffectId: 12,
      },
    ])).toEqual({
      failTargetIndices: [],
      dismissCircleEffectIds: [],
      retargetHammerEffectIds: [],
    });
  });

  it('collects circle and hammer for an unresolved target', () => {
    expect(collectOsmdSeamlessHandoffCleanup([
      { completed: true, failed: false },
      {
        completed: false,
        failed: false,
        osuCircleEffectId: 21,
        hammerEffectId: 22,
      },
    ])).toEqual({
      failTargetIndices: [1],
      dismissCircleEffectIds: [21],
      retargetHammerEffectIds: [22],
    });
  });

  it('retargets only the hammer when the miss is already settled', () => {
    expect(collectOsmdSeamlessHandoffCleanup([
      {
        completed: false,
        failed: true,
        hammerEffectId: 32,
      },
    ])).toEqual({
      failTargetIndices: [],
      dismissCircleEffectIds: [],
      retargetHammerEffectIds: [32],
    });
  });
});