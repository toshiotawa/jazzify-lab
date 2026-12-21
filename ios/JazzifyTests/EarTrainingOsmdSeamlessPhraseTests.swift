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
}