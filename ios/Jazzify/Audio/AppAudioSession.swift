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
            recordingEnabled = false
            let didChange = configure(force: true)
            postReconfigureIfNeeded(didChange)
            return
        }

        let work = DispatchWorkItem { [weak self] in
            guard let self else { return }
            self.recordingEnabled = false
            let didChange = self.configure(force: true)
            self.postReconfigureIfNeeded(didChange)
        }
        recordingDisableWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.recordingDisableDebounce, execute: work)
    }

    var isRecordingEnabled: Bool { recordingEnabled }

    // defaultToSpeaker はヘッドセット接続時も内蔵マイクとスピーカーを維持し得る。
    // 外部機器が選択可能なら、内蔵マイクを選んでいる間も経路は iOS に任せる。
    static func shouldDefaultToSpeaker(
        inputs: [AVAudioSession.Port],
        outputs: [AVAudioSession.Port]
    ) -> Bool {
        inputs.allSatisfy { $0 == .builtInMic }
            && outputs.allSatisfy { $0 == .builtInSpeaker || $0 == .builtInReceiver }
    }

    private func shouldDefaultToSpeaker(_ session: AVAudioSession) -> Bool {
        let route = session.currentRoute
        return Self.shouldDefaultToSpeaker(
            inputs: (session.availableInputs ?? []).map(\.portType) + route.inputs.map(\.portType),
            outputs: route.outputs.map(\.portType)
        )
    }

    /// 音楽向けエコーキャンセルは、確定した内蔵マイク + 内蔵スピーカーだけを対象にする。
    /// 空経路・受話口・外部機器は対象外。`shouldDefaultToSpeaker` とは判定を分ける。
    static func shouldPreferEchoCancelledInput(
        recordingEnabled: Bool,
        category: AVAudioSession.Category,
        mode: AVAudioSession.Mode,
        isAvailable: Bool,
        currentInputs: [AVAudioSession.Port],
        currentOutputs: [AVAudioSession.Port],
        availableInputs: [AVAudioSession.Port]
    ) -> Bool {
        guard recordingEnabled, isAvailable else { return false }
        guard category == .playAndRecord, mode == .default else { return false }
        guard !currentInputs.isEmpty, !currentOutputs.isEmpty else { return false }
        guard currentInputs.allSatisfy({ $0 == .builtInMic }) else { return false }
        guard currentOutputs.allSatisfy({ $0 == .builtInSpeaker }) else { return false }
        // 接続直後、実際の経路がまだ本体でも外部入力が見えていれば有効化しない。
        if availableInputs.contains(where: { $0 != .builtInMic }) {
            return false
        }
        return true
    }

    /// 希望値が変わるときだけ適用する。解除は対応可否を見ない。
    static func echoCancelledInputPreferenceToApply(
        currentlyPreferred: Bool,
        desired: Bool
    ) -> Bool? {
        currentlyPreferred == desired ? nil : desired
    }

    /// USB など対象外経路が確定したときだけ、希望値の残留をその場で落とす。
    /// 空経路は遷移中の可能性があるため、ここでは解除しない。
    static func shouldClearEchoCancelledInputPreference(
        currentlyPreferred: Bool,
        currentInputs: [AVAudioSession.Port],
        currentOutputs: [AVAudioSession.Port],
        availableInputs: [AVAudioSession.Port]
    ) -> Bool {
        guard currentlyPreferred else { return false }
        if availableInputs.contains(where: { $0 != .builtInMic }) {
            return true
        }
        if currentInputs.contains(where: { $0 != .builtInMic }) {
            return true
        }
        if currentOutputs.contains(where: { $0 != .builtInSpeaker }) {
            return true
        }
        return false
    }

    private func shouldPreferEchoCancelledInput(_ session: AVAudioSession) -> Bool {
        let isAvailable: Bool
        if #available(iOS 18.2, *) {
            isAvailable = session.isEchoCancelledInputAvailable
        } else {
            isAvailable = false
        }
        let route = session.currentRoute
        return Self.shouldPreferEchoCancelledInput(
            recordingEnabled: recordingEnabled,
            category: session.category,
            mode: session.mode,
            isAvailable: isAvailable,
            currentInputs: route.inputs.map(\.portType),
            currentOutputs: route.outputs.map(\.portType),
            availableInputs: (session.availableInputs ?? []).map(\.portType)
        )
    }

    private func echoCancelledInputPreferenceMatches(_ session: AVAudioSession) -> Bool {
        guard #available(iOS 18.2, *) else { return true }
        return session.prefersEchoCancelledInput == shouldPreferEchoCancelledInput(session)
    }

    /// - Returns: 希望値を実際に変更した場合 true。
    @discardableResult
    private func applyEchoCancelledInputPreference(
        _ session: AVAudioSession,
        desired: Bool
    ) -> Bool {
        guard #available(iOS 18.2, *) else { return false }
        guard let value = Self.echoCancelledInputPreferenceToApply(
            currentlyPreferred: session.prefersEchoCancelledInput,
            desired: desired
        ) else {
            return false
        }
        // 有効化は対応時のみ。解除は非対応・経路変更後でも希望値の残留を防ぐ。
        if value, !session.isEchoCancelledInputAvailable {
            return false
        }
        suppressAutomaticReconfigure(for: Self.automaticReconfigureSuppression)
        do {
            try session.setPrefersEchoCancelledInput(value)
            return true
        } catch {
            return false
        }
    }

    private func clearEchoCancelledInputIfRouteIneligible(_ session: AVAudioSession) {
        guard #available(iOS 18.2, *) else { return }
        let route = session.currentRoute
        guard Self.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: session.prefersEchoCancelledInput,
            currentInputs: route.inputs.map(\.portType),
            currentOutputs: route.outputs.map(\.portType),
            availableInputs: (session.availableInputs ?? []).map(\.portType)
        ) else {
            return
        }
        _ = applyEchoCancelledInputPreference(session, desired: false)
    }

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
            if shouldDefaultToSpeaker(session) {
                targetOptions.insert(.defaultToSpeaker)
            }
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
        let echoPreferenceMatches = echoCancelledInputPreferenceMatches(session)

        if !force, categoryMatches, optionsMatch, modeMatches, bufferMatches, sampleRateMatches, echoPreferenceMatches {
            return false
        }

        let previousBuffer = lastAppliedIOBufferDuration
        let previousSampleRate = lastAppliedSampleRate

        suppressAutomaticReconfigure(for: Self.automaticReconfigureSuppression)

        // `.playback` へ戻す前に希望値を落とす。カテゴリ変更後は API が無効になる。
        var echoPreferenceChanged = false
        if !recordingEnabled {
            echoPreferenceChanged = applyEchoCancelledInputPreference(session, desired: false)
        }

        // 入力変更の通知だけで同じ録音カテゴリを再設定しない。
        if !recordingEnabled || !categoryMatches || !optionsMatch || !modeMatches {
            try? session.setCategory(targetCategory, mode: .default, options: targetOptions)
        }
        if recordingEnabled || NoteInputPreferences.inputMethod == .voice {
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
        try? session.setActive(true, options: [])

        if recordingEnabled {
            // .playback 中は availableInputs が空。録音開始後に初めて見えた外部入力も尊重する。
            if targetOptions.contains(.defaultToSpeaker), !shouldDefaultToSpeaker(session) {
                targetOptions.remove(.defaultToSpeaker)
                try? session.setCategory(targetCategory, mode: .default, options: targetOptions)
            }
            let maxChannels = session.maximumInputNumberOfChannels
            if maxChannels > 1 {
                try? session.setPreferredInputNumberOfChannels(min(maxChannels, 32))
            }
            echoPreferenceChanged = applyEchoCancelledInputPreference(
                session,
                desired: shouldPreferEchoCancelledInput(session)
            ) || echoPreferenceChanged
        }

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
            || echoPreferenceChanged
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
        guard let reasonValue = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: reasonValue) else {
            VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()
            clearEchoCancelledInputIfRouteIneligible(AVAudioSession.sharedInstance())
            scheduleReconfigure()
            return
        }

        switch reason {
        case .oldDeviceUnavailable, .newDeviceAvailable:
            VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()
            clearEchoCancelledInputIfRouteIneligible(AVAudioSession.sharedInstance())
            scheduleReconfigure()
        case .categoryChange, .routeConfigurationChange, .override:
            VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()
            // 同一サンプルレートの抑制より先に、対象外経路の希望値残留を落とす。
            clearEchoCancelledInputIfRouteIneligible(AVAudioSession.sharedInstance())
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
            VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()
            clearEchoCancelledInputIfRouteIneligible(AVAudioSession.sharedInstance())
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
