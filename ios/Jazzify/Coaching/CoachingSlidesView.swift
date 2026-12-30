import SwiftUI

struct CoachingSlidesView: View {
    @EnvironmentObject var appState: AppState
    @Binding var deepLink: CoachingSlideDeepLink?
    let onboardingReady: Bool
    let onReturnToPlan: (() -> Void)?
    let onStepJustCompleted: ((UUID, CoachingCompletionStatus) -> Void)?

    init(
        deepLink: Binding<CoachingSlideDeepLink?>,
        onboardingReady: Bool = true,
        onReturnToPlan: (() -> Void)? = nil,
        onStepJustCompleted: ((UUID, CoachingCompletionStatus) -> Void)? = nil
    ) {
        self._deepLink = deepLink
        self.onboardingReady = onboardingReady
        self.onReturnToPlan = onReturnToPlan
        self.onStepJustCompleted = onStepJustCompleted
    }

    private enum ViewMode {
        case courses
        case course
        case slide
    }

    @State private var catalog: [CoachingSlideCourseWithSlides] = []
    @State private var loading = true
    @State private var viewMode: ViewMode = .courses
    @State private var selectedCourseId: UUID?
    @State private var selectedSlideId: UUID?
    @State private var activeTaskId: UUID?
    @State private var activeTaskContext: CoachingDayTaskContextRow?
    @State private var detail: CoachingSlideDetailDTO?
    @State private var loadingDetail = false

    @State private var answers: [String: String] = [:]
    @State private var quizResult: CoachingSlideQuizSubmitResult?
    @State private var quizBusy = false
    @State private var quizError: String?

    @State private var questionnaireTextAnswers: [String: String] = [:]
    @State private var questionnaireMultiAnswers: [String: Set<String>] = [:]
    @State private var questionnaireResult: CoachingSlideQuestionnaireSubmitResult?
    @State private var questionnaireBusy = false
    @State private var questionnaireError: String?

    @State private var completeBusy = false
    @State private var completeError: String?
    @State private var completedByButton = false
    @State private var lastCompletionStatus: CoachingCompletionStatus?
    @State private var skipEmbeddedBusyId: String?
    @State private var embeddedError: String?

    @State private var nativeLaunchTrigger: CoachingNativeLaunchTrigger?
    @State private var webGameLaunch: CoachingWebGameLaunch?
    @State private var launchError: String?

    @State private var showCourseMenu = false
    @State private var expandedCourseIds: Set<UUID> = []
    @State private var expandedListCourseIds: Set<UUID> = []

    private var locale: AppLocale { appState.locale }
    private var isAdmin: Bool { appState.profile?.isAdmin == true }

    var body: some View {
        VStack(spacing: 0) {
            breadcrumbBar
            Divider().background(Color.white.opacity(0.12))
            Group {
                if loading {
                    ProgressView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if catalog.isEmpty && viewMode != .slide {
                    Text(L10n.t("slides.noCourses", locale: locale, namespace: "coaching"))
                        .foregroundStyle(.secondary)
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else {
                    switch viewMode {
                    case .courses:
                        coursesListView
                    case .course:
                        courseSlidesListView
                    case .slide:
                        slideBodyView
                    }
                }
            }
        }
        .task(id: onboardingReady) {
            guard onboardingReady else { return }
            await initialLoad()
        }
        .onChange(of: deepLink) { next in
            guard let next else { return }
            Task { await handleDeepLink(next) }
        }
        .sheet(isPresented: $showCourseMenu) {
            courseAccordionMenuSheet
        }
        .alert(
            L10n.t("common.notice", locale: locale, namespace: "coaching"),
            isPresented: Binding(
                get: { launchError != nil },
                set: { if !$0 { launchError = nil } }
            )
        ) {
            Button("OK", role: .cancel) { launchError = nil }
        } message: {
            Text(launchError ?? "")
        }
        .fullScreenCover(item: $webGameLaunch) { launch in
            GameWebView(
                mode: .webPage(hash: launch.hash),
                locale: locale,
                onClose: {
                    webGameLaunch = nil
                    Task { await refreshActiveSlideAfterGame() }
                }
            )
            .environmentObject(appState)
        }
        .coachingNativeTaskLaunch(trigger: $nativeLaunchTrigger, locale: locale) {
            Task { await refreshActiveSlideAfterGame() }
        }
    }

    private var selectedCourse: CoachingSlideCourseWithSlides? {
        guard let selectedCourseId else { return nil }
        return catalog.first(where: { $0.course.id == selectedCourseId })
    }

    private var groupedCatalog: [CoachingCourseGroup<CoachingSlideCourseWithSlides>] {
        CoachingCourseGrouping.group(catalog) { entry in
            (
                title: entry.course.localizedTitle(locale),
                category: entry.course.localizedCategory(locale)
            )
        }
    }

    private func displayFor(_ course: CoachingSlideCourseRow) -> CoachingCourseDisplay {
        CoachingCourseGrouping.resolveDisplay(
            title: course.localizedTitle(locale),
            category: course.localizedCategory(locale)
        )
    }

    private var activeSlide: CoachingSlideListRow? {
        guard let selectedSlideId else { return nil }
        return selectedCourse?.slides.first(where: { $0.id == selectedSlideId })
    }

    private var breadcrumbBar: some View {
        HStack(spacing: 6) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: 6) {
                    Button {
                        viewMode = .courses
                        selectedSlideId = nil
                        detail = nil
                    } label: {
                        Text(L10n.t("slides.courses", locale: locale, namespace: "coaching"))
                            .font(.caption.weight(viewMode == .courses ? .bold : .medium))
                            .foregroundStyle(viewMode == .courses ? .green : .secondary)
                    }

                    if let course = selectedCourse, viewMode != .courses {
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Button {
                            viewMode = .course
                            selectedSlideId = nil
                            detail = nil
                        } label: {
                            Text(displayFor(course.course).compactTitle)
                                .font(.caption.weight(viewMode == .course ? .bold : .medium))
                                .foregroundStyle(viewMode == .course ? .green : .secondary)
                                .lineLimit(1)
                        }
                    }

                    if viewMode == .slide, let slide = activeSlide {
                        Image(systemName: "chevron.right")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Text("#\(slide.orderIndex)")
                            .font(.caption.bold())
                            .foregroundStyle(.green)
                    }
                }
            }

            Button {
                showCourseMenu = true
            } label: {
                HStack(spacing: 4) {
                    Image(systemName: "line.3.horizontal")
                    Text(L10n.t("slides.menu", locale: locale, namespace: "coaching"))
                        .font(.caption.bold())
                }
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 8)
    }

    private var coursesListView: some View {
        let groups = groupedCatalog
        return ScrollView {
            LazyVStack(alignment: .leading, spacing: 14) {
                ForEach(groups) { group in
                    let groupTotal = group.items.reduce(0) { $0 + $1.item.slides.count }
                    let groupCleared = group.items.reduce(0) { $0 + $1.item.slides.filter(\.isCleared).count }
                    VStack(alignment: .leading, spacing: 10) {
                        if !group.category.isEmpty {
                            HStack(spacing: 8) {
                                RoundedRectangle(cornerRadius: 2)
                                    .fill(Color(hex: "34d399"))
                                    .frame(width: 4, height: 16)
                                Text(group.category)
                                    .font(.subheadline.bold())
                                    .foregroundStyle(.white)
                                    .lineLimit(1)
                                Spacer()
                                Text(
                                    group.items.count == 1
                                        ? L10n.t("slides.groupProgressSingular", locale: locale, namespace: "coaching", params: ["cleared": String(groupCleared), "total": String(groupTotal)])
                                        : L10n.t("slides.groupProgress", locale: locale, namespace: "coaching", params: ["courses": String(group.items.count), "cleared": String(groupCleared), "total": String(groupTotal)])
                                )
                                .font(.caption.monospacedDigit())
                                .foregroundStyle(Color(hex: "94a3b8"))
                            }
                            .padding(.horizontal, 2)
                            .padding(.top, 4)
                        }

                        ForEach(group.items) { groupedItem in
                            courseAccordionCard(entry: groupedItem.item, display: groupedItem.display)
                        }
                    }
                }
            }
            .padding(.horizontal)
            .padding(.vertical, 12)
        }
    }

    @ViewBuilder
    private func courseAccordionCard(
        entry: CoachingSlideCourseWithSlides,
        display: CoachingCourseDisplay
    ) -> some View {
        let statuses = slideStatuses(in: entry)
        let total = entry.slides.count
        let cleared = entry.slides.filter(\.isCleared).count
        let partialCount = entry.slides.filter { $0.isCleared && $0.completionStatus == .partial }.count
        let accessibleCount = entry.slides.filter { (statuses[$0.id] ?? .locked) != .locked }.count
        let progressRatio = total > 0 ? min(max(Double(cleared) / Double(total), 0), 1) : 0
        let isCompleted = total > 0 && cleared >= total
        let isExpanded = expandedListCourseIds.contains(entry.course.id)
        let desc = entry.course.localizedDescription(locale)
            .trimmingCharacters(in: .whitespacesAndNewlines)

        DisclosureGroup(
            isExpanded: Binding(
                get: { expandedListCourseIds.contains(entry.course.id) },
                set: { isOpen in
                    if isOpen {
                        expandedListCourseIds.insert(entry.course.id)
                    } else {
                        expandedListCourseIds.remove(entry.course.id)
                    }
                }
            )
        ) {
            if isExpanded {
                if !desc.isEmpty {
                    Text(desc)
                        .font(.caption)
                        .foregroundStyle(Color(hex: "cbd5e1"))
                        .multilineTextAlignment(.leading)
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.top, 8)
                        .padding(.bottom, 4)
                }

                if entry.slides.isEmpty {
                    Divider()
                    Text(L10n.t("slides.noSlidesInCourse", locale: locale, namespace: "coaching"))
                        .font(.caption)
                        .foregroundStyle(Color(hex: "94a3b8"))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 8)
                } else {
                    ForEach(entry.slides) { slide in
                        let status = statuses[slide.id] ?? .locked
                        let locked = status == .locked
                        Divider()
                        if locked {
                            HStack(spacing: 8) {
                                Image(systemName: "lock.fill")
                                    .font(.caption)
                                    .foregroundStyle(Color(hex: "94a3b8"))
                                Text("#\(slide.orderIndex)")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(Color(hex: "94a3b8"))
                                Text(slide.localizedTitle(locale))
                                    .font(.subheadline)
                                    .foregroundStyle(Color(hex: "cbd5e1"))
                                    .multilineTextAlignment(.leading)
                                Spacer()
                            }
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .padding(.vertical, 8)
                            .opacity(0.65)
                        } else {
                            Button {
                                Task { await openSlide(courseId: entry.course.id, slideId: slide.id, taskId: nil) }
                            } label: {
                                HStack(spacing: 8) {
                                    Text("#\(slide.orderIndex)")
                                        .font(.caption.bold().monospacedDigit())
                                        .foregroundStyle(
                                            status == .cleared
                                                ? Color(hex: "34d399")
                                                : (status == .partial ? Color(hex: "fcd34d") : .mint)
                                        )
                                        .frame(minWidth: 28, alignment: .leading)
                                    Text(slide.localizedTitle(locale))
                                        .font(.subheadline.bold())
                                        .foregroundStyle(.white)
                                        .multilineTextAlignment(.leading)
                                    Spacer()
                                    if status == .cleared {
                                        Text("○")
                                            .font(.subheadline.bold())
                                            .foregroundStyle(Color(hex: "34d399"))
                                    } else if status == .partial {
                                        Text("△")
                                            .font(.subheadline.bold())
                                            .foregroundStyle(Color(hex: "fcd34d"))
                                    } else {
                                        Text(L10n.t("slides.available", locale: locale, namespace: "coaching"))
                                            .font(.caption2.bold())
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 3)
                                            .background(Color.mint.opacity(0.18))
                                            .foregroundStyle(.mint)
                                            .cornerRadius(4)
                                    }
                                    Text(L10n.t("slides.open", locale: locale, namespace: "coaching"))
                                        .font(.caption.bold())
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 5)
                                        .background(Color.mint.opacity(0.85), in: Capsule())
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 10)
                                .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 12)
                                        .stroke(Color.mint.opacity(0.55), lineWidth: 1.5)
                                )
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                HStack(spacing: 8) {
                    if let number = display.number {
                        Text(number)
                            .font(.caption.bold().monospacedDigit())
                            .foregroundStyle(isCompleted ? Color(hex: "34d399") : .white)
                            .frame(minWidth: 22, minHeight: 22)
                            .padding(.horizontal, 4)
                            .background(
                                isCompleted
                                    ? Color.green.opacity(0.20)
                                    : Color.white.opacity(0.10)
                            )
                            .clipShape(RoundedRectangle(cornerRadius: 6))
                    }
                    Text(display.shortTitle)
                        .font(.headline)
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.leading)
                    Spacer(minLength: 4)
                    Text("(\(total))")
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(Color(hex: "94a3b8"))
                }

                HStack(spacing: 6) {
                    Text(L10n.t("slides.clearedProgress", locale: locale, namespace: "coaching", params: ["cleared": String(cleared), "total": String(total)]))
                        .font(.caption2.bold().monospacedDigit())
                        .foregroundStyle(Color(hex: "34d399"))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2.5)
                        .background(Color.green.opacity(0.16))
                        .clipShape(Capsule())
                    if partialCount > 0 {
                        Text(L10n.t("slides.partialProgressCount", locale: locale, namespace: "coaching", params: ["count": String(partialCount)]))
                            .font(.caption2.bold().monospacedDigit())
                            .foregroundStyle(Color(hex: "fde68a"))
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2.5)
                            .background(Color.orange.opacity(0.18))
                            .clipShape(Capsule())
                    }
                    Text(
                        accessibleCount > 0
                            ? L10n.t("slides.availableProgress", locale: locale, namespace: "coaching", params: ["accessible": String(accessibleCount), "total": String(total)])
                            : L10n.t("slides.locked", locale: locale, namespace: "coaching")
                    )
                    .font(.caption2.monospacedDigit())
                    .foregroundStyle(Color(hex: "cbd5e1"))
                    .padding(.horizontal, 7)
                    .padding(.vertical, 2.5)
                    .background(Color.white.opacity(0.08))
                    .clipShape(Capsule())
                }

                if total > 0 {
                    Capsule()
                        .fill(Color.white.opacity(0.10))
                        .frame(height: 3.5)
                        .overlay(alignment: .leading) {
                            Capsule()
                                .fill(Color(hex: "34d399").opacity(0.85))
                                .scaleEffect(x: progressRatio, y: 1, anchor: .leading)
                        }
                        .clipShape(Capsule())
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
        }
        .padding()
        .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
        .tint(Color(hex: "ddd6fe"))
    }

    @ViewBuilder
    private var courseSlidesListView: some View {
        if let entry = selectedCourse {
            let display = displayFor(entry.course)
            let statuses = slideStatuses(in: entry)
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        if !display.category.isEmpty {
                            Text(display.category)
                                .font(.caption2.bold())
                                .foregroundStyle(Color(hex: "6ee7b7"))
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Color.green.opacity(0.15))
                                .clipShape(Capsule())
                        }
                        Text(display.compactTitle)
                            .font(.title3.bold())
                    }
                    let desc = entry.course.localizedDescription(locale)
                    if !desc.isEmpty {
                        Text(desc)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    ForEach(entry.slides) { slide in
                        let status = statuses[slide.id] ?? .locked
                        let locked = status == .locked
                        Button {
                            Task { await openSlide(courseId: entry.course.id, slideId: slide.id, taskId: nil) }
                        } label: {
                            HStack(spacing: 12) {
                                Text("#\(slide.orderIndex)")
                                    .font(.subheadline.bold())
                                    .frame(width: 38, height: 38)
                                    .background(
                                        status == .cleared
                                            ? Color.green.opacity(0.25)
                                            : (status == .partial ? Color.orange.opacity(0.25) : Color.white.opacity(0.08))
                                    )
                                    .clipShape(RoundedRectangle(cornerRadius: 8))
                                VStack(alignment: .leading, spacing: 2) {
                                    Text(slide.localizedTitle(locale))
                                        .font(.subheadline.bold())
                                        .foregroundStyle(.primary)
                                    Text(statusLabel(status))
                                        .font(.caption2)
                                        .foregroundStyle(.secondary)
                                }
                                Spacer()
                                if status == .cleared {
                                    Text("○")
                                        .font(.headline.bold())
                                        .foregroundStyle(Color(hex: "34d399"))
                                } else if status == .partial {
                                    Text("△")
                                        .font(.headline.bold())
                                        .foregroundStyle(Color(hex: "fcd34d"))
                                } else if locked {
                                    Image(systemName: "lock.fill")
                                        .foregroundStyle(.secondary)
                                } else {
                                    Text(L10n.t("slides.open", locale: locale, namespace: "coaching"))
                                        .font(.caption.bold())
                                        .foregroundStyle(.white)
                                        .padding(.horizontal, 10)
                                        .padding(.vertical, 5)
                                        .background(Color.mint.opacity(0.85), in: Capsule())
                                }
                            }
                            .padding(12)
                            .background(Color.white.opacity(0.06))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
                            .overlay(
                                RoundedRectangle(cornerRadius: 12)
                                    .stroke(locked ? Color.white.opacity(0.12) : Color.mint.opacity(0.55), lineWidth: 1.5)
                            )
                            .opacity(locked ? 0.45 : 1)
                        }
                        .buttonStyle(.plain)
                        .disabled(locked)
                    }
                }
                .padding()
            }
        }
    }

    private var slideBodyView: some View {
        CoachingZoomableScrollView(resetID: selectedSlideId?.uuidString ?? "slide-pending") {
            VStack(alignment: .leading, spacing: 16) {
                if loadingDetail {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 40)
                } else if let detail, !detail.locked {
                    slideHeader(detail)
                    if activeTaskId != nil {
                        assignmentContextBanner
                    }
                    if embeddedTotalCount > 0 {
                        embeddedProgressBanner
                    }
                    if let embeddedError {
                        Text(embeddedError)
                            .font(.caption)
                            .foregroundStyle(.red)
                    }
                    slideBlocks(detail.blocks ?? [])
                    slideQuestionnaireSection(detail.questionnaireQuestions ?? [])
                    slideQuizSection(detail.quizQuestions ?? [])
                    slideCompletionSection(
                        hasQuiz: !(detail.quizQuestions ?? []).isEmpty,
                        hasQuestionnaire: !(detail.questionnaireQuestions ?? []).isEmpty
                    )
                    slidePrevNextFooter
                } else {
                    Text(L10n.t("slides.lockedSlide", locale: locale, namespace: "coaching"))
                        .foregroundStyle(.secondary)
                }
            }
            .padding()
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var completedEmbeddedTaskIds: Set<String> {
        Set(detail?.completedEmbeddedTaskIds ?? [])
    }

    private var fullCompletedEmbeddedTaskIds: Set<String> {
        Set(detail?.fullCompletedEmbeddedTaskIds ?? detail?.completedEmbeddedTaskIds ?? [])
    }

    private var skippedEmbeddedTaskIds: Set<String> {
        Set(detail?.skippedEmbeddedTaskIds ?? [])
    }

    private var embeddedGameBlocks: [CoachingSlideBlockDTO] {
        (detail?.blocks ?? []).filter { $0.type == "game_task" }
    }

    private var embeddedTotalCount: Int {
        detail?.embeddedTasksTotalCount ?? embeddedGameBlocks.count
    }

    private var embeddedCompletedCount: Int {
        if let serverCount = detail?.embeddedTasksCompletedCount {
            return serverCount
        }
        return embeddedGameBlocks.filter { block in
            guard let bid = block.id, !bid.isEmpty else { return false }
            return completedEmbeddedTaskIds.contains(bid)
        }.count
    }

    private var embeddedFullCompletedCount: Int {
        if let serverCount = detail?.embeddedTasksFullCompletedCount {
            return serverCount
        }
        return embeddedGameBlocks.filter { block in
            guard let bid = block.id, !bid.isEmpty else { return false }
            return fullCompletedEmbeddedTaskIds.contains(bid)
        }.count
    }

    private var embeddedEffectiveRequiredCount: Int {
        if let serverRequired = detail?.embeddedTasksEffectiveRequiredCount {
            return serverRequired
        }
        if embeddedTotalCount == 0 { return 0 }
        if let raw = detail?.embeddedTasksRequiredCount {
            return min(raw, embeddedTotalCount)
        }
        return embeddedTotalCount
    }

    private var embeddedTasksSatisfied: Bool {
        detail?.embeddedTasksSatisfied ?? (embeddedCompletedCount >= embeddedEffectiveRequiredCount)
    }

    private var embeddedTasksFullySatisfied: Bool {
        detail?.embeddedTasksFullySatisfied ?? (embeddedFullCompletedCount >= embeddedEffectiveRequiredCount)
    }

    private var remainingEmbeddedCount: Int {
        max(embeddedEffectiveRequiredCount - embeddedCompletedCount, 0)
    }

    private var taskCompletionStatus: CoachingCompletionStatus {
        guard activeTaskId != nil else { return .incomplete }
        if let lastCompletionStatus {
            return lastCompletionStatus
        }
        if let ctx = activeTaskContext {
            return CoachingProgression.resolveTaskCompletionStatus(
                isCompleted: ctx.isCompleted,
                clearSource: ctx.clearSource
            )
        }
        if completedByButton || quizResult?.cleared == true || questionnaireResult?.cleared == true {
            return .full
        }
        return .incomplete
    }

    private var coachingTaskCleared: Bool {
        activeTaskId != nil && taskCompletionStatus != .incomplete
    }

    private var currentCompletionStatus: CoachingCompletionStatus {
        if activeTaskId != nil {
            return taskCompletionStatus
        }
        if let lastCompletionStatus {
            return lastCompletionStatus
        }
        if let raw = detail?.slideCompletionStatus, let parsed = CoachingCompletionStatus(rawValue: raw) {
            return parsed
        }
        if let activeSlide {
            return activeSlide.completionStatus
        }
        return (completedByButton || quizResult?.cleared == true || questionnaireResult?.cleared == true)
            ? .full
            : .incomplete
    }

    private var displaySlideCleared: Bool {
        currentCompletionStatus != .incomplete
    }

    @ViewBuilder
    private var embeddedProgressBanner: some View {
        let message: String = {
            if embeddedEffectiveRequiredCount == 0 {
                return L10n.t("slides.embeddedOptionalSummary", locale: locale, namespace: "coaching", params: ["full": String(embeddedFullCompletedCount), "total": String(embeddedTotalCount)])
            }
            if embeddedTasksFullySatisfied {
                return L10n.t("slides.embeddedMetSummary", locale: locale, namespace: "coaching", params: ["full": String(embeddedFullCompletedCount), "required": String(embeddedEffectiveRequiredCount)])
            }
            if embeddedTasksSatisfied {
                let skipCount = max(embeddedCompletedCount - embeddedFullCompletedCount, 0)
                return L10n.t("slides.embeddedMetWithSkipSummary", locale: locale, namespace: "coaching", params: ["full": String(embeddedFullCompletedCount), "skipped": String(skipCount)])
            }
            if embeddedEffectiveRequiredCount < embeddedTotalCount {
                return L10n.t("slides.embeddedNeedSubsetSummary", locale: locale, namespace: "coaching", params: ["total": String(embeddedTotalCount), "required": String(embeddedEffectiveRequiredCount), "completed": String(embeddedCompletedCount)])
            }
            return L10n.t("slides.embeddedNeedAllSummary", locale: locale, namespace: "coaching", params: ["required": String(embeddedEffectiveRequiredCount), "completed": String(embeddedCompletedCount)])
        }()

        Text(message)
            .font(.caption.bold())
            .foregroundStyle(embeddedTasksFullySatisfied ? Color(hex: "6ee7b7") : Color.orange)
            .padding(10)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(embeddedTasksFullySatisfied ? Color.green.opacity(0.14) : Color.orange.opacity(0.14))
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(
                        embeddedTasksFullySatisfied ? Color.green.opacity(0.4) : Color.orange.opacity(0.4),
                        lineWidth: 1
                    )
            )
            .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private var assignmentContextBanner: some View {
        let notice = CoachingPlanLayout.slideAssignmentNotice(
            dayNumber: activeTaskContext?.dayNumber,
            slideAlreadyCleared: activeSlide?.isCleared == true,
            taskCompleted: coachingTaskCleared,
            taskCompletionStatus: taskCompletionStatus,
            locale: locale
        )
        VStack(alignment: .leading, spacing: 8) {
            Text(notice)
                .font(.subheadline.bold())
                .foregroundStyle(
                    taskCompletionStatus == .full
                        ? Color(hex: "6ee7b7")
                        : (taskCompletionStatus == .partial ? Color(hex: "fde68a") : Color(hex: "ddd6fe"))
                )
            if let onReturnToPlan {
                Button {
                    onReturnToPlan()
                } label: {
                    Text(L10n.t("slides.backToPlan", locale: locale, namespace: "coaching"))
                        .font(.caption.bold())
                        .foregroundStyle(.white)
                        .underline()
                }
                .buttonStyle(.plain)
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(
            taskCompletionStatus == .full
                ? Color.green.opacity(0.16)
                : (taskCompletionStatus == .partial
                    ? Color.orange.opacity(0.16)
                    : Color(hex: "7c3aed").opacity(0.22))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(
                    taskCompletionStatus == .full
                        ? Color.green.opacity(0.45)
                        : (taskCompletionStatus == .partial
                            ? Color.orange.opacity(0.45)
                            : Color(hex: "a78bfa").opacity(0.5)),
                    lineWidth: 1
                )
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private func slideHeader(_ detail: CoachingSlideDetailDTO) -> some View {
        let status = currentCompletionStatus
        VStack(alignment: .leading, spacing: 4) {
            if let course = selectedCourse, let slide = activeSlide {
                let display = displayFor(course.course)
                let courseLabel = display.category.isEmpty
                    ? display.compactTitle
                    : "\(display.category) · \(display.compactTitle)"
                Text("\(courseLabel) · #\(slide.orderIndex)")
                    .font(.caption.bold())
                    .foregroundStyle(.green)
            }
            HStack {
                if detail.title != nil || detail.titleEn != nil {
                    Text(detail.localizedTitle(locale))
                        .font(.title3.bold())
                }
                Spacer()
                if status == .full {
                    Text("○ " + L10n.t("schedule.cleared", locale: locale, namespace: "coaching"))
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "6ee7b7"))
                } else if status == .partial {
                    Text("△ " + L10n.t("schedule.partial", locale: locale, namespace: "coaching"))
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "fde68a"))
                }
            }
        }
    }

    @ViewBuilder
    private func slideBlocks(_ blocks: [CoachingSlideBlockDTO]) -> some View {
        ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
            switch block.type {
            case "text":
                ExternalHttpsText(text: block.displayBodyText(locale: locale))
                    .font(.body)
            case "game_task":
                embeddedGameTaskCard(block)
            case "image":
                if let url = block.displayImageURL(locale: locale) {
                    let caption = block.displayImageCaption(locale: locale)
                    VStack(alignment: .leading, spacing: 4) {
                        AsyncImage(url: url) { image in
                            image
                                .resizable()
                                .scaledToFit()
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                .frame(maxWidth: .infinity)
                        } placeholder: {
                            ProgressView()
                                .frame(maxWidth: .infinity, minHeight: 120)
                        }
                        if let caption, !caption.isEmpty {
                            Text(caption)
                                .font(.caption)
                                .foregroundStyle(.secondary)
                        }
                    }
                }
            case "audio":
                if let urlString = block.url, let url = URL(string: urlString) {
                    CoachingSlideAudioPlayerBar(url: url, locale: locale)
                }
            default:
                if let urlString = block.url, let url = URL(string: urlString) {
                    Link(destination: url) {
                        HStack {
                            Image(systemName: block.type == "youtube" || block.type == "video" ? "play.rectangle.fill" : "link")
                            Text(block.caption?.isEmpty == false ? (block.caption ?? urlString) : urlString)
                                .lineLimit(1)
                            Spacer()
                            Image(systemName: "arrow.up.right.square")
                        }
                        .padding(12)
                        .background(Color.white.opacity(0.08))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                    }
                }
            }
        }
    }

    private func embeddedGameTaskCard(_ block: CoachingSlideBlockDTO) -> some View {
        let blockId = block.id ?? ""
        let isFullCleared = !blockId.isEmpty && fullCompletedEmbeddedTaskIds.contains(blockId)
        let isSkipped = !isFullCleared && !blockId.isEmpty && skippedEmbeddedTaskIds.contains(blockId)
        let title = block.displayTitle(locale: locale)
        let desc = block.displayDescription(locale: locale)
        let typeLabel = embeddedTaskTypeLabel(block.taskType ?? "")
        let targetRankBadge = CoachingTargetRank.badgeText(
            targetRank: CoachingTargetRank.resolve(
                taskType: block.taskType ?? "",
                clearConditions: block.clearConditions,
                launchConfig: block.launchConfig,
                earTrainingMode: block.earTrainingMode,
                resolvedTargetRank: block.resolvedTargetRank
            ),
            locale: locale
        )
        let actionTitle: String = {
            if isFullCleared {
                return L10n.t("slides.embeddedPlayAgain", locale: locale, namespace: "coaching")
            }
            if isSkipped {
                return L10n.t("slides.embeddedRetry", locale: locale, namespace: "coaching")
            }
            return L10n.t("slides.embeddedStart", locale: locale, namespace: "coaching")
        }()
        let actionTint: Color = isFullCleared
            ? Color.gray.opacity(0.5)
            : (isSkipped ? Color.orange : Color(hex: "7c3aed"))
        let skipLabel: String = skipEmbeddedBusyId == blockId
            ? L10n.t("plan.skipping", locale: locale, namespace: "coaching")
            : L10n.t("plan.skipTask", locale: locale, namespace: "coaching")
        let cardBackground: Color = isFullCleared
            ? Color.green.opacity(0.12)
            : (isSkipped ? Color.orange.opacity(0.12) : Color.white.opacity(0.06))
        let cardBorder: Color = isFullCleared
            ? Color.green.opacity(0.45)
            : (isSkipped ? Color.orange.opacity(0.45) : Color(hex: "a78bfa").opacity(0.45))

        return VStack(alignment: .leading, spacing: 8) {
            embeddedGameTaskHeader(
                typeLabel: typeLabel,
                targetRankBadge: targetRankBadge,
                isFullCleared: isFullCleared,
                isSkipped: isSkipped
            )
            if !title.isEmpty {
                Text(title)
                    .font(.subheadline.bold())
            }
            if !desc.isEmpty {
                ExternalHttpsText(text: desc)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }
            HStack(spacing: 12) {
                Button(actionTitle) {
                    launchEmbeddedGameTask(block)
                }
                .buttonStyle(.borderedProminent)
                .tint(actionTint)

                if !isFullCleared && !isSkipped && !blockId.isEmpty {
                    Button {
                        Task { await skipEmbeddedGameTask(blockId: blockId) }
                    } label: {
                        Text(skipLabel)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                            .underline()
                    }
                    .buttonStyle(.plain)
                    .disabled(skipEmbeddedBusyId != nil)
                }
            }
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(cardBackground)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(cardBorder, lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func embeddedGameTaskHeader(
        typeLabel: String,
        targetRankBadge: String?,
        isFullCleared: Bool,
        isSkipped: Bool
    ) -> some View {
        HStack(spacing: 6) {
            Image(systemName: "gamecontroller.fill")
                .font(.caption)
                .foregroundStyle(Color(hex: "c4b5fd"))
            Text(typeLabel)
                .font(.caption.bold())
                .foregroundStyle(Color(hex: "c4b5fd"))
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
            Spacer()
            if isFullCleared {
                Text("○ " + L10n.t("slides.embeddedClearedBadge", locale: locale, namespace: "coaching"))
                    .font(.caption2.bold())
                    .foregroundStyle(Color(hex: "6ee7b7"))
            } else if isSkipped {
                Text("△ " + L10n.t("schedule.skipped", locale: locale, namespace: "coaching"))
                    .font(.caption2.bold())
                    .foregroundStyle(Color(hex: "fde68a"))
            }
        }
    }

    @ViewBuilder
    private func slideQuestionnaireSection(_ questions: [CoachingQuestionnaireQuestionDTO]) -> some View {
        if !questions.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Divider()
                HStack {
                    Text(L10n.t("slides.questionnaire", locale: locale, namespace: "coaching"))
                        .font(.headline)
                    Spacer()
                    if let count = detail?.questionnaireSubmissionCount, count > 0 {
                        Text(
                            L10n.t("slides.questionnaireSavedCount", locale: locale, namespace: "coaching", params: ["count": String(count)])
                        )
                        .font(.caption)
                        .foregroundStyle(.green)
                    }
                }

                ForEach(Array(questions.enumerated()), id: \.element.id) { idx, question in
                    let prompt = question.displayPrompt(locale: locale)
                    let placeholder = question.displayPlaceholder(locale: locale) ?? ""
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 4) {
                            Text("Q\(idx + 1). \(prompt)")
                                .font(.subheadline.bold())
                            if question.required == true {
                                Text(L10n.t("slides.requiredBadge", locale: locale, namespace: "coaching"))
                                    .font(.caption2.bold())
                                    .foregroundStyle(.orange)
                            }
                        }

                        if question.type == "single_choice", let options = question.options {
                            ForEach(options) { option in
                                let selected = questionnaireTextAnswers[question.id] == option.id
                                Button {
                                    questionnaireTextAnswers[question.id] = option.id
                                } label: {
                                    HStack(spacing: 8) {
                                        Image(systemName: selected ? "largecircle.fill.circle" : "circle")
                                            .foregroundStyle(selected ? .green : .secondary)
                                        Text(option.displayLabel(locale: locale))
                                            .font(.subheadline)
                                            .foregroundStyle(.primary)
                                            .multilineTextAlignment(.leading)
                                        Spacer()
                                    }
                                    .padding(.vertical, 3)
                                }
                                .buttonStyle(.plain)
                            }
                        } else if question.type == "multi_choice", let options = question.options {
                            ForEach(options) { option in
                                let selectedSet = questionnaireMultiAnswers[question.id] ?? []
                                let checked = selectedSet.contains(option.id)
                                Button {
                                    var updated = selectedSet
                                    if checked {
                                        updated.remove(option.id)
                                    } else {
                                        updated.insert(option.id)
                                    }
                                    questionnaireMultiAnswers[question.id] = updated
                                } label: {
                                    HStack(spacing: 8) {
                                        Image(systemName: checked ? "checkmark.square.fill" : "square")
                                            .foregroundStyle(checked ? .green : .secondary)
                                        Text(option.displayLabel(locale: locale))
                                            .font(.subheadline)
                                            .foregroundStyle(.primary)
                                            .multilineTextAlignment(.leading)
                                        Spacer()
                                    }
                                    .padding(.vertical, 3)
                                }
                                .buttonStyle(.plain)
                            }
                        } else if question.type == "text" {
                            TextField(
                                placeholder,
                                text: Binding(
                                    get: { questionnaireTextAnswers[question.id] ?? "" },
                                    set: { questionnaireTextAnswers[question.id] = $0 }
                                )
                            )
                            .textFieldStyle(.roundedBorder)
                        } else {
                            TextField(
                                placeholder,
                                text: Binding(
                                    get: { questionnaireTextAnswers[question.id] ?? "" },
                                    set: { questionnaireTextAnswers[question.id] = $0 }
                                ),
                                axis: .vertical
                            )
                            .lineLimit(3...6)
                            .textFieldStyle(.roundedBorder)
                        }
                    }
                    .padding(12)
                    .background(Color.white.opacity(0.05))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(Color.white.opacity(0.1), lineWidth: 1)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }

                if let questionnaireError {
                    Text(questionnaireError)
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                if let result = questionnaireResult {
                    let clearedNow = result.cleared || displaySlideCleared
                    VStack(alignment: .leading, spacing: 8) {
                        Text(
                            clearedNow
                                ? L10n.t("slides.questionnaireSavedCleared", locale: locale, namespace: "coaching")
                                : embeddedTasksSatisfied
                                    ? (L10n.t("slides.questionnaireSavedPressComplete", locale: locale, namespace: "coaching"))
                                    : (L10n.t("slides.questionnaireSavedNeedEmbedded", locale: locale, namespace: "coaching", params: ["count": String(remainingEmbeddedCount)]))
                        )
                        .font(.subheadline.bold())
                        .foregroundStyle(clearedNow ? .green : .orange)
                        Button(L10n.t("slides.submitAnotherResponse", locale: locale, namespace: "coaching")) {
                            questionnaireTextAnswers = [:]
                            questionnaireMultiAnswers = [:]
                            questionnaireResult = nil
                        }
                        .buttonStyle(.bordered)
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(clearedNow ? Color.green.opacity(0.16) : Color.orange.opacity(0.16))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                }

                Button(
                    questionnaireBusy
                        ? "…"
                        : L10n.t("slides.submitQuestionnaire", locale: locale, namespace: "coaching")
                ) {
                    Task { await submitQuestionnaire(questions: questions) }
                }
                .buttonStyle(.borderedProminent)
                .disabled(questionnaireBusy)
            }
        }
    }

    @ViewBuilder
    private func slideQuizSection(_ questions: [CoachingQuizQuestionDTO]) -> some View {
        if !questions.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Divider()
                HStack {
                    Text(L10n.t("slides.checkQuiz", locale: locale, namespace: "coaching"))
                        .font(.headline)
                    Spacer()
                    Text(
                        L10n.t("slides.quizQuestionCount", locale: locale, namespace: "coaching", params: ["count": String(questions.count)])
                    )
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                ForEach(Array(questions.enumerated()), id: \.element.id) { idx, question in
                    let feedback = quizResult?.results.first(where: { $0.questionId == question.id })
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Q\(idx + 1). \(question.displayPrompt(locale: locale))")
                            .font(.subheadline.bold())
                        ForEach(question.options) { option in
                            let isCorrectChoice = feedback?.correct == false && feedback?.correctOptionId == option.id
                            Button {
                                guard feedback == nil else { return }
                                answers[question.id] = option.id
                            } label: {
                                HStack(spacing: 8) {
                                    Image(systemName: answers[question.id] == option.id ? "largecircle.fill.circle" : "circle")
                                        .foregroundStyle(answers[question.id] == option.id ? .green : .secondary)
                                    Text(option.displayLabel(locale: locale))
                                        .font(.subheadline)
                                        .foregroundStyle(.primary)
                                        .multilineTextAlignment(.leading)
                                    Spacer()
                                }
                                .padding(.horizontal, isCorrectChoice ? 10 : 0)
                                .padding(.vertical, 4)
                                .overlay(
                                    Capsule()
                                        .stroke(Color.green, lineWidth: isCorrectChoice ? 2 : 0)
                                )
                            }
                            .buttonStyle(.plain)
                            .disabled(feedback != nil)
                        }
                        if let feedback {
                            Text(
                                feedback.correct
                                    ? L10n.t("slides.correct", locale: locale, namespace: "coaching")
                                    : L10n.t("slides.incorrect", locale: locale, namespace: "coaching")
                            )
                            .font(.caption.bold())
                            .foregroundStyle(feedback.correct ? .green : .red)
                        }
                    }
                    .padding(12)
                    .background(Color.white.opacity(0.05))
                    .overlay(
                        RoundedRectangle(cornerRadius: 10)
                            .stroke(
                                feedback == nil
                                    ? Color.white.opacity(0.1)
                                    : (feedback?.correct == true ? Color.green.opacity(0.5) : Color.red.opacity(0.5))
                            )
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 10))
                }

                if let quizError {
                    Text(quizError)
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                if let result = quizResult {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(
                            L10n.t("slides.quizScore", locale: locale, namespace: "coaching", params: ["correct": String(result.correctCount), "total": String(result.totalCount)])
                        )
                        .font(.headline)
                        if result.cleared {
                            Text(L10n.t("slides.slideCleared", locale: locale, namespace: "coaching"))
                                .font(.caption.bold())
                                .foregroundStyle(.green)
                            Button(L10n.t("slides.playAgain", locale: locale, namespace: "coaching")) {
                                quizResult = nil
                                quizError = nil
                                answers = [:]
                            }
                            .buttonStyle(.bordered)
                            .disabled(quizBusy)
                        } else {
                            if !embeddedTasksSatisfied {
                                Text(
                                    L10n.t("slides.remainingEmbeddedForComplete", locale: locale, namespace: "coaching", params: ["count": String(remainingEmbeddedCount)])
                                )
                                .font(.caption.bold())
                                .foregroundStyle(.orange)
                            }
                            HStack(spacing: 10) {
                                Button(L10n.t("slides.tryAgain", locale: locale, namespace: "coaching")) {
                                    quizResult = nil
                                    quizError = nil
                                }
                                .buttonStyle(.bordered)
                                .disabled(quizBusy)

                                Button(quizBusy ? "…" : L10n.t("slides.markCleared", locale: locale, namespace: "coaching")) {
                                    Task { await markClearedAnyway() }
                                }
                                .buttonStyle(.borderedProminent)
                                .disabled(quizBusy || !embeddedTasksSatisfied)
                            }
                        }
                    }
                    .padding(12)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(result.allCorrect ? Color.green.opacity(0.18) : Color.orange.opacity(0.18))
                    .clipShape(RoundedRectangle(cornerRadius: 12))
                } else {
                    Button(quizBusy ? "…" : L10n.t("slides.checkAnswers", locale: locale, namespace: "coaching")) {
                        Task { await gradeQuiz(questions: questions) }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(quizBusy)
                }
            }
        }
    }

    @ViewBuilder
    private func slideCompletionSection(hasQuiz: Bool, hasQuestionnaire: Bool) -> some View {
        let showCompletionButton: Bool = {
            if currentCompletionStatus == .full { return false }
            if currentCompletionStatus == .partial && !embeddedTasksFullySatisfied { return false }
            if !hasQuiz && !hasQuestionnaire { return true }
            if hasQuestionnaire
                && (questionnaireResult != nil || detail?.questionnaireAnsweredInContext == true)
                && (embeddedTotalCount > 0 || currentCompletionStatus == .partial) {
                return true
            }
            if hasQuiz
                && (quizResult != nil || detail?.quizAttemptedInContext == true)
                && (embeddedTotalCount > 0 || currentCompletionStatus == .partial) {
                return true
            }
            return false
        }()

        if showCompletionButton {
            VStack(alignment: .leading, spacing: 10) {
                Divider()
                if !embeddedTasksSatisfied {
                    Text(
                        L10n.t("slides.remainingEmbeddedNotice", locale: locale, namespace: "coaching", params: ["count": String(remainingEmbeddedCount)])
                    )
                    .font(.caption.bold())
                    .foregroundStyle(.orange)
                }
                if let completeError {
                    Text(completeError)
                        .font(.caption)
                        .foregroundStyle(.red)
                }
                Button(
                    completeBusy
                        ? "…"
                        : (currentCompletionStatus == .partial
                            ? L10n.t("slides.completeForFull", locale: locale, namespace: "coaching")
                            : (activeTaskId != nil
                                ? L10n.t("slides.completeStepTask", locale: locale, namespace: "coaching")
                                : L10n.t("slides.completeSlide", locale: locale, namespace: "coaching")))
                ) {
                    Task { await completeSlide() }
                }
                .buttonStyle(.borderedProminent)
                .tint(Color(hex: "059669"))
                .disabled(completeBusy || !embeddedTasksSatisfied)
            }
        }
    }

    @ViewBuilder
    private var slidePrevNextFooter: some View {
        if let entry = selectedCourse, let slide = activeSlide,
           let idx = entry.slides.firstIndex(where: { $0.id == slide.id }) {
            let prev = idx > 0 ? entry.slides[idx - 1] : nil
            let next = idx + 1 < entry.slides.count ? entry.slides[idx + 1] : nil
            let prevLocked = prev.map { statusFor(slide: $0, in: entry) == .locked } ?? false
            let nextLocked = next.map { statusFor(slide: $0, in: entry) == .locked } ?? false

            Divider()
            HStack {
                if let prev {
                    Button {
                        Task { await openSlide(courseId: entry.course.id, slideId: prev.id, taskId: nil) }
                    } label: {
                        HStack(spacing: 4) {
                            Image(systemName: prevLocked ? "lock.fill" : "chevron.left")
                            Text(
                                prevLocked
                                    ? L10n.t("slides.lockedSlideIndex", locale: locale, namespace: "coaching", params: ["index": String(prev.orderIndex)])
                                    : L10n.t("slides.prevSlide", locale: locale, namespace: "coaching", params: ["index": String(prev.orderIndex)])
                            )
                        }
                    }
                    .buttonStyle(.bordered)
                    .disabled(prevLocked)
                }
                Spacer()
                if let next {
                    Button {
                        Task { await openSlide(courseId: entry.course.id, slideId: next.id, taskId: nil) }
                    } label: {
                        HStack(spacing: 4) {
                            Text(
                                nextLocked
                                    ? L10n.t("slides.lockedSlideIndex", locale: locale, namespace: "coaching", params: ["index": String(next.orderIndex)])
                                    : L10n.t("slides.nextSlide", locale: locale, namespace: "coaching", params: ["index": String(next.orderIndex)])
                            )
                            Image(systemName: nextLocked ? "lock.fill" : "chevron.right")
                        }
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(nextLocked)
                }
            }
        }
    }

    private var courseAccordionMenuSheet: some View {
        let groups = groupedCatalog
        return NavigationStack {
            List {
                Button(L10n.t("slides.allCourses", locale: locale, namespace: "coaching")) {
                    viewMode = .courses
                    selectedSlideId = nil
                    detail = nil
                    showCourseMenu = false
                }
                .foregroundStyle(.green)

                ForEach(groups) { group in
                    Section {
                        ForEach(group.items) { groupedItem in
                            let entry = groupedItem.item
                            let display = groupedItem.display
                            DisclosureGroup(
                                isExpanded: Binding(
                                    get: { expandedCourseIds.contains(entry.course.id) },
                                    set: { isOpen in
                                        if isOpen {
                                            expandedCourseIds.insert(entry.course.id)
                                        } else {
                                            expandedCourseIds.remove(entry.course.id)
                                        }
                                    }
                                )
                            ) {
                                Button(L10n.t("slides.viewSlideList", locale: locale, namespace: "coaching")) {
                                    selectedCourseId = entry.course.id
                                    selectedSlideId = nil
                                    detail = nil
                                    viewMode = .course
                                    showCourseMenu = false
                                }
                                .font(.caption.bold())
                                .foregroundStyle(.green)

                                ForEach(entry.slides) { slide in
                                    let status = statusFor(slide: slide, in: entry)
                                    let locked = status == .locked
                                    Button {
                                        showCourseMenu = false
                                        Task { await openSlide(courseId: entry.course.id, slideId: slide.id, taskId: nil) }
                                    } label: {
                                        HStack {
                                            Text("#\(slide.orderIndex)")
                                                .font(.caption.monospaced())
                                                .foregroundStyle(.secondary)
                                            Text(slide.localizedTitle(locale))
                                                .font(.subheadline)
                                                .foregroundStyle(selectedSlideId == slide.id ? .green : .primary)
                                            Spacer()
                                            if status == .cleared {
                                                Text("○")
                                                    .font(.subheadline.bold())
                                                    .foregroundStyle(Color(hex: "34d399"))
                                            } else if status == .partial {
                                                Text("△")
                                                    .font(.subheadline.bold())
                                                    .foregroundStyle(Color(hex: "fcd34d"))
                                            } else if locked {
                                                Image(systemName: "lock.fill")
                                                    .foregroundStyle(.secondary)
                                            }
                                        }
                                    }
                                    .disabled(locked)
                                }
                            } label: {
                                let cleared = entry.slides.filter(\.isCleared).count
                                HStack {
                                    Text(display.compactTitle)
                                        .font(.subheadline.bold())
                                    Spacer()
                                    Text("\(cleared)/\(entry.slides.count)")
                                        .font(.caption.monospacedDigit())
                                        .foregroundStyle(.secondary)
                                }
                            }
                        }
                    } header: {
                        if !group.category.isEmpty {
                            Text(group.category)
                                .font(.caption.bold())
                                .foregroundStyle(Color(hex: "6ee7b7"))
                        }
                    }
                }
            }
            .navigationTitle(L10n.t("slides.coursesAndSlides", locale: locale, namespace: "coaching"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(L10n.t("common.close", locale: locale, namespace: "coaching")) { showCourseMenu = false }
                }
            }
        }
    }


    private func slideStatuses(
        in entry: CoachingSlideCourseWithSlides
    ) -> [UUID: CoachingSlideStatus] {
        let inputs = entry.slides.map {
            CoachingSlideProgressInput(
                slideId: $0.id,
                orderIndex: $0.orderIndex,
                isCleared: $0.isCleared,
                completionStatus: $0.completionStatus,
                isDirectlyUnlocked: $0.isDirectlyUnlocked,
                isOnboardingDefault: $0.isOnboardingDefault
            )
        }
        var result: [UUID: CoachingSlideStatus] = [:]
        result.reserveCapacity(inputs.count)
        for input in inputs {
            result[input.slideId] = CoachingProgression.slideStatus(
                slide: input,
                slides: inputs,
                maxUnlockedOrder: entry.maxUnlockedOrder,
                isAdmin: isAdmin,
                allowsDefaultUnlock: entry.allowsDefaultUnlock
            )
        }
        return result
    }

    private func statusFor(
        slide: CoachingSlideListRow,
        in entry: CoachingSlideCourseWithSlides
    ) -> CoachingSlideStatus {
        CoachingProgression.slideStatus(
            slide: CoachingSlideProgressInput(
                slideId: slide.id,
                orderIndex: slide.orderIndex,
                isCleared: slide.isCleared,
                completionStatus: slide.completionStatus,
                isDirectlyUnlocked: slide.isDirectlyUnlocked,
                isOnboardingDefault: slide.isOnboardingDefault
            ),
            slides: entry.slides.map {
                CoachingSlideProgressInput(
                    slideId: $0.id,
                    orderIndex: $0.orderIndex,
                    isCleared: $0.isCleared,
                    completionStatus: $0.completionStatus,
                    isDirectlyUnlocked: $0.isDirectlyUnlocked,
                    isOnboardingDefault: $0.isOnboardingDefault
                )
            },
            maxUnlockedOrder: entry.maxUnlockedOrder,
            isAdmin: isAdmin,
            allowsDefaultUnlock: entry.allowsDefaultUnlock
        )
    }

    private func statusLabel(_ status: CoachingSlideStatus) -> String {
        switch status {
        case .cleared: return L10n.t("slides.statusFullAria", locale: locale, namespace: "coaching")
        case .partial: return L10n.t("slides.statusPartialAria", locale: locale, namespace: "coaching")
        case .unlocked: return L10n.t("slides.available", locale: locale, namespace: "coaching")
        case .locked: return L10n.t("readOnly.locked", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func initialLoad() async {
        loading = true
        defer { loading = false }
        await reloadCatalog()
        if let link = deepLink {
            await handleDeepLink(link)
        } else if let first = catalog.first {
            expandedCourseIds.insert(first.course.id)
        }
    }

    @MainActor
    private func reloadCatalog() async {
        guard let userId = appState.profile?.id else { return }
        catalog = (try? await SupabaseService.shared.fetchCoachingSlideCatalog(userId: userId)) ?? []
    }

    @MainActor
    private func handleDeepLink(_ link: CoachingSlideDeepLink) async {
        if catalog.isEmpty {
            await reloadCatalog()
        }
        let found = catalog.first(where: { entry in
            entry.slides.contains(where: { $0.id == link.slideId })
        })
        if found != nil || link.coachingTaskId != nil {
            await openSlide(courseId: found?.course.id, slideId: link.slideId, taskId: link.coachingTaskId)
        }
        deepLink = nil
    }

    @MainActor
    private func openSlide(courseId: UUID?, slideId: UUID, taskId: UUID?) async {
        selectedCourseId = courseId
        selectedSlideId = slideId
        activeTaskId = taskId
        if let courseId {
            expandedCourseIds.insert(courseId)
            expandedListCourseIds.insert(courseId)
        }
        viewMode = .slide
        answers = [:]
        quizResult = nil
        quizError = nil
        questionnaireTextAnswers = [:]
        questionnaireMultiAnswers = [:]
        questionnaireResult = nil
        questionnaireError = nil
        completeError = nil
        completedByButton = false
        lastCompletionStatus = nil
        embeddedError = nil
        loadingDetail = true
        defer { loadingDetail = false }
        let loadedDetail = try? await SupabaseService.shared.fetchCoachingSlideDetail(
            slideId: slideId,
            coachingTaskId: taskId
        )
        detail = loadedDetail
        if selectedCourseId == nil, let cid = loadedDetail?.courseId {
            selectedCourseId = cid
        }
        if let taskId, let userId = appState.profile?.id {
            activeTaskContext = try? await SupabaseService.shared.fetchCoachingDayTaskContext(
                taskId: taskId,
                userId: userId
            )
        } else {
            activeTaskContext = nil
        }
    }

    @MainActor
    private func refreshActiveSlideAfterGame() async {
        guard let slideId = selectedSlideId else { return }
        if let updated = try? await SupabaseService.shared.fetchCoachingSlideDetail(
            slideId: slideId,
            coachingTaskId: activeTaskId
        ) {
            detail = updated
        }
        if let taskId = activeTaskId, let userId = appState.profile?.id {
            activeTaskContext = try? await SupabaseService.shared.fetchCoachingDayTaskContext(
                taskId: taskId,
                userId: userId
            )
        }
        await reloadCatalog()
    }

    private func embeddedTaskTypeLabel(_ type: String) -> String {
        switch type {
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

    private func launchEmbeddedGameTask(_ block: CoachingSlideBlockDTO) {
        guard let slideId = selectedSlideId,
              let blockId = block.id, !blockId.isEmpty,
              let userId = appState.profile?.id,
              let virtualTask = CoachingTaskLaunch.virtualTaskRow(
                from: block,
                slideId: slideId,
                userId: userId
              ) else {
            launchError = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
            return
        }
        if virtualTask.taskType == "fantasy" {
            guard let hash = CoachingTaskLaunch.webGameHashForEmbeddedBlock(
                slideId: slideId,
                block: block,
                coachingTaskId: activeTaskId,
                userId: userId
            ) else {
                launchError = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
                return
            }
            webGameLaunch = CoachingWebGameLaunch(hash: hash)
            return
        }
        if CoachingTaskLaunch.supportsNativeLaunch(virtualTask.taskType) {
            let target = AssignmentClearTarget.coachingSlideEmbeddedTask(
                slideId: slideId,
                blockId: blockId,
                coachingTaskId: activeTaskId
            )
            nativeLaunchTrigger = CoachingNativeLaunchTrigger(
                id: UUID(),
                task: virtualTask,
                clearTargetOverride: target
            )
            return
        }
        guard let hash = CoachingTaskLaunch.webGameHashForEmbeddedBlock(
            slideId: slideId,
            block: block,
            coachingTaskId: activeTaskId,
            userId: userId
        ) else {
            launchError = L10n.t("launcher.cannotLaunch", locale: locale, namespace: "coaching")
            return
        }
        webGameLaunch = CoachingWebGameLaunch(hash: hash)
    }

    @MainActor
    private func skipEmbeddedGameTask(blockId: String) async {
        guard let slideId = selectedSlideId else { return }
        skipEmbeddedBusyId = blockId
        embeddedError = nil
        defer { skipEmbeddedBusyId = nil }
        do {
            _ = try await SupabaseService.shared.skipCoachingSlideEmbeddedTask(
                slideId: slideId,
                blockId: blockId,
                coachingTaskId: activeTaskId
            )
            await refreshActiveSlideAfterGame()
        } catch {
            embeddedError = L10n.t("plan.skipFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func submitQuestionnaire(questions: [CoachingQuestionnaireQuestionDTO]) async {
        guard let slideId = selectedSlideId else { return }
        var payload: [String: CoachingQuestionnaireAnswerValue] = [:]
        for question in questions {
            if question.type == "multi_choice" {
                let values = Array(questionnaireMultiAnswers[question.id] ?? []).sorted()
                if question.required == true && values.isEmpty {
                    questionnaireError = L10n.t("slides.questionnaireRequiredError", locale: locale, namespace: "coaching")
                    return
                }
                if !values.isEmpty {
                    payload[question.id] = .multi(values)
                }
            } else {
                let val = (questionnaireTextAnswers[question.id] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                if question.required == true && val.isEmpty {
                    questionnaireError = L10n.t("slides.questionnaireRequiredError", locale: locale, namespace: "coaching")
                    return
                }
                if !val.isEmpty {
                    payload[question.id] = .string(val)
                }
            }
        }
        questionnaireBusy = true
        questionnaireError = nil
        defer { questionnaireBusy = false }
        do {
            let result = try await SupabaseService.shared.submitCoachingSlideQuestionnaire(
                slideId: slideId,
                answers: payload,
                coachingTaskId: activeTaskId
            )
            questionnaireResult = result
            if result.cleared {
                let status = CoachingCompletionStatus(rawValue: result.completionStatus ?? "full") ?? .full
                lastCompletionStatus = status
                if result.dayJustCompleted, let dayId = activeTaskContext?.dayId {
                    let dayStatus = CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? status.rawValue) ?? status
                    onStepJustCompleted?(dayId, dayStatus)
                }
            }
            await refreshActiveSlideAfterGame()
        } catch {
            questionnaireError = L10n.t("slides.questionnaireSubmitFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func completeSlide() async {
        guard let slideId = selectedSlideId else { return }
        completeBusy = true
        completeError = nil
        defer { completeBusy = false }
        do {
            let result = try await SupabaseService.shared.completeCoachingSlide(
                slideId: slideId,
                coachingTaskId: activeTaskId
            )
            if result.cleared {
                let status = CoachingCompletionStatus(rawValue: result.completionStatus ?? "full") ?? .full
                completedByButton = true
                lastCompletionStatus = status
                await refreshActiveSlideAfterGame()
                if result.dayJustCompleted, let dayId = activeTaskContext?.dayId {
                    let dayStatus = CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? status.rawValue) ?? status
                    onStepJustCompleted?(dayId, dayStatus)
                }
            } else if result.reason == "embedded_tasks_incomplete" {
                completeError = L10n.t("slides.completeNeedEmbedded", locale: locale, namespace: "coaching", params: ["count": String(result.remainingEmbeddedCount)])
            } else if result.reason == "questionnaire_required" {
                completeError = L10n.t("slides.completeNeedQuestionnaire", locale: locale, namespace: "coaching")
            } else if result.reason == "quiz_required" {
                completeError = L10n.t("slides.completeNeedQuiz", locale: locale, namespace: "coaching")
            } else {
                completeError = L10n.t("slides.completeFailed", locale: locale, namespace: "coaching")
            }
        } catch {
            completeError = L10n.t("slides.completeFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func gradeQuiz(questions: [CoachingQuizQuestionDTO]) async {
        guard let slideId = selectedSlideId else { return }
        let unanswered = questions.filter { answers[$0.id] == nil }
        if !unanswered.isEmpty {
            quizError = L10n.t("slides.quizSelectAllError", locale: locale, namespace: "coaching")
            return
        }
        quizBusy = true
        quizError = nil
        defer { quizBusy = false }
        do {
            let result = try await SupabaseService.shared.submitCoachingSlideQuiz(
                slideId: slideId,
                answers: answers,
                coachingTaskId: activeTaskId,
                markCleared: false
            )
            quizResult = result
            if result.cleared {
                let status = CoachingCompletionStatus(rawValue: result.completionStatus ?? "full") ?? .full
                lastCompletionStatus = status
                await refreshActiveSlideAfterGame()
                if result.dayJustCompleted, let dayId = activeTaskContext?.dayId {
                    let dayStatus = CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? status.rawValue) ?? status
                    onStepJustCompleted?(dayId, dayStatus)
                }
            }
        } catch {
            quizError = L10n.t("slides.gradeFailed", locale: locale, namespace: "coaching")
        }
    }

    @MainActor
    private func markClearedAnyway() async {
        guard let slideId = selectedSlideId else { return }
        quizBusy = true
        quizError = nil
        defer { quizBusy = false }
        do {
            let result = try await SupabaseService.shared.submitCoachingSlideQuiz(
                slideId: slideId,
                answers: answers,
                coachingTaskId: activeTaskId,
                markCleared: true
            )
            quizResult = result
            if result.cleared {
                let status = CoachingCompletionStatus(rawValue: result.completionStatus ?? "full") ?? .full
                lastCompletionStatus = status
            }
            await refreshActiveSlideAfterGame()
            if result.cleared && result.dayJustCompleted, let dayId = activeTaskContext?.dayId {
                let dayStatus = CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? "full") ?? .full
                onStepJustCompleted?(dayId, dayStatus)
            }
        } catch {
            quizError = L10n.t("slides.markClearedFailed", locale: locale, namespace: "coaching")
        }
    }
}
