#if DEBUG
import Foundation
import SwiftUI

enum QAHarnessMode: String {
    case defense
    case defenseSharedProgression
    case training
    case trainingListReview

    static func fromProcessArguments(_ arguments: [String] = ProcessInfo.processInfo.arguments) -> QAHarnessMode? {
        guard let flagIndex = arguments.firstIndex(of: "-UITestHarness"),
              arguments.indices.contains(flagIndex + 1) else {
            return nil
        }
        return QAHarnessMode(rawValue: arguments[flagIndex + 1])
    }
}

final class QAHarness: @unchecked Sendable {
    static let shared = QAHarness()

    static var isActive: Bool {
        shared.activeMode != nil
    }

    static let dummyUserId = UUID(uuidString: "00000000-0000-4000-8000-000000000001")!
    static let dummyPlayMapNodeId = UUID(uuidString: "00000000-0000-4000-8000-00000000b001")!

    let activeMode: QAHarnessMode?
    let autoClear: Bool
    let autoGameOver: Bool

    private let lock = NSLock()
    private var audioLoadCount = 0
    private var viewAppearCount = 0
    private var recordCounts: [String: Int] = [:]
    private var cachedWavURLs: [String: URL] = [:]

    @MainActor private weak var defenseSession: DefenseGameSession?
    @MainActor private weak var trainingSession: TrainingGameSession?
    @MainActor private var currentScreen = "game"

    private init() {
        let args = ProcessInfo.processInfo.arguments
        self.activeMode = QAHarnessMode.fromProcessArguments(args)
        self.autoClear = args.contains("-UITestAutoClear")
        self.autoGameOver = args.contains("-UITestAutoGameOver")
        if self.activeMode == .trainingListReview {
            TrainingReviewStore(baseDirectoryURL: TrainingReviewStore.qaDirectoryURL)
                .reset(userId: Self.dummyUserId)
        }
    }

    func incrementAudioLoadCount() {
        lock.lock()
        audioLoadCount += 1
        lock.unlock()
    }

    func incrementViewAppearCount() {
        lock.lock()
        viewAppearCount += 1
        lock.unlock()
    }

    @discardableResult
    func record(_ name: String) -> String {
        lock.lock()
        let next = (recordCounts[name] ?? 0) + 1
        recordCounts[name] = next
        lock.unlock()
        print("QA_RECORD \(name) run=\(next)")
        return "qa-record-\(name)-\(next)"
    }

    @MainActor
    func registerDefenseSession(_ session: DefenseGameSession) {
        defenseSession = session
        currentScreen = "game"
    }

    @MainActor
    func unregisterDefenseSession(_ session: DefenseGameSession) {
        if defenseSession === session {
            defenseSession = nil
        }
    }

    @MainActor
    func registerTrainingSession(_ session: TrainingGameSession) {
        trainingSession = session
        currentScreen = "game"
    }

    @MainActor
    func unregisterTrainingSession(_ session: TrainingGameSession) {
        if trainingSession === session {
            trainingSession = nil
        }
    }

    @MainActor
    func setCurrentScreen(_ screen: String) {
        currentScreen = screen
    }

    @MainActor
    var activeDefenseSession: DefenseGameSession? {
        defenseSession
    }

    @MainActor
    var activeTrainingSession: TrainingGameSession? {
        trainingSession
    }

    @MainActor
    func stateString() -> String {
        lock.lock()
        let audioLoads = audioLoadCount
        let viewAppears = viewAppearCount
        let records = recordCounts
        lock.unlock()

        let recordSummary: String
        if records.isEmpty {
            recordSummary = "none"
        } else {
            recordSummary = records.keys.sorted().map { "\($0):\(records[$0] ?? 0)" }.joined(separator: ",")
        }

        let modeStr = activeMode?.rawValue ?? "none"

        if activeMode == .training || activeMode == .trainingListReview {
            if let session = trainingSession {
                let phaseStr: String
                switch session.hud.phase {
                case .countdown: phaseStr = "countdown"
                case .playing: phaseStr = "playing"
                case .finished: phaseStr = "finished"
                }
                return [
                    "mode=\(modeStr)",
                    "screen=\(currentScreen)",
                    "sessionId=\(session.qaSessionId)",
                    "viewAppearCount=\(viewAppears)",
                    "phase=\(phaseStr)",
                    "runGeneration=\(session.qaRunGeneration)",
                    "practiceMode=\(session.practiceMode)",
                    "audioLoadCount=\(audioLoads)",
                    "audioPlaying=\(session.qaAudioPlaying)",
                    "noteInputCount=\(session.qaNoteInputCount)",
                    "score=\(session.hud.score)",
                    "recordCounts=\(recordSummary)",
                ].joined(separator: " ")
            }
            return [
                "mode=\(modeStr)",
                "screen=\(currentScreen)",
                "sessionId=none",
                "viewAppearCount=\(viewAppears)",
                "phase=none",
                "runGeneration=0",
                "practiceMode=false",
                "audioLoadCount=\(audioLoads)",
                "audioPlaying=false",
                "noteInputCount=0",
                "score=0",
                "recordCounts=\(recordSummary)",
            ].joined(separator: " ")
        }

        if let session = defenseSession {
            let phaseStr: String
            switch session.phase {
            case .loading: phaseStr = "loading"
            case .loadError: phaseStr = "loadError"
            case .countdown: phaseStr = "countdown"
            case .playing: phaseStr = "playing"
            }
            let resultStr: String
            switch session.hud.result {
            case .playing: resultStr = "playing"
            case .clear: resultStr = "clear"
            case .gameOver: resultStr = "gameOver"
            }
            return [
                "mode=\(modeStr)",
                "screen=\(currentScreen)",
                "sessionId=\(session.qaSessionId)",
                "viewAppearCount=\(viewAppears)",
                "phase=\(phaseStr)",
                "result=\(resultStr)",
                "hasSummary=\(session.finishSummary != nil)",
                "awaitingEndless=\(session.hud.awaitingEndlessChoice)",
                "endless=\(session.hud.endlessMode)",
                "runGeneration=\(session.qaRunGeneration)",
                "practiceMode=\(session.practiceMode)",
                "audioLoadCount=\(audioLoads)",
                "audioPlaying=\(session.qaAudioPlaying)",
                "noteInputCount=\(session.qaNoteInputCount)",
                "recordCounts=\(recordSummary)",
            ].joined(separator: " ")
        }

        return [
            "mode=\(modeStr)",
            "screen=\(currentScreen)",
            "sessionId=none",
            "viewAppearCount=\(viewAppears)",
            "phase=none",
            "result=none",
            "hasSummary=false",
            "awaitingEndless=false",
            "endless=false",
            "runGeneration=0",
            "practiceMode=false",
            "audioLoadCount=\(audioLoads)",
            "audioPlaying=false",
            "noteInputCount=0",
            "recordCounts=\(recordSummary)",
        ].joined(separator: " ")
    }

    func synthesizeWavFile(filename: String, durationSec: Double, sampleRate: Int = 44_100) -> URL {
        lock.lock()
        if let existing = cachedWavURLs[filename], FileManager.default.fileExists(atPath: existing.path) {
            lock.unlock()
            return existing
        }
        lock.unlock()

        let url = FileManager.default.temporaryDirectory.appendingPathComponent(filename)
        let frameCount = max(1, Int((durationSec * Double(sampleRate)).rounded()))
        let dataByteCount = frameCount * 2
        var data = Data(capacity: 44 + dataByteCount)

        func appendASCII(_ s: String) {
            data.append(contentsOf: s.utf8)
        }
        func appendUInt32LE(_ v: UInt32) {
            var le = v.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }
        func appendUInt16LE(_ v: UInt16) {
            var le = v.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }

        appendASCII("RIFF")
        appendUInt32LE(UInt32(36 + dataByteCount))
        appendASCII("WAVE")
        appendASCII("fmt ")
        appendUInt32LE(16)
        appendUInt16LE(1) // PCM
        appendUInt16LE(1) // mono
        appendUInt32LE(UInt32(sampleRate))
        appendUInt32LE(UInt32(sampleRate * 2))
        appendUInt16LE(2)
        appendUInt16LE(16)
        appendASCII("data")
        appendUInt32LE(UInt32(dataByteCount))

        let twoPiFreq = 2.0 * Double.pi * 440.0
        for i in 0..<frameCount {
            let t = Double(i) / Double(sampleRate)
            let sample = Int16((sin(twoPiFreq * t) * 1200.0).rounded())
            var le = sample.littleEndian
            withUnsafeBytes(of: &le) { data.append(contentsOf: $0) }
        }

        try? data.write(to: url, options: .atomic)
        lock.lock()
        cachedWavURLs[filename] = url
        lock.unlock()
        return url
    }

    func makeDefenseStage(sharedProgression: Bool) -> DefenseStageDefinition {
        let wavURL = synthesizeWavFile(
            filename: sharedProgression ? "qa-defense-shared.wav" : "qa-defense-backing.wav",
            durationSec: 4.0
        )

        let phraseChords: [SurvivalPhraseChord] = [
            SurvivalPhraseChord(
                id: "qa-chord-1",
                orderIndex: 0,
                chordName: "Cmaj7",
                measureNumber: 1,
                notes: [
                    SurvivalPhraseChordNote(orderIndex: 0, pitchMidi: 60, pitchClass: 0, noteName: "C4", staff: 1),
                    SurvivalPhraseChordNote(orderIndex: 1, pitchMidi: 64, pitchClass: 4, noteName: "E4", staff: 1),
                ]
            ),
            SurvivalPhraseChord(
                id: "qa-chord-2",
                orderIndex: 1,
                chordName: "G7",
                measureNumber: 2,
                notes: [
                    SurvivalPhraseChordNote(orderIndex: 0, pitchMidi: 67, pitchClass: 7, noteName: "G4", staff: 1),
                    SurvivalPhraseChordNote(orderIndex: 1, pitchMidi: 71, pitchClass: 11, noteName: "B4", staff: 1),
                ]
            ),
        ]

        let phrase = DefensePhraseDefinition(
            id: "00000000-0000-4000-8000-00000000e001",
            orderIndex: 0,
            title: "QA Phrase 1",
            audioUrl: wavURL.absoluteString,
            loopStartMeasure: sharedProgression ? 1 : nil,
            loopEndMeasure: sharedProgression ? 1 : nil,
            keyFifths: 0,
            requiredCompletionCount: 1,
            chords: phraseChords
        )

        let progressionChords: [DefenseStageProgressionChord] = sharedProgression
            ? [
                DefenseStageProgressionChord(orderIndex: 0, chordName: "Cmaj7", measureNumber: 1, beatOffset: 0, durationBeats: 4),
                DefenseStageProgressionChord(orderIndex: 1, chordName: "G7", measureNumber: 2, beatOffset: 0, durationBeats: 4),
            ]
            : []

        return DefenseStageDefinition(
            id: "00000000-0000-4000-8000-00000000d001",
            slug: sharedProgression ? "qa-defense-shared" : "qa-defense-basic",
            stageNumber: 1,
            title: sharedProgression ? "QAディフェンス(Shared)" : "QAディフェンス",
            titleEn: sharedProgression ? "QA Defense (Shared)" : "QA Defense",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: sharedProgression ? .sharedProgression : .perPhrase,
            audioUrl: wavURL.absoluteString,
            melodyAudioUrl: nil,
            progressionBars: sharedProgression ? 2 : nil,
            phraseBars: sharedProgression ? 1 : 2,
            audioLoopBars: nil,
            callResponseBars: nil,
            callResponseResponseBars: nil,
            callResponseLaps: nil,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 1,
            difficultyLevel: 1,
            surviveSeconds: 60,
            playerHp: 10,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .phrase,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [phrase],
            progressionChords: progressionChords
        )
    }

    func makeDefenseDifficulty() -> DefenseDifficultyDefinition {
        DefenseDifficultyDefinition(
            level: 1,
            enemyHp: 2,
            spawnIntervalSec: 3.0,
            maxEnemies: 4,
            enemySpeedPxPerSec: 35,
            enemyDamage: 1,
            attackIntervalSec: 2.8,
            attackRangePx: 48
        )
    }

    func makeTrainingRow() -> TrainingRow {
        let wavURL = synthesizeWavFile(filename: "qa-training-bgm.wav", durationSec: 4.0)
        return TrainingRow(
            id: UUID(uuidString: "00000000-0000-4000-8000-00000000a001")!,
            categoryId: UUID(uuidString: "00000000-0000-4000-8000-00000000c001")!,
            slug: "qa-training-note",
            titleJa: "QAトレーニング",
            titleEn: "QA Training",
            sortOrder: 1,
            kind: .noteReading,
            clefMode: .instrument,
            useKeySignature: false,
            playRootOnCorrect: false,
            bgmUrl: wavURL.absoluteString,
            config: TrainingConfig(clef: "treble", includeAccidentals: false),
            isActive: true
        )
    }
}

extension View {
    @ViewBuilder
    func qaAccessibilityContainer(_ identifier: String) -> some View {
        if QAHarness.isActive {
            self
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier(identifier)
        } else {
            self
        }
    }
}

extension QAHarness {
    func makeTrainingReviewFixtureCatalog() -> [TrainingCategoryWithTrainings] {
        let wavURL = synthesizeWavFile(filename: "qa-training-bgm.wav", durationSec: 4.0)
        let freeCategoryId = UUID(uuidString: "00000000-0000-4000-8000-00000000c001")!
        let premiumCategoryId = UUID(uuidString: "00000000-0000-4000-8000-00000000c002")!

        let freeCategory = TrainingCategoryRow(
            id: freeCategoryId,
            slug: "qa-basics",
            titleJa: "基礎トレーニング",
            titleEn: "Basics",
            descriptionJa: "",
            descriptionEn: "",
            sortOrder: 1,
            isFree: true,
            isActive: true
        )
        let premiumCategory = TrainingCategoryRow(
            id: premiumCategoryId,
            slug: "qa-advanced",
            titleJa: "アドバンス",
            titleEn: "Advanced",
            descriptionJa: "",
            descriptionEn: "",
            sortOrder: 2,
            isFree: false,
            isActive: true
        )

        let freeTrainings: [TrainingRow] = [
            TrainingRow(
                id: UUID(uuidString: "00000000-0000-4000-8000-00000000a001")!,
                categoryId: freeCategoryId,
                slug: "qa-review-note-treble",
                titleJa: "音名読み（ト音記号）",
                titleEn: "Note Reading (Treble)",
                sortOrder: 1,
                kind: .noteReading,
                clefMode: .instrument,
                useKeySignature: false,
                playRootOnCorrect: false,
                bgmUrl: wavURL.absoluteString,
                config: TrainingConfig(clef: "treble", includeAccidentals: false),
                isActive: true
            ),
            TrainingRow(
                id: UUID(uuidString: "00000000-0000-4000-8000-00000000a002")!,
                categoryId: freeCategoryId,
                slug: "qa-review-major-triad",
                titleJa: "メジャートライアド",
                titleEn: "Major Triads",
                sortOrder: 2,
                kind: .chord,
                clefMode: .instrument,
                useKeySignature: false,
                playRootOnCorrect: false,
                bgmUrl: wavURL.absoluteString,
                config: TrainingConfig(roots: ["C", "F", "G"], quality: "major", clef: "treble"),
                isActive: true
            ),
            TrainingRow(
                id: UUID(uuidString: "00000000-0000-4000-8000-00000000a003")!,
                categoryId: freeCategoryId,
                slug: "qa-review-note-bass",
                titleJa: "音名読み（ヘ音記号）",
                titleEn: "Note Reading (Bass)",
                sortOrder: 3,
                kind: .noteReading,
                clefMode: .instrument,
                useKeySignature: false,
                playRootOnCorrect: false,
                bgmUrl: wavURL.absoluteString,
                config: TrainingConfig(clef: "bass", includeAccidentals: false),
                isActive: true
            ),
        ]

        let premiumTrainings: [TrainingRow] = [
            TrainingRow(
                id: UUID(uuidString: "00000000-0000-4000-8000-00000000a004")!,
                categoryId: premiumCategoryId,
                slug: "qa-review-locked-premium",
                titleJa: "マイナーセブンス（プレミアム限定）",
                titleEn: "Minor 7th (Premium)",
                sortOrder: 1,
                kind: .chord,
                clefMode: .instrument,
                useKeySignature: false,
                playRootOnCorrect: false,
                bgmUrl: wavURL.absoluteString,
                config: TrainingConfig(roots: ["D", "G", "A"], quality: "m7", clef: "treble"),
                isActive: true
            ),
        ]

        return [
            TrainingCategoryWithTrainings(category: freeCategory, trainings: freeTrainings),
            TrainingCategoryWithTrainings(category: premiumCategory, trainings: premiumTrainings),
        ]
    }

    func makeTrainingReviewFixtureSummaries() -> [TrainingScoreSummary] {
        [
            TrainingScoreSummary(
                trainingId: UUID(uuidString: "00000000-0000-4000-8000-00000000a001")!,
                bestScore: 42,
                bestRank: .B,
                rankPosition: 12
            ),
            TrainingScoreSummary(
                trainingId: UUID(uuidString: "00000000-0000-4000-8000-00000000a002")!,
                bestScore: 55,
                bestRank: .A,
                rankPosition: 5
            ),
            TrainingScoreSummary(
                trainingId: UUID(uuidString: "00000000-0000-4000-8000-00000000a004")!,
                bestScore: 30,
                bestRank: .C,
                rankPosition: 20
            ),
        ]
    }
}
#endif
