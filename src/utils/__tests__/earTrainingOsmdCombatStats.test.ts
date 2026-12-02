import {
  osmdEnemyMaxHpForTargetCount,
  resolveEarTrainingOsmdClearMode,
  resolveOsmdNextEnemyHpAfterHit,
  rollOsmdHitDamage,
  shouldClearOsmdOnPhraseEnd,
} from '@/utils/earTrainingOsmdCombatStats';

const HIT_DAMAGE_MIN = 40;
const HIT_DAMAGE_MAX = 60;

describe('earTrainingOsmdCombatStats', () => {
  it('maps target count to enemy max HP (N × 100)', () => {
    expect(osmdEnemyMaxHpForTargetCount(10)).toBe(1000);
    expect(osmdEnemyMaxHpForTargetCount(0)).toBe(0);
    expect(osmdEnemyMaxHpForTargetCount(3.7)).toBe(300);
  });

  it('2 loops × expected average damage equals max HP per target', () => {
    const n = 12;
    const maxHp = osmdEnemyMaxHpForTargetCount(n);
    const perfectLoopDamage = n * 50;
    expect(perfectLoopDamage * 2).toBe(maxHp);
  });

  it('keeps the 2-pass HP scale unless clear mode is single_pass', () => {
    expect(resolveEarTrainingOsmdClearMode(undefined)).toBe('hp');
    expect(resolveEarTrainingOsmdClearMode({ osmd_clear_mode: null })).toBe('hp');
    expect(resolveEarTrainingOsmdClearMode({ osmd_clear_mode: 'hp' })).toBe('hp');
    expect(resolveEarTrainingOsmdClearMode({ osmd_clear_mode: 'single_pass' })).toBe('single_pass');
    expect(osmdEnemyMaxHpForTargetCount(12)).toBe(1200);
    expect(osmdEnemyMaxHpForTargetCount(12, 'single_pass')).toBe(600);
  });

  it('holds single_pass enemy HP at 1 until the last phrase ends', () => {
    expect(resolveOsmdNextEnemyHpAfterHit(40, 60, 'hp')).toBe(0);
    expect(resolveOsmdNextEnemyHpAfterHit(40, 60, 'single_pass')).toBe(1);
    expect(resolveOsmdNextEnemyHpAfterHit(200, 50, 'single_pass')).toBe(150);
    expect(shouldClearOsmdOnPhraseEnd({
      clearMode: 'single_pass',
      phraseIndex: 2,
      totalPhrases: 3,
      practiceMode: false,
      hasTutorial: false,
      playerHp: 80,
    })).toBe(true);
    expect(shouldClearOsmdOnPhraseEnd({
      clearMode: 'single_pass',
      phraseIndex: 1,
      totalPhrases: 3,
      practiceMode: false,
      hasTutorial: false,
      playerHp: 80,
    })).toBe(false);
    expect(shouldClearOsmdOnPhraseEnd({
      clearMode: 'hp',
      phraseIndex: 2,
      totalPhrases: 3,
      practiceMode: false,
      hasTutorial: false,
      playerHp: 80,
    })).toBe(false);
    expect(shouldClearOsmdOnPhraseEnd({
      clearMode: 'single_pass',
      phraseIndex: 0,
      totalPhrases: 1,
      practiceMode: true,
      hasTutorial: false,
      playerHp: 80,
    })).toBe(false);
  });

  it('rolls hit damage within 40..60', () => {
    expect(rollOsmdHitDamage(() => 0)).toBe(HIT_DAMAGE_MIN);
    expect(rollOsmdHitDamage(() => 0.999)).toBe(HIT_DAMAGE_MAX);
    for (let i = 0; i < 200; i += 1) {
      const d = rollOsmdHitDamage();
      expect(d).toBeGreaterThanOrEqual(HIT_DAMAGE_MIN);
      expect(d).toBeLessThanOrEqual(HIT_DAMAGE_MAX);
    }
  });
});
