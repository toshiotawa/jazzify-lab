import Foundation

enum DefenseGuidanceReason: Equatable, Sendable {
    case tutorial
    case nextStage
}

enum DefenseTrainingGuidance: Equatable, Sendable {
    case openDefense(
        tier: PlayMapTier,
        nodeId: UUID,
        nodeTitle: String,
        reason: DefenseGuidanceReason
    )
    case defenseBlockComplete
    case openTraining
    case none
}

enum DefenseTrainingPromptKind: Equatable, Sendable {
    case resume
    case nextStep
}

enum DefenseTrainingGuidanceResolver {
    private static func sortedTierBlocks(
        _ blocks: [PlayMapBlock],
        tier: PlayMapTier
    ) -> [PlayMapBlock] {
        blocks
            .filter { $0.tier == tier }
            .sorted { $0.sortOrder < $1.sortOrder }
    }

    private static let playTier: PlayMapTier = .advanced

    private static func findDefenseTutorialNode(
        blocks: [PlayMapBlock],
        nodes: [PlayMapNode]
    ) -> PlayMapNode? {
        guard let block0 = sortedTierBlocks(blocks, tier: playTier).first else {
            return nil
        }
        return nodes.first { $0.blockId == block0.id && $0.nodeKind == .tutorial }
    }

    private static func nodeDisplayTitle(_ node: PlayMapNode, locale: AppLocale) -> String {
        node.localizedTitle(locale)
    }

    private static func isBlockFullyCleared(
        block: PlayMapBlock,
        nodes: [PlayMapNode],
        clearedNodeIds: Set<UUID>
    ) -> Bool {
        let stages = nodes.filter { $0.blockId == block.id && $0.nodeKind == .stage }
        guard !stages.isEmpty else { return false }
        return stages.allSatisfy { clearedNodeIds.contains($0.id) }
    }

    private static func findNextUnclearedStageInBlock(
        block: PlayMapBlock,
        nodes: [PlayMapNode],
        clearedNodeIds: Set<UUID>
    ) -> PlayMapNode? {
        let stages = nodes
            .filter { $0.blockId == block.id && $0.nodeKind == .stage }
            .sorted { $0.sortOrder < $1.sortOrder }
        return stages.first { !clearedNodeIds.contains($0.id) }
    }

    private static func resolvePlayableFrontier(
        tier: PlayMapTier,
        blocks: [PlayMapBlock],
        nodes: [PlayMapNode],
        clearedNodeIds: Set<UUID>,
        isPremium: Bool,
        locale: AppLocale
    ) -> DefenseTrainingGuidance? {
        let layout = DefenseDescentLayoutBuilder.build(
            blocks: blocks,
            nodes: nodes,
            tier: tier
        )
        guard let frontierId = DefenseDescentAccess.findFrontierNodeId(
            blockLayouts: layout.blocks,
            clearedNodeIds: clearedNodeIds,
            isPremium: isPremium
        ) else {
            return nil
        }
        guard let frontierNode = nodes.first(where: { $0.id == frontierId }) else {
            return nil
        }
        guard PlayMapProgression.isProgressionGate(frontierNode),
              !clearedNodeIds.contains(frontierId),
              DefenseDescentAccess.isNodeUnlocked(
                nodeId: frontierId,
                blockLayouts: layout.blocks,
                clearedNodeIds: clearedNodeIds,
                isPremium: isPremium
              ) else {
            return nil
        }
        return .openDefense(
            tier: tier,
            nodeId: frontierId,
            nodeTitle: nodeDisplayTitle(frontierNode, locale: locale),
            reason: .nextStage
        )
    }

    private static func resolveTutorialGuidance(
        tutorial: PlayMapNode,
        locale: AppLocale
    ) -> DefenseTrainingGuidance {
        .openDefense(
            tier: playTier,
            nodeId: tutorial.id,
            nodeTitle: nodeDisplayTitle(tutorial, locale: locale),
            reason: .tutorial
        )
    }

    static func resolve(
        isPremium: Bool,
        blocks: [PlayMapBlock],
        nodes: [PlayMapNode],
        clearedNodeIds: Set<UUID>,
        locale: AppLocale
    ) -> DefenseTrainingGuidance {
        guard !blocks.isEmpty, !nodes.isEmpty else {
            return .none
        }

        let tutorial = findDefenseTutorialNode(blocks: blocks, nodes: nodes)
        let tutorialCleared = tutorial.map { clearedNodeIds.contains($0.id) } ?? true
        let floor = sortedTierBlocks(blocks, tier: playTier).first

        if let tutorial, !tutorialCleared {
            return resolveTutorialGuidance(tutorial: tutorial, locale: locale)
        }

        if !isPremium {
            if let floor,
               let nextStage = findNextUnclearedStageInBlock(
                block: floor,
                nodes: nodes,
                clearedNodeIds: clearedNodeIds
               ) {
                return .openDefense(
                    tier: playTier,
                    nodeId: nextStage.id,
                    nodeTitle: nodeDisplayTitle(nextStage, locale: locale),
                    reason: .nextStage
                )
            }
            if let floor,
               isBlockFullyCleared(block: floor, nodes: nodes, clearedNodeIds: clearedNodeIds) {
                return .defenseBlockComplete
            }
            return .openTraining
        }

        if let frontierGuidance = resolvePlayableFrontier(
            tier: playTier,
            blocks: blocks,
            nodes: nodes,
            clearedNodeIds: clearedNodeIds,
            isPremium: true,
            locale: locale
        ) {
            return frontierGuidance
        }

        return .openTraining
    }

    /// 設定ノード終了直後は、全ステージクリア済みでもトレーニングへ送らず次のフレーズへ進める。
    static func resolveAfterTutorial(
        isPremium: Bool,
        blocks: [PlayMapBlock],
        nodes: [PlayMapNode],
        clearedNodeIds: Set<UUID>,
        locale: AppLocale
    ) -> DefenseTrainingGuidance {
        let resolved = resolve(
            isPremium: isPremium,
            blocks: blocks,
            nodes: nodes,
            clearedNodeIds: clearedNodeIds,
            locale: locale
        )
        switch resolved {
        case .openDefense, .defenseBlockComplete:
            return resolved
        case .openTraining, .none:
            let floor = sortedTierBlocks(blocks, tier: playTier).first
            let stage = floor.flatMap { block in
                findNextUnclearedStageInBlock(
                    block: block,
                    nodes: nodes,
                    clearedNodeIds: clearedNodeIds
                ) ?? findFirstStageInBlock(block: block, nodes: nodes)
            }
            guard let stage else {
                return resolved
            }
            return .openDefense(
                tier: playTier,
                nodeId: stage.id,
                nodeTitle: nodeDisplayTitle(stage, locale: locale),
                reason: .nextStage
            )
        }
    }

    private static func findFirstStageInBlock(
        block: PlayMapBlock,
        nodes: [PlayMapNode]
    ) -> PlayMapNode? {
        nodes
            .filter { $0.blockId == block.id && $0.nodeKind == .stage }
            .sorted { $0.sortOrder < $1.sortOrder }
            .first
    }

    static func loadTodayStreakUpdated(profile: Profile?) async -> Bool {
        let timezone = TrainingActivity.resolveUserTimezone(profile: profile)
        let todayKey = TrainingActivity.localDateKey(Date(), timezone: timezone)
        let days = (try? await SupabaseService.shared.fetchTrainingActivityDays(timezone: timezone)) ?? []
        return TrainingActivity.isTodayStreakUpdated(activeDays: Set(days), todayKey: todayKey)
    }

    static func sheetTitle(
        for guidance: DefenseTrainingGuidance,
        kind: DefenseTrainingPromptKind,
        locale: AppLocale,
        todayStreakUpdated: Bool = false
    ) -> String {
        switch kind {
        case .resume:
            switch guidance {
            case .openTraining:
                if todayStreakUpdated {
                    return L10n.t("guidance.keepTraining", locale: locale, namespace: "game")
                }
                return L10n.t("guidance.updateStreak", locale: locale, namespace: "game")
            default:
                return L10n.t("guidance.resume", locale: locale, namespace: "game")
            }
        case .nextStep:
            switch guidance {
            case .openTraining:
                return L10n.t("guidance.niceWork", locale: locale, namespace: "game")
            case .defenseBlockComplete:
                return L10n.t("guidance.clearedFloor1", locale: locale, namespace: "game")
            default:
                return L10n.t("guidance.nextStepAsk", locale: locale, namespace: "game")
            }
        }
    }

    static func blockCompleteTrialLabel(locale: AppLocale) -> String {
        L10n.t("guidance.unlockPremium", locale: locale, namespace: "game")
    }

    static func blockCompleteTrainingLabel(locale: AppLocale) -> String {
        L10n.t("guidance.tryTraining", locale: locale, namespace: "game")
    }

    static func blockCompleteBodyCopy(locale: AppLocale) -> String {
        L10n.t("guidance.floor1ClearedBody", locale: locale, namespace: "game")
    }

    static func blockCompleteNextStepLabel(locale: AppLocale) -> String {
        L10n.t("guidance.seeNext", locale: locale, namespace: "game")
    }

    static func primaryLabel(
        for guidance: DefenseTrainingGuidance,
        locale: AppLocale,
        todayStreakUpdated: Bool = false
    ) -> String? {
        switch guidance {
        case .openDefense(_, _, _, let reason):
            switch reason {
            case .tutorial:
                return L10n.t("guidance.startSetup", locale: locale, namespace: "game")
            case .nextStage:
                return L10n.t("guidance.continueDefense", locale: locale, namespace: "game")
            }
        case .defenseBlockComplete:
            return blockCompleteNextStepLabel(locale: locale)
        case .openTraining:
            if todayStreakUpdated {
                return L10n.t("guidance.goTraining", locale: locale, namespace: "game")
            }
            return L10n.t("guidance.updateStreak", locale: locale, namespace: "game")
        case .none:
            return nil
        }
    }

    /// 通常ステージのクリアリザルト専用。次ステージがあるときだけ表示する。
    static func resultNextStepLabel(
        for guidance: DefenseTrainingGuidance,
        locale: AppLocale
    ) -> String? {
        switch guidance {
        case .openDefense(_, _, _, .nextStage):
            return L10n.t("guidance.nextStage", locale: locale, namespace: "game")
        default:
            return nil
        }
    }

    static func bodyCopy(
        for guidance: DefenseTrainingGuidance,
        locale: AppLocale,
        todayStreakUpdated: Bool = false
    ) -> String? {
        switch guidance {
        case .openDefense(_, _, let nodeTitle, let reason):
            let quoted = locale == .ja ? "「\(nodeTitle)」" : "\"\(nodeTitle)\""
            switch reason {
            case .tutorial:
                return L10n.t("guidance.setupInQuoted", locale: locale, namespace: "game", params: ["quoted": quoted])
            case .nextStage:
                return L10n.t("guidance.nextUpQuoted", locale: locale, namespace: "game", params: ["quoted": quoted])
            }
        case .defenseBlockComplete:
            return blockCompleteBodyCopy(locale: locale)
        case .openTraining:
            if todayStreakUpdated {
                return L10n.t("guidance.streakDone", locale: locale, namespace: "game")
            }
            return L10n.t("guidance.streakTodo", locale: locale, namespace: "game")
        case .none:
            return nil
        }
    }
}
