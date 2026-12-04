import XCTest
@testable import Jazzify

final class PolyPitchPleaseSensitivityTests: XCTestCase {
    func testThresholdsAtDefaultSensitivity() {
        let thresholds = PolyPitchPleaseSensitivity.thresholds(for: 5)
        XCTAssertEqual(thresholds.on, 0.6, accuracy: 0.0001)
        XCTAssertEqual(thresholds.off, 0.36, accuracy: 0.0001)
        XCTAssertEqual(thresholds.expectedOnLevel, 0.45, accuracy: 0.0001)
        XCTAssertEqual(thresholds.strong, 0.9, accuracy: 0.0001)
    }

    func testThresholdsAtExtremesAndOrdering() {
        let low = PolyPitchPleaseSensitivity.thresholds(for: 1)
        let high = PolyPitchPleaseSensitivity.thresholds(for: 10)
        XCTAssertEqual(low.on, 0.8, accuracy: 0.0001)
        XCTAssertEqual(high.on, 0.35, accuracy: 0.0001)
        XCTAssertEqual(high.off, 0.2, accuracy: 0.0001)
        XCTAssertEqual(high.expectedOnLevel, 0.28, accuracy: 0.0001)
        XCTAssertEqual(high.strong, 0.75, accuracy: 0.0001)
        for thresholds in [low, high] {
            XCTAssertLessThan(thresholds.off, thresholds.expectedOnLevel)
            XCTAssertLessThan(thresholds.expectedOnLevel, thresholds.on)
            XCTAssertLessThan(thresholds.on, thresholds.strong)
        }
    }

    func testSpeakerThresholdRelaxation() {
        XCTAssertEqual(
            PolyPitchPleaseSensitivity.speakerNoteOnThresholdRelaxationDb(for: 5),
            0,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            PolyPitchPleaseSensitivity.speakerNoteOnThresholdRelaxationDb(for: 10),
            -7.5,
            accuracy: 0.0001
        )
        let quietFive = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false,
            effectiveOutputLevel: 0,
            micSensitivity: 5
        )
        let quietTen = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false,
            effectiveOutputLevel: 0,
            micSensitivity: 10
        )
        XCTAssertLessThan(quietTen, quietFive)
        XCTAssertEqual(
            VoiceInputAudioPolicy.noteOnThresholdDb(hasHeadphones: true, effectiveOutputLevel: 1, micSensitivity: 1),
            -120,
            accuracy: 0.01
        )
    }
}