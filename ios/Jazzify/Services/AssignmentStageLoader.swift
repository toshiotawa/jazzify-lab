import Foundation

enum AssignmentStageLoader {
    static func ensureSurvivalCatalogLoadedIfNeeded(
        category: SurvivalMapCategory,
        stageNumber: Int
    ) async {
        if SurvivalStageCatalog.stage(byNumber: stageNumber, in: category) != nil {
            return
        }
        async let fetchedStages = SupabaseService.shared.fetchSurvivalStages()
        async let fetchedBlocks = SupabaseService.shared.fetchSurvivalStageBlocks()
        async let fetchedCompositeStages = SupabaseService.shared.fetchSurvivalCompositePhraseStages()
        async let fetchedCompositeSources = SupabaseService.shared.fetchSurvivalCompositePhraseSources()
        let rows = try? await fetchedStages
        let blockRows = (try? await fetchedBlocks) ?? []
        let compositeStages = (try? await fetchedCompositeStages) ?? []
        let compositeSources = (try? await fetchedCompositeSources) ?? []
        if let rows, !rows.isEmpty {
            SurvivalStageCatalog.load(
                rows: rows,
                blockLabelRows: blockRows,
                compositeStageRows: compositeStages,
                compositeSourceRows: compositeSources
            )
        }
    }

    struct DefenseLaunchPayload: Sendable {
        let stage: DefenseStageDefinition
        let difficulty: DefenseDifficultyDefinition
    }

    static func loadDefenseLaunch(stageId: UUID) async throws -> DefenseLaunchPayload? {
        guard let stage = try await SupabaseService.shared.fetchDefenseStageDetail(
            stageId: stageId.uuidString.lowercased()
        ),
        stage.hasPlayableQuestions,
        let difficulty = try await SupabaseService.shared.fetchDefenseDifficultyLevel(
            level: stage.difficultyLevel,
            attackTrigger: stage.attackTrigger
        ) else {
            return nil
        }
        return DefenseLaunchPayload(stage: stage, difficulty: difficulty)
    }

    struct SurvivalLaunchPayload: Sendable {
        let stage: SurvivalStageDefinition
        let configOverride: SurvivalStageConfig
        let lessonRuntime: ResolvedSurvivalLessonRuntime
        let productionHintModes: ResolvedProductionHintModes
    }

    static func loadSurvivalLaunch(
        stageNumber: Int,
        mapCategory: SurvivalMapCategory
    ) async throws -> SurvivalLaunchPayload? {
        await ensureSurvivalCatalogLoadedIfNeeded(category: mapCategory, stageNumber: stageNumber)
        guard let stage = SurvivalStageCatalog.stage(byNumber: stageNumber, in: mapCategory) else {
            return nil
        }
        let baseConfig = (try? await SupabaseService.shared.fetchSurvivalStageConfig(
            difficulty: stage.difficulty.rawValue,
            stageType: stage.survivalBgmConfigStageType
        )) ?? SurvivalStageConfig.default
        let isBossStage = SurvivalBossEngine.isBlockLastStage(
            stageNumber: stage.stageNumber,
            in: stage.mapCategory
        ) || stage.isCompositePhraseBossStage
        let runtime = SurvivalLessonConfig.resolveSurvivalLessonRuntime(
            overrides: nil,
            stage: stage,
            baseConfig: baseConfig,
            isBossStage: isBossStage,
            isCompositeBoss: stage.isCompositePhraseBossStage
        )
        let hintModes = SurvivalLessonConfig.resolveProductionHintModes(
            stage: stage,
            overrideStaffRaw: nil,
            overrideKeyboardRaw: nil
        )
        let lessonConfig = SurvivalLessonConfig.configWithLessonRuntime(
            base: baseConfig,
            runtime: runtime,
            stageType: stage.survivalBgmConfigStageType
        )
        return SurvivalLaunchPayload(
            stage: stage,
            configOverride: lessonConfig,
            lessonRuntime: runtime,
            productionHintModes: hintModes
        )
    }

    struct BalloonRushLaunchPayload: Sendable {
        let stage: BalloonRushStageDefinition
        let productionHintModes: ResolvedProductionHintModes
    }

    static func loadBalloonRushLaunch(stageId: UUID) async throws -> BalloonRushLaunchPayload? {
        guard let stage = try await SupabaseService.shared.fetchBalloonRushStageById(stageId) else {
            return nil
        }
        let presentation = BalloonRushSurvivalBridge.presentationStage(
            from: stage,
            allowedChordIds: stage.resolvedAllowedChordIds()
        )
        let hintModes = SurvivalLessonConfig.resolveProductionHintModes(
            stage: presentation,
            overrideStaffRaw: nil,
            overrideKeyboardRaw: nil
        )
        return BalloonRushLaunchPayload(stage: stage, productionHintModes: hintModes)
    }
}