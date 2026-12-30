#if DEBUG
import Combine
import SwiftUI

struct QAHarnessRootView: View {
    private struct QATrainingPlaySession: Identifiable {
        let id = UUID()
        let training: TrainingRow
        let practiceMode: Bool
    }

    @EnvironmentObject var appState: AppState
    let mode: QAHarnessMode

    @State private var isDefenseActive = true
    @State private var isEarTrainingActive = true
    @State private var isCodeRunActive = true
    @State private var defenseStage: DefenseStageDefinition
    @State private var defenseDifficulty: DefenseDifficultyDefinition
    @State private var trainingPlaySession: QATrainingPlaySession?
    @State private var didInitialLaunch = false
    @State private var screenName = "game"

    init(mode: QAHarnessMode) {
        self.mode = mode
        let shared = mode == .defenseSharedProgression
        _defenseStage = State(initialValue: QAHarness.shared.makeDefenseStage(
            sharedProgression: shared,
            phraseCount: mode == .defenseWeak ? 4 : 1
        ))
        _defenseDifficulty = State(initialValue: QAHarness.shared.makeDefenseDifficulty())
    }

    private var isTrainingMode: Bool {
        mode == .training || mode == .coachingTraining || mode == .trainingProgression
    }

    private func makeTrainingRowForMode() -> TrainingRow {
        mode == .trainingProgression
            ? QAHarness.shared.makeTrainingProgressionRow()
            : QAHarness.shared.makeTrainingRow()
    }

    var body: some View {
        ZStack {
            switch mode {
            case .training, .coachingTraining, .trainingProgression:
                harnessHomeView
            case .earTraining:
                if isEarTrainingActive {
                    EarTrainingChordQuizGameView(
                        source: .embedded(QAHarness.shared.makeEarTrainingStageDetail()),
                        lessonContext: nil,
                        locale: .ja,
                        onClose: {
                            QAHarness.shared.setCurrentScreen("home")
                            screenName = "home"
                            isEarTrainingActive = false
                        }
                    )
                } else {
                    harnessHomeView
                }
            case .codeRun:
                if isCodeRunActive {
                    SurvivalGameView(
                        stage: QAHarness.shared.makeCodeRunStage(),
                        hintMode: false,
                        autoRun: false,
                        characterId: "fai",
                        locale: .ja,
                        onClose: {
                            QAHarness.shared.setCurrentScreen("home")
                            screenName = "home"
                            isCodeRunActive = false
                        }
                    )
                } else {
                    harnessHomeView
                }
            case .coachingDefense:
                if isDefenseActive {
                    DefenseGameView(
                        stage: defenseStage,
                        difficulty: defenseDifficulty,
                        practiceMode: false,
                        lessonContext: QAHarness.shared.makeCoachingDefenseLessonContext(),
                        locale: .ja,
                        backButtonLabel: QAHarness.shared.backButtonLabelOverride ?? "コーチングに戻る",
                        onClose: {
                            QAHarness.shared.setCurrentScreen("home")
                            screenName = "home"
                            isDefenseActive = false
                        }
                    )
                } else {
                    harnessHomeView
                }
            case .defense, .defenseSharedProgression, .defenseWeak:
                if isDefenseActive {
                    DefenseGameView(
                        stage: defenseStage,
                        difficulty: defenseDifficulty,
                        practiceMode: false,
                        lessonContext: nil,
                        locale: .ja,
                        playMapNodeId: QAHarness.dummyPlayMapNodeId,
                        nextStepLabel: QAHarness.shared.defenseNextStep ? "次のステージ" : nil,
                        onNextStep: QAHarness.shared.defenseNextStep ? {
                            QAHarness.shared.record("onNextStep")
                            QAHarness.shared.setCurrentScreen("nextStep")
                            screenName = "nextStep"
                            isDefenseActive = false
                        } : nil,
                        backButtonLabel: QAHarness.shared.backButtonLabelOverride,
                        onClose: {
                            QAHarness.shared.setCurrentScreen("home")
                            screenName = "home"
                            isDefenseActive = false
                        },
                        onResultClose: {
                            QAHarness.shared.setCurrentScreen("home")
                            screenName = "home"
                            isDefenseActive = false
                        },
                        onPlayMapCleared: {
                            QAHarness.shared.record("onPlayMapCleared")
                        }
                    )
                } else {
                    harnessHomeView
                }
            }
        }
        .overlay(alignment: .topLeading) {
            if !isTrainingMode || trainingPlaySession == nil {
                QADebugStrip(mode: mode)
            }
        }
        .fullScreenCover(item: $trainingPlaySession) { play in
            let isCoachingTraining = mode == .coachingTraining
            let lessonCtx = isCoachingTraining ? QAHarness.shared.makeCoachingTrainingLessonContext() : nil
            TrainingGameView(
                training: play.training,
                practiceMode: play.practiceMode,
                lessonContext: lessonCtx,
                locale: .ja,
                onClose: {
                    QAHarness.shared.setCurrentScreen("home")
                    screenName = "home"
                    trainingPlaySession = nil
                }
            ) { score, practice, weakItems, answerLogsPayload, onRetry, onStartWeakReview in
                TrainingResultView(
                    training: play.training,
                    score: score,
                    practiceMode: practice,
                    lessonContext: lessonCtx,
                    coachingGoalLessonSongId: nil,
                    weakItems: weakItems,
                    answerLogsPayload: answerLogsPayload,
                    locale: .ja,
                    onRetry: onRetry,
                    onStartWeakReview: onStartWeakReview,
                    onRanking: {
                        QAHarness.shared.setCurrentScreen("ranking")
                        screenName = "ranking"
                        trainingPlaySession = nil
                    },
                    onExit: {
                        QAHarness.shared.setCurrentScreen("home")
                        screenName = "home"
                        trainingPlaySession = nil
                    }
                )
                .environmentObject(appState)
            }
            .id(play.id)
            .overlay(alignment: .topLeading) {
                QADebugStrip(mode: mode)
            }
        }
        .onAppear {
            appState.locale = .ja
            if isTrainingMode, !didInitialLaunch {
                didInitialLaunch = true
                QAHarness.shared.setCurrentScreen("game")
                screenName = "game"
                trainingPlaySession = QATrainingPlaySession(
                    training: makeTrainingRowForMode(),
                    practiceMode: false
                )
            }
        }
    }

    private var harnessHomeView: some View {
        VStack(spacing: 16) {
            Text("qa.harnessHome screen=\(screenName)")
                .font(.headline)
                .foregroundStyle(.white)
                .accessibilityIdentifier("qa.harnessHome")

            switch mode {
            case .training, .coachingTraining, .trainingProgression:
                Button("トレーニング開始") {
                    QAHarness.shared.setCurrentScreen("game")
                    screenName = "game"
                    trainingPlaySession = QATrainingPlaySession(
                        training: makeTrainingRowForMode(),
                        practiceMode: false
                    )
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("qa.relaunchTraining")
            case .earTraining:
                Button("耳コピ開始") {
                    QAHarness.shared.setCurrentScreen("game")
                    screenName = "game"
                    isEarTrainingActive = true
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("qa.relaunchEarTraining")
            case .codeRun:
                Button("コードラン開始") {
                    QAHarness.shared.setCurrentScreen("game")
                    screenName = "game"
                    isCodeRunActive = true
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("qa.relaunchCodeRun")
            case .defense, .defenseSharedProgression, .defenseWeak, .coachingDefense:
                Button("ディフェンス開始") {
                    QAHarness.shared.setCurrentScreen("game")
                    screenName = "game"
                    isDefenseActive = true
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("qa.relaunchDefense")
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color.black.ignoresSafeArea())
    }
}

private struct QADebugStrip: View {
    let mode: QAHarnessMode
    @State private var stateText = QAHarness.shared.stateString()
    @State private var isShowingResult = QAHarness.shared.isShowingResultOverlay
    private let ticker = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()
    private var hideDebugStrip: Bool { QAHarness.shared.hideDebugStrip }

    var body: some View {
        Group {
            if isShowingResult {
                stealthStateLabel
                    .ignoresSafeArea()
            } else if hideDebugStrip {
                HStack(spacing: 2) {
                    stealthActionButtons
                    stealthStateLabel
                }
                .padding(.leading, 8)
            } else {
                VStack(alignment: .leading, spacing: 3) {
                    standardActionButtons
                    Text(stateText)
                        .font(.jazzifySystem(size: 9, weight: .medium, design: .monospaced))
                        .foregroundStyle(.white)
                        .lineLimit(2)
                        .accessibilityIdentifier("qa.state")
                        .accessibilityLabel(stateText)
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.black.opacity(0.75))
            }
        }
        .zIndex(9999)
        .onAppear { refreshState() }
        .onReceive(ticker) { _ in refreshState() }
    }

    private var standardActionButtons: some View {
        HStack(spacing: 6) {
            Button("Clear") { triggerForceClear() }
                .accessibilityIdentifier("qa.forceClear")

            if supportsGameOver {
                Button("Over") { triggerForceGameOver() }
                    .accessibilityIdentifier("qa.forceGameOver")
            }

            if supportsEndlessPrompt {
                Button("Endless") { triggerForceEndless() }
                    .accessibilityIdentifier("qa.forceEndlessPrompt")
            }

            if supportsTrainingQaActions {
                Button("Answer") { triggerAnswerCurrent() }
                    .accessibilityIdentifier("qa.answerCurrent")
                Button("CompleteReview") { triggerCompleteWeakReview() }
                    .accessibilityIdentifier("qa.completeWeakReview")
            }

            if supportsDefenseWeakActions {
                Button("Phrase") { triggerCompletePhrase() }
                    .accessibilityIdentifier("qa.completePhrase")
                Button("CompleteReview") { triggerCompleteDefenseWeakReview() }
                    .accessibilityIdentifier("qa.completeWeakReview")
                Button("Hit") { triggerSimulateEnemyHit() }
                    .accessibilityIdentifier("qa.simulateEnemyHit")
            }
        }
        .buttonStyle(.borderedProminent)
        .controlSize(.mini)
        .font(.caption2.bold())
    }

    private var stealthActionButtons: some View {
        HStack(spacing: 2) {
            stealthButton(identifier: "qa.forceClear") { triggerForceClear() }
            if supportsGameOver {
                stealthButton(identifier: "qa.forceGameOver") { triggerForceGameOver() }
            }
            if supportsEndlessPrompt {
                stealthButton(identifier: "qa.forceEndlessPrompt") { triggerForceEndless() }
            }
            if supportsTrainingQaActions {
                stealthButton(identifier: "qa.answerCurrent") { triggerAnswerCurrent() }
                stealthButton(identifier: "qa.completeWeakReview") { triggerCompleteWeakReview() }
            }
            if supportsDefenseWeakActions {
                stealthButton(identifier: "qa.completePhrase") { triggerCompletePhrase() }
                stealthButton(identifier: "qa.completeWeakReview") { triggerCompleteDefenseWeakReview() }
                stealthButton(identifier: "qa.simulateEnemyHit") { triggerSimulateEnemyHit() }
            }
        }
    }

    private func stealthButton(identifier: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Color.white.opacity(0.015)
                .frame(width: 24, height: 14)
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(identifier)
    }

    private var stealthStateLabel: some View {
        Text(stateText)
            .font(.jazzifySystem(size: 1))
            .foregroundStyle(Color.white.opacity(0.015))
            .frame(width: 2, height: 2)
            .allowsHitTesting(false)
            .accessibilityIdentifier("qa.state")
            .accessibilityLabel(stateText)
    }

    private var supportsGameOver: Bool {
        mode != .training && mode != .trainingProgression
    }

    private var supportsEndlessPrompt: Bool {
        mode == .defense || mode == .defenseSharedProgression || mode == .coachingDefense
    }

    private var supportsDefenseWeakActions: Bool {
        mode == .defenseWeak
    }

    private var supportsTrainingQaActions: Bool {
        mode == .training || mode == .coachingTraining || mode == .trainingProgression
    }

    private func triggerForceClear() {
        switch mode {
        case .training, .trainingProgression:
            if QAHarness.shared.trainingWeakSeed,
               let session = QAHarness.shared.activeTrainingSession,
               !session.practiceMode,
               !session.isWeakReview {
                session.qaSeedWeakAnswers()
            }
            QAHarness.shared.activeTrainingSession?.qaForceFinish()
        case .coachingTraining:
            QAHarness.shared.activeTrainingSession?.qaForceFinish(score: 60)
        case .earTraining:
            QAHarness.shared.activeEarTrainingController?.qaForceWin()
        case .codeRun:
            QAHarness.shared.forceCodeRunFinish(clear: true)
        case .defense, .defenseSharedProgression, .coachingDefense:
            QAHarness.shared.activeDefenseSession?.qaForceClear()
        case .defenseWeak:
            if QAHarness.shared.defenseWeakSeed,
               let session = QAHarness.shared.activeDefenseSession,
               !session.practiceMode,
               !session.isWeakReview {
                session.qaSeedWeakPhraseLoops()
            }
            QAHarness.shared.activeDefenseSession?.qaForceClear()
        }
        refreshState()
    }

    private func triggerForceGameOver() {
        switch mode {
        case .earTraining:
            QAHarness.shared.activeEarTrainingController?.qaForceLose()
        case .codeRun:
            QAHarness.shared.forceCodeRunFinish(clear: false)
        case .defense, .defenseSharedProgression, .defenseWeak, .coachingDefense:
            QAHarness.shared.activeDefenseSession?.qaForceGameOver()
        case .coachingTraining:
            QAHarness.shared.activeTrainingSession?.qaForceFinish(score: 0)
        case .training, .trainingProgression:
            break
        }
        refreshState()
    }

    private func triggerForceEndless() {
        QAHarness.shared.activeDefenseSession?.qaForceEndlessPrompt()
        refreshState()
    }

    private func triggerAnswerCurrent() {
        _ = QAHarness.shared.activeTrainingSession?.qaAnswerCurrentQuestion()
        refreshState()
    }

    private func triggerCompleteWeakReview() {
        QAHarness.shared.activeTrainingSession?.qaCompleteWeakReview()
        refreshState()
    }

    private func triggerCompletePhrase() {
        QAHarness.shared.activeDefenseSession?.qaCompleteCurrentPhrase()
        refreshState()
    }

    private func triggerCompleteDefenseWeakReview() {
        QAHarness.shared.activeDefenseSession?.qaCompleteWeakReview()
        refreshState()
    }

    private func triggerSimulateEnemyHit() {
        QAHarness.shared.activeDefenseSession?.qaSimulateEnemyHit()
        refreshState()
    }

    private func refreshState() {
        let next = QAHarness.shared.stateString()
        if next != stateText {
            stateText = next
        }
        let nextShowing = QAHarness.shared.isShowingResultOverlay
        if nextShowing != isShowingResult {
            isShowingResult = nextShowing
        }
    }
}
#endif
