import Foundation

struct PolyPitchPleaseThresholds: Sendable, Equatable {
    var on: Double
    var off: Double
    var strong: Double
    var expectedOnLevel: Double
    var slowConfirmFrames: Int
}

enum PolyPitchPleaseSensitivity {
    private static let recommendedLevel = 5
    private static let baseOn = 0.6
    private static let baseOff = 0.36
    private static let baseExpectedOn = 0.45
    private static let baseStrong = 0.9
    private static let permissiveOn = 0.2
    private static let permissiveOff = 0.1
    private static let permissiveExpectedOn = 0.14
    private static let permissiveStrong = 0.42
    private static let speakerRelaxMaxDb = -14.0

    static func thresholds(for sensitivity: Int) -> PolyPitchPleaseThresholds {
        let level = max(1, min(10, sensitivity))
        let on: Double
        let off: Double
        let expectedOnLevel: Double
        let strong: Double
        if level <= recommendedLevel {
            let delta = Double(level - recommendedLevel)
            on = clamp(baseOn - delta * 0.05, min: 0.2, max: 0.95)
            off = clamp(baseOff - delta * 0.032, min: 0.1, max: on - 0.01)
            expectedOnLevel = clamp(baseExpectedOn - delta * 0.034, min: off + 0.01, max: on - 0.01)
            strong = baseStrong
        } else {
            let eased = smoothstep01(Double(level - recommendedLevel) / 5)
            on = clamp(baseOn + eased * (permissiveOn - baseOn), min: 0.12, max: 0.95)
            off = clamp(baseOff + eased * (permissiveOff - baseOff), min: 0.08, max: on - 0.01)
            expectedOnLevel = clamp(
                baseExpectedOn + eased * (permissiveExpectedOn - baseExpectedOn),
                min: off + 0.01,
                max: on - 0.01
            )
            strong = clamp(
                baseStrong + eased * (permissiveStrong - baseStrong),
                min: expectedOnLevel + 0.01,
                max: 0.95
            )
        }
        let slowConfirmFrames = level >= 9 ? 1 : 2
        return PolyPitchPleaseThresholds(
            on: on,
            off: off,
            strong: strong,
            expectedOnLevel: expectedOnLevel,
            slowConfirmFrames: slowConfirmFrames
        )
    }

    /// スピーカー時の noteOn RMS 閾値を感度に応じて下げる（dB）。ヘッドホン時は呼び出し側で -120 を使う。
    static func speakerNoteOnThresholdRelaxationDb(for sensitivity: Int) -> Double {
        let level = max(1, min(10, sensitivity))
        if level <= recommendedLevel {
            return Double(level - recommendedLevel) * -1.5
        }
        let t = Double(level - recommendedLevel) / 5
        return speakerRelaxMaxDb * t
    }

    private static func smoothstep01(_ t: Double) -> Double {
        let clamped = max(0, min(1, t))
        return clamped * clamped * (3 - 2 * clamped)
    }

    private static func clamp(_ value: Double, min: Double, max: Double) -> Double {
        Swift.max(min, Swift.min(max, value))
    }
}