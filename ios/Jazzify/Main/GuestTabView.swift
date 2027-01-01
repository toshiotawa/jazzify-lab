import SwiftUI
import StoreKit

struct GuestTabView: View {
    @EnvironmentObject var appState: AppState
    /// ゲストは地域・言語にかかわらず常に Library が既定タブ（ログイン済み JP+ja の Lesson ホームは MainTabView 側）。
    @State private var selectedTab: GuestTab = PhraseShell.defaultGuestTab(region: .unknown, locale: .ja)

    private var locale: AppLocale { appState.locale }
    private var showsLessonTab: Bool {
        PhraseShell.showsLessonTab(region: appState.offerRegion, locale: locale, hasLessonAccess: false)
    }

    var body: some View {
        TabView(selection: $selectedTab) {
            if showsLessonTab {
                NavigationStack {
                    CoachingRootView()
                }
                .tabItem {
                    Label(
                        L10n.t("nav.lesson", locale: locale),
                        systemImage: "graduationcap.fill"
                    )
                }
                .tag(GuestTab.lesson)
            }

            PhraseLibraryView(entry: .list, embedded: true, active: selectedTab == .library)
                .tabItem {
                    Label(
                        L10n.t("nav.library", locale: locale),
                        systemImage: "music.note.list"
                    )
                }
                .tag(GuestTab.library)

            GuestAccountView()
                .tabItem {
                    Label(
                        L10n.t("nav.account", locale: locale),
                        systemImage: "person.crop.circle.fill"
                    )
                }
                .tag(GuestTab.account)
        }
        .tint(.purple)
        .task {
            await appState.refreshOfferRegion()
        }
        .onChange(of: appState.requestedGuestTab) { tab in
            guard let tab else { return }
            selectedTab = tab
            appState.requestedGuestTab = nil
        }
        .onChange(of: showsLessonTab) { visible in
            if !visible && selectedTab == .lesson {
                selectedTab = .library
            }
        }
        .sheet(isPresented: $appState.presentLogin) {
            LoginView()
        }
    }
}

private struct GuestAccountView: View {
    @EnvironmentObject var appState: AppState
    @State private var restoreMessage: String?

    private var locale: AppLocale { appState.locale }

    var body: some View {
        NavigationStack {
            ZStack {
                LinearGradient(
                    colors: [Color(hex: "0f172a"), .black],
                    startPoint: .topLeading,
                    endPoint: .bottomTrailing
                )
                .ignoresSafeArea()

                ScrollView {
                    VStack(spacing: 20) {
                        languageSection
                        NotationInstrumentSection(locale: locale, tint: .purple)

                        Button {
                            appState.presentLogin = true
                        } label: {
                            Text(L10n.t("auth.logIn", locale: locale))
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 12)
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(.purple)

                        restoreSection

                        legalLinks
                    }
                    .padding(24)
                }
            }
            .navigationTitle(L10n.t("nav.account", locale: locale))
        }
    }

    private var languageSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("account.languageLabel", locale: locale))
                .font(.subheadline)
                .foregroundStyle(.gray)
            Picker(L10n.t("account.languageLabel", locale: locale), selection: Binding(
                get: { appState.locale },
                set: { newLocale in
                    Task { await appState.updateLocale(newLocale) }
                }
            )) {
                ForEach(AppLocale.publishedCases, id: \.self) { loc in
                    Text(loc.displayName).tag(loc)
                }
            }
            .pickerStyle(.menu)
            .tint(.white)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color(hex: "1e293b"))
        .cornerRadius(12)
    }

    private var restoreSection: some View {
        VStack(spacing: 8) {
            Button {
                restoreMessage = L10n.t("guest.restoreHint", locale: locale)
            } label: {
                Text(L10n.t("sub.restorePurchases", locale: locale, namespace: "billing"))
                    .font(.subheadline.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 12)
            }
            .buttonStyle(.plain)
            .foregroundStyle(.white)
            .background(Color.white.opacity(0.14))
            .cornerRadius(10)
            if let restoreMessage {
                Text(restoreMessage)
                    .font(.caption)
                    .foregroundStyle(.gray)
                    .multilineTextAlignment(.center)
            }
        }
    }

    private var legalLinks: some View {
        HStack(spacing: 16) {
            Link(L10n.t("profile.termsLink", locale: locale, namespace: "account"), destination: Config.termsIosURL)
            Link(L10n.t("profile.privacyLink", locale: locale, namespace: "account"), destination: Config.privacyIosURL)
        }
        .font(.caption)
        .foregroundStyle(.gray)
    }
}
