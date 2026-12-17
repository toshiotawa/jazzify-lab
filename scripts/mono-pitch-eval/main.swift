// Standalone replay of the iOS decision stage. Inputs have no score labels.
import Foundation

struct Event: Encodable {
    let type: String
    let note: Int
    let sample: Int
    let onset: Int
}

func readFloats(_ path: String) throws -> [Float] {
    let data = try Data(contentsOf: URL(fileURLWithPath: path))
    return data.withUnsafeBytes { Array($0.bindMemory(to: Float.self)) }
}

var paths = Array(CommandLine.arguments.dropFirst())
let level: Int
if paths.first == "--level" {
    paths.removeFirst()
    guard paths.count >= 2, let value = Int(paths.removeFirst()), (1...12).contains(value) else {
        preconditionFailure("Invalid sensitivity level")
    }
    level = value
} else {
    level = 3
}

func replay(_ path: String) throws -> [Event] {
    let pcm = try readFloats(path + ".pcm")
    let model = try readFloats(path + ".f32")
    let hop = 240
    let warmup = 4
    precondition(pcm.count % hop == 0 && model.count == (pcm.count / hop - warmup) * 3)
    #if MONO10
    var config = PitchOnsetSensitivity.scaleConfig(sensitivity: level, scale: .mono10)
    #else
    var config = PitchOnsetSensitivity.scaleConfig(sensitivity: level)
    #endif
    #if ABOVE_UI5
    // Offline chord regression probe. Two further sensitivity steps beyond UI 5.
    precondition(level == 5)
    config.onsetLevelDb -= 3.4
    config.releaseLevelDb -= 3.4
    config.minConfidence -= 0.04
    #endif
    config.repeatRetriggerGuardMs = 80
    config.legatoReturnGuardMs = 100
    let tracker = PitchOnsetTracker(config: config)
    let envelope = PitchAttackEnvelope()
    #if !BASELINE
    let periodicity = PestoPeriodicity()
    #endif
    var events: [Event] = []
    pcm.withUnsafeBufferPointer { samples in
        guard let base = samples.baseAddress else { preconditionFailure("Missing PCM") }
        for index in 0..<(pcm.count / hop) {
            envelope.pushSamples(base.advanced(by: index * hop), count: hop)
            #if !BASELINE
            periodicity.push(base.advanced(by: index * hop), count: hop)
            #endif
            if index < warmup { continue }
            let j = (index - warmup) * 3
            #if BASELINE
            let frame = PitchFrame(
                prediction: Double(model[j]), confidence: Double(model[j + 1]), volume: Double(model[j + 2]),
                attackDb: envelope.computeAttackDb(targets: PitchAttackEnvelopeTargets(
                    repeatPitchClassMask: 0, expectedPitchMidis: []
                )),
                rawLevelDb: envelope.computeBroadbandDb()
            )
            let detected = tracker.processFrame(frame, frameIndex: index)
            #else
            let detected = tracker.processPestoFrame(
                prediction: Double(model[j]), confidence: Double(model[j + 1]), volume: Double(model[j + 2]),
                envelope: envelope, periodicity: periodicity, frameIndex: index
            )
            #endif
            let sample = (index + 1) * hop
            for event in detected {
                switch event {
                case let .noteOn(note, at, onset):
                    events.append(Event(type: "noteOn", note: note, sample: sample, onset: sample - (at - onset) * hop))
                case let .noteOff(note, _):
                    events.append(Event(type: "noteOff", note: note, sample: sample, onset: sample))
                }
            }
        }
    }
    return events
}

let results = try paths.map(replay)
FileHandle.standardOutput.write(try JSONEncoder().encode(results))
