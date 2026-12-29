import AVFoundation
import UIKit
import WebKit

/// ネイティブ録音 (PitchInputEngine) + 隠し WKWebView 上の PitchPlease カーネルで鍵盤検出する。
@MainActor
final class PitchPleaseVoiceEngine: NSObject {
    static let shared = PitchPleaseVoiceEngine()

    private(set) var isActive = false
    private(set) var lastError: String?
    private(set) var detectedNoteName: String?
    private(set) var isNativeCaptureReady = false
    private(set) var isKernelReady = false

    private var isVoicePipelineReady: Bool {
        isNativeCaptureReady && isKernelReady
    }

    private let subscriberLock = NSLock()
    nonisolated(unsafe) private var simpleHandlers: [UUID: (UInt8, UInt8, UInt8) -> Void] = [:]
    nonisolated(unsafe) private var hostTimeHandlers: [UUID: (UInt8, UInt8, UInt8, UInt64) -> Void] = [:]
    private var webView: WKWebView?
    private var hostView: UIView?
    private var assetServer = PitchPleaseAssetServer()
    private var sampleSocket = PitchPleaseSampleSocket()
    private var sessionGeneration: UInt64 = 0
    private var mountedSessionGeneration: UInt64 = 0
    private var configuredInputChannel: Int?
    private var captureGeneration: UInt64 = 0
    /// start/stop とサーバの起動を直列化し、重なった stop が新しい待受を閉じないようにする。
    private var sessionOperation: Task<Void, Never>?
    private var webDelegate: VoiceWebDelegate?
    private var keepKernelWarm = false
    private var configuredMicSensitivity = NoteInputPreferences.micSensitivity
    private var expectedPitchClassMask = 0
    private var soundingNotes = Set<UInt8>()
    private var readyWaiters: [UUID: CheckedContinuation<Bool, Never>] = [:]
    private var readyTimeoutTasks: [UUID: Task<Void, Never>] = [:]
    private var memoryWarningObserver: NSObjectProtocol?

    private override init() {
        super.init()
        memoryWarningObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor [weak self] in
                guard let self else { return }
                guard !self.isActive, !self.isNativeCaptureReady, self.keepKernelWarm else { return }
                self.stop(immediateSessionRelease: false)
            }
        }
    }

    deinit {
        if let memoryWarningObserver {
            NotificationCenter.default.removeObserver(memoryWarningObserver)
        }
    }

    func setMicSensitivity(_ level: Int) {
        configuredMicSensitivity = max(1, min(PolyPitchPleaseSensitivity.maxLevel, level))
        VoiceSpeakerBleedCoordinator.shared.setMicSensitivity(configuredMicSensitivity)
        pushPitchThresholdsToWebView()
    }

    func setExpectedPitchClassMask(_ mask: Int) {
        expectedPitchClassMask = mask & 0xFFF
        pushExpectedPitchClassMaskToWebView()
    }

    func subscribe(_ handler: @escaping (UInt8, UInt8, UInt8) -> Void) -> MIDISubscription {
        let id = UUID()
        subscriberLock.lock()
        simpleHandlers[id] = handler
        subscriberLock.unlock()
        return PitchPleaseVoiceSubscription(engine: self, id: id, isHostTime: false)
    }

    func subscribeWithHostTime(_ handler: @escaping (UInt8, UInt8, UInt8, UInt64) -> Void) -> MIDISubscription {
        let id = UUID()
        subscriberLock.lock()
        hostTimeHandlers[id] = handler
        subscriberLock.unlock()
        return PitchPleaseVoiceSubscription(engine: self, id: id, isHostTime: true)
    }

    func start(inputChannel: Int) {
        let channel = max(1, min(32, inputChannel))
        configuredMicSensitivity = NoteInputPreferences.micSensitivity
        VoiceSpeakerBleedCoordinator.shared.setMicSensitivity(configuredMicSensitivity)
        if isVoicePipelineReady, configuredInputChannel == channel {
            pushPitchThresholdsToWebView()
            return
        }

        lastError = nil
        isActive = false

        if PitchInputEngine.microphonePermission == .denied {
            lastError = "マイクが許可されていません。設定アプリの Jazzify から許可してください。"
            resumeAllReadyWaiters(result: false)
            return
        }

        guard PitchPleaseAssetServer.bundlePitchPleaseDirectory() != nil else {
            lastError = "PitchPlease のページがアプリに含まれていません"
            resumeAllReadyWaiters(result: false)
            return
        }

        sessionOperation?.cancel()
        let previous = sessionOperation
        sessionOperation = Task { [weak self] in
            _ = await previous?.value
            guard let self, !Task.isCancelled else { return }
            await self.beginStartSession(channel: channel)
        }
    }

    /// マイク録音を開始せずにローカルサーバと PitchPlease WebView カーネルだけを事前起動する。
    func prewarmKernelIfNeeded(inputChannel: Int) {
        let channel = max(1, min(32, inputChannel))
        if isVoicePipelineReady || isActive {
            return
        }
        if Self.shouldReuseWarmKernel(
            keepKernelWarm: keepKernelWarm,
            hasWebView: webView != nil,
            isKernelReady: isKernelReady,
            hasAssetServerPort: assetServer.currentPort() != nil,
            isSampleSocketConnected: sampleSocket.isClientConnected,
            mountedSessionGeneration: mountedSessionGeneration,
            currentSessionGeneration: sessionGeneration
        ) {
            return
        }
        if webView != nil && keepKernelWarm && lastError == nil {
            return
        }
        guard PitchInputEngine.microphonePermission != .denied else { return }
        guard PitchPleaseAssetServer.bundlePitchPleaseDirectory() != nil else { return }

        let previous = sessionOperation
        sessionOperation = Task { [weak self] in
            _ = await previous?.value
            guard let self, !Task.isCancelled else { return }
            await self.beginPrewarmKernel(channel: channel)
        }
    }

    func stop(immediateSessionRelease: Bool = false) {
        sessionOperation?.cancel()
        let previous = sessionOperation
        sessionOperation = Task { [weak self] in
            _ = await previous?.value
            guard let self, !Task.isCancelled else { return }
            await self.beginStopSession(immediateSessionRelease: immediateSessionRelease)
        }
    }

    /// 停止と離音が終わるまで待つ。次の方式を起動する前に呼ぶ。
    func stopAndWait(immediateSessionRelease: Bool = false) async {
        stop(immediateSessionRelease: immediateSessionRelease)
        await sessionOperation?.value
    }

    /// マイクと録音セッションだけ解放し、PitchPlease カーネル（WebView）を温存する。
    func stopCaptureOnly() {
        sessionOperation?.cancel()
        let previous = sessionOperation
        sessionOperation = Task { [weak self] in
            _ = await previous?.value
            guard let self, !Task.isCancelled else { return }
            self.stopNativeCaptureOnly()
            self.keepKernelWarm = true
            self.isActive = false
            self.detectedNoteName = nil
            self.resumeAllReadyWaiters(result: false)
        }
    }

    func stopCaptureOnlyAndWait() async {
        stopCaptureOnly()
        await sessionOperation?.value
    }

    /// ネイティブ録音セッションとカーネルの準備完了を待つ。タイムアウト時は false。
    func waitUntilReady(timeout: TimeInterval = 8) async -> Bool {
        if isVoicePipelineReady { return true }
        if Task.isCancelled { return false }

        let waiterId = UUID()
        return await withTaskCancellationHandler {
            await withCheckedContinuation { (continuation: CheckedContinuation<Bool, Never>) in
                if isVoicePipelineReady {
                    continuation.resume(returning: true)
                    return
                }
                if Task.isCancelled {
                    continuation.resume(returning: false)
                    return
                }
                readyWaiters[waiterId] = continuation
                let timeoutNs = UInt64(max(0, timeout) * 1_000_000_000)
                readyTimeoutTasks[waiterId] = Task { @MainActor [weak self] in
                    try? await Task.sleep(nanoseconds: timeoutNs)
                    guard let self else { return }
                    self.resumeReadyWaiter(id: waiterId, result: self.isVoicePipelineReady)
                }
            }
        } onCancel: {
            Task { @MainActor [weak self] in
                self?.resumeReadyWaiter(id: waiterId, result: false)
            }
        }
    }

    private func resumeReadyWaiter(id: UUID, result: Bool) {
        readyTimeoutTasks.removeValue(forKey: id)?.cancel()
        guard let continuation = readyWaiters.removeValue(forKey: id) else { return }
        continuation.resume(returning: result)
    }

    private func resumeAllReadyWaiters(result: Bool) {
        let ids = Array(readyWaiters.keys)
        for id in ids {
            resumeReadyWaiter(id: id, result: result)
        }
    }

    private func notifyReadyWaitersIfPipelineReady() {
        guard isVoicePipelineReady else { return }
        resumeAllReadyWaiters(result: true)
    }

    nonisolated static func shouldReuseWarmKernel(
        keepKernelWarm: Bool,
        hasWebView: Bool,
        isKernelReady: Bool,
        hasAssetServerPort: Bool,
        isSampleSocketConnected: Bool,
        mountedSessionGeneration: UInt64,
        currentSessionGeneration: UInt64
    ) -> Bool {
        keepKernelWarm
            && hasWebView
            && isKernelReady
            && hasAssetServerPort
            && isSampleSocketConnected
            && mountedSessionGeneration != 0
            && mountedSessionGeneration == currentSessionGeneration
    }

    nonisolated static func shouldAcceptScriptMessage(
        messageGeneration: UInt64,
        currentSessionGeneration: UInt64,
        mountedSessionGeneration: UInt64
    ) -> Bool {
        messageGeneration != 0
            && messageGeneration == currentSessionGeneration
            && messageGeneration == mountedSessionGeneration
    }

    private func beginPrewarmKernel(channel: Int) async {
        if isVoicePipelineReady || isActive {
            return
        }
        if Self.shouldReuseWarmKernel(
            keepKernelWarm: keepKernelWarm,
            hasWebView: webView != nil,
            isKernelReady: isKernelReady,
            hasAssetServerPort: assetServer.currentPort() != nil,
            isSampleSocketConnected: sampleSocket.isClientConnected,
            mountedSessionGeneration: mountedSessionGeneration,
            currentSessionGeneration: sessionGeneration
        ) {
            return
        }
        if webView != nil && keepKernelWarm && lastError == nil && mountedSessionGeneration == sessionGeneration && assetServer.currentPort() != nil {
            return
        }
        guard PitchInputEngine.microphonePermission != .denied else { return }
        guard let documentRoot = PitchPleaseAssetServer.bundlePitchPleaseDirectory() else { return }

        await tearDownWebSession(stopCapture: false)
        let stopGeneration = sessionGeneration &+ 1
        sessionGeneration = stopGeneration
        await stopServersIfGenerationStill(stopGeneration)

        guard !Task.isCancelled else { return }

        sessionGeneration &+= 1
        let generation = sessionGeneration
        configuredInputChannel = channel
        isKernelReady = false
        lastError = nil
        keepKernelWarm = true

        do {
            async let httpPortTask = assetServer.start(documentRoot: documentRoot)
            async let socketTask = sampleSocket.start()
            let httpPort = try await httpPortTask
            guard !Task.isCancelled, generation == sessionGeneration else {
                if generation == sessionGeneration {
                    keepKernelWarm = false
                    await stopServersIfGenerationStill(generation)
                } else {
                    await sampleSocket.stop()
                }
                return
            }
            let socketInfo = try await socketTask
            guard !Task.isCancelled, generation == sessionGeneration else {
                if generation == sessionGeneration {
                    keepKernelWarm = false
                    await stopServersIfGenerationStill(generation)
                }
                return
            }
            mountWebView(
                channel: channel,
                httpPort: httpPort,
                wsPort: socketInfo.port,
                token: socketInfo.token,
                generation: generation
            )
        } catch {
            guard generation == sessionGeneration else { return }
            keepKernelWarm = false
            await tearDownWebSession(stopCapture: false)
            await stopServersIfGenerationStill(generation)
        }
    }

    private func beginStartSession(channel: Int) async {
        let canReuseKernel = Self.shouldReuseWarmKernel(
            keepKernelWarm: keepKernelWarm,
            hasWebView: webView != nil,
            isKernelReady: isKernelReady,
            hasAssetServerPort: assetServer.currentPort() != nil,
            isSampleSocketConnected: sampleSocket.isClientConnected,
            mountedSessionGeneration: mountedSessionGeneration,
            currentSessionGeneration: sessionGeneration
        )
        let canAttachToLoadingWarmKernel = keepKernelWarm
            && webView != nil
            && lastError == nil
            && assetServer.currentPort() != nil
            && mountedSessionGeneration != 0
            && mountedSessionGeneration == sessionGeneration

        if canReuseKernel || canAttachToLoadingWarmKernel {
            let channelChanged = configuredInputChannel != channel
            configuredInputChannel = channel
            captureGeneration &+= 1
            let sessionGen = sessionGeneration
            let captureGen = captureGeneration
            if channelChanged {
                stopNativeCaptureOnly()
            }
            isNativeCaptureReady = false
            lastError = nil
            do {
                try await startNativeCapture(
                    channel: channel,
                    sessionGeneration: sessionGen,
                    captureGeneration: captureGen
                )
                if isKernelReady, isNativeCaptureReady {
                    pushPitchThresholdsToWebView()
                    isActive = true
                    notifyReadyWaitersIfPipelineReady()
                    return
                }
                if isNativeCaptureReady,
                   keepKernelWarm,
                   lastError == nil,
                   webView != nil,
                   mountedSessionGeneration == sessionGen {
                    return
                }
            } catch {
                lastError = error.localizedDescription
                if error is PitchCaptureExternalChannelError {
                    resumeAllReadyWaiters(result: false)
                    return
                }
            }
        }

        await tearDownWebSession(stopCapture: true)
        keepKernelWarm = false
        let stopGeneration = sessionGeneration &+ 1
        sessionGeneration = stopGeneration
        await stopServersIfGenerationStill(stopGeneration)

        sessionGeneration &+= 1
        let generation = sessionGeneration
        configuredInputChannel = channel
        captureGeneration &+= 1
        let captureGen = captureGeneration
        isKernelReady = false
        isNativeCaptureReady = false

        await launchSession(channel: channel, generation: generation, captureGeneration: captureGen)
    }

    private func beginStopSession(immediateSessionRelease: Bool = false) async {
        keepKernelWarm = false
        let stopGeneration = sessionGeneration &+ 1
        sessionGeneration = stopGeneration
        configuredInputChannel = nil
        await tearDownWebSession(stopCapture: true, immediateSessionRelease: immediateSessionRelease)
        await stopServersIfGenerationStill(stopGeneration)
        resumeAllReadyWaiters(result: false)
    }

    private func stopNativeCaptureOnly(immediateSessionRelease: Bool = false) {
        PitchInputEngine.shared.stopCapture(
            ownedBy: .pitchPlease,
            immediateSessionRelease: immediateSessionRelease
        )
        isNativeCaptureReady = false
    }

    private func tearDownWebSession(stopCapture: Bool, immediateSessionRelease: Bool = false) async {
        mountedSessionGeneration = 0
        isKernelReady = false

        if stopCapture {
            stopNativeCaptureOnly(immediateSessionRelease: immediateSessionRelease)
        }

        if let webView {
            webView.configuration.userContentController.removeScriptMessageHandler(forName: "pitch")
            webView.navigationDelegate = nil
            webView.uiDelegate = nil
            webView.stopLoading()
        }
        webView?.removeFromSuperview()
        hostView?.removeFromSuperview()
        webView = nil
        hostView = nil
        webDelegate = nil
        isActive = false
        detectedNoteName = nil
        releaseSoundingNotes()
    }

    private func stopServersIfGenerationStill(_ generation: UInt64) async {
        guard sessionGeneration == generation else { return }
        await assetServer.stop()
        await sampleSocket.stop()
    }

    private func launchSession(channel: Int, generation: UInt64, captureGeneration captureGen: UInt64) async {
        guard generation == sessionGeneration else { return }
        guard let documentRoot = PitchPleaseAssetServer.bundlePitchPleaseDirectory() else {
            lastError = "PitchPlease のページがアプリに含まれていません"
            return
        }

        do {
            async let httpPortTask = assetServer.start(documentRoot: documentRoot)
            async let socketTask = sampleSocket.start()
            let httpPort = try await httpPortTask
            guard generation == sessionGeneration else { return }
            let socketInfo = try await socketTask
            guard generation == sessionGeneration else {
                await sampleSocket.stop()
                return
            }

            mountWebView(
                channel: channel,
                httpPort: httpPort,
                wsPort: socketInfo.port,
                token: socketInfo.token,
                generation: generation
            )

            try await startNativeCapture(
                channel: channel,
                sessionGeneration: generation,
                captureGeneration: captureGen
            )
        } catch {
            guard generation == sessionGeneration else { return }
            if let channelError = error as? PitchCaptureExternalChannelError {
                lastError = channelError.localizedDescription
            } else {
                lastError = "PitchPlease の配信を開始できません"
            }
            await tearDownWebSession(stopCapture: true)
            await stopServersIfGenerationStill(generation)
            resumeAllReadyWaiters(result: false)
        }
    }

    private func startNativeCapture(
        channel: Int,
        sessionGeneration sessionGen: UInt64,
        captureGeneration captureGen: UInt64
    ) async throws {
        guard sessionGen == sessionGeneration, captureGen == captureGeneration else { return }
        let socket = sampleSocket

        do {
            try await PitchInputEngine.shared.startForwardingCapturedChunks(inputChannel: channel) { samples, count in
                socket.send(samples: samples, count: count)
            }
            guard captureGen == captureGeneration, sessionGen == sessionGeneration else {
                PitchInputEngine.shared.stopCapture(ownedBy: .pitchPlease)
                return
            }
            guard PitchInputEngine.shared.isActive else {
                isNativeCaptureReady = false
                throw PitchInputEngineError.inputUnavailable
            }
            isNativeCaptureReady = true
            if isKernelReady {
                isActive = true
                lastError = nil
            }
            notifyReadyWaitersIfPipelineReady()
        } catch {
            isNativeCaptureReady = false
            if let channelError = error as? PitchCaptureExternalChannelError {
                throw channelError
            }
            throw error
        }
    }

    private func mountWebView(
        channel: Int,
        httpPort: UInt16,
        wsPort: UInt16,
        token: String,
        generation: UInt64
    ) {
        guard generation == sessionGeneration else { return }

        mountedSessionGeneration = generation
        let delegate = VoiceWebDelegate(engine: self, sessionGeneration: generation)
        webDelegate = delegate

        let configuration = WKWebViewConfiguration()
        configuration.userContentController.add(delegate, name: "pitch")

        let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 1, height: 1), configuration: configuration)
        webView.isUserInteractionEnabled = false
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        webView.navigationDelegate = delegate
        webView.uiDelegate = delegate

        let host = UIView(frame: CGRect(x: 0, y: 0, width: 1, height: 1))
        host.isUserInteractionEnabled = false
        host.backgroundColor = .clear
        host.alpha = 0.01
        host.isHidden = false
        host.addSubview(webView)

        let windows = UIApplication.shared.connectedScenes
            .compactMap { $0 as? UIWindowScene }
            .flatMap(\.windows)
        let window = windows.first(where: \.isKeyWindow)
            ?? windows.first(where: { $0.windowLevel == .normal && !$0.isHidden })
            ?? windows.first
        window?.addSubview(host)

        self.webView = webView
        self.hostView = host

        let encodedToken = token.addingPercentEncoding(withAllowedCharacters: .urlQueryAllowed) ?? token
        guard let url = URL(
            string: "http://127.0.0.1:\(httpPort)/pitchplease-voice.html"
                + "?channel=\(channel)&wsPort=\(wsPort)&token=\(encodedToken)"
        ) else {
            lastError = "PitchPlease のページを開けません"
            return
        }
        webView.load(URLRequest(url: url))
    }

    fileprivate func handleScriptMessage(_ body: [String: Any], sessionGeneration generation: UInt64) {
        guard Self.shouldAcceptScriptMessage(
            messageGeneration: generation,
            currentSessionGeneration: sessionGeneration,
            mountedSessionGeneration: mountedSessionGeneration
        ) else { return }
        guard let kind = body["kind"] as? String else { return }
        switch kind {
        case "ready":
            onKernelReady(generation: generation)
        case "error":
            isActive = false
            lastError = body["message"] as? String
            resumeAllReadyWaiters(result: false)
        case "on":
            guard let midi = (body["midi"] as? NSNumber)?.intValue, midi >= 0, midi <= 127 else { return }
            let attackDb = (body["verifiedAttackDb"] as? NSNumber)?.doubleValue
            guard VoiceSpeakerBleedCoordinator.shared.shouldAllowNoteOn(
                verifiedAttackDb: attackDb,
                clearAttack: body["clearAttack"] as? Bool ?? false
            ) else { return }
            detectedNoteName = body["name"] as? String
            soundingNotes.insert(UInt8(midi))
            notify(status: 0x90, note: UInt8(midi), velocity: 64)
        case "off":
            guard let midi = (body["midi"] as? NSNumber)?.intValue, midi >= 0, midi <= 127 else { return }
            let note = UInt8(midi)
            guard soundingNotes.remove(note) != nil else { return }
            if soundingNotes.isEmpty {
                detectedNoteName = nil
            }
            notify(status: 0x80, note: note, velocity: 0)
        default:
            break
        }
    }

    private func onKernelReady(generation: UInt64) {
        guard generation == sessionGeneration, generation == mountedSessionGeneration else { return }
        isKernelReady = true
        pushPitchThresholdsToWebView()
        pushExpectedPitchClassMaskToWebView()
        if isNativeCaptureReady {
            isActive = true
            lastError = nil
        }
        notifyReadyWaitersIfPipelineReady()
    }

    private func pushPitchThresholdsToWebView() {
        guard let webView else { return }
        let script = """
        window.__jazzifySetPitchSensitivity?.(\(configuredMicSensitivity));
        """
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    private func pushExpectedPitchClassMaskToWebView() {
        guard let webView, isKernelReady else { return }
        let script = """
        window.__jazzifySetExpectedPitchClassMask?.(\(expectedPitchClassMask));
        """
        webView.evaluateJavaScript(script, completionHandler: nil)
    }

    fileprivate func handleNavigationFailure(_ message: String, sessionGeneration generation: UInt64) {
        guard generation == sessionGeneration, generation == mountedSessionGeneration else { return }
        isActive = false
        isKernelReady = false
        lastError = message
        stopNativeCaptureOnly()
        resumeAllReadyWaiters(result: false)
    }

    fileprivate func handleWebContentProcessTerminated(sessionGeneration generation: UInt64) {
        guard generation == sessionGeneration, generation == mountedSessionGeneration else { return }
        let channel = configuredInputChannel ?? NoteInputPreferences.voiceInputChannel
        let shouldAutoRestart = isActive || isNativeCaptureReady
        isActive = false
        isKernelReady = false
        keepKernelWarm = false
        guard shouldAutoRestart else {
            resumeAllReadyWaiters(result: false)
            return
        }
        start(inputChannel: channel)
    }

    private func notify(status: UInt8, note: UInt8, velocity: UInt8) {
        let hostTime = mach_absolute_time()
        subscriberLock.lock()
        let simple = Array(simpleHandlers.values)
        let timed = Array(hostTimeHandlers.values)
        subscriberLock.unlock()
        for handler in simple {
            handler(status, note, velocity)
        }
        for handler in timed {
            handler(status, note, velocity, hostTime)
        }
    }

    private func releaseSoundingNotes() {
        let notes = soundingNotes
        soundingNotes.removeAll()
        for note in notes {
            notify(status: 0x80, note: note, velocity: 0)
        }
    }

    nonisolated fileprivate func removeSubscriber(id: UUID, isHostTime: Bool) {
        subscriberLock.lock()
        if isHostTime {
            hostTimeHandlers.removeValue(forKey: id)
        } else {
            simpleHandlers.removeValue(forKey: id)
        }
        subscriberLock.unlock()
    }
}

@MainActor
private final class VoiceWebDelegate: NSObject, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate {
    private weak var engine: PitchPleaseVoiceEngine?
    private let sessionGeneration: UInt64

    init(engine: PitchPleaseVoiceEngine, sessionGeneration: UInt64) {
        self.engine = engine
        self.sessionGeneration = sessionGeneration
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.name == "pitch",
              let body = message.body as? [String: Any] else { return }
        engine?.handleScriptMessage(body, sessionGeneration: sessionGeneration)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        engine?.handleNavigationFailure(error.localizedDescription, sessionGeneration: sessionGeneration)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        engine?.handleNavigationFailure(error.localizedDescription, sessionGeneration: sessionGeneration)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        engine?.handleWebContentProcessTerminated(sessionGeneration: sessionGeneration)
    }

    @available(iOS 15.0, *)
    func webView(
        _ webView: WKWebView,
        requestMediaCapturePermissionFor origin: WKSecurityOrigin,
        initiatedByFrame frame: WKFrameInfo,
        type: WKMediaCaptureType,
        decisionHandler: @escaping (WKPermissionDecision) -> Void
    ) {
        decisionHandler(.deny)
    }
}

private final class PitchPleaseVoiceSubscription: MIDISubscription {
    private let id: UUID
    private let isHostTime: Bool
    private weak var engine: PitchPleaseVoiceEngine?

    init(engine: PitchPleaseVoiceEngine, id: UUID, isHostTime: Bool) {
        self.engine = engine
        self.id = id
        self.isHostTime = isHostTime
    }

    func cancel() {
        engine?.removeSubscriber(id: id, isHostTime: isHostTime)
        engine = nil
    }
}