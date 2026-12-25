import {
  buildPlayDescentLayout,
  findFrontierNodeId,
  isPlayDescentNodeUnlocked,
} from '@/components/play/defenseDescent/playDescentLayout';
import { isPlayMapProgressionGate } from '@/components/play/defenseDescent/playMapProgression';
import type { AppLocale } from '@/i18n/locales';
import type { PlayMapBlock, PlayMapNode, PlayMapTier } from '@/platform/supabasePlayMap';
import { playMapNodeDisplayTitle } from '@/utils/playMapCopy';

export type DefenseGuidanceReason = 'tutorial' | 'nextStage';

export type DefenseTrainingGuidance =
  | {
    kind: 'openDefense';
    tier: PlayMapTier;
    nodeId: string;
    nodeTitle: string;
    reason: DefenseGuidanceReason;
  }
  | { kind: 'defenseBlockComplete' }
  | { kind: 'openTraining' }
  | { kind: 'none' };

export interface ResolveDefenseTrainingGuidanceInput {
  isPremiumMember: boolean;
  blocks: readonly PlayMapBlock[];
  nodes: readonly PlayMapNode[];
  clearedNodeIds: ReadonlySet<string>;
  isEnglishCopy?: boolean;
  locale?: AppLocale;
}

const DEFENSE_PLAY_TIER: PlayMapTier = 'advanced';

const sortedTierBlocks = (
  blocks: readonly PlayMapBlock[],
  tier: PlayMapTier,
): PlayMapBlock[] =>
  blocks.filter((block) => block.tier === tier).sort((a, b) => a.sortOrder - b.sortOrder);

const findDefenseTutorialNode = (
  blocks: readonly PlayMapBlock[],
  nodes: readonly PlayMapNode[],
): PlayMapNode | null => {
  const block0 = sortedTierBlocks(blocks, DEFENSE_PLAY_TIER)[0];
  if (!block0) {
    return null;
  }
  return nodes.find((node) => node.blockId === block0.id && node.nodeKind === 'tutorial') ?? null;
};

const resolveGuidanceLocale = (
  isEnglishCopy: boolean,
  locale?: AppLocale,
): AppLocale => {
  if (locale) {
    return locale;
  }
  return isEnglishCopy ? 'en' : 'ja';
};

const nodeDisplayTitle = (
  node: PlayMapNode,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): string => playMapNodeDisplayTitle(node, resolveGuidanceLocale(isEnglishCopy, locale));

const isBlockFullyCleared = (
  block: PlayMapBlock,
  nodes: readonly PlayMapNode[],
  clearedNodeIds: ReadonlySet<string>,
): boolean => {
  const stages = nodes.filter(
    (node) => node.blockId === block.id && node.nodeKind === 'stage',
  );
  if (stages.length === 0) {
    return false;
  }
  return stages.every((stage) => clearedNodeIds.has(stage.id));
};

const findNextUnclearedStageInBlock = (
  block: PlayMapBlock,
  nodes: readonly PlayMapNode[],
  clearedNodeIds: ReadonlySet<string>,
): PlayMapNode | null => {
  const stages = nodes
    .filter((node) => node.blockId === block.id && node.nodeKind === 'stage')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  for (const stage of stages) {
    if (!clearedNodeIds.has(stage.id)) {
      return stage;
    }
  }
  return null;
};

const resolvePlayableFrontier = (
  tier: PlayMapTier,
  blocks: readonly PlayMapBlock[],
  nodes: readonly PlayMapNode[],
  clearedNodeIds: ReadonlySet<string>,
  isPremiumMember: boolean,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): Extract<DefenseTrainingGuidance, { kind: 'openDefense' }> | null => {
  const layout = buildPlayDescentLayout(blocks, nodes, tier);
  const frontierId = findFrontierNodeId(layout.blocks, clearedNodeIds, isPremiumMember);
  if (!frontierId) {
    return null;
  }

  const frontierNode = nodes.find((node) => node.id === frontierId);
  if (!frontierNode) {
    return null;
  }

  if (
    isPlayMapProgressionGate(frontierNode)
    && !clearedNodeIds.has(frontierId)
    && isPlayDescentNodeUnlocked(frontierId, layout.blocks, clearedNodeIds, isPremiumMember)
  ) {
    return {
      kind: 'openDefense',
      tier,
      nodeId: frontierId,
      nodeTitle: nodeDisplayTitle(frontierNode, isEnglishCopy, locale),
      reason: 'nextStage',
    };
  }

  return null;
};

const resolveTutorialGuidance = (
  tutorial: PlayMapNode,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): Extract<DefenseTrainingGuidance, { kind: 'openDefense' }> => ({
  kind: 'openDefense',
  tier: DEFENSE_PLAY_TIER,
  nodeId: tutorial.id,
  nodeTitle: nodeDisplayTitle(tutorial, isEnglishCopy, locale),
  reason: 'tutorial',
});

export function resolveDefenseTrainingGuidance(
  input: ResolveDefenseTrainingGuidanceInput,
): DefenseTrainingGuidance {
  const {
    isPremiumMember,
    blocks,
    nodes,
    clearedNodeIds,
    isEnglishCopy = false,
    locale,
  } = input;

  if (blocks.length === 0 || nodes.length === 0) {
    return { kind: 'none' };
  }

  const tutorial = findDefenseTutorialNode(blocks, nodes);
  const tutorialCleared = tutorial != null && clearedNodeIds.has(tutorial.id);
  const floor = sortedTierBlocks(blocks, DEFENSE_PLAY_TIER)[0];

  if (tutorial && !tutorialCleared) {
    return resolveTutorialGuidance(tutorial, isEnglishCopy, locale);
  }

  if (!isPremiumMember) {
    if (floor) {
      const nextStage = findNextUnclearedStageInBlock(floor, nodes, clearedNodeIds);
      if (nextStage) {
        return {
          kind: 'openDefense',
          tier: DEFENSE_PLAY_TIER,
          nodeId: nextStage.id,
          nodeTitle: nodeDisplayTitle(nextStage, isEnglishCopy, locale),
          reason: 'nextStage',
        };
      }
    }

    if (floor && isBlockFullyCleared(floor, nodes, clearedNodeIds)) {
      return { kind: 'defenseBlockComplete' };
    }

    return { kind: 'openTraining' };
  }

  const frontierGuidance = resolvePlayableFrontier(
    DEFENSE_PLAY_TIER,
    blocks,
    nodes,
    clearedNodeIds,
    true,
    isEnglishCopy,
    locale,
  );
  if (frontierGuidance) {
    return frontierGuidance;
  }

  return { kind: 'openTraining' };
}

const findFirstStageInBlock = (
  block: PlayMapBlock,
  nodes: readonly PlayMapNode[],
): PlayMapNode | null => {
  const stages = nodes
    .filter((node) => node.blockId === block.id && node.nodeKind === 'stage')
    .sort((a, b) => a.sortOrder - b.sortOrder);
  return stages[0] ?? null;
};

/** 設定ノード終了直後は、全ステージクリア済みでもトレーニングへ送らず次のフレーズへ進める。 */
export function resolveDefenseTrainingGuidanceAfterTutorial(
  input: ResolveDefenseTrainingGuidanceInput,
): DefenseTrainingGuidance {
  const resolved = resolveDefenseTrainingGuidance(input);
  if (resolved.kind === 'openDefense' || resolved.kind === 'defenseBlockComplete') {
    return resolved;
  }

  const floor = sortedTierBlocks(input.blocks, DEFENSE_PLAY_TIER)[0];
  if (!floor) {
    return resolved;
  }

  const stage = findNextUnclearedStageInBlock(
    floor,
    input.nodes,
    input.clearedNodeIds,
  ) ?? findFirstStageInBlock(floor, input.nodes);
  if (!stage) {
    return resolved;
  }

  return {
    kind: 'openDefense',
    tier: DEFENSE_PLAY_TIER,
    nodeId: stage.id,
    nodeTitle: nodeDisplayTitle(stage, input.isEnglishCopy ?? false, input.locale),
    reason: 'nextStage',
  };
}

export function buildDefenseNodeHash(nodeId: string): string {
  return `#phrase-defense?nodeId=${encodeURIComponent(nodeId)}`;
}

export const TRAINING_ROUTE_HASH = '#training';

export function defenseBlockCompleteTrialLabel(isEnglishCopy: boolean): string {
  return isEnglishCopy ? 'Unlock the next tier with Premium' : 'プレミアムで続きをプレイ';
}

export function defenseBlockCompleteTrainingLabel(isEnglishCopy: boolean): string {
  return isEnglishCopy ? 'Try Training' : 'トレーニングを試す';
}

export function defenseBlockCompleteBodyCopy(isEnglishCopy: boolean): string {
  return isEnglishCopy
    ? 'You cleared Floor 1. Floor 2 and later stages unlock with Premium.'
    : '第1階層をクリアしました。第2階層と先のステージはプレミアムで解放できます。';
}

const guidanceUsesNonJapaneseCopy = (locale: AppLocale): boolean => locale !== 'ja';

export function defenseGuidancePrimaryLabel(
  guidance: Extract<DefenseTrainingGuidance, { kind: 'openDefense' }>,
  locale: AppLocale,
): string {
  const isEnglishCopy = guidanceUsesNonJapaneseCopy(locale);
  if (guidance.reason === 'tutorial') {
    return isEnglishCopy ? 'Start first-time setup' : 'はじめての設定を始める';
  }
  return isEnglishCopy ? 'Continue Phrase Defense' : 'フレーズディフェンスを続ける';
}

/** 通常ステージのクリアリザルト専用。次ステージがあるときだけ表示する。 */
export function defenseResultNextStepLabel(
  guidance: DefenseTrainingGuidance,
  isEnglishCopy: boolean,
): string | null {
  if (guidance.kind === 'openDefense' && guidance.reason === 'nextStage') {
    return isEnglishCopy ? 'Next stage' : '次のステージ';
  }
  return null;
}

export function trainingGuidancePrimaryLabel(
  locale: AppLocale,
  todayStreakUpdated: boolean,
): string {
  const isEnglishCopy = guidanceUsesNonJapaneseCopy(locale);
  if (todayStreakUpdated) {
    return isEnglishCopy ? 'Go to Training' : 'トレーニングへ';
  }
  return isEnglishCopy ? "Update today's streak" : '今日の連続記録を更新';
}

export function defenseGuidanceBodyCopy(
  guidance: DefenseTrainingGuidance,
  locale: AppLocale,
  todayStreakUpdated = false,
): string | null {
  const isEnglishCopy = guidanceUsesNonJapaneseCopy(locale);
  if (guidance.kind === 'openDefense') {
    const quotedTitle = isEnglishCopy
      ? `"${guidance.nodeTitle}"`
      : `「${guidance.nodeTitle}」`;
    if (guidance.reason === 'tutorial') {
      return isEnglishCopy
        ? `Set up your input with ${quotedTitle}.`
        : `${quotedTitle}で入力設定を行いましょう。`;
    }
    return isEnglishCopy
      ? `Next up: ${quotedTitle}`
      : `次は${quotedTitle}です。`;
  }
  if (guidance.kind === 'defenseBlockComplete') {
    return defenseBlockCompleteBodyCopy(isEnglishCopy);
  }
  if (guidance.kind === 'openTraining') {
    if (todayStreakUpdated) {
      return isEnglishCopy
        ? "Today's streak is already updated. Keep building skills in Training."
        : '今日の連続記録は更新済みです。さらにトレーニングでスキルを伸ばしましょう。';
    }
    return isEnglishCopy
      ? "Today's training streak is not updated yet. Play Training to keep it going."
      : '今日の連続記録はまだ更新されていません。トレーニングで更新しましょう。';
  }
  return null;
}
