import SwiftUI
import SpriteKit
import UIKit

/// フレーズペアアドリブ（Web `EarTrainingPhrasePairAdlibScreen` 相当）。
struct EarTrainingPhrasePairAdlibGameView: View {
    let source: EarTrainingStageSource
    let lessonContext: EarTrainingLessonContext?
    let locale: AppLocale
    var initialPracticeMode: Bool = false
    var tutorialHooks: EarTrainingTutorialSceneHooks?
    var hostedLandscapeSize: CGSize?
    let onClose: () -> Void

    @State private var controller: EarTrainingPhrasePairAdlibBattleController?
    @State private var audio: EarTrainingAudio?
    @State private var loadError: String?
    @State private var bootstrapProgress: Double = 0
    @State private var isBootstrapComplete = false
    @State private var showPreparingOverlay = true
    @State private var midiSubscriptionHolder = MIDISubscriptionHolder()

    var body: some View {
        ZStack {
            if let controller, let audio {
                EarTrainingPhrasePairAdlibContent(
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

            if showPreparingOverlay && loadError == nil {
                EarTrainingPreparingOverlay(
                    message: L10n.t("earTrainingUi.preparing", locale: locale, namespace: "game"),
                    targetProgress: bootstrapProgress,
                    isWorkComplete: isBootstrapComplete,
                    onVisualComplete: { showPreparingOverlay = false }
                )
            }
        }
        .background(Color.black)
        .onAppear { OrientationManager.shared.lockDefault() }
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
            let stageDetail: EarTrainingStageDetail
            switch source {
            case .id(let stageId):
                stageDetail = try await EarTrainingStageDetailCache.shared.stageDetail(for: stageId)
            case .slug(let slug):
                stageDetail = try await SupabaseService.shared.fetchEarTrainingStageDetailBySlug(slug: slug)
            case .embedded(let embedded):
                stageDetail = embedded
            }
            bootstrapProgress = EarTrainingLoadProgress.stageLoaded
            guard let bootstrap = stageDetail.phrasePairAdlibBootstrap, !bootstrap.steps.isEmpty else {
                loadError = L10n.t("earTraining.phrasePairMissing", locale: locale, namespace: "game")
                showPreparingOverlay = false
                return
            }
            let audioInstance = EarTrainingAudio()
            bootstrapProgress = EarTrainingLoadProgress.audioReady
            if let url = URL(string: bootstrap.bgmUrl) {
                audioInstance.preloadPhrase(url: url)
            }
            bootstrapProgress = EarTrainingLoadProgress.controllerReady
            let createdController = EarTrainingPhrasePairAdlibBattleController(
                stage: stageDetail,
                bootstrap: bootstrap,
                lessonContext: lessonContext,
                isEnglishCopy: locale != .ja,
                audio: audioInstance,
                initialPracticeMode: initialPracticeMode,
                onExit: onClose
            )
            if let tutorialHooks {
                createdController.tutorialNoCombat = tutorialHooks.noCombat
                createdController.tutorialHooks = tutorialHooks
            }
            await attachMidi(createdController: createdController, audioInstance: audioInstance)
        } catch {
            loadError = error.localizedDescription
            showPreparingOverlay = false
        }
    }

    @MainActor
    private func attachMidi(
        createdController: EarTrainingPhrasePairAdlibBattleController,
        audioInstance: EarTrainingAudio
    ) async {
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
        if createdController.gameState == .idle {
            createdController.start()
        }
        audio = audioInstance
        controller = createdController
        bootstrapProgress = 1
        isBootstrapComplete = true
        createdController.isMidiConnected = MIDIManager.shared.selectedDeviceID != nil
    }
}

private struct EarTrainingPhrasePairAdlibContent: View {
    @ObservedObject var controller: EarTrainingPhrasePairAdlibBattleController
    let audio: EarTrainingAudio
    let locale: AppLocale
    let onClose: () -> Void

    private var stageRunModeConfig: EarTrainingStageRunModeConfig? {
        guard controller.lessonContext != nil else { return nil }
        return EarTrainingStageRunModeConfig(
            practiceMode: controller.practiceMode,
            onApplyPracticeModeAndRestart: { mode in
                controller.applyPracticeModeAndRestart(mode)
                controller.handleCloseSettings()
            }
        )
    }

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
            let isTutorialSettings = controller.tutorialHooks != nil
            EarTrainingSettingsSheet(
                isEnglishCopy: locale != .ja,
                audio: audio,
                scope: isTutorialSettings ? .tutorial : .battle,
                stageRunMode: isTutorialSettings ? nil : stageRunModeConfig,
                onRestartFromBeginning: isTutorialSettings ? {
                    controller.handleCloseSettings()
                    controller.startBattle()
                } : nil,
                onDismiss: { controller.handleCloseSettings() },
                onExit: { controller.handleBack() }
            )
        }
    }

    private func landscapeContent(size: CGSize) -> some View {
        let staffBottomY = staffReservedBandBottomY(size: size)
        return ZStack {
            feedbackBackground
            EarTrainingPhrasePairAdlibSceneContainer(
                driver: controller,
                sceneSize: size,
                staffReservedBandBottomY: staffBottomY
            )
                .ignoresSafeArea()
            VStack(spacing: 0) {
                EarTrainingHUDView(
                    hud: controller.hudModel,
                    horizontalPadding: hudHorizontalPadding,
                    showsSlotsRow: false,
                    rightControlIconPointSize: 17,
                    rightControlCapsuleSize: 36,
                    rightControlHitSize: 52,
                    healthRowTrailingReserve: 118,
                    onSettings: { controller.handleOpenSettings() },
                    onBack: { controller.handleBack() }
                )
                Spacer()
            }
            .allowsHitTesting(!controller.showLobbyControls)
            staffOverlay(size: size)
                .accessibilityHidden(controller.showLobbyControls)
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

    @ViewBuilder
    private func staffOverlay(size: CGSize) -> some View {
        if let step = controller.activeStep, !step.inputDisabled {
            let patterns = EarTrainingPhrasePairTimeline.patterns(
                for: step,
                patternsByGroupId: controller.bootstrap.patternsByGroupId
            )
            let displayPattern = EarTrainingPhrasePairStaff.pickDisplayPattern(
                buffer: controller.matcherState.buffer,
                patterns: patterns
            )
            let groups = EarTrainingPhrasePairStaff.buildStaffGroups(
                pattern: displayPattern,
                chordName: step.chordName,
                visibleNoteCount: controller.matcherState.buffer.count,
                isRest: false,
                keyFifths: controller.bootstrap.keyFifths
            )
            let correctMap = EarTrainingPhrasePairStaff.correctPitchClassesByGroup(
                pattern: displayPattern,
                buffer: controller.matcherState.buffer,
                keyFifths: controller.bootstrap.keyFifths
            )
            let showVoicingTargets = controller.gameState == .playingPhrase
                || (controller.gameState == .countIn && controller.countInEarlyInputActive)

            ChordVoicingStaffGroupsView(
                groups: groups,
                denseCurrentMeasureLayout: false,
                keyFifths: controller.bootstrap.keyFifths,
                activeGroupId: nil,
                correctPitchClassesByGroupId: correctMap,
                completionPulse: controller.completionPulse,
                showEmptyStaff: true,
                showTargetHints: showVoicingTargets,
                singleMeasureLayout: true,
                unpressedNoteOpacity: 0,
                fadeAllMeasureNotes: true,
                fixedActiveStaves: [1]
            )
            .frame(width: min(size.width * 0.82, 720), height: size.height * 0.5)
            .position(x: size.width / 2, y: size.height * 0.44)
            .allowsHitTesting(false)
        }
    }

    private func staffReservedBandBottomY(size: CGSize) -> CGFloat? {
        guard controller.activeStep != nil, controller.activeStep?.inputDisabled == false else {
            return nil
        }
        return EarTrainingBattleStaffBandLayout.phrasePairStaffBottomY(sceneSize: size)
    }

    @ViewBuilder
    private var feedbackBackground: some View {
        switch controller.feedback {
        case .miss:
            Color.red.opacity(0.12).ignoresSafeArea().allowsHitTesting(false)
        case .clear:
            Color.white.opacity(0.08).ignoresSafeArea().allowsHitTesting(false)
        case .correct, nil:
            Color.clear
        }
    }

    private static func resolveHudHorizontalPadding() -> CGFloat {
        let scene = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .first { $0.activationState == .foregroundActive }
        guard let window = scene?.windows.first(where: { $0.isKeyWindow }) else {
            return 16
        }
        return max(16, window.safeAreaInsets.left + 8)
    }
}

private struct EarTrainingPhrasePairAdlibSceneContainer<Driver: EarTrainingBattleSceneDriving>: UIViewRepresentable {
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

        func attach(view: SKView, scene: EarTrainingBattleScene, driver: Driver) {
            self.view = view
            self.scene = scene
            self.driver = driver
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
