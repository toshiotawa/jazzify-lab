import AVFoundation
import XCTest
@testable import Jazzify

final class EarTrainingOsmdSeamlessPhraseTests: XCTestCase {
    func testSeamlessEligibility() {
        XCTAssertTrue(
            EarTrainingOsmdSeamlessPhrase.shouldUseMultiPhraseSeamlessPlayback(
                .init(phraseCount: 2, selfPaced: false, tutorial: false, timingCalibrationMode: false)
            )
        )
        XCTAssertFalse(
            EarTrainingOsmdSeamlessPhrase.shouldUseMultiPhraseSeamlessPlayback(
                .init(phraseCount: 2, selfPaced: false, tutorial: true, timingCalibrationMode: false)
            )
        )
    }

    func testCountInOnlyOnFirstPhrase() {
        XCTAssertEqual(
            EarTrainingOsmdSeamlessPhrase.countInBeatsForPhrase(seamless: true, phraseIndex: 0, stageCountInBeats: 4),
            4
        )
        XCTAssertEqual(
            EarTrainingOsmdSeamlessPhrase.countInBeatsForPhrase(seamless: true, phraseIndex: 1, stageCountInBeats: 4),
            0
        )
    }

    func testBeatGridOffset() {
        let beat = 0.5
        XCTAssertEqual(
            EarTrainingOsmdSeamlessPhrase.nextPhraseOffsetSec(
                priorPhraseMusicalDurationsSec: [2.0, 2.0],
                beatDurationSec: beat
            ),
            4.0,
            accuracy: 1e-9
        )
    }

    func testChainRenderHostTimeSubtractsOutputLatency() {
        let audible = AVAudioTime.hostTime(forSeconds: 12)
        XCTAssertEqual(
            EarTrainingOsmdSeamlessPhrase.chainRenderHostTime(audibleHostTime: audible, outputLatencySec: 0),
            audible
        )
        let compensated = EarTrainingOsmdSeamlessPhrase.chainRenderHostTime(
            audibleHostTime: audible,
            outputLatencySec: 0.04
        )
        let delta = AVAudioTime.seconds(forHostTime: audible) - AVAudioTime.seconds(forHostTime: compensated)
        XCTAssertEqual(delta, 0.04, accuracy: 0.000_001)
        XCTAssertEqual(
            EarTrainingOsmdSeamlessPhrase.chainRenderHostTime(audibleHostTime: audible, outputLatencySec: .nan),
            audible
        )
    }

    func testChainRenderHostTimeIgnoresPracticeSpeed() {
        let audible = AVAudioTime.hostTime(forSeconds: 8)
        let compensated = EarTrainingOsmdSeamlessPhrase.chainRenderHostTime(
            audibleHostTime: audible,
            outputLatencySec: 0.02
        )
        let delta = AVAudioTime.seconds(forHostTime: audible) - AVAudioTime.seconds(forHostTime: compensated)
        XCTAssertEqual(delta, 0.02, accuracy: 0.000_001)
    }

    func testChainScheduleRejectsPastRenderTime() {
        let now = AVAudioTime.hostTime(forSeconds: 5)
        XCTAssertFalse(
            EarTrainingOsmdSeamlessPhrase.isChainRenderHostTimeSchedulable(
                renderHostTime: now,
                nowHostTime: now
            )
        )
        XCTAssertTrue(
            EarTrainingOsmdSeamlessPhrase.isChainRenderHostTimeSchedulable(
                renderHostTime: now &+ AVAudioTime.hostTime(forSeconds: 0.01),
                nowHostTime: now
            )
        )
    }

    func testFinishDoesNotRestartAfterChainHandoff() {
        XCTAssertFalse(
            EarTrainingOsmdSeamlessPhrase.shouldRestartPhraseAfterFinish(
                seamless: true,
                didChainHandoff: true
            )
        )
        XCTAssertTrue(
            EarTrainingOsmdSeamlessPhrase.shouldRestartPhraseAfterFinish(
                seamless: true,
                didChainHandoff: false
            )
        )
        XCTAssertTrue(
            EarTrainingOsmdSeamlessPhrase.shouldRestartPhraseAfterFinish(
                seamless: false,
                didChainHandoff: true
            )
        )
    }

    func testHandoffCleanupIgnoresCompletedTargets() {
        let cleanup = EarTrainingOsmdSeamlessPhrase.collectHandoffCleanup([
            .init(completed: true, failed: false, osuCircleEffectId: 11, hammerEffectId: 12),
        ])
        XCTAssertEqual(
            cleanup,
            .init(failTargetIndices: [], dismissCircleEffectIds: [], retargetHammerEffectIds: [])
        )
    }

    func testHandoffCleanupCollectsCircleAndHammerForUnresolvedTarget() {
        let cleanup = EarTrainingOsmdSeamlessPhrase.collectHandoffCleanup([
            .init(completed: true, failed: false, osuCircleEffectId: nil, hammerEffectId: nil),
            .init(completed: false, failed: false, osuCircleEffectId: 21, hammerEffectId: 22),
        ])
        XCTAssertEqual(
            cleanup,
            .init(failTargetIndices: [1], dismissCircleEffectIds: [21], retargetHammerEffectIds: [22])
        )
    }

    func testHandoffCleanupRetargetsHammerOnlyWhenMissAlreadySettled() {
        let cleanup = EarTrainingOsmdSeamlessPhrase.collectHandoffCleanup([
            .init(completed: false, failed: true, osuCircleEffectId: nil, hammerEffectId: 32),
        ])
        XCTAssertEqual(
            cleanup,
            .init(failTargetIndices: [], dismissCircleEffectIds: [], retargetHammerEffectIds: [32])
        )
    }
}