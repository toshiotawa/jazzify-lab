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

func replay(_ path: String) throws -> [Event] {
    let pcm = try readFloats(path + ".pcm")
    let model = try readFloats(path + ".f32")
    let hop = 240
    let warmup = 4
    precondition(pcm.count % hop == 0 && model.count == (pcm.count / hop - warmup) * 3)
    var config = PitchOnsetSensitivity.scaleConfig(sensitivity: 3)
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

let results = try CommandLine.arguments.dropFirst().map(replay)
FileHandle.standardOutput.write(try JSONEncoder().encode(results))
