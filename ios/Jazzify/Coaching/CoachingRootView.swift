import SwiftUI

enum CoachingHubTab: String, CaseIterable, Identifiable {
    case today
    case slides
    case messages

    var id: String { rawValue }

    func label(locale: AppLocale) -> String {
        switch self {
        case .today: return locale == .ja ? "今日" : "Today"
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
    @State private var slideAudience = "admins_only"

    private var locale: AppLocale { appState.locale }
    private var slidesVisible: Bool {
        appState.profile?.isAdmin == true || slideAudience == "subscribers"
    }
    private var tabs: [CoachingHubTab] {
        CoachingHubTab.allCases.filter { $0 != .slides || slidesVisible }
    }

    var body: some View {
        VStack(spacing: 0) {
            Picker("", selection: $tab) {
                ForEach(tabs) { item in
                    Text(item.label(locale: locale)).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .padding()

            Group {
                switch tab {
                case .today:
                    CoachingTodayView(onOpenSlide: { link in
                        guard slidesVisible else { return }
                        slideDeepLink = link
                        tab = .slides
                    })
                case .slides:
                    if slidesVisible {
                        CoachingSlidesView(deepLink: $slideDeepLink)
                    } else {
                        Color.clear
                    }
                case .messages:
                    CoachingMessagesView()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Color(hex: "0f172a").ignoresSafeArea())
        .task {
            if let audience = try? await SupabaseService.shared.fetchCoachingSlideCatalogAudience() {
                slideAudience = audience
            }
        }
        .onChange(of: slidesVisible) { visible in
            if !visible && tab == .slides {
                tab = .today
            }
        }
        .navigationTitle(locale == .ja ? "コーチング" : "Coaching")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(locale == .ja ? "閉じる" : "Close") { dismiss() }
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
            Text(locale == .ja ? "今日のコーチングを始めますか？" : "Start today's coaching?")
                .font(.title3.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
            Text(
                locale == .ja
                    ? "今日やることが決まっています。コーチングから続きを進められます。"
                    : "Today's practice is ready. Continue from coaching."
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
