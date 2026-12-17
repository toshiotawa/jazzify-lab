// Replay note delivery through the app's real speaker gate, using capture time as
// the clock. This checks routing policy without claiming to measure a device mic.
import Foundation

struct Event: Decodable {
    let sample: Int
    let type: String
    let note: Int
    let db: Double?
    let clear: Bool?
}

struct Series: Decodable {
    let rms: [Double]
    let events: [Event]
    let sensitivity: Int

    func acceptedIndices() -> [Int] {
        let cutoff = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false, effectiveOutputLevel: 0.7, micSensitivity: sensitivity
        )
        var gate = VoiceSpeakerInputGate()
        var playing = Set<Int>()
        var accepted = [Int]()
        var index = 0
        for (i, linearRms) in rms.enumerated() {
            let sample = (i + 1) * 480
            gate.recordChunkRms(linearRms: linearRms, nowMs: Double(sample) / 48)
            while index < events.count && events[index].sample == sample {
                let event = events[index]
                if event.type == "noteOn" {
                    if gate.allowsNoteOn(
                        hasHeadphones: false, thresholdDb: cutoff,
                        verifiedAttackDb: event.db, clearAttack: event.clear ?? false
                    ) {
                        playing.insert(event.note)
                        accepted.append(index)
                    }
                } else if playing.remove(event.note) != nil {
                    accepted.append(index)
                }
                index += 1
            }
        }
        precondition(index == events.count)
        return accepted
    }
}

let recording = FileHandle.standardInput.readDataToEndOfFile()
let series = try JSONDecoder().decode([Series].self, from: recording)
FileHandle.standardOutput.write(try JSONEncoder().encode(series.map { $0.acceptedIndices() }))
