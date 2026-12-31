import SwiftUI
import StoreKit

struct MainTabView: View {
    @EnvironmentObject var appState: AppState
    @State private var selectedTab: Tab = .library
    @State private var startCoachingTrial = false
    @State private var coachingStackID = UUID()
    @State private var didChooseInitialTab = false

    private var locale: AppLocale { appState.locale }
    private var showsLessonTab: Bool {
        PhraseShell.showsLessonTab(
            region: appState.offerRegion,
            locale: locale,
            hasLessonAccess: appState.isCoachingSubscribed || appState.profile?.isAdmin == true
        )
    }
    private var homeTab: Tab {
        PhraseShell.prefersLessonHome(region: appState.offerRegion, locale: locale) ? .coaching : .library
    }

    var body: some View {
        ZStack {
            TabView(selection: $selectedTab) {
                if showsLessonTab {
                    NavigationStack {
                        CoachingRootView(startTrial: startCoachingTrial)
                    }
                    .id(coachingStackID)
                    .tabItem {
                        Label(
                            L10n.t("nav.lesson", locale: locale),
                            systemImage: "graduationcap.fill"
                        )
                    }
                    .tag(Tab.coaching)
                }

                PhraseLibraryView(entry: .list, embedded: true, active: selectedTab == .library)
                    .tabItem {
                        Label(
                            L10n.t("nav.library", locale: locale),
                            systemImage: "music.note.list"
                        )
                    }
                    .tag(Tab.library)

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
            .task {
                appState.updateOfferRegion(storefrontCountryCode: await Storefront.current?.countryCode)
                guard !didChooseInitialTab else { return }
                if appState.phraseAfterLogin == nil && appState.phraseEntry == nil {
                    selectedTab = homeTab
                }
                didChooseInitialTab = true
            }
            .onChange(of: selectedTab) { tab in
                if tab != .coaching { startCoachingTrial = false }
            }
            .onChange(of: appState.requestedTab) { tab in
                guard let tab else { return }
                selectedTab = resolvedTab(tab)
                appState.requestedTab = nil
            }
            .onChange(of: appState.requestedHomePush) { push in
                guard push != nil else { return }
                selectedTab = homeTab
            }
            .onChange(of: showsLessonTab) { visible in
                if !visible && selectedTab == .coaching {
                    selectedTab = .library
                }
            }

            PlayerXpToastOverlay()
        }
    }

    private func resolvedTab(_ tab: Tab) -> Tab {
        if tab == .top { return homeTab }
        if tab == .coaching && !showsLessonTab { return .library }
        return tab
    }
}

enum Tab: Hashable {
    case top
    case coaching
    case library
    case account
}

enum HomePush: Hashable {
    case quests
    case play
    case training
}
