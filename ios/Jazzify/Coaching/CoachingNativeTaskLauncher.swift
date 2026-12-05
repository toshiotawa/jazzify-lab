import SwiftUI

private struct CoachingDefensePrep: Identifiable {
    let id = UUID()
    let stage: DefenseStageDefinition
    let difficulty: DefenseDifficultyDefinition
    let lessonId: UUID
    let lessonSongId: UUID
    let clearConditions: LessonClearConditions?
    let target: AssignmentClearTarget
}

private struct CoachingDefenseLaunch: Identifiable {
    let id = UUID()
    let prep: CoachingDefensePrep
    let practiceMode: Bool
}

private struct CoachingDefenseResult: Identifiable {
    let id = UUID()
    let prep: CoachingDefensePrep
    let practiceMode: Bool
    let summary: DefenseFinishSummary
}

private struct CoachingEarTrainingLaunch: Identifiable {
    let id = UUID()
    let stageId: UUID
    let lessonContext: EarTrainingLessonContext
    let locale: AppLocale
}

private struct CoachingSurvivalPrep: Identifiable {
    let id = UUID()
    let stage: SurvivalStageDefinition
    let configOverride: SurvivalStageConfig
    let lessonRuntime: ResolvedSurvivalLessonRuntime
    let productionHintModes: ResolvedProductionHintModes
    let lessonId: UUID
    let lessonSongId: UUID
    let clearConditions: LessonClearConditions?
    let target: AssignmentClearTarget
}

private struct CoachingSurvivalLaunch: Identifiable {
    let id = UUID()
    let prep: CoachingSurvivalPrep
    let hintMode: Bool
    let autoRun: Bool
}

private struct CoachingSurvivalTutorialLaunch: Identifiable {
    let id = UUID()
    let target: AssignmentClearTarget
    let scriptId: String
    let clearConditions: LessonClearConditions?
}

private struct CoachingBalloonPrep: Identifiable {
    let id = UUID()
    let stage: BalloonRushStageDefinition
    let productionHintModes: ResolvedProductionHintModes
    let lessonId: UUID
    let lessonSongId: UUID
    let clearConditions: LessonClearConditions?
    let target: AssignmentClearTarget
}

private struct CoachingBalloonLaunch: Identifiable {
    let id = UUID()
    let prep: CoachingBalloonPrep
    let hintMode: Bool
}

private struct CoachingVideoLaunch: Identifiable {
    let id = UUID()
    let stage: VideoLessonStageSummary
    let lessonId: UUID
    let lessonSongId: UUID
    let clearConditions: LessonClearConditions?
    let target: AssignmentClearTarget
    let locale: AppLocale
}

private struct CoachingTrainingPrep: Identifiable {
    let id = UUID()
    let trainingId: UUID
    let trainingTitle: String
    let lessonContext: TrainingLessonContext
}

private struct CoachingTrainingLaunch: Identifiable {
    let id = UUID()
    let trainingId: UUID
    let practiceMode: Bool
    let lessonContext: TrainingLessonContext
}

private struct CoachingTrainingGoalLaunch: Identifiable {
    let id = UUID()
    let goalSetId: UUID
    let coachingGoalTaskId: UUID
    let target: AssignmentClearTarget
}

private struct CoachingInputTutorialLaunch: Identifiable {
    let id = UUID()
    let taskId: UUID
    let target: AssignmentClearTarget
    let clearConditions: LessonClearConditions?
}

struct CoachingNativeTaskLaunchModifier: ViewModifier {
    @Binding var trigger: CoachingNativeLaunchTrigger?
    let locale: AppLocale
    let onDismiss: () -> Void

    private var activeTask: CoachingDayTaskRow? { trigger?.task }

    @EnvironmentObject private var appState: AppState

    @State private var loading = false
    @State private var loadError: String?
    @State private var defensePrep: CoachingDefensePrep?
    @State private var defenseLaunch: CoachingDefenseLaunch?
    @State private var pendingDefenseLaunch: CoachingDefenseLaunch?
    @State private var defenseResult: CoachingDefenseResult?
    @State private var pendingDefenseResult: CoachingDefenseResult?
    @State private var earTrainingLaunch: CoachingEarTrainingLaunch?
    @State private var survivalTutorialLaunch: CoachingSurvivalTutorialLaunch?
    @State private var survivalPrep: CoachingSurvivalPrep?
    @State private var pendingSurvivalLaunch: CoachingSurvivalLaunch?
    @State private var survivalLaunch: CoachingSurvivalLaunch?
    @State private var balloonPrep: CoachingBalloonPrep?
    @State private var pendingBalloonLaunch: CoachingBalloonLaunch?
    @State private var balloonLaunch: CoachingBalloonLaunch?
    @State private var videoLaunch: CoachingVideoLaunch?
    @State private var trainingPrep: CoachingTrainingPrep?
    @State private var trainingLaunch: CoachingTrainingLaunch?
    @State private var trainingGoalLaunch: CoachingTrainingGoalLaunch?
    @State private var inputTutorialLaunch: CoachingInputTutorialLaunch?

    func body(content: Content) -> some View {
        content
            .overlay {
                if loading {
                    GameLaunchLoadingOverlay(
                        locale: locale,
                        tint: .green,
                        message: locale == .ja ? "課題を準備中…" : "Preparing task…"
                    )
                }
            }
            .alert(
                locale == .ja ? "お知らせ" : "Notice",
                isPresented: Binding(
                    get: { loadError != nil },
                    set: { if !$0 { loadError = nil; trigger = nil } }
                )
            ) {
                Button("OK", role: .cancel) {
                    loadError = nil
                    trigger = nil
                }
            } message: {
                Text(loadError ?? "")
            }
            .task(id: trigger?.id) {
                await prepareLaunch()
            }
            .confirmationDialog(
                locale == .ja ? "ディフェンス" : "Defense",
                isPresented: Binding(
                    get: { defensePrep != nil },
                    set: {
                        if !$0 {
                            defensePrep = nil
                            if defenseLaunch == nil { trigger = nil }
                        }
                    }
                ),
                titleVisibility: .visible,
                presenting: defensePrep
            ) { prep in
                Button(locale == .ja ? "練習（記録なし）" : "Practice (not recorded)") {
                    let selected = prep
                    defensePrep = nil
                    Task { @MainActor in
                        await Task.yield()
                        PlayLaunchTiming.begin("DefensePlay")
                        defenseLaunch = CoachingDefenseLaunch(prep: selected, practiceMode: true)
                    }
                }
                Button(locale == .ja ? "本番" : "Performance") {
                    let selected = prep
                    defensePrep = nil
                    Task { @MainActor in
                        await Task.yield()
                        PlayLaunchTiming.begin("DefensePlay")
                        defenseLaunch = CoachingDefenseLaunch(prep: selected, practiceMode: false)
                    }
                }
                Button(locale == .ja ? "キャンセル" : "Cancel", role: .cancel) {
                    defensePrep = nil
                    trigger = nil
                }
            }
            .confirmationDialog(
                locale == .ja ? "トレーニング" : "Training",
                isPresented: Binding(
                    get: { trainingPrep != nil },
                    set: {
                        if !$0 {
                            trainingPrep = nil
                            if trainingLaunch == nil { trigger = nil }
                        }
                    }
                ),
                titleVisibility: .visible,
                presenting: trainingPrep
            ) { prep in
                Button(locale == .ja ? "練習（記録なし）" : "Practice (not recorded)") {
                    let selected = prep
                    trainingPrep = nil
                    Task { @MainActor in
                        await Task.yield()
                        trainingLaunch = CoachingTrainingLaunch(
                            trainingId: selected.trainingId,
                            practiceMode: true,
                            lessonContext: selected.lessonContext
                        )
                    }
                }
                Button(locale == .ja ? "本番" : "Performance") {
                    let selected = prep
                    trainingPrep = nil
                    Task { @MainActor in
                        await Task.yield()
                        trainingLaunch = CoachingTrainingLaunch(
                            trainingId: selected.trainingId,
                            practiceMode: false,
                            lessonContext: selected.lessonContext
                        )
                    }
                }
                Button(locale == .ja ? "キャンセル" : "Cancel", role: .cancel) {
                    trainingPrep = nil
                    trigger = nil
                }
            } message: { prep in
                Text(prep.trainingTitle)
            }
            .sheet(item: $survivalPrep, onDismiss: {
                if let next = pendingSurvivalLaunch {
                    pendingSurvivalLaunch = nil
                    survivalLaunch = next
                } else {
                    trigger = nil
                }
            }) { prep in
                SurvivalRunPrepSheet(
                    stage: prep.stage,
                    locale: locale,
                    variant: .lesson,
                    initialHintMode: false,
                    lessonRuntime: prep.lessonRuntime,
                    onCancel: {
                        pendingSurvivalLaunch = nil
                        survivalPrep = nil
                    },
                    onConfirm: { hintMode, autoRun in
                        pendingSurvivalLaunch = CoachingSurvivalLaunch(
                            prep: prep,
                            hintMode: hintMode,
                            autoRun: prep.stage.playMode == .codeRun ? autoRun : false
                        )
                        survivalPrep = nil
                    }
                )
            }
            .sheet(item: $balloonPrep, onDismiss: {
                if let next = pendingBalloonLaunch {
                    pendingBalloonLaunch = nil
                    balloonLaunch = next
                } else {
                    trigger = nil
                }
            }) { prep in
                SurvivalRunPrepSheet(
                    balloonStage: prep.stage,
                    locale: locale,
                    initialHintMode: false,
                    onCancel: {
                        pendingBalloonLaunch = nil
                        balloonPrep = nil
                    },
                    onConfirm: { hintMode, _ in
                        pendingBalloonLaunch = CoachingBalloonLaunch(prep: prep, hintMode: hintMode)
                        balloonPrep = nil
                    }
                )
            }
            .fullScreenCover(item: $defenseLaunch, onDismiss: {
                if let result = pendingDefenseResult {
                    pendingDefenseResult = nil
                    defenseResult = result
                }
            }) { launch in
                DefenseGameView(
                    stage: launch.prep.stage,
                    difficulty: launch.prep.difficulty,
                    practiceMode: launch.practiceMode,
                    lessonContext: DefenseLessonContext(
                        lessonId: launch.prep.lessonId,
                        lessonSongId: launch.prep.lessonSongId,
                        clearConditions: launch.prep.clearConditions,
                        target: launch.prep.target
                    ),
                    locale: locale,
                    onClose: { closeNative() },
                    onApplyPracticeModeAndRestart: { nextPractice in
                        PlayLaunchTiming.begin("DefensePlay")
                        defenseLaunch = CoachingDefenseLaunch(prep: launch.prep, practiceMode: nextPractice)
                    },
                    onFinished: { summary in
                        pendingDefenseResult = CoachingDefenseResult(
                            prep: launch.prep,
                            practiceMode: launch.practiceMode,
                            summary: summary
                        )
                        defenseLaunch = nil
                    }
                )
                .id(launch.id)
                .environmentObject(appState)
            }
            .fullScreenCover(item: $defenseResult, onDismiss: {
                if let retry = pendingDefenseLaunch {
                    pendingDefenseLaunch = nil
                    PlayLaunchTiming.begin("DefensePlay")
                    defenseLaunch = retry
                }
            }) { context in
                DefenseResultView(
                    stageTitle: localizedDefenseTitle(context.prep.stage),
                    summary: context.summary,
                    locale: locale,
                    nextStepLabel: nil,
                    onNextStep: nil,
                    onRetry: {
                        pendingDefenseLaunch = CoachingDefenseLaunch(
                            prep: context.prep,
                            practiceMode: context.practiceMode
                        )
                        defenseResult = nil
                    },
                    backButtonLabel: locale == .ja ? "コーチングに戻る" : "Back to coaching",
                    onBackToMap: {
                        defenseResult = nil
                        closeNative()
                    }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $earTrainingLaunch) { launch in
                EarTrainingGameView(
                    stageId: launch.stageId,
                    lessonContext: launch.lessonContext,
                    locale: launch.locale,
                    onClose: { closeNative() }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $survivalTutorialLaunch) { launch in
                SurvivalTutorialView(
                    scriptId: launch.scriptId,
                    locale: locale,
                    showSkip: false,
                    lessonId: nil,
                    lessonSongId: nil,
                    onClose: { closeNative() },
                    onComplete: {
                        try? await SupabaseService.shared.recordAssignmentProgress(
                            target: launch.target,
                            rank: launch.clearConditions?.rank ?? "S",
                            clearConditions: launch.clearConditions
                        )
                    }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $survivalLaunch) { launch in
                SurvivalGameView(
                    stage: launch.prep.stage,
                    hintMode: launch.hintMode,
                    autoRun: launch.autoRun,
                    characterId: "fai",
                    locale: locale,
                    onClose: { closeNative() },
                    configOverride: launch.prep.configOverride,
                    inlineCompositePhrases: nil,
                    lessonRuntime: launch.prep.lessonRuntime,
                    productionHintModes: launch.prep.productionHintModes,
                    randomChordOverrides: [:],
                    lessonContext: SurvivalLessonContext(
                        lessonId: launch.prep.lessonId,
                        lessonSongId: launch.prep.lessonSongId,
                        clearConditions: launch.prep.clearConditions,
                        target: launch.prep.target
                    )
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $balloonLaunch) { launch in
                BalloonRushGameView(
                    stage: launch.prep.stage,
                    hintMode: launch.hintMode,
                    locale: locale,
                    lessonContext: BalloonRushLessonContext(
                        lessonId: launch.prep.lessonId,
                        lessonSongId: launch.prep.lessonSongId,
                        clearConditions: launch.prep.clearConditions,
                        target: launch.prep.target
                    ),
                    productionHintModes: launch.prep.productionHintModes,
                    appliedRandomChords: nil,
                    onClose: { closeNative() }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $videoLaunch) { launch in
                VideoLessonView(
                    stage: launch.stage,
                    lessonId: launch.lessonId,
                    lessonSongId: launch.lessonSongId,
                    clearConditions: launch.clearConditions,
                    locale: launch.locale,
                    progressTarget: launch.target,
                    onClose: { _ in closeNative() }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $trainingLaunch) { launch in
                TrainingListView(
                    forcedTrainingId: launch.trainingId,
                    forcedPracticeMode: launch.practiceMode,
                    lessonContext: launch.lessonContext,
                    onLessonExit: { closeNative() }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $trainingGoalLaunch) { launch in
                TrainingListView(
                    forcedGoalSetId: launch.goalSetId,
                    coachingGoalTaskId: launch.coachingGoalTaskId,
                    coachingGoalClearTarget: launch.target,
                    onLessonExit: { closeNative() }
                )
                .environmentObject(appState)
            }
            .fullScreenCover(item: $inputTutorialLaunch) { launch in
                DefenseTutorialView(
                    playMapNodeId: nil,
                    lessonId: nil,
                    lessonSongId: nil,
                    clearConditions: launch.clearConditions,
                    coachingTaskId: launch.taskId,
                    coachingClearTarget: launch.target,
                    onExit: { _ in closeNative() }
                )
                .environmentObject(appState)
            }
    }

    private func localizedDefenseTitle(_ stage: DefenseStageDefinition) -> String {
        if locale == .en {
            let en = stage.titleEn.trimmingCharacters(in: .whitespacesAndNewlines)
            return en.isEmpty ? stage.title : en
        }
        return stage.title
    }

    private func closeNative() {
        defenseLaunch = nil
        pendingDefenseLaunch = nil
        defenseResult = nil
        pendingDefenseResult = nil
        earTrainingLaunch = nil
        survivalTutorialLaunch = nil
        pendingSurvivalLaunch = nil
        survivalLaunch = nil
        pendingBalloonLaunch = nil
        balloonLaunch = nil
        videoLaunch = nil
        trainingLaunch = nil
        trainingGoalLaunch = nil
        inputTutorialLaunch = nil
        trigger = nil
        onDismiss()
    }

    @MainActor
    private func prepareLaunch() async {
        guard let task = activeTask, CoachingTaskLaunch.supportsNativeLaunch(task.taskType) else { return }
        loading = true
        loadError = nil
        defer { loading = false }

        let rawConditions = CoachingClearConditionsParser.parse(task.clearConditions)
        let target = trigger?.clearTargetOverride ?? CoachingTaskLaunch.coachingTarget(for: task)
        let (lessonId, lessonSongId) = CoachingTaskLaunch.resolveLessonIds(task)
        let config = task.launchConfig
        let clearConditionsWithoutRank: LessonClearConditions? = rawConditions.map {
            LessonClearConditions(
                key: $0.key,
                speed: $0.speed,
                rank: nil,
                count: $0.count,
                notationSetting: $0.notationSetting,
                requiresDays: $0.requiresDays,
                dailyCount: $0.dailyCount
            )
        }
        let clearConditionsForRank: (String?) -> LessonClearConditions? = { requiredRank in
            guard let normalized = CoachingTargetRank.normalize(requiredRank) else {
                return clearConditionsWithoutRank
            }
            return LessonClearConditions(
                key: rawConditions?.key,
                speed: rawConditions?.speed,
                rank: normalized,
                count: rawConditions?.count,
                notationSetting: rawConditions?.notationSetting,
                requiresDays: rawConditions?.requiresDays,
                dailyCount: rawConditions?.dailyCount
            )
        }
        let clearConditions = clearConditionsWithoutRank

        switch task.taskType {
        case "defense":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(locale == .ja ? "ディフェンスステージが設定されていません。" : "Defense stage is not configured.")
                return
            }
            guard let payload = try? await AssignmentStageLoader.loadDefenseLaunch(stageId: stageId) else {
                fail(locale == .ja ? "ディフェンスステージを読み込めませんでした。" : "Could not load the defense stage.")
                return
            }
            defensePrep = CoachingDefensePrep(
                stage: payload.stage,
                difficulty: payload.difficulty,
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                clearConditions: clearConditions,
                target: target
            )
        case "ear_training":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(locale == .ja ? "バトルモードステージが設定されていません。" : "Battle stage is not configured.")
                return
            }
            let loadedStage = try? await EarTrainingStageDetailCache.shared.stageDetail(for: stageId)
            let loadedStageMode = loadedStage?.mode?.rawValue ?? task.earTrainingMode
            let earTargetRank = CoachingTargetRank.resolve(
                taskType: "ear_training",
                clearConditions: task.clearConditions,
                launchConfig: task.launchConfig,
                earTrainingMode: loadedStageMode
            )
            let earClearConditions = clearConditionsForRank(earTargetRank)
            let bgmRaw = config["bgmUrl"]?.stringValue?.trimmingCharacters(in: .whitespacesAndNewlines)
            earTrainingLaunch = CoachingEarTrainingLaunch(
                stageId: stageId,
                lessonContext: EarTrainingLessonContext(
                    lessonId: lessonId,
                    lessonSongId: lessonSongId,
                    clearConditions: earClearConditions,
                    bgmUrl: (bgmRaw?.isEmpty == false) ? bgmRaw : nil,
                    target: target
                ),
                locale: locale
            )
        case "survival":
            if CoachingTaskLaunch.isSurvivalTutorial(task) {
                survivalTutorialLaunch = CoachingSurvivalTutorialLaunch(
                    target: target,
                    scriptId: config["survivalTutorialScriptId"]?.stringValue ?? "onboarding-v1",
                    clearConditions: clearConditions
                )
                return
            }
            guard let stageNumber = config["stageNumber"]?.intValue else {
                fail(locale == .ja ? "サバイバルステージ設定がありません。" : "Missing survival stage setting.")
                return
            }
            let mapCategory = SurvivalMapCategory.resolveLessonMapCategory(config["mapCategory"]?.stringValue)
            guard let payload = try? await AssignmentStageLoader.loadSurvivalLaunch(
                stageNumber: stageNumber,
                mapCategory: mapCategory
            ) else {
                fail(locale == .ja ? "サバイバルステージを読み込めませんでした。" : "Could not load the survival stage.")
                return
            }
            survivalPrep = CoachingSurvivalPrep(
                stage: payload.stage,
                configOverride: payload.configOverride,
                lessonRuntime: payload.lessonRuntime,
                productionHintModes: payload.productionHintModes,
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                clearConditions: clearConditions,
                target: target
            )
        case "balloon_rush":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(locale == .ja ? "風船ラッシュステージがありません。" : "Missing balloon rush stage.")
                return
            }
            guard let payload = try? await AssignmentStageLoader.loadBalloonRushLaunch(stageId: stageId) else {
                fail(locale == .ja ? "風船ラッシュステージを読み込めませんでした。" : "Could not load balloon rush stage.")
                return
            }
            balloonPrep = CoachingBalloonPrep(
                stage: payload.stage,
                productionHintModes: payload.productionHintModes,
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                clearConditions: clearConditions,
                target: target
            )
        case "training":
            guard let trainingId = CoachingTaskLaunch.uuid(from: config, key: "trainingId", fallbackRef: task.targetRefId) else {
                fail(locale == .ja ? "トレーニングが設定されていません。" : "Training is not configured.")
                return
            }
            let title = (try? await SupabaseService.shared.fetchTraining(id: trainingId))?.localizedTitle(locale)
                ?? (locale == .ja ? "トレーニング" : "Training")
            let trainingTargetRank = CoachingTargetRank.resolve(
                taskType: "training",
                clearConditions: task.clearConditions,
                launchConfig: task.launchConfig
            )
            let trainingClearConditions = clearConditionsForRank(trainingTargetRank)
            trainingPrep = CoachingTrainingPrep(
                trainingId: trainingId,
                trainingTitle: title,
                lessonContext: TrainingLessonContext(
                    lessonId: lessonId,
                    lessonSongId: lessonSongId,
                    clearConditions: trainingClearConditions,
                    target: target
                )
            )
        case "training_goal_set":
            guard let goalSetId = CoachingTaskLaunch.uuid(from: config, key: "goalSetId", fallbackRef: task.targetRefId) else {
                fail(locale == .ja ? "トレーニング目標セットが設定されていません。" : "Training goal set is not configured.")
                return
            }
            trainingGoalLaunch = CoachingTrainingGoalLaunch(
                goalSetId: goalSetId,
                coachingGoalTaskId: task.id,
                target: target
            )
        case "video_lesson":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(locale == .ja ? "動画視聴ステージが設定されていません。" : "Video lesson stage is not configured.")
                return
            }
            guard let stage = try? await SupabaseService.shared.fetchVideoLessonStage(id: stageId) else {
                fail(locale == .ja ? "動画ステージを読み込めませんでした。" : "Could not load video stage.")
                return
            }
            guard stage.resolvedVideoURL(locale: locale) != nil else {
                fail(locale == .ja ? "動画 URL がありません。" : "Video URL is missing.")
                return
            }
            videoLaunch = CoachingVideoLaunch(
                stage: stage,
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                clearConditions: clearConditions,
                target: target,
                locale: locale
            )
        case "input_tutorial":
            inputTutorialLaunch = CoachingInputTutorialLaunch(
                taskId: task.id,
                target: target,
                clearConditions: clearConditions
            )
        default:
            fail(locale == .ja ? "起動できない課題です。" : "This task cannot be launched.")
        }
    }

    @MainActor
    private func fail(_ message: String) {
        loadError = message
        trigger = nil
    }
}

extension View {
    func coachingNativeTaskLaunch(
        trigger: Binding<CoachingNativeLaunchTrigger?>,
        locale: AppLocale,
        onDismiss: @escaping () -> Void
    ) -> some View {
        modifier(CoachingNativeTaskLaunchModifier(trigger: trigger, locale: locale, onDismiss: onDismiss))
    }
}