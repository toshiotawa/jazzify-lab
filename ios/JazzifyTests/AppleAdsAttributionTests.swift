import XCTest
@testable import Jazzify

private final class MockTokenProvider: AppleAdsTokenProviding, @unchecked Sendable {
    var results: [AppleAdsTokenFetchResult]
    private(set) var callCount = 0

    init(results: [AppleAdsTokenFetchResult] = [.token("YWJjZGVmZ2hpamtsbW5vcHFyc3R1dnd4eXo=")]) {
        self.results = results
    }

    func fetchAttributionToken() -> AppleAdsTokenFetchResult {
        callCount += 1
        if results.isEmpty {
            return .transientFailure
        }
        if results.count == 1 {
            return results[0]
        }
        return results.removeFirst()
    }
}

private final class MockSender: AppleAdsAttributionSending, @unchecked Sendable {
    struct RecordCall: Equatable {
        let clientId: String
        let attributionToken: String
        let accessToken: String?
    }

    struct LinkCall: Equatable {
        let clientId: String
        let accessToken: String
    }

    var recordResults: [Result<AppleAdsRecordResult, Error>] = []
    var linkResults: [Result<AppleAdsLinkResult, Error>] = []
    var onRecordStarted: (() async -> Void)?

    private(set) var recordCalls: [RecordCall] = []
    private(set) var linkCalls: [LinkCall] = []

    func recordAttribution(
        clientId: String,
        attributionToken: String,
        accessToken: String?
    ) async throws -> AppleAdsRecordResult {
        recordCalls.append(RecordCall(
            clientId: clientId,
            attributionToken: attributionToken,
            accessToken: accessToken
        ))
        if let onRecordStarted {
            await onRecordStarted()
        }
        if recordResults.isEmpty {
            return .retryLater
        }
        let next = recordResults.count == 1 ? recordResults[0] : recordResults.removeFirst()
        return try next.get()
    }

    func linkUser(clientId: String, accessToken: String) async throws -> AppleAdsLinkResult {
        linkCalls.append(LinkCall(clientId: clientId, accessToken: accessToken))
        if linkResults.isEmpty {
            return .retryLater
        }
        let next = linkResults.count == 1 ? linkResults[0] : linkResults.removeFirst()
        return try next.get()
    }
}

private final class InMemoryAttributionStorage: AppleAdsAttributionStoring, @unchecked Sendable {
    var existingSignals = false
    var clientId = "550e8400-e29b-41d4-a716-446655440000"
    var status: AppleAdsAttributionStatus?
    var attemptCount = 0
    var lastAttemptAt: Date?
    var firstSeenAt: Date?
    var ga4Sent = false
    var linkedUserId: String?
    var linkAttemptCount = 0

    func hasExistingInstallSignals() -> Bool {
        existingSignals
    }

    func analyticsClientId() -> String {
        clientId
    }
}

private final class MockClock: AppleAdsClock, @unchecked Sendable {
    var currentDate: Date

    init(_ date: Date = Date(timeIntervalSince1970: 1_700_000_000)) {
        self.currentDate = date
    }

    func now() -> Date {
        currentDate
    }
}

private final class MockSessionProvider: AppleAdsSessionProviding, @unchecked Sendable {
    var session: (userId: UUID, accessToken: String)?
    var onCurrentSession: (() async -> Void)?

    init(_ session: (userId: UUID, accessToken: String)? = nil) {
        self.session = session
    }

    func currentSession() async -> (userId: UUID, accessToken: String)? {
        if let onCurrentSession {
            await onCurrentSession()
        }
        return session
    }
}

private final class MockURLProtocol: URLProtocol {
    nonisolated(unsafe) static var requestHandler: ((URLRequest) throws -> (HTTPURLResponse, Data))?

    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }

    override func startLoading() {
        guard let handler = Self.requestHandler else {
            client?.urlProtocol(self, didFailWithError: URLError(.badServerResponse))
            return
        }
        do {
            let (response, data) = try handler(request)
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch {
            client?.urlProtocol(self, didFailWithError: error)
        }
    }

    override func stopLoading() {}
}

private final class MockAnalyticsReporter: AppleAdsAnalyticsReporting, @unchecked Sendable {
    private(set) var trackedPayloads: [AppleAdsAttributionPayload] = []

    func trackAttribution(_ payload: AppleAdsAttributionPayload) {
        trackedPayloads.append(payload)
    }
}

private enum MockNetworkError: Error {
    case timeout
}

final class AppleAdsAttributionTests: XCTestCase {
    private let paidPayload = AppleAdsAttributionPayload(
        attribution: true,
        orgId: 1234567890,
        campaignId: 987654321,
        adGroupId: 11223344,
        keywordId: 55667788,
        adId: 99001122,
        countryOrRegion: "JP",
        conversionType: "Download",
        clickDate: "2027-01-01T12:34:00Z",
        impressionDate: nil,
        claimType: "Click",
        supplyPlacement: "SearchResult"
    )

    private let organicPayload = AppleAdsAttributionPayload(
        attribution: false,
        orgId: nil,
        campaignId: nil,
        adGroupId: nil,
        keywordId: nil,
        adId: nil,
        countryOrRegion: nil,
        conversionType: nil,
        clickDate: nil,
        impressionDate: nil,
        claimType: nil,
        supplyPlacement: nil
    )

    func testAnalyticsClientIDExistingInstallSignalsDetection() {
        let suiteName = "AppleAdsAttributionTests.\(UUID().uuidString)"
        let defaults = UserDefaults(suiteName: suiteName)!
        defer { defaults.removePersistentDomain(forName: suiteName) }

        XCTAssertFalse(AnalyticsClientID.hasExistingInstallSignals(defaults: defaults))

        // preferred_locale alone must not mark an install as existing
        defaults.set("ja", forKey: "preferred_locale")
        XCTAssertFalse(AnalyticsClientID.hasExistingInstallSignals(defaults: defaults))

        // Client ID present -> existing install
        _ = AnalyticsClientID.current(defaults: defaults)
        XCTAssertTrue(AnalyticsClientID.hasExistingInstallSignals(defaults: defaults))

        // First open flag alone -> existing install
        defaults.removePersistentDomain(forName: suiteName)
        XCTAssertFalse(AnalyticsClientID.hasExistingInstallSignals(defaults: defaults))
        _ = AnalyticsClientID.consumeFirstOpenIfNeeded(defaults: defaults)
        XCTAssertTrue(AnalyticsClientID.hasExistingInstallSignals(defaults: defaults))
    }

    func testFreshInstallPaidAttributionResolvesOnceAndSendsGa4Once() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.resolved(paidPayload, linkedUserId: nil))]
        let storage = InMemoryAttributionStorage()
        let clock = MockClock()
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: clock,
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        // Latch before trackFirstOpenIfNeeded sets analytics flags
        let latched = service.latchInstallEligibilityIfNeeded()
        XCTAssertEqual(latched, .pending)
        storage.existingSignals = true // simulates trackFirstOpenIfNeeded() running right after latch
        XCTAssertEqual(service.latchInstallEligibilityIfNeeded(), .pending)

        await service.attemptAttributionIfNeeded()
        await service.attemptAttributionIfNeeded()
        await service.handleForeground(authenticatedUserId: nil)

        XCTAssertEqual(storage.status, .resolved)
        XCTAssertTrue(storage.ga4Sent)
        XCTAssertEqual(tokenProvider.callCount, 1)
        XCTAssertEqual(sender.recordCalls.count, 1)
        XCTAssertNil(sender.recordCalls[0].accessToken)
        XCTAssertEqual(analytics.trackedPayloads, [paidPayload])
    }

    func testOrganicAttributionResolvesAndReportsGa4Once() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.resolved(organicPayload, linkedUserId: nil))]
        let storage = InMemoryAttributionStorage()
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()

        XCTAssertEqual(storage.status, .resolved)
        XCTAssertEqual(analytics.trackedPayloads, [organicPayload])
    }

    func testExistingInstallIsSkippedWithoutFetchingTokenOrSending() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        let storage = InMemoryAttributionStorage()
        storage.existingSignals = true
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        XCTAssertEqual(service.latchInstallEligibilityIfNeeded(), .skippedExistingInstall)
        await service.attemptAttributionIfNeeded()
        await service.handleForeground(authenticatedUserId: nil)

        XCTAssertEqual(storage.status, .skippedExistingInstall)
        XCTAssertEqual(tokenProvider.callCount, 0)
        XCTAssertTrue(sender.recordCalls.isEmpty)
        XCTAssertTrue(analytics.trackedPayloads.isEmpty)
    }

    func testRetryLaterRespectsCooldownAndSucceedsOnNextLaunch() async {
        let tokenProvider = MockTokenProvider(results: [
            .token("token-attempt-1-abcdefgh"),
            .token("token-attempt-2-abcdefgh"),
        ])
        let sender = MockSender()
        sender.recordResults = [
            .success(.retryLater),
            .success(.resolved(paidPayload, linkedUserId: nil)),
        ]
        let storage = InMemoryAttributionStorage()
        let clock = MockClock()
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: clock,
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(storage.status, .pending)
        XCTAssertEqual(storage.attemptCount, 1)
        XCTAssertTrue(analytics.trackedPayloads.isEmpty)

        // Within 30s cooldown -> skipped
        clock.currentDate = clock.currentDate.addingTimeInterval(15)
        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(sender.recordCalls.count, 1)

        // Past cooldown -> succeeds
        clock.currentDate = clock.currentDate.addingTimeInterval(20)
        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(storage.status, .resolved)
        XCTAssertEqual(sender.recordCalls.count, 2)
        XCTAssertEqual(sender.recordCalls[1].attributionToken, "token-attempt-2-abcdefgh")
        XCTAssertEqual(analytics.trackedPayloads, [paidPayload])
    }

    func testInvalidTokenIsTerminal() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.invalid)]
        let storage = InMemoryAttributionStorage()
        let clock = MockClock()
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: clock,
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()
        clock.currentDate = clock.currentDate.addingTimeInterval(60)
        await service.attemptAttributionIfNeeded()

        XCTAssertEqual(storage.status, .terminalInvalid)
        XCTAssertEqual(sender.recordCalls.count, 1)
        XCTAssertTrue(analytics.trackedPayloads.isEmpty)
    }

    func testSimulatorOrUnavailablePlatformMarksDoneWithoutCrashing() async {
        let tokenProvider = MockTokenProvider(results: [.unavailablePlatform])
        let sender = MockSender()
        let storage = InMemoryAttributionStorage()
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()
        await service.attemptAttributionIfNeeded()

        XCTAssertEqual(storage.status, .unsupportedPlatform)
        XCTAssertEqual(tokenProvider.callCount, 1)
        XCTAssertTrue(sender.recordCalls.isEmpty)
        XCTAssertTrue(analytics.trackedPayloads.isEmpty)
    }

    func testExhaustsAfterSevenDayWindow() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.failure(MockNetworkError.timeout)]
        let storage = InMemoryAttributionStorage()
        let clock = MockClock()
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: clock,
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(storage.status, .pending)

        clock.currentDate = clock.currentDate.addingTimeInterval(AppleAdsAttributionService.maxRetryWindow + 1)
        await service.attemptAttributionIfNeeded()

        XCTAssertEqual(storage.status, .exhausted)
        XCTAssertEqual(sender.recordCalls.count, 1)
        XCTAssertTrue(analytics.trackedPayloads.isEmpty)
    }

    func testLinksUserAfterLoginWhenInitiallyResolvedLoggedOut() async {
        let userId = UUID(uuidString: "11111111-1111-4111-8111-111111111111")!
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.resolved(paidPayload, linkedUserId: nil))]
        sender.linkResults = [.success(.linked(userId))]
        let storage = InMemoryAttributionStorage()
        let sessionProvider = MockSessionProvider(nil)
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: sessionProvider,
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()
        XCTAssertNil(storage.linkedUserId)
        XCTAssertTrue(sender.linkCalls.isEmpty)

        // User logs in
        sessionProvider.session = (userId: userId, accessToken: "user-jwt-123")
        await service.onUserAuthenticated(userId: userId)
        // Duplicate login/foreground calls must not re-link
        await service.onUserAuthenticated(userId: userId)
        await service.handleForeground(authenticatedUserId: userId)

        XCTAssertEqual(storage.linkedUserId, userId.uuidString.lowercased())
        XCTAssertEqual(sender.linkCalls.count, 1)
        XCTAssertEqual(sender.linkCalls[0].clientId, storage.clientId)
        XCTAssertEqual(sender.linkCalls[0].accessToken, "user-jwt-123")
    }

    func testLinksUserAutomaticallyWhenLoginCompletesDuringInFlightRecord() async {
        let userId = UUID(uuidString: "22222222-2222-4222-8222-222222222222")!
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.resolved(paidPayload, linkedUserId: nil))]
        sender.linkResults = [.success(.linked(userId))]
        let storage = InMemoryAttributionStorage()
        let sessionProvider = MockSessionProvider(nil)
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: sessionProvider,
            analyticsReporter: analytics
        )

        sender.onRecordStarted = {
            sessionProvider.session = (userId: userId, accessToken: "user-jwt-race")
            await service.onUserAuthenticated(userId: userId)
        }

        await service.attemptAttributionIfNeeded()

        XCTAssertEqual(sender.recordCalls.count, 1)
        XCTAssertEqual(sender.linkCalls.count, 1)
        XCTAssertEqual(storage.linkedUserId, userId.uuidString.lowercased())
    }

    func testAuthenticatedRecordSendsJwtAndSkipsSeparateLinkWhenAlreadyLinked() async {
        let userId = UUID(uuidString: "33333333-3333-4333-8333-333333333333")!
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.resolved(paidPayload, linkedUserId: userId))]
        let storage = InMemoryAttributionStorage()
        let sessionProvider = MockSessionProvider((userId: userId, accessToken: "jwt-initial"))
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: sessionProvider,
            analyticsReporter: analytics
        )

        await service.attemptAttributionIfNeeded()
        await service.onUserAuthenticated(userId: userId)

        XCTAssertEqual(sender.recordCalls.count, 1)
        XCTAssertEqual(sender.recordCalls[0].accessToken, "jwt-initial")
        XCTAssertEqual(storage.linkedUserId, userId.uuidString.lowercased())
        XCTAssertTrue(sender.linkCalls.isEmpty)
        XCTAssertEqual(analytics.trackedPayloads.count, 1)
    }

    func testCooldownUsesCompletionTimestampAfterSlowRecordRequest() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [
            .success(.retryLater),
            .success(.resolved(paidPayload, linkedUserId: nil)),
        ]
        let storage = InMemoryAttributionStorage()
        let startDate = Date(timeIntervalSince1970: 1_700_000_000)
        let clock = MockClock(startDate)
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: clock,
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        sender.onRecordStarted = {
            // Simulate a 25s request before retryLater returns
            clock.currentDate = startDate.addingTimeInterval(25)
        }

        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(storage.status, .pending)
        XCTAssertEqual(storage.lastAttemptAt, startDate.addingTimeInterval(25))

        // Only 10s after completion (< 30s cooldown) -> must still be skipped
        sender.onRecordStarted = nil
        clock.currentDate = startDate.addingTimeInterval(35)
        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(sender.recordCalls.count, 1)

        // 31s after completion -> retries and resolves
        clock.currentDate = startDate.addingTimeInterval(56)
        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(sender.recordCalls.count, 2)
        XCTAssertEqual(storage.status, .resolved)
    }

    func testExhaustsWhenRetryWindowElapsesDuringRecordRequest() async {
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.recordResults = [.success(.retryLater)]
        let storage = InMemoryAttributionStorage()
        let startDate = Date(timeIntervalSince1970: 1_700_000_000)
        storage.status = .pending
        storage.firstSeenAt = startDate
        let clock = MockClock(startDate.addingTimeInterval(AppleAdsAttributionService.maxRetryWindow - 5))
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: clock,
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: analytics
        )

        sender.onRecordStarted = {
            clock.currentDate = startDate.addingTimeInterval(AppleAdsAttributionService.maxRetryWindow + 1)
        }

        await service.attemptAttributionIfNeeded()
        XCTAssertEqual(storage.status, .exhausted)
    }

    func testConcurrentLinkRequestsDeduplicateWhileSessionProviderSuspends() async {
        let userId = UUID(uuidString: "44444444-4444-4444-8444-444444444444")!
        let tokenProvider = MockTokenProvider()
        let sender = MockSender()
        sender.linkResults = [.success(.linked(userId))]
        let storage = InMemoryAttributionStorage()
        storage.status = .resolved
        let sessionProvider = MockSessionProvider((userId: userId, accessToken: "jwt-concurrent"))
        let analytics = MockAnalyticsReporter()

        let service = AppleAdsAttributionService(
            tokenProvider: tokenProvider,
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: sessionProvider,
            analyticsReporter: analytics
        )

        var continuationToResume: CheckedContinuation<Void, Never>?
        var suspendCount = 0
        sessionProvider.onCurrentSession = {
            suspendCount += 1
            if suspendCount == 1 {
                await withCheckedContinuation { continuation in
                    continuationToResume = continuation
                }
            }
        }

        async let firstCall: Void = service.onUserAuthenticated(userId: userId)
        await Task.yield()
        async let secondCall: Void = service.handleForeground(authenticatedUserId: userId)
        await Task.yield()

        continuationToResume?.resume()
        _ = await (firstCall, secondCall)

        XCTAssertEqual(sender.linkCalls.count, 1)
        XCTAssertEqual(storage.linkedUserId, userId.uuidString.lowercased())
    }

    func testLiveSenderUses60sTimeoutAndTreatsTokenReusedInvalidAsTerminal() async throws {
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MockURLProtocol.self]
        let urlSession = URLSession(configuration: config)
        let sender = LiveAppleAdsAttributionSender(session: urlSession)

        var capturedTimeout: TimeInterval?
        MockURLProtocol.requestHandler = { request in
            capturedTimeout = request.timeoutInterval
            let response = HTTPURLResponse(
                url: request.url!,
                statusCode: 200,
                httpVersion: nil,
                headerFields: ["Content-Type": "application/json"]
            )!
            let data = Data("{\"status\":\"invalid\",\"reason\":\"token_reused\"}".utf8)
            return (response, data)
        }
        defer { MockURLProtocol.requestHandler = nil }

        let storage = InMemoryAttributionStorage()
        let service = AppleAdsAttributionService(
            tokenProvider: MockTokenProvider(),
            sender: sender,
            storage: storage,
            clock: MockClock(),
            sessionProvider: MockSessionProvider(nil),
            analyticsReporter: MockAnalyticsReporter()
        )

        await service.attemptAttributionIfNeeded()

        XCTAssertEqual(capturedTimeout, 60)
        XCTAssertEqual(storage.status, .terminalInvalid)
    }
}
