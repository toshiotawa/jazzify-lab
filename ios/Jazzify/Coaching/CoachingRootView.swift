import SwiftUI

enum CoachingHubTab: String, CaseIterable, Identifiable {
    case today
    case slides
    case messages

    var id: String { rawValue }

    func label(locale: AppLocale) -> String {
        switch self {
        case .today: return locale == .ja ? "練習プラン" : "Practice plan"
        case .slides: return locale == .ja ? "スライド" : "Slides"
        case .messages: return locale == .ja ? "メッセージ" : "Messages"
        }
    }
}

struct CoachingRootView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.dismiss) private var dismiss
    @State private var tab: CoachingHubTab = .today
    @State private var slideDeepLink: CoachingSlideDeepLink?
    @State private var selectedDayId: UUID?
    @State private var reportDrafts: [UUID: String] = [:]
    @State private var appOnlyReports: Set<UUID> = []
    @State private var includePracticeTasksReports: Set<UUID> = []
    @State private var slideAudience = "admins_only"
    @State private var accessAllowed: Bool?
    @State private var readOnly: CoachingReadOnly?
    @State private var accessFailed = false
    @State private var retry = 0
    @State private var onboardingReady = false
    @State private var pendingSlideCelebration: CoachingStepCompletedNotificationPayload?
    @State private var showCoachingInfo = false

    private var locale: AppLocale { appState.locale }
    private let coachingBackground = Color(hex: "0f172a")
    private var slidesVisible: Bool {
        appState.profile?.isAdmin == true || slideAudience == "subscribers"
    }
    private var tabs: [CoachingHubTab] {
        CoachingHubTab.allCases.filter { $0 != .slides || slidesVisible }
    }

    var body: some View {
        VStack(spacing: 0) {
            if accessFailed {
                VStack(spacing: 12) {
                    Text(locale == .ja ? "コーチングを読み込めませんでした。" : "Unable to load coaching.")
                    Button(locale == .ja ? "再試行" : "Retry") { retry += 1 }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if accessAllowed == nil {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else if let readOnly, readOnly.owner == appState.profile?.id {
                coachingTabBar.padding(.horizontal).padding(.top, 8)
                CoachingReadOnlyPanel(
                    view: readOnly,
                    tab: tab,
                    locale: locale,
                    onOpenInfo: { showCoachingInfo = true }
                )
                .id(readOnly.owner)
            } else if accessAllowed == false {
                VStack(spacing: 12) {
                    Text(
                        locale == .ja
                            ? "コーチングは契約中の会員向けです。"
                            : "Coaching is available to coaching subscribers."
                    )
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
                }
                .padding(24)
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            } else {
                coachingTabBar
                    .padding(.horizontal)
                    .padding(.top, 8)

                Group {
                    switch tab {
                    case .today:
                        CoachingTodayView(
                            onboardingReady: onboardingReady,
                            selectedDayId: $selectedDayId,
                            reportDrafts: $reportDrafts,
                            appOnlyReports: $appOnlyReports,
                            includePracticeTasksReports: $includePracticeTasksReports,
                            pendingExternalCelebration: $pendingSlideCelebration,
                            onOpenSlide: { link in
                                slideDeepLink = link
                                tab = .slides
                            }
                        )
                    case .slides:
                        CoachingSlidesView(
                            deepLink: $slideDeepLink,
                            onboardingReady: onboardingReady,
                            onReturnToPlan: {
                                tab = .today
                            },
                            onStepJustCompleted: { dayId, status in
                                pendingSlideCelebration = CoachingStepCompletedNotificationPayload(
                                    dayId: dayId,
                                    completionStatus: status
                                )
                                tab = .today
                            }
                        )
                    case .messages:
                        CoachingMessagesView(onboardingReady: onboardingReady)
                    }
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
        }
        .background(coachingBackground.ignoresSafeArea())
        .task(id: "\(appState.profile?.id.uuidString ?? "")-\(locale)-\(retry)") {
            await bootstrapCoachingRoot()
        }
        .onChange(of: slidesVisible) { visible in
            if !visible && tab == .slides && slideDeepLink == nil {
                tab = .today
            }
        }
        .navigationDestination(isPresented: $showCoachingInfo) {
            CoachingInfoView(
                locale: locale,
                isArchive: readOnly?.archive ?? false,
                onCoachingPurchased: {
                    showCoachingInfo = false
                    retry += 1
                }
            )
            .environmentObject(appState)
        }
        .navigationTitle(locale == .ja ? "コーチング" : "Coaching")
        .navigationBarTitleDisplayMode(.inline)
        .toolbarBackground(coachingBackground, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(locale == .ja ? "閉じる" : "Close") { dismiss() }
                    .tint(Color(hex: "ddd6fe"))
            }
        }
        // This hub always uses dark surfaces. Keep semantic colors in sync here
        // without forcing Dark Mode on the enclosing tab/window.
        .environment(\.colorScheme, .dark)
    }

    @MainActor
    private func bootstrapCoachingRoot() async {
        accessFailed = false
        accessAllowed = nil
        readOnly = nil
        onboardingReady = false
        guard let profile = appState.profile else {
            accessAllowed = false
            return
        }
        async let audienceTask = try? SupabaseService.shared.fetchCoachingSlideCatalogAudience()
        async let entitlementTask = SupabaseService.shared.fetchCoachingEntitlement()
        let (audienceResult, entitlement) = await (audienceTask, entitlementTask)
        guard !Task.isCancelled, profile.id == appState.profile?.id else { return }
        guard !entitlement.failed else {
            accessFailed = true
            return
        }
        let audience = audienceResult ?? "admins_only"
        slideAudience = audience
        let allowed = CoachingAccess.canAccessCoaching(
            isAdmin: profile.isAdmin,
            rank: profile.rank,
            entitlementState: entitlement.entitlementState
        )
        if !allowed {
            let result = try? await SupabaseService.shared.fetchCoachingReadOnly(english: locale != .ja)
            guard !Task.isCancelled, profile.id == appState.profile?.id else { return }
            guard let result, result.owner == profile.id else {
                accessFailed = true
                return
            }
            readOnly = result
        }
        accessAllowed = allowed
        guard allowed else { return }

        let currentTz = profile.timezone?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if currentTz.isEmpty {
            let deviceTz = TrainingActivity.detectDeviceTimezone()
            if !deviceTz.isEmpty {
                if (try? await SupabaseService.shared.syncProfileTimezoneIfMissing(userId: profile.id, timezone: deviceTz)) != nil {
                    appState.profile?.timezone = deviceTz
                }
            }
        }
        guard !Task.isCancelled, profile.id == appState.profile?.id else { return }
        await SupabaseService.shared.ensureCoachingOnboarding()
        guard !Task.isCancelled, profile.id == appState.profile?.id else { return }
        onboardingReady = true
    }

    private var coachingTabBar: some View {
        HStack(spacing: 0) {
            ForEach(tabs) { item in
                Button {
                    tab = item
                } label: {
                    VStack(spacing: 6) {
                        Text(item.label(locale: locale))
                            .font(.subheadline.bold())
                            .foregroundStyle(tab == item ? Color.white : Color(hex: "cbd5e1"))
                        Rectangle()
                            .fill(tab == item ? Color(hex: "a78bfa") : Color.clear)
                            .frame(height: 2)
                    }
                    .frame(maxWidth: .infinity)
                }
                .buttonStyle(.plain)
            }
        }
    }
}

struct CoachingLaunchSheet: View {
    let locale: AppLocale
    let onOpen: () -> Void
    let onLater: () -> Void

    var body: some View {
        VStack(spacing: 20) {
            Text(locale == .ja ? "コーチングを始めますか？" : "Start your coaching practice?")
                .font(.title3.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
            Text(
                locale == .ja
                    ? "次のステップが準備できています。コーチングから続きを進められます。"
                    : "Your next step is ready. Continue from coaching."
            )
            .font(.subheadline)
            .foregroundStyle(.white.opacity(0.75))
            .multilineTextAlignment(.center)
            VStack(spacing: 12) {
                Button(locale == .ja ? "コーチングを開く" : "Open coaching", action: onOpen)
                    .buttonStyle(.borderedProminent)
                    .tint(Color(hex: "059669"))
                    .controlSize(.large)
                    .frame(maxWidth: .infinity)
                Button(locale == .ja ? "あとで" : "Later", action: onLater)
                    .buttonStyle(.bordered)
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium])
        .jazzifyPresentationBackground(Color(hex: "0f172a"))
        .preferredColorScheme(.dark)
    }
}

struct CoachingFreePreviewSlideDTO: Decodable, Sendable {
    let id: UUID
    let courseId: UUID
    let orderIndex: Int
    let title: String
    let titleEn: String?
    let blocks: [CoachingSlideBlockDTO]
    let quizQuestions: [CoachingQuizQuestionDTO]

    enum CodingKeys: String, CodingKey {
        case id, title, blocks
        case courseId = "course_id"
        case orderIndex = "order_index"
        case titleEn = "title_en"
        case quizQuestions = "quiz_questions"
    }

    func displayTitle(locale: AppLocale) -> String {
        if locale == .en,
           let en = titleEn?.trimmingCharacters(in: .whitespacesAndNewlines),
           !en.isEmpty {
            return en
        }
        return title
    }
}

struct CoachingReadOnly: Decodable {
    struct Day: Decodable, Identifiable {
        struct Assignment: Decodable {
            let title: String
            let done: Bool
            let note: String
        }
        let id: String
        let cycle: Int
        let number: Int
        let totalDays: Int?
        let date: String?
        let goal: String
        let title: String
        let comment: String
        let tasks: [Assignment]

        enum CodingKeys: String, CodingKey {
            case id, cycle, number, date, goal, title, comment, tasks
            case totalDays = "total_days"
        }
    }
    struct Lesson: Decodable {
        let id: UUID?
        let orderIndex: Int
        let title: String
        let freePreview: Bool
        let unlocked: Bool
        let cleared: Bool

        enum CodingKeys: String, CodingKey {
            case id, title, unlocked, cleared
            case orderIndex = "order_index"
            case freePreview = "free_preview"
        }
    }
    struct Course: Decodable, Identifiable {
        let id: UUID
        let title: String
        let category: String?
        let description: String?
        let lessons: [Lesson]

        enum CodingKeys: String, CodingKey {
            case id, title, category, description, lessons
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            id = try container.decode(UUID.self, forKey: .id)
            title = try container.decode(String.self, forKey: .title)
            category = try container.decodeIfPresent(String.self, forKey: .category)
            description = try container.decodeIfPresent(String.self, forKey: .description)
            if let structured = try? container.decode([Lesson].self, forKey: .lessons) {
                lessons = structured
            } else {
                let titles = try container.decode([String].self, forKey: .lessons)
                lessons = titles.enumerated().map { index, title in
                    Lesson(
                        id: nil,
                        orderIndex: index + 1,
                        title: title,
                        freePreview: false,
                        unlocked: false,
                        cleared: false
                    )
                }
            }
        }
    }
    let owner: UUID
    let archive: Bool
    let days: [Day]
    let courses: [Course]
    let examples: [String]
}

private struct CoachingReadOnlyPanel: View {
    let view: CoachingReadOnly
    let tab: CoachingHubTab
    let locale: AppLocale
    let onOpenInfo: () -> Void
    @EnvironmentObject private var appState: AppState

    /// 講師の記載は日本向けのみ（海外向けは AI 表記に揃える）。
    private var coachingInJapan: Bool {
        CoachingAccess.isJapanCoachingCopyRegion(profileCountry: appState.profile?.country)
    }
    @State private var selectedID: String?
    @State private var previewSlide: CoachingFreePreviewSlideDTO?
    @State private var previewSlideId: UUID?
    @State private var previewFallbackTitle: String?
    @State private var isLoadingPreview = false
    @State private var previewError: String?
    @State private var zoomedImageURL: URL?

    private func t(_ ja: String, _ en: String) -> String { locale == .ja ? ja : en }

    private func dayProgressLabel(_ day: CoachingReadOnly.Day) -> String {
        if let total = day.totalDays, total > 0 {
            return "Day \(day.number) / \(total)"
        }
        return "Day \(day.number)"
    }

    var body: some View {
        VStack(spacing: 0) {
            topBanner
            if tab == .messages && view.archive {
                CoachingMessagesView(readOnly: true)
            } else {
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: 14) {
                        switch tab {
                        case .today: plan
                        case .slides: catalog
                        case .messages: examples
                        }
                    }
                    .padding(.horizontal)
                    .padding(.bottom)
                }
                .id(tab)
            }
            Divider()
            Button(action: onOpenInfo) {
                Text(view.archive
                    ? t("コーチングを再開する", "Resume coaching")
                    : t("コーチングの詳細を見る", "Explore coaching"))
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color(hex: "047857"))
            .padding(12)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .sheet(isPresented: Binding(
            get: { zoomedImageURL != nil },
            set: { if !$0 { zoomedImageURL = nil } }
        )) {
            if let url = zoomedImageURL {
                NavigationStack {
                    ZStack {
                        Color.black.ignoresSafeArea()
                        AsyncImage(url: url) { image in
                            image
                                .resizable()
                                .scaledToFit()
                        } placeholder: {
                            ProgressView()
                                .tint(.white)
                        }
                        .padding()
                    }
                    .toolbar {
                        ToolbarItem(placement: .topBarTrailing) {
                            Button(t("閉じる", "Close")) { zoomedImageURL = nil }
                                .tint(.white)
                        }
                    }
                }
                .preferredColorScheme(.dark)
            }
        }
    }

    @ViewBuilder
    private var topBanner: some View {
        if view.archive {
            VStack(alignment: .leading, spacing: 8) {
                Text(t("コーチングは現在お休み中です", "Coaching is currently paused"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
                Text(t(
                    "これまでの練習記録は保存されています。再開すると、これまでの進捗を引き継いで練習できます。",
                    "Your practice history is saved. Resume anytime to continue right where you left off."
                ))
                .font(.caption)
                .foregroundStyle(Color(hex: "cbd5e1"))
                Button(action: onOpenInfo) {
                    Text(t("コーチングを再開する", "Resume coaching"))
                        .font(.caption.bold())
                        .padding(.horizontal, 12)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color(hex: "047857"))
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(12)
            .background(Color.white.opacity(0.08), in: RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(hex: "a78bfa").opacity(0.35), lineWidth: 1)
            )
            .padding(.horizontal)
            .padding(.vertical, 10)
        } else {
            Text(t("コーチング体験版 · 架空の受講者の例です。", "Coaching preview · Example student"))
                .font(.footnote)
                .foregroundStyle(Color(hex: "ddd6fe"))
                .padding(12)
        }
    }

    @ViewBuilder private var plan: some View {
        if let day = view.days.first(where: { $0.id == selectedID }) ?? view.days.first {
            Picker(t("練習日", "Practice day"), selection: Binding(
                get: { day.id }, set: { selectedID = $0 }
            )) {
                ForEach(view.days) { item in
                    let date = item.date.map { $0 + " · " } ?? ""
                    Text(date + t("ブロック", "Block ") + String(item.cycle) + " · " + dayProgressLabel(item))
                        .tag(item.id)
                }
            }
            .pickerStyle(.menu)
            .tint(Color(hex: "ddd6fe"))
            VStack(alignment: .leading, spacing: 12) {
                HStack {
                    Text(t("ブロック", "Block ") + String(day.cycle) + " · " + dayProgressLabel(day))
                        .font(.caption.bold())
                        .foregroundStyle(Color(hex: "ddd6fe"))
                    Spacer()
                }
                if !day.goal.isEmpty {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(t("🎯 今回の目標", "🎯 Current Goal"))
                            .font(.caption.bold())
                            .foregroundStyle(.mint)
                        Text(day.goal)
                            .font(.subheadline)
                            .foregroundStyle(.mint.opacity(0.95))
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.mint.opacity(0.1), in: RoundedRectangle(cornerRadius: 8))
                }
                Text(day.title.isEmpty ? dayProgressLabel(day) : day.title).font(.headline)
                if !day.comment.isEmpty { Text(day.comment).font(.subheadline) }
                ForEach(day.tasks.indices, id: \.self) { index in
                    let task = day.tasks[index]
                    Divider()
                    Label(task.title, systemImage: task.done ? "checkmark.circle.fill" : "lock.fill")
                        .font(.subheadline.bold())
                        .foregroundStyle(task.done ? Color.mint : Color.gray)
                    if !task.note.isEmpty { Text(task.note).font(.subheadline) }
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))

            if !view.archive {
                Button(action: onOpenInfo) {
                    Text(t("自分専用の練習プランを作ってもらう", "Get your personalized practice plan"))
                        .font(.subheadline.bold())
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 6)
                }
                .buttonStyle(.borderedProminent)
                .tint(Color(hex: "7c3aed"))
            }
        } else {
            Text(t("練習記録はまだありません。", "No practice history yet."))
        }
    }

    @ViewBuilder private var catalog: some View {
        if isLoadingPreview || previewSlide != nil || previewError != nil {
            previewSlideContent
        } else {
            if view.courses.isEmpty {
                Text(t("公開中のコースはありません。", "No courses available."))
            }
            let groups = CoachingCourseGrouping.group(view.courses) { course in
                (title: course.title, category: course.category)
            }
            ForEach(groups) { group in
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
                                    ? "\(group.items.count)コース"
                                    : "\(group.items.count) \(group.items.count == 1 ? "course" : "courses")"
                            )
                            .font(.caption.monospacedDigit())
                            .foregroundStyle(Color(hex: "94a3b8"))
                        }
                        .padding(.horizontal, 2)
                        .padding(.top, 4)
                    }

                    ForEach(group.items) { groupedItem in
                        let course = groupedItem.item
                        let display = groupedItem.display
                        let hasFreePreview = course.lessons.contains { $0.freePreview && $0.id != nil }
                        DisclosureGroup {
                            let courseDescription = (course.description ?? "")
                                .trimmingCharacters(in: .whitespacesAndNewlines)
                            if !courseDescription.isEmpty {
                                Text(courseDescription)
                                    .font(.caption)
                                    .foregroundStyle(Color(hex: "cbd5e1"))
                                    .multilineTextAlignment(.leading)
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.top, 8)
                                    .padding(.bottom, 4)
                            }
                            ForEach(course.lessons.indices, id: \.self) { index in
                                let lesson = course.lessons[index]
                                Divider()
                                if lesson.freePreview, let slideId = lesson.id {
                                    Button {
                                        Task { await loadPreviewSlide(id: slideId, fallbackTitle: lesson.title) }
                                    } label: {
                                        HStack(spacing: 8) {
                                            Image(systemName: "play.circle.fill")
                                                .foregroundStyle(.mint)
                                            Text(lesson.title)
                                                .font(.subheadline.bold())
                                                .foregroundStyle(.white)
                                                .multilineTextAlignment(.leading)
                                            Spacer()
                                            Text(t("無料公開", "Free preview"))
                                                .font(.caption2.bold())
                                                .padding(.horizontal, 6)
                                                .padding(.vertical, 3)
                                                .background(Color.mint.opacity(0.2))
                                                .foregroundStyle(.mint)
                                                .cornerRadius(4)
                                            Image(systemName: "chevron.right")
                                                .font(.caption)
                                                .foregroundStyle(Color(hex: "cbd5e1"))
                                        }
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                        .padding(.vertical, 8)
                                    }
                                    .buttonStyle(.plain)
                                } else {
                                    HStack(spacing: 8) {
                                        Image(systemName: "lock.fill")
                                            .font(.caption)
                                            .foregroundStyle(Color(hex: "94a3b8"))
                                        Text(lesson.title)
                                            .font(.subheadline)
                                            .foregroundStyle(Color(hex: "cbd5e1"))
                                            .multilineTextAlignment(.leading)
                                        Spacer()
                                        if view.archive && lesson.cleared {
                                            Text(t("クリア履歴あり", "Cleared before"))
                                                .font(.caption2.bold())
                                                .padding(.horizontal, 6)
                                                .padding(.vertical, 3)
                                                .background(Color.green.opacity(0.2))
                                                .foregroundStyle(.green)
                                                .cornerRadius(4)
                                        } else if view.archive && lesson.unlocked {
                                            Text(t("解放履歴あり", "Unlocked before"))
                                                .font(.caption2.bold())
                                                .padding(.horizontal, 6)
                                                .padding(.vertical, 3)
                                                .background(Color(hex: "a78bfa").opacity(0.2))
                                                .foregroundStyle(Color(hex: "ddd6fe"))
                                                .cornerRadius(4)
                                        }
                                    }
                                    .frame(maxWidth: .infinity, alignment: .leading)
                                    .padding(.vertical, 8)
                                }
                            }
                        } label: {
                            HStack(spacing: 8) {
                                if let number = display.number {
                                    Text(number)
                                        .font(.caption.bold().monospacedDigit())
                                        .foregroundStyle(.white)
                                        .frame(minWidth: 22, minHeight: 22)
                                        .padding(.horizontal, 4)
                                        .background(Color.white.opacity(0.10))
                                        .clipShape(RoundedRectangle(cornerRadius: 6))
                                }
                                Text(display.shortTitle)
                                    .font(.headline)
                                    .foregroundStyle(.white)
                                    .multilineTextAlignment(.leading)
                                Spacer(minLength: 4)
                                if hasFreePreview {
                                    Text(t("無料公開あり", "Free preview"))
                                        .font(.caption2.bold())
                                        .padding(.horizontal, 6)
                                        .padding(.vertical, 3)
                                        .background(Color.mint.opacity(0.2))
                                        .foregroundStyle(.mint)
                                        .cornerRadius(4)
                                }
                                Text("(\(course.lessons.count))")
                                    .font(.caption.monospacedDigit())
                                    .foregroundStyle(Color(hex: "94a3b8"))
                            }
                        }
                        .padding()
                        .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
                        .tint(Color(hex: "ddd6fe"))
                    }
                }
            }
        }
    }

    @ViewBuilder
    private var previewSlideContent: some View {
        Button {
            clearPreviewSlide()
        } label: {
            Label(t("コース一覧に戻る", "Back to courses"), systemImage: "chevron.left")
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "ddd6fe"))
        }
        .buttonStyle(.plain)

        if isLoadingPreview {
            HStack {
                Spacer()
                ProgressView()
                    .tint(Color(hex: "a78bfa"))
                Spacer()
            }
            .padding(.vertical, 32)
        } else if let previewError {
            VStack(alignment: .leading, spacing: 10) {
                Text(previewError)
                    .font(.subheadline)
                    .foregroundStyle(.orange)
                if let slideId = previewSlideId {
                    Button(t("再試行", "Retry")) {
                        Task { await loadPreviewSlide(id: slideId, fallbackTitle: previewFallbackTitle) }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color(hex: "047857"))
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
        } else if let slide = previewSlide {
            VStack(alignment: .leading, spacing: 16) {
                VStack(alignment: .leading, spacing: 6) {
                    Text(t("無料公開", "Free preview"))
                        .font(.caption2.bold())
                        .padding(.horizontal, 8)
                        .padding(.vertical, 3)
                        .background(Color.mint.opacity(0.2))
                        .foregroundStyle(.mint)
                        .cornerRadius(4)
                    Text(slide.displayTitle(locale: locale))
                        .font(.title3.bold())
                        .foregroundStyle(.white)
                }

                ForEach(Array(slide.blocks.enumerated()), id: \.offset) { _, block in
                    previewSlideBlock(block)
                }

                if !slide.quizQuestions.isEmpty {
                    previewQuizSection(slide.quizQuestions)
                }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding()
            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
        }
    }

    @ViewBuilder
    private func previewSlideBlock(_ block: CoachingSlideBlockDTO) -> some View {
        switch block.type {
        case "text":
            let bodyText = (locale == .en && block.textEn?.isEmpty == false)
                ? (block.textEn ?? "")
                : (block.text ?? "")
            ExternalHttpsText(text: bodyText)
                .font(.body)
        case "image":
            if let url = block.displayImageURL(locale: locale) {
                let caption = block.displayImageCaption(locale: locale)
                VStack(alignment: .leading, spacing: 4) {
                    Button {
                        zoomedImageURL = url
                    } label: {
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
                    }
                    .buttonStyle(.plain)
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
        case "game_task":
            previewGameTaskCard(block)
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

    private func previewGameTaskCard(_ block: CoachingSlideBlockDTO) -> some View {
        let title = (locale == .en && block.titleEn?.isEmpty == false)
            ? (block.titleEn ?? "")
            : (block.title ?? "")
        let desc = (locale == .en && block.descriptionEn?.isEmpty == false)
            ? (block.descriptionEn ?? "")
            : (block.description ?? "")
        let typeLabel = previewTaskTypeLabel(block.taskType ?? "")
        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 6) {
                Image(systemName: "lock.fill")
                    .font(.caption)
                    .foregroundStyle(.orange)
                Text(typeLabel)
                    .font(.caption.bold())
                    .foregroundStyle(Color(hex: "ddd6fe"))
                Spacer()
                Text(t("体験見本", "Preview"))
                    .font(.caption2.bold())
                    .padding(.horizontal, 6)
                    .padding(.vertical, 2)
                    .background(Color.orange.opacity(0.2))
                    .foregroundStyle(.orange)
                    .cornerRadius(4)
            }
            if !title.isEmpty {
                Text(title)
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
            }
            if !desc.isEmpty {
                ExternalHttpsText(text: desc)
                    .font(.caption)
                    .foregroundStyle(Color(hex: "cbd5e1"))
            }
            Text(t("プレミアム＋コーチングでプレイできます。", "Available to play with Premium + Coaching."))
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 10))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.white.opacity(0.14), lineWidth: 1)
        )
    }

    private func previewTaskTypeLabel(_ type: String) -> String {
        switch type {
        case "defense": return t("フレーズディフェンス", "Phrase Defense")
        case "ear_training": return t("譜面バトル", "Staff battle")
        case "survival": return t("サバイバル", "Survival")
        case "training": return t("トレーニング", "Training")
        case "training_goal_set": return t("トレーニング目標", "Training goals")
        case "balloon_rush": return t("バルーンラッシュ", "Balloon Rush")
        case "video_lesson": return t("動画", "Video")
        case "fantasy": return t("ファンタジー", "Fantasy")
        case "input_tutorial": return t("入力チュートリアル", "Input tutorial")
        default: return type.isEmpty ? t("ゲーム課題", "Practice task") : type
        }
    }

    private func previewQuizSection(_ questions: [CoachingQuizQuestionDTO]) -> some View {
        VStack(alignment: .leading, spacing: 12) {
            Divider()
            HStack(spacing: 6) {
                Image(systemName: "lock.fill")
                    .font(.caption)
                    .foregroundStyle(.orange)
                Text(t("確認クイズ（閲覧のみ）", "Quiz (preview only)"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
            }
            ForEach(questions) { question in
                VStack(alignment: .leading, spacing: 6) {
                    Text(question.displayPrompt(locale: locale))
                        .font(.subheadline)
                        .foregroundStyle(.white)
                    ForEach(question.options) { option in
                        HStack(spacing: 8) {
                            Image(systemName: "circle")
                                .font(.caption2)
                                .foregroundStyle(.gray)
                            Text(option.displayLabel(locale: locale))
                                .font(.caption)
                                .foregroundStyle(Color(hex: "cbd5e1"))
                        }
                    }
                }
                .padding(10)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.05), in: RoundedRectangle(cornerRadius: 8))
            }
            Text(t(
                "確認クイズの回答・採点はプレミアム＋コーチングで利用できます。",
                "Quiz submission and grading are available with Premium + Coaching."
            ))
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
    }

    private func clearPreviewSlide() {
        previewSlide = nil
        previewSlideId = nil
        previewFallbackTitle = nil
        previewError = nil
        isLoadingPreview = false
    }

    @MainActor
    private func loadPreviewSlide(id: UUID, fallbackTitle: String?) async {
        previewSlideId = id
        previewFallbackTitle = fallbackTitle
        previewSlide = nil
        previewError = nil
        isLoadingPreview = true
        defer { isLoadingPreview = false }
        do {
            previewSlide = try await SupabaseService.shared.fetchCoachingFreePreviewSlide(slideId: id)
        } catch {
            previewError = t(
                "無料公開スライドを読み込めませんでした。",
                "Could not load the free preview slide."
            )
        }
    }

    private var examples: some View {
        VStack(alignment: .leading, spacing: 14) {
            ForEach(view.examples.indices, id: \.self) { index in
                let student = index.isMultiple(of: 2)
                VStack(alignment: .leading, spacing: 4) {
                    Text(student ? t("受講者", "Student") : t("AIコーチ", "AI Coach"))
                        .font(.caption.bold()).foregroundStyle(Color(hex: "ddd6fe"))
                    Text(view.examples[index])
                        .padding(12)
                        .background(student ? Color(hex: "065f46") : Color(hex: "334155"),
                                    in: RoundedRectangle(cornerRadius: 12))
                }
                .padding(student ? .leading : .trailing, 32)
                .frame(maxWidth: .infinity, alignment: student ? .trailing : .leading)
            }
            if !view.archive && !view.examples.isEmpty {
                Text(coachingInJapan
                    ? t(
                        "※架空の会話例です。実際は1日1回のAIコーチによる返信と、約2週間（ブロック切替）ごとの講師による方針・課題調整で進みます。",
                        "Note: This is a fictional example. Coaching includes daily AI coach replies and instructor adjustments to your plan and assignments roughly every two weeks at each block transition."
                    )
                    : t(
                        "※架空の会話例です。実際は1日1回のAIコーチによる返信と、約2週間（ブロック切替）ごとのプラン・課題の自動調整で進みます。",
                        "Note: This is a fictional example. Coaching includes daily AI coach replies and automated plan updates roughly every two weeks at each block transition."
                    ))
                .font(.caption)
                .foregroundStyle(Color(hex: "cbd5e1"))
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color.white.opacity(0.12), lineWidth: 1)
                )
            }
        }
    }
}
