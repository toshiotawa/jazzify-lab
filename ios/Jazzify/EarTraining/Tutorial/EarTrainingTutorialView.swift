import SwiftUI

/// DB 駆動の耳コピバトルチュートリアル（レッスン課題用・ネイティブ）。
struct EarTrainingTutorialView: View {
    let scriptId: String
    let locale: AppLocale
    var lessonId: UUID?
    var lessonSongId: UUID?
    let onClose: () -> Void
    var onComplete: (() async -> Void)?

    @EnvironmentObject private var appState: AppState

    @State private var gate: Gate = .loading
    @State private var script: EarTrainingTutorialScriptPayload?
    @State private var sceneIndex: Int = 0
    @State private var showFinishCta = false
    @State private var showGreatInterstitial = false
    @State private var greatInterstitialPercent: Int?
    @State private var assignmentStartRecorded = false

    /// `dialogue_only` のあとのアタッチ用（そのシーンのみ消費）。
    @State private var pendingQuizPrewarm: EarTrainingTutorialPrewarmedQuizPack?
    @State private var pendingVoicingPrewarm: EarTrainingTutorialPrewarmedVoicingPack?
    @State private var pendingOsmdPrewarm: EarTrainingTutorialPrewarmedOsmdPack?

    private enum Gate {
        case loading
        case ready
        case failed
    }

    private var isJa: Bool { locale == .ja }

    private var greatInterstitialLabel: String {
        if let greatInterstitialPercent {
            return "Great!!(\(greatInterstitialPercent)%)"
        }
        return "Great!!"
    }

    var body: some View {
        Group {
            switch gate {
            case .loading:
                ProgressView(L10n.t("tutorial.loading", locale: locale, namespace: "game"))
            case .failed:
                VStack(spacing: 16) {
                    Text(L10n.t("tutorial.unavailableEar", locale: locale, namespace: "game"))
                        .multilineTextAlignment(.center)
                    Button(L10n.t("tutorial.back", locale: locale, namespace: "game"), action: onClose)
                }
                .padding()
            case .ready:
                if let script {
                    tutorialContent(script: script)
                        .task(id: sceneIndex) {
                            await prewarmRunnableAfterDialogueIfNeeded(script: script)
                        }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black)
        .task(id: scriptId) {
            gate = .loading
            if let loaded = await EarTrainingTutorialScriptService.fetchScript(scriptId: scriptId) {
                script = loaded
                sceneIndex = 0
                pendingQuizPrewarm = nil
                pendingVoicingPrewarm = nil
                pendingOsmdPrewarm = nil
                showGreatInterstitial = false
                gate = .ready
                recordAssignmentStartIfNeeded()
            } else {
                gate = .failed
            }
        }
        .onChange(of: showFinishCta) { visible in
            if visible {
                QuestJinglePlayer.playComplete()
            }
        }
    }

    private func recordAssignmentStartIfNeeded() {
        guard !assignmentStartRecorded,
              let lessonId,
              let lessonSongId,
              let userId = appState.profile?.id else {
            return
        }
        assignmentStartRecorded = true
        AnalyticsTracker.trackAssignmentStart(
            userId: userId,
            lessonId: lessonId,
            lessonSongId: lessonSongId,
            isPractice: false
        )
    }

    @ViewBuilder
    private func tutorialContent(script: EarTrainingTutorialScriptPayload) -> some View {
        GeometryReader { portraitProxy in
            let portraitSize = portraitProxy.size
            let landscapeSize = JazzifyDeviceLayout.isPhone
                ? CGSize(
                    width: max(1, portraitSize.height),
                    height: max(1, portraitSize.width)
                )
                : portraitSize
            let scenes = script.scenes
            ZStack {
                ZStack {
                    if scenes.indices.contains(sceneIndex) {
                        sceneView(
                            script: script,
                            scene: scenes[sceneIndex],
                            hostedLandscapeSize: landscapeSize,
                            quizPrewarm: pendingQuizPrewarm,
                            voicingPrewarm: pendingVoicingPrewarm,
                            osmdPrewarm: pendingOsmdPrewarm
                        )
                    }
                    EarTrainingLandscapeTutorialOverlay(
                        landscapeSize: landscapeSize,
                        showExit: script.ui.showExitButton,
                        isJapanese: isJa,
                        onExit: onClose
                    )

                    if showGreatInterstitial {
                        Color.black.opacity(0.35)
                            .allowsHitTesting(false)
                        Text(greatInterstitialLabel)
                            .font(.jazzifySystem(size: 44, weight: .heavy))
                            .foregroundStyle(Color(red: 0.99, green: 0.92, blue: 0.55))
                            .shadow(color: .black.opacity(0.85), radius: 2, x: 0, y: 4)
                    }

                    if showFinishCta {
                        EarTrainingLandscapeFinishCtaOverlay(
                            landscapeSize: landscapeSize,
                            isJapanese: isJa,
                            onComplete: {
                                Task {
                                    await onComplete?()
                                    onClose()
                                }
                            }
                        )
                    }
                }
                .frame(width: landscapeSize.width, height: landscapeSize.height)
                .clipped()
                .modifier(PhoneLandscapeRotationModifier(
                    enabled: JazzifyDeviceLayout.isPhone,
                    portraitSize: portraitSize
                ))
                .id(sceneIndex)
            }
        }
    }

    @ViewBuilder
    private func sceneView(
        script: EarTrainingTutorialScriptPayload,
        scene: EarTrainingTutorialScene,
        hostedLandscapeSize: CGSize?,
        quizPrewarm: EarTrainingTutorialPrewarmedQuizPack?,
        voicingPrewarm: EarTrainingTutorialPrewarmedVoicingPack?,
        osmdPrewarm: EarTrainingTutorialPrewarmedOsmdPack?
    ) -> some View {
        let kbHints = script.ui.keyboardHintsDefault
        switch scene {
        case .dialogueOnly(let dialogue):
            EarTrainingTutorialDialogueBattleView(
                drumLoopUrl: script.audioTracks?.drum_loop?.url,
                locale: locale,
                lines: dialogue.lines,
                intervalSeconds: dialogue.lineIntervalSeconds ?? 4,
                fixedLandscapeSize: hostedLandscapeSize,
                onComplete: { handleSceneFinished(script: script) }
            )
        case .chordQuiz(let quizScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: quizScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                let pack = quizPrewarm
                EarTrainingChordQuizGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: quizScene.questionCount,
                        onLoopSuccess: nil,
                        quiz: EarTrainingTutorialQuizSceneHooks(
                            useProgressionOrder: quizScene.order == "progression",
                            onQuestionText: quizScene.dialogue.onQuestion.localized(locale),
                            onCorrectText: quizScene.dialogue.onCorrect.localized(locale)
                        )
                    ),
                    tutorialQuestionTarget: quizScene.questionCount,
                    hostedLandscapeSize: hostedLandscapeSize,
                    prewarmQuizPack: pack,
                    onClose: onClose
                )
                .onAppear {
                    if pack != nil {
                        pendingQuizPrewarm = nil
                    }
                }
            }
        case .chordVoicingSelfPaced(let selfScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: selfScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                let pack = voicingPrewarm
                EarTrainingChordVoicingGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: selfScene.requiredSuccessfulLoops,
                        onLoopSuccess: nil,
                        selfPacedTimedLines: selfScene.dialogue.timedLines
                    ),
                    hostedLandscapeSize: hostedLandscapeSize,
                    prewarmVoicingPack: pack,
                    onClose: onClose
                )
                .onAppear {
                    if pack != nil {
                        pendingVoicingPrewarm = nil
                    }
                }
            }
        case .chordOsmd(let osmdScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: osmdScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                let pack = osmdPrewarm
                EarTrainingChordOSMDGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: osmdScene.requiredLoops,
                        onLoopSuccess: nil,
                        osmdTimedLines: osmdScene.timedLines,
                        tutorialDrumLoopUrlOverride: EarTrainingTutorialOsmdDrumLoopResolver.resolveTutorialOsmdDrumLoopUrl(
                            content: script.content,
                            contentRef: osmdScene.contentRef
                        )
                    ),
                    hostedLandscapeSize: hostedLandscapeSize,
                    prewarmOsmdPack: pack,
                    onClose: onClose
                )
                .onAppear {
                    if pack != nil {
                        pendingOsmdPrewarm = nil
                    }
                }
            }
        case .adlibCallResponse(let adlibCallResponseScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: adlibCallResponseScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                EarTrainingAdlibCallResponseGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: adlibCallResponseScene.requiredLoops,
                        onLoopSuccess: nil,
                        osmdTimedLines: adlibCallResponseScene.timedLines,
                        tutorialDrumLoopUrlOverride: EarTrainingTutorialOsmdDrumLoopResolver.resolveTutorialOsmdDrumLoopUrl(
                            content: script.content,
                            contentRef: adlibCallResponseScene.contentRef
                        )
                    ),
                    hostedLandscapeSize: hostedLandscapeSize,
                    onClose: onClose
                )
            }
        case .adlib(let adlibScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: adlibScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                EarTrainingAdlibGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: 1,
                        onLoopSuccess: nil,
                        osmdTimedLines: adlibScene.timedLines,
                        requiredMeasures: adlibScene.requiredMeasures
                    ),
                    hostedLandscapeSize: hostedLandscapeSize,
                    onClose: onClose
                )
            }
        case .phrasePairAdlib(let pairScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: pairScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                EarTrainingPhrasePairAdlibGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: pairScene.requiredLoops,
                        onLoopSuccess: nil,
                        osmdTimedLines: pairScene.timedLines
                    ),
                    hostedLandscapeSize: hostedLandscapeSize,
                    onClose: onClose
                )
            }
        case .composite(let compositeScene):
            if let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: compositeScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) {
                EarTrainingChordVoicingGameView(
                    source: .embedded(stage),
                    lessonContext: nil,
                    locale: locale,
                    initialPracticeMode: false,
                    tutorialHooks: makeHooks(
                        script: script,
                        requiredLoops: compositeScene.requiredLoops,
                        onLoopSuccess: nil,
                        osmdTimedLines: compositeScene.timedLines
                    ),
                    hostedLandscapeSize: hostedLandscapeSize,
                    onClose: onClose
                )
            }
        case .finish:
            Color.clear
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .onAppear {
                    showFinishCta = script.finish?.showCta ?? true
                }
        }
    }


    private func makeHooks(
        script: EarTrainingTutorialScriptPayload,
        requiredLoops: Int,
        onLoopSuccess: (() -> Void)?,
        quiz: EarTrainingTutorialQuizSceneHooks? = nil,
        osmdTimedLines: [EarTrainingTutorialOsmdTimedLine]? = nil,
        selfPacedTimedLines: [EarTrainingTutorialSelfPacedTimedLine]? = nil,
        requiredMeasures: Int? = nil,
        tutorialDrumLoopUrlOverride: String? = nil
    ) -> EarTrainingTutorialSceneHooks {
        EarTrainingTutorialSceneHooks(
            ui: script.ui,
            noCombat: script.ui.noCombat,
            onCharacterText: { _ in },
            onSceneComplete: { result in handleSceneFinished(script: script, result: result) },
            requiredSuccessfulLoops: max(1, requiredLoops),
            onLoopSuccess: onLoopSuccess,
            quiz: quiz,
            osmdTimedLines: osmdTimedLines,
            tutorialDrumLoopUrl: tutorialDrumLoopUrlOverride ?? script.audioTracks?.drum_loop?.url,
            selfPacedTimedLines: selfPacedTimedLines,
            requiredMeasures: requiredMeasures,
            requiredLoops: max(1, requiredLoops)
        )
    }

    private func handleSceneFinished(
        script: EarTrainingTutorialScriptPayload,
        result: EarTrainingTutorialOsmdSceneResult? = nil
    ) {
        let scenes = script.scenes
        guard scenes.indices.contains(sceneIndex) else {
            advanceScene(script: script)
            return
        }
        switch scenes[sceneIndex] {
        case .dialogueOnly:
            advanceScene(script: script)
        default:
            greatInterstitialPercent = result?.noteHitPercent
            if
                let result,
                let lessonSongId,
                case .chordOsmd(let osmdScene) = scenes[sceneIndex]
            {
                Task {
                    try? await SupabaseService.shared.recordEarTrainingTutorialOsmdSceneResult(
                        lessonSongId: lessonSongId,
                        scriptId: scriptId,
                        sceneIndex: sceneIndex,
                        requiredLoops: osmdScene.requiredLoops,
                        noteHitRatio: Double(result.noteHitPercent) / 100.0
                    )
                }
            }
            showGreatInterstitial = true
            Task { @MainActor in
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                showGreatInterstitial = false
                greatInterstitialPercent = nil
                advanceScene(script: script)
            }
        }
    }

    private func advanceScene(script: EarTrainingTutorialScriptPayload) {
        showFinishCta = false
        showGreatInterstitial = false
        greatInterstitialPercent = nil
        let next = sceneIndex + 1
        if next >= script.scenes.count {
            Task {
                await onComplete?()
                onClose()
            }
            return
        }
        sceneIndex = next
    }

    @MainActor
    private func prewarmRunnableAfterDialogueIfNeeded(script: EarTrainingTutorialScriptPayload) async {
        let scenes = script.scenes
        guard scenes.indices.contains(sceneIndex) else { return }
        guard case .dialogueOnly = scenes[sceneIndex] else { return }
        guard let nextIx = EarTrainingTutorialBattleWarmup.nextRunnableSceneIndex(scenes: scenes, fromIndex: sceneIndex)
        else { return }

        pendingQuizPrewarm = nil
        pendingVoicingPrewarm = nil
        pendingOsmdPrewarm = nil

        let kbHints = script.ui.keyboardHintsDefault

        switch scenes[nextIx] {
        case .chordQuiz(let quizScene):
            guard let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: quizScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) else { return }
            let hooks = makeHooks(
                script: script,
                requiredLoops: quizScene.questionCount,
                onLoopSuccess: nil,
                quiz: EarTrainingTutorialQuizSceneHooks(
                    useProgressionOrder: quizScene.order == "progression",
                    onQuestionText: quizScene.dialogue.onQuestion.localized(locale),
                    onCorrectText: quizScene.dialogue.onCorrect.localized(locale)
                )
            )

            guard let built = try? EarTrainingTutorialBattleWarmup.buildChordQuizPack(
                stage: stage,
                locale: locale,
                lessonContext: nil,
                tutorialHooks: hooks,
                tutorialQuestionTarget: quizScene.questionCount,
                onClose: onClose
            ) else { return }
            pendingQuizPrewarm = built

        case .chordVoicingSelfPaced(let selfScene):
            guard let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: selfScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) else { return }
            let voicingHooks = makeHooks(
                script: script,
                requiredLoops: selfScene.requiredSuccessfulLoops,
                onLoopSuccess: nil,
                selfPacedTimedLines: selfScene.dialogue.timedLines
            )
            guard let built = try? EarTrainingTutorialBattleWarmup.buildChordVoicingPack(
                      stage: stage,
                      locale: locale,
                      lessonContext: nil,
                      tutorialHooks: voicingHooks,
                      onClose: onClose
                  )
            else { return }
            pendingVoicingPrewarm = built

        case .chordOsmd(let osmdScene):
            guard let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
                content: script.content,
                contentRef: osmdScene.contentRef,
                keyboardHintsScriptDefault: kbHints,
                locale: locale
            ) else { return }
            let osmdHooks = makeHooks(
                script: script,
                requiredLoops: osmdScene.requiredLoops,
                onLoopSuccess: nil,
                osmdTimedLines: osmdScene.timedLines,
                tutorialDrumLoopUrlOverride: EarTrainingTutorialOsmdDrumLoopResolver.resolveTutorialOsmdDrumLoopUrl(
                    content: script.content,
                    contentRef: osmdScene.contentRef
                )
            )
                  guard let built = try? EarTrainingTutorialBattleWarmup.buildOsmdPack(
                      stage: stage,
                      locale: locale,
                      lessonContext: nil,
                      tutorialHooks: osmdHooks,
                      initialPracticeMode: false,
                      onClose: onClose
                  )
            else { return }
            pendingOsmdPrewarm = built

        default:
            break
        }
    }

}

/// 完了 CTA（ランドスケープ座標・Web 版と同様に中央配置）。
private struct EarTrainingLandscapeFinishCtaOverlay: View {
    let landscapeSize: CGSize
    let isJapanese: Bool
    let onComplete: () -> Void

    var body: some View {
        Color.black.opacity(0.5)
            .frame(width: landscapeSize.width, height: landscapeSize.height)
            .overlay {
                Button(L10n.t("tutorial.complete", locale: isJapanese ? .ja : L10n.resolveFallbackLocale(isEnglishCopy: !isJapanese), namespace: "game"), action: onComplete)
                    .font(.jazzifySystem(size: 18, weight: .bold))
                    .foregroundStyle(.white)
                    .padding(.horizontal, 32)
                    .padding(.vertical, 16)
                    .background(Color(red: 0.58, green: 0.20, blue: 0.92))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                    .shadow(color: .black.opacity(0.35), radius: 8, x: 0, y: 4)
            }
    }
}

/// Exit ボタンのみチュートリアル本体に載せる（セリフは SpriteKit の吹き出しに統一）。
private struct EarTrainingLandscapeTutorialOverlay: View {
    let landscapeSize: CGSize
    let showExit: Bool
    let isJapanese: Bool
    let onExit: () -> Void

    var body: some View {
        Color.clear
            .frame(width: landscapeSize.width, height: landscapeSize.height)
            .allowsHitTesting(false)
            .overlay(alignment: .topTrailing) {
                if showExit {
                    Button(L10n.t("tutorial.exit", locale: isJapanese ? .ja : L10n.resolveFallbackLocale(isEnglishCopy: !isJapanese), namespace: "game"), action: onExit)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 8)
                        .background(Color.white.opacity(0.15))
                        .clipShape(Capsule())
                        .padding(.top, 12)
                        .padding(.trailing, 16)
                        .allowsHitTesting(true)
                }
            }
    }
}
