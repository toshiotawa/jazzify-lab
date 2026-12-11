import Combine
import Foundation

struct TrainingHudState: Equatable {
    var remainSec: Int
    var score: Int
    var countdownSec: Int
    var phase: TrainingGamePhase
}

@MainActor
final class TrainingGameSession: ObservableObject {
    private(set) var runtime: TrainingRuntime
    @Published private(set) var hud: TrainingHudState
    @Published private(set) var question: TrainingQuestion?
    @Published private(set) var correctIndices: [Int] = []
    @Published private(set) var midiHeldKeys: Set<Int> = []

    let training: TrainingRow
    @Published private(set) var practiceMode: Bool
    let ignoreNotationInstrument: Bool
    private let lessonContext: TrainingLessonContext?

    private var lastFrameTime: TimeInterval?
    private var previousQuestionKey: String?
    private let progressionUnits: [TrainingProgressionUnit]?
    private var progressionCursor: TrainingProgressionCursor?
    private let progressionShuffleUnits: Bool
    var isPaused = false
    private var countdownTask: Task<Void, Never>?
    private var runGeneration: UInt64 = 0
    #if DEBUG
    private(set) var qaNoteInputCount = 0
    #endif
    private var isStopped = false
    private let midiSubscriptionHolder = MIDISubscriptionHolder()

    init(
        training: TrainingRow,
        practiceMode: Bool,
        lessonContext: TrainingLessonContext?
    ) {
        self.training = training
        self.practiceMode = practiceMode
        self.lessonContext = lessonContext
        self.ignoreNotationInstrument = training.clefMode == .bassConcert || training.clefMode == .grandConcert
        self.progressionShuffleUnits = training.config.shuffleUnits == true
        if TrainingQuestionBuilder.usesProgressionUnits(training: training) {
            self.progressionUnits = TrainingProgression.buildUnits(
                training: training,
                concertStaffBottom: TrainingQuestionBuilder.concertStaffBottom(
                    training: training,
                    ignoreNotationInstrument: ignoreNotationInstrument
                )
            )
        } else {
            self.progressionUnits = nil
        }
        self.runtime = Self.makeRuntime(practiceMode: practiceMode)
        self.hud = Self.makeInitialHud(practiceMode: practiceMode)
    }

    private static func makeRuntime(practiceMode: Bool) -> TrainingRuntime {
        var runtime = TrainingEngine.createInitialRuntime()
        if practiceMode {
            runtime.durationSec = .infinity
        }
        return runtime
    }

    private static func makeInitialHud(practiceMode: Bool) -> TrainingHudState {
        TrainingHudState(
            remainSec: practiceMode ? 0 : Int(TrainingConstants.gameDurationSec),
            score: 0,
            countdownSec: TrainingConstants.countdownSec,
            phase: .countdown
        )
    }

    func start() async {
        isStopped = false
        SurvivalGameAudio.shared.start(playBackgroundMusic: false)
        subscribeMidi()
        spawnQuestion()
        startCountdown()
        if let url = URL(string: training.bgmUrl) {
            try? await DefenseBackingAudio.shared.preload(urls: [url])
        }
    }

    /// ビューを閉じずに最初からやり直す。デコード済みの BGM バッファは再利用し、`practiceMode` を渡すと練習↔本番もインプレースで切り替える。
    func restartInPlace(practiceMode nextPracticeMode: Bool? = nil) {
        isStopped = false
        runGeneration += 1
        countdownTask?.cancel()
        countdownTask = nil
        DefenseBackingAudio.shared.pausePlayback()
        isPaused = false
        practiceMode = nextPracticeMode ?? practiceMode
        runtime = Self.makeRuntime(practiceMode: practiceMode)
        hud = Self.makeInitialHud(practiceMode: practiceMode)
        lastFrameTime = nil
        previousQuestionKey = nil
        progressionCursor = nil
        spawnQuestion()
        startCountdown()
    }

    func stop() {
        isStopped = true
        runGeneration += 1
        countdownTask?.cancel()
        countdownTask = nil
        midiSubscriptionHolder.cancel()
        midiHeldKeys.removeAll()
        DefenseBackingAudio.shared.stop()
        SurvivalGameAudio.shared.stop()
    }

    func advanceFrame(currentTime: TimeInterval) {
        if isPaused {
            lastFrameTime = currentTime
            return
        }

        let last = lastFrameTime ?? currentTime
        let dt = min(0.05, currentTime - last)
        lastFrameTime = currentTime

        guard hud.phase == .playing else { return }

        let finished = TrainingEngine.tickTimer(runtime: &runtime, dt: dt)
        if !practiceMode, runtime.durationSec.isFinite {
            let remainSec = max(0, Int(runtime.durationSec - runtime.elapsedSec.rounded(.down)))
            if remainSec != hud.remainSec {
                hud.remainSec = remainSec
            }
        }

        TrainingEngine.tickEnemy(
            runtime: &runtime,
            nowSec: runtime.elapsedSec,
            dt: dt
        )

        if finished {
            finishRun()
        }
    }

    private func finishRun() {
        runtime.result = .finished
        hud.phase = .finished
        DefenseBackingAudio.shared.pausePlayback()
        if !practiceMode {
            SurvivalGameAudio.shared.playEffect(.stageClear)
        }
        recordLessonProgressIfNeeded()
    }

    private func startCountdown() {
        countdownTask?.cancel()
        let generation = runGeneration
        countdownTask = Task { @MainActor in
            var remaining = TrainingConstants.countdownSec
            hud.countdownSec = remaining
            while remaining > 0 {
                try? await Task.sleep(nanoseconds: 1_000_000_000)
                if Task.isCancelled || generation != runGeneration { return }
                remaining -= 1
                hud.countdownSec = remaining
            }
            guard !Task.isCancelled, generation == runGeneration else { return }
            hud.phase = .playing
            runtime.elapsedSec = 0
            if let url = URL(string: training.bgmUrl) {
                try? await DefenseBackingAudio.shared.start(firstUrl: url)
                if isStopped {
                    DefenseBackingAudio.shared.stop()
                } else if Task.isCancelled || generation != runGeneration {
                    DefenseBackingAudio.shared.pausePlayback()
                }
            }
            #if DEBUG
            if QAHarness.isActive {
                if QAHarness.shared.autoClear {
                    let targetScore = QAHarness.shared.activeMode == .coachingTraining ? 60 : nil
                    qaForceFinish(score: targetScore)
                } else if QAHarness.shared.autoGameOver {
                    qaForceFinish(score: 0)
                }
            }
            #endif
        }
    }

    private func subscribeMidi() {
        midiSubscriptionHolder.cancel()
        midiSubscriptionHolder.subscription = NoteInputManager.shared.subscribe { [weak self] status, data1, data2 in
            let messageType = status & 0xF0
            let note = Int(data1)
            let velocity = Int(data2)
            let isNoteOn = messageType == 0x90 && velocity > 0
            let isNoteOff = messageType == 0x80 || (messageType == 0x90 && velocity == 0)
            DispatchQueue.main.async {
                guard let self else { return }
                let playPiano = !NoteInputManager.shared.isVoiceInputActive
                if isNoteOn {
                    if playPiano {
                        SurvivalGameAudio.shared.pianoNoteOnRealtime(midi: note, velocity: velocity)
                    }
                    self.registerMidiKeyDown(note)
                    self.handleNoteOn(midiNote: note)
                } else if isNoteOff {
                    self.registerMidiKeyUp(note)
                    if playPiano {
                        SurvivalGameAudio.shared.pianoNoteOff(midi: note)
                    }
                }
            }
        }
    }

    func registerMidiKeyDown(_ midi: Int) {
        guard midiHeldKeys.insert(midi).inserted else { return }
    }

    func registerMidiKeyUp(_ midi: Int) {
        guard midiHeldKeys.remove(midi) != nil else { return }
    }

    func handleNoteOn(midiNote: Int) {
        guard !isPaused, hud.phase == .playing, runtime.result == .playing else { return }
        #if DEBUG
        if QAHarness.isActive {
            qaNoteInputCount += 1
        }
        #endif
        guard let current = runtime.question else { return }

        let previousCorrectIndices = runtime.correctTargetIndices
        let result = TrainingEngine.evaluateNoteOn(
            question: current,
            correctIndices: previousCorrectIndices,
            midiNote: midiNote,
            sequential: false
        )
        guard result.accepted else { return }

        runtime.correctTargetIndices = result.newCorrectIndices
        correctIndices = result.newCorrectIndices

        let playRootOnFirstCorrect = current.playRootOnFirstCorrect == true
        let playRootOnFirstVoicingComplete = training.config.playRootOnFirstVoicingComplete == true
        if playRootOnFirstCorrect,
           !playRootOnFirstVoicingComplete,
           training.playRootOnCorrect,
           let matchedGroupIndex = result.matchedGroupIndex,
           TrainingEngine.isFirstAcceptedInGroup(current, previousCorrectIndices: previousCorrectIndices, groupIndex: matchedGroupIndex),
           let rootMidi = TrainingEngine.rootMidiForGroup(current, groupIndex: matchedGroupIndex) {
            SurvivalGameAudio.shared.playSynthBassRoot(midi: rootMidi)
        }

        if current.scorePerVoicing == true {
            if result.voicingCompleted {
                if playRootOnFirstVoicingComplete,
                   training.playRootOnCorrect,
                   result.matchedGroupIndex == 0,
                   let rootMidi = TrainingEngine.rootMidiForGroup(current, groupIndex: 0) {
                    SurvivalGameAudio.shared.playSynthBassRoot(midi: rootMidi)
                }
                TrainingEngine.performDefeat(
                    runtime: &runtime,
                    nowSec: runtime.elapsedSec,
                    guardPoseSec: TrainingConstants.guardPoseSec
                )
                runtime.score += 1
                if runtime.score != hud.score {
                    hud.score = runtime.score
                }
            }
            guard result.completed else { return }
            if TrainingQuestionBuilder.usesProgressionUnits(training: training) {
                advanceProgressionAfterCorrect()
            }
            spawnQuestion()
            return
        }

        guard result.completed else { return }

        if TrainingEngine.shouldPlayTrainingRootOnCorrect(
            kind: training.kind,
            playRootOnCorrect: training.playRootOnCorrect,
            completed: result.completed,
            rootMidi: current.rootMidi,
            playRootOnFirstCorrect: playRootOnFirstCorrect
        ), let rootMidi = current.rootMidi {
            SurvivalGameAudio.shared.playSynthBassRoot(midi: rootMidi)
        }

        TrainingEngine.performDefeat(
            runtime: &runtime,
            nowSec: runtime.elapsedSec,
            guardPoseSec: TrainingConstants.guardPoseSec
        )
        runtime.score += 1
        if runtime.score != hud.score {
            hud.score = runtime.score
        }
        if TrainingQuestionBuilder.usesProgressionUnits(training: training) {
            advanceProgressionAfterCorrect()
        }
        spawnQuestion()
    }

    private func spawnQuestion() {
        let built: TrainingQuestion
        if TrainingQuestionBuilder.usesProgressionUnits(training: training) {
            guard let units = progressionUnits, !units.isEmpty else {
                fatalError("Training \(training.slug): progression units missing")
            }
            if progressionCursor == nil {
                progressionCursor = TrainingProgression.pickInitialCursor(
                    units: units,
                    shuffleUnits: progressionShuffleUnits
                )
            }
            guard let cursor = progressionCursor else {
                fatalError("Training \(training.slug): progression cursor missing")
            }
            built = TrainingProgression.questionAt(units: units, cursor: cursor)
        } else {
            built = TrainingQuestionBuilder.buildQuestion(options: TrainingQuestionBuilderOptions(
                training: training,
                ignoreNotationInstrument: ignoreNotationInstrument,
                lessonRoots: nil,
                lessonOrder: nil,
                lessonItems: nil,
                lessonItemIndex: nil,
                previousQuestionKey: previousQuestionKey
            ))
        }
        previousQuestionKey = built.questionKey
        runtime.question = built
        runtime.correctTargetIndices = []
        question = built
        correctIndices = []
    }

    private func advanceProgressionAfterCorrect() {
        guard let units = progressionUnits, let cursor = progressionCursor else { return }
        progressionCursor = TrainingProgression.advanceCursor(
            units: units,
            cursor: cursor,
            shuffleUnits: progressionShuffleUnits
        )
    }

    private func recordLessonProgressIfNeeded() {
        guard !practiceMode, let lessonContext else { return }
        let requiredRank = TrainingRank.parseLetterRank(lessonContext.clearConditions?.rank ?? "C")
        let score = runtime.score
        let rank = TrainingRank.scoreToRank(score, kind: training.kind).rawValue
        if TrainingRank.meetsRequirement(score: score, requiredRank: requiredRank, kind: training.kind) {
            Task {
                try? await SupabaseService.shared.recordAssignmentProgress(
                    target: lessonContext.target,
                    rank: rank,
                    clearConditions: lessonContext.clearConditions
                )
            }
        } else {
            let trainingId = training.id.uuidString
            Task {
                await SupabaseService.shared.recordAssignmentAttempt(
                    target: lessonContext.target,
                    taskType: "training",
                    outcome: .conditionFailed,
                    achievedRank: rank,
                    score: score,
                    metrics: [
                        "training_id": .string(trainingId),
                        "score": .int(score),
                        "rank": .string(rank),
                        "required_rank": .string(requiredRank.rawValue)
                    ]
                )
            }
        }
    }

    #if DEBUG
    var qaSessionId: String {
        String(UInt(bitPattern: ObjectIdentifier(self)))
    }

    var qaRunGeneration: UInt64 {
        runGeneration
    }

    var qaAudioPlaying: Bool {
        DefenseBackingAudio.shared.qaIsPlaying
    }

    func qaForceFinish(score: Int? = nil) {
        guard hud.phase == .playing, runtime.result == .playing else { return }
        if let score {
            runtime.score = score
            hud.score = score
        }
        finishRun()
    }
    #endif
}
