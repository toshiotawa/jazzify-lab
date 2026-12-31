import AVFoundation
import Foundation

@MainActor
final class PhraseLibraryPreviewPlayer {
    private let engine = AVAudioEngine()
    private let player = AVAudioPlayerNode()
    private var loopBuffer: AVAudioPCMBuffer?
    private var loopFrames: AVAudioFrameCount = 0
    private var sampleRate: Double = 48_000
    private var graphConnected = false
    private var observers: [NSObjectProtocol] = []
    private var generation = 0
    var onFailed: (() -> Void)?

    var isPlaying: Bool { player.isPlaying }

    var currentTimeSec: Double {
        guard loopFrames > 0, sampleRate > 0 else { return 0 }
        guard let nodeTime = player.lastRenderTime,
              let playerTime = player.playerTime(forNodeTime: nodeTime),
              playerTime.isSampleTimeValid else {
            return 0
        }
        let sample = playerTime.sampleTime
        guard sample >= 0 else { return 0 }
        let wrapped = sample % Int64(loopFrames)
        return Double(wrapped) / sampleRate
    }

    init() {
        engine.attach(player)
        registerObservers()
    }

    deinit {
        for observer in observers {
            NotificationCenter.default.removeObserver(observer)
        }
    }

    func play(remoteURL: URL, loopSec: Double) async throws {
        generation += 1
        let token = generation
        stopPlayback(resetGeneration: false)
        let local = try await RemoteAudioFileCache.phraseLibraryPreview.localFileURL(for: remoteURL)
        guard token == generation else { return }
        let file = try AVAudioFile(forReading: local)
        guard let decoded = Self.decodeEntireFile(file: file) else {
            throw URLError(.cannotDecodeContentData)
        }
        let frames = PhrasePractice.listenLoopFrameCount(
            sampleRate: decoded.format.sampleRate,
            loopSec: loopSec,
            availableFrames: Int(decoded.frameLength)
        )
        guard frames > 0, let loop = Self.trimmedBuffer(decoded, frameCount: AVAudioFrameCount(frames)) else {
            throw URLError(.cannotDecodeContentData)
        }
        loopBuffer = loop
        loopFrames = loop.frameLength
        sampleRate = loop.format.sampleRate
        connectGraphIfNeeded(format: loop.format)
        _ = AppAudioSession.shared.configure()
        if !engine.isRunning {
            engine.prepare()
            try engine.start()
        }
        player.scheduleBuffer(loop, at: nil, options: [.loops], completionHandler: nil)
        player.play()
    }

    func stop() {
        generation += 1
        stopPlayback(resetGeneration: false)
    }

    private func stopPlayback(resetGeneration: Bool) {
        if resetGeneration {
            generation += 1
        }
        player.stop()
        if engine.isRunning {
            engine.pause()
        }
        loopBuffer = nil
        loopFrames = 0
    }

    private func connectGraphIfNeeded(format: AVAudioFormat) {
        if graphConnected {
            engine.disconnectNodeOutput(player)
        }
        engine.connect(player, to: engine.mainMixerNode, format: format)
        graphConnected = true
    }

    private func registerObservers() {
        let center = NotificationCenter.default
        observers.append(center.addObserver(
            forName: AVAudioSession.interruptionNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] notification in
            Task { @MainActor in
                self?.handleInterruption(notification)
            }
        })
        observers.append(center.addObserver(
            forName: AVAudioSession.routeChangeNotification,
            object: AVAudioSession.sharedInstance(),
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.handleRouteChange()
            }
        })
    }

    private func handleInterruption(_ notification: Notification) {
        guard let typeValue = notification.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt,
              let type = AVAudioSession.InterruptionType(rawValue: typeValue) else {
            return
        }
        if type == .began {
            stop()
            onFailed?()
        }
    }

    private func handleRouteChange() {
        guard isPlaying, let loopBuffer else { return }
        if !engine.isRunning {
            do {
                try engine.start()
                player.scheduleBuffer(loopBuffer, at: nil, options: [.loops], completionHandler: nil)
                player.play()
            } catch {
                stop()
                onFailed?()
            }
        }
    }

    private static func decodeEntireFile(file: AVAudioFile) -> AVAudioPCMBuffer? {
        let frames = file.length
        guard frames > 0, frames <= Int64(AVAudioFrameCount.max) else { return nil }
        let capacity = AVAudioFrameCount(truncatingIfNeeded: frames)
        guard let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: capacity) else {
            return nil
        }
        file.framePosition = 0
        do {
            try file.read(into: buffer)
            return buffer.frameLength > 0 ? buffer : nil
        } catch {
            return nil
        }
    }

    private static func trimmedBuffer(_ source: AVAudioPCMBuffer, frameCount: AVAudioFrameCount) -> AVAudioPCMBuffer? {
        let frames = min(frameCount, source.frameLength)
        guard frames > 0 else { return nil }
        if frames == source.frameLength { return source }
        guard let trimmed = AVAudioPCMBuffer(pcmFormat: source.format, frameCapacity: frames) else { return nil }
        trimmed.frameLength = frames
        let channels = Int(source.format.channelCount)
        if let src = source.floatChannelData, let dst = trimmed.floatChannelData {
            for channel in 0..<channels {
                dst[channel].update(from: src[channel], count: Int(frames))
            }
            return trimmed
        }
        if let src = source.int16ChannelData, let dst = trimmed.int16ChannelData {
            for channel in 0..<channels {
                dst[channel].update(from: src[channel], count: Int(frames))
            }
            return trimmed
        }
        return nil
    }
}
