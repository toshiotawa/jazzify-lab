import SpriteKit
import SwiftUI

final class DefenseScene: SKScene {
    private static let stageKeyboardHeight = EarTrainingBattleStageKit.chordPadKeyboardHeight
    private static let stageFloorClearance = EarTrainingBattleStageKit.chordPadFloorClearance

    weak var session: DefenseGameSession?

    private var enemyNodes: [UUID: SKSpriteNode] = [:]
    private var enemyFrameKeys: [UUID: String] = [:]
    private var enemyFlashing: [UUID: Bool] = [:]
    private var enemyHpBarFill: [UUID: SKSpriteNode] = [:]
    private var playerNode: SKNode?
    private var playerSpriteNode: SKSpriteNode?
    private var playerRimNode: SKSpriteNode?
    private var spGaugeHost: SKNode?
    private var lastPlayerPoseKey = ""
    private var playerTextures: [String: SKTexture] = [:]
    private let backgroundLayer = SKNode()
    private let characterLayer = SKNode()
    private let effectLayer = SKNode()
    private let impactRing = SKShapeNode(circleOfRadius: 10)
    private var impactSparks: [SKShapeNode] = []
    private let slashNode = SKSpriteNode()
    private let impactFlash = SKSpriteNode(color: .clear, size: .zero)
    private var damagePopupNodes: [SKLabelNode] = []
    private var fireballNodes: [SKSpriteNode] = []
    private var fireballTexture: SKTexture?
    private var lastSpGauge = -1
    private var lastWaveStartedAt: TimeInterval = DefenseEnemyConfig.noWaveStart
    private var callResponseCueNode: SKSpriteNode?
    private var lastCallResponseCueKey = ""
    private let levelUpLabel = SKLabelNode(text: "LEVEL UP")
    private let levelUpRing = SKShapeNode(circleOfRadius: 10)
    private var levelUpSparks: [SKShapeNode] = []
    private static let levelUpSec: TimeInterval = 1.5
    private let slashTextures: [SKTexture] = (1...4).map { frame in
        let texture = SKTexture(imageNamed: "pixel-flame-sweep-\(frame)")
        texture.filteringMode = .nearest
        return texture
    }
    private var textures: [String: SKTexture] = [:]
    private var lastBuiltSize: CGSize = .zero

    override func didMove(to view: SKView) {
        backgroundColor = EarTrainingBattleStageKit.jazzBackdropEdgeColor
        scaleMode = .resizeFill

        backgroundLayer.zPosition = 0
        characterLayer.zPosition = 10
        effectLayer.zPosition = 100
        for node in [backgroundLayer, characterLayer, effectLayer] where node.parent == nil {
            addChild(node)
        }

        preloadPlayerTextures()
        preloadTextures()
        setupImpactEffect()
        setupSlashEffect()
        setupDamagePopups()
        setupFireballs()
        setupLevelUpEffect()
        rebuildStage()
    }

    override func didChangeSize(_ oldSize: CGSize) {
        super.didChangeSize(oldSize)
        if size != lastBuiltSize {
            rebuildStage()
        }
    }

    /// `restartInPlace` 後に、前ランの演出（レベルアップ等）と描画キャッシュだけを初期化する。ノード/テクスチャは再利用。
    func resetVisualState() {
        lastWaveStartedAt = DefenseEnemyConfig.noWaveStart
        lastSpGauge = -1
        lastCallResponseCueKey = ""
        levelUpLabel.removeAllActions()
        levelUpLabel.isHidden = true
        levelUpRing.removeAllActions()
        levelUpRing.isHidden = true
        for spark in levelUpSparks {
            spark.removeAllActions()
            spark.isHidden = true
        }
        playerSpriteNode?.removeAction(forKey: "levelUpTint")
        playerSpriteNode?.colorBlendFactor = 0
        playerRimNode?.removeAction(forKey: "levelUpTint")
        playerRimNode?.colorBlendFactor = 0
    }

    override func update(_ currentTime: TimeInterval) {
        guard let session else { return }
        session.advanceFrame(currentTime: currentTime)
        render(runtime: session.runtime)
    }

    private func rebuildStage() {
        guard size.width > 0, size.height > 0 else { return }
        lastBuiltSize = size
        EarTrainingBattleStageKit.installBattleBackdrop(
            into: backgroundLayer,
            size: size,
            keyboardHeight: Self.stageKeyboardHeight,
            clearanceFromKeyboard: Self.stageFloorClearance
        )

        characterLayer.removeAllChildren()
        enemyNodes.removeAll()
        enemyFrameKeys.removeAll()
        enemyFlashing.removeAll()
        enemyHpBarFill.removeAll()
        playerNode = nil
        playerSpriteNode = nil
        playerRimNode = nil
        spGaugeHost = nil
        lastPlayerPoseKey = ""
        lastSpGauge = -1
        lastWaveStartedAt = DefenseEnemyConfig.noWaveStart

        let floorY = EarTrainingBattleStageKit.battleFloorY(
            sceneHeight: size.height,
            keyboardHeight: Self.stageKeyboardHeight,
            clearanceFromKeyboard: Self.stageFloorClearance
        )
        let playerX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: 80)
        let player = EarTrainingBattleStageKit.makeAvatarContainer(
            assetName: DefensePlayerPose.idleAssetNames[0],
            position: CGPoint(x: playerX, y: floorY),
            isPlayer: true
        )
        setupSpGauge(on: player)
        setupCallResponseCue(on: player)
        characterLayer.addChild(player)
        playerNode = player
        lastPlayerPoseKey = DefensePlayerPose.idleAssetNames[0]

        playerSpriteNode = player.childNode(withName: EarTrainingBattleStageKit.avatarSpriteNodeName) as? SKSpriteNode
        playerRimNode = player.childNode(withName: EarTrainingBattleStageKit.avatarRimNodeName) as? SKSpriteNode
    }

    private func setupSpGauge(on player: SKNode) {
        let host = SKNode()
        host.zPosition = 6
        let barW: CGFloat = 10
        let barH: CGFloat = 6
        let gap: CGFloat = 3
        let maxG = DefenseEnemyConfig.spMax
        let totalW = CGFloat(maxG) * barW + CGFloat(maxG - 1) * gap
        let left = -totalW / 2

        let label = SKLabelNode(text: "SP")
        label.fontName = "AvenirNext-Heavy"
        label.fontSize = 10
        label.fontColor = UIColor(red: 0.98, green: 0.75, blue: 0.14, alpha: 1)
        label.horizontalAlignmentMode = .right
        label.verticalAlignmentMode = .center
        label.position = CGPoint(x: left - 6, y: 3)
        host.addChild(label)

        for i in 0..<maxG {
            let rect = SKShapeNode(rectOf: CGSize(width: barW, height: barH), cornerRadius: 1)
            rect.name = "sp\(i)"
            rect.position = CGPoint(x: left + CGFloat(i) * (barW + gap) + barW / 2, y: 3)
            rect.fillColor = UIColor(white: 0.45, alpha: 0.7)
            rect.strokeColor = .clear
            host.addChild(rect)
        }

        let avatarSize = EarTrainingBattleStageKit.characterDisplaySize
        host.position = CGPoint(x: 0, y: avatarSize + 14)
        player.addChild(host)
        spGaugeHost = host
    }

    private func setupCallResponseCue(on player: SKNode) {
        callResponseCueNode?.removeFromParent()
        let node = SKSpriteNode()
        node.anchorPoint = CGPoint(x: 0.5, y: 0)
        node.zPosition = 7
        let avatarSize = EarTrainingBattleStageKit.characterDisplaySize
        node.position = CGPoint(x: 0, y: avatarSize + 34)
        node.isHidden = true
        player.addChild(node)
        callResponseCueNode = node
        lastCallResponseCueKey = ""
    }

    private func preloadTextures() {
        guard textures.isEmpty else { return }
        for type in DefenseEnemyType.allCases {
            let frames = DefenseEnemyFrame.walkCycle + DefenseEnemyFrame.danceCycle
            for frame in frames {
                let name = type.assetName(frame: frame)
                let texture = SKTexture(imageNamed: name)
                texture.filteringMode = .nearest
                textures[name] = texture
            }
        }
        for asset in ["pixel-cue-listen", "pixel-cue-play"] {
            let texture = SKTexture(imageNamed: asset)
            texture.filteringMode = .nearest
            textures[asset] = texture
        }
        let fbTexture = SKTexture(imageNamed: "ear-training-effect-fireball")
        fbTexture.filteringMode = .linear
        fireballTexture = fbTexture
        SKTexture.preload(Array(textures.values) + Array(playerTextures.values) + slashTextures + [fbTexture]) {}
    }

    private func preloadPlayerTextures() {
        guard playerTextures.isEmpty else { return }
        for name in DefensePlayerPose.sceneAssetNames {
            let texture = SKTexture(imageNamed: name)
            texture.filteringMode = .nearest
            playerTextures[name] = texture
        }
    }

    private func setupDamagePopups() {
        guard damagePopupNodes.isEmpty else { return }
        for _ in 0..<DefenseEnemyConfig.damagePopupPoolSize {
            let label = SKLabelNode(text: "")
            label.fontName = "AvenirNext-Heavy"
            label.fontSize = 16
            label.fontColor = UIColor(red: 0.996, green: 0.941, blue: 0.541, alpha: 1)
            label.zPosition = 250
            label.isHidden = true
            effectLayer.addChild(label)
            damagePopupNodes.append(label)
        }
    }

    private func setupFireballs() {
        guard fireballNodes.isEmpty else { return }
        for _ in 0..<DefenseEnemyConfig.fireballPoolSize {
            let node = SKSpriteNode(texture: fireballTexture)
            node.size = CGSize(width: 64, height: 64)
            node.zPosition = 180
            node.isHidden = true
            effectLayer.addChild(node)
            fireballNodes.append(node)
        }
    }

    private func setupImpactEffect() {
        guard impactRing.parent == nil else { return }
        impactRing.strokeColor = SKColor(red: 0.98, green: 0.75, blue: 0.14, alpha: 1)
        impactRing.fillColor = .clear
        impactRing.lineWidth = 2
        impactRing.zPosition = 200
        impactRing.isHidden = true
        effectLayer.addChild(impactRing)

        let unitPath = CGMutablePath()
        unitPath.move(to: .zero)
        unitPath.addLine(to: CGPoint(x: 1, y: 0))
        for angle in DefenseEnemyConfig.sparkAngles {
            let spark = SKShapeNode(path: unitPath)
            spark.strokeColor = SKColor(red: 1, green: 0.94, blue: 0.54, alpha: 1)
            spark.lineWidth = 1.5
            spark.zRotation = angle
            spark.zPosition = 201
            spark.isHidden = true
            effectLayer.addChild(spark)
            impactSparks.append(spark)
        }

        impactFlash.color = UIColor(red: 239 / 255, green: 68 / 255, blue: 68 / 255, alpha: 1)
        impactFlash.alpha = 0
        impactFlash.zPosition = 300
        effectLayer.addChild(impactFlash)
    }

    private func setupSlashEffect() {
        guard slashNode.parent == nil else { return }
        slashNode.texture = slashTextures[0]
        slashNode.anchorPoint = CGPoint(x: 0, y: 0.5)
        slashNode.zPosition = 150
        slashNode.isHidden = true
        effectLayer.addChild(slashNode)
    }

    private func setupLevelUpEffect() {
        guard levelUpLabel.parent == nil else { return }
        levelUpLabel.fontName = "AvenirNext-Heavy"
        levelUpLabel.fontSize = 20
        levelUpLabel.fontColor = UIColor(red: 0.29, green: 0.87, blue: 0.5, alpha: 1)
        levelUpLabel.zPosition = 260
        levelUpLabel.isHidden = true
        effectLayer.addChild(levelUpLabel)

        levelUpRing.strokeColor = UIColor(red: 0.13, green: 0.77, blue: 0.37, alpha: 1)
        levelUpRing.fillColor = .clear
        levelUpRing.lineWidth = 2
        levelUpRing.zPosition = 240
        levelUpRing.isHidden = true
        effectLayer.addChild(levelUpRing)

        let unitPath = CGMutablePath()
        unitPath.move(to: .zero)
        unitPath.addLine(to: CGPoint(x: 1, y: 0))
        for angle in DefenseEnemyConfig.sparkAngles {
            let spark = SKShapeNode(path: unitPath)
            spark.strokeColor = UIColor(red: 0.53, green: 0.94, blue: 0.67, alpha: 1)
            spark.lineWidth = 2
            spark.zRotation = angle
            spark.zPosition = 241
            spark.isHidden = true
            effectLayer.addChild(spark)
            levelUpSparks.append(spark)
        }
    }

    private func triggerLevelUpEffect(at position: CGPoint) {
        levelUpLabel.position = CGPoint(x: position.x, y: position.y + 40)
        levelUpLabel.alpha = 1
        levelUpLabel.isHidden = false
        levelUpLabel.removeAllActions()
        levelUpLabel.run(.sequence([
            .group([
                .moveBy(x: 0, y: 28, duration: Self.levelUpSec),
                .fadeOut(withDuration: Self.levelUpSec),
            ]),
            .run { [weak self] in self?.levelUpLabel.isHidden = true },
        ]))

        levelUpRing.position = position
        levelUpRing.xScale = 1
        levelUpRing.yScale = 1
        levelUpRing.alpha = 0.85
        levelUpRing.isHidden = false
        levelUpRing.removeAllActions()
        levelUpRing.run(.sequence([
            .group([
                .scale(to: 2.8, duration: Self.levelUpSec),
                .fadeOut(withDuration: Self.levelUpSec),
            ]),
            .run { [weak self] in self?.levelUpRing.isHidden = true },
        ]))

        let innerRadius: CGFloat = 18
        for (index, spark) in levelUpSparks.enumerated() {
            let angle = DefenseEnemyConfig.sparkAngles[index]
            spark.position = CGPoint(
                x: position.x + cos(angle) * innerRadius,
                y: position.y + sin(angle) * innerRadius
            )
            spark.xScale = 1
            spark.alpha = 0.9
            spark.isHidden = false
            spark.removeAllActions()
            spark.run(.sequence([
                .group([
                    .scaleX(to: 18, duration: Self.levelUpSec),
                    .fadeOut(withDuration: Self.levelUpSec),
                ]),
                .run { spark.isHidden = true },
            ]))
        }

        playerSpriteNode?.removeAction(forKey: "levelUpTint")
        playerSpriteNode?.color = UIColor(red: 0.13, green: 0.77, blue: 0.37, alpha: 1)
        playerSpriteNode?.colorBlendFactor = 0.42
        playerRimNode?.removeAction(forKey: "levelUpTint")
        playerRimNode?.color = UIColor(red: 0.13, green: 0.77, blue: 0.37, alpha: 1)
        playerRimNode?.colorBlendFactor = 0.42
        let tintOut = SKAction.customAction(withDuration: Self.levelUpSec) { node, elapsed in
            guard let sprite = node as? SKSpriteNode else { return }
            let progress = elapsed / Self.levelUpSec
            sprite.colorBlendFactor = CGFloat(0.42 * (1 - progress))
        }
        playerSpriteNode?.run(tintOut, withKey: "levelUpTint")
        playerRimNode?.run(tintOut, withKey: "levelUpTint")
    }

    private func render(runtime: DefenseRuntimeState) {
        let floorY = EarTrainingBattleStageKit.battleFloorY(
            sceneHeight: size.height,
            keyboardHeight: Self.stageKeyboardHeight,
            clearanceFromKeyboard: Self.stageFloorClearance
        )
        let avatarSize = EarTrainingBattleStageKit.characterDisplaySize
        let showPhraseUi = runtime.attackTrigger == .note

        var playerX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: runtime.playerX)
        if runtime.impactAt != DefenseEnemyConfig.noImpact {
            let impactAge = runtime.elapsedSec - runtime.impactAt
            if impactAge >= 0 && impactAge < DefenseEnemyConfig.impactHitbackSec {
                playerX -= DefenseEnemyConfig.displayLayoutPt(DefenseEnemyConfig.playerImpactHitbackPt)
            }
        }
        playerNode?.position = CGPoint(x: playerX, y: floorY)

        if !runtime.practiceMode,
           runtime.waveIndex > 0,
           runtime.waveStartedAt != DefenseEnemyConfig.noWaveStart,
           runtime.waveStartedAt != lastWaveStartedAt {
            lastWaveStartedAt = runtime.waveStartedAt
            let avatarSize = EarTrainingBattleStageKit.characterDisplaySize
            triggerLevelUpEffect(at: CGPoint(x: playerX, y: floorY - avatarSize * 0.35))
        }

        let poseKey = DefensePlayerPose.assetName(runtime: runtime)
        if poseKey != lastPlayerPoseKey {
            lastPlayerPoseKey = poseKey
            if let texture = playerTextures[poseKey] {
                playerSpriteNode?.texture = texture
                playerRimNode?.texture = texture
            }
        }

        if showPhraseUi {
            renderSpGauge(runtime: runtime)
            renderCallResponseCue(runtime: runtime)
        } else {
            spGaugeHost?.isHidden = true
            callResponseCueNode?.isHidden = true
        }

        var activeEnemyIds = Set<UUID>()
        for enemy in runtime.enemies where enemy.isActive {
            guard let layout = DefenseSceneLayout.enemyLayouts[enemy.type] else { continue }
            activeEnemyIds.insert(enemy.id)
            let node = enemyNodes[enemy.id] ?? makeEnemySprite(for: enemy.type, size: layout.size)

            let attacking = DefenseEnemyConfig.isAttacking(
                attackHitPending: enemy.attackHitPending,
                elapsedSec: runtime.elapsedSec,
                attackStartedAt: enemy.lastAttackAt
            )
            let frame = DefenseEnemyConfig.pickFrame(
                elapsedSec: runtime.elapsedSec,
                slotIndex: enemy.slotIndex,
                moving: enemy.isMoving,
                flying: enemy.type.isFlying,
                attacking: attacking,
                attackAge: runtime.elapsedSec - enemy.lastAttackAt,
                enemyBehavior: runtime.enemyBehavior,
                danceBeatPhase: runtime.danceBeatPhase
            )
            let textureKey = enemy.type.assetName(frame: frame)
            if enemyFrameKeys[enemy.id] != textureKey, let texture = textures[textureKey] {
                node.texture = texture
                enemyFrameKeys[enemy.id] = textureKey
            }

            var logicalX = enemy.x
            if attacking, runtime.enemyBehavior == .approach {
                let offset = DefenseEnemyConfig.attackOffset(
                    attackElapsed: runtime.elapsedSec - enemy.lastAttackAt,
                    flying: enemy.type.isFlying
                )
                logicalX += offset.x
            }
            let drawX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: logicalX)
            var footOffset: CGFloat = 0
            if attacking, runtime.enemyBehavior == .approach {
                footOffset += DefenseEnemyConfig.displayAttackFootOffset(
                    attackElapsed: runtime.elapsedSec - enemy.lastAttackAt,
                    flying: enemy.type.isFlying
                )
            }
            if enemy.type.isFlying {
                footOffset -= DefenseEnemyConfig.displayFlyingYOffset
                footOffset += DefenseEnemyConfig.displayFlyingBobOffset(
                    elapsedSec: runtime.elapsedSec,
                    slotIndex: enemy.slotIndex
                )
            }

            node.position = CGPoint(
                x: drawX + layout.centerDx,
                y: DefenseSceneLayout.screenY(floorY: floorY, canvasDeltaFromFloor: footOffset) + layout.footDy
            )
            if node.parent == nil { characterLayer.addChild(node) }
            enemyNodes[enemy.id] = node

            let hitFlashActive = enemy.hitFlashAt != DefenseEnemyConfig.noHitFlash
                && runtime.elapsedSec - enemy.hitFlashAt < DefenseEnemyConfig.hitFlashSec
            let wasFlashing = enemyFlashing[enemy.id] ?? false
            if hitFlashActive != wasFlashing {
                enemyFlashing[enemy.id] = hitFlashActive
                node.color = .red
                node.colorBlendFactor = hitFlashActive ? 0.55 : 0
            }

            if showPhraseUi {
                updateEnemyHpBar(enemy: enemy, node: node, topInset: layout.hpInset)
            } else if let fill = enemyHpBarFill[enemy.id] {
                fill.isHidden = true
            }
        }

        for (id, node) in enemyNodes where !activeEnemyIds.contains(id) {
            node.removeFromParent()
            enemyNodes[id] = nil
            enemyFrameKeys[id] = nil
            enemyFlashing[id] = nil
            enemyHpBarFill[id]?.removeFromParent()
            enemyHpBarFill[id] = nil
        }

        if showPhraseUi {
            renderDamagePopups(runtime: runtime, floorY: floorY)
            renderFireballs(runtime: runtime, floorY: floorY)
        } else {
            for label in damagePopupNodes { label.isHidden = true }
            for node in fireballNodes { node.isHidden = true }
        }

        renderImpact(runtime: runtime, floorY: floorY)
        renderSlash(runtime: runtime, floorY: floorY, avatarSize: avatarSize)
    }

    private func updateEnemyHpBar(enemy: DefenseEnemyState, node: SKSpriteNode, topInset: CGFloat) {
        let barWidth = node.size.width * 0.8
        let barHeight: CGFloat = 4
        let barY = node.size.height - topInset + 6

        if enemyHpBarFill[enemy.id] == nil {
            let bg = SKSpriteNode(color: UIColor(white: 0, alpha: 0.55), size: CGSize(width: barWidth, height: barHeight))
            bg.anchorPoint = CGPoint(x: 0.5, y: 0)
            bg.position = CGPoint(x: 0, y: barY)
            bg.zPosition = 5
            node.addChild(bg)

            let fill = SKSpriteNode(color: UIColor(red: 0.98, green: 0.44, blue: 0.52, alpha: 1), size: CGSize(width: barWidth, height: barHeight))
            fill.anchorPoint = CGPoint(x: 0, y: 0)
            fill.position = CGPoint(x: -barWidth / 2, y: barY)
            fill.zPosition = 6
            node.addChild(fill)
            enemyHpBarFill[enemy.id] = fill
        }

        guard let fill = enemyHpBarFill[enemy.id] else { return }
        fill.isHidden = false
        let percent = enemy.maxHp > 0 ? CGFloat(enemy.hp) / CGFloat(enemy.maxHp) : 0
        fill.xScale = max(0, min(1, percent))
    }

    private func renderCallResponseCue(runtime: DefenseRuntimeState) {
        guard let node = callResponseCueNode else { return }
        guard let cue = runtime.callResponseCue else {
            node.isHidden = true
            lastCallResponseCueKey = ""
            return
        }
        let assetName = cue == .listen ? "pixel-cue-listen" : "pixel-cue-play"
        if lastCallResponseCueKey != assetName, let texture = textures[assetName] {
            node.texture = texture
            let texSize = texture.size()
            let scale = max(1.0, 1.3 * DefenseEnemyConfig.battleDisplayScale)
            if texSize.width > 0, texSize.height > 0 {
                node.size = CGSize(width: texSize.width * scale, height: texSize.height * scale)
            } else {
                node.size = CGSize(width: 76 * scale, height: 22 * scale)
            }
            lastCallResponseCueKey = assetName
        }
        node.isHidden = false
    }

    private func renderSpGauge(runtime: DefenseRuntimeState) {
        guard let host = spGaugeHost else { return }
        host.isHidden = false
        guard runtime.spGauge != lastSpGauge else { return }
        lastSpGauge = runtime.spGauge
        let maxG = DefenseEnemyConfig.spMax
        for i in 0..<maxG {
            guard let bar = host.childNode(withName: "sp\(i)") as? SKShapeNode else { continue }
            bar.fillColor = i < runtime.spGauge
                ? UIColor(red: 0.98, green: 0.75, blue: 0.14, alpha: 1)
                : UIColor(white: 0.45, alpha: 0.7)
        }
    }

    private func renderDamagePopups(runtime: DefenseRuntimeState, floorY: CGFloat) {
        for (index, popup) in runtime.damagePopups.enumerated() {
            guard damagePopupNodes.indices.contains(index) else { continue }
            let label = damagePopupNodes[index]
            guard popup.isActive else {
                label.isHidden = true
                continue
            }
            let age = runtime.elapsedSec - popup.spawnedAt
            guard age >= 0, age <= DefenseEnemyConfig.damagePopupSec else {
                label.isHidden = true
                continue
            }
            guard let layout = DefenseSceneLayout.enemyLayouts[popup.targetType] else { continue }
            let progress = age / DefenseEnemyConfig.damagePopupSec
            let screenX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: popup.x)
            let screenY = DefenseSceneLayout.screenY(
                floorY: floorY,
                canvasDeltaFromFloor: DefenseEnemyConfig.displayCanvasDeltaFromFloor(
                    -(DefenseEnemyConfig.groundY - popup.y) - progress * 28
                )
            )
            label.text = "\(popup.value)"
            label.position = CGPoint(x: screenX + layout.centerDx, y: screenY + layout.centerDy)
            label.alpha = CGFloat(1 - progress)
            label.isHidden = false
        }
    }

    private func renderFireballs(runtime: DefenseRuntimeState, floorY: CGFloat) {
        for (index, fb) in runtime.fireballs.enumerated() {
            guard fireballNodes.indices.contains(index) else { continue }
            let node = fireballNodes[index]
            guard fb.isActive else {
                node.isHidden = true
                continue
            }
            let screenX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: fb.x)
            let screenY = DefenseSceneLayout.screenY(
                floorY: floorY,
                canvasDeltaFromFloor: DefenseEnemyConfig.displayCanvasDeltaFromFloor(
                    -(DefenseEnemyConfig.groundY - fb.y)
                )
            )
            let scale = DefenseEnemyConfig.battleDisplayScale
            node.size = CGSize(width: 64 * scale, height: 64 * scale)
            node.position = CGPoint(x: screenX, y: screenY)
            node.isHidden = false
        }
    }

    private func renderImpact(runtime: DefenseRuntimeState, floorY: CGFloat) {
        let age = runtime.elapsedSec - runtime.impactAt
        let visible = runtime.impactAt != DefenseEnemyConfig.noImpact
            && age >= 0
            && age <= DefenseEnemyConfig.impactSec
        impactRing.isHidden = !visible
        for spark in impactSparks { spark.isHidden = !visible }
        impactFlash.size = size
        impactFlash.position = CGPoint(x: size.width / 2, y: size.height / 2)
        impactFlash.alpha = visible ? CGFloat(0.18 * (1 - age / DefenseEnemyConfig.impactSec)) : 0
        guard visible else { return }

        let progress = age / DefenseEnemyConfig.impactSec
        let alpha = CGFloat(1 - progress)
        let scale = DefenseEnemyConfig.battleDisplayScale
        let ringRadius = CGFloat(10 + progress * 30) * scale
        let sparkInner = ringRadius * 0.5
        let sparkLen = CGFloat(8 + progress * 20) * scale
        let cx = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: runtime.impactX)
        let cy = DefenseSceneLayout.screenY(
            floorY: floorY,
            canvasDeltaFromFloor: DefenseEnemyConfig.displayCanvasDeltaFromFloor(
                -(DefenseEnemyConfig.groundY - runtime.impactY)
            )
        )

        impactRing.position = CGPoint(x: cx, y: cy)
        impactRing.xScale = ringRadius / 10
        impactRing.yScale = ringRadius / 10
        impactRing.alpha = alpha

        for (index, spark) in impactSparks.enumerated() {
            let angle = DefenseEnemyConfig.sparkAngles[index]
            spark.position = CGPoint(x: cx + cos(angle) * sparkInner, y: cy + sin(angle) * sparkInner)
            spark.xScale = sparkLen
            spark.alpha = alpha
        }
    }

    private func renderSlash(runtime: DefenseRuntimeState, floorY: CGFloat, avatarSize: CGFloat) {
        let age = runtime.elapsedSec - runtime.slashAt
        let visible = runtime.slashAt != DefenseEnemyConfig.noSlash
            && age >= 0
            && age <= DefenseEnemyConfig.slashSec
        slashNode.isHidden = !visible
        guard visible else { return }

        let playerScreenX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: runtime.playerX)
        let fromX = playerScreenX + avatarSize * 0.20
        let fromY = DefenseSceneLayout.screenY(
            floorY: floorY,
            canvasDeltaFromFloor: -avatarSize * 0.42
        )
        guard let layout = DefenseSceneLayout.enemyLayouts[runtime.slashTargetType] else { return }
        let toX = DefenseSceneLayout.logicalToScreenX(width: size.width, logicalX: runtime.slashToX) + layout.centerDx
        let toY = DefenseSceneLayout.screenY(
            floorY: floorY,
            canvasDeltaFromFloor: DefenseEnemyConfig.displayCanvasDeltaFromFloor(
                -(DefenseEnemyConfig.groundY - runtime.slashY)
            )
        )

        let dx = toX - fromX
        let dy = toY + layout.centerDy - fromY
        let span = hypot(dx, dy)
        let height = max(DefenseEnemyConfig.displayLayoutPt(12), min(avatarSize * 0.46, span * 0.30))
        let index = min(3, Int(age / DefenseEnemyConfig.slashSec * 4))
        slashNode.texture = slashTextures[index]
        slashNode.size = CGSize(width: span, height: height)
        slashNode.position = CGPoint(x: fromX, y: fromY)
        slashNode.zRotation = atan2(dy, dx)
    }

    private func makeEnemySprite(for type: DefenseEnemyType, size: CGSize) -> SKSpriteNode {
        let node = SKSpriteNode(texture: textures[type.assetName(frame: .idle)])
        node.size = size
        node.anchorPoint = CGPoint(x: 0.5, y: 0)
        node.zPosition = type.zDepth
        return node
    }
}
