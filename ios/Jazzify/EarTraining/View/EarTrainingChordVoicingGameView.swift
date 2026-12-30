import SwiftUI
import SpriteKit
import UIKit

/// バトル起動時に渡すステージ識別子。レッスン経由は UUID、ログイン画面のデモは slug を使う。
enum EarTrainingStageSource {
    case id(UUID)
    case slug(String)
    case embedded(EarTrainingStageDetail)
}

/// コード演奏バトルモード ([src/components/earTraining/EarTrainingChordVoicingScreen.tsx]) の iOS 画面。
struct EarTrainingChordVoicingGameView: View {
    let source: EarTrainingStageSource
    let lessonContext: EarTrainingLessonContext?
    let locale: AppLocale
    var initialPracticeMode: Bool = false
    var tutorialHooks: EarTrainingTutorialSceneHooks?
    var hostedLandscapeSize: CGSize?
    var prewarmVoicingPack: EarTrainingTutorialPrewarmedVoicingPack?
    let onClose: () -> Void

    @State private var controller: EarTrainingChordVoicingBattleController?
    @State private var audio: EarTrainingAudio?
    @State private var loadError: String?
    @State private var bootstrapProgress: Double = 0
    @State private var isBootstrapComplete = false
    @State private var showPreparingOverlay = true
    @State private var midiSubscriptionHolder = MIDISubscriptionHolder()

    var body: some View {
        ZStack {
            if let controller, let audio {
                EarTrainingChordVoicingContent(
                    controller: controller,
                    audio: audio,
                    locale: locale,
                    fixedLandscapeSize: hostedLandscapeSize,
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
        if let pack = prewarmVoicingPack {
            loadError = nil
            isBootstrapComplete = false
            showPreparingOverlay = true
            bootstrapProgress = EarTrainingLoadProgress.controllerReady
            await attachMidiFinishVoicingBootstrap(createdController: pack.controller, audioInstance: pack.audio)
            return
        }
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
            let phrases = stageDetail.sortedPhrases()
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
            let createdController = EarTrainingChordVoicingBattleController(
                stage: stageDetail,
                phrases: phrases,
                lessonContext: lessonContext,
                isEnglishCopy: locale != .ja,
                enemyId: stageDetail.id.uuidString,
                enemyName: stageDetail.localizedTitle(locale),
                audio: audioInstance,
                initialPracticeMode: stageDetail.isChordVoicingCompositePhraseConfigured ? false : initialPracticeMode,
                onExit: onClose
            )
            if let bootstrap = stageDetail.compositePhraseBootstrap,
               let drum = URL(string: bootstrap.bgmUrl.trimmingCharacters(in: .whitespacesAndNewlines)) {
                audioInstance.prefetchPhraseItem(url: drum)
            }
            if let tutorialHooks {
                createdController.tutorialNoCombat = tutorialHooks.noCombat
                createdController.tutorialHooks = tutorialHooks
            }

            await attachMidiFinishVoicingBootstrap(createdController: createdController, audioInstance: audioInstance)
        } catch {
            loadError = error.localizedDescription
            showPreparingOverlay = false
        }
    }

    @MainActor
    private func attachMidiFinishVoicingBootstrap(
        createdController: EarTrainingChordVoicingBattleController,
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
        self.audio = audioInstance
        self.controller = createdController
        bootstrapProgress = 1
        isBootstrapComplete = true
        createdController.isMidiConnected = MIDIManager.shared.selectedDeviceID != nil
    }
}

private struct EarTrainingChordVoicingContent: View {
    @ObservedObject var controller: EarTrainingChordVoicingBattleController
    let audio: EarTrainingAudio
    let locale: AppLocale
    let fixedLandscapeSize: CGSize?
    let onClose: () -> Void

    private static let pianoOverlayHeight: CGFloat = 76 + 4

    /// 複合フレーズは練習モード非対応（Web と同様）。レッスン経由でも設定シートに出さない。
    private var stageRunModeConfig: EarTrainingStageRunModeConfig? {
        guard controller.lessonContext != nil,
              !controller.stage.isChordVoicingCompositePhraseConfigured
        else {
            return nil
        }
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
        Group {
            if let fixed = fixedLandscapeSize {
                landscapeContent(size: fixed)
                    .frame(width: fixed.width, height: fixed.height)
                    .clipped()
            } else {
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
            ChordVoicingEarTrainingSceneContainer(
                driver: controller,
                sceneSize: size,
                staffReservedBandBottomY: staffBottomY
            )
                .ignoresSafeArea()
                .background(
                    GeometryReader { proxy in
                        Color.clear
                            .preference(
                                key: ChordVoicingSceneFrameKey.self,
                                value: proxy.frame(in: .global)
                            )
                    }
                )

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
            chordVoicingSlotsOverlay(size: size)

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
        .onPreferenceChange(ChordVoicingActiveChordLabelFrameKey.self) { frame in
            controller.activeChordLabelGlobalFrame = frame
        }
        .onPreferenceChange(ChordVoicingSceneFrameKey.self) { frame in
            controller.battleSceneGlobalFrame = frame
        }
    }

    private func staffReservedBandBottomY(size: CGSize) -> CGFloat? {
        if controller.stage.isChordVoicingCompositePhraseConfigured {
            let artifact = EarTrainingCompositePhraseAdapter.compositeStaffArtifact(
                runtime: controller.compositePhraseRuntime,
                stageId: controller.stage.id,
                hideChordNames: controller.stage.resolvedHideChordNamesInBattle
            )
            if !artifact.groups.isEmpty {
                return EarTrainingBattleStaffBandLayout.canvasStaffBottomY(sceneSize: size)
            }
        } else if let phrase = controller.currentPhrase {
            let build = EarTrainingChordVoicingStaffLayout.buildGroups(
                input: EarTrainingChordVoicingStaffLayout.BuildInput(
                    phrase: phrase,
                    stageLoopMeasures: controller.stage.loopMeasures,
                    activeMeasureNumber: controller.displayedActiveMeasureNumber,
                    activeChordId: controller.activeChord?.id,
                    attempt: controller.attempt,
                    selfPaced: controller.stage.resolvedChordVoicingSelfPaced
                )
            )
            if !build.groups.isEmpty {
                return EarTrainingBattleStaffBandLayout.canvasStaffBottomY(sceneSize: size)
            }
        }
        return nil
    }

    @ViewBuilder
    private var feedbackBackground: some View {
        switch controller.feedback {
        case .miss:
            Color.red.opacity(0.12).ignoresSafeArea().allowsHitTesting(false)
        case .clear:
            Color.white.opacity(0.08).ignoresSafeArea().allowsHitTesting(false)
        case .correct:
            Color.clear
        case nil:
            Color.clear
        }
    }

    @ViewBuilder
    private func staffOverlay(size: CGSize) -> some View {
        if controller.stage.isChordVoicingCompositePhraseConfigured {
            let artifact = EarTrainingCompositePhraseAdapter.compositeStaffArtifact(
                runtime: controller.compositePhraseRuntime,
                stageId: controller.stage.id,
                hideChordNames: controller.stage.resolvedHideChordNamesInBattle
            )
            let keyFifths = controller.stage.compositePhraseBootstrap?.keyFifths
                ?? controller.stage.keyFifths ?? 0
            if !artifact.groups.isEmpty {
                ChordVoicingStaffGroupsView(
                    groups: artifact.groups,
                    denseCurrentMeasureLayout: artifact.dense,
                    keyFifths: keyFifths,
                    activeGroupId: artifact.activeLabelGroupId,
                    correctPitchClassesByGroupId: artifact.correctMap,
                    completionPulse: controller.completionPulse,
                    showTargetHints: false,
                    singleMeasureLayout: true,
                    hideChordLabels: controller.stage.resolvedHideChordNamesInBattle,
                    unpressedNoteOpacity: 0,
                    fadeAllMeasureNotes: true
                )
                .frame(width: min(size.width * 0.63, 600), height: size.height * 0.5)
                .position(x: size.width / 2, y: size.height * 0.42)
                .allowsHitTesting(false)
            }
        } else if let phrase = controller.currentPhrase {
            let build = EarTrainingChordVoicingStaffLayout.buildGroups(
                input: EarTrainingChordVoicingStaffLayout.BuildInput(
                    phrase: phrase,
                    stageLoopMeasures: controller.stage.loopMeasures,
                    activeMeasureNumber: controller.displayedActiveMeasureNumber,
                    activeChordId: controller.activeChord?.id,
                    attempt: controller.attempt,
                    selfPaced: controller.stage.resolvedChordVoicingSelfPaced
                )
            )
            let correctMap = EarTrainingChordVoicingStaffLayout.correctPitchClassesByGroupId(attempt: controller.attempt)
            let keyFifths = phrase.keyFifths ?? controller.stage.keyFifths ?? 0
            let showVoicingTargets = controller.gameState == .playingPhrase
                || (controller.gameState == .countIn && controller.countInEarlyInputActive)
            if !build.groups.isEmpty {
                ChordVoicingStaffGroupsView(
                    groups: build.groups,
                    denseCurrentMeasureLayout: build.denseCurrentMeasureLayout,
                    keyFifths: keyFifths,
                    activeGroupId: controller.activeChord?.id,
                    correctPitchClassesByGroupId: correctMap,
                    completionPulse: controller.completionPulse,
                    showTargetHints: showVoicingTargets
                )
                .frame(width: min(size.width * 0.63, 600), height: size.height * 0.5)
                .position(x: size.width / 2, y: size.height * 0.42)
                .allowsHitTesting(false)
            }
        }
    }

    @ViewBuilder
    private func chordVoicingSlotsOverlay(size: CGSize) -> some View {
        let hud = controller.hudModel
        if controller.stage.isChordVoicingCompositePhraseConfigured || hud.hideSlotsRow {
            EmptyView()
        } else if case let .chordVoicing(slotCount, completed, currentIndex) = hud.slotRow,
           !controller.showLobbyControls {
            let slotSize = ChordVoicingBottomSlotsView.slotSize(
                slotCount: slotCount,
                availableWidth: min(size.width * 0.52, 260)
            )
            ChordVoicingBottomSlotsView(
                slotCount: slotCount,
                completed: completed,
                currentIndex: currentIndex
            )
            .frame(width: min(size.width * 0.52, 260), height: slotSize + 6)
            .position(
                x: size.width / 2,
                y: size.height - Self.pianoOverlayHeight - slotSize / 2 - 8
            )
            .allowsHitTesting(false)
        } else {
            EmptyView()
        }
    }

    private static func resolveHudHorizontalPadding() -> CGFloat {
        guard let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene,
              let window = scene.windows.first(where: { $0.isKeyWindow }) else {
            return 16
        }
        let s = window.safeAreaInsets
        return max(16, s.left, s.right, s.top)
    }
}

/// SpriteKit シーンのグローバル座標フレーム。Controller が SwiftUI 座標 → シーン座標変換に利用する。
private struct ChordVoicingSceneFrameKey: PreferenceKey {
    static var defaultValue: CGRect = .zero
    static func reduce(value: inout CGRect, nextValue: () -> CGRect) {
        let next = nextValue()
        if next != .zero {
            value = next
        }
    }
}

private struct ChordVoicingBottomSlotsView: View {
    let slotCount: Int
    let completed: [Bool]
    let currentIndex: Int

    private static let gap: CGFloat = 6

    var body: some View {
        GeometryReader { proxy in
            let count = max(1, slotCount)
            let slotSize = Self.slotSize(slotCount: count, availableWidth: proxy.size.width)
            HStack(spacing: Self.gap) {
                ForEach(0..<count, id: \.self) { index in
                    let done = index < completed.count ? completed[index] : false
                    ZStack {
                        RoundedRectangle(cornerRadius: 3, style: .continuous)
                            .fill(Color.black.opacity(0.36))
                            .overlay(
                                RoundedRectangle(cornerRadius: 3, style: .continuous)
                                    .stroke(Color.white.opacity(0.12), lineWidth: 1)
                            )
                        Circle()
                            .fill(done ? Color(hex: "10b981").opacity(0.95) : Color.clear)
                            .overlay(
                                Circle()
                                    .stroke(
                                        done ? Color(hex: "bbf7d0") : Color.white.opacity(0.42),
                                        lineWidth: done ? 2.5 : 2
                                    )
                            )
                            .frame(width: slotSize * 0.68, height: slotSize * 0.68)
                        if done {
                            Image(systemName: "checkmark")
                                .font(.jazzifySystem(size: slotSize * 0.34, weight: .bold))
                                .foregroundStyle(Color(hex: "bbf7d0"))
                        }
                    }
                    .frame(width: slotSize, height: slotSize)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
        }
        .id("\(slotCount)-\(currentIndex)-\(completed)")
    }

    static func slotSize(slotCount: Int, availableWidth: CGFloat) -> CGFloat {
        let count = max(1, slotCount)
        let gaps = CGFloat(max(0, count - 1)) * gap
        let raw = (max(44, availableWidth) - gaps) / CGFloat(count)
        return min(22, max(16, raw))
    }
}

// MARK: - SpriteKit (コードヴォイシング用に `EarTrainingGameView` と同型のコンテナを複製)

private struct ChordVoicingEarTrainingSceneContainer<Driver: EarTrainingBattleSceneDriving>: UIViewRepresentable {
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
