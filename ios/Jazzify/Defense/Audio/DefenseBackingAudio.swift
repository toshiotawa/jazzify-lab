import AVFoundation
import Darwin
import Foundation
import os
import UIKit

final class DefenseBackingAudio: @unchecked Sendable {
    static let shared = DefenseBackingAudio()

    private let engine = AVAudioEngine()
    private let deckMixer = AVAudioMixerNode()
    private let masterMixer = AVAudioMixerNode()
    private let timePitch = AVAudioUnitTimePitch()
    private let playerA = AVAudioPlayerNode()
    private let playerB = AVAudioPlayerNode()
    private let cache = RemoteAudioFileCache(subdirectory: "defense-backing")
    private var pcmCache: [URL: AVAudioPCMBuffer] = [:]
    private var pcmCacheOrder: [URL] = []
    private var pcmDecodeTasks: [URL: Task<AVAudioPCMBuffer, Error>] = [:]
    private var pcmDecodeGeneration: UInt64 = 0
    private var phraseBuffersByIndex: [Int: AVAudioPCMBuffer] = [:]
    private var preparedStage: DefenseStageDefinition?
    private static let maxPcmCacheEntries = 24

    private var activeIsA = true
    private var sourceBufferA: AVAudioPCMBuffer?
    private var sourceBufferB: AVAudioPCMBuffer?
    private var bufferA: AVAudioPCMBuffer?
    private var bufferB: AVAudioPCMBuffer?
    private var isMutatingGraph = false
    private var graphReady = false
    private var deckFormat: AVAudioFormat?
    private var synthesizedTutorialConcertMidis: [Int]?
    private var desiredPlaybackRate: Float = 1
    private var needsRescheduleOnResume = false

    private var transportStartHostSec: Double = 0
    private var activePlayerStartOffsetSec: Double = 0
    private var pausedAtHostSec: Double?
    private var pausedPlaybackElapsedSec: Double?
    private var pauseStartedHostSec: Double?

    private struct PendingOutgoingSwitch {
        var switchAtHostSec: Double
        var transportStartAfterHostSec: Double
        var phraseIndex: Int?
        var immediate: Bool
        var overshootSec: Double
    }

    private var pendingOutgoingSwitch: PendingOutgoingSwitch?
    private var pendingSwitchRemainingSec: Double?
    private var bpm: Double = 120
    private var beatsPerBar: Int = 4
    private var currentBarCount: Int = 4
    private var presentationLatency: TimeInterval = 0
    private var switchScheduleToken: UInt64 = 0
    private(set) var didSwitchGeneration: UInt64 = 0
    private(set) var audiblePhraseIndex = 0
    private(set) var lastSwitchAtHostSec: Double?
    var pendingSwitchAtHostSec: Double? { pendingOutgoingSwitch?.switchAtHostSec }
    private var outgoingStopWorkItem: DispatchWorkItem?
    private var oneFrameSilenceBuffer: AVAudioPCMBuffer?

    private static let startLeadSec = 0.15
    private static let barSwitchMinLeadSec = 0.015
    private static let scheduleMinQuantumSec = 0.001
    private static let reconfigureLeadSec = 0.05

    private var voiceInputDucking = false
    /// フレーズ音源 × マスターの実効値（0...1）。`EarTrainingAudio` と同じヘッドルームを掛ける。
    private static let masterHeadroomGain: Float = 0.7
    private var userVolume: Float = EarTrainingBattleVolumePreferences.loadPhraseVolume()

    private var lock = os_unfair_lock()
    private var lifecycleObserversRegistered = false
    private var appAudioSessionObserver: NSObjectProtocol?
    private var engineConfigObserver: NSObjectProtocol?
    private var voicePolicyObserver: NSObjectProtocol?
    private var didBecomeActiveObserver: NSObjectProtocol?
    private var memoryWarningObserver: NSObjectProtocol?
    private var playbackIntended = false
    private var needsEngineResumeOnActive = false

    private init() {}

    deinit {
        let center = NotificationCenter.default
        let observers: [NSObjectProtocol?] = [
            appAudioSessionObserver,
            engineConfigObserver,
            voicePolicyObserver,
            didBecomeActiveObserver,
            memoryWarningObserver,
        ]
        for observer in observers {
            if let observer {
                center.removeObserver(observer)
            }
        }
    }

    func setTransportConfig(bpm: Double, beatsPerBar: Int) {
        let newBpm = max(1, bpm)
        let newBeats = max(1, beatsPerBar)
        let newBarSec = DefenseTransport.barSeconds(bpm: newBpm, beatsPerBar: newBeats)
        os_unfair_lock_lock(&lock)
        let oldBarSec = DefenseTransport.barSeconds(bpm: self.bpm, beatsPerBar: self.beatsPerBar)
        if transportStartHostSec > 0 {
            transportStartHostSec = DefenseTransport.rebaseTransportStart(
                now: Self.hostTimeSec(),
                transportStart: transportStartHostSec,
                oldBarSec: oldBarSec,
                newBarSec: newBarSec
            )
        }
        self.bpm = newBpm
        self.beatsPerBar = newBeats
        os_unfair_lock_unlock(&lock)
    }

    func invalidatePendingSwitch() {
        let apply = { [weak self] in
            guard let self else { return }
            self.switchScheduleToken &+= 1
            self.clearPendingOutgoingSwitch()
            let incoming = self.activeIsA ? self.playerB : self.playerA
            incoming.stop()
            incoming.reset()
            if self.activeIsA {
                self.bufferB = nil
                self.sourceBufferB = nil
            } else {
                self.bufferA = nil
                self.sourceBufferA = nil
            }
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.async(execute: apply)
        }
    }

    func setPlaybackRate(_ rate: Float) {
        let apply = { [weak self] in
            guard let self else { return }
            let clamped = max(0.5, min(1.5, rate))
            self.desiredPlaybackRate = clamped
            self.applyTimePitchSettings()
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.async(execute: apply)
        }
    }

    func setUserVolume(_ volume: Float) {
        let apply = { [weak self] in
            guard let self else { return }
            os_unfair_lock_lock(&self.lock)
            self.userVolume = max(0, min(1, volume))
            os_unfair_lock_unlock(&self.lock)
            self.applyMasterMixerVolume()
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.async(execute: apply)
        }
    }

    func setVoiceInputDucking(_ enabled: Bool) {
        let apply = { [weak self] in
            guard let self else { return }
            os_unfair_lock_lock(&self.lock)
            self.voiceInputDucking = enabled
            os_unfair_lock_unlock(&self.lock)
            self.applyMasterMixerVolume()
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.async(execute: apply)
        }
    }

    func preload(urls: [URL]) async throws {
        try await runBoundedConcurrent(items: urls, maxConcurrent: 4) { [weak self] url in
            guard let self else { return }
            _ = try await self.ensureNativePCMInCache(url: url)
        }
    }

    private func withStateLock<T>(_ body: () -> T) -> T {
        os_unfair_lock_lock(&lock)
        defer { os_unfair_lock_unlock(&lock) }
        return body()
    }

    func preparePhraseBuffers(stage: DefenseStageDefinition, phraseIndices: [Int]? = nil) async throws {
        let indices = (phraseIndices ?? Array(stage.phrases.indices)).filter {
            stage.phrases.indices.contains($0)
        }
        let missingIndices: [Int] = withStateLock {
            let sameStage = preparedStage == stage
            preparedStage = stage
            if !sameStage {
                phraseBuffersByIndex.removeAll(keepingCapacity: true)
            }
            return indices.filter { phraseBuffersByIndex[$0] == nil }
        }

        guard !missingIndices.isEmpty else { return }

        if stage.audioRegistrationMode == .singleSource {
            guard let urlString = stage.audioUrl, let url = URL(string: urlString) else {
                throw URLError(.badURL)
            }
            let decoded = try await ensureNativePCMInCache(url: url)
            withStateLock {
                for index in missingIndices where stage.phrases.indices.contains(index) {
                    phraseBuffersByIndex[index] = DefensePhraseBacking.preparePhraseBuffer(
                        decoded: decoded,
                        stage: stage,
                        phrase: stage.phrases[index]
                    )
                }
            }
            return
        }

        try await runBoundedConcurrent(items: missingIndices, maxConcurrent: 4) { [weak self] index in
            guard let self else { return }
            _ = try await self.bufferForPhrase(at: index)
        }
    }

    private func runBoundedConcurrent<Element: Sendable>(
        items: [Element],
        maxConcurrent: Int,
        operation: @escaping @Sendable (Element) async throws -> Void
    ) async throws {
        guard !items.isEmpty else { return }
        let limit = max(1, maxConcurrent)
        try await withThrowingTaskGroup(of: Void.self) { group in
            var iterator = items.makeIterator()
            for _ in 0..<min(limit, items.count) {
                if let item = iterator.next() {
                    group.addTask {
                        try await operation(item)
                    }
                }
            }
            while try await group.next() != nil {
                if let item = iterator.next() {
                    group.addTask {
                        try await operation(item)
                    }
                }
            }
        }
    }

    func start(firstUrl: URL, barCount: Int? = nil) async throws {
        let native = try await ensureNativePCMInCache(url: firstUrl)
        try await MainActor.run {
            self.synthesizedTutorialConcertMidis = nil
            self.stopPlayersAndResetPending()
            if let barCount, barCount > 0 {
                self.currentBarCount = barCount
            }
            try self.startEngine(with: native)
        }
    }

    func startPhrase(at index: Int) async throws {
        let buffer = try await bufferForPhrase(at: index)
        try await MainActor.run {
            self.synthesizedTutorialConcertMidis = nil
            self.stopPlayersAndResetPending()
            self.currentBarCount = self.barCount(for: index)
            self.audiblePhraseIndex = index
            try self.startEngine(with: buffer)
        }
    }

    func startSynthesizedTutorial(concertMidis: [Int]) async throws {
        try await MainActor.run {
            self.stop()
            self.ensureGraph()
            guard let buffer = DefenseTutorialAudio.synthesize(
                concertMidis: concertMidis,
                sampleRate: self.deckFormat?.sampleRate
            ) else {
                throw URLError(.cannotDecodeContentData)
            }
            self.synthesizedTutorialConcertMidis = concertMidis
            self.currentBarCount = DefenseTutorialConstants.audioLoopBars
            try self.startEngine(with: buffer)
        }
    }

    func scheduleSwitch(nextUrl: URL) async throws -> Int64 {
        let native = try await ensureNativePCMInCache(url: nextUrl)
        return await scheduleSwitch(buffer: native)
    }

    func scheduleSwitchPhraseIfCached(
        at index: Int,
        forceNextBar: Bool = false,
        cycleBars: Int? = nil,
        callBars: Int? = nil
    ) -> Double? {
        var scheduledSec: Double?
        let apply = { [weak self] in
            guard let self else { return }
            os_unfair_lock_lock(&self.lock)
            let cached = self.phraseBuffersByIndex[index] ?? self.resolvedPhraseBufferSyncLocked(at: index)
            os_unfair_lock_unlock(&self.lock)
            let fallbackCurrent: AVAudioPCMBuffer? = (index == self.audiblePhraseIndex)
                ? (self.activeIsA ? self.sourceBufferA : self.sourceBufferB)
                : nil
            guard let buffer = cached ?? fallbackCurrent else { return }
            self.switchScheduleToken &+= 1
            scheduledSec = self.scheduleSwitchOnMainSec(
                buffer: buffer,
                phraseIndex: index,
                forceNextBar: forceNextBar,
                cycleBars: cycleBars,
                callBars: callBars
            )
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.sync(execute: apply)
        }
        return scheduledSec
    }

    func scheduleSwitchPhraseSec(
        at index: Int,
        forceNextBar: Bool = false,
        cycleBars: Int? = nil,
        callBars: Int? = nil
    ) async throws -> Double? {
        let token = await MainActor.run {
            self.switchScheduleToken &+= 1
            return self.switchScheduleToken
        }
        let buffer = try await bufferForPhrase(at: index)
        return await MainActor.run {
            guard self.switchScheduleToken == token else { return nil }
            return self.scheduleSwitchOnMainSec(
                buffer: buffer,
                phraseIndex: index,
                forceNextBar: forceNextBar,
                cycleBars: cycleBars,
                callBars: callBars
            )
        }
    }

    func scheduleSwitchPhrase(
        at index: Int,
        forceNextBar: Bool = false,
        cycleBars: Int? = nil,
        callBars: Int? = nil
    ) async throws -> Int64 {
        guard let sec = try await scheduleSwitchPhraseSec(
            at: index,
            forceNextBar: forceNextBar,
            cycleBars: cycleBars,
            callBars: callBars
        ), sec > 0 else {
            return 0
        }
        return Int64((sec * 1_000).rounded())
    }

    func elapsedFromTransportStart() -> Double? {
        os_unfair_lock_lock(&lock)
        let pausedElapsed = pausedPlaybackElapsedSec
        os_unfair_lock_unlock(&lock)
        if let pausedElapsed {
            return pausedElapsed
        }
        return audibleElapsedSec()
    }

    func currentBarSec() -> Double {
        os_unfair_lock_lock(&lock)
        let bpmSnapshot = bpm
        let beatsSnapshot = beatsPerBar
        os_unfair_lock_unlock(&lock)
        return currentBarSeconds(fallbackBpm: bpmSnapshot, fallbackBeats: beatsSnapshot)
    }

    func currentOutputTime() -> Double {
        Self.hostTimeSec() - presentationLatency
    }

    func scheduleSwitch(buffer: AVAudioPCMBuffer) async -> Int64 {
        await MainActor.run {
            self.scheduleSwitchOnMain(buffer: buffer)
        }
    }

    func pausePlayback() {
        let apply = { [weak self] in
            guard let self else { return }
            guard self.graphReady else { return }
            os_unfair_lock_lock(&self.lock)
            let alreadyPaused = self.pausedPlaybackElapsedSec != nil
            os_unfair_lock_unlock(&self.lock)
            guard !alreadyPaused else { return }

            let now = Self.hostTimeSec()
            let elapsed = self.audibleElapsedSec(now: now)
                ?? DefenseTransport.elapsedFromTransport(
                    hostNow: now,
                    presentationLatency: self.presentationLatency,
                    transportStart: {
                        os_unfair_lock_lock(&self.lock)
                        defer { os_unfair_lock_unlock(&self.lock) }
                        return self.transportStartHostSec
                    }()
                )

            self.switchScheduleToken &+= 1
            os_unfair_lock_lock(&self.lock)
            self.pausedPlaybackElapsedSec = elapsed
            self.pauseStartedHostSec = now
            self.pausedAtHostSec = now
            if let pending = self.pendingOutgoingSwitch {
                self.pendingSwitchRemainingSec = max(0, pending.switchAtHostSec - now)
            }
            os_unfair_lock_unlock(&self.lock)

            self.cancelOutgoingStopWork()
            self.playerA.stop()
            self.playerA.reset()
            self.playerB.stop()
            self.playerB.reset()
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.sync(execute: apply)
        }
    }

    /// Restarts `phraseIndex` cleanly from bar 0 (Listen head) synchronously when its buffer is cached.
    /// Returns `false` if the phrase buffer is not yet cached (callers should follow up with `startPhrase(at:)`).
    @discardableResult
    func restartPhraseFromBeginningIfCached(at index: Int) -> Bool {
        var started = false
        let apply = { [weak self] in
            guard let self else { return }
            os_unfair_lock_lock(&self.lock)
            let cached = self.phraseBuffersByIndex[index] ?? self.resolvedPhraseBufferSyncLocked(at: index)
            os_unfair_lock_unlock(&self.lock)
            let fallbackCurrent: AVAudioPCMBuffer? = (index == self.audiblePhraseIndex)
                ? (self.activeIsA ? self.sourceBufferA : self.sourceBufferB)
                : nil
            guard let buffer = cached ?? fallbackCurrent else {
                self.switchScheduleToken &+= 1
                self.clearPendingOutgoingSwitch()
                os_unfair_lock_lock(&self.lock)
                self.pausedPlaybackElapsedSec = 0
                os_unfair_lock_unlock(&self.lock)
                return
            }
            self.synthesizedTutorialConcertMidis = nil
            self.currentBarCount = self.barCount(for: index)
            self.audiblePhraseIndex = index
            do {
                try self.startEngine(with: buffer)
                started = true
            } catch {
                started = false
            }
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.sync(execute: apply)
        }
        return started
    }

    /// Returns host-time delta spent paused (for shifting absolute host deadlines).
    @discardableResult
    func resumePlayback() -> Double {
        var pauseDeltaHostSec: Double = 0
        let apply = { [weak self] in
            guard let self else { return }
            guard self.graphReady else { return }
            os_unfair_lock_lock(&self.lock)
            let pausedElapsed = self.pausedPlaybackElapsedSec
            let pauseStarted = self.pauseStartedHostSec
            os_unfair_lock_unlock(&self.lock)
            guard pausedElapsed != nil, let pauseStarted else { return }

            pauseDeltaHostSec = max(0, Self.hostTimeSec() - pauseStarted)

            if self.needsRescheduleOnResume {
                self.rebuildActiveBuffersForResumeIfNeeded()
            }
            _ = self.resumePlaybackFromSavedOffset()

            os_unfair_lock_lock(&self.lock)
            self.pausedPlaybackElapsedSec = nil
            self.pauseStartedHostSec = nil
            self.pausedAtHostSec = nil
            self.needsRescheduleOnResume = false
            os_unfair_lock_unlock(&self.lock)
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.sync(execute: apply)
        }
        return pauseDeltaHostSec
    }

    func stop() {
        let apply = { [weak self] in
            guard let self else { return }
            self.switchScheduleToken &+= 1
            self.clearPendingOutgoingSwitch()
            if self.graphReady {
                self.playerA.stop()
                self.playerB.stop()
                if self.engine.isRunning {
                    self.engine.stop()
                }
            }
            self.bufferA = nil
            self.bufferB = nil
            self.sourceBufferA = nil
            self.sourceBufferB = nil
            self.lastSwitchAtHostSec = nil
            os_unfair_lock_lock(&self.lock)
            self.pcmDecodeGeneration &+= 1
            let pendingTasks = Array(self.pcmDecodeTasks.values)
            self.pcmDecodeTasks.removeAll()
            self.synthesizedTutorialConcertMidis = nil
            self.needsRescheduleOnResume = false
            self.transportStartHostSec = 0
            self.activePlayerStartOffsetSec = 0
            self.pausedAtHostSec = nil
            self.pausedPlaybackElapsedSec = nil
            self.pauseStartedHostSec = nil
            self.pendingOutgoingSwitch = nil
            self.pendingSwitchRemainingSec = nil
            self.playbackIntended = false
            self.needsEngineResumeOnActive = false
            os_unfair_lock_unlock(&self.lock)
            for task in pendingTasks {
                task.cancel()
            }
        }
        if Thread.isMainThread {
            apply()
        } else {
            DispatchQueue.main.sync(execute: apply)
        }
    }

    private func ensureGraph(forceRebuild: Bool = false) {
        registerLifecycleObserversIfNeeded()
        let resolved = AudioOutputFormatResolver.stereoFormat(engine: engine)
        if graphReady, !forceRebuild, let deckFormat,
           deckFormat.isEqual(resolved),
           AudioOutputFormatResolver.sampleRatesMatch(deckFormat.sampleRate, resolved.sampleRate) {
            return
        }
        let ownsMutationGuard = !isMutatingGraph
        if ownsMutationGuard {
            isMutatingGraph = true
        }
        defer {
            if ownsMutationGuard {
                isMutatingGraph = false
            }
        }
        if graphReady {
            engine.stop()
            if forceRebuild {
                engine.reset()
            }
            engine.disconnectNodeInput(engine.mainMixerNode)
            engine.detach(deckMixer)
            engine.detach(masterMixer)
            engine.detach(timePitch)
            engine.detach(playerA)
            engine.detach(playerB)
            graphReady = false
        }
        guard !graphReady else { return }
        let format = AudioOutputFormatResolver.stereoFormat(engine: engine)
        deckFormat = format

        engine.attach(deckMixer)
        engine.attach(masterMixer)
        engine.attach(timePitch)
        engine.attach(playerA)
        engine.attach(playerB)
        engine.connect(playerA, to: deckMixer, format: format)
        engine.connect(playerB, to: deckMixer, format: format)
        engine.connect(deckMixer, to: timePitch, format: format)
        engine.connect(timePitch, to: masterMixer, format: format)
        engine.connect(masterMixer, to: engine.mainMixerNode, format: nil)
        applyTimePitchSettings()
        oneFrameSilenceBuffer = nil
        _ = ensureOneFrameSilence()
        graphReady = true
    }

    private func applyTimePitchSettings() {
        let rate = desiredPlaybackRate
        timePitch.rate = rate
        timePitch.pitch = 0
        timePitch.bypass = abs(rate - 1) < 0.0001
        if graphReady, engine.isRunning {
            refreshPresentationLatency(from: activePlayer())
        }
    }

    private func effectivePresentationLatency(for player: AVAudioPlayerNode) -> TimeInterval {
        let raw = player.outputPresentationLatency
        if timePitch.bypass {
            return max(0, raw - max(0, timePitch.latency))
        }
        return max(0, raw)
    }

    private func refreshPresentationLatency(from player: AVAudioPlayerNode) {
        presentationLatency = effectivePresentationLatency(for: player)
    }

    @discardableResult
    private func ensureOneFrameSilence() -> AVAudioPCMBuffer? {
        if let oneFrameSilenceBuffer {
            return oneFrameSilenceBuffer
        }
        guard let format = deckFormat else { return nil }
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: 1) else { return nil }
        buffer.frameLength = 1
        oneFrameSilenceBuffer = buffer
        return buffer
    }

    private func bufferMatchingDeckFormat(_ buffer: AVAudioPCMBuffer) -> AVAudioPCMBuffer {
        let target = deckFormat ?? AudioOutputFormatResolver.stereoFormat(engine: engine)
        if buffer.format.isEqual(target),
           AudioOutputFormatResolver.sampleRatesMatch(buffer.format.sampleRate, target.sampleRate) {
            return buffer
        }
        return EarTrainingAudio.convertBuffer(buffer, to: target) ?? buffer
    }

    private func bufferForPhrase(at index: Int) async throws -> AVAudioPCMBuffer {
        os_unfair_lock_lock(&lock)
        let cached = phraseBuffersByIndex[index]
        let stage = preparedStage
        os_unfair_lock_unlock(&lock)
        if let cached {
            return cached
        }
        guard let stage, stage.phrases.indices.contains(index) else {
            throw URLError(.cannotDecodeContentData)
        }
        let phrase = stage.phrases[index]
        if stage.audioRegistrationMode == .singleSource {
            guard let urlString = stage.audioUrl, let url = URL(string: urlString) else {
                throw URLError(.badURL)
            }
            let decoded = try await ensureNativePCMInCache(url: url)
            let sliced = DefensePhraseBacking.preparePhraseBuffer(
                decoded: decoded,
                stage: stage,
                phrase: phrase
            )
            os_unfair_lock_lock(&lock)
            phraseBuffersByIndex[index] = sliced
            os_unfair_lock_unlock(&lock)
            return sliced
        }
        guard let url = URL(string: phrase.audioUrl) else {
            throw URLError(.badURL)
        }
        let decoded = try await ensureNativePCMInCache(url: url)
        os_unfair_lock_lock(&lock)
        phraseBuffersByIndex[index] = decoded
        os_unfair_lock_unlock(&lock)
        return decoded
    }

    private func ensureNativePCMInCache(url: URL) async throws -> AVAudioPCMBuffer {
        enum CacheLookup {
            case hit(AVAudioPCMBuffer)
            case inFlight(Task<AVAudioPCMBuffer, Error>)
            case started(Task<AVAudioPCMBuffer, Error>)
        }

        let resolution: CacheLookup = withStateLock {
            if let cached = pcmCache[url] {
                touchPcmCacheOrderLocked(url: url)
                return .hit(cached)
            }
            if let inFlight = pcmDecodeTasks[url] {
                return .inFlight(inFlight)
            }
            let generation = pcmDecodeGeneration
            let task = Task<AVAudioPCMBuffer, Error> { [weak self] in
                guard let self else { throw CancellationError() }
                do {
                    let local = try await self.cache.localFileURL(for: url)
                    let resolved = try await Task.detached(priority: .userInitiated) {
                        try Self.readNativePCM(localURL: local)
                    }.value
                    return self.withStateLock {
                        if self.pcmDecodeGeneration == generation {
                            self.storeNativePCMLocked(resolved, for: url)
                            self.pcmDecodeTasks[url] = nil
                        }
                        return self.pcmCache[url] ?? resolved
                    }
                } catch {
                    self.withStateLock {
                        if self.pcmDecodeGeneration == generation {
                            self.pcmDecodeTasks[url] = nil
                        }
                    }
                    throw error
                }
            }
            pcmDecodeTasks[url] = task
            return .started(task)
        }
        switch resolution {
        case .hit(let cached):
            return cached
        case .inFlight(let task), .started(let task):
            return try await task.value
        }
    }

    /// Call only while `lock` is held.
    private func touchPcmCacheOrderLocked(url: URL) {
        pcmCacheOrder.removeAll { $0 == url }
        pcmCacheOrder.append(url)
    }

    /// Call only while `lock` is held.
    private func storeNativePCMLocked(_ buffer: AVAudioPCMBuffer, for url: URL) {
        if pcmCache[url] == nil {
            pcmCache[url] = buffer
        }
        touchPcmCacheOrderLocked(url: url)
        while pcmCacheOrder.count > Self.maxPcmCacheEntries {
            let evicted = pcmCacheOrder.removeFirst()
            pcmCache.removeValue(forKey: evicted)
        }
    }

    private static func readNativePCM(localURL: URL) throws -> AVAudioPCMBuffer {
        let file = try AVAudioFile(forReading: localURL)
        let format = file.processingFormat
        let frameCount = AVAudioFrameCount(file.length)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: frameCount) else {
            throw URLError(.cannotDecodeContentData)
        }
        try file.read(into: buffer)
        guard buffer.frameLength > 0 else {
            throw URLError(.cannotDecodeContentData)
        }
        #if DEBUG
        if QAHarness.isActive {
            QAHarness.shared.incrementAudioLoadCount()
        }
        #endif
        return buffer
    }

    private func startEngine(with buffer: AVAudioPCMBuffer) throws {
        // engine.start() reconfigures the audio session synchronously. Without this guard,
        // that callback restarts the paused playhead and the Listen/Play clock is then reset
        // on top of it, so the call melody arrives a bar late.
        let ownsMutationGuard = !isMutatingGraph
        if ownsMutationGuard {
            isMutatingGraph = true
        }
        defer {
            if ownsMutationGuard {
                isMutatingGraph = false
            }
        }

        ensureGraph()
        stopPlayersAndResetPending()
        clearPendingOutgoingSwitch()
        lastSwitchAtHostSec = nil
        switchScheduleToken &+= 1
        os_unfair_lock_lock(&lock)
        pausedPlaybackElapsedSec = nil
        pauseStartedHostSec = nil
        pausedAtHostSec = nil
        needsRescheduleOnResume = false
        transportStartHostSec = 0
        activePlayerStartOffsetSec = 0
        os_unfair_lock_unlock(&lock)
        activeIsA = true
        let outputBuffer = bufferMatchingDeckFormat(buffer)
        sourceBufferA = buffer
        sourceBufferB = nil
        bufferA = outputBuffer
        bufferB = nil
        applyMasterMixerVolume()
        applyTimePitchSettings()
        guard AppAudioSession.shared.canStartAudioEngine else {
            playbackIntended = true
            needsEngineResumeOnActive = true
            return
        }
        if !engine.isRunning {
            engine.prepare()
            try engine.start()
        }
        needsEngineResumeOnActive = false

        playerA.stop()
        playerA.reset()
        playerA.scheduleBuffer(outputBuffer, at: nil, options: [.loops])
        refreshPresentationLatency(from: playerA)
        let transportStart = Self.hostTimeSec() + Self.startLeadSec
        let when = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: transportStart))
        playerA.play(at: when)
        playbackIntended = true
        os_unfair_lock_lock(&lock)
        transportStartHostSec = transportStart
        os_unfair_lock_unlock(&lock)
    }

    private func scheduleSwitchOnMain(
        buffer: AVAudioPCMBuffer,
        phraseIndex: Int? = nil,
        forceNextBar: Bool = false,
        cycleBars: Int? = nil,
        callBars: Int? = nil
    ) -> Int64 {
        guard let sec = scheduleSwitchOnMainSec(
            buffer: buffer,
            phraseIndex: phraseIndex,
            forceNextBar: forceNextBar,
            cycleBars: cycleBars,
            callBars: callBars
        ), sec > 0 else {
            return 0
        }
        return Int64((sec * 1_000).rounded())
    }

    private func scheduleSwitchOnMainSec(
        buffer: AVAudioPCMBuffer,
        phraseIndex: Int? = nil,
        forceNextBar: Bool = false,
        cycleBars: Int? = nil,
        callBars: Int? = nil
    ) -> Double? {
        os_unfair_lock_lock(&lock)
        let isPaused = pausedPlaybackElapsedSec != nil || pausedAtHostSec != nil
        let bpmSnapshot = bpm
        let beatsSnapshot = beatsPerBar
        let transportStart = transportStartHostSec
        let startOffsetSec = activePlayerStartOffsetSec
        os_unfair_lock_unlock(&lock)
        guard !isPaused else { return nil }

        clearPendingOutgoingSwitch()

        let now = Self.hostTimeSec()
        let barSec = currentBarSeconds(fallbackBpm: bpmSnapshot, fallbackBeats: beatsSnapshot)
        let beatSec = barSec / Double(max(1, beatsSnapshot))
        let outgoing = activeIsA ? playerA : playerB
        let outputBuffer = bufferMatchingDeckFormat(buffer)
        let incoming = activeIsA ? playerB : playerA
        if activeIsA {
            sourceBufferB = buffer
            bufferB = outputBuffer
        } else {
            sourceBufferA = buffer
            bufferA = outputBuffer
        }
        incoming.stop()
        incoming.reset()

        if forceNextBar, let outgoingBuffer = activeIsA ? bufferA : bufferB,
           let switchAtHostSec = scheduleSampleExactBarPhraseSwitchSec(
            outputBuffer: outputBuffer,
            outgoingBuffer: outgoingBuffer,
            incoming: incoming,
            outgoing: outgoing,
            phraseIndex: phraseIndex,
            startOffsetSec: startOffsetSec,
            cycleBars: cycleBars,
            callBars: callBars
           ) {
            return switchAtHostSec
        }

        let effectiveTransportStart: Double
        if let renderStart = renderClockTransportStart(for: outgoing, startOffsetSec: startOffsetSec) {
            effectiveTransportStart = renderStart
        } else if transportStart > 0 {
            effectiveTransportStart = transportStart
        } else {
            effectiveTransportStart = now
        }
        let plan: DefenseSwitchPlan
        if forceNextBar {
            if let cycleBars, let callBars, cycleBars > 0, callBars > 0 {
                plan = DefenseTransport.planCallResponsePhraseSwitch(
                    now: now,
                    transportStart: effectiveTransportStart,
                    barSec: barSec,
                    cycleBars: cycleBars,
                    callBars: callBars,
                    minLeadSec: Self.barSwitchMinLeadSec
                )
            } else {
                let switchAt = DefenseTransport.planNextBarSwitch(
                    now: now,
                    transportStart: effectiveTransportStart,
                    barSec: barSec,
                    minLeadSec: Self.barSwitchMinLeadSec
                )
                plan = DefenseSwitchPlan(switchAt: switchAt, immediate: false, cutAt: switchAt)
            }
        } else {
            plan = DefenseTransport.planSwitch(
                now: now,
                transportStart: effectiveTransportStart,
                cutIntervalSec: barSec,
                beatSec: beatSec
            )
        }
        var switchAt = plan.switchAt

        let playbackWhen: AVAudioTime
        if plan.immediate && !forceNextBar {
            switchAt = max(now + Self.scheduleMinQuantumSec, switchAt)
            playbackWhen = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: switchAt))
            let rate = max(0.1, Double(timePitch.rate))
            let overshootSec = max(0, switchAt - plan.cutAt)
            scheduleLoopFromOffset(
                buffer: outputBuffer,
                player: incoming,
                at: nil,
                offsetSec: overshootSec,
                playbackRate: rate
            )
        } else if plan.immediate {
            // Call-and-response phrase advance: start the next phrase at its call head now,
            // instead of waiting through the same phrase's call.
            switchAt = max(now + Self.scheduleMinQuantumSec, switchAt)
            playbackWhen = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: switchAt))
            incoming.scheduleBuffer(outputBuffer, at: nil, options: [.loops])
        } else {
            playbackWhen = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: switchAt))
            incoming.scheduleBuffer(outputBuffer, at: nil, options: [.loops])
        }
        incoming.play(at: playbackWhen)
        let startsAtPhraseHead = forceNextBar
        let overshootSec = plan.immediate && !startsAtPhraseHead ? max(0, switchAt - plan.cutAt) : 0
        scheduleOutgoingStop(
            outgoing: outgoing,
            atHostSec: switchAt,
            transportStartAfter: startsAtPhraseHead ? switchAt : plan.cutAt,
            phraseIndex: phraseIndex,
            immediate: plan.immediate && !startsAtPhraseHead,
            overshootSec: overshootSec
        )

        return switchAt
    }

    private func renderClockTransportStart(
        for player: AVAudioPlayerNode,
        startOffsetSec: Double
    ) -> Double? {
        guard let nodeTime = player.lastRenderTime,
              let playerTime = player.playerTime(forNodeTime: nodeTime),
              playerTime.sampleTime >= 0 else {
            return nil
        }
        let rate = playbackRateFactor()
        let renderedSec = Double(playerTime.sampleTime) / (playerTime.sampleRate * rate)
        let nodeHostSec = AVAudioTime.seconds(forHostTime: nodeTime.hostTime)
        return nodeHostSec - (startOffsetSec + renderedSec)
    }

    private func scheduleSampleExactBarPhraseSwitchSec(
        outputBuffer: AVAudioPCMBuffer,
        outgoingBuffer: AVAudioPCMBuffer,
        incoming: AVAudioPlayerNode,
        outgoing: AVAudioPlayerNode,
        phraseIndex: Int?,
        startOffsetSec: Double,
        cycleBars: Int?,
        callBars: Int?
    ) -> Double? {
        guard let nodeTime = outgoing.lastRenderTime,
              let playerTime = outgoing.playerTime(forNodeTime: nodeTime),
              playerTime.sampleTime >= 0 else {
            return nil
        }
        let sampleRate = playerTime.sampleRate
        guard sampleRate > 0, outgoingBuffer.frameLength > 0 else { return nil }

        let barFrames = Int64(outgoingBuffer.frameLength) / Int64(max(1, currentBarCount))
        guard barFrames > 0 else { return nil }

        let rate = playbackRateFactor()
        let hostNow = Self.hostTimeSec()
        let nodeHostSec = AVAudioTime.seconds(forHostTime: nodeTime.hostTime)
        let hostLagSec = max(0, min(0.1, hostNow - nodeHostSec))
        let hostLagFrames = Int64((hostLagSec * sampleRate * rate).rounded())
        let effectiveCurrentSample = playerTime.sampleTime + hostLagFrames
        let startOffsetFrames = Int64((startOffsetSec * sampleRate * rate).rounded())
        let minLeadFrames = Int64((sampleRate * Self.barSwitchMinLeadSec).rounded())
        let targetSample: Int64
        if let cycleBars, let callBars, cycleBars > 0, callBars > 0 {
            let planned = DefenseTransport.callResponsePhraseSwitchPlayerSample(
                currentPlayerSample: effectiveCurrentSample,
                startOffsetFrames: startOffsetFrames,
                barFrames: barFrames,
                cycleBars: cycleBars,
                callBars: callBars,
                minLeadFrames: minLeadFrames
            )
            if planned.immediate {
                let quantum = max(Int64(1), minLeadFrames)
                targetSample = effectiveCurrentSample + quantum
            } else {
                targetSample = planned.playerSample
            }
        } else {
            targetSample = DefenseTransport.nextBarTargetPlayerSample(
                currentPlayerSample: effectiveCurrentSample,
                startOffsetFrames: startOffsetFrames,
                barFrames: barFrames,
                minLeadFrames: minLeadFrames
            )
        }

        let targetPlayerTime = AVAudioTime(sampleTime: targetSample, atRate: sampleRate)
        guard let switchNodeTime = outgoing.nodeTime(forPlayerTime: targetPlayerTime) else {
            return nil
        }
        guard let silence = ensureOneFrameSilence() else { return nil }

        outgoing.scheduleBuffer(silence, at: targetPlayerTime, options: [.interrupts])
        incoming.scheduleBuffer(outputBuffer, at: nil, options: [.loops])
        incoming.play(at: switchNodeTime)

        let switchAtHostSec = AVAudioTime.seconds(forHostTime: switchNodeTime.hostTime)
        scheduleOutgoingStop(
            outgoing: outgoing,
            atHostSec: switchAtHostSec,
            transportStartAfter: switchAtHostSec,
            phraseIndex: phraseIndex,
            immediate: false,
            overshootSec: 0,
            cleanupAtHostSec: switchAtHostSec + Self.barSwitchMinLeadSec
        )

        return switchAtHostSec
    }

    private func cancelOutgoingStopWork() {
        outgoingStopWorkItem?.cancel()
        outgoingStopWorkItem = nil
    }

    private func clearPendingOutgoingSwitch() {
        cancelOutgoingStopWork()
        pendingOutgoingSwitch = nil
        pendingSwitchRemainingSec = nil
    }

    private func rebuildActiveBuffersForResumeIfNeeded() {
        if let nativeA = sourceBufferA {
            bufferA = bufferMatchingDeckFormat(nativeA)
        }
        if let nativeB = sourceBufferB {
            bufferB = bufferMatchingDeckFormat(nativeB)
        }
    }

    @discardableResult
    private func resumePlaybackFromSavedOffset() -> Bool {
        os_unfair_lock_lock(&lock)
        let pausedElapsed = pausedPlaybackElapsedSec ?? 0
        let pending = pendingOutgoingSwitch
        let switchRemaining = pendingSwitchRemainingSec
        os_unfair_lock_unlock(&lock)

        guard AppAudioSession.shared.canStartAudioEngine else {
            needsEngineResumeOnActive = true
            return false
        }
        needsEngineResumeOnActive = false

        guard let activeBuffer = activeIsA ? bufferA : bufferB else { return false }

        playerA.stop()
        playerA.reset()
        playerB.stop()
        playerB.reset()

        if !engine.isRunning {
            engine.prepare()
            do {
                try engine.start()
            } catch {
                if AppAudioSession.isCannotStartPlayingError(error) {
                    needsEngineResumeOnActive = true
                }
                return false
            }
        }
        applyMasterMixerVolume()
        applyTimePitchSettings()

        let resumeAt = Self.hostTimeSec() + Self.reconfigureLeadSec
        let when = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: resumeAt))
        let active = activeIsA ? playerA : playerB
        scheduleLoopFromOffset(
            buffer: activeBuffer,
            player: active,
            at: nil,
            offsetSec: pausedElapsed,
            playbackRate: Double(desiredPlaybackRate)
        )
        active.play(at: when)
        refreshPresentationLatency(from: active)

        os_unfair_lock_lock(&lock)
        transportStartHostSec = DefenseTransport.transportStartForResume(
            resumeAt: resumeAt,
            pausedElapsedSec: pausedElapsed
        )
        activePlayerStartOffsetSec = pausedElapsed
        os_unfair_lock_unlock(&lock)

        if let pending, let switchRemaining {
            let effectiveRemaining = max(Self.scheduleMinQuantumSec, switchRemaining)
            let newSwitchAt = resumeAt + effectiveRemaining
            let cutOffset = pending.switchAtHostSec - pending.transportStartAfterHostSec
            let newCutAt = newSwitchAt - cutOffset
            let incoming = activeIsA ? playerB : playerA
            let outgoing = active
            guard let incomingBuffer = activeIsA ? bufferB : bufferA else {
                clearPendingOutgoingSwitch()
                return true
            }

            incoming.stop()
            incoming.reset()
            let playbackWhen = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: newSwitchAt))
            if pending.immediate {
                scheduleLoopFromOffset(
                    buffer: incomingBuffer,
                    player: incoming,
                    at: nil,
                    offsetSec: pending.overshootSec,
                    playbackRate: Double(desiredPlaybackRate)
                )
            } else {
                incoming.scheduleBuffer(incomingBuffer, at: nil, options: [.loops])
            }
            incoming.play(at: playbackWhen)
            pendingSwitchRemainingSec = nil
            scheduleOutgoingStop(
                outgoing: outgoing,
                atHostSec: newSwitchAt,
                transportStartAfter: newCutAt,
                phraseIndex: pending.phraseIndex,
                immediate: pending.immediate,
                overshootSec: pending.overshootSec
            )
        } else {
            clearPendingOutgoingSwitch()
        }
        return true
    }

    private func scheduleOutgoingStop(
        outgoing: AVAudioPlayerNode,
        atHostSec: Double,
        transportStartAfter: Double,
        phraseIndex: Int?,
        immediate: Bool,
        overshootSec: Double,
        cleanupAtHostSec: Double? = nil
    ) {
        cancelOutgoingStopWork()
        pendingOutgoingSwitch = PendingOutgoingSwitch(
            switchAtHostSec: atHostSec,
            transportStartAfterHostSec: transportStartAfter,
            phraseIndex: phraseIndex,
            immediate: immediate,
            overshootSec: overshootSec
        )
        let runAt = cleanupAtHostSec ?? atHostSec
        let delay = max(0, runAt - Self.hostTimeSec())
        let item = DispatchWorkItem { [weak self] in
            guard let self else { return }
            os_unfair_lock_lock(&self.lock)
            let isPaused = self.pausedPlaybackElapsedSec != nil || self.pausedAtHostSec != nil
            os_unfair_lock_unlock(&self.lock)
            guard !isPaused else { return }
            outgoing.stop()
            outgoing.reset()
            if self.activeIsA {
                self.bufferA = nil
                self.sourceBufferA = nil
            } else {
                self.bufferB = nil
                self.sourceBufferB = nil
            }
            self.activeIsA.toggle()
            if let phraseIndex {
                self.currentBarCount = self.barCount(for: phraseIndex)
                self.audiblePhraseIndex = phraseIndex
            }
            os_unfair_lock_lock(&self.lock)
            self.transportStartHostSec = transportStartAfter
            self.activePlayerStartOffsetSec = immediate ? overshootSec : 0
            os_unfair_lock_unlock(&self.lock)
            self.pendingOutgoingSwitch = nil
            self.pendingSwitchRemainingSec = nil
            self.lastSwitchAtHostSec = atHostSec
            self.didSwitchGeneration &+= 1
        }
        outgoingStopWorkItem = item
        DispatchQueue.main.asyncAfter(deadline: .now() + delay, execute: item)
    }

    private func scheduleLoopFromOffset(
        buffer: AVAudioPCMBuffer,
        player: AVAudioPlayerNode,
        at when: AVAudioTime?,
        offsetSec: Double,
        playbackRate: Double
    ) {
        let sampleRate = buffer.format.sampleRate
        guard sampleRate > 0, buffer.frameLength > 0 else {
            player.scheduleBuffer(buffer, at: when, options: [.loops])
            return
        }
        let loopDur = Double(buffer.frameLength) / sampleRate / playbackRate
        guard loopDur > 0 else {
            player.scheduleBuffer(buffer, at: when, options: [.loops])
            return
        }
        let wrappedOffset = offsetSec.truncatingRemainder(dividingBy: loopDur)
        let startFrame = AVAudioFramePosition((wrappedOffset * sampleRate * playbackRate).rounded())
        let safeStart = max(0, min(startFrame, AVAudioFramePosition(buffer.frameLength) - 1))
        let tailCount = AVAudioFrameCount(max(0, Int(buffer.frameLength) - Int(safeStart)))
        if tailCount > 0,
           let tailBuffer = DefensePhraseBacking.slicePCMBuffer(
               buffer,
               startingFrame: safeStart,
               frameCount: tailCount
           ) {
            player.scheduleBuffer(tailBuffer, at: when, options: [])
            player.scheduleBuffer(buffer, at: nil, options: [.loops])
        } else {
            player.scheduleBuffer(buffer, at: when, options: [.loops])
        }
    }

    private func runOnMain(_ block: @escaping () -> Void) {
        if Thread.isMainThread {
            block()
        } else {
            DispatchQueue.main.async(execute: block)
        }
    }

    private func currentBarSeconds(fallbackBpm: Double, fallbackBeats: Int) -> Double {
        let currentBuffer = activeIsA ? bufferA : bufferB
        if let currentBuffer, currentBuffer.format.sampleRate > 0, currentBuffer.frameLength > 0 {
            let rate = max(0.1, Double(timePitch.rate))
            let loopDur = Double(currentBuffer.frameLength) / currentBuffer.format.sampleRate / rate
            return DefenseTransport.barSecondsFromLoop(
                loopStartSec: 0,
                loopEndSec: loopDur,
                barCount: currentBarCount
            )
        }
        return DefenseTransport.barSeconds(bpm: fallbackBpm, beatsPerBar: fallbackBeats)
    }

    private func barCount(for index: Int) -> Int {
        os_unfair_lock_lock(&lock)
        let stage = preparedStage
        os_unfair_lock_unlock(&lock)
        if let stage, let audioLoopBars = stage.audioLoopBars, audioLoopBars > 0 {
            return audioLoopBars
        }
        guard let stage, stage.phrases.indices.contains(index) else {
            return max(1, stage?.phraseBars ?? 4)
        }
        return DefensePhraseBacking.barCount(stage: stage, phrase: stage.phrases[index])
    }

    private func stopPlayersAndResetPending() {
        cancelOutgoingStopWork()
        playerA.stop()
        playerB.stop()
        playerA.reset()
        playerB.reset()
        bufferA = nil
        bufferB = nil
        sourceBufferA = nil
        sourceBufferB = nil
    }

    func beatInLoop() -> Double? {
        os_unfair_lock_lock(&lock)
        let bpmSnapshot = bpm
        let beatsSnapshot = beatsPerBar
        os_unfair_lock_unlock(&lock)

        guard engine.isRunning else { return nil }
        guard let elapsed = audibleElapsedSec(), elapsed >= 0 else { return nil }
        let barSec = currentBarSeconds(fallbackBpm: bpmSnapshot, fallbackBeats: beatsSnapshot)
        let loopDuration = barSec * Double(currentBarCount)
        return elapsed.truncatingRemainder(dividingBy: loopDuration) / barSec * Double(beatsSnapshot)
    }

    private func activePlayer() -> AVAudioPlayerNode {
        activeIsA ? playerA : playerB
    }

    private func playbackRateFactor() -> Double {
        max(0.1, Double(timePitch.rate))
    }

    /// Phrase-loop audible position (nil when not running / unknown).
    private func audibleElapsedSec(now: Double? = nil) -> Double? {
        os_unfair_lock_lock(&lock)
        let startOffset = activePlayerStartOffsetSec
        let transportStart = transportStartHostSec
        os_unfair_lock_unlock(&lock)

        guard graphReady, engine.isRunning else { return nil }

        let hostNow = now ?? Self.hostTimeSec()
        let player = activePlayer()
        guard player.isPlaying || transportStart > 0 else {
            return transportStart > 0 ? startOffset : nil
        }

        guard let nodeTime = player.lastRenderTime,
              let playerTime = player.playerTime(forNodeTime: nodeTime) else {
            if transportStart > 0 {
                return DefenseTransport.elapsedFromTransport(
                    hostNow: hostNow,
                    presentationLatency: presentationLatency,
                    transportStart: transportStart
                )
            }
            return startOffset
        }

        let nodeHostSec = AVAudioTime.seconds(forHostTime: nodeTime.hostTime)
        let hostDelta = hostNow - nodeHostSec
        return DefenseTransport.elapsedFromPlayerSample(
            sampleTime: playerTime.sampleTime,
            sampleRate: playerTime.sampleRate,
            playbackRate: playbackRateFactor(),
            startOffsetSec: startOffset,
            hostDeltaSec: hostDelta,
            presentationLatency: presentationLatency
        )
    }

    /// Call only while `lock` is held.
    private func resolvedPhraseBufferSyncLocked(at index: Int) -> AVAudioPCMBuffer? {
        if let cached = phraseBuffersByIndex[index] {
            return cached
        }
        guard let stage = preparedStage, stage.phrases.indices.contains(index) else {
            return nil
        }
        let phrase = stage.phrases[index]
        if stage.audioRegistrationMode == .singleSource {
            guard let urlString = stage.audioUrl, let url = URL(string: urlString),
                  let decoded = pcmCache[url] else {
                return nil
            }
            let sliced = DefensePhraseBacking.preparePhraseBuffer(
                decoded: decoded,
                stage: stage,
                phrase: phrase
            )
            phraseBuffersByIndex[index] = sliced
            return sliced
        }
        guard let url = URL(string: phrase.audioUrl), let decoded = pcmCache[url] else {
            return nil
        }
        phraseBuffersByIndex[index] = decoded
        return decoded
    }

    private static func hostTimeSec() -> Double {
        AVAudioTime.seconds(forHostTime: mach_absolute_time())
    }

    private func registerLifecycleObserversIfNeeded() {
        guard !lifecycleObserversRegistered else { return }
        lifecycleObserversRegistered = true
        let center = NotificationCenter.default
        appAudioSessionObserver = center.addObserver(
            forName: AppAudioSession.didReconfigureNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.handleSharedAudioSessionReconfigure()
        }
        engineConfigObserver = center.addObserver(
            forName: .AVAudioEngineConfigurationChange,
            object: engine,
            queue: .main
        ) { [weak self] _ in
            self?.handleEngineConfigurationChange()
        }
        voicePolicyObserver = center.addObserver(
            forName: VoiceSpeakerBleedCoordinator.policyDidChangeNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.applyMasterMixerVolume()
        }
        didBecomeActiveObserver = center.addObserver(
            forName: UIApplication.didBecomeActiveNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            guard let self else { return }
            guard self.needsEngineResumeOnActive || (self.playbackIntended && !self.engine.isRunning) else { return }
            self.restartEngineIfNeeded()
        }
        memoryWarningObserver = center.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            self?.handleMemoryWarning()
        }
    }

    private func handleMemoryWarning() {
        os_unfair_lock_lock(&lock)
        if !playbackIntended {
            pcmCache.removeAll(keepingCapacity: false)
            pcmCacheOrder.removeAll(keepingCapacity: false)
            phraseBuffersByIndex.removeAll(keepingCapacity: false)
            preparedStage = nil
        }
        os_unfair_lock_unlock(&lock)
    }

    private func handleEngineConfigurationChange() {
        guard !isMutatingGraph else { return }
        restartEngineIfNeeded()
    }

    private func handleSharedAudioSessionReconfigure() {
        runOnMain { [weak self] in
            guard let self else { return }
            self.ensureGraph()
            self.restartEngineIfNeeded()
        }
    }

    private func restartEngineIfNeeded() {
        guard !isMutatingGraph else { return }
        guard graphReady || playbackIntended else { return }
        isMutatingGraph = true
        defer { isMutatingGraph = false }

        os_unfair_lock_lock(&lock)
        let frozenElapsed = pausedPlaybackElapsedSec
        let pausedAt = pausedAtHostSec
        let transportStart = transportStartHostSec
        os_unfair_lock_unlock(&lock)

        let snapshotNow = Self.hostTimeSec()
        let elapsedSnapshot: Double
        if let frozenElapsed {
            elapsedSnapshot = frozenElapsed
        } else if transportStart > 0 {
            elapsedSnapshot = DefenseTransport.elapsedFromTransport(
                hostNow: snapshotNow,
                presentationLatency: presentationLatency,
                transportStart: transportStart
            )
        } else {
            elapsedSnapshot = 0
        }

        let shouldResume = playbackIntended
        if frozenElapsed == nil {
            clearPendingOutgoingSwitch()
        } else {
            cancelOutgoingStopWork()
        }

        if engine.isRunning {
            engine.stop()
        }
        ensureGraph(forceRebuild: true)

        let rebuiltOutput: AVAudioPCMBuffer?
        let rebuiltSource: AVAudioPCMBuffer?
        if let midis = synthesizedTutorialConcertMidis,
           let synthesized = DefenseTutorialAudio.synthesize(
               concertMidis: midis,
               sampleRate: deckFormat?.sampleRate
           ) {
            rebuiltSource = synthesized
            rebuiltOutput = synthesized
        } else if let nativeSource = activeIsA ? sourceBufferA : sourceBufferB {
            rebuiltSource = nativeSource
            rebuiltOutput = bufferMatchingDeckFormat(nativeSource)
        } else {
            rebuiltSource = nil
            rebuiltOutput = nil
        }

        if let rebuiltOutput {
            if activeIsA {
                bufferA = rebuiltOutput
                sourceBufferA = rebuiltSource
                if pausedAt == nil || pendingOutgoingSwitch == nil {
                    bufferB = nil
                    sourceBufferB = nil
                } else if let pendingNative = sourceBufferB {
                    bufferB = bufferMatchingDeckFormat(pendingNative)
                }
            } else {
                bufferB = rebuiltOutput
                sourceBufferB = rebuiltSource
                if pausedAt == nil || pendingOutgoingSwitch == nil {
                    bufferA = nil
                    sourceBufferA = nil
                } else if let pendingNative = sourceBufferA {
                    bufferA = bufferMatchingDeckFormat(pendingNative)
                }
            }
        }

        if pausedAt != nil {
            needsRescheduleOnResume = true
            return
        }

        guard AppAudioSession.shared.canStartAudioEngine else {
            if shouldResume {
                needsEngineResumeOnActive = true
            }
            return
        }
        needsEngineResumeOnActive = false
        needsRescheduleOnResume = false

        guard shouldResume, let buffer = activeIsA ? bufferA : bufferB else { return }

        engine.prepare()
        do {
            try engine.start()
        } catch {
            if AppAudioSession.isCannotStartPlayingError(error) {
                needsEngineResumeOnActive = true
            }
            return
        }
        applyMasterMixerVolume()
        applyTimePitchSettings()

        let active = activeIsA ? playerA : playerB
        let inactive = activeIsA ? playerB : playerA
        inactive.stop()
        inactive.reset()
        active.stop()
        active.reset()

        let resumeAt = Self.hostTimeSec() + Self.reconfigureLeadSec
        let when = AVAudioTime(hostTime: AVAudioTime.hostTime(forSeconds: resumeAt))
        let targetElapsed = elapsedSnapshot + max(0, resumeAt - snapshotNow)
        scheduleLoopFromOffset(
            buffer: buffer,
            player: active,
            at: nil,
            offsetSec: targetElapsed,
            playbackRate: Double(desiredPlaybackRate)
        )
        active.play(at: when)
        refreshPresentationLatency(from: active)
        os_unfair_lock_lock(&lock)
        transportStartHostSec = resumeAt - targetElapsed
        activePlayerStartOffsetSec = targetElapsed
        os_unfair_lock_unlock(&lock)
    }

    private func applyMasterMixerVolume() {
        os_unfair_lock_lock(&lock)
        let volume = userVolume
        let ducking = voiceInputDucking
        os_unfair_lock_unlock(&lock)
        var output = Self.masterHeadroomGain * volume
        if ducking {
            output *= VoiceSpeakerBleedCoordinator.shared.snapshot().duckFactor
        }
        masterMixer.outputVolume = output
    }

    #if DEBUG
    var qaIsPlaying: Bool {
        guard graphReady else { return false }
        os_unfair_lock_lock(&lock)
        let isPaused = pausedPlaybackElapsedSec != nil || pausedAtHostSec != nil
        let intended = playbackIntended
        os_unfair_lock_unlock(&lock)
        guard intended, !isPaused else { return false }
        return engine.isRunning && (playerA.isPlaying || playerB.isPlaying)
    }
    #endif
}
