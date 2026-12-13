import AVFoundation
import Foundation
import OnnxRuntimeBindings
import os
import QuartzCore
import UIKit

/// PESTO v2 (ONNX) による単音ピッチ入力エンジン。
///
/// スレッド分離を厳密に守る:
/// - `AVAudioSinkNode` コールバック（オーディオレンダースレッド）: リング蓄積のみ。ヒープ割当なし。
/// - `inferenceQueue`: `ORTSession` / cache / `PitchOnsetTracker` / frameIndex を専有。
/// - main: `AVAudioEngine` のライフサイクル管理。
///
/// 可変状態はすべて上記いずれかのスレッドに閉じ込めるか NSLock で保護しているため
/// `@unchecked Sendable` として扱う。
enum PitchCaptureExternalChannelError: LocalizedError {
    case channelUnavailable(requested: Int, available: Int)

    var errorDescription: String? {
        switch self {
        case .channelUnavailable(let requested, let available):
            return "入力\(requested)を選択できません（検出チャンネル数: \(available)ch）。入力1または別の入力チャンネルを選択してください。"
        }
    }
}

final class PitchInputEngine: @unchecked Sendable {
    static let shared = PitchInputEngine()

    private enum CaptureOutputMode {
        case pesto
        case pitchPleaseForward
    }

    private static let chunkSize = 240
    private static let baseFrameSec = Double(chunkSize) / targetSampleRate
    /// 推論スロット数。tap が書き込み中のスロットを推論側が読むのを避けるための余裕（画面収録 40ms IO も吸収）。
    private static let poolSlotCount = 48
    /// connect/start 前に HW フォーマットが揃うまで待つ最大回数。
    private static let inputFormatRetryCount = 10
    private static let inputFormatRetryDelayNs: UInt64 = 100_000_000
    /// route 変更直後の restart 失敗時に再試行する最大回数。
    private static let restartRetryMaxAttempts = 3
    private static let restartRetryDelaySec: TimeInterval = 0.5
    private static let cacheElementCount = 3_976
    private static let targetSampleRate: Double = 48_000
    private static let queueLimitMs: Double = 140
    private static let warmupFrameCount = 4
    /// モニタ UI 用: -60dB〜0dB を 0..1 にマップ。
    private static let monitorMinDb: Double = -60
    private static let monitorMaxDb: Double = 0

    private static func decimationFactor(for shift: Int) -> Int {
        switch shift {
        case 12: return 2
        case 24: return 4
        default: return 1
        }
    }

    private static func frameDurationMs(for shift: Int) -> Double {
        baseFrameSec * Double(decimationFactor(for: shift)) * 1000
    }

    private let inferenceQueue = DispatchQueue(label: "jp.jazzify.pitch.inference", qos: .userInitiated)

    // MARK: - tap スレッド専有（start() 前に初期化し、engine 停止後は触られない）

    private let chunkPool: UnsafeMutablePointer<Float>
    private var ringWriteIndex = 0
    private var writeSlot = 0
    private var totalSourceSamples = 0
    private var captureSequence = 0
    private var streamStartHostTime: UInt64 = 0

    // MARK: - inferenceQueue 専有

    private var ortEnv: ORTEnv?
    private var ortSession: ORTSession?
    private var modelInputs: PestoModelInputs?
    private let cacheStorage: NSMutableData
    private let cacheBuffer: UnsafeMutablePointer<Float>
    private let tracker = PitchOnsetTracker()
    private let attackEnvelope = PitchAttackEnvelope()
    private var expectedPitchMaskForEnvelope = 0
    private var expectedPitchMidisForEnvelope: [Int] = []
    private var repeatPitchClassMaskForEnvelope = 0
    private var frameIndex = 0
    private var inferenceFrameSec = PitchInputEngine.baseFrameSec
    private var configuredSensitivity = 3
    private var configuredPitchStableFrames = 4
    private var shiftSemitones = 0
    private var generationId = 0
    private var warmupFramesRemaining = 0
    private var suppressTracker = false
    private var decimationFactor = 1
    private var decimator = PestoDecimatorState(q: 1)
    private var discontinuityCount = 0
    private var droppedSampleCount = 0

    // MARK: - スレッド間共有（ロック保護）

    private struct PendingCaptureChunk {
        let slot: Int
        let hostTime: UInt64
        let sequence: Int
        let sourceStartSample: Int
        let sourceEndSample: Int
        let generationId: Int
    }

    /// 推論キュー。原音時間 40ms 上限。超過・欠番は不連続としてリセット。
    private struct InferenceDispatchState {
        var isInferring = false
        var pending: [PendingCaptureChunk] = []
        var expectedSequence = 0
        var resetBeforeNext = false
        var resetHostTime: UInt64 = 0
        var slotsInUse = [Bool](repeating: false, count: PitchInputEngine.poolSlotCount)
    }

    private struct DrainStep {
        let chunk: PendingCaptureChunk?
        let shouldReset: Bool
        let hostTime: UInt64
    }

    private let inferenceDispatchLock = OSAllocatedUnfairLock(initialState: InferenceDispatchState())
    private let stateLock = NSLock()
    /// stop() 時の取りこぼし解放用。押されているノート。
    nonisolated(unsafe) private var activeNote: Int?

    private let subscriberLock = NSLock()
    nonisolated(unsafe) private var simpleHandlers: [UUID: (UInt8, UInt8, UInt8) -> Void] = [:]
    nonisolated(unsafe) private var hostTimeHandlers: [UUID: (UInt8, UInt8, UInt8, UInt64) -> Void] = [:]

    private let captureConsumerLock = NSLock()
    nonisolated(unsafe) private var captureOutputMode: CaptureOutputMode = .pesto
    fileprivate var captureInputChannelIndex: Int = 0
    nonisolated(unsafe) private var externalChunkConsumer: ((UnsafePointer<Float>, Int) -> Void)?
    #if DEBUG
    /// Debug-only provenance, observed on inferenceQueue. Host-clock validity is
    /// unknown: the conversion callback currently does not propagate mFlags.
    struct DebugForwardChunk: Sendable {
        let sequence: Int
        let sourceStartSample: Int
        let sourceEndSample: Int
        let generationId: Int
        let adjustedEndHostTime: UInt64
        let hostClockValidityKnown: Bool
    }
    nonisolated(unsafe) private var debugForwardObserver: (@Sendable (DebugForwardChunk) -> Void)?

    @MainActor
    func setDebugForwardObserver(_ observer: (@Sendable (DebugForwardChunk) -> Void)?) {
        captureConsumerLock.lock()
        debugForwardObserver = observer
        captureConsumerLock.unlock()
    }
    #endif


    /// 設定 UI 用モニタ（推論スレッドが更新、MainActor が 30Hz で読む）。
    private let monitorLock = NSLock()
    nonisolated(unsafe) private var latestVolume: Double = 0
    nonisolated(unsafe) private var latestDetectedNote: Int?
    nonisolated(unsafe) private var lastErrorMessage: String?
    nonisolated(unsafe) private var emaCaptureIntervalMs: Double = 0
    nonisolated(unsafe) private var emaInferenceMs: Double = 0
    nonisolated(unsafe) private var lastCaptureTime: Double = 0
    nonisolated(unsafe) private var cachedInputLatencySec: Double = 0
    private static let latencyEmaAlpha = 0.1

    // MARK: - main 専有

    private var audioEngine: AVAudioEngine?
    private var isRunning = false
    private var isStarting = false
    /// stop() ごとにインクリメント。start/restart の各 await 後に一致を確認する。
    private var lifecycleGeneration = 0
    private var restartPending = false
    private var restartRetryAttempt = 0
    private var needsRestartOnActive = false
    private var observersRegistered = false
    private var routeChangeObserver: NSObjectProtocol?
    private var screenCaptureObserver: NSObjectProtocol?
    private var sessionReconfigureObserver: NSObjectProtocol?
    private var interruptionObserver: NSObjectProtocol?
    private var mediaServicesResetObserver: NSObjectProtocol?
    private var didBecomeActiveObserver: NSObjectProtocol?
    private var engineConfigurationChangeObserver: NSObjectProtocol?
    private var restartWorkItem: DispatchWorkItem?
    private var activeTapSampleRate: Double = 0
    private var activeTapChannelCount: Int = 0
    private var activeTapChannelIndex: Int = 0
    private var captureSinkNode: AVAudioSinkNode?
    private var capturePipeline: CapturePipeline?

    private init() {
        chunkPool = UnsafeMutablePointer<Float>.allocate(
            capacity: Self.poolSlotCount * Self.chunkSize
        )
        chunkPool.initialize(repeating: 0, count: Self.poolSlotCount * Self.chunkSize)
        let cache = NSMutableData()
        cache.length = Self.cacheElementCount * MemoryLayout<Float>.size
        cacheStorage = cache
        cacheBuffer = cache.mutableBytes.assumingMemoryBound(to: Float.self)
    }

    // MARK: - 権限

    enum MicrophonePermission {
        case granted
        case denied
        case undetermined
    }

    static var microphonePermission: MicrophonePermission {
        if #available(iOS 17.0, *) {
            switch AVAudioApplication.shared.recordPermission {
            case .granted: return .granted
            case .denied: return .denied
            default: return .undetermined
            }
        }
        switch AVAudioSession.sharedInstance().recordPermission {
        case .granted: return .granted
        case .denied: return .denied
        default: return .undetermined
        }
    }

    /// 設定画面で「音声」を選んだ時点でプロンプトを出すために公開する。
    @discardableResult
    static func ensureMicrophonePermission() async -> Bool {
        await requestMicrophonePermission()
    }

    private static func requestMicrophonePermission() async -> Bool {
        switch microphonePermission {
        case .granted: return true
        case .denied: return false
        case .undetermined: break
        }

        return await withCheckedContinuation { continuation in
            if #available(iOS 17.0, *) {
                AVAudioApplication.requestRecordPermission { granted in
                    continuation.resume(returning: granted)
                }
            } else {
                AVAudioSession.sharedInstance().requestRecordPermission { granted in
                    continuation.resume(returning: granted)
                }
            }
        }
    }

    // MARK: - 設定

    func setSensitivity(_ level: Int) {
        configuredSensitivity = max(1, min(5, level))
        inferenceQueue.async { [self] in
            self.applyTrackerConfig()
        }
    }

    func setPitchStableFrames(_ frames: Int) {
        configuredPitchStableFrames = max(1, min(8, frames))
        inferenceQueue.async { [self] in
            self.applyTrackerConfig()
        }
    }

    /// Phrase Defense の期待 pitch class。0 で補助オフ。
    func setExpectedPitchMask(_ mask: Int) {
        setExpectedPitchCandidates(ExpectedPitchCandidates(
            pitchClassMask: mask & 0xFFF,
            midis: [],
            repeatPitchClassMask: 0
        ))
    }

    func setExpectedPitchCandidates(_ candidates: ExpectedPitchCandidates) {
        let mask = candidates.pitchClassMask & 0xFFF
        let midis = candidates.midis
        inferenceQueue.async { [self] in
            self.expectedPitchMaskForEnvelope = mask
            self.expectedPitchMidisForEnvelope = midis
            self.repeatPitchClassMaskForEnvelope = candidates.repeatPitchClassMask
            self.tracker.setExpectedPitchCandidates(
                mask: mask,
                midis: midis,
                repeatPitchClassMask: candidates.repeatPitchClassMask
            )
        }
    }

    /// 低音読み取り。推論キュー上でキャッシュと保留チャンクを捨てて切り替える。
    func setLowRegister(_ enabled: Bool) {
        let shift = enabled ? 12 : 0
        inferenceQueue.async { [self] in
            guard self.shiftSemitones != shift else { return }
            self.applyShiftMode(shift)
            self.applyDiscontinuityReset(hostTime: mach_absolute_time())
            self.inferenceDispatchLock.withLock { state in
                for queued in state.pending {
                    state.slotsInUse[queued.slot] = false
                }
                state.pending.removeAll()
                state.resetBeforeNext = false
            }
        }
    }

    private func applyTrackerConfig() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: configuredSensitivity)
        config.pitchStableFrames = configuredPitchStableFrames
        config.fastResponse = configuredPitchStableFrames <= 2
        config.frameDurationMs = Self.frameDurationMs(for: shiftSemitones)
        config.allowImmediateFirstFrame = Self.decimationFactor(for: shiftSemitones) <= 1
        config.repeatRetriggerGuardMs = 80
        config.legatoReturnGuardMs = 100
        tracker.setConfig(config)
    }

    private func applyShiftMode(_ shift: Int) {
        shiftSemitones = shift
        decimationFactor = Self.decimationFactor(for: shift)
        decimator = PestoDecimatorState(q: decimationFactor)
        inferenceFrameSec = Self.frameDurationMs(for: shift) / 1000
        applyTrackerConfig()
    }

    /// Zero is the tracker's unpitched sentinel. Rounded MIDI must fit in 0...127.
    static func trackerPitch(modelMidi: Double, shift: Int) -> Double {
        guard modelMidi.isFinite, modelMidi > 0, modelMidi < 128 else { return 0 }
        let concert = modelMidi - Double(shift)
        guard concert > 0, concert < 127.5 else { return 0 }
        return concert
    }

    /// The envelope always observes consecutive 48 kHz PCM, even between low-mode inferences.
    static func prepareModelInput(source: UnsafeMutablePointer<Float>, count: Int,
                                  decimator: PestoDecimatorState, envelope: PitchAttackEnvelope) -> UnsafeMutablePointer<Float>? {
        envelope.pushSamples(source, count: count)
        guard decimator.q > 1 else { return source }
        decimator.accumulate(source: source, count: count)
        return decimator.outputReady ? decimator.modelInputBase : nil
    }

    // MARK: - 購読

    func subscribe(_ handler: @escaping (UInt8, UInt8, UInt8) -> Void) -> MIDISubscription {
        let id = UUID()
        subscriberLock.lock()
        simpleHandlers[id] = handler
        subscriberLock.unlock()
        return PitchInputSubscriptionToken(engine: self, id: id, isHostTime: false)
    }

    func subscribeWithHostTime(_ handler: @escaping (UInt8, UInt8, UInt8, UInt64) -> Void) -> MIDISubscription {
        let id = UUID()
        subscriberLock.lock()
        hostTimeHandlers[id] = handler
        subscriberLock.unlock()
        return PitchInputSubscriptionToken(engine: self, id: id, isHostTime: true)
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

    // MARK: - モニタ

    struct MonitorSnapshot {
        let volume: Double
        let detectedNote: Int?
        let detectedNoteName: String?
        let isActive: Bool
        let lastError: String?
        /// キャプチャコールバック間隔の移動平均 (ms)。
        let captureIntervalMs: Double?
        /// ORT 推論所要時間の移動平均 (ms)。
        let inferenceMs: Double?
        let shiftSemitones: Int
        let generationId: Int
        let modelId: String
        /// nil means ONNX Runtime automatic thread selection, not one thread.
        let intraOpThreads: Int32?
        let discontinuities: Int
        let droppedSamples: Int
        let warmupFramesRemaining: Int
        let queueDepth: Int
    }

    func monitorSnapshot(isActive: Bool) -> MonitorSnapshot {
        monitorLock.lock()
        let volume = Self.normalizedMonitorVolume(latestVolume)
        let note = latestDetectedNote
        let error = lastErrorMessage
        let captureMs = emaCaptureIntervalMs > 0 ? emaCaptureIntervalMs : nil
        let inferMs = emaInferenceMs > 0 ? emaInferenceMs : nil
        monitorLock.unlock()
        let queueDepth = inferenceDispatchLock.withLock { $0.pending.count }
        return MonitorSnapshot(
            volume: volume,
            detectedNote: note,
            detectedNoteName: note.map { Self.noteName(for: $0) },
            isActive: isActive,
            lastError: error,
            captureIntervalMs: captureMs,
            inferenceMs: inferMs,
            shiftSemitones: shiftSemitones,
            generationId: generationId,
            modelId: PestoModelConfiguration.resourceName,
            intraOpThreads: PestoModelConfiguration.intraOpThreadsOverride,
            discontinuities: discontinuityCount,
            droppedSamples: droppedSampleCount,
            warmupFramesRemaining: warmupFramesRemaining,
            queueDepth: queueDepth
        )
    }

    private static func normalizedMonitorVolume(_ linearVolume: Double) -> Double {
        let db = 10 * log10(max(linearVolume, 1e-12))
        let range = monitorMaxDb - monitorMinDb
        guard range > 0 else { return 0 }
        return min(1, max(0, (db - monitorMinDb) / range))
    }

    private static func noteName(for midi: Int) -> String {
        let names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
        let pc = ((midi % 12) + 12) % 12
        let octave = midi / 12 - 1
        return "\(names[pc])\(octave)"
    }

    private func setMonitorError(_ message: String?) {
        monitorLock.lock()
        lastErrorMessage = message
        monitorLock.unlock()
    }

    private func updateMonitorVolume(_ volume: Double) {
        monitorLock.lock()
        latestVolume = volume
        monitorLock.unlock()
    }

    private func updateMonitorDetectedNote(_ note: Int?) {
        monitorLock.lock()
        latestDetectedNote = note
        monitorLock.unlock()
    }

    private func resetMonitorLatencyMeters() {
        monitorLock.lock()
        emaCaptureIntervalMs = 0
        emaInferenceMs = 0
        monitorLock.unlock()
    }

    // MARK: - ライフサイクル

    @MainActor
    func start() async throws {
        captureConsumerLock.lock()
        captureOutputMode = .pesto
        externalChunkConsumer = nil
        captureConsumerLock.unlock()
        try await startCaptureCore(loadOnnxModel: true)
    }

    /// PitchPlease 用: ONNX を読まず 48kHz チャンクをコールバックへ転送する。
    @MainActor
    func startForwardingCapturedChunks(
        inputChannel: Int,
        onChunk: @escaping @Sendable (UnsafePointer<Float>, Int) -> Void
    ) async throws {
        let desiredIndex = max(0, min(31, inputChannel - 1))
        let needsChannelReconfigure = isRunning && activeTapChannelIndex != desiredIndex
        if needsChannelReconfigure {
            tearDownEngine(releaseRecordingSession: false)
        }
        captureConsumerLock.lock()
        captureOutputMode = .pitchPleaseForward
        captureInputChannelIndex = desiredIndex
        externalChunkConsumer = onChunk
        captureConsumerLock.unlock()
        try await startCaptureCore(loadOnnxModel: false)
    }

    @MainActor
    private func startCaptureCore(loadOnnxModel: Bool) async throws {
        guard !isRunning else { return }
        guard !isStarting else { return }
        isStarting = true
        restartPending = false
        restartRetryAttempt = 0
        let generation = lifecycleGeneration
        defer { isStarting = false }

        guard await Self.requestMicrophonePermission() else {
            setMonitorError(PitchInputEngineError.microphonePermissionDenied.localizedDescription)
            throw PitchInputEngineError.microphonePermissionDenied
        }
        guard lifecycleGeneration == generation, !isRunning else { return }

        if loadOnnxModel {
            try await loadModelIfNeeded()
            guard lifecycleGeneration == generation, !isRunning else { return }
        }

        AppAudioSession.shared.setRecordingEnabled(true)

        guard AppAudioSession.shared.canStartAudioEngine else {
            registerObserversIfNeeded()
            needsRestartOnActive = true
            return
        }

        do {
            try await startEngineInternal(generation: generation)
            guard lifecycleGeneration == generation else { return }
            registerObserversIfNeeded()
            setMonitorError(nil)
        } catch is CancellationError {
            if needsRestartOnActive, lifecycleGeneration == generation {
                registerObserversIfNeeded()
                return
            }
            guard lifecycleGeneration == generation else { return }
            AppAudioSession.shared.setRecordingEnabled(false)
            clearExternalCaptureMode()
            throw CancellationError()
        } catch {
            guard lifecycleGeneration == generation else { return }
            if AppAudioSession.isCannotStartPlayingError(error) || !AppAudioSession.shared.canStartAudioEngine {
                registerObserversIfNeeded()
                needsRestartOnActive = true
                return
            }
            AppAudioSession.shared.setRecordingEnabled(false)
            clearExternalCaptureMode()
            setMonitorError(error.localizedDescription)
            throw error
        }
    }

    private func clearExternalCaptureMode() {
        captureConsumerLock.lock()
        captureOutputMode = .pesto
        externalChunkConsumer = nil
        #if DEBUG
        debugForwardObserver = nil
        #endif
        captureInputChannelIndex = 0
        captureConsumerLock.unlock()
    }

    @MainActor
    private func startEngineInternal(generation: Int) async throws {
        guard lifecycleGeneration == generation else {
            throw CancellationError()
        }

        let session = AVAudioSession.sharedInstance()
        guard session.isInputAvailable, session.category == .playAndRecord else {
            throw PitchInputEngineError.inputUnavailable
        }

        AppAudioSession.shared.suppressAutomaticReconfigure(for: 1.0)
        VoiceSpeakerBleedCoordinator.shared.refreshRouteFromSession()

        let engine = AVAudioEngine()
        let inputNode = engine.inputNode

        let inputFormat = try await Self.waitForStableInputFormat(on: inputNode) { [weak self] in
            self?.lifecycleGeneration == generation
        }
        guard lifecycleGeneration == generation else {
            throw CancellationError()
        }

        let connectFormat: AVAudioFormat
        if inputFormat.commonFormat == .pcmFormatFloat32, !inputFormat.isInterleaved {
            connectFormat = inputFormat
        } else if inputFormat.channelCount <= 2,
                  let standard = AVAudioFormat(
                      standardFormatWithSampleRate: inputFormat.sampleRate,
                      channels: inputFormat.channelCount
                  ) {
            connectFormat = standard
        } else if let discreteLayout = AVAudioChannelLayout(
            layoutTag: kAudioChannelLayoutTag_DiscreteInOrder | inputFormat.channelCount
        ) {
            connectFormat = AVAudioFormat(
                commonFormat: .pcmFormatFloat32,
                sampleRate: inputFormat.sampleRate,
                interleaved: false,
                channelLayout: discreteLayout
            )
        } else {
            connectFormat = inputFormat
        }

        let tapChannelCount = Int(connectFormat.channelCount)
        if captureInputChannelIndex >= tapChannelCount {
            throw PitchCaptureExternalChannelError.channelUnavailable(
                requested: captureInputChannelIndex + 1,
                available: tapChannelCount
            )
        }

        // 全チャンネル数 (1ch〜32ch) で常に単一チャンネル抽出後に 1ch→1ch 変換する。
        // 入力1でも 2ch+ I/F の無音チャンネル合成 (-6dB 減衰) や 3ch+ の AVAudioConverter 生成失敗を防ぐ。
        guard let converterInputFormat = AVAudioFormat(
            commonFormat: .pcmFormatFloat32,
            sampleRate: connectFormat.sampleRate,
            channels: 1,
            interleaved: false
        ), let outputFormat = AVAudioFormat(
            commonFormat: .pcmFormatFloat32,
            sampleRate: Self.targetSampleRate,
            channels: 1,
            interleaved: false
        ), let converter = AVAudioConverter(from: converterInputFormat, to: outputFormat) else {
            throw PitchInputEngineError.inputUnavailable
        }

        let scratchCapacity = AVAudioFrameCount(max(connectFormat.sampleRate, Self.targetSampleRate) * 0.1)
        guard let inputScratch = AVAudioPCMBuffer(pcmFormat: converterInputFormat, frameCapacity: scratchCapacity),
              let outputScratch = AVAudioPCMBuffer(pcmFormat: outputFormat, frameCapacity: scratchCapacity) else {
            throw PitchInputEngineError.inputUnavailable
        }

        let captureChannelIndex = captureInputChannelIndex
        let captureSourceChannels = tapChannelCount

        generationId += 1
        applyShiftMode(NoteInputPreferences.pitchShiftSemitones)
        resetInferenceState()
        ringWriteIndex = 0
        writeSlot = 0
        totalSourceSamples = 0
        captureSequence = 0
        streamStartHostTime = 0
        lastCaptureTime = 0
        resetMonitorLatencyMeters()
        updateMonitorVolume(0)
        updateMonitorDetectedNote(nil)
        cachedInputLatencySec = session.inputLatency

        let pipeline = CapturePipeline(
            engine: self,
            converter: converter,
            inputScratch: inputScratch,
            outputScratch: outputScratch,
            sourceChannelIndex: captureChannelIndex,
            sourceChannelCount: captureSourceChannels
        )
        let sink = AVAudioSinkNode { timestamp, frameCount, bufferList in
            pipeline.process(
                timestamp: timestamp,
                frameCount: frameCount,
                bufferList: bufferList
            )
        }
        engine.attach(sink)
        engine.connect(inputNode, to: sink, format: connectFormat)

        registerEngineConfigurationObserver(for: engine)

        guard AppAudioSession.shared.canStartAudioEngine else {
            unregisterEngineConfigurationObserver()
            engine.disconnectNodeInput(sink)
            engine.detach(sink)
            needsRestartOnActive = true
            throw CancellationError()
        }

        engine.prepare()
        do {
            try engine.start()
        } catch {
            unregisterEngineConfigurationObserver()
            engine.disconnectNodeInput(sink)
            engine.detach(sink)
            throw error
        }

        guard lifecycleGeneration == generation else {
            unregisterEngineConfigurationObserver()
            engine.stop()
            engine.disconnectNodeInput(sink)
            engine.detach(sink)
            throw CancellationError()
        }

        audioEngine = engine
        captureSinkNode = sink
        capturePipeline = pipeline
        isRunning = true
        activeTapSampleRate = connectFormat.sampleRate
        activeTapChannelCount = tapChannelCount
        activeTapChannelIndex = captureChannelIndex
        VoiceSpeakerBleedCoordinator.shared.setEffectiveOutputLevel(
            EarTrainingBattleVolumePreferences.loadPhraseVolume()
        )
        VoiceSpeakerBleedCoordinator.shared.setVoiceInputActive(true)
        SurvivalGameAudio.shared.setVoiceInputDucking(true)
        DefenseBackingAudio.shared.setVoiceInputDucking(true)
        DefenseSharedProgressionAudio.shared.setVoiceInputDucking(true)
        DefenseSeparateTracksAudio.shared.setVoiceInputDucking(true)
    }

    @MainActor
    private static func waitForStableInputFormat(
        on inputNode: AVAudioInputNode,
        isStillValid: @escaping () -> Bool
    ) async throws -> AVAudioFormat {
        for attempt in 0..<inputFormatRetryCount {
            let outputFormat = inputNode.outputFormat(forBus: 0)
            let hardwareFormat = inputNode.inputFormat(forBus: 0)
            if outputFormat.sampleRate > 0,
               outputFormat.channelCount > 0,
               hardwareFormat.sampleRate > 0,
               hardwareFormat.channelCount > 0,
               abs(outputFormat.sampleRate - hardwareFormat.sampleRate) < 1.0 {
                return outputFormat
            }
            guard isStillValid() else { throw CancellationError() }
            if attempt + 1 < inputFormatRetryCount {
                try await Task.sleep(nanoseconds: inputFormatRetryDelayNs)
            }
        }
        throw PitchInputEngineError.inputUnavailable
    }

    @MainActor
    private func engineConfigurationMatchesDesired() -> Bool {
        guard isRunning, let engine = audioEngine, engine.isRunning else { return false }
        let outputFormat = engine.inputNode.outputFormat(forBus: 0)
        let hardwareFormat = engine.inputNode.inputFormat(forBus: 0)
        guard outputFormat.sampleRate > 0,
              outputFormat.channelCount > 0,
              hardwareFormat.sampleRate > 0,
              hardwareFormat.channelCount > 0,
              abs(outputFormat.sampleRate - hardwareFormat.sampleRate) < 1.0,
              abs(activeTapSampleRate - outputFormat.sampleRate) < 1.0,
              activeTapChannelCount == Int(outputFormat.channelCount),
              activeTapChannelIndex == captureInputChannelIndex
        else {
            return false
        }
        return true
    }

    @MainActor
    private func restart() async {
        guard isRunning || AppAudioSession.shared.isRecordingEnabled else { return }
        guard !isStarting else {
            restartPending = true
            return
        }
        if engineConfigurationMatchesDesired() {
            restartRetryAttempt = 0
            return
        }

        guard AppAudioSession.shared.canStartAudioEngine else {
            needsRestartOnActive = true
            return
        }
        needsRestartOnActive = false

        isStarting = true
        restartPending = false
        let generation = lifecycleGeneration
        defer {
            isStarting = false
            if restartPending {
                restartPending = false
                scheduleRestartIfRunning()
            }
        }

        tearDownEngine(releaseRecordingSession: false)
        do {
            try await startEngineInternal(generation: generation)
            guard lifecycleGeneration == generation else { return }
            restartRetryAttempt = 0
            setMonitorError(nil)
        } catch is CancellationError {
            return
        } catch {
            isRunning = false
            if AppAudioSession.isCannotStartPlayingError(error) || !AppAudioSession.shared.canStartAudioEngine {
                needsRestartOnActive = true
                return
            }
            setMonitorError(error.localizedDescription)
            scheduleRestartRetryIfNeeded(failureGeneration: generation)
        }
    }

    @MainActor
    private func scheduleRestartRetryIfNeeded(failureGeneration: Int) {
        guard lifecycleGeneration == failureGeneration else { return }
        guard restartRetryAttempt < Self.restartRetryMaxAttempts else { return }
        restartRetryAttempt += 1
        restartWorkItem?.cancel()
        let work = DispatchWorkItem { [weak self] in
            Task { @MainActor in
                await self?.restart()
            }
        }
        restartWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + Self.restartRetryDelaySec, execute: work)
    }

    @MainActor
    func stop(immediateSessionRelease: Bool = false) {
        lifecycleGeneration += 1
        restartPending = false
        restartRetryAttempt = 0
        needsRestartOnActive = false
        restartWorkItem?.cancel()
        restartWorkItem = nil
        if isRunning || audioEngine != nil {
            tearDownEngine(releaseRecordingSession: true, immediateSessionRelease: immediateSessionRelease)
        } else {
            AppAudioSession.shared.setRecordingEnabled(false, immediate: immediateSessionRelease)
            VoiceSpeakerBleedCoordinator.shared.setVoiceInputActive(false)
        }
        unregisterObserversIfNeeded()
    }

    @MainActor
    private func tearDownEngine(releaseRecordingSession: Bool, immediateSessionRelease: Bool = false) {
        VoiceSpeakerBleedCoordinator.shared.setVoiceInputActive(false)
        SurvivalGameAudio.shared.setVoiceInputDucking(false)
        DefenseBackingAudio.shared.setVoiceInputDucking(false)
        DefenseSharedProgressionAudio.shared.setVoiceInputDucking(false)
        DefenseSeparateTracksAudio.shared.setVoiceInputDucking(false)
        unregisterEngineConfigurationObserver()
        if let engine = audioEngine, let sink = captureSinkNode {
            engine.stop()
            engine.disconnectNodeInput(sink)
            engine.detach(sink)
        } else {
            audioEngine?.stop()
        }
        audioEngine = nil
        captureSinkNode = nil
        capturePipeline = nil
        isRunning = false
        activeTapSampleRate = 0
        activeTapChannelCount = 0
        activeTapChannelIndex = 0

        stateLock.lock()
        let heldNote = activeNote
        activeNote = nil
        stateLock.unlock()
        if let heldNote {
            notify(status: 0x80, note: heldNote, velocity: 0, hostTime: 0)
        }
        updateMonitorDetectedNote(nil)

        if releaseRecordingSession {
            AppAudioSession.shared.setRecordingEnabled(false, immediate: immediateSessionRelease)
            clearExternalCaptureMode()
        }
    }

    @MainActor
    var isActive: Bool { isRunning }

    // MARK: - ルート / セッション監視

    @MainActor
    private func registerObserversIfNeeded() {
        guard !observersRegistered else { return }
        observersRegistered = true

        let center = NotificationCenter.default
        let session = AVAudioSession.sharedInstance()

        routeChangeObserver = center.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: session,
            queue: .main
        ) { [weak self] notification in
            Task { @MainActor in
                self?.handleRouteChange(notification)
            }
        }

        sessionReconfigureObserver = center.addObserver(
            forName: AppAudioSession.didReconfigureNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.scheduleRestartIfRunning()
            }
        }

        screenCaptureObserver = center.addObserver(
            forName: UIScreen.capturedDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.scheduleRestartIfRunning()
            }
        }

        interruptionObserver = center.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: session,
            queue: .main
        ) { [weak self] notification in
            Task { @MainActor in
                self?.handleInterruption(notification)
            }
        }

        mediaServicesResetObserver = center.addObserver(
            forName: AVAudioSession.mediaServicesWereResetNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.scheduleRestartIfRunning()
            }
        }

        didBecomeActiveObserver = center.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                guard let self, self.needsRestartOnActive else { return }
                self.needsRestartOnActive = false
                self.scheduleRestartIfRunning()
            }
        }
    }

    @MainActor
    private func unregisterObserversIfNeeded() {
        guard observersRegistered else { return }
        observersRegistered = false

        let center = NotificationCenter.default
        if let routeChangeObserver {
            center.removeObserver(routeChangeObserver)
            self.routeChangeObserver = nil
        }
        if let sessionReconfigureObserver {
            center.removeObserver(sessionReconfigureObserver)
            self.sessionReconfigureObserver = nil
        }
        if let screenCaptureObserver {
            center.removeObserver(screenCaptureObserver)
            self.screenCaptureObserver = nil
        }
        if let interruptionObserver {
            center.removeObserver(interruptionObserver)
            self.interruptionObserver = nil
        }
        if let mediaServicesResetObserver {
            center.removeObserver(mediaServicesResetObserver)
            self.mediaServicesResetObserver = nil
        }
        if let didBecomeActiveObserver {
            center.removeObserver(didBecomeActiveObserver)
            self.didBecomeActiveObserver = nil
        }
    }

    @MainActor
    private func handleRouteChange(_ notification: Notification) {
        guard isRunning else { return }
        guard let reasonValue = notification.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt,
              let reason = AVAudioSession.RouteChangeReason(rawValue: reasonValue) else {
            return
        }
        switch reason {
        case .oldDeviceUnavailable, .newDeviceAvailable:
            scheduleRestartIfRunning()
        default:
            break
        }
    }

    @MainActor
    private func handleInterruption(_ notification: Notification) {
        guard isRunning else { return }
        guard let userInfo = notification.userInfo,
              let typeValue = userInfo[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeValue) else { return }
        if type == .ended {
            scheduleRestartIfRunning()
        }
    }

    @MainActor
    private func scheduleRestartIfRunning() {
        guard isRunning || AppAudioSession.shared.isRecordingEnabled else { return }
        guard AppAudioSession.shared.canStartAudioEngine else {
            needsRestartOnActive = true
            restartWorkItem?.cancel()
            restartWorkItem = nil
            return
        }
        restartWorkItem?.cancel()
        let work = DispatchWorkItem { [weak self] in
            Task { @MainActor in
                await self?.restart()
            }
        }
        restartWorkItem = work
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.15, execute: work)
    }

    @MainActor
    private func registerEngineConfigurationObserver(for engine: AVAudioEngine) {
        unregisterEngineConfigurationObserver()
        engineConfigurationChangeObserver = NotificationCenter.default.addObserver(
            forName: .AVAudioEngineConfigurationChange,
            object: engine,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.scheduleRestartIfRunning()
            }
        }
    }

    @MainActor
    private func unregisterEngineConfigurationObserver() {
        guard let engineConfigurationChangeObserver else { return }
        NotificationCenter.default.removeObserver(engineConfigurationChangeObserver)
        self.engineConfigurationChangeObserver = nil
    }

    // MARK: - モデル

    @MainActor
    private func loadModelIfNeeded() async throws {
        guard let modelURL = Bundle.main.url(
            forResource: PestoModelConfiguration.resourceName,
            withExtension: "onnx"
        ) else {
            throw PitchInputEngineError.modelMissing
        }

        try await withCheckedThrowingContinuation { (continuation: CheckedContinuation<Void, Error>) in
            inferenceQueue.async { [self] in
                if ortSession != nil {
                    continuation.resume()
                    return
                }
                do {
                    let env = try ORTEnv(loggingLevel: .warning)
                    let options = try PestoModelConfiguration.sessionOptions(
                        intraOpThreads: PestoModelConfiguration.intraOpThreadsOverride
                    )
                    let session = try ORTSession(env: env, modelPath: modelURL.path, sessionOptions: options)
                    let inputs = try PestoModelInputs(
                        cacheStorage: cacheStorage,
                        chunkSize: Self.chunkSize,
                        cacheCount: Self.cacheElementCount
                    )
                    ortEnv = env
                    modelInputs = inputs
                    ortSession = session
                    continuation.resume()
                } catch {
                    continuation.resume(throwing: error)
                }
            }
        }
    }

    private func resetInferenceState() {
        inferenceQueue.async { [self] in
            self.configuredSensitivity = NoteInputPreferences.micSensitivity
            self.configuredPitchStableFrames = NoteInputPreferences.pitchStableFrames
            self.tracker.reset()
            self.frameIndex = 0
            self.warmupFramesRemaining = Self.warmupFrameCount
            self.suppressTracker = self.warmupFramesRemaining > 0
            self.cacheBuffer.update(repeating: 0, count: Self.cacheElementCount)
            self.decimator = PestoDecimatorState(q: self.decimationFactor)
            self.applyTrackerConfig()
        }
        ringWriteIndex = 0
        inferenceDispatchLock.withLock { state in
            state.isInferring = false
            state.pending = []
            state.expectedSequence = 0
            state.resetBeforeNext = false
            state.resetHostTime = 0
            state.slotsInUse = [Bool](repeating: false, count: Self.poolSlotCount)
        }
    }

    fileprivate func recordCaptureInterval() {
        let now = CACurrentMediaTime()
        defer { lastCaptureTime = now }
        guard lastCaptureTime > 0 else { return }
        let intervalMs = (now - lastCaptureTime) * 1000
        monitorLock.lock()
        let alpha = Self.latencyEmaAlpha
        if emaCaptureIntervalMs <= 0 {
            emaCaptureIntervalMs = intervalMs
        } else {
            emaCaptureIntervalMs = emaCaptureIntervalMs * (1 - alpha) + intervalMs * alpha
        }
        monitorLock.unlock()
    }

    private func recordInferenceDuration(startTime: CFTimeInterval) {
        let elapsedMs = (CACurrentMediaTime() - startTime) * 1000
        monitorLock.lock()
        let alpha = Self.latencyEmaAlpha
        if emaInferenceMs <= 0 {
            emaInferenceMs = elapsedMs
        } else {
            emaInferenceMs = emaInferenceMs * (1 - alpha) + elapsedMs * alpha
        }
        monitorLock.unlock()
    }

    // MARK: - オーディオレンダースレッド

    fileprivate func handleConvertedSamples(
        _ samples: UnsafePointer<Float>,
        count: Int,
        hostTime: UInt64
    ) {
        guard count > 0 else { return }

        appendRawSamples(samples, count: count, hostTime: hostTime)
    }

    private func acquireWritableSlot(startingAt origin: Int) -> Int? {
        inferenceDispatchLock.withLock { state -> Int? in
            for offset in 0..<Self.poolSlotCount {
                let candidate = (origin + offset) % Self.poolSlotCount
                if !state.slotsInUse[candidate] {
                    return candidate
                }
            }
            return nil
        }
    }

    private func appendRawSamples(
        _ samples: UnsafePointer<Float>,
        count: Int,
        hostTime: UInt64
    ) {
        let chunkSize = Self.chunkSize
        if streamStartHostTime == 0 {
            streamStartHostTime = hostTime
        }

        var slot = writeSlot
        var slotBase = chunkPool + slot * chunkSize
        if ringWriteIndex == 0 {
            guard let acquired = acquireWritableSlot(startingAt: writeSlot) else {
                droppedSampleCount += count
                requestDiscontinuity(fromSequence: captureSequence, hostTime: hostTime)
                return
            }
            slot = acquired
            writeSlot = acquired
            slotBase = chunkPool + slot * chunkSize
        }

        for index in 0..<count {
            slotBase[ringWriteIndex] = samples[index]
            ringWriteIndex += 1
            totalSourceSamples += 1
            if ringWriteIndex < chunkSize {
                continue
            }
            ringWriteIndex = 0
            let sourceEndSample = totalSourceSamples
            let sampleHostTime = Self.hostTimeAdvanced(
                bySec: Double(index + 1) / Self.targetSampleRate,
                from: hostTime
            )
            let adjustedHostTime = Self.hostTimeBackdated(
                bySec: cachedInputLatencySec,
                from: sampleHostTime
            )
            enqueueCaptureChunk(
                PendingCaptureChunk(
                    slot: slot,
                    hostTime: adjustedHostTime,
                    sequence: captureSequence,
                    sourceStartSample: sourceEndSample - chunkSize,
                    sourceEndSample: sourceEndSample,
                    generationId: generationId
                )
            )
            captureSequence += 1
            guard let next = acquireWritableSlot(startingAt: (slot + 1) % Self.poolSlotCount) else {
                droppedSampleCount += count - index - 1
                requestDiscontinuity(fromSequence: captureSequence, hostTime: hostTime)
                return
            }
            slot = next
            writeSlot = next
            slotBase = chunkPool + slot * chunkSize
        }
    }

    private func requestDiscontinuity(fromSequence sequence: Int, hostTime: UInt64) {
        let shouldDispatch = inferenceDispatchLock.withLock { state -> Bool in
            for queued in state.pending {
                state.slotsInUse[queued.slot] = false
            }
            state.pending.removeAll()
            state.expectedSequence = sequence
            state.resetBeforeNext = true
            state.resetHostTime = hostTime
            if state.isInferring { return false }
            state.isInferring = true
            return true
        }
        guard shouldDispatch else { return }
        inferenceQueue.async { [self] in
            self.drainInferenceQueue()
        }
    }

    private func enqueueCaptureChunk(_ chunk: PendingCaptureChunk) {
        let activeGeneration = generationId
        let shouldDispatch = inferenceDispatchLock.withLock { state -> Bool in
            guard chunk.generationId == activeGeneration else {
                return false
            }
            if chunk.sequence != state.expectedSequence {
                for queued in state.pending {
                    state.slotsInUse[queued.slot] = false
                }
                state.pending.removeAll()
                state.resetBeforeNext = true
                state.resetHostTime = chunk.hostTime
            } else if let oldest = state.pending.first {
                let depthMs = Double(chunk.sourceEndSample - oldest.sourceStartSample)
                    / Self.targetSampleRate * 1000
                if depthMs > Self.queueLimitMs {
                    for queued in state.pending {
                        state.slotsInUse[queued.slot] = false
                    }
                    state.pending.removeAll()
                    state.resetBeforeNext = true
                    state.resetHostTime = chunk.hostTime
                }
            }
            state.expectedSequence = chunk.sequence + 1
            state.slotsInUse[chunk.slot] = true
            state.pending.append(chunk)
            if state.isInferring { return false }
            state.isInferring = true
            return true
        }
        guard shouldDispatch else { return }
        inferenceQueue.async { [self] in
            self.drainInferenceQueue()
        }
    }

    private func applyDiscontinuityReset(hostTime: UInt64) {
        discontinuityCount += 1
        let offEvents = tracker.flushActiveNote(frameIndex: frameIndex, preserveRepeatGate: true)
        for event in offEvents {
            if case let .noteOff(note, _) = event {
                notify(status: 0x80, note: note, velocity: 0, hostTime: hostTime)
            }
        }
        attackEnvelope.reset()
        cacheBuffer.update(repeating: 0, count: Self.cacheElementCount)
        frameIndex = 0
        warmupFramesRemaining = Self.warmupFrameCount
        suppressTracker = true
        decimator = PestoDecimatorState(q: decimationFactor)
    }

    private func drainInferenceQueue() {
        while true {
            let step = inferenceDispatchLock.withLock { state -> DrainStep in
                if state.pending.isEmpty {
                    let shouldReset = state.resetBeforeNext
                    let hostTime = state.resetHostTime
                    state.resetBeforeNext = false
                    state.isInferring = false
                    return DrainStep(chunk: nil, shouldReset: shouldReset, hostTime: hostTime)
                }
                let chunk = state.pending.removeFirst()
                let shouldReset = state.resetBeforeNext
                state.resetBeforeNext = false
                return DrainStep(chunk: chunk, shouldReset: shouldReset, hostTime: chunk.hostTime)
            }
            if step.shouldReset {
                applyDiscontinuityReset(hostTime: step.hostTime)
            }
            guard let chunk = step.chunk else { return }
            runInference(chunk: chunk)
        }
    }

    // MARK: - inferenceQueue

    private func runInference(chunk: PendingCaptureChunk) {
        defer {
            inferenceDispatchLock.withLock { state in
                state.slotsInUse[chunk.slot] = false
            }
        }
        guard chunk.generationId == generationId else { return }

        captureConsumerLock.lock()
        let mode = captureOutputMode
        let forward = externalChunkConsumer
        #if DEBUG
        let debugObserver = debugForwardObserver
        #endif
        captureConsumerLock.unlock()

        if mode == .pitchPleaseForward {
            let chunkSize = Self.chunkSize
            let slotBase = chunkPool + chunk.slot * chunkSize
            if let forward {
                #if DEBUG
                debugObserver?(DebugForwardChunk(
                    sequence: chunk.sequence,
                    sourceStartSample: chunk.sourceStartSample,
                    sourceEndSample: chunk.sourceEndSample,
                    generationId: chunk.generationId,
                    adjustedEndHostTime: chunk.hostTime,
                    hostClockValidityKnown: false
                ))
                #endif
                forward(slotBase, chunkSize)
            }
            let rms = VoiceSpeakerInputGate.rmsFromFloatSamples(slotBase, count: chunkSize)
            VoiceSpeakerBleedCoordinator.shared.recordForwardChunkRms(linearRms: rms)
            updateMonitorVolume(rms)
            return
        }

        guard let session = ortSession, let modelInputs else { return }

        let inferenceStart = CACurrentMediaTime()
        defer { recordInferenceDuration(startTime: inferenceStart) }

        let chunkSize = Self.chunkSize
        let cacheCount = Self.cacheElementCount
        let slotBase = chunkPool + chunk.slot * chunkSize

        guard let modelBase = Self.prepareModelInput(source: slotBase, count: chunkSize,
                                                     decimator: decimator, envelope: attackEnvelope) else { return }

        do {
            // Stable tensor storage avoids two ORTValue/NSMutableData wrappers per inference.
            // Copy only 240 Float samples (960 bytes); captured raw PCM stays intact for the attack envelope.
            modelInputs.updateAudio(from: modelBase)
            let outputs = try session.run(
                withInputs: modelInputs.values,
                outputNames: PestoModelConfiguration.outputNames,
                runOptions: nil
            )

            if let cacheOut = outputs["cache_out"] {
                let data = try cacheOut.tensorData()
                let byteCount = min(data.length, cacheCount * MemoryLayout<Float>.size)
                if !Self.copyFiniteFloats(from: data.bytes, byteCount: byteCount, into: cacheBuffer) {
                    cacheBuffer.update(repeating: 0, count: cacheCount)
                    return
                }
            }

            let rawPrediction = Double(readScalar(outputs["prediction"]))
            let confidence = Double(readScalar(outputs["confidence"]))
            let volume = Double(readScalar(outputs["volume"]))
            guard rawPrediction.isFinite, confidence.isFinite, volume.isFinite, volume >= 0 else {
                cacheBuffer.update(repeating: 0, count: cacheCount)
                return
            }

            updateMonitorVolume(volume)

            if suppressTracker {
                if warmupFramesRemaining > 0 {
                    warmupFramesRemaining -= 1
                    if warmupFramesRemaining <= 0 {
                        suppressTracker = false
                    }
                }
                frameIndex += 1
                return
            }

            let attackDb = attackEnvelope.computeAttackDb(targets: PitchAttackEnvelopeTargets(
                repeatPitchClassMask: repeatPitchClassMaskForEnvelope,
                expectedPitchMidis: expectedPitchMidisForEnvelope
            ))

            let frame = PitchFrame(
                prediction: Self.trackerPitch(modelMidi: rawPrediction, shift: shiftSemitones),
                confidence: confidence,
                volume: volume,
                attackDb: attackDb,
                rawLevelDb: attackEnvelope.computeBroadbandDb()
            )

            let events = tracker.processFrame(frame, frameIndex: frameIndex)
            frameIndex += 1

            for event in events {
                switch event {
                case let .noteOn(note, frameIndex, onsetFrameIndex):
                    let backdatedFrames = frameIndex - onsetFrameIndex
                    let onsetHostTime = Self.hostTimeBackdated(
                        bySec: Double(backdatedFrames) * inferenceFrameSec,
                        from: chunk.hostTime
                    )
                    notify(status: 0x90, note: note, velocity: 64, hostTime: onsetHostTime)
                case let .noteOff(note, _):
                    notify(status: 0x80, note: note, velocity: 0, hostTime: chunk.hostTime)
                }
            }
        } catch {
            // 推論失敗は非致命。次フレームで復帰する。
        }
    }

    private func readScalar(_ value: ORTValue?) -> Float {
        guard let value,
              let data = try? value.tensorData(),
              data.length >= MemoryLayout<Float>.size else { return 0 }
        let scalar = data.bytes.assumingMemoryBound(to: Float.self).pointee
        return scalar.isFinite ? scalar : 0
    }

    /// cache_out を cacheBuffer へコピー。非有限値が 1 つでもあれば false。
    private static func copyFiniteFloats(
        from bytes: UnsafeRawPointer,
        byteCount: Int,
        into destination: UnsafeMutablePointer<Float>
    ) -> Bool {
        let count = byteCount / MemoryLayout<Float>.size
        guard count > 0 else { return false }
        let source = bytes.assumingMemoryBound(to: Float.self)
        for index in 0..<count {
            let value = source[index]
            guard value.isFinite else { return false }
            destination[index] = value
        }
        return true
    }

    // MARK: - 通知

    /// MIDIManager.deliverChannelVoice と同じく呼び出し元スレッドで同期配信する。
    /// main へホップさせると入力方式による挙動差とレイテンシ差が生まれる。
    private func notify(status: UInt8, note: Int, velocity: UInt8, hostTime: UInt64) {
        let noteByte = UInt8(clamping: note)

        stateLock.lock()
        activeNote = status == 0x90 ? note : nil
        stateLock.unlock()

        if status == 0x90 {
            updateMonitorDetectedNote(note)
        } else if status == 0x80 {
            monitorLock.lock()
            if latestDetectedNote == note {
                latestDetectedNote = nil
            }
            monitorLock.unlock()
        }

        subscriberLock.lock()
        let simple = Array(simpleHandlers.values)
        let hostTimed = Array(hostTimeHandlers.values)
        subscriberLock.unlock()

        for handler in simple {
            handler(status, noteByte, velocity)
        }
        for handler in hostTimed {
            handler(status, noteByte, velocity, hostTime)
        }
    }

    private static let machTimebaseInfo: mach_timebase_info_data_t = {
        var info = mach_timebase_info_data_t()
        mach_timebase_info(&info)
        return info
    }()

    private static func hostTimeBackdated(bySec sec: Double, from hostTime: UInt64) -> UInt64 {
        guard sec > 0 else { return hostTime }
        let info = machTimebaseInfo
        let ticks = UInt64((sec * 1_000_000_000 * Double(info.denom) / Double(info.numer)).rounded())
        return hostTime &- ticks
    }

    private static func hostTimeAdvanced(bySec sec: Double, from hostTime: UInt64) -> UInt64 {
        guard sec > 0 else { return hostTime }
        let info = machTimebaseInfo
        let ticks = UInt64((sec * 1_000_000_000 * Double(info.denom) / Double(info.numer)).rounded())
        return hostTime &+ ticks
    }
}

enum PitchInputEngineError: LocalizedError {
    case microphonePermissionDenied
    case modelMissing
    case inputUnavailable

    var errorDescription: String? {
        switch self {
        case .microphonePermissionDenied:
            return "Microphone permission was denied."
        case .modelMissing:
            return "PESTO model not found in bundle."
        case .inputUnavailable:
            return "Audio input is unavailable."
        }
    }
}

private final class ConversionConsumedFlag {
    var value = false
}

private final class CapturePipeline {
    let converter: AVAudioConverter
    let inputScratch: AVAudioPCMBuffer
    let outputScratch: AVAudioPCMBuffer
    unowned let engine: PitchInputEngine
    private let sourceChannelIndex: Int
    private let sourceChannelCount: Int
    private let conversionConsumed = ConversionConsumedFlag()
    private let conversionInputBlock: AVAudioConverterInputBlock

    init(
        engine: PitchInputEngine,
        converter: AVAudioConverter,
        inputScratch: AVAudioPCMBuffer,
        outputScratch: AVAudioPCMBuffer,
        sourceChannelIndex: Int,
        sourceChannelCount: Int
    ) {
        self.engine = engine
        self.converter = converter
        self.inputScratch = inputScratch
        self.outputScratch = outputScratch
        self.sourceChannelIndex = sourceChannelIndex
        self.sourceChannelCount = max(1, sourceChannelCount)
        let consumed = conversionConsumed
        let scratch = inputScratch
        self.conversionInputBlock = { _, outStatus in
            if consumed.value {
                outStatus.pointee = .noDataNow
                return nil
            }
            consumed.value = true
            outStatus.pointee = .haveData
            return scratch
        }
    }

    func process(
        timestamp: UnsafePointer<AudioTimeStamp>,
        frameCount: AVAudioFrameCount,
        bufferList: UnsafePointer<AudioBufferList>
    ) -> OSStatus {
        guard frameCount > 0 else { return noErr }

        let bufferListPointer = UnsafeMutableAudioBufferListPointer(
            UnsafeMutablePointer(mutating: bufferList)
        )
        guard let firstBuffer = bufferListPointer.first,
              let sourceBytes = firstBuffer.mData else {
            return noErr
        }

        let availableSamples = Int(firstBuffer.mDataByteSize) / MemoryLayout<Float>.size
        let copyCount = min(
            Int(frameCount),
            availableSamples,
            Int(inputScratch.frameCapacity)
        )
        guard copyCount > 0 else { return noErr }

        guard let scratchDst = inputScratch.floatChannelData?[0] else { return noErr }

        if bufferListPointer.count > 1, sourceChannelIndex < bufferListPointer.count,
           let channelBytes = bufferListPointer[sourceChannelIndex].mData {
            let channelSource = channelBytes.assumingMemoryBound(to: Float.self)
            let channelSamples = Int(bufferListPointer[sourceChannelIndex].mDataByteSize) / MemoryLayout<Float>.size
            let monoCount = min(Int(frameCount), channelSamples, Int(inputScratch.frameCapacity))
            scratchDst.update(from: channelSource, count: monoCount)
            inputScratch.frameLength = AVAudioFrameCount(monoCount)
        } else if bufferListPointer.count == 1, sourceChannelCount > 1, sourceChannelIndex < sourceChannelCount {
            let source = sourceBytes.assumingMemoryBound(to: Float.self)
            let frames = min(
                Int(frameCount),
                availableSamples / sourceChannelCount,
                Int(inputScratch.frameCapacity)
            )
            for frame in 0..<frames {
                scratchDst[frame] = source[frame * sourceChannelCount + sourceChannelIndex]
            }
            inputScratch.frameLength = AVAudioFrameCount(frames)
        } else {
            let source = sourceBytes.assumingMemoryBound(to: Float.self)
            scratchDst.update(from: source, count: copyCount)
            inputScratch.frameLength = AVAudioFrameCount(copyCount)
        }

        conversionConsumed.value = false
        var conversionError: NSError?
        converter.convert(to: outputScratch, error: &conversionError, withInputFrom: conversionInputBlock)
        guard conversionError == nil,
              let out = outputScratch.floatChannelData?[0] else {
            return noErr
        }

        let outCount = Int(outputScratch.frameLength)
        guard outCount > 0 else { return noErr }

        engine.recordCaptureInterval()
        engine.handleConvertedSamples(
            out,
            count: outCount,
            hostTime: timestamp.pointee.mHostTime
        )
        return noErr
    }
}

private final class PitchInputSubscriptionToken: MIDISubscription {
    private weak var engine: PitchInputEngine?
    private let id: UUID
    private let isHostTime: Bool

    init(engine: PitchInputEngine, id: UUID, isHostTime: Bool) {
        self.engine = engine
        self.id = id
        self.isHostTime = isHostTime
    }

    func cancel() {
        engine?.removeSubscriber(id: id, isHostTime: isHostTime)
    }
}
