import Foundation

enum PitchAttackEnvelopeConstants {
    static let windowSamples = 1024
    static let sampleRate = 48_000
}

final class PitchAttackEnvelope {
    private var orderedScratch: [Float]
    private let hannWindow: [Float]
    private var writeIndex = 0
    private var filled = 0
    private var ordered = false
    private var broadbandDb: Double?
    private var mutableRing: [Float]

    init(windowSamples: Int = PitchAttackEnvelopeConstants.windowSamples) {
        orderedScratch = Array(repeating: 0, count: windowSamples)
        mutableRing = Array(repeating: 0, count: windowSamples)
        hannWindow = Self.buildHannWindow(size: windowSamples)
    }

    func reset() {
        writeIndex = 0
        filled = 0
        ordered = false
        broadbandDb = nil
    }

    func pushSamples(_ samples: UnsafePointer<Float>, count: Int) {
        let capacity = mutableRing.count
        let copied = min(count, capacity)
        guard copied > 0 else { return }
        ordered = false
        broadbandDb = nil
        let source = samples.advanced(by: count - copied)
        let first = min(copied, capacity - writeIndex)
        mutableRing.withUnsafeMutableBufferPointer { ring in
            guard let base = ring.baseAddress else { return }
            base.advanced(by: writeIndex).update(from: source, count: first)
            if first < copied {
                base.update(from: source.advanced(by: first), count: copied - first)
            }
        }
        writeIndex = (writeIndex + copied) % capacity
        filled = min(capacity, filled + copied)
    }

    func computeBroadbandDb() -> Double {
        guard filled > 0 else { return -120 }
        if let broadbandDb { return broadbandDb }
        let sampleCount = filled
        copyOrderedWindow(sampleCount: sampleCount)
        let db = Self.energyToDb(Self.computeWindowRmsEnergy(
            samples: orderedScratch,
            window: hannWindow,
            sampleCount: sampleCount
        ))
        broadbandDb = db
        return db
    }

    /// Measure the held or suspended pitch, independently of changes to the score.
    func computeAttackDb(referenceMidi: Int) -> Double {
        guard filled > 0 else { return -120 }
        guard referenceMidi >= 0 else { return computeBroadbandDb() }
        copyOrderedWindow(sampleCount: filled)
        let fundamentalHz = Self.midiToHz(referenceMidi)
        let fundamental = Self.goertzelEnergy(
            samples: orderedScratch, window: hannWindow, sampleCount: filled, targetHz: fundamentalHz
        )
        let octave = Self.goertzelEnergy(
            samples: orderedScratch, window: hannWindow, sampleCount: filled, targetHz: fundamentalHz * 2
        )
        return Self.energyToDb(fundamental + 0.5 * octave)
    }

    private func copyOrderedWindow(sampleCount: Int) {
        // Goertzel と広帯域 RMS で同じ窓を参照する。
        guard !ordered else { return }
        let start = filled < mutableRing.count ? 0 : writeIndex
        for index in 0..<sampleCount {
            orderedScratch[index] = mutableRing[(start + index) % mutableRing.count]
        }
        ordered = true
    }

    private static func buildHannWindow(size: Int) -> [Float] {
        guard size > 1 else { return [1] }
        return (0..<size).map { index in
            Float(0.5 * (1 - cos((2 * Double.pi * Double(index)) / Double(size - 1))))
        }
    }

    private static func midiToHz(_ midi: Int) -> Double {
        440 * pow(2, Double(midi - 69) / 12)
    }

    private static func energyToDb(_ energy: Double) -> Double {
        10 * log10(max(energy, 1e-12))
    }

    private static func goertzelEnergy(
        samples: [Float],
        window: [Float],
        sampleCount: Int,
        targetHz: Double
    ) -> Double {
        let normalizedHz = targetHz * Double(sampleCount) / Double(PitchAttackEnvelopeConstants.sampleRate)
        let k = Int(round(normalizedHz))
        let w = (2 * Double.pi * Double(k)) / Double(sampleCount)
        let coeff = 2 * cos(w)
        var sPrev = 0.0
        var sPrev2 = 0.0
        for index in 0..<sampleCount {
            let sample = Double(samples[index]) * Double(window[index])
            let s = sample + coeff * sPrev - sPrev2
            sPrev2 = sPrev
            sPrev = s
        }
        let real = sPrev - sPrev2 * cos(w)
        let imag = sPrev2 * sin(w)
        return (real * real + imag * imag) / Double(sampleCount)
    }

    private static func computeWindowRmsEnergy(
        samples: [Float],
        window: [Float],
        sampleCount: Int
    ) -> Double {
        var sumSq = 0.0
        for index in 0..<sampleCount {
            let sample = Double(samples[index]) * Double(window[index])
            sumSq += sample * sample
        }
        return sumSq / Double(max(1, sampleCount))
    }
}
