import CoreGraphics
import Foundation

enum DefenseGameLoop {
    private static let spawnX: CGFloat = 760
    private static let tutorialInitialEnemyX: [CGFloat] = [420, 560]
    static let callResponseInitialEnemyX: CGFloat = 640
    private static let fireballDespawnX: CGFloat = 840
    private static let fireballSpawnOffsetX: CGFloat = 40
    private static let fireballSpawnOffsetY: CGFloat = 40
    private static let attackHitPhase = DefenseEnemyConfig.attackLungeSec * 0.5
    private static let knockbackStopVx: CGFloat = 0.5

    static func tick(
        runtime: inout DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition,
        deltaTime: TimeInterval
    ) {
        guard runtime.result == .playing, !runtime.awaitingEndlessChoice else { return }
        runtime.elapsedSec += deltaTime
        spawnPendingFireball(runtime: &runtime)
        if timedClearEnabled(runtime: runtime),
           !runtime.practiceMode,
           runtime.elapsedSec >= runtime.surviveSeconds {
            runtime.result = .clear
            return
        }

        spawnIfDue(runtime: &runtime, difficulty: difficulty, deltaTime: deltaTime)
        updateEnemies(runtime: &runtime, deltaTime: deltaTime)
        updateFireballs(runtime: &runtime, deltaTime: deltaTime, difficulty: difficulty)
        updatePopups(runtime: &runtime)
    }

    static func performSlash(
        runtime: inout DefenseRuntimeState,
        guardPoseSec: TimeInterval = 0,
        difficulty: DefenseDifficultyDefinition? = nil
    ) -> Bool {
        guard runtime.result == .playing, !runtime.awaitingEndlessChoice else { return false }
        guard let targetIndex = frontmostEnemyIndex(runtime: runtime) else { return false }

        let scaling = isWaveScaling(runtime)
        let damage = DefenseEnemyConfig.slashDamage(waveIndex: runtime.waveIndex, scaling: scaling)
        applyEnemyDamage(
            runtime: &runtime,
            enemyIndex: targetIndex,
            damage: damage,
            knockbackImpulse: DefenseEnemyConfig.knockbackImpulse,
            showPopup: isPhraseMode(runtime),
            difficulty: difficulty
        )

        let target = runtime.enemies[targetIndex]
        runtime.slashAt = runtime.elapsedSec
        runtime.slashFromX = runtime.playerX
        runtime.slashToX = target.x
        runtime.slashY = target.y
        runtime.slashTargetType = target.type
        if guardPoseSec > 0 {
            runtime.guardPoseUntilSec = runtime.elapsedSec + guardPoseSec
        }
        return true
    }

    static func chargeSp(runtime: inout DefenseRuntimeState) -> Bool {
        guard isPhraseMode(runtime) else { return false }
        runtime.spGauge += 1
        guard runtime.spGauge >= DefenseEnemyConfig.spMax else { return false }
        runtime.spGauge = 0
        runtime.skillPoseStartSec = runtime.elapsedSec
        runtime.fireballSpawnAtSec = runtime.elapsedSec + DefenseEnemyConfig.fireballSpawnDelaySec
        return true
    }

    private static func spawnPendingFireball(runtime: inout DefenseRuntimeState) {
        guard runtime.fireballSpawnAtSec >= 0 else { return }
        guard runtime.elapsedSec + 1e-6 >= runtime.fireballSpawnAtSec else { return }
        runtime.fireballSpawnAtSec = DefenseEnemyConfig.noPendingFireball
        spawnFireball(runtime: &runtime)
    }

    private static func isWaveScaling(_ runtime: DefenseRuntimeState) -> Bool {
        runtime.attackTrigger == .note
    }

    private static func isPhraseMode(_ runtime: DefenseRuntimeState) -> Bool {
        runtime.attackTrigger == .note
    }

    private static func isEnemyKillClearMode(_ runtime: DefenseRuntimeState) -> Bool {
        !runtime.practiceMode
            && !runtime.weakReviewMode
            && runtime.tutorial == nil
            && runtime.targetEnemiesDefeated > 0
    }

    private static func timedClearEnabled(runtime: DefenseRuntimeState) -> Bool {
        if runtime.coverageClearOnly { return false }
        if isEnemyKillClearMode(runtime) { return false }
        if runtime.practiceMode || runtime.weakReviewMode { return false }
        if let tutorial = runtime.tutorial {
            return tutorial.timedClearEnabled
        }
        return true
    }

    static func spawnCallResponseInitialEnemy(
        runtime: inout DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition
    ) {
        guard runtime.callResponseActive, runtime.tutorial == nil else { return }
        guard runtime.enemies.filter(\.isActive).isEmpty else { return }
        guard let index = runtime.enemies.firstIndex(where: { !$0.isActive }) else { return }

        let cumulative = isWaveScaling(runtime) && !runtime.practiceMode
        let waveIndex = runtime.practiceMode ? 0 : runtime.waveIndex
        let enemyType = DefenseEnemyConfig.pickWaveEnemyType(
            waveIndex: waveIndex,
            spawnCount: 0,
            cumulative: cumulative
        )
        runtime.enemies[index].isActive = true
        runtime.enemies[index].type = enemyType
        runtime.enemies[index].x = callResponseInitialEnemyX
        runtime.enemies[index].y = DefenseEnemyConfig.centerY(for: enemyType)
        runtime.enemies[index].knockbackVx = 0
        runtime.enemies[index].lastAttackAt = 0
        runtime.enemies[index].isMoving = false
        runtime.enemies[index].attackHitPending = false
        runtime.enemies[index].hitFlashAt = DefenseEnemyConfig.noHitFlash
        applyResolvedStats(
            enemy: &runtime.enemies[index],
            type: enemyType,
            difficulty: difficulty,
            runtime: runtime
        )
        runtime.nextEnemyIndex += 1
        if !runtime.practiceMode {
            runtime.waveSpawnCount += 1
        }
    }

    private static func enemyAttacksEnabled(runtime: DefenseRuntimeState) -> Bool {
        if let tutorial = runtime.tutorial {
            return tutorial.enemyAttackEnabled
        }
        return true
    }

    private static func effectiveMaxEnemies(
        runtime: DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition
    ) -> Int {
        if let tutorial = runtime.tutorial, tutorial.maxEnemies > 0 {
            return tutorial.maxEnemies
        }
        return difficulty.maxEnemies
    }

    static func spawnTutorialInitialEnemies(
        runtime: inout DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition
    ) {
        guard runtime.tutorial != nil else { return }
        guard runtime.enemies.filter(\.isActive).isEmpty else { return }

        for (index, x) in tutorialInitialEnemyX.enumerated() {
            if runtime.enemies.filter(\.isActive).count >= effectiveMaxEnemies(runtime: runtime, difficulty: difficulty) {
                return
            }
            guard let slotIndex = runtime.enemies.firstIndex(where: { !$0.isActive }) else { return }

            let enemyType = DefenseEnemyConfig.pickWaveEnemyType(
                waveIndex: 0,
                spawnCount: index,
                cumulative: false
            )
            runtime.enemies[slotIndex].isActive = true
            runtime.enemies[slotIndex].x = x
            runtime.enemies[slotIndex].y = DefenseEnemyConfig.centerY(for: enemyType)
            runtime.enemies[slotIndex].knockbackVx = 0
            runtime.enemies[slotIndex].lastAttackAt = 0
            runtime.enemies[slotIndex].isMoving = false
            runtime.enemies[slotIndex].attackHitPending = false
            runtime.enemies[slotIndex].hitFlashAt = DefenseEnemyConfig.noHitFlash
            applyResolvedStats(
                enemy: &runtime.enemies[slotIndex],
                type: enemyType,
                difficulty: difficulty,
                runtime: runtime
            )
            runtime.nextEnemyIndex += 1
        }
    }

    private static func spawnIntervalSec(
        runtime: DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition
    ) -> Double {
        let base: Double = {
            guard isWaveScaling(runtime) else { return difficulty.spawnIntervalSec }
            return difficulty.spawnIntervalSec * DefenseEnemyConfig.waveSpawnIntervalMult(for: runtime.waveIndex)
        }()
        if runtime.endlessMode, runtime.endlessSpawnMult > 0 {
            return base / runtime.endlessSpawnMult
        }
        return base
    }

    private static func syncKillClearWaveState(
        runtime: inout DefenseRuntimeState,
        spawnIntervalSec: Double
    ) {
        guard !runtime.practiceMode, !runtime.weakReviewMode else { return }
        if runtime.endlessMode {
            if runtime.waveIndex != DefenseCallResponseCombat.endlessWaveIndex {
                runtime.waveIndex = DefenseCallResponseCombat.endlessWaveIndex
                runtime.waveSpawnCount = 0
                runtime.waveStartedAt = runtime.elapsedSec
                runtime.spawnTimerSec = spawnIntervalSec
            }
            return
        }
        let nextWaveIndex = DefenseCallResponseCombat.waveIndex(
            enemiesDefeated: runtime.enemiesDefeated,
            targetEnemiesDefeated: runtime.targetEnemiesDefeated
        )
        guard nextWaveIndex != runtime.waveIndex else { return }
        runtime.waveIndex = nextWaveIndex
        runtime.waveSpawnCount = 0
        runtime.waveStartedAt = runtime.elapsedSec
        runtime.spawnTimerSec = spawnIntervalSec
    }

    private static func syncWaveState(
        runtime: inout DefenseRuntimeState,
        spawnIntervalSec: Double
    ) {
        guard !runtime.practiceMode, !runtime.weakReviewMode else { return }
        let nextWaveIndex = DefenseEnemyConfig.waveIndex(
            elapsedSec: runtime.elapsedSec,
            surviveSeconds: runtime.surviveSeconds
        )
        guard nextWaveIndex != runtime.waveIndex else { return }
        runtime.waveIndex = nextWaveIndex
        runtime.waveSpawnCount = 0
        runtime.waveStartedAt = runtime.elapsedSec
        runtime.spawnTimerSec = spawnIntervalSec
    }

    private static func applyResolvedStats(
        enemy: inout DefenseEnemyState,
        type: DefenseEnemyType,
        difficulty: DefenseDifficultyDefinition,
        runtime: DefenseRuntimeState
    ) {
        let hpMult = isWaveScaling(runtime) ? DefenseEnemyConfig.waveHpMult(for: runtime.waveIndex) : 1
        let resolved = DefenseEnemyConfig.resolveEnemyStats(type: type, difficulty: difficulty, hpMult: hpMult)
        let endlessSpeedMult = runtime.endlessMode ? runtime.endlessSpeedMult : 1
        let endlessHpMult = runtime.endlessMode ? runtime.endlessHpMult : 1
        enemy.type = type
        enemy.hp = max(1, Int(ceil(Double(resolved.hp) * endlessHpMult)))
        enemy.maxHp = enemy.hp
        enemy.speedPxPerSec = resolved.speedPxPerSec * endlessSpeedMult
        enemy.damage = resolved.damage
        enemy.attackIntervalSec = resolved.attackIntervalSec
        enemy.attackRangePx = resolved.attackRangePx
        enemy.knockbackMult = resolved.knockbackMult
    }

    private static func pushDamagePopup(
        runtime: inout DefenseRuntimeState,
        target: DefenseEnemyState,
        value: Int
    ) {
        guard runtime.damagePopups.indices.contains(runtime.nextPopupIndex) else { return }
        runtime.damagePopups[runtime.nextPopupIndex] = DefenseDamagePopupState(
            targetType: target.type,
            isActive: true,
            x: target.x,
            y: target.y,
            value: value,
            spawnedAt: runtime.elapsedSec
        )
        runtime.nextPopupIndex = (runtime.nextPopupIndex + 1) % runtime.damagePopups.count
    }

    private static func activateSpawnedEnemy(
        runtime: inout DefenseRuntimeState,
        slotIndex: Int,
        enemyType: DefenseEnemyType,
        spawnX: CGFloat,
        difficulty: DefenseDifficultyDefinition
    ) {
        runtime.enemies[slotIndex].isActive = true
        runtime.enemies[slotIndex].x = spawnX
        runtime.enemies[slotIndex].y = DefenseEnemyConfig.centerY(for: enemyType)
        runtime.enemies[slotIndex].knockbackVx = 0
        runtime.enemies[slotIndex].lastAttackAt = 0
        runtime.enemies[slotIndex].isMoving = false
        runtime.enemies[slotIndex].attackHitPending = false
        runtime.enemies[slotIndex].hitFlashAt = DefenseEnemyConfig.noHitFlash
        applyResolvedStats(
            enemy: &runtime.enemies[slotIndex],
            type: enemyType,
            difficulty: difficulty,
            runtime: runtime
        )

        runtime.nextEnemyIndex += 1
        if !runtime.practiceMode {
            runtime.waveSpawnCount += 1
        }
    }

    private static func spawnInstantEnemyIfEmpty(
        runtime: inout DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition
    ) {
        guard runtime.tutorial == nil else { return }
        guard runtime.callResponseActive || isEnemyKillClearMode(runtime) else { return }
        guard runtime.result == .playing, !runtime.awaitingEndlessChoice else { return }
        guard !runtime.enemies.contains(where: \.isActive) else { return }
        guard effectiveMaxEnemies(runtime: runtime, difficulty: difficulty) > 0 else { return }

        let spawnInterval = spawnIntervalSec(runtime: runtime, difficulty: difficulty)
        if isEnemyKillClearMode(runtime) {
            syncKillClearWaveState(runtime: &runtime, spawnIntervalSec: spawnInterval)
        } else {
            syncWaveState(runtime: &runtime, spawnIntervalSec: spawnInterval)
        }

        guard let slotIndex = runtime.enemies.firstIndex(where: { !$0.isActive }) else { return }
        let cumulative = isWaveScaling(runtime) && !runtime.practiceMode
        let waveIndex = runtime.practiceMode ? 0 : runtime.waveIndex
        let enemyType = DefenseEnemyConfig.pickWaveEnemyType(
            waveIndex: waveIndex,
            spawnCount: runtime.practiceMode ? runtime.nextEnemyIndex : runtime.waveSpawnCount,
            cumulative: cumulative
        )
        runtime.spawnTimerSec = 0
        activateSpawnedEnemy(
            runtime: &runtime,
            slotIndex: slotIndex,
            enemyType: enemyType,
            spawnX: spawnX,
            difficulty: difficulty
        )
    }

    private static func applyEnemyDamage(
        runtime: inout DefenseRuntimeState,
        enemyIndex: Int,
        damage: Int,
        knockbackImpulse: CGFloat,
        showPopup: Bool,
        difficulty: DefenseDifficultyDefinition? = nil
    ) {
        var target = runtime.enemies[enemyIndex]
        target.attackHitPending = false
        target.hp -= damage
        target.hitFlashAt = runtime.elapsedSec

        if showPopup {
            pushDamagePopup(runtime: &runtime, target: target, value: damage)
        }

        let kbDx = target.x - runtime.playerX
        target.knockbackVx = (kbDx >= 0 ? 1 : -1) * knockbackImpulse * CGFloat(target.knockbackMult)

        var defeatedNow = false
        if target.hp <= 0 {
            target.isActive = false
            defeatedNow = true
            runtime.enemiesDefeated += 1
            if isEnemyKillClearMode(runtime),
               !runtime.coverageClearOnly,
               !runtime.endlessMode,
               runtime.enemiesDefeated >= runtime.targetEnemiesDefeated {
                if runtime.endlessPromptEnabled {
                    runtime.awaitingEndlessChoice = true
                } else {
                    runtime.result = .clear
                }
            }
        }
        runtime.enemies[enemyIndex] = target
        if defeatedNow, let difficulty {
            spawnInstantEnemyIfEmpty(runtime: &runtime, difficulty: difficulty)
        }
    }

    private static func spawnFireball(runtime: inout DefenseRuntimeState) {
        for index in runtime.fireballs.indices where !runtime.fireballs[index].isActive {
            runtime.fireballs[index] = DefenseFireballState(
                isActive: true,
                x: runtime.playerX + fireballSpawnOffsetX,
                y: DefenseEnemyConfig.groundY - fireballSpawnOffsetY,
                hitSlotMask: 0
            )
            return
        }
    }

    private static func updateFireballs(
        runtime: inout DefenseRuntimeState,
        deltaTime: TimeInterval,
        difficulty: DefenseDifficultyDefinition? = nil
    ) {
        guard runtime.result == .playing, !runtime.awaitingEndlessChoice else { return }
        let showPopup = isPhraseMode(runtime)
        let scaling = isWaveScaling(runtime)
        let fireballDamage = DefenseEnemyConfig.fireballDamage(
            waveIndex: runtime.waveIndex,
            scaling: scaling
        )
        let fireballKnockback = DefenseEnemyConfig.knockbackImpulse * DefenseEnemyConfig.fireballKnockbackMult
        let dt = CGFloat(deltaTime)

        for fbIndex in runtime.fireballs.indices {
            guard runtime.fireballs[fbIndex].isActive else { continue }
            let hitFrom = runtime.fireballs[fbIndex].x - DefenseEnemyConfig.fireballHitRadius
            runtime.fireballs[fbIndex].x += DefenseEnemyConfig.fireballSpeedPx * dt
            let hitTo = runtime.fireballs[fbIndex].x + DefenseEnemyConfig.fireballHitRadius

            for enemyIndex in runtime.enemies.indices where runtime.enemies[enemyIndex].isActive {
                let slotBit = 1 << runtime.enemies[enemyIndex].slotIndex
                if runtime.fireballs[fbIndex].hitSlotMask & slotBit != 0 { continue }
                let enemy = runtime.enemies[enemyIndex]
                if enemy.x < hitFrom || enemy.x > hitTo { continue }

                runtime.fireballs[fbIndex].hitSlotMask |= slotBit
                applyEnemyDamage(
                    runtime: &runtime,
                    enemyIndex: enemyIndex,
                    damage: fireballDamage,
                    knockbackImpulse: fireballKnockback,
                    showPopup: showPopup,
                    difficulty: difficulty
                )
                if runtime.result != .playing || runtime.awaitingEndlessChoice {
                    return
                }
            }

            if runtime.fireballs[fbIndex].x > fireballDespawnX {
                runtime.fireballs[fbIndex].isActive = false
            }
        }
    }

    private static func updatePopups(runtime: inout DefenseRuntimeState) {
        for index in runtime.damagePopups.indices where runtime.damagePopups[index].isActive {
            if runtime.elapsedSec - runtime.damagePopups[index].spawnedAt > DefenseEnemyConfig.damagePopupSec {
                runtime.damagePopups[index].isActive = false
            }
        }
    }

    private static func spawnIfDue(
        runtime: inout DefenseRuntimeState,
        difficulty: DefenseDifficultyDefinition,
        deltaTime: TimeInterval
    ) {
        let interval = spawnIntervalSec(runtime: runtime, difficulty: difficulty)
        if isEnemyKillClearMode(runtime) {
            syncKillClearWaveState(runtime: &runtime, spawnIntervalSec: interval)
        } else {
            syncWaveState(runtime: &runtime, spawnIntervalSec: interval)
        }

        guard runtime.enemyBehavior == .approach else { return }

        var activeCount = 0
        for enemy in runtime.enemies where enemy.isActive {
            activeCount += 1
        }
        guard activeCount < effectiveMaxEnemies(runtime: runtime, difficulty: difficulty) else { return }

        let instantSpawn = (runtime.callResponseActive || isEnemyKillClearMode(runtime)) && activeCount == 0
        if !instantSpawn {
            runtime.spawnTimerSec += deltaTime
            guard runtime.spawnTimerSec >= interval else { return }
            runtime.spawnTimerSec = 0
        } else {
            runtime.spawnTimerSec = 0
        }
        guard let index = runtime.enemies.firstIndex(where: { !$0.isActive }) else { return }

        let cumulative = isWaveScaling(runtime) && !runtime.practiceMode
        let waveIndex = runtime.practiceMode ? 0 : runtime.waveIndex
        let enemyType = DefenseEnemyConfig.pickWaveEnemyType(
            waveIndex: waveIndex,
            spawnCount: runtime.practiceMode ? runtime.nextEnemyIndex : runtime.waveSpawnCount,
            cumulative: cumulative
        )

        activateSpawnedEnemy(
            runtime: &runtime,
            slotIndex: index,
            enemyType: enemyType,
            spawnX: spawnX,
            difficulty: difficulty
        )
    }

    private static func updateEnemies(
        runtime: inout DefenseRuntimeState,
        deltaTime: TimeInterval
    ) {
        let dt = CGFloat(deltaTime)
        let enemiesApproach = runtime.enemyBehavior == .approach
        for index in runtime.enemies.indices where runtime.enemies[index].isActive {
            var enemy = runtime.enemies[index]
            let absDx = abs(runtime.playerX - enemy.x)
            let inRange = absDx <= CGFloat(enemy.attackRangePx)
            let attackElapsed = runtime.elapsedSec - enemy.lastAttackAt

            if !enemiesApproach {
                enemy.attackHitPending = false
            }

            if enemy.attackHitPending && attackElapsed >= attackHitPhase {
                runtime.impactAt = runtime.elapsedSec
                runtime.impactX = runtime.playerX
                runtime.impactY = runtime.playerY
                enemy.attackHitPending = false
                if enemyAttacksEnabled(runtime: runtime), !runtime.practiceMode, !runtime.weakReviewMode {
                    runtime.playerHp = max(0, runtime.playerHp - enemy.damage)
                    if runtime.playerHp <= 0 {
                        runtime.result = .gameOver
                    }
                }
            }

            let isLunging = enemy.attackHitPending
                || (enemy.lastAttackAt > 0 && attackElapsed < DefenseEnemyConfig.attackLungeSec)

            if !enemiesApproach {
                if enemy.knockbackVx != 0 {
                    enemy.x += enemy.knockbackVx * dt
                    enemy.x = min(spawnX, enemy.x)
                    enemy.knockbackVx *= CGFloat(exp(-deltaTime / DefenseEnemyConfig.knockbackDecayTauSec))
                    if abs(enemy.knockbackVx) < knockbackStopVx { enemy.knockbackVx = 0 }
                }
                enemy.isMoving = false
                runtime.enemies[index] = enemy
                continue
            }

            if !isLunging && !inRange {
                let speed = CGFloat(enemy.speedPxPerSec) * dt
                if enemy.x > runtime.playerX {
                    enemy.x -= speed
                } else if enemy.x < runtime.playerX {
                    enemy.x += speed
                }
                enemy.isMoving = true
            } else if enemyAttacksEnabled(runtime: runtime)
                && inRange
                && !enemy.attackHitPending
                && !isLunging
                && runtime.elapsedSec - enemy.lastAttackAt >= enemy.attackIntervalSec {
                enemy.lastAttackAt = runtime.elapsedSec
                enemy.attackHitPending = true
                enemy.isMoving = false
            } else {
                enemy.isMoving = false
            }

            if enemy.knockbackVx != 0 {
                enemy.x += enemy.knockbackVx * dt
                enemy.x = min(spawnX, enemy.x)
                enemy.knockbackVx *= CGFloat(exp(-deltaTime / DefenseEnemyConfig.knockbackDecayTauSec))
                if abs(enemy.knockbackVx) < knockbackStopVx { enemy.knockbackVx = 0 }
            }
            runtime.enemies[index] = enemy
        }
    }

    private static func frontmostEnemyIndex(runtime: DefenseRuntimeState) -> Int? {
        var bestIndex: Int?
        var minX = CGFloat.greatestFiniteMagnitude
        for index in runtime.enemies.indices where runtime.enemies[index].isActive {
            let x = runtime.enemies[index].x
            if x < minX {
                minX = x
                bestIndex = index
            }
        }
        return bestIndex
    }
}
