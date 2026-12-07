import XCTest
@testable import Jazzify

final class PolyPitchPleaseSensitivityTests: XCTestCase {
    func testThresholdsAtDefaultSensitivity() {
        let thresholds = PolyPitchPleaseSensitivity.thresholds(for: 3)
        XCTAssertEqual(thresholds.on, 0.6, accuracy: 0.0001)
        XCTAssertEqual(thresholds.off, 0.36, accuracy: 0.0001)
        XCTAssertEqual(thresholds.expectedOnLevel, 0.45, accuracy: 0.0001)
        XCTAssertEqual(thresholds.strong, 0.9, accuracy: 0.0001)
    }

    func testThresholdsAtExtremesAndOrdering() {
        let low = PolyPitchPleaseSensitivity.thresholds(for: 1)
        let high = PolyPitchPleaseSensitivity.thresholds(for: 5)
        XCTAssertEqual(low.on, 0.8, accuracy: 0.0001)
        XCTAssertEqual(high.on, 0.43152, accuracy: 0.0001)
        XCTAssertEqual(high.off, 0.24984, accuracy: 0.0001)
        XCTAssertEqual(high.expectedOnLevel, 0.3204, accuracy: 0.0001)
        XCTAssertEqual(high.strong, 0.69264, accuracy: 0.0001)
        for thresholds in [low, high] {
            XCTAssertLessThan(thresholds.off, thresholds.expectedOnLevel)
            XCTAssertLessThan(thresholds.expectedOnLevel, thresholds.on)
            XCTAssertLessThan(thresholds.on, thresholds.strong)
        }
    }

    func testSpeakerThresholdRelaxation() {
        XCTAssertEqual(
            PolyPitchPleaseSensitivity.speakerNoteOnThresholdRelaxationDb(for: 3),
            0,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            PolyPitchPleaseSensitivity.speakerNoteOnThresholdRelaxationDb(for: 5),
            -10.8,
            accuracy: 0.0001
        )
        let quietThree = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false,
            effectiveOutputLevel: 0,
            micSensitivity: 3
        )
        let quietFive = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false,
            effectiveOutputLevel: 0,
            micSensitivity: 5
        )
        XCTAssertLessThan(quietFive, quietThree)
        XCTAssertEqual(
            VoiceInputAudioPolicy.noteOnThresholdDb(hasHeadphones: true, effectiveOutputLevel: 1, micSensitivity: 1),
            -120,
            accuracy: 0.01
        )
    }
}