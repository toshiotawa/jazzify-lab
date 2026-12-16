/**
 * Defense mode combat simulation (pure functions, mutable runtime).
 */
import { getDefenseWaveIndexFromKillProgress } from '@/game/defense/defenseEnemyConfig';
import {
  DEFENSE_ATTACK_LUNGE_SEC,
  DEFENSE_DAMAGE_POPUP_SEC,
  DEFENSE_FIREBALL_HIT_RADIUS,
  DEFENSE_FIREBALL_KNOCKBACK_MULT,
  DEFENSE_FIREBALL_SPAWN_DELAY_SEC,
  DEFENSE_FIREBALL_SPEED_PX,
  getDefenseFireballDamage,
  DEFENSE_GROUND_Y,
  DEFENSE_HIT_FLASH_SEC,
  DEFENSE_SP_MAX,
  getDefenseEnemyCenterY,
  getDefenseSlashDamage,
  getDefenseWaveHpMult,
  getDefenseWaveIndex,
  getDefenseWaveSpawnIntervalMult,
  pickDefenseWaveEnemyType,
  resolveDefenseEnemyStats,
} from '@/game/defense/defenseEnemyConfig';
import type {
  DefenseDifficulty,
  DefenseEnemy,
  DefenseEnemyType,
  DefenseRuntime,
} from '@/game/defense/defenseTypes';
import {
  DEFENSE_MAP_WIDTH,
  DEFENSE_NO_HIT_FLASH,
  DEFENSE_NO_PENDING_FIREBALL,
  DEFENSE_PLAYER_X,
  DEFENSE_SPAWN_X,
} from '@/game/defense/defenseTypes';

const KNOCKBACK_DECAY_TAU_SEC = 0.3;
export const KNOCKBACK_IMPULSE = 320;
const ATTACK_HIT_PHASE = DEFENSE_ATTACK_LUNGE_SEC * 0.5;
const KNOCKBACK_STOP_VX = 0.5;
const FIREBALL_SPAWN_OFFSET_X = 40;
const FIREBALL_SPAWN_OFFSET_Y = 40;
const FIREBALL_DESPAWN_X = DEFENSE_MAP_WIDTH + 40;

const isWaveScaling = (runtime: DefenseRuntime): boolean => (
  runtime.attackTrigger === 'note'
);

const isPhraseMode = (runtime: DefenseRuntime): boolean => (
  runtime.attackTrigger === 'note'
);

const findInactiveEnemySlot = (runtime: DefenseRuntime): DefenseEnemy | null => {
  for (const enemy of runtime.enemies) {
    if (!enemy.active) return enemy;
  }
  return null;
};

const getSpawnIntervalSec = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
): number => {
  let interval: number;
  if (!isWaveScaling(runtime)) {
    interval = difficulty.spawnIntervalSec;
  } else {
    interval = difficulty.spawnIntervalSec * getDefenseWaveSpawnIntervalMult(runtime.waveIndex);
  }
  if (runtime.endlessMode && runtime.endlessSpawnMult > 0) {
    return interval / runtime.endlessSpawnMult;
  }
  return interval;
};

const applyResolvedStatsToEnemy = (
  enemy: DefenseEnemy,
  type: DefenseEnemyType,
  difficulty: DefenseDifficulty,
  runtime: DefenseRuntime,
): void => {
  const hpMult = isWaveScaling(runtime) ? getDefenseWaveHpMult(runtime.waveIndex) : 1;
  const resolved = resolveDefenseEnemyStats(type, difficulty, hpMult);
  const endlessSpeedMult = runtime.endlessMode ? runtime.endlessSpeedMult : 1;
  const endlessHpMult = runtime.endlessMode ? runtime.endlessHpMult : 1;
  enemy.type = type;
  enemy.hp = Math.max(1, Math.ceil(resolved.hp * endlessHpMult));
  enemy.maxHp = enemy.hp;
  enemy.speedPxPerSec = resolved.speedPxPerSec * endlessSpeedMult;
  enemy.damage = resolved.damage;
  enemy.attackIntervalSec = resolved.attackIntervalSec;
  enemy.attackRangePx = resolved.attackRangePx;
  enemy.knockbackMult = resolved.knockbackMult;
};

const isEnemyKillClearMode = (runtime: DefenseRuntime): boolean => (
  !runtime.practiceMode
  && !runtime.weakReviewMode
  && runtime.tutorial == null
  && runtime.targetEnemiesDefeated > 0
);

export const DEFENSE_ENDLESS_WAVE_INDEX = 3;

const syncKillClearWaveState = (
  runtime: DefenseRuntime,
  spawnIntervalSec: number,
): void => {
  if (runtime.practiceMode || runtime.weakReviewMode) return;
  if (runtime.endlessMode) {
    if (runtime.waveIndex !== DEFENSE_ENDLESS_WAVE_INDEX) {
      runtime.waveIndex = DEFENSE_ENDLESS_WAVE_INDEX;
      runtime.waveSpawnCount = 0;
      runtime.waveStartedAt = runtime.elapsedSec;
      runtime.spawnTimerSec = spawnIntervalSec;
    }
    return;
  }
  const nextWaveIndex = getDefenseWaveIndexFromKillProgress(
    runtime.enemiesDefeated,
    runtime.targetEnemiesDefeated,
  );
  if (nextWaveIndex === runtime.waveIndex) return;
  runtime.waveIndex = nextWaveIndex;
  runtime.waveSpawnCount = 0;
  runtime.waveStartedAt = runtime.elapsedSec;
  runtime.spawnTimerSec = spawnIntervalSec;
};

const syncWaveState = (
  runtime: DefenseRuntime,
  spawnIntervalSec: number,
): void => {
  if (runtime.practiceMode || runtime.weakReviewMode) return;

  const nextWaveIndex = getDefenseWaveIndex(runtime.elapsedSec, runtime.surviveSeconds);
  if (nextWaveIndex === runtime.waveIndex) return;

  runtime.waveIndex = nextWaveIndex;
  runtime.waveSpawnCount = 0;
  runtime.waveStartedAt = runtime.elapsedSec;
  runtime.spawnTimerSec = spawnIntervalSec;
};

const pushDamagePopup = (
  runtime: DefenseRuntime,
  target: DefenseEnemy,
  value: number,
): void => {
  const popup = runtime.damagePopups[runtime.nextPopupIndex];
  if (!popup) return;
  popup.active = true;
  popup.targetType = target.type;
  popup.x = target.x;
  popup.y = target.y;
  popup.value = value;
  popup.spawnedAt = runtime.elapsedSec;
  runtime.nextPopupIndex = (runtime.nextPopupIndex + 1) % runtime.damagePopups.length;
};

const spawnInstantEnemyIfEmpty = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
): void => {
  if (runtime.tutorial != null) return;
  if (!runtime.callResponseActive && !isEnemyKillClearMode(runtime)) return;
  if (runtime.result !== 'playing' || runtime.awaitingEndlessChoice) return;
  if (runtime.activeEnemyCount > 0) return;
  if (runtime.activeEnemyCount >= getEffectiveMaxEnemies(runtime, difficulty)) return;

  const spawnIntervalSec = getSpawnIntervalSec(runtime, difficulty);
  if (isEnemyKillClearMode(runtime)) {
    syncKillClearWaveState(runtime, spawnIntervalSec);
  } else {
    syncWaveState(runtime, spawnIntervalSec);
  }

  const slot = findInactiveEnemySlot(runtime);
  if (!slot) return;

  const cumulative = isWaveScaling(runtime) && !runtime.practiceMode;
  const waveIndex = runtime.practiceMode ? 0 : runtime.waveIndex;
  const enemyType = pickDefenseWaveEnemyType(
    waveIndex,
    runtime.practiceMode ? runtime.nextEnemyIndex : runtime.waveSpawnCount,
    cumulative,
  );

  runtime.spawnTimerSec = 0;
  activateSpawnedEnemy(runtime, slot, enemyType, DEFENSE_SPAWN_X, difficulty);
};

const applyEnemyDamage = (
  runtime: DefenseRuntime,
  target: DefenseEnemy,
  damage: number,
  knockbackImpulse: number,
  showPopup: boolean,
  difficulty?: DefenseDifficulty,
): void => {
  target.attackHitPending = false;
  target.hp -= damage;
  target.hitFlashAt = runtime.elapsedSec;

  if (showPopup) {
    pushDamagePopup(runtime, target, damage);
  }

  const kbDx = target.x - runtime.playerX;
  target.knockbackVx = (kbDx >= 0 ? 1 : -1) * knockbackImpulse * target.knockbackMult;

  if (target.hp <= 0) {
    target.active = false;
    runtime.activeEnemyCount = Math.max(0, runtime.activeEnemyCount - 1);
    runtime.enemiesDefeated += 1;
    if (
      isEnemyKillClearMode(runtime)
      && !runtime.coverageClearOnly
      && !runtime.endlessMode
      && runtime.enemiesDefeated >= runtime.targetEnemiesDefeated
    ) {
      if (runtime.endlessPromptEnabled) {
        runtime.awaitingEndlessChoice = true;
      } else {
        runtime.result = 'clear';
      }
    } else if (difficulty != null) {
      spawnInstantEnemyIfEmpty(runtime, difficulty);
    }
  }
};

export const spawnDefenseFireball = (runtime: DefenseRuntime): boolean => {
  for (const fb of runtime.fireballs) {
    if (fb.active) continue;
    fb.active = true;
    fb.x = runtime.playerX + FIREBALL_SPAWN_OFFSET_X;
    fb.y = DEFENSE_GROUND_Y - FIREBALL_SPAWN_OFFSET_Y;
    fb.hitSlotMask = 0;
    return true;
  }
  return false;
};

export const chargeDefenseSp = (runtime: DefenseRuntime): boolean => {
  if (!isPhraseMode(runtime)) return false;
  runtime.spGauge += 1;
  if (runtime.spGauge < DEFENSE_SP_MAX) return false;
  runtime.spGauge = 0;
  runtime.skillPoseStartSec = runtime.elapsedSec;
  runtime.fireballSpawnAtSec = runtime.elapsedSec + DEFENSE_FIREBALL_SPAWN_DELAY_SEC;
  return true;
};

const spawnPendingFireball = (runtime: DefenseRuntime): void => {
  if (runtime.fireballSpawnAtSec < 0) return;
  if (runtime.elapsedSec + 1e-6 < runtime.fireballSpawnAtSec) return;
  runtime.fireballSpawnAtSec = DEFENSE_NO_PENDING_FIREBALL;
  spawnDefenseFireball(runtime);
};

export const updateDefenseFireballs = (
  runtime: DefenseRuntime,
  dt: number,
  difficulty?: DefenseDifficulty,
): void => {
  if (runtime.result !== 'playing' || runtime.awaitingEndlessChoice) return;
  const showPopup = isPhraseMode(runtime);
  const scaling = isWaveScaling(runtime);
  const fireballDamage = getDefenseFireballDamage(runtime.waveIndex, scaling);
  const fireballKnockback = KNOCKBACK_IMPULSE * DEFENSE_FIREBALL_KNOCKBACK_MULT;

  for (const fb of runtime.fireballs) {
    if (!fb.active) continue;

    const hitFrom = fb.x - DEFENSE_FIREBALL_HIT_RADIUS;
    fb.x += DEFENSE_FIREBALL_SPEED_PX * dt;
    const hitTo = fb.x + DEFENSE_FIREBALL_HIT_RADIUS;

    for (const enemy of runtime.enemies) {
      if (!enemy.active) continue;
      const slotBit = 1 << enemy.slotIndex;
      if ((fb.hitSlotMask & slotBit) !== 0) continue;
      if (enemy.x < hitFrom || enemy.x > hitTo) continue;

      fb.hitSlotMask |= slotBit;
      applyEnemyDamage(
        runtime,
        enemy,
        fireballDamage,
        fireballKnockback,
        showPopup,
        difficulty,
      );
      if (runtime.result !== 'playing' || runtime.awaitingEndlessChoice) {
        return;
      }
    }

    if (fb.x > FIREBALL_DESPAWN_X) {
      fb.active = false;
    }
  }
};

export const updateDefensePopups = (runtime: DefenseRuntime): void => {
  for (const popup of runtime.damagePopups) {
    if (!popup.active) continue;
    if (runtime.elapsedSec - popup.spawnedAt > DEFENSE_DAMAGE_POPUP_SEC) {
      popup.active = false;
    }
  }
};

const getEffectiveMaxEnemies = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
): number => {
  const tutorialMax = runtime.tutorial?.maxEnemies;
  if (tutorialMax !== undefined) {
    return tutorialMax;
  }
  return difficulty.maxEnemies;
};

const TUTORIAL_INITIAL_ENEMY_X = [420, 560] as const;

export const DEFENSE_CALL_RESPONSE_INITIAL_ENEMY_X = 640;

const activateSpawnedEnemy = (
  runtime: DefenseRuntime,
  slot: DefenseEnemy,
  enemyType: DefenseEnemyType,
  spawnX: number,
  difficulty: DefenseDifficulty,
): void => {
  slot.active = true;
  slot.x = spawnX;
  slot.y = getDefenseEnemyCenterY(enemyType);
  slot.knockbackVx = 0;
  slot.lastAttackAt = 0;
  slot.moving = false;
  slot.attackHitPending = false;
  slot.hitFlashAt = DEFENSE_NO_HIT_FLASH;
  applyResolvedStatsToEnemy(slot, enemyType, difficulty, runtime);
  runtime.nextEnemyIndex += 1;
  if (!runtime.practiceMode) {
    runtime.waveSpawnCount += 1;
  }
  runtime.activeEnemyCount += 1;
};

/** One enemy on field when call-and-response performance starts (non-tutorial). */
export const spawnCallResponseInitialEnemy = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
): void => {
  if (!runtime.callResponseActive || runtime.tutorial != null) return;
  if (runtime.activeEnemyCount > 0) return;

  const slot = findInactiveEnemySlot(runtime);
  if (!slot) return;

  const cumulative = isWaveScaling(runtime) && !runtime.practiceMode;
  const waveIndex = runtime.practiceMode ? 0 : runtime.waveIndex;
  const enemyType = pickDefenseWaveEnemyType(waveIndex, 0, cumulative);
  activateSpawnedEnemy(
    runtime,
    slot,
    enemyType,
    DEFENSE_CALL_RESPONSE_INITIAL_ENEMY_X,
    difficulty,
  );
};

/** Place visible enemies at start for tutorial (no attacks). */
export const spawnTutorialInitialEnemies = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
): void => {
  if (!runtime.tutorial || runtime.activeEnemyCount > 0) return;

  TUTORIAL_INITIAL_ENEMY_X.forEach((x, index) => {
    if (runtime.activeEnemyCount >= getEffectiveMaxEnemies(runtime, difficulty)) return;
    const slot = findInactiveEnemySlot(runtime);
    if (!slot) return;

    const enemyType = pickDefenseWaveEnemyType(0, index, false);
    slot.active = true;
    slot.x = x;
    slot.y = getDefenseEnemyCenterY(enemyType);
    slot.knockbackVx = 0;
    slot.lastAttackAt = 0;
    slot.moving = false;
    slot.attackHitPending = false;
    slot.hitFlashAt = DEFENSE_NO_HIT_FLASH;
    applyResolvedStatsToEnemy(slot, enemyType, difficulty, runtime);
    runtime.nextEnemyIndex += 1;
    runtime.activeEnemyCount += 1;
  });
};

export const spawnEnemyIfDue = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
  dt: number,
): void => {
  if (runtime.result !== 'playing') return;

  const spawnIntervalSec = getSpawnIntervalSec(runtime, difficulty);
  if (isEnemyKillClearMode(runtime)) {
    syncKillClearWaveState(runtime, spawnIntervalSec);
  } else {
    syncWaveState(runtime, spawnIntervalSec);
  }

  if (runtime.enemyBehavior !== 'approach') {
    return;
  }

  if (runtime.activeEnemyCount >= getEffectiveMaxEnemies(runtime, difficulty)) return;

  const instantSpawn = (
    runtime.callResponseActive || isEnemyKillClearMode(runtime)
  ) && runtime.activeEnemyCount === 0;
  if (!instantSpawn) {
    runtime.spawnTimerSec += dt;
    if (runtime.spawnTimerSec < spawnIntervalSec) return;
    runtime.spawnTimerSec = 0;
  } else {
    runtime.spawnTimerSec = 0;
  }

  const slot = findInactiveEnemySlot(runtime);
  if (!slot) return;

  const cumulative = isWaveScaling(runtime) && !runtime.practiceMode;
  const waveIndex = runtime.practiceMode ? 0 : runtime.waveIndex;
  const enemyType = pickDefenseWaveEnemyType(
    waveIndex,
    runtime.practiceMode ? runtime.nextEnemyIndex : runtime.waveSpawnCount,
    cumulative,
  );

  activateSpawnedEnemy(runtime, slot, enemyType, DEFENSE_SPAWN_X, difficulty);
};

export const updateDefenseEnemies = (
  runtime: DefenseRuntime,
  dt: number,
): void => {
  if (runtime.result !== 'playing') return;

  for (const enemy of runtime.enemies) {
    if (!enemy.active) continue;

    if (runtime.enemyBehavior !== 'approach') {
      enemy.moving = false;
      enemy.attackHitPending = false;
      if (enemy.knockbackVx !== 0) {
        enemy.x += enemy.knockbackVx * dt;
        enemy.x = Math.min(DEFENSE_SPAWN_X, enemy.x);
        enemy.knockbackVx *= Math.exp(-dt / KNOCKBACK_DECAY_TAU_SEC);
        if (Math.abs(enemy.knockbackVx) < KNOCKBACK_STOP_VX) {
          enemy.knockbackVx = 0;
        }
      }
      continue;
    }

    const absDx = Math.abs(runtime.playerX - enemy.x);
    const inRange = absDx <= enemy.attackRangePx;
    const attackElapsed = runtime.elapsedSec - enemy.lastAttackAt;

    const enemyAttacksEnabled = runtime.tutorial
      ? runtime.tutorial.enemyAttackEnabled
      : true;

    if (enemy.attackHitPending && attackElapsed >= ATTACK_HIT_PHASE) {
      runtime.impactAt = runtime.elapsedSec;
      runtime.impactX = runtime.playerX;
      runtime.impactY = runtime.playerY;
      enemy.attackHitPending = false;
      if (enemyAttacksEnabled && !runtime.practiceMode && !runtime.weakReviewMode) {
        runtime.playerHp = Math.max(0, runtime.playerHp - enemy.damage);
        if (runtime.playerHp <= 0) {
          runtime.result = 'gameover';
        }
      }
    }

    const isLunging = enemy.attackHitPending
      || (enemy.lastAttackAt > 0 && attackElapsed < DEFENSE_ATTACK_LUNGE_SEC);

    if (!isLunging && !inRange) {
      const speed = enemy.speedPxPerSec * dt;
      if (enemy.x > runtime.playerX) {
        enemy.x -= speed;
      } else if (enemy.x < runtime.playerX) {
        enemy.x += speed;
      }
      enemy.moving = true;
    } else if (
      enemyAttacksEnabled
      && inRange
      && !enemy.attackHitPending
      && !isLunging
      && runtime.elapsedSec - enemy.lastAttackAt >= enemy.attackIntervalSec
    ) {
      enemy.lastAttackAt = runtime.elapsedSec;
      enemy.attackHitPending = true;
      enemy.moving = false;
    } else {
      enemy.moving = false;
    }

    if (enemy.knockbackVx !== 0) {
      enemy.x += enemy.knockbackVx * dt;
      enemy.x = Math.min(DEFENSE_SPAWN_X, enemy.x);
      enemy.knockbackVx *= Math.exp(-dt / KNOCKBACK_DECAY_TAU_SEC);
      if (Math.abs(enemy.knockbackVx) < KNOCKBACK_STOP_VX) {
        enemy.knockbackVx = 0;
      }
    }
  }
};

const findFrontmostActiveEnemy = (runtime: DefenseRuntime): DefenseEnemy | null => {
  let frontmost: DefenseEnemy | null = null;
  let minX = Number.POSITIVE_INFINITY;
  for (const enemy of runtime.enemies) {
    if (!enemy.active) continue;
    if (enemy.x < minX) {
      minX = enemy.x;
      frontmost = enemy;
    }
  }
  return frontmost;
};

const applySlashHit = (
  runtime: DefenseRuntime,
  target: DefenseEnemy,
  damage: number,
  difficulty?: DefenseDifficulty,
): void => {
  applyEnemyDamage(
    runtime,
    target,
    damage,
    KNOCKBACK_IMPULSE,
    isPhraseMode(runtime),
    difficulty,
  );

  runtime.slashAt = runtime.elapsedSec;
  runtime.slashFromX = runtime.playerX;
  runtime.slashToX = target.x;
  runtime.slashY = target.y;
  runtime.slashTargetType = target.type;
};

export const performDefenseSlash = (
  runtime: DefenseRuntime,
  guardPoseSec = 0,
  difficulty?: DefenseDifficulty,
): boolean => {
  if (runtime.result !== 'playing' || runtime.awaitingEndlessChoice) return false;
  const target = findFrontmostActiveEnemy(runtime);
  if (!target) return false;

  const damage = getDefenseSlashDamage(runtime.waveIndex, isWaveScaling(runtime));
  applySlashHit(runtime, target, damage, difficulty);
  if (guardPoseSec > 0) {
    runtime.guardPoseUntilSec = runtime.elapsedSec + guardPoseSec;
  }
  return true;
};

const isTimedClearEnabled = (runtime: DefenseRuntime): boolean => {
  if (runtime.coverageClearOnly) return false;
  if (isEnemyKillClearMode(runtime)) return false;
  if (runtime.practiceMode || runtime.weakReviewMode) return false;
  if (runtime.tutorial) return runtime.tutorial.timedClearEnabled;
  return true;
};

const tickDefenseTimer = (runtime: DefenseRuntime, dt: number): void => {
  if (runtime.result !== 'playing' || runtime.awaitingEndlessChoice) return;
  runtime.elapsedSec += dt;
  if (isTimedClearEnabled(runtime) && runtime.elapsedSec >= runtime.surviveSeconds) {
    runtime.result = 'clear';
  }
};

export const tickDefenseSimulation = (
  runtime: DefenseRuntime,
  difficulty: DefenseDifficulty,
  dt: number,
): void => {
  if (runtime.awaitingEndlessChoice) return;
  tickDefenseTimer(runtime, dt);
  spawnPendingFireball(runtime);
  spawnEnemyIfDue(runtime, difficulty, dt);
  updateDefenseEnemies(runtime, dt);
  updateDefenseFireballs(runtime, dt, difficulty);
  updateDefensePopups(runtime);
};
