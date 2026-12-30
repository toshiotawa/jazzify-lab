import XCTest
@testable import Jazzify

final class PitchOnsetTrackerTests: XCTestCase {
    private struct GoldenConfig: Decodable {
        let onsetLevelDb: Double
        let releaseLevelDb: Double
        let minConfidence: Double
        let pitchStableFrames: Int
        let releaseFrames: Int
        let minNoteFrames: Int
        let attackRiseDb: Double
        let retriggerGuardFrames: Int
        let centsTolerance: Double
        let onsetImmediateConfidence: Double?
    }

    private struct GoldenFrame: Decodable {
        let prediction: Double
        let confidence: Double
        let volume: Double
    }

    private struct GoldenEvent: Decodable, Equatable {
        let type: String
        let note: Int
        let frameIndex: Int
        let onsetFrameIndex: Int?
    }

    private struct GoldenFixture: Decodable {
        let config: GoldenConfig
        let frames: [GoldenFrame]
        let expectedEvents: [GoldenEvent]
    }

    func testMatchesGoldenFixture() throws {
        let bundle = Bundle(for: PitchOnsetTrackerTests.self)
        let url = bundle.url(forResource: "onsetGolden", withExtension: "json")
            ?? URL(fileURLWithPath: #filePath)
                .deletingLastPathComponent()
                .deletingLastPathComponent()
                .deletingLastPathComponent()
                .appendingPathComponent("src/utils/pitchInput/__fixtures__/onsetGolden.json")
        let data = try Data(contentsOf: url)
        let fixture = try JSONDecoder().decode(GoldenFixture.self, from: data)

        var config = PitchOnsetTrackerConfig()
        config.onsetLevelDb = fixture.config.onsetLevelDb
        config.releaseLevelDb = fixture.config.releaseLevelDb
        config.minConfidence = fixture.config.minConfidence
        config.pitchStableFrames = fixture.config.pitchStableFrames
        config.releaseFrames = fixture.config.releaseFrames
        config.minNoteFrames = fixture.config.minNoteFrames
        config.attackRiseDb = fixture.config.attackRiseDb
        config.retriggerGuardFrames = fixture.config.retriggerGuardFrames
        config.centsTolerance = fixture.config.centsTolerance
        if let immediate = fixture.config.onsetImmediateConfidence {
            config.onsetImmediateConfidence = immediate
        }

        let tracker = PitchOnsetTracker(config: config)
        var allEvents: [GoldenEvent] = []

        for (index, frame) in fixture.frames.enumerated() {
            let pitchFrame = PitchFrame(
                prediction: frame.prediction,
                confidence: frame.confidence,
                volume: frame.volume
            )
            let events = tracker.processFrame(pitchFrame, frameIndex: index)
            for event in events {
                switch event {
                case let .noteOn(note, frameIndex, onsetFrameIndex):
                    allEvents.append(
                        GoldenEvent(
                            type: "noteOn",
                            note: note,
                            frameIndex: frameIndex,
                            onsetFrameIndex: onsetFrameIndex
                        )
                    )
                case let .noteOff(note, frameIndex):
                    allEvents.append(
                        GoldenEvent(type: "noteOff", note: note, frameIndex: frameIndex, onsetFrameIndex: nil)
                    )
                }
            }
        }

        XCTAssertEqual(allEvents, fixture.expectedEvents)
    }

    func testIgnoresNonFinitePredictionWithoutCrashing() {
        let tracker = PitchOnsetTracker()
        let loud = PitchFrame(prediction: .infinity, confidence: 0.95, volume: 0.5)
        let nan = PitchFrame(prediction: .nan, confidence: 0.95, volume: 0.5)
        let huge = PitchFrame(prediction: 1_000_000, confidence: 0.95, volume: 0.5)

        XCTAssertTrue(tracker.processFrame(loud, frameIndex: 0).isEmpty)
        XCTAssertTrue(tracker.processFrame(nan, frameIndex: 1).isEmpty)
        XCTAssertTrue(tracker.processFrame(huge, frameIndex: 2).isEmpty)
        XCTAssertEqual(tracker.getCurrentNote(), -1)
    }

    func testIgnoresNonFiniteConfidenceOrVolume() {
        let tracker = PitchOnsetTracker()
        let badConfidence = PitchFrame(prediction: 60, confidence: .nan, volume: 0.5)
        let badVolume = PitchFrame(prediction: 60, confidence: 0.95, volume: -.infinity)

        XCTAssertTrue(tracker.processFrame(badConfidence, frameIndex: 0).isEmpty)
        XCTAssertTrue(tracker.processFrame(badVolume, frameIndex: 1).isEmpty)
        XCTAssertEqual(tracker.getCurrentNote(), -1)
    }

    func testKeepsCurrentNoteWhilePredictionStaysWithin50Cents() {
        XCTAssertEqual(PitchOnsetTrackerConfig().centsTolerance, 50)
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.onsetImmediateConfidence = 2
        config.fastResponse = true
        config.fastLegatoConfidence = 0.8
        let tracker = PitchOnsetTracker(config: config)
        let voiced60 = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let within50 = PitchFrame(prediction: 60.5, confidence: 0.9, volume: 0.01)

        _ = tracker.processFrame(voiced60, frameIndex: 0)
        XCTAssertTrue(tracker.processFrame(within50, frameIndex: 1).isEmpty)
        XCTAssertEqual(tracker.getCurrentNote(), 60)
    }

    func testSwitchesPitchWhenPredictionExceeds50Cents() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.onsetImmediateConfidence = 2
        config.fastResponse = true
        config.fastLegatoConfidence = 0.8
        let tracker = PitchOnsetTracker(config: config)
        let voiced60 = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let beyond50 = PitchFrame(prediction: 60.51, confidence: 0.9, volume: 0.01)

        _ = tracker.processFrame(voiced60, frameIndex: 0)
        let events = tracker.processFrame(beyond50, frameIndex: 1)
        XCTAssertEqual(events.count, 2)
        if case let .noteOff(note, frameIndex) = events[0] {
            XCTAssertEqual(note, 60)
            XCTAssertEqual(frameIndex, 1)
        } else {
            XCTFail("expected noteOff")
        }
        if case let .noteOn(note, frameIndex, onsetFrameIndex) = events[1] {
            XCTAssertEqual(note, 61)
            XCTAssertEqual(frameIndex, 1)
            XCTAssertEqual(onsetFrameIndex, 1)
        } else {
            XCTFail("expected noteOn")
        }
        XCTAssertEqual(tracker.getCurrentNote(), 61)
    }

    func testIgnoresOctaveJumpWithoutAttackRiseWhileSustaining() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced60 = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let voiced72 = PitchFrame(prediction: 72, confidence: 0.9, volume: 0.0105)

        _ = tracker.processFrame(voiced60, frameIndex: 0)
        _ = tracker.processFrame(voiced60, frameIndex: 1)
        XCTAssertTrue(tracker.processFrame(voiced72, frameIndex: 2).isEmpty)
        XCTAssertEqual(tracker.getCurrentNote(), 60)
    }

    func testScalesMinConfidenceWithSensitivity() {
        // UI 1..5 = 旧10段階レベル 2/4/6/8/12
        let expected = [0.6125, 0.5375, 0.47, 0.41, 0.24]
        for (index, value) in expected.enumerated() {
            let config = PitchOnsetSensitivity.scaleConfig(sensitivity: index + 1)
            XCTAssertEqual(config.minConfidence, value, accuracy: 0.0001)
            XCTAssertEqual(PitchOnsetSensitivity.monoLevel(forUI: index + 1), [2.0, 4, 6, 8, 12][index])
        }
        XCTAssertGreaterThan(
            PitchOnsetSensitivity.scaleConfig(sensitivity: 1).onsetLevelDb,
            PitchOnsetSensitivity.scaleConfig(sensitivity: 5).onsetLevelDb)
        XCTAssertEqual(PitchOnsetSensitivity.monoLevel(forUI: 0), 2)
        XCTAssertEqual(PitchOnsetSensitivity.monoLevel(forUI: 9), 12)
    }

    func testMonoSensitivityHasTenDistinctLevelsAndKeepsFiveUIValues() {
        let confidence = [0.65, 0.6125, 0.575, 0.5375, 0.5, 0.47, 0.44, 0.41, 0.30, 0.28, 0.26, 0.24]
        for (index, value) in confidence.enumerated() {
            let config = PitchOnsetSensitivity.scaleConfig(sensitivity: index + 1, scale: .mono10)
            XCTAssertEqual(config.minConfidence, value, accuracy: 0.00001)
            XCTAssertEqual(config.onsetLevelDb, -35 + Double(4 - index) * 1.7, accuracy: 0.00001)
            XCTAssertEqual(config.releaseLevelDb, config.onsetLevelDb - 10, accuracy: 0.00001)
        }
        for (index, level) in [2, 4, 6, 8, 12].enumerated() {
            let ui = PitchOnsetSensitivity.scaleConfig(sensitivity: index + 1)
            XCTAssertEqual(ui.onsetLevelDb, -35 + (5 - Double(level)) * 1.7, accuracy: 0.00001)
            XCTAssertEqual(ui, PitchOnsetSensitivity.scaleConfig(sensitivity: level, scale: .mono10))
        }
        XCTAssertEqual(PitchOnsetSensitivity.scaleConfig(sensitivity: 0, scale: .mono10), PitchOnsetSensitivity.scaleConfig(sensitivity: 1, scale: .mono10))
        XCTAssertEqual(PitchOnsetSensitivity.scaleConfig(sensitivity: 13, scale: .mono10), PitchOnsetSensitivity.scaleConfig(sensitivity: 12, scale: .mono10))
        XCTAssertEqual(PitchOnsetSensitivity.scaleConfig(sensitivity: 12, scale: .mono10).onsetLevelDb, -46.9, accuracy: 0.00001)
    }

    func testSwitchesLegatoInOneFrameOnlyWhenFastResponseAndConfidenceIsAtLeast08() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 2
        config.fastResponse = true
        config.fastLegatoConfidence = 0.8
        let tracker = PitchOnsetTracker(config: config)
        let voiced60 = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let voiced64 = PitchFrame(prediction: 64, confidence: 0.8, volume: 0.012)

        _ = tracker.processFrame(voiced60, frameIndex: 0)
        let events = tracker.processFrame(voiced64, frameIndex: 1)
        XCTAssertEqual(events.count, 2)
        if case let .noteOff(note, frameIndex) = events[0] {
            XCTAssertEqual(note, 60)
            XCTAssertEqual(frameIndex, 1)
        } else {
            XCTFail("Expected noteOff first")
        }
        if case let .noteOn(note, frameIndex, onsetFrameIndex) = events[1] {
            XCTAssertEqual(note, 64)
            XCTAssertEqual(frameIndex, 1)
            XCTAssertEqual(onsetFrameIndex, 1)
        } else {
            XCTFail("Expected noteOn second")
        }
    }

    func testUsesTwoHitsInThreeFramesWhenFastResponseIsOff() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 4
        config.fastResponse = false
        let tracker = PitchOnsetTracker(config: config)
        let voiced60 = PitchFrame(prediction: 60, confidence: 0.95, volume: 0.01)
        let voiced64 = PitchFrame(prediction: 64, confidence: 0.95, volume: 0.012)

        _ = tracker.processFrame(voiced60, frameIndex: 0)
        XCTAssertTrue(tracker.processFrame(voiced64, frameIndex: 1).isEmpty)
        let events = tracker.processFrame(voiced64, frameIndex: 2)
        XCTAssertEqual(events.count, 2)
        if case let .noteOff(note, frameIndex) = events[0] {
            XCTAssertEqual(note, 60)
            XCTAssertEqual(frameIndex, 2)
        } else {
            XCTFail("Expected noteOff first")
        }
        if case let .noteOn(note, frameIndex, onsetFrameIndex) = events[1] {
            XCTAssertEqual(note, 64)
            XCTAssertEqual(frameIndex, 2)
            XCTAssertEqual(onsetFrameIndex, 1)
        } else {
            XCTFail("Expected noteOn second")
        }
    }

    func testAdoptsExpectedPitchClassAfterTwoFramesBelowNormalConfidence() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 4
        config.minConfidence = 0.5
        config.expectedAssistConfidence = 0.38
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchMask(1 << 10)
        let bb = PitchFrame(prediction: 58, confidence: 0.38, volume: 0.01)
        XCTAssertTrue(tracker.processFrame(bb, frameIndex: 0).isEmpty)
        let events = tracker.processFrame(bb, frameIndex: 1)
        XCTAssertEqual(events.count, 1)
        if case let .noteOn(note, frameIndex, onsetFrameIndex) = events[0] {
            XCTAssertEqual(note, 58)
            XCTAssertEqual(frameIndex, 1)
            XCTAssertEqual(onsetFrameIndex, 0)
        } else {
            XCTFail("Expected noteOn")
        }
    }

    func testDoesNotAdoptNonExpectedPitchAtAssistConfidence() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 4
        config.minConfidence = 0.5
        config.expectedAssistConfidence = 0.38
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchMask(1 << 10)
        let other = PitchFrame(prediction: 60, confidence: 0.38, volume: 0.01)
        XCTAssertTrue(tracker.processFrame(other, frameIndex: 0).isEmpty)
        XCTAssertEqual(tracker.getCurrentNote(), -1)
    }

    func testDoesNotEmitNoteOffWhenOnlyConfidenceDips() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.releaseFrames = 2
        config.minNoteFrames = 1
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let lowConfidence = PitchFrame(prediction: 60, confidence: 0.1, volume: 0.01)

        _ = tracker.processFrame(voiced, frameIndex: 0)
        _ = tracker.processFrame(lowConfidence, frameIndex: 1)
        _ = tracker.processFrame(lowConfidence, frameIndex: 2)
        XCTAssertEqual(tracker.getCurrentNote(), 60)
        XCTAssertTrue(tracker.processFrame(lowConfidence, frameIndex: 3).isEmpty)
    }

    func testDoesNotImmediateNoteOnForMultiCandidateExpectedAssist() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 4
        config.expectedAssistConfidence = 0.38
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: (1 << 0) | (1 << 2) | (1 << 4), midis: [60, 62, 64])
        let d = PitchFrame(prediction: 62, confidence: 0.38, volume: 0.01)
        XCTAssertTrue(tracker.processFrame(d, frameIndex: 0).isEmpty)
        XCTAssertEqual(tracker.getCurrentNote(), -1)
    }

    func testExpectedOctaveJumpRequiresANewAttackEvenWhenStable() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = false
        config.attackRiseDb = 6
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        let c4 = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let c5a = PitchFrame(prediction: 72, confidence: 0.9, volume: 0.0105)
        let c5b = PitchFrame(prediction: 72, confidence: 0.9, volume: 0.0105)

        let startEvents = tracker.processFrame(c4, frameIndex: 0)
        XCTAssertEqual(startEvents.count, 1)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [72])
        // A stable harmonic without a second attack is still the held C4.
        XCTAssertTrue(tracker.processFrame(c5a, frameIndex: 1).isEmpty)
        for index in 2..<12 {
            XCTAssertTrue(tracker.processFrame(c5b, frameIndex: index).isEmpty)
        }
        XCTAssertEqual(tracker.getCurrentNote(), 60)

        let dip = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.001)
        XCTAssertTrue(tracker.processFrame(dip, frameIndex: 12).isEmpty)
        let events = tracker.processFrame(c5b, frameIndex: 13)
        XCTAssertEqual(events, [
            .noteOff(note: 60, frameIndex: 13),
            .noteOn(note: 72, frameIndex: 13, onsetFrameIndex: 13),
        ])
        XCTAssertEqual(tracker.getCurrentNote(), 72)
    }

    func testEmitsOneNoteOnDuringMonotonicAttackWithRepeatMask() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 6
        config.attackRiseDb = 6
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        var noteOnCount = 0
        for frameIndex in 0..<20 {
            let volume = 0.001 * pow(10, Double(frameIndex) * 0.08)
            let events = tracker.processFrame(
                PitchFrame(prediction: 60, confidence: 0.9, volume: volume),
                frameIndex: frameIndex
            )
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 1)
    }

    func testRetriggersLegatoSameNoteWithRepeatMask() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let dip = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.0063)
        let rise = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.016)
        var noteOnCount = 0
        for (frame, index) in [(peak, 0), (peak, 1), (peak, 2), (dip, 3), (dip, 4), (rise, 5), (rise, 6)] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 2)
    }

    func testEmitsNoteOnAfterRetriggerGuardWithoutAttackRise() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.releaseFrames = 1
        config.minNoteFrames = 1
        config.attackRiseDb = 80
        config.retriggerLookbackFrames = 4
        config.retriggerGuardFrames = 6
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let quiet = PitchFrame(prediction: 60, confidence: 0.9, volume: 1e-8)

        _ = tracker.processFrame(voiced, frameIndex: 0)
        _ = tracker.processFrame(quiet, frameIndex: 1)
        for frameIndex in 2..<7 {
            _ = tracker.processFrame(quiet, frameIndex: frameIndex)
        }
        let events = tracker.processFrame(voiced, frameIndex: 7)
        XCTAssertEqual(events.count, 1)
        if case let .noteOn(note, frameIndex, _) = events[0] {
            XCTAssertEqual(note, 60)
            XCTAssertEqual(frameIndex, 7)
        } else {
            XCTFail("Expected noteOn")
        }
    }

    func testSuppressesRepeatModeSameMidiPitchWobbleWithoutVolumeDip() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let flat = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let wobbleA = PitchFrame(prediction: 60.45, confidence: 0.9, volume: 0.01)
        let wobbleB = PitchFrame(prediction: 59.55, confidence: 0.9, volume: 0.01)
        var noteOnCount = 0
        for (frame, index) in [
            (flat, 0), (flat, 1), (wobbleA, 2), (wobbleB, 3), (wobbleA, 4), (flat, 5),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 1)
    }

    func testSuppressesRepeatModeNeighborSemitoneWobbleWithoutVolumeDip() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        config.fastResponse = false
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let flat = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let neighbor = PitchFrame(prediction: 61, confidence: 0.9, volume: 0.01)
        var noteOnCount = 0
        for (frame, index) in [
            (flat, 0), (flat, 1), (neighbor, 2), (neighbor, 3), (flat, 4), (flat, 5),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 1)
    }

    func testSuppressesRepeatModeSlowTroughRecoveryWithoutFastRise() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.retriggerLookbackFrames = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let dip = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.0063)
        var noteOnCount = 0
        for (frame, index) in [(peak, 0), (peak, 1), (peak, 2), (dip, 3), (dip, 4)] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        for step in 1...12 {
            let volume = 0.0063 + ((0.017 - 0.0063) * Double(step)) / 12.0
            let frame = PitchFrame(prediction: 60, confidence: 0.9, volume: volume)
            let events = tracker.processFrame(frame, frameIndex: 4 + step)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 1)
    }

    func testRetriggersRepeatModeNoteAfterDipAndRiseDuringSemitoneWobble() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let wobble = PitchFrame(prediction: 61, confidence: 0.9, volume: 0.01)
        let dip = PitchFrame(prediction: 60.45, confidence: 0.9, volume: 0.0063)
        let rise = PitchFrame(prediction: 59.55, confidence: 0.9, volume: 0.016)
        var noteOnCount = 0
        for (frame, index) in [
            (peak, 0), (peak, 1), (peak, 2), (wobble, 3),
            (dip, 4), (dip, 5), (rise, 6), (rise, 7),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 2)
    }

    func testSuppressesRepeatModeDistantUnexpectedPitchDetour() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [67], repeatPitchClassMask: 1 << 7)
        let g4 = PitchFrame(prediction: 67, confidence: 0.9, volume: 0.01)
        let detour = PitchFrame(prediction: 86, confidence: 0.9, volume: 0.01)
        var noteOnCount = 0
        for (frame, index) in [
            (g4, 0), (g4, 1), (detour, 2), (detour, 3), (g4, 4), (g4, 5),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 1)
    }

    func testRetriggersRepeatModeNoteWhenTroughIsOnlyOnUnvoicedFrames() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.repeatAttackWindowMs = 40
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let dipUnvoiced = PitchFrame(prediction: 60, confidence: 0.1, volume: 0.00001)
        let rise = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.016)
        var noteOnCount = 0
        for (frame, index) in [
            (peak, 0), (peak, 1), (peak, 2),
            (dipUnvoiced, 3), (dipUnvoiced, 4),
            (rise, 5), (rise, 6),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 2)
    }

    func testBackdatesRepeatModeRetriggerOnsetFrameIndexToTroughPlusOne() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.repeatAttackWindowMs = 40
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let dipUnvoiced = PitchFrame(prediction: 60, confidence: 0.1, volume: 0.00001)
        let rise = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.016)
        var onsetFrames: [Int] = []
        for (frame, index) in [
            (peak, 0), (peak, 1), (peak, 2),
            (dipUnvoiced, 3), (dipUnvoiced, 4),
            (rise, 5), (rise, 6),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            for event in events {
                if case let .noteOn(_, _, onsetFrameIndex) = event {
                    onsetFrames.append(onsetFrameIndex)
                }
            }
        }
        XCTAssertEqual(onsetFrames, [0, 5])
        XCTAssertLessThan(onsetFrames[1], 6)
    }

    func testDiscontinuityRecoveryDoesNotScoreSustainButAcceptsNewAttack() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1, midis: [60], repeatPitchClassMask: 1)
        let held = PitchFrame(prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -20)
        _ = tracker.processFrame(held, frameIndex: 0)
        _ = tracker.processFrame(held, frameIndex: 1)
        XCTAssertEqual(tracker.flushActiveNote(frameIndex: 10, preserveRepeatGate: true).count, 1)
        let octave = PitchFrame(prediction: 72, confidence: 0.99, volume: 0.01, attackDb: -20)
        XCTAssertTrue(tracker.processFrame(octave, frameIndex: 0).isEmpty)
        XCTAssertTrue(tracker.processFrame(octave, frameIndex: 1).isEmpty)
        XCTAssertTrue(tracker.processFrame(held, frameIndex: 2).isEmpty)
        let dip = PitchFrame(prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -30)
        _ = tracker.processFrame(dip, frameIndex: 3)
        _ = tracker.processFrame(dip, frameIndex: 4)
        let attack = PitchFrame(prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -18)
        let events = tracker.processFrame(attack, frameIndex: 5)
        XCTAssertTrue(events.contains { event in
            if case .noteOn(note: 60, frameIndex: _, onsetFrameIndex: _) = event { return true }
            return false
        })
    }

    func testReleasedRepeatPitchCannotBypassAttackGateThroughOctaveChange() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.releaseFrames = 1
        config.minNoteFrames = 1
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1, midis: [60, 72], repeatPitchClassMask: 1)
        let held = PitchFrame(prediction: 60, confidence: 0.99, volume: 0.01, attackDb: -20)
        _ = tracker.processFrame(held, frameIndex: 0)
        _ = tracker.processFrame(held, frameIndex: 1)
        let silent = PitchFrame(prediction: 0, confidence: 0, volume: 1e-8, attackDb: -20)
        _ = tracker.processFrame(silent, frameIndex: 2)
        let octave = PitchFrame(prediction: 72, confidence: 0.99, volume: 0.01, attackDb: -20)
        XCTAssertTrue(tracker.processFrame(octave, frameIndex: 3).isEmpty)
        XCTAssertTrue(tracker.processFrame(octave, frameIndex: 4).isEmpty)
    }

    func testAcceptsSamePitchClassOnDifferentOctaveWithoutPeakRecoveryInAttackBand() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.releaseFrames = 1
        config.minNoteFrames = 1
        config.retriggerGuardFrames = 6
        config.repeatDipDb = 3
        config.repeatRiseDb = 6
        config.repeatPeakRecoveryMaxDropDb = 6
        config.onsetImmediateConfidence = 2
        config.releaseLevelDb = -35
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 2, midis: [74], repeatPitchClassMask: 1 << 2)
        let d5 = PitchFrame(prediction: 74, confidence: 0.9, volume: 0.01, attackDb: -18)
        let d5Held = PitchFrame(prediction: 74, confidence: 0.9, volume: 0.004, attackDb: -30)
        let d5Dip = PitchFrame(prediction: 74, confidence: 0.9, volume: 0.004, attackDb: -32)
        let silent = PitchFrame(prediction: 0, confidence: 0, volume: 1e-8, attackDb: -50)
        let d4 = PitchFrame(prediction: 62, confidence: 0.9, volume: 0.01, attackDb: -26)
        var noteOns: [Int] = []
        for (frame, index) in [
            (d5, 0), (d5, 1), (d5Held, 2), (d5Dip, 3), (silent, 4), (d4, 10), (d4, 11),
        ] {
            for event in tracker.processFrame(frame, frameIndex: index) {
                if case let .noteOn(note, _, _) = event {
                    noteOns.append(note)
                }
            }
        }
        XCTAssertEqual(noteOns, [74, 62])
    }

    func testSuppressesRepeatRetriggerOnDecayTailBounceWithoutConfidence() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 3
        config.repeatRiseDb = 6
        config.repeatPeakRecoveryMaxDropDb = 6
        config.onsetImmediateConfidence = 2
        config.onsetLevelDb = -35
        config.releaseLevelDb = -45
        config.minConfidence = 0.5
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 2, midis: [62], repeatPitchClassMask: 1 << 2)
        let peak = PitchFrame(prediction: 62, confidence: 0.9, volume: 0.01, attackDb: -18)
        let decay = PitchFrame(prediction: 62, confidence: 0.05, volume: 0.00004, attackDb: -52)
        let bounce = PitchFrame(prediction: 62, confidence: 0.05, volume: 0.00004, attackDb: -46)
        var noteOnCount = 0
        var frames: [(PitchFrame, Int)] = [(peak, 0), (peak, 1)]
        for offset in 0..<8 {
            frames.append((decay, 2 + offset))
        }
        for offset in 0..<4 {
            frames.append((bounce, 10 + offset))
        }
        for (frame, index) in frames {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 1)
    }

    func testKeepsRepeatPitchClassMaskAfterReset() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let dip = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.0063)
        let rise = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.016)
        _ = tracker.processFrame(peak, frameIndex: 0)
        tracker.reset()
        var noteOnCount = 0
        for (frame, index) in [
            (peak, 1), (peak, 2), (dip, 3), (dip, 4), (rise, 5), (rise, 6),
        ] {
            let events = tracker.processFrame(frame, frameIndex: index)
            noteOnCount += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 2)
    }

    func testSuppressesSustainingPitchReturnWithinLegatoReturnGuard() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        _ = tracker.processFrame(voiced(76), frameIndex: 0)
        _ = tracker.processFrame(voiced(76), frameIndex: 1)
        _ = tracker.processFrame(voiced(74), frameIndex: 2)
        _ = tracker.processFrame(voiced(74), frameIndex: 3)
        let tail = tracker.processFrame(voiced(76), frameIndex: 4)
            + tracker.processFrame(voiced(76), frameIndex: 5)
        XCTAssertTrue(tail.allSatisfy {
            if case .noteOn = $0 { return false }
            return true
        })
        XCTAssertEqual(tracker.getCurrentNote(), 74)
    }

    func testAcceptsWrittenReturnWithFreshAttackInsideLegatoReturnGuard() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 2
        config.fastResponse = true
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        let tracker = PitchOnsetTracker(config: config)
        let struck = { (midi: Int, attackDb: Double, transientRiseDb: Double) in
            PitchFrame(
                prediction: Double(midi),
                confidence: 0.99,
                volume: 0.01,
                attackDb: attackDb,
                rawLevelDb: attackDb,
                transientRiseDb: transientRiseDb,
                periodicityClarity: 0.95
            )
        }
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60])
        _ = tracker.processFrame(struck(60, -12, 0), frameIndex: 0)
        _ = tracker.processFrame(struck(60, -12, 0), frameIndex: 1)
        tracker.setExpectedPitchCandidates(mask: 1 << 2, midis: [62])
        _ = tracker.processFrame(struck(62, -28, 8), frameIndex: 8)
        _ = tracker.processFrame(struck(62, -14, 7), frameIndex: 9)
        _ = tracker.processFrame(struck(62, -13, 1), frameIndex: 10)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60])
        let backToDo = tracker.processFrame(struck(60, -27, 8), frameIndex: 16)
            + tracker.processFrame(struck(60, -13, 7), frameIndex: 17)
            + tracker.processFrame(struck(60, -12, 1), frameIndex: 18)
        XCTAssertTrue(backToDo.contains(where: {
            if case let .noteOn(note, _, _) = $0 { return note == 60 }
            return false
        }))
    }

    func testEmitsWrittenSemitoneReturnAfterPitchArrivesBeforeAttack() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 2
        config.fastResponse = true
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        let tracker = PitchOnsetTracker(config: config)
        let struck = { (midi: Int, attackDb: Double, transientRiseDb: Double) in
            PitchFrame(
                prediction: Double(midi),
                confidence: 0.99,
                volume: 0.01,
                attackDb: attackDb,
                rawLevelDb: attackDb,
                transientRiseDb: transientRiseDb,
                periodicityClarity: 0.95
            )
        }
        tracker.setExpectedPitchCandidates(mask: 1 << 11, midis: [71])
        _ = tracker.processFrame(struck(71, -12, 0), frameIndex: 0)
        _ = tracker.processFrame(struck(71, -12, 0), frameIndex: 1)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [72])
        _ = tracker.processFrame(struck(72, -14, 7), frameIndex: 8)
        _ = tracker.processFrame(struck(72, -13, 1), frameIndex: 9)
        tracker.setExpectedPitchCandidates(mask: 1 << 11, midis: [71])
        let backToSi = tracker.processFrame(struck(71, -8, 0), frameIndex: 16)
            + tracker.processFrame(struck(71, -11, 0), frameIndex: 17)
            + tracker.processFrame(struck(71, -6, 7), frameIndex: 18)
            + tracker.processFrame(struck(71, -3, 2), frameIndex: 19)
        XCTAssertTrue(backToSi.contains(where: {
            if case let .noteOn(note, _, _) = $0 { return note == 71 }
            return false
        }))
    }

    func testStillSuppressesWrittenReturnWithoutFreshAttackInsideLegatoReturnGuard() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60])
        _ = tracker.processFrame(voiced(60), frameIndex: 0)
        _ = tracker.processFrame(voiced(60), frameIndex: 1)
        tracker.setExpectedPitchCandidates(mask: 1 << 2, midis: [62])
        _ = tracker.processFrame(voiced(62), frameIndex: 2)
        _ = tracker.processFrame(voiced(62), frameIndex: 3)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60])
        let backToDo = tracker.processFrame(voiced(60), frameIndex: 4)
            + tracker.processFrame(voiced(60), frameIndex: 5)
        XCTAssertTrue(backToDo.allSatisfy {
            if case .noteOn = $0 { return false }
            return true
        })
        XCTAssertEqual(tracker.getCurrentNote(), 62)
    }

    func testBlocksPhraseAdvanceChainFromSustainingReturns() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        let sequence = [64, 64, 62, 62, 63, 63, 64, 63, 62]
        var noteOns: [Int] = []
        for (index, midi) in sequence.enumerated() {
            for event in tracker.processFrame(voiced(midi), frameIndex: index) {
                if case let .noteOn(note, _, _) = event {
                    noteOns.append(note)
                }
            }
        }
        XCTAssertEqual(noteOns, [64, 62, 63])
        XCTAssertEqual(tracker.getCurrentNote(), 62)
    }

    func testAllowsLegatoToExpectedPitchClassWhileHoldingRepeatPitch() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        let mask = (1 << 2) | (1 << 4)
        tracker.setExpectedPitchCandidates(mask: mask, midis: [62, 76], repeatPitchClassMask: 0)
        let holdMi = PitchFrame(prediction: 76, confidence: 0.99, volume: 0.01)
        _ = tracker.processFrame(holdMi, frameIndex: 0)
        _ = tracker.processFrame(holdMi, frameIndex: 1)
        let d5 = PitchFrame(prediction: 74, confidence: 0.99, volume: 0.01)
        let events = tracker.processFrame(d5, frameIndex: 2) + tracker.processFrame(d5, frameIndex: 3)
        XCTAssertTrue(events.contains(where: {
            if case let .noteOn(note, _, _) = $0 { return note == 74 }
            return false
        }))
    }

    func testEmitsNoteOffWhenRawLevelDropsBelowPeak() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.releaseFrames = 2
        config.minNoteFrames = 2
        config.releaseLevelDb = -100
        config.releaseRawDropDb = 30
        let tracker = PitchOnsetTracker(config: config)
        let on = PitchFrame(prediction: 60, confidence: 0.99, volume: 0.01, rawLevelDb: -20)
        let tail = PitchFrame(prediction: 60, confidence: 0.05, volume: 0.0001, rawLevelDb: -55)
        _ = tracker.processFrame(on, frameIndex: 0)
        _ = tracker.processFrame(on, frameIndex: 1)
        _ = tracker.processFrame(tail, frameIndex: 2)
        let events = tracker.processFrame(tail, frameIndex: 3)
        XCTAssertTrue(events.contains(where: {
            if case .noteOff = $0 { return true }
            return false
        }))
    }

    func testStillSwitchesLegatoBySemitoneWithoutRepeatMask() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = false
        config.onsetImmediateConfidence = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced60 = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let voiced61 = PitchFrame(prediction: 61, confidence: 0.9, volume: 0.01)

        _ = tracker.processFrame(voiced60, frameIndex: 0)
        _ = tracker.processFrame(voiced60, frameIndex: 1)
        XCTAssertTrue(tracker.processFrame(voiced61, frameIndex: 2).isEmpty)
        let events = tracker.processFrame(voiced61, frameIndex: 3)
        XCTAssertEqual(events.count, 2)
        if case let .noteOff(note, frameIndex) = events[0] {
            XCTAssertEqual(note, 60)
            XCTAssertEqual(frameIndex, 3)
        } else {
            XCTFail("Expected noteOff first")
        }
        if case let .noteOn(note, frameIndex, onsetFrameIndex) = events[1] {
            XCTAssertEqual(note, 61)
            XCTAssertEqual(frameIndex, 3)
            XCTAssertEqual(onsetFrameIndex, 2)
        } else {
            XCTFail("Expected noteOn second")
        }
    }

    func testAllowsLegatoToFWhenHoldingUnacceptedExpectedPitchClass() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        tracker.setExpectedPitchCandidates(mask: 1 << 4, midis: [76])
        _ = tracker.processFrame(voiced(76), frameIndex: 0)
        _ = tracker.processFrame(voiced(76), frameIndex: 1)
        _ = tracker.processFrame(voiced(77), frameIndex: 2)
        _ = tracker.processFrame(voiced(77), frameIndex: 3)
        tracker.setExpectedPitchCandidates(mask: 1 << 5, midis: [77])
        let events = tracker.processFrame(voiced(79), frameIndex: 4)
            + tracker.processFrame(voiced(79), frameIndex: 5)
        XCTAssertTrue(events.contains(where: {
            if case let .noteOn(note, _, _) = $0 { return note == 79 }
            return false
        }))
    }

    func testEmitsNoteOnForExpectedPitchAfterUnacceptedWobbleWithinLegatoReturnGuard() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        tracker.setExpectedPitchCandidates(mask: 1 << 4, midis: [76])
        for index in 0...5 {
            let midi = index < 2 || index >= 4 ? 76 : 77
            _ = tracker.processFrame(voiced(midi), frameIndex: index)
        }
        tracker.setExpectedPitchCandidates(mask: 1 << 5, midis: [77])
        let events = tracker.processFrame(voiced(77), frameIndex: 6)
            + tracker.processFrame(voiced(77), frameIndex: 7)
        XCTAssertTrue(events.contains(where: {
            if case let .noteOn(note, _, _) = $0 { return note == 77 }
            return false
        }))
    }

    func testEmitsNoteOnForExpectedPitchAfterRejectedFlashWithinLegatoReturnGuard() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [79])
        _ = tracker.processFrame(voiced(79), frameIndex: 0)
        _ = tracker.processFrame(voiced(79), frameIndex: 1)
        _ = tracker.processFrame(voiced(76), frameIndex: 2)
        _ = tracker.processFrame(voiced(76), frameIndex: 3)
        _ = tracker.processFrame(voiced(79), frameIndex: 4)
        _ = tracker.processFrame(voiced(79), frameIndex: 5)
        tracker.setExpectedPitchCandidates(mask: 1 << 4, midis: [76])
        let events = tracker.processFrame(voiced(76), frameIndex: 6)
            + tracker.processFrame(voiced(76), frameIndex: 7)
        XCTAssertTrue(events.contains(where: {
            if case let .noteOn(note, _, _) = $0 { return note == 76 }
            return false
        }))
    }

    func testStillSuppressesSustainingReturnOfAcceptedPitchWithinLegatoReturnGuard() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.frameDurationMs = 5
        config.minNoteFrames = 2
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        tracker.setExpectedPitchCandidates(mask: 1 << 4, midis: [76])
        _ = tracker.processFrame(voiced(76), frameIndex: 0)
        _ = tracker.processFrame(voiced(76), frameIndex: 1)
        tracker.setExpectedPitchCandidates(mask: 1 << 5, midis: [77])
        _ = tracker.processFrame(voiced(77), frameIndex: 2)
        _ = tracker.processFrame(voiced(77), frameIndex: 3)
        let events = tracker.processFrame(voiced(76), frameIndex: 4)
            + tracker.processFrame(voiced(76), frameIndex: 5)
        XCTAssertFalse(events.contains(where: {
            if case .noteOn = $0 { return true }
            return false
        }))
        XCTAssertEqual(tracker.getCurrentNote(), 77)
    }

    func testStillHoldsUnexpectedPitchDuringAcceptedSamePitchRepeatWait() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.fastResponse = true
        config.fastLegatoConfidence = 0.5
        config.onsetImmediateConfidence = 2
        config.legatoReturnGuardMs = 100
        config.repeatRetriggerGuardMs = 80
        let tracker = PitchOnsetTracker(config: config)
        let voiced = { (midi: Int) in PitchFrame(prediction: Double(midi), confidence: 0.99, volume: 0.01) }
        tracker.setExpectedPitchCandidates(mask: (1 << 4) | (1 << 5), midis: [76, 77], repeatPitchClassMask: 1 << 4)
        _ = tracker.processFrame(voiced(76), frameIndex: 0)
        _ = tracker.processFrame(voiced(76), frameIndex: 1)
        let events = tracker.processFrame(voiced(79), frameIndex: 2)
            + tracker.processFrame(voiced(79), frameIndex: 3)
        XCTAssertFalse(events.contains(where: {
            if case .noteOn = $0 { return true }
            return false
        }))
        XCTAssertEqual(tracker.getCurrentNote(), 76)
    }

    func testUsesPeriodicityBreakToSeparateHeldNoteFromSamePitchRestrike() {
        struct Point {
            let timeMs: Double
            let db: Double
        }
        func interp(_ points: [Point], _ timeMs: Double) -> Double {
            if timeMs <= points[0].timeMs { return points[0].db }
            for index in 1..<points.count where timeMs <= points[index].timeMs {
                let start = points[index - 1]
                let end = points[index]
                return start.db + (end.db - start.db) * (timeMs - start.timeMs) / (end.timeMs - start.timeMs)
            }
            return points[points.count - 1].db
        }
        let cases: [(String, [Point], [Double], Int)] = [
            ("sustain", [Point(timeMs: 0, db: -60), Point(timeMs: 20, db: -10), Point(timeMs: 600, db: -14)], [20], 1),
            ("steepDip", [Point(timeMs: 0, db: -60), Point(timeMs: 20, db: -10), Point(timeMs: 290, db: -11), Point(timeMs: 300, db: -18), Point(timeMs: 310, db: -11.5), Point(timeMs: 600, db: -13)], [20], 1),
            ("slowDip", [Point(timeMs: 0, db: -60), Point(timeMs: 20, db: -10), Point(timeMs: 250, db: -11), Point(timeMs: 290, db: -18), Point(timeMs: 330, db: -11), Point(timeMs: 600, db: -13)], [20], 1),
            ("smallRise", [Point(timeMs: 0, db: -60), Point(timeMs: 20, db: -10), Point(timeMs: 290, db: -12), Point(timeMs: 300, db: -16), Point(timeMs: 315, db: -11.5), Point(timeMs: 600, db: -13)], [20, 305], 2),
            ("clearRepeat", [Point(timeMs: 0, db: -60), Point(timeMs: 20, db: -10), Point(timeMs: 280, db: -12), Point(timeMs: 300, db: -24), Point(timeMs: 315, db: -10), Point(timeMs: 600, db: -13)], [20, 305], 2),
            ("weakRepeat", [Point(timeMs: 0, db: -60), Point(timeMs: 20, db: -10), Point(timeMs: 280, db: -14), Point(timeMs: 300, db: -28), Point(timeMs: 315, db: -18), Point(timeMs: 600, db: -21)], [20, 305], 2),
        ]
        for (name, envelope, strikes, expected) in cases {
            var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 3)
            config.repeatRetriggerGuardMs = 80
            config.legatoReturnGuardMs = 100
            let tracker = PitchOnsetTracker(config: config)
            tracker.setExpectedPitchCandidates(mask: 1, midis: [60], repeatPitchClassMask: 1)
            var noteOnCount = 0
            for frameIndex in 0..<120 {
                let timeMs = Double(frameIndex) * 5
                let levelDb = interp(envelope, timeMs)
                let sinceStrike = strikes.map { timeMs - $0 }.filter { $0 >= 0 }.min() ?? 1e9
                let events = tracker.processFrame(
                    PitchFrame(
                        prediction: 60,
                        confidence: levelDb > -40 ? 0.9 : 0.1,
                        volume: pow(10, levelDb / 10),
                        attackDb: levelDb,
                        rawLevelDb: levelDb - 20,
                        attackMidi: tracker.getAttackReferenceNote(),
                        periodicityClarity: sinceStrike < 20 ? 0.6 : 0.99
                    ),
                    frameIndex: frameIndex
                )
                noteOnCount += events.filter {
                    if case .noteOn = $0 { return true }
                    return false
                }.count
            }
            XCTAssertEqual(noteOnCount, expected, name)
        }
    }

    func testKeepsVolumeOnlyRepeatGateWhenPeriodicityIsAbsent() {
        var config = PitchOnsetTrackerConfig()
        config.pitchStableFrames = 1
        config.retriggerGuardFrames = 2
        config.repeatDipDb = 2
        config.repeatRiseDb = 4
        config.onsetImmediateConfidence = 2
        config.frameDurationMs = 10
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        let peak = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.01)
        let dip = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.0063)
        let rise = PitchFrame(prediction: 60, confidence: 0.9, volume: 0.016)
        var noteOnCount = 0
        for (frame, index) in [(peak, 0), (peak, 1), (peak, 2), (dip, 3), (dip, 4), (rise, 5), (rise, 6)] {
            noteOnCount += tracker.processFrame(frame, frameIndex: index).filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOnCount, 2)
    }

    func testUsesTransientRiseAndSustainedInstrumentFamilyThresholdsInPeriodicRepeatMode() {
        func runCase(family: PitchOnsetTrackerConfig.InstrumentFamily, clarity: Double, transientRiseDb: Double) -> Int {
            var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 3)
            config.repeatRetriggerGuardMs = 80
            config.legatoReturnGuardMs = 100
            config.instrumentFamily = family
            let tracker = PitchOnsetTracker(config: config)
            tracker.setExpectedPitchCandidates(mask: 1, midis: [60], repeatPitchClassMask: 1)
            var count = 0
            for index in 0..<100 {
                let ms = Double(index) * 5
                var levelDb = -10.0
                if ms < 20 { levelDb = -60 + (ms / 20) * 50 }
                else if ms >= 290 && ms <= 300 { levelDb = -18 }
                else if ms > 300 && ms <= 315 { levelDb = -10 }
                let strikeWindow = ms >= 300 && ms <= 315
                let events = tracker.processFrame(
                    PitchFrame(
                        prediction: 60,
                        confidence: levelDb > -40 ? 0.9 : 0.1,
                        volume: pow(10, levelDb / 10),
                        attackDb: levelDb,
                        rawLevelDb: levelDb - 20,
                        transientRiseDb: strikeWindow ? transientRiseDb : 0,
                        periodicityClarity: strikeWindow ? clarity : 0.99
                    ),
                    frameIndex: index
                )
                count += events.filter {
                    if case .noteOn = $0 { return true }
                    return false
                }.count
            }
            return count
        }
        XCTAssertEqual(runCase(family: .piano, clarity: 0.98, transientRiseDb: 7), 2)
        XCTAssertEqual(runCase(family: .piano, clarity: 0.93, transientRiseDb: 0), 2)
        XCTAssertEqual(runCase(family: .sustained, clarity: 0.93, transientRiseDb: 0), 1)
        XCTAssertEqual(runCase(family: .piano, clarity: 0.99, transientRiseDb: 0), 1)
    }

    func testSuppressesPeriodicRepeatInside80msGuardAndAcceptsAfter() {
        func runStrikeAt(_ strikeMs: Double) -> Int {
            var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 3)
            config.repeatRetriggerGuardMs = 80
            config.legatoReturnGuardMs = 100
            let tracker = PitchOnsetTracker(config: config)
            tracker.setExpectedPitchCandidates(mask: 1, midis: [60], repeatPitchClassMask: 1)
            var count = 0
            for index in 0..<80 {
                let ms = Double(index) * 5
                var levelDb = -10.0
                if ms < 20 { levelDb = -60 + (ms / 20) * 50 }
                else if ms >= strikeMs - 10 && ms <= strikeMs { levelDb = -20 }
                else if ms > strikeMs && ms <= strikeMs + 15 { levelDb = -10 }
                let strikeWindow = ms >= strikeMs && ms <= strikeMs + 15
                let events = tracker.processFrame(
                    PitchFrame(
                        prediction: 60,
                        confidence: levelDb > -40 ? 0.9 : 0.1,
                        volume: pow(10, levelDb / 10),
                        attackDb: levelDb,
                        rawLevelDb: levelDb - 20,
                        periodicityClarity: strikeWindow ? 0.6 : 0.99
                    ),
                    frameIndex: index
                )
                count += events.filter {
                    if case .noteOn = $0 { return true }
                    return false
                }.count
            }
            return count
        }
        XCTAssertEqual(runStrikeAt(70), 1)
        XCTAssertEqual(runStrikeAt(180), 2)
    }

    func testRecoversPlayerSoSoAfterSpeakerCueSoAtSensitivity5() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
        config.repeatRetriggerGuardMs = 80
        config.legatoReturnGuardMs = 100
        XCTAssertEqual(config.expectedAssistConfidence, 0.24, accuracy: 1e-6)
        let tracker = PitchOnsetTracker(config: config)
        func frame(_ levelDb: Double, _ clarity: Double, _ conf: Double, _ transient: Double = 0) -> PitchFrame {
            PitchFrame(
                prediction: 67,
                confidence: conf,
                volume: pow(10, levelDb / 10),
                attackDb: levelDb,
                rawLevelDb: levelDb - 20,
                transientRiseDb: transient,
                attackMidi: tracker.getAttackReferenceNote(),
                periodicityClarity: clarity
            )
        }
        var cueNotes: [Int] = []
        for i in 0..<16 {
            for ev in tracker.processFrame(frame(-15, 0.99, 0.95), frameIndex: i) {
                if case let .noteOn(note, _, _) = ev { cueNotes.append(note) }
            }
        }
        XCTAssertEqual(cueNotes, [67])
        for i in 16..<24 {
            _ = tracker.processFrame(frame(-70, 0.1, 0.05), frameIndex: i)
        }
        tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [67], repeatPitchClassMask: 1 << 7)
        var playerNotes: [Int] = []
        func push(_ i: Int, _ levelDb: Double, _ clarity: Double, _ conf: Double = 0.85, _ transient: Double = 0) {
            for ev in tracker.processFrame(frame(levelDb, clarity, conf, transient), frameIndex: i) {
                if case let .noteOn(note, _, _) = ev { playerNotes.append(note) }
            }
        }
        for i in 24..<50 {
            push(i, i < 27 ? -46 + Double(i - 24) * 3 : -38, i < 27 ? 0.65 : 0.99, 0.85, i == 25 ? 8 : 0)
        }
        push(50, -42, 0.72, 0.6, 8)
        push(51, -43, 0.68, 0.6, 8)
        push(52, -38, 0.78, 0.8, 6)
        for i in 53..<72 {
            push(i, -38, 0.99, 0.85, 0)
        }
        XCTAssertEqual(playerNotes, [67, 67])
    }

    func testDetectsSingingVoiceWithVibratoOnGuidedAndFreePaths() {
        func runVoice(guided: Bool) -> [Int] {
            var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
            config.instrumentFamily = .piano
            config.repeatRetriggerGuardMs = 80
            config.legatoReturnGuardMs = 100
            let tracker = PitchOnsetTracker(config: config)
            if guided { tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 0) }
            var notes: [Int] = []
            for i in 0..<40 {
                let levelDb = i < 6 ? -52 + Double(i) * 3.5 : -30
                let vibrato = sin(Double(i) * 0.5) * 0.2
                let events = tracker.processFrame(
                    PitchFrame(
                        prediction: 60 + vibrato,
                        confidence: 0.88,
                        volume: pow(10, levelDb / 10),
                        attackDb: levelDb,
                        rawLevelDb: levelDb - 20,
                        attackMidi: tracker.getAttackReferenceNote(),
                        periodicityClarity: 0.72
                    ),
                    frameIndex: i
                )
                for ev in events {
                    if case let .noteOn(note, _, _) = ev { notes.append(note) }
                }
            }
            return notes
        }
        XCTAssertEqual(runVoice(guided: true), [60])
        XCTAssertEqual(runVoice(guided: false), [60])
    }

    func testAcceptsQuietSensitivity5ExpectedNotesNonRepeatAndRepeat() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
        config.repeatRetriggerGuardMs = 80
        config.legatoReturnGuardMs = 100
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 1 << 0)
        var notes: [Int] = []
        func push(_ i: Int, _ levelDb: Double, _ clarity: Double, _ transient: Double = 0) {
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 60,
                    confidence: 0.28,
                    volume: pow(10, levelDb / 10),
                    attackDb: levelDb,
                    rawLevelDb: levelDb - 20,
                    transientRiseDb: transient,
                    attackMidi: tracker.getAttackReferenceNote(),
                    periodicityClarity: clarity
                ),
                frameIndex: i
            )
            for ev in events {
                if case let .noteOn(note, _, _) = ev { notes.append(note) }
            }
        }
        for i in 0..<26 { push(i, -44, i < 3 ? 0.65 : 0.99) }
        push(26, -48, 0.7, 7)
        push(27, -48, 0.68, 7)
        push(28, -43.5, 0.85, 6)
        for i in 29..<40 { push(i, -43.5, 0.99) }
        XCTAssertEqual(notes, [60, 60])
    }

    func testDetectsVocalRepeatWithVoicelessSAndSlowRiseUnderSpeakerBacking() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
        config.repeatRetriggerGuardMs = 80
        config.legatoReturnGuardMs = 100
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [67], repeatPitchClassMask: 1 << 7)
        var notes: [Int] = []
        func push(_ i: Int, _ levelDb: Double, _ confidence: Double) {
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 67,
                    confidence: confidence,
                    volume: pow(10, levelDb / 10),
                    attackDb: levelDb,
                    rawLevelDb: levelDb - 20,
                    attackMidi: tracker.getAttackReferenceNote(),
                    periodicityClarity: 0.97
                ),
                frameIndex: i
            )
            for ev in events {
                if case let .noteOn(note, _, _) = ev { notes.append(note) }
            }
        }
        for i in 0..<30 { push(i, -21, 0.88) }
        for i in 30..<38 { push(i, -40, 0.08) }
        for i in 38..<57 {
            let levelDb = -40.0 + Double(i - 38) / 18.0 * 19.0
            push(i, levelDb, 0.85)
        }
        for i in 57..<70 { push(i, -21, 0.88) }
        XCTAssertEqual(notes, [67, 67])
    }

    func testDetectsFlatSustainedVocalRepeatWithShallowDipAndConfidenceDrop() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
        config.repeatRetriggerGuardMs = 80
        config.legatoReturnGuardMs = 100
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [67], repeatPitchClassMask: 1 << 7)
        var notes: [Int] = []
        func push(_ i: Int, _ levelDb: Double, _ confidence: Double) {
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 67,
                    confidence: confidence,
                    volume: pow(10, levelDb / 10),
                    attackDb: levelDb,
                    rawLevelDb: levelDb - 20,
                    attackMidi: tracker.getAttackReferenceNote(),
                    periodicityClarity: 0.97
                ),
                frameIndex: i
            )
            for ev in events {
                if case let .noteOn(note, _, _) = ev { notes.append(note) }
            }
        }
        for i in 0..<30 { push(i, -20, 0.88) }
        for i in 30..<34 { push(i, -22.2, 0.28) }
        for i in 34..<50 { push(i, -20.1, 0.85) }
        XCTAssertEqual(notes, [67, 67])
    }

    func testDoesNotRetriggerOnSustainedVibratoSinging() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
        config.repeatRetriggerGuardMs = 80
        config.legatoReturnGuardMs = 100
        let tracker = PitchOnsetTracker(config: config)
        tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [67], repeatPitchClassMask: 1 << 7)
        var notes: [Int] = []
        for i in 0..<120 {
            let vibrato = sin(Double(i) * 0.45) * 0.2
            let levelDb = -20.0 + sin(Double(i) * 0.45) * 1.5
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 67 + vibrato,
                    confidence: 0.88,
                    volume: pow(10, levelDb / 10),
                    attackDb: levelDb,
                    rawLevelDb: levelDb - 20,
                    attackMidi: tracker.getAttackReferenceNote(),
                    periodicityClarity: 0.72
                ),
                frameIndex: i
            )
            for ev in events {
                if case let .noteOn(note, _, _) = ev { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [67])
    }

    /// Web の MKL assisted guided repeats と同じ PCM。PESTO の推論値のみ固定する。
    private func replayExpected(
        _ midi: Double, clarity: Double? = 0.72, guided: Bool = true,
        change: Bool = false, mklStart: Int = -1, periodMidi: Double? = nil
    ) -> [Int] {
        let repeats = mklStart >= 0
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
        config.instrumentFamily = .piano
        config.repeatRetriggerGuardMs = 80
        let tracker = PitchOnsetTracker(config: config)
        if guided {
            tracker.setExpectedPitchCandidates(mask: 1, midis: [60], repeatPitchClassMask: repeats ? 1 : 0)
        }
        let period = clarity.map { PestoPeriodicity(midi: periodMidi ?? midi, clarity: $0) }
        let wobble = PestoPeriodicity(midi: periodMidi ?? 60.6, clarity: 0.93)
        var notes: [Int] = []
        for i in 0..<40 {
            if change && i == 12 { tracker.setExpectedPitchCandidates(mask: 2, midis: [61]) }
            let sample = repeats && i >= 10 && i < 16 ? wobble : period
            let frame = PitchFrame(
                prediction: sample === wobble ? 60.6 : midi, confidence: 0.88, volume: 0.01,
                attackDb: repeats && i >= 8 ? (i < 17 ? -20 : -18.3) : -10,
                rawLevelDb: repeats ? -20 : nil,
                mklOnsetAgeMs: repeats && i >= mklStart ? Double(i - mklStart) * 5 : .infinity,
                attackMidi: 60, periodicity: sample, periodicityClarity: sample?.clarity ?? 0.72
            )
            for event in tracker.processFrame(frame, frameIndex: i) {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        return notes
    }

    func testExpectedPitchBoundariesAndHold() {
        for midi in [60.7, 59.3] { XCTAssertEqual(replayExpected(midi), [60]) }
        for midi in [60.71, 59.29] { XCTAssertFalse(replayExpected(midi).contains(60)) }
        for midi in [61, 59] { XCTAssertEqual(replayExpected(Double(midi)), [midi]) }
        XCTAssertFalse(replayExpected(60.7, periodMidi: 61).contains(60))
        XCTAssertFalse(replayExpected(60.7, clarity: 0.69).contains(60))
        XCTAssertFalse(replayExpected(60.7, clarity: nil).contains(60))
        XCTAssertFalse(replayExpected(60.7, guided: false).contains(60))
        XCTAssertEqual(replayExpected(60.35, change: true), [60])
    }

    func testG4RestrikeRequiresRawReturn() {
        for restrike in [false, true] {
            var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 5)
            config.instrumentFamily = .piano
            config.repeatRetriggerGuardMs = 80
            let tracker = PitchOnsetTracker(config: config)
            tracker.setExpectedPitchCandidates(mask: 1 << 7, midis: [67], repeatPitchClassMask: 1 << 7)
            let held = PestoPeriodicity(midi: 67, clarity: 0.93)
            let high = PestoPeriodicity(midi: 68, clarity: 0.93)
            let returning = PestoPeriodicity(midi: 67.67, clarity: 0.93)
            var notes: [Int] = []
            for i in 0..<48 {
                let period = i < 10 || (restrike && i >= 36) ? held : (i < 13 ? high : returning)
                let frame = PitchFrame(
                    prediction: period.midi, confidence: 0.95, volume: 0.01,
                    attackDb: (i >= 10 && i < 18) || (i >= 30 && i < 36) ? -28 : -10,
                    attackMidi: 67, periodicity: period
                )
                for event in tracker.processFrame(frame, frameIndex: i) {
                    if case let .noteOn(note, _, _) = event { notes.append(note) }
                }
            }
            XCTAssertEqual(notes, restrike ? [67, 67] : [67])
        }
    }

    func testMklConfirmationAtFortyMilliseconds() {
        XCTAssertEqual(replayExpected(60, clarity: 0.93, mklStart: 9), [60, 60])
        XCTAssertEqual(replayExpected(60, clarity: 0.93, mklStart: 10), [60])
        XCTAssertEqual(replayExpected(60, clarity: 0.93, mklStart: 10, periodMidi: 60.2), [60, 60])
    }

    private func replayMkl(enabled: Bool, repeats: Bool) -> [Int] {
        var config = PitchOnsetTrackerConfig()
        config.repeatRetriggerGuardMs = 80
        let tracker = PitchOnsetTracker(config: config)
        XCTAssertFalse(tracker.usesMkl)
        tracker.setExpectedPitchCandidates(mask: 1 << 9, midis: [69], repeatPitchClassMask: 0)
        XCTAssertFalse(tracker.usesMkl)
        tracker.setExpectedPitchCandidates(mask: 1 << 9, midis: [69], repeatPitchClassMask: 1 << 9)
        XCTAssertTrue(tracker.usesMkl)
        let envelope = PitchAttackEnvelope()
        let period = PestoPeriodicity()
        var frames: [Int] = []
        for frame in 0..<60 {
            let samples: [Float] = (0..<240).map { offset in
                let sample = frame * 240 + offset
                let strike = repeats ? min(3, sample / 3000) : 0
                let time = Double(sample - strike * 3000) / 48000
                let phase = 2 * Double.pi * 440 * time
                let amplitude = (strike == 1 ? 0.07 : 0.2) * exp(-time / (repeats ? 0.03 : 0.12))
                let click = !repeats && sample == 3000 ? 0.75 : 0.0
                return Float(amplitude * (sin(phase) + 0.25 * sin(2 * phase)) + click)
            }
            envelope.pushSamples(samples, count: samples.count, useMkl: enabled)
            period.push(samples, count: samples.count)
            let events = tracker.processPestoFrame(
                prediction: 69, confidence: 0.9, volume: 0.01,
                envelope: envelope, periodicity: period, frameIndex: frame
            )
            for event in events {
                if case let .noteOn(note, at, onset) = event {
                    XCTAssertEqual(note, 69)
                    XCTAssertLessThanOrEqual(onset, at)
                    frames.append(at)
                }
            }
        }
        return frames
    }

    func testMklConfirmsFourStrikesIncludingSoftSecondStrike() {
        let frames = replayMkl(enabled: true, repeats: true)
        XCTAssertEqual(frames.count, 4)
        for (index, frame) in frames.enumerated() {
            let latency = Double(frame + 1) * 5 - Double(index) * 62.5
            XCTAssertGreaterThanOrEqual(latency, 0)
            XCTAssertLessThanOrEqual(latency, 30)
        }
        XCTAssertLessThan(replayMkl(enabled: false, repeats: true).count, frames.count)
    }

    func testMklRejectsClickOverDecayingTone() {
        let frames = replayMkl(enabled: true, repeats: false)
        XCTAssertEqual(frames.count, 1)
        XCTAssertEqual(frames, replayMkl(enabled: false, repeats: false))
    }

    func testMklStreamingResetAndDisable() {
        let samples: [Float] = (0..<2400).map { i in
            if i < 989 { return 0 }
            let phase = 2 * Double.pi * 440 * Double(i - 989) / 48000
            return Float(0.2 * sin(phase))
        }
        let envelope = PitchAttackEnvelope()
        envelope.pushSamples(samples, count: samples.count)
        let age = envelope.computeMklOnsetAgeMs()
        XCTAssertEqual(age, Double(samples.count - 989) / 48, accuracy: 4)
        envelope.reset()
        XCTAssertEqual(envelope.computeMklOnsetAgeMs(), .infinity)
        let head = Array(samples.prefix(1213))
        let tail = Array(samples.dropFirst(1213))
        envelope.pushSamples(head, count: head.count)
        envelope.clearMklOnset()
        envelope.pushSamples(tail, count: tail.count)
        XCTAssertEqual(envelope.computeMklOnsetAgeMs(), .infinity)
        envelope.reset()
        envelope.pushSamples(head, count: head.count)
        envelope.pushSamples(tail, count: tail.count)
        XCTAssertEqual(envelope.computeMklOnsetAgeMs(), age)
        envelope.pushSamples(samples, count: samples.count, useMkl: false)
        XCTAssertEqual(envelope.computeMklOnsetAgeMs(), .infinity)
    }

    private func periodicFrame(
        prediction: Double, confidence: Double, rawLevelDb: Double, clarity: Double
    ) -> PitchFrame {
        PitchFrame(
            prediction: prediction,
            confidence: confidence,
            volume: 0.01,
            rawLevelDb: rawLevelDb,
            periodicityClarity: clarity
        )
    }

    func testConfirmsSlowNoisyAttackFromPitchAgreement() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var noteOn: (frame: Int, onset: Int)?
        for i in 0..<16 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: i % 2 == 0 ? -59 : -61, clarity: 0),
                frameIndex: i
            )
        }
        for i in 16..<40 {
            let rise = min(1, Double(i - 16) / 24)
            let events = tracker.processFrame(
                periodicFrame(
                    prediction: 60.05, confidence: 0.12 + rise * 0.5,
                    rawLevelDb: -58 + rise * 28, clarity: 0.92
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, frame, onset) = event, note == 60 {
                    noteOn = (frame, onset)
                }
            }
        }
        XCTAssertNotNil(noteOn)
        XCTAssertLessThanOrEqual((noteOn?.frame ?? 99) - 16, 12)
        XCTAssertLessThanOrEqual((noteOn?.frame ?? 0) - (noteOn?.onset ?? 0), 20)
        XCTAssertGreaterThanOrEqual(noteOn?.onset ?? -1, 16)
    }

    func testSlowVibratoAttackDoesNotWaitForTenCentPlateau() {
        var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 3)
        config.instrumentFamily = .sustained
        let tracker = PitchOnsetTracker(config: config)
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<36 {
            let vibrato = sin(Double(i) * 0.55) * 0.22
            let raw = i < 28 ? -56 + Double(i - 12) * 1.4 : -34
            let events = tracker.processFrame(
                periodicFrame(
                    prediction: 67 + vibrato,
                    confidence: i < 20 ? 0.18 + Double(i - 12) * 0.04 : 0.7,
                    rawLevelDb: raw, clarity: 0.88
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [67])
    }

    func testRejectsStationaryHumAndUnsettledSpokenGlide() {
        let hum = PitchOnsetTracker(config: PitchOnsetTrackerConfig())
        for i in 0..<80 {
            let events = hum.processFrame(
                periodicFrame(prediction: 64.1, confidence: 0.2, rawLevelDb: -50, clarity: 0.97),
                frameIndex: i
            )
            XCTAssertTrue(events.isEmpty)
        }
        let speech = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var speechOns = 0
        for i in 0..<10 {
            _ = speech.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -60, clarity: 0),
                frameIndex: i
            )
        }
        for i in 10..<40 {
            let midi = 55 + Double(i - 10) * 0.18
            let events = speech.processFrame(
                periodicFrame(prediction: midi, confidence: 0.55, rawLevelDb: -36, clarity: 0.9),
                frameIndex: i
            )
            speechOns += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(speechOns, 0)
    }

    func testDoesNotStartSpeechLikeSwellWithSmallLevelRise() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var ons = 0
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: i % 2 == 1 ? -55 : -53, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<40 {
            let events = tracker.processFrame(
                periodicFrame(
                    prediction: 57.04,
                    confidence: 0.22 + Double(i - 12) * 0.006,
                    rawLevelDb: -50 + Double(i - 12) * 0.6,
                    clarity: 0.94
                ),
                frameIndex: i
            )
            ons += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(ons, 0)
    }

    func testDoesNotStartShortHighConfidenceVowelFromPitchAgreement() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var ons = 0
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: i % 2 == 1 ? -49 : -47, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<22 {
            let rise = Double(i - 12) / 10
            let events = tracker.processFrame(
                periodicFrame(
                    prediction: 58.05,
                    confidence: 0.88 + rise * 0.12,
                    rawLevelDb: -38 + rise * 6,
                    clarity: 0.90 + rise * 0.04
                ),
                frameIndex: i
            )
            ons += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(ons, 0)
    }

    func testCapsCorroboratedOnsetBackdatingAt100Ms() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var confirmed: (frame: Int, onset: Int)?
        for i in 0..<8 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -60, clarity: 0),
                frameIndex: i
            )
        }
        for i in 8..<20 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 62, confidence: 0.2, rawLevelDb: -48, clarity: 0.93),
                frameIndex: i
            )
        }
        for i in 20..<48 {
            let events = tracker.processFrame(
                periodicFrame(
                    prediction: 64, confidence: 0.2 + Double(i - 20) * 0.02,
                    rawLevelDb: -34, clarity: 0.94
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, frame, onset) = event, note == 64 {
                    confirmed = (frame, onset)
                }
            }
        }
        XCTAssertNotNil(confirmed)
        XCTAssertGreaterThanOrEqual(confirmed?.onset ?? -1, 20)
        XCTAssertLessThanOrEqual((confirmed?.frame ?? 0) - (confirmed?.onset ?? 0), 20)
    }

    func testDoesNotStartFastPathOnSubharmonicOctave() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<22 {
            let rise = min(1, Double(i - 12) / 16)
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 84.05, confidence: 0.9 + rise * 0.08, volume: 0.02,
                    rawLevelDb: -52 + rise * 20,
                    periodicity: PestoPeriodicity(midi: 72.05, clarity: 0.96)
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 22..<40 {
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 84.02, confidence: 0.95, volume: 0.02, rawLevelDb: -28,
                    periodicity: PestoPeriodicity(midi: 84.02, clarity: 0.97)
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [84])
    }

    func testStartsQuietPeriodWhileModelIsUncertainOctaveHigh() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var noteOn: (frame: Int, note: Int)?
        for i in 0..<16 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: i % 2 == 0 ? -59 : -61, clarity: 0),
                frameIndex: i
            )
        }
        for i in 16..<40 {
            let rise = min(1, Double(i - 16) / 8)
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 57.05, confidence: 0.35 + rise * 0.25, volume: 0.02,
                    rawLevelDb: -52 + rise * 20,
                    periodicity: PestoPeriodicity(midi: 45.12, clarity: 0.96)
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, frame, _) = event {
                    noteOn = (frame, note)
                }
            }
        }
        XCTAssertEqual(noteOn?.note, 45)
        XCTAssertLessThanOrEqual((noteOn?.frame ?? 99) - 16, 12)
    }

    func testHoldsSoundingNoteThroughBriefAdjacentSemitoneWobble() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<28 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 48.02, confidence: 0.95, rawLevelDb: -28, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 28..<34 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 48.67, confidence: 1, rawLevelDb: -26, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 34..<38 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 49, confidence: 1, rawLevelDb: -26, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 38..<50 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 48.1, confidence: 1, rawLevelDb: -26, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [48])
    }

    func testFollowsSettledAdjacentSemitoneStep() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<28 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 60.02, confidence: 0.95, rawLevelDb: -28, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 28..<44 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 61.02, confidence: 0.98, rawLevelDb: -27, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [60, 61])
    }

    func testKeepsHeldNoteOnRoundingBoundary() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<28 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 57.02, confidence: 0.95, rawLevelDb: -28, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 28..<52 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 57.67, confidence: 1, rawLevelDb: -27, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [57])
    }

    func testFollowsAttackedAdjacentStepLandingSharp() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<28 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 72.02, confidence: 0.95, rawLevelDb: -28, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 28..<32 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 72.02, confidence: 0.9, rawLevelDb: -40, clarity: 0.9),
                frameIndex: i
            )
        }
        for i in 32..<48 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 71.33, confidence: 0.98, rawLevelDb: -26, clarity: 0.97),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [72, 71])
    }

    func testFollowsLegatoAdjacentStepWhenPeriodLeavesHeldNote() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var notes: [Int] = []
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -62, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<28 {
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 65.02, confidence: 0.95, volume: 0.02, rawLevelDb: -32,
                    periodicity: PestoPeriodicity(midi: 65.02, clarity: 0.97)
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        for i in 28..<44 {
            let events = tracker.processFrame(
                PitchFrame(
                    prediction: 64.67, confidence: 0.98, volume: 0.02, rawLevelDb: -33,
                    periodicity: PestoPeriodicity(midi: 64.22, clarity: 0.96)
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, _, _) = event { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [65, 64])
    }

    func testGuidedPathUsesPitchConsistencyEvidence() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        tracker.setExpectedPitchCandidates(mask: 1 << 0, midis: [60], repeatPitchClassMask: 0)
        var noteOnFrame: Int?
        for i in 0..<12 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -61, clarity: 0),
                frameIndex: i
            )
        }
        for i in 12..<36 {
            let raw = i < 28 ? -55 + Double(i - 12) * 1.2 : -34
            let events = tracker.processFrame(
                periodicFrame(
                    prediction: 60.04, confidence: 0.16 + min(0.4, Double(i - 12) * 0.02),
                    rawLevelDb: raw, clarity: 0.93
                ),
                frameIndex: i
            )
            for event in events {
                if case let .noteOn(note, frame, _) = event, note == 60 {
                    noteOnFrame = frame
                }
            }
        }
        XCTAssertNotNil(noteOnFrame)
        XCTAssertLessThanOrEqual((noteOnFrame ?? 99) - 12, 12)
    }

    func testDoesNotRetriggerDecayingTailBounceAsSlowAttack() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 3))
        var noteOns = 0
        for i in 0..<8 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 0, confidence: 0, rawLevelDb: -60, clarity: 0),
                frameIndex: i
            )
        }
        for i in 8..<28 {
            let events = tracker.processFrame(
                periodicFrame(prediction: 84, confidence: 0.8, rawLevelDb: -26, clarity: 0.96),
                frameIndex: i
            )
            noteOns += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        for i in 28..<48 {
            _ = tracker.processFrame(
                periodicFrame(prediction: 84, confidence: 0.04, rawLevelDb: -58, clarity: 0.9),
                frameIndex: i
            )
        }
        for i in 48..<72 {
            let bounce = i < 56 ? -58 + Double(i - 48) * 0.6 : -53
            let events = tracker.processFrame(
                periodicFrame(prediction: 84, confidence: 0.05, rawLevelDb: bounce, clarity: 0.95),
                frameIndex: i
            )
            noteOns += events.filter {
                if case .noteOn = $0 { return true }
                return false
            }.count
        }
        XCTAssertEqual(noteOns, 1)
    }
}
