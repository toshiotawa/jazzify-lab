import { describe, it, expect } from 'vitest';
import { createDefenseRuntime, type DefenseDifficulty } from './defenseTypes';
import { performDefenseSlash, spawnCallResponseInitialEnemy, tickDefenseSimulation } from './defenseEngine';

const diff: DefenseDifficulty = {
  level:1, enemyHp:1, spawnIntervalSec:0.5, maxEnemies:3,
  enemySpeedPxPerSec:0, enemyDamage:1, attackIntervalSec:1, attackRangePx:0
};
describe('coverage clear mode', () => {
  it('keeps play and enemy spawning active past the KO target and timer', () => {
    const rt=createDefenseRuntime(5,1,3);
    rt.coverageClearOnly=true; rt.targetEnemiesDefeated=1; rt.callResponseActive=true;
    spawnCallResponseInitialEnemy(rt,diff);
    expect(performDefenseSlash(rt,0,diff)).toBe(true);
    expect(rt.enemiesDefeated).toBe(1);
    expect(rt.result).toBe('playing');
    expect(rt.awaitingEndlessChoice).toBe(false);
    tickDefenseSimulation(rt,diff,2);
    expect(performDefenseSlash(rt,0,diff)).toBe(true);
    expect(rt.enemiesDefeated).toBeGreaterThan(rt.targetEnemiesDefeated);
    expect(rt.result).toBe('playing');
    expect(rt.awaitingEndlessChoice).toBe(false);
  });
  it('retains legacy kill clear', () => {
    const rt=createDefenseRuntime(5,100,3);
    rt.targetEnemiesDefeated=1; rt.callResponseActive=true;
    spawnCallResponseInitialEnemy(rt,diff);
    expect(performDefenseSlash(rt,0,diff)).toBe(true);
    expect(rt.result).toBe('clear');
  });
  it('retains legacy timed clear', () => {
    const rt=createDefenseRuntime(5,1,3);
    tickDefenseSimulation(rt,diff,2);
    expect(rt.result).toBe('clear');
  });
});
