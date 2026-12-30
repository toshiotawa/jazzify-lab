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

struct GuidedNote: Decodable {
    let midi: Int
    let start: Int
    let end: Int
}

struct GuidedExpected: Decodable {
    let notes: [GuidedNote]
    let repeats: [Int]
}

struct GuidedCandidates: Equatable {
    let mask: Int
    let midis: [Int]
    let repeatPitchClassMask: Int
}

func candidatesAtSample(_ guided: GuidedExpected?, sample: Int) -> GuidedCandidates {
    guard let guided else {
        return GuidedCandidates(mask: 0, midis: [], repeatPitchClassMask: 0)
    }
    var midis: [Int] = []
    var mask = 0
    var repeatMask = 0
    for (index, note) in guided.notes.enumerated() {
        guard sample >= note.start, sample < note.end else { continue }
        if !midis.contains(note.midi) { midis.append(note.midi) }
        mask |= 1 << (note.midi % 12)
        if guided.repeats.contains(index) {
            repeatMask |= 1 << (note.midi % 12)
        }
        if index + 1 < guided.notes.count, guided.notes[index + 1].midi % 12 == note.midi % 12 {
            repeatMask |= 1 << (note.midi % 12)
        }
    }
    return GuidedCandidates(mask: mask, midis: midis, repeatPitchClassMask: repeatMask)
}

func readGuidedExpected(_ path: String) -> GuidedExpected? {
    let url = URL(fileURLWithPath: path + ".expected.json")
    guard let data = try? Data(contentsOf: url) else { return nil }
    return try? JSONDecoder().decode(GuidedExpected.self, from: data)
}

func replay(_ path: String) throws -> [Event] {
    let pcm = try readFloats(path + ".pcm")
    let model = try readFloats(path + ".f32")
    let guided = readGuidedExpected(path)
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
    #if !BEFORE
    config.pitchStableFrames = 2
    config.fastResponse = true
    #endif
    config.repeatRetriggerGuardMs = 80
    config.legatoReturnGuardMs = 100
    let tracker = PitchOnsetTracker(config: config)
    var lastCandidates = candidatesAtSample(guided, sample: 0)
    tracker.setExpectedPitchCandidates(
        mask: lastCandidates.mask,
        midis: lastCandidates.midis,
        repeatPitchClassMask: lastCandidates.repeatPitchClassMask
    )
    let envelope = PitchAttackEnvelope()
    #if !BASELINE
    let periodicity = PestoPeriodicity()
    #endif
    var events: [Event] = []
    pcm.withUnsafeBufferPointer { samples in
        guard let base = samples.baseAddress else { preconditionFailure("Missing PCM") }
        for index in 0..<(pcm.count / hop) {
            let sample = (index + 1) * hop
            let nextCandidates = candidatesAtSample(guided, sample: sample)
            if nextCandidates != lastCandidates {
                tracker.setExpectedPitchCandidates(
                    mask: nextCandidates.mask,
                    midis: nextCandidates.midis,
                    repeatPitchClassMask: nextCandidates.repeatPitchClassMask
                )
                lastCandidates = nextCandidates
            }
            #if BEFORE || BASELINE
            envelope.pushSamples(base.advanced(by: index * hop), count: hop)
            #else
            envelope.pushSamples(base.advanced(by: index * hop), count: hop, useMkl: tracker.usesMkl)
            if index < warmup { envelope.clearMklOnset() }
            #endif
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
