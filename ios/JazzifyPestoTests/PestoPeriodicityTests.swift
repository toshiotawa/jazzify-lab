import Foundation
import XCTest
@testable import Jazzify

final class PestoPeriodicityTests: XCTestCase {
    private func tone(_ midi: Int, level: Double, count: Int) -> [Float] {
        let omega = 2 * Double.pi * 440 * pow(2, Double(midi - 69) / 12) / 48_000
        return (0..<count).map { i in
            let phase = omega * Double(i)
            return Float(level * (sin(phase) + 0.5 * sin(2 * phase) + 0.2 * sin(3 * phase)))
        }
    }

    func testQuietHarmonicsAcrossRegistersAndReset() {
        let meter = PestoPeriodicity()
        for midi in [45, 48, 60, 69, 77, 86] {
            let audio = tone(midi, level: 0.002, count: 4800)
            audio.withUnsafeBufferPointer { samples in
                guard let base = samples.baseAddress else { return XCTFail("Empty PCM") }
                for i in stride(from: 0, to: samples.count, by: 240) {
                    meter.push(base.advanced(by: i), count: 240)
                }
            }
            XCTAssertEqual(meter.midi, Double(midi), accuracy: 0.2)
            XCTAssertGreaterThan(meter.clarity, 0.9)
            meter.reset()
            XCTAssertEqual(meter.midi, 0)
            XCTAssertEqual(meter.clarity, 0)
        }
    }

    func testStaleOrInvalidAudioCannotSeedANewPeriod() {
        let meter = PestoPeriodicity()
        let audio = tone(67, level: 0.1, count: 4800)
        for value in [Float.zero, Float.nan] {
            meter.push(audio, count: audio.count)
            XCTAssertGreaterThan(meter.clarity, 0.9)
            meter.push([Float](repeating: value, count: 2400), count: 2400)
            XCTAssertEqual(meter.midi, 0)
            XCTAssertEqual(meter.clarity, 0)
        }
    }

    // Same signal, model observations and event indices as pestoPeriodicOnsets.test.ts.
    func testQuietSixteenthsWithRepeatedKeyAndOctaveBiasedModel() {
        var config = PitchOnsetTrackerConfig()
        config.legatoReturnGuardMs = 100
        config.repeatRetriggerGuardMs = 80
        let tracker = PitchOnsetTracker(config: config)
        let envelope = PitchAttackEnvelope()
        let meter = PestoPeriodicity()
        let notes = [64, 64, 66]
        var pcm = [Float](repeating: 0, count: 19_200)
        for (index, midi) in notes.enumerated() {
            let key = tone(midi, level: 0.004, count: 4500)
            for i in key.indices {
                let gain = min(1, Double(i) / 200) * exp(-Double(max(0, i - 3000)) / 550)
                pcm[2400 + index * 4500 + i] = Float(Double(key[i]) * gain)
            }
        }

        var events: [PitchInputEvent] = []
        pcm.withUnsafeBufferPointer { samples in
            guard let base = samples.baseAddress else { return XCTFail("Empty PCM") }
            for t in stride(from: 0, to: samples.count, by: 240) {
                envelope.pushSamples(base.advanced(by: t), count: 240)
                meter.push(base.advanced(by: t), count: 240)
                let index = (t - 2400) / 4500
                let midi = t >= 2400 && index < notes.count ? notes[index] : 0
                events += tracker.processPestoFrame(
                    prediction: midi > 0 ? Double(midi + 12) : 0, confidence: midi > 0 ? 0.08 : 0,
                    volume: midi > 0 ? 0.01 : 0, envelope: envelope, periodicity: meter, frameIndex: t / 240
                )
            }
        }
        XCTAssertEqual(events, [
            .noteOn(note: 64, frameIndex: 14, onsetFrameIndex: 11),
            .noteOff(note: 64, frameIndex: 35),
            .noteOn(note: 64, frameIndex: 35, onsetFrameIndex: 31),
            .noteOff(note: 64, frameIndex: 52),
            .noteOn(note: 66, frameIndex: 52, onsetFrameIndex: 49),
            .noteOff(note: 66, frameIndex: 68),
        ])
    }

    func testShortAttackPeakBeforePitchSettlesInChangingBackground() {
        for upper in [false, true] {
            let meter = PestoPeriodicity()
            let pcm: [Float] = (0..<4800).map { i in
                let phase = 2 * Double.pi * 220 * Double(i) / 48_000
                let wave = upper
                    ? 0.35 * sin(phase) + sin(3 * phase) + 0.8 * sin(4 * phase)
                    : sin(phase) + 0.5 * sin(2 * phase)
                return Float(0.004 * wave)
            }
            meter.push(pcm, count: pcm.count)
            XCTAssertEqual(meter.midi, 57, accuracy: 0.05)
            XCTAssertEqual(meter.upperHarmonicsDominate, upper)
            let silence = PestoPeriodicity()
            func rest(_ db: Double) -> PitchFrame {
                PitchFrame(prediction: 0, confidence: 0, volume: 0, rawLevelDb: db, periodicity: silence)
            }
            for peak in [-46.0, -49.0] {
                let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 9, scale: .mono10))
                var events: [PitchInputEvent] = []
                for i in 0..<16 {
                    events += tracker.processFrame(rest(i % 2 == 1 ? -61 : -59), frameIndex: i)
                }
                for (i, db) in [-55, peak, -50].enumerated() {
                    events += tracker.processFrame(rest(db), frameIndex: 16 + i)
                }
                let key = PitchFrame(prediction: 57, confidence: 0.08, volume: 0.01, rawLevelDb: -50, periodicity: meter)
                for i in 19..<34 { events += tracker.processFrame(key, frameIndex: i) }
                XCTAssertEqual(events, !upper && peak == -46 ? [.noteOn(note: 57, frameIndex: 23, onsetFrameIndex: 20)] : [])
            }
            meter.reset()
            XCTAssertFalse(meter.upperHarmonicsDominate)
        }
    }

    func testTenStepSensitivityDistinguishesQuietKeysAtTheRawFloor() {
        let meter = PestoPeriodicity()
        let audio = tone(64, level: 0.004, count: 4800)
        meter.push(audio, count: audio.count)
        let rest = PitchFrame(prediction: 0, confidence: 0, volume: 0, rawLevelDb: -120, periodicity: PestoPeriodicity())
        for level in [5, 7, 8, 9, 10] {
            for (raw, minimum) in [(-67, 7), (-69, 8), (-71, 9), (-73, 10), (-75, 11)] {
                let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: level, scale: .mono10))
                let frame = PitchFrame(
                    prediction: 64.2, confidence: 0.08, volume: 0.01, rawLevelDb: Double(raw), periodicity: meter
                )
                var events = tracker.processFrame(rest, frameIndex: 0)
                for i in 1...4 { events += tracker.processFrame(frame, frameIndex: i) }
                XCTAssertEqual(events, level >= minimum ? [.noteOn(note: 64, frameIndex: 4, onsetFrameIndex: 1)] : [])
            }
        }
    }

    func testClickDoesNotFireButSustainedModelOnlyPitchStillWorks() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 10, scale: .mono10))
        let meter = PestoPeriodicity()
        let rest = PitchFrame(prediction: 0, confidence: 0, volume: 0, rawLevelDb: -120, periodicity: meter)
        let burst = PitchFrame(prediction: 40, confidence: 0.97, volume: 0.02, rawLevelDb: -52, periodicity: meter)
        XCTAssertTrue(tracker.processFrame(rest, frameIndex: 0).isEmpty)
        for i in 1...3 { XCTAssertTrue(tracker.processFrame(burst, frameIndex: i).isEmpty) }
        XCTAssertTrue(tracker.processFrame(rest, frameIndex: 4).isEmpty)
        for i in 5..<12 { XCTAssertTrue(tracker.processFrame(burst, frameIndex: i).isEmpty) }
        XCTAssertEqual(tracker.processFrame(burst, frameIndex: 12), [.noteOn(note: 40, frameIndex: 12, onsetFrameIndex: 9)])
        tracker.reset()
        let flat = PitchFrame(prediction: 0, confidence: 0, volume: 0, rawLevelDb: -52, periodicity: meter)
        XCTAssertTrue(tracker.processFrame(rest, frameIndex: 0).isEmpty)
        for i in 1...20 { XCTAssertTrue(tracker.processFrame(flat, frameIndex: i).isEmpty) }
        for i in 21..<32 { XCTAssertTrue(tracker.processFrame(burst, frameIndex: i).isEmpty) }
        XCTAssertEqual(tracker.processFrame(burst, frameIndex: 32), [.noteOn(note: 40, frameIndex: 32, onsetFrameIndex: 29)])
    }

    func testSlowRecoveryFromADeepBeatIsNotASecondStrike() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 10, scale: .mono10))
        let meter = PestoPeriodicity()
        let envelope = PitchAttackEnvelope()
        let frequency = 440 * pow(2.0, Double(48 - 69) / 12)
        let pcm: [Float] = (0..<48_000).map { i in
            let t = Double(max(0, i - 12_119)) / 48_000
            let p = 2 * Double.pi * frequency * t
            let q = 2 * Double.pi * (frequency + 6.8) * t
            let wave = sin(p) + 0.85 * sin(q) + 0.2 * sin(2 * p)
            return Float(0.012 * wave * exp(-1.9 * t) * min(t * 250, 1))
        }
        var notes: [Int] = []
        pcm.withUnsafeBufferPointer { samples in
            guard let base = samples.baseAddress else { return XCTFail("Empty PCM") }
            for i in stride(from: 0, to: samples.count, by: 240) {
                meter.push(base.advanced(by: i), count: 240)
                envelope.pushSamples(base.advanced(by: i), count: 240)
                let events = tracker.processPestoFrame(
                    prediction: 48, confidence: 0.08, volume: 0.01,
                    envelope: envelope, periodicity: meter, frameIndex: i / 240
                )
                for case let .noteOn(note, _, _) in events { notes.append(note) }
            }
        }
        XCTAssertEqual(notes, [48])
    }

    func testSlowRecoveryOfAWeakTailAndAGapCannotStartANote() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 10, scale: .mono10))
        let meter = PestoPeriodicity()
        let audio = tone(64, level: 0.004, count: 4800)
        meter.push(audio, count: audio.count)
        for i in 0..<24 {
            let raw = -77 + Double(min(i, 8)) * 1.5
            let frame = PitchFrame(prediction: 64, confidence: 0.08, volume: 0.01, rawLevelDb: raw, periodicity: meter)
            XCTAssertTrue(tracker.processFrame(frame, frameIndex: i).isEmpty)
        }
        let louder = PitchFrame(prediction: 64, confidence: 0.08, volume: 0.01, rawLevelDb: -50, periodicity: meter)
        for i in [24, 25, 26] { XCTAssertTrue(tracker.processFrame(louder, frameIndex: i).isEmpty) }
        for i in 30..<50 { XCTAssertTrue(tracker.processFrame(louder, frameIndex: i).isEmpty) }
    }

    func testSofterReattackAfterRestIsIndependentOfOldPeak() {
        let tracker = PitchOnsetTracker(config: PitchOnsetSensitivity.scaleConfig(sensitivity: 8, scale: .mono10))
        let meter = PestoPeriodicity()
        let audio = tone(64, level: 0.004, count: 4800)
        meter.push(audio, count: audio.count)
        let rest = PitchFrame(prediction: 0, confidence: 0, volume: 0, rawLevelDb: -60, periodicity: PestoPeriodicity())
        var events = [PitchInputEvent]()
        for i in 0...90 {
            let key = PitchFrame(
                prediction: 64, confidence: 0.08, volume: 0.01, rawLevelDb: i < 80 ? -35 : -49, periodicity: meter
            )
            events += tracker.processFrame((1...18).contains(i) || i >= 80 ? key : rest, frameIndex: i)
        }
        XCTAssertEqual(events, [
            .noteOn(note: 64, frameIndex: 4, onsetFrameIndex: 1),
            .noteOff(note: 64, frameIndex: 22),
            .noteOn(note: 64, frameIndex: 84, onsetFrameIndex: 80),
        ])
    }

    func testInvalidPitchAndGapsInvalidatePendingPeriodConfirmation() {
        let meter = PestoPeriodicity()
        let audio = tone(64, level: 0.004, count: 4800)
        meter.push(audio, count: audio.count)
        let tracker = PitchOnsetTracker()
        func frame(_ prediction: Double) -> PitchFrame {
            PitchFrame(prediction: prediction, confidence: 0.08, volume: 0.01, rawLevelDb: -50, periodicity: meter)
        }
        let rest = PitchFrame(prediction: 0, confidence: 0, volume: 0, rawLevelDb: -120, periodicity: PestoPeriodicity())
        for invalid in [0, 127.5, Double.nan, Double.infinity] {
            tracker.reset()
            XCTAssertTrue(tracker.processFrame(rest, frameIndex: 0).isEmpty)
            for index in [1, 2, 3, 7, 8, 9] {
                XCTAssertTrue(tracker.processFrame(frame(64), frameIndex: index).isEmpty)
            }
            XCTAssertTrue(tracker.processFrame(rest, frameIndex: 11).isEmpty)
            for index in 12...14 {
                XCTAssertTrue(tracker.processFrame(frame(64), frameIndex: index).isEmpty)
            }
            XCTAssertTrue(tracker.processFrame(frame(invalid), frameIndex: 15).isEmpty)
            for index in 16..<24 {
                XCTAssertTrue(tracker.processFrame(frame(61), frameIndex: index).isEmpty)
            }
            XCTAssertEqual(tracker.getCurrentNote(), -1)
        }
    }

    func testStationaryWeakPeriodRequiresAnAttackWithoutBackdatingIntoTheHum() {
        let meter = PestoPeriodicity()
        let audio = tone(64, level: 0.004, count: 4800)
        meter.push(audio, count: audio.count)
        let tracker = PitchOnsetTracker()
        var events: [PitchInputEvent] = []
        for index in 0...203 {
            let frame = PitchFrame(
                prediction: 64.2, confidence: 0.08, volume: 0.01,
                rawLevelDb: index < 200 ? -50 : -42, periodicity: meter
            )
            events += tracker.processFrame(frame, frameIndex: index)
        }
        XCTAssertEqual(events, [.noteOn(note: 64, frameIndex: 203, onsetFrameIndex: 200)])
    }
}
