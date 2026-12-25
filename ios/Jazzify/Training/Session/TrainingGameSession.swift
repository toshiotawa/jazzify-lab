import Combine
import Foundation

struct TrainingHudState: Equatable {
    var remainSec: Int
    var score: Int
    var countdownSec: Int
    var phase: TrainingGamePhase
    var weakReviewRemaining: Int?
    var weakReviewTotal: Int?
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
    @Published private(set) var isWeakReview = false
    @Published private(set) var weakReviewCompleted = false
    @Published private(set) var weakItems: [TrainingWeakSummaryItem] = []
    private(set) var answerLogsPayload: [TrainingAnswerLogPayload] = []
    private(set) var activeWeakReviewQueue: TrainingWeakReviewQueue?
    let ignoreNotationInstrument: Bool
    private let locale: AppLocale
    private let lessonContext: TrainingLessonContext?

    private var lastFrameTime: TimeInterval?
    private var previousQuestionKey: String?
    private let progressionUnits: [TrainingProgressionUnit]?
    private var progressionCursor: TrainingProgressionCursor?
    private let progressionShuffleUnits: Bool
    private var questionShownAtSec: TimeInterval = 0
    private var answerLogs: [TrainingAnswerLogEntry] = []
    private var unitAttemptId = 0
    private var weakReviewItemIndex = 0
    private var weakReviewQuestionIndex = 0
    var isPaused = false
    private var countdownTask: Task<Void, Never>?
    private var runGeneration: UInt64 = 0
    #if DEBUG
    private(set) var qaNoteInputCount = 0
    private var qaDidSeedWeakAnswers = false
    #endif
    private var isStopped = false
    private let midiSubscriptionHolder = MIDISubscriptionHolder()

    init(
        training: TrainingRow,
        practiceMode: Bool,
        lessonContext: TrainingLessonContext?,
        locale: AppLocale
    ) {
        self.training = training
        self.practiceMode = practiceMode
        self.lessonContext = lessonContext
        self.locale = locale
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

    private static func makeRuntime(practiceMode: Bool, isWeakReview: Bool = false) -> TrainingRuntime {
        var runtime = TrainingEngine.createInitialRuntime()
        if practiceMode || isWeakReview {
            runtime.durationSec = .infinity
        }
        return runtime
    }

    private static func makeInitialHud(practiceMode: Bool, weakReviewTotal: Int? = nil) -> TrainingHudState {
        TrainingHudState(
            remainSec: (practiceMode || weakReviewTotal != nil) ? 0 : Int(TrainingConstants.gameDurationSec),
            score: 0,
            countdownSec: TrainingConstants.countdownSec,
            phase: .countdown,
            weakReviewRemaining: weakReviewTotal,
            weakReviewTotal: weakReviewTotal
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
        isWeakReview = false
        weakReviewCompleted = false
        activeWeakReviewQueue = nil
        weakItems = []
        answerLogs = []
        answerLogsPayload = []
        unitAttemptId = 0
        questionShownAtSec = 0
        weakReviewItemIndex = 0
        weakReviewQuestionIndex = 0
        #if DEBUG
        qaDidSeedWeakAnswers = false
        #endif
        runtime = Self.makeRuntime(practiceMode: practiceMode, isWeakReview: false)
        hud = Self.makeInitialHud(practiceMode: practiceMode, weakReviewTotal: nil)
        lastFrameTime = nil
        previousQuestionKey = nil
        progressionCursor = nil
        spawnQuestion()
        startCountdown()
    }

    func startWeakReview(queue: TrainingWeakReviewQueue) {
        guard !queue.items.isEmpty else { return }
        isStopped = false
        runGeneration += 1
        countdownTask?.cancel()
        countdownTask = nil
        DefenseBackingAudio.shared.pausePlayback()
        isPaused = false
        practiceMode = false
        isWeakReview = true
        weakReviewCompleted = false
        activeWeakReviewQueue = queue
        weakReviewItemIndex = 0
        weakReviewQuestionIndex = 0
        questionShownAtSec = 0
        #if DEBUG
        qaDidSeedWeakAnswers = false
        #endif
        runtime = Self.makeRuntime(practiceMode: false, isWeakReview: true)
        hud = Self.makeInitialHud(practiceMode: false, weakReviewTotal: queue.items.count)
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
        if !practiceMode && !isWeakReview, runtime.durationSec.isFinite {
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
        if !practiceMode && !isWeakReview {
            #if DEBUG
            if !qaDidSeedWeakAnswers {
                recordCurrentAnswer(completed: false)
            }
            #else
            recordCurrentAnswer(completed: false)
            #endif
            let aggregateByUnit = TrainingWeakItems.isProgressionKeyAggregation(units: progressionUnits)
            weakItems = TrainingWeakItems.buildWeakItems(
                logs: answerLogs,
                aggregateByUnit: aggregateByUnit,
                progressionUnits: progressionUnits
            )
            answerLogsPayload = TrainingWeakItems.serializePayload(logs: answerLogs)
        } else {
            weakItems = []
            answerLogsPayload = []
        }
        hud.phase = .finished
        DefenseBackingAudio.shared.pausePlayback()
        if !practiceMode {
            SurvivalGameAudio.shared.playEffect(.stageClear)
        }
        if !isWeakReview {
            recordLessonProgressIfNeeded()
        }
    }

    private func finishWeakReview() {
        hud.weakReviewRemaining = 0
        runtime.result = .finished
        weakReviewCompleted = true
        hud.phase = .finished
        DefenseBackingAudio.shared.pausePlayback()
        SurvivalGameAudio.shared.playEffect(.stageClear)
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
            questionShownAtSec = 0
            if let url = URL(string: training.bgmUrl) {
                try? await DefenseBackingAudio.shared.start(firstUrl: url)
                if isStopped {
                    DefenseBackingAudio.shared.stop()
                    return
                } else if Task.isCancelled || generation != runGeneration {
                    DefenseBackingAudio.shared.pausePlayback()
                    return
                }
            }
            guard !Task.isCancelled, generation == runGeneration, !isStopped else { return }
            #if DEBUG
            if QAHarness.isActive {
                if isWeakReview {
                    if QAHarness.shared.autoCompleteWeakReview {
                        qaCompleteWeakReview()
                    }
                } else if QAHarness.shared.autoClear {
                    if QAHarness.shared.trainingWeakSeed && !practiceMode {
                        qaSeedWeakAnswers()
                    }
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
                if !isWeakReview {
                    runtime.score += 1
                    if runtime.score != hud.score {
                        hud.score = runtime.score
                    }
                }
            }
            guard result.completed else { return }
            if isWeakReview {
                advanceWeakReviewAfterCorrect()
                return
            }
            if !practiceMode {
                recordCurrentAnswer(completed: true)
            }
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
        if isWeakReview {
            advanceWeakReviewAfterCorrect()
            return
        }
        runtime.score += 1
        if runtime.score != hud.score {
            hud.score = runtime.score
        }
        if !practiceMode {
            recordCurrentAnswer(completed: true)
        }
        if TrainingQuestionBuilder.usesProgressionUnits(training: training) {
            advanceProgressionAfterCorrect()
        }
        spawnQuestion()
    }

    private func recordCurrentAnswer(completed: Bool) {
        guard !practiceMode, !isWeakReview, let current = runtime.question else { return }
        let durationMs = max(0, Int(((runtime.elapsedSec - questionShownAtSec) * 1000.0).rounded()))
        if !completed && durationMs <= 0 {
            return
        }
        let isProgression = TrainingQuestionBuilder.usesProgressionUnits(training: training)
        let cursor = isProgression ? progressionCursor : nil
        let unit: TrainingProgressionUnit?
        if let cursor, let units = progressionUnits, cursor.unitIndex >= 0, cursor.unitIndex < units.count {
            unit = units[cursor.unitIndex]
        } else {
            unit = nil
        }
        let keyLabel = unit.map { TrainingWeakItems.deriveProgressionUnitKeyLabel($0) }
        answerLogs.append(TrainingAnswerLogEntry(
            questionKey: current.questionKey,
            label: TrainingWeakItems.displayLabel(for: current),
            durationMs: durationMs,
            completed: completed,
            unitIndex: cursor?.unitIndex,
            unitAttemptId: cursor != nil ? unitAttemptId : nil,
            keyFifths: unit?.keyFifths,
            keyLabel: keyLabel,
            questionSnapshot: current
        ))
    }

    private func advanceWeakReviewAfterCorrect() {
        guard let queue = activeWeakReviewQueue else { return }
        if weakReviewItemIndex >= 0,
           weakReviewItemIndex < queue.items.count,
           weakReviewQuestionIndex + 1 < queue.items[weakReviewItemIndex].questions.count {
            weakReviewQuestionIndex += 1
            spawnQuestion()
            return
        }
        if weakReviewItemIndex + 1 < queue.items.count {
            weakReviewItemIndex += 1
            weakReviewQuestionIndex = 0
            spawnQuestion()
            return
        }
        finishWeakReview()
    }

    private func spawnQuestion() {
        let built: TrainingQuestion
        if let queue = activeWeakReviewQueue {
            guard weakReviewItemIndex >= 0,
                  weakReviewItemIndex < queue.items.count,
                  weakReviewQuestionIndex >= 0,
                  weakReviewQuestionIndex < queue.items[weakReviewItemIndex].questions.count else {
                finishWeakReview()
                return
            }
            built = queue.items[weakReviewItemIndex].questions[weakReviewQuestionIndex]
            hud.weakReviewRemaining = max(0, queue.items.count - weakReviewItemIndex)
            hud.weakReviewTotal = queue.items.count
        } else if TrainingQuestionBuilder.usesProgressionUnits(training: training) {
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
            if cursor.chordIndex == 0 {
                unitAttemptId += 1
            }
            built = TrainingProgression.questionAt(units: units, cursor: cursor)
        } else {
            built = TrainingQuestionBuilder.buildQuestion(options: TrainingQuestionBuilderOptions(
                training: training,
                locale: locale,
                ignoreNotationInstrument: ignoreNotationInstrument,
                lessonRoots: nil,
                lessonOrder: nil,
                lessonItems: nil,
                lessonItemIndex: nil,
                previousQuestionKey: previousQuestionKey
            ))
        }
        questionShownAtSec = runtime.elapsedSec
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
        guard !isWeakReview, hud.phase == .playing, runtime.result == .playing else { return }
        if let score {
            runtime.score = score
            hud.score = score
        }
        finishRun()
    }

    @discardableResult
    func qaAnswerCurrentQuestion() -> Bool {
        guard hud.phase == .playing,
              runtime.result == .playing,
              let current = runtime.question else {
            return false
        }
        var targetMidis: [Int] = []
        for (index, note) in current.notes.enumerated() where note.isTarget {
            if !runtime.correctTargetIndices.contains(index) {
                targetMidis.append(note.midi)
            }
        }
        guard !targetMidis.isEmpty else { return false }
        for midi in targetMidis {
            handleNoteOn(midiNote: midi)
        }
        return true
    }

    func qaSeedWeakAnswers() {
        qaDidSeedWeakAnswers = true
        if TrainingQuestionBuilder.usesProgressionUnits(training: training),
           let units = progressionUnits,
           units.count >= 3 {
            var seeded: [TrainingAnswerLogEntry] = []
            let specs: [(unitIndex: Int, chordDurations: [Int], unitCompleted: Bool, attemptId: Int)] = [
                (2, [1800, 1700, 1700], false, 100),
                (1, [1200, 1200, 1200], true, 101),
                (0, [900, 900, 900], true, 102)
            ]
            for spec in specs {
                let unit = units[spec.unitIndex]
                let keyLabel = TrainingWeakItems.deriveProgressionUnitKeyLabel(unit)
                for (chordIndex, q) in unit.questions.enumerated() {
                    let ms = chordIndex < spec.chordDurations.count ? spec.chordDurations[chordIndex] : 900
                    let isLast = chordIndex == unit.questions.count - 1
                    seeded.append(TrainingAnswerLogEntry(
                        questionKey: q.questionKey,
                        label: TrainingWeakItems.displayLabel(for: q),
                        durationMs: ms,
                        completed: isLast ? spec.unitCompleted : true,
                        unitIndex: unit.unitIndex,
                        unitAttemptId: spec.attemptId,
                        keyFifths: unit.keyFifths,
                        keyLabel: keyLabel,
                        questionSnapshot: q
                    ))
                }
            }
            answerLogs = seeded
            return
        }

        func makeSeedQuestion(key: String, noteName: String, midi: Int) -> TrainingQuestion {
            TrainingQuestion(
                questionKey: key,
                promptLabel: "",
                notes: [
                    TrainingQuestionNote(
                        noteName: noteName,
                        midi: midi,
                        pitchClass: ((midi % 12) + 12) % 12,
                        staff: 1,
                        isTarget: true
                    )
                ],
                layout: .stacked,
                ordered: false,
                keyFifths: 0,
                rootMidi: midi
            )
        }

        let qG4 = makeSeedQuestion(key: "note:67:G4", noteName: "G4", midi: 67)
        let qFs4 = makeSeedQuestion(key: "note:66:F#4", noteName: "F#4", midi: 66)
        let qD4 = makeSeedQuestion(key: "note:62:D4", noteName: "D4", midi: 62)
        let qC4 = makeSeedQuestion(key: "note:60:C4", noteName: "C4", midi: 60)

        answerLogs = [
            TrainingAnswerLogEntry(
                questionKey: qG4.questionKey,
                label: TrainingWeakItems.displayLabel(for: qG4),
                durationMs: 5400,
                completed: false,
                unitIndex: nil,
                unitAttemptId: nil,
                keyFifths: nil,
                keyLabel: nil,
                questionSnapshot: qG4
            ),
            TrainingAnswerLogEntry(
                questionKey: qFs4.questionKey,
                label: TrainingWeakItems.displayLabel(for: qFs4),
                durationMs: 4200,
                completed: true,
                unitIndex: nil,
                unitAttemptId: nil,
                keyFifths: nil,
                keyLabel: nil,
                questionSnapshot: qFs4
            ),
            TrainingAnswerLogEntry(
                questionKey: qD4.questionKey,
                label: TrainingWeakItems.displayLabel(for: qD4),
                durationMs: 3100,
                completed: true,
                unitIndex: nil,
                unitAttemptId: nil,
                keyFifths: nil,
                keyLabel: nil,
                questionSnapshot: qD4
            ),
            TrainingAnswerLogEntry(
                questionKey: qC4.questionKey,
                label: TrainingWeakItems.displayLabel(for: qC4),
                durationMs: 2800,
                completed: true,
                unitIndex: nil,
                unitAttemptId: nil,
                keyFifths: nil,
                keyLabel: nil,
                questionSnapshot: qC4
            )
        ]
    }

    func qaCompleteWeakReview() {
        guard isWeakReview, hud.phase == .playing, runtime.result == .playing else { return }
        for _ in 0..<500 {
            guard hud.phase == .playing, runtime.result == .playing else { break }
            if !qaAnswerCurrentQuestion() {
                break
            }
        }
    }
    #endif
}
