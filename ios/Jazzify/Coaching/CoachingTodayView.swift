import SwiftUI
import UIKit

struct CoachingTodayView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.scenePhase) private var scenePhase
    let onboardingReady: Bool
    @Binding var selectedDayId: UUID?
    @Binding var reportDrafts: [UUID: String]
    @Binding var appOnlyReports: Set<UUID>
    @Binding var includePracticeTasksReports: Set<UUID>
    @Binding var pendingExternalCelebration: CoachingStepCompletedNotificationPayload?
    let onOpenSlide: (CoachingSlideDeepLink?) -> Void

    init(
        onboardingReady: Bool = true,
        selectedDayId: Binding<UUID?>,
        reportDrafts: Binding<[UUID: String]>,
        appOnlyReports: Binding<Set<UUID>> = .constant([]),
        includePracticeTasksReports: Binding<Set<UUID>> = .constant([]),
        pendingExternalCelebration: Binding<CoachingStepCompletedNotificationPayload?> = .constant(nil),
        onOpenSlide: @escaping (CoachingSlideDeepLink?) -> Void
    ) {
        self.onboardingReady = onboardingReady
        self._selectedDayId = selectedDayId
        self._reportDrafts = reportDrafts
        self._appOnlyReports = appOnlyReports
        self._includePracticeTasksReports = includePracticeTasksReports
        self._pendingExternalCelebration = pendingExternalCelebration
        self.onOpenSlide = onOpenSlide
    }

    @State private var cycles: [CoachingCycleRow] = []
    @State private var allDays: [CoachingDayRow] = []
    @State private var tasks: [CoachingDayTaskRow] = []
    @State private var loading = true
    @State private var skipBusyTaskId: UUID?
    @State private var reportBusyId: UUID?
    @State private var diaryLinkedUserId: UUID?
    @State private var diaryDestination: CoachingDiaryDestination?
    @State private var discordLinking = false
    @State private var reportDiscordNotice: [UUID: String] = [:]
    @State private var alertMessage: String?
    @State private var webGameLaunch: CoachingWebGameLaunch?
    @State private var nativeLaunchTrigger: CoachingNativeLaunchTrigger?
    @State private var scheduleSheetPresented = false
    @State private var expandedCycleIds: Set<UUID> = []
    @State private var nowTick = Date()
    @State private var tabBarOverlap: CGFloat = 0

    @State private var reviewState: CoachingBlockReviewStateRow?
    @State private var reviewLoading = false
    @State private var reviewBusy = false
    @State private var reviewError: String?
    @State private var reviewScrollToken = 0

    @State private var celebrationItem: CoachingStepCelebrationItem?
    @State private var pendingGameCelebration: CoachingStepCompletedNotificationPayload?
    @State private var prefetchTask: Task<Void, Never>?
    @State private var reviewPrefetchTask: Task<Void, Never>?
    @State private var audioPrewarmTask: Task<Void, Never>?

    private let reviewAnchorId = "coaching_review_section_anchor"

    private var locale: AppLocale { appState.locale }

    private var userTodayIso: String {
        let timezone = CoachingPlanLayout.resolveCoachingTimezone(profile: appState.profile)
        return TrainingActivity.localDateKey(nowTick, timezone: timezone)
    }

    private var activeCycle: CoachingCycleRow? {
        cycles.first(where: { $0.status == "active" }) ?? cycles.last
    }

    private var activeCycleDayInputs: [CoachingDayProgressInput] {
        guard let activeCycle else { return [] }
        return dayInputs(for: activeCycle.id)
    }

    private var todayFocusDayId: UUID? {
        CoachingProgression.defaultFocusDayId(days: activeCycleDayInputs, userTodayIso: userTodayIso)
    }

    private var hasIncompleteCurrentLesson: Bool {
        guard let todayFocusDayId,
              let focus = allDays.first(where: { $0.id == todayFocusDayId }) else { return false }
        return !focus.isCompleted
    }

    private var selectedDay: CoachingDayRow? {
        guard let selectedDayId else { return nil }
        return allDays.first(where: { $0.id == selectedDayId })
    }

    private var selectedCycle: CoachingCycleRow? {
        if let selectedDay {
            return cycles.first(where: { $0.id == selectedDay.cycleId }) ?? activeCycle
        }
        return activeCycle
    }

    private var selectedCycleDayInputs: [CoachingDayProgressInput] {
        guard let selectedCycle else { return [] }
        return dayInputs(for: selectedCycle.id)
    }

    private var showReviewSection: Bool {
        CoachingProgression.blockAllReleasedStepsCompleted(
            days: selectedCycleDayInputs,
            userTodayIso: userTodayIso
        )
    }

    private var selectedDayLocked: Bool {
        guard let selectedDay else { return true }
        let cycleDays = dayInputs(for: selectedDay.cycleId)
        let input = CoachingDayProgressInput(
            id: selectedDay.id,
            dayNumber: selectedDay.dayNumber,
            scheduledDate: selectedDay.scheduledDate,
            isCompleted: selectedDay.isCompleted,
            completionStatus: selectedDay.completionStatus,
            clearSource: selectedDay.clearSource
        )
        return CoachingProgression.dayAccessState(day: input, days: cycleDays, userTodayIso: userTodayIso) == .locked
    }

    private var adjacentDays: CoachingAdjacentDaysResult {
        let cycleNumById = Dictionary(uniqueKeysWithValues: cycles.map { ($0.id, $0.cycleNumber) })
        let entries = allDays.map { day in
            CoachingDayNavigationEntry(
                id: day.id,
                cycleId: day.cycleId,
                cycleNumber: cycleNumById[day.cycleId] ?? 0,
                dayNumber: day.dayNumber,
                scheduledDate: day.scheduledDate,
                isCompleted: day.isCompleted
            )
        }
        return CoachingProgression.adjacentDays(
            entries: entries,
            selectedDayId: selectedDayId,
            userTodayIso: userTodayIso
        )
    }

    private var completionSummary: (completed: Int, total: Int) {
        let total = tasks.count
        let completed = tasks.filter(\.isCompleted).count
        return (completed, total)
    }

    private func dayInputs(for cycleId: UUID) -> [CoachingDayProgressInput] {
        allDays
            .filter { $0.cycleId == cycleId }
            .map {
                CoachingDayProgressInput(
                    id: $0.id,
                    dayNumber: $0.dayNumber,
                    scheduledDate: $0.scheduledDate,
                    isCompleted: $0.isCompleted,
                    completionStatus: $0.completionStatus,
                    clearSource: $0.clearSource
                )
            }
    }

    var body: some View {
        ScrollViewReader { proxy in
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let cycle = selectedCycle {
                        goalCard(cycle: cycle)
                    }
                    if showReviewSection {
                        reviewSectionCard
                            .id(reviewAnchorId)
                    }
                    if loading {
                        ProgressView()
                            .frame(maxWidth: .infinity)
                    } else if selectedDay == nil {
                        Text(L10n.t("plan.noAssignments", locale: locale, namespace: "coaching"))
                            .foregroundStyle(.secondary)
                    } else {
                        dayPracticeCard
                    }
                    Text(
                        L10n.t("plan.noteOpenFromPlan", locale: locale, namespace: "coaching")
                    )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                    .padding(.horizontal, 2)
                }
                .padding()
            }
            // Shorten the viewport rather than adding a spacer inside the scrolling content.
            .clipped()
            .padding(.bottom, tabBarOverlap)
            .background {
                CoachingTabBarOverlapReader(overlap: $tabBarOverlap)
                    .allowsHitTesting(false)
                    .accessibilityHidden(true)
            }
            .onChange(of: reviewScrollToken) { _ in
                if showReviewSection {
                    withAnimation {
                        proxy.scrollTo(reviewAnchorId, anchor: .top)
                    }
                }
            }
        }
        .task(id: appState.profile?.id) {
            diaryLinkedUserId = nil
            diaryDestination = nil
            reportDiscordNotice = [:]
            guard let userId = appState.profile?.id else { return }
            let destination = await SupabaseService.shared.fetchCoachingDiaryDestination()
            guard !Task.isCancelled, appState.profile?.id == userId else { return }
            diaryLinkedUserId = userId
            diaryDestination = destination
        }
        .task(id: onboardingReady) {
            guard onboardingReady else { return }
            nowTick = Date()
            await reloadStructure()
        }
        .task(id: reviewLoadKey) {
            guard onboardingReady else { return }
            if showReviewSection, let cycleId = selectedCycle?.id {
                await reloadReview(cycleId: cycleId)
            } else {
                reviewState = nil
                reviewError = nil
            }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .active {
                nowTick = Date()
            }
        }
        .onChange(of: userTodayIso) { _ in
            guard onboardingReady else { return }
            Task { await reloadStructure() }
        }
        .onReceive(NotificationCenter.default.publisher(for: .coachingStepJustCompleted)) { note in
            if let payload = note.object as? CoachingStepCompletedNotificationPayload {
                pendingGameCelebration = payload
            }
        }
        .onChange(of: pendingExternalCelebration?.dayId) { _ in
            guard pendingExternalCelebration != nil else { return }
            Task { await reloadStructure() }
        }
        .sheet(isPresented: $scheduleSheetPresented) {
            scheduleSheet
        }
        .sheet(item: $celebrationItem) { item in
            CoachingStepCelebrationSheet(
                stepNumber: item.stepNumber,
                completionStatus: item.completionStatus,
                locale: locale,
                onFinish: {
                    celebrationItem = nil
                },
                onContinuePractice: {
                    handleContinuePractice(from: item)
                }
            )
        }
        .alert(
            L10n.t("common.notice", locale: locale, namespace: "coaching"),
            isPresented: Binding(
                get: { alertMessage != nil },
                set: { if !$0 { alertMessage = nil } }
            )
        ) {
            Button("OK", role: .cancel) { alertMessage = nil }
        } message: {
            Text(alertMessage ?? "")
        }
        .fullScreenCover(item: $webGameLaunch) { launch in
            GameWebView(
                mode: .webPage(hash: launch.hash),
                locale: locale,
                onClose: {
                    webGameLaunch = nil
                    Task { await reloadAfterGameDismiss() }
                }
            )
            .environmentObject(appState)
        }
        .coachingNativeTaskLaunch(trigger: $nativeLaunchTrigger, locale: locale) {
            Task { await reloadAfterGameDismiss() }
        }
    }

    private var reviewLoadKey: String {
        "\(onboardingReady)|\(showReviewSection)|\(selectedCycle?.id.uuidString ?? "none")|\(allDays.filter(\.isCompleted).count)"
    }

    private var scheduleSheet: some View {
        NavigationStack {
            ScrollView {
                CoachingBlockScheduleView(
                    cycles: cycles,
                    allDays: allDays,
                    userTodayIso: userTodayIso,
                    expandedCycleIds: $expandedCycleIds,
                    selectedDayId: selectedDayId,
                    currentLessonDayId: todayFocusDayId,
                    locale: locale,
                    onSelectDay: { dayId in
                        guard canSelectDay(dayId: dayId) else { return }
                        selectedDayId = dayId
                        scheduleSheetPresented = false
                        Task { await reloadTasks() }
                    }
                )
                .padding()
            }
            .background(Color(hex: "0f172a").ignoresSafeArea())
            .navigationTitle(L10n.t("schedule.title", locale: locale, namespace: "coaching"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(L10n.t("common.close", locale: locale, namespace: "coaching")) {
                        scheduleSheetPresented = false
                    }
                }
            }
        }
        .presentationDetents([.large])
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
    }

    @ViewBuilder
    private func goalCard(cycle: CoachingCycleRow) -> some View {
        let goal = locale != .ja && !cycle.goalSummaryEn.isEmpty
            ? cycle.goalSummaryEn
            : cycle.goalSummary
        let stepProgress = CoachingPlanLayout.blockStepProgress(
            days: dayInputs(for: cycle.id),
            userTodayIso: userTodayIso
        )
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text(L10n.t("schedule.blockNumber", locale: locale, namespace: "coaching", params: ["number": String(cycle.cycleNumber)]))
                    .font(.caption.bold())
                    .foregroundStyle(.secondary)
                Spacer()
                Text(CoachingPlanLayout.blockStepProgressLabel(stepProgress, locale: locale))
                    .font(.caption.bold())
                    .foregroundStyle(Color(hex: "6ee7b7"))
            }
            Text(L10n.t("schedule.blockGoal", locale: locale, namespace: "coaching"))
                .font(.caption2.bold())
                .foregroundStyle(.secondary)
                .textCase(.uppercase)
            Text(goal)
                .font(.title3.bold())
            Button {
                scheduleSheetPresented = true
            } label: {
                HStack {
                    Label(
                        L10n.t("schedule.viewBlocksAndSteps", locale: locale, namespace: "coaching"),
                        systemImage: "list.number"
                    )
                    Spacer()
                    Image(systemName: "chevron.down")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                .font(.subheadline.bold())
                .padding(.horizontal, 12)
                .padding(.vertical, 10)
                .background(Color.white.opacity(0.06))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.12), lineWidth: 1)
                )
            }
            .buttonStyle(.plain)
        }
        .padding(14)
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var reviewSectionCard: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "arrow.clockwise.circle.fill")
                    .foregroundStyle(Color(hex: "c4b5fd"))
                Text(L10n.t("review.title", locale: locale, namespace: "coaching"))
                    .font(.headline.bold())
            }

            if let reviewError {
                Text(reviewError)
                    .font(.caption)
                    .foregroundStyle(.red)
            }

            if reviewLoading {
                HStack(spacing: 8) {
                    ProgressView()
                        .scaleEffect(0.85)
                    Text(L10n.t("review.preparing", locale: locale, namespace: "coaching"))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                }
            } else if let item = reviewState?.currentItem {
                let itemTitle = item.localizedTitle(locale)
                let typeLabel = taskTypeLabel(item.taskType)
                let targetRankBadge = CoachingTargetRank.badgeText(
                    targetRank: CoachingTargetRank.resolve(
                        taskType: item.taskType,
                        clearConditions: item.clearConditions,
                        launchConfig: item.launchConfig,
                        earTrainingMode: item.earTrainingMode,
                        resolvedTargetRank: item.resolvedTargetRank
                    ),
                    locale: locale
                )
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(spacing: 6) {
                            Text(itemTitle)
                                .font(.subheadline.bold())
                                .foregroundStyle(.primary)
                                .multilineTextAlignment(.leading)
                            Text(typeLabel)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        if let targetRankBadge {
                            Text(targetRankBadge)
                                .font(.caption2.bold())
                                .foregroundStyle(Color(hex: "fde68a"))
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(Color.orange.opacity(0.18))
                                .clipShape(Capsule())
                                .overlay(
                                    Capsule()
                                        .stroke(Color.orange.opacity(0.45), lineWidth: 1)
                                )
                        }
                    }
                    HStack(spacing: 10) {
                        Button {
                            launchReviewItem(item)
                        } label: {
                            Label(
                                L10n.t("review.play", locale: locale, namespace: "coaching"),
                                systemImage: "play.fill"
                            )
                            .font(.subheadline.bold())
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(hex: "7c3aed"))
                        .disabled(reviewBusy)

                        Button(
                            reviewBusy
                                ? "…"
                                : (L10n.t("review.skip", locale: locale, namespace: "coaching"))
                        ) {
                            Task { await skipReviewItem(item) }
                        }
                        .buttonStyle(.bordered)
                        .font(.subheadline)
                        .disabled(reviewBusy)
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.05))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.1), lineWidth: 1)
                )
            } else {
                Text(
                    L10n.t("review.empty", locale: locale, namespace: "coaching")
                )
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: "4c1d95").opacity(0.24))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color(hex: "a78bfa").opacity(0.5), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var dayPracticeCard: some View {
        if let day = selectedDay {
            dayPracticeContent(day)
        }
    }

    @ViewBuilder
    private func dayPracticeContent(_ day: CoachingDayRow) -> some View {
        let isViewingCurrent = day.id == todayFocusDayId
        let dayTitle = day.localizedTitle(locale)
        let message = day.localizedCoachMessage(locale)
        let sortedTasks = tasks.sorted { $0.orderIndex < $1.orderIndex }
        let stepStatus = CoachingProgression.resolveDayCompletionStatus(
            isCompleted: day.isCompleted,
            completionStatus: day.completionStatus,
            clearSource: day.clearSource
        )

        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .top) {
                VStack(alignment: .leading, spacing: 4) {
                    HStack(spacing: 6) {
                        Text(CoachingPlanLayout.stepProgressLabel(day.dayNumber))
                            .font(.caption.bold())
                            .foregroundStyle(.secondary)
                        if stepStatus == .full {
                            Text("○ " + L10n.t("schedule.cleared", locale: locale, namespace: "coaching"))
                                .font(.caption2.bold())
                                .foregroundStyle(Color(hex: "6ee7b7"))
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(Color.green.opacity(0.18))
                                .clipShape(Capsule())
                        } else if stepStatus == .partial {
                            Text("△ " + L10n.t("schedule.partial", locale: locale, namespace: "coaching"))
                                .font(.caption2.bold())
                                .foregroundStyle(Color(hex: "fde68a"))
                                .padding(.horizontal, 7)
                                .padding(.vertical, 2)
                                .background(Color.orange.opacity(0.18))
                                .clipShape(Capsule())
                        }
                    }
                    Text(CoachingPlanLayout.practiceSectionHeading(dayNumber: day.dayNumber, locale: locale))
                        .font(.headline.bold())
                }
                Spacer(minLength: 8)
                VStack(alignment: .trailing, spacing: 6) {
                    if !isViewingCurrent && hasIncompleteCurrentLesson {
                        Button {
                            returnToCurrentStep()
                        } label: {
                            Text(L10n.t("plan.backToCurrentStep", locale: locale, namespace: "coaching"))
                                .font(.caption.bold())
                                .foregroundStyle(Color(hex: "c4b5fd"))
                        }
                    }
                    Text(completionCountLabel)
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "6ee7b7"))
                }
            }

            if !dayTitle.isEmpty {
                Text("\(L10n.t("plan.themePrefix", locale: locale, namespace: "coaching"))\(dayTitle)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            if !message.isEmpty {
                ExternalHttpsText(text: message)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }

            ForEach(sortedTasks) { task in
                if task.taskType == "text_report" {
                    textReportRow(task)
                } else {
                    uniformTaskRow(task)
                }
            }

            Divider().background(Color.white.opacity(0.12))
            dayPrevNextFooter
        }
        .padding(14)
        .background(Color.white.opacity(0.06))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var dayPrevNextFooter: some View {
        let prevTarget = adjacentDays.prev.flatMap { $0.locked ? nil : $0 }
        let nextTarget = adjacentDays.next.flatMap { $0.locked ? nil : $0 }
        HStack(spacing: 10) {
            Button {
                if let prev = prevTarget {
                    selectDay(prev.id)
                }
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: "chevron.left")
                        .font(.caption2)
                    if let prev = prevTarget {
                        Text(
                            L10n.t("plan.prevStepWithLabel", locale: locale, namespace: "coaching", params: ["step": CoachingPlanLayout.stepLabel(prev.dayNumber)])
                        )
                    } else {
                        Text(L10n.t("plan.prevStep", locale: locale, namespace: "coaching"))
                    }
                }
                .font(.caption.bold())
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Color.white.opacity(prevTarget == nil ? 0.03 : 0.08))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(prevTarget == nil)
            .opacity(prevTarget == nil ? 0.45 : 1)

            Spacer()

            Button {
                if let next = nextTarget {
                    selectDay(next.id)
                }
            } label: {
                HStack(spacing: 4) {
                    if let next = nextTarget {
                        Text(
                            L10n.t("plan.nextStepWithLabel", locale: locale, namespace: "coaching", params: ["step": CoachingPlanLayout.stepLabel(next.dayNumber)])
                        )
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    } else if let lockedNext = adjacentDays.next {
                        Text(
                            L10n.t("plan.nextStepWithLabel", locale: locale, namespace: "coaching", params: ["step": CoachingPlanLayout.stepLabel(lockedNext.dayNumber)])
                        )
                        Image(systemName: "lock.fill")
                            .font(.caption2)
                    } else {
                        Text(L10n.t("plan.nextStep", locale: locale, namespace: "coaching"))
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                    }
                }
                .font(.caption.bold())
                .padding(.horizontal, 10)
                .padding(.vertical, 8)
                .background(Color.white.opacity(nextTarget == nil ? 0.03 : 0.08))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(nextTarget == nil)
            .opacity(nextTarget == nil ? 0.45 : 1)
        }
    }

    private func taskActionLabel(task: CoachingDayTaskRow, status: CoachingCompletionStatus) -> String {
        switch status {
        case .full:
            return L10n.t("review.title", locale: locale, namespace: "coaching")
        case .partial:
            return L10n.t("plan.actionRetry", locale: locale, namespace: "coaching")
        case .incomplete:
            if task.taskType == "slide" {
                return L10n.t("plan.actionOpen", locale: locale, namespace: "coaching")
            }
            return L10n.t("plan.actionStart", locale: locale, namespace: "coaching")
        }
    }

    private func taskActionColor(status: CoachingCompletionStatus) -> Color {
        switch status {
        case .full: return .secondary
        case .partial: return Color(hex: "fde68a")
        case .incomplete: return Color(hex: "c4b5fd")
        }
    }

    private func taskRowBackground(status: CoachingCompletionStatus) -> Color {
        switch status {
        case .partial: return Color.orange.opacity(0.08)
        case .full: return Color.white.opacity(0.04)
        case .incomplete: return Color.white.opacity(0.07)
        }
    }

    private func taskRowBorderColor(status: CoachingCompletionStatus) -> Color {
        switch status {
        case .full: return Color.green.opacity(0.28)
        case .partial: return Color.orange.opacity(0.45)
        case .incomplete: return Color.white.opacity(0.16)
        }
    }

    @ViewBuilder
    private func taskStatusIndicator(_ status: CoachingCompletionStatus) -> some View {
        switch status {
        case .full:
            Text("○")
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "34d399"))
                .frame(width: 18)
        case .partial:
            Text("△")
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "fcd34d"))
                .frame(width: 18)
        case .incomplete:
            Circle()
                .stroke(Color(hex: "a78bfa"), lineWidth: 1.5)
                .frame(width: 14, height: 14)
                .frame(width: 18)
        }
    }

    @ViewBuilder
    private func taskRowBadges(
        task: CoachingDayTaskRow,
        status: CoachingCompletionStatus,
        targetRankBadge: String?
    ) -> some View {
        if status == .partial || targetRankBadge != nil {
            HStack(spacing: 6) {
                if status == .partial {
                    let badgeLabel: String = {
                        if task.clearSource == "partial" {
                            return L10n.t("schedule.partial", locale: locale, namespace: "coaching")
                        }
                        return L10n.t("schedule.skipped", locale: locale, namespace: "coaching")
                    }()
                    Text(badgeLabel)
                        .font(.caption2.bold())
                        .foregroundStyle(Color(hex: "fde68a"))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Color.orange.opacity(0.18))
                        .clipShape(Capsule())
                }
                if let targetRankBadge {
                    Text(targetRankBadge)
                        .font(.caption2.bold())
                        .foregroundStyle(Color(hex: "fde68a"))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2)
                        .background(Color.orange.opacity(0.18))
                        .clipShape(Capsule())
                        .overlay(
                            Capsule()
                                .stroke(Color.orange.opacity(0.45), lineWidth: 1)
                        )
                }
            }
        }
    }

    private func uniformTaskRow(_ task: CoachingDayTaskRow) -> some View {
        let title = CoachingPlanLayout.taskDisplayTitle(task, locale: locale)
        let desc = task.localizedDescription(locale)
        let typeLabel = taskTypeLabel(task.taskType)
        let taskStatus = CoachingProgression.resolveTaskCompletionStatus(
            isCompleted: task.isCompleted,
            clearSource: task.clearSource
        )
        let targetRankBadge = CoachingTargetRank.badgeText(
            targetRank: CoachingTargetRank.resolve(
                taskType: task.taskType,
                clearConditions: task.clearConditions,
                launchConfig: task.launchConfig,
                earTrainingMode: task.earTrainingMode,
                goalSetRankSummary: task.goalSetTargetRankSummary
            ),
            locale: locale
        )
        let actionLabel = taskActionLabel(task: task, status: taskStatus)
        let showSkip = !selectedDayLocked && CoachingPlanLayout.canSkipDayTask(task)
        let skipLabel: String = {
            if skipBusyTaskId == task.id {
                return L10n.t("plan.skipping", locale: locale, namespace: "coaching")
            }
            return L10n.t("plan.skipTask", locale: locale, namespace: "coaching")
        }()

        return VStack(alignment: .trailing, spacing: 6) {
            Button {
                startTask(task)
            } label: {
                HStack(spacing: 10) {
                    taskStatusIndicator(taskStatus)
                    VStack(alignment: .leading, spacing: 3) {
                        HStack(spacing: 6) {
                            Text(title)
                                .font(.subheadline.weight(.medium))
                                .foregroundStyle(.primary)
                                .multilineTextAlignment(.leading)
                            Text(typeLabel)
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                        }
                        taskRowBadges(task: task, status: taskStatus, targetRankBadge: targetRankBadge)
                        if taskStatus != .full && !desc.isEmpty {
                            Text(desc)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                                .lineLimit(2)
                                .multilineTextAlignment(.leading)
                        }
                    }
                    Spacer(minLength: 6)
                    if !selectedDayLocked {
                        HStack(spacing: 2) {
                            Text(actionLabel)
                            Image(systemName: "chevron.right")
                                .font(.caption2)
                        }
                        .font(.caption.bold())
                        .foregroundStyle(taskActionColor(status: taskStatus))
                    }
                }
                .padding(.vertical, 10)
                .padding(.horizontal, 12)
                .background(taskRowBackground(status: taskStatus))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(taskRowBorderColor(status: taskStatus), lineWidth: 1)
                )
            }
            .buttonStyle(.plain)
            .disabled(selectedDayLocked)

            if showSkip {
                Button {
                    Task { await skipTask(task) }
                } label: {
                    Text(skipLabel)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .underline()
                }
                .buttonStyle(.plain)
                .disabled(skipBusyTaskId != nil)
                .padding(.trailing, 4)
            }
        }
    }

    private var reportPracticeTaskLabels: [String] {
        tasks.sorted { $0.orderIndex < $1.orderIndex }
            .filter { $0.taskType != "text_report" }
            .map { CoachingPlanLayout.taskDisplayTitle($0, locale: locale).trimmingCharacters(in: .whitespacesAndNewlines) }
            .filter { !$0.isEmpty }
    }

    @ViewBuilder
    private var reportPracticeTaskNames: some View {
        let names = reportPracticeTaskLabels
        if !names.isEmpty {
            VStack(alignment: .leading, spacing: 3) {
                Text(L10n.t("report.practiceTasksHeading", locale: locale, namespace: "coaching")).bold()
                ForEach(names.indices, id: \.self) { index in
                    Text("• " + names[index])
                }
            }
            .font(.caption)
            .foregroundStyle(.secondary)
        }
    }

    @ViewBuilder
    private func textReportRow(_ task: CoachingDayTaskRow) -> some View {
        let label = L10n.t("report.label", locale: locale, namespace: "coaching")
        if task.isCompleted {
            VStack(alignment: .leading, spacing: 6) {
                HStack {
                    Text("○")
                        .font(.subheadline.bold())
                        .foregroundStyle(Color(hex: "34d399"))
                    Text(label)
                        .font(.subheadline)
                    Spacer()
                    if task.completionNote.isEmpty {
                        Text(L10n.t("report.notEntered", locale: locale, namespace: "coaching"))
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                reportPracticeTaskNames
                if !task.completionNote.isEmpty {
                    Text(task.completionNote)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                        .padding(.leading, 22)
                }
                if let notice = reportDiscordNotice[task.id] {
                    Text(notice).font(.caption).foregroundStyle(.secondary)
                }
            }
            .padding(10)
            .background(Color.white.opacity(0.04))
            .clipShape(RoundedRectangle(cornerRadius: 10))
        } else {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(label).font(.subheadline.bold())
                    Spacer()
                    Text(
                        task.launchConfig["requireNote"]?.boolValue == true
                            ? (L10n.t("report.required", locale: locale, namespace: "coaching"))
                            : (L10n.t("report.optional", locale: locale, namespace: "coaching"))
                    )
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
                reportPracticeTaskNames
                let placeholder = CoachingPlanLayout.practiceNotePlaceholder(locale: locale)
                TextField(
                    placeholder,
                    text: Binding(
                        get: { reportDrafts[task.id] ?? "" },
                        set: { reportDrafts[task.id] = $0 }
                    ),
                    prompt: Text(placeholder).foregroundColor(Color(hex: "cbd5e1")),
                    axis: .vertical
                )
                .lineLimit(3...5)
                .textFieldStyle(.plain)
                .foregroundStyle(Color(hex: "f8fafc"))
                .tint(Color(hex: "c4b5fd"))
                .padding(.horizontal, 9)
                .padding(.vertical, 7)
                .background(Color(hex: "1e293b"), in: RoundedRectangle(cornerRadius: 8))
                .overlay {
                    RoundedRectangle(cornerRadius: 8)
                        .strokeBorder(Color(hex: "94a3b8"))
                        .allowsHitTesting(false)
                }
                if let destination = diaryDestination, diaryLinkedUserId == appState.profile?.id {
                    Toggle(isOn: Binding(
                        get: { !appOnlyReports.contains(task.id) },
                        set: {
                            if $0 { appOnlyReports.remove(task.id) }
                            else { appOnlyReports.insert(task.id) }
                        }
                    )) {
                        Text(L10n.t("report.shareDiscord", locale: locale, namespace: "coaching", params: ["channel": "#\(destination.channelName)"]))
                            .font(.caption)
                            .foregroundStyle(Color(hex: "f1f5f9"))
                    }
                    .disabled(reportBusyId != nil || selectedDayLocked)
                    if !appOnlyReports.contains(task.id), !reportPracticeTaskLabels.isEmpty {
                        Toggle(isOn: Binding(
                            get: { includePracticeTasksReports.contains(task.id) },
                            set: {
                                if $0 { includePracticeTasksReports.insert(task.id) }
                                else { includePracticeTasksReports.remove(task.id) }
                            }
                        )) {
                            Text(L10n.t("report.sharePracticeTasks", locale: locale, namespace: "coaching"))
                                .font(.caption)
                                .foregroundStyle(Color(hex: "f1f5f9"))
                        }
                        .padding(.leading, 12)
                        .disabled(reportBusyId != nil || selectedDayLocked)
                    }
                } else if diaryLinkedUserId == appState.profile?.id {
                    Button {
                        Task { await connectDiscord() }
                    } label: {
                        Text(
                            discordLinking
                                ? L10n.t("report.connectingDiscord", locale: locale, namespace: "coaching")
                                : L10n.t("report.connectDiscord", locale: locale, namespace: "coaching")
                        )
                        .font(.caption.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 8)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(hex: "4f46e5"))
                    .disabled(discordLinking || reportBusyId != nil || selectedDayLocked)
                }
                Button(
                    reportBusyId == task.id
                        ? (L10n.t("report.submitting", locale: locale, namespace: "coaching"))
                        : (L10n.t("report.submit", locale: locale, namespace: "coaching"))
                ) {
                    Task { await submitTextReport(task) }
                }
                .buttonStyle(.borderedProminent)
                .tint(Color(hex: "7c3aed"))
                .disabled(reportBusyId != nil || selectedDayLocked)
            }
            .padding(10)
            .background(Color.white.opacity(0.04))
            .clipShape(RoundedRectangle(cornerRadius: 10))
        }
    }

    private var completionCountLabel: String {
        let summary = completionSummary
        if locale == .ja {
            return L10n.t("plan.completionCount", locale: locale, namespace: "coaching", params: ["completed": String(summary.completed), "total": String(summary.total)])
        }
        return "\(summary.completed) / \(summary.total) done"
    }

    private func selectDay(_ dayId: UUID) {
        guard canSelectDay(dayId: dayId) else { return }
        selectedDayId = dayId
        Task { await reloadTasks() }
    }

    private func returnToCurrentStep() {
        guard let focusId = todayFocusDayId else { return }
        selectedDayId = focusId
        Task { await reloadTasks() }
    }

    private func taskTypeLabel(_ type: String) -> String {
        switch type {
        case "slide": return L10n.t("taskType.slide", locale: locale, namespace: "coaching")
        case "text_report": return L10n.t("taskType.text_report", locale: locale, namespace: "coaching")
        case "defense": return L10n.t("taskType.defense", locale: locale, namespace: "coaching")
        case "ear_training": return L10n.t("taskType.ear_training", locale: locale, namespace: "coaching")
        case "survival": return L10n.t("taskType.survival", locale: locale, namespace: "coaching")
        case "training": return L10n.t("taskType.training", locale: locale, namespace: "coaching")
        case "training_goal_set": return L10n.t("taskType.training_goal_set", locale: locale, namespace: "coaching")
        case "balloon_rush": return L10n.t("taskType.balloon_rush", locale: locale, namespace: "coaching")
        case "video_lesson": return L10n.t("taskType.video_lesson", locale: locale, namespace: "coaching")
        case "fantasy": return L10n.t("taskType.fantasy", locale: locale, namespace: "coaching")
        case "input_tutorial": return L10n.t("taskType.input_tutorial", locale: locale, namespace: "coaching")
        default: return type
        }
    }

    private func startTask(_ task: CoachingDayTaskRow) {
        if task.taskType == "slide" {
            if let slideId = task.slideId {
                onOpenSlide(CoachingSlideDeepLink(slideId: slideId, coachingTaskId: task.id))
            } else {
                onOpenSlide(nil)
            }
            return
        }
        if task.taskType == "fantasy" {
            guard let hash = CoachingTaskLaunch.webGameHash(for: task) else {
                alertMessage = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
                return
            }
            webGameLaunch = CoachingWebGameLaunch(hash: hash)
            return
        }
        if CoachingTaskLaunch.supportsNativeLaunch(task.taskType) {
            nativeLaunchTrigger = CoachingNativeLaunchTrigger(id: UUID(), task: task)
            return
        }
        guard let hash = CoachingTaskLaunch.webGameHash(for: task) else {
            alertMessage = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
            return
        }
        webGameLaunch = CoachingWebGameLaunch(hash: hash)
    }

    private func launchReviewItem(_ item: CoachingReviewItemRow) {
        guard let cycleId = selectedCycle?.id, let userId = appState.profile?.id else { return }
        if item.taskType == "fantasy" {
            guard let hash = CoachingTaskLaunch.webGameHash(for: item, cycleId: cycleId, userId: userId) else {
                alertMessage = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
                return
            }
            webGameLaunch = CoachingWebGameLaunch(hash: hash)
            return
        }
        if CoachingTaskLaunch.supportsNativeLaunch(item.taskType) {
            let virtualTask = CoachingTaskLaunch.virtualTaskRow(from: item, cycleId: cycleId, userId: userId)
            nativeLaunchTrigger = CoachingNativeLaunchTrigger(
                id: UUID(),
                task: virtualTask,
                clearTargetOverride: .coachingReviewItem(cycleId: cycleId, itemKey: item.itemKey)
            )
            return
        }
        guard let hash = CoachingTaskLaunch.webGameHash(for: item, cycleId: cycleId, userId: userId) else {
            alertMessage = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
            return
        }
        webGameLaunch = CoachingWebGameLaunch(hash: hash)
    }

    @MainActor
    private func skipReviewItem(_ item: CoachingReviewItemRow) async {
        guard let cycleId = selectedCycle?.id else { return }
        reviewBusy = true
        reviewError = nil
        defer { reviewBusy = false }
        do {
            let result = try await SupabaseService.shared.advanceCoachingReviewItem(
                cycleId: cycleId,
                expectedItemKey: item.itemKey,
                action: "skip"
            )
            if let nextState = result.state {
                reviewState = nextState
            } else {
                await reloadReview(cycleId: cycleId)
            }
        } catch {
            reviewError = L10n.t("review.skipFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func skipTask(_ task: CoachingDayTaskRow) async {
        skipBusyTaskId = task.id
        defer { skipBusyTaskId = nil }
        do {
            let result = try await SupabaseService.shared.skipCoachingDayTask(taskId: task.id)
            await reloadStructure()
            if result.dayJustCompleted, let dayId = result.dayId {
                presentCelebrationIfFound(
                    dayId: dayId,
                    status: CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? "partial") ?? .partial
                )
            }
        } catch {
            alertMessage = L10n.t("plan.skipFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func connectDiscord() async {
        guard !discordLinking, let userId = appState.profile?.id else { return }
        discordLinking = true
        defer { discordLinking = false }
        do {
            let authorizeUrl = try await SupabaseService.shared.startDiscordLink(locale: locale)
            let status = await DiscordOAuthAuthenticator().authenticate(url: authorizeUrl)
            guard status == .joined, appState.profile?.id == userId else { return }
            diaryDestination = await SupabaseService.shared.fetchCoachingDiaryDestination()
            diaryLinkedUserId = userId
        } catch {
            alertMessage = L10n.t("discord.startFailed", locale: locale, namespace: "community")
        }
    }

    @MainActor
    private func submitTextReport(_ task: CoachingDayTaskRow) async {
        guard reportBusyId == nil else { return }
        let shareDestination = diaryLinkedUserId == appState.profile?.id && !appOnlyReports.contains(task.id)
            ? diaryDestination : nil
        let includePracticeTasks = includePracticeTasksReports.contains(task.id) && !reportPracticeTaskLabels.isEmpty
        let note = (reportDrafts[task.id] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        if task.launchConfig["requireNote"]?.boolValue == true && note.isEmpty {
            alertMessage = L10n.t("report.requireNoteError", locale: locale, namespace: "coaching")
            return
        }
        reportBusyId = task.id
        defer { reportBusyId = nil }
        do {
            let result = try await SupabaseService.shared.recordCoachingDayTaskClear(
                taskId: task.id,
                rank: "done",
                note: note.isEmpty ? nil : note
            )
            reportDrafts[task.id] = ""
            if let destination = shareDestination, !note.isEmpty || includePracticeTasks {
                let status = await SupabaseService.shared.shareCoachingPracticeNote(taskId: task.id, note: note, destination: destination, includePracticeTasks: includePracticeTasks)
                switch status {
                case .posted:
                    reportDiscordNotice[task.id] = L10n.t("report.savedAndPosted", locale: locale, namespace: "coaching")
                case .notPosted:
                    reportDiscordNotice[task.id] = L10n.t("report.savedNotPosted", locale: locale, namespace: "coaching")
                case .unconfirmed:
                    reportDiscordNotice[task.id] = L10n.t("report.savedUnconfirmed", locale: locale, namespace: "coaching")
                }
            }
            await reloadStructure()
            if result.dayJustCompleted, let dayId = result.dayId {
                presentCelebrationIfFound(
                    dayId: dayId,
                    status: CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? "full") ?? .full
                )
            }
        } catch {
            alertMessage = L10n.t("report.submitFailed", locale: locale, namespace: "coaching")
        }
    }

    private func presentCelebrationIfFound(dayId: UUID, status: CoachingCompletionStatus) {
        guard let day = allDays.first(where: { $0.id == dayId }) else { return }
        selectedDayId = day.id
        celebrationItem = CoachingStepCelebrationItem(
            dayId: day.id,
            cycleId: day.cycleId,
            stepNumber: day.dayNumber,
            completionStatus: status
        )
    }

    private func handleContinuePractice(from item: CoachingStepCelebrationItem) {
        let cycleDays = dayInputs(for: item.cycleId)
        let action = CoachingProgression.selectNextPracticeAction(
            days: cycleDays,
            userTodayIso: userTodayIso
        )
        celebrationItem = nil
        switch action {
        case let .step(dayId, _):
            selectedDayId = dayId
            Task { await reloadTasks() }
        case .review:
            Task {
                await reloadReview(cycleId: item.cycleId)
                reviewScrollToken += 1
            }
        }
    }

    private func canSelectDay(dayId: UUID) -> Bool {
        guard let day = allDays.first(where: { $0.id == dayId }) else { return false }
        let progress = dayInputs(for: day.cycleId)
        let input = CoachingDayProgressInput(
            id: day.id,
            dayNumber: day.dayNumber,
            scheduledDate: day.scheduledDate,
            isCompleted: day.isCompleted,
            completionStatus: day.completionStatus,
            clearSource: day.clearSource
        )
        return CoachingProgression.dayAccessState(day: input, days: progress, userTodayIso: userTodayIso) != .locked
    }

    @MainActor
    private func reloadAfterGameDismiss() async {
        await reloadStructure()
        if showReviewSection, let cycleId = selectedCycle?.id {
            await reloadReview(cycleId: cycleId)
        }
    }

    @MainActor
    private func reloadStructure() async {
        loading = true
        defer { loading = false }
        guard let userId = appState.profile?.id else { return }
        do {
            cycles = try await SupabaseService.shared.fetchCoachingCycles(userId: userId)
            allDays = try await SupabaseService.shared.fetchAllCoachingDays(userId: userId)
            if let active = activeCycle, expandedCycleIds.isEmpty {
                expandedCycleIds = [active.id]
            }
            if selectedDayId == nil || !allDays.contains(where: { $0.id == selectedDayId }) {
                selectedDayId = CoachingProgression.defaultFocusDayId(
                    days: activeCycleDayInputs,
                    userTodayIso: userTodayIso
                )
            }
            await reloadTasks()

            if let pending = pendingGameCelebration {
                pendingGameCelebration = nil
                presentCelebrationIfFound(dayId: pending.dayId, status: pending.completionStatus)
            } else if let external = pendingExternalCelebration {
                pendingExternalCelebration = nil
                presentCelebrationIfFound(dayId: external.dayId, status: external.completionStatus)
            }
        } catch {
            alertMessage = L10n.t("common.loadError", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func reloadTasks() async {
        guard let userId = appState.profile?.id, let dayId = selectedDayId else {
            tasks = []
            return
        }
        tasks = (try? await SupabaseService.shared.fetchCoachingDayTasks(dayId: dayId, userId: userId)) ?? []
        prefetchTodayTasksResources(tasks)
    }

    @MainActor
    private func reloadReview(cycleId: UUID) async {
        reviewLoading = true
        reviewError = nil
        defer { reviewLoading = false }
        do {
            reviewState = try await SupabaseService.shared.getOrInitCoachingReviewState(cycleId: cycleId)
            if let item = reviewState?.currentItem,
               let userId = appState.profile?.id {
                let virtualTask = CoachingTaskLaunch.virtualTaskRow(from: item, cycleId: cycleId, userId: userId)
                reviewPrefetchTask?.cancel()
                reviewPrefetchTask = Task {
                    await prefetchCoachingTasks([virtualTask])
                }
            }
        } catch {
            reviewState = nil
            reviewError = L10n.t("review.loadFailed", locale: locale, namespace: "coaching")
        }
    }

    private func prefetchTodayTasksResources(_ loadedTasks: [CoachingDayTaskRow]) {
        if audioPrewarmTask == nil {
            audioPrewarmTask = Task { @MainActor in
                try? await Task.sleep(nanoseconds: 100_000_000)
                guard !Task.isCancelled else { return }
                SurvivalGameAudio.shared.prewarmIfNeeded()
                NoteInputManager.shared.prewarmVoiceKernelIfNeeded()
            }
        }
        prefetchTask?.cancel()
        prefetchTask = Task {
            await prefetchCoachingTasks(loadedTasks)
        }
    }

    private func prefetchCoachingTasks(_ taskRows: [CoachingDayTaskRow]) async {
        guard !taskRows.isEmpty, !Task.isCancelled else { return }

        let earStageIds = Array(Set(taskRows.compactMap { task -> UUID? in
            guard task.taskType == "ear_training" else { return nil }
            return CoachingTaskLaunch.stageUUID(task: task)
        }))
        var hasKnownBattleOsmd = false
        var hasKnownPrecision = false
        for task in taskRows where task.taskType == "ear_training" {
            let mode = (task.earTrainingMode
                ?? task.launchConfig["earTrainingMode"]?.stringValue
                ?? task.launchConfig["mode"]?.stringValue
                ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
            if mode == EarTrainingMode.chordOSMD.rawValue {
                hasKnownBattleOsmd = true
            } else if mode == EarTrainingMode.chordPrecision.rawValue {
                hasKnownPrecision = true
            }
        }
        let defenseStageIds = Array(Set(taskRows.compactMap { task -> UUID? in
            guard task.taskType == "defense" else { return nil }
            return CoachingTaskLaunch.stageUUID(task: task)
        }))
        let hasSurvivalTask = taskRows.contains { $0.taskType == "survival" }
        let survivalStageTargets: [(category: SurvivalMapCategory, stageNumber: Int)] = taskRows.compactMap { task in
            guard task.taskType == "survival",
                  !CoachingTaskLaunch.isSurvivalTutorial(task),
                  let stageNumber = task.launchConfig["stageNumber"]?.intValue
            else {
                return nil
            }
            let category = SurvivalMapCategory.resolveLessonMapCategory(task.launchConfig["mapCategory"]?.stringValue)
            return (category: category, stageNumber: stageNumber)
        }

        let prewarmBattleOsmd = hasKnownBattleOsmd
        let prewarmPrecision = hasKnownPrecision
        if prewarmBattleOsmd || prewarmPrecision || hasSurvivalTask {
            await MainActor.run {
                if prewarmBattleOsmd {
                    EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
                }
                if prewarmPrecision {
                    EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .precision)
                }
                if hasSurvivalTask {
                    SurvivalAssetPreloader.preloadIfNeeded()
                }
            }
        }

        async let earPrefetch: Void = prefetchCoachingEarTrainingStages(
            stageIds: earStageIds,
            knownBattleOsmdAlreadyPrewarmed: prewarmBattleOsmd,
            knownPrecisionAlreadyPrewarmed: prewarmPrecision
        )
        async let defensePrefetch: Void = prefetchCoachingDefenseStages(stageIds: defenseStageIds)
        async let survivalPrefetch: Void = prefetchCoachingSurvivalCatalogs(targets: survivalStageTargets)
        _ = await (earPrefetch, defensePrefetch, survivalPrefetch)
    }

    private func prefetchCoachingSurvivalCatalogs(targets: [(category: SurvivalMapCategory, stageNumber: Int)]) async {
        guard !targets.isEmpty, !Task.isCancelled else { return }
        for target in targets {
            guard !Task.isCancelled else { return }
            await AssignmentStageLoader.ensureSurvivalCatalogLoadedIfNeeded(
                category: target.category,
                stageNumber: target.stageNumber
            )
        }
    }

    private func prefetchCoachingEarTrainingStages(
        stageIds: [UUID],
        knownBattleOsmdAlreadyPrewarmed: Bool,
        knownPrecisionAlreadyPrewarmed: Bool
    ) async {
        guard !stageIds.isEmpty, !Task.isCancelled else { return }
        await EarTrainingStageDetailCache.shared.preload(stageIds: stageIds)
        var musicXmlUrls: [String] = []
        var midiUrls: [String] = []
        var foundBattleOsmd = knownBattleOsmdAlreadyPrewarmed
        var foundPrecision = knownPrecisionAlreadyPrewarmed
        for stageId in stageIds {
            guard !Task.isCancelled else { return }
            guard let detail = try? await EarTrainingStageDetailCache.shared.stageDetail(for: stageId) else {
                continue
            }
            switch detail.resolvedMode {
            case .chordOSMD:
                if !foundBattleOsmd {
                    foundBattleOsmd = true
                    await MainActor.run {
                        EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .battleDefault)
                    }
                }
                musicXmlUrls.append(contentsOf: detail.phrases?.compactMap(\.musicXmlUrl) ?? [])
                midiUrls.append(contentsOf: detail.phrases?.compactMap(\.midiUrl) ?? [])
            case .chordPrecision:
                if !foundPrecision {
                    foundPrecision = true
                    await MainActor.run {
                        EarTrainingOSMDScoreWebView.prewarmScoreWebView(scrollLayout: .precision)
                    }
                }
                musicXmlUrls.append(contentsOf: detail.phrases?.compactMap(\.musicXmlUrl) ?? [])
                midiUrls.append(contentsOf: detail.phrases?.compactMap(\.midiUrl) ?? [])
            default:
                break
            }
        }
        guard !Task.isCancelled, (!musicXmlUrls.isEmpty || !midiUrls.isEmpty) else { return }
        let xmlUrlsToPrefetch = musicXmlUrls
        let midiUrlsToPrefetch = midiUrls
        async let xmlPrefetch: Void = EarTrainingMusicXmlTextCache.prefetch(urls: xmlUrlsToPrefetch)
        async let midiPrefetch: Void = EarTrainingMidiDataCache.prefetch(urls: midiUrlsToPrefetch)
        _ = await (xmlPrefetch, midiPrefetch)
    }

    private func prefetchCoachingDefenseStages(stageIds: [UUID]) async {
        guard !stageIds.isEmpty, !Task.isCancelled else { return }
        async let difficultyPreload: Void = SupabaseService.shared.preloadDefenseDifficultyTable()
        let maxConcurrency = 3
        await withTaskGroup(of: Void.self) { group in
            var iterator = stageIds.makeIterator()
            for _ in 0..<min(maxConcurrency, stageIds.count) {
                if let stageId = iterator.next() {
                    group.addTask {
                        guard !Task.isCancelled else { return }
                        await AssignmentStageLoader.preloadDefenseStageAndAudio(
                            stageId: stageId.uuidString.lowercased()
                        )
                    }
                }
            }
            while await group.next() != nil {
                if Task.isCancelled { break }
                if let stageId = iterator.next() {
                    group.addTask {
                        guard !Task.isCancelled else { return }
                        await AssignmentStageLoader.preloadDefenseStageAndAudio(
                            stageId: stageId.uuidString.lowercased()
                        )
                    }
                }
            }
        }
        _ = await difficultyPreload
    }
}

private struct CoachingTabBarOverlapReader: UIViewRepresentable {
    @Binding var overlap: CGFloat

    func makeUIView(context: Context) -> Probe {
        Probe(frame: .zero)
    }

    func updateUIView(_ view: Probe, context: Context) {
        let binding = $overlap
        view.onOverlapChange = { value in
            if binding.wrappedValue != value {
                binding.wrappedValue = value
            }
        }
        view.scheduleMeasurement()
    }

    final class Probe: UIView {
        var onOverlapChange: ((CGFloat) -> Void)?
        private var measurementScheduled = false

        override func didMoveToWindow() {
            super.didMoveToWindow()
            if window != nil { scheduleMeasurement() }
        }

        override func layoutSubviews() {
            super.layoutSubviews()
            scheduleMeasurement()
        }

        override func safeAreaInsetsDidChange() {
            super.safeAreaInsetsDidChange()
            scheduleMeasurement()
        }

        func scheduleMeasurement() {
            guard !measurementScheduled else { return }
            measurementScheduled = true
            // Wait for UIKit layout and avoid mutating SwiftUI state during updateUIView.
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.measurementScheduled = false
                guard let window = self.window else { return }
                self.onOverlapChange?(self.bottomTabBarOverlap(in: window))
            }
        }

        private func bottomTabBarOverlap(in window: UIWindow) -> CGFloat {
            var responder: UIResponder? = self
            while let current = responder {
                if let controller = current as? UIViewController,
                   let tabs = (controller as? UITabBarController) ?? controller.tabBarController {
                    let bar = tabs.tabBar
                    guard bar.window === window, !bar.isHidden, bar.alpha > 0 else { return 0 }
                    let viewport = convert(bounds, to: window)
                    let barFrame = bar.convert(bar.bounds, to: window)
                    guard barFrame.midY > window.bounds.midY, viewport.intersects(barFrame) else { return 0 }
                    // The viewport already respects the system safe area (including the
                    // keyboard). Only subtract the part still covered by the floating bar.
                    return min(viewport.height, ceil(viewport.maxY - barFrame.minY))
                }
                responder = current.next
            }
            return 0
        }
    }
}

private struct CoachingStepCelebrationSheet: View {
    let stepNumber: Int
    let completionStatus: CoachingCompletionStatus
    let locale: AppLocale
    let onFinish: () -> Void
    let onContinuePractice: () -> Void

    private var isPartial: Bool { completionStatus == .partial }

    var body: some View {
        VStack(spacing: 20) {
            ZStack {
                Circle()
                    .fill(isPartial ? Color.orange.opacity(0.18) : Color.green.opacity(0.18))
                    .frame(width: 64, height: 64)
                    .overlay(
                        Circle()
                            .stroke(
                                isPartial ? Color.orange.opacity(0.7) : Color.green.opacity(0.7),
                                lineWidth: 2
                            )
                    )
                Text(isPartial ? "△" : "○")
                    .font(.title.bold())
                    .foregroundStyle(isPartial ? Color(hex: "fcd34d") : Color(hex: "34d399"))
            }
            .padding(.top, 8)

            VStack(spacing: 8) {
                Text(
                    isPartial
                        ? (L10n.t("celebration.partialHeading", locale: locale, namespace: "coaching", params: ["step": String(stepNumber)]))
                        : (L10n.t("celebration.clearedHeading", locale: locale, namespace: "coaching", params: ["step": String(stepNumber)]))
                )
                .font(.title2.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)

                Text(L10n.t("celebration.greatJob", locale: locale, namespace: "coaching"))
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.85))
                    .multilineTextAlignment(.center)

                if isPartial {
                    Text(
                        L10n.t("celebration.partialHint", locale: locale, namespace: "coaching")
                    )
                    .font(.caption)
                    .foregroundStyle(Color(hex: "fde68a"))
                    .multilineTextAlignment(.center)
                }
            }

            VStack(spacing: 12) {
                Button(L10n.t("celebration.practiceMore", locale: locale, namespace: "coaching"), action: onContinuePractice)
                    .buttonStyle(.borderedProminent)
                    .tint(Color(hex: "7c3aed"))
                    .controlSize(.large)
                    .frame(maxWidth: .infinity)

                Button(L10n.t("celebration.finishPractice", locale: locale, namespace: "coaching"), action: onFinish)
                    .buttonStyle(.bordered)
                    .controlSize(.large)
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium])
        .presentationDragIndicator(.visible)
        .jazzifyPresentationBackground(Color(hex: "0f172a"))
        .preferredColorScheme(.dark)
    }
}
