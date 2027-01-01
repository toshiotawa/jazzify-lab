import Foundation
#if canImport(AdServices)
import AdServices
#endif

struct AppleAdsAttributionPayload: Equatable, Decodable, Sendable {
    let attribution: Bool
    let orgId: Int64?
    let campaignId: Int64?
    let adGroupId: Int64?
    let keywordId: Int64?
    let adId: Int64?
    let countryOrRegion: String?
    let conversionType: String?
    let clickDate: String?
    let impressionDate: String?
    let claimType: String?
    let supplyPlacement: String?

    enum CodingKeys: String, CodingKey {
        case attribution
        case orgId = "org_id"
        case campaignId = "campaign_id"
        case adGroupId = "ad_group_id"
        case keywordId = "keyword_id"
        case adId = "ad_id"
        case countryOrRegion = "country_or_region"
        case conversionType = "conversion_type"
        case clickDate = "click_date"
        case impressionDate = "impression_date"
        case claimType = "claim_type"
        case supplyPlacement = "supply_placement"
    }
}

enum AppleAdsAttributionStatus: String, Equatable, Sendable {
    case pending
    case resolved
    case skippedExistingInstall = "skipped_existing_install"
    case terminalInvalid = "terminal_invalid"
    case unsupportedPlatform = "unsupported_platform"
    case exhausted
}

enum AppleAdsTokenFetchResult: Equatable, Sendable {
    case token(String)
    case unavailablePlatform
    case transientFailure
}

enum AppleAdsRecordResult: Equatable, Sendable {
    case resolved(AppleAdsAttributionPayload, linkedUserId: UUID?)
    case invalid
    case retryLater
}

enum AppleAdsLinkResult: Equatable, Sendable {
    case linked(UUID)
    case alreadyLinkedOther
    case notFound
    case retryLater
}

protocol AppleAdsTokenProviding: Sendable {
    func fetchAttributionToken() -> AppleAdsTokenFetchResult
}

protocol AppleAdsAttributionSending: Sendable {
    func recordAttribution(
        clientId: String,
        attributionToken: String,
        accessToken: String?
    ) async throws -> AppleAdsRecordResult

    func linkUser(
        clientId: String,
        accessToken: String
    ) async throws -> AppleAdsLinkResult
}

protocol AppleAdsAttributionStoring: AnyObject, Sendable {
    func hasExistingInstallSignals() -> Bool
    func analyticsClientId() -> String
    var status: AppleAdsAttributionStatus? { get set }
    var attemptCount: Int { get set }
    var lastAttemptAt: Date? { get set }
    var firstSeenAt: Date? { get set }
    var ga4Sent: Bool { get set }
    var linkedUserId: String? { get set }
    var linkAttemptCount: Int { get set }
}

protocol AppleAdsClock: Sendable {
    func now() -> Date
}

protocol AppleAdsSessionProviding: Sendable {
    func currentSession() async -> (userId: UUID, accessToken: String)?
}

protocol AppleAdsAnalyticsReporting: Sendable {
    func trackAttribution(_ payload: AppleAdsAttributionPayload)
}

struct LiveAppleAdsTokenProvider: AppleAdsTokenProviding {
    func fetchAttributionToken() -> AppleAdsTokenFetchResult {
        #if targetEnvironment(simulator)
        return .unavailablePlatform
        #elseif canImport(AdServices)
        do {
            let token = try AAAttribution.attributionToken()
            guard !token.isEmpty else { return .transientFailure }
            return .token(token)
        } catch let error as AAAttributionError {
            if error.code == .platformNotSupported {
                return .unavailablePlatform
            }
            return .transientFailure
        } catch {
            return .transientFailure
        }
        #else
        return .unavailablePlatform
        #endif
    }
}

struct LiveAppleAdsAttributionSender: AppleAdsAttributionSending {
    private let session: URLSession

    init(session: URLSession = .shared) {
        self.session = session
    }

    private var endpointURL: URL {
        Config.supabaseURL
            .appendingPathComponent("functions")
            .appendingPathComponent("v1")
            .appendingPathComponent("apple-ads-attribution")
    }

    func recordAttribution(
        clientId: String,
        attributionToken: String,
        accessToken: String?
    ) async throws -> AppleAdsRecordResult {
        struct RequestBody: Encodable {
            let action: String
            let analytics_client_id: String
            let attribution_token: String
        }

        struct ResponseBody: Decodable {
            let status: String
            let linkedUserId: String?
            let payload: AppleAdsAttributionPayload?

            enum CodingKeys: String, CodingKey {
                case status
                case linkedUserId = "linked_user_id"
                case payload
            }
        }

        var request = URLRequest(url: endpointURL)
        request.httpMethod = "POST"
        request.timeoutInterval = 60
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        if let accessToken, !accessToken.isEmpty {
            request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        }
        request.httpBody = try JSONEncoder().encode(
            RequestBody(
                action: "record",
                analytics_client_id: clientId,
                attribution_token: attributionToken
            )
        )

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            return .retryLater
        }
        if http.statusCode == 400 || http.statusCode == 413 {
            return .invalid
        }
        guard (200..<300).contains(http.statusCode) else {
            return .retryLater
        }

        let decoded = try JSONDecoder().decode(ResponseBody.self, from: data)
        switch decoded.status {
        case "resolved":
            guard let payload = decoded.payload else { return .retryLater }
            let linkedUuid = decoded.linkedUserId.flatMap(UUID.init(uuidString:))
            return .resolved(payload, linkedUserId: linkedUuid)
        case "invalid":
            return .invalid
        default:
            return .retryLater
        }
    }

    func linkUser(
        clientId: String,
        accessToken: String
    ) async throws -> AppleAdsLinkResult {
        struct RequestBody: Encodable {
            let action: String
            let analytics_client_id: String
        }

        struct ResponseBody: Decodable {
            let status: String
            let userId: String?

            enum CodingKeys: String, CodingKey {
                case status
                case userId = "user_id"
            }
        }

        var request = URLRequest(url: endpointURL)
        request.httpMethod = "POST"
        request.timeoutInterval = 15
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(Config.supabaseAnonKey, forHTTPHeaderField: "apikey")
        request.setValue("Bearer \(accessToken)", forHTTPHeaderField: "Authorization")
        request.httpBody = try JSONEncoder().encode(
            RequestBody(action: "link", analytics_client_id: clientId)
        )

        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else {
            return .retryLater
        }
        guard (200..<300).contains(http.statusCode) else {
            return .retryLater
        }

        let decoded = try JSONDecoder().decode(ResponseBody.self, from: data)
        switch decoded.status {
        case "linked", "already_linked":
            guard let raw = decoded.userId, let uuid = UUID(uuidString: raw) else {
                return .retryLater
            }
            return .linked(uuid)
        case "already_linked_other":
            return .alreadyLinkedOther
        case "not_found":
            return .notFound
        default:
            return .retryLater
        }
    }
}

final class UserDefaultsAppleAdsAttributionStorage: AppleAdsAttributionStoring, @unchecked Sendable {
    private static let statusKey = "jazzify_apple_ads_attribution_status"
    private static let attemptCountKey = "jazzify_apple_ads_attribution_attempt_count"
    private static let lastAttemptAtKey = "jazzify_apple_ads_attribution_last_attempt_at"
    private static let firstSeenAtKey = "jazzify_apple_ads_attribution_first_seen_at"
    private static let ga4SentKey = "jazzify_apple_ads_attribution_ga4_sent"
    private static let linkedUserIdKey = "jazzify_apple_ads_attribution_linked_user_id"
    private static let linkAttemptCountKey = "jazzify_apple_ads_attribution_link_attempt_count"

    private let defaults: UserDefaults

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
    }

    func hasExistingInstallSignals() -> Bool {
        AnalyticsClientID.hasExistingInstallSignals(defaults: defaults)
    }

    func analyticsClientId() -> String {
        AnalyticsClientID.current(defaults: defaults)
    }

    var status: AppleAdsAttributionStatus? {
        get {
            defaults.string(forKey: Self.statusKey).flatMap(AppleAdsAttributionStatus.init(rawValue:))
        }
        set {
            defaults.set(newValue?.rawValue, forKey: Self.statusKey)
        }
    }

    var attemptCount: Int {
        get { defaults.integer(forKey: Self.attemptCountKey) }
        set { defaults.set(newValue, forKey: Self.attemptCountKey) }
    }

    var lastAttemptAt: Date? {
        get {
            let timestamp = defaults.double(forKey: Self.lastAttemptAtKey)
            return timestamp > 0 ? Date(timeIntervalSince1970: timestamp) : nil
        }
        set {
            if let newValue {
                defaults.set(newValue.timeIntervalSince1970, forKey: Self.lastAttemptAtKey)
            } else {
                defaults.removeObject(forKey: Self.lastAttemptAtKey)
            }
        }
    }

    var firstSeenAt: Date? {
        get {
            let timestamp = defaults.double(forKey: Self.firstSeenAtKey)
            return timestamp > 0 ? Date(timeIntervalSince1970: timestamp) : nil
        }
        set {
            if let newValue {
                defaults.set(newValue.timeIntervalSince1970, forKey: Self.firstSeenAtKey)
            } else {
                defaults.removeObject(forKey: Self.firstSeenAtKey)
            }
        }
    }

    var ga4Sent: Bool {
        get { defaults.bool(forKey: Self.ga4SentKey) }
        set { defaults.set(newValue, forKey: Self.ga4SentKey) }
    }

    var linkedUserId: String? {
        get { defaults.string(forKey: Self.linkedUserIdKey) }
        set {
            if let newValue {
                defaults.set(newValue, forKey: Self.linkedUserIdKey)
            } else {
                defaults.removeObject(forKey: Self.linkedUserIdKey)
            }
        }
    }

    var linkAttemptCount: Int {
        get { defaults.integer(forKey: Self.linkAttemptCountKey) }
        set { defaults.set(newValue, forKey: Self.linkAttemptCountKey) }
    }
}

struct SystemAppleAdsClock: AppleAdsClock {
    func now() -> Date { Date() }
}

struct LiveAppleAdsSessionProvider: AppleAdsSessionProviding {
    func currentSession() async -> (userId: UUID, accessToken: String)? {
        guard let session = try? await SupabaseService.shared.client.auth.session else {
            return nil
        }
        return (session.user.id, session.accessToken)
    }
}

struct LiveAppleAdsAnalyticsReporter: AppleAdsAnalyticsReporting {
    func trackAttribution(_ payload: AppleAdsAttributionPayload) {
        AnalyticsTracker.trackAppleAdsAttribution(payload)
    }
}

actor AppleAdsAttributionService {
    static let shared = AppleAdsAttributionService()

    static let maxAttempts = 12
    static let maxRetryWindow: TimeInterval = 7 * 24 * 60 * 60
    static let retryCooldown: TimeInterval = 30
    static let maxLinkAttempts = 5

    private let tokenProvider: any AppleAdsTokenProviding
    private let sender: any AppleAdsAttributionSending
    private let storage: any AppleAdsAttributionStoring
    private let clock: any AppleAdsClock
    private let sessionProvider: any AppleAdsSessionProviding
    private let analyticsReporter: any AppleAdsAnalyticsReporting
    private let latchLock = NSLock()

    private var inFlightRecord = false
    private var inFlightLink = false
    private var pendingLinkUserId: UUID?

    init(
        tokenProvider: any AppleAdsTokenProviding = LiveAppleAdsTokenProvider(),
        sender: any AppleAdsAttributionSending = LiveAppleAdsAttributionSender(),
        storage: any AppleAdsAttributionStoring = UserDefaultsAppleAdsAttributionStorage(),
        clock: any AppleAdsClock = SystemAppleAdsClock(),
        sessionProvider: any AppleAdsSessionProviding = LiveAppleAdsSessionProvider(),
        analyticsReporter: any AppleAdsAnalyticsReporting = LiveAppleAdsAnalyticsReporter()
    ) {
        self.tokenProvider = tokenProvider
        self.sender = sender
        self.storage = storage
        self.clock = clock
        self.sessionProvider = sessionProvider
        self.analyticsReporter = analyticsReporter
    }

    /// 初回起動判定を同期的に確定・永続化する。
    /// `AnalyticsTracker.trackFirstOpenIfNeeded()` より前に呼ぶこと。
    @discardableResult
    nonisolated func latchInstallEligibilityIfNeeded() -> AppleAdsAttributionStatus {
        latchLock.lock()
        defer { latchLock.unlock() }

        if let existing = storage.status {
            return existing
        }

        if storage.hasExistingInstallSignals() {
            storage.status = .skippedExistingInstall
            return .skippedExistingInstall
        }

        storage.status = .pending
        storage.firstSeenAt = clock.now()
        return .pending
    }

    func attemptAttributionIfNeeded() async {
        let initialStatus = latchInstallEligibilityIfNeeded()
        guard initialStatus == .pending else { return }
        guard !inFlightRecord else { return }

        let now = clock.now()
        if storage.firstSeenAt == nil {
            storage.firstSeenAt = now
        }
        let firstSeenAt = storage.firstSeenAt ?? now

        if storage.attemptCount >= Self.maxAttempts || now.timeIntervalSince(firstSeenAt) > Self.maxRetryWindow {
            storage.status = .exhausted
            return
        }

        if let lastAttemptAt = storage.lastAttemptAt,
           now.timeIntervalSince(lastAttemptAt) < Self.retryCooldown {
            return
        }

        inFlightRecord = true
        defer { inFlightRecord = false }

        switch tokenProvider.fetchAttributionToken() {
        case .unavailablePlatform:
            storage.status = .unsupportedPlatform
            return
        case .transientFailure:
            recordFailedAttempt(now: now, firstSeenAt: firstSeenAt)
            return
        case .token(let attributionToken):
            let clientId = storage.analyticsClientId()
            let session = await sessionProvider.currentSession()
            storage.attemptCount += 1
            storage.lastAttemptAt = now

            do {
                let result = try await sender.recordAttribution(
                    clientId: clientId,
                    attributionToken: attributionToken,
                    accessToken: session?.accessToken
                )
                let completedAt = clock.now()
                storage.lastAttemptAt = completedAt
                switch result {
                case .resolved(let payload, let linkedUserId):
                    storage.status = .resolved
                    if !storage.ga4Sent {
                        analyticsReporter.trackAttribution(payload)
                        storage.ga4Sent = true
                    }
                    if let linkedUserId {
                        storage.linkedUserId = linkedUserId.uuidString.lowercased()
                        pendingLinkUserId = nil
                    } else if let targetUserId = pendingLinkUserId ?? session?.userId {
                        await performLinkIfNeeded(userId: targetUserId)
                    }
                case .invalid:
                    storage.status = .terminalInvalid
                case .retryLater:
                    markExhaustedIfLimitReached(now: completedAt, firstSeenAt: firstSeenAt)
                }
            } catch {
                let failedAt = clock.now()
                storage.lastAttemptAt = failedAt
                markExhaustedIfLimitReached(now: failedAt, firstSeenAt: firstSeenAt)
            }
        }
    }

    func onUserAuthenticated(userId: UUID) async {
        pendingLinkUserId = userId
        let status = latchInstallEligibilityIfNeeded()
        if status == .pending {
            await attemptAttributionIfNeeded()
            return
        }
        if status == .resolved, storage.linkedUserId == nil {
            await performLinkIfNeeded(userId: userId)
        }
    }

    func handleForeground(authenticatedUserId: UUID?) async {
        guard let status = storage.status else { return }
        switch status {
        case .pending:
            await attemptAttributionIfNeeded()
        case .resolved:
            if let userId = authenticatedUserId ?? pendingLinkUserId, storage.linkedUserId == nil {
                await performLinkIfNeeded(userId: userId)
            }
        case .skippedExistingInstall, .terminalInvalid, .unsupportedPlatform, .exhausted:
            break
        }
    }

    private func performLinkIfNeeded(userId: UUID) async {
        guard storage.status == .resolved, storage.linkedUserId == nil else {
            pendingLinkUserId = nil
            return
        }
        guard !inFlightLink else { return }
        guard storage.linkAttemptCount < Self.maxLinkAttempts else { return }

        inFlightLink = true
        defer { inFlightLink = false }

        guard let session = await sessionProvider.currentSession(),
              session.userId == userId else {
            return
        }

        guard storage.status == .resolved, storage.linkedUserId == nil else {
            pendingLinkUserId = nil
            return
        }
        guard storage.linkAttemptCount < Self.maxLinkAttempts else { return }

        storage.linkAttemptCount += 1
        let clientId = storage.analyticsClientId()

        do {
            let result = try await sender.linkUser(
                clientId: clientId,
                accessToken: session.accessToken
            )
            guard storage.linkedUserId == nil else {
                pendingLinkUserId = nil
                return
            }
            switch result {
            case .linked(let linkedId):
                storage.linkedUserId = linkedId.uuidString.lowercased()
                pendingLinkUserId = nil
            case .alreadyLinkedOther:
                storage.linkedUserId = "already_linked_other"
                pendingLinkUserId = nil
            case .notFound:
                storage.linkedUserId = "not_found"
                pendingLinkUserId = nil
            case .retryLater:
                break
            }
        } catch {
            // 次のログイン／フォアグラウンド復帰時に再試行する
        }
    }

    private func recordFailedAttempt(now: Date, firstSeenAt: Date) {
        storage.attemptCount += 1
        storage.lastAttemptAt = now
        markExhaustedIfLimitReached(now: now, firstSeenAt: firstSeenAt)
    }

    private func markExhaustedIfLimitReached(now: Date, firstSeenAt: Date) {
        if storage.attemptCount >= Self.maxAttempts || now.timeIntervalSince(firstSeenAt) > Self.maxRetryWindow {
            storage.status = .exhausted
        }
    }
}
