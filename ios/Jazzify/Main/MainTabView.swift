import SwiftUI

struct MainTabView: View {
    @EnvironmentObject var appState: AppState
    @State private var selectedTab: Tab = .top
    @State private var startCoachingTrial = false
    @State private var coachingStackID = UUID()

    private var locale: AppLocale { appState.locale }

    var body: some View {
        ZStack {
            TabView(selection: $selectedTab) {
                TopView { startTrial in
                    startCoachingTrial = startTrial
                    coachingStackID = UUID()
                    selectedTab = .coaching
                }
                    .tabItem {
                        Label(
                            L10n.t("nav.home", locale: locale),
                            systemImage: "house.fill"
                        )
                    }
                    .tag(Tab.top)

                NavigationStack {
                    CoachingRootView(startTrial: startCoachingTrial)
                }
                .id(coachingStackID)
                .tabItem {
                    Label(
                        L10n.t("nav.title", locale: locale, namespace: "coaching"),
                        systemImage: "graduationcap.fill"
                    )
                }
                .tag(Tab.coaching)

                SettingsView()
                    .tabItem {
                        Label(
                            L10n.t("nav.account", locale: locale),
                            systemImage: "person.crop.circle.fill"
                        )
                    }
                    .tag(Tab.account)
            }
            .tint(.purple)
            .onChange(of: selectedTab) { tab in
                if tab != .coaching { startCoachingTrial = false }
            }
            .onChange(of: appState.requestedTab) { tab in
                guard let tab else { return }
                selectedTab = tab
                appState.requestedTab = nil
            }
            .onChange(of: appState.requestedHomePush) { push in
                guard push != nil else { return }
                selectedTab = .top
            }

            // アプリ全体で 1 箇所のみ。子画面（LessonDetailView / SurvivalGameView 等）に重ねるとトーストが二重表示になる。
            PlayerXpToastOverlay()
        }
    }
}

enum Tab: Hashable {
    case top
    case coaching
    case account
}

enum HomePush: Hashable {
    case quests
    case play
    case training
}
