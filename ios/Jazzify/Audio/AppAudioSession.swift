import AVFoundation
import QuartzCore
import UIKit

/// アプリ全体の AVAudioSession 設定を単一箇所で管理する。
/// 画面ごとの `.playback` / `.ambient` 切替えによる I/O 再起動と、
/// 録画向け IO バッファ設定の破棄を防ぐ。
final class AppAudioSession {
    static let shared = AppAudioSession()

    /// セッション設定が実際に変わったときに post する（オーディオグラフ再構成用）。
    static let didReconfigureNotification = Notification.Name("AppAudioSession.didReconfigure")

    /// 通常プレイ時の IO バッファ（20ms）。鍵盤 / 正解ルート / デモプレイの低レイテンシを維持する。
    private static let normalIOBufferDuration: TimeInterval = 0.02
    /// マイク入力有効時の IO バッファ（10ms）。PitchPlease の 11.6ms ホップに整合し、他 AVAudioEngine の RT 負荷も半減する。
    private static let recordingIOBufferDuration: TimeInterval = 0.01
    /// 画面録画・ミラーリング中のみ要求する IO バッファ（40ms）。録画 CPU 負荷下のアンダーラン耐性向上。
    private static let capturedIOBufferDuration: TimeInterval = 0.04
    /// 画面キャプチャ / ルート変更後、オーディオ経路が落ち着くまで待つ秒数。
    private static let reconfigureDelay: TimeInterval = 0.15
    /// マイク停止後、`.playback` へ戻すまでの猶予。画面遷移の一瞬の購読 0 でカテゴリ往復しない。
    private static let recordingDisableDebounce: TimeInterval = 2.0
    /// PESTO 推論と一致させる録音時の優先サンプルレート。
    private static let recordingPreferredSampleRate: Double = 48_000
    /// configure() / VPIO 切替直後に自己誘発 routeChange を無視する秒数。
    private static let automaticReconfigureSuppression: TimeInterval = 1.0

    private var lastAppliedIOBufferDuration: TimeInterval?
    private var lastAppliedSampleRate: Double?
    private var reconfigureWorkItem: DispatchWorkItem?
    private var recordingDisableWorkItem: DispatchWorkItem?
    private var captureObserver: NSObjectProtocol?
    private var routeChangeObserver: NSObjectProtocol?
    private var mediaServicesResetObserver: NSObjectProtocol?
    private var interruptionObserver: NSObjectProtocol?
    private var didEnterBackgroundObserver: NSObjectProtocol?
    private var didBecomeActiveObserver: NSObjectProtocol?
    private var hasStarted = false
    private var recordingEnabled = false
    private var isBackgrounded = false
    private var pendingReconfigureOnActive = false
    /// この時刻まで routeChange 由来の自動再構成を抑制する（非同期配信の自己発火対策）。
    private var suppressAutomaticReconfigureUntil: CFTimeInterval = 0

    #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
    private let debugEchoAB = DebugEchoABExperiment(arguments: ProcessInfo.processInfo.arguments)
    private var debugEchoSession: DebugEchoABSystemSession { DebugEchoABSystemSession(AVAudioSession.sharedInstance()) }
    #endif

    private init() {}

    /// アプリがバックグラウンドにあるときは `AVAudioSession.setActive(true)` / `AVAudioEngine.start()` が
    /// iOS により `561015905` (`AVAudioSessionErrorCodeCannotStartPlaying`) で拒否されるため抑制する。
    static func canActivateAudio(applicationState: UIApplication.State, isBackgrounded: Bool) -> Bool {
        !isBackgrounded && applicationState != .background
    }

    /// `AVAudioSessionErrorCodeCannotStartPlaying` (`561015905` / `'!pla'`) かどうか。
    /// バックグラウンド等で OS が再生開始を拒否したエラーであり、即座のリトライは同じエラーを繰り返すだけになる。
    static func isCannotStartPlayingError(_ error: Error) -> Bool {
        (error as NSError).code == AVAudioSession.ErrorCode.cannotStartPlaying.rawValue
    }

    /// 現在オーディオセッションの有効化および `AVAudioEngine.start()` を実行してよいか。
    var canStartAudioEngine: Bool {
        guard Thread.isMainThread else {
            return DispatchQueue.main.sync { self.canStartAudioEngine }
        }
        return Self.canActivateAudio(
            applicationState: UIApplication.shared.applicationState,
            isBackgrounded: isBackgrounded
        )
    }

    /// VPIO 有効化や setCategory 直前に呼び、自己誘発 routeChange による BGM 再構築連鎖を防ぐ。
    func suppressAutomaticReconfigure(for duration: TimeInterval = automaticReconfigureSuppression) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { self.suppressAutomaticReconfigure(for: duration) }
            return
        }
        suppressAutomaticReconfigureUntil = max(
            suppressAutomaticReconfigureUntil,
            CACurrentMediaTime() + duration
        )
    }

    private var isWithinAutomaticReconfigureSuppression: Bool {
        CACurrentMediaTime() < suppressAutomaticReconfigureUntil
    }

    private func postReconfigureIfNeeded(_ didChange: Bool) {
        guard didChange else { return }
        NotificationCenter.default.post(name: Self.didReconfigureNotification, object: self)
    }

    /// マイク入力（PESTO）使用中は `.playAndRecord`、それ以外は `.playback`。
    /// - Parameter immediate: true のとき録音オフをデバウンスせず即 `.playback` へ切替（入力方式の明示的変更用）。
    func setRecordingEnabled(_ enabled: Bool, immediate: Bool = false) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { self.setRecordingEnabled(enabled, immediate: immediate) }
            return
        }

        if enabled {
            recordingDisableWorkItem?.cancel()
            recordingDisableWorkItem = nil
            guard !recordingEnabled else { return }
            recordingEnabled = true
            let didChange = configure(force: true)
            postReconfigureIfNeeded(didChange)
            return
        }

        guard recordingEnabled else { return }
        recordingDisableWorkItem?.cancel()
        recordingDisableWorkItem = nil

        if immediate {
            #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
            debugEchoAB.end(debugEchoSession)
            #endif
            recordingEnabled = false
            let didChange = configure(force: true)
            postReconfigureIfNeeded(didChange)
            return
        }

        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
            self.debugEchoAB.end(self.debugEchoSession)
            #endif
            self.recordingEnabled = false
            let didChange = self.configure(force: true)
            self.postReconfigureIfNeeded(didChange)
        }
        recordingDisableWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.recordingDisableDebounce, execute: work)
    }

    var isRecordingEnabled: Bool { recordingEnabled }

    /// 現在接続されている入力ルートが提供するチャンネル数（最低 1）。
    var availableInputChannelCount: Int {
        let session = AVAudioSession.sharedInstance()
        return max(1, max(session.maximumInputNumberOfChannels, session.inputNumberOfChannels))
    }

    /// AppDelegate から 1 回だけ呼ぶ。初期構成 + ライフサイクル監視を開始する。
    func start() {
        guard Thread.isMainThread else {
            DispatchQueue.main.async { self.start() }
            return
        }
        guard !hasStarted else { return }
        hasStarted = true
        _ = configure(force: true)
        VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()
        registerObservers()
    }

    /// AVAudioSession を構成する。同一設定が既に適用済みならスキップ（I/O 再起動グリッチ防止）。
    /// - Parameter force: true のときキャプチャ遷移などで必ず再適用する。
    /// - Returns: 設定が実際に変わった場合 true（通知 post の判定用）。
    @discardableResult
    func configure(force: Bool = false) -> Bool {
        guard Thread.isMainThread else {
            return DispatchQueue.main.sync { configure(force: force) }
        }

        guard Self.canActivateAudio(
            applicationState: UIApplication.shared.applicationState,
            isBackgrounded: isBackgrounded
        ) else {
            pendingReconfigureOnActive = true
            return false
        }

        let session = AVAudioSession.sharedInstance()
        let targetBuffer = preferredIOBufferDuration
        let currentSampleRate = session.sampleRate

        let targetCategory: AVAudioSession.Category = recordingEnabled ? .playAndRecord : .playback
        var targetOptions: AVAudioSession.CategoryOptions = [.mixWithOthers]
        if recordingEnabled {
            targetOptions.insert(.defaultToSpeaker)
            // .allowBluetooth は HFP を有効にして出力まで 16kHz モノラルに落ちるため使わない。
            // A2DP のみ許可して再生音質を維持する。
            targetOptions.insert(.allowBluetoothA2DP)
        }

        let categoryMatches = session.category == targetCategory
        let optionsMatch = session.categoryOptions == targetOptions
        let modeMatches = session.mode == .default
        let bufferMatches = lastAppliedIOBufferDuration == targetBuffer
        let sampleRateMatches: Bool = {
            guard let lastApplied = lastAppliedSampleRate, currentSampleRate > 0 else { return false }
            return AudioOutputFormatResolver.sampleRatesMatch(currentSampleRate, lastApplied)
        }()

        if !force, categoryMatches, optionsMatch, modeMatches, bufferMatches, sampleRateMatches {
            return false
        }

        let previousBuffer = lastAppliedIOBufferDuration
        let previousSampleRate = lastAppliedSampleRate

        suppressAutomaticReconfigure(for: Self.automaticReconfigureSuppression)

        #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
        let debugCategoryOK = (try? session.setCategory(targetCategory, mode: .default, options: targetOptions)) != nil
        if recordingEnabled { debugEchoAB.begin(debugEchoSession, categoryOK: debugCategoryOK) }
        #else
        try? session.setCategory(targetCategory, mode: .default, options: targetOptions)
        #endif
        if recordingEnabled {
            // PESTO の 48 kHz と揃え、カテゴリ切替後のレート変動による BGM 再構築を抑える。
            try? session.setPreferredSampleRate(Self.recordingPreferredSampleRate)
        } else {
            try? session.setPreferredSampleRate(0)
        }
        // 44.1 kHz 固定は画面録画 (48 kHz) 時のリサンプル負荷でアンダーランを起こしやすい。
        // ハードウェア優先レート (多くの端末は 48 kHz) に追従させる。
        // 非録画時は 20ms で鍵盤 / 正解ルート / デモプレイの低レイテンシを維持する。
        // 録画中のみ 40ms へ緩め、CPU 負荷下のアンダーラン（「ガガガ」）を抑える。
        try? session.setPreferredIOBufferDuration(targetBuffer)
        lastAppliedIOBufferDuration = targetBuffer
        #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
        let debugActivationOK = (try? session.setActive(true, options: [])) != nil
        #else
        try? session.setActive(true, options: [])
        #endif

        if recordingEnabled {
            let maxChannels = session.maximumInputNumberOfChannels
            if maxChannels > 1 {
                try? session.setPreferredInputNumberOfChannels(min(maxChannels, 32))
            }
        }

        #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
        if recordingEnabled { debugEchoAB.activated(debugEchoSession, activationOK: debugActivationOK) }
        #endif

        let updatedSampleRate = session.sampleRate
        if updatedSampleRate > 0 {
            lastAppliedSampleRate = updatedSampleRate
        }

        let sampleRateChanged: Bool = {
            guard updatedSampleRate > 0 else { return false }
            guard let previous = previousSampleRate else { return true }
            return !AudioOutputFormatResolver.sampleRatesMatch(previous, updatedSampleRate)
        }()

        return !categoryMatches
            || !optionsMatch
            || !modeMatches
            || previousBuffer != targetBuffer
            || sampleRateChanged
    }

    // MARK: - Private

    private var preferredIOBufferDuration: TimeInterval {
        if UIScreen.main.isCaptured { return Self.capturedIOBufferDuration }
        if recordingEnabled { return Self.recordingIOBufferDuration }
        return Self.normalIOBufferDuration
    }

    private func registerObservers() {
        let center = NotificationCenter.default
        let session = AVAudioSession.sharedInstance()

        captureObserver = center.addObserver(
            forName: UIScreen.capturedDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.scheduleReconfigure()
        }

        routeChangeObserver = center.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: session,
            queue: .main
        ) { [weak self] notification in
            self?.handleRouteChange(notification)
        }

        mediaServicesResetObserver = center.addObserver(
            forName: AVAudioSession.mediaServicesWereResetNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
            self?.debugEchoAB.mediaReset()
            #endif
            self?.scheduleReconfigure()
        }

        interruptionObserver = center.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: session,
            queue: .main
        ) { [weak self] notification in
            self?.handleInterruption(notification)
        }

        didEnterBackgroundObserver = center.addObserver(
            forName: UIApplication.didEnterBackgroundNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
            self.debugEchoAB.invalidate(self.debugEchoSession, reason: "background")
            #endif
            self.isBackgrounded = true
            self.reconfigureWorkItem?.cancel()
            self.reconfigureWorkItem = nil
        }

        didBecomeActiveObserver = center.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            self.isBackgrounded = false
            guard self.pendingReconfigureOnActive else { return }
            self.pendingReconfigureOnActive = false
            let didChange = self.configure(force: true)
            self.postReconfigureIfNeeded(didChange)
        }
    }

    private func handleInterruption(_ notification: Notification) {
        #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
        debugEchoAB.invalidate(debugEchoSession, reason: "interruption")
        #endif
        guard let typeValue = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeValue) else {
            return
        }
        guard type == .ended else { return }
        guard let optionsValue = notification.userInfo?[AVAudioSessionInterruptionOptionKey] as? UInt else {
            scheduleReconfigure()
            return
        }
        let options = AVAudioSession.InterruptionOptions(rawValue: optionsValue)
        guard options.contains(.shouldResume) else { return }
        scheduleReconfigure()
    }

    private func handleRouteChange(_ notification: Notification) {
        #if DEBUG && os(iOS) && !targetEnvironment(simulator) && !targetEnvironment(macCatalyst)
        debugEchoAB.revalidate(debugEchoSession)
        #endif
        guard let reasonValue = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: reasonValue) else {
            scheduleReconfigure()
            return
        }

        switch reason {
        case .oldDeviceUnavailable, .newDeviceAvailable:
            VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()
            scheduleReconfigure()
        case .categoryChange, .routeConfigurationChange, .override:
            if AudioOutputFormatResolver.shouldSuppressRouteChange(
                reason: reason,
                withinSuppressionWindow: isWithinAutomaticReconfigureSuppression,
                currentSampleRate: AVAudioSession.sharedInstance().sampleRate,
                lastAppliedSampleRate: lastAppliedSampleRate
            ) {
                return
            }
            scheduleReconfigure()
        default:
            break
        }
    }

    private func scheduleReconfigure() {
        reconfigureWorkItem?.cancel()
        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            let didChange = self.configure(force: true)
            if didChange {
                NotificationCenter.default.post(name: Self.didReconfigureNotification, object: self)
            }
        }
        reconfigureWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.reconfigureDelay, execute: work)
    }
}


#if DEBUG && os(iOS)
/// Debug-only, one-recording-epoch probe. No microphone data is saved.
protocol DebugEchoABSession {
    var available: Bool { get }
    var preference: Bool { get }
    var enabled: Bool { get }
    var builtInRoute: Bool { get }
    var recordingDefault: Bool { get }
    func setPreference(_ value: Bool) throws
}
final class DebugEchoABExperiment {
    private let requested: Bool?
    private(set) var attempted = false
    private(set) var valid = false
    private(set) var invalid = false
    private(set) var ended = false
    private(set) var priorChangedPreference: Bool?
    init(arguments: [String]) {
        let flags = arguments.filter { $0.hasPrefix("--jazzify-echo-ab=") }
        if flags == ["--jazzify-echo-ab=on"] { requested = true }
        else if flags == ["--jazzify-echo-ab=off"] { requested = false }
        else { requested = nil }
    }
    func begin(_ session: DebugEchoABSession, categoryOK: Bool) {
        guard let requested else { return }
        if attempted {
            if !categoryOK && !ended { invalidate(session, reason: "reconfigure-category-failed") }
            else if invalid { restore(session) }
            return
        }
        attempted = true
        guard categoryOK, session.recordingDefault, session.available, session.builtInRoute else {
            invalid = true; print("JAZZIFY_ECHO_AB invalid unavailable/category/route"); return
        }
        let previous = session.preference
        guard previous != requested else { return }
        // Own only this change and retain the original value for cleanup.
        priorChangedPreference = previous
        do { try session.setPreference(requested) }
        catch {
            invalid = true
            print("JAZZIFY_ECHO_AB invalid set-preference")
            restore(session)
        }
    }
    func activated(_ session: DebugEchoABSession, activationOK: Bool) {
        guard let requested, attempted, !invalid, !ended else { return }
        let enabled = session.enabled
        guard activationOK, session.recordingDefault, session.available,
              session.builtInRoute, session.preference == requested, enabled == requested else {
            invalid = true; valid = false
            print("JAZZIFY_ECHO_AB invalid activation/route/enabled")
            restore(session)
            return
        }
        valid = true
        print("JAZZIFY_ECHO_AB valid requested=\(requested) enabled=\(enabled)")
    }
    func revalidate(_ session: DebugEchoABSession) {
        if invalid || ended { restore(session) }
        guard let requested, valid, !invalid, !ended else { return }
        let enabled = session.enabled
        guard session.recordingDefault, session.available, session.builtInRoute,
              session.preference == requested, enabled == requested else {
            invalidate(session, reason: "route-or-enabled-changed"); return
        }
    }
    func invalidate(_ session: DebugEchoABSession, reason: String) {
        guard requested != nil, attempted, !ended else { return }
        invalid = true; valid = false
        print("JAZZIFY_ECHO_AB invalid \(reason)")
        restore(session)
    }
    func end(_ session: DebugEchoABSession) {
        guard requested != nil, attempted else { return }
        valid = false; invalid = true; ended = true
        if priorChangedPreference == nil { print("JAZZIFY_ECHO_AB cleanup no-owned-change") }
        print("JAZZIFY_ECHO_AB trial ended")
        restore(session)
    }
    func restore(_ session: DebugEchoABSession) {
        guard let requested, let previous = priorChangedPreference else { return }
        // Do not trust preference readback or set on an unavailable/other route.
        guard session.recordingDefault, session.available, session.builtInRoute else {
            print("JAZZIFY_ECHO_AB cleanup pending unavailable-or-route"); return
        }
        // Do not overwrite another owner's later change.
        guard session.preference == requested else {
            priorChangedPreference = nil
            print("JAZZIFY_ECHO_AB cleanup skipped preference-changed")
            return
        }
        do {
            try session.setPreference(previous)
            if session.preference == previous {
                priorChangedPreference = nil
                print("JAZZIFY_ECHO_AB cleanup restored")
            } else { print("JAZZIFY_ECHO_AB cleanup pending readback") }
        } catch { print("JAZZIFY_ECHO_AB cleanup pending error") }
    }
    func mediaReset() {
        guard attempted else { return }
        // The OS replaced the underlying session; never write the stale value.
        invalid = true; valid = false; priorChangedPreference = nil
        print("JAZZIFY_ECHO_AB invalid media-reset")
    }
}

final class DebugEchoABSystemSession: DebugEchoABSession {
    private let session: AVAudioSession
    init(_ session: AVAudioSession) { self.session = session }
    var available: Bool {
        if #available(iOS 18.2, *) { return session.isEchoCancelledInputAvailable }
        return false
    }
    var preference: Bool {
        if #available(iOS 18.2, *) { return session.prefersEchoCancelledInput }
        return false
    }
    var enabled: Bool {
        if #available(iOS 18.2, *) { return session.isEchoCancelledInputEnabled }
        return false
    }
    var builtInRoute: Bool {
        let route = session.currentRoute
        return route.inputs.count == 1 && route.outputs.count == 1
            && route.inputs[0].portType == .builtInMic && route.outputs[0].portType == .builtInSpeaker
    }
    var recordingDefault: Bool { session.category == .playAndRecord && session.mode == .default }
    func setPreference(_ value: Bool) throws {
        if #available(iOS 18.2, *) { try session.setPrefersEchoCancelledInput(value) }
    }
}
#endif
