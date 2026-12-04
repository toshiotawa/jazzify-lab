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

    private var locale: AppLocale { appState.locale }

    var body: some View {
        VStack(spacing: 0) {
            Picker("", selection: $tab) {
                ForEach(CoachingHubTab.allCases) { item in
                    Text(item.label(locale: locale)).tag(item)
                }
            }
            .pickerStyle(.segmented)
            .padding()

            Group {
                switch tab {
                case .today:
                    CoachingTodayView(onOpenSlide: { link in
                        slideDeepLink = link
                        tab = .slides
                    })
                case .slides:
                    CoachingSlidesView(deepLink: $slideDeepLink)
                case .messages:
                    CoachingMessagesView()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
        }
        .background(Color(hex: "0f172a").ignoresSafeArea())
        .navigationTitle(locale == .ja ? "コーチング" : "Coaching")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(locale == .ja ? "閉じる" : "Close") { dismiss() }
            }
        }
    }
}
