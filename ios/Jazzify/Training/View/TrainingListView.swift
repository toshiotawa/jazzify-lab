import SwiftUI

struct TrainingListView: View {
    private let forcedTrainingId: UUID?
    private let forcedPracticeMode: Bool
    private let forcedGoalSetId: UUID?
    private let lessonContext: TrainingLessonContext?
    private let coachingGoalLessonSongId: UUID?
    private let coachingGoalTaskId: UUID?
    private let coachingGoalClearTarget: AssignmentClearTarget?
    private let onLessonExit: (() -> Void)?

    @EnvironmentObject var appState: AppState
    @State private var categories: [TrainingCategoryWithTrainings] = []
    @State private var trainingById: [UUID: TrainingRow] = [:]
    @State private var summaryById: [UUID: TrainingScoreSummary] = [:]
    @State private var goalSets: [TrainingGoalSet] = []
    @State private var activeGoalSetId: UUID?
    @State private var activeDays: Set<String> = []
    @State private var todayKey = ""
    @State private var isLoading = true
    @State private var screen: TrainingScreen
    @State private var showSubscription = false
    @State private var infoSheetItem: TrainingInfoSheetItem?
    @State private var pageInfo: TrainingUiText?
    @State private var collapsedCategoryIds: Set<UUID> = []
    @State private var switchedGoalTitle: String?
    @State private var playSession: TrainingPlaySession?
    @State private var resumeTrainingId: UUID?
    @State private var didLaunchForcedTraining = false
    @State private var isLaunchingGame = false
    @State private var reviewQueue = TrainingReviewQueue()
    @State private var activeReviewSessionId: UUID?
    @State private var loadedReviewUserId: UUID?
    @State private var hasLoadedReviewQueue = false

    init(
        forcedTrainingId: UUID? = nil,
        forcedPracticeMode: Bool = false,
        forcedGoalSetId: UUID? = nil,
        lessonContext: TrainingLessonContext? = nil,
        coachingGoalLessonSongId: UUID? = nil,
        coachingGoalTaskId: UUID? = nil,
        coachingGoalClearTarget: AssignmentClearTarget? = nil,
        onLessonExit: (() -> Void)? = nil
    ) {
        self.forcedTrainingId = forcedTrainingId
        self.forcedPracticeMode = forcedPracticeMode
        self.forcedGoalSetId = forcedGoalSetId
        self.lessonContext = lessonContext
        self.coachingGoalLessonSongId = coachingGoalLessonSongId
        self.coachingGoalTaskId = coachingGoalTaskId
        self.coachingGoalClearTarget = coachingGoalClearTarget
        self.onLessonExit = onLessonExit
        _screen = State(initialValue: forcedGoalSetId == nil ? .list : .goal)
    }

    private var locale: AppLocale { appState.locale }
    private var isLessonTrainingLaunch: Bool { lessonContext != nil }
    private var isLessonGoalSetLaunch: Bool { forcedGoalSetId != nil }
    private var isLessonLaunch: Bool { isLessonTrainingLaunch || isLessonGoalSetLaunch }
    private var timezone: String { TrainingActivity.resolveUserTimezone(profile: appState.profile) }
    private var activeGoalSet: TrainingGoalSet? {
        TrainingGoalProgress.resolveActiveGoalSet(goalSets: goalSets, selectedGoalSetId: activeGoalSetId)
    }
    private var displayedGoalSet: TrainingGoalSet? {
        if let forcedGoalSetId {
            return goalSets.first { $0.id == forcedGoalSetId }
        }
        return activeGoalSet
    }
    private var allTrainings: [TrainingRow] {
        categories.flatMap(\.trainings)
    }

    private var showsLaunchOverlay: Bool {
        (isLaunchingGame && playSession == nil) || (isLessonTrainingLaunch && isLoading && forcedTrainingId != nil)
    }

    var body: some View {
        ZStack {
        Group {
            switch screen {
            case .list:
                listBody
            case .goal:
                if let goalSet = displayedGoalSet {
                    TrainingGoalView(
                        goalSet: goalSet,
                        stageNumber: TrainingGoalProgress.stageNumber(goalSets: goalSets, goalSetId: goalSet.id),
                        summaryById: summaryById,
                        trainingById: trainingById,
                        locale: locale,
                        isTrainingLocked: isTrainingLocked,
                        onBack: {
                            if forcedGoalSetId != nil {
                                onLessonExit?()
                            } else {
                                returnToList(fromTraining: false)
                            }
                        },
                        onOpenGoals: forcedGoalSetId == nil ? { screen = .goals } : nil,
                        onPlay: { training, practice in presentGame(training: training, practice: practice) },
                        onOpenRecords: { trainingId in screen = .records(trainingId: trainingId) },
                        onLocked: { showSubscription = true }
                    )
                } else {
                    listBody
                }
            case .goals:
                TrainingGoalListView(
                    goalSets: goalSets,
                    activeGoalSetId: activeGoalSet?.id,
                    summaryById: summaryById,
                    locale: locale,
                    onBack: { screen = .goal },
                    onSelectGoal: { goalSetId in
                        Task { await selectGoal(goalSetId) }
                    }
                )
            case .records(let trainingId):
                TrainingRecordsView(
                    trainings: allTrainings,
                    initialTrainingId: trainingId,
                    timezone: timezone,
                    locale: locale,
                    onBack: {
                        if isLessonGoalSetLaunch {
                            screen = .goal
                        } else if isLessonTrainingLaunch {
                            onLessonExit?()
                        } else {
                            returnToList(fromTraining: false)
                        }
                    }
                )
            case .calendar(let dateKey):
                TrainingCalendarView(
                    trainingById: trainingById,
                    activeDays: activeDays,
                    timezone: timezone,
                    initialDateKey: dateKey,
                    locale: locale,
                    onBack: {
                        if isLessonGoalSetLaunch {
                            screen = .goal
                        } else if isLessonTrainingLaunch {
                            onLessonExit?()
                        } else {
                            returnToList(fromTraining: false)
                        }
                    }
                )
            case .ranking:
                TrainingRankingView(categories: categories) {
                    if isLessonGoalSetLaunch {
                        screen = .goal
                    } else if isLessonTrainingLaunch {
                        onLessonExit?()
                    } else {
                        returnToList(fromTraining: false)
                    }
                }
            }
        }
        .toolbar(playSession == nil ? .visible : .hidden, for: .tabBar)
        .sheet(isPresented: $showSubscription) {
            SubscriptionView()
        }
        .fullScreenCover(item: $playSession) { session in
            TrainingGameView(
                training: session.training,
                practiceMode: session.practiceMode,
                lessonContext: lessonContext,
                locale: locale,
                onClose: {
                    if activeReviewSessionId == session.id {
                        activeReviewSessionId = nil
                    }
                    playSession = nil
                    if isLessonTrainingLaunch {
                        onLessonExit?()
                    } else if isLessonGoalSetLaunch {
                        screen = .goal
                    } else {
                        returnToList(fromTraining: true)
                    }
                }
            ) { score, practice, onRetry in
                TrainingResultView(
                    training: session.training,
                    score: score,
                    practiceMode: practice,
                    lessonContext: lessonContext,
                    coachingGoalLessonSongId: coachingGoalLessonSongId,
                    coachingGoalTaskId: coachingGoalTaskId,
                    coachingGoalClearTarget: coachingGoalClearTarget,
                    coachingGoalSet: displayedGoalSet,
                    locale: locale,
                    onRetry: {
                        if !practice {
                            consumeReviewLaunchAndAdvance(sessionId: session.id)
                        }
                        onRetry()
                    },
                    onRanking: {
                        if !practice {
                            consumeReviewLaunchAndAdvance(sessionId: session.id)
                        } else if activeReviewSessionId == session.id {
                            activeReviewSessionId = nil
                        }
                        playSession = nil
                        resumeTrainingId = nil
                        screen = .ranking
                    },
                    onExit: {
                        if !practice {
                            consumeReviewLaunchAndAdvance(sessionId: session.id)
                        } else if activeReviewSessionId == session.id {
                            activeReviewSessionId = nil
                        }
                        playSession = nil
                        if isLessonTrainingLaunch {
                            onLessonExit?()
                        } else if isLessonGoalSetLaunch {
                            screen = .goal
                            Task { await reload() }
                        } else {
                            screen = .list
                            Task { await reload() }
                        }
                    }
                )
                .environmentObject(appState)
            }
            .id(session.id)
            .onAppear {
                isLaunchingGame = false
            }
            #if DEBUG
            .overlay(alignment: .top) {
                if let harnessMode = QAHarness.shared.activeMode, harnessMode == .trainingListReview {
                    QADebugStrip(mode: harnessMode)
                }
            }
            #endif
        }
        .alert(
            locale == .ja ? "目標セットを切り替えました" : "Goal set switched",
            isPresented: Binding(
                get: { switchedGoalTitle != nil },
                set: { if !$0 { switchedGoalTitle = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            if let title = switchedGoalTitle {
                Text(locale == .ja ? "目標セットを「\(title)」に切り替えました。" : "Switched to \"\(title)\".")
            }
        }
        .task { await reload() }
        .onChange(of: playSession?.id) { sessionId in
            if sessionId == nil {
                isLaunchingGame = false
            }
        }
        .onChange(of: appState.isPremium) { _ in
            if !categories.isEmpty {
                syncReviewQueueAfterReload()
            }
        }

            if showsLaunchOverlay {
                GameLaunchLoadingOverlay(locale: locale, tint: .indigo)
            }
        }
    }

    private var listBody: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if let onLessonExit {
                    Button {
                        onLessonExit()
                    } label: {
                        Label(locale == .ja ? "戻る" : "Back", systemImage: "chevron.left")
                            .font(.subheadline.bold())
                    }
                    .padding(.horizontal)
                }
                HStack {
                    VStack(alignment: .leading) {
                        HStack(spacing: 6) {
                            Text(locale == .ja ? "トレーニング" : "Training")
                                .font(.title2.bold())
                            if let pageInfo, !pageInfo.localizedText(locale).isEmpty {
                                Button {
                                    infoSheetItem = .pageInfo(pageInfo)
                                } label: {
                                    Image(systemName: "info.circle")
                                        .font(.subheadline)
                                        .foregroundStyle(.secondary)
                                }
                                .buttonStyle(.plain)
                                .accessibilityLabel(locale == .ja ? "トレーニング説明" : "Training info")
                            }
                        }
                        Text(locale == .ja ? "1分間ドリル（本番でスコア記録）" : "1-minute drills (production records score)")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button(locale == .ja ? "ランキング" : "Ranking") { openSecondaryScreen(.ranking) }
                        .buttonStyle(.borderedProminent)
                }
                .padding(.horizontal)

                if isLoading {
                    ProgressView().padding()
                } else {
                    if !isLessonLaunch {
                        if let goalSet = activeGoalSet {
                            let progress = TrainingGoalProgress.compute(goalSet: goalSet, summaryByTrainingId: summaryById)
                            TrainingGoalBannerView(
                                title: goalSet.localizedTitle(locale),
                                cleared: progress.cleared,
                                total: progress.total,
                                stageNumber: TrainingGoalProgress.stageNumber(goalSets: goalSets, goalSetId: goalSet.id),
                                locale: locale,
                                onTap: { openSecondaryScreen(.goal) }
                            )
                        }
                        if !todayKey.isEmpty {
                            TrainingHabitSectionView(
                                todayKey: todayKey,
                                activeDays: activeDays,
                                locale: locale,
                                onOpenCalendar: { dateKey in openSecondaryScreen(.calendar(dateKey: dateKey)) }
                            )
                        }
                        if !categories.isEmpty {
                            TrainingReviewCardView(
                                training: currentReviewTraining,
                                categoryTitle: currentReviewCategoryTitle,
                                summary: currentReviewTraining.flatMap { summaryById[$0.id] },
                                locale: locale,
                                onPlay: playReviewItem,
                                onSkip: skipReviewItem
                            )
                        }
                    }
                    ForEach(categories) { category in
                        section(category)
                    }
                }
            }
            .padding(.vertical)
        }
        .sheet(item: $infoSheetItem) { item in
            switch item {
            case .category(let category):
                TrainingCategoryInfoSheet(
                    title: category.localizedTitle(locale),
                    description: category.localizedDescription(locale),
                    locale: locale
                )
            case .pageInfo(let info):
                TrainingCategoryInfoSheet(
                    title: locale == .ja ? "トレーニング" : "Training",
                    description: info.localizedText(locale),
                    locale: locale
                )
            }
        }
    }

    @ViewBuilder
    private func section(_ category: TrainingCategoryWithTrainings) -> some View {
        let collapsed = collapsedCategoryIds.contains(category.category.id)
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                Button {
                    if collapsed {
                        collapsedCategoryIds.remove(category.category.id)
                    } else {
                        collapsedCategoryIds.insert(category.category.id)
                    }
                } label: {
                    HStack {
                        Image(systemName: collapsed ? "chevron.right" : "chevron.down")
                            .font(.caption)
                            .foregroundStyle(.secondary)
                        Text(category.category.localizedTitle(locale))
                            .font(.headline)
                            .foregroundStyle(.primary)
                        if !category.category.isFree, !appState.isPremium {
                            Text("Premium").font(.caption2).foregroundStyle(.orange)
                        }
                    }
                }
                .buttonStyle(.plain)
                if !category.category.localizedDescription(locale).isEmpty {
                    Button {
                        infoSheetItem = .category(category.category)
                    } label: {
                        Image(systemName: "info.circle")
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .buttonStyle(.plain)
                    .accessibilityLabel(locale == .ja ? "カテゴリ説明" : "Category info")
                }
                Spacer()
            }
            .padding(.horizontal)

            if !collapsed {
                ForEach(category.trainings) { training in
                    trainingRow(training, category: category.category)
                }
            }
        }
    }

    private func trainingRow(_ training: TrainingRow, category: TrainingCategoryRow) -> some View {
        let locked = !category.isFree && !appState.isPremium
        let summary = summaryById[training.id]
        return VStack(alignment: .leading, spacing: 8) {
            Text(training.localizedTitle(locale))
                .font(.subheadline.weight(.semibold))
                .fixedSize(horizontal: false, vertical: true)
            if let summary {
                TrainingBestBadgesView(
                    bestScore: summary.bestScore,
                    bestRank: summary.bestRank,
                    rankPosition: summary.rankPosition,
                    locale: locale,
                    compact: true
                )
            }
            HStack(spacing: 8) {
                Button(locale == .ja ? "練習" : "Practice") {
                    launch(training, practice: true, locked: locked)
                }
                .buttonStyle(.bordered)
                .lineLimit(1)
                .fixedSize()
                Button(locale == .ja ? "本番" : "Production") {
                    launch(training, practice: false, locked: locked)
                }
                .buttonStyle(.borderedProminent)
                .lineLimit(1)
                .fixedSize()
                if !isLessonLaunch {
                    Button(locale == .ja ? "記録" : "Records") {
                        openSecondaryScreen(.records(trainingId: training.id))
                    }
                    .buttonStyle(.bordered)
                    .tint(.secondary)
                    .lineLimit(1)
                    .fixedSize()
                }
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(Color(.secondarySystemBackground))
        .clipShape(RoundedRectangle(cornerRadius: 12))
        .padding(.horizontal)
        .opacity(locked ? 0.65 : 1)
    }

    private func isTrainingLocked(_ training: TrainingRow) -> Bool {
        guard let category = categories.first(where: { $0.category.id == training.categoryId })?.category else {
            return false
        }
        return !category.isFree && !appState.isPremium
    }

    private func launch(_ training: TrainingRow, practice: Bool, locked: Bool) {
        if locked {
            showSubscription = true
            return
        }
        presentGame(training: training, practice: practice)
    }

    private func selectGoal(_ goalSetId: UUID) async {
        let previous = activeGoalSetId
        let selected = goalSets.first { $0.id == goalSetId }
        activeGoalSetId = goalSetId
        screen = .goal
        do {
            try await SupabaseService.shared.setMyTrainingGoal(goalSetId: goalSetId)
            if let selected {
                switchedGoalTitle = selected.localizedTitle(locale)
            }
        } catch {
            activeGoalSetId = previous
        }
    }

    private var reviewUserId: UUID? {
        #if DEBUG
        if QAHarness.isActive {
            return appState.profile?.id ?? QAHarness.dummyUserId
        }
        #endif
        return appState.profile?.id
    }

    private var currentReviewTraining: TrainingRow? {
        guard let id = reviewQueue.currentTrainingId else { return nil }
        return trainingById[id]
    }

    private var currentReviewCategoryTitle: String? {
        guard let training = currentReviewTraining else { return nil }
        return categories.first(where: { $0.category.id == training.categoryId })?.category.localizedTitle(locale)
    }

    private func syncReviewQueueAfterReload() {
        guard !isLessonLaunch else { return }
        let userId = reviewUserId
        let eligibleIds = TrainingReviewQueue.eligibleTrainingIds(
            categories: categories,
            summaryById: summaryById,
            isPremium: appState.isPremium
        )
        var nextQueue: TrainingReviewQueue
        if hasLoadedReviewQueue && loadedReviewUserId == userId {
            nextQueue = reviewQueue
        } else {
            nextQueue = TrainingReviewStore.shared.load(userId: userId)
        }
        nextQueue.reconcile(eligibleIds: eligibleIds)
        reviewQueue = nextQueue
        loadedReviewUserId = userId
        hasLoadedReviewQueue = true
        TrainingReviewStore.shared.save(nextQueue, userId: userId)
    }

    private func playReviewItem() {
        guard let training = currentReviewTraining else { return }
        guard !isTrainingLocked(training) else {
            showSubscription = true
            return
        }
        presentGame(training: training, practice: false, isReviewLaunch: true)
    }

    private func skipReviewItem() {
        var nextQueue = reviewQueue
        nextQueue.advance()
        reviewQueue = nextQueue
        TrainingReviewStore.shared.save(nextQueue, userId: reviewUserId)
    }

    private func consumeReviewLaunchAndAdvance(sessionId: UUID) {
        guard activeReviewSessionId == sessionId else { return }
        activeReviewSessionId = nil
        var nextQueue = reviewQueue
        nextQueue.advance()
        reviewQueue = nextQueue
        TrainingReviewStore.shared.save(nextQueue, userId: reviewUserId)
    }

    private func presentGame(training: TrainingRow, practice: Bool, isReviewLaunch: Bool = false) {
        isLaunchingGame = true
        resumeTrainingId = training.id
        let session = TrainingPlaySession(training: training, practiceMode: practice)
        activeReviewSessionId = isReviewLaunch ? session.id : nil
        Task { @MainActor in
            await Task.yield()
            playSession = session
        }
    }

    private func openSecondaryScreen(_ next: TrainingScreen) {
        resumeTrainingId = nil
        screen = next
    }

    private func returnToList(fromTraining: Bool) {
        if !fromTraining {
            resumeTrainingId = nil
        }
        screen = .list
        applyAccordionState()
        resumeTrainingId = nil
    }

    private func applyAccordionState() {
        collapsedCategoryIds = TrainingGoalProgress.collapsedCategoryIds(
            categories: categories,
            goalTrainingIds: activeGoalSet?.items.map(\.trainingId) ?? [],
            lastPlayedTrainingId: resumeTrainingId
        )
    }

    private func reload() async {
        isLoading = true
        defer { isLoading = false }
        do {
            async let catalog = SupabaseService.shared.fetchTrainingCatalog()
            async let summary = SupabaseService.shared.fetchMyTrainingSummary()
            let (loadedCategories, loadedSummary) = try await (catalog, summary)
            var nextTrainingById: [UUID: TrainingRow] = [:]
            for category in loadedCategories {
                for training in category.trainings {
                    nextTrainingById[training.id] = training
                }
            }
            var nextSummaryById: [UUID: TrainingScoreSummary] = [:]
            for row in loadedSummary {
                nextSummaryById[row.trainingId] = row
            }
            categories = loadedCategories
            trainingById = nextTrainingById
            summaryById = nextSummaryById
            syncReviewQueueAfterReload()
            await launchForcedTrainingIfNeeded()
        } catch {
            categories = []
            trainingById = [:]
            summaryById = [:]
        }
        if !isLessonLaunch {
            await reloadGoalsAndActivity()
        } else if forcedGoalSetId != nil {
            await reloadGoalsAndActivity()
            if displayedGoalSet != nil {
                screen = .goal
            }
        }
        if screen == .list && playSession == nil && !isLaunchingGame {
            applyAccordionState()
            resumeTrainingId = nil
        }
    }

    /// 目標・本番活動日は失敗しても一覧表示を妨げない
    private func reloadGoalsAndActivity() async {
        let tz = timezone
        todayKey = TrainingActivity.localDateKey(Date(), timezone: tz)
        #if DEBUG
        if QAHarness.shared.activeMode == .trainingListReview {
            goalSets = []
            activeGoalSetId = nil
            activeDays = []
            pageInfo = nil
            return
        }
        #endif
        async let goalSetsTask = SupabaseService.shared.fetchTrainingGoalSets()
        async let goalIdTask = SupabaseService.shared.fetchMyTrainingGoalId()
        async let activityTask = SupabaseService.shared.fetchTrainingActivityDays(timezone: tz)
        async let uiTextsTask = SupabaseService.shared.fetchTrainingUiTexts()
        goalSets = (try? await goalSetsTask) ?? []
        activeGoalSetId = (try? await goalIdTask) ?? nil
        activeDays = Set((try? await activityTask) ?? [])
        pageInfo = (try? await uiTextsTask)?.first { $0.key == "page_info" }
    }

    private func launchForcedTrainingIfNeeded() async {
        guard !didLaunchForcedTraining, let forcedTrainingId else { return }

        if let training = categories.flatMap(\.trainings).first(where: { $0.id == forcedTrainingId }) {
            didLaunchForcedTraining = true
            presentGame(training: training, practice: forcedPracticeMode)
            return
        }

        guard let training = try? await SupabaseService.shared.fetchTraining(id: forcedTrainingId) else {
            return
        }

        didLaunchForcedTraining = true
        presentGame(training: training, practice: forcedPracticeMode)
    }
}

private enum TrainingInfoSheetItem: Identifiable {
    case category(TrainingCategoryRow)
    case pageInfo(TrainingUiText)

    var id: String {
        switch self {
        case .category(let category):
            return "category-\(category.id.uuidString)"
        case .pageInfo(let info):
            return "page-info-\(info.key)"
        }
    }
}

private struct TrainingPlaySession: Identifiable {
    let id = UUID()
    let training: TrainingRow
    let practiceMode: Bool
}

private struct TrainingCategoryInfoSheet: View {
    let title: String
    let description: String
    let locale: AppLocale

    @Environment(\.dismiss) private var dismiss

    var body: some View {
        NavigationStack {
            ScrollView {
                Text(description)
                    .font(.body)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding()
            }
            .navigationTitle(title)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) {
                    Button(locale == .ja ? "閉じる" : "Close") { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}
