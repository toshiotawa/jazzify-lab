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
                CoachingReadOnlyPanel(view: readOnly, tab: tab, locale: locale)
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
        guard let audience = audienceResult, !entitlement.failed else {
            accessFailed = true
            return
        }
        slideAudience = audience
        let allowed = CoachingAccess.canShowCoachingMenu(isAdmin: profile.isAdmin, audience: audience)
            && CoachingAccess.canAccessCoaching(
                isAdmin: profile.isAdmin,
                rank: profile.rank,
                entitlementState: entitlement.entitlementState
            )
        if !allowed && audience == "subscribers" {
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
        let date: String?
        let goal: String
        let title: String
        let comment: String
        let tasks: [Assignment]
    }
    struct Course: Decodable, Identifiable {
        let id: UUID
        let title: String
        let lessons: [String]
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
    @State private var selectedID: String?

    private func t(_ ja: String, _ en: String) -> String { locale == .ja ? ja : en }

    var body: some View {
        VStack(spacing: 0) {
            Text(view.archive
                ? t("コーチングはお休み中です。過去の記録を閲覧できます。", "Coaching is paused. Your history is read-only.")
                : t("コーチング体験版 · 架空の受講者の例です。", "Coaching preview · Example student"))
                .font(.footnote)
                .foregroundStyle(Color(hex: "ddd6fe"))
                .padding(12)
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
            NavigationLink {
                CoachingInfoView(locale: locale)
            } label: {
                Text(t("コーチングの詳細を見る", "Explore coaching"))
                    .font(.headline)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 5)
            }
            .buttonStyle(.borderedProminent)
            .tint(Color(hex: "047857"))
            .padding(12)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
    }

    @ViewBuilder private var plan: some View {
        if let day = view.days.first(where: { $0.id == selectedID }) ?? view.days.first {
            Picker(t("練習日", "Practice day"), selection: Binding(
                get: { day.id }, set: { selectedID = $0 }
            )) {
                ForEach(view.days) { item in
                    let date = item.date.map { $0 + " · " } ?? ""
                    Text(date + t("ブロック", "Block ") + String(item.cycle) + " · Day " + String(item.number))
                        .tag(item.id)
                }
            }
            .pickerStyle(.menu)
            .tint(Color(hex: "ddd6fe"))
            VStack(alignment: .leading, spacing: 12) {
                if !day.goal.isEmpty { Text(day.goal).font(.subheadline).foregroundStyle(.mint) }
                Text(day.title.isEmpty ? "Day " + String(day.number) : day.title).font(.headline)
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
        } else {
            Text(t("練習記録はまだありません。", "No practice history yet."))
        }
    }

    @ViewBuilder private var catalog: some View {
        if view.courses.isEmpty { Text(t("公開中のコースはありません。", "No courses available.")) }
        ForEach(view.courses) { course in
            DisclosureGroup {
                ForEach(course.lessons.indices, id: \.self) { index in
                    Divider()
                    Label(course.lessons[index], systemImage: "lock.fill")
                        .font(.subheadline)
                        .foregroundStyle(Color(hex: "cbd5e1"))
                        .frame(maxWidth: .infinity, alignment: .leading)
                        .padding(.vertical, 8)
                }
            } label: {
                Text(course.title + " (" + String(course.lessons.count) + ")").font(.headline)
            }
            .padding()
            .background(Color.white.opacity(0.07), in: RoundedRectangle(cornerRadius: 12))
            .tint(Color(hex: "ddd6fe"))
        }
    }

    private var examples: some View {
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
    }
}
