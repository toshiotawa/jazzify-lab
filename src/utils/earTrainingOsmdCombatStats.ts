import type { EarTrainingStage } from '@/types';

/** OSMD 本番バトル: 1周あたりのターゲット数に対する敵HP（2周×平均50） */
const OSMD_COMBAT_HP_PER_TARGET = 100;
/** 正解ヒットの期待ダメージ。`osmd_hp_passes` の HP はこれ × 周回数。 */
const OSMD_COMBAT_HIT_DAMAGE_AVG = 50;

/** 正解ターゲットごとの与ダメージ（ランダム範囲） */
const OSMD_COMBAT_HIT_DAMAGE_MIN = 40;
const OSMD_COMBAT_HIT_DAMAGE_MAX = 60;

/** 本番 OSMD の固定ミス被ダメ（player_hp は DB のみ作者指定） */
export const OSMD_COMBAT_MISS_DAMAGE = 20;

/** NULL / 1未満は現行式（ターゲット数 × 100）。1以上だけ周回数として使う。 */
export const resolveEarTrainingOsmdHpPasses = (
  stage: Pick<EarTrainingStage, 'osmd_hp_passes'> | null | undefined,
): number | null => {
  const raw = stage?.osmd_hp_passes;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return null;
  }
  const passes = Math.floor(raw);
  return passes >= 1 ? passes : null;
};

export const osmdEnemyMaxHpForTargetCount = (
  targetCountPerLoop: number,
  hpPasses: number | null = null,
): number => {
  const safe = Math.max(0, Math.floor(targetCountPerLoop));
  if (hpPasses == null || !Number.isFinite(hpPasses) || hpPasses < 1) {
    return safe * OSMD_COMBAT_HP_PER_TARGET;
  }
  return Math.round(safe * OSMD_COMBAT_HIT_DAMAGE_AVG * Math.floor(hpPasses));
};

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
