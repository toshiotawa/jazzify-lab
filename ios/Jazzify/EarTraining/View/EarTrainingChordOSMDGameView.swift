import SwiftUI
import SpriteKit
import UIKit
import WebKit
import os.log

/// OSMD リズム判定バトル（`mode == chord_osmd`）ネイティブ画面。
struct EarTrainingChordOSMDGameView: View {
    @Environment(\.scenePhase) private var scenePhase
    let source: EarTrainingStageSource
    var library: PhraseLibraryRun?
    let lessonContext: EarTrainingLessonContext?
    let locale: AppLocale
    var initialPracticeMode: Bool = false
    var tutorialHooks: EarTrainingTutorialSceneHooks?
    var hostedLandscapeSize: CGSize?
    var prewarmOsmdPack: EarTrainingTutorialPrewarmedOsmdPack?
    /// バトル準備完了時（タイミング調整の「進む」表示用）
    var onReady: (() -> Void)? = nil
    let onClose: () -> Void

    @State private var controller: EarTrainingChordOSMDBattleController?
    @State private var audio: EarTrainingAudio?
    @State private var loadError: String?
    @State private var bootstrapProgress: Double = 0
    @State private var isBootstrapComplete = false
    @State private var showPreparingOverlay = true
    @State private var midiSubscriptionHolder = MIDISubscriptionHolder()

    var body: some View {
        ZStack {
            if let controller, let audio {
                EarTrainingChordOSMDContent(
                    controller: controller,
                    audio: audio,
                    locale: locale,
                    fixedLandscapeSize: hostedLandscapeSize
                )
            } else if loadError != nil {
                errorView
            } else {
                Color.black
            }

            if showPreparingOverlay && loadError == nil {
                EarTrainingPreparingOverlay(
                    message: L10n.t("earTraining.preparingBattle", locale: locale, namespace: "game"),
                    targetProgress: bootstrapProgress,
                    isWorkComplete: isBootstrapComplete,
                    onVisualComplete: { showPreparingOverlay = false }
                )
            }
        }
        .background(Color.black)
        .onAppear { OrientationManager.shared.lockDefault() }
        .task { await bootstrap() }
        .onChange(of: scenePhase) { phase in
            if phase == .background { controller?.pauseLibrary() }
        }
        .onDisappear {
            OrientationManager.shared.lockDefault()
            midiSubscriptionHolder.cancel()
            // タイミング調整は親バトル共有の SurvivalGameAudio を止めない（復帰後ピアノ無音の原因）。
            let keepSharedAudio = tutorialHooks?.timingCalibrationMode == true
            controller?.tearDown(stopSharedAudio: !keepSharedAudio)
            EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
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
        EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
        if let pack = prewarmOsmdPack {
            loadError = nil
            isBootstrapComplete = false
            showPreparingOverlay = true
            bootstrapProgress = EarTrainingLoadProgress.controllerReady
            await attachMidiFinishOsmdBootstrap(createdController: pack.controller, audioInstance: pack.audio)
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
            let phrases = library?.phrases ?? stageDetail.sortedPhrases()
            guard !phrases.isEmpty else {
                loadError = L10n.t("earTraining.noPhrases", locale: locale, namespace: "game")
                showPreparingOverlay = false
                return
            }
            guard phrases.contains(where: { $0.musicXmlUrl != nil }) else {
                loadError = L10n.t("earTraining.osmdXmlMissing", locale: locale, namespace: "game")
                showPreparingOverlay = false
                return
            }

            let audioInstance = EarTrainingAudio()
            bootstrapProgress = EarTrainingLoadProgress.audioReady
            if let first = phrases.first, let url = URL(string: first.audioUrl) {
                audioInstance.preloadPhrase(url: url)
            }
            bootstrapProgress = EarTrainingLoadProgress.controllerReady
            let createdController = EarTrainingChordOSMDBattleController(
                stage: stageDetail,
                phrases: phrases,
                lessonContext: lessonContext,
                isEnglishCopy: locale != .ja,
                enemyId: stageDetail.id.uuidString,
                enemyName: stageDetail.localizedTitle(locale),
                audio: audioInstance,
                initialPracticeMode: initialPracticeMode,
                onExit: onClose
            )
            createdController.library = library
            if let tutorialHooks {
                createdController.tutorialNoCombat = tutorialHooks.noCombat
                createdController.tutorialHooks = tutorialHooks
            }

            await attachMidiFinishOsmdBootstrap(createdController: createdController, audioInstance: audioInstance)
        } catch {
            loadError = error.localizedDescription
            showPreparingOverlay = false
        }
    }

    @MainActor
    private func attachMidiFinishOsmdBootstrap(
        createdController: EarTrainingChordOSMDBattleController,
        audioInstance: EarTrainingAudio
    ) async {
        midiSubscriptionHolder.cancel()
        midiSubscriptionHolder.subscription = NoteInputManager.shared.subscribeWithHostTime { [weak createdController] status, data1, data2, hostTime in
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
                    createdController.handleNoteOn(midi: note, velocity: velocity, playAudio: false, midiHostTime: hostTime)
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
        onReady?()
    }
}

private struct EarTrainingChordOSMDContent: View {
    @ObservedObject var controller: EarTrainingChordOSMDBattleController
    let audio: EarTrainingAudio
    let locale: AppLocale
    let fixedLandscapeSize: CGSize?

    @State private var hudHorizontalPadding: CGFloat = 16
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()
    /// OSMD 譜面コンテナの拡縮ステップ（-2 ... +2、`containerScaleTable` のインデックスは step + 2）。
    @State private var scoreSizeStep: Int = 0
    @State private var timingAdjustmentLaunch: EarTrainingTimingAdjustmentReturnLaunch?
    @State private var pendingTimingLaunch: EarTrainingTimingAdjustmentReturnLaunch?
    @State private var osmdRenderProgress: Double?

    private var timingCalibrationMode: Bool {
        controller.tutorialHooks?.timingCalibrationMode == true
    }

    private static let containerScaleTable: [Double] = [0.80, 0.90, 1.00, 1.15, 1.30]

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
        .onChange(of: keyboardDisplayMode) { _ in
            controller.refreshKeyboardDisplayRangeForPreferencesChange()
        }
        .onAppear {
            hudHorizontalPadding = Self.resolveHudHorizontalPadding()
        }
        .sheet(isPresented: $controller.isSettingsOpen, onDismiss: handleSettingsSheetDismissed) {
            let isTutorialSettings = controller.tutorialHooks != nil
            EarTrainingSettingsSheet(
                isEnglishCopy: locale != .ja,
                audio: audio,
                scope: isTutorialSettings ? .tutorial : .battle,
                stageRunMode: isTutorialSettings ? nil : controller.lessonContext.map { _ in
                    EarTrainingStageRunModeConfig(
                        practiceMode: controller.practiceMode,
                        onApplyPracticeModeAndRestart: { mode in
                            controller.applyPracticeModeAndRestart(mode)
                            controller.handleCloseSettings()
                        }
                    )
                },
                practiceTranspose: isTutorialSettings || controller.library != nil ? nil : (
                    controller.stage.resolvedPracticeTranspose
                        ? EarTrainingPracticeTransposeConfig(
                            enabled: true,
                            practiceMode: controller.practiceMode,
                            originalKeyFifths: controller.practiceOriginalKeyFifths,
                            originalKeyName: controller.practiceOriginalKeyName,
                            appliedOffset: controller.practiceTransposeOffset
                        )
                        : nil
                ),
                practiceSpeed: isTutorialSettings || controller.library != nil ? nil : EarTrainingPracticeSpeedConfig(
                    practiceMode: controller.practiceMode,
                    appliedSpeedPercent: controller.practiceSpeedPercent,
                    onApplyAndRestart: { offset, speedPercent in
                        controller.applyPracticePlaybackAndRestart(offset: offset, speedPercent: speedPercent)
                    }
                ),
                osmdTimingAdjustment: EarTrainingOsmdTimingAdjustmentConfig(
                    appliedOffsetMs: controller.timingAdjustmentMs,
                    onChange: { controller.applyTimingAdjustmentMs($0) }
                ),
                onLaunchTimingAdjustment: timingCalibrationMode || controller.library != nil ? nil : {
                    controller.suspendForOverlay()
                    pendingTimingLaunch = EarTrainingTimingAdjustmentReturnLaunch(
                        stageId: controller.stage.id,
                        lessonContext: controller.lessonContext,
                        initialPracticeMode: controller.practiceMode
                    )
                    controller.handleCloseSettings()
                },
                showsOsmdTargetCameraEffectToggle: true,
                onRestartFromBeginning: isTutorialSettings ? {
                    controller.handleCloseSettings()
                    controller.startBattle()
                } : nil,
                onDismiss: { controller.handleCloseSettings() },
                onExit: { controller.handleBack() }
            )
        }
        // 子の onDisappear → tearDown → SurvivalGameAudio.stop() の後に再開する。
        // onClose 内で start すると dismiss 後の tearDown に潰されてピアノが無音になる。
        .fullScreenCover(item: $timingAdjustmentLaunch, onDismiss: {
            audio.start()
            controller.startBattle()
        }) { launch in
            EarTrainingTimingAdjustmentView(
                entry: .settings,
                locale: locale,
                returnStageId: launch.stageId,
                returnLessonContext: launch.lessonContext,
                returnPracticeMode: launch.initialPracticeMode,
                onClose: {
                    timingAdjustmentLaunch = nil
                }
            )
        }
    }

    private func handleSettingsSheetDismissed() {
        guard let pending = pendingTimingLaunch else { return }
        pendingTimingLaunch = nil
        timingAdjustmentLaunch = pending
    }

    private func osmdLayoutMultiStaff() -> Bool {
        controller.musicXMLMaxStaffLayers >= 2
    }

    private func landscapeContent(size: CGSize) -> some View {
        let hideScoreForTiming = timingCalibrationMode
        let staffBottomY = hideScoreForTiming
            ? nil
            : EarTrainingBattleStaffBandLayout.osmdStaffBottomY(
                sceneSize: size,
                multiStaff: osmdLayoutMultiStaff()
            )
        return ZStack {
            feedbackBackground

            EarTrainingChordOSMDSceneContainer(
                driver: controller,
                sceneSize: size,
                staffReservedBandBottomY: staffBottomY,
                timingCalibrationFloorLayout: hideScoreForTiming
            )
                .ignoresSafeArea()

            VStack(spacing: 0) {
                EarTrainingHUDView(
                    hud: controller.hudModel,
                    horizontalPadding: hudHorizontalPadding,
                    showsSlotsRow: true,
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

            if !hideScoreForTiming {
                scoreOverlay(size: size)
                    .allowsHitTesting(!controller.showLobbyControls)
                    .accessibilityHidden(controller.showLobbyControls)
            }

            VStack(spacing: 0) {
                Spacer()
                if timingCalibrationMode {
                    EarTrainingTimingAdjustmentSliderView(
                        isEnglishCopy: locale != .ja,
                        appliedOffsetMs: Binding(
                            get: { controller.timingAdjustmentMs },
                            set: { controller.timingAdjustmentMs = $0 }
                        ),
                        onChange: { controller.applyTimingAdjustmentMs($0) }
                    )
                } else {
                    EarTrainingPianoView(
                        player: controller,
                        displayRange: controller.keyboardDisplayRange,
                        isInteractionEnabled: !controller.showLobbyControls
                    )
                        .ignoresSafeArea(.container, edges: .horizontal)
                        .padding(.bottom, 4)
                }
            }
            .allowsHitTesting(!controller.showLobbyControls)

            if timingCalibrationMode && controller.loopConfirmVisible {
                loopConfirmOverlay
            }

            EarTrainingResultView(host: controller, showsMode: controller.library == nil)
        }
    }

    private var loopConfirmOverlay: some View {
        Color.black.opacity(0.6)
            .ignoresSafeArea()
            .overlay {
                VStack(spacing: 16) {
                    Text(L10n.t("earTraining.loopCompleteAsk", locale: locale, namespace: "game"))
                        .font(.headline)
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.center)
                    HStack(spacing: 12) {
                        Button(action: { controller.retryTimingCalibrationLoop() }) {
                            Text(L10n.t("controls.retry", locale: locale, namespace: "game"))
                                .font(.headline.bold())
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(Color(white: 0.2))
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                        Button(action: { controller.handleTimingCalibrationLoopConfirmOk() }) {
                            Text("OK")
                                .font(.headline.bold())
                                .foregroundStyle(.white)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                                .background(Color.purple)
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(.plain)
                    }
                }
                .padding(20)
                .background(Color(white: 0.12))
                .clipShape(RoundedRectangle(cornerRadius: 14))
                .padding(.horizontal, 24)
            }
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
    private func scoreOverlay(size: CGSize) -> some View {
        let leftInset = hudHorizontalPadding
        let outerWidth = (size.width - leftInset) * 0.98
        let centerY = size.height * 0.36
        let baseHeight = min(size.height * 0.55, 360)
        let isPhone = UIDevice.current.userInterfaceIdiom == .phone
        let multiStaff = osmdLayoutMultiStaff()
        let outerHeight: CGFloat = {
            if multiStaff && isPhone {
                return min(size.height * 0.82, max(size.height * 0.34, baseHeight + 48))
            }
            return min(size.height * 0.72, max(size.height * 0.26, baseHeight))
        }()

        let libraryScore = controller.library != nil
        let tableIndex = min(max(scoreSizeStep + 2, 0), Self.containerScaleTable.count - 1)
        let containerScale = libraryScore ? 1.0 : Self.containerScaleTable[tableIndex]
        let shrinkDisabled = scoreSizeStep <= -2
        let enlargeDisabled = scoreSizeStep >= 2

        // OSMD コンテナ高さに収めるためのベースズーム。WebView 側でレンダー後に高さを測り、
        // 必要なら縮小再描画して五線・音符が完全に収まるようにする。
        // 2段譜以上では iPhone のみ明示的に小さく開始（iPad は変更なし）。
        let osmdZoom = EarTrainingOsmdScoreScroll.battleZoom(isPhone: isPhone, multiStaff: multiStaff)

        ZStack {
            ZStack {
                if let musicXMLText = controller.musicXMLText {
                    EarTrainingOSMDScoreWebView(
                        scoreScrollActive: controller.scoreScrollActive,
                        activeMeasureNumber: controller.activeMeasureNumber,
                        measureDurationSec: controller.effectiveMeasureDurationSec,
                        musicXMLText: musicXMLText,
                        scoreXmlBySemitone: controller.battleScores,
                        activeSemitone: controller.battleSlotOrder.first ?? 0,
                        battleSlotOrder: controller.battleSlotOrder,
                        multiStaffScoreSlots: controller.multiStaffScoreSlots,
                        onBattleScoreState: { [weak controller] runId, state in
                            controller?.receiveBattleScoreState(runId: runId, state: state)
                        },
                        renderKey: controller.scoreRunId,
                        playheadController: controller,
                        zoom: osmdZoom,
                        scrollLayout: .battleDefault,
                        countInDurationSec: controller.countInDurationSec,
                        maxOsmdMeasure: controller.stage.loopMeasures,
                        onRenderProgress: { progress in
                            let clamped = EarTrainingLoadProgress.clamped(progress)
                            osmdRenderProgress = clamped
                            guard clamped >= 1 else { return }
                            Task { @MainActor in
                                try? await Task.sleep(nanoseconds: EarTrainingLoadProgress.scoreCompleteHoldNanoseconds)
                                if osmdRenderProgress ?? 0 >= 1 {
                                    osmdRenderProgress = nil
                                }
                            }
                        }
                    )
                } else {
                    VStack(spacing: 10) {
                        if controller.gameState == .idle {
                            Text(controller.quizRulesLine ?? "")
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.72))
                                .multilineTextAlignment(.center)
                        } else {
                            EarTrainingScoreLoadingOverlay(
                                message: L10n.t("earTraining.loadingScore", locale: locale, namespace: "game"),
                                progress: 0.2
                            )
                        }
                    }
                    .padding(.horizontal, 18)
                }
                if let osmdRenderProgress {
                    Color.black.opacity(0.35)
                        .allowsHitTesting(false)
                    EarTrainingScoreLoadingOverlay(
                        message: L10n.t("earTraining.renderingScore", locale: locale, namespace: "game"),
                        progress: osmdRenderProgress
                    )
                    .allowsHitTesting(false)
                }
            }
            .frame(width: outerWidth, height: outerHeight, alignment: .leading)
            .scaleEffect(containerScale, anchor: .leading)
            .frame(width: outerWidth, height: outerHeight, alignment: .leading)
            .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
            .clipped()
            .allowsHitTesting(false)

            if !libraryScore {
                scoreZoomControlsOuter(
                    enlargeDisabled: enlargeDisabled,
                    shrinkDisabled: shrinkDisabled,
                    outerWidth: outerWidth,
                    outerHeight: outerHeight
                )
            }
        }
        .position(x: leftInset + outerWidth / 2, y: centerY)
    }

    @ViewBuilder
    private func scoreZoomControlsOuter(
        enlargeDisabled: Bool,
        shrinkDisabled: Bool,
        outerWidth: CGFloat,
        outerHeight: CGFloat
    ) -> some View {
        HStack(spacing: 6) {
            scoreZoomChipButton(
                systemName: "minus.magnifyingglass",
                accessibilityLabel: L10n.t("earTraining.zoomOutScoreAria", locale: locale, namespace: "game"),
                disabled: shrinkDisabled,
                action: {
                    guard scoreSizeStep > -2 else { return }
                    scoreSizeStep -= 1
                }
            )

            scoreZoomChipButton(
                systemName: "plus.magnifyingglass",
                accessibilityLabel: L10n.t("earTraining.zoomInScoreAria", locale: locale, namespace: "game"),
                disabled: enlargeDisabled,
                action: {
                    guard scoreSizeStep < 2 else { return }
                    scoreSizeStep += 1
                }
            )
        }
        .padding(.trailing, 6)
        .padding(.bottom, 6)
        .frame(width: outerWidth, height: outerHeight, alignment: .bottomTrailing)
    }

    @ViewBuilder
    private func scoreZoomChipButton(
        systemName: String,
        accessibilityLabel label: String,
        disabled: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Image(systemName: systemName)
                .symbolRenderingMode(.monochrome)
                .font(.jazzifySystem(size: 17, weight: .semibold))
                .foregroundStyle(.white)
                .frame(width: 36, height: 36)
                .background(Color.white.opacity(0.14))
                .clipShape(RoundedRectangle(cornerRadius: 18, style: .continuous))
        }
        .buttonStyle(.plain)
        .opacity(disabled ? 0.28 : 1)
        .disabled(disabled)
        .accessibilityLabel(label)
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

private struct EarTrainingChordOSMDSceneContainer<Driver: EarTrainingBattleSceneDriving>: UIViewRepresentable {
    let driver: Driver
    let sceneSize: CGSize
    let staffReservedBandBottomY: CGFloat?
    let timingCalibrationFloorLayout: Bool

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
        scene.setTimingCalibrationFloorLayout(timingCalibrationFloorLayout)
        context.coordinator.attach(view: view, scene: scene, driver: driver)
        return view
    }

    func updateUIView(_ uiView: SKView, context: Context) {
        context.coordinator.update(
            sceneSize: normalizedSceneSize(sceneSize),
            staffReservedBandBottomY: staffReservedBandBottomY,
            timingCalibrationFloorLayout: timingCalibrationFloorLayout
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
        func update(
            sceneSize: CGSize,
            staffReservedBandBottomY: CGFloat?,
            timingCalibrationFloorLayout: Bool
        ) {
            view?.bounds = CGRect(origin: .zero, size: sceneSize)
            guard let scene else { return }
            if scene.size != sceneSize {
                scene.size = sceneSize
            }
            scene.setStaffReservedBandBottomY(staffReservedBandBottomY)
            scene.setTimingCalibrationFloorLayout(timingCalibrationFloorLayout)
        }

        func detach() {
            if let observer = activeObserver {
                NotificationCenter.default.removeObserver(observer)
            }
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
