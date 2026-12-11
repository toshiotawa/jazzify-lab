/**
 * Pure state-reset helpers for in-place Phrase Defense restarts (without remounting or refetching audio).
 */
import type {
  DefenseCallResponsePendingSwitch,
  DefenseCallResponsePhase,
} from '@/game/defense/defenseCallResponse';
import {
  createInitialPhraseJudgeState,
  type DefensePhraseJudgeState,
} from '@/game/defense/defensePhraseJudge';
import type { MutableDefenseSceneHud } from '@/game/defense/defenseSceneHud';
import {
  createDefenseRuntime,
  type DefenseDifficulty,
  type DefenseRuntime,
  type DefenseStage,
  type DefenseTutorialOptions,
} from '@/game/defense/defenseTypes';
import {
  createInitialVoicingKeyState,
  isDefenseChordVoicingStage,
  type DefenseVoicingKeyState,
} from '@/game/defense/defenseVoicingKeys';

interface DefenseRunRecordFlags {
  readonly clearCommitStarted: boolean;
  readonly finalStatsCommitted: boolean;
  readonly playRecordId: string | null;
  readonly confirmedStarRank: 1 | 2 | 3 | null;
  readonly elapsedInt: number;
  readonly progressionActiveIndex: number;
  readonly pendingSwitchAt: number | null;
  readonly scheduledNextPhraseIndex: number | null;
  readonly pendingCallResponseSwitch: DefenseCallResponsePendingSwitch | null;
  readonly lastCallResponsePhase: DefenseCallResponsePhase;
  readonly lastCallResponseLoopIndex: number;
  readonly lastVoiceAcceptedAtMs: number | null;
}

interface DefenseRestartSnapshot {
  readonly runtime: DefenseRuntime;
  readonly hud: MutableDefenseSceneHud;
  readonly judge: DefensePhraseJudgeState;
  readonly voicingKeyState: DefenseVoicingKeyState | null;
  readonly recordFlags: DefenseRunRecordFlags;
}

export const resolveDefenseRestartPracticeMode = (
  requestedPracticeMode: boolean | undefined,
  currentPracticeMode: boolean,
): boolean => requestedPracticeMode ?? currentPracticeMode;

export const shouldResetDefenseSpeedOnRestart = (
  nextPracticeMode: boolean,
  currentSpeedPercent: number,
): boolean => !nextPracticeMode && currentSpeedPercent !== 100;

export const shouldReprepareDefenseAudio = (params: {
  readonly preparedAudio: boolean;
  readonly isSharedProgressionStage: boolean;
  readonly preparedRatio: number;
  readonly nextRatio: number;
}): boolean => !params.preparedAudio
  || (params.isSharedProgressionStage && Math.abs(params.preparedRatio - params.nextRatio) >= 0.0001);

interface DefenseRestartAudioPlan {
  readonly shouldReprepare: boolean;
  readonly deckKind: 'backing' | 'sharedProgression' | 'separateTracks';
  readonly shouldResumeBackingDeck: boolean;
}

export const resolveDefenseRestartAudioPlan = (params: {
  readonly preparedAudio: boolean;
  readonly isSharedProgressionStage: boolean;
  readonly isSeparateTracksStage: boolean;
  readonly preparedRatio: number;
  readonly nextRatio: number;
}): DefenseRestartAudioPlan => {
  const deckKind = params.isSeparateTracksStage
    ? 'separateTracks'
    : params.isSharedProgressionStage
      ? 'sharedProgression'
      : 'backing';
  return {
    shouldReprepare: shouldReprepareDefenseAudio(params),
    deckKind,
    shouldResumeBackingDeck: deckKind === 'backing',
  };
};

interface DefenseClearCommitPayload {
  readonly stageId: string;
  readonly starRank: 1 | 2 | 3;
  readonly surviveSec: number;
  readonly enemiesDefeated: number;
}

interface DefenseClearCommitDeps {
  readonly playMapNodeId?: string;
  readonly userId: string | null;
  readonly capturedRunGen: number;
  readonly getRunGeneration: () => number;
  readonly setPlayRecordId: (recordId: string | null) => void;
  readonly onClear?: (detail?: { readonly isFirstClear?: boolean }) => void;
  readonly recordDefenseClearV2: (params: DefenseClearCommitPayload & { readonly nodeId: string }) => Promise<{
    readonly isFirstClear: boolean;
    readonly recordId: string | null;
  }>;
  readonly recordDefenseStageClearV2: (params: DefenseClearCommitPayload) => Promise<{
    readonly isFirstClear: boolean;
    readonly recordId: string | null;
    readonly error?: string;
  }>;
  readonly upsertDefenseStageClear: (
    userId: string,
    stageId: string,
    surviveSec: number,
    enemiesDefeated: number,
  ) => Promise<unknown>;
}

/**
 * Commits a call-and-response clear record and always invokes `onClear` even if the user
 * triggers `restartInPlace` while the RPC is in flight (only `playRecordId` is run-scoped).
 */
export const commitDefenseCallResponseClear = async (
  payload: DefenseClearCommitPayload,
  deps: DefenseClearCommitDeps,
): Promise<void> => {
  if (deps.playMapNodeId) {
    try {
      const result = await deps.recordDefenseClearV2({
        ...payload,
        nodeId: deps.playMapNodeId,
      });
      if (deps.getRunGeneration() === deps.capturedRunGen) {
        deps.setPlayRecordId(result.recordId);
      }
      deps.onClear?.({ isFirstClear: result.isFirstClear });
    } catch {
      /* non-fatal */
    }
    return;
  }
  try {
    const result = await deps.recordDefenseStageClearV2(payload);
    if (!result.error && deps.getRunGeneration() === deps.capturedRunGen) {
      deps.setPlayRecordId(result.recordId);
    }
    deps.onClear?.({ isFirstClear: result.isFirstClear });
  } catch {
    if (deps.userId) {
      await deps.upsertDefenseStageClear(
        deps.userId,
        payload.stageId,
        payload.surviveSec,
        payload.enemiesDefeated,
      ).catch(() => undefined);
    }
    deps.onClear?.();
  }
};

export const createDefenseInitialVoicingKeyState = (
  stage: DefenseStage,
): DefenseVoicingKeyState | null => {
  if (!isDefenseChordVoicingStage(stage)) {
    return null;
  }
  const mode = stage.voicingKeyMode ?? 'order';
  const startKey = stage.voicingStartKey ?? 'C';
  return createInitialVoicingKeyState(mode, startKey);
};

const createDefenseRunRecordFlags = (): DefenseRunRecordFlags => ({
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

export const createDefenseRestartSnapshot = (params: {
  readonly stage: DefenseStage;
  readonly effectiveDifficulty: DefenseDifficulty;
  readonly practiceMode: boolean;
  readonly tutorialOptions: DefenseTutorialOptions | null;
  readonly weakReviewMode?: boolean;
  readonly initialPhraseIndex?: number;
  readonly voicingKeyStateOverride?: DefenseVoicingKeyState | null;
  readonly weakReviewTotal?: number | null;
  readonly isEnglishCopy?: boolean;
}): DefenseRestartSnapshot => {
  const {
    stage,
    effectiveDifficulty,
    practiceMode,
    tutorialOptions,
    weakReviewMode = false,
    initialPhraseIndex = 0,
    voicingKeyStateOverride,
    weakReviewTotal = null,
    isEnglishCopy = false,
  } = params;
  const runtime = createDefenseRuntime(
    stage.playerHp,
    stage.surviveSeconds,
    tutorialOptions?.maxEnemies ?? effectiveDifficulty.maxEnemies,
    practiceMode,
    stage.attackTrigger,
    tutorialOptions,
    weakReviewMode,
  );
  const resolvedVoicingKeyState = voicingKeyStateOverride !== undefined
    ? voicingKeyStateOverride
    : createDefenseInitialVoicingKeyState(stage);
  return {
    runtime,
    hud: {
      playerHp: stage.playerHp,
      playerMaxHp: stage.playerHp,
      remainSec: stage.surviveSeconds,
      targetEnemiesDefeated: 0,
      enemiesDefeated: 0,
      wave: practiceMode || weakReviewMode ? 0 : 1,
      practiceMode,
      endlessMode: false,
      ...(weakReviewMode ? {
        weakReviewRemaining: weakReviewTotal,
        weakReviewTotal,
      } : {}),
      ...(isEnglishCopy ? { isEnglishCopy: true } : {}),
    },
    judge: createInitialPhraseJudgeState(initialPhraseIndex),
    voicingKeyState: resolvedVoicingKeyState,
    recordFlags: createDefenseRunRecordFlags(),
  };
};
