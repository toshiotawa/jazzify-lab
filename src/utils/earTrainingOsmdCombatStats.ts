import type { EarTrainingOsmdClearMode, EarTrainingStage } from '@/types';

/** OSMD 本番バトル: 1周あたりのターゲット数 N に対する敵HP（2周×平均50） */
const OSMD_COMBAT_HP_PER_TARGET = 100;
/** OSMD single_pass モード: 1周あたりのターゲット数 N に対する敵HP表示基準（1周×平均50） */
const OSMD_COMBAT_SINGLE_PASS_HP_PER_TARGET = 50;

/** 正解ターゲットごとの与ダメージ（ランダム範囲） */
const OSMD_COMBAT_HIT_DAMAGE_MIN = 40;
const OSMD_COMBAT_HIT_DAMAGE_MAX = 60;

/** 本番 OSMD の固定ミス被ダメ（player_hp は DB のみ作者指定） */
export const OSMD_COMBAT_MISS_DAMAGE = 20;

export const resolveEarTrainingOsmdClearMode = (
  stage: Pick<EarTrainingStage, 'osmd_clear_mode'> | null | undefined,
): EarTrainingOsmdClearMode => (
  stage?.osmd_clear_mode === 'single_pass' ? 'single_pass' : 'hp'
);

export const osmdEnemyMaxHpForTargetCount = (
  targetCountPerLoop: number,
  clearMode: EarTrainingOsmdClearMode = 'hp',
): number => {
  const safe = Math.max(0, Math.floor(targetCountPerLoop));
  const hpPerTarget = clearMode === 'single_pass'
    ? OSMD_COMBAT_SINGLE_PASS_HP_PER_TARGET
    : OSMD_COMBAT_HP_PER_TARGET;
  return safe * hpPerTarget;
};

/**
 * ヒット後の次敵 HP。
 * `single_pass` では与ダメージ乱数の上振れで最終フレーズ途中に終了しないよう 1 以上を保ち、
 * 最終フレーズ完了時に 0 にしてステージクリアへ遷移させる。
 */
export const resolveOsmdNextEnemyHpAfterHit = (
  currentEnemyHp: number,
  damage: number,
  clearMode: EarTrainingOsmdClearMode = 'hp',
): number => {
  const safeCurrent = Math.max(0, currentEnemyHp);
  if (damage <= 0 || safeCurrent <= 0) {
    return safeCurrent;
  }
  const next = Math.max(0, safeCurrent - damage);
  if (clearMode === 'single_pass') {
    return Math.max(1, next);
  }
  return next;
};

export interface ShouldClearOsmdOnPhraseEndParams {
  readonly clearMode: EarTrainingOsmdClearMode;
  readonly phraseIndex: number;
  readonly totalPhrases: number;
  readonly practiceMode: boolean;
  readonly hasTutorial: boolean;
  readonly playerHp: number;
}

export const shouldClearOsmdOnPhraseEnd = (
  params: ShouldClearOsmdOnPhraseEndParams,
): boolean => (
  params.clearMode === 'single_pass'
  && !params.practiceMode
  && !params.hasTutorial
  && params.playerHp > 0
  && params.totalPhrases > 0
  && params.phraseIndex >= params.totalPhrases - 1
);

/** チュートリアル以外の chord_osmd 本番でランタイム自動戦闘値を使う */
export const usesEarTrainingOsmdAutoCombatStats = (
  stage: Pick<EarTrainingStage, 'mode'>,
  hasTutorial: boolean,
): boolean => stage.mode === 'chord_osmd' && !hasTutorial;

/** 正解1ヒット分の与ダメージ。`rng` はテスト用差し替え（既定は Math.random）。 */
export const rollOsmdHitDamage = (rng: () => number = Math.random): number => {
  const span = OSMD_COMBAT_HIT_DAMAGE_MAX - OSMD_COMBAT_HIT_DAMAGE_MIN + 1;
  const roll = Math.floor(rng() * span) + OSMD_COMBAT_HIT_DAMAGE_MIN;
  return Math.min(
    OSMD_COMBAT_HIT_DAMAGE_MAX,
    Math.max(OSMD_COMBAT_HIT_DAMAGE_MIN, roll),
  );
};
