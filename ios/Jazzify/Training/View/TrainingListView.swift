import SwiftUI
import WebKit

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
    @State private var audioPrewarmTask: Task<Void, Never>?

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
        isLaunchingGame || (isLessonTrainingLaunch && isLoading && forcedTrainingId != nil)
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
                    playSession = nil
                    if isLessonTrainingLaunch {
                        onLessonExit?()
                    } else if isLessonGoalSetLaunch {
                        screen = .goal
                    } else {
                        returnToList(fromTraining: true)
                    }
                }
            ) { score, practice, weakItems, answerLogsPayload, onRetry, onStartWeakReview in
                TrainingResultView(
                    training: session.training,
                    score: score,
                    practiceMode: practice,
                    lessonContext: lessonContext,
                    coachingGoalLessonSongId: coachingGoalLessonSongId,
                    coachingGoalTaskId: coachingGoalTaskId,
                    coachingGoalClearTarget: coachingGoalClearTarget,
                    coachingGoalSet: displayedGoalSet,
                    weakItems: weakItems,
                    answerLogsPayload: answerLogsPayload,
                    locale: locale,
                    onRetry: onRetry,
                    onStartWeakReview: onStartWeakReview,
                    onRanking: {
                        playSession = nil
                        resumeTrainingId = nil
                        screen = .ranking
                    },
                    onExit: {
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
        }
        .alert(
            L10n.t("training.goalSwitchedTitle", locale: locale, namespace: "game"),
            isPresented: Binding(
                get: { switchedGoalTitle != nil },
                set: { if !$0 { switchedGoalTitle = nil } }
            )
        ) {
            Button("OK", role: .cancel) {}
        } message: {
            if let title = switchedGoalTitle {
                Text(L10n.t("training.goalSwitchedBody", locale: locale, namespace: "game", params: ["title": title]))
            }
        }
        .task { await reload() }
        .onAppear {
            prewarmAudioAndVoiceInputIfNeeded()
        }
        .onChange(of: playSession?.id) { sessionId in
            if sessionId == nil {
                isLaunchingGame = false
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
                        Label(L10n.t("controls.back", locale: locale, namespace: "game"), systemImage: "chevron.left")
                            .font(.subheadline.bold())
                    }
                    .padding(.horizontal)
                }
                HStack {
                    VStack(alignment: .leading) {
                        HStack(spacing: 6) {
                            Text(L10n.t("training.title", locale: locale, namespace: "game"))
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
                                .accessibilityLabel(L10n.t("training.infoAria", locale: locale, namespace: "game"))
                            }
                        }
                        Text(L10n.t("training.subtitle", locale: locale, namespace: "game"))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                    Spacer()
                    Button(L10n.t("training.ranking", locale: locale, namespace: "game")) { openSecondaryScreen(.ranking) }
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
                    }
                    if !isLessonLaunch { LongToneCategory(locale: locale) }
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
                    title: L10n.t("training.title", locale: locale, namespace: "game"),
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
                    .accessibilityLabel(L10n.t("training.categoryInfoAria", locale: locale, namespace: "game"))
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
                Button(L10n.t("controls.practice", locale: locale, namespace: "game")) {
                    launch(training, practice: true, locked: locked)
                }
                .buttonStyle(.bordered)
                .lineLimit(1)
                .fixedSize()
                Button(L10n.t("controls.performance", locale: locale, namespace: "game")) {
                    launch(training, practice: false, locked: locked)
                }
                .buttonStyle(.borderedProminent)
                .lineLimit(1)
                .fixedSize()
                if !isLessonLaunch {
                    Button(L10n.t("training.records", locale: locale, namespace: "game")) {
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

    private func presentGame(training: TrainingRow, practice: Bool) {
        isLaunchingGame = true
        resumeTrainingId = training.id
        Task { @MainActor in
            await Task.yield()
            playSession = TrainingPlaySession(training: training, practiceMode: practice)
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
            let loadedCategories = try await catalog
            categories = loadedCategories
            var nextTrainingById: [UUID: TrainingRow] = [:]
            for category in loadedCategories {
                for training in category.trainings {
                    nextTrainingById[training.id] = training
                }
            }
            trainingById = nextTrainingById
            var nextSummaryById: [UUID: TrainingScoreSummary] = [:]
            for row in try await summary {
                nextSummaryById[row.trainingId] = row
            }
            summaryById = nextSummaryById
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

    private func prewarmAudioAndVoiceInputIfNeeded() {
        guard audioPrewarmTask == nil else { return }
        audioPrewarmTask = Task { @MainActor in
            try? await Task.sleep(nanoseconds: 100_000_000)
            guard !Task.isCancelled else { return }
            SurvivalGameAudio.shared.prewarmIfNeeded()
            NoteInputManager.shared.prewarmVoiceKernelIfNeeded()
        }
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
                    Button(L10n.t("controls.close", locale: locale, namespace: "game")) { dismiss() }
                }
            }
        }
        .presentationDetents([.medium, .large])
    }
}

struct LongToneLaunch: Identifiable {
    let id = UUID()
    let preset: LongTonePreset
    let practice: Bool
    let target: AssignmentClearTarget?
    let instrument: String?

    static func training(_ preset: LongTonePreset, practice: Bool) -> Self {
        Self(preset: preset, practice: practice, target: nil, instrument: NotationInstrumentPreferences.loadInstrumentId())
    }

    static func coaching(_ config: [String: CoachingJSONValue], target: AssignmentClearTarget) -> Self? {
        guard case let .strings(notes)? = config["notes"], (1...128).contains(notes.count),
              notes.allSatisfy({ $0.wholeMatch(of: #/^[A-G][#b]?[3-6]$/#) != nil }) else { return nil }
        let preset = LongTonePreset(
            id: "coaching", category: "custom", notes: notes,
            note_order: config["order"]?.stringValue ?? "ordered",
            duration_seconds: config["seconds"]?.intValue ?? 60,
            allow_octaves: config["octaves"]?.boolValue ?? true,
            transpose: config["transpose"]?.intValue ?? 0
        )
        guard ["ordered", "random"].contains(preset.note_order),
              (1...3600).contains(preset.duration_seconds),
              [-21, -14, -12, -9, -7, -5, -2, 0, 3, 5, 7, 12].contains(preset.transpose) else { return nil }
        return Self(preset: preset, practice: false, target: target, instrument: nil)
    }

    var url: URL? {
        var parts = URLComponents(string: "https://jazzify.jp/games/balloon/")
        var items = [
            URLQueryItem(name: "mode", value: practice ? "practice" : "challenge"),
            URLQueryItem(name: "notes", value: preset.notes.joined(separator: ",")),
            URLQueryItem(name: "order", value: preset.note_order),
            URLQueryItem(name: "seconds", value: String(preset.duration_seconds)),
            URLQueryItem(name: "octaves", value: preset.allow_octaves ? "1" : "0"),
            URLQueryItem(name: "transpose", value: String(preset.transpose))
        ]
        if target == nil {
            items.append(URLQueryItem(name: "category", value: preset.category))
            items.append(URLQueryItem(name: "instrument", value: instrument))
        }
        parts?.queryItems = items
        return parts?.url
    }
}

private struct LongToneCategory: View {
    let locale: AppLocale
    @State private var expanded = false
    @State private var presets: [LongTonePreset]?
    @State private var launch: LongToneLaunch?

    var body: some View {
        DisclosureGroup(locale == .ja ? "ミニゲーム" : "Mini games", isExpanded: $expanded) {
            VStack(alignment: .leading, spacing: 12) {
                Text(locale == .ja ? "風船ロングトーン" : "Balloon Long Tones").font(.headline)
                if let presets {
                    if presets.isEmpty {
                        Button(locale == .ja ? "再読み込み" : "Retry") { self.presets = nil }
                    }
                    ForEach(presets) { preset in
                        Text(title(preset.category)).font(.subheadline.weight(.semibold))
                        HStack {
                            Button(locale == .ja ? "練習（エンドレス）" : "Practice (∞)") {
                                launch = LongToneLaunch.training(preset, practice: true)
                            }.buttonStyle(.bordered)
                            Button(locale == .ja ? "本番（\(preset.duration_seconds)秒）" : "Play (\(preset.duration_seconds)s)") {
                                launch = LongToneLaunch.training(preset, practice: false)
                            }.buttonStyle(.borderedProminent)
                        }
                    }
                } else {
                    ProgressView().task {
                        let rows = (try? await SupabaseService.shared.fetchLongTonePresets()) ?? []
                        guard !Task.isCancelled else { return }
                        presets = ["white", "black", "mixed"].compactMap { key in
                            rows.first { $0.category == key }
                        }
                    }
                }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(.vertical)
        }
        .padding(.horizontal)
        .fullScreenCover(item: $launch) { item in
            LongToneGame(launch: item, locale: locale) { launch = nil }
        }
    }

    private func title(_ key: String) -> String {
        switch key {
        case "white": return locale == .ja ? "臨時記号なし" : "No accidentals"
        case "black": return locale == .ja ? "臨時記号あり" : "With accidentals"
        default: return locale == .ja ? "混合" : "Mixed"
        }
    }
}

struct LongToneGame: View {
    let launch: LongToneLaunch
    let locale: AppLocale
    let close: () -> Void
    @State private var failed = false
    @State private var saving = false
    @State private var saveFailed = false
    @State private var saved = false
    @State private var playId = UUID()

    var body: some View {
        Group {
            if let url = launch.url, !failed {
                LongToneBrowser(url: url, onClose: { if !saving { close() } },
                                onFailure: { failed = true }, onResult: record)
            } else {
                VStack {
                    Text(locale == .ja ? "ゲームを読み込めませんでした" : "Could not load the game")
                    Button(locale == .ja ? "閉じる" : "Close", action: close)
                }
            }
        }
        .overlay {
            if saving {
                ZStack {
                    Color.black.opacity(0.35)
                    ProgressView().tint(.white)
                }
            }
        }
        .alert(locale == .ja ? "達成を保存できませんでした" : "Could not save progress",
               isPresented: $saveFailed) { Button("OK") {} }
        .onAppear { OrientationManager.shared.lock(.portrait) }
    }

    private func record(_ score: Int) {
        guard let target = launch.target, !launch.practice, !saving, !saved else { return }
        saving = true
        Task { @MainActor in
            defer { saving = false }
            let service = SupabaseService.shared
            await service.recordAssignmentAttempt(
                target: target, taskType: "training",
                outcome: score > 0 ? .cleared : .conditionFailed,
                score: score, metrics: ["miniGame": .string("balloon_long_tone")]
            )
            if score > 0 {
                do {
                    try await service.recordAssignmentProgress(
                        target: target, rank: "done", clearConditions: nil, playId: playId
                    )
                    saved = true
                } catch { saveFailed = true }
            }
        }
    }
}

private struct LongToneBrowser: UIViewRepresentable {
    let url: URL
    let onClose: () -> Void
    let onFailure: () -> Void
    let onResult: (Int) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.allowsInlineMediaPlayback = true
        config.userContentController.add(context.coordinator, name: "balloon")
        let view = WKWebView(frame: .zero, configuration: config)
        view.navigationDelegate = context.coordinator
        view.uiDelegate = context.coordinator
        view.scrollView.bounces = false
        view.load(URLRequest(url: url))
        return view
    }

    func updateUIView(_ view: WKWebView, context: Context) {
        context.coordinator.parent = self
    }

    static func dismantleUIView(_ view: WKWebView, coordinator: Coordinator) {
        view.configuration.userContentController.removeScriptMessageHandler(forName: "balloon")
        view.navigationDelegate = nil
        view.uiDelegate = nil
        view.stopLoading()
        view.setMicrophoneCaptureState(.none, completionHandler: nil)
    }

    @MainActor
    final class Coordinator: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
        var parent: LongToneBrowser
        private var submitted = Set<String>()
        init(_ parent: LongToneBrowser) { self.parent = parent }

        private func trusted(_ frame: WKFrameInfo) -> Bool {
            let origin = frame.securityOrigin
            return frame.isMainFrame && origin.protocol == "https" && origin.host == "jazzify.jp"
                && (origin.port == 0 || origin.port == 443)
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                     decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            let allowed = navigationAction.targetFrame?.isMainFrame == true
                && navigationAction.request.url == parent.url
            decisionHandler(allowed ? .allow : .cancel)
            if !allowed && navigationAction.targetFrame?.isMainFrame == true { parent.onFailure() }
        }

        func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                     decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
            guard navigationResponse.isForMainFrame,
                  let response = navigationResponse.response as? HTTPURLResponse,
                  response.url == parent.url, (200..<300).contains(response.statusCode) else {
                decisionHandler(.cancel)
                parent.onFailure()
                return
            }
            decisionHandler(.allow)
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!,
                     withError error: Error) { parent.onFailure() }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!,
                     withError error: Error) { parent.onFailure() }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { parent.onFailure() }

        func webView(_ webView: WKWebView, requestMediaCapturePermissionFor origin: WKSecurityOrigin,
                     initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                     decisionHandler: @escaping (WKPermissionDecision) -> Void) {
            decisionHandler(type == .microphone && trusted(frame) && webView.url == parent.url ? .prompt : .deny)
        }

        func userContentController(_ userContentController: WKUserContentController,
                                   didReceive message: WKScriptMessage) {
            guard trusted(message.frameInfo), message.webView?.url == parent.url,
                  let body = message.body as? [String: Any],
                  let type = body["type"] as? String else { return }
            switch type {
            case "balloon:close":
                parent.onClose()
            case "balloon:result":
                guard body["mode"] as? String == "challenge",
                      let score = body["score"] as? Int, score >= 0,
                      submitted.insert(body["playId"] as? String ?? "session").inserted else { return }
                parent.onResult(score)
            case "balloon:share":
                guard let text = body["text"] as? String else { return }
                var share = URLComponents(string: "https://twitter.com/intent/tweet")
                share?.queryItems = [URLQueryItem(name: "text", value: text)]
                if let url = share?.url { UIApplication.shared.open(url) }
            default: return
            }
        }
    }
}
