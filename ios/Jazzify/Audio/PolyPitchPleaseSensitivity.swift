import Foundation

struct PolyPitchPleaseThresholds: Sendable, Equatable {
    var on: Double
    var off: Double
    var strong: Double
    var expectedOnLevel: Double
}

enum PolyPitchPleaseSensitivity {
    private static let baseOn = 0.6
    private static let baseOff = 0.36
    private static let baseExpectedOn = 0.45
    private static let baseStrong = 0.9

    static func thresholds(for sensitivity: Int) -> PolyPitchPleaseThresholds {
        let level = max(1, min(10, sensitivity))
        let delta = Double(level - 5)
        let on = clamp(baseOn - delta * 0.05, min: 0.2, max: 0.95)
        let off = clamp(baseOff - delta * 0.032, min: 0.1, max: on - 0.01)
        let expectedOnLevel = clamp(baseExpectedOn - delta * 0.034, min: off + 0.01, max: on - 0.01)
        let strongDrop = Double(max(0, level - 5)) * 0.03
        let strong = clamp(baseStrong - strongDrop, min: expectedOnLevel + 0.01, max: 0.95)
        return PolyPitchPleaseThresholds(
            on: on,
            off: off,
            strong: strong,
            expectedOnLevel: expectedOnLevel
        )
    }

    /// スピーカー時の noteOn RMS 閾値を感度に応じて下げる（dB）。ヘッドホン時は呼び出し側で -120 を使う。
    static func speakerNoteOnThresholdRelaxationDb(for sensitivity: Int) -> Double {
        let level = max(1, min(10, sensitivity))
        return Double(level - 5) * -1.5
    }

    private static func clamp(_ value: Double, min: Double, max: Double) -> Double {
        Swift.max(min, Swift.min(max, value))
    }
}