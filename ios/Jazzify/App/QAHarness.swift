#if DEBUG
import Foundation
import SwiftUI

enum QAHarnessMode: String {
    case defense
    case defenseSharedProgression
    case defenseWeak
    case training
    case trainingProgression
    case earTraining
    case codeRun
    case coachingDefense
    case coachingTraining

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
    static let dummyCoachingTaskId = UUID(uuidString: "00000000-0000-4000-8000-00000000d101")!
    static let dummyLessonId = UUID(uuidString: "00000000-0000-4000-8000-00000000d201")!
    static let dummyLessonSongId = UUID(uuidString: "00000000-0000-4000-8000-00000000d301")!

    let activeMode: QAHarnessMode?
    let autoClear: Bool
    let autoGameOver: Bool
    let hideDebugStrip: Bool
    let defenseNextStep: Bool
    let trainingWeakSeed: Bool
    let autoCompleteWeakReview: Bool
    let defenseWeakSeed: Bool
    let backButtonLabelOverride: String?

    private let lock = NSLock()
    private var audioLoadCount = 0
    private var viewAppearCount = 0
    private var recordCounts: [String: Int] = [:]
    private var lastTrainingAnswerLogsCount: Int?
    private var lastDefensePhraseLoopLogsCount: Int?
    private var cachedWavURLs: [String: URL] = [:]

    @MainActor private weak var defenseSession: DefenseGameSession?
    @MainActor private weak var trainingSession: TrainingGameSession?
    @MainActor private weak var earTrainingController: EarTrainingChordQuizBattleController?
    @MainActor private var codeRunFinishHandler: ((Bool) -> Void)?
    @MainActor private var codeRunShowingResult = false
    @MainActor private var codeRunStatus = "playing"
    @MainActor private var currentScreen = "game"

    private init() {
        let args = ProcessInfo.processInfo.arguments
        self.activeMode = QAHarnessMode.fromProcessArguments(args)
        self.autoClear = args.contains("-UITestAutoClear")
        self.autoGameOver = args.contains("-UITestAutoGameOver")
        self.hideDebugStrip = args.contains("-UITestHideDebugStrip")
        self.defenseNextStep = args.contains("-UITestDefenseNextStep")
        self.trainingWeakSeed = args.contains("-UITestTrainingWeakSeed")
        self.autoCompleteWeakReview = args.contains("-UITestAutoCompleteWeakReview")
        self.defenseWeakSeed = args.contains("-UITestDefenseWeakSeed")
        if let labelIdx = args.firstIndex(of: "-UITestBackButtonLabel"),
           args.indices.contains(labelIdx + 1) {
            self.backButtonLabelOverride = args[labelIdx + 1]
        } else {
            self.backButtonLabelOverride = nil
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

    func recordTrainingAnswerLogsCount(_ count: Int) {
        lock.lock()
        lastTrainingAnswerLogsCount = count
        lock.unlock()
    }

    func recordDefensePhraseLoopLogsCount(_ count: Int) {
        lock.lock()
        lastDefensePhraseLoopLogsCount = count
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
    func registerEarTrainingController(_ controller: EarTrainingChordQuizBattleController) {
        earTrainingController = controller
        currentScreen = "game"
    }

    @MainActor
    func unregisterEarTrainingController(_ controller: EarTrainingChordQuizBattleController) {
        if earTrainingController === controller {
            earTrainingController = nil
        }
    }

    @MainActor
    var activeEarTrainingController: EarTrainingChordQuizBattleController? {
        earTrainingController
    }

    @MainActor
    func registerCodeRunFinish(_ handler: @escaping (Bool) -> Void) {
        codeRunFinishHandler = handler
        currentScreen = "game"
    }

    @MainActor
    func unregisterCodeRunFinish() {
        codeRunFinishHandler = nil
        codeRunShowingResult = false
        codeRunStatus = "playing"
    }

    @MainActor
    func setCodeRunState(showingResult: Bool, status: String) {
        codeRunShowingResult = showingResult
        codeRunStatus = status
    }

    @MainActor
    func forceCodeRunFinish(clear: Bool) {
        codeRunFinishHandler?(clear)
    }

    @MainActor
    var isShowingResultOverlay: Bool {
        if let defenseSession {
            return defenseSession.finishSummary != nil
                || defenseSession.hud.awaitingEndlessChoice
                || defenseSession.weakReviewCompleted
        }
        if let trainingSession {
            return trainingSession.hud.phase == .finished
        }
        if let earTrainingController {
            return earTrainingController.showLobbyControls
        }
        if activeMode == .codeRun {
            return codeRunShowingResult
        }
        return false
    }

    @MainActor
    func stateString() -> String {
        lock.lock()
        let audioLoads = audioLoadCount
        let viewAppears = viewAppearCount
        let records = recordCounts
        let answerLogsCount = lastTrainingAnswerLogsCount
        let defenseLoopLogsSent = lastDefensePhraseLoopLogsCount
        lock.unlock()

        let recordSummary: String
        if records.isEmpty {
            recordSummary = "none"
        } else {
            recordSummary = records.keys.sorted().map { "\($0):\(records[$0] ?? 0)" }.joined(separator: ",")
        }

        let modeStr = activeMode?.rawValue ?? "none"

        if activeMode == .earTraining {
            if let controller = earTrainingController {
                return [
                    "mode=\(modeStr)",
                    "screen=\(currentScreen)",
                    "gameState=\(controller.gameState.rawValue)",
                    "showLobby=\(controller.showLobbyControls)",
                    "practiceMode=\(controller.practiceMode)",
                    "recordCounts=\(recordSummary)",
                ].joined(separator: " ")
            }
            return [
                "mode=\(modeStr)",
                "screen=\(currentScreen)",
                "gameState=none",
                "showLobby=false",
                "practiceMode=false",
                "recordCounts=\(recordSummary)",
            ].joined(separator: " ")
        }

        if activeMode == .codeRun {
            return [
                "mode=\(modeStr)",
                "screen=\(currentScreen)",
                "ready=\(codeRunFinishHandler != nil)",
                "showResult=\(codeRunShowingResult)",
                "status=\(codeRunStatus)",
                "recordCounts=\(recordSummary)",
            ].joined(separator: " ")
        }

        if activeMode == .training || activeMode == .coachingTraining || activeMode == .trainingProgression {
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
                    "isWeakReview=\(session.isWeakReview)",
                    "weakReviewCompleted=\(session.weakReviewCompleted)",
                    "weakItemCount=\(session.weakItems.count)",
                    "weakReviewRemaining=\(session.hud.weakReviewRemaining ?? -1)",
                    "weakReviewTotal=\(session.hud.weakReviewTotal ?? -1)",
                    "answerLogsCount=\(answerLogsCount ?? -1)",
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
                "isWeakReview=false",
                "weakReviewCompleted=false",
                "weakItemCount=0",
                "weakReviewRemaining=-1",
                "weakReviewTotal=-1",
                "answerLogsCount=\(answerLogsCount ?? -1)",
                "recordCounts=\(recordSummary)",
            ].joined(separator: " ")
        }

        if let session = defenseSession {
            let phaseStr: String
            switch session.phase {
            case .ready: phaseStr = "ready"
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
                "isWeakReview=\(session.isWeakReview)",
                "weakReviewCompleted=\(session.weakReviewCompleted)",
                "weakPhraseCount=\(session.weakPhrases.count)",
                "weakReviewRemaining=\(session.hud.weakReviewRemaining ?? -1)",
                "weakReviewTotal=\(session.hud.weakReviewTotal ?? -1)",
                "playerHp=\(session.hud.playerHp)",
                "playerMaxHp=\(session.hud.playerMaxHp)",
                "phraseLoopLogsCount=\(session.qaPhraseLoopLogsCount)",
                "sentPhraseLoopLogsCount=\(defenseLoopLogsSent ?? -1)",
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

    func makeDefenseStage(sharedProgression: Bool, phraseCount: Int = 1) -> DefenseStageDefinition {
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

        let isMultiPhrase = phraseCount > 1
        let phrases: [DefensePhraseDefinition] = (0..<max(1, phraseCount)).map { index in
            DefensePhraseDefinition(
                id: String(format: "00000000-0000-4000-8000-00000000e%03d", index + 1),
                orderIndex: index,
                title: "QA Phrase \(index + 1)",
                audioUrl: wavURL.absoluteString,
                loopStartMeasure: sharedProgression ? 1 : nil,
                loopEndMeasure: sharedProgression ? 1 : nil,
                keyFifths: 0,
                requiredCompletionCount: 1,
                chords: phraseChords
            )
        }

        let progressionChords: [DefenseStageProgressionChord] = sharedProgression
            ? [
                DefenseStageProgressionChord(orderIndex: 0, chordName: "Cmaj7", measureNumber: 1, beatOffset: 0, durationBeats: 4),
                DefenseStageProgressionChord(orderIndex: 1, chordName: "G7", measureNumber: 2, beatOffset: 0, durationBeats: 4),
            ]
            : []

        return DefenseStageDefinition(
            id: "00000000-0000-4000-8000-00000000d001",
            slug: sharedProgression ? "qa-defense-shared" : (isMultiPhrase ? "qa-defense-weak" : "qa-defense-basic"),
            stageNumber: 1,
            title: sharedProgression ? "QAディフェンス(Shared)" : (isMultiPhrase ? "QAディフェンス(苦手復習)" : "QAディフェンス"),
            titleEn: sharedProgression ? "QA Defense (Shared)" : (isMultiPhrase ? "QA Defense (Weak)" : "QA Defense"),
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
            phrases: phrases,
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

    func makeTrainingProgressionRow() -> TrainingRow {
        let wavURL = synthesizeWavFile(filename: "qa-training-bgm.wav", durationSec: 4.0)
        return TrainingRow(
            id: UUID(uuidString: "00000000-0000-4000-8000-00000000a002")!,
            categoryId: UUID(uuidString: "00000000-0000-4000-8000-00000000c001")!,
            slug: "qa-training-progression",
            titleJa: "QA II-V-I 進行（3キー）",
            titleEn: "QA II-V-I Progression (3 Keys)",
            sortOrder: 2,
            kind: .progression,
            clefMode: .instrument,
            useKeySignature: true,
            playRootOnCorrect: true,
            bgmUrl: wavURL.absoluteString,
            config: TrainingConfig(
                progression: [
                    TrainingProgressionEntry(name: "Dm7", voicing: [62, 65, 69, 72], voicingNames: ["D4", "F4", "A4", "C5"], keyFifths: 0),
                    TrainingProgressionEntry(name: "G7", voicing: [55, 59, 62, 65], voicingNames: ["G3", "B3", "D4", "F4"], keyFifths: 0),
                    TrainingProgressionEntry(name: "CM7", voicing: [60, 64, 67, 71], voicingNames: ["C4", "E4", "G4", "B4"], keyFifths: 0),
                    TrainingProgressionEntry(name: "Gm7", voicing: [67, 70, 74, 77], voicingNames: ["G4", "Bb4", "D5", "F5"], keyFifths: -1),
                    TrainingProgressionEntry(name: "C7", voicing: [60, 64, 67, 70], voicingNames: ["C4", "E4", "G4", "Bb4"], keyFifths: -1),
                    TrainingProgressionEntry(name: "FM7", voicing: [65, 69, 72, 76], voicingNames: ["F4", "A4", "C5", "E5"], keyFifths: -1),
                    TrainingProgressionEntry(name: "Cm7", voicing: [60, 63, 67, 70], voicingNames: ["C4", "Eb4", "G4", "Bb4"], keyFifths: -2),
                    TrainingProgressionEntry(name: "F7", voicing: [65, 69, 72, 75], voicingNames: ["F4", "A4", "C5", "Eb5"], keyFifths: -2),
                    TrainingProgressionEntry(name: "BbM7", voicing: [58, 62, 65, 69], voicingNames: ["Bb3", "D4", "F4", "A4"], keyFifths: -2)
                ],
                unitSize: 3,
                shuffleUnits: false
            ),
            isActive: true
        )
    }

    func makeEarTrainingStageDetail() -> EarTrainingStageDetail {
        let stageId = UUID(uuidString: "00000000-0000-4000-8000-00000000f001")!
        let quizItems = [
            EarTrainingChordQuizItem(
                id: UUID(uuidString: "00000000-0000-4000-8000-00000000f101")!,
                stageId: stageId,
                orderIndex: 0,
                measureNumber: 1,
                beatOffset: 0,
                durationBeats: 4,
                chordName: "C",
                voicing: ["C4", "E4", "G4"],
                voicingStaves: [1, 1, 1],
                keyFifths: 0
            ),
            EarTrainingChordQuizItem(
                id: UUID(uuidString: "00000000-0000-4000-8000-00000000f102")!,
                stageId: stageId,
                orderIndex: 1,
                measureNumber: 2,
                beatOffset: 0,
                durationBeats: 4,
                chordName: "G7",
                voicing: ["G3", "B3", "D4", "F4"],
                voicingStaves: [1, 1, 1, 1],
                keyFifths: 0
            ),
        ]
        return EarTrainingStageDetail(
            id: stageId,
            slug: "qa-ear-training-quiz",
            title: "QA耳コピコードクイズ",
            titleEn: "QA Ear Training Quiz",
            description: nil,
            descriptionEn: nil,
            bpm: 120,
            beatsPerMeasure: 4,
            beatType: 4,
            loopMeasures: 2,
            maxLoopsPerPhrase: 4,
            countInBeats: 0,
            timeLimitSec: 60,
            playerHp: 100,
            enemyHp: 100,
            perCorrectNoteDamage: 10,
            goodCompletionDamage: 20,
            greatCompletionDamage: 30,
            perfectCompletionDamage: 40,
            missDamage: 5,
            failDamage: 10,
            perfectMaxMisses: 0,
            greatMaxMisses: 2,
            backgroundTheme: nil,
            isActive: true,
            mode: .chordQuiz,
            keyFifths: 0,
            phrases: nil,
            chordVoicingSelfPaced: true,
            quizDurationSeconds: 60,
            quizQuestionOrder: "sequential",
            quizShowNotationInBattle: true,
            hideChordNamesInBattle: false,
            quizRequiredCorrectCount: 5,
            showKeyboardHintsInBattle: true,
            chordQuizItems: quizItems,
            chordVoicingCompositePhrase: false,
            compositePhraseBootstrap: nil
        )
    }

    func makeCodeRunStage() -> SurvivalStageDefinition {
        SurvivalStageDefinition(
            mapCategory: .basic,
            stageNumber: 1,
            stageType: .random,
            nameJa: "QAコードラン",
            nameEn: "QA Code Run",
            difficulty: .easy,
            chordSuffix: "",
            chordDisplayJa: "トライアド",
            chordDisplayEn: "Triads",
            rootPattern: .cde,
            rootPatternJa: "C D E",
            rootPatternEn: "C D E",
            allowedChords: ["C", "Dm", "Em"],
            blockKey: SurvivalBlockKey(rawValue: "major"),
            isMixedStage: false,
            chordProgression: nil,
            lessonOnly: false,
            grandStaffMode: false,
            compositePhraseSources: nil,
            compositePhraseBossType: nil,
            compositePhraseKeyFifths: nil,
            compositePhraseBgmUrl: nil,
            playMode: .codeRun
        )
    }

    func makeCoachingDefenseLessonContext() -> DefenseLessonContext {
        DefenseLessonContext(
            lessonId: Self.dummyLessonId,
            lessonSongId: Self.dummyLessonSongId,
            clearConditions: LessonClearConditions(
                key: nil,
                speed: nil,
                rank: nil,
                count: 1,
                notationSetting: nil,
                requiresDays: nil,
                dailyCount: nil
            ),
            target: .coachingTask(taskId: Self.dummyCoachingTaskId)
        )
    }

    func makeCoachingTrainingLessonContext() -> TrainingLessonContext {
        TrainingLessonContext(
            lessonId: Self.dummyLessonId,
            lessonSongId: Self.dummyLessonSongId,
            clearConditions: LessonClearConditions(
                key: nil,
                speed: nil,
                rank: "B",
                count: nil,
                notationSetting: nil,
                requiresDays: nil,
                dailyCount: nil
            ),
            target: .coachingTask(taskId: Self.dummyCoachingTaskId)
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
#endif
