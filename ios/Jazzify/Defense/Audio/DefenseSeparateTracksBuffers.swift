import AVFoundation
import Foundation
import UIKit

enum DefenseSeparateTracksBuffers {
    private static let cacheLock = NSLock()
    private static var nextSetId = 1
    private static let maxCachedStages = 3
    private static let maxCachedPreparedSets = 2

    private struct NativeSourceCacheKey: Hashable {
        let bgmUrl: String
        let melodyUrl: String
    }

    private struct PreparedSetCacheKey: Hashable {
        let stageId: String
        let bgmUrl: String
        let melodyUrl: String
        let speedPercent: Int
        let roundedSampleRate: Int
        let bpmBits: UInt64
        let beatsPerBar: Int
        let phraseBars: Int
        let progressionBars: Int
        let phraseCount: Int

        init(
            stage: DefenseStageDefinition,
            bgmUrl: String,
            melodyUrl: String,
            speedRatio: Double,
            sampleRate: Double
        ) {
            self.stageId = stage.id
            self.bgmUrl = bgmUrl
            self.melodyUrl = melodyUrl
            self.speedPercent = Int((speedRatio * 100).rounded())
            self.roundedSampleRate = Int(sampleRate.rounded())
            self.bpmBits = stage.bpm.bitPattern
            self.beatsPerBar = stage.beatsPerBar
            self.phraseBars = stage.phraseBars
            self.progressionBars = stage.progressionBars ?? stage.phraseBars
            self.phraseCount = stage.phrases.count
        }
    }

    private struct NativePCM {
        let buffer: AVAudioPCMBuffer
        let sampleRate: Double
    }

    private static var nativeSourceCache: [NativeSourceCacheKey: (bgm: NativePCM, melody: NativePCM)] = [:]
    private static var nativeSourceCacheOrder: [NativeSourceCacheKey] = []
    private static var preparedSetCache: [PreparedSetCacheKey: DefenseSeparateTracksPreparedSet] = [:]
    private static var preparedSetCacheOrder: [PreparedSetCacheKey] = []
    private static var memoryWarningObserver: NSObjectProtocol?

    static func prewarm(stage: DefenseStageDefinition, speedRatio: Double = 1.0) async {
        guard stage.audioRegistrationMode == .sharedProgressionSeparateTracks else { return }
        let sessionRate = AVAudioSession.sharedInstance().sampleRate
        let rate = (sessionRate.isFinite && sessionRate > 0)
            ? sessionRate
            : AudioOutputFormatResolver.fallbackSampleRate
        let task = Task.detached(priority: .utility) {
            _ = try? await prepare(stage: stage, speedRatio: speedRatio, sampleRate: rate)
        }
        await withTaskCancellationHandler {
            await task.value
        } onCancel: {
            task.cancel()
        }
    }

    static func prepare(
        stage: DefenseStageDefinition,
        speedRatio: Double,
        sampleRate: Double
    ) async throws -> DefenseSeparateTracksPreparedSet {
        try await resolvePreparedSet(
            stage: stage,
            speedRatio: speedRatio,
            sampleRate: sampleRate
        )
    }

    /// セッション sampleRate 遷移後、キャッシュ済み native PCM から新レートへ再構築する。
    static func reconvert(
        preparedSet: DefenseSeparateTracksPreparedSet,
        stage: DefenseStageDefinition,
        speedRatio: Double,
        newSampleRate: Double
    ) async throws -> DefenseSeparateTracksPreparedSet {
        guard !AudioOutputFormatResolver.sampleRatesMatch(newSampleRate, preparedSet.grid.sampleRate) else {
            return preparedSet
        }
        return try await resolvePreparedSet(
            stage: stage,
            speedRatio: speedRatio,
            sampleRate: newSampleRate
        )
    }

    private static func resolvePreparedSet(
        stage: DefenseStageDefinition,
        speedRatio: Double,
        sampleRate: Double
    ) async throws -> DefenseSeparateTracksPreparedSet {
        guard stage.audioRegistrationMode == .sharedProgressionSeparateTracks,
              let bgmUrlString = stage.audioUrl,
              let melodyUrlString = stage.melodyAudioUrl,
              let bgmUrl = URL(string: bgmUrlString),
              let melodyUrl = URL(string: melodyUrlString) else {
            throw DefenseSeparateTracksAudioError.invalidMode
        }

        registerMemoryWarningObserverIfNeeded()

        let preparedKey = PreparedSetCacheKey(
            stage: stage,
            bgmUrl: bgmUrlString,
            melodyUrl: melodyUrlString,
            speedRatio: speedRatio,
            sampleRate: sampleRate
        )
        if let cached = cachedPreparedSet(for: preparedKey) {
            return cached
        }

        let cacheKey = NativeSourceCacheKey(bgmUrl: bgmUrlString, melodyUrl: melodyUrlString)
        let cache = RemoteAudioFileCache(subdirectory: "defense-separate-tracks")

        let (nativeBgm, nativeMelody) = try await loadOrGetCachedNativePair(
            cacheKey: cacheKey,
            bgmUrl: bgmUrl,
            melodyUrl: melodyUrl,
            cache: cache
        )

        let prepared = try await buildPreparedSet(
            stage: stage,
            speedRatio: speedRatio,
            sampleRate: sampleRate,
            nativeBgm: nativeBgm,
            nativeMelody: nativeMelody
        )
        storePreparedSet(prepared, for: preparedKey)
        return prepared
    }

    private static func cachedPreparedSet(for key: PreparedSetCacheKey) -> DefenseSeparateTracksPreparedSet? {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        guard let hit = preparedSetCache[key] else { return nil }
        preparedSetCacheOrder.removeAll { $0 == key }
        preparedSetCacheOrder.append(key)
        return hit
    }

    private static func storePreparedSet(_ set: DefenseSeparateTracksPreparedSet, for key: PreparedSetCacheKey) {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        preparedSetCache[key] = set
        preparedSetCacheOrder.removeAll { $0 == key }
        preparedSetCacheOrder.append(key)
        while preparedSetCacheOrder.count > maxCachedPreparedSets {
            let evicted = preparedSetCacheOrder.removeFirst()
            preparedSetCache.removeValue(forKey: evicted)
        }
    }

    private static func registerMemoryWarningObserverIfNeeded() {
        cacheLock.lock()
        defer { cacheLock.unlock() }
        guard memoryWarningObserver == nil else { return }
        memoryWarningObserver = NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: nil
        ) { _ in
            clearNativeSourceCache()
        }
    }

    static func clearNativeSourceCache() {
        cacheLock.lock()
        nativeSourceCache.removeAll(keepingCapacity: false)
        nativeSourceCacheOrder.removeAll(keepingCapacity: false)
        preparedSetCache.removeAll(keepingCapacity: false)
        preparedSetCacheOrder.removeAll(keepingCapacity: false)
        cacheLock.unlock()
    }

    private static func loadOrGetCachedNativePair(
        cacheKey: NativeSourceCacheKey,
        bgmUrl: URL,
        melodyUrl: URL,
        cache: RemoteAudioFileCache
    ) async throws -> (bgm: NativePCM, melody: NativePCM) {
        registerMemoryWarningObserverIfNeeded()
        if let cachedEntry: (bgm: NativePCM, melody: NativePCM) = cacheLock.withLock({
            guard let entry = nativeSourceCache[cacheKey] else { return nil }
            nativeSourceCacheOrder.removeAll { $0 == cacheKey }
            nativeSourceCacheOrder.append(cacheKey)
            return entry
        }) {
            return cachedEntry
        }

        async let loadedBgmTask = readNativePCM(url: bgmUrl, cache: cache)
        async let loadedMelodyTask = readNativePCM(url: melodyUrl, cache: cache)
        let (loadedBgm, loadedMelody) = try await (loadedBgmTask, loadedMelodyTask)

        cacheLock.withLock {
            nativeSourceCache[cacheKey] = (loadedBgm, loadedMelody)
            nativeSourceCacheOrder.removeAll { $0 == cacheKey }
            nativeSourceCacheOrder.append(cacheKey)
            while nativeSourceCacheOrder.count > maxCachedStages {
                let evicted = nativeSourceCacheOrder.removeFirst()
                nativeSourceCache.removeValue(forKey: evicted)
            }
        }
        return (loadedBgm, loadedMelody)
    }

    /// メロディ PCM のループ切れ目処理。合成メロディは休符で終わるため変更しない。
    static func applyMelodyLoopCrossfade(_ samples: inout [Float], sampleRate: Double) {
        _ = samples
        _ = sampleRate
    }

    /// 後方互換の別名。
    static func applyMelodyEnvelope(_ samples: inout [Float], sampleRate: Double) {
        applyMelodyLoopCrossfade(&samples, sampleRate: sampleRate)
    }

    private static func buildPreparedSet(
        stage: DefenseStageDefinition,
        speedRatio: Double,
        sampleRate: Double,
        nativeBgm: NativePCM,
        nativeMelody: NativePCM
    ) async throws -> DefenseSeparateTracksPreparedSet {
        let phraseBars: DefenseSeparateTracksPhraseBars
        switch stage.phraseBars {
        case 1: phraseBars = .one
        case 2: phraseBars = .two
        case 4: phraseBars = .four
        default: phraseBars = .two
        }

        let progressionBars = stage.progressionBars ?? stage.phraseBars
        let grid = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: sampleRate,
            bpm: stage.bpm,
            beatsPerBar: stage.beatsPerBar,
            phraseBars: phraseBars,
            progressionBars: progressionBars,
            playbackRatio: speedRatio
        )

        let outputFormat = DefenseSeparateTracksPlayback.sourceFormat(sampleRate: sampleRate)

        let expectedBgmFrames = DefenseSeparateTracksTransport.measureSourceFrame(
            measureNumber: progressionBars,
            bpm: stage.bpm,
            beatsPerBar: stage.beatsPerBar,
            sampleRate: nativeBgm.sampleRate
        )
        let expectedMelodyFrames = DefenseSeparateTracksTransport.measureSourceFrame(
            measureNumber: stage.phrases.count * stage.phraseBars,
            bpm: stage.bpm,
            beatsPerBar: stage.beatsPerBar,
            sampleRate: nativeMelody.sampleRate
        )

        guard DefenseSeparateTracksTransport.isSourceFrameCountValid(
            actualFrames: Int(nativeBgm.buffer.frameLength),
            expectedFrames: expectedBgmFrames
        ), DefenseSeparateTracksTransport.isSourceFrameCountValid(
            actualFrames: Int(nativeMelody.buffer.frameLength),
            expectedFrames: expectedMelodyFrames
        ) else {
            throw DefenseSeparateTracksAudioError.sourceLengthMismatch
        }

        let bgmBuffer = try convertIfNeeded(nativeBgm.buffer, to: outputFormat)
        let melodyBuffer = try convertIfNeeded(nativeMelody.buffer, to: outputFormat)

        let stretchedBgm = try await timeStretch(buffer: bgmBuffer, ratio: speedRatio)
        let phraseCount = stage.phrases.count
        let melodySampleRate = melodyBuffer.format.sampleRate
        let phrasePcms: [DefenseSeparateTracksPhrasePcm]
        if abs(speedRatio - 1) >= 0.0001, phraseCount > 1 {
            var ordered = [DefenseSeparateTracksPhrasePcm?](repeating: nil, count: phraseCount)
            let maxConcurrent = 4
            try await withThrowingTaskGroup(of: (Int, DefenseSeparateTracksPhrasePcm).self) { group in
                var nextRank = 0
                for _ in 0..<min(maxConcurrent, phraseCount) {
                    let rank = nextRank
                    nextRank += 1
                    group.addTask {
                        let pcm = try await buildPhrasePcm(
                            rank: rank,
                            phraseBars: phraseBars,
                            bpm: stage.bpm,
                            beatsPerBar: stage.beatsPerBar,
                            melodySampleRate: melodySampleRate,
                            melodyBuffer: melodyBuffer,
                            speedRatio: speedRatio,
                            grid: grid
                        )
                        return (rank, pcm)
                    }
                }
                while let (rank, pcm) = try await group.next() {
                    ordered[rank] = pcm
                    if nextRank < phraseCount {
                        let rankToRun = nextRank
                        nextRank += 1
                        group.addTask {
                            let pcm = try await buildPhrasePcm(
                                rank: rankToRun,
                                phraseBars: phraseBars,
                                bpm: stage.bpm,
                                beatsPerBar: stage.beatsPerBar,
                                melodySampleRate: melodySampleRate,
                                melodyBuffer: melodyBuffer,
                                speedRatio: speedRatio,
                                grid: grid
                            )
                            return (rankToRun, pcm)
                        }
                    }
                }
            }
            phrasePcms = ordered.compactMap { $0 }
        } else {
            var serial: [DefenseSeparateTracksPhrasePcm] = []
            serial.reserveCapacity(phraseCount)
            for rank in 0..<phraseCount {
                let pcm = try await buildPhrasePcm(
                    rank: rank,
                    phraseBars: phraseBars,
                    bpm: stage.bpm,
                    beatsPerBar: stage.beatsPerBar,
                    melodySampleRate: melodySampleRate,
                    melodyBuffer: melodyBuffer,
                    speedRatio: speedRatio,
                    grid: grid
                )
                serial.append(pcm)
            }
            phrasePcms = serial
        }

        let bgmLeft = normalizeChannel(stretchedBgm, channel: 0, targetFrames: grid.bgmFrames)
        let bgmRight = normalizeChannel(
            stretchedBgm,
            channel: min(1, Int(stretchedBgm.format.channelCount) - 1),
            targetFrames: grid.bgmFrames
        )

        let setId = cacheLock.withLock {
            let current = nextSetId
            nextSetId += 1
            return current
        }
        return DefenseSeparateTracksPreparedSet(
            grid: grid,
            bgmLeft: bgmLeft,
            bgmRight: bgmRight,
            phrasePcms: phrasePcms,
            speedPercent: Int((speedRatio * 100).rounded()),
            setId: setId
        )
    }

    private static func buildPhrasePcm(
        rank: Int,
        phraseBars: DefenseSeparateTracksPhraseBars,
        bpm: Double,
        beatsPerBar: Int,
        melodySampleRate: Double,
        melodyBuffer: AVAudioPCMBuffer,
        speedRatio: Double,
        grid: DefenseSeparateTracksGrid
    ) async throws -> DefenseSeparateTracksPhrasePcm {
        let window = DefenseSeparateTracksTransport.phraseLoopWindow(
            rank: rank,
            phraseBars: phraseBars,
            bpm: bpm,
            beatsPerBar: beatsPerBar,
            sampleRate: melodySampleRate
        )
        let slice = sliceBuffer(
            melodyBuffer,
            startFrame: AVAudioFramePosition(window.sourceStartFrame),
            frameCount: AVAudioFrameCount(window.sourceEndFrame - window.sourceStartFrame)
        )
        let stretched = try await timeStretch(buffer: slice, ratio: speedRatio)
        var left = normalizeChannel(stretched, channel: 0, targetFrames: grid.cycleFrames)
        var right = normalizeChannel(
            stretched,
            channel: min(1, Int(stretched.format.channelCount) - 1),
            targetFrames: grid.cycleFrames
        )
        applyMelodyEnvelope(&left, sampleRate: grid.sampleRate)
        applyMelodyEnvelope(&right, sampleRate: grid.sampleRate)
        return DefenseSeparateTracksPhrasePcm(left: left, right: right)
    }

    private static func readNativePCM(
        url: URL,
        cache: RemoteAudioFileCache
    ) async throws -> NativePCM {
        let local = try await cache.localFileURL(for: url)
        return try await Task.detached(priority: .userInitiated) {
            let file = try AVAudioFile(forReading: local)
            let frameCount = AVAudioFrameCount(file.length)
            guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: frameCount) else {
                throw DefenseSeparateTracksAudioError.decodeFailed
            }
            try file.read(into: buffer)
            return NativePCM(buffer: buffer, sampleRate: file.processingFormat.sampleRate)
        }.value
    }

    private static func convertIfNeeded(
        _ buffer: AVAudioPCMBuffer,
        to outputFormat: AVAudioFormat
    ) throws -> AVAudioPCMBuffer {
        if buffer.format.isEqual(outputFormat) {
            return buffer
        }
        guard let converted = EarTrainingAudio.convertBuffer(buffer, to: outputFormat) else {
            throw DefenseSeparateTracksAudioError.decodeFailed
        }
        return converted
    }

    private static func sliceBuffer(
        _ buffer: AVAudioPCMBuffer,
        startFrame: AVAudioFramePosition,
        frameCount: AVAudioFrameCount
    ) -> AVAudioPCMBuffer {
        let start = max(0, min(Int(startFrame), Int(buffer.frameLength)))
        let available = max(0, Int(buffer.frameLength) - start)
        let count = min(max(0, Int(frameCount)), available)
        let capacity = AVAudioFrameCount(max(1, count))
        guard let format = AVAudioFormat(
            commonFormat: buffer.format.commonFormat,
            sampleRate: buffer.format.sampleRate,
            channels: buffer.format.channelCount,
            interleaved: false
        ),
        let sliced = AVAudioPCMBuffer(pcmFormat: format, frameCapacity: capacity) else {
            return buffer
        }
        sliced.frameLength = AVAudioFrameCount(count)
        guard count > 0 else { return sliced }
        for channel in 0..<Int(format.channelCount) {
            guard let src = buffer.floatChannelData?[channel],
                  let dst = sliced.floatChannelData?[channel] else { continue }
            dst.update(from: src.advanced(by: start), count: count)
        }
        return sliced
    }

    private static func normalizeChannel(
        _ buffer: AVAudioPCMBuffer,
        channel: Int,
        targetFrames: Int
    ) -> [Float] {
        var result = [Float](repeating: 0, count: targetFrames)
        guard let data = buffer.floatChannelData?[channel] else { return result }
        let copyCount = min(targetFrames, Int(buffer.frameLength))
        for index in 0..<copyCount {
            result[index] = data[index]
        }
        if copyCount > 1, copyCount < targetFrames {
            result[copyCount] = data[copyCount - 1]
        }
        return result
    }

    private static func timeStretch(buffer: AVAudioPCMBuffer, ratio: Double) async throws -> AVAudioPCMBuffer {
        if abs(ratio - 1) < 0.0001 {
            return buffer
        }
        let engine = AVAudioEngine()
        let player = AVAudioPlayerNode()
        let timePitch = AVAudioUnitTimePitch()
        timePitch.rate = Float(ratio)
        engine.attach(player)
        engine.attach(timePitch)
        engine.connect(player, to: timePitch, format: buffer.format)
        engine.connect(timePitch, to: engine.mainMixerNode, format: buffer.format)
        let outputFrameCount = AVAudioFrameCount((Double(buffer.frameLength) / ratio).rounded())
        try engine.enableManualRenderingMode(
            .offline,
            format: buffer.format,
            maximumFrameCount: 4096
        )
        try engine.start()
        await player.scheduleBuffer(buffer, at: nil, options: [])
        player.play()
        guard let rendered = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: outputFrameCount) else {
            return buffer
        }
        var renderedFrames: AVAudioFrameCount = 0
        while renderedFrames < outputFrameCount {
            let remaining = outputFrameCount - renderedFrames
            let chunk = min(remaining, engine.manualRenderingMaximumFrameCount)
            guard let temp = AVAudioPCMBuffer(pcmFormat: buffer.format, frameCapacity: chunk) else { break }
            let status = try engine.renderOffline(chunk, to: temp)
            if status == .insufficientDataFromInputNode || status == .cannotDoInCurrentContext {
                break
            }
            guard let dst = rendered.floatChannelData,
                  let src = temp.floatChannelData else { break }
            for channel in 0..<Int(buffer.format.channelCount) {
                dst[channel].advanced(by: Int(renderedFrames)).update(
                    from: src[channel],
                    count: Int(temp.frameLength)
                )
            }
            renderedFrames += temp.frameLength
        }
        rendered.frameLength = renderedFrames
        engine.stop()
        return rendered
    }
}

enum DefenseSeparateTracksPlayback {
    static func sourceFormat(sampleRate: Double) -> AVAudioFormat {
        EarTrainingAudio.preferredOutputFormat(sampleRate: sampleRate)
    }
}
