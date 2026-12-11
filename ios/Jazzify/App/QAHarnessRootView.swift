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
    @State private var defenseStage: DefenseStageDefinition
    @State private var defenseDifficulty: DefenseDifficultyDefinition
    @State private var trainingPlaySession: QATrainingPlaySession?
    @State private var didInitialLaunch = false
    @State private var screenName = "game"

    init(mode: QAHarnessMode) {
        self.mode = mode
        let shared = mode == .defenseSharedProgression
        _defenseStage = State(initialValue: QAHarness.shared.makeDefenseStage(sharedProgression: shared))
        _defenseDifficulty = State(initialValue: QAHarness.shared.makeDefenseDifficulty())
    }

    var body: some View {
        ZStack {
            if mode == .trainingListReview {
                TrainingListView()
            } else if mode == .training {
                harnessHomeView
            } else if isDefenseActive {
                DefenseGameView(
                    stage: defenseStage,
                    difficulty: defenseDifficulty,
                    practiceMode: false,
                    lessonContext: nil,
                    locale: .ja,
                    playMapNodeId: QAHarness.dummyPlayMapNodeId,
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
        .overlay(alignment: .top) {
            if mode != .trainingListReview && (mode != .training || trainingPlaySession == nil) {
                QADebugStrip(mode: mode)
            }
        }
        .fullScreenCover(item: $trainingPlaySession) { play in
            TrainingGameView(
                training: play.training,
                practiceMode: play.practiceMode,
                lessonContext: nil,
                locale: .ja,
                onClose: {
                    QAHarness.shared.setCurrentScreen("home")
                    screenName = "home"
                    trainingPlaySession = nil
                }
            ) { score, practice, onRetry in
                TrainingResultView(
                    training: play.training,
                    score: score,
                    practiceMode: practice,
                    lessonContext: nil,
                    coachingGoalLessonSongId: nil,
                    locale: .ja,
                    onRetry: onRetry,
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
            .overlay(alignment: .top) {
                QADebugStrip(mode: mode)
            }
        }
        .onAppear {
            appState.locale = .ja
            if mode == .training, !didInitialLaunch {
                didInitialLaunch = true
                QAHarness.shared.setCurrentScreen("game")
                screenName = "game"
                trainingPlaySession = QATrainingPlaySession(
                    training: QAHarness.shared.makeTrainingRow(),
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

            if mode == .training {
                Button("トレーニング開始") {
                    QAHarness.shared.setCurrentScreen("game")
                    screenName = "game"
                    trainingPlaySession = QATrainingPlaySession(
                        training: QAHarness.shared.makeTrainingRow(),
                        practiceMode: false
                    )
                }
                .buttonStyle(.borderedProminent)
                .accessibilityIdentifier("qa.relaunchTraining")
            } else {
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

struct QADebugStrip: View {
    let mode: QAHarnessMode
    @State private var stateText = QAHarness.shared.stateString()
    private let ticker = Timer.publish(every: 0.25, on: .main, in: .common).autoconnect()

    var body: some View {
        VStack(alignment: .leading, spacing: 3) {
            HStack(spacing: 6) {
                Button("Clear") {
                    if mode == .training || mode == .trainingListReview {
                        QAHarness.shared.activeTrainingSession?.qaForceFinish()
                    } else {
                        QAHarness.shared.activeDefenseSession?.qaForceClear()
                    }
                    refreshState()
                }
                .accessibilityIdentifier("qa.forceClear")

                if mode != .training && mode != .trainingListReview {
                    Button("Over") {
                        QAHarness.shared.activeDefenseSession?.qaForceGameOver()
                        refreshState()
                    }
                    .accessibilityIdentifier("qa.forceGameOver")

                    Button("Endless") {
                        QAHarness.shared.activeDefenseSession?.qaForceEndlessPrompt()
                        refreshState()
                    }
                    .accessibilityIdentifier("qa.forceEndlessPrompt")
                }
            }
            .buttonStyle(.borderedProminent)
            .controlSize(.mini)
            .font(.caption2.bold())

            Text(stateText)
                .font(.system(size: 9, weight: .medium, design: .monospaced))
                .foregroundStyle(.white)
                .lineLimit(2)
                .accessibilityIdentifier("qa.state")
                .accessibilityLabel(stateText)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 4)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.75))
        .zIndex(9999)
        .onAppear { refreshState() }
        .onReceive(ticker) { _ in refreshState() }
    }

    private func refreshState() {
        let next = QAHarness.shared.stateString()
        if next != stateText {
            stateText = next
        }
    }
}
#endif
