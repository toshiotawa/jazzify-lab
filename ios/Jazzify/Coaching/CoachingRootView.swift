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
            if accessAllowed == nil {
                ProgressView()
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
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
        .task {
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
        #if DEBUG
        if QACoachingAppearance.isActive {
            selectedDayId = QACoachingAppearance.dayID
            slideAudience = "subscribers"
            accessAllowed = true
            return
        }
        #endif
        guard let profile = appState.profile else {
            accessAllowed = false
            return
        }
        async let audienceTask = (try? await SupabaseService.shared.fetchCoachingSlideCatalogAudience()) ?? "admins_only"
        async let entitlementTask = SupabaseService.shared.fetchCoachingEntitlement()
        let (audience, entitlement) = await (audienceTask, entitlementTask)
        slideAudience = audience
        let allowed = CoachingAccess.canShowCoachingMenu(isAdmin: profile.isAdmin, audience: audience)
            && !entitlement.failed
            && CoachingAccess.canAccessCoaching(
                isAdmin: profile.isAdmin,
                rank: profile.rank,
                entitlementState: entitlement.entitlementState
            )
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
        await SupabaseService.shared.ensureCoachingOnboarding()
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
