import SpriteKit
import SwiftUI
import UIKit

struct DefenseGameView: View {
    @StateObject private var session: DefenseGameSession
    @State private var scene: DefenseScene
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()
    @State private var isSettingsOpen = false
    @State private var voicePreparing = false
    @State private var notationOctaveShift = NotationInstrumentPreferences.loadOctaveShift()
    let locale: AppLocale
    let onClose: () -> Void
    /// チュートリアル専用。nil のときは `session.restartInPlace` で再マウントなしに切り替える。
    let onApplyPracticeModeAndRestart: ((Bool) -> Void)?
    let playMapNodeId: UUID?
    let tutorialOptions: DefenseTutorialOptions?
    let tutorialStaffGroups: [DefenseTutorialStaffGroup]?
    let tutorialClefOverride: NotationInstrumentClef?
    let tutorialConcertPitchClasses: [Int]?
    let tutorialConcertMidis: [Int]?
    let suppressResultScreen: Bool
    let nextStepLabel: String?
    let onNextStep: (() -> Void)?
    let backButtonLabel: String?
    let onResultClose: (() -> Void)?
    let onRestart: (() -> Void)?
    let onPlayMapCleared: (() -> Void)?
    let onTutorialPhraseSucceeded: (() -> Void)?

    init(
        stage: DefenseStageDefinition,
        difficulty: DefenseDifficultyDefinition,
        practiceMode: Bool,
        lessonContext: DefenseLessonContext?,
        locale: AppLocale,
        playMapNodeId: UUID? = nil,
        tutorialOptions: DefenseTutorialOptions? = nil,
        tutorialInputMethod: NoteInputMethod? = nil,
        tutorialStaffGroups: [DefenseTutorialStaffGroup]? = nil,
        tutorialClefOverride: NotationInstrumentClef? = nil,
        tutorialConcertPitchClasses: [Int]? = nil,
        tutorialConcertMidis: [Int]? = nil,
        suppressResultScreen: Bool = false,
        nextStepLabel: String? = nil,
        onNextStep: (() -> Void)? = nil,
        backButtonLabel: String? = nil,
        onClose: @escaping () -> Void,
        onResultClose: (() -> Void)? = nil,
        onApplyPracticeModeAndRestart: ((Bool) -> Void)? = nil,
        onRestart: (() -> Void)? = nil,
        onPlayMapCleared: (() -> Void)? = nil,
        onTutorialPhraseSucceeded: (() -> Void)? = nil
    ) {
        _session = StateObject(wrappedValue: DefenseGameSession(
            stage: stage,
            difficulty: difficulty,
            practiceMode: practiceMode,
            lessonContext: lessonContext,
            playMapNodeId: playMapNodeId,
            tutorialOptions: tutorialOptions,
            tutorialConcertMidis: tutorialConcertMidis,
            locale: locale
        ))
        _scene = State(initialValue: DefenseScene(size: CGSize(width: 800, height: 600)))
        self.locale = locale
        self.playMapNodeId = playMapNodeId
        self.tutorialOptions = tutorialOptions
        self.tutorialStaffGroups = tutorialStaffGroups
        self.tutorialClefOverride = tutorialClefOverride
        self.tutorialConcertPitchClasses = tutorialConcertPitchClasses
        self.tutorialConcertMidis = tutorialConcertMidis
        self.suppressResultScreen = suppressResultScreen
        self.nextStepLabel = nextStepLabel
        self.onNextStep = onNextStep
        self.backButtonLabel = backButtonLabel
        self.onClose = onClose
        self.onResultClose = onResultClose
        self.onApplyPracticeModeAndRestart = onApplyPracticeModeAndRestart
        self.onRestart = onRestart
        self.onPlayMapCleared = onPlayMapCleared
        self.onTutorialPhraseSucceeded = onTutorialPhraseSucceeded
    }

    private var isTutorialSession: Bool { tutorialOptions != nil }

    private var isShowingFinishOverlay: Bool {
        !isTutorialSession
            && !suppressResultScreen
            && (session.finishSummary != nil || session.weakReviewCompleted)
    }

    var body: some View {
        Group {
            if Self.isPhone {
                GeometryReader { proxy in
                    let portraitSize = proxy.size
                    let landscapeSize = CGSize(
                        width: max(1, portraitSize.height),
                        height: max(1, portraitSize.width)
                    )

                    playfield(size: landscapeSize)
                        .frame(width: landscapeSize.width, height: landscapeSize.height)
                        .clipped()
                        .rotationEffect(.degrees(90))
                        .frame(width: portraitSize.width, height: portraitSize.height)
                        .position(x: portraitSize.width / 2, y: portraitSize.height / 2)
                }
            } else {
                GeometryReader { proxy in
                    playfield(size: proxy.size)
                }
            }
        }
        .background {
            if isShowingFinishOverlay {
                Color(hex: "09070f").ignoresSafeArea()
            }
        }
        .preferredColorScheme(.dark)
        .syncPianoKeyboardDisplayMode($keyboardDisplayMode)
        .onAppear {
            OrientationManager.shared.lockDefault()
            scene.session = session
            NoteInputManager.shared.setExpectedPitchCandidates(expectedPitchCandidates)
            #if DEBUG
            if QAHarness.isActive {
                QAHarness.shared.registerDefenseSession(session)
                QAHarness.shared.incrementViewAppearCount()
            }
            #endif
        }
        .task {
            #if DEBUG
            if QAHarness.isActive {
                await session.start()
                return
            }
            #endif
            if isTutorialSession {
                await session.start()
            }
        }
        .onDisappear {
            OrientationManager.shared.lockDefault()
            session.stop()
            NoteInputManager.shared.setExpectedPitchCandidates(.empty)
            #if DEBUG
            if QAHarness.isActive {
                QAHarness.shared.unregisterDefenseSession(session)
            }
            #endif
        }
        .onChange(of: expectedPitchCandidates) { candidates in
            NoteInputManager.shared.setExpectedPitchCandidates(candidates)
        }
        .onChange(of: session.hud.result) { result in
            if isTutorialSession || session.isWeakReview { return }
            if result == .clear,
               playMapNodeId != nil,
               !session.practiceMode,
               !session.usesCallResponseTierPath {
                onPlayMapCleared?()
            }
        }
        .onChange(of: session.performanceRecordId) { recordId in
            guard recordId != nil,
                  !session.isWeakReview,
                  session.usesCallResponseTierPath,
                  playMapNodeId != nil,
                  !session.practiceMode else { return }
            onPlayMapCleared?()
        }
        .onChange(of: session.judgeState.completionCount) { count in
            guard isTutorialSession, count > 0 else { return }
            onTutorialPhraseSucceeded?()
        }
        .sheet(isPresented: $isSettingsOpen, onDismiss: {
            if session.phase == .playing {
                session.setSharedProgressionPaused(false)
            }
            session.isPaused = false
        }) {
            EarTrainingSettingsSheet(
                isEnglishCopy: locale != .ja,
                stageRunMode: session.isWeakReview ? nil : EarTrainingStageRunModeConfig(
                    practiceMode: session.practiceMode,
                    onApplyPracticeModeAndRestart: { mode in
                        isSettingsOpen = false
                        if let onApplyPracticeModeAndRestart {
                            onApplyPracticeModeAndRestart(mode)
                        } else {
                            restartInPlace(practiceMode: mode)
                        }
                    }
                ),
                onDismiss: { isSettingsOpen = false },
                onExit: onClose
            )
        }
    }

    private func restartInPlace(practiceMode: Bool?) {
        scene.resetVisualState()
        session.restartInPlace(practiceMode: practiceMode)
        onRestart?()
    }

    private func startWeakReview(queue: DefenseWeakReviewQueue) {
        scene.resetVisualState()
        session.startWeakReview(queue: queue)
    }

    private var stageTitle: String {
        session.stage.localizedTitle(locale)
    }

    /// 横向き（playfield 内・ゲームと同じ向き）で表示する。ゲームビューとセッションは破棄しない。
    @ViewBuilder
    private var finishOverlay: some View {
        if !isTutorialSession, !suppressResultScreen {
            if session.weakReviewCompleted, let queue = session.activeWeakReviewQueue {
                WeakReviewCompleteOverlayView(
                    subtitle: stageTitle,
                    summaryText: session.stage.questionDrill != nil
                        ? (L10n.t("defense.reviewedQuestions", locale: locale, namespace: "game", params: ["count": String(queue.items.count)]))
                        : (L10n.t("defense.reviewedPhrases", locale: locale, namespace: "game", params: ["count": String(queue.items.count)])),
                    locale: locale,
                    backgroundColors: [Color(hex: "09070f"), Color(hex: "141028")],
                    onRetry: { startWeakReview(queue: queue) },
                    onFinish: onResultClose ?? onClose
                )
            } else if !session.isWeakReview, let summary = session.finishSummary {
                let weakPhrases = session.practiceMode ? [] : session.weakPhrases
                DefenseResultView(
                    stageTitle: stageTitle,
                    summary: summary,
                    locale: locale,
                    nextStepLabel: nextStepLabel,
                    onNextStep: onNextStep,
                    onRetry: { restartInPlace(practiceMode: nil) },
                    backButtonLabel: backButtonLabel,
                    onBackToMap: onResultClose ?? onClose,
                    weakPhrases: weakPhrases,
                    onStartWeakReview: DefenseWeakPhrases.buildReviewQueue(
                        stage: session.stage,
                        weakPhrases: weakPhrases
                    ).map { queue -> () -> Void in
                        { startWeakReview(queue: queue) }
                    }
                )
            }
        }
    }

    private var isBlockingPlayfieldOverlay: Bool {
        isShowingFinishOverlay || (session.hud.awaitingEndlessChoice && !session.practiceMode)
    }

    @ViewBuilder
    private func playfield(size: CGSize) -> some View {
        let blockBackgroundInput = isBlockingPlayfieldOverlay
        let cueBandHeight = session.showsCallResponseCue ? Self.callResponseCueBandHeight : 0
        let cue = blockBackgroundInput || session.phase != .playing ? nil : session.callResponsePresentation
        ZStack {
            Color(uiColor: EarTrainingBattleStageKit.jazzBackdropEdgeColor)
                .ignoresSafeArea()
            DefenseSceneContainer(scene: scene, sceneSize: size)
                .ignoresSafeArea()

            VStack(spacing: 0) {
                defenseHud
                Spacer(minLength: 0)
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
            .ignoresSafeArea(edges: .top)
            .allowsHitTesting(!blockBackgroundInput)
            .accessibilityHidden(isShowingFinishOverlay)

            if isTutorialSession,
               let tutorialStaffGroups,
               let concertPitchClasses = tutorialConcertPitchClasses {
                let staffDisplay = BuildDefenseTutorialStaffDisplay.build(
                    baseGroups: tutorialStaffGroups,
                    judge: session.judgeState,
                    concertPitchClasses: concertPitchClasses
                )
                let staffPlacement = EarTrainingBattleStaffBandLayout.staffOverlayPlacement(
                    sceneHeight: size.height,
                    hudHeight: EarTrainingBattleStaffBandLayout.compactBattleHudHeight
                        + EarTrainingBattleStaffBandLayout.currentBattleHudTopInset()
                        + cueBandHeight,
                    hasLabelBand: true,
                    keyboardHeight: Self.pianoHeight
                )
                DefenseTutorialStaffView(
                    staffDisplay: staffDisplay,
                    keyFifths: session.stage.keyFifths,
                    clefOverride: tutorialClefOverride
                )
                .padding(.horizontal, 12)
                .frame(
                    width: min(
                        size.width * EarTrainingBattleStaffBandLayout.defaultStaffWidthRatio,
                        EarTrainingBattleStaffBandLayout.defaultStaffMaxWidth
                    ),
                    height: staffPlacement.height
                )
                .position(x: size.width / 2, y: staffPlacement.centerY)
                .allowsHitTesting(false)
                if let cue {
                    callResponseCue(cue, above: staffPlacement, width: size.width)
                }
            } else if let phrase = session.activePhrases[safe: session.judgeState.phraseIndex] {
                let staffPlacement = Self.phraseStaffOverlayPlacement(
                    sceneHeight: size.height,
                    staffLayout: session.stage.staffLayout,
                    hasChords: !phrase.chords.isEmpty,
                    cueBandHeight: cueBandHeight,
                    hasHudChordChips: !defenseProgressionChips.isEmpty
                )
                Group {
                    if session.stage.questionDrill?.mode == .tension {
                        Text(phrase.title)
                            .font(.jazzifySystem(size: 34, weight: .bold))
                            .foregroundStyle(.white)
                            .accessibilityIdentifier("defenseTensionPrompt")
                    } else {
                        DefensePhraseStaffView(
                            phrase: phrase,
                            stageKeyFifths: session.stage.keyFifths,
                            chordIndex: session.judgeState.chordIndex,
                            judgeState: session.judgeState,
                            staffLayout: session.stage.staffLayout,
                            showTargetHints: session.practiceMode || staffOpacity > 0,
                            unpressedNoteOpacity: session.practiceMode ? 1 : staffOpacity,
                            answerLayout: session.stage.answerLayout,
                            listeningMeasure: cue?.listeningMeasure
                        )
                    }
                }
                .padding(.horizontal, 12)
                .frame(
                    width: min(
                        size.width * EarTrainingBattleStaffBandLayout.defaultStaffWidthRatio,
                        EarTrainingBattleStaffBandLayout.defaultStaffMaxWidth
                    ),
                    height: staffPlacement.height
                )
                .position(x: size.width / 2, y: staffPlacement.centerY)
                .allowsHitTesting(false)
                if let cue {
                    callResponseCue(cue, above: staffPlacement, width: size.width)
                }
            }

            if session.practiceMode {
                VStack(spacing: 0) {
                    Spacer(minLength: 0)
                    defensePracticeHud
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.leading, size.width * DefenseSceneLayout.playerXRatio
                            + EarTrainingBattleStageKit.characterDisplaySize / 2 + 12)
                        .padding(.bottom, Self.pianoHeight + 8)
                }
                .allowsHitTesting(!blockBackgroundInput)
            }

            VStack(spacing: 0) {
                Spacer(minLength: 0)
                SurvivalChordPadView(
                    snapshot: chordPadSnapshot,
                    displayRange: chordPadRange,
                    onPress: { midi in
                        session.handleNoteOn(pitchClass: ((midi % 12) + 12) % 12, sequential: false)
                        SurvivalGameAudio.shared.pianoNoteOnRealtime(midi: midi, velocity: 100)
                    },
                    onRelease: { midi in
                        SurvivalGameAudio.shared.pianoNoteOff(midi: midi)
                    },
                    keyboardHeight: Self.pianoHeight
                )
                .equatable()
                .frame(height: Self.pianoHeight)
            }
            .allowsHitTesting(!blockBackgroundInput)
            .accessibilityHidden(isShowingFinishOverlay)

            if session.phase == .ready {
                defenseReadyOverlay
            }

            if session.phase == .loading {
                GameLaunchLoadingOverlay(
                    locale: locale,
                    tint: .green,
                    message: L10n.t("defense.preparingStage", locale: locale, namespace: "game")
                )
            }

            if session.phase == .loadError {
                ZStack {
                    Color.black.opacity(0.6).ignoresSafeArea()
                    VStack(spacing: 16) {
                        Text(L10n.t("defense.backingLoadFailed", locale: locale, namespace: "game"))
                            .font(.subheadline)
                            .foregroundStyle(.white)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 24)
                        Button(L10n.t("survival.retrySimple", locale: locale, namespace: "game")) {
                            Task { await session.start() }
                        }
                        .buttonStyle(.borderedProminent)
                    }
                }
            }

            if session.phase == .countdown {
                Color.black.opacity(0.35).ignoresSafeArea()
                Text("\(session.countdownSec)")
                    .font(.jazzifySystem(size: 72, weight: .bold, design: .rounded))
            }

            if session.hud.awaitingEndlessChoice, !session.practiceMode {
                defenseEndlessContinueOverlay
            }

            finishOverlay
                .zIndex(50)
        }
    }

    private var defenseReadyOverlay: some View {
        ZStack {
            Color.black.opacity(0.72).ignoresSafeArea()
            ScrollView {
                VStack(alignment: .leading, spacing: 14) {
                    Text(stageTitle)
                        .font(.headline)
                        .foregroundStyle(.white)
                        .frame(maxWidth: .infinity)
                    Picker(L10n.t("earTraining.modeWord", locale: locale, namespace: "game"), selection: readyPracticeBinding) {
                        Text(L10n.t("controls.performance", locale: locale, namespace: "game")).tag(false)
                        Text(L10n.t("controls.practice", locale: locale, namespace: "game")).tag(true)
                    }
                    .pickerStyle(.segmented)
                    GameStartInputSection(
                        isEnglishCopy: locale != .ja,
                        onVoicePreparingChange: { voicePreparing = $0 }
                    )
                    Button("START") {
                        Task { await session.start() }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                    .disabled(voicePreparing)
                    .frame(maxWidth: .infinity)
                    Button(backButtonLabel ?? L10n.t("controls.back", locale: locale, namespace: "game")) {
                        onClose()
                    }
                    .foregroundStyle(.white.opacity(0.85))
                    .frame(maxWidth: .infinity)
                }
                .padding(20)
            }
            .frame(maxWidth: 420)
        }
    }

    private var readyPracticeBinding: Binding<Bool> {
        Binding(
            get: { session.practiceMode },
            set: { session.updateReadyPracticeMode($0) }
        )
    }

    private var defenseEndlessContinueOverlay: some View {
        ZStack {
            Color.black.opacity(0.7).ignoresSafeArea()
            VStack(spacing: 16) {
                Text(L10n.t("defense.stageClearTitle", locale: locale, namespace: "game"))
                    .font(.title2.bold())
                    .foregroundStyle(Color.yellow.opacity(0.9))
                Text(DefenseCallResponseTier.formatStarRank(session.stageClearStarRank))
                    .font(.title)
                    .tracking(4)
                Text(L10n.t("defense.continueEndlessPrompt", locale: locale, namespace: "game"))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                HStack(spacing: 12) {
                    Button(L10n.t("controls.yes", locale: locale, namespace: "game")) {
                        session.respondToEndlessChoice(continueEndless: true)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.yellow)
                    Button(L10n.t("controls.no", locale: locale, namespace: "game")) {
                        session.respondToEndlessChoice(continueEndless: false)
                    }
                    .buttonStyle(.bordered)
                }
            }
            .padding(24)
            .background(Color(hex: "12101c"))
            .clipShape(RoundedRectangle(cornerRadius: 16))
            .padding(.horizontal, 24)
        }
    }

    private static let pianoHeight: CGFloat = EarTrainingBattleStageKit.chordPadKeyboardHeight
    private static let phoneGrandStaffHeightRatio: CGFloat = 0.52
    private static let callResponseCueBandHeight: CGFloat = 46

    private func callResponseCue(
        _ cue: DefenseCallResponsePresentation,
        above staffPlacement: EarTrainingBattleStaffBandLayout.StaffOverlayPlacement,
        width: CGFloat
    ) -> some View {
        let isListen = cue.cue == .listen
        let staffTop = staffPlacement.centerY - staffPlacement.height / 2
        let isCompact = Self.isPhone
        let badgeSize: CGFloat = isCompact ? 38 : 42
        let pillHeight: CGFloat = isCompact ? 36 : 40
        let pillFill = isListen
            ? Color(red: 0.04, green: 0.24, blue: 0.34).opacity(0.96)
            : Color(red: 0.05, green: 0.62, blue: 0.38).opacity(0.97)
        let pillStroke = isListen
            ? Color(red: 0.40, green: 0.92, blue: 1.0)
            : Color(red: 0.62, green: 0.99, blue: 0.80)
        let pillTextColor = isListen
            ? Color(red: 0.85, green: 0.99, blue: 1.0)
            : Color.white
        let pillShadow = isListen
            ? Color.cyan.opacity(0.45)
            : Color.green.opacity(0.55)
        let countStroke = Color(red: 1.0, green: 0.84, blue: 0.35)
        let countText = Color(red: 1.0, green: 0.92, blue: 0.62)

        return HStack(spacing: 10) {
            Color.clear
                .frame(width: badgeSize, height: badgeSize)
                .accessibilityHidden(true)

            HStack(spacing: 6) {
                Image(systemName: isListen ? "headphones" : "play.fill")
                    .font(.jazzifySystem(size: isCompact ? 15 : 17, weight: .black))
                Text(isListen ? "Listen!" : "Play!")
                    .font(.jazzifySystem(size: isCompact ? 18 : 20, weight: .black, design: .rounded))
                    .tracking(0.4)
            }
            .foregroundStyle(pillTextColor)
            .padding(.horizontal, isCompact ? 16 : 20)
            .frame(height: pillHeight)
            .background(pillFill, in: Capsule())
            .overlay(Capsule().stroke(pillStroke, lineWidth: 2))
            .shadow(color: pillShadow, radius: 9, x: 0, y: 0)

            ZStack {
                if let beat = cue.listenBeat {
                    Text(String(beat))
                        .font(.jazzifySystem(size: isCompact ? 24 : 27, weight: .black, design: .monospaced))
                        .monospacedDigit()
                        .foregroundStyle(countText)
                        .frame(width: badgeSize, height: badgeSize)
                        .background(Color.black.opacity(0.92), in: Circle())
                        .overlay(Circle().stroke(countStroke, lineWidth: 2))
                        .shadow(color: Color.yellow.opacity(0.5), radius: 7, x: 0, y: 0)
                }
            }
            .frame(width: badgeSize, height: badgeSize)
            .accessibilityHidden(true)
        }
        .frame(height: Self.callResponseCueBandHeight)
        .position(x: width / 2, y: staffTop - Self.callResponseCueBandHeight / 2)
        .allowsHitTesting(false)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(Text(isListen ? "Listen!" : "Play!"))
        .accessibilityValue(Text(cue.listenBeat.map { String($0) } ?? ""))
        .accessibilityIdentifier("defenseCallResponseCue")
    }

    private static func phraseStaffOverlayPlacement(
        sceneHeight: CGFloat,
        staffLayout: DefenseStaffLayout,
        hasChords: Bool,
        cueBandHeight: CGFloat,
        hasHudChordChips: Bool
    ) -> EarTrainingBattleStaffBandLayout.StaffOverlayPlacement {
        let isPhoneGrand = isPhone && staffLayout == .grand
        // Grand staff on phones normally omits the chord-label gap. Leave room
        // for real HUD chord chips before reserving a separate cue band.
        let chordChipReserve: CGFloat = isPhoneGrand && cueBandHeight > 0 && hasHudChordChips ? 27 : 0
        return EarTrainingBattleStaffBandLayout.staffOverlayPlacement(
            sceneHeight: sceneHeight,
            hudHeight: EarTrainingBattleStaffBandLayout.compactBattleHudHeight
                + EarTrainingBattleStaffBandLayout.currentBattleHudTopInset()
                + chordChipReserve
                + cueBandHeight,
            hasLabelBand: isPhoneGrand ? false : hasChords,
            keyboardHeight: pianoHeight,
            heightRatio: isPhoneGrand ? phoneGrandStaffHeightRatio : EarTrainingBattleStaffBandLayout.defaultStaffHeightRatio
        )
    }

    private static var isPhone: Bool {
        UIDevice.current.userInterfaceIdiom == .phone
    }

    private var defensePracticeHud: some View {
        let stepLabel: String
        if session.stage.voicingDrill?.mode == .chords || session.stage.questionDrill != nil,
           let chord = session.activePhrases.first?.chords.first {
            stepLabel = chord.chordName
        } else if DefenseVoicingKeys.isChordVoicingStage(session.stage),
           let keyState = session.voicingKeyState {
            stepLabel = keyState.currentKey
        } else {
            stepLabel = L10n.t("defense.phraseNum", locale: locale, namespace: "game", params: ["num": String(session.judgeState.phraseIndex + 1)])
        }
        let canStepPhrase = session.phase == .playing && (
            session.questionSampleCount.map { $0 > 1 }
                ?? session.voicingDrillState.map { $0.bag.count > 1 }
                ?? (DefenseVoicingKeys.isChordVoicingStage(session.stage) || session.stage.phrases.count > 1)
        )

        return defensePracticeStepperRow(
            label: stepLabel,
            canDecrease: canStepPhrase,
            canIncrease: canStepPhrase,
            onDecrease: { session.stepPhrase(-1) },
            onIncrease: { session.stepPhrase(1) }
        )
        .padding(.horizontal, 8)
        .padding(.vertical, 8)
        .background(Color.black.opacity(0.55))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private var defenseProgressionChips: [EarTrainingChordChip] {
        guard session.stage.questionDrill?.mode != .tension else { return [] }
        let writtenOffset = NotationInstrumentPreferences.loadWrittenOffset()
        return session.effectiveProgressionChords.enumerated().map { index, chord in
            let name = EarTrainingMusicXmlTransposer.transposeChordLabelPitchClass(
                chord.chordName,
                semitones: writtenOffset
            )
            return EarTrainingChordChip(
                id: UUID(uuidString: String(format: "D0000000-0000-4000-8000-%012X", chord.orderIndex)) ?? UUID(),
                name: name,
                active: session.phase == .playing && index == session.progressionActiveIndex
            )
        }
    }

    private var defenseOctaveStepper: some View {
        let controlsEnabled = session.phase == .playing
        let canDecrease = controlsEnabled && notationOctaveShift > NotationInstrumentCatalog.octaveShiftMin
        let canIncrease = controlsEnabled && notationOctaveShift < NotationInstrumentCatalog.octaveShiftMax
        let label = L10n.t("defense.octaveLabel", locale: locale, namespace: "game", params: ["shift": "\(notationOctaveShift > 0 ? "+" : "")\(notationOctaveShift)"])

        return HStack(spacing: 4) {
            Button {
                let next = NotationInstrumentCatalog.clampOctaveShift(notationOctaveShift - 1)
                guard next != notationOctaveShift else { return }
                notationOctaveShift = next
                NotationInstrumentPreferences.saveOctaveShift(next)
            } label: {
                Image(systemName: "chevron.left")
                    .font(.jazzifySystem(size: 11, weight: .bold))
                    .frame(width: 26, height: 26)
            }
            .disabled(!canDecrease)
            .opacity(canDecrease ? 1 : 0.35)

            Text(label)
                .font(.jazzifySystem(size: 11, weight: .heavy, design: .rounded))
                .frame(minWidth: 72)
                .multilineTextAlignment(.center)

            Button {
                let next = NotationInstrumentCatalog.clampOctaveShift(notationOctaveShift + 1)
                guard next != notationOctaveShift else { return }
                notationOctaveShift = next
                NotationInstrumentPreferences.saveOctaveShift(next)
            } label: {
                Image(systemName: "chevron.right")
                    .font(.jazzifySystem(size: 11, weight: .bold))
                    .frame(width: 26, height: 26)
            }
            .disabled(!canIncrease)
            .opacity(canIncrease ? 1 : 0.35)
        }
        .foregroundColor(.white)
        .padding(.horizontal, 6)
        .padding(.vertical, 4)
        .background(Color.black.opacity(0.55))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private var defenseSpeedStepper: some View {
        let controlsEnabled = session.phase == .playing
        let canDecrease = controlsEnabled && session.practiceSpeedPercent > DefensePracticeSpeed.minPercent
        let canIncrease = controlsEnabled && session.practiceSpeedPercent < DefensePracticeSpeed.maxPercent
        return HStack(spacing: 4) {
            Button {
                session.stepSpeed(-1)
            } label: {
                Image(systemName: "chevron.left")
                    .font(.jazzifySystem(size: 11, weight: .bold))
                    .frame(width: 26, height: 26)
            }
            .disabled(!canDecrease)
            .opacity(canDecrease ? 1 : 0.35)
            .accessibilityLabel(Text(L10n.t("defense.decreaseSpeedAria", locale: locale, namespace: "game")))

            Text("\(session.practiceSpeedPercent)%")
                .font(.jazzifySystem(size: 12, weight: .heavy, design: .rounded))
                .frame(minWidth: 40)
                .multilineTextAlignment(.center)

            Button {
                session.stepSpeed(1)
            } label: {
                Image(systemName: "chevron.right")
                    .font(.jazzifySystem(size: 11, weight: .bold))
                    .frame(width: 26, height: 26)
            }
            .disabled(!canIncrease)
            .opacity(canIncrease ? 1 : 0.35)
            .accessibilityLabel(Text(L10n.t("defense.increaseSpeedAria", locale: locale, namespace: "game")))
        }
        .foregroundColor(.white)
        .padding(.horizontal, 6)
        .padding(.vertical, 4)
        .background(Color.black.opacity(0.55))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private func defensePracticeStepperRow(
        label: String,
        canDecrease: Bool,
        canIncrease: Bool,
        onDecrease: @escaping () -> Void,
        onIncrease: @escaping () -> Void
    ) -> some View {
        HStack(spacing: 6) {
            Button(action: onDecrease) {
                Image(systemName: "chevron.left")
                    .font(.jazzifySystem(size: 12, weight: .bold))
                    .frame(width: 28, height: 28)
            }
            .disabled(!canDecrease)
            .opacity(canDecrease ? 1 : 0.35)

            Text(label)
                .font(.jazzifySystem(size: 13, weight: .heavy, design: .rounded))
                .frame(minWidth: 88)
                .multilineTextAlignment(.center)

            Button(action: onIncrease) {
                Image(systemName: "chevron.right")
                    .font(.jazzifySystem(size: 12, weight: .bold))
                    .frame(width: 28, height: 28)
            }
            .disabled(!canIncrease)
            .opacity(canIncrease ? 1 : 0.35)
        }
        .foregroundColor(.white)
    }

    private var defenseHud: some View {
        let labels = EarTrainingBattleHudLabels.make(isEnglish: locale != .ja)
        let timeLabel: String
        if session.isWeakReview,
           let remaining = session.hud.weakReviewRemaining,
           let total = session.hud.weakReviewTotal {
            timeLabel = L10n.t("defense.weakReviewRemaining", locale: locale, namespace: "game", params: ["remaining": String(remaining), "total": String(total)])
        } else if session.practiceMode {
            timeLabel = "∞  ·  KO \(session.hud.enemiesDefeated)"
        } else if session.hud.endlessMode {
            timeLabel = "ENDLESS · KO \(session.hud.enemiesDefeated)"
        } else if let drill = session.voicingDrillState {
            let label = L10n.t("defense.doneShort", locale: locale, namespace: "game")
            timeLabel = "\(label) \(drill.completedItems)/\(drill.totalItems)  ·  KO \(session.hud.enemiesDefeated)"
        } else if session.hud.targetEnemiesDefeated > 0 {
            let koProgress = "KO \(session.hud.enemiesDefeated)/\(session.hud.targetEnemiesDefeated)"
            if session.hud.wave > 0 {
                timeLabel = "\(koProgress)  ·  WAVE \(session.hud.wave)/\(DefenseEnemyConfig.waveCount)"
            } else {
                timeLabel = koProgress
            }
        } else if session.hud.wave > 0 {
            timeLabel = "\(session.hud.remainSec)s  ·  KO \(session.hud.enemiesDefeated)  ·  WAVE \(session.hud.wave)/\(DefenseEnemyConfig.waveCount)"
        } else {
            timeLabel = "\(session.hud.remainSec)s  ·  KO \(session.hud.enemiesDefeated)"
        }

        return EarTrainingHUDView(
            hud: EarTrainingHudModel(
                playerHp: session.hud.playerHp,
                playerMaxHp: session.hud.playerMaxHp,
                enemyHp: 0,
                enemyMaxHp: 1,
                practiceMode: session.practiceMode,
                timeRemaining: session.voicingDrillState == nil ? session.hud.remainSec : .max,
                timeLabel: timeLabel,
                hideTimeLabel: false,
                hidePlayerHpBar: false,
                hideEnemyHpBar: true,
                hideSettingsButton: false,
                hideBackButton: false,
                enemyAttackGaugePercent: 0,
                hideEnemyAttackGauge: true,
                hideChordChips: defenseProgressionChips.isEmpty,
                hideSlotsRow: true,
                hudLabels: labels,
                gameState: .playingPhrase,
                phraseRunId: 0,
                chordChips: defenseProgressionChips,
                slotRow: .melody(slots: [], revealed: [], currentIndex: 0)
            ),
            showsSlotsRow: false,
            onSettings: {
                session.isPaused = true
                session.setSharedProgressionPaused(true)
                isSettingsOpen = true
            },
            onBack: onClose,
            rightControlsLeading: isTutorialSession ? nil : AnyView(
                HStack(spacing: 6) {
                    if !DefenseVoicingKeys.isChordVoicingStage(session.stage) {
                        defenseSpeedStepper
                    }
                    defenseOctaveStepper
                }
            ),
            chordChipVisibleCount: DefenseProgressionTimeline.hudSlotCount,
            timeBadgeSymbol: session.voicingDrillState == nil || session.practiceMode || session.hud.endlessMode
                ? "clock.fill"
                : "checkmark.circle.fill"
        )
    }

    private var staffOpacity: Double {
        hintOpacity(mode: session.stage.productionStaffHintMode)
    }

    private var keyboardHintOpacity: CGFloat {
        CGFloat(hintOpacity(mode: session.stage.productionKeyboardHintMode))
    }

    private func hintOpacity(mode: String) -> Double {
        if session.practiceMode { return 1 }
        switch mode {
        case "always": return 1
        case "hidden_until_pressed": return 0
        default:
            let t = session.hud.elapsedInt
            if t < 11 { return 1 }
            if t >= 15 { return 0 }
            return 1 - Double(t - 10) * 0.2
        }
    }

    private var expectedPitchCandidates: ExpectedPitchCandidates {
        guard session.phase == .playing, effectiveSequentialInput else { return .empty }
        return DefensePhraseJudge.expectedPitchCandidates(
            state: session.judgeState,
            sequential: true
        )
    }

    private var keyboardHints: DefensePhraseJudge.KeyboardHints {
        if session.stage.questionDrill?.mode == .tension {
            return DefensePhraseJudge.KeyboardHints(nextMidis: [], pendingMidis: [], completedMidis: [])
        }
        return DefensePhraseJudge.keyboardHints(
            state: session.judgeState,
            sequential: effectiveSequentialInput
        )
    }

    private var effectiveSequentialInput: Bool {
        session.stage.answerLayout == .horizontalOrdered
    }

    private var chordPadSnapshot: SurvivalChordPadSnapshot {
        SurvivalChordPadSnapshot(
            hintMidis: keyboardHints.pendingMidis.union(keyboardHints.nextMidis),
            nextHintMidis: keyboardHints.nextMidis,
            completedHintMidis: keyboardHints.completedMidis,
            hintPendingOpacity: keyboardHintOpacity,
            midiHeldKeys: session.midiHeldKeys,
            isEnabled: session.phase == .playing
                && session.hud.result == .playing
                && !session.hud.awaitingEndlessChoice
                && !isShowingFinishOverlay
                && !isSettingsOpen,
            scrollAnchorMidi: nil
        )
    }

    private var chordPadRange: PianoStagePitchRange {
        DefenseKeyboardRange.resolvedDisplayRange(
            for: session.stage,
            phrases: session.activePhrases,
            displayMode: keyboardDisplayMode
        )
    }
}

private struct DefenseSceneContainer: UIViewRepresentable {
    let scene: DefenseScene
    let sceneSize: CGSize

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> SKView {
        let initialSize = normalizedSceneSize(sceneSize)
        let initialFrame = CGRect(origin: .zero, size: initialSize)
        let view = SKView(frame: initialFrame)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.ignoresSiblingOrder = true
        view.preferredFramesPerSecond = 60
        view.isAsynchronous = false
        view.isPaused = false
        view.allowsTransparency = true

        scene.scaleMode = .resizeFill
        if initialSize.width > 1, initialSize.height > 1, scene.size != initialSize {
            scene.size = initialSize
        }
        scene.isPaused = false
        if view.scene !== scene {
            view.presentScene(scene)
        }
        context.coordinator.attach(view: view, scene: scene)
        return view
    }

    func updateUIView(_ uiView: SKView, context: Context) {
        context.coordinator.update(sceneSize: normalizedSceneSize(sceneSize))
    }

    private func normalizedSceneSize(_ size: CGSize) -> CGSize {
        CGSize(width: max(1, size.width), height: max(1, size.height))
    }

    static func dismantleUIView(_ uiView: SKView, coordinator: Coordinator) {
        coordinator.detach()
    }

    final class Coordinator {
        private weak var view: SKView?
        private weak var scene: DefenseScene?
        private var activeObserver: NSObjectProtocol?

        func attach(view: SKView, scene: DefenseScene) {
            self.view = view
            self.scene = scene
            activeObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                if let view = self?.view, view.isPaused { view.isPaused = false }
                if let scene = self?.scene, scene.isPaused { scene.isPaused = false }
            }
        }

        @MainActor
        func update(sceneSize: CGSize) {
            view?.bounds = CGRect(origin: .zero, size: sceneSize)
            guard let scene else { return }
            if scene.size != sceneSize {
                scene.size = sceneSize
            }
        }

        func detach() {
            if let observer = activeObserver {
                NotificationCenter.default.removeObserver(observer)
            }
            activeObserver = nil
            view?.isPaused = true
            view?.presentScene(nil)
            view = nil
            scene = nil
        }
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        guard indices.contains(index) else { return nil }
        return self[index]
    }
}
