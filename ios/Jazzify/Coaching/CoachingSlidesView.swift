import AVFoundation
import SwiftUI

struct CoachingSlidesView: View {
    @EnvironmentObject var appState: AppState
    @Binding var deepLink: CoachingSlideDeepLink?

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
    @State private var activeTaskCompleted: Bool?
    @State private var detail: CoachingSlideDetailDTO?
    @State private var loadingDetail = false

    @State private var answers: [String: String] = [:]
    @State private var quizResult: CoachingSlideQuizSubmitResult?
    @State private var quizBusy = false
    @State private var quizError: String?

    @State private var showCourseMenu = false
    @State private var expandedCourseIds: Set<UUID> = []
    @State private var zoomItem: ZoomItem?

    private var locale: AppLocale { appState.locale }
    private var isAdmin: Bool { appState.profile?.isAdmin == true }

    private struct ZoomItem: Identifiable {
        let id = UUID()
        let url: URL
    }

    var body: some View {
        VStack(spacing: 0) {
            breadcrumbBar
            Divider().background(Color.white.opacity(0.12))
            Group {
                if loading {
                    ProgressView()
                        .frame(maxWidth: .infinity, maxHeight: .infinity)
                } else if catalog.isEmpty {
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
        .task { await initialLoad() }
        .task(id: activeTaskId) {
            guard let taskId = activeTaskId, let userId = appState.profile?.id else {
                activeTaskCompleted = nil
                return
            }
            let row = try? await SupabaseService.shared.fetchCoachingDayTaskById(taskId: taskId, userId: userId)
            activeTaskCompleted = row?.isCompleted
        }
        .onChange(of: deepLink) { next in
            guard let next else { return }
            Task { await handleDeepLink(next) }
        }
        .sheet(isPresented: $showCourseMenu) {
            courseAccordionMenuSheet
        }
        .sheet(item: $zoomItem) { item in
            CoachingZoomableImageSheet(url: item.url, locale: locale)
        }
    }

    private var selectedCourse: CoachingSlideCourseWithSlides? {
        guard let selectedCourseId else { return nil }
        return catalog.first(where: { $0.course.id == selectedCourseId })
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
                            Text(localized(course.course.title, course.course.titleEn))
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
        ScrollView {
            LazyVStack(spacing: 12) {
                ForEach(catalog) { entry in
                    let total = entry.slides.count
                    let cleared = entry.slides.filter(\.isCleared).count
                    let unlockedLimit = isAdmin ? total : min(entry.maxUnlockedOrder, total)
                    Button {
                        selectedCourseId = entry.course.id
                        expandedCourseIds.insert(entry.course.id)
                        viewMode = .course
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            HStack {
                                Text(localized(entry.course.title, entry.course.titleEn))
                                    .font(.headline)
                                    .foregroundStyle(.primary)
                                Spacer()
                                Image(systemName: "chevron.right")
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                            let desc = localized(entry.course.description, entry.course.descriptionEn)
                            if !desc.isEmpty {
                                Text(desc)
                                    .font(.caption)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(2)
                            }
                            HStack(spacing: 8) {
                                Text(locale == .ja ? "クリア \(cleared)/\(total)" : "Cleared \(cleared)/\(total)")
                                    .font(.caption2.bold())
                                    .foregroundStyle(.green)
                                    .padding(.horizontal, 8)
                                    .padding(.vertical, 3)
                                    .background(Color.green.opacity(0.15))
                                    .clipShape(Capsule())
                                Text(
                                    unlockedLimit > 0
                                        ? (locale == .ja ? "#\(unlockedLimit)まで解放" : "Up to #\(unlockedLimit)")
                                        : (locale == .ja ? "未解放" : "Locked")
                                )
                                .font(.caption2)
                                .foregroundStyle(.secondary)
                                .padding(.horizontal, 8)
                                .padding(.vertical, 3)
                                .background(Color.white.opacity(0.08))
                                .clipShape(Capsule())
                            }
                        }
                        .padding()
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .background(Color.white.opacity(0.06))
                        .clipShape(RoundedRectangle(cornerRadius: 12))
                    }
                    .buttonStyle(.plain)
                }
            }
            .padding()
        }
    }

    @ViewBuilder
    private var courseSlidesListView: some View {
        if let entry = selectedCourse {
            ScrollView {
                VStack(alignment: .leading, spacing: 12) {
                    Text(localized(entry.course.title, entry.course.titleEn))
                        .font(.title3.bold())
                    let desc = localized(entry.course.description, entry.course.descriptionEn)
                    if !desc.isEmpty {
                        Text(desc)
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    ForEach(entry.slides) { slide in
                        let status = statusFor(slide: slide, in: entry)
                        let locked = status == .locked
                        Button {
                            Task { await openSlide(courseId: entry.course.id, slideId: slide.id, taskId: nil) }
                        } label: {
                            HStack(spacing: 12) {
                                Text("#\(slide.orderIndex)")
                                    .font(.subheadline.bold())
                                    .frame(width: 38, height: 38)
                                    .background(status == .cleared ? Color.green.opacity(0.25) : Color.white.opacity(0.08))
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
                                Image(systemName: status == .cleared ? "checkmark.circle.fill" : (locked ? "lock.fill" : "chevron.right"))
                                    .foregroundStyle(status == .cleared ? .green : .secondary)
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
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if loadingDetail {
                    ProgressView()
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 40)
                } else if let detail, !detail.locked {
                    slideHeader(detail)
                    slideBlocks(detail.blocks ?? [])
                    slideQuizSection(detail.quizQuestions ?? [])
                    slidePrevNextFooter
                } else {
                    Text(locale == .ja ? "このスライドはまだ解放されていません。" : "This slide is locked.")
                        .foregroundStyle(.secondary)
                }
            }
            .padding()
        }
    }

    private var displaySlideCleared: Bool {
        if activeTaskId != nil {
            return activeTaskCompleted == true || quizResult?.cleared == true
        }
        return activeSlide?.isCleared == true || quizResult?.cleared == true
    }

    @ViewBuilder
    private func slideHeader(_ detail: CoachingSlideDetailDTO) -> some View {
        let cleared = displaySlideCleared
        VStack(alignment: .leading, spacing: 4) {
            if let course = selectedCourse, let slide = activeSlide {
                Text("\(localized(course.course.title, course.course.titleEn)) · #\(slide.orderIndex)")
                    .font(.caption.bold())
                    .foregroundStyle(.green)
            }
            HStack {
                if let title = detail.title {
                    Text(localized(title, detail.titleEn ?? title))
                        .font(.title3.bold())
                }
                Spacer()
                if cleared {
                    Label(locale == .ja ? "クリア済み" : "Cleared", systemImage: "checkmark.circle.fill")
                        .font(.caption.bold())
                        .foregroundStyle(.green)
                }
            }
        }
    }

    @ViewBuilder
    private func slideBlocks(_ blocks: [CoachingSlideBlockDTO]) -> some View {
        ForEach(Array(blocks.enumerated()), id: \.offset) { _, block in
            switch block.type {
            case "text":
                ExternalHttpsText(text: block.text ?? "")
                    .font(.body)
            case "image":
                if let urlString = block.url, let url = URL(string: urlString) {
                    VStack(alignment: .leading, spacing: 4) {
                        AsyncImage(url: url) { image in
                            image
                                .resizable()
                                .scaledToFit()
                                .clipShape(RoundedRectangle(cornerRadius: 10))
                                .onTapGesture { zoomItem = ZoomItem(url: url) }
                        } placeholder: {
                            ProgressView()
                                .frame(maxWidth: .infinity, minHeight: 120)
                        }
                        if let caption = block.caption, !caption.isEmpty {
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

    @ViewBuilder
    private func slideQuizSection(_ questions: [CoachingQuizQuestionDTO]) -> some View {
        let cleared = displaySlideCleared
        if !questions.isEmpty {
            VStack(alignment: .leading, spacing: 14) {
                Divider()
                HStack {
                    Text(locale == .ja ? "確認クイズ" : "Check Quiz")
                        .font(.headline)
                    Spacer()
                    Text(locale == .ja ? "全 \(questions.count) 問" : "\(questions.count) questions")
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }

                ForEach(Array(questions.enumerated()), id: \.element.id) { idx, question in
                    let feedback = quizResult?.results.first(where: { $0.questionId == question.id })
                    VStack(alignment: .leading, spacing: 8) {
                        Text("Q\(idx + 1). \(question.prompt)")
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
                                    Text(option.label)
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
                                .disabled(quizBusy)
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
        } else if !cleared {
            Divider()
            Button(
                quizBusy
                    ? "…"
                    : (activeTaskId != nil
                        ? (locale == .ja ? "この日の課題をクリアにする" : "Mark this day’s task complete")
                        : (locale == .ja ? "このスライドをクリアにする" : "Mark slide cleared"))
            ) {
                Task { await markClearedAnyway() }
            }
            .buttonStyle(.borderedProminent)
            .disabled(quizBusy)
        }
    }

    @ViewBuilder
    private var slidePrevNextFooter: some View {
        if let entry = selectedCourse, let slide = activeSlide,
           let idx = entry.slides.firstIndex(where: { $0.id == slide.id }) {
            let prev = idx > 0 ? entry.slides[idx - 1] : nil
            let next = idx + 1 < entry.slides.count ? entry.slides[idx + 1] : nil
            let nextLocked = next.map { statusFor(slide: $0, in: entry) == .locked } ?? false

            Divider()
            HStack {
                if let prev {
                    Button {
                        Task { await openSlide(courseId: entry.course.id, slideId: prev.id, taskId: nil) }
                    } label: {
                        Label(
                            locale == .ja ? "前へ (#\(prev.orderIndex))" : "Prev (#\(prev.orderIndex))",
                            systemImage: "chevron.left"
                        )
                    }
                    .buttonStyle(.bordered)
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
        NavigationStack {
            List {
                Button(locale == .ja ? "コース一覧トップへ" : "All courses") {
                    viewMode = .courses
                    selectedSlideId = nil
                    detail = nil
                    showCourseMenu = false
                }
                .foregroundStyle(.green)

                ForEach(catalog) { entry in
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
                                        Image(systemName: "checkmark.circle.fill")
                                            .foregroundStyle(.green)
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
                            Text(localized(entry.course.title, entry.course.titleEn))
                                .font(.subheadline.bold())
                            Spacer()
                            Text("\(cleared)/\(entry.slides.count)")
                                .font(.caption)
                                .foregroundStyle(.secondary)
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

    private func statusFor(
        slide: CoachingSlideListRow,
        in entry: CoachingSlideCourseWithSlides
    ) -> CoachingSlideStatus {
        CoachingProgression.slideStatus(
            slide: CoachingSlideProgressInput(
                slideId: slide.id,
                orderIndex: slide.orderIndex,
                isCleared: slide.isCleared
            ),
            slides: entry.slides.map {
                CoachingSlideProgressInput(
                    slideId: $0.id,
                    orderIndex: $0.orderIndex,
                    isCleared: $0.isCleared
                )
            },
            maxUnlockedOrder: entry.maxUnlockedOrder,
            isAdmin: isAdmin
        )
    }

    private func statusLabel(_ status: CoachingSlideStatus) -> String {
        switch status {
        case .cleared: return locale == .ja ? "クリア済み" : "Cleared"
        case .unlocked: return locale == .ja ? "閲覧可能" : "Available"
        case .locked: return locale == .ja ? "ロック中" : "Locked"
        }
    }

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

    private func reloadCatalog() async {
        guard let userId = appState.profile?.id else { return }
        catalog = (try? await SupabaseService.shared.fetchCoachingSlideCatalog(userId: userId)) ?? []
    }

    private func handleDeepLink(_ link: CoachingSlideDeepLink) async {
        if catalog.isEmpty {
            await reloadCatalog()
        }
        if let found = catalog.first(where: { entry in
            entry.slides.contains(where: { $0.id == link.slideId })
        }) {
            await openSlide(courseId: found.course.id, slideId: link.slideId, taskId: link.coachingTaskId)
        }
        deepLink = nil
    }

    private func openSlide(courseId: UUID, slideId: UUID, taskId: UUID?) async {
        selectedCourseId = courseId
        selectedSlideId = slideId
        activeTaskId = taskId
        expandedCourseIds.insert(courseId)
        viewMode = .slide
        answers = [:]
        quizResult = nil
        quizError = nil
        loadingDetail = true
        defer { loadingDetail = false }
        detail = try? await SupabaseService.shared.fetchCoachingSlideDetail(slideId: slideId)
    }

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
                activeTaskCompleted = true
                await reloadCatalog()
            }
        } catch {
            quizError = locale == .ja ? "採点に失敗しました。" : "Could not grade your answers."
        }
    }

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
                activeTaskCompleted = true
            }
            await reloadCatalog()
        } catch {
            quizError = locale == .ja ? "クリア記録に失敗しました。" : "Could not mark cleared."
        }
    }
}

private struct CoachingSlideAudioPlayerBar: View {
    let url: URL
    let locale: AppLocale
    @State private var player: AVPlayer?
    @State private var isPlaying = false

    var body: some View {
        HStack(spacing: 12) {
            Button {
                togglePlayback()
            } label: {
                Image(systemName: isPlaying ? "pause.circle.fill" : "play.circle.fill")
                    .font(.title2)
                    .foregroundStyle(.green)
            }
            .buttonStyle(.plain)

            Text(locale == .ja ? "音声を再生" : "Play audio")
                .font(.subheadline)
            Spacer()
        }
        .padding(12)
        .background(Color.white.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .onDisappear {
            player?.pause()
            player = nil
            isPlaying = false
        }
    }

    private func togglePlayback() {
        if player == nil {
            player = AVPlayer(url: url)
        }
        if isPlaying {
            player?.pause()
            isPlaying = false
        } else {
            player?.seek(to: .zero)
            player?.play()
            isPlaying = true
        }
    }
}

private struct CoachingZoomableImageSheet: View {
    let url: URL
    let locale: AppLocale
    @Environment(\.dismiss) private var dismiss
    @State private var scale: CGFloat = 1.0

    var body: some View {
        NavigationStack {
            ScrollView([.horizontal, .vertical]) {
                AsyncImage(url: url) { image in
                    image
                        .resizable()
                        .scaledToFit()
                        .scaleEffect(scale)
                        .gesture(
                            MagnificationGesture()
                                .onChanged { value in
                                    scale = min(max(value, 1.0), 4.0)
                                }
                        )
                } placeholder: {
                    ProgressView()
                }
                .padding()
            }
            .background(Color.black.ignoresSafeArea())
            .toolbar {
                ToolbarItem(placement: .topBarTrailing) {
                    Button(locale == .ja ? "閉じる" : "Close") { dismiss() }
                }
            }
        }
    }
}
