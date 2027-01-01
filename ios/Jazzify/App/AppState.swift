import Foundation
import Network
import StoreKit
import SwiftUI
import Supabase

@MainActor
final class AppState: ObservableObject {
    /// 圏外起動時の記録先。有料フレーズの利用可否は別途 PhraseOfflineAccess.permits で判定。
    @Published private(set) var offlineLibraryUserID: UUID?
    var phraseUserID: UUID? { profile?.id ?? offlineLibraryUserID }

    private let phrasePath = NWPathMonitor()
    private var phraseWasOffline = false
    private var syncingScores = false
    private var retryScores = false
    @Published var authState: AuthState = .loading
    @Published var profile: Profile?
    @Published var billingStatus: BillingStatusResponse?
    @Published var profileSetupError: String?
    @Published var appUpdateNotice: AppUpdateNotice?
    @Published var locale: AppLocale
    @Published var phraseEntry: PhraseEntry?
    var phraseAfterLogin: LibraryPhrase?
    @Published var requestedTab: Tab?
    @Published var requestedGuestTab: GuestTab?
    @Published var presentLogin = false
    @Published var offerRegion: PhraseOfferRegion = .unknown
    @Published var requestedHomePush: HomePush?
    @Published var pendingDefenseNodeId: UUID?
    @Published var pendingMainQuestCourseId: UUID?
    /// ソフトランディング案内を優先する状態。画面遷移は制限せず、メインクエスト再開シートの抑止にのみ使う
    @Published var softLandingGuidanceActive = false
    /// アップデート案内の取得が終わるまで Top の再開シートなどを抑止する
    @Published private(set) var isAppUpdateCheckComplete = false
    @Published private(set) var lastBillingCheckedAt: Date?
    @Published private(set) var isRefreshingBillingStatus = false
    @Published private(set) var billingStatusLoadFailed = false

    private var periodEndTimer: Task<Void, Never>?

    private static let staleTTL: TimeInterval = 300
    private static let refreshThrottle: TimeInterval = 60
    private static let appReleasePlatform = "ios"

    private let supabase = SupabaseService.shared
    private let billing = BillingService.shared
    private let store = StoreManager.shared

    static let preferredLocaleKey = "preferred_locale"

    /// 保存済みの表示言語（ゲストの選択を含む）。未保存・不正値は `fallback`。
    static func resolveSavedLocale(
        defaults: UserDefaults = .standard,
        fallback: AppLocale = Config.appLocale
    ) -> AppLocale {
        if let saved = defaults.string(forKey: preferredLocaleKey),
           let loc = AppLocale.normalize(saved) {
            return loc
        }
        return fallback
    }

    /// フルスクリーンのライブラリを閉じ終えてから Lesson タブへ遷移するためのフラグ
    private var pendingLessonTabAfterPhraseDismiss = false

    init() {
        self.locale = Self.resolveSavedLocale()
        phrasePath.pathUpdateHandler = { [weak self] path in
            let connected = path.status == .satisfied
            Task { @MainActor [weak self] in
                guard let self else { return }
                if connected && self.phraseWasOffline {
                    self.syncPhraseScores()
                    Task { await AppleAdsAttributionService.shared.attemptAttributionIfNeeded() }
                }
                self.phraseWasOffline = !connected
            }
        }
        phrasePath.start(queue: .main)
    }

    deinit { phrasePath.cancel() }

    func syncPhraseScores(libraryOpened: Bool = false) {
        guard phraseUserID != nil else { return }
        if syncingScores {
            if !libraryOpened { retryScores = true }
            return
        }
        syncingScores = true
        Task {
            defer { syncingScores = false }
            repeat {
                retryScores = false
                guard let userId = phraseUserID else { return }
                await reconcilePhraseScores(userId)
            } while retryScores
        }
    }

    private func reconcilePhraseScores(_ userId: UUID) async {
        struct Row: Decodable {
            let phrase_id: String
            let correct: Int
            let judged: Int
            let percent: Int
            let rank: String
        }
        let client = supabase.client
        func isCurrent() -> Bool {
            phraseUserID == userId && client.auth.currentSession?.user.id == userId
        }
        guard isCurrent(), let session = try? await client.auth.session,
              session.user.id == userId, isCurrent() else { return }
        if let rows: [Row] = try? await client.from("phrase_library_high_scores")
            .select("phrase_id, correct, judged, percent, rank")
            .eq("user_id", value: userId.uuidString.lowercased())
            .execute().value {
            guard isCurrent() else { return }
            var remote: [String: PhraseHighScore] = [:]
            for row in rows {
                remote[row.phrase_id] = PhraseHighScore(
                    correct: row.correct, judged: row.judged, percent: row.percent, rank: row.rank
                )
            }
            PhraseHighScoreStore.merge(remote, userId: userId)
            NotificationCenter.default.post(name: .phraseScoresUpdated, object: userId)
        }

        for phrase in PhraseHighScoreStore.pending(userId) {
            guard isCurrent() else { return }
            guard let best = PhraseHighScoreStore.read(phrase, userId: userId) else { continue }
            // RPC は auth.uid() 宛て。送信直前にアカウントが変わっても別人の JWT に差し替えない。
            var request = URLRequest(url: Config.supabaseURL
                .appendingPathComponent("rest/v1/rpc/rpc_upsert_phrase_library_high_score"))
            request.httpMethod = "POST"
            request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
            request.setValue("Bearer " + session.accessToken, forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            do {
                request.httpBody = try JSONSerialization.data(withJSONObject: [
                    "p_phrase_id": phrase, "p_correct": best.correct, "p_judged": best.judged
                ])
                let (data, response) = try await URLSession.shared.data(for: request)
                guard isCurrent(), let http = response as? HTTPURLResponse else { return }
                if (200..<300).contains(http.statusCode) {
                    PhraseHighScoreStore.acknowledge(phrase, sent: best, userId: userId, response: data)
                }
            } catch { return }
        }
    }

    func bootstrap() async {
        offlineLibraryUserID = nil
        AppleAdsAttributionService.shared.latchInstallEligibilityIfNeeded()
        AnalyticsTracker.trackFirstOpenIfNeeded()
        Task { await AppleAdsAttributionService.shared.attemptAttributionIfNeeded() }

        // 取得は認証と並列でよいが、sheet への反映は authState 確定後にする
        async let pendingNotice = loadAppUpdateNoticeIfNeeded()

        do {
            let session = try await supabase.client.auth.session
            let userId = session.user.id
            let email = session.user.email ?? ""

            if let fetchedProfile = try await supabase.fetchProfileIfExists(userId: userId) {
                await activateAuthenticatedState(userId: userId, profile: fetchedProfile)
            } else {
                store.setCurrentUserId(userId)
                self.profile = nil
                self.billingStatus = nil
                self.lastBillingCheckedAt = nil
                self.billingStatusLoadFailed = false
                self.profileSetupError = nil
                self.authState = .profileSetupRequired(userId, email)
            }
        } catch {
            if PhraseOfflineAccess.isNetworkFailure(error),
               let id = supabase.client.auth.currentSession?.user.id {
                offlineLibraryUserID = id
                syncPhraseScores()
            }
            store.setCurrentUserId(nil)
            self.profile = nil
            self.billingStatus = nil
            self.lastBillingCheckedAt = nil
            self.billingStatusLoadFailed = false
            self.profileSetupError = nil
            // 未ログイン起動ではゲストが選んだ表示言語（init で復元済み）を維持する
            self.authState = .unauthenticated
        }

        // authState 切替アニメと同時に sheet を出すと即座に閉じるため、ルート確定後に案内する
        let pending = await pendingNotice
        try? await Task.sleep(nanoseconds: 350_000_000)
        if let pending {
            appUpdateNotice = AppUpdateNotice(
                latestVersion: pending.latestVersion,
                currentVersion: pending.currentVersion,
                title: pending.release.localizedTitle(locale),
                message: pending.release.localizedMessage(locale)
            )
        }
        isAppUpdateCheckComplete = true
    }

    func dismissAppUpdateNotice() {
        appUpdateNotice = nil
    }

    private struct PendingAppUpdateNotice: Sendable {
        let latestVersion: String
        let currentVersion: String
        let release: AppReleaseVersionRow
    }

    private func loadAppUpdateNoticeIfNeeded() async -> PendingAppUpdateNotice? {
        guard let currentVersion = Self.currentAppVersion() else { return nil }

        do {
            guard let release = try await supabase.fetchActiveAppReleaseVersion(platform: Self.appReleasePlatform),
                  Self.isVersion(release.latestVersion, newerThan: currentVersion) else {
                return nil
            }

            return PendingAppUpdateNotice(
                latestVersion: release.latestVersion,
                currentVersion: currentVersion,
                release: release
            )
        } catch {
            return nil
        }
    }

    private static func currentAppVersion() -> String? {
        guard let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String,
              !version.isEmpty else {
            return nil
        }
        return version
    }

    private static func isVersion(_ version: String, newerThan currentVersion: String) -> Bool {
        let candidateParts = numericVersionComponents(version)
        let currentParts = numericVersionComponents(currentVersion)
        let componentCount = max(candidateParts.count, currentParts.count)

        for index in 0..<componentCount {
            let candidate = index < candidateParts.count ? candidateParts[index] : 0
            let current = index < currentParts.count ? currentParts[index] : 0

            if candidate > current { return true }
            if candidate < current { return false }
        }

        return false
    }

    private static func numericVersionComponents(_ version: String) -> [Int] {
        version
            .split(separator: ".")
            .map { Int($0) ?? 0 }
    }

    func createProfile(
        nickname: String,
        agreed: Bool,
        marketingEmailOptIn: Bool,
        instrument: String = "piano"
    ) async {
        let trimmedNickname = nickname.trimmingCharacters(in: .whitespacesAndNewlines)

        guard !trimmedNickname.isEmpty else {
            self.profileSetupError = L10n.t("state.enterNickname", locale: locale, namespace: "account")
            return
        }

        guard agreed else {
            self.profileSetupError = L10n.t("state.acceptTerms", locale: locale, namespace: "account")
            return
        }

        guard case let .profileSetupRequired(userId, email) = authState else { return }

        self.profileSetupError = nil

        do {
            if let existingProfile = try await supabase.fetchProfileIfExists(userId: userId) {
                await activateAuthenticatedState(userId: userId, profile: existingProfile)
                return
            }

            try await supabase.createProfile(
                userId: userId,
                email: email,
                nickname: trimmedNickname,
                locale: locale,
                marketingEmailOptIn: marketingEmailOptIn,
                marketingEmailOptInText: marketingEmailOptIn ? MarketingEmailOptIn.consentText(locale: locale) : nil,
                instrument: instrument
            )

            guard let createdProfile = try await supabase.fetchProfileIfExists(userId: userId) else {
                throw ProfileSetupError.profileNotFoundAfterCreation
            }

            AnalyticsTracker.trackSignUp()
            if marketingEmailOptIn {
                Task { await supabase.sendMarketingWelcomeEmail() }
            }
            await activateAuthenticatedState(userId: userId, profile: createdProfile)
        } catch {
            if let existingProfile = try? await supabase.fetchProfileIfExists(userId: userId) {
                await activateAuthenticatedState(userId: userId, profile: existingProfile)
                return
            }

            self.profileSetupError = L10n.t("state.profileCreateFailed", locale: locale, namespace: "account", params: ["err": error.localizedDescription])
        }
    }

    func handleForegroundAppleAdsAttribution() async {
        await AppleAdsAttributionService.shared.handleForeground(authenticatedUserId: profile?.id)
    }

    var isBillingStale: Bool {
        guard let checkedAt = lastBillingCheckedAt else { return true }
        return Date().timeIntervalSince(checkedAt) > Self.staleTTL
    }

    func refreshBillingStatus() async {
        isRefreshingBillingStatus = true
        defer { isRefreshingBillingStatus = false }
        do {
            let userID = profile?.id
            let response = try await billing.fetchBillingStatus()
            guard profile?.id == userID else { return }
            if let userID { PhraseOfflineAccess.record(response, userID: userID) }
            self.billingStatus = response
            self.billingStatusLoadFailed = false
            self.lastBillingCheckedAt = Date()
            schedulePeriodEndRefresh(response)
            await refreshProfileIfBillingShowsPaidButRankStillFree(response)
        } catch {
            self.billingStatusLoadFailed = true
        }
    }

    /// バックグラウンド復帰時など、スロットルを無視してセッション更新＋課金状態を取り直す。
    func forceRefreshBilling() async {
        guard case .authenticated = authState else { return }
        do {
            _ = try await supabase.client.auth.refreshSession()
        } catch {
            // セッション更新失敗時も billing-status は従来トークンで試行する
        }
        await refreshBillingStatus()
    }

    /// 課金側は有効だが `profiles.rank` のWebhook反映が遅いとき、表示・他画面との整合のため再取得を試みる
    private func refreshProfileIfBillingShowsPaidButRankStillFree(_ response: BillingStatusResponse) async {
        guard let p = profile, p.rank == .free else { return }
        let paid: Bool
        switch response.entitlementState {
        case .active, .paymentIssueWithAccess, .cancelledButActiveUntilEnd:
            paid = true
        case .paymentIssueNoAccess, .expired:
            paid = false
        }
        guard paid else { return }
        guard let updated = try? await supabase.fetchProfileIfExists(userId: p.id) else { return }
        self.profile = updated
    }

    /// フォアグラウンド復帰用: スロットルつき再取得
    func refreshBillingIfNeeded() async {
        guard case .authenticated = authState else { return }
        if let checkedAt = lastBillingCheckedAt,
           Date().timeIntervalSince(checkedAt) < Self.refreshThrottle {
            return
        }
        await refreshBillingStatus()
    }

    /// プレミアム機能ゲート: stale なら再取得してから判定を返す
    func ensureFreshBilling() async -> Bool {
        if billingStatus == nil, case .authenticated = authState {
            _ = try? await supabase.client.auth.refreshSession()
            await refreshBillingStatus()
            return isPremium
        }
        if isBillingStale {
            await refreshBillingStatus()
        }
        return isPremium
    }

    private func schedulePeriodEndRefresh(_ billing: BillingStatusResponse) {
        periodEndTimer?.cancel()
        guard let endsAt = billing.currentPeriodEndsAt else { return }
        let remaining = endsAt.timeIntervalSinceNow
        guard remaining > 0 else { return }
        periodEndTimer = Task { [weak self] in
            try? await Task.sleep(nanoseconds: UInt64(remaining * 1_000_000_000))
            guard !Task.isCancelled else { return }
            await self?.refreshBillingStatus()
        }
    }

    func signOut() async {
        offlineLibraryUserID = nil
        PhraseOfflineAccess.clear()
        try? await supabase.client.auth.signOut()
        store.setCurrentUserId(nil)
        periodEndTimer?.cancel()
        self.profile = nil
        self.billingStatus = nil
        self.lastBillingCheckedAt = nil
        self.billingStatusLoadFailed = false
        self.profileSetupError = nil
        UserDefaults.standard.removeObject(forKey: Self.preferredLocaleKey)
        self.locale = Config.appLocale
        CoachingTrialGuestStore.clear()
        self.requestedTab = nil
        self.requestedGuestTab = nil
        self.presentLogin = false
        self.phraseEntry = nil
        self.pendingLessonTabAfterPhraseDismiss = false
        self.authState = .unauthenticated
    }

    /// フルスクリーンのライブラリを閉じ、カバーが完全に閉じた後（`consumePendingLessonTabAfterPhraseDismiss`）に Lesson タブへ遷移する。
    func openLessonTabAfterDismissingPhraseLibrary() {
        pendingLessonTabAfterPhraseDismiss = true
        phraseEntry = nil
    }

    func consumePendingLessonTabAfterPhraseDismiss() {
        guard pendingLessonTabAfterPhraseDismiss else { return }
        pendingLessonTabAfterPhraseDismiss = false
        if case .authenticated = authState {
            requestedTab = .coaching
        } else {
            requestedGuestTab = .lesson
        }
    }

    func refreshOfferRegion() async {
        updateOfferRegion(storefrontCountryCode: await Storefront.current?.countryCode)
    }

    /// App Store の国の変更に追従する（変更時だけ通知される）。
    func observeStorefront() async {
        await refreshOfferRegion()
        for await storefront in Storefront.updates {
            updateOfferRegion(storefrontCountryCode: storefront.countryCode)
        }
    }

    private func updateOfferRegion(storefrontCountryCode: String?) {
        let region = PhraseOfferRegion.fromStorefront(storefrontCountryCode)
        if offerRegion != region { offerRegion = region }
    }

    private func activateAuthenticatedState(userId: UUID, profile: Profile) async {
        self.profile = profile
        self.profileSetupError = nil

        if let prefLocale = profile.preferredLocale,
           let loc = AppLocale.normalize(prefLocale) {
            self.locale = loc
            UserDefaults.standard.set(loc.rawValue, forKey: Self.preferredLocaleKey)
        }

        if let simpleEnharmonicDisplay = profile.simpleEnharmonicDisplay {
            EnharmonicDisplayPreferences.save(simpleEnharmonicDisplay)
        }

        if let notationInstrument = profile.notationInstrument {
            NotationInstrumentPreferences.saveInstrumentId(notationInstrument)
        }

        offlineLibraryUserID = nil
        self.authState = .authenticated(userId)
        Task { await AppleAdsAttributionService.shared.onUserAuthenticated(userId: userId) }
        syncPhraseScores()
        store.setCurrentUserId(userId)
        await refreshBillingStatus()
        await store.listenForTransactions()
    }

    func updateLocale(_ newLocale: AppLocale) async {
        self.locale = newLocale
        UserDefaults.standard.set(newLocale.rawValue, forKey: Self.preferredLocaleKey)

        guard let userId = profile?.id else { return }
        try? await supabase.updatePreferredLocale(userId: userId, locale: newLocale)
    }

    /// トレーニング習慣・記録の日付境界に使うタイムゾーン（`profiles.timezone`）
    func updateTimezone(_ timezone: String) async -> Bool {
        guard let userId = profile?.id else { return false }
        do {
            try await supabase.updateProfileTimezone(userId: userId, timezone: timezone)
        } catch {
            return false
        }
        if var currentProfile = profile {
            currentProfile.timezone = timezone
            self.profile = currentProfile
        }
        return true
    }

    func updateSimpleEnharmonicDisplay(_ enabled: Bool) async {
        EnharmonicDisplayPreferences.save(enabled)
        guard let userId = profile?.id else { return }
        try? await supabase.updateSimpleEnharmonicDisplay(userId: userId, enabled: enabled)
        if var currentProfile = profile {
            currentProfile.simpleEnharmonicDisplay = enabled
            self.profile = currentProfile
        }
    }

    func updateNotationInstrument(_ instrumentId: String) async {
        let normalized = NotationInstrumentCatalog.normalizeInstrumentId(instrumentId)
        NotationInstrumentPreferences.saveInstrumentId(normalized)
        guard let userId = profile?.id else { return }
        try? await supabase.updateNotationInstrument(userId: userId, instrumentId: normalized)
        if var currentProfile = profile {
            currentProfile.notationInstrument = normalized
            self.profile = currentProfile
        }
    }

    /// Web の `updateNickname`（profiles 更新）と同じ
    func updateNickname(_ raw: String) async -> (ok: Bool, message: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return (false, L10n.t("state.enterNickname", locale: locale, namespace: "account"))
        }
        if trimmed.count > 20 {
            return (false, L10n.t("state.nicknameLength", locale: locale, namespace: "account"))
        }
        guard let userId = profile?.id else {
            return (false, L10n.t("state.signInRequired", locale: locale, namespace: "account"))
        }
        if trimmed == profile?.nickname {
            return (true, "")
        }

        do {
            try await supabase.updateProfileNickname(userId: userId, nickname: trimmed)
            if var p = profile {
                p.nickname = trimmed
                self.profile = p
            }
            let msg = L10n.t("state.nicknameUpdated", locale: locale, namespace: "account")
            return (true, msg)
        } catch {
            return (false, error.localizedDescription)
        }
    }

    /// Web の `updateEmail`（`auth.updateUser({ email })`）と同じ
    func requestEmailChange(_ raw: String) async -> (ok: Bool, message: String) {
        let trimmed = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        if trimmed.isEmpty {
            return (false, L10n.t("state.enterEmail", locale: locale, namespace: "account"))
        }
        if !Self.isValidEmailFormat(trimmed) {
            return (false, L10n.t("state.invalidEmail", locale: locale, namespace: "account"))
        }
        guard let current = profile?.email else {
            return (false, L10n.t("state.signInRequired", locale: locale, namespace: "account"))
        }
        if trimmed == current {
            return (false, L10n.t("state.sameEmail", locale: locale, namespace: "account"))
        }

        do {
            try await supabase.requestEmailChange(newEmail: trimmed)
            let msg = L10n.t("state.codeSent", locale: locale, namespace: "account", params: ["email": trimmed])
            return (true, msg)
        } catch {
            return (false, error.localizedDescription)
        }
    }

    /// メール変更 OTP 確認後、Netlify で課金メール同期 → プロフィール再取得
    func verifyEmailChangeOtp(newEmail: String, token: String) async -> (ok: Bool, message: String) {
        let trimmedEmail = newEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        let digits = token.trimmingCharacters(in: .whitespacesAndNewlines).filter { $0.isNumber }
        if digits.count < 6 {
            return (false, L10n.t("state.codeDigits", locale: locale, namespace: "account"))
        }

        do {
            try await supabase.verifyEmailChangeOtp(newEmail: trimmedEmail, token: digits)
            var billingSyncError: String?
            do {
                try await supabase.syncBillingEmailAfterChange(newEmail: trimmedEmail)
            } catch {
                billingSyncError = error.localizedDescription
            }

            let session = try await supabase.client.auth.session
            if let updated = try await supabase.fetchProfileIfExists(userId: session.user.id) {
                self.profile = updated
            }
            await refreshBillingStatus()

            if let err = billingSyncError {
                let msg = L10n.t("state.emailUpdatedBillingWarn", locale: locale, namespace: "account", params: ["err": err])
                return (true, msg)
            }
            let msg = L10n.t("state.emailUpdated", locale: locale, namespace: "account")
            return (true, msg)
        } catch {
            return (false, error.localizedDescription)
        }
    }

    private static func isValidEmailFormat(_ value: String) -> Bool {
        let pattern = "^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$"
        return value.range(of: pattern, options: .regularExpression) != nil
    }

    func refreshSoftLandingGuidance(mainQuestProgress: SupabaseService.MainQuestProgressResult?) async {
        guard !isPremium, let userId = profile?.id else {
            softLandingGuidanceActive = false
            return
        }
        let mainQuestBlocked = mainQuestProgress.map {
            SoftLandingGuidance.isMainQuestBlockedForSoftLanding(progress: $0)
        } ?? false
        let candidates = await SoftLandingOfferLoader.fetchCandidates(userId: userId)
        let nextCandidate = SoftLandingFreeTier.resolveNextSoftLandingCourse(candidates: candidates)
        softLandingGuidanceActive = SoftLandingGuidance.shouldPrioritizeGuidance(
            isPremium: isPremium,
            mainQuestBlocked: mainQuestBlocked,
            nextCandidate: nextCandidate
        )
    }

    var isPremium: Bool {
        if let billing = billingStatus {
            if let endsAt = billing.currentPeriodEndsAt,
               endsAt <= Date(),
               billing.entitlementState == .cancelledButActiveUntilEnd {
                return false
            }
            switch billing.entitlementState {
            case .active, .paymentIssueWithAccess, .cancelledButActiveUntilEnd:
                return true
            case .paymentIssueNoAccess, .expired:
                return false
            }
        }

        // `billing-status` が一度も成功していない間は API 不通でも閉じ込めない。権威あるスナップショットが取れたら上の分岐のみを使う。
        return profile?.rank.isPremium ?? false
    }

    var isCoachingSubscribed: Bool {
        let now = Date()
        if let billing = billingStatus {
            if let coaching = billing.coachingSubscription {
                if let cancelAt = coaching.pendingCancelEffectiveAt, cancelAt <= now {
                    return false
                }
                if let endsAt = coaching.currentPeriodEndsAt,
                   endsAt <= now,
                   coaching.entitlementState == .cancelledButActiveUntilEnd {
                    return false
                }
                switch coaching.entitlementState {
                case .active, .paymentIssueWithAccess, .cancelledButActiveUntilEnd:
                    return true
                case .paymentIssueNoAccess, .expired:
                    return false
                }
            }
            if store.hasActiveCoachingIAP, store.lastServerSyncedCoachingTransactionID != nil {
                return true
            }
            return profile?.rank == .coaching
        }
        if store.hasActiveCoachingIAP, store.lastServerSyncedCoachingTransactionID != nil {
            return true
        }
        return profile?.rank == .coaching
    }

    var canShowIAP: Bool {
        billingStatus?.canShowIAP ?? false
    }

    var canDeleteAccount: Bool {
        billingStatus?.canDeleteAccount ?? false
    }

    // MARK: - Plan display（機能ゲートは `isPremium` のみのため、ラベルも同一ソースに揃える）

    /// トップのプロフィールカード・設定の「プラン」用。`isPremium` と矛盾しないよう、`profiles.rank` だけではプレミアム表示しない。
    var displayPlanLabel: String {
        if isCoachingSubscribed {
            return L10n.t("sub.planBundle", locale: locale, namespace: "billing")
        }
        if isPremium {
            if billingStatus?.planCode == "core_yearly"
                || store.currentSubscription?.productID == Config.iapYearlyProductID {
                return L10n.t("sub.planYearly", locale: locale, namespace: "billing")
            }
            return L10n.t("state.rankPremium", locale: locale, namespace: "account")
        }
        return L10n.t("state.rankFree", locale: locale, namespace: "account")
    }

    var displayPlanUsesPremiumAccent: Bool {
        isPremium || isCoachingSubscribed
    }

    /// 支払い問題バナー（Web決済: 利用可 / Apple: 停止）
    var paymentIssueBannerKind: PaymentIssueBannerKind? {
        billingStatus?.paymentIssueBannerKind
    }
}

enum AuthState: Equatable {
    case loading
    case unauthenticated
    case authenticated(UUID)
    case profileSetupRequired(UUID, String)
}

private enum ProfileSetupError: LocalizedError {
    case profileNotFoundAfterCreation

    var errorDescription: String? {
        switch self {
        case .profileNotFoundAfterCreation:
            return "Profile not found after creation"
        }
    }
}

extension Notification.Name {
    static let phraseScoresUpdated = Notification.Name("phraseLibrary.scoresUpdated")
}
