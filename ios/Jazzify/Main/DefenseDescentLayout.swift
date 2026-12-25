import CoreGraphics
import Foundation

/// Web `playMapProgression.ts` と同一の進行ゲート判定。
enum PlayMapProgression {
    /// Legacy welcome quest; must not block stage unlock.
    static let legacyWelcomeQuestId = UUID(uuidString: "4a0419e6-e4bb-5bdf-b39e-6ca6b3efbbcb")!

    static func isProgressionGate(_ node: PlayMapNode) -> Bool {
        if node.nodeKind == .tutorial { return false }
        if node.nodeKind == .quest, node.id == legacyWelcomeQuestId { return false }
        return true
    }

    enum DisplayIcon: String, Sendable {
        case info
    }

    static func displayIcon(node: PlayMapNode) -> DisplayIcon? {
        node.nodeKind == .tutorial ? .info : nil
    }

    static func displayLabel(
        node: PlayMapNode,
        stageLabel: String
    ) -> String {
        if node.nodeKind == .tutorial {
            return ""
        }
        if node.nodeKind == .quest { return "?" }
        return stageLabel
    }
}

/// フレーズディフェンス プレイマップ用レイアウト（Web `playDescentLayout.ts` と同一仕様）。
enum DefenseDescentLayoutConstants {
    static let logicalWidth: CGFloat = SurvivalDescentLayoutConstants.logicalWidth
    static let yTopPadding: CGFloat = SurvivalDescentLayoutConstants.yTopPadding
    static let yHeaderToFirst: CGFloat = SurvivalDescentLayoutConstants.yHeaderToFirst
    static let yStageGap: CGFloat = SurvivalDescentLayoutConstants.yStageGap
    static let yBeforeBig: CGFloat = SurvivalDescentLayoutConstants.yBeforeBig
    static let yDoorToNextHeader: CGFloat = SurvivalDescentLayoutConstants.yDoorToNextHeader
    static let yDoorOffsetFromBig: CGFloat = SurvivalDescentLayoutConstants.yDoorOffsetFromBig
    static let bigLandingHeight: CGFloat = SurvivalDescentLayoutConstants.bigLandingHeight
}

struct DefenseDescentNodePosition: Identifiable, Hashable, Sendable {
    let nodeId: UUID
    let node: PlayMapNode
    let x: CGFloat
    let y: CGFloat
    let lane: SurvivalDescentLane
    let landingType: SurvivalDescentLandingType
    let blockKey: String
    let displayLabel: String
    let displayIcon: PlayMapProgression.DisplayIcon?

    var id: UUID { nodeId }

    static func == (lhs: DefenseDescentNodePosition, rhs: DefenseDescentNodePosition) -> Bool {
        lhs.nodeId == rhs.nodeId
    }

    func hash(into hasher: inout Hasher) {
        hasher.combine(nodeId)
    }
}

struct DefenseDescentBlockLayout: Identifiable, Hashable, Sendable {
    let blockKey: String
    let blockIndex: Int
    let blockId: UUID
    let label: String
    let labelEn: String
    let i18n: L10n.LocalizedI18nMap?
    let headerY: CGFloat
    let doorY: CGFloat
    let bigLandingY: CGFloat
    let startY: CGFloat
    let endY: CGFloat
    let nodes: [DefenseDescentNodePosition]

    var id: UUID { blockId }

    func localizedLabel(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "label", ja: label, en: labelEn, locale: locale)
    }
}

struct DefenseDescentLayout: Sendable {
    let logicalWidth: CGFloat
    let totalHeight: CGFloat
    let blocks: [DefenseDescentBlockLayout]
    let nodePositions: [UUID: DefenseDescentNodePosition]

    func position(for nodeId: UUID) -> DefenseDescentNodePosition? {
        nodePositions[nodeId]
    }

    var stageNodes: [PlayMapNode] {
        blocks.flatMap(\.nodes)
            .map(\.node)
            .filter { $0.nodeKind == .stage && $0.defenseStageId != nil }
    }
}

enum DefenseDescentLayoutBuilder {
    private static func assignLane(indexInBlock: Int, isLastInBlock: Bool) -> SurvivalDescentLane {
        if isLastInBlock { return .center }
        return indexInBlock % 2 == 0 ? .left : .right
    }

    private static func buildLayout(
        for block: PlayMapBlock,
        blockIndex: Int,
        nodes: [PlayMapNode],
        startY: CGFloat,
        stageLabelOffset: Int
    ) -> (layout: DefenseDescentBlockLayout, nextStageLabel: Int) {
        let c = DefenseDescentLayoutConstants.self
        let blockNodes = nodes
            .filter { $0.blockId == block.id }
            .sorted { $0.sortOrder < $1.sortOrder }

        let headerY = startY + c.yTopPadding
        let firstNodeY = headerY + c.yHeaderToFirst
        var positions: [DefenseDescentNodePosition] = []
        let count = blockNodes.count
        var y = firstNodeY
        var stageLabel = stageLabelOffset

        for i in 0..<count {
            let isLast = (i == count - 1)
            let lane = assignLane(indexInBlock: i, isLastInBlock: isLast)
            let node = blockNodes[i]
            if node.nodeKind == .stage {
                stageLabel += 1
            }
            let displayLabel = PlayMapProgression.displayLabel(
                node: node,
                stageLabel: "\(stageLabel)"
            )
            let displayIcon = PlayMapProgression.displayIcon(node: node)
            positions.append(
                DefenseDescentNodePosition(
                    nodeId: node.id,
                    node: node,
                    x: lane.x,
                    y: y,
                    lane: lane,
                    landingType: isLast ? .big : .small,
                    blockKey: block.blockKey,
                    displayLabel: displayLabel,
                    displayIcon: displayIcon
                )
            )
            if !isLast {
                y += (i == count - 2) ? c.yBeforeBig : c.yStageGap
            }
        }

        let bigLandingY = positions.last?.y ?? firstNodeY
        let doorY = bigLandingY + c.yDoorOffsetFromBig
        let endY = bigLandingY + c.bigLandingHeight / 2 + c.yDoorToNextHeader

        let layout = DefenseDescentBlockLayout(
            blockKey: block.blockKey,
            blockIndex: blockIndex,
            blockId: block.id,
            label: block.label,
            labelEn: block.labelEn,
            i18n: block.i18n,
            headerY: headerY,
            doorY: doorY,
            bigLandingY: bigLandingY,
            startY: startY,
            endY: endY,
            nodes: positions
        )
        return (layout, stageLabel)
    }

    static func build(
        blocks: [PlayMapBlock],
        nodes: [PlayMapNode],
        tier: PlayMapTier
    ) -> DefenseDescentLayout {
        let tierBlocks = blocks
            .filter { $0.tier == tier }
            .sorted { $0.sortOrder < $1.sortOrder }

        var blockLayouts: [DefenseDescentBlockLayout] = []
        var nodePositions: [UUID: DefenseDescentNodePosition] = [:]
        var cursorY: CGFloat = 0
        var stageLabel = 0

        for (blockIndex, block) in tierBlocks.enumerated() {
            let built = buildLayout(
                for: block,
                blockIndex: blockIndex,
                nodes: nodes,
                startY: cursorY,
                stageLabelOffset: stageLabel
            )
            blockLayouts.append(built.layout)
            built.layout.nodes.forEach { nodePositions[$0.nodeId] = $0 }
            cursorY = built.layout.endY
            stageLabel = built.nextStageLabel
        }

        let totalHeight = blockLayouts.last?.endY ?? 0
        return DefenseDescentLayout(
            logicalWidth: DefenseDescentLayoutConstants.logicalWidth,
            totalHeight: totalHeight,
            blocks: blockLayouts,
            nodePositions: nodePositions
        )
    }
}

enum DefenseDescentAccess {
    static func isBlockUnlocked(
        blockIndex: Int,
        blockLayouts: [DefenseDescentBlockLayout],
        clearedNodeIds: Set<UUID>,
        isPremium: Bool
    ) -> Bool {
        if blockIndex == 0 { return true }
        if !isPremium && blockIndex >= 1 { return false }
        guard blockIndex > 0, blockIndex - 1 < blockLayouts.count else { return blockIndex == 0 }
        let prev = blockLayouts[blockIndex - 1]
        if prev.nodes.isEmpty { return true }
        return prev.nodes.allSatisfy { node in
            !PlayMapProgression.isProgressionGate(node.node) || clearedNodeIds.contains(node.nodeId)
        }
    }

    static func isNodeUnlocked(
        nodeId: UUID,
        blockLayouts: [DefenseDescentBlockLayout],
        clearedNodeIds: Set<UUID>,
        isPremium: Bool
    ) -> Bool {
        // Check block premium gate before allowing cleared-node replay.
        for blockLayout in blockLayouts {
            guard let nodeIndex = blockLayout.nodes.firstIndex(where: { $0.nodeId == nodeId }) else {
                continue
            }
            if !isPremium && blockLayout.blockIndex >= 1 {
                return false
            }
            if clearedNodeIds.contains(nodeId) {
                return true
            }
            guard isBlockUnlocked(
                blockIndex: blockLayout.blockIndex,
                blockLayouts: blockLayouts,
                clearedNodeIds: clearedNodeIds,
                isPremium: isPremium
            ) else {
                return false
            }
            for prior in blockLayout.nodes.prefix(nodeIndex) {
                guard PlayMapProgression.isProgressionGate(prior.node) else { continue }
                if !clearedNodeIds.contains(prior.nodeId) {
                    return false
                }
            }
            return true
        }
        return false
    }

    static func unlockedNodeIds(
        blockLayouts: [DefenseDescentBlockLayout],
        clearedNodeIds: Set<UUID>,
        isPremium: Bool
    ) -> Set<UUID> {
        var unlocked = Set<UUID>()
        for blockLayout in blockLayouts {
            for node in blockLayout.nodes where isNodeUnlocked(
                nodeId: node.nodeId,
                blockLayouts: blockLayouts,
                clearedNodeIds: clearedNodeIds,
                isPremium: isPremium
            ) {
                unlocked.insert(node.nodeId)
            }
        }
        return unlocked
    }

    static func findFrontierNodeId(
        blockLayouts: [DefenseDescentBlockLayout],
        clearedNodeIds: Set<UUID>,
        isPremium: Bool
    ) -> UUID? {
        var lastUnlockedNodeId: UUID?
        for blockLayout in blockLayouts {
            guard isBlockUnlocked(
                blockIndex: blockLayout.blockIndex,
                blockLayouts: blockLayouts,
                clearedNodeIds: clearedNodeIds,
                isPremium: isPremium
            ) else { continue }
            if let tailNodeId = blockLayout.nodes.last?.nodeId {
                lastUnlockedNodeId = tailNodeId
            }
            for node in blockLayout.nodes where
                PlayMapProgression.isProgressionGate(node.node)
                && !clearedNodeIds.contains(node.nodeId)
            {
                return node.nodeId
            }
        }
        return lastUnlockedNodeId
    }

    static func accessibleBlockIndex(
        blockLayouts: [DefenseDescentBlockLayout],
        clearedNodeIds: Set<UUID>,
        isPremium: Bool
    ) -> Int {
        guard let frontier = findFrontierNodeId(
            blockLayouts: blockLayouts,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        ) else {
            return 0
        }
        guard let blockIndex = blockLayouts.firstIndex(where: { block in
            block.nodes.contains(where: { $0.nodeId == frontier })
        }) else { return 0 }
        let block = blockLayouts[blockIndex]
        let blockCleared = !block.nodes.isEmpty
            && block.nodes.allSatisfy { clearedNodeIds.contains($0.nodeId) }
        if blockCleared {
            let nextIndex = blockIndex + 1
            if nextIndex < blockLayouts.count,
               isBlockUnlocked(
                   blockIndex: nextIndex,
                   blockLayouts: blockLayouts,
                   clearedNodeIds: clearedNodeIds,
                   isPremium: isPremium
               ) {
                return nextIndex
            }
        }
        return blockIndex
    }

    static func countStageNodes(in layout: DefenseDescentLayout) -> Int {
        layout.blocks.reduce(0) { partial, block in
            partial + block.nodes.filter { $0.node.nodeKind == .stage }.count
        }
    }

    static func countClearedStageNodes(
        in layout: DefenseDescentLayout,
        clearedNodeIds: Set<UUID>
    ) -> Int {
        layout.blocks.reduce(0) { partial, block in
            partial + block.nodes.filter {
                $0.node.nodeKind == .stage && clearedNodeIds.contains($0.nodeId)
            }.count
        }
    }
}
