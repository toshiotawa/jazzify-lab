import AVFoundation
import Combine
import SwiftUI

/// Shared helpers for coaching-slide inline audio (browser-style player).
enum CoachingSlideAudioFormatting {
    static func formatTime(_ seconds: Double) -> String {
        guard seconds.isFinite, seconds >= 0 else { return "0:00" }
        let total = Int(seconds.rounded(.down))
        let minutes = total / 60
        let remain = total % 60
        return String(format: "%d:%02d", minutes, remain)
    }

    static func clampSeekSeconds(_ seconds: Double, duration: Double) -> Double {
        let upper = max(duration, 0)
        guard seconds.isFinite else { return 0 }
        return min(max(0, seconds), upper)
    }
}

/// Ensures only one coaching-slide audio block plays at a time.
enum CoachingSlideAudioPlaybackBus {
    static let willStartPlaying = Notification.Name("jazzify.coachingSlideAudio.willStartPlaying")

    static func notifyWillStartPlaying(owner: ObjectIdentifier) {
        NotificationCenter.default.post(name: willStartPlaying, object: owner)
    }
}

/// Browser-style inline audio bar: play/pause, seek scrubber, elapsed/total time.
struct CoachingSlideAudioPlayerBar: View {
    let url: URL
    let locale: AppLocale

    @StateObject private var model = CoachingSlideAudioPlayerModel()

    var body: some View {
        HStack(spacing: 12) {
            Button {
                model.togglePlayback()
            } label: {
                ZStack {
                    Image(systemName: model.isPlaying ? "pause.circle.fill" : "play.circle.fill")
                        .font(.title2)
                        .foregroundStyle(.green)
                        .opacity(model.isBuffering ? 0.35 : 1)
                    if model.isBuffering {
                        ProgressView()
                            .controlSize(.small)
                    }
                }
                .frame(width: 32, height: 32)
            }
            .buttonStyle(.plain)
            .disabled(model.isFailed)
            .accessibilityLabel(
                model.isPlaying
                    ? L10n.t("audio.pause", locale: locale, namespace: "coaching")
                    : L10n.t("audio.play", locale: locale, namespace: "coaching")
            )

            Slider(
                value: Binding(
                    get: { model.displayProgress },
                    set: { model.scrub(to: $0) }
                ),
                in: 0...max(model.duration, 0.01),
                onEditingChanged: { editing in
                    model.setScrubbing(editing)
                }
            )
            .tint(Color(hex: "34d399"))
            .disabled(model.duration <= 0 || model.isFailed)

            if model.isFailed {
                Text(L10n.t("audio.loadFailed", locale: locale, namespace: "coaching"))
                    .font(.caption2)
                    .foregroundStyle(.red)
                    .frame(minWidth: 72, alignment: .trailing)
            } else {
                Text(
                    "\(CoachingSlideAudioFormatting.formatTime(model.displayProgress)) / \(CoachingSlideAudioFormatting.formatTime(model.duration))"
                )
                .font(.caption2.monospacedDigit())
                .foregroundStyle(.secondary)
                .frame(minWidth: 72, alignment: .trailing)
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 10)
        .background(Color.white.opacity(0.08))
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .onAppear {
            model.attach(url: url)
        }
        .onChange(of: url) { newURL in
            model.attach(url: newURL)
        }
        .onDisappear {
            model.tearDown()
        }
    }
}

@MainActor
final class CoachingSlideAudioPlayerModel: ObservableObject {
    @Published private(set) var isPlaying = false
    @Published private(set) var isBuffering = false
    @Published private(set) var isFailed = false
    @Published private(set) var progress: Double = 0
    @Published private(set) var duration: Double = 0
    @Published private(set) var isScrubbing = false

    private var player: AVPlayer?
    private var timeObserver: Any?
    private var endObserver: NSObjectProtocol?
    private var exclusivePlayObserver: NSObjectProtocol?
    private var statusObservation: NSKeyValueObservation?
    private var timeControlObservation: NSKeyValueObservation?
    private var durationObservation: NSKeyValueObservation?
    private var attachedURL: URL?

    var displayProgress: Double { progress }

    func attach(url: URL) {
        if attachedURL == url, player != nil { return }
        tearDown()
        attachedURL = url
        isFailed = false
        isBuffering = true
        progress = 0
        duration = 0
        isPlaying = false

        try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .default)

        let item = AVPlayerItem(url: url)
        let avPlayer = AVPlayer(playerItem: item)
        avPlayer.actionAtItemEnd = .pause
        player = avPlayer

        statusObservation = item.observe(\.status, options: [.initial, .new]) { [weak self] item, _ in
            Task { @MainActor in
                self?.handleStatus(item.status)
            }
        }
        durationObservation = item.observe(\.duration, options: [.initial, .new]) { [weak self] item, _ in
            Task { @MainActor in
                self?.updateDuration(from: item)
            }
        }
        timeControlObservation = avPlayer.observe(\.timeControlStatus, options: [.initial, .new]) { [weak self] player, _ in
            Task { @MainActor in
                self?.isBuffering = player.timeControlStatus == .waitingToPlayAtSpecifiedRate
            }
        }

        endObserver = NotificationCenter.default.addObserver(
            forName: .AVPlayerItemDidPlayToEndTime,
            object: item,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.isPlaying = false
                if self.duration > 0 {
                    self.progress = self.duration
                }
            }
        }

        exclusivePlayObserver = NotificationCenter.default.addObserver(
            forName: CoachingSlideAudioPlaybackBus.willStartPlaying,
            object: nil,
            queue: .main
        ) { [weak self] notification in
            Task { @MainActor in
                guard let self else { return }
                guard let other = notification.object as? ObjectIdentifier,
                      other != ObjectIdentifier(self) else { return }
                self.pauseIfNeeded()
            }
        }

        timeObserver = avPlayer.addPeriodicTimeObserver(
            forInterval: CMTime(seconds: 0.25, preferredTimescale: 600),
            queue: .main
        ) { [weak self] time in
            Task { @MainActor in
                guard let self else { return }
                if !self.isScrubbing, time.seconds.isFinite {
                    self.progress = time.seconds
                }
                if let currentItem = avPlayer.currentItem {
                    self.updateDuration(from: currentItem)
                }
            }
        }

        Task {
            if let loaded = try? await item.asset.load(.duration) {
                let sec = loaded.seconds
                if sec.isFinite, sec > 0 {
                    duration = sec
                }
            }
        }
    }

    func tearDown() {
        pauseIfNeeded()
        if let endObserver {
            NotificationCenter.default.removeObserver(endObserver)
        }
        endObserver = nil
        if let exclusivePlayObserver {
            NotificationCenter.default.removeObserver(exclusivePlayObserver)
        }
        exclusivePlayObserver = nil
        if let timeObserver, let player {
            player.removeTimeObserver(timeObserver)
        }
        timeObserver = nil
        statusObservation?.invalidate()
        statusObservation = nil
        timeControlObservation?.invalidate()
        timeControlObservation = nil
        durationObservation?.invalidate()
        durationObservation = nil
        player?.replaceCurrentItem(with: nil)
        player = nil
        attachedURL = nil
        isPlaying = false
        isBuffering = false
        isScrubbing = false
        progress = 0
        duration = 0
    }

    func togglePlayback() {
        guard let player else { return }
        if isPlaying {
            pauseIfNeeded()
            return
        }
        CoachingSlideAudioPlaybackBus.notifyWillStartPlaying(owner: ObjectIdentifier(self))
        try? AVAudioSession.sharedInstance().setActive(true)
        if duration > 0, progress >= duration - 0.05 {
            seek(to: 0, resumeIfPlaying: true)
            return
        }
        player.play()
        isPlaying = true
    }

    func setScrubbing(_ editing: Bool) {
        isScrubbing = editing
        if !editing {
            seek(to: progress, resumeIfPlaying: isPlaying)
        }
    }

    func scrub(to seconds: Double) {
        progress = CoachingSlideAudioFormatting.clampSeekSeconds(seconds, duration: duration)
    }

    func seek(to seconds: Double, resumeIfPlaying: Bool) {
        guard let player else { return }
        let clamped = CoachingSlideAudioFormatting.clampSeekSeconds(seconds, duration: duration)
        progress = clamped
        let time = CMTime(seconds: clamped, preferredTimescale: 600)
        player.seek(to: time, toleranceBefore: .zero, toleranceAfter: .zero) { [weak self] finished in
            Task { @MainActor in
                guard let self, finished else { return }
                if resumeIfPlaying {
                    self.player?.play()
                    self.isPlaying = true
                }
            }
        }
    }

    private func pauseIfNeeded() {
        player?.pause()
        isPlaying = false
    }

    private func handleStatus(_ status: AVPlayerItem.Status) {
        switch status {
        case .readyToPlay:
            isFailed = false
            if player?.timeControlStatus != .waitingToPlayAtSpecifiedRate {
                isBuffering = false
            }
            if let item = player?.currentItem {
                updateDuration(from: item)
            }
        case .failed:
            isFailed = true
            isBuffering = false
            isPlaying = false
        case .unknown:
            break
        @unknown default:
            break
        }
    }

    private func updateDuration(from item: AVPlayerItem) {
        let sec = item.duration.seconds
        if sec.isFinite, sec > 0 {
            duration = sec
        }
    }
}
