import SwiftUI
import UIKit

@main
struct JazzifyApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) private var appDelegate
    @StateObject private var appState = AppState()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            #if DEBUG
            if QACoachingAppearance.isActive {
                QACoachingAppearanceHost()
                    .environmentObject(appState)
            } else if let harnessMode = QAHarness.shared.activeMode {
                QAHarnessRootView(mode: harnessMode)
                    .environmentObject(appState)
            } else {
                normalRootView
            }
            #else
            normalRootView
            #endif
        }
    }

    private var normalRootView: some View {
        RootView()
            .environmentObject(appState)
            .task {
                await appState.bootstrap()
            }
            .onChange(of: scenePhase) { phase in
                guard phase == .active else { return }
                Task { await appState.forceRefreshBilling() }
            }
    }
}

struct RootView: View {
    @EnvironmentObject var appState: AppState
    @Environment(\.scenePhase) private var scenePhase
    @State private var onboardingLaunch: OnboardingLaunchRequest?
    /// ObservableObject 経由の `$appState.appUpdateNotice` だと、課金更新などの再描画で sheet が落ちることがあるためローカルにミラーする
    @State private var presentedAppUpdateNotice: AppUpdateNotice?

    var body: some View {
        Group {
            switch appState.authState {
            case .loading:
                LaunchScreenView()
            case .unauthenticated:
                LoginView(onOnboardingRequested: {
                    onboardingLaunch = OnboardingLaunchRequest()
                })
            case .profileSetupRequired(_, let email):
                ProfileSetupView(email: email)
            case .authenticated:
                MainTabView()
            }
        }
        .animation(.easeInOut(duration: 0.3), value: appState.authState)
        .onChange(of: appState.appUpdateNotice) { notice in
            presentedAppUpdateNotice = notice
        }
        .sheet(item: $presentedAppUpdateNotice, onDismiss: {
            if appState.appUpdateNotice != nil {
                appState.dismissAppUpdateNotice()
            }
        }) { notice in
            AppUpdateModal(
                notice: notice,
                locale: appState.locale,
                onDismiss: {
                    presentedAppUpdateNotice = nil
                    appState.dismissAppUpdateNotice()
                }
            )
            .onAppear {
                ScreenRotationApplier.shared.applyCurrentPreference()
            }
        }
        .fullScreenCover(item: $onboardingLaunch) { _ in
            OnboardingView(locale: appState.locale, onClose: {
                onboardingLaunch = nil
            })
            .onAppear {
                ScreenRotationApplier.shared.applyCurrentPreference()
            }
        }
        .onAppear {
            Self.applyOpaqueTabBarAppearance()
            UIDevice.current.beginGeneratingDeviceOrientationNotifications()
            ScreenRotationApplier.shared.applyCurrentPreference()
        }
        .onChange(of: scenePhase) { phase in
            guard phase == .active else { return }
            ScreenRotationApplier.shared.applyCurrentPreference()
        }
        .onReceive(NotificationCenter.default.publisher(for: .screenRotation180DidChange)) { _ in
            ScreenRotationApplier.shared.applyCurrentPreference()
        }
        .onReceive(NotificationCenter.default.publisher(for: UIDevice.orientationDidChangeNotification)) { _ in
            ScreenRotationApplier.shared.applyCurrentPreference()
        }
    }

    /// `App.init` でやると起動時メインスレッド I/O として検出されるため、初回表示時に一度だけ適用する。
    fileprivate static func applyOpaqueTabBarAppearance() {
        enum Cache {
            static var didApply = false
        }
        guard !Cache.didApply else { return }
        Cache.didApply = true
        let appearance = UITabBarAppearance()
        appearance.configureWithOpaqueBackground()
        appearance.backgroundColor = UIColor(Color(hex: "0f172a"))
        appearance.shadowColor = .clear
        UITabBar.appearance().standardAppearance = appearance
        UITabBar.appearance().scrollEdgeAppearance = appearance
    }
}

private struct OnboardingLaunchRequest: Identifiable {
    let id = UUID()
}

struct LaunchScreenView: View {
    var body: some View {
        ZStack {
            LinearGradient(
                colors: [Color(hex: "0f172a"), .black],
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            VStack(spacing: 16) {
                Image("default-avater")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 80, height: 80)
                    .clipShape(Circle())
                Text("Jazzify")
                    .font(.largeTitle.bold())
                    .foregroundStyle(.white)
                ProgressView()
                    .tint(.purple)
            }
        }
    }
}

struct FeatureInfoModal: View {
    @Environment(\.dismiss) private var dismiss

    let icon: String
    let iconColor: Color
    let title: String
    let description: String
    let locale: AppLocale

    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: icon)
                .font(.system(size: 44))
                .foregroundStyle(iconColor)

            Text(title)
                .font(.title2.bold())
                .foregroundStyle(.white)

            Text(description)
                .font(.body)
                .foregroundStyle(Color(hex: "d1d5db"))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)

            Spacer()

            Button {
                dismiss()
            } label: {
                Text(locale == .ja ? "閉じる" : "Close")
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color(hex: "334155"))
                    .cornerRadius(12)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(hex: "0f172a"))
    }
}

private enum AppUpdateModalCopy {
    static func updateButton(_ locale: AppLocale) -> String {
        switch locale {
        case .ja: return "アップデート"
        case .en: return "Update"
        }
    }

    static func close(_ locale: AppLocale) -> String {
        switch locale {
        case .ja: return "閉じる"
        case .en: return "Close"
        }
    }

    static func versionLine(_ locale: AppLocale, current: String, latest: String) -> String {
        switch locale {
        case .ja:
            return "使用中のバージョン: \(current) · App Store 最新: \(latest)"
        case .en:
            return "Installed \(current) · App Store \(latest)"
        }
    }
}

struct AppUpdateModal: View {
    @Environment(\.openURL) private var openURL

    let notice: AppUpdateNotice
    let locale: AppLocale
    let onDismiss: () -> Void

    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: "arrow.down.circle.fill")
                .font(.system(size: 48))
                .foregroundStyle(Color(hex: "a78bfa"))

            VStack(spacing: 8) {
                Text(notice.title)
                    .font(.title2.bold())
                    .foregroundStyle(.white)
                    .multilineTextAlignment(.center)

                Text(notice.message)
                    .font(.body)
                    .foregroundStyle(Color(hex: "d1d5db"))
                    .multilineTextAlignment(.center)
                    .fixedSize(horizontal: false, vertical: true)
            }

            Text(AppUpdateModalCopy.versionLine(locale, current: notice.currentVersion, latest: notice.latestVersion))
                .font(.footnote)
                .foregroundStyle(Color(hex: "94a3b8"))
                .multilineTextAlignment(.center)

            Spacer()

            Button {
                openURL(Config.iosAppStoreListingURL)
            } label: {
                Text(AppUpdateModalCopy.updateButton(locale))
                    .font(.headline)
                    .foregroundStyle(.white)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color(hex: "7c3aed"))
                    .cornerRadius(12)
            }

            Button {
                onDismiss()
            } label: {
                Text(AppUpdateModalCopy.close(locale))
                    .font(.headline)
                    .foregroundStyle(Color(hex: "cbd5e1"))
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 14)
                    .background(Color(hex: "334155"))
                    .cornerRadius(12)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(hex: "0f172a"))
    }
}

extension Color {
    init(hex: String) {
        let hex = hex.trimmingCharacters(in: .alphanumerics.inverted)
        var int: UInt64 = 0
        Scanner(string: hex).scanHexInt64(&int)
        let r, g, b, a: UInt64
        switch hex.count {
        case 6:
            (r, g, b, a) = (int >> 16 & 0xFF, int >> 8 & 0xFF, int & 0xFF, 255)
        case 8:
            (r, g, b, a) = (int >> 24 & 0xFF, int >> 16 & 0xFF, int >> 8 & 0xFF, int & 0xFF)
        default:
            (r, g, b, a) = (0, 0, 0, 255)
        }
        self.init(
            .sRGB,
            red: Double(r) / 255,
            green: Double(g) / 255,
            blue: Double(b) / 255,
            opacity: Double(a) / 255
        )
    }
}

#if DEBUG
// CI-only deterministic data, deliberately unavailable on physical devices.
enum QACoachingAppearance {
    static var isActive: Bool {
        #if targetEnvironment(simulator)
        return ProcessInfo.processInfo.arguments.contains("-UITestCoachingAppearance")
        #else
        return false
        #endif
    }
    static let userID = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!
    static let cycleID = UUID(uuidString: "00000000-0000-4000-8000-000000000002")!
    static let dayID = UUID(uuidString: "00000000-0000-4000-8000-000000000003")!
    static let date = "2020-01-01"

    static var cycle: CoachingCycleRow {
        CoachingCycleRow(id: cycleID, userId: userID, cycleNumber: 1,
                         title: "テスト用ブロック", titleEn: "QA block",
                         goalSummary: "毎日の練習を振り返る", goalSummaryEn: "Reflect on your practice",
                         startDate: date, endDate: "2020-01-14", status: "active")
    }
    static var day: CoachingDayRow {
        CoachingDayRow(id: dayID, cycleId: cycleID, userId: userID, dayNumber: 1,
                       scheduledDate: date, title: "初回アンケート", titleEn: "Initial questionnaire",
                       coachMessage: "楽器・目標について教えてください。", coachMessageEn: "Tell us about your instrument and goals.",
                       isCompleted: false)
    }
    static func task(_ idSuffix: String, order: Int, kind: String, title: String) -> CoachingDayTaskRow {
        CoachingDayTaskRow(id: UUID(uuidString: "00000000-0000-4000-8000-00000000000" + idSuffix)!,
                           dayId: dayID, userId: userID, orderIndex: order, taskType: kind,
                           title: title, titleEn: title, description: "", descriptionEn: "", slideId: nil,
                           targetRefId: nil, launchConfig: [:], clearConditions: [:], isRequired: true,
                           isCompleted: false, completionNote: "")
    }
}

private struct QACoachingAppearanceHost: View {
    @Environment(\.colorScheme) private var systemAppearance
    @EnvironmentObject private var appState: AppState
    @State private var coaching = false
    @State private var ready = false

    var body: some View {
        Group {
            if ready {
                TabView {
                    NavigationStack {
                        VStack(spacing: 20) {
                            Text(systemAppearance == .dark ? "dark" : "light")
                                .accessibilityIdentifier("qa.coaching.appearance")
                            Button("Open coaching") { coaching = true }
                                .accessibilityIdentifier("qa.coaching.open")
                        }
                        .navigationDestination(isPresented: $coaching) {
                            CoachingRootView()
                        }
                    }
                    .tabItem { Label("トップ", systemImage: "house.fill") }
                    Text("クエスト").tabItem { Label("クエスト", systemImage: "book.fill") }
                    Text("フレーズ").tabItem { Label("フレーズ", systemImage: "gamecontroller.fill") }
                    Text("トレーニング").tabItem { Label("トレーニング", systemImage: "figure.strengthtraining.traditional") }
                    Text("アカウント").tabItem { Label("アカウント", systemImage: "person.crop.circle.fill") }
                }
                .tint(.purple)
            } else {
                ProgressView()
            }
        }
        .task {
            RootView.applyOpaqueTabBarAppearance()
            appState.locale = .ja
            appState.profile = Profile(id: QACoachingAppearance.userID,
                                       email: "qa@example.invalid", nickname: "QA",
                                       rank: .coaching, xp: 0, level: 1, timezone: "Asia/Tokyo", isAdmin: false)
            ready = true
        }
    }
}
#endif
