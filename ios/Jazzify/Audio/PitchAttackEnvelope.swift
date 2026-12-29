import Foundation

enum PitchAttackEnvelopeConstants {
    static let windowSamples = 1024
    static let sampleRate = 48_000
    static let hpHopSamples = 240 // 5 ms at 48 kHz
    static let hpFloorHops = 5 // 25 ms background floor
}

final class PitchAttackEnvelope {
    private var mkl = MklDetector()
    private var mklActive = false
    private var orderedScratch: [Float]
    private let hannWindow: [Float]
    private var writeIndex = 0
    private var filled = 0
    private var ordered = false
    private var broadbandDb: Double?
    private var mutableRing: [Float]
    private var hpFloorRing: [Double]
    private var prevSample = 0.0
    private var hpEnergyAccum = 0.0
    private var hpSampleCount = 0
    private var lastHpHopDb = -120.0
    private var hpFloorIndex = 0
    private var hpFloorFilled = 0

    init(windowSamples: Int = PitchAttackEnvelopeConstants.windowSamples) {
        orderedScratch = Array(repeating: 0, count: windowSamples)
        mutableRing = Array(repeating: 0, count: windowSamples)
        hpFloorRing = Array(repeating: -120.0, count: PitchAttackEnvelopeConstants.hpFloorHops)
        hannWindow = Self.buildHannWindow(size: windowSamples)
    }

    func computeMklOnsetAgeMs() -> Double { mkl.ageMs }

    func clearMklOnset() { mkl.clear() }

    func reset() {
        mkl.reset()
        mklActive = false
        writeIndex = 0
        filled = 0
        ordered = false
        broadbandDb = nil
        prevSample = 0.0
        hpEnergyAccum = 0.0
        hpSampleCount = 0
        lastHpHopDb = -120.0
        hpFloorIndex = 0
        hpFloorFilled = 0
        for index in 0..<hpFloorRing.count {
            hpFloorRing[index] = -120.0
        }
    }

    func pushSamples(_ samples: UnsafePointer<Float>, count: Int, useMkl: Bool = true) {
        if useMkl {
            if count > 0 { mkl.push(samples, count: count) }
        } else if mklActive {
            mkl.reset()
        }
        mklActive = useMkl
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
        for index in 0..<copied {
            let sample = Double(source[index])
            let hp = sample - prevSample
            prevSample = sample
            hpEnergyAccum += hp * hp
            hpSampleCount += 1
            if hpSampleCount >= PitchAttackEnvelopeConstants.hpHopSamples {
                let hopDb = Self.energyToDb(hpEnergyAccum / Double(hpSampleCount))
                if hpFloorFilled > 0 || lastHpHopDb > -120.0 {
                    hpFloorRing[hpFloorIndex] = lastHpHopDb
                    hpFloorIndex = (hpFloorIndex + 1) % PitchAttackEnvelopeConstants.hpFloorHops
                    hpFloorFilled = min(PitchAttackEnvelopeConstants.hpFloorHops, hpFloorFilled + 1)
                }
                lastHpHopDb = hopDb
                hpEnergyAccum = 0.0
                hpSampleCount = 0
            }
        }
    }

    /// 直近 25ms 背景フロアに対する 5ms 1次ハイパス RMS の立ち上がり量 (dB)。
    func computeTransientRiseDb() -> Double {
        guard hpFloorFilled > 0 else { return 0 }
        let currentDb = hpSampleCount > 0
            ? Self.energyToDb(hpEnergyAccum / Double(hpSampleCount))
            : lastHpHopDb
        var floorDb = hpFloorRing[0]
        for index in 1..<hpFloorFilled where hpFloorRing[index] < floorDb {
            floorDb = hpFloorRing[index]
        }
        return max(0, currentDb - floorDb)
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

    // pitchAttackEnvelope.ts と同じ片側 MKL。窓末からではなく窓中心からの経過時間を返す。
    private struct MklDetector {
        private static let size = 256
        private static let hop = 64
        private static let half = size / 2
        private static let silencePower = pow(10.0, -51.7 / 10.0)
        private static let minInterval = PitchAttackEnvelopeConstants.sampleRate * 35 / 1000
        private static let highRiseInterval = PitchAttackEnvelopeConstants.sampleRate * 150 / 1000
        private let window = PitchAttackEnvelope.buildHannWindow(size: size)
        private let reverse: [Int]
        private let cosine: [Double]
        private let sine: [Double]
        private var pcm = [Float](repeating: 0, count: size)
        private var real = [Double](repeating: 0, count: size)
        private var imag = [Double](repeating: 0, count: size)
        private var previous = [Double](repeating: 0, count: half + 1)
        private var count = 0
        private var lastTrigger = -highRiseInterval - 1
        private var mean = 0.0
        private var previousPower = 0.0
        private var prevHigh = 0.0
        private var prev2High = 0.0
        private var quietUntil = size
        private var pending: Int?
        private var onset: Int?

        mutating func clear() {
            pending = nil
            onset = nil
        }

        init() {
            var indices = [Int](repeating: 0, count: Self.size)
            for i in 0..<Self.size {
                indices[i] = (indices[i >> 1] >> 1) | ((i & 1) * Self.half)
            }
            reverse = indices
            let step = -2 * Double.pi / Double(Self.size)
            cosine = (0..<Self.half).map { cos(step * Double($0)) }
            sine = (0..<Self.half).map { sin(step * Double($0)) }
        }

        var ageMs: Double {
            guard let onset else { return .infinity }
            return Double(count - onset) * 1000 / Double(PitchAttackEnvelopeConstants.sampleRate)
        }

        mutating func reset() {
            pcm.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
            previous.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
            count = 0
            clear()
            quietUntil = Self.size
            lastTrigger = -Self.highRiseInterval - 1
            mean = 0
            previousPower = 0
            prevHigh = 0
            prev2High = 0
        }

        mutating func push(_ samples: UnsafePointer<Float>, count length: Int) {
            for i in 0..<length {
                pcm[count % Self.size] = samples[i]
                count += 1
                if count % Self.hop == 0 { analyze() }
            }
        }

        private mutating func analyze() {
            var power = 0.0
            var windowPower = 0.0
            for i in 0..<Self.size {
                let sample = Double(pcm[(count + i) % Self.size])
                let value = sample * Double(window[i])
                power += sample * sample
                windowPower += value * value
                real[reverse[i]] = value
            }
            imag.withUnsafeMutableBufferPointer { $0.update(repeating: 0) }
            // 基数 2 の in-place FFT。ビット反転は上記の窓掛けと同時に行う。
            var half = 1
            while half < Self.size {
                let step = Self.half / half
                for start in stride(from: 0, to: Self.size, by: 2 * half) {
                    for j in 0..<half {
                        let a = start + j
                        let b = a + half
                        let c = cosine[j * step]
                        let s = sine[j * step]
                        let re = c * real[b] - s * imag[b]
                        let im = s * real[b] + c * imag[b]
                        real[b] = real[a] - re
                        imag[b] = imag[a] - im
                        real[a] += re
                        imag[a] += im
                    }
                }
                half *= 2
            }
            var score = 0.0
            var highScore = 0.0
            for k in 1...Self.half {
                let magnitude = sqrt(real[k] * real[k] + imag[k] * imag[k]) * 4 / Double(Self.size)
                let prior = previous[k]
                if magnitude > prior {
                    let rise = log1p((magnitude - prior) / (2 * (prior + 0.0001)))
                    score += rise
                    if k >= 8 { highScore += rise }
                }
                previous[k] = magnitude
            }
            let audible = power >= Double(Self.size) * Self.silencePower
            if !audible { quietUntil = count + Self.size }
            // 直後の非重複窓でも音量が続いた場合に限り、元の窓中心を採用する。
            if let candidate = pending, count - candidate == Self.size {
                if audible {
                    lastTrigger = candidate
                    onset = max(0, candidate - Self.half)
                }
                pending = nil
            }
            let attack = windowPower > 1.05 * previousPower
                && score > max(2, 2.5 * mean)
                && (highScore > 3 || count <= quietUntil)
            // 直前の発音に続く弱い打鍵では、複数窓の高域上昇も候補にする。
            let highRise = count - lastTrigger <= Self.highRiseInterval
                && power > Double(Self.size) * 1e-4
                && highScore > max(4, 1.8 * mean)
                && max(prevHigh, prev2High) > max(3, 1.25 * mean)
            if audible, pending == nil, count > Self.size,
               attack || highRise, count - lastTrigger >= Self.minInterval {
                pending = count
            }
            mean += (score - mean) / 16
            previousPower = windowPower
            prev2High = prevHigh
            prevHigh = highScore
        }
    }
}
