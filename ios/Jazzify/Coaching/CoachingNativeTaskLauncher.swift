import SwiftUI
import UIKit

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

    @State private var balloonWebPrompt = false
    @State private var loading = false
    @State private var loadError: String?
    @State private var defensePrep: CoachingDefensePrep?
    @State private var defenseLaunch: CoachingDefenseLaunch?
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
                        message: L10n.t("launcher.preparing", locale: locale, namespace: "coaching")
                    )
                }
            }
            .alert(
                L10n.t("common.notice", locale: locale, namespace: "coaching"),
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
                L10n.t("launcher.defense", locale: locale, namespace: "coaching"),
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
                Button(L10n.t("launcher.practiceNotRecorded", locale: locale, namespace: "coaching")) {
                    let selected = prep
                    defensePrep = nil
                    Task { @MainActor in
                        await Task.yield()
                        PlayLaunchTiming.begin("DefensePlay")
                        defenseLaunch = CoachingDefenseLaunch(prep: selected, practiceMode: true)
                    }
                }
                Button(L10n.t("launcher.performance", locale: locale, namespace: "coaching")) {
                    let selected = prep
                    defensePrep = nil
                    Task { @MainActor in
                        await Task.yield()
                        PlayLaunchTiming.begin("DefensePlay")
                        defenseLaunch = CoachingDefenseLaunch(prep: selected, practiceMode: false)
                    }
                }
                Button(L10n.t("common.cancel", locale: locale, namespace: "coaching"), role: .cancel) {
                    defensePrep = nil
                    trigger = nil
                }
            }
            .confirmationDialog(
                L10n.t("launcher.training", locale: locale, namespace: "coaching"),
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
                Button(L10n.t("launcher.practiceNotRecorded", locale: locale, namespace: "coaching")) {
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
                Button(L10n.t("launcher.performance", locale: locale, namespace: "coaching")) {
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
                Button(L10n.t("common.cancel", locale: locale, namespace: "coaching"), role: .cancel) {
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
            .fullScreenCover(item: $defenseLaunch) { launch in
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
                    backButtonLabel: L10n.t("launcher.backToCoaching", locale: locale, namespace: "coaching"),
                    onClose: { closeNative() }
                )
                .id(launch.id)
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
            .alert(
                L10n.t("training.webOnly", locale: locale, namespace: "game"),
                isPresented: $balloonWebPrompt
            ) {
                Button(L10n.t("launcher.loginOnWeb", locale: locale, namespace: "coaching")) {
                    if let url = BalloonWebLogin.url(locale: locale, redirect: "/main/coaching") {
                        UIApplication.shared.open(url)
                    }
                    closeNative()
                }
                Button(L10n.t("controls.close", locale: locale, namespace: "game"), role: .cancel) {
                    closeNative()
                }
            } message: {
                Text(L10n.t("launcher.balloonWebOnly", locale: locale, namespace: "coaching"))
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

    private func closeNative() {
        balloonWebPrompt = false
        defenseLaunch = nil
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

        if CoachingTaskLaunch.isWebOnlyMiniGame(taskType: task.taskType, launchConfig: config) {
            balloonWebPrompt = true
            return
        }

        if task.taskType != "video_lesson" {
            SurvivalGameAudio.shared.prewarmIfNeeded()
            NoteInputManager.shared.prewarmVoiceKernelIfNeeded()
        }

        switch task.taskType {
        case "defense":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(L10n.t("launcher.missingDefense", locale: locale, namespace: "coaching"))
                return
            }
            guard let payload = try? await AssignmentStageLoader.loadDefenseLaunch(stageId: stageId) else {
                fail(L10n.t("launcher.defenseLoadFailed", locale: locale, namespace: "coaching"))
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
            let stageIdString = stageId.uuidString.lowercased()
            Task {
                await AssignmentStageLoader.preloadDefenseStageAndAudio(stageId: stageIdString)
            }
        case "ear_training":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(L10n.t("launcher.missingBattle", locale: locale, namespace: "coaching"))
                return
            }
            let rawMode = (task.earTrainingMode
                ?? config["earTrainingMode"]?.stringValue
                ?? config["mode"]?.stringValue
                ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if rawMode == EarTrainingMode.chordOSMD.rawValue {
                EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
            } else if rawMode == EarTrainingMode.chordPrecision.rawValue {
                EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .precision)
            }
            let loadedStage = try? await EarTrainingStageDetailCache.shared.stageDetail(for: stageId)
            if let loadedStage,
               loadedStage.resolvedMode == .chordOSMD || loadedStage.resolvedMode == .chordPrecision {
                let scrollLayout: EarTrainingOsmdScrollLayout = loadedStage.resolvedMode == .chordPrecision
                    ? .precision
                    : .battleDefault
                EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: scrollLayout)
                let musicXmlUrls = loadedStage.phrases?.compactMap(\.musicXmlUrl) ?? []
                let midiUrls = loadedStage.phrases?.compactMap(\.midiUrl) ?? []
                if !musicXmlUrls.isEmpty || !midiUrls.isEmpty {
                    Task {
                        async let xmlPrefetch: Void = EarTrainingMusicXmlTextCache.prefetch(urls: musicXmlUrls)
                        async let midiPrefetch: Void = EarTrainingMidiDataCache.prefetch(urls: midiUrls)
                        _ = await (xmlPrefetch, midiPrefetch)
                    }
                }
            }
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
                fail(L10n.t("launcher.missingSurvival", locale: locale, namespace: "coaching"))
                return
            }
            let mapCategory = SurvivalMapCategory.resolveLessonMapCategory(config["mapCategory"]?.stringValue)
            guard let payload = try? await AssignmentStageLoader.loadSurvivalLaunch(
                stageNumber: stageNumber,
                mapCategory: mapCategory
            ) else {
                fail(L10n.t("launcher.survivalLoadFailed", locale: locale, namespace: "coaching"))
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
                fail(L10n.t("launcher.missingBalloon", locale: locale, namespace: "coaching"))
                return
            }
            guard let payload = try? await AssignmentStageLoader.loadBalloonRushLaunch(stageId: stageId) else {
                fail(L10n.t("launcher.balloonLoadFailed", locale: locale, namespace: "coaching"))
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
                fail(L10n.t("launcher.missingTraining", locale: locale, namespace: "coaching"))
                return
            }
            let title = (try? await SupabaseService.shared.fetchTraining(id: trainingId))?.localizedTitle(locale)
                ?? (L10n.t("launcher.training", locale: locale, namespace: "coaching"))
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
                fail(L10n.t("launcher.missingGoalSet", locale: locale, namespace: "coaching"))
                return
            }
            trainingGoalLaunch = CoachingTrainingGoalLaunch(
                goalSetId: goalSetId,
                coachingGoalTaskId: task.id,
                target: target
            )
        case "video_lesson":
            guard let stageId = CoachingTaskLaunch.stageUUID(task: task) else {
                fail(L10n.t("launcher.missingVideo", locale: locale, namespace: "coaching"))
                return
            }
            guard let stage = try? await SupabaseService.shared.fetchVideoLessonStage(id: stageId) else {
                fail(L10n.t("launcher.videoLoadFailed", locale: locale, namespace: "coaching"))
                return
            }
            guard stage.resolvedVideoURL(locale: locale) != nil else {
                fail(L10n.t("launcher.missingVideoUrl", locale: locale, namespace: "coaching"))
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
            fail(L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching"))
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