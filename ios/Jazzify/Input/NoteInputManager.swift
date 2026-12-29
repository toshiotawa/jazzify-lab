import Combine
import Foundation

/// MIDI とマイク入力を 1 本の購読 API に統合する。
///
/// 購読を MIDIManager / 音声エンジンに直接ぶら下げると「購読した時点の入力方式」に
/// 固定され、プレイ中に設定を切り替えたときノートが届かなくなる。
/// このクラスが両方を恒久購読してファンインし、有効な方だけを下流へ流す。
///
/// 配信は MIDIManager と同じく呼び出し元スレッド（CoreMIDI スレッド / 推論キュー）で
/// 同期的に行う。main へホップさせると既存 12 画面の MIDI レイテンシが悪化する。
@MainActor
final class NoteInputManager: ObservableObject {
    static let shared = NoteInputManager()

    @Published private(set) var voicePreparing = false

    private let midiManager = MIDIManager.shared
    private let pitchPleaseEngine = PitchPleaseVoiceEngine.shared
    private let pestoEngine = PitchInputEngine.shared

    private let subscriberLock = NSLock()
    nonisolated(unsafe) private var simpleHandlers: [UUID: (UInt8, UInt8, UInt8) -> Void] = [:]
    nonisolated(unsafe) private var hostTimeHandlers: [UUID: (UInt8, UInt8, UInt8, UInt64) -> Void] = [:]
    /// 配信スレッドから UserDefaults を読まないためのキャッシュ。
    nonisolated(unsafe) private var activeMethod: NoteInputMethod = .midi

    private var upstream: [MIDISubscription] = []
    private var voiceUpstream: [MIDISubscription] = []
    private var attachedVoiceEngine: VoiceRecognitionEngine?
    private var switchChain: Task<Void, Never>?
    private var pestoStartTask: Task<Void, Never>?
    private var pestoActive = false
    private var pestoError: String?
    private var pestoReadyWaiters: [UUID: CheckedContinuation<Bool, Never>] = [:]
    private var pestoReadyTimeouts: [UUID: Task<Void, Never>] = [:]
    private var expectedPitchCandidates = ExpectedPitchCandidates.empty

    private init() {
        activeMethod = NoteInputPreferences.inputMethod
    }

    var inputMethod: NoteInputMethod {
        get { NoteInputPreferences.inputMethod }
        set {
            guard NoteInputPreferences.inputMethod != newValue else { return }
            NoteInputPreferences.inputMethod = newValue
            activeMethod = newValue
            Task { await refreshActiveInput() }
        }
    }

    /// 購読ハンドラ（推論/MIDI スレッド）から参照。マイク入力時はピアノ発音を抑止する。
    nonisolated var isVoiceInputActive: Bool { activeMethod == .voice }

    /// 画面鍵盤入力時は MIDI / マイク購読を無効化する。
    nonisolated var isTouchInputActive: Bool { activeMethod == .touch }

    var selectedEngine: VoiceRecognitionEngine {
        NoteInputPreferences.voiceRecognitionEngine
    }

    // MARK: - 購読

    func subscribe(_ handler: @escaping (UInt8, UInt8, UInt8) -> Void) -> MIDISubscription {
        let id = UUID()
        subscriberLock.lock()
        simpleHandlers[id] = handler
        subscriberLock.unlock()
        attachUpstreamIfNeeded()
        return NoteInputSubscriptionToken(manager: self, id: id, isHostTime: false)
    }

    func subscribeWithHostTime(
        _ handler: @escaping (UInt8, UInt8, UInt8, UInt64) -> Void
    ) -> MIDISubscription {
        let id = UUID()
        subscriberLock.lock()
        hostTimeHandlers[id] = handler
        subscriberLock.unlock()
        attachUpstreamIfNeeded()
        return NoteInputSubscriptionToken(manager: self, id: id, isHostTime: true)
    }

    nonisolated fileprivate func removeSubscriber(id: UUID, isHostTime: Bool) {
        subscriberLock.lock()
        if isHostTime {
            hostTimeHandlers.removeValue(forKey: id)
        } else {
            simpleHandlers.removeValue(forKey: id)
        }
        let idle = simpleHandlers.isEmpty && hostTimeHandlers.isEmpty
        subscriberLock.unlock()

        guard idle else { return }
        Task { @MainActor [weak self] in
            self?.releaseUpstreamIfIdle()
        }
    }

    // MARK: - 入力切替

    func refreshActiveInput() async {
        await enqueueSwitch {
            await self.performRefreshActiveInput()
        }
    }

    /// 音声入力が有効なとき、マイク録音は起動せず認識器だけを事前ウォームアップする。
    func prewarmVoiceKernelIfNeeded() {
        guard NoteInputPreferences.inputMethod == .voice else { return }
        switch selectedEngine {
        case .pesto:
            break
        case .pitchPlease:
            pitchPleaseEngine.prewarmKernelIfNeeded(inputChannel: NoteInputPreferences.voiceInputChannel)
        }
    }

    /// 音声入力が有効なとき、再生開始前にネイティブ録音セッションと認識器の準備を待つ。
    func waitUntilVoiceInputReady(timeoutSec: TimeInterval = 8) async -> Bool {
        guard activeMethod == .voice, hasSubscribers else { return true }
        switch selectedEngine {
        case .pesto:
            return await waitUntilPestoReady(timeout: timeoutSec)
        case .pitchPlease:
            return await pitchPleaseEngine.waitUntilReady(timeout: timeoutSec)
        }
    }

    func stopVoiceInput() {
        Task {
            await enqueueSwitch {
                await self.stopAllVoiceEngines(immediateSessionRelease: true)
            }
        }
    }

    func setMicSensitivity(_ level: Int) {
        pitchPleaseEngine.setMicSensitivity(level)
        pestoEngine.setSensitivity(level)
    }

    func setInstrumentFamily(_ family: PitchOnsetTrackerConfig.InstrumentFamily) {
        pestoEngine.setInstrumentFamily(family)
    }

    func setExpectedPitchCandidates(_ candidates: ExpectedPitchCandidates) {
        expectedPitchCandidates = candidates
        applyExpectedPitchCandidates()
    }

    private func applyExpectedPitchCandidates() {
        pestoEngine.setExpectedPitchCandidates(expectedPitchCandidates)
        pitchPleaseEngine.setExpectedPitchClassMask(expectedPitchCandidates.pitchClassMask)
    }

    var voiceEngineActive: Bool {
        switch selectedEngine {
        case .pesto:
            return pestoActive && pestoEngine.isActive
        case .pitchPlease:
            return pitchPleaseEngine.isActive
        }
    }

    var voiceDetectedNoteName: String? {
        switch selectedEngine {
        case .pesto:
            return pestoEngine.monitorSnapshot(isActive: pestoEngine.isActive).detectedNoteName
        case .pitchPlease:
            return pitchPleaseEngine.detectedNoteName
        }
    }

    var voiceLastError: String? {
        switch selectedEngine {
        case .pesto:
            return pestoError ?? pestoEngine.monitorSnapshot(isActive: pestoEngine.isActive).lastError
        case .pitchPlease:
            return pitchPleaseEngine.lastError
        }
    }

    var voiceInferenceMs: Double? {
        switch selectedEngine {
        case .pesto:
            return pestoEngine.monitorSnapshot(isActive: pestoEngine.isActive).inferenceMs
        case .pitchPlease:
            return nil
        }
    }

    func startVoicePreview(inputChannel: Int) {
        Task {
            await enqueueSwitch {
                await self.stopInactiveEngines(keeping: self.selectedEngine)
                self.startEngine(self.selectedEngine, inputChannel: inputChannel)
            }
        }
    }

    func stopVoicePreview() {
        Task {
            await enqueueSwitch {
                await self.stopAllVoiceEngines(immediateSessionRelease: false)
            }
        }
    }

    // MARK: - Private

    private var hasSubscribers: Bool {
        subscriberLock.lock()
        defer { subscriberLock.unlock() }
        return !simpleHandlers.isEmpty || !hostTimeHandlers.isEmpty
    }

    /// 設定画面のモニタ表示用。ゲーム購読が無いときだけプレビュー起動する。
    var hasActiveSubscribers: Bool { hasSubscribers }

    private func enqueueSwitch(_ work: @escaping @MainActor () async -> Void) async {
        let previous = switchChain
        let task = Task { @MainActor in
            await previous?.value
            await work()
        }
        switchChain = task
        await task.value
    }

    private func performRefreshActiveInput() async {
        activeMethod = NoteInputPreferences.inputMethod
        attachVoiceUpstreamIfNeeded()

        switch activeMethod {
        case .midi, .touch:
            voicePreparing = false
            await stopAllVoiceEngines(immediateSessionRelease: true)
        case .voice:
            guard hasSubscribers else {
                voicePreparing = false
                await stopInactiveEngines(keeping: selectedEngine)
                await stopEngine(selectedEngine, captureOnly: true, immediateSessionRelease: false)
                return
            }
            voicePreparing = true
            await stopInactiveEngines(keeping: selectedEngine)
            startEngine(selectedEngine, inputChannel: NoteInputPreferences.voiceInputChannel)
            _ = await waitUntilVoiceInputReady(timeoutSec: 8)
            voicePreparing = false
        }
    }

    private func attachUpstreamIfNeeded() {
        guard upstream.isEmpty else {
            Task { await refreshActiveInput() }
            return
        }

        upstream = [
            midiManager.subscribe { [weak self] status, note, velocity in
                self?.forward(.midi, status: status, note: note, velocity: velocity)
            },
            midiManager.subscribeWithHostTime { [weak self] status, note, velocity, hostTime in
                self?.forward(.midi, status: status, note: note, velocity: velocity, hostTime: hostTime)
            },
        ]
        attachVoiceUpstreamIfNeeded()
        Task { await refreshActiveInput() }
    }

    private func attachVoiceUpstreamIfNeeded() {
        let engine = NoteInputPreferences.voiceRecognitionEngine
        guard attachedVoiceEngine != engine || voiceUpstream.isEmpty else { return }
        voiceUpstream.forEach { $0.cancel() }
        voiceUpstream.removeAll()
        attachedVoiceEngine = engine
        switch engine {
        case .pesto:
            voiceUpstream = [
                pestoEngine.subscribe { [weak self] status, note, velocity in
                    self?.forward(.voice, status: status, note: note, velocity: velocity)
                },
                pestoEngine.subscribeWithHostTime { [weak self] status, note, velocity, hostTime in
                    self?.forward(.voice, status: status, note: note, velocity: velocity, hostTime: hostTime)
                },
            ]
        case .pitchPlease:
            voiceUpstream = [
                pitchPleaseEngine.subscribe { [weak self] status, note, velocity in
                    self?.forward(.voice, status: status, note: note, velocity: velocity)
                },
                pitchPleaseEngine.subscribeWithHostTime { [weak self] status, note, velocity, hostTime in
                    self?.forward(.voice, status: status, note: note, velocity: velocity, hostTime: hostTime)
                },
            ]
        }
    }

    private func startEngine(_ engine: VoiceRecognitionEngine, inputChannel: Int) {
        switch engine {
        case .pesto:
            startPesto(inputChannel: inputChannel)
        case .pitchPlease:
            pitchPleaseEngine.start(inputChannel: inputChannel)
            applyExpectedPitchCandidates()
        }
    }

    private func startPesto(inputChannel: Int) {
        pestoError = nil
        pestoStartTask?.cancel()
        pestoStartTask = Task { [weak self] in
            guard let self else { return }
            guard !Task.isCancelled else { return }
            do {
                try await self.pestoEngine.start(inputChannel: inputChannel)
                guard !Task.isCancelled else { return }
                self.pestoEngine.setSensitivity(NoteInputPreferences.micSensitivity)
                self.pestoEngine.setPitchStableFrames(NoteInputPreferences.pitchStableFrames)
                self.pestoEngine.setLowRegister(NoteInputPreferences.voiceLowRegister)
                self.applyExpectedPitchCandidates()
                self.pestoActive = self.pestoEngine.isActive
                if !self.pestoActive {
                    self.pestoError = "マイク入力を開始できません"
                }
                self.resumePestoWaiters(result: self.pestoActive)
            } catch {
                guard !Task.isCancelled else { return }
                self.pestoActive = false
                self.pestoError = error.localizedDescription
                self.resumePestoWaiters(result: false)
            }
        }
    }

    private func stopInactiveEngines(keeping engine: VoiceRecognitionEngine) async {
        for candidate in VoiceRecognitionEngine.allCases where candidate != engine {
            await stopEngine(candidate, captureOnly: false, immediateSessionRelease: false)
        }
    }

    private func stopAllVoiceEngines(immediateSessionRelease: Bool) async {
        for engine in VoiceRecognitionEngine.allCases {
            await stopEngine(engine, captureOnly: false, immediateSessionRelease: immediateSessionRelease)
        }
    }

    private func stopEngine(
        _ engine: VoiceRecognitionEngine,
        captureOnly: Bool,
        immediateSessionRelease: Bool
    ) async {
        switch engine {
        case .pesto:
            pestoStartTask?.cancel()
            pestoStartTask = nil
            if pestoEngine.isCaptureOwned(by: .pesto) {
                pestoEngine.stopCapture(ownedBy: .pesto, immediateSessionRelease: immediateSessionRelease)
            }
            pestoActive = false
            resumePestoWaiters(result: false)
        case .pitchPlease:
            if captureOnly {
                await pitchPleaseEngine.stopCaptureOnlyAndWait()
            } else {
                await pitchPleaseEngine.stopAndWait(immediateSessionRelease: immediateSessionRelease)
            }
        }
    }

    private func waitUntilPestoReady(timeout: TimeInterval) async -> Bool {
        if pestoActive, pestoEngine.isActive { return true }
        if pestoError != nil { return false }
        let waiterId = UUID()
        return await withCheckedContinuation { continuation in
            if pestoActive, pestoEngine.isActive {
                continuation.resume(returning: true)
                return
            }
            pestoReadyWaiters[waiterId] = continuation
            let timeoutNs = UInt64(max(0, timeout) * 1_000_000_000)
            pestoReadyTimeouts[waiterId] = Task { @MainActor [weak self] in
                try? await Task.sleep(nanoseconds: timeoutNs)
                self?.resumePestoWaiter(id: waiterId, result: self?.pestoActive == true)
            }
        }
    }

    private func resumePestoWaiter(id: UUID, result: Bool) {
        pestoReadyTimeouts.removeValue(forKey: id)?.cancel()
        guard let continuation = pestoReadyWaiters.removeValue(forKey: id) else { return }
        continuation.resume(returning: result)
    }

    private func resumePestoWaiters(result: Bool) {
        let ids = Array(pestoReadyWaiters.keys)
        for id in ids {
            resumePestoWaiter(id: id, result: result)
        }
    }

    private func releaseUpstreamIfIdle() {
        guard !hasSubscribers else { return }
        upstream.forEach { $0.cancel() }
        upstream.removeAll()
        voiceUpstream.forEach { $0.cancel() }
        voiceUpstream.removeAll()
        attachedVoiceEngine = nil
        voicePreparing = false
        Task {
            if NoteInputPreferences.inputMethod == .voice {
                await stopEngine(selectedEngine, captureOnly: true, immediateSessionRelease: false)
                await stopInactiveEngines(keeping: selectedEngine)
            } else {
                await stopAllVoiceEngines(immediateSessionRelease: false)
            }
        }
    }

    nonisolated private func forward(
        _ source: NoteInputMethod,
        status: UInt8,
        note: UInt8,
        velocity: UInt8
    ) {
        guard source == activeMethod, activeMethod != .touch else { return }
        subscriberLock.lock()
        let handlers = Array(simpleHandlers.values)
        subscriberLock.unlock()
        for handler in handlers {
            handler(status, note, velocity)
        }
    }

    nonisolated private func forward(
        _ source: NoteInputMethod,
        status: UInt8,
        note: UInt8,
        velocity: UInt8,
        hostTime: UInt64
    ) {
        guard source == activeMethod, activeMethod != .touch else { return }
        subscriberLock.lock()
        let handlers = Array(hostTimeHandlers.values)
        subscriberLock.unlock()
        for handler in handlers {
            handler(status, note, velocity, hostTime)
        }
    }
}

final class NoteInputSubscriptionToken: MIDISubscription {
    private weak var manager: NoteInputManager?
    private let id: UUID
    private let isHostTime: Bool

    fileprivate init(manager: NoteInputManager, id: UUID, isHostTime: Bool) {
        self.manager = manager
        self.id = id
        self.isHostTime = isHostTime
    }

    func cancel() {
        manager?.removeSubscriber(id: id, isHostTime: isHostTime)
    }
}
