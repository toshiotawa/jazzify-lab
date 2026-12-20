import SwiftUI

/// フレーズディフェンスの魔王城降下マップ（Web `DefenseDescentMap` 相当）。
struct DefenseDescentMapView: View {
    let locale: AppLocale
    let isPremium: Bool
    let mode: PlayMapMode
    let blocks: [PlayMapBlock]
    let nodes: [PlayMapNode]
    let clears: [PlayMapNodeClear]
    @Binding var pendingSelectNodeId: UUID?
    let onSelectNode: (PlayMapNode, Bool) -> Void
    let onSelectQuestNode: (PlayMapNode) -> Void
    let onRequestUpgrade: () -> Void
    let onOpenEndlessRanking: ((UUID) -> Void)?

    @Environment(\.horizontalSizeClass) private var horizontalSizeClass
    @State private var selectedNodeId: UUID?
    @State private var scrollTargetY: CGFloat?
    @State private var scrollAnimated = false
    @State private var showMobileSheet = false
    @State private var pendingStageLaunch: (node: PlayMapNode, practiceMode: Bool)?
    @State private var pendingEndlessRankingNodeId: UUID?
    @State private var selectedNodePrefetchTask: Task<Void, Never>?

    private var isEnglishCopy: Bool { locale == .en }

    private var clearedNodeIds: Set<UUID> {
        Set(clears.map(\.nodeId))
    }

    private var clearByNodeId: [UUID: PlayMapNodeClear] {
        Dictionary(uniqueKeysWithValues: clears.map { ($0.nodeId, $0) })
    }

    private var layout: DefenseDescentLayout {
        DefenseDescentLayoutBuilder.build(blocks: blocks, nodes: nodes, tier: .advanced)
    }

    private var frontierNodeId: UUID? {
        DefenseDescentAccess.findFrontierNodeId(
            blockLayouts: layout.blocks,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        )
    }

    private var accessibleBlockIndex: Int {
        DefenseDescentAccess.accessibleBlockIndex(
            blockLayouts: layout.blocks,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        )
    }

    private var selectedNode: PlayMapNode? {
        guard let selectedNodeId else { return nil }
        return nodes.first { $0.id == selectedNodeId }
    }

    private var selectedBlockIndex: Int {
        guard let selectedNodeId else { return accessibleBlockIndex }
        return layout.blocks.first(where: { block in
            block.nodes.contains(where: { $0.nodeId == selectedNodeId })
        })?.blockIndex ?? accessibleBlockIndex
    }

    private var panelBlock: DefenseDescentBlockLayout? {
        layout.blocks[safe: selectedBlockIndex] ?? layout.blocks.first
    }

    private var panelBlockClearedCount: Int {
        guard let panelBlock else { return 0 }
        return panelBlock.nodes.filter {
            $0.node.nodeKind == .stage && clearedNodeIds.contains($0.nodeId)
        }.count
    }

    private var unlockedNodeIds: Set<UUID> {
        DefenseDescentAccess.unlockedNodeIds(
            blockLayouts: layout.blocks,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        )
    }

    private var selectedNodeUnlocked: Bool {
        guard let selectedNode else { return false }
        return DefenseDescentAccess.isNodeUnlocked(
            nodeId: selectedNode.id,
            blockLayouts: layout.blocks,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        )
    }

    private var startLocked: Bool {
        !isPremium && selectedBlockIndex >= 1 && !selectedNodeUnlocked
    }

    private var showSidePanelInline: Bool {
        horizontalSizeClass == .regular
    }

    var body: some View {
        GeometryReader { proxy in
            HStack(spacing: 0) {
                VStack(spacing: 0) {
                    mapViewport(width: proxy.size.width - (showSidePanelInline ? 320 : 0))
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)

                if showSidePanelInline {
                    sidePanel
                        .frame(width: 320)
                        .padding(.trailing, 8)
                        .padding(.vertical, 8)
                }
            }
        }
        .background(Color(hex: "09070f"))
        .sheet(isPresented: Binding(
            get: { !showSidePanelInline && showMobileSheet && selectedNode != nil },
            set: { if !$0 { showMobileSheet = false } }
        ), onDismiss: {
            consumePendingSheetActionsIfNeeded()
        }) {
            NavigationStack {
                sidePanel
                    .navigationTitle(selectedNode?.localizedTitle(locale) ?? "")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button(isEnglishCopy ? "Close" : "閉じる") {
                                showMobileSheet = false
                            }
                        }
                    }
            }
            .presentationDetents([.large])
            .presentationDragIndicator(.visible)
        }
        .onChange(of: pendingSelectNodeId) { nodeId in
            guard let nodeId else { return }
            consumePendingSelectNode(nodeId)
        }
        .onAppear {
            if let nodeId = pendingSelectNodeId {
                consumePendingSelectNode(nodeId)
            }
        }
    }

    private var sidePanel: some View {
        DefenseDescentSidePanel(
            locale: locale,
            totalClearedCount: DefenseDescentAccess.countClearedStageNodes(
                in: layout,
                clearedNodeIds: clearedNodeIds
            ),
            totalStageNodes: DefenseDescentAccess.countStageNodes(in: layout),
            activeBlock: panelBlock,
            blockClearedCount: panelBlockClearedCount,
            selectedNode: selectedNode,
            selectedNodeCleared: selectedNode.map { clearedNodeIds.contains($0.id) } ?? false,
            selectedNodeUnlocked: selectedNodeUnlocked,
            bestSurviveSec: selectedNode.flatMap { clearByNodeId[$0.id]?.bestSurviveSec },
            bestStarRank: selectedNode.flatMap { clearByNodeId[$0.id]?.bestStarRank },
            bestEndlessEnemiesDefeated: selectedNode.flatMap { clearByNodeId[$0.id]?.bestEndlessEnemiesDefeated },
            onOpenEndlessRanking: {
                guard onOpenEndlessRanking != nil, let selectedNode else { return nil as (() -> Void)? }
                return { handleOpenEndlessRanking(selectedNode.id) }
            }(),
            startLocked: startLocked,
            onStart: handleStart,
            onStartPractice: handleStartPractice,
            onStartPerformance: handleStartPerformance,
            onRequestUpgrade: onRequestUpgrade
        )
    }

    @ViewBuilder
    private func mapViewport(width: CGFloat) -> some View {
        let mapScale = currentScale(for: width)
        let worldWidth = max(width, ceil(SurvivalDescentLayoutConstants.logicalWidth * mapScale))
        let worldHeight = ceil(layout.totalHeight * mapScale)
        let contentToken = mapContentSignature(selectedNodeId: selectedNodeId)
        let scrollToken = mapScrollSignature()

        UIKitVerticalScrollView(
            contentSize: CGSize(width: worldWidth, height: worldHeight),
            scrollTargetY: $scrollTargetY,
            animated: scrollAnimated,
            contentToken: contentToken
        ) {
            DefenseDescentMapContent(
                layout: layout,
                locale: locale,
                clearedNodeIds: clearedNodeIds,
                clearByNodeId: clearByNodeId,
                unlockedNodeIds: unlockedNodeIds,
                accessibleBlockIndex: accessibleBlockIndex,
                frontierNodeId: frontierNodeId,
                selectedNodeId: $selectedNodeId,
                worldWidth: worldWidth,
                worldHeight: worldHeight,
                scale: mapScale,
                isPremium: isPremium,
                onNodeTap: handleNodeTap
            )
        }
        .onAppear {
            refreshScroll(scale: mapScale, animated: false)
        }
        .onChange(of: scrollToken) { _ in
            refreshScroll(scale: mapScale, animated: false)
        }
    }

    private func currentScale(for width: CGFloat) -> CGFloat {
        let raw = min(max(0.6, width / SurvivalDescentLayoutConstants.logicalWidth), 2.2)
        return (raw * 100).rounded() / 100
    }

    /// ホストしたマップ描画を差し替える合図。選択中ノードの強調も更新する。
    private func mapContentSignature(selectedNodeId: UUID?) -> AnyHashable {
        var hasher = Hasher()
        hasher.combine(mapScrollSignature())
        hasher.combine(selectedNodeId)
        return hasher.finalize()
    }

    /// 現在地への自動スクロール。選択の変更では再スクロールしない。
    private func mapScrollSignature() -> AnyHashable {
        var hasher = Hasher()
        hasher.combine(accessibleBlockIndex)
        hasher.combine(frontierNodeId)
        hasher.combine(clearedNodeIds.count)
        for id in clearedNodeIds.sorted(by: { $0.uuidString < $1.uuidString }) {
            hasher.combine(id)
            hasher.combine(clearByNodeId[id]?.bestStarRank ?? 0)
        }
        return hasher.finalize()
    }

    private func refreshScroll(scale: CGFloat, animated: Bool) {
        scrollAnimated = animated
        guard let frontierNodeId,
              let pos = layout.position(for: frontierNodeId) else {
            scrollTargetY = 0
            return
        }
        scrollTargetY = ceil(pos.y * scale)
    }

    private func handleNodeTap(_ nodeId: UUID, blockIndex: Int) {
        let nodeUnlocked = DefenseDescentAccess.isNodeUnlocked(
            nodeId: nodeId,
            blockLayouts: layout.blocks,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        )
        if !nodeUnlocked {
            if !isPremium && blockIndex >= 1
                && !DefenseDescentAccess.isBlockUnlocked(
                    blockIndex: blockIndex,
                    blockLayouts: layout.blocks,
                    clearedNodeIds: clearedNodeIds,
                    isPremium: isPremium
                ) {
                onRequestUpgrade()
            }
            return
        }
        selectedNodeId = nodeId
        selectedNodePrefetchTask?.cancel()
        if let stageId = nodes.first(where: { $0.id == nodeId })?.defenseStageId {
            selectedNodePrefetchTask = Task {
                await AssignmentStageLoader.preloadDefenseStageAndAudio(stageId: stageId)
            }
        } else {
            selectedNodePrefetchTask = nil
        }
        if !showSidePanelInline {
            showMobileSheet = true
        }
        if let pos = layout.position(for: nodeId) {
            scrollAnimated = true
            scrollTargetY = ceil(pos.y * currentScale(for: UIScreen.main.bounds.width))
        }
    }

    private func closeMobileSheetIfNeeded() {
        showMobileSheet = false
    }

    private func handleStart() {
        guard let selectedNode, selectedNodeUnlocked else { return }
        closeMobileSheetIfNeeded()
        switch selectedNode.nodeKind {
        case .quest:
            onSelectQuestNode(selectedNode)
        case .tutorial:
            onSelectNode(selectedNode, false)
        case .stage:
            break
        }
    }

    private func handleStartPractice() {
        guard let selectedNode, selectedNodeUnlocked, selectedNode.nodeKind == .stage else { return }
        launchStageNode(selectedNode, practiceMode: true)
    }

    private func handleStartPerformance() {
        guard let selectedNode, selectedNodeUnlocked, selectedNode.nodeKind == .stage else { return }
        launchStageNode(selectedNode, practiceMode: false)
    }

    private func launchStageNode(_ node: PlayMapNode, practiceMode: Bool) {
        if showSidePanelInline || !showMobileSheet {
            onSelectNode(node, practiceMode)
            return
        }
        pendingStageLaunch = (node, practiceMode)
        closeMobileSheetIfNeeded()
    }

    private func handleOpenEndlessRanking(_ nodeId: UUID) {
        guard let onOpenEndlessRanking else { return }
        if showSidePanelInline || !showMobileSheet {
            onOpenEndlessRanking(nodeId)
            return
        }
        pendingEndlessRankingNodeId = nodeId
        closeMobileSheetIfNeeded()
    }

    private func consumePendingSheetActionsIfNeeded() {
        if let pending = pendingStageLaunch {
            pendingStageLaunch = nil
            onSelectNode(pending.node, pending.practiceMode)
            return
        }
        if let nodeId = pendingEndlessRankingNodeId {
            pendingEndlessRankingNodeId = nil
            onOpenEndlessRanking?(nodeId)
        }
    }

    private func consumePendingSelectNode(_ nodeId: UUID) {
        pendingSelectNodeId = nil
        let blockIndex = layout.blocks.first(where: { block in
            block.nodes.contains(where: { $0.nodeId == nodeId })
        })?.blockIndex ?? accessibleBlockIndex
        handleNodeTap(nodeId, blockIndex: blockIndex)
    }
}

private struct DefenseDescentMapContent: View {
    let layout: DefenseDescentLayout
    let locale: AppLocale
    let clearedNodeIds: Set<UUID>
    let clearByNodeId: [UUID: PlayMapNodeClear]
    let unlockedNodeIds: Set<UUID>
    let accessibleBlockIndex: Int
    let frontierNodeId: UUID?
    @Binding var selectedNodeId: UUID?
    let worldWidth: CGFloat
    let worldHeight: CGFloat
    let scale: CGFloat
    let isPremium: Bool
    let onNodeTap: (UUID, Int) -> Void

    var body: some View {
        let horizontalOffset = (worldWidth - SurvivalDescentLayoutConstants.logicalWidth * scale) / 2

        ZStack(alignment: .topLeading) {
            SurvivalDescentBackgroundView(
                widthPx: worldWidth,
                heightPx: worldHeight,
                scale: scale,
                tintBlocks: layout.blocks.map {
                    DescentMapTintBand(
                        blockKey: $0.blockKey,
                        blockIndex: $0.blockIndex,
                        startY: $0.startY,
                        endY: $0.endY
                    )
                },
                accessibleBlockIndex: accessibleBlockIndex
            )

            ForEach(layout.blocks) { blockLayout in
                DefenseDescentBlockContent(
                    blockLayout: blockLayout,
                    allBlockLayouts: layout.blocks,
                    hasNextBlock: blockLayout.blockIndex + 1 < layout.blocks.count,
                    clearedNodeIds: clearedNodeIds,
                    clearByNodeId: clearByNodeId,
                    unlockedNodeIds: unlockedNodeIds,
                    accessibleBlockIndex: accessibleBlockIndex,
                    frontierNodeId: frontierNodeId,
                    selectedNodeId: $selectedNodeId,
                    scale: scale,
                    horizontalOffset: horizontalOffset,
                    isPremium: isPremium,
                    locale: locale,
                    onNodeTap: onNodeTap
                )
            }

            ForEach(layout.blocks) { blockLayout in
                if blockLayout.blockIndex > accessibleBlockIndex {
                    SurvivalDescentDimVeil(
                        startY: blockLayout.startY,
                        endY: blockLayout.endY,
                        widthPx: worldWidth,
                        scale: scale
                    )
                }
            }

            if let frontierBlock = layout.blocks.first(where: { $0.blockIndex == accessibleBlockIndex }) {
                let theme = SurvivalDescentThemeCatalog.theme(for: frontierBlock.blockIndex)
                SurvivalDescentFloatingEmber(
                    startY: frontierBlock.startY,
                    endY: frontierBlock.endY,
                    widthPx: worldWidth,
                    scale: scale,
                    color: theme.lanternCore,
                    count: 6
                )
            }

            if let frontierNodeId,
               let frontierPos = layout.position(for: frontierNodeId) {
                SurvivalDescentCharacterView(
                    xPx: frontierPos.x * scale + horizontalOffset,
                    yPx: frontierPos.y * scale,
                    scale: scale,
                    facing: frontierFacing(for: frontierNodeId),
                    animateBreathe: false
                )
            }
        }
        .frame(width: worldWidth, height: worldHeight)
    }

    private func frontierFacing(for nodeId: UUID) -> SurvivalDescentCharacterView.Facing {
        guard let frontierPos = layout.position(for: nodeId) else { return .center }
        guard let block = layout.blocks.first(where: { $0.nodes.contains(where: { $0.nodeId == nodeId }) }),
              let index = block.nodes.firstIndex(where: { $0.nodeId == nodeId }) else {
            return .center
        }
        let next = block.nodes[safe: index + 1]
        guard let next else { return .center }
        if next.x > frontierPos.x { return .right }
        if next.x < frontierPos.x { return .left }
        return .center
    }
}

private struct DefenseDescentBlockContent: View {
    let blockLayout: DefenseDescentBlockLayout
    let allBlockLayouts: [DefenseDescentBlockLayout]
    let hasNextBlock: Bool
    let clearedNodeIds: Set<UUID>
    let clearByNodeId: [UUID: PlayMapNodeClear]
    let unlockedNodeIds: Set<UUID>
    let accessibleBlockIndex: Int
    let frontierNodeId: UUID?
    @Binding var selectedNodeId: UUID?
    let scale: CGFloat
    let horizontalOffset: CGFloat
    let isPremium: Bool
    let locale: AppLocale
    let onNodeTap: (UUID, Int) -> Void

    var body: some View {
        let theme = SurvivalDescentThemeCatalog.theme(for: blockLayout.blockIndex)
        let filter = SurvivalDescentThemeCatalog.filter(for: blockLayout.blockIndex)
        let locked = blockLayout.blockIndex > accessibleBlockIndex
        let doorOpened = !blockLayout.nodes.isEmpty
            && blockLayout.nodes.allSatisfy { clearedNodeIds.contains($0.nodeId) }
        let isFrontierBlock = blockLayout.blockIndex == accessibleBlockIndex
        let isEnglishCopy = locale == .en
        let depthLabel = isEnglishCopy
            ? "FLOOR \(blockLayout.blockIndex + 1)"
            : "第\(blockLayout.blockIndex + 1)階層"

        ForEach(Array(stairConnectors.enumerated()), id: \.offset) { _, pair in
            SurvivalDescentStairConnector(
                from: CGPoint(
                    x: pair.from.x + horizontalOffset / scale,
                    y: pair.from.y
                ),
                to: CGPoint(
                    x: pair.to.x + horizontalOffset / scale,
                    y: pair.to.y
                ),
                scale: scale,
                theme: theme,
                highlighted: pair.highlighted,
                dim: locked
            )
        }

        ForEach(blockLayout.nodes) { nodePos in
            SurvivalDescentLandingPlatform(
                type: nodePos.landingType == .big ? .big : .small,
                xPx: nodePos.x * scale + horizontalOffset,
                yPx: nodePos.y * scale,
                scale: scale,
                theme: theme,
                filter: filter,
                dim: locked
            )
        }

        let headerCenterX = SurvivalDescentLayoutConstants.laneCenterX * scale + horizontalOffset
        let lanternY = blockLayout.headerY * scale + 6 * scale
        let lanternOffsetX = max(110, 150 * scale)

        SurvivalDescentBlockLantern(
            xPx: headerCenterX - lanternOffsetX,
            yPx: lanternY,
            scale: scale,
            theme: theme,
            lit: !locked && (doorOpened || isFrontierBlock),
            dim: locked,
            side: .left,
            animated: isFrontierBlock
        )
        SurvivalDescentBlockLantern(
            xPx: headerCenterX + lanternOffsetX,
            yPx: lanternY,
            scale: scale,
            theme: theme,
            lit: !locked && (doorOpened || isFrontierBlock),
            dim: locked,
            side: .right,
            animated: isFrontierBlock
        )

        SurvivalDescentBlockHeaderPlate(
            label: isEnglishCopy ? blockLayout.labelEn : blockLayout.label,
            depthLabel: depthLabel,
            theme: theme,
            locked: locked,
            cleared: doorOpened,
            xPx: headerCenterX,
            yPx: blockLayout.headerY * scale,
            scale: scale
        )

        if let lastNode = blockLayout.nodes.last {
            if hasNextBlock {
                SurvivalDescentDoorView(
                    xPx: lastNode.x * scale + horizontalOffset,
                    yPx: (lastNode.y - 10) * scale,
                    scale: scale,
                    theme: theme,
                    filter: filter,
                    opened: doorOpened,
                    dim: locked
                )
            }
            SurvivalDescentBlockSeal(
                xPx: lastNode.x * scale + horizontalOffset,
                yPx: (lastNode.y - 70) * scale,
                scale: scale,
                theme: theme,
                opened: doorOpened,
                dim: locked,
                animated: isFrontierBlock
            )
        }

        ForEach(blockLayout.nodes) { nodePos in
            let cleared = clearedNodeIds.contains(nodePos.nodeId)
            let starRankLabel: String? = (nodePos.node.nodeKind == .stage && cleared)
                ? DefenseCallResponseTier.formatStarRank(clearByNodeId[nodePos.nodeId]?.bestStarRank)
                : nil
            SurvivalDescentStageNode(
                stageNumber: 0,
                xPx: nodePos.x * scale + horizontalOffset,
                yPx: nodePos.y * scale,
                scale: scale,
                theme: theme,
                isCurrent: nodePos.nodeId == frontierNodeId,
                isCleared: cleared,
                isUnlocked: unlockedNodeIds.contains(nodePos.nodeId),
                isSelected: selectedNodeId == nodePos.nodeId,
                requiresPremium: false,
                isMixed: false,
                dim: locked,
                onTap: {
                    selectedNodeId = nodePos.nodeId
                    onNodeTap(nodePos.nodeId, blockLayout.blockIndex)
                },
                displayLabel: nodePos.displayLabel,
                displayIcon: nodePos.displayIcon,
                starRankLabel: starRankLabel
            )
        }
    }

    private struct StairPair {
        let from: CGPoint
        let to: CGPoint
        let highlighted: Bool
    }

    private var stairConnectors: [StairPair] {
        var pairs: [StairPair] = []
        let nodes = blockLayout.nodes
        for i in 0..<max(0, nodes.count - 1) {
            let a = nodes[i]
            let b = nodes[i + 1]
            let highlighted = clearedNodeIds.contains(a.nodeId)
                && !clearedNodeIds.contains(b.nodeId)
                && unlockedNodeIds.contains(b.nodeId)
            pairs.append(
                StairPair(
                    from: CGPoint(x: a.x, y: a.y),
                    to: CGPoint(x: b.x, y: b.y),
                    highlighted: highlighted
                )
            )
        }
        return pairs
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        guard indices.contains(index) else { return nil }
        return self[index]
    }
}
