import SwiftUI

struct MainTabView: View {
    @EnvironmentObject var appState: AppState
    @State private var selectedTab: Tab = .top

    private var locale: AppLocale { appState.locale }

    var body: some View {
        ZStack {
            TabView(selection: $selectedTab) {
                TopView()
                    .tabItem {
                        Label(
                            L10n.t("nav.home", locale: locale),
                            systemImage: "house.fill"
                        )
                    }
                    .tag(Tab.top)

                CourseListView()
                    .tabItem {
                        Label(
                            L10n.t("nav.quests", locale: locale),
                            systemImage: "book.fill"
                        )
                    }
                    .tag(Tab.quest)

                NavigationStack {
                    DefenseDescentView()
                }
                .tabItem {
                    Label(
                        L10n.t("nav.phrase", locale: locale),
                        systemImage: "gamecontroller.fill"
                    )
                }
                .tag(Tab.play)

                TrainingListView()
                    .tabItem {
                        Label(
                            L10n.t("nav.training", locale: locale),
                            systemImage: "figure.strengthtraining.traditional"
                        )
                    }
                    .tag(Tab.training)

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
            .onChange(of: appState.requestedTab) { tab in
                guard let tab else { return }
                selectedTab = tab
                appState.requestedTab = nil
            }

            // アプリ全体で 1 箇所のみ。子画面（LessonDetailView / SurvivalGameView 等）に重ねるとトーストが二重表示になる。
            PlayerXpToastOverlay()
        }
    }
}

enum Tab: Hashable {
    case top
    case quest
    case play
    case training
    case account
}
