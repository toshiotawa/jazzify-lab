import Foundation

/// 48 kHz PCM → 8 kHz, causal 25 ms window. Matches pestoPeriodicity.ts.
/// Updating the rolling dot products costs 40 new samples per hop at each lag.
final class PestoPeriodicity {
    enum Profile: String {
        case `default`
        case high
        case low24k
    }

    private static let maxLagCapacity = 96
    private static let mask = 511
    private static let rate = 8000.0
    private var samples = [Double](repeating: 0, count: mask + 1)
    private var energies = [Double](repeating: 0, count: mask + 1)
    private var products = [Double](repeating: 0, count: maxLagCapacity + 2)
    private var peaks = [Double](repeating: 0, count: maxLagCapacity + 1)
    private var offsets = [Double](repeating: 0, count: maxLagCapacity + 1)
    private var profile: Profile = .default
    private var windowSize = 200
    private var minLag = 4
    private var maxLag = 96
    private var strideStep = 6
    private var cursor = 0
    private var previous = 0.0
    private var energy = 0.0
    private var periodSamples = 0.0
    private(set) var midi = 0.0
    private(set) var clarity = 0.0

    init(midi: Double = 0, clarity: Double = 0) {
        self.midi = midi
        self.clarity = clarity
    }

    func setProfile(_ profile: Profile) {
        guard self.profile != profile else { return }
        self.profile = profile
        switch profile {
        case .high:
            windowSize = 136
            minLag = 4
            maxLag = 56
            strideStep = 6
        case .low24k:
            // 24 kHz decimated PCM with stride=3 gives 8 kHz real pitch directly
            // (mathematically equivalent to 16 kHz rate with midi - 12 offset).
            windowSize = 200
            minLag = 4
            maxLag = 96
            strideStep = 3
        case .default:
            windowSize = 200
            minLag = 4
            maxLag = 96
            strideStep = 6
        }
        reset()
    }

    func currentProfile() -> Profile {
        profile
    }

    func reset() {
        samples.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
        energies.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
        products.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
        cursor = 0
        energy = 0
        previous = 0
        periodSamples = 0
        midi = 0
        clarity = 0
    }

    func push(_ input: UnsafePointer<Float>, count: Int) {
        let step = strideStep
        for i in stride(from: count % step, to: count, by: step) {
            var sum = 0.0
            for j in 0..<step { sum += Double(input[i + j]) }
            let mean = sum / Double(step)
            guard mean.isFinite else {
                reset()
                return
            }
            // Pre-emphasis reduces the low-frequency thump at the start of a high note.
            let x = mean - 0.75 * previous
            previous = mean
            let oldIndex = (cursor - windowSize) & Self.mask
            let old = samples[oldIndex]
            samples[cursor] = x
            energy += x * x - old * old
            energies[cursor] = energy
            for lag in (minLag - 1)...(maxLag + 1) {
                products[lag] += x * samples[(cursor - lag) & Self.mask] - old * samples[(oldIndex - lag) & Self.mask]
            }
            cursor = (cursor + 1) & Self.mask
        }
        measure()
    }

    private func correlation(_ lag: Int) -> Double {
        let denominator = energy + energies[(cursor - 1 - lag) & Self.mask]
        return 2 * products[lag] / denominator
    }

    private func interpolatedCorrelation(_ lag: Double) -> Double {
        let index = Int(lag)
        let left = correlation(index)
        return left + (correlation(index + 1) - left) * (lag - Double(index))
    }

    /// Lazy timbre check for ambiguous attacks. Partials 1–2 and 3–5 contribute
    /// opposite signs. Skip if the shortest lag is outside the rolling products.
    var upperHarmonicsDominate: Bool {
        let eighth = periodSamples / 8
        guard eighth >= Double(minLag - 1) else { return false }
        return interpolatedCorrelation(eighth) - interpolatedCorrelation(3 * eighth)
            < sqrt(2.0) * interpolatedCorrelation(2 * eighth)
    }

    private func measure() {
        periodSamples = 0
        midi = 0
        clarity = 0
        guard energy > 1e-10 else { return }
        var left = 0.0
        var center = 0.0
        var best = 0.0
        for lag in (minLag - 1)...(maxLag + 1) {
            let right = correlation(lag)
            if lag > minLag, center > left, center >= right, center > 0 {
                let offset = (right - left) / (2 * (2 * center - left - right))
                let peak = center + 0.25 * offset * (right - left)
                peaks[lag - 1] = peak
                offsets[lag - 1] = offset
                best = max(best, peak)
            } else if lag > minLag {
                peaks[lag - 1] = 0
            }
            left = center
            center = right
        }
        guard best >= 0.5 else { return }
        for lag in minLag...maxLag where peaks[lag] >= 0.94 * best {
            periodSamples = Double(lag) + offsets[lag]
            midi = 69 + 12 * log2(Self.rate / periodSamples / 440)
            clarity = min(1, peaks[lag])
            return
        }
    }
}
