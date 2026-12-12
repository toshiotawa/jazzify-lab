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
    let weakItems: [TrainingWeakSummaryItem]
    let answerLogsPayload: [TrainingAnswerLogPayload]
    let locale: AppLocale
    let onRetry: () -> Void
    let onStartWeakReview: (() -> Void)?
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
        weakItems: [TrainingWeakSummaryItem] = [],
        answerLogsPayload: [TrainingAnswerLogPayload] = [],
        locale: AppLocale,
        onRetry: @escaping () -> Void,
        onStartWeakReview: (() -> Void)? = nil,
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
        self.weakItems = weakItems
        self.answerLogsPayload = answerLogsPayload
        self.locale = locale
        self.onRetry = onRetry
        self.onStartWeakReview = onStartWeakReview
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
    /// この結果画面（= 1 プレイ）の冪等キー。復習進行の再送を DB 側で 1 回に畳む
    @State private var playId = UUID()
    @State private var shareImage: UIImage?

    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(red: 0.12, green: 0.11, blue: 0.29), Color(red: 0.19, green: 0.18, blue: 0.45)],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            GeometryReader { proxy in
                let isCompactLandscape = proxy.size.width > proxy.size.height && proxy.size.height < 450
                if isCompactLandscape {
                    landscapeContent(width: proxy.size.width, availableHeight: proxy.size.height)
                        .frame(width: proxy.size.width, height: proxy.size.height, alignment: .center)
                } else {
                    ScrollView(.vertical, showsIndicators: false) {
                        portraitContent
                            .padding(.horizontal, 24)
                            .padding(.vertical, 24)
                            .frame(maxWidth: .infinity, minHeight: proxy.size.height, alignment: .center)
                    }
                    .resultOverlayScrollEdgeEffectHidden()
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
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

    private func landscapeContent(width: CGFloat, availableHeight: CGFloat) -> some View {
        let contentHeight = max(0, availableHeight - 32)
        let isCompactForWeakItems = !practiceMode && !weakItems.isEmpty
        let rankFontSize: CGFloat = isCompactForWeakItems ? 52 : 64
        let scoreFontSize: CGFloat = isCompactForWeakItems ? 36 : 44
        return HStack(alignment: .center, spacing: 24) {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: isCompactForWeakItems ? 6 : 8) {
                    Text(locale == .ja ? "トレーニング結果" : "Training Result")
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.indigo.opacity(0.8))
                    Text(training.localizedTitle(locale))
                        .font(.title3.bold())
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.6)
                        .padding(.horizontal, 4)
                    Text(appState.profile?.nickname ?? "Player")
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                        .lineLimit(1)

                    HStack(alignment: .firstTextBaseline, spacing: 16) {
                        Text(savedRank.rawValue)
                            .font(.system(size: rankFontSize, weight: .black, design: .rounded))
                            .foregroundStyle(.yellow)
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(score)")
                                .font(.system(size: scoreFontSize, weight: .bold, design: .rounded))
                            if isHighScore, !practiceMode {
                                Text("High Score!!")
                                    .font(.headline.weight(.black))
                                    .foregroundStyle(.yellow)
                            }
                            if let rankPosition, !practiceMode {
                                Text(locale == .ja ? "あなたの順位 … \(rankPosition)位" : "Your rank … #\(rankPosition)")
                                    .font(.caption)
                                    .foregroundStyle(.indigo.opacity(0.9))
                            }
                        }
                    }
                    .padding(.vertical, 2)

                    if !practiceMode {
                        Text(saved
                             ? (locale == .ja ? "スコアを保存しました" : "Score saved")
                             : (locale == .ja ? "保存中…" : "Saving…"))
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                    }

                    if !practiceMode, !weakItems.isEmpty {
                        weakItemsSection
                            .padding(.top, 4)
                    }
                }
                .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(maxWidth: .infinity, maxHeight: contentHeight)

            ScrollView(.vertical, showsIndicators: false) {
                landscapeActionButtons
                    .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(width: min(260, max(210, width * 0.38)))
            .frame(maxHeight: contentHeight)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(maxWidth: 700)
    }

    private var portraitContent: some View {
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

            if !practiceMode, !weakItems.isEmpty {
                weakItemsSection
            }

            actionButtons
                .padding(.top, 8)
        }
        .frame(maxWidth: 420)
    }

    private var hasWeakReplayButton: Bool {
        !practiceMode && !weakItems.isEmpty && onStartWeakReview != nil
    }

    private var weakReplayButtonTitle: String {
        locale == .ja
            ? "苦手な問題だけ再プレイ（\(weakItems.count)件）"
            : "Replay weak items (\(weakItems.count))"
    }

    private var weakItemsSection: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(locale == .ja ? "苦手な問題（3.1秒以上）" : "Weak items (3.1s+)")
                .font(.caption.bold())
                .foregroundStyle(.yellow)

            ForEach(Array(weakItems.enumerated()), id: \.element.id) { index, item in
                HStack(spacing: 8) {
                    Text("\(index + 1).")
                        .font(.caption2.bold())
                        .foregroundStyle(.secondary)
                    Text(item.label)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    if item.timedOut {
                        Text(locale == .ja ? "(時間切れ)" : "(Timed out)")
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.red.opacity(0.95))
                    }
                    Text(TrainingWeakItems.formatDuration(item.durationMs, locale: locale))
                        .font(.caption.bold().monospacedDigit())
                        .foregroundStyle(.yellow)
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 5)
                .background(Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 6))
            }
        }
        .padding(10)
        .background(Color.black.opacity(0.28))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.yellow.opacity(0.25), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
        #if DEBUG
        .qaAccessibilityContainer("qa.trainingWeakList")
        #endif
    }

    private var landscapeActionButtons: some View {
        let buttonSpacing: CGFloat = hasWeakReplayButton ? 6 : 8
        let content = VStack(spacing: buttonSpacing) {
            if hasWeakReplayButton, let onStartWeakReview {
                Button(action: onStartWeakReview) {
                    Text(weakReplayButtonTitle)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
            }

            Button(action: onRetry) {
                Text(locale == .ja ? "再挑戦" : "Retry")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)

            Button(action: onRanking) {
                Text(locale == .ja ? "ランキング" : "Ranking")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)

            Button(action: presentShareSheet) {
                Text(locale == .ja ? "画像保存" : "Save image")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)

            Button(action: handleExit) {
                Text(locale == .ja ? "終了" : "Exit")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .disabled(isSavingClear)
        }

        return Group {
            if hasWeakReplayButton {
                content.controlSize(.small)
            } else {
                content
            }
        }
    }

    private var actionButtons: some View {
        VStack(spacing: 10) {
            if hasWeakReplayButton, let onStartWeakReview {
                Button(action: onStartWeakReview) {
                    Text(weakReplayButtonTitle)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
            }
            HStack(spacing: 8) {
                Button(action: onRetry) {
                    Text(locale == .ja ? "再挑戦" : "Retry")
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)

                Button(action: onRanking) {
                    Text(locale == .ja ? "ランキング" : "Ranking")
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
            }
            Button(action: presentShareSheet) {
                Text(locale == .ja ? "画像保存" : "Save image")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.borderedProminent)
            Button(action: handleExit) {
                Text(locale == .ja ? "終了" : "Exit")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            .disabled(isSavingClear)
        }
    }

    private func presentShareSheet() {
        shareImage = renderShareImage()
        guard let shareImage, let presenter = UIApplication.shared.topMostViewController else { return }
        let controller = UIActivityViewController(activityItems: [shareImage], applicationActivities: nil)
        controller.completionWithItemsHandler = { _, _, _, _ in
            Task { @MainActor in
                ScreenRotationApplier.shared.applyCurrentPreference()
            }
        }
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
        presenter.present(controller, animated: true) {
            Task { @MainActor in
                ScreenRotationApplier.shared.applyCurrentPreference()
            }
        }
    }

    private func handleExit() {
        Task {
            if let task = saveTask {
                await task.value
            }
            onExit()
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
            let result = try await SupabaseService.shared.upsertTrainingScore(
                trainingId: training.id,
                score: score,
                answerLogs: answerLogsPayload
            )
            savedRank = result.bestRank
            isHighScore = result.isNewBest
            saved = true
            let summary = try await SupabaseService.shared.fetchMyTrainingSummary()
            rankPosition = summary.first(where: { $0.trainingId == training.id })?.rankPosition
            if let goalTarget: AssignmentClearTarget = coachingGoalClearTarget ?? coachingGoalTaskId.map({ .coachingTask(taskId: $0) }) {
                if let goalSet = coachingGoalSet {
                    let summaryById = Dictionary(uniqueKeysWithValues: summary.map { ($0.trainingId, $0) })
                    let progress = TrainingGoalProgress.compute(goalSet: goalSet, summaryByTrainingId: summaryById)
                    if progress.isComplete {
                        _ = try? await SupabaseService.shared.recordAssignmentProgress(
                            target: goalTarget,
                            rank: "S",
                            clearConditions: nil,
                            playId: playId
                        )
                    } else {
                        let achievedRank = TrainingRank.scoreToRank(score, kind: training.kind).rawValue
                        let goalSetId = goalSet.id.uuidString
                        let trainingId = training.id.uuidString
                        let capturedScore = score
                        let clearedCount = progress.cleared
                        let totalCount = progress.total
                        Task {
                            await SupabaseService.shared.recordAssignmentAttempt(
                                target: goalTarget,
                                taskType: "training_goal_set",
                                outcome: .conditionFailed,
                                achievedRank: achievedRank,
                                score: capturedScore,
                                metrics: [
                                    "goal_set_id": .string(goalSetId),
                                    "training_id": .string(trainingId),
                                    "score": .int(capturedScore),
                                    "rank": .string(achievedRank),
                                    "cleared_count": .int(clearedCount),
                                    "total_count": .int(totalCount)
                                ]
                            )
                        }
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
