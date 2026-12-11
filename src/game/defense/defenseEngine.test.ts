import {
  DEFENSE_DAMAGE_UNIT,
  DEFENSE_FIREBALL_SPAWN_DELAY_SEC,
  DEFENSE_WAVE_ROSTERS,
  getDefenseEnemyCenterY,
  resolveDefenseEnemyStats,
} from '@/game/defense/defenseEnemyConfig';
import {
  chargeDefenseSp,
  DEFENSE_CALL_RESPONSE_INITIAL_ENEMY_X,
  KNOCKBACK_IMPULSE,
  performDefenseSlash,
  spawnCallResponseInitialEnemy,
  spawnDefenseFireball,
  spawnEnemyIfDue,
  tickDefenseSimulation,
  updateDefenseEnemies,
  updateDefenseFireballs,
} from '@/game/defense/defenseEngine';
import {
  createDefenseRuntime,
  DEFENSE_NO_IMPACT,
  DEFENSE_NO_SLASH,
  DEFENSE_PLAYER_X,
  DEFENSE_SPAWN_X,
} from '@/game/defense/defenseTypes';
import type { DefenseDifficulty } from '@/game/defense/defenseTypes';

const easyDifficulty: DefenseDifficulty = {
  level: 1,
  enemyHp: 1,
  spawnIntervalSec: 0.5,
  maxEnemies: 3,
  enemySpeedPxPerSec: 200,
  enemyDamage: 1,
  attackIntervalSec: 1,
  attackRangePx: 48,
};

const applyGoblinStats = (
  enemy: NonNullable<ReturnType<typeof createDefenseRuntime>['enemies'][number]>,
): void => {
  const resolved = resolveDefenseEnemyStats('goblin', easyDifficulty);
  enemy.speedPxPerSec = resolved.speedPxPerSec;
  enemy.damage = resolved.damage;
  enemy.attackIntervalSec = resolved.attackIntervalSec;
  enemy.attackRangePx = resolved.attackRangePx;
  enemy.knockbackMult = resolved.knockbackMult;
};

describe('defenseEngine', () => {
  it('spawns enemy on ground line after interval', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    spawnEnemyIfDue(runtime, easyDifficulty, 0.6);
    expect(runtime.activeEnemyCount).toBe(1);
    expect(runtime.enemies[0]?.active).toBe(true);
    expect(runtime.enemies[0]?.x).toBeCloseTo(DEFENSE_SPAWN_X);
    expect(runtime.enemies[0]?.y).toBeCloseTo(getDefenseEnemyCenterY('slime'));
  });

  it('spawns wave roster enemies in performance mode', () => {
    const runtime = createDefenseRuntime(5, 120, 8);
    const wave1 = DEFENSE_WAVE_ROSTERS[0];
    if (!wave1) throw new Error('missing wave roster');

    for (let i = 0; i < wave1.length; i += 1) {
      spawnEnemyIfDue(runtime, easyDifficulty, 0.6);
      expect(runtime.enemies[i]?.type).toBe(wave1[i]);
    }
    expect(runtime.waveIndex).toBe(0);
  });

  it('practice mode uses wave 1 roster without wave changes', () => {
    const runtime = createDefenseRuntime(5, 120, 12, true);
    const wave1 = DEFENSE_WAVE_ROSTERS[0];
    if (!wave1) throw new Error('missing wave roster');
    for (let i = 0; i < 3; i += 1) {
      spawnEnemyIfDue(runtime, easyDifficulty, 0.6);
      expect(runtime.enemies[i]?.type).toBe(wave1[i]);
    }
    expect(runtime.waveIndex).toBe(0);
    expect(runtime.waveSpawnCount).toBe(0);
  });

  it('practice mode stays playing after survive seconds', () => {
    const runtime = createDefenseRuntime(5, 2, 3, true);
    tickDefenseSimulation(runtime, easyDifficulty, 2.1);
    expect(runtime.result).toBe('playing');
    expect(runtime.elapsedSec).toBeGreaterThanOrEqual(2);
  });

  it('moves enemy on x axis only toward player', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_PLAYER_X + 120;
    enemy.y = getDefenseEnemyCenterY('goblin');
    applyGoblinStats(enemy);
    runtime.activeEnemyCount = 1;

    updateDefenseEnemies(runtime, 0.1);
    expect(enemy.x).toBeLessThan(DEFENSE_PLAYER_X + 120);
    expect(enemy.y).toBeCloseTo(getDefenseEnemyCenterY('goblin'));
    expect(enemy.moving).toBe(true);
  });

  it('applies damage at attack peak and records impact', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.x = DEFENSE_PLAYER_X + 40;
    enemy.y = getDefenseEnemyCenterY('goblin');
    applyGoblinStats(enemy);
    enemy.lastAttackAt = 1.0;
    enemy.attackHitPending = true;
    runtime.elapsedSec = 1.19;
    runtime.activeEnemyCount = 1;

    updateDefenseEnemies(runtime, 0);
    expect(runtime.playerHp).toBe(4);
    expect(runtime.impactAt).toBeCloseTo(1.19);
    expect(runtime.impactX).toBeCloseTo(DEFENSE_PLAYER_X);
    expect(enemy.attackHitPending).toBe(false);
  });

  it('does not damage before attack peak', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.x = DEFENSE_PLAYER_X + 40;
    enemy.y = getDefenseEnemyCenterY('goblin');
    applyGoblinStats(enemy);
    enemy.lastAttackAt = 1.0;
    enemy.attackHitPending = true;
    runtime.elapsedSec = 1.1;
    runtime.activeEnemyCount = 1;

    updateDefenseEnemies(runtime, 0);
    expect(runtime.playerHp).toBe(5);
    expect(runtime.impactAt).toBe(DEFENSE_NO_IMPACT);
  });

  it('slash instantly damages far enemy and applies knockback with type multiplier', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_SPAWN_X;
    enemy.y = getDefenseEnemyCenterY('goblin');
    enemy.hp = 2 * DEFENSE_DAMAGE_UNIT;
    applyGoblinStats(enemy);
    runtime.activeEnemyCount = 1;

    const slashed = performDefenseSlash(runtime, 0.5);
    expect(slashed).toBe(true);
    expect(enemy.hp).toBe(DEFENSE_DAMAGE_UNIT);
    expect(enemy.knockbackVx).toBeCloseTo(KNOCKBACK_IMPULSE);
    expect(runtime.slashAt).toBe(0);
    expect(runtime.guardPoseUntilSec).toBeCloseTo(0.5);
    expect(runtime.slashToX).toBeCloseTo(DEFENSE_SPAWN_X);
    expect(runtime.slashY).toBeCloseTo(getDefenseEnemyCenterY('goblin'));
    expect(runtime.slashTargetType).toBe('goblin');
    expect(runtime.damagePopups[0]?.targetType).toBe('goblin');
  });

  it('slash hits frontmost enemy by min x, not euclidean nearest', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const front = runtime.enemies[0];
    const back = runtime.enemies[1];
    if (!front || !back) throw new Error('missing enemy slots');

    front.active = true;
    front.type = 'goblin';
    front.x = DEFENSE_PLAYER_X + 80;
    front.y = getDefenseEnemyCenterY('goblin');
    front.hp = 2 * DEFENSE_DAMAGE_UNIT;
    applyGoblinStats(front);

    back.active = true;
    back.type = 'bat';
    back.x = DEFENSE_PLAYER_X + 200;
    back.y = getDefenseEnemyCenterY('bat');
    back.hp = 2 * DEFENSE_DAMAGE_UNIT;
    const batStats = resolveDefenseEnemyStats('bat', easyDifficulty);
    back.speedPxPerSec = batStats.speedPxPerSec;
    back.damage = batStats.damage;
    back.attackIntervalSec = batStats.attackIntervalSec;
    back.attackRangePx = batStats.attackRangePx;
    back.knockbackMult = batStats.knockbackMult;

    runtime.activeEnemyCount = 2;

    performDefenseSlash(runtime);

    expect(front.hp).toBe(DEFENSE_DAMAGE_UNIT);
    expect(back.hp).toBe(2 * DEFENSE_DAMAGE_UNIT);
    expect(runtime.slashToX).toBeCloseTo(front.x);
  });

  it('slash defeats enemy with 1 hp immediately', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_PLAYER_X + 100;
    enemy.y = getDefenseEnemyCenterY('goblin');
    enemy.hp = DEFENSE_DAMAGE_UNIT;
    applyGoblinStats(enemy);
    runtime.activeEnemyCount = 1;

    performDefenseSlash(runtime);

    expect(enemy.active).toBe(false);
    expect(runtime.enemiesDefeated).toBe(1);
    expect(runtime.activeEnemyCount).toBe(0);
  });

  it('returns false when no enemies and leaves slashAt unchanged', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const slashed = performDefenseSlash(runtime);
    expect(slashed).toBe(false);
    expect(runtime.slashAt).toBe(DEFENSE_NO_SLASH);
  });

  it('slash cancels pending enemy attack before peak', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_PLAYER_X + 40;
    enemy.y = getDefenseEnemyCenterY('goblin');
    applyGoblinStats(enemy);
    enemy.lastAttackAt = 1.0;
    enemy.attackHitPending = true;
    runtime.elapsedSec = 1.1;
    runtime.activeEnemyCount = 1;

    performDefenseSlash(runtime);
    expect(enemy.attackHitPending).toBe(false);

    updateDefenseEnemies(runtime, 0.1);
    expect(runtime.playerHp).toBe(5);
    expect(runtime.impactAt).toBe(DEFENSE_NO_IMPACT);
  });

  it('clear after survive seconds', () => {
    const runtime = createDefenseRuntime(5, 2, 3);
    tickDefenseSimulation(runtime, easyDifficulty, 2.1);
    expect(runtime.result).toBe('clear');
  });

  it('practice mode records impact without reducing player hp', () => {
    const runtime = createDefenseRuntime(5, 120, 3, true);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_PLAYER_X + 40;
    enemy.y = getDefenseEnemyCenterY('goblin');
    applyGoblinStats(enemy);
    enemy.lastAttackAt = 1.0;
    enemy.attackHitPending = true;
    runtime.elapsedSec = 1.19;
    runtime.activeEnemyCount = 1;

    updateDefenseEnemies(runtime, 0);
    expect(runtime.playerHp).toBe(5);
    expect(runtime.impactAt).toBeCloseTo(1.19);
    expect(enemy.attackHitPending).toBe(false);
  });

  it('advances wave index and spawns immediately on wave change', () => {
    const runtime = createDefenseRuntime(5, 120, 8);
    runtime.elapsedSec = 30;
    runtime.spawnTimerSec = 0;
    spawnEnemyIfDue(runtime, easyDifficulty, 0);
    expect(runtime.waveIndex).toBe(1);
    expect(runtime.waveSpawnCount).toBe(1);
    expect(runtime.activeEnemyCount).toBe(1);
  });

  it('knockback distance is frame-rate independent', () => {
    const simulateKnockback = (steps: number, totalSec: number): number => {
      const runtime = createDefenseRuntime(5, 120, 3);
      const enemy = runtime.enemies[0];
      if (!enemy) throw new Error('missing enemy slot');
      enemy.active = true;
      enemy.type = 'goblin';
      enemy.x = DEFENSE_PLAYER_X + 200;
      applyGoblinStats(enemy);
      enemy.speedPxPerSec = 0;
      enemy.knockbackVx = KNOCKBACK_IMPULSE;
      runtime.activeEnemyCount = 1;

      const dt = totalSec / steps;
      for (let i = 0; i < steps; i += 1) {
        updateDefenseEnemies(runtime, dt);
      }
      return enemy.x - (DEFENSE_PLAYER_X + 200);
    };

    const moved60Fps = simulateKnockback(60, 1);
    const moved120Fps = simulateKnockback(120, 1);

    expect(Math.abs(moved60Fps - moved120Fps)).toBeLessThan(2);
    expect(moved60Fps).toBeGreaterThan(80);
  });

  it('phrase mode wave 2 deals 100 slash damage in production mode', () => {
    const runtime = createDefenseRuntime(5, 120, 3, false, 'note');
    runtime.waveIndex = 1;
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_SPAWN_X;
    enemy.hp = 3 * DEFENSE_DAMAGE_UNIT;
    applyGoblinStats(enemy);
    runtime.activeEnemyCount = 1;

    performDefenseSlash(runtime);
    expect(enemy.hp).toBe(DEFENSE_DAMAGE_UNIT);
  });

  it('measure mode always deals base slash damage regardless of wave', () => {
    const runtime = createDefenseRuntime(5, 120, 3, false, 'measure');
    runtime.waveIndex = 2;
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_SPAWN_X;
    enemy.hp = 3 * DEFENSE_DAMAGE_UNIT;
    applyGoblinStats(enemy);
    runtime.activeEnemyCount = 1;

    performDefenseSlash(runtime);
    expect(enemy.hp).toBe(2 * DEFENSE_DAMAGE_UNIT);
  });

  it('records hit flash and damage popup on phrase slash', () => {
    const runtime = createDefenseRuntime(5, 120, 3, false, 'note');
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_SPAWN_X;
    enemy.hp = 2 * DEFENSE_DAMAGE_UNIT;
    applyGoblinStats(enemy);
    runtime.activeEnemyCount = 1;

    performDefenseSlash(runtime);
    expect(enemy.hitFlashAt).toBe(0);
    expect(runtime.damagePopups.some((p) => p.active && p.value === DEFENSE_DAMAGE_UNIT)).toBe(true);
  });

  it('charges SP, starts skill pose, and delays fireball spawn', () => {
    const runtime = createDefenseRuntime(5, 120, 3, false, 'note');
    for (let i = 0; i < 4; i += 1) {
      expect(chargeDefenseSp(runtime)).toBe(false);
      expect(runtime.spGauge).toBe(i + 1);
    }
    expect(chargeDefenseSp(runtime)).toBe(true);
    expect(runtime.spGauge).toBe(0);
    expect(runtime.skillPoseStartSec).toBe(0);
    expect(runtime.fireballSpawnAtSec).toBeCloseTo(DEFENSE_FIREBALL_SPAWN_DELAY_SEC);
    expect(runtime.fireballs.some((fb) => fb.active)).toBe(false);

    tickDefenseSimulation(runtime, easyDifficulty, DEFENSE_FIREBALL_SPAWN_DELAY_SEC);
    expect(runtime.fireballs.some((fb) => fb.active)).toBe(true);
    expect(runtime.fireballSpawnAtSec).toBe(-1);
  });

  it('hits the crossed contact point even when a frame skips past the monster', () => {
    const runtime = createDefenseRuntime(5, 120, 1);
    const enemy = runtime.enemies[0]!;
    Object.assign(enemy, { active: true, type: 'wolf', x: runtime.playerX + 95, hp: 100 });
    spawnDefenseFireball(runtime);
    updateDefenseFireballs(runtime, 0.25);
    expect(enemy.active).toBe(false);
    expect(runtime.damagePopups[0]?.targetType).toBe('wolf');
  });

  it('fireball pierces with wave-scaled damage and can leave high-hp enemies alive', () => {
    const runtime = createDefenseRuntime(5, 120, 3, false, 'note');
    const front = runtime.enemies[0];
    const back = runtime.enemies[1];
    if (!front || !back) throw new Error('missing enemy slots');

    front.active = true;
    front.type = 'goblin';
    front.x = DEFENSE_PLAYER_X + 100;
    front.hp = 50;
    applyGoblinStats(front);

    back.active = true;
    back.type = 'golem';
    back.x = DEFENSE_PLAYER_X + 200;
    back.hp = 14 * DEFENSE_DAMAGE_UNIT;
    const golemStats = resolveDefenseEnemyStats('golem', easyDifficulty);
    back.speedPxPerSec = golemStats.speedPxPerSec;
    back.damage = golemStats.damage;
    back.knockbackMult = golemStats.knockbackMult;

    runtime.activeEnemyCount = 2;
    runtime.waveIndex = 3;
    spawnDefenseFireball(runtime);

    const fb = runtime.fireballs.find((f) => f.active);
    if (!fb) throw new Error('missing fireball');
    fb.x = DEFENSE_PLAYER_X + 100;

    updateDefenseFireballs(runtime, 0);
    expect(front.active).toBe(false);
    expect(back.active).toBe(true);
    expect(back.hp).toBe(14 * DEFENSE_DAMAGE_UNIT);

    fb.x = DEFENSE_PLAYER_X + 200;
    updateDefenseFireballs(runtime, 0);
    expect(back.active).toBe(true);
    expect(back.hp).toBe(14 * DEFENSE_DAMAGE_UNIT - 4 * 3 * DEFENSE_DAMAGE_UNIT);
    expect(back.knockbackVx).not.toBe(0);
  });

  it('fireball defeats low-hp enemies in one pierce hit', () => {
    const runtime = createDefenseRuntime(5, 120, 3, false, 'note');
    const front = runtime.enemies[0];
    const back = runtime.enemies[1];
    if (!front || !back) throw new Error('missing enemy slots');

    front.active = true;
    front.type = 'bat';
    front.x = DEFENSE_PLAYER_X + 100;
    front.hp = DEFENSE_DAMAGE_UNIT;
    const batStats = resolveDefenseEnemyStats('bat', easyDifficulty);
    front.speedPxPerSec = batStats.speedPxPerSec;
    front.knockbackMult = batStats.knockbackMult;

    back.active = true;
    back.type = 'slime';
    back.x = DEFENSE_PLAYER_X + 200;
    back.hp = DEFENSE_DAMAGE_UNIT;
    const slimeStats = resolveDefenseEnemyStats('slime', easyDifficulty);
    back.speedPxPerSec = slimeStats.speedPxPerSec;
    back.knockbackMult = slimeStats.knockbackMult;

    runtime.activeEnemyCount = 2;
    spawnDefenseFireball(runtime);

    const fb = runtime.fireballs.find((f) => f.active);
    if (!fb) throw new Error('missing fireball');
    fb.x = DEFENSE_PLAYER_X + 100;

    updateDefenseFireballs(runtime, 0);
    expect(front.active).toBe(false);

    fb.x = DEFENSE_PLAYER_X + 200;
    updateDefenseFireballs(runtime, 0);
    expect(back.active).toBe(false);
  });

  it('does not move or attack enemies while dancing or paused', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy');
    enemy.active = true;
    enemy.x = DEFENSE_PLAYER_X + 120;
    enemy.attackHitPending = true;
    runtime.activeEnemyCount = 1;

    runtime.enemyBehavior = 'dance';
    updateDefenseEnemies(runtime, 0.1);
    expect(enemy.x).toBeCloseTo(DEFENSE_PLAYER_X + 120);
    expect(enemy.moving).toBe(false);
    expect(enemy.attackHitPending).toBe(false);
  });

  it('does not advance spawn timer while enemies dance (call phase)', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.enemyBehavior = 'dance';
    runtime.spawnTimerSec = 0;
    spawnEnemyIfDue(runtime, easyDifficulty, 0.6);
    expect(runtime.spawnTimerSec).toBeCloseTo(0);
    expect(runtime.activeEnemyCount).toBe(0);
  });

  it('instant-spawns when call-response active and no enemies remain', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.callResponseActive = true;
    runtime.enemyBehavior = 'approach';
    runtime.spawnTimerSec = 0.1;
    spawnEnemyIfDue(runtime, easyDifficulty, 0);
    expect(runtime.activeEnemyCount).toBe(1);
    expect(runtime.spawnTimerSec).toBe(0);
  });

  it('places initial call-response enemy at mid-right', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.callResponseActive = true;
    spawnCallResponseInitialEnemy(runtime, easyDifficulty);
    expect(runtime.activeEnemyCount).toBe(1);
    expect(runtime.enemies[0]?.x).toBeCloseTo(DEFENSE_CALL_RESPONSE_INITIAL_ENEMY_X);
  });

  it('clears when enemies defeated reaches kill target', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.targetEnemiesDefeated = 1;
    runtime.callResponseActive = true;
    spawnCallResponseInitialEnemy(runtime, easyDifficulty);
    expect(performDefenseSlash(runtime)).toBe(true);
    expect(runtime.result).toBe('clear');
    expect(runtime.enemiesDefeated).toBe(1);
  });

  it('awaits endless choice when endless prompt is enabled', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.targetEnemiesDefeated = 1;
    runtime.callResponseActive = true;
    runtime.endlessPromptEnabled = true;
    spawnCallResponseInitialEnemy(runtime, easyDifficulty);
    expect(performDefenseSlash(runtime, 0, easyDifficulty)).toBe(true);
    expect(runtime.result).toBe('playing');
    expect(runtime.awaitingEndlessChoice).toBe(true);
    expect(runtime.enemiesDefeated).toBe(1);
  });

  it('awaits endless choice on non call-response kill clear when endless prompt is enabled', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.targetEnemiesDefeated = 1;
    runtime.callResponseActive = false;
    runtime.endlessPromptEnabled = true;
    runtime.spawnTimerSec = 0;
    spawnEnemyIfDue(runtime, easyDifficulty, 0);
    expect(runtime.activeEnemyCount).toBe(1);
    expect(performDefenseSlash(runtime, 0, easyDifficulty)).toBe(true);
    expect(runtime.result).toBe('playing');
    expect(runtime.awaitingEndlessChoice).toBe(true);
    expect(runtime.enemiesDefeated).toBe(1);
  });

  it('anti-whiff immediately spawns next enemy after C&R kill in the same frame', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.targetEnemiesDefeated = 5;
    runtime.callResponseActive = true;
    spawnCallResponseInitialEnemy(runtime, easyDifficulty);
    expect(runtime.activeEnemyCount).toBe(1);

    // First slash defeats enemy 1; next enemy spawns immediately so a second same-frame slash hits.
    expect(performDefenseSlash(runtime, 0, easyDifficulty)).toBe(true);
    expect(runtime.enemiesDefeated).toBe(1);
    expect(runtime.activeEnemyCount).toBe(1);
    expect(performDefenseSlash(runtime, 0, easyDifficulty)).toBe(true);
    expect(runtime.enemiesDefeated).toBe(2);
  });

  it('clears immediately when SP fireball reaches kill target', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.targetEnemiesDefeated = 1;
    runtime.callResponseActive = true;
    spawnCallResponseInitialEnemy(runtime, easyDifficulty);
    const enemy = runtime.enemies[0];
    if (enemy) {
      enemy.x = DEFENSE_PLAYER_X + 60;
      enemy.hp = DEFENSE_DAMAGE_UNIT;
    }
    expect(spawnDefenseFireball(runtime)).toBe(true);
    updateDefenseFireballs(runtime, 0.1);
    expect(runtime.enemiesDefeated).toBe(1);
    expect(runtime.result).toBe('clear');
  });

  it('advances wave index from KO progress in kill-clear mode', () => {
    const runtime = createDefenseRuntime(5, 120, 3);
    runtime.targetEnemiesDefeated = 40;
    runtime.enemiesDefeated = 10;
    runtime.enemyBehavior = 'pause';
    spawnEnemyIfDue(runtime, easyDifficulty, 0.016);
    expect(runtime.waveIndex).toBe(1);
  });

  it('does not timed-clear when kill-clear mode is active', () => {
    const runtime = createDefenseRuntime(5, 2, 3);
    runtime.targetEnemiesDefeated = 12;
    tickDefenseSimulation(runtime, easyDifficulty, 3);
    expect(runtime.result).toBe('playing');
  });

  it('weakReviewMode prevents HP damage and gameover on enemy hit', () => {
    const runtime = createDefenseRuntime(5, 2, 3, false, 'note', null, true);
    const enemy = runtime.enemies[0];
    if (!enemy) throw new Error('missing enemy slot');
    enemy.active = true;
    enemy.type = 'goblin';
    enemy.x = DEFENSE_PLAYER_X + 40;
    enemy.y = getDefenseEnemyCenterY('goblin');
    applyGoblinStats(enemy);
    enemy.damage = 5;
    enemy.lastAttackAt = 1.0;
    enemy.attackHitPending = true;
    runtime.elapsedSec = 1.19;
    runtime.activeEnemyCount = 1;

    updateDefenseEnemies(runtime, 0);
    expect(runtime.playerHp).toBe(5);
    expect(runtime.result).toBe('playing');
    expect(runtime.impactAt).toBeCloseTo(1.19);
    expect(enemy.attackHitPending).toBe(false);
  });

  it('weakReviewMode disables timed clear and kill clear / endless prompt', () => {
    const runtime = createDefenseRuntime(5, 2, 3, false, 'note', null, true);
    runtime.targetEnemiesDefeated = 1;
    runtime.endlessPromptEnabled = true;
    runtime.callResponseActive = true;
    spawnCallResponseInitialEnemy(runtime, easyDifficulty);

    expect(performDefenseSlash(runtime, 0, easyDifficulty)).toBe(true);
    expect(runtime.enemiesDefeated).toBe(1);
    expect(runtime.result).toBe('playing');
    expect(runtime.awaitingEndlessChoice).toBe(false);

    tickDefenseSimulation(runtime, easyDifficulty, 5);
    expect(runtime.result).toBe('playing');
    expect(runtime.waveIndex).toBe(0);
  });

});
