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
