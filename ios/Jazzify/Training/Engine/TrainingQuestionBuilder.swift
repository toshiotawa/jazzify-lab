import Foundation

/// Web `trainingQuestionBuilder.ts` と同じ出題ロジック。
enum TrainingQuestionBuilder {
    private typealias SpelledNote = TrainingMusicTheory.SpelledNote

    /// 和音・スケール・音程: 下加線1本までの最低音。ト音 C4 / ヘ音 E2
    private static let staffBottomMidi: [String: Int] = ["treble": 60, "bass": 40]

    private static let naturalPitchClasses: Set<Int> = [0, 2, 4, 5, 7, 9, 11]

    private static let noteReadingRanges: [String: ClosedRange<Int>] = [
        "treble": 60...81,
        "bass": 40...60,
    ]

    private static let spellingsByPc: [[String]] = [
        ["C"],
        ["C#", "Db"],
        ["D"],
        ["D#", "Eb"],
        ["E"],
        ["F"],
        ["F#", "Gb"],
        ["G"],
        ["G#", "Ab"],
        ["A"],
        ["A#", "Bb"],
        ["B"],
    ]

    private static func buildNoteReadingSpellings(clef: String, includeAccidentals: Bool) -> [String] {
        guard let range = noteReadingRanges[clef] else { return [] }
        var out: [String] = []
        for midi in range {
            let pc = ((midi % 12) + 12) % 12
            if !includeAccidentals && !naturalPitchClasses.contains(pc) { continue }
            let octave = midi / 12 - 1
            for spelling in spellingsByPc[pc] {
                out.append("\(spelling)\(octave)")
            }
        }
        return out
    }

    private static let noteReadingNaturals: [String: [String]] = [
        "treble": buildNoteReadingSpellings(clef: "treble", includeAccidentals: false),
        "bass": buildNoteReadingSpellings(clef: "bass", includeAccidentals: false),
    ]

    private static let noteReadingWithAccidentals: [String: [String]] = [
        "treble": buildNoteReadingSpellings(clef: "treble", includeAccidentals: true),
        "bass": buildNoteReadingSpellings(clef: "bass", includeAccidentals: true),
    ]

    /// 音程トレーニングの基準音候補（綴りを固定）
    private static let intervalBaseSpellings = [
        "C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B",
    ]

    private static let intervalLabelsJa: [String: String] = [
        "2m": "短2度", "2M": "長2度", "3m": "短3度", "3M": "長3度", "4P": "完全4度", "4A": "増4度",
        "5P": "完全5度", "6m": "短6度", "6M": "長6度", "7m": "短7度", "7M": "長7度",
    ]

    private static let mixedIntervalPool = [
        "2m", "2M", "3m", "3M", "4P", "4A", "5P", "6m", "6M", "7m", "7M",
    ]

    static func usesProgressionUnits(training: TrainingRow) -> Bool {
        training.kind == .progression
            || ((training.config.progression?.isEmpty == false))
    }

    static func concertStaffBottom(training: TrainingRow, ignoreNotationInstrument: Bool) -> Int {
        let preset = NotationInstrumentPreferences.loadPreset()
        let writtenOffset = NotationInstrumentPreferences.loadConcertQuestionOffset(
            ignoreNotationInstrument: ignoreNotationInstrument
        )
        let effectiveClef = resolveEffectiveClef(
            clefMode: training.clefMode,
            instrumentClef: preset.clef,
            configClef: training.config.clef
        )
        let singleClef = effectiveClef == "bass" ? "bass" : "treble"
        return (staffBottomMidi[singleClef] ?? 60) - writtenOffset
    }

    static func buildQuestion(options: TrainingQuestionBuilderOptions) -> TrainingQuestion {
        let training = options.training
        let previousQuestionKey = options.previousQuestionKey
        // 調号は常にコンサート C（0）。
        let keyFifths = 0

        let mergedConfig: TrainingConfig
        if let lessonItems = options.lessonItems, !lessonItems.isEmpty {
            let index = options.lessonItemIndex ?? 0
            let lessonItem = lessonItems[index % lessonItems.count]
            mergedConfig = mergeConfig(base: training.config, override: lessonItem)
        } else {
            mergedConfig = training.config
        }

        let roots = options.lessonRoots ?? mergedConfig.roots ?? ["C"]
        let pickRoot: () -> String = {
            if options.lessonOrder == "sequential", let index = options.lessonItemIndex {
                return roots[index % roots.count]
            }
            return roots.randomElement() ?? "C"
        }

        let preset = NotationInstrumentPreferences.loadPreset()
        let writtenOffset = NotationInstrumentPreferences.loadConcertQuestionOffset(
            ignoreNotationInstrument: options.ignoreNotationInstrument
        )
        let effectiveClef = resolveEffectiveClef(
            clefMode: training.clefMode,
            instrumentClef: preset.clef,
            configClef: mergedConfig.clef
        )
        let singleClef = effectiveClef == "bass" ? "bass" : "treble"
        let defaultStaff = singleClef == "bass" ? 2 : 1
        let staffBottom = (staffBottomMidi[singleClef] ?? 60) - writtenOffset
        var lastBuilt: TrainingQuestion?

        for _ in 0..<12 {
            let root = pickRoot()
            switch training.kind {
            case .noteReading:
                let includeAccidentals = mergedConfig.includeAccidentals == true
                let forcedClef = mergedConfig.clef == "bass" || effectiveClef == "bass" ? "bass" : "treble"
                let spellings = includeAccidentals
                    ? noteReadingWithAccidentals[forcedClef]
                    : noteReadingNaturals[forcedClef]
                guard let writtenSpelling = spellings?.randomElement(),
                      let writtenMidi = TrainingMusicTheory.parseVoicingMidi(writtenSpelling)
                else { continue }
                let concertMidi = writtenMidi - writtenOffset
                let noteName = writtenOffset == 0
                    ? writtenSpelling
                    : TrainingMusicTheory.flatSpelledName(concertMidi)
                let questionKey = "note:\(concertMidi):\(writtenSpelling)"
                let question = makeQuestion(
                    questionKey: questionKey,
                    promptLabel: "",
                    noteNames: [noteName],
                    staves: [forcedClef == "bass" ? 2 : 1],
                    targets: [true],
                    layout: .stacked,
                    ordered: false,
                    keyFifths: keyFifths,
                    rootMidi: concertMidi
                )
                lastBuilt = question
                if questionKey == previousQuestionKey { continue }
                return question

            case .interval:
                let directionUp = (mergedConfig.direction ?? "up") == "up"
                let interval = mergedConfig.interval ?? mixedIntervalPool.randomElement() ?? "2m"
                let directionSuffix = directionUp ? "上" : "下"
                let intervalLabel = mergedConfig.interval != nil
                    ? training.localizedTitle(options.locale)
                    : "\(intervalLabelsJa[interval] ?? interval)\(directionSuffix)"
                guard let spec = TrainingMusicTheory.parseInterval(directionUp ? interval : "-\(interval)") else { continue }
                var candidates: [(base: SpelledNote, target: SpelledNote)] = []
                for spelling in intervalBaseSpellings {
                    guard let raw = TrainingMusicTheory.parseSpelled("\(spelling)4") else { continue }
                    guard let base = TrainingMusicTheory.placeLowestInOctaveAbove([raw], minMidi: staffBottom).first else { continue }
                    let target = TrainingMusicTheory.transpose(base, by: spec)
                    guard TrainingMusicTheory.isSimpleSpelling(target) else { continue }
                    if target.midi < staffBottom {
                        candidates.append((
                            TrainingMusicTheory.shiftOctave(base, by: 1),
                            TrainingMusicTheory.shiftOctave(target, by: 1)
                        ))
                    } else {
                        candidates.append((base, target))
                    }
                }
                guard let picked = candidates.randomElement() else { continue }
                let directionKey = directionUp ? "up" : "down"
                let questionKey = "interval:\(interval):\(directionKey):\(picked.base.name):\(picked.target.name)"
                let question = makeQuestion(
                    questionKey: questionKey,
                    promptLabel: "\(picked.base.pitchName) \(intervalLabel)",
                    noteNames: [picked.base.name, picked.target.name],
                    staves: [defaultStaff, defaultStaff],
                    targets: [false, true],
                    layout: .stacked,
                    ordered: false,
                    keyFifths: keyFifths,
                    rootMidi: picked.base.midi
                )
                lastBuilt = question
                if questionKey == previousQuestionKey { continue }
                return question

            case .scale:
                let scaleType = mergedConfig.scale ?? "major"
                guard let intervals = TrainingMusicTheory.scaleTemplates[scaleType] else { continue }
                let notes = TrainingMusicTheory.placeLowestInOctaveAbove(
                    TrainingMusicTheory.spelledFromIntervals(root: root, octave: 4, intervals: intervals),
                    minMidi: staffBottom
                )
                let questionKey = "scale:\(root):\(scaleType)"
                let question = makeQuestion(
                    questionKey: questionKey,
                    promptLabel: "\(root) \(training.localizedTitle(options.locale))",
                    noteNames: notes.map(\.name),
                    staves: notes.map { _ in defaultStaff },
                    targets: notes.map { _ in true },
                    layout: .horizontal,
                    ordered: true,
                    keyFifths: keyFifths,
                    rootMidi: notes.first?.midi
                )
                lastBuilt = question
                if questionKey == previousQuestionKey { continue }
                return question

            case .chord, .voicing:
                guard let built = buildChordVoicingQuestion(
                    training: training,
                    config: mergedConfig,
                    root: root,
                    defaultStaff: defaultStaff,
                    staffBottom: staffBottom,
                    keyFifths: keyFifths
                ) else { continue }
                lastBuilt = built
                if built.questionKey == previousQuestionKey { continue }
                return built

            case .progression:
                fatalError("Training \(training.slug): use TrainingProgression.buildUnits for progression kind")
            }
        }

        if let lastBuilt {
            return lastBuilt
        }

        return buildFallbackQuestion(
            training: training,
            defaultStaff: defaultStaff,
            keyFifths: keyFifths
        )
    }

    private static func buildFallbackQuestion(
        training: TrainingRow,
        defaultStaff: Int,
        keyFifths: Int
    ) -> TrainingQuestion {
        makeQuestion(
            questionKey: "fallback:\(training.id.uuidString):c4",
            promptLabel: "",
            noteNames: ["C4"],
            staves: [defaultStaff],
            targets: [true],
            layout: .stacked,
            ordered: false,
            keyFifths: keyFifths,
            rootMidi: 60
        )
    }

    /// ステージ内で出題しうる全 MIDI。音域フィットを問題ごとに動かさないために使う。
    static func collectStageMidis(training: TrainingRow, ignoreNotationInstrument: Bool = false) -> [Int] {
        let mergedConfig = training.config
        let roots = mergedConfig.roots ?? ["C"]
        let writtenOffset = NotationInstrumentPreferences.loadConcertQuestionOffset(
            ignoreNotationInstrument: ignoreNotationInstrument
        )
        let preset = NotationInstrumentPreferences.loadPreset()
        let effectiveClef = resolveEffectiveClef(
            clefMode: training.clefMode,
            instrumentClef: preset.clef,
            configClef: mergedConfig.clef
        )
        let singleClef = effectiveClef == "bass" ? "bass" : "treble"
        let staffBottom = (staffBottomMidi[singleClef] ?? 60) - writtenOffset

        if usesProgressionUnits(training: training) {
            let units = TrainingProgression.buildUnits(
                training: training,
                concertStaffBottom: staffBottom
            )
            return TrainingProgression.collectMidis(units: units)
        }

        var midis: [Int] = []

        switch training.kind {
        case .noteReading:
            let includeAccidentals = mergedConfig.includeAccidentals == true
            let forcedClef = mergedConfig.clef == "bass" || effectiveClef == "bass" ? "bass" : "treble"
            let spellings = includeAccidentals
                ? noteReadingWithAccidentals[forcedClef]
                : noteReadingNaturals[forcedClef]
            if let spellings {
                for spelling in spellings {
                    if let writtenMidi = TrainingMusicTheory.parseVoicingMidi(spelling) {
                        midis.append(writtenMidi - writtenOffset)
                    }
                }
            }

        case .interval:
            let directionUp = (mergedConfig.direction ?? "up") == "up"
            let intervalPool = mergedConfig.interval.map { [$0] } ?? mixedIntervalPool
            for interval in intervalPool {
                guard let spec = TrainingMusicTheory.parseInterval(directionUp ? interval : "-\(interval)") else {
                    continue
                }
                for spelling in intervalBaseSpellings {
                    guard let raw = TrainingMusicTheory.parseSpelled("\(spelling)4") else { continue }
                    guard let base = TrainingMusicTheory.placeLowestInOctaveAbove([raw], minMidi: staffBottom).first else {
                        continue
                    }
                    let target = TrainingMusicTheory.transpose(base, by: spec)
                    guard TrainingMusicTheory.isSimpleSpelling(target) else { continue }
                    if target.midi < staffBottom {
                        midis.append(TrainingMusicTheory.shiftOctave(base, by: 1).midi)
                        midis.append(TrainingMusicTheory.shiftOctave(target, by: 1).midi)
                    } else {
                        midis.append(base.midi)
                        midis.append(target.midi)
                    }
                }
            }

        case .scale:
            let scaleType = mergedConfig.scale ?? "major"
            guard let intervals = TrainingMusicTheory.scaleTemplates[scaleType] else { return midis }
            for root in roots {
                let notes = TrainingMusicTheory.placeLowestInOctaveAbove(
                    TrainingMusicTheory.spelledFromIntervals(root: root, octave: 4, intervals: intervals),
                    minMidi: staffBottom
                )
                midis.append(contentsOf: notes.map(\.midi))
            }

        case .chord, .voicing:
            let defaultStaff = singleClef == "bass" ? 2 : 1
            for root in roots {
                guard let built = buildChordVoicingQuestion(
                    training: training,
                    config: mergedConfig,
                    root: root,
                    defaultStaff: defaultStaff,
                    staffBottom: staffBottom,
                    keyFifths: 0
                ) else { continue }
                midis.append(contentsOf: built.notes.map(\.midi))
            }

        case .progression:
            break
        }

        return midis
    }

    private static func applyInversionIfNeeded(_ notes: [SpelledNote], inversion: Int?) -> [SpelledNote] {
        guard let inversion, inversion > 0 else { return notes }
        return TrainingMusicTheory.applyClosedInversion(notes, inversion: inversion)
    }

    private static func buildChordVoicingQuestion(
        training: TrainingRow,
        config: TrainingConfig,
        root: String,
        defaultStaff: Int,
        staffBottom: Int,
        keyFifths: Int
    ) -> TrainingQuestion? {
        let notes: [SpelledNote]
        let staves: [Int]
        let inversion = config.inversion ?? 0
        let minMidi = config.minLowestNote.flatMap { TrainingMusicTheory.parseVoicingMidi($0) } ?? staffBottom

        if let voicingNotes = config.voicingNotes, !voicingNotes.isEmpty {
            let parsed = voicingNotes.compactMap { TrainingMusicTheory.parseSpelled($0) }
            guard parsed.count == voicingNotes.count else { return nil }
            let transposed: [SpelledNote]
            if let interval = TrainingMusicTheory.ascendingInterval(fromRoot: config.referenceRoot ?? "C", toRoot: root),
               interval.semitones != 0 || interval.steps != 0 {
                transposed = parsed.map { TrainingMusicTheory.transpose($0, by: interval) }
            } else {
                transposed = parsed
            }
            notes = TrainingMusicTheory.placeLowestInOctaveAbove(
                applyInversionIfNeeded(transposed, inversion: inversion),
                minMidi: minMidi
            )
            staves = toStaves(config.staves, count: notes.count, fallback: defaultStaff)
        } else if let intervals = config.intervals, !intervals.isEmpty {
            let raw = applyInversionIfNeeded(
                TrainingMusicTheory.spelledFromIntervals(root: root, octave: 3, intervals: intervals),
                inversion: inversion
            )
            notes = TrainingMusicTheory.placeLowestInOctaveAbove(raw, minMidi: minMidi)
            staves = toStaves(config.staves, count: notes.count, fallback: defaultStaff)
        } else if let quality = config.quality, let intervals = TrainingMusicTheory.chordTemplates[quality] {
            notes = TrainingMusicTheory.placeLowestInOctaveAbove(
                applyInversionIfNeeded(
                    TrainingMusicTheory.spelledFromIntervals(root: root, octave: 4, intervals: intervals),
                    inversion: inversion
                ),
                minMidi: minMidi
            )
            staves = toStaves(nil, count: notes.count, fallback: defaultStaff)
        } else {
            return nil
        }
        guard !notes.isEmpty, let lowestMidi = notes.map(\.midi).min() else { return nil }

        let noteNames = notes.map(\.name)
        let questionKey = "chord:\(root):\(noteNames.joined(separator: "|"))"
        let suffix: String
        if training.kind == .chord, let quality = config.quality {
            suffix = TrainingMusicTheory.chordSymbolSuffix[quality] ?? quality
        } else {
            suffix = training.titleEn
        }
        return makeQuestion(
            questionKey: questionKey,
            promptLabel: "\(root)\(suffix)",
            noteNames: noteNames,
            staves: staves,
            targets: noteNames.map { _ in true },
            layout: .stacked,
            ordered: config.ordered == true,
            keyFifths: keyFifths,
            rootMidi: TrainingMusicTheory.rootMidiBelow(root: root, lowestMidi: lowestMidi)
        )
    }

    private static func mergeConfig(base: TrainingConfig, override: TrainingConfig) -> TrainingConfig {
        TrainingConfig(
            roots: override.roots ?? base.roots,
            quality: override.quality ?? base.quality,
            scale: override.scale ?? base.scale,
            interval: override.interval ?? base.interval,
            direction: override.direction ?? base.direction,
            clef: override.clef ?? base.clef,
            includeAccidentals: override.includeAccidentals ?? base.includeAccidentals,
            intervals: override.intervals ?? base.intervals,
            staves: override.staves ?? base.staves,
            voicingNotes: override.voicingNotes ?? base.voicingNotes,
            referenceRoot: override.referenceRoot ?? base.referenceRoot,
            minLowestNote: override.minLowestNote ?? base.minLowestNote,
            inversion: override.inversion ?? base.inversion,
            ordered: override.ordered ?? base.ordered,
            progression: override.progression ?? base.progression,
            unitSize: override.unitSize ?? base.unitSize,
            shuffleUnits: override.shuffleUnits ?? base.shuffleUnits,
            referenceKey: override.referenceKey ?? base.referenceKey,
            referenceChords: override.referenceChords ?? base.referenceChords,
            voicingForm: override.voicingForm ?? base.voicingForm,
            scorePerVoicing: override.scorePerVoicing ?? base.scorePerVoicing,
            playRootOnFirstCorrect: override.playRootOnFirstCorrect ?? base.playRootOnFirstCorrect
        )
    }

    private static func resolveEffectiveClef(
        clefMode: TrainingClefMode,
        instrumentClef: NotationInstrumentClef,
        configClef: String?
    ) -> String {
        switch clefMode {
        case .bassConcert: return "bass"
        case .grandConcert: return "grand"
        case .instrument:
            if configClef == "treble" { return "treble" }
            if configClef == "bass" { return "bass" }
            return instrumentClef == .grand ? "treble" : instrumentClef.rawValue
        }
    }

    private static func toStaves(_ staves: [Int]?, count: Int, fallback: Int) -> [Int] {
        (0..<count).map { index in
            guard let staves, index < staves.count else { return fallback }
            return staves[index] == 2 ? 2 : (staves[index] == 1 ? 1 : fallback)
        }
    }

    private static func makeQuestion(
        questionKey: String,
        promptLabel: String,
        noteNames: [String],
        staves: [Int],
        targets: [Bool],
        layout: TrainingQuestionLayout,
        ordered: Bool,
        keyFifths: Int,
        rootMidi: Int?
    ) -> TrainingQuestion {
        let notes: [TrainingQuestionNote] = noteNames.enumerated().compactMap { index, name in
            guard let midi = TrainingMusicTheory.parseVoicingMidi(name) else { return nil }
            return TrainingQuestionNote(
                noteName: name,
                midi: midi,
                pitchClass: TrainingMusicTheory.normalizePitchClass(midi),
                staff: index < staves.count ? staves[index] : 1,
                isTarget: index < targets.count ? targets[index] : true
            )
        }
        return TrainingQuestion(
            questionKey: questionKey,
            promptLabel: promptLabel,
            notes: notes,
            layout: layout,
            ordered: ordered,
            keyFifths: keyFifths,
            rootMidi: rootMidi
        )
    }
}
