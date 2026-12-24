import Foundation

enum DefensePlayStyle: String, Sendable, Equatable {
    case phrase
    case chordVoicing = "chord_voicing"
}

enum DefenseVoicingKeyMode: String, Sendable, Equatable {
    case order
    case random
}

struct DefenseVoicingKeyState: Equatable, Sendable {
    let mode: DefenseVoicingKeyMode
    let keys: [String]
    let index: Int

    var currentKey: String {
        keys[safe: index] ?? keys.first ?? "C"
    }
}

/// A fair shuffled bag: each configured item appears exactly once per round.
struct DefenseVoicingDrillState: Equatable {
    let mode: DefenseVoicingDrill.Mode
    let rounds: Int
    var bag: [Int]
    var index = 0
    var completedRounds = 0

    init(config: DefenseVoicingDrill, itemCount: Int, practiceMode: Bool = false) {
        mode = config.mode
        rounds = config.rounds
        let items = Array(0..<itemCount)
        bag = practiceMode ? items : items.shuffled()
    }

    var currentItem: Int { bag[index] }
    var totalItems: Int { rounds * bag.count }
    var completedItems: Int { min(totalItems, completedRounds * bag.count + index) }

    /// Returns true only after every item in every configured round was completed.
    mutating func completeCurrent() -> Bool {
        if completedRounds >= rounds { return true }
        if index + 1 < bag.count { index += 1; return false }
        completedRounds += 1
        if completedRounds >= rounds { return true }
        let previous = bag[index]
        bag.shuffle()
        if bag.count > 1 && bag[0] == previous { bag.swapAt(0, 1) }
        index = 0
        return false
    }

    mutating func stepPractice(_ delta: Int) {
        guard !bag.isEmpty else { return }
        index = (index + delta % bag.count + bag.count) % bag.count
    }
}

struct DefenseQuestionBag {
    let sample: [Int]
    private(set) var order: [Int]
    private(set) var position = 0

    init?(poolSize: Int, sampleSize: Int?, practiceMode: Bool) {
        let size = sampleSize ?? poolSize
        guard poolSize > 0, size > 0, size <= poolSize else { return nil }
        let pool = Array(0..<poolSize)
        let chosen = practiceMode ? pool : Array(pool.shuffled().prefix(size))
        sample = chosen
        order = chosen
    }

    var currentIndex: Int { order[position] }

    mutating func advance() {
        if position + 1 < order.count {
            position += 1
        } else {
            let previous = currentIndex
            order = sample.shuffled()
            if order.count > 1 && order[0] == previous { order.swapAt(0, 1) }
            position = 0
        }
    }

    mutating func stepPractice(_ delta: Int) {
        position = (position + delta % order.count + order.count) % order.count
    }
}

enum DefenseQuestionPool {
    private static func rootPC(_ root: String) -> Int? {
        guard root.utf8.count == 1 || root.utf8.count == 2,
              let head = root.first,
              let base = ["C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11][String(head)]
        else { return nil }
        if root.count == 1 { return base }
        if root.last == "#" { return (base + 1) % 12 }
        if root.last == "b" { return (base + 11) % 12 }
        return nil
    }

    static func candidates(stage: DefenseStageDefinition) -> [DefensePhraseDefinition]? {
        guard let drill = stage.questionDrill, (1...100).contains(drill.targetKOs),
              let url = stage.audioUrl, !url.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
        else { return nil }
        let template = stage.phrases.first
        let chords: [SurvivalPhraseChord]
        switch drill.mode {
        case .authored:
            guard drill.roots == nil, drill.degrees == nil, let template, !template.chords.isEmpty,
                  template.chords.allSatisfy({
                      !$0.notes.isEmpty && (stage.answerLayout == .horizontalOrdered
                          || SurvivalPhraseChordSteps.getSteps(notes: $0.notes).count == 1)
                  })
            else { return nil }
            chords = template.chords
        case .tension:
            guard stage.answerLayout == nil, let roots = drill.roots, let degrees = drill.degrees,
                  !roots.isEmpty, !degrees.isEmpty, Set(roots).count == roots.count,
                  Set(degrees).count == degrees.count, roots.allSatisfy({ rootPC($0) != nil })
            else { return nil }
            chords = roots.flatMap { root in
                degrees.compactMap { degree -> SurvivalPhraseChord? in
                    guard let pc = rootPC(root) else { return nil }
                    let midi = 60 + ((pc + degree.semitones) % 12)
                    let glyph: (String) -> String = {
                        $0.replacingOccurrences(of: "#", with: "♯").replacingOccurrences(of: "b", with: "♭")
                    }
                    let label = "\(glyph(root)) \(glyph(degree.rawValue))"
                    return SurvivalPhraseChord(
                        id: "\(stage.id):\(root):\(degree.rawValue)", orderIndex: 0, chordName: label, measureNumber: 1,
                        notes: [SurvivalPhraseChordNote(
                            orderIndex: 0, pitchMidi: midi, pitchClass: midi % 12,
                            noteName: TrainingMusicTheory.flatSpelledName(midi), staff: 1, stepIndex: 0
                        )]
                    )
                }
            }
        }
        if let size = drill.sampleSize, !(1...min(256, chords.count)).contains(size) { return nil }
        return chords.map { chord in
            DefensePhraseDefinition(
                id: template?.id ?? stage.id, orderIndex: 0, title: chord.chordName, audioUrl: url,
                loopStartMeasure: template?.loopStartMeasure, loopEndMeasure: template?.loopEndMeasure,
                keyFifths: template?.keyFifths, requiredCompletionCount: 1, chords: [chord]
            )
        }
    }
}

enum DefenseVoicingKeys {
    static func isChordVoicingStage(_ stage: DefenseStageDefinition) -> Bool {
        stage.playStyle == .chordVoicing
    }

    static func buildOrderedKeyCycle(startKey: String) -> [String] {
        let all = TrainingTwoHandVoicingTables.allMajorKeys
        guard let startIndex = all.firstIndex(of: startKey) else { return all }
        return Array(all[startIndex...]) + Array(all[..<startIndex])
    }

    static func buildRandomKeyBag(avoidKey: String?) -> [String] {
        var bag = TrainingTwoHandVoicingTables.allMajorKeys
        bag.shuffle()
        if let avoidKey,
           bag.first == avoidKey,
           bag.count > 1 {
            let swapIndex = Int.random(in: 1..<bag.count)
            bag.swapAt(0, swapIndex)
        }
        return bag
    }

    static func createInitialKeyState(mode: DefenseVoicingKeyMode, startKey: String) -> DefenseVoicingKeyState {
        let keys = mode == .order ? buildOrderedKeyCycle(startKey: startKey) : buildRandomKeyBag(avoidKey: nil)
        return DefenseVoicingKeyState(mode: mode, keys: keys, index: 0)
    }

    static func advanceKeyState(_ state: DefenseVoicingKeyState) -> DefenseVoicingKeyState {
        let nextIndex = state.index + 1
        if nextIndex < state.keys.count {
            return DefenseVoicingKeyState(mode: state.mode, keys: state.keys, index: nextIndex)
        }
        if state.mode == .order {
            return DefenseVoicingKeyState(mode: state.mode, keys: state.keys, index: 0)
        }
        return DefenseVoicingKeyState(
            mode: state.mode,
            keys: buildRandomKeyBag(avoidKey: state.currentKey),
            index: 0
        )
    }

    static func stepKeyState(_ state: DefenseVoicingKeyState, delta: Int) -> DefenseVoicingKeyState {
        guard !state.keys.isEmpty else { return state }
        let count = state.keys.count
        let nextIndex = (state.index + delta % count + count) % count
        return DefenseVoicingKeyState(mode: state.mode, keys: state.keys, index: nextIndex)
    }

    static func buildActivePhrases(stage: DefenseStageDefinition, keyState: DefenseVoicingKeyState) -> [DefensePhraseDefinition] {
        guard isChordVoicingStage(stage),
              let template = stage.phrases.first,
              let referenceKey = stage.voicingLowestKey,
              let minNote = stage.voicingMinLowestNote
        else {
            return stage.phrases
        }
        return [
            transposePhrase(
                template,
                referenceKey: referenceKey,
                targetKey: keyState.currentKey,
                minLowestNote: minNote,
                staffLayout: stage.staffLayout
            ),
        ]
    }

    static func collectKeyboardMidis(stage: DefenseStageDefinition) -> [Int] {
        if stage.questionDrill?.mode == .tension { return Array(48...71) }
        if stage.questionDrill?.mode == .authored {
            return DefenseKeyboardRange.allPitchMidis(in: Array(stage.phrases.prefix(1)))
        }
        guard isChordVoicingStage(stage),
              let template = stage.phrases.first,
              let referenceKey = stage.voicingLowestKey,
              let minNote = stage.voicingMinLowestNote
        else {
            return DefenseKeyboardRange.allPitchMidis(in: stage.phrases)
        }
        if stage.voicingDrill?.mode == .chords {
            return DefenseKeyboardRange.allPitchMidis(in: [template])
        }
        let keys = stage.voicingDrill?.keys ?? TrainingTwoHandVoicingTables.allMajorKeys
        var midis: [Int] = []
        for key in keys {
            let phrase = transposePhrase(
                template,
                referenceKey: referenceKey,
                targetKey: key,
                minLowestNote: minNote,
                staffLayout: stage.staffLayout
            )
            for chord in phrase.chords {
                for note in chord.notes {
                    midis.append(note.pitchMidi)
                }
            }
        }
        return midis
    }

    private static func transposePhrase(
        _ template: DefensePhraseDefinition,
        referenceKey: String,
        targetKey: String,
        minLowestNote: String,
        staffLayout: DefenseStaffLayout = .grand
    ) -> DefensePhraseDefinition {
        let keyFifths = TrainingTwoHandVoicingTables.abaSet(key: targetKey)?.keyFifths ?? template.keyFifths
        let interval = transposeIntervalSpec(referenceKey: referenceKey, targetKey: targetKey)
        let nameGroups = template.chords.map { chord -> [String] in
            let rawNames = chord.notes.map(\.noteName)
            guard let interval else { return rawNames }
            return rawNames.map { transposeNoteName($0, by: interval) ?? $0 }
        }
        let minMidi = TrainingMusicTheory.parseVoicingMidi(minLowestNote) ?? 48
        let repositioned = placeLowestInOctaveAbove(nameGroups.flatMap { $0 }, minMidi: minMidi)
        var offset = 0
        let chords = zip(template.chords.indices, template.chords).map { _, chord in
            let count = chord.notes.count
            let slice = Array(repositioned[offset..<min(offset + count, repositioned.count)])
            offset += count
            return applyNoteNames(
                chord,
                names: slice,
                referenceKey: referenceKey,
                targetKey: targetKey,
                staffLayout: staffLayout
            )
        }
        return DefensePhraseDefinition(
            id: template.id,
            orderIndex: template.orderIndex,
            title: targetKey,
            audioUrl: template.audioUrl,
            loopStartMeasure: template.loopStartMeasure,
            loopEndMeasure: template.loopEndMeasure,
            keyFifths: keyFifths,
            requiredCompletionCount: template.requiredCompletionCount,
            chords: chords
        )
    }

    private static func transposeIntervalSpec(
        referenceKey: String,
        targetKey: String
    ) -> TrainingMusicTheory.IntervalSpec? {
        guard referenceKey != targetKey else { return nil }
        return TrainingMusicTheory.ascendingInterval(fromRoot: referenceKey, toRoot: targetKey)
    }

    private static func applyNoteNames(
        _ chord: SurvivalPhraseChord,
        names: [String],
        referenceKey: String,
        targetKey: String,
        staffLayout: DefenseStaffLayout
    ) -> SurvivalPhraseChord {
        let interval = transposeIntervalSpec(referenceKey: referenceKey, targetKey: targetKey)
        let notes = zip(chord.notes.indices, chord.notes).map { index, note in
            let name = names[safe: index] ?? note.noteName
            let midi = TrainingMusicTheory.parseVoicingMidi(name) ?? note.pitchMidi
            let staffLabel = note.staffChordName.flatMap { label -> String? in
                guard interval != nil else { return label }
                return transposeChordSymbol(label, referenceKey: referenceKey, targetKey: targetKey)
            }
            return SurvivalPhraseChordNote(
                orderIndex: note.orderIndex,
                pitchMidi: midi,
                pitchClass: ((midi % 12) + 12) % 12,
                noteName: name,
                staff: staffLayout == .grand && midi < 60 ? 2 : 1,
                stepIndex: note.stepIndex,
                staffChordName: staffLabel
            )
        }
        let chordName = interval == nil
            ? chord.chordName
            : transposeChordSymbol(chord.chordName, referenceKey: referenceKey, targetKey: targetKey)
        return SurvivalPhraseChord(
            id: chord.id,
            orderIndex: chord.orderIndex,
            chordName: chordName,
            measureNumber: chord.measureNumber,
            notes: notes
        )
    }

    private static func transposeNoteName(
        _ name: String,
        by interval: TrainingMusicTheory.IntervalSpec?
    ) -> String? {
        guard let interval else { return name }
        guard let note = TrainingMusicTheory.parseSpelled(name) else { return nil }
        return TrainingMusicTheory.transpose(note, by: interval).name
    }

    private static func transposeChordSymbol(_ symbol: String, referenceKey: String, targetKey: String) -> String {
        let trimmed = symbol.trimmingCharacters(in: .whitespacesAndNewlines)
        guard referenceKey != targetKey,
              let interval = transposeIntervalSpec(referenceKey: referenceKey, targetKey: targetKey)
        else {
            return symbol
        }
        let parts = trimmed.components(separatedBy: " | ")
        if parts.count > 1 {
            return parts.map { transposeSingleChordSymbol($0, by: interval) }.joined(separator: " | ")
        }
        return transposeSingleChordSymbol(trimmed, by: interval)
    }

    private static func transposeSingleChordSymbol(
        _ symbol: String,
        by interval: TrainingMusicTheory.IntervalSpec
    ) -> String {
        let trimmed = symbol.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let match = trimmed.range(of: #"^[A-G](?:bb|##|b|#|x)?"#, options: .regularExpression) else {
            return symbol
        }
        let root = String(trimmed[match])
        let suffix = String(trimmed[match.upperBound...])
        guard let rootPc = TrainingMusicTheory.parsePitchClassName(root) else {
            return symbol
        }
        let spelled = TrainingMusicTheory.SpelledNote(
            letterIndex: rootPc.letterIndex,
            alter: rootPc.alter,
            octave: 4
        )
        let transposed = TrainingMusicTheory.transpose(spelled, by: interval)
        return transposed.pitchName + suffix
    }

    private static func placeLowestInOctaveAbove(_ names: [String], minMidi: Int) -> [String] {
        let notes = names.compactMap { TrainingMusicTheory.parseSpelled($0) }
        guard !notes.isEmpty else { return names }
        return TrainingMusicTheory.placeLowestInOctaveAbove(notes, minMidi: minMidi).map(\.name)
    }
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        guard indices.contains(index) else { return nil }
        return self[index]
    }
}
