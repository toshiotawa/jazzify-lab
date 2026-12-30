import SwiftUI
import SpriteKit
import UIKit

/// 耳コピバトル ゲーム画面 (ネイティブ版) のルートビュー。
/// - SpriteKit シーン上に SwiftUI で HUD / ピアノ / ロビー / 結果 / 設定モーダルを重ねる。
/// - `onAppear` で Supabase からステージ詳細を取得し、`EarTrainingBattleController` を生成する。
/// - MIDI 入力は `NoteInputManager.shared.subscribe` で購読する。
struct EarTrainingGameView: View {
    let stageId: UUID
    let lessonContext: EarTrainingLessonContext?
    let locale: AppLocale
    var initialPracticeMode: Bool = false
    let onClose: () -> Void

    @EnvironmentObject private var appState: AppState

    @State private var controller: EarTrainingBattleController?
    @State private var audio: EarTrainingAudio?
    @State private var loadError: String?
    @State private var bootstrapProgress: Double = 0
    @State private var isBootstrapComplete = false
    @State private var showPreparingOverlay = true
    @State private var resolvedMode: EarTrainingMode?
    @State private var resolvedStageDetail: EarTrainingStageDetail?
    @State private var midiSubscriptionHolder = MIDISubscriptionHolder()
    @State private var assignmentStartRecorded = false

    private var resolvedStageSource: EarTrainingStageSource {
        if let resolvedStageDetail {
            return .embedded(resolvedStageDetail)
        }
        return .id(stageId)
    }

    var body: some View {
        ZStack {
            if resolvedMode == .chordVoicing {
                EarTrainingChordVoicingGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    onClose: onClose
                )
            } else if resolvedMode == .chordQuiz {
                EarTrainingChordQuizGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    onClose: onClose
                )
            } else if resolvedMode == .chordOSMD {
                EarTrainingChordOSMDGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    onClose: onClose
                )
            } else if resolvedMode == .chordPrecision {
                EarTrainingPrecisionGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    isAdmin: appState.profile?.isAdmin == true,
                    onClose: onClose
                )
            } else if resolvedMode == .adlib {
                EarTrainingAdlibGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    onClose: onClose
                )
            } else if resolvedMode == .phrasePairAdlib {
                EarTrainingPhrasePairAdlibGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    onClose: onClose
                )
            } else if resolvedMode == .adlibCallResponse {
                EarTrainingAdlibCallResponseGameView(
                    source: resolvedStageSource,
                    lessonContext: lessonContext,
                    locale: locale,
                    initialPracticeMode: initialPracticeMode,
                    onClose: onClose
                )
            } else if let controller = controller, let audio = audio {
                EarTrainingGameContent(
                    controller: controller,
                    audio: audio,
                    locale: locale,
                    onClose: onClose
                )
            } else if loadError != nil {
                errorView
            } else {
                Color.black
            }

            if showPreparingOverlay && loadError == nil && (resolvedMode == nil || resolvedMode == .phrase) {
                EarTrainingPreparingOverlay(
                    message: L10n.t("earTrainingUi.preparing", locale: locale, namespace: "game"),
                    targetProgress: bootstrapProgress,
                    isWorkComplete: isBootstrapComplete,
                    onVisualComplete: { showPreparingOverlay = false }
                )
            }
        }
        .background(Color.black)
        .onAppear {
            OrientationManager.shared.lockDefault()
        }
        .task { await bootstrap() }
        .onDisappear {
            OrientationManager.shared.lockDefault()
            midiSubscriptionHolder.cancel()
            controller?.tearDown()
        }
        .preferredColorScheme(.dark)
    }

    private var errorView: some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.jazzifySystem(size: 40))
                .foregroundStyle(.yellow)
            Text(loadError ?? L10n.t("survival.loadFailed", locale: locale, namespace: "game"))
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
                .padding(.horizontal, 24)
            Button(action: { onClose() }) {
                Text(L10n.t("controls.back", locale: locale, namespace: "game"))
                    .font(.headline)
                    .foregroundStyle(.black)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 10)
                    .background(Color.yellow)
                    .cornerRadius(8)
            }
        }
    }

    @MainActor
    private func bootstrap() async {
        guard controller == nil else { return }
        loadError = nil
        isBootstrapComplete = false
        showPreparingOverlay = true
        bootstrapProgress = EarTrainingLoadProgress.started

        do {
            let stageDetail = try await EarTrainingStageDetailCache.shared.stageDetail(for: stageId)
            self.resolvedStageDetail = stageDetail
            if stageDetail.resolvedMode == .chordVoicing {
                showPreparingOverlay = false
                self.resolvedMode = .chordVoicing
                recordAssignmentStartIfNeeded()
                return
            }
            if stageDetail.resolvedMode == .chordQuiz {
                showPreparingOverlay = false
                self.resolvedMode = .chordQuiz
                recordAssignmentStartIfNeeded()
                return
            }
            if stageDetail.resolvedMode == .chordOSMD {
                EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
                showPreparingOverlay = false
                self.resolvedMode = .chordOSMD
                recordAssignmentStartIfNeeded()
                return
            }
            if stageDetail.resolvedMode == .chordPrecision {
                EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .precision)
                showPreparingOverlay = false
                self.resolvedMode = .chordPrecision
                return
            }
            if stageDetail.resolvedMode == .adlib {
                showPreparingOverlay = false
                self.resolvedMode = .adlib
                recordAssignmentStartIfNeeded()
                return
            }
            if stageDetail.resolvedMode == .phrasePairAdlib {
                showPreparingOverlay = false
                self.resolvedMode = .phrasePairAdlib
                recordAssignmentStartIfNeeded()
                return
            }
            if stageDetail.resolvedMode == .adlibCallResponse {
                showPreparingOverlay = false
                self.resolvedMode = .adlibCallResponse
                recordAssignmentStartIfNeeded()
                return
            }
            bootstrapProgress = EarTrainingLoadProgress.stageLoaded
            self.resolvedMode = .phrase
            let phrases = stageDetail.phrases ?? []
            guard !phrases.isEmpty else {
                loadError = L10n.t("earTraining.noPhrases", locale: locale, namespace: "game")
                showPreparingOverlay = false
                return
            }
            let audioInstance = EarTrainingAudio()
            bootstrapProgress = EarTrainingLoadProgress.audioReady
            if let first = phrases.first, let url = URL(string: first.audioUrl) {
                audioInstance.preloadPhrase(url: url)
            }
            bootstrapProgress = EarTrainingLoadProgress.controllerReady
            let createdController = EarTrainingBattleController(
                stage: stageDetail,
                phrases: phrases,
                lessonContext: lessonContext,
                isEnglishCopy: locale != .ja,
                enemyId: stageDetail.id.uuidString,
                enemyName: stageDetail.localizedTitle(locale),
                audio: audioInstance,
                onExit: onClose
            )

            midiSubscriptionHolder.cancel()
            midiSubscriptionHolder.subscription = NoteInputManager.shared.subscribe { [weak createdController] status, data1, data2 in
                let messageType = status & 0xF0
                let note = Int(data1)
                let velocity = Int(data2)
                let isNoteOn = messageType == 0x90 && velocity > 0
                let isNoteOff = messageType == 0x80 || (messageType == 0x90 && velocity == 0)
            if isNoteOn {
                if !NoteInputManager.shared.isVoiceInputActive {
                    SurvivalGameAudio.shared.pianoNoteOnRealtime(midi: note, velocity: velocity)
                }
            } else if isNoteOff {
                if !NoteInputManager.shared.isVoiceInputActive {
                    SurvivalGameAudio.shared.pianoNoteOffRealtime(midi: note)
                }
                } else {
                    return
                }
                DispatchQueue.main.async { [weak createdController] in
                    guard let createdController else { return }
                    if isNoteOn {
                        createdController.handleNoteOn(midi: note, velocity: velocity, playAudio: false)
                        createdController.registerMidiKeyDown(note)
                    } else {
                        createdController.handleNoteOff(midi: note, playAudio: false)
                        createdController.registerMidiKeyUp(note)
                    }
                }
            }

            _ = await NoteInputManager.shared.waitUntilVoiceInputReady()
            createdController.start()

            self.audio = audioInstance
            self.controller = createdController
            bootstrapProgress = 1
            isBootstrapComplete = true
            createdController.isMidiConnected = MIDIManager.shared.selectedDeviceID != nil
            recordAssignmentStartIfNeeded()
        } catch {
            loadError = error.localizedDescription
            showPreparingOverlay = false
        }
    }

    @MainActor
    private func recordAssignmentStartIfNeeded() {
        guard !assignmentStartRecorded,
              let lessonContext,
              lessonContext.target.isLesson,
              let userId = appState.profile?.id else {
            return
        }
        assignmentStartRecorded = true
        AnalyticsTracker.trackAssignmentStart(
            userId: userId,
            lessonId: lessonContext.lessonId,
            lessonSongId: lessonContext.lessonSongId,
            isPractice: initialPracticeMode
        )
    }
}

// MARK: - Content

private struct EarTrainingGameContent: View {
    @ObservedObject var controller: EarTrainingBattleController
    let audio: EarTrainingAudio
    let locale: AppLocale
    let onClose: () -> Void

    @State private var hudHorizontalPadding: CGFloat = 16
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()

    var body: some View {
        GeometryReader { proxy in
            if JazzifyDeviceLayout.isPhone {
                let portraitSize = proxy.size
                let landscapeSize = CGSize(
                    width: max(1, portraitSize.height),
                    height: max(1, portraitSize.width)
                )

                landscapeContent(size: landscapeSize)
                    .frame(width: landscapeSize.width, height: landscapeSize.height)
                    .clipped()
                    .rotationEffect(.degrees(90))
                    .frame(width: portraitSize.width, height: portraitSize.height)
                    .position(x: portraitSize.width / 2, y: portraitSize.height / 2)
            } else {
                landscapeContent(size: proxy.size)
                    .frame(width: proxy.size.width, height: proxy.size.height)
                    .clipped()
            }
        }
        .ignoresSafeArea()
        .syncPianoKeyboardDisplayMode($keyboardDisplayMode)
        .onAppear {
            hudHorizontalPadding = Self.resolveHudHorizontalPadding()
        }
        .sheet(isPresented: $controller.isSettingsOpen) {
            EarTrainingSettingsSheet(
                isEnglishCopy: locale != .ja,
                audio: audio,
                onDismiss: { controller.handleCloseSettings() },
                onExit: { controller.handleBack() }
            )
        }
    }

    private func landscapeContent(size: CGSize) -> some View {
        ZStack(alignment: .top) {
            EarTrainingSceneContainer(
                driver: controller,
                sceneSize: size,
                staffReservedBandBottomY: nil
            )
                .ignoresSafeArea()

            EarTrainingDemoBubbleView(
                controller: controller,
                staffReservedBandBottomY: nil
            )
                .ignoresSafeArea()
                .allowsHitTesting(false)

            VStack(spacing: 0) {
                EarTrainingHUDView(
                    hud: controller.hudModel,
                    horizontalPadding: hudHorizontalPadding,
                    onSettings: { controller.handleOpenSettings() },
                    onBack: { controller.handleBack() }
                )
                Spacer()
            }
            .allowsHitTesting(!controller.showLobbyControls)

            VStack(spacing: 0) {
                Spacer()
                EarTrainingPianoView(
                    player: controller,
                    displayRange: EarTrainingKeyboardScroll.resolvedDisplayRange(
                        for: controller.stage,
                        displayMode: keyboardDisplayMode
                    ),
                    isInteractionEnabled: !controller.showLobbyControls
                )
                    .ignoresSafeArea(.container, edges: .horizontal)
                    .padding(.bottom, 4)
            }
            .allowsHitTesting(!controller.showLobbyControls)

            EarTrainingResultView(host: controller)
        }
    }

    /// `GeometryReader` が `ignoresSafeArea` のため `proxy.safeAreaInsets` が 0 になりがち。ウィンドウのセーフエリアから HUD 用の水平余白を決める。
    private static func resolveHudHorizontalPadding() -> CGFloat {
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let window = scene.windows.first(where: { $0.isKeyWindow }) else {
            return 16
        }
        let s = window.safeAreaInsets
        return max(16, s.left, s.right, s.top)
    }
}

// MARK: - SpriteKit ブリッジ

private struct EarTrainingSceneContainer<Driver: EarTrainingBattleSceneDriving>: UIViewRepresentable {
    let driver: Driver
    let sceneSize: CGSize
    let staffReservedBandBottomY: CGFloat?

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> SKView {
        let initialFrame = CGRect(origin: .zero, size: normalizedSceneSize(sceneSize))
        let view = SKView(frame: initialFrame)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.ignoresSiblingOrder = true
        view.preferredFramesPerSecond = 60
        view.isAsynchronous = false
        view.isPaused = false

        let scene = EarTrainingBattleScene(size: initialFrame.size)
        scene.scaleMode = .resizeFill
        scene.isPaused = false
        scene.onEffectImpact = { [weak driver] effectId in
            Task { @MainActor [weak driver] in
                driver?.handleEffectImpact(effectId: effectId)
            }
        }
        view.presentScene(scene)
        driver.attachScene(scene)
        context.coordinator.attach(view: view, scene: scene, driver: driver)
        return view
    }

    func updateUIView(_ uiView: SKView, context: Context) {
        context.coordinator.update(
            sceneSize: normalizedSceneSize(sceneSize),
            staffReservedBandBottomY: staffReservedBandBottomY
        )
    }

    private func normalizedSceneSize(_ size: CGSize) -> CGSize {
        CGSize(width: max(1, size.width), height: max(1, size.height))
    }

    static func dismantleUIView(_ uiView: SKView, coordinator: Coordinator) {
        coordinator.detach()
    }

    final class Coordinator {
        private weak var view: SKView?
        private weak var scene: EarTrainingBattleScene?
        private weak var driver: Driver?
        private var activeObserver: NSObjectProtocol?

        func attach(view: SKView, scene: EarTrainingBattleScene, driver: Driver) {
            self.view = view
            self.scene = scene
            self.driver = driver
            activeObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                if let v = self?.view, v.isPaused { v.isPaused = false }
                if let s = self?.scene, s.isPaused { s.isPaused = false }
            }
        }

        @MainActor
        func update(sceneSize: CGSize, staffReservedBandBottomY: CGFloat?) {
            view?.bounds = CGRect(origin: .zero, size: sceneSize)
            guard let scene else { return }
            if scene.size != sceneSize {
                scene.size = sceneSize
            }
            scene.setStaffReservedBandBottomY(staffReservedBandBottomY)
        }

        func detach() {
            if let o = activeObserver { NotificationCenter.default.removeObserver(o) }
            activeObserver = nil
            let pendingDriver = driver
            Task { @MainActor in
                pendingDriver?.detachScene()
            }
            view = nil
            scene = nil
            driver = nil
        }
    }
}
