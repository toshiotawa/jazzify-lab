import { vi } from 'vitest';
import {
  commitDefenseCallResponseClear,
  createDefenseInitialVoicingKeyState,
  createDefenseRestartSnapshot,
  resolveDefenseRestartAudioPlan,
  resolveDefenseRestartPracticeMode,
  shouldReprepareDefenseAudio,
  shouldResetDefenseSpeedOnRestart,
} from '@/game/defense/defenseRestartState';
import type { DefenseDifficulty, DefenseStage } from '@/game/defense/defenseTypes';

const makeStage = (overrides?: Partial<DefenseStage>): DefenseStage => ({
  id: 'stage-1',
  slug: 'stage-1',
  stageNumber: 1,
  title: 'テストステージ',
  titleEn: 'Test Stage',
  bpm: 120,
  beatsPerBar: 4,
  audioRegistrationMode: 'per_phrase',
  audioUrl: null,
  melodyAudioUrl: null,
  progressionBars: null,
  phraseBars: 4,
  staffLayout: 'treble',
  attackTrigger: 'note',
  keyFifths: 0,
  requiredCompletionCount: 2,
  difficultyLevel: 2,
  surviveSeconds: 45,
  playerHp: 5,
  productionStaffHintMode: 'fade_15s',
  productionKeyboardHintMode: 'fade_15s',
  playStyle: 'phrase',
  voicingKeyMode: null,
  voicingLowestKey: null,
  voicingStartKey: null,
  voicingMinLowestNote: null,
  playRootOnChordChange: false,
  phrases: [],
  progressionChords: [],
  ...overrides,
});

const difficulty: DefenseDifficulty = {
  level: 2,
  enemyHp: 2,
  spawnIntervalSec: 3,
  maxEnemies: 4,
  enemySpeedPxPerSec: 30,
  enemyDamage: 1,
  attackIntervalSec: 2,
  attackRangePx: 48,
};

describe('defenseRestartState', () => {
  it('resolves next practice mode from explicit request or current mode', () => {
    expect(resolveDefenseRestartPracticeMode(undefined, false)).toBe(false);
    expect(resolveDefenseRestartPracticeMode(undefined, true)).toBe(true);
    expect(resolveDefenseRestartPracticeMode(true, false)).toBe(true);
    expect(resolveDefenseRestartPracticeMode(false, true)).toBe(false);
  });

  it('resets speed only when entering production with non-100 speed', () => {
    expect(shouldResetDefenseSpeedOnRestart(false, 80)).toBe(true);
    expect(shouldResetDefenseSpeedOnRestart(false, 100)).toBe(false);
    expect(shouldResetDefenseSpeedOnRestart(true, 80)).toBe(false);
  });

  it('creates initial voicing key state only for chord_voicing stages', () => {
    expect(createDefenseInitialVoicingKeyState(makeStage())).toBeNull();
    const voicing = createDefenseInitialVoicingKeyState(
      makeStage({
        playStyle: 'chord_voicing',
        voicingKeyMode: 'order',
        voicingStartKey: 'F',
      }),
    );
    expect(voicing).not.toBeNull();
    expect(voicing?.keys[voicing.index]).toBe('F');
  });

  it('resets runtime, hud, judge, and all record flags for a fresh run', () => {
    const snapshot = createDefenseRestartSnapshot({
      stage: makeStage(),
      effectiveDifficulty: difficulty,
      practiceMode: false,
      tutorialOptions: null,
    });

    expect(snapshot.runtime.result).toBe('playing');
    expect(snapshot.runtime.playerHp).toBe(5);
    expect(snapshot.runtime.enemiesDefeated).toBe(0);
    expect(snapshot.runtime.endlessMode).toBe(false);
    expect(snapshot.runtime.awaitingEndlessChoice).toBe(false);
    expect(snapshot.runtime.enemies).toHaveLength(4);
    expect(snapshot.runtime.enemies.every((enemy) => !enemy.active)).toBe(true);

    expect(snapshot.hud).toEqual({
      playerHp: 5,
      playerMaxHp: 5,
      remainSec: 45,
      targetEnemiesDefeated: 0,
      enemiesDefeated: 0,
      wave: 1,
      practiceMode: false,
      endlessMode: false,
    });

    expect(snapshot.judge.phraseIndex).toBe(0);
    expect(snapshot.judge.completionCount).toBe(0);
    expect(snapshot.recordFlags).toEqual({
      clearCommitStarted: false,
      finalStatsCommitted: false,
      playRecordId: null,
      confirmedStarRank: null,
      elapsedInt: 0,
      progressionActiveIndex: -1,
      pendingSwitchAt: null,
      scheduledNextPhraseIndex: null,
      pendingCallResponseSwitch: null,
      lastCallResponsePhase: 'call',
      lastCallResponseLoopIndex: 0,
      lastVoiceAcceptedAtMs: null,
    });
  });

  it('sets wave to 0 in practice mode', () => {
    const snapshot = createDefenseRestartSnapshot({
      stage: makeStage(),
      effectiveDifficulty: difficulty,
      practiceMode: true,
      tutorialOptions: null,
    });

    expect(snapshot.runtime.practiceMode).toBe(true);
    expect(snapshot.hud.wave).toBe(0);
    expect(snapshot.hud.practiceMode).toBe(true);
  });

  it('decides audio reprepare and backing resume plan on restart', () => {
    expect(shouldReprepareDefenseAudio({
      preparedAudio: false,
      isSharedProgressionStage: false,
      preparedRatio: 1,
      nextRatio: 1,
    })).toBe(true);

    expect(shouldReprepareDefenseAudio({
      preparedAudio: true,
      isSharedProgressionStage: true,
      preparedRatio: 0.8,
      nextRatio: 1,
    })).toBe(true);

    expect(shouldReprepareDefenseAudio({
      preparedAudio: true,
      isSharedProgressionStage: true,
      preparedRatio: 0.8,
      nextRatio: 0.8,
    })).toBe(false);

    expect(resolveDefenseRestartAudioPlan({
      preparedAudio: true,
      isSharedProgressionStage: false,
      isSeparateTracksStage: false,
      preparedRatio: 1,
      nextRatio: 1,
    })).toEqual({
      shouldReprepare: false,
      deckKind: 'backing',
      shouldResumeBackingDeck: true,
    });

    expect(resolveDefenseRestartAudioPlan({
      preparedAudio: true,
      isSharedProgressionStage: true,
      isSeparateTracksStage: false,
      preparedRatio: 0.8,
      nextRatio: 1,
    })).toEqual({
      shouldReprepare: true,
      deckKind: 'sharedProgression',
      shouldResumeBackingDeck: false,
    });
  });

  it('still invokes onClear when restarted while recordDefenseClearV2 is in-flight', async () => {
    let currentRunGen = 1;
    let resolveRpc: (value: { isFirstClear: boolean; recordId: string | null }) => void = () => undefined;
    const recordDefenseClearV2 = vi.fn(
      () => new Promise<{ isFirstClear: boolean; recordId: string | null }>((resolve) => {
        resolveRpc = resolve;
      }),
    );
    const setPlayRecordId = vi.fn();
    const onClear = vi.fn();

    const commitPromise = commitDefenseCallResponseClear(
      { stageId: 'stage-1', starRank: 3, surviveSec: 30, enemiesDefeated: 8 },
      {
        playMapNodeId: 'node-1',
        userId: 'user-1',
        capturedRunGen: 1,
        getRunGeneration: () => currentRunGen,
        setPlayRecordId,
        onClear,
        recordDefenseClearV2,
        recordDefenseStageClearV2: vi.fn(),
        upsertDefenseStageClear: vi.fn(),
      },
    );

    currentRunGen = 2;
    resolveRpc({ isFirstClear: true, recordId: 'rec-old' });
    await commitPromise;

    expect(setPlayRecordId).not.toHaveBeenCalled();
    expect(onClear).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledWith({ isFirstClear: true });
  });

  it('sets playRecordId and invokes onClear when runGeneration matches', async () => {
    const setPlayRecordId = vi.fn();
    const onClear = vi.fn();

    await commitDefenseCallResponseClear(
      { stageId: 'stage-1', starRank: 2, surviveSec: 40, enemiesDefeated: 10 },
      {
        userId: 'user-1',
        capturedRunGen: 3,
        getRunGeneration: () => 3,
        setPlayRecordId,
        onClear,
        recordDefenseClearV2: vi.fn(),
        recordDefenseStageClearV2: vi.fn(async () => ({
          isFirstClear: false,
          recordId: 'rec-stage-3',
        })),
        upsertDefenseStageClear: vi.fn(),
      },
    );

    expect(setPlayRecordId).toHaveBeenCalledWith('rec-stage-3');
    expect(onClear).toHaveBeenCalledWith({ isFirstClear: false });
  });

  it('invokes fallback upsert and onClear after restart when stage clear RPC rejects', async () => {
    let currentRunGen = 1;
    const setPlayRecordId = vi.fn();
    const onClear = vi.fn();
    const upsertDefenseStageClear = vi.fn(async () => {
      currentRunGen = 2;
    });

    await commitDefenseCallResponseClear(
      { stageId: 'stage-1', starRank: 1, surviveSec: 45, enemiesDefeated: 5 },
      {
        userId: 'user-1',
        capturedRunGen: 1,
        getRunGeneration: () => currentRunGen,
        setPlayRecordId,
        onClear,
        recordDefenseClearV2: vi.fn(),
        recordDefenseStageClearV2: vi.fn(async () => {
          currentRunGen = 2;
          throw new Error('rpc unavailable');
        }),
        upsertDefenseStageClear,
      },
    );

    expect(upsertDefenseStageClear).toHaveBeenCalledWith('user-1', 'stage-1', 45, 5);
    expect(setPlayRecordId).not.toHaveBeenCalled();
    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it('initializes weak review snapshot with initialPhraseIndex, voicingKeyStateOverride, and HUD remaining count', () => {
    const voicingOverride = {
      mode: 'order' as const,
      keys: ['Db', 'F'] as const,
      index: 0,
    };
    const snapshot = createDefenseRestartSnapshot({
      stage: makeStage({ playStyle: 'chord_voicing', voicingKeyMode: 'order', voicingStartKey: 'C' }),
      effectiveDifficulty: difficulty,
      practiceMode: false,
      tutorialOptions: null,
      weakReviewMode: true,
      initialPhraseIndex: 2,
      voicingKeyStateOverride: voicingOverride,
      weakReviewTotal: 3,
      isEnglishCopy: true,
    });

    expect(snapshot.runtime.weakReviewMode).toBe(true);
    expect(snapshot.runtime.practiceMode).toBe(false);
    expect(snapshot.judge.phraseIndex).toBe(2);
    expect(snapshot.voicingKeyState).toEqual(voicingOverride);
    expect(snapshot.hud.wave).toBe(0);
    expect(snapshot.hud.weakReviewRemaining).toBe(3);
    expect(snapshot.hud.weakReviewTotal).toBe(3);
    expect(snapshot.hud.isEnglishCopy).toBe(true);
  });
});
