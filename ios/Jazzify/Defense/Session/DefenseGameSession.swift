import Combine
import Foundation
import QuartzCore
import SpriteKit

/// レッスン課題としての起動コンテキスト（本番クリア時に進捗を記録する）。
struct DefenseLessonContext: Sendable {
    let lessonId: UUID
    let lessonSongId: UUID
    let clearConditions: LessonClearConditions?
    let target: AssignmentClearTarget

    init(
        lessonId: UUID,
        lessonSongId: UUID,
        clearConditions: LessonClearConditions?,
        target: AssignmentClearTarget? = nil
    ) {
        self.lessonId = lessonId
        self.lessonSongId = lessonSongId
        self.clearConditions = clearConditions
        self.target = target ?? .lesson(lessonId: lessonId, lessonSongId: lessonSongId)
    }
}

/// SwiftUI が購読する低頻度 HUD 状態。毎フレームではなく値が変わったときだけ publish する。
struct DefenseHudState: Equatable {
    var playerHp: Int
    var playerMaxHp: Int
    var remainSec: Int
    var enemiesDefeated: Int
    var targetEnemiesDefeated: Int
    /// 1-based wave number; 0 hides wave UI (practice mode).
    var wave: Int
    var elapsedInt: Int
    var result: DefenseGameResult
    var endlessMode: Bool
    var awaitingEndlessChoice: Bool
    /// 苦手復習中のみ非 nil。残りフレーズ数 / 全体数。
    var weakReviewRemaining: Int? = nil
    var weakReviewTotal: Int? = nil
}

@MainActor
final class DefenseGameSession: ObservableObject {
    /// 毎フレーム更新される実行時状態。SpriteKit の `update` から直接参照し、publish しない。
    private(set) var runtime: DefenseRuntimeState
    @Published private(set) var judgeState: DefensePhraseJudgeState
    @Published private(set) var hud: DefenseHudState
    @Published private(set) var callResponsePresentation: DefenseCallResponsePresentation?
    @Published private(set) var phase: DefenseGamePhase = .ready
    @Published private(set) var countdownSec = DefenseStartCountdown.displaySec(
        remaining: DefenseStartCountdown.durationSec
    )
    @Published private(set) var midiHeldKeys: Set<Int> = []
    @Published private(set) var practiceSpeedPercent = 100
    @Published private(set) var progressionActiveIndex = -1
    @Published private(set) var effectiveProgressionChords: [DefenseStageProgressionChord] = []
    private var progressionPhraseIndex = 0
    @Published private(set) var voicingKeyState: DefenseVoicingKeyState?
    @Published private(set) var voicingDrillState: DefenseVoicingDrillState?
    private var questionPool: [DefensePhraseDefinition] = []
    private var questionBag: DefenseQuestionBag?
    private var questionStats: [Int: DefenseWeakQuestionStats] = [:]
    private var questionStartedAt: TimeInterval = 0
    var questionSampleCount: Int? { questionBag?.order.count }
    @Published private(set) var activePhrases: [DefensePhraseDefinition]

    let stage: DefenseStageDefinition
    let difficulty: DefenseDifficultyDefinition
    private var effectiveDifficulty: DefenseDifficultyDefinition
    private let endlessAccelCap: DefenseCallResponseTier.EndlessAccelCap?
    private(set) var usesCallResponseTierPath = false
    private let playMapNodeId: UUID?
    @Published private(set) var practiceMode: Bool
    let tutorialOptions: DefenseTutorialOptions?
    let tutorialConcertMidis: [Int]?
    private let lessonContext: DefenseLessonContext?

    private var lastSwitchGeneration: UInt64 = 0
    private var pendingSwitchPhraseIndex: Int?
    private var sharedProgressionRequestRevision = 0
    private var separateTracksRequestRevision = 0
    private var isSharedProgressionStage: Bool {
        stage.audioRegistrationMode == .sharedProgression
    }
    private var isSeparateTracksStage: Bool {
        stage.audioRegistrationMode == .sharedProgressionSeparateTracks
    }
    private var isChordVoicingStage: Bool {
        DefenseVoicingKeys.isChordVoicingStage(stage)
    }

    private var usesProgressionHud: Bool {
        !isChordVoicingStage && (isSharedProgressionStage || isSeparateTracksStage)
    }
    private var lastFrameTime: TimeInterval?
    private var resultHandled = false
    @Published private(set) var stageClearStarRank: Int?
    @Published private(set) var performanceRecordId: String?
    @Published private(set) var finishSummary: DefenseFinishSummary?
    private var clearCommitStarted = false
    private var clearCommitTask: Task<String?, Never>?
    private var endlessFinalized = false
    private var pendingCallResponseSwitch: DefenseCallResponsePendingSwitch?
    private var lastCallResponsePhase: DefenseCallResponsePhase?
    private var lastCallResponseLoopIndex = 0
    private var callResponseConfig: DefenseCallResponseConfig? {
        DefenseCallResponse.config(for: stage)
    }
    var isPaused = false {
        didSet {
            if oldValue, !isPaused {
                resumePauseWaiters()
            }
        }
    }
    private var startGeneration: UInt64 = 0
    /// `restartInPlace` ごとに増える。前ランの非同期完了が次ランの状態を上書きしないためのガード。
    private var runGeneration: UInt64 = 0
    #if DEBUG
    private(set) var qaNoteInputCount = 0
    #endif
    /// 伴奏の読み込み完了済みなら、その時点の practiceMode。nil は未読み込み（再起動時に再取得が必要）。
    private var preparedAudioPracticeMode: Bool?
    private var pauseWaiters: [CheckedContinuation<Void, Never>] = []
    private var countdownTask: Task<Void, Never>?
    private var backgroundPreloadTask: Task<Void, Never>?
    private var lastVoiceAcceptedAtMs: Double?
    private let midiSubscriptionHolder = MIDISubscriptionHolder()
    private let locale: AppLocale

    // MARK: 苦手フレーズ復習（PR5）
    @Published private(set) var isWeakReview = false
    @Published private(set) var weakReviewCompleted = false
    @Published private(set) var weakPhrases: [DefenseWeakPhraseItem] = []
    private(set) var activeWeakReviewQueue: DefenseWeakReviewQueue?
    private var weakReviewCursor = 0
    /// 本編（練習・チュートリアル・復習以外）のフレーズ周回ログ。イベント駆動でのみ追加する。
    private(set) var phraseLoopLogs: [DefensePhraseLoopLogEntry] = []
    private var mainRunLoopLogsFrozen = false
    private var currentPhraseLogged = false
    private var currentCallResponseMaxLoops = 1
    private var phraseStartedAtElapsedSec: TimeInterval = 0
    private var phraseAccumulatedBars: Double = 0
    private var loopLogsPersisted = false
    init(
        stage: DefenseStageDefinition,
        difficulty: DefenseDifficultyDefinition,
        practiceMode: Bool,
        lessonContext: DefenseLessonContext?,
        playMapNodeId: UUID? = nil,
        tutorialOptions: DefenseTutorialOptions? = nil,
        tutorialConcertMidis: [Int]? = nil,
        locale: AppLocale = .ja
    ) {
        self.locale = locale
        self.stage = stage
        self.difficulty = difficulty
        self.playMapNodeId = playMapNodeId
        let initialPhrases = Self.initialPhraseState(stage: stage)
        let initialVoicingKeyState = initialPhrases.voicingKeyState
        let initialActivePhrases = initialPhrases.activePhrases
        let marketingVersion = Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0"
        let resolved = DefenseCallResponseCombat.resolveEffectiveDifficulty(
            stage: stage,
            phrases: initialActivePhrases,
            fetchedDifficulty: difficulty,
            marketingVersion: marketingVersion
        )
        self.effectiveDifficulty = resolved.difficulty
        self.usesCallResponseTierPath = resolved.usesTierPath
        self.endlessAccelCap = resolved.usesTierPath && stage.questionDrill == nil
            ? DefenseCallResponseClearGuard.resolveEndlessAccelCap(
                stage: stage,
                phrases: initialActivePhrases,
                difficulty: resolved.difficulty
            )
            : nil
        self.practiceMode = practiceMode
        self.tutorialOptions = tutorialOptions
        self.tutorialConcertMidis = tutorialConcertMidis
        self.lessonContext = lessonContext
        let runtime = Self.makeRuntime(
            stage: stage,
            difficulty: resolved.difficulty,
            practiceMode: practiceMode,
            tutorialOptions: tutorialOptions
        )
        self.runtime = runtime
        self.voicingKeyState = initialVoicingKeyState
        self.activePhrases = initialActivePhrases
        self.judgeState = DefensePhraseJudge.createInitialState(phrases: initialActivePhrases)
        self.hud = Self.makeInitialHud(runtime: runtime, practiceMode: practiceMode)
        if tutorialOptions != nil {
            phase = .loading
        }
        resetVoicingDrill()
        resetQuestions()
        syncEffectiveProgressionChords(phraseIndex: judgeState.phraseIndex)
    }

    private static func makeRuntime(
        stage: DefenseStageDefinition,
        difficulty: DefenseDifficultyDefinition,
        practiceMode: Bool,
        tutorialOptions: DefenseTutorialOptions?
    ) -> DefenseRuntimeState {
        var state = DefenseRuntimeState(
            playerHp: stage.playerHp,
            surviveSeconds: TimeInterval(stage.surviveSeconds),
            maxEnemies: tutorialOptions?.maxEnemies ?? difficulty.maxEnemies,
            practiceMode: practiceMode,
            tutorial: tutorialOptions,
            attackTrigger: stage.attackTrigger,
            initialSpGauge: tutorialOptions?.initialSpGauge ?? 0
        )
        state.coverageClearOnly = stage.voicingDrill != nil && !practiceMode && tutorialOptions == nil
        return state
    }

    private static func makeInitialHud(runtime: DefenseRuntimeState, practiceMode: Bool) -> DefenseHudState {
        DefenseHudState(
            playerHp: runtime.playerHp,
            playerMaxHp: runtime.playerMaxHp,
            remainSec: Int(runtime.surviveSeconds),
            enemiesDefeated: 0,
            targetEnemiesDefeated: 0,
            wave: practiceMode ? 0 : 1,
            elapsedInt: 0,
            result: .playing,
            endlessMode: false,
            awaitingEndlessChoice: false
        )
    }

    private func syncEffectiveProgressionChords(phraseIndex: Int) {
        let phrase = stage.phrases[safe: phraseIndex] ?? stage.phrases.first
        let phraseLoopBars: Int = {
            guard let phrase else { return max(1, stage.phraseBars) }
            if let start = phrase.loopStartMeasure, let end = phrase.loopEndMeasure {
                return max(1, end - start + 1)
            }
            return max(1, phrase.chords.count, stage.phraseBars)
        }()
        effectiveProgressionChords = DefenseProgressionTimeline.resolvePhraseProgressionChords(
            params: DefenseProgressionTimeline.PhraseProgressionParams(
                stageProgressionChords: stage.progressionChords,
                usesFullStageProgressionHud: usesProgressionHud,
                phraseLoopStartMeasure: phrase?.loopStartMeasure,
                phraseLoopEndMeasure: phrase?.loopEndMeasure,
                phraseLoopBarCount: phraseLoopBars
            )
        )
        progressionPhraseIndex = phraseIndex
    }

    func updateReadyPracticeMode(_ nextPracticeMode: Bool) {
        guard phase == .ready, tutorialOptions == nil else { return }
        practiceMode = nextPracticeMode
        runtime = Self.makeRuntime(
            stage: stage,
            difficulty: effectiveDifficulty,
            practiceMode: nextPracticeMode,
            tutorialOptions: tutorialOptions
        )
        hud = Self.makeInitialHud(runtime: runtime, practiceMode: nextPracticeMode)
    }

    func start() async {
        startGeneration += 1
        let generation = startGeneration
        countdownTask?.cancel()
        countdownTask = nil
        backgroundPreloadTask?.cancel()
        backgroundPreloadTask = nil
        phase = .loading
        progressionActiveIndex = -1
        countdownSec = DefenseStartCountdown.displaySec(remaining: DefenseStartCountdown.durationSec)
        subscribeMidi()
        SurvivalGameAudio.shared.start(playBackgroundMusic: false)
        let speedRatio = DefensePracticeSpeed.ratio(practiceSpeedPercent)
        async let voiceReady: Bool = NoteInputPreferences.inputMethod == .voice
            ? NoteInputManager.shared.waitUntilVoiceInputReady()
            : true
        async let audioReady: Bool = prepareStartAudio(speedRatio: speedRatio)
        _ = await voiceReady
        guard generation == startGeneration, !Task.isCancelled else { return }
        let audioOk = await audioReady
        guard generation == startGeneration, !Task.isCancelled else { return }
        guard audioOk else {
            phase = .loadError
            PlayLaunchTiming.end("DefensePlay")
            return
        }
        preparedAudioPracticeMode = practiceMode
        startCountdown(generation: generation)
    }

    /// ビューを閉じずに同じステージを最初からやり直す。ロード済みの伴奏バッファを再利用し、
    /// `practiceMode` を渡すと練習↔本番もインプレースで切り替える。
    func restartInPlace(practiceMode nextPracticeMode: Bool? = nil) {
        guard tutorialOptions == nil else { return }
        let nextMode = nextPracticeMode ?? practiceMode
        let modeChanged = nextMode != practiceMode
        let speedWasReset = !nextMode && practiceSpeedPercent != 100
        startGeneration += 1
        runGeneration += 1
        let generation = startGeneration
        countdownTask?.cancel()
        countdownTask = nil
        isPaused = false
        resumePauseWaiters()
        pauseAllBackingAudio()
        practiceMode = nextMode
        if speedWasReset {
            practiceSpeedPercent = 100
        }
        isWeakReview = false
        weakReviewCompleted = false
        activeWeakReviewQueue = nil
        weakReviewCursor = 0
        weakPhrases = []
        resetRunState()
        let usesBackingDeck = !isSharedProgressionStage && !isSeparateTracksStage
        if preparedAudioPracticeMode != nil, !(usesBackingDeck && modeChanged), !speedWasReset {
            startCountdown(generation: generation)
        } else {
            phase = .loading
            Task { await start() }
        }
    }

    private func resetRunState() {
        pendingSwitchPhraseIndex = nil
        pendingCallResponseSwitch = nil
        lastCallResponsePhase = nil
        lastCallResponseLoopIndex = 0
        lastVoiceAcceptedAtMs = nil
        sharedProgressionRequestRevision = 0
        separateTracksRequestRevision = 0
        lastFrameTime = nil
        resultHandled = false
        clearCommitStarted = false
        clearCommitTask = nil
        endlessFinalized = false
        stageClearStarRank = nil
        performanceRecordId = nil
        finishSummary = nil
        progressionActiveIndex = -1
        phraseLoopLogs = []
        mainRunLoopLogsFrozen = false
        loopLogsPersisted = false
        resetPhraseLoopCounters(startedAt: 0)
        let initial = Self.initialPhraseState(stage: stage)
        voicingKeyState = initial.voicingKeyState
        activePhrases = initial.activePhrases
        judgeState = DefensePhraseJudge.createInitialState(phrases: initial.activePhrases)
        syncEffectiveProgressionChords(phraseIndex: judgeState.phraseIndex)
        let freshRuntime = Self.makeRuntime(
            stage: stage,
            difficulty: effectiveDifficulty,
            practiceMode: practiceMode,
            tutorialOptions: tutorialOptions
        )
        callResponsePresentation = nil
        runtime = freshRuntime
        hud = Self.makeInitialHud(runtime: freshRuntime, practiceMode: practiceMode)
        resetVoicingDrill()
        resetQuestions()
    }

    /// 苦手なフレーズだけをインプレースで再プレイする。ロード済み伴奏を再利用し、HP は減らない。
    func startWeakReview(queue: DefenseWeakReviewQueue) {
        guard tutorialOptions == nil, stage.voicingDrill == nil, !queue.items.isEmpty else { return }
        if stage.questionDrill != nil, !queue.items.allSatisfy({ item in
            questionPool.indices.contains(item.phraseIndex)
                && (questionPool[item.phraseIndex].chords.first?.id ?? questionPool[item.phraseIndex].id) == item.phraseId
                && item.wrongAttempts != nil
        }) { return }
        startGeneration += 1
        runGeneration += 1
        let generation = startGeneration
        countdownTask?.cancel()
        countdownTask = nil
        isPaused = false
        resumePauseWaiters()
        pauseAllBackingAudio()
        practiceMode = false
        isWeakReview = true
        weakReviewCompleted = false
        activeWeakReviewQueue = queue
        weakReviewCursor = 0
        resetRunState()
        runtime = DefenseRuntimeState(
            playerHp: stage.playerHp,
            surviveSeconds: TimeInterval(stage.surviveSeconds),
            maxEnemies: effectiveDifficulty.maxEnemies,
            practiceMode: false,
            tutorial: nil,
            attackTrigger: stage.attackTrigger,
            initialSpGauge: 0,
            weakReviewMode: true
        )
        if stage.questionDrill != nil {
            if let first = queue.items.first {
                loadQuestion(at: first.phraseIndex, carryPitchClass: nil)
            }
        } else if isChordVoicingStage {
            let keys = queue.items.compactMap { item -> String? in
                let trimmed = item.voicingKey?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                return trimmed.isEmpty ? nil : trimmed
            }
            if !keys.isEmpty {
                applyVoicingKeyState(DefenseVoicingKeyState(mode: .order, keys: keys, index: 0))
            }
        } else if let first = queue.items.first, stage.phrases.indices.contains(first.phraseIndex) {
            judgeState = DefensePhraseJudge.resetToPhraseIndex(
                first.phraseIndex,
                phrases: activePhrases,
                lastAcceptedPitchClass: nil
            )
            syncEffectiveProgressionChords(phraseIndex: first.phraseIndex)
        }
        var nextHud = Self.makeInitialHud(runtime: runtime, practiceMode: false)
        nextHud.wave = 0
        nextHud.weakReviewRemaining = queue.items.count
        nextHud.weakReviewTotal = queue.items.count
        hud = nextHud
        if preparedAudioPracticeMode != nil {
            startCountdown(generation: generation)
        } else {
            phase = .loading
            Task { await start() }
        }
    }

    /// 復習完了。記録系（クリア保存・マップクリア・周回ログ保存）は一切呼ばない。
    private func finishWeakReview() {
        guard isWeakReview, !weakReviewCompleted else { return }
        pendingSwitchPhraseIndex = nil
        pendingCallResponseSwitch = nil
        if !isSharedProgressionStage, !isSeparateTracksStage {
            DefenseBackingAudio.shared.invalidatePendingSwitch()
        }
        pauseAllBackingAudio()
        SurvivalGameAudio.shared.playEffect(.stageClear)
        resultHandled = true
        weakReviewCompleted = true
        runtime.result = .clear
        var nextHud = hud
        nextHud.weakReviewRemaining = 0
        nextHud.result = .clear
        hud = nextHud
    }

    /// 復習中の次フレーズへ進む。末尾なら完了して nil を返す。
    private func advanceWeakReviewCursor() -> Int? {
        guard let queue = activeWeakReviewQueue else { return nil }
        let nextCursor = weakReviewCursor + 1
        if nextCursor >= queue.items.count {
            finishWeakReview()
            return nil
        }
        weakReviewCursor = nextCursor
        return queue.items[nextCursor].phraseIndex
    }

    private var weakReviewRemainingCount: Int? {
        guard isWeakReview, let queue = activeWeakReviewQueue else { return nil }
        if weakReviewCompleted { return 0 }
        return max(0, queue.items.count - weakReviewCursor)
    }

    // MARK: フレーズ周回数ログ（イベント駆動のみ。毎フレーム計算はしない）

    private var shouldTrackPhraseLoops: Bool {
        !practiceMode && tutorialOptions == nil && !isWeakReview && !mainRunLoopLogsFrozen && stage.voicingDrill == nil && stage.questionDrill == nil
    }

    private func resetPhraseLoopCounters(startedAt elapsedSec: TimeInterval) {
        currentPhraseLogged = false
        currentCallResponseMaxLoops = 1
        phraseStartedAtElapsedSec = elapsedSec
        phraseAccumulatedBars = 0
    }

    var showsCallResponseCue: Bool { isCallResponseBackingStage }

    private var isCallResponseBackingStage: Bool {
        callResponseConfig != nil && !isSharedProgressionStage && !isSeparateTracksStage
    }

    /// 直前の速度変更以降に経過した小節数。
    private func currentPhraseSegmentBars() -> Double {
        if !isSharedProgressionStage, !isSeparateTracksStage, !isChordVoicingStage {
            let barSec = DefenseBackingAudio.shared.currentBarSec()
            if let elapsed = DefenseBackingAudio.shared.elapsedFromTransportStart(), barSec > 0 {
                return max(0, elapsed) / barSec
            }
        }
        let barSec = DefenseWeakPhrases.resolveBarSec(
            bpm: stage.bpm,
            speedRatio: DefensePracticeSpeed.ratio(practiceSpeedPercent),
            beatsPerBar: stage.beatsPerBar
        )
        guard barSec > 0 else { return 0 }
        return max(0, runtime.elapsedSec - phraseStartedAtElapsedSec) / barSec
    }

    private func currentPhraseLoopsTaken() -> Int {
        if isCallResponseBackingStage {
            return max(1, currentCallResponseMaxLoops, lastCallResponseLoopIndex + 1)
        }
        let phraseIndex = isChordVoicingStage ? 0 : judgeState.phraseIndex
        let phrase = stage.phrases[safe: phraseIndex] ?? stage.phrases.first
        let totalBars = phraseAccumulatedBars + currentPhraseSegmentBars()
        return DefenseWeakPhrases.computeLoopsTaken(
            elapsedBars: totalBars,
            phraseLoopBars: DefenseWeakPhrases.resolvePhraseLoopBars(stage: stage, phrase: phrase)
        )
    }

    private func recordCurrentPhraseLoop(switched: Bool) {
        guard shouldTrackPhraseLoops, !currentPhraseLogged else { return }
        let phraseIndex = isChordVoicingStage ? 0 : judgeState.phraseIndex
        let phrase = stage.phrases[safe: phraseIndex] ?? stage.phrases.first
        let voicingKey = isChordVoicingStage ? voicingKeyState?.currentKey : nil
        let label = DefenseWeakPhrases.displayLabel(
            playStyle: stage.playStyle,
            phraseTitle: phrase?.title ?? "",
            phraseIndex: phraseIndex,
            voicingKey: voicingKey,
            locale: locale
        )
        phraseLoopLogs.append(DefensePhraseLoopLogEntry(
            phraseId: phrase?.id ?? "",
            phraseIndex: phraseIndex,
            label: label,
            voicingKey: voicingKey,
            loopsTaken: currentPhraseLoopsTaken(),
            switched: switched
        ))
        currentPhraseLogged = true
    }

    /// 本編終了（クリア・エンドレス突入・ゲームオーバー）で周回ログを凍結し、苦手フレーズを確定する。
    private func freezeMainRunLoopLogs(lastPhraseSwitched: Bool = false) {
        guard !practiceMode, tutorialOptions == nil, !isWeakReview, !mainRunLoopLogsFrozen else { return }
        if stage.questionDrill != nil {
            finalizeQuestionAttempt()
            weakPhrases = DefenseWeakPhrases.buildWeakQuestions(pool: questionPool, stats: questionStats)
        } else {
            recordCurrentPhraseLoop(switched: lastPhraseSwitched)
            weakPhrases = DefenseWeakPhrases.buildWeakPhrases(logs: phraseLoopLogs, locale: locale)
        }
        mainRunLoopLogsFrozen = true
    }

    /// 周回ログを 1 回だけ fire-and-forget で保存する。失敗しても結果画面・復習をブロックしない。
    private func persistPhraseLoopLogsIfNeeded(result: String, commitTask: Task<String?, Never>?) {
        guard !practiceMode, tutorialOptions == nil, !isWeakReview, !loopLogsPersisted else { return }
        let payload = DefenseWeakPhrases.serializePayload(logs: phraseLoopLogs)
        guard !payload.isEmpty, let stageUUID = UUID(uuidString: stage.id) else { return }
        loopLogsPersisted = true
        let nodeId = playMapNodeId
        Task {
            var playRecordId: UUID?
            if let commitTask, let recordId = await commitTask.value {
                playRecordId = UUID(uuidString: recordId)
            }
            try? await SupabaseService.shared.recordDefensePhraseLoopLogs(
                stageId: stageUUID,
                nodeId: nodeId,
                playRecordId: playRecordId,
                result: result,
                phraseLogs: payload
            )
        }
    }

    private static func initialPhraseState(
        stage: DefenseStageDefinition
    ) -> (voicingKeyState: DefenseVoicingKeyState?, activePhrases: [DefensePhraseDefinition]) {
        if stage.questionDrill != nil { return (nil, []) }
        if DefenseVoicingKeys.isChordVoicingStage(stage),
           let mode = stage.voicingKeyMode,
           let startKey = stage.voicingStartKey {
            let keyState = DefenseVoicingKeys.createInitialKeyState(mode: mode, startKey: startKey)
            return (keyState, DefenseVoicingKeys.buildActivePhrases(stage: stage, keyState: keyState))
        }
        return (nil, stage.phrases)
    }

    /// New drill configuration is opt-in; old stages retain their original behavior.
    private func resetVoicingDrill() {
        guard !isWeakReview, tutorialOptions == nil, let drill = stage.voicingDrill,
              let template = stage.phrases.first else {
            voicingDrillState = nil
            return
        }
        let count = drill.mode == .keys ? (drill.keys?.count ?? 0) : template.chords.count
        guard count > 0 else {
            voicingDrillState = nil
            return
        }
        voicingDrillState = DefenseVoicingDrillState(config: drill, itemCount: count, practiceMode: practiceMode)
        applyVoicingDrillItem()
    }

    private func applyVoicingDrillItem() {
        guard let state = voicingDrillState, let drill = stage.voicingDrill,
              let template = stage.phrases.first else { return }
        if drill.mode == .keys, let keys = drill.keys, keys.indices.contains(state.currentItem) {
            let keyState = DefenseVoicingKeyState(mode: .order, keys: keys, index: state.currentItem)
            voicingKeyState = keyState
            activePhrases = DefenseVoicingKeys.buildActivePhrases(stage: stage, keyState: keyState)
        } else if drill.mode == .chords, template.chords.indices.contains(state.currentItem) {
            let source = template.chords[state.currentItem]
            let chord = SurvivalPhraseChord(
                id: source.id, orderIndex: source.orderIndex, chordName: source.chordName,
                measureNumber: 1, notes: source.notes
            )
            voicingKeyState = nil
            activePhrases = [DefensePhraseDefinition(
                id: template.id, orderIndex: template.orderIndex, title: chord.chordName,
                audioUrl: template.audioUrl, loopStartMeasure: template.loopStartMeasure,
                loopEndMeasure: template.loopEndMeasure, keyFifths: template.keyFifths,
                requiredCompletionCount: 1, chords: [chord]
            )]
        }
        pendingSwitchPhraseIndex = nil
        pendingCallResponseSwitch = nil
        judgeState = DefensePhraseJudge.createInitialState(phrases: activePhrases)
    }

    private func resetQuestions() {
        questionBag = nil
        // Review uses the exact original full pool indices, even if the live session sampled a subset.
        guard !isWeakReview else { return }
        questionPool = []
        questionStats = [:]
        guard tutorialOptions == nil, let drill = stage.questionDrill,
              let pool = DefenseQuestionPool.candidates(stage: stage),
              let bag = DefenseQuestionBag(poolSize: pool.count, sampleSize: drill.sampleSize, practiceMode: practiceMode)
        else { return }
        questionPool = pool
        questionBag = bag
        applyQuestion(carryPitchClass: nil)
    }

    private func applyQuestion(carryPitchClass: Int?) {
        guard let bag = questionBag else { return }
        loadQuestion(at: bag.currentIndex, carryPitchClass: carryPitchClass)
    }

    private func loadQuestion(at index: Int, carryPitchClass: Int?) {
        guard let question = questionPool[safe: index] else { return }
        questionStartedAt = runtime.elapsedSec
        voicingKeyState = nil
        activePhrases = [question]
        judgeState = DefensePhraseJudge.resetToPhraseIndex(
            0, phrases: activePhrases, lastAcceptedPitchClass: carryPitchClass
        )
    }

    private var shouldTrackQuestionAttempts: Bool {
        !practiceMode && !isWeakReview && tutorialOptions == nil && !mainRunLoopLogsFrozen
    }

    private func finalizeQuestionAttempt() {
        guard shouldTrackQuestionAttempts, let bag = questionBag else { return }
        let elapsed = max(0, runtime.elapsedSec - questionStartedAt)
        var stats = questionStats[bag.currentIndex] ?? DefenseWeakQuestionStats()
        stats.longestAttemptSeconds = max(stats.longestAttemptSeconds, elapsed)
        questionStats[bag.currentIndex] = stats
    }

    private func prepareStartAudio(speedRatio: Double) async -> Bool {
        if isSeparateTracksStage {
            if tutorialOptions == nil {
                let stageSnapshot = stage
                let ratioSnapshot = speedRatio
                do {
                    try await Task.detached(priority: .userInitiated) {
                        try await DefenseSeparateTracksAudio.shared.prepare(
                            stage: stageSnapshot,
                            speedRatio: ratioSnapshot
                        )
                    }.value
                } catch {
                    return false
                }
            }
        } else if isSharedProgressionStage {
            DefenseSharedProgressionAudio.shared.setPlaybackRate(Float(speedRatio))
            if tutorialOptions == nil {
                let stageSnapshot = stage
                let ratioSnapshot = speedRatio
                do {
                    try await Task.detached(priority: .userInitiated) {
                        try await DefenseSharedProgressionAudio.shared.prepare(
                            stage: stageSnapshot,
                            speedRatio: ratioSnapshot
                        )
                    }.value
                } catch {
                    return false
                }
            }
        } else {
            DefenseBackingAudio.shared.setTransportConfig(
                bpm: stage.bpm * speedRatio,
                beatsPerBar: stage.beatsPerBar
            )
            DefenseBackingAudio.shared.setPlaybackRate(Float(speedRatio))
            if tutorialOptions == nil {
                let generation = startGeneration
                let initialIndices = Set([progressionPhraseIndex, 0, 1])
                    .filter { stage.phrases.indices.contains($0) }
                    .sorted()
                let preloadUrls = DefensePhraseBacking.preloadUrls(for: stage, phraseIndices: initialIndices)
                let stageSnapshot = stage
                try? await Task.detached(priority: .userInitiated) {
                    try await DefenseBackingAudio.shared.preload(urls: preloadUrls)
                    try await DefenseBackingAudio.shared.preparePhraseBuffers(
                        stage: stageSnapshot,
                        phraseIndices: initialIndices
                    )
                }.value

                guard generation == startGeneration, !Task.isCancelled else { return false }

                let remainingIndices = stage.phrases.indices.filter { !initialIndices.contains($0) }
                if practiceMode, !remainingIndices.isEmpty {
                    let remainingUrls = DefensePhraseBacking.preloadUrls(
                        for: stageSnapshot,
                        phraseIndices: remainingIndices
                    )
                    backgroundPreloadTask?.cancel()
                    backgroundPreloadTask = Task.detached(priority: .utility) {
                        guard !Task.isCancelled else { return }
                        try? await DefenseBackingAudio.shared.preload(urls: remainingUrls)
                        guard !Task.isCancelled else { return }
                        try? await DefenseBackingAudio.shared.preparePhraseBuffers(
                            stage: stageSnapshot,
                            phraseIndices: remainingIndices
                        )
                    }
                }
            }
        }
        return true
    }

    private func startCountdown(generation: UInt64) {
        countdownTask?.cancel()
        phase = .countdown
        countdownSec = DefenseStartCountdown.displaySec(remaining: DefenseStartCountdown.durationSec)
        countdownTask = Task { @MainActor [weak self] in
            guard let self else { return }
            var remaining = DefenseStartCountdown.durationSec
            self.countdownSec = DefenseStartCountdown.displaySec(remaining: remaining)
            while remaining > 0 {
                let stepSec = self.countdownSec == 2
                    ? DefenseStartCountdown.firstStepSec
                    : DefenseStartCountdown.secondStepSec
                try? await Task.sleep(nanoseconds: UInt64(stepSec * 1_000_000_000))
                if Task.isCancelled || generation != self.startGeneration { return }
                await self.waitIfPaused()
                if Task.isCancelled || generation != self.startGeneration { return }
                remaining -= stepSec
                if remaining <= 0 {
                    break
                }
                self.countdownSec = DefenseStartCountdown.displaySec(remaining: remaining)
            }
            guard generation == self.startGeneration, !Task.isCancelled else { return }
            await self.beginPlay(generation: generation)
        }
    }

    private func waitIfPaused() async {
        guard isPaused, !Task.isCancelled else { return }
        await withCheckedContinuation { continuation in
            if !isPaused || Task.isCancelled {
                continuation.resume()
                return
            }
            pauseWaiters.append(continuation)
        }
    }

    private func resumePauseWaiters() {
        let waiters = pauseWaiters
        pauseWaiters.removeAll(keepingCapacity: false)
        waiters.forEach { $0.resume() }
    }

    private func beginPlay(generation: UInt64) async {
        guard generation == startGeneration, !Task.isCancelled else { return }
        let speedRatio = DefensePracticeSpeed.ratio(practiceSpeedPercent)
        if let tutorialConcertMidis, tutorialOptions != nil {
            if let urlString = DefenseTutorialConstants.audioUrl(forConcertMidis: tutorialConcertMidis),
               let url = URL(string: urlString) {
                do {
                    try await DefenseBackingAudio.shared.start(
                        firstUrl: url,
                        barCount: DefenseTutorialConstants.audioLoopBars
                    )
                } catch {
                    try? await DefenseBackingAudio.shared.startSynthesizedTutorial(concertMidis: tutorialConcertMidis)
                }
            } else {
                try? await DefenseBackingAudio.shared.startSynthesizedTutorial(concertMidis: tutorialConcertMidis)
            }
        } else if isSeparateTracksStage {
            DefenseSeparateTracksAudio.shared.start(initialPhraseIndex: judgeState.phraseIndex)
        } else if isSharedProgressionStage {
            DefenseSharedProgressionAudio.shared.start(initialPhraseIndex: judgeState.phraseIndex)
        } else {
            let startPhraseIndex = stage.phrases.indices.contains(judgeState.phraseIndex) ? judgeState.phraseIndex : 0
            if stage.questionDrill?.mode == .tension,
               let urlString = stage.audioUrl, let url = URL(string: urlString) {
                try? await DefenseBackingAudio.shared.start(firstUrl: url, barCount: stage.audioLoopBars ?? stage.phraseBars)
            } else if isWeakReview {
                if !DefenseBackingAudio.shared.restartPhraseFromBeginningIfCached(at: startPhraseIndex) {
                    try? await DefenseBackingAudio.shared.startPhrase(at: startPhraseIndex)
                }
            } else {
                try? await DefenseBackingAudio.shared.startPhrase(at: startPhraseIndex)
            }
            lastSwitchGeneration = DefenseBackingAudio.shared.didSwitchGeneration
            syncEffectiveProgressionChords(phraseIndex: startPhraseIndex)
        }
        guard generation == startGeneration, !Task.isCancelled else { return }
        if isSharedProgressionStage {
            DefenseSharedProgressionAudio.shared.setPlaybackRate(Float(speedRatio))
        } else if !isSeparateTracksStage {
            DefenseBackingAudio.shared.setPlaybackRate(Float(speedRatio))
        }
        runtime.elapsedSec = 0
        questionStartedAt = 0
        lastFrameTime = nil
        pendingCallResponseSwitch = nil
        lastCallResponsePhase = .call
        lastCallResponseLoopIndex = 0

        resetPhraseLoopCounters(startedAt: 0)

        let killClearTarget: Int
        if !practiceMode, !isWeakReview, tutorialOptions == nil, let drill = stage.questionDrill {
            killClearTarget = drill.targetKOs
        } else if !practiceMode, !isWeakReview, tutorialOptions == nil, usesCallResponseTierPath {
            killClearTarget = DefenseCallResponseCombat.clearTarget(
                stage: stage,
                phrases: activePhrases,
                difficulty: effectiveDifficulty
            ) ?? 0
        } else {
            killClearTarget = 0
        }
        runtime.targetEnemiesDefeated = killClearTarget
        runtime.enemiesDefeated = 0
        runtime.callResponseActive = callResponseConfig != nil && tutorialOptions == nil
        runtime.endlessPromptEnabled = usesCallResponseTierPath
            && !practiceMode
            && !isWeakReview
            && tutorialOptions == nil
        runtime.awaitingEndlessChoice = false
        runtime.endlessMode = false
        runtime.endlessElapsedSec = 0
        runtime.endlessSpeedMult = 1
        runtime.endlessSpawnMult = 1
        runtime.endlessHpMult = 1
        clearCommitStarted = false
        clearCommitTask = nil
        endlessFinalized = false
        stageClearStarRank = nil
        performanceRecordId = nil
        finishSummary = nil

        if callResponseConfig != nil {
            runtime.enemyBehavior = .dance
            runtime.callResponseCue = .listen
            runtime.danceBeatPhase = 0
            if tutorialOptions == nil {
                runtime.spawnTimerSec = effectiveDifficulty.spawnIntervalSec * 0.8
            }
        }
        if tutorialOptions != nil {
            DefenseGameLoop.spawnTutorialInitialEnemies(runtime: &runtime, difficulty: effectiveDifficulty)
        } else if callResponseConfig != nil {
            DefenseGameLoop.spawnCallResponseInitialEnemy(runtime: &runtime, difficulty: effectiveDifficulty)
        }
        phase = .playing
        PlayLaunchTiming.end("DefensePlay")
        #if DEBUG
        if QAHarness.isActive {
            if isWeakReview {
                if QAHarness.shared.autoCompleteWeakReview {
                    qaCompleteWeakReview()
                }
            } else {
                if QAHarness.shared.defenseWeakSeed, !practiceMode {
                    qaSeedWeakPhraseLoops()
                }
                if QAHarness.shared.autoClear {
                    qaForceClear()
                } else if QAHarness.shared.autoGameOver {
                    qaForceGameOver()
                }
            }
        }
        #endif

        if tutorialOptions == nil, !isSharedProgressionStage, !isSeparateTracksStage, backgroundPreloadTask == nil {
            let stageSnapshot = stage
            Task.detached(priority: .utility) {
                let indices = Array(stageSnapshot.phrases.indices)
                let urls = DefensePhraseBacking.preloadUrls(for: stageSnapshot, phraseIndices: indices)
                try? await DefenseBackingAudio.shared.preload(urls: urls)
                try? await DefenseBackingAudio.shared.preparePhraseBuffers(
                    stage: stageSnapshot,
                    phraseIndices: indices
                )
            }
        }
    }

    func stepPhrase(_ delta: Int) {
        guard practiceMode else { return }
        if var bag = questionBag {
            bag.stepPractice(delta)
            questionBag = bag
            applyQuestion(carryPitchClass: nil)
            return
        }
        if var drill = voicingDrillState {
            drill.stepPractice(delta)
            voicingDrillState = drill
            applyVoicingDrillItem()
            return
        }
        if isChordVoicingStage, let keyState = voicingKeyState {
            applyVoicingKeyState(DefenseVoicingKeys.stepKeyState(keyState, delta: delta))
            return
        }
        guard stage.phrases.count > 1 else { return }
        let currentIndex = judgeState.phraseIndex
        let nextIndex = (currentIndex + delta + stage.phrases.count) % stage.phrases.count
        pendingSwitchPhraseIndex = nil
        pendingCallResponseSwitch = nil
        lastCallResponsePhase = .call
        judgeState = DefensePhraseJudge.resetToPhraseIndex(
            nextIndex,
            phrases: activePhrases,
            lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
        )
        if isSeparateTracksStage {
            separateTracksRequestRevision += 1
            DefenseSeparateTracksAudio.shared.requestPhrase(
                at: nextIndex,
                requestRevision: separateTracksRequestRevision
            )
        } else if isSharedProgressionStage {
            let ratio = DefensePracticeSpeed.ratio(practiceSpeedPercent)
            Task {
                try? await DefenseSharedProgressionAudio.shared.prepare(stage: stage, speedRatio: ratio)
                sharedProgressionRequestRevision += 1
                DefenseSharedProgressionAudio.shared.requestPhrase(
                    at: nextIndex,
                    requestRevision: sharedProgressionRequestRevision
                )
            }
        } else {
            pendingSwitchPhraseIndex = nextIndex
            let forceNextBar = callResponseConfig != nil
            let cycleBars = callResponseConfig?.cycleBars
            let callBars = callResponseConfig?.callBars
            Task {
                var scheduledMs: Int64 = 0
                do {
                    scheduledMs = try await DefenseBackingAudio.shared.scheduleSwitchPhrase(
                        at: nextIndex,
                        forceNextBar: forceNextBar,
                        cycleBars: cycleBars,
                        callBars: callBars
                    )
                } catch {
                    scheduledMs = 0
                }
                if scheduledMs <= 0, pendingSwitchPhraseIndex == nextIndex {
                    pendingSwitchPhraseIndex = nil
                }
            }
        }
    }

    func stepSpeed(_ delta: Int) {
        let nextSpeed = DefensePracticeSpeed.stepped(practiceSpeedPercent, delta: delta)
        guard nextSpeed != practiceSpeedPercent else { return }
        if shouldTrackPhraseLoops, !currentPhraseLogged, phase == .playing, !isCallResponseBackingStage {
            phraseAccumulatedBars += currentPhraseSegmentBars()
            phraseStartedAtElapsedSec = runtime.elapsedSec
        }
        practiceSpeedPercent = nextSpeed
        let ratio = Float(DefensePracticeSpeed.ratio(nextSpeed))
        pendingSwitchPhraseIndex = nil
        pendingCallResponseSwitch = nil
        lastCallResponsePhase = .call
        let phraseIndex = judgeState.phraseIndex
        if isSeparateTracksStage {
            Task {
                await DefenseSeparateTracksAudio.shared.requestTempo(speedPercent: nextSpeed)
            }
        } else if isSharedProgressionStage {
            DefenseSharedProgressionAudio.shared.setPlaybackRate(ratio)
            Task {
                try? await DefenseSharedProgressionAudio.shared.prepare(
                    stage: stage,
                    speedRatio: DefensePracticeSpeed.ratio(nextSpeed)
                )
                DefenseSharedProgressionAudio.shared.restartFromProgressionStart(
                    phraseIndex: phraseIndex,
                    speedRatio: DefensePracticeSpeed.ratio(nextSpeed)
                )
            }
        } else {
            DefenseBackingAudio.shared.invalidatePendingSwitch()
            DefenseBackingAudio.shared.setPlaybackRate(ratio)
            DefenseBackingAudio.shared.setTransportConfig(
                bpm: stage.bpm * DefensePracticeSpeed.ratio(nextSpeed),
                beatsPerBar: stage.beatsPerBar
            )
            Task {
                do {
                    try await DefenseBackingAudio.shared.startPhrase(at: phraseIndex)
                    syncEffectiveProgressionChords(phraseIndex: phraseIndex)
                } catch { return }
            }
        }
    }

    func stop() {
        startGeneration += 1
        preparedAudioPracticeMode = nil
        countdownTask?.cancel()
        countdownTask = nil
        backgroundPreloadTask?.cancel()
        backgroundPreloadTask = nil
        resumePauseWaiters()
        midiSubscriptionHolder.cancel()
        midiHeldKeys.removeAll()
        DefenseBackingAudio.shared.stop()
        DefenseSharedProgressionAudio.shared.stop()
        DefenseSeparateTracksAudio.shared.stop()
        SurvivalGameAudio.shared.stop()
    }

    func setSharedProgressionPaused(_ paused: Bool) {
        if isSeparateTracksStage {
            if paused {
                DefenseSeparateTracksAudio.shared.pauseProgression()
            } else {
                DefenseSeparateTracksAudio.shared.resumeProgression()
            }
            return
        }
        guard isSharedProgressionStage else { return }
        if paused {
            DefenseSharedProgressionAudio.shared.pauseProgression()
        } else {
            DefenseSharedProgressionAudio.shared.resumeProgression()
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
                    self.handleNoteOn(
                        pitchClass: ((note % 12) + 12) % 12,
                        sequential: false,
                        inputTimeMs: CACurrentMediaTime() * 1000
                    )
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

    func handleNoteOn(pitchClass: Int, sequential: Bool = false, inputTimeMs: Double? = nil) {
        guard phase == .playing, !isPaused, runtime.result == .playing, !runtime.awaitingEndlessChoice else { return }
        let isCallResponseBacking = callResponseConfig != nil
            && !isSharedProgressionStage
            && !isSeparateTracksStage
        if let crConfig = callResponseConfig, isCallResponseBacking {
            syncBackingAudioSwitchState()
            let elapsed = DefenseBackingAudio.shared.elapsedFromTransportStart() ?? runtime.elapsedSec
            let barSec = DefenseBackingAudio.shared.currentBarSec()
            let snap = DefenseCallResponse.resolve(
                config: crConfig,
                elapsedFromPhraseStartSec: elapsed,
                barSec: barSec,
                beatsPerBar: stage.beatsPerBar,
                transitionWaitUntilElapsedSec: nil,
                forceTransitionWait: pendingCallResponseSwitch != nil
            )
            guard snap.judgeActive else { return }
        }
        let normalizedPc = ((pitchClass % 12) + 12) % 12
        if sequential,
           NoteInputManager.shared.isVoiceInputActive,
           DefensePhraseJudge.isWaitingForSamePitchRepeat(state: judgeState, sequential: true) {
            let speedRatio = DefensePracticeSpeed.ratio(practiceSpeedPercent)
            let effectiveBpm = stage.bpm > 0 ? stage.bpm * speedRatio : 60
            let minMs = SamePitchRepeatGate.minIntervalMsForEighthNote(bpm: effectiveBpm)
            let inputMs = inputTimeMs ?? (CACurrentMediaTime() * 1000)
            if SamePitchRepeatGate.isTooSoon(
                inputPitchClass: normalizedPc,
                lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass,
                lastAcceptedAtMs: lastVoiceAcceptedAtMs,
                inputTimeMs: inputMs,
                minIntervalMs: minMs
            ) {
                return
            }
        }
        let preserveClearedStateOnPendingSwitch = isCallResponseBacking
            && !practiceMode
            && tutorialOptions == nil
        #if DEBUG
        if QAHarness.isActive {
            qaNoteInputCount += 1
        }
        #endif
        let ordered = stage.answerLayout.map { $0 == .horizontalOrdered } ?? sequential
        let evaluation = DefensePhraseJudge.evaluateNoteOn(
            state: judgeState,
            stageRequiredCompletionCount: stage.requiredCompletionCount,
            pitchClass: normalizedPc,
            sequential: ordered,
            attackTrigger: stage.attackTrigger,
            autoAdvance: tutorialOptions?.autoAdvancePhrase ?? !practiceMode,
            playStyle: stage.playStyle,
            playRootOnChordChange: stage.questionDrill?.mode == .tension ? false : stage.playRootOnChordChange,
            preserveClearedStateOnPendingSwitch: preserveClearedStateOnPendingSwitch,
            attackOnWholeMeasure: stage.answerLayout != nil
        )
        if let bag = questionBag, shouldTrackQuestionAttempts {
            if evaluation.wasWrongAttempt {
                questionStats[bag.currentIndex, default: DefenseWeakQuestionStats()].misses += 1
            }
            if evaluation.measureCompleted { finalizeQuestionAttempt() }
        }
        if evaluation.nextState != judgeState {
            judgeState = evaluation.nextState
            if sequential, NoteInputManager.shared.isVoiceInputActive {
                lastVoiceAcceptedAtMs = inputTimeMs ?? (CACurrentMediaTime() * 1000)
            }
        }
        if isWeakReview, stage.questionDrill != nil {
            if evaluation.measureCompleted, let next = advanceWeakReviewCursor() {
                loadQuestion(at: next, carryPitchClass: normalizedPc)
            }
            return
        }
        if evaluation.attack {
            let speedRatio = DefensePracticeSpeed.ratio(practiceSpeedPercent)
            let effectiveBpm = stage.bpm > 0 ? stage.bpm * speedRatio : 60
            let guardPoseSec = 60 / effectiveBpm
            _ = DefenseGameLoop.performSlash(
                runtime: &runtime,
                guardPoseSec: guardPoseSec,
                difficulty: effectiveDifficulty
            )
        }
        if let rootMidi = evaluation.playRootMidi {
            SurvivalGameAudio.shared.playSynthBassRoot(midi: rootMidi)
        }
        if evaluation.measureCompleted, stage.attackTrigger == .note, !isChordVoicingStage {
            _ = DefenseGameLoop.chargeSp(runtime: &runtime)
        }
        if runtime.awaitingEndlessChoice || runtime.result == .clear {
            freezeMainRunLoopLogs(lastPhraseSwitched: evaluation.pendingSwitch)
        }
        if var bag = questionBag, !practiceMode {
            if evaluation.measureCompleted, !runtime.awaitingEndlessChoice, runtime.result == .playing {
                bag.advance()
                questionBag = bag
                applyQuestion(carryPitchClass: normalizedPc)
            }
            return
        }
        if runtime.awaitingEndlessChoice {
            if !practiceMode, evaluation.pendingSwitch {
                if isChordVoicingStage, let keyState = voicingKeyState {
                    applyVoicingKeyState(DefenseVoicingKeys.advanceKeyState(keyState))
                    return
                }
                let nextIndex = DefensePhraseJudge.nextPhraseIndex(
                    phrases: stage.phrases,
                    current: judgeState.phraseIndex
                )
                judgeState = DefensePhraseJudge.resetToPhraseIndex(
                    nextIndex,
                    phrases: activePhrases,
                    lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                )
            }
            if isCallResponseBacking {
                pendingSwitchPhraseIndex = nil
                pendingCallResponseSwitch = nil
                DefenseBackingAudio.shared.invalidatePendingSwitch()
            }
            return
        }
        if !practiceMode, !isWeakReview, var drill = voicingDrillState {
            guard runtime.result == .playing, evaluation.phraseCompleted, evaluation.pendingSwitch else { return }
            let finished = drill.completeCurrent()
            if finished && !runtime.endlessMode {
                voicingDrillState = drill
                freezeMainRunLoopLogs(lastPhraseSwitched: true)
                if usesCallResponseTierPath {
                    runtime.awaitingEndlessChoice = true
                } else {
                    runtime.result = .clear
                }
                return
            }
            if finished {
                drill.completedRounds = 0
                drill.bag.shuffle()
                drill.index = 0
            }
            voicingDrillState = drill
            recordCurrentPhraseLoop(switched: true)
            applyVoicingDrillItem()
            resetPhraseLoopCounters(startedAt: runtime.elapsedSec)
            return
        }
        if !practiceMode, evaluation.pendingSwitch {
            let weakNextIndex: Int?
            if isWeakReview {
                if !isSharedProgressionStage, !isSeparateTracksStage, !isChordVoicingStage,
                   pendingSwitchPhraseIndex != nil || pendingCallResponseSwitch != nil {
                    return
                }
                guard let next = advanceWeakReviewCursor() else { return }
                weakNextIndex = next
            } else {
                weakNextIndex = nil
                recordCurrentPhraseLoop(switched: true)
            }
            if isChordVoicingStage, let keyState = voicingKeyState {
                applyVoicingKeyState(DefenseVoicingKeys.advanceKeyState(keyState))
                resetPhraseLoopCounters(startedAt: runtime.elapsedSec)
                return
            }
            let nextIndex = weakNextIndex ?? DefensePhraseJudge.nextPhraseIndex(
                phrases: stage.phrases,
                current: judgeState.phraseIndex
            )
            if isSharedProgressionStage || isSeparateTracksStage {
                resetPhraseLoopCounters(startedAt: runtime.elapsedSec)
            }
            if isCallResponseBacking, let crConfig = callResponseConfig {
                guard pendingCallResponseSwitch == nil, pendingSwitchPhraseIndex == nil else { return }
                runtime.enemyBehavior = .pause
                runtime.callResponseCue = nil
                pendingSwitchPhraseIndex = nextIndex
                if let switchAtHostSec = DefenseBackingAudio.shared.scheduleSwitchPhraseIfCached(
                    at: nextIndex,
                    forceNextBar: true,
                    cycleBars: crConfig.cycleBars,
                    callBars: crConfig.callBars
                ), switchAtHostSec > 0 {
                    pendingCallResponseSwitch = DefenseCallResponse.beginPendingSwitch(
                        targetPhraseIndex: nextIndex,
                        switchAtHostSec: switchAtHostSec,
                        audioSwitched: false
                    )
                    return
                }
                pendingCallResponseSwitch = DefenseCallResponse.beginPendingSwitch(
                    targetPhraseIndex: nextIndex,
                    switchAtHostSec: nil,
                    audioSwitched: false
                )
                let generation = startGeneration
                Task { [weak self] in
                    guard let self else { return }
                    let scheduledSec = (try? await DefenseBackingAudio.shared.scheduleSwitchPhraseSec(
                        at: nextIndex,
                        forceNextBar: true,
                        cycleBars: crConfig.cycleBars,
                        callBars: crConfig.callBars
                    )) ?? nil
                    guard generation == self.startGeneration else { return }
                    guard self.pendingCallResponseSwitch?.targetPhraseIndex == nextIndex else { return }
                    if let scheduledSec, scheduledSec > 0 {
                        self.pendingCallResponseSwitch = DefenseCallResponse.schedulePendingSwitch(
                            self.pendingCallResponseSwitch,
                            targetPhraseIndex: nextIndex,
                            switchAtHostSec: scheduledSec
                        )
                    } else {
                        self.pendingCallResponseSwitch = nil
                        if self.pendingSwitchPhraseIndex == nextIndex {
                            self.pendingSwitchPhraseIndex = nil
                        }
                        self.judgeState = DefensePhraseJudge.resetToPhraseIndex(
                            self.judgeState.phraseIndex,
                            phrases: self.activePhrases,
                            lastAcceptedPitchClass: self.judgeState.lastAcceptedPitchClass
                        )
                    }
                }
                return
            }
            if isSeparateTracksStage {
                judgeState = DefensePhraseJudge.resetToPhraseIndex(
                    nextIndex,
                    phrases: activePhrases,
                    lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                )
                separateTracksRequestRevision += 1
                DefenseSeparateTracksAudio.shared.requestPhrase(
                    at: nextIndex,
                    requestRevision: separateTracksRequestRevision
                )
            } else if isSharedProgressionStage {
                judgeState = DefensePhraseJudge.resetToPhraseIndex(
                    nextIndex,
                    phrases: activePhrases,
                    lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                )
                sharedProgressionRequestRevision += 1
                DefenseSharedProgressionAudio.shared.requestPhrase(
                    at: nextIndex,
                    requestRevision: sharedProgressionRequestRevision
                )
            } else if pendingSwitchPhraseIndex == nil {
                pendingSwitchPhraseIndex = nextIndex
                judgeState = DefensePhraseJudge.resetToPhraseIndex(
                    nextIndex,
                    phrases: activePhrases,
                    lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                )
                Task {
                    var scheduledMs: Int64 = 0
                    do {
                        scheduledMs = try await DefenseBackingAudio.shared.scheduleSwitchPhrase(at: nextIndex)
                    } catch {
                        scheduledMs = 0
                    }
                    if scheduledMs <= 0, pendingSwitchPhraseIndex == nextIndex {
                        pendingSwitchPhraseIndex = nil
                    }
                }
            }
        }
    }

    /// SpriteKit の `update` から毎フレーム呼ばれる。React 相当の publish は値変化時のみ。
    func advanceFrame(currentTime: TimeInterval) {
        if isPaused {
            lastFrameTime = currentTime
            return
        }
        guard phase == .playing, runtime.result == .playing else { return }
        let dt: TimeInterval
        if let last = lastFrameTime {
            dt = min(0.05, currentTime - last)
        } else {
            dt = 0
        }
        lastFrameTime = currentTime

        if !isSharedProgressionStage && !isSeparateTracksStage {
            syncBackingAudioSwitchState()
        }

        if let crConfig = callResponseConfig, !isSharedProgressionStage, !isSeparateTracksStage, !runtime.awaitingEndlessChoice {
            syncCallResponseRuntime(config: crConfig, deltaTime: dt)
        } else if runtime.endlessMode, !runtime.awaitingEndlessChoice {
            runtime.endlessElapsedSec += dt
            let accel: DefenseCallResponseTier.EndlessAccel
            if let cap = endlessAccelCap {
                accel = DefenseCallResponseTier.endlessAccel(elapsedSec: runtime.endlessElapsedSec, cap: cap)
            } else {
                accel = DefenseCallResponseTier.endlessAccel(elapsedSec: runtime.endlessElapsedSec)
            }
            runtime.endlessSpeedMult = accel.speedMult
            runtime.endlessSpawnMult = accel.spawnMult
            runtime.endlessHpMult = accel.hpMult
        }

        if !runtime.awaitingEndlessChoice {
            DefenseGameLoop.tick(runtime: &runtime, difficulty: effectiveDifficulty, deltaTime: dt)
        }

        let elapsedInt = Int(runtime.elapsedSec)
        if runtime.awaitingEndlessChoice, !clearCommitStarted, !practiceMode, usesCallResponseTierPath {
            clearCommitStarted = true
            let starRank = DefenseCallResponseTier.starRank(
                playerHp: runtime.playerHp,
                playerMaxHp: runtime.playerMaxHp
            )
            stageClearStarRank = starRank
            if callResponseConfig != nil, !isSharedProgressionStage, !isSeparateTracksStage {
                if let pending = pendingCallResponseSwitch {
                    judgeState = DefensePhraseJudge.resetToPhraseIndex(
                        pending.targetPhraseIndex,
                        phrases: activePhrases,
                        lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                    )
                }
                pendingSwitchPhraseIndex = nil
                pendingCallResponseSwitch = nil
                DefenseBackingAudio.shared.invalidatePendingSwitch()
            }
            pauseAllBackingAudio()
            freezeMainRunLoopLogs()
            let surviveSecAtClear = Int(runtime.elapsedSec.rounded(.down))
            let enemiesAtClear = runtime.enemiesDefeated
            let clearRunGeneration = runGeneration
            clearCommitTask = Task { [weak self] () -> String? in
                guard let self else { return nil }
                return await self.recordPerformanceClearV2(
                    starRank: starRank,
                    surviveSec: surviveSecAtClear,
                    enemiesDefeated: enemiesAtClear,
                    runGeneration: clearRunGeneration
                )
            }
            persistPhraseLoopLogsIfNeeded(result: "clear", commitTask: clearCommitTask)
        }

        let nextHud = DefenseHudState(
            playerHp: runtime.playerHp,
            playerMaxHp: runtime.playerMaxHp,
            remainSec: max(0, Int((runtime.surviveSeconds - runtime.elapsedSec).rounded(.up))),
            enemiesDefeated: runtime.enemiesDefeated,
            targetEnemiesDefeated: !practiceMode && !runtime.coverageClearOnly ? runtime.targetEnemiesDefeated : 0,
            wave: practiceMode ? 0 : runtime.waveIndex + 1,
            elapsedInt: elapsedInt,
            result: runtime.result,
            endlessMode: runtime.endlessMode,
            awaitingEndlessChoice: runtime.awaitingEndlessChoice,
            weakReviewRemaining: weakReviewRemainingCount,
            weakReviewTotal: isWeakReview ? activeWeakReviewQueue?.items.count : nil
        )
        if nextHud != hud {
            hud = nextHud
        }

        if DefenseProgressionTimeline.shouldSyncProgressionHud(
            isChordVoicingStage: isChordVoicingStage,
            progressionChordCount: effectiveProgressionChords.count
        ), phase == .playing {
            let phrase = stage.phrases[safe: progressionPhraseIndex]
            let phraseLoopBars: Int = {
                guard let phrase else { return max(1, stage.phraseBars) }
                if let start = phrase.loopStartMeasure, let end = phrase.loopEndMeasure {
                    return max(1, end - start + 1)
                }
                return max(1, phrase.chords.count, stage.phraseBars)
            }()
            let formBarCount = DefenseProgressionTimeline.resolveFormBarCount(
                progressionBars: usesProgressionHud ? stage.progressionBars : nil,
                phraseLoopBarCount: phraseLoopBars
            )
            let beatInForm: Double?
            if isSeparateTracksStage {
                beatInForm = DefenseSeparateTracksAudio.shared.beatInForm()
            } else if isSharedProgressionStage {
                beatInForm = DefenseSharedProgressionAudio.shared.beatInForm()
            } else {
                beatInForm = DefenseBackingAudio.shared.beatInLoop()
            }
            let nextActive = DefenseProgressionTimeline.resolveActiveIndex(
                chords: effectiveProgressionChords,
                beatInForm: beatInForm,
                formBarCount: formBarCount,
                beatsPerBar: stage.beatsPerBar
            )
            if nextActive != progressionActiveIndex {
                progressionActiveIndex = nextActive
            }
        }

        if runtime.result != .playing, !resultHandled {
            resultHandled = true
            if isWeakReview { return }
            handleResult()
        }
    }

    private func preloadNextPhraseAudio(after phraseIndex: Int) {
        let preloadIndex: Int
        if isWeakReview {
            guard let queued = activeWeakReviewQueue?.items[safe: weakReviewCursor + 1]?.phraseIndex else { return }
            preloadIndex = queued
        } else {
            preloadIndex = DefensePhraseJudge.nextPhraseIndex(
                phrases: stage.phrases,
                current: phraseIndex
            )
        }
        let preloadUrls = DefensePhraseBacking.preloadUrls(for: stage, phraseIndices: [preloadIndex])
        guard !preloadUrls.isEmpty else { return }
        let stageSnapshot = stage
        Task {
            try? await DefenseBackingAudio.shared.preload(urls: preloadUrls)
            try? await DefenseBackingAudio.shared.preparePhraseBuffers(
                stage: stageSnapshot,
                phraseIndices: [preloadIndex]
            )
        }
    }

    private func syncBackingAudioSwitchState() {
        let switchGen = DefenseBackingAudio.shared.didSwitchGeneration
        if switchGen != lastSwitchGeneration {
            let switchedToIndex = DefenseBackingAudio.shared.audiblePhraseIndex
            lastSwitchGeneration = switchGen
            if pendingCallResponseSwitch != nil {
                pendingCallResponseSwitch = DefenseCallResponse.markAudioSwitched(
                    pendingCallResponseSwitch,
                    switchedPhraseIndex: switchedToIndex,
                    fallbackSwitchAtHostSec: DefenseBackingAudio.shared.lastSwitchAtHostSec
                )
            } else {
                if pendingSwitchPhraseIndex == switchedToIndex {
                    pendingSwitchPhraseIndex = nil
                }
                if currentPhraseLogged {
                    resetPhraseLoopCounters(startedAt: runtime.elapsedSec)
                }
                lastCallResponseLoopIndex = 0
                lastCallResponsePhase = .call
                syncEffectiveProgressionChords(phraseIndex: switchedToIndex)
                preloadNextPhraseAudio(after: switchedToIndex)
            }
        }

        if let pending = pendingCallResponseSwitch,
           DefenseCallResponse.shouldCommitPendingSwitch(
            pending,
            outputTime: DefenseBackingAudio.shared.currentOutputTime()
           ) {
            let targetIndex = pending.targetPhraseIndex
            pendingCallResponseSwitch = nil
            if pendingSwitchPhraseIndex == targetIndex {
                pendingSwitchPhraseIndex = nil
            }
            judgeState = DefensePhraseJudge.resetToPhraseIndex(
                targetIndex,
                phrases: activePhrases,
                lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
            )
            lastCallResponseLoopIndex = 0
            lastCallResponsePhase = .call
            resetPhraseLoopCounters(startedAt: runtime.elapsedSec)
            syncEffectiveProgressionChords(phraseIndex: targetIndex)
            preloadNextPhraseAudio(after: targetIndex)
        }
    }

    private func syncCallResponseRuntime(config: DefenseCallResponseConfig, deltaTime: TimeInterval) {
        let barSec = DefenseBackingAudio.shared.currentBarSec()
        let audibleElapsed = DefenseBackingAudio.shared.elapsedFromTransportStart()
        let elapsed = audibleElapsed ?? runtime.elapsedSec
        if let pending = pendingCallResponseSwitch,
           judgeState.pendingSwitch,
           judgeState.phraseIndex != pending.targetPhraseIndex {
            let raw = DefenseCallResponse.resolve(
                config: config,
                elapsedFromPhraseStartSec: elapsed,
                barSec: barSec,
                beatsPerBar: stage.beatsPerBar,
                transitionWaitUntilElapsedSec: nil,
                forceTransitionWait: false
            )
            if raw.phase == .call {
                judgeState = DefensePhraseJudge.resetToPhraseIndex(
                    pending.targetPhraseIndex,
                    phrases: activePhrases,
                    lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                )
                syncEffectiveProgressionChords(phraseIndex: pending.targetPhraseIndex)
            }
        }
        let snapshot = DefenseCallResponse.resolve(
            config: config,
            elapsedFromPhraseStartSec: elapsed,
            barSec: barSec,
            beatsPerBar: stage.beatsPerBar,
            transitionWaitUntilElapsedSec: nil,
            forceTransitionWait: pendingCallResponseSwitch != nil
        )
        runtime.enemyBehavior = snapshot.enemyBehavior
        runtime.callResponseCue = snapshot.cue
        let presentation = DefenseCallResponse.presentation(
            snapshot: snapshot,
            config: config,
            audibleElapsedSec: audibleElapsed,
            barSec: barSec,
            beatsPerBar: stage.beatsPerBar
        )
        if presentation != callResponsePresentation {
            callResponsePresentation = presentation
        }
        runtime.danceBeatPhase = snapshot.danceBeatPhase

        if snapshot.loopIndex > lastCallResponseLoopIndex,
           !judgeState.pendingSwitch,
           pendingCallResponseSwitch == nil {
            let reset = DefensePhraseJudge.resetProgressForNextCycle(judgeState)
            if reset != judgeState {
                judgeState = reset
            }
            lastCallResponseLoopIndex = snapshot.loopIndex
            if !currentPhraseLogged {
                currentCallResponseMaxLoops = max(currentCallResponseMaxLoops, snapshot.loopIndex + 1)
            }
        }
        lastCallResponsePhase = snapshot.phase

        if runtime.endlessMode {
            let inResponse = callResponseConfig == nil || snapshot.phase == .response
            if inResponse {
                runtime.endlessElapsedSec += deltaTime
                let accel: DefenseCallResponseTier.EndlessAccel
                if let cap = endlessAccelCap {
                    accel = DefenseCallResponseTier.endlessAccel(elapsedSec: runtime.endlessElapsedSec, cap: cap)
                } else {
                    accel = DefenseCallResponseTier.endlessAccel(elapsedSec: runtime.endlessElapsedSec)
                }
                runtime.endlessSpeedMult = accel.speedMult
                runtime.endlessSpawnMult = accel.spawnMult
                runtime.endlessHpMult = accel.hpMult
            }
        }
    }

    private func pauseAllBackingAudio() {
        if isSeparateTracksStage {
            DefenseSeparateTracksAudio.shared.pauseProgression()
        } else if isSharedProgressionStage {
            DefenseSharedProgressionAudio.shared.pauseProgression()
        } else {
            DefenseBackingAudio.shared.pausePlayback()
        }
    }

    private func resumeAllBackingAudio() {
        if isSeparateTracksStage {
            DefenseSeparateTracksAudio.shared.resumeProgression()
        } else if isSharedProgressionStage {
            DefenseSharedProgressionAudio.shared.resumeProgression()
        } else {
            let pauseDeltaHostSec = DefenseBackingAudio.shared.resumePlayback()
            if var pending = pendingCallResponseSwitch {
                if let resumedSwitchAt = DefenseBackingAudio.shared.pendingSwitchAtHostSec {
                    pending.switchAtHostSec = resumedSwitchAt
                    pendingCallResponseSwitch = pending
                } else if !pending.audioSwitched, pending.switchAtHostSec != nil {
                    pendingCallResponseSwitch = nil
                    if pendingSwitchPhraseIndex == pending.targetPhraseIndex {
                        pendingSwitchPhraseIndex = nil
                    }
                    let audibleIndex = DefenseBackingAudio.shared.audiblePhraseIndex
                    judgeState = DefensePhraseJudge.resetToPhraseIndex(
                        audibleIndex,
                        phrases: activePhrases,
                        lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                    )
                } else if pauseDeltaHostSec > 0, let waitHostSec = pending.switchAtHostSec {
                    pending.switchAtHostSec = DefenseTransport.shiftHostDeadline(
                        deadline: waitHostSec,
                        pauseDeltaHostSec: pauseDeltaHostSec
                    )
                    pendingCallResponseSwitch = pending
                }
            }
        }
    }

    func respondToEndlessChoice(continueEndless: Bool) {
        guard runtime.awaitingEndlessChoice, !practiceMode, usesCallResponseTierPath else { return }
        runtime.awaitingEndlessChoice = false
        if continueEndless {
            runtime.endlessMode = true
            runtime.waveIndex = DefenseCallResponseCombat.endlessWaveIndex
            runtime.waveSpawnCount = 0
            runtime.endlessElapsedSec = 0
            if var bag = questionBag {
                bag.advance()
                questionBag = bag
                applyQuestion(carryPitchClass: judgeState.lastAcceptedPitchClass)
            }
            if stage.voicingDrill != nil {
                resetVoicingDrill()
                resetPhraseLoopCounters(startedAt: runtime.elapsedSec)
            }
            if callResponseConfig != nil, !isSharedProgressionStage, !isSeparateTracksStage {
                if judgeState.pendingSwitch {
                    let nextIndex = DefensePhraseJudge.nextPhraseIndex(
                        phrases: stage.phrases,
                        current: judgeState.phraseIndex
                    )
                    judgeState = DefensePhraseJudge.resetToPhraseIndex(
                        nextIndex,
                        phrases: activePhrases,
                        lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
                    )
                } else {
                    let reset = DefensePhraseJudge.resetProgressForNextCycle(judgeState)
                    if reset != judgeState {
                        judgeState = reset
                    }
                }
                let targetPhraseIndex = judgeState.phraseIndex
                pendingSwitchPhraseIndex = nil
                pendingCallResponseSwitch = nil
                lastCallResponsePhase = .call
                lastCallResponseLoopIndex = 0
                runtime.enemyBehavior = .dance
                runtime.callResponseCue = .listen
                runtime.danceBeatPhase = 0
                syncEffectiveProgressionChords(phraseIndex: targetPhraseIndex)

                let startedSync = DefenseBackingAudio.shared.restartPhraseFromBeginningIfCached(at: targetPhraseIndex)
                lastSwitchGeneration = DefenseBackingAudio.shared.didSwitchGeneration
                if !startedSync {
                    let generation = startGeneration
                    Task { [weak self] in
                        guard let self else { return }
                        try? await DefenseBackingAudio.shared.startPhrase(at: targetPhraseIndex)
                        guard generation == self.startGeneration else { return }
                        self.lastSwitchGeneration = DefenseBackingAudio.shared.didSwitchGeneration
                        self.syncEffectiveProgressionChords(phraseIndex: targetPhraseIndex)
                    }
                }
                let preloadIndex = DefensePhraseJudge.nextPhraseIndex(
                    phrases: stage.phrases,
                    current: targetPhraseIndex
                )
                let preloadUrls = DefensePhraseBacking.preloadUrls(for: stage, phraseIndices: [preloadIndex])
                if !preloadUrls.isEmpty {
                    Task {
                        try? await DefenseBackingAudio.shared.preload(urls: preloadUrls)
                    }
                }
            } else {
                resumeAllBackingAudio()
            }
        } else {
            runtime.result = .clear
            hud.awaitingEndlessChoice = false
            hud.result = .clear
            if !resultHandled {
                resultHandled = true
                handleResult()
            }
        }
    }

    private func recordPerformanceClearV2(
        starRank: Int,
        surviveSec: Int,
        enemiesDefeated: Int,
        runGeneration capturedRunGeneration: UInt64
    ) async -> String? {
        guard usesCallResponseTierPath else { return nil }
        if let nodeId = playMapNodeId {
            guard let result = try? await SupabaseService.shared.recordDefenseClearV2(
                nodeId: nodeId,
                stageId: stage.id,
                starRank: starRank,
                surviveSec: surviveSec,
                enemiesDefeated: enemiesDefeated
            ) else { return nil }
            if capturedRunGeneration == runGeneration {
                performanceRecordId = result.recordId
            }
            return result.recordId
        }
        guard let lessonContext,
              let stageUUID = UUID(uuidString: stage.id)
        else { return nil }
        let result = try? await SupabaseService.shared.recordDefenseStageClearV2(
            stageId: stageUUID,
            starRank: starRank,
            surviveSec: surviveSec,
            enemiesDefeated: enemiesDefeated
        )
        if let result, capturedRunGeneration == runGeneration {
            performanceRecordId = result.recordId
        }
        _ = try? await SupabaseService.shared.recordAssignmentProgress(
            target: lessonContext.target,
            rank: "S",
            clearConditions: lessonContext.clearConditions
        )
        return result?.recordId
    }

    private func finalizeEndlessIfNeeded(
        enemiesDefeated: Int,
        surviveSec: Int,
        capturedRecordId: String?,
        commitTask: Task<String?, Never>?
    ) async -> Bool {
        let recordId: String?
        if let existing = capturedRecordId {
            recordId = existing
        } else if let commitTask {
            recordId = await commitTask.value
        } else {
            recordId = nil
        }
        guard let recordId else { return false }
        let res = try? await SupabaseService.shared.finalizeDefenseEndlessRecord(
            recordId: recordId,
            enemiesDefeated: enemiesDefeated,
            surviveSec: surviveSec
        )
        return res?.improvedEndlessBest ?? false
    }

    private func applyVoicingKeyState(_ keyState: DefenseVoicingKeyState) {
        voicingKeyState = keyState
        activePhrases = DefenseVoicingKeys.buildActivePhrases(stage: stage, keyState: keyState)
        pendingSwitchPhraseIndex = nil
        pendingCallResponseSwitch = nil
        judgeState = DefensePhraseJudge.createInitialState(phrases: activePhrases)
    }

    private func handleResult() {
        guard !isWeakReview else { return }
        let finalResult = runtime.result
        freezeMainRunLoopLogs()
        persistPhraseLoopLogsIfNeeded(
            result: finalResult == .clear ? "clear" : "gameover",
            commitTask: nil
        )
        let surviveSec = Int(runtime.elapsedSec.rounded(.down))
        let enemiesDefeated = runtime.enemiesDefeated
        let targetEnemies = runtime.targetEnemiesDefeated
        let playerHp = runtime.playerHp
        let enteredEndless = runtime.endlessMode
        let starRank = stageClearStarRank
        let stageId = stage.id
        let lessonContext = lessonContext
        let practice = practiceMode
        let commitTask = clearCommitTask
        let capturedRecordId = performanceRecordId
        let shouldFinalizeEndless = enteredEndless && finalResult == .gameOver && !endlessFinalized
        if shouldFinalizeEndless {
            endlessFinalized = true
        }
        let resultRunGeneration = runGeneration
        if tutorialOptions == nil {
            pauseAllBackingAudio()
        }
        Task {
            var improvedEndlessBest = false
            if shouldFinalizeEndless {
                improvedEndlessBest = await finalizeEndlessIfNeeded(
                    enemiesDefeated: enemiesDefeated,
                    surviveSec: surviveSec,
                    capturedRecordId: capturedRecordId,
                    commitTask: commitTask
                )
            }
            if finalResult == .clear, !practice {
                if usesCallResponseTierPath {
                    _ = await commitTask?.value
                } else {
                    if let userId = try? await SupabaseService.shared.currentUserId() {
                        _ = try? await SupabaseService.shared.upsertDefenseStageClear(
                            userId: userId,
                            stageId: stageId,
                            surviveSec: surviveSec,
                            enemiesDefeated: enemiesDefeated
                        )
                    }
                    if let lessonContext {
                        _ = try? await SupabaseService.shared.recordAssignmentProgress(
                            target: lessonContext.target,
                            rank: "S",
                            clearConditions: lessonContext.clearConditions
                        )
                    }
                }
            } else if finalResult == .gameOver, !enteredEndless, !practice, let lessonContext {
                Task {
                    await SupabaseService.shared.recordAssignmentAttempt(
                        target: lessonContext.target,
                        taskType: "defense",
                        outcome: .gameOver,
                        score: enemiesDefeated,
                        metrics: [
                            "survive_sec": .int(surviveSec),
                            "enemies_defeated": .int(enemiesDefeated),
                            "target_enemies": .int(targetEnemies),
                            "player_hp": .int(playerHp)
                        ]
                    )
                }
            }
            guard resultRunGeneration == runGeneration else { return }
            finishSummary = DefenseFinishSummary(
                result: finalResult,
                surviveSec: surviveSec,
                enemiesDefeated: enemiesDefeated,
                starRank: starRank,
                endlessMode: enteredEndless,
                improvedEndlessBest: improvedEndlessBest
            )
        }
    }

    #if DEBUG
    var qaSessionId: String {
        String(UInt(bitPattern: ObjectIdentifier(self)))
    }

    var qaRunGeneration: UInt64 {
        runGeneration
    }

    var qaSupportsEndlessPrompt: Bool {
        runtime.endlessPromptEnabled && !practiceMode && tutorialOptions == nil
    }

    var qaAudioPlaying: Bool {
        if isSeparateTracksStage {
            return DefenseSeparateTracksAudio.shared.qaIsPlaying
        }
        if isSharedProgressionStage {
            return DefenseSharedProgressionAudio.shared.qaIsPlaying
        }
        return DefenseBackingAudio.shared.qaIsPlaying
    }

    func qaForceEndlessPrompt() {
        guard stage.voicingDrill == nil, phase == .playing, runtime.result == .playing,
              !practiceMode, runtime.endlessPromptEnabled else { return }
        runtime.enemiesDefeated = max(1, runtime.targetEnemiesDefeated)
        runtime.awaitingEndlessChoice = true
        advanceFrame(currentTime: lastFrameTime ?? 0)
    }

    func qaForceClear() {
        guard stage.voicingDrill == nil, !isWeakReview, phase == .playing,
              runtime.result == .playing else { return }
        if !practiceMode && usesCallResponseTierPath {
            if !runtime.awaitingEndlessChoice {
                runtime.enemiesDefeated = max(1, runtime.targetEnemiesDefeated)
                runtime.awaitingEndlessChoice = true
                advanceFrame(currentTime: lastFrameTime ?? 0)
            }
            respondToEndlessChoice(continueEndless: false)
        } else {
            runtime.result = .clear
            hud.result = .clear
            if !resultHandled {
                resultHandled = true
                handleResult()
            }
        }
    }

    var qaPhraseLoopLogsCount: Int {
        phraseLoopLogs.count
    }

    /// 決定的な周回ログを注入する（Phrase1:2周, Phrase2:3周, Phrase3:5周, Phrase4:3周未切替）。
    func qaSeedWeakPhraseLoops() {
        guard !practiceMode, !isWeakReview, tutorialOptions == nil, stage.voicingDrill == nil, stage.questionDrill == nil else { return }
        let loops = [2, 3, 5, 3]
        var seeded: [DefensePhraseLoopLogEntry] = []
        for (index, loopsTaken) in loops.enumerated() {
            guard let phrase = stage.phrases[safe: index] else { break }
            seeded.append(DefensePhraseLoopLogEntry(
                phraseId: phrase.id,
                phraseIndex: index,
                label: DefenseWeakPhrases.displayLabel(
                    playStyle: stage.playStyle,
                    phraseTitle: phrase.title,
                    phraseIndex: index,
                    voicingKey: nil,
                    locale: locale
                ),
                voicingKey: nil,
                loopsTaken: loopsTaken,
                switched: index < loops.count - 1
            ))
        }
        phraseLoopLogs = seeded
        currentPhraseLogged = true
        mainRunLoopLogsFrozen = true
        weakPhrases = DefenseWeakPhrases.buildWeakPhrases(logs: phraseLoopLogs, locale: locale)
    }

    /// 復習中の現在フレーズを完了扱いにして次へ進める（末尾なら復習完了）。
    func qaCompleteCurrentPhrase() {
        guard isWeakReview, phase == .playing, runtime.result == .playing else { return }
        guard let nextIndex = advanceWeakReviewCursor() else { return }
        if stage.questionDrill != nil {
            loadQuestion(at: nextIndex, carryPitchClass: nil)
            return
        }
        if isChordVoicingStage, let keyState = voicingKeyState {
            applyVoicingKeyState(DefenseVoicingKeys.advanceKeyState(keyState))
            return
        }
        judgeState = DefensePhraseJudge.resetToPhraseIndex(
            nextIndex,
            phrases: activePhrases,
            lastAcceptedPitchClass: judgeState.lastAcceptedPitchClass
        )
        syncEffectiveProgressionChords(phraseIndex: nextIndex)
        if isSeparateTracksStage {
            separateTracksRequestRevision += 1
            DefenseSeparateTracksAudio.shared.requestPhrase(at: nextIndex, requestRevision: separateTracksRequestRevision)
        } else if isSharedProgressionStage {
            sharedProgressionRequestRevision += 1
            DefenseSharedProgressionAudio.shared.requestPhrase(at: nextIndex, requestRevision: sharedProgressionRequestRevision)
        } else {
            pendingSwitchPhraseIndex = nextIndex
            Task {
                let scheduledMs = (try? await DefenseBackingAudio.shared.scheduleSwitchPhrase(at: nextIndex)) ?? 0
                if scheduledMs <= 0, pendingSwitchPhraseIndex == nextIndex {
                    pendingSwitchPhraseIndex = nil
                }
            }
        }
        advanceFrame(currentTime: lastFrameTime ?? 0)
    }

    func qaCompleteWeakReview() {
        guard isWeakReview, phase == .playing, runtime.result == .playing else { return }
        finishWeakReview()
    }

    /// 敵の攻撃ヒットと同じ HP 減算条件で 1 ダメージを与える（復習中・練習中は減らない）。
    func qaSimulateEnemyHit() {
        guard phase == .playing, runtime.result == .playing else { return }
        if !runtime.practiceMode, !runtime.weakReviewMode {
            runtime.playerHp = max(0, runtime.playerHp - 1)
            if runtime.playerHp <= 0 {
                runtime.result = .gameOver
            }
        }
        advanceFrame(currentTime: lastFrameTime ?? 0)
    }

    func qaForceGameOver() {
        guard !isWeakReview, phase == .playing, runtime.result == .playing else { return }
        runtime.awaitingEndlessChoice = false
        runtime.playerHp = 0
        runtime.result = .gameOver
        hud.playerHp = 0
        hud.awaitingEndlessChoice = false
        hud.result = .gameOver
        if !resultHandled {
            resultHandled = true
            handleResult()
        }
    }
    #endif
}

private extension Array {
    subscript(safe index: Int) -> Element? {
        guard indices.contains(index) else { return nil }
        return self[index]
    }
}
