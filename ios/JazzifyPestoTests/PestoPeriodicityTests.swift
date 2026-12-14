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
}
