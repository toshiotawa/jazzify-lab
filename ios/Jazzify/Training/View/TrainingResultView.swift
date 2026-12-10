import SwiftUI

struct TrainingResultView: View {
    let training: TrainingRow
    let score: Int
    let practiceMode: Bool
    let lessonContext: TrainingLessonContext?
    let coachingGoalLessonSongId: UUID?
    let coachingGoalTaskId: UUID?
    let coachingGoalClearTarget: AssignmentClearTarget?
    let coachingGoalSet: TrainingGoalSet?
    let locale: AppLocale
    let onRetry: () -> Void
    let onRanking: () -> Void
    let onExit: () -> Void

    init(
        training: TrainingRow,
        score: Int,
        practiceMode: Bool,
        lessonContext: TrainingLessonContext?,
        coachingGoalLessonSongId: UUID?,
        coachingGoalTaskId: UUID? = nil,
        coachingGoalClearTarget: AssignmentClearTarget? = nil,
        coachingGoalSet: TrainingGoalSet? = nil,
        locale: AppLocale,
        onRetry: @escaping () -> Void,
        onRanking: @escaping () -> Void,
        onExit: @escaping () -> Void
    ) {
        self.training = training
        self.score = score
        self.practiceMode = practiceMode
        self.lessonContext = lessonContext
        self.coachingGoalLessonSongId = coachingGoalLessonSongId
        self.coachingGoalTaskId = coachingGoalTaskId
        self.coachingGoalClearTarget = coachingGoalClearTarget
        self.coachingGoalSet = coachingGoalSet
        self.locale = locale
        self.onRetry = onRetry
        self.onRanking = onRanking
        self.onExit = onExit
    }

    @EnvironmentObject var appState: AppState
    @State private var savedRank: TrainingLetterRank = .F
    @State private var rankPosition: Int?
    @State private var isHighScore = false
    @State private var saved = false
    @State private var isSavingClear = false
    @State private var saveTask: Task<Void, Never>?
    @State private var shareImage: UIImage?

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(red: 0.12, green: 0.11, blue: 0.29), Color(red: 0.19, green: 0.18, blue: 0.45)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            ScrollView {
                VStack(spacing: 16) {
                    Text(locale == .ja ? "トレーニング結果" : "Training Result")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.indigo.opacity(0.8))
                    Text(training.localizedTitle(locale))
                        .font(.title2.bold())
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.6)
                        .padding(.horizontal, 4)
                    Text(appState.profile?.nickname ?? "Player")
                        .foregroundStyle(.secondary)
                    if isHighScore, !practiceMode {
                        Text("High Score!!")
                            .font(.title2.weight(.black))
                            .foregroundStyle(.yellow)
                    }
                    Text(savedRank.rawValue)
                        .font(.system(size: 88, weight: .black, design: .rounded))
                        .foregroundStyle(.yellow)
                    Text("\(score)")
                        .font(.system(size: 56, weight: .bold, design: .rounded))
                    if let rankPosition, !practiceMode {
                        Text(locale == .ja ? "あなたの順位 … \(rankPosition)位" : "Your rank … #\(rankPosition)")
                            .font(.subheadline)
                            .foregroundStyle(.indigo.opacity(0.9))
                    }
                    if !practiceMode {
                        Text(saved
                             ? (locale == .ja ? "スコアを保存しました" : "Score saved")
                             : (locale == .ja ? "保存中…" : "Saving…"))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    VStack(spacing: 10) {
                        HStack {
                            Button(locale == .ja ? "再挑戦" : "Retry", action: onRetry)
                                .buttonStyle(.borderedProminent)
                            Button(locale == .ja ? "ランキング" : "Ranking", action: onRanking)
                                .buttonStyle(.bordered)
                        }
                        Button(locale == .ja ? "画像保存" : "Save image") {
                            shareImage = renderShareImage()
                            if let shareImage, let presenter = UIApplication.shared.topMostViewController {
                                let controller = UIActivityViewController(activityItems: [shareImage], applicationActivities: nil)
                                if let popover = controller.popoverPresentationController {
                                    popover.sourceView = presenter.view
                                    popover.sourceRect = CGRect(
                                        x: presenter.view.bounds.midX,
                                        y: presenter.view.bounds.midY,
                                        width: 0,
                                        height: 0
                                    )
                                    popover.permittedArrowDirections = []
                                }
                                presenter.present(controller, animated: true)
                            }
                        }
                        .buttonStyle(.borderedProminent)
                        Button(locale == .ja ? "終了" : "Exit") {
                            Task {
                                if let task = saveTask {
                                    await task.value
                                }
                                onExit()
                            }
                        }
                            .buttonStyle(.bordered)
                            .disabled(isSavingClear)
                    }
                    .padding(.top, 8)
                }
                .padding(24)
            }
        }
        #if DEBUG
        .qaAccessibilityContainer("qa.trainingResultOverlay")
        #endif
        .onAppear {
            guard saveTask == nil else { return }
            saveTask = Task { @MainActor in
                await saveScoreIfNeeded()
            }
        }
    }

    @MainActor
    private func saveScoreIfNeeded() async {
        savedRank = TrainingRank.scoreToRank(score, kind: training.kind)
        guard !practiceMode else {
            saved = true
            return
        }
        isSavingClear = true
        defer { isSavingClear = false }
        do {
            let result = try await SupabaseService.shared.upsertTrainingScore(trainingId: training.id, score: score)
            savedRank = result.bestRank
            isHighScore = result.isNewBest
            saved = true
            let summary = try await SupabaseService.shared.fetchMyTrainingSummary()
            rankPosition = summary.first(where: { $0.trainingId == training.id })?.rankPosition
            if let coachingGoalClearTarget {
                if let goalSet = coachingGoalSet {
                    let summaryById = Dictionary(uniqueKeysWithValues: summary.map { ($0.trainingId, $0) })
                    if TrainingGoalProgress.compute(goalSet: goalSet, summaryByTrainingId: summaryById).isComplete {
                        _ = try? await SupabaseService.shared.recordAssignmentProgress(
                            target: coachingGoalClearTarget,
                            rank: "S",
                            clearConditions: nil
                        )
                    }
                }
            } else if let coachingGoalTaskId {
                if let goalSet = coachingGoalSet {
                    let summaryById = Dictionary(uniqueKeysWithValues: summary.map { ($0.trainingId, $0) })
                    if TrainingGoalProgress.compute(goalSet: goalSet, summaryByTrainingId: summaryById).isComplete {
                        _ = try? await SupabaseService.shared.recordCoachingDayTaskClear(
                            taskId: coachingGoalTaskId,
                            rank: "S"
                        )
                    }
                }
            } else if let lessonSongId = coachingGoalLessonSongId {
                _ = try? await SupabaseService.shared.recordCoachingGoalSetLessonClear(lessonSongId: lessonSongId)
            }
            // 目標クリア数称号（Web と同じ `training_score` イベント）。失敗しても結果表示は継続
            if let granted = try? await SupabaseService.shared.grantUserBadgesForEvent(event: "training_score") {
                PlayerLevelHub.shared.ingestAchievementBadges(granted, usesEnglishUi: locale == .en)
            }
        } catch {
            saved = false
        }
    }

    private func renderShareImage() -> UIImage? {
        let view = VStack(spacing: 20) {
            Text("Jazzify Training").font(.title3.bold())
            Text(training.localizedTitle(locale))
                .font(.title.bold())
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.6)
                .padding(.horizontal, 20)
            Text(appState.profile?.nickname ?? "Player")
            if isHighScore, !practiceMode {
                Text("High Score!!")
                    .font(.title.weight(.black))
                    .foregroundStyle(.yellow)
            }
            Text(savedRank.rawValue).font(.system(size: 120, weight: .black, design: .rounded))
            Text("\(score)").font(.system(size: 72, weight: .bold, design: .rounded))
            if let rankPosition, !practiceMode {
                Text(locale == .ja ? "あなたの順位 … \(rankPosition)位" : "Your rank … #\(rankPosition)")
                    .font(.title3.bold())
                    .foregroundStyle(Color(red: 0.78, green: 0.82, blue: 0.996))
            }
            Text(locale == .ja ? "1分間の正解数" : "Correct answers in 1 minute")
                .font(.title3)
                .foregroundStyle(.secondary)
        }
        .padding(40)
        .frame(width: 1080, height: 1080)
        .background(
            LinearGradient(
                colors: [Color(red: 0.12, green: 0.11, blue: 0.29), Color(red: 0.19, green: 0.18, blue: 0.45)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
        )

        let renderer = ImageRenderer(content: view)
        renderer.scale = 2
        return renderer.uiImage
    }
}

private extension UIApplication {
    var firstKeyWindow: UIWindow? {
        connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
            .first { $0.isKeyWindow }
    }

    var topMostViewController: UIViewController? {
        var top = firstKeyWindow?.rootViewController
        while let presented = top?.presentedViewController {
            top = presented
        }
        return top
    }
}
