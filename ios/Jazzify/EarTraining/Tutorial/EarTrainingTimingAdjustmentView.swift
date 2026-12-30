import SwiftUI

enum EarTrainingTimingAdjustmentEntry {
    case quest
    case settings
    case trial
}

/// OSMD タイミング調整チュートリアル（Web `EarTrainingTimingAdjustmentExperience` 相当）。
struct EarTrainingTimingAdjustmentView: View {
    let entry: EarTrainingTimingAdjustmentEntry
    let locale: AppLocale
    var lessonId: UUID?
    var lessonSongId: UUID?
    var returnStageId: UUID?
    var returnLessonContext: EarTrainingLessonContext?
    var returnPracticeMode: Bool = false
    let onClose: () -> Void
    var onQuestComplete: (() async -> Void)?

    @EnvironmentObject private var appState: AppState

    private static let scriptId = "osmd-timing-adjustment-v1"

    @State private var gate: Gate = .loading
    @State private var script: EarTrainingTutorialScriptPayload?
    @State private var sceneIndex = 0
    @State private var showFinishCta = false
    @State private var showGreatInterstitial = false
    @State private var greatInterstitialPercent: Int?
    @State private var bluetoothNoticeOpen = true
    @State private var playbackReady = false
    @State private var osmdBattleReady = false
    @State private var assignmentStartRecorded = false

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
                    Text(L10n.t("tutorial.unavailableTiming", locale: locale, namespace: "game"))
                        .multilineTextAlignment(.center)
                    Button(L10n.t("tutorial.back", locale: locale, namespace: "game"), action: onClose)
                }
                .padding()
            case .ready:
                if let script {
                    timingContent(script: script)
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black)
        .task(id: Self.scriptId) {
            gate = .loading
            if let loaded = await EarTrainingTutorialScriptService.fetchScript(scriptId: Self.scriptId) {
                script = loaded
                sceneIndex = 0
                gate = .ready
                recordAssignmentStartIfNeeded()
            } else {
                gate = .failed
            }
        }
        .onChange(of: showFinishCta) { visible in
            // 通常の耳コピチュートリアルと同様、クエスト課題の完了 CTA 表示時にクリアジングルを鳴らす
            if visible, CoachingTrialClosing.playsClearJingle(entry: entry) {
                QuestJinglePlayer.playComplete()
            }
        }
    }

    private func recordAssignmentStartIfNeeded() {
        guard entry == .quest,
              !assignmentStartRecorded,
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
    private func timingContent(script: EarTrainingTutorialScriptPayload) -> some View {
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
                    Group {
                        if playbackReady, scenes.indices.contains(sceneIndex) {
                            switch scenes[sceneIndex] {
                            case .finish:
                                EmptyView()
                            case .dialogueOnly(let dialogue):
                                EarTrainingTutorialDialogueBattleView(
                                    drumLoopUrl: script.audioTracks?.drum_loop?.url,
                                    locale: locale,
                                    lines: CoachingTrialClosing.lines(
                                        entry: entry,
                                        scenes: scenes,
                                        sceneIndex: sceneIndex,
                                        fallback: dialogue.lines
                                    ),
                                    intervalSeconds: dialogue.lineIntervalSeconds ?? 4,
                                    fixedLandscapeSize: landscapeSize,
                                    onComplete: { handleSceneFinished(script: script) }
                                )
                                .id("timing-dialogue-\(sceneIndex)")
                            case .chordOsmd(let osmdScene):
                                timingOsmdScene(
                                    script: script,
                                    scene: scenes[sceneIndex],
                                    landscapeSize: landscapeSize,
                                    timingCalibrationMode: osmdScene.contentRef == "osmd-timing-adjustment"
                                )
                                .id("timing-osmd-\(sceneIndex)-\(osmdScene.contentRef)")
                            default:
                                EmptyView()
                            }
                        }
                        if scenes.indices.contains(sceneIndex), case .finish = scenes[sceneIndex], showFinishCta {
                            Color.black
                            Button(L10n.t("tutorial.complete", locale: locale, namespace: "game")) {
                                Task {
                                    await onQuestComplete?()
                                    onClose()
                                }
                            }
                            .font(.jazzifySystem(size: 18, weight: .bold))
                            .foregroundStyle(.white)
                            .padding(.horizontal, 32)
                            .padding(.vertical, 16)
                            .background(Color(red: 0.58, green: 0.20, blue: 0.92))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .shadow(color: .black.opacity(0.35), radius: 8, x: 0, y: 4)
                        }
                    }
                    .allowsHitTesting(!bluetoothNoticeOpen)

                    if showGreatInterstitial {
                        Color.black.opacity(0.35)
                            .allowsHitTesting(false)
                        Text(greatInterstitialLabel)
                            .font(.jazzifySystem(size: 44, weight: .heavy))
                            .foregroundStyle(Color(red: 0.99, green: 0.92, blue: 0.55))
                            .shadow(color: .black.opacity(0.85), radius: 2, x: 0, y: 4)
                            .zIndex(95)
                    }

                    if bluetoothNoticeOpen {
                        bluetoothNoticeOverlay(size: landscapeSize)
                            .zIndex(100)
                    }

                    if !bluetoothNoticeOpen, shouldShowBottomCta {
                        VStack {
                            HStack {
                                Spacer()
                                Button(action: handleBottomCta) {
                                    Text(bottomCtaLabel)
                                        .font(.headline.bold())
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 24)
                                        .padding(.vertical, 14)
                                        .background(Color.purple)
                                        .clipShape(RoundedRectangle(cornerRadius: 12))
                                }
                                .padding(.trailing, 16)
                                .padding(.top, 16)
                            }
                            Spacer()
                        }
                        .zIndex(90)
                    }
                }
                .frame(width: landscapeSize.width, height: landscapeSize.height)
                .clipped()
                .modifier(PhoneLandscapeRotationModifier(
                    enabled: JazzifyDeviceLayout.isPhone,
                    portraitSize: portraitSize
                ))
            }
        }
    }

    @ViewBuilder
    private func timingOsmdScene(
        script: EarTrainingTutorialScriptPayload,
        scene: EarTrainingTutorialScene,
        landscapeSize: CGSize,
        timingCalibrationMode: Bool
    ) -> some View {
        if case .chordOsmd(let osmdScene) = scene,
           let stage = try? EarTrainingTutorialStageBuilder.resolveStage(
            content: script.content,
            contentRef: osmdScene.contentRef,
            keyboardHintsScriptDefault: uiOverrides(for: osmdScene.contentRef).keyboardHintsDefault,
            locale: locale
           ) {
            let ui = uiOverrides(for: osmdScene.contentRef)
            EarTrainingChordOSMDGameView(
                source: .embedded(stage),
                lessonContext: nil,
                locale: locale,
                initialPracticeMode: false,
                tutorialHooks: makeOsmdHooks(
                    script: script,
                    contentRef: osmdScene.contentRef,
                    requiredLoops: osmdScene.requiredLoops,
                    timedLines: osmdScene.timedLines,
                    timingCalibrationMode: timingCalibrationMode,
                    ui: ui
                ),
                hostedLandscapeSize: landscapeSize,
                onReady: timingCalibrationMode
                    ? {
                        osmdBattleReady = true
                    }
                    : nil,
                onClose: onClose
            )
        }
    }

    private func bluetoothNoticeOverlay(size: CGSize) -> some View {
        Color.black.opacity(0.7)
            .frame(width: size.width, height: size.height)
            .overlay {
                VStack(spacing: 16) {
                    Text(L10n.t("tutorial.btTitle", locale: locale, namespace: "game"))
                        .font(.title3.bold())
                        .foregroundStyle(.white)
                    Text(L10n.t("tutorial.btBody", locale: locale, namespace: "game"))
                        .font(.subheadline)
                        .multilineTextAlignment(.center)
                        .foregroundStyle(.secondary)
                    Button {
                        bluetoothNoticeOpen = false
                        playbackReady = true
                    } label: {
                        Text("OK")
                            .font(.headline.bold())
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 14)
                            .background(Color.purple)
                            .clipShape(RoundedRectangle(cornerRadius: 10))
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                }
                .padding(24)
                .background(Color(white: 0.12))
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .padding(.horizontal, 24)
            }
    }

    private var bottomCtaLabel: String {
        entry == .quest || entry == .trial ? L10n.t("tutorial.continue", locale: locale, namespace: "game") : L10n.t("tutorial.back", locale: locale, namespace: "game")
    }

    /// 進むはタイミング調整 OSMD の読み込み完了後のみ。完了 CTA は中央ボタンを使う
    private var shouldShowBottomCta: Bool {
        if entry == .settings { return true }
        if showFinishCta { return false }
        guard let script, script.scenes.indices.contains(sceneIndex) else { return false }
        if case .chordOsmd(let osmd) = script.scenes[sceneIndex] {
            return osmd.contentRef == "osmd-timing-adjustment" && osmdBattleReady
        }
        return false
    }

    private func handleBottomCta() {
        if entry == .settings {
            onClose()
            return
        }
        guard let script else { return }
        handleSceneFinished(script: script)
    }

    private func uiOverrides(for contentRef: String) -> EarTrainingTutorialUiOverrides {
        switch contentRef {
        case "osmd-timing-adjustment":
            return EarTrainingTutorialUiOverrides(
                hidePlayerHpBar: true,
                hideSettingsButton: true,
                hideBackButton: true,
                hideLobby: true,
                hideMidiToggle: true,
                hidePhraseIntroQuota: true,
                showExitButton: false,
                playerInvincible: true,
                disableEnemyAttacks: true,
                keyboardHintsDefault: false
            )
        default:
            return EarTrainingTutorialUiOverrides(
                hidePlayerHpBar: true,
                hideSettingsButton: true,
                hideBackButton: true,
                hideLobby: true,
                hideMidiToggle: true,
                hidePhraseIntroQuota: true,
                showExitButton: false,
                playerInvincible: true,
                disableEnemyAttacks: true,
                keyboardHintsDefault: true
            )
        }
    }

    private func makeOsmdHooks(
        script: EarTrainingTutorialScriptPayload,
        contentRef: String,
        requiredLoops: Int,
        timedLines: [EarTrainingTutorialOsmdTimedLine]?,
        timingCalibrationMode: Bool,
        ui: EarTrainingTutorialUiOverrides
    ) -> EarTrainingTutorialSceneHooks {
        EarTrainingTutorialSceneHooks(
            ui: ui,
            noCombat: ui.noCombat,
            onCharacterText: { _ in },
            onSceneComplete: { result in handleSceneFinished(script: script, result: result) },
            requiredSuccessfulLoops: max(1, requiredLoops),
            osmdTimedLines: timedLines,
            tutorialDrumLoopUrl: EarTrainingTutorialOsmdDrumLoopResolver.resolveTutorialOsmdDrumLoopUrl(
                content: script.content,
                contentRef: contentRef
            ),
            timingCalibrationMode: timingCalibrationMode
        )
    }

    private func handleSceneFinished(
        script: EarTrainingTutorialScriptPayload,
        result: EarTrainingTutorialOsmdSceneResult? = nil
    ) {
        if script.scenes.indices.contains(sceneIndex) {
            switch script.scenes[sceneIndex] {
            case .dialogueOnly:
                advanceScene(script: script)
                return
            case .chordOsmd(let osmd) where osmd.contentRef == "osmd-timing-adjustment":
                advanceScene(script: script)
                return
            default:
                greatInterstitialPercent = result?.noteHitPercent
                showGreatInterstitial = true
                Task { @MainActor in
                    try? await Task.sleep(nanoseconds: 1_000_000_000)
                    showGreatInterstitial = false
                    greatInterstitialPercent = nil
                    advanceScene(script: script)
                }
                return
            }
        }
        advanceScene(script: script)
    }

    private func advanceScene(script: EarTrainingTutorialScriptPayload) {
        showGreatInterstitial = false
        greatInterstitialPercent = nil
        osmdBattleReady = false
        let nextIndex = sceneIndex + 1
        guard script.scenes.indices.contains(nextIndex) else {
            Task {
                await onQuestComplete?()
                onClose()
            }
            return
        }
        let nextScene = script.scenes[nextIndex]
        if case .finish = nextScene {
            let needsCta = script.finish?.showCta ?? true
            if needsCta {
                sceneIndex = nextIndex
                showFinishCta = true
            } else {
                Task {
                    await onQuestComplete?()
                    onClose()
                }
            }
            return
        }
        sceneIndex = nextIndex
        showFinishCta = false
    }
}

enum CoachingTrialClosing {
    static let contentRef = "mq-b1-q1-osmd"

    static func playsClearJingle(entry: EarTrainingTimingAdjustmentEntry) -> Bool {
        entry == .quest
    }

    static func replaces(
        entry: EarTrainingTimingAdjustmentEntry,
        previousContentRef: String?
    ) -> Bool {
        entry == .trial && previousContentRef == contentRef
    }

    static func lines(
        entry: EarTrainingTimingAdjustmentEntry,
        scenes: [EarTrainingTutorialScene],
        sceneIndex: Int,
        fallback: [EarTrainingTutorialDialogueLine]
    ) -> [EarTrainingTutorialDialogueLine] {
        let previousRef: String? = {
            guard sceneIndex > 0, scenes.indices.contains(sceneIndex - 1) else { return nil }
            if case .chordOsmd(let osmd) = scenes[sceneIndex - 1] {
                return osmd.contentRef
            }
            return nil
        }()
        guard replaces(entry: entry, previousContentRef: previousRef) else {
            return fallback
        }
        return closingLines()
    }

    static func closingLines() -> [EarTrainingTutorialDialogueLine] {
        [
            EarTrainingTutorialDialogueLine(
                ja: "これが気に入ったら明日も来るといい",
                en: "If you like this, come back tomorrow.",
                de: "Wenn dir das gefällt, komm morgen wieder.",
                fr: "Si cela te plaît, reviens demain.",
                ko: "이게 마음에 들면 내일도 오너라.",
                zhHant: "若你喜歡這個，明天再來吧。",
                it: "Se ti piace, torna domani.",
                es: "Si te gusta esto, vuelve mañana.",
                speaker: .partner
            ),
            EarTrainingTutorialDialogueLine(
                ja: "お主にふさわしい課題を用意して待っておるぞ",
                en: "I will have a challenge ready that suits you.",
                de: "Ich halte eine Aufgabe bereit, die zu dir passt.",
                fr: "Je préparerai un défi qui te convient.",
                ko: "너에게 맞는 과제를 준비해 기다리마.",
                zhHant: "我會準備適合你的課題等你。",
                it: "Ti preparo una sfida adatta a te.",
                es: "Te tendré preparado un reto a tu medida.",
                speaker: .partner
            ),
        ]
    }
}

/// 設定からタイミング調整モードへ遷移する際の復帰コンテキスト。
struct EarTrainingTimingAdjustmentReturnLaunch: Identifiable {
    let id = UUID()
    let stageId: UUID
    let lessonContext: EarTrainingLessonContext?
    let initialPracticeMode: Bool
}
