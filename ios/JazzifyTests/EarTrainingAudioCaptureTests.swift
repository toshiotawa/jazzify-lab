import AVFoundation
import UIKit
import XCTest
@testable import Jazzify

final class EarTrainingAudioCaptureTests: XCTestCase {
    func testAudibleStartUsesRenderedFramesAndOutputLatency() throws {
        // 予約 10.000 秒、実際のレンダー開始 10.080 秒、出力遅延 40 ms。
        let start = try XCTUnwrap(EarTrainingAudio.audibleStartSec(
            renderHostSec: 10.100, sampleTime: 960, sampleRate: 48_000, playbackRate: 1, latency: 0.040
        ))
        XCTAssertEqual(start, 10.120, accuracy: 0.000001)
    }

    func testAudibleStartIsIndependentOfCallbackDelayAndPracticeSpeed() throws {
        for rate in [0.5, 1.0, 1.5] {
            for elapsed in [0.02, 0.8] {
                let start = try XCTUnwrap(EarTrainingAudio.audibleStartSec(
                    renderHostSec: 30 + elapsed, sampleTime: Int64((44_100 * elapsed * rate).rounded()),
                    sampleRate: 44_100, playbackRate: rate, latency: 0.015
                ))
                XCTAssertEqual(start, 30.015, accuracy: 0.000001)
            }
        }
    }

    func testAudibleStartWaitsForValidSamples() {
        for sample in [-480, 0, 480] {
            XCTAssertNil(EarTrainingAudio.audibleStartSec(
                renderHostSec: 10, sampleTime: Int64(sample), sampleRate: sample > 0 ? 0 : 48_000,
                playbackRate: 1, latency: 0.02
            ))
        }
        XCTAssertNil(EarTrainingAudio.audibleStartSec(
            renderHostSec: .nan, sampleTime: 480, sampleRate: 48_000, playbackRate: 1, latency: 0.02
        ))
    }

    func testOutputConfirmationTimeoutSecColdStartIsLonger() {
        XCTAssertEqual(
            EarTrainingOsmdOutputStartDiagnostics.outputConfirmationTimeoutSec(hasConfirmedOsmdOutputOnce: false),
            2.0,
            accuracy: 0.000_001
        )
        XCTAssertEqual(
            EarTrainingOsmdOutputStartDiagnostics.outputConfirmationTimeoutSec(hasConfirmedOsmdOutputOnce: true),
            1.0,
            accuracy: 0.000_001
        )
    }

    func testShouldFailOutputConfirmationRespectsTimeoutAndEngine() {
        XCTAssertTrue(
            EarTrainingOsmdOutputStartDiagnostics.shouldFailOutputConfirmation(
                engineIsRunning: false,
                nowSec: 10.2,
                scheduledSec: 10.0,
                timeoutSec: 1.0,
                hasAudibleStart: false
            )
        )
        XCTAssertFalse(
            EarTrainingOsmdOutputStartDiagnostics.shouldFailOutputConfirmation(
                engineIsRunning: true,
                nowSec: 10.5,
                scheduledSec: 10.0,
                timeoutSec: 1.0,
                hasAudibleStart: false
            )
        )
        XCTAssertTrue(
            EarTrainingOsmdOutputStartDiagnostics.shouldFailOutputConfirmation(
                engineIsRunning: true,
                nowSec: 11.01,
                scheduledSec: 10.0,
                timeoutSec: 1.0,
                hasAudibleStart: false
            )
        )
        XCTAssertFalse(
            EarTrainingOsmdOutputStartDiagnostics.shouldFailOutputConfirmation(
                engineIsRunning: true,
                nowSec: 12.0,
                scheduledSec: 10.0,
                timeoutSec: 1.0,
                hasAudibleStart: true
            )
        )
    }

    func testOsmdAudioStartRecoveryPrePlaybackOnly() {
        XCTAssertTrue(
            EarTrainingOsmdAudioStartRecovery.shouldTreatAsPrePlaybackFailure(gameState: .countIn)
        )
        XCTAssertFalse(
            EarTrainingOsmdAudioStartRecovery.shouldTreatAsPrePlaybackFailure(gameState: .playingPhrase)
        )
        XCTAssertTrue(EarTrainingOsmdAudioStartRecovery.canAutoRetry(autoRetryCount: 0))
        XCTAssertFalse(EarTrainingOsmdAudioStartRecovery.canAutoRetry(autoRetryCount: 1))
    }

    func testSpeakerDefaultOnlyForBuiltInRoutes() {
        XCTAssertTrue(AppAudioSession.shouldDefaultToSpeaker(inputs: [], outputs: [.builtInSpeaker]))
        XCTAssertTrue(AppAudioSession.shouldDefaultToSpeaker(inputs: [.builtInMic], outputs: [.builtInReceiver]))
        XCTAssertFalse(AppAudioSession.shouldDefaultToSpeaker(inputs: [.builtInMic], outputs: [.headphones]))
        XCTAssertFalse(AppAudioSession.shouldDefaultToSpeaker(inputs: [.builtInMic], outputs: [.bluetoothA2DP]))
        // ヘッドセット接続直後、実際の経路がまだ本体のままでも上書きしない。
        XCTAssertFalse(AppAudioSession.shouldDefaultToSpeaker(
            inputs: [.builtInMic, .headsetMic], outputs: [.builtInSpeaker]
        ))
        XCTAssertFalse(AppAudioSession.shouldDefaultToSpeaker(inputs: [.usbAudio], outputs: [.builtInSpeaker]))
        XCTAssertFalse(AppAudioSession.shouldDefaultToSpeaker(inputs: [.builtInMic], outputs: [.usbAudio]))
    }

    func testEchoCancelledInputOnlyForConfirmedBuiltInSpeakerRoute() {
        XCTAssertTrue(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.builtInSpeaker]))
        XCTAssertFalse(Self.shouldPreferEcho(isAvailable: false, currentInputs: [.builtInMic], currentOutputs: [.builtInSpeaker]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [], currentOutputs: [.builtInSpeaker]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: []))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.builtInReceiver]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.usbAudio], currentOutputs: [.builtInSpeaker]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.usbAudio]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.headphones]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.bluetoothA2DP]))
        XCTAssertFalse(Self.shouldPreferEcho(
            currentInputs: [.builtInMic],
            currentOutputs: [.builtInSpeaker],
            availableInputs: [.builtInMic, .usbAudio]
        ))
        XCTAssertFalse(Self.shouldPreferEcho(
            recordingEnabled: false,
            currentInputs: [.builtInMic],
            currentOutputs: [.builtInSpeaker]
        ))
        XCTAssertFalse(Self.shouldPreferEcho(
            category: .playback,
            currentInputs: [.builtInMic],
            currentOutputs: [.builtInSpeaker]
        ))
    }

    func testEchoCancelledInputClearsLeftoverPreferenceOnExternalRoute() {
        XCTAssertTrue(AppAudioSession.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: true,
            currentInputs: [.usbAudio],
            currentOutputs: [.usbAudio],
            availableInputs: [.usbAudio]
        ))
        XCTAssertTrue(AppAudioSession.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: true,
            currentInputs: [.builtInMic],
            currentOutputs: [.builtInSpeaker],
            availableInputs: [.builtInMic, .headsetMic]
        ))
        XCTAssertFalse(AppAudioSession.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: true,
            currentInputs: [.builtInMic],
            currentOutputs: [.builtInSpeaker],
            availableInputs: [.builtInMic]
        ))
        XCTAssertFalse(AppAudioSession.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: true,
            currentInputs: [],
            currentOutputs: [],
            availableInputs: []
        ))
        XCTAssertFalse(AppAudioSession.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: false,
            currentInputs: [.usbAudio],
            currentOutputs: [.usbAudio],
            availableInputs: [.usbAudio]
        ))
    }

    func testEchoCancelledInputRouteRoundTripAndReapplyGuard() {
        XCTAssertTrue(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.builtInSpeaker]))
        XCTAssertFalse(Self.shouldPreferEcho(currentInputs: [.usbAudio], currentOutputs: [.usbAudio]))
        XCTAssertTrue(AppAudioSession.shouldClearEchoCancelledInputPreference(
            currentlyPreferred: true,
            currentInputs: [.usbAudio],
            currentOutputs: [.usbAudio],
            availableInputs: [.usbAudio]
        ))
        XCTAssertTrue(Self.shouldPreferEcho(currentInputs: [.builtInMic], currentOutputs: [.builtInSpeaker]))

        XCTAssertEqual(
            AppAudioSession.echoCancelledInputPreferenceToApply(currentlyPreferred: false, desired: true),
            true
        )
        XCTAssertEqual(
            AppAudioSession.echoCancelledInputPreferenceToApply(currentlyPreferred: true, desired: false),
            false
        )
        XCTAssertNil(AppAudioSession.echoCancelledInputPreferenceToApply(currentlyPreferred: true, desired: true))
        XCTAssertNil(AppAudioSession.echoCancelledInputPreferenceToApply(currentlyPreferred: false, desired: false))
    }

    private static func shouldPreferEcho(
        recordingEnabled: Bool = true,
        category: AVAudioSession.Category = .playAndRecord,
        mode: AVAudioSession.Mode = .default,
        isAvailable: Bool = true,
        currentInputs: [AVAudioSession.Port],
        currentOutputs: [AVAudioSession.Port],
        availableInputs: [AVAudioSession.Port] = [.builtInMic]
    ) -> Bool {
        AppAudioSession.shouldPreferEchoCancelledInput(
            recordingEnabled: recordingEnabled,
            category: category,
            mode: mode,
            isAvailable: isAvailable,
            currentInputs: currentInputs,
            currentOutputs: currentOutputs,
            availableInputs: availableInputs
        )
    }

    func testCanActivateAudioBlocksBackgroundState() {
        XCTAssertFalse(AppAudioSession.canActivateAudio(applicationState: .background, isBackgrounded: false))
        XCTAssertFalse(AppAudioSession.canActivateAudio(applicationState: .active, isBackgrounded: true))
        XCTAssertFalse(AppAudioSession.canActivateAudio(applicationState: .inactive, isBackgrounded: true))
        XCTAssertTrue(AppAudioSession.canActivateAudio(applicationState: .active, isBackgrounded: false))
        XCTAssertTrue(AppAudioSession.canActivateAudio(applicationState: .inactive, isBackgrounded: false))
    }

    func testIsCannotStartPlayingErrorMatchesCode561015905() {
        let cannotStartPlaying = NSError(
            domain: NSOSStatusErrorDomain,
            code: 561015905
        )
        let otherError = NSError(
            domain: NSOSStatusErrorDomain,
            code: -1
        )
        XCTAssertEqual(AVAudioSession.ErrorCode.cannotStartPlaying.rawValue, 561015905)
        XCTAssertTrue(AppAudioSession.isCannotStartPlayingError(cannotStartPlaying))
        XCTAssertFalse(AppAudioSession.isCannotStartPlayingError(otherError))
    }

    func testPreferredHardwareSampleRateFallsBackWhenSessionRateIsZero() {
        XCTAssertEqual(EarTrainingAudio.preferredHardwareSampleRate(fromSessionSampleRate: 0), 48_000)
        XCTAssertEqual(EarTrainingAudio.preferredHardwareSampleRate(fromSessionSampleRate: -1), 48_000)
    }

    func testPreferredHardwareSampleRateUsesSessionRate() {
        XCTAssertEqual(EarTrainingAudio.preferredHardwareSampleRate(fromSessionSampleRate: 44_100), 44_100)
        XCTAssertEqual(EarTrainingAudio.preferredHardwareSampleRate(fromSessionSampleRate: 48_000), 48_000)
    }

    func testPreferredOutputFormatMatchesSessionRate() {
        let format = EarTrainingAudio.preferredOutputFormat(sampleRate: 48_000)
        XCTAssertEqual(format.sampleRate, 48_000, accuracy: 0.001)
        XCTAssertEqual(format.channelCount, 2)
    }

    func testCachedLocalFileURLIfPresentReturnsNilWhenMissing() {
        let cache = RemoteAudioFileCache(subdirectory: "EarTrainingAudioCaptureTests-\(UUID().uuidString)")
        let remote = URL(string: "https://example.com/missing-\(UUID().uuidString).mp3")!
        XCTAssertNil(cache.cachedLocalFileURLIfPresent(for: remote))
    }

    func testCachedLocalFileURLIfPresentReturnsFileURLDirectly() throws {
        let cache = RemoteAudioFileCache(subdirectory: "EarTrainingAudioCaptureTests-\(UUID().uuidString)")
        let tempDir = FileManager.default.temporaryDirectory
        let local = tempDir.appendingPathComponent("phrase-\(UUID().uuidString).mp3")
        try Data([0x00]).write(to: local)
        defer { try? FileManager.default.removeItem(at: local) }
        XCTAssertEqual(cache.cachedLocalFileURLIfPresent(for: local), local)
    }

    func testResolveSampleRatePrefersOutputNodeRate() {
        XCTAssertEqual(
            AudioOutputFormatResolver.resolveSampleRate(outputNodeSampleRate: 48_000, sessionSampleRate: 44_100),
            48_000,
            accuracy: 0.001
        )
    }

    func testResolveSampleRateFallsBackToSession() {
        XCTAssertEqual(
            AudioOutputFormatResolver.resolveSampleRate(outputNodeSampleRate: 0, sessionSampleRate: 44_100),
            44_100,
            accuracy: 0.001
        )
        XCTAssertEqual(
            AudioOutputFormatResolver.resolveSampleRate(outputNodeSampleRate: Double.nan, sessionSampleRate: 48_000),
            48_000,
            accuracy: 0.001
        )
    }

    func testResolveSampleRateFallsBackTo48k() {
        XCTAssertEqual(
            AudioOutputFormatResolver.resolveSampleRate(outputNodeSampleRate: 0, sessionSampleRate: 0),
            48_000,
            accuracy: 0.001
        )
    }

    func testSampleRatesMatchTolerance() {
        XCTAssertFalse(AudioOutputFormatResolver.sampleRatesMatch(44_100, 48_000))
        XCTAssertTrue(AudioOutputFormatResolver.sampleRatesMatch(48_000, 48_000.5))
        XCTAssertFalse(AudioOutputFormatResolver.sampleRatesMatch(0, 48_000))
        XCTAssertFalse(AudioOutputFormatResolver.sampleRatesMatch(48_000, Double.nan))
    }

    func testRemapPhaseFrame441To48kMidpoint() {
        let mapped = AudioOutputFormatResolver.remapPhaseFrame(
            phaseFrame: 88_200,
            oldCycleFrames: 176_400,
            newCycleFrames: 192_000
        )
        XCTAssertEqual(mapped, 96_000)
    }

    func testRemapPhaseFrame48kTo441End() {
        let mapped = AudioOutputFormatResolver.remapPhaseFrame(
            phaseFrame: 191_999,
            oldCycleFrames: 192_000,
            newCycleFrames: 176_400
        )
        XCTAssertEqual(mapped, 176_399)
    }

    func testRemapPhaseFrameBoundaries() {
        XCTAssertEqual(AudioOutputFormatResolver.remapPhaseFrame(phaseFrame: -5, oldCycleFrames: 100, newCycleFrames: 200), 0)
        XCTAssertEqual(AudioOutputFormatResolver.remapPhaseFrame(phaseFrame: 99, oldCycleFrames: 100, newCycleFrames: 200), 198)
        XCTAssertEqual(AudioOutputFormatResolver.remapPhaseFrame(phaseFrame: 999, oldCycleFrames: 100, newCycleFrames: 200), 198)
        XCTAssertEqual(AudioOutputFormatResolver.remapPhaseFrame(phaseFrame: 199, oldCycleFrames: 200, newCycleFrames: 100), 99)
        XCTAssertEqual(AudioOutputFormatResolver.remapPhaseFrame(phaseFrame: 10, oldCycleFrames: 0, newCycleFrames: 200), 0)
        XCTAssertEqual(AudioOutputFormatResolver.remapPhaseFrame(phaseFrame: 10, oldCycleFrames: 100, newCycleFrames: 0), 0)
    }

    func testShouldSuppressRouteChangeWhenSampleRateChangesInWindow() {
        XCTAssertFalse(
            AudioOutputFormatResolver.shouldSuppressRouteChange(
                reason: .routeConfigurationChange,
                withinSuppressionWindow: true,
                currentSampleRate: 48_000,
                lastAppliedSampleRate: 44_100
            )
        )
    }

    func testShouldSuppressRouteChangeSameRateInWindow() {
        XCTAssertTrue(
            AudioOutputFormatResolver.shouldSuppressRouteChange(
                reason: .routeConfigurationChange,
                withinSuppressionWindow: true,
                currentSampleRate: 48_000,
                lastAppliedSampleRate: 48_000
            )
        )
    }

    func testShouldSuppressRouteChangeOutsideWindow() {
        XCTAssertFalse(
            AudioOutputFormatResolver.shouldSuppressRouteChange(
                reason: .routeConfigurationChange,
                withinSuppressionWindow: false,
                currentSampleRate: 48_000,
                lastAppliedSampleRate: 48_000
            )
        )
    }

    func testShouldSuppressRouteChangeNewDeviceIgnoredInWindow() {
        XCTAssertFalse(
            AudioOutputFormatResolver.shouldSuppressRouteChange(
                reason: .newDeviceAvailable,
                withinSuppressionWindow: true,
                currentSampleRate: 48_000,
                lastAppliedSampleRate: 44_100
            )
        )
    }

    func testDefenseTutorialAudioSynthesizeHonorsSampleRate() {
        let midis = [60, 64, 67]
        let rates: [Double] = [44_100, 48_000]
        for rate in rates {
            let buffer = DefenseTutorialAudio.synthesize(concertMidis: midis, sampleRate: rate)
            XCTAssertNotNil(buffer)
            XCTAssertEqual(buffer?.format.sampleRate ?? 0, rate, accuracy: 0.001)
            let expected = AVAudioFrameCount((DefenseTutorialConstants.loopSec * rate).rounded(.up))
            XCTAssertEqual(buffer?.frameLength, expected)
        }
    }

    func testConvertBuffer441To48kLength() throws {
        guard let sourceFormat = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 2),
              let destFormat = AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 2),
              let source = AVAudioPCMBuffer(pcmFormat: sourceFormat, frameCapacity: 44_100)
        else {
            XCTFail("format allocation failed")
            return
        }
        source.frameLength = 44_100
        let converted = EarTrainingAudio.convertBuffer(source, to: destFormat)
        XCTAssertNotNil(converted)
        XCTAssertEqual(converted?.format.sampleRate ?? 0, 48_000, accuracy: 0.001)
        let frames = Int(converted?.frameLength ?? 0)
        XCTAssertGreaterThanOrEqual(frames, 47_900)
        XCTAssertLessThanOrEqual(frames, 48_100)
    }

    func testConvertBuffer48kTo441LengthAndEnergy() throws {
        guard let sourceFormat = AVAudioFormat(standardFormatWithSampleRate: 48_000, channels: 2),
              let destFormat = AVAudioFormat(standardFormatWithSampleRate: 44_100, channels: 2),
              let source = AVAudioPCMBuffer(pcmFormat: sourceFormat, frameCapacity: 48_000)
        else {
            XCTFail("format allocation failed")
            return
        }
        source.frameLength = 48_000
        guard let channel = source.floatChannelData?[0] else {
            XCTFail("channel data missing")
            return
        }
        var sourceEnergy: Float = 0
        for index in 0..<48_000 {
            let value = Float(sin(2 * Double.pi * 440 * Double(index) / 48_000))
            channel[index] = value
            sourceEnergy += value * value
        }
        if source.format.channelCount > 1, let right = source.floatChannelData?[1] {
            right.update(from: channel, count: 48_000)
        }

        let converted = EarTrainingAudio.convertBuffer(source, to: destFormat)
        XCTAssertNotNil(converted)
        XCTAssertEqual(converted?.format.sampleRate ?? 0, 44_100, accuracy: 0.001)
        let frames = Int(converted?.frameLength ?? 0)
        XCTAssertGreaterThanOrEqual(frames, 44_000)
        XCTAssertLessThanOrEqual(frames, 44_200)

        guard let outCh = converted?.floatChannelData?[0] else {
            XCTFail("converted channel missing")
            return
        }
        var convertedEnergy: Float = 0
        for index in 0..<frames {
            convertedEnergy += outCh[index] * outCh[index]
        }
        XCTAssertGreaterThan(convertedEnergy, sourceEnergy * 0.5)
    }
}
