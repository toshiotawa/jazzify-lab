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
                    Text(locale == .ja ? "公開中のスライドコースはまだありません。" : "No slide courses published yet.")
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
            locale == .ja ? "お知らせ" : "Notice",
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
                title: localized(entry.course.title, entry.course.titleEn),
                category: localized(entry.course.category ?? "", entry.course.categoryEn ?? "")
            )
        }
    }

    private func displayFor(_ course: CoachingSlideCourseRow) -> CoachingCourseDisplay {
        CoachingCourseGrouping.resolveDisplay(
            title: localized(course.title, course.titleEn),
            category: localized(course.category ?? "", course.categoryEn ?? "")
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
                        Text(locale == .ja ? "コース一覧" : "Courses")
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
                    Text(locale == .ja ? "メニュー" : "Menu")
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
                                    locale == .ja
                                        ? "\(group.items.count)コース · \(groupCleared)/\(groupTotal)"
                                        : "\(group.items.count) \(group.items.count == 1 ? "course" : "courses") · \(groupCleared)/\(groupTotal)"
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
        let desc = localized(entry.course.description, entry.course.descriptionEn)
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
                    Text(locale == .ja ? "このコースにスライドはまだありません。" : "No slides in this course yet.")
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
                                Text(localized(slide.title, slide.titleEn))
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
                                    Text(localized(slide.title, slide.titleEn))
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
                                        Text(locale == .ja ? "閲覧可能" : "Available")
                                            .font(.caption2.bold())
                                            .padding(.horizontal, 6)
                                            .padding(.vertical, 3)
                                            .background(Color.mint.opacity(0.18))
                                            .foregroundStyle(.mint)
                                            .cornerRadius(4)
                                    }
                                    Image(systemName: "chevron.right")
                                        .font(.caption)
                                        .foregroundStyle(Color(hex: "cbd5e1"))
                                }
                                .frame(maxWidth: .infinity, alignment: .leading)
                                .padding(.vertical, 8)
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
                    Text(locale == .ja ? "クリア \(cleared)/\(total)" : "Cleared \(cleared)/\(total)")
                        .font(.caption2.bold().monospacedDigit())
                        .foregroundStyle(Color(hex: "34d399"))
                        .padding(.horizontal, 7)
                        .padding(.vertical, 2.5)
                        .background(Color.green.opacity(0.16))
                        .clipShape(Capsule())
                    if partialCount > 0 {
                        Text(locale == .ja ? "一部クリア △\(partialCount)" : "△ \(partialCount)")
                            .font(.caption2.bold().monospacedDigit())
                            .foregroundStyle(Color(hex: "fde68a"))
                            .padding(.horizontal, 7)
                            .padding(.vertical, 2.5)
                            .background(Color.orange.opacity(0.18))
                            .clipShape(Capsule())
                    }
                    Text(
                        accessibleCount > 0
                            ? (locale == .ja ? "閲覧可能 \(accessibleCount)/\(total)" : "Available \(accessibleCount)/\(total)")
                            : (locale == .ja ? "未解放" : "Locked")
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
                    let desc = localized(entry.course.description, entry.course.descriptionEn)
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
                                    Text(localized(slide.title, slide.titleEn))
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
                                } else {
                                    Image(systemName: locked ? "lock.fill" : "chevron.right")
                                        .foregroundStyle(.secondary)
                                }
                            }
                            .padding(12)
                            .background(Color.white.opacity(0.06))
                            .clipShape(RoundedRectangle(cornerRadius: 12))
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
                    Text(locale == .ja ? "このスライドはまだ解放されていません。" : "This slide is locked.")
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
                return locale == .ja
                    ? "ゲーム課題：\(embeddedFullCompletedCount) / \(embeddedTotalCount) クリア（任意：クリアしなくても完了できます）"
                    : "Practice games: \(embeddedFullCompletedCount) / \(embeddedTotalCount) cleared (optional — you can complete this slide anytime)"
            }
            if embeddedTasksFullySatisfied {
                return locale == .ja
                    ? "ゲーム課題のクリア条件を達成しました（\(embeddedFullCompletedCount) / \(embeddedEffectiveRequiredCount) ○）"
                    : "Game requirement cleared (\(embeddedFullCompletedCount) / \(embeddedEffectiveRequiredCount) ○)"
            }
            if embeddedTasksSatisfied {
                let skipCount = max(embeddedCompletedCount - embeddedFullCompletedCount, 0)
                return locale == .ja
                    ? "スキップを含めて完了可能です（通常クリア \(embeddedFullCompletedCount)・スキップ \(skipCount) → △ 一部クリア）"
                    : "Ready to complete with skips (\(embeddedFullCompletedCount) cleared, \(skipCount) skipped — counts as △)"
            }
            if embeddedEffectiveRequiredCount < embeddedTotalCount {
                return locale == .ja
                    ? "全\(embeddedTotalCount)問中 \(embeddedEffectiveRequiredCount)問完了（スキップ可）で完了ボタンが押せます（現在 \(embeddedCompletedCount) / \(embeddedEffectiveRequiredCount)）"
                    : "Complete \(embeddedEffectiveRequiredCount) of \(embeddedTotalCount) game challenges to unlock completion (\(embeddedCompletedCount) / \(embeddedEffectiveRequiredCount))"
            }
            return locale == .ja
                ? "全\(embeddedEffectiveRequiredCount)問完了（スキップ可）で完了ボタンが押せます（現在 \(embeddedCompletedCount) / \(embeddedEffectiveRequiredCount)）"
                : "Complete all \(embeddedEffectiveRequiredCount) game challenges to unlock completion (\(embeddedCompletedCount) / \(embeddedEffectiveRequiredCount))"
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
                    Text(locale == .ja ? "← 練習プランに戻る" : "← Back to practice plan")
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
                if let title = detail.title {
                    Text(localized(title, detail.titleEn ?? title))
                        .font(.title3.bold())
                }
                Spacer()
                if status == .full {
                    Text(locale == .ja ? "○ 完全クリア" : "○ Cleared")
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "6ee7b7"))
                } else if status == .partial {
                    Text(locale == .ja ? "△ 一部クリア" : "△ Partial")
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
                let bodyText = (locale == .en && block.textEn?.isEmpty == false)
                    ? (block.textEn ?? "")
                    : (block.text ?? "")
                ExternalHttpsText(text: bodyText)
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
        let title = localized(block.title ?? "", block.titleEn ?? "")
        let desc = localized(block.description ?? "", block.descriptionEn ?? "")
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
                return locale == .ja ? "もう一度プレイ" : "Play again"
            }
            if isSkipped {
                return locale == .ja ? "再挑戦する →" : "Retry challenge →"
            }
            return locale == .ja ? "課題に挑戦する →" : "Start challenge →"
        }()
        let actionTint: Color = isFullCleared
            ? Color.gray.opacity(0.5)
            : (isSkipped ? Color.orange : Color(hex: "7c3aed"))
        let skipLabel: String = skipEmbeddedBusyId == blockId
            ? (locale == .ja ? "スキップ中…" : "Skipping…")
            : (locale == .ja ? "この課題をスキップして進む" : "Skip this task and continue")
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
                Text(locale == .ja ? "○ クリア済み" : "○ Cleared")
                    .font(.caption2.bold())
                    .foregroundStyle(Color(hex: "6ee7b7"))
            } else if isSkipped {
                Text(locale == .ja ? "△ スキップ済み" : "△ Skipped")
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
                    Text(locale == .ja ? "アンケート" : "Questionnaire")
                        .font(.headline)
                    Spacer()
                    if let count = detail?.questionnaireSubmissionCount, count > 0 {
                        Text(
                            locale == .ja
                                ? "\(count)回回答済み（何度でも追記可）"
                                : "Submitted \(count) time\(count == 1 ? "" : "s")"
                        )
                        .font(.caption)
                        .foregroundStyle(.green)
                    }
                }

                ForEach(Array(questions.enumerated()), id: \.element.id) { idx, question in
                    let prompt = localized(question.prompt, question.promptEn ?? "")
                    let placeholder = localized(question.placeholder ?? "", question.placeholderEn ?? "")
                    VStack(alignment: .leading, spacing: 8) {
                        HStack(spacing: 4) {
                            Text("Q\(idx + 1). \(prompt)")
                                .font(.subheadline.bold())
                            if question.required == true {
                                Text(locale == .ja ? "*必須" : "*Required")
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
                                        Text(localized(option.label, option.labelEn ?? ""))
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
                                        Text(localized(option.label, option.labelEn ?? ""))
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
                                ? (locale == .ja ? "回答を保存し、クリアになりました！" : "Response saved and marked complete!")
                                : embeddedTasksSatisfied
                                    ? (locale == .ja
                                        ? "回答を保存しました！下の完了ボタンからスライドを完了してください。"
                                        : "Response saved! Tap Complete below to finish this slide.")
                                    : (locale == .ja
                                        ? "回答を保存しました！ゲーム課題をあと\(remainingEmbeddedCount)個クリアすると下の完了ボタンが押せます。"
                                        : "Response saved! Clear \(remainingEmbeddedCount) more game challenge(s), then tap Complete below.")
                        )
                        .font(.subheadline.bold())
                        .foregroundStyle(clearedNow ? .green : .orange)
                        Button(locale == .ja ? "新しくもう一度回答する" : "Submit another response") {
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
                        : (locale == .ja ? "アンケートを送信する" : "Submit questionnaire")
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
                    Text(locale == .ja ? "確認クイズ" : "Check Quiz")
                        .font(.headline)
                    Spacer()
                    Text(
                        locale == .ja
                            ? "全 \(questions.count) 問"
                            : (questions.count == 1 ? "1 question" : "\(questions.count) questions")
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
                                    ? (locale == .ja ? "○ 正解" : "✓ Correct")
                                    : (locale == .ja ? "× 不正解" : "✕ Incorrect")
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
                            locale == .ja
                                ? "結果：\(result.totalCount)問中 \(result.correctCount)問 正解"
                                : "Score: \(result.correctCount) / \(result.totalCount) correct"
                        )
                        .font(.headline)
                        if result.cleared {
                            Text(locale == .ja ? "このスライドをクリアしました！" : "Slide cleared!")
                                .font(.caption.bold())
                                .foregroundStyle(.green)
                            Button(locale == .ja ? "もう一度" : "Play again") {
                                quizResult = nil
                                quizError = nil
                                answers = [:]
                            }
                            .buttonStyle(.bordered)
                            .disabled(quizBusy)
                        } else {
                            if !embeddedTasksSatisfied {
                                Text(
                                    locale == .ja
                                        ? "ゲーム課題をあと\(remainingEmbeddedCount)個クリアすると下の完了ボタンが押せます。"
                                        : "Clear \(remainingEmbeddedCount) more game challenge(s), then tap Complete below."
                                )
                                .font(.caption.bold())
                                .foregroundStyle(.orange)
                            }
                            HStack(spacing: 10) {
                                Button(locale == .ja ? "もう一度挑戦する" : "Try again") {
                                    quizResult = nil
                                    quizError = nil
                                }
                                .buttonStyle(.bordered)
                                .disabled(quizBusy)

                                Button(quizBusy ? "…" : (locale == .ja ? "このままクリアにする" : "Mark cleared")) {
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
                    Button(quizBusy ? "…" : (locale == .ja ? "回答を判定する" : "Check answers")) {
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
                        locale == .ja
                            ? "上のゲーム課題をあと\(remainingEmbeddedCount)個クリア（またはスキップ）すると完了ボタンが押せます。"
                            : "Complete \(remainingEmbeddedCount) more game challenge(s) above (or skip) to enable the complete button."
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
                            ? (locale == .ja ? "通常クリア（○）にする" : "Complete for ○")
                            : (activeTaskId != nil
                                ? (locale == .ja ? "このステップのスライド課題を完了する" : "Complete this step’s slide task")
                                : (locale == .ja ? "このスライドを完了する" : "Complete this slide")))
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
                                    ? (locale == .ja ? "ロック中 (#\(prev.orderIndex))" : "Locked (#\(prev.orderIndex))")
                                    : (locale == .ja ? "前へ (#\(prev.orderIndex))" : "Prev (#\(prev.orderIndex))")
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
                                    ? (locale == .ja ? "ロック中 (#\(next.orderIndex))" : "Locked (#\(next.orderIndex))")
                                    : (locale == .ja ? "次へ (#\(next.orderIndex))" : "Next (#\(next.orderIndex))")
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
                Button(locale == .ja ? "コース一覧トップへ" : "All courses") {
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
                                Button(locale == .ja ? "このコースの一覧を見る →" : "View slide list →") {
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
                                            Text(localized(slide.title, slide.titleEn))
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
            .navigationTitle(locale == .ja ? "コース・スライドメニュー" : "Courses & Slides")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(locale == .ja ? "閉じる" : "Close") { showCourseMenu = false }
                }
            }
        }
    }

    private func localized(_ ja: String, _ en: String) -> String {
        locale == .en && !en.isEmpty ? en : ja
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
        case .cleared: return locale == .ja ? "完全クリア（○）" : "Cleared (○)"
        case .partial: return locale == .ja ? "一部クリア（△）" : "Partial (△)"
        case .unlocked: return locale == .ja ? "閲覧可能" : "Available"
        case .locked: return locale == .ja ? "ロック中" : "Locked"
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
        case "defense": return locale == .ja ? "フレーズディフェンス" : "Phrase Defense"
        case "ear_training": return locale == .ja ? "譜面バトル" : "Staff battle"
        case "survival": return locale == .ja ? "サバイバル" : "Survival"
        case "training": return locale == .ja ? "トレーニング" : "Training"
        case "training_goal_set": return locale == .ja ? "トレーニング目標" : "Training goals"
        case "balloon_rush": return locale == .ja ? "バルーンラッシュ" : "Balloon Rush"
        case "video_lesson": return locale == .ja ? "動画" : "Video"
        case "fantasy": return locale == .ja ? "ファンタジー" : "Fantasy"
        case "input_tutorial": return locale == .ja ? "入力チュートリアル" : "Input tutorial"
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
            launchError = locale == .ja ? "起動できない課題です。" : "This task cannot be launched."
            return
        }
        if virtualTask.taskType == "fantasy" {
            guard let hash = CoachingTaskLaunch.webGameHashForEmbeddedBlock(
                slideId: slideId,
                block: block,
                coachingTaskId: activeTaskId,
                userId: userId
            ) else {
                launchError = locale == .ja ? "起動できない課題です。" : "This task cannot be launched."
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
            launchError = locale == .ja ? "起動できない課題です。" : "This task cannot be launched."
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
            embeddedError = locale == .ja
                ? "この課題のスキップに失敗しました。"
                : "Could not skip this game challenge."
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
                    questionnaireError = locale == .ja
                        ? "必須項目をすべて入力・選択してから送信してください。"
                        : "Please answer all required questions before submitting."
                    return
                }
                if !values.isEmpty {
                    payload[question.id] = .multi(values)
                }
            } else {
                let val = (questionnaireTextAnswers[question.id] ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
                if question.required == true && val.isEmpty {
                    questionnaireError = locale == .ja
                        ? "必須項目をすべて入力・選択してから送信してください。"
                        : "Please answer all required questions before submitting."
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
            questionnaireError = locale == .ja
                ? "アンケートの送信に失敗しました。"
                : "Could not submit your questionnaire."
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
                completeError = locale == .ja
                    ? "完了するにはゲーム課題をあと\(result.remainingEmbeddedCount)個クリアしてください。"
                    : "Clear \(result.remainingEmbeddedCount) more game challenge(s) before completing."
            } else if result.reason == "questionnaire_required" {
                completeError = locale == .ja
                    ? "先にアンケートを送信してから完了してください。"
                    : "Please submit the questionnaire before completing."
            } else if result.reason == "quiz_required" {
                completeError = locale == .ja
                    ? "先に確認クイズに回答してから完了してください。"
                    : "Please complete the check quiz before completing."
            } else {
                completeError = locale == .ja ? "完了記録に失敗しました。" : "Could not complete this slide."
            }
        } catch {
            completeError = locale == .ja ? "完了記録に失敗しました。" : "Could not complete this slide."
        }
    }

    @MainActor
    private func gradeQuiz(questions: [CoachingQuizQuestionDTO]) async {
        guard let slideId = selectedSlideId else { return }
        let unanswered = questions.filter { answers[$0.id] == nil }
        if !unanswered.isEmpty {
            quizError = locale == .ja
                ? "すべての設問を選択してから判定してください。"
                : "Please select an answer for every question before grading."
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
            quizError = locale == .ja ? "採点に失敗しました。" : "Could not grade your answers."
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
            quizError = locale == .ja ? "クリア記録に失敗しました。" : "Could not mark cleared."
        }
    }
}
