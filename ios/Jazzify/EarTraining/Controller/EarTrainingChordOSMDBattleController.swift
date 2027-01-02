import AVFoundation
import Foundation
import Combine
import QuartzCore
import CoreGraphics
import os.log

/// OSMD でリズム譜を表示し、Swift 側でオクターブ込みのコード同時タイミング判定を行う耳コピバトル。
@MainActor
final class EarTrainingChordOSMDBattleController: ObservableObject, EarTrainingOsmdPlayheadBinding {
    /// 精密モードと同じ対称 ±250ms 判定窓。
    private static let judgmentWindowEarlySec: Double = EarTrainingChordOsmdTiming.judgmentWindowEarlySec
    /// 精密モードと同じ対称 ±250ms 判定窓。
    private static let judgmentWindowLateSec: Double = EarTrainingChordOsmdTiming.judgmentWindowLateSec
    /// 正解パリィ成立時は timing offset に関わらずオレンジ精密リングを表示する
    static let parryPreciseRingOnSuccess = true
    /// 鍵盤ヒントをジャスト到達から光らせておく長さ（100ms）。
    private static let voicingHintDurationSec: Double = EarTrainingChordOsmdTiming.voicingHintDurationSec
    /// ターゲット時刻からこの秒数後にハンマー着弾・被ダメ演出
    private static let hammerImpactOffsetSec: Double = 0.3
    /// 正解連打時の statusText 更新間隔（SwiftUI 再描画抑制）
    private static let statusTextThrottleSec: Double = 0.4
    /// フレーズ終了検知のセーフティパディング。`loop_duration_sec` の直後ではなく、
    /// 最後のノーツの判定窓と被ダメージ用ハンマーが着弾し終わるまで待つ（WEB の `PHRASE_END_PADDING_SEC` 相当）。
    private static let phraseEndPaddingSec: Double = 0.08
    /// WEB `INPUT_COOLDOWN_MS` 相当（MIDI ノート単位）。
    private static let inputCooldownMs: Double = 20

    private enum Log {
        private static let subsystem = Bundle.main.bundleIdentifier ?? "Jazzify"
        static let battle = Logger(subsystem: subsystem, category: "EarTrainingChordOSMDBattle")
    }

    @Published private(set) var gameState: EarTrainingGameState = .idle
    @Published private(set) var phraseIndex: Int = 0
    @Published private(set) var phraseRunId: Int = 1
    @Published private(set) var battleScores: [Int: String] = [:]
    @Published private(set) var battleSlotOrder: [Int] = []
    private(set) var multiStaffScoreSlots: Set<Int> = []
    @Published private(set) var scoreRunId = 0
    @Published private var scoreState: EarTrainingOSMDScoreWebView.BattleScoreState?
    @Published private var lobbyAssetsReady = false
    @Published private var lobbyFailed = false
    private var backgroundPreloadTask: Task<Void, Never>?
    private var targetMaxMeasure = 1
    private var audioAnchorSec = 0.0
    private var displayCache: [UUID: String] = [:]
    private var phraseIntroSeq: Int = 0
    @Published private(set) var enemyHp: Int
    @Published private(set) var playerHp: Int
    @Published private(set) var timeRemaining: Int = 0
    @Published private(set) var countInValue: Int
    @Published private(set) var activeMeasureNumber: Int = 1
    /// 音源 prepare 成功後にのみ true。譜面スクロール／プレイヘッド表示の開始条件。
    @Published private(set) var scoreTimelineArmed: Bool = false
    @Published private(set) var musicXMLText: String?
    /// MusicXML 上の段数の目安（`<staves>` と note 直下 `<staff>` の最大）。OSMD 初期 zoom に使用。
    @Published private(set) var musicXMLMaxStaffLayers: Int = 1
    @Published private(set) var completedTargetCount: Int = 0
    @Published private(set) var failedTargetCount: Int = 0
    @Published private(set) var phraseAccuracy: Double = 0
    @Published private(set) var statusText: String
    @Published private(set) var enemyAttackGaugePercent: Double = 0
    @Published private(set) var feedback: EarTrainingBattleController.Feedback?
    @Published private(set) var lessonProgressStatus: EarTrainingLessonProgressStatus?
    @Published var practiceMode: Bool
    @Published var practiceTransposeOffset: Int = 0
    @Published var practiceSpeedPercent: Int = 100
    @Published var timingAdjustmentMs: Int = EarTrainingOsmdTimingAdjustment.timingAdjustmentMsDefault
    @Published private(set) var practiceOriginalKeyFifths: Int = 0
    @Published private(set) var practiceOriginalKeyName: String = "—"
    /// チュートリアル時は敵攻撃・ミス/Fail ダメージを無効化する。
    var tutorialNoCombat: Bool = false
    var tutorialHooks: EarTrainingTutorialSceneHooks?
    private var tutorialOsmdLoopCount: Int = 0
    private var timingCalibrationMode: Bool { tutorialHooks?.timingCalibrationMode == true }
    /// Web `scheduleOsmdTimedLinesForLoop` 相当の `DispatchWorkItem`（フレーズ再開時・終了時にキャンセル）。
    private var tutorialOsmdTimedLineWorks: [DispatchWorkItem] = []
    private var osmdAutoEnemyMaxHp: Int?

    var library: PhraseLibraryRun?
    private var libraryProgress = PhraseLibraryProgress()
    private var libraryResume = false
    private var libraryEnded = false
    private var libraryMaxHp: Int?

    private var libraryFiniteCombat: Bool {
        library != nil && (library?.settings.laps ?? 0) >= 1
    }

    private var usesOsmdAutoCombat: Bool {
        library == nil && EarTrainingOsmdCombatStats.usesAutoCombat(stage: stage, hasTutorial: tutorialHooks != nil)
    }

    private var usesOsmdSeamlessPlayback: Bool {
        library == nil && EarTrainingOsmdSeamlessPhrase.shouldUseMultiPhraseSeamlessPlayback(
            EarTrainingOsmdSeamlessPhrase.Eligibility(
                phraseCount: phrases.count,
                selfPaced: false,
                tutorial: tutorialHooks != nil,
                timingCalibrationMode: timingCalibrationMode
            )
        )
    }

    private var usesLibraryChainPlayback: Bool {
        library != nil
    }

    private var usesChainedPlayback: Bool {
        usesOsmdSeamlessPlayback || usesLibraryChainPlayback
    }

    private var resolvedEnemyMaxHp: Int {
        usesOsmdAutoCombat ? (osmdAutoEnemyMaxHp ?? 0) : stage.enemyHp
    }

    @Published var isMidiConnected: Bool = false
    @Published var isSettingsOpen: Bool = false
    @Published var loopConfirmVisible: Bool = false
    @Published private(set) var midiHeldKeys: Set<Int> = []
    /// 設定で有効なとき、判定窓内の未押下構成音（OSMD: 距離で濃さが変わるマリーゴールド）。
    @Published private(set) var voicingHintIntensities: [Int: VoicingHintIntensity] = [:]
    /// MusicXML / 判定ターゲット由来の鍵盤スクロールアンカー（白鍵 MIDI）。無いときは C4 中央へフォールバック。
    @Published private(set) var keyboardScrollAnchorMidi: Int?
    @Published private(set) var keyboardDisplayRange: PianoStagePitchRange

    var scoreScrollActive: Bool {
        scoreTimelineArmed && (gameState == .countIn || gameState == .playingPhrase)
    }

    let stage: EarTrainingStageDetail
    let phrases: [EarTrainingPhraseDetail]
    let lessonContext: EarTrainingLessonContext?
    let isEnglishCopy: Bool
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy) }
    let hudLabels: EarTrainingBattleHudLabels
    let copy: EarTrainingGameCopy
    let enemyId: String
    let enemyName: String

    private let onExitCallback: () -> Void
    private let audio: EarTrainingAudio
    private let supabase = SupabaseService.shared
    private weak var scene: EarTrainingBattleSceneHandle?
    private weak var osmdCoordinator: EarTrainingOSMDScoreWebView.Coordinator?

    private var targets: [RhythmTarget] = []
    private var activeTargetIndices: [Int] = []
    private var nextActiveTargetIndex: Int = 0
    private var nextMissTargetIndex: Int = 0
    private var nextHammerTargetIndex: Int = 0
    private var nextApproachTargetIndex: Int = 0
    private var scoreFeedbackEpoch = 0
    private var nextScorePulseIndex = 0
    private var lastScorePulseTime: Double?
    private var nextAutoCompleteTargetIndex: Int = 0
    private var parryChainAnchor: EarTrainingChordOsmdParrySpanAnchor?
    private var lastInputAtByNote: [Int: Double] = [:]
    private var lastVoiceAcceptedAtMs: Double?
    private var lastVoiceAcceptedPitchClass: Int?
    private var voiceExpectedPitchCandidates = ExpectedPitchCandidates.empty
    private var phraseEnding: Bool = false
    private var phraseMusicalEndSec: Double = 0
    private var seamlessMusicalDurations: [Double] = []
    private var seamlessPreScheduleKey: String?
    private var seamlessChainHandoff = false
    private var seamlessPendingGradeTargets: [RhythmTarget]?
    private var seamlessPendingCompletedCount: Int?
    private var seamlessPreScheduleTask: Task<Void, Never>?
    private var libraryJudgmentOffsetSec: Double = 0
    private var libraryPendingJudgmentEndSec: Double?
    private var libraryPendingNextIndex: Int?
    private var libraryPendingNextTargets: [RhythmTarget]?
    private var libraryPendingNextPhrase: EarTrainingPhraseDetail?
    private var libraryPendingNextXml: MusicXmlPrepared?
    private var progressSaveStarted: Bool = false
    private var totalCompletedTargets: Int = 0
    private var totalJudgedTargets: Int = 0
    private var pendingImpactHandlers: [Int: () -> Void] = [:]
    private var battleEffectIdCounter: Int = 0
    private var lastEmittedEffectId: Int = -1
    private static let musicXmlCacheSchemaVersion = 6

    private static func musicXmlCacheKey(phraseId: UUID) -> String {
        "\(phraseId.uuidString)|osmdXml|v\(musicXmlCacheSchemaVersion)"
    }

    private struct MusicXmlPrepared: Sendable {
        let baseRhythmXml: String
        let baseDisplayXml: String
        let maxStaffLayers: Int
        let lyricEvents: [ChordOsmdLyricEvent]
    }

    private var musicXMLCache: [String: MusicXmlPrepared] = [:]
    private struct PreparedRhythm: Sendable {
        let offset: Int
        let attacks: [ChordOsmdMusicXmlAttack]
        let targets: [RhythmTarget]
        let timingSource: EarTrainingCanonicalPhraseNotes.TimingSource
    }
    private var preparedRhythms: [UUID: PreparedRhythm] = [:]
    private var timingSource: EarTrainingCanonicalPhraseNotes.TimingSource = .musicxml
    private var rhythmAttacks: [ChordOsmdMusicXmlAttack] = []
    private var phraseLyricEvents: [ChordOsmdLyricEvent] = []
    private var nextLyricQuoteIndex: Int = 0
    private let stageFallbackKeyboardScrollAnchorMidi: Int?

    private var countdownTask: Task<Void, Never>?
    private var feedbackTask: Task<Void, Never>?
    private var lobbyPreloadTask: Task<Void, Never>?
    private var autoCombatPreloadTask: Task<Int, Never>?
    private var phrasePrepareTask: Task<Void, Never>?
    private var capturePhraseSuspendedObserver: NSObjectProtocol?
    private var notationInstrumentObserver: NSObjectProtocol?
    private var lastRankStorage: EarTrainingRank?
    private var runtimeCompletedTargetCount: Int = 0
    private var runtimeFailedTargetCount: Int = 0
    private var lastStatusUpdateAt: TimeInterval = 0
    /// フレーズ出力確認前の音声失敗に対する自動再予約回数（1 回まで）。
    private var phraseAudioStartAutoRetryCount = 0

    init(
        stage: EarTrainingStageDetail,
        phrases: [EarTrainingPhraseDetail],
        lessonContext: EarTrainingLessonContext?,
        isEnglishCopy: Bool,
        enemyId: String,
        enemyName: String,
        audio: EarTrainingAudio,
        initialPracticeMode: Bool = false,
        onExit: @escaping () -> Void
    ) {
        self.stage = stage
        self.phrases = phrases
        self.lessonContext = lessonContext
        self.isEnglishCopy = isEnglishCopy
        self.enemyId = enemyId
        self.enemyName = enemyName
        self.audio = audio
        self.onExitCallback = onExit
        self.hudLabels = EarTrainingBattleHudLabels.make(isEnglish: isEnglishCopy)
        self.copy = EarTrainingGameCopy.make(isEnglish: isEnglishCopy)
        self.enemyHp = EarTrainingOsmdCombatStats.usesAutoCombat(stage: stage, hasTutorial: false)
            ? 0
            : stage.enemyHp
        self.playerHp = stage.playerHp
        self.countInValue = max(0, min(32, stage.countInBeats))
        self.statusText = isEnglishCopy
            ? "Press START to begin rhythm battle."
            : "STARTでリズムバトルを開始します"
        self.practiceMode = initialPracticeMode
        self.timingAdjustmentMs = EarTrainingOsmdTimingAdjustment.loadTimingAdjustmentMs()
        self.stageFallbackKeyboardScrollAnchorMidi = EarTrainingKeyboardScroll.scrollAnchorMidi(for: stage)
        self.keyboardScrollAnchorMidi = stageFallbackKeyboardScrollAnchorMidi
        self.keyboardDisplayRange = EarTrainingKeyboardScroll.resolvedDisplayRange(for: stage)
        notationInstrumentObserver = NotificationCenter.default.addObserver(
            forName: .notationInstrumentDidChange,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                self?.reapplyCachedMusicXmlForCurrentPhraseIfNeeded()
            }
        }
    }

    deinit {
        if let notationInstrumentObserver {
            NotificationCenter.default.removeObserver(notationInstrumentObserver)
        }
    }

    func applyPracticeModeAndRestart(_ value: Bool) {
        practiceMode = value
        if !value {
            voicingHintIntensities = [:]
            practiceTransposeOffset = 0
            practiceSpeedPercent = 100
            audio.phrasePitchSemitones = 0
            audio.phrasePlaybackSpeedPercent = 100
        }
        reapplyCachedMusicXmlForCurrentPhraseIfNeeded()
        startBattle()
    }

    func applyPracticePlaybackAndRestart(offset: Int, speedPercent: Int) {
        guard practiceMode else { return }
        practiceSpeedPercent = EarTrainingPracticeSpeed.clampPracticeSpeedPercent(speedPercent)
        if stage.resolvedPracticeTranspose {
            practiceTransposeOffset = EarTrainingMusicXmlTransposer.clampPracticeTransposeOffset(offset)
        }
        audio.phrasePitchSemitones = Float(effectivePracticeTransposeOffset())
        audio.phrasePlaybackSpeedPercent = Float(practiceSpeedPercent)
        reapplyCachedMusicXmlForCurrentPhraseIfNeeded()
        isSettingsOpen = false
        startBattle()
    }

    /// Web `applyPracticePlaybackAndRestart` が `setMusicXmlText(applyPracticeTransposeToMusicXml(...))` するのと同等。
    private func reapplyCachedMusicXmlForCurrentPhraseIfNeeded() {
        displayCache.removeAll()
        let phrase = phrases.indices.contains(phraseIndex) ? phrases[phraseIndex] : phrases.first
        guard let phrase else { return }
        let cacheKey = Self.musicXmlCacheKey(phraseId: phrase.id)
        guard let cached = musicXMLCache[cacheKey] else { return }
        applyMusicXmlPrepared(cached, phrase: phrase)
        publishScoreWindow(at: phraseIndex)
    }

    func applyTimingAdjustmentMs(_ ms: Int) {
        let clamped = EarTrainingOsmdTimingAdjustment.clampTimingAdjustmentMs(ms)
        timingAdjustmentMs = clamped
        resetScorePulseClock()
        EarTrainingOsmdTimingAdjustment.saveTimingAdjustmentMs(clamped)
        syncActiveOsuApproachCircleTimings()
        if gameState == .countIn || gameState == .playingPhrase,
           let phraseTime = osmdPhraseTimelineSecNow() {
            syncPlayheadForTimeline(phraseTime, animating: true)
        }
    }

    func handleTimingCalibrationLoopConfirmOk() {
        guard timingCalibrationMode, loopConfirmVisible else { return }
        loopConfirmVisible = false
        tutorialHooks?.onSceneComplete(nil)
    }

    func retryTimingCalibrationLoop() {
        guard timingCalibrationMode else { return }
        loopConfirmVisible = false
        tutorialOsmdLoopCount = 0
        startBattle()
    }

    private func effectivePracticeTransposeOffset() -> Int {
        guard stage.resolvedPracticeTranspose, practiceMode else { return 0 }
        return practiceTransposeOffset
    }

    private func effectivePracticeSpeedPercent() -> Int {
        practiceMode ? practiceSpeedPercent : EarTrainingPracticeSpeed.practiceSpeedMaxPercent
    }

    private func resolveEffectiveTargetTimeSec(_ targetTimeSec: Double) -> Double {
        EarTrainingPracticeSpeed.scalePracticeTargetTimeSec(
            targetTimeSec,
            speedPercent: effectivePracticeSpeedPercent()
        )
    }

    private func resolveCalibratedTargetTimeSec(_ targetTimeSec: Double) -> Double {
        EarTrainingOsmdTimingAdjustment.resolveCalibratedTargetTimeSec(
            speedScaledTargetTimeSec: resolveEffectiveTargetTimeSec(targetTimeSec),
            timingAdjustmentMs: timingAdjustmentMs
        )
    }

    private func resolveEffectiveTimingWindowSec(_ baseSec: Double) -> Double {
        EarTrainingPracticeSpeed.scalePracticeTimingWindowSec(
            baseSec,
            speedPercent: effectivePracticeSpeedPercent()
        )
    }

    private func osmdPhraseTimelineSecNow() -> Double? {
        audio.phraseWallClockTimelineSecNowOrNil()
    }

    /// 同音連打ゲート用。MIDI host time があれば到着遅延を差し引いた ms。
    private func resolveVoiceInputArrivalMs(midiHostTime: UInt64?) -> Double {
        guard let midiHostTime else {
            return CACurrentMediaTime() * 1000
        }
        let packetSec = AVAudioTime.seconds(forHostTime: midiHostTime)
        let nowSec = AVAudioTime.seconds(forHostTime: mach_absolute_time())
        let nowMs = CACurrentMediaTime() * 1000
        return nowMs - (nowSec - packetSec) * 1000
    }

    private func resolveEffectivePracticeBpm() -> Int {
        EarTrainingPracticeSpeed.effectivePracticeBpm(
            stage.bpm,
            speedPercent: effectivePracticeSpeedPercent()
        )
    }

    /// ターゲット拍の hammer_lead_measures 小節前にハンマー投擲を開始する秒数
    private func hammerLeadSec() -> Double {
        EarTrainingChordOsmdTiming.hammerLeadSec(
            bpm: Double(resolveEffectivePracticeBpm()),
            beatsPerMeasure: stage.beatsPerMeasure,
            leadMeasures: stage.resolvedHammerLeadMeasures
        )
    }

    private func approachLeadSec() -> Double {
        EarTrainingChordOsmdTiming.approachLeadSec(bpm: Double(resolveEffectivePracticeBpm()))
    }

    /// OSMD プレイヘッドの 1 小節あたり秒数（練習速度を反映）。
    var effectiveMeasureDurationSec: Double {
        let bpm = resolveEffectivePracticeBpm()
        return 60.0 / Double(max(1, bpm)) * Double(max(1, stage.beatsPerMeasure))
    }

    var countInDurationSec: Double {
        let beats = max(0, min(32, stage.countInBeats))
        if beats <= 0 { return 0 }
        return (60.0 / Double(max(1, resolveEffectivePracticeBpm()))) * Double(beats)
    }

    func bindOsmdCoordinator(_ coordinator: EarTrainingOSMDScoreWebView.Coordinator?) {
        osmdCoordinator = coordinator
    }

    func waitForOsmdScoreReady() async {
        await osmdCoordinator?.waitForActiveScoreReady()
    }

    func attachScene(_ scene: EarTrainingBattleSceneHandle) {
        self.scene = scene
        publishSnapshot()
    }

    func detachScene() {
        scene = nil
    }

    func handleEffectImpact(effectId: Int) {
        guard let handler = pendingImpactHandlers.removeValue(forKey: effectId) else {
            Log.battle.debug("EarTrainingChordOSMD effectImpact no handler effectId=\(effectId)")
            return
        }
        Log.battle.debug("EarTrainingChordOSMD effectImpact run effectId=\(effectId)")
        handler()
    }

    func start() {
        audio.stopDrumLoop()
        audio.stopPhrase()
        audio.start()
        audio.onTimeUpdate = { [weak self] currentTime in
            MainActor.assumeIsolated {
                self?.handleAudioTimeUpdate(currentTime: currentTime)
            }
        }
        audio.onEnded = { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                if self.libraryPendingJudgmentEndSec != nil {
                    return
                }
                let phraseTime = self.osmdPhraseTimelineSecNow() ?? self.audio.currentTimeSec
                if phraseTime + 1e-9 >= self.resolvePhraseLoopEndSec() {
                    self.finishCurrentPhraseIfNeeded()
                }
            }
        }
        capturePhraseSuspendedObserver = NotificationCenter.default.addObserver(
            forName: EarTrainingAudio.phrasePlaybackSuspendedAfterCaptureNotification,
            object: audio,
            queue: .main
        ) { [weak self] _ in
            MainActor.assumeIsolated {
                self?.handlePhraseSuspendedAfterScreenCapture()
            }
        }
        publishSnapshot()
        scheduleLobbyMusicXMLPreload()
        scheduleOsmdAutoCombatPreload()
    }

    private var lobbyReady: Bool {
        lobbyAssetsReady && (timingCalibrationMode || scoreState == .windowReady)
    }

    private var scoreLoadError: String {
        L10n.t("earTraining.prepareScoreFailed", locale: locale, namespace: "game")
    }

    func receiveBattleScoreState(runId: Int, state: EarTrainingOSMDScoreWebView.BattleScoreState) {
        guard runId == scoreRunId else { return }
        // 先読み中の後続譜面の失敗では再生中のフレーズを止めない。
        if state == .failed, gameState != .idle, scoreState == .active { return }
        if state == .active { bindScoreFeedback() }
        scoreState = state
        if gameState == .idle {
            if state == .failed {
                lobbyFailed = true
                statusText = scoreLoadError
            }
            autoStartIfReady()
        }
    }

    private func autoStartIfReady() {
        if gameState == .idle, tutorialHooks?.ui.hideLobby == true, lobbyReady, !lobbyFailed {
            startBattle()
        }
    }

    private func windowIndices(at index: Int) -> [Int] {
        if let library {
            guard let next = library.settings.next(after: index, lap: libraryProgress.lap), next != index else { return [index] }
            return [index, next]
        }
        return EarTrainingOsmdScoreScroll.phrasePreloadWindowIndices(activeIndex: index, phraseCount: phrases.count)
    }

    private func publishScoreWindow(at index: Int) {
        let order = windowIndices(at: index)
        var slots: [Int: String] = [:]
        var multiStaff: Set<Int> = []
        for key in order {
            let phrase = phrases[key]
            if let cached = musicXMLCache[Self.musicXmlCacheKey(phraseId: phrase.id)] {
                slots[key] = displayXml(for: phrase, cached: cached)
                if cached.maxStaffLayers >= 2 { multiStaff.insert(key) }
            }
        }
        guard slots[index] != nil else { return }
        if scoreRunId != phraseRunId || battleScores[index] != slots[index] {
            scoreState = nil
        }
        scoreRunId = phraseRunId
        multiStaffScoreSlots = multiStaff
        battleSlotOrder = order.filter { slots[$0] != nil }
        battleScores = slots
    }

    private func preloadAssets(at index: Int) async -> Bool {
        let phrase = phrases[index]
        guard let url = URL(string: phrase.audioUrl.trimmingCharacters(in: .whitespacesAndNewlines)),
              url.scheme != nil else { return false }
        async let audioReady = audio.prefetchDecodedPhrase(url: url)
        let rhythm = await prepareRhythm(for: phrase)
        let ready = await audioReady
        return ready && (library == nil ? rhythm != nil : rhythm?.targets.isEmpty == false)
    }

    private func prepareRhythm(for phrase: EarTrainingPhraseDetail) async -> PreparedRhythm? {
        let offset = effectivePracticeTransposeOffset()
        if let cached = preparedRhythms[phrase.id], cached.offset == offset { return cached }
        async let midi = EarTrainingMidiDataCache.fetchOrLoad(url: phrase.midiUrl ?? "")
        guard let score = await prepareMusicXML(for: phrase) else { return nil }
        let data = await midi
        guard !Task.isCancelled else { return nil }
        var result = await Self.buildPreparedRhythm(
            phrase: phrase, stage: stage, score: score, midiData: data, offset: offset
        )
        guard !Task.isCancelled, effectivePracticeTransposeOffset() == offset else { return nil }
        if library != nil {
            let response = result.targets.filter {
                PhrasePractice.inResponse(measure: $0.measureNumber, measures: stage.loopMeasures, sectionMeasures: library?.settings.sectionMeasures)
            }
            result = PreparedRhythm(offset: offset, attacks: result.attacks, targets: response, timingSource: result.timingSource)
        }
        preparedRhythms[phrase.id] = result
        return result
    }

    nonisolated private static func buildPreparedRhythm(
        phrase: EarTrainingPhraseDetail, stage: EarTrainingStageDetail, score: MusicXmlPrepared,
        midiData: Data?, offset: Int
    ) async -> PreparedRhythm {
        let xml = EarTrainingMusicXmlTransposer.applyPracticeTransposeToMusicXml(score.baseRhythmXml, offset: offset)
        let attacks = EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdMusicXmlAttacks(xml)
        var source = EarTrainingCanonicalPhraseNotes.TimingSource.musicxml
        let targets = makeRhythmTargets(
            phrase: phrase, bpm: stage.bpm, beatsPerMeasure: stage.beatsPerMeasure,
            attacks: attacks, fromScore: stage.resolvedOsmdTargetsFromScore,
            transposeOffset: offset, isSwing: stage.resolvedIsSwing, musicXmlText: xml,
            midiData: midiData, audioAnchorMs: phrase.audioAnchorMs, timingSource: &source
        )
        return PreparedRhythm(offset: offset, attacks: attacks, targets: targets, timingSource: source)
    }

    private func scheduleLobbyMusicXMLPreload() {
        guard gameState == .idle, let first = phrases.first else { return }
        lobbyPreloadTask?.cancel()
        lobbyAssetsReady = false
        lobbyFailed = false
        libraryMaxHp = nil
        scoreState = nil
        phraseRunId += 1
        lobbyPreloadTask = Task { @MainActor [weak self] in
            guard let self else { return }
            let ready = await withTaskGroup(of: Bool.self) { group in
                for index in self.library == nil ? self.windowIndices(at: 0) : [0] {
                    group.addTask { await self.preloadAssets(at: index) }
                }
                for await success in group where !success {
                    group.cancelAll()
                    return false
                }
                return true
            }
            guard !Task.isCancelled else { return }
            guard ready else {
                self.lobbyFailed = true
                self.statusText = L10n.t("earTraining.scoreOrAudioFailed", locale: self.locale, namespace: "game")
                return
            }
            guard let cached = self.musicXMLCache[Self.musicXmlCacheKey(phraseId: first.id)] else { return }
            self.applyMusicXmlPrepared(cached, phrase: first)
            self.publishScoreWindow(at: 0)
            if self.libraryFiniteCombat {
                self.libraryMaxHp = await self.countLibraryCombatMaxHp()
                if let maxHp = self.libraryMaxHp, self.gameState == .idle {
                    self.enemyHp = maxHp
                    self.playerHp = maxHp
                }
            } else {
                self.libraryMaxHp = nil
            }
            guard !Task.isCancelled else { return }
            self.lobbyAssetsReady = true
            if self.library != nil { self.preloadUpcomingPhrases(at: 0, runId: self.phraseRunId) }
            self.autoStartIfReady()
        }
    }

    private func countLibraryCombatMaxHp() async -> Int? {
        guard let library, library.settings.laps >= 1 else { return nil }
        var total = 0
        for phrase in phrases {
            guard let rhythm = await prepareRhythm(for: phrase), rhythm.targets.isEmpty == false else {
                return nil
            }
            total += rhythm.targets.count
        }
        return PhrasePractice.combatMaxHp(questionCount: total, laps: library.settings.laps)
    }

    private func syncLibraryHp() {
        guard let hp = PhrasePractice.combatHpFromGrade(
            maxHp: libraryMaxHp,
            settledHits: libraryProgress.score.hits,
            settledJudged: libraryProgress.score.judged,
            currentHits: runtimeCompletedTargetCount,
            currentJudged: runtimeCompletedTargetCount + runtimeFailedTargetCount
        ) else { return }
        if enemyHp != hp.enemyHp { enemyHp = hp.enemyHp }
        if playerHp != hp.playerHp { playerHp = hp.playerHp }
    }

    private func preloadUpcomingPhrases(at index: Int, runId: Int) {
        backgroundPreloadTask?.cancel()
        guard phrases.count > 1 || library != nil else { return }
        backgroundPreloadTask = Task { @MainActor [weak self] in
            guard let self else { return }
            for key in self.windowIndices(at: index).dropFirst() {
                let ready = await self.preloadAssets(at: key)
                guard !Task.isCancelled, runId == self.phraseRunId else { return }
                if ready,
                   self.battleScores[key] == nil,
                   self.phraseIndex == index {
                    self.publishScoreWindow(at: index)
                }
            }
        }
    }

    private func scheduleOsmdAutoCombatPreload() {
        autoCombatPreloadTask?.cancel()
        autoCombatPreloadTask = nil
        guard usesOsmdAutoCombat else {
            osmdAutoEnemyMaxHp = nil
            return
        }
        let stageSnapshot = stage
        let phrasesSnapshot = phrases
        let task = Task.detached(priority: .utility) { () -> Int in
            let count = await EarTrainingOsmdStageTargetCounter.countTargetsPerLoop(
                stage: stageSnapshot,
                phrases: phrasesSnapshot
            )
            return EarTrainingOsmdCombatStats.enemyMaxHp(
                targetCountPerLoop: count,
                hpPasses: stageSnapshot.resolvedOsmdHpPasses
            )
        }
        autoCombatPreloadTask = task
        Task { @MainActor [weak self] in
            let maxHp = await task.value
            guard let self, !task.isCancelled else { return }
            self.osmdAutoEnemyMaxHp = maxHp
            if self.gameState == .idle {
                self.enemyHp = maxHp
            }
        }
    }

    func tearDown(stopSharedAudio: Bool = true) {
        cancelAllTasks()
        if let capturePhraseSuspendedObserver {
            NotificationCenter.default.removeObserver(capturePhraseSuspendedObserver)
            self.capturePhraseSuspendedObserver = nil
        }
        audio.onTimeUpdate = nil
        audio.onEnded = nil
        if stopSharedAudio {
            audio.stop()
        } else {
            audio.stopPhraseEngine()
        }
        midiHeldKeys.removeAll()
        voicingHintIntensities = [:]
        musicXMLText = nil
        scoreTimelineArmed = false
        activeMeasureNumber = 1
        rhythmAttacks = []
        phraseLyricEvents = []
        nextLyricQuoteIndex = 0
        scene = nil
        voiceExpectedPitchCandidates = .empty
        NoteInputManager.shared.setExpectedPitchCandidates(.empty)
    }

    func registerMidiKeyDown(_ midi: Int) { midiHeldKeys.insert(midi) }
    func registerMidiKeyUp(_ midi: Int) { midiHeldKeys.remove(midi) }
    func handleOpenSettings() { isSettingsOpen = true }
    func handleCloseSettings() { isSettingsOpen = false }

    /// タイミング調整モード等のオーバーレイ表示前に、親バトルの再生と判定を止める。
    func suspendForOverlay() {
        cancelAllTasks()
        audio.stopDrumLoop()
        audio.stopPhrase()
    }

    #if DEBUG
    /// 判定猶予中の状態を作り、一時停止の採点と再開位置をテストする。
    func prepareLibraryJudgmentPauseForTesting(hits: Int, misses: Int, nextIndex: Int) {
        gameState = .playingPhrase
        phraseIndex = nextIndex
        runtimeCompletedTargetCount = hits
        runtimeFailedTargetCount = misses
        libraryPendingJudgmentEndSec = 0
        libraryPendingNextIndex = nextIndex
    }

    var libraryPauseResultForTesting: (hits: Int, judged: Int, phraseIndex: Int, canResume: Bool) {
        (libraryProgress.score.hits, libraryProgress.score.judged, phraseIndex, libraryResume)
    }
    #endif

    func pauseLibrary(message: String? = nil) {
        guard library != nil, gameState == .countIn || gameState == .playingPhrase || gameState == .phraseComplete else { return }
        cancelAllTasks()
        pendingImpactHandlers.removeAll()
        // 次のキーの音が始まった後の判定猶予中なら、弾き終えたキーの採点をここで確定する。
        if libraryPendingJudgmentEndSec != nil {
            libraryProgress.settle(
                hits: runtimeCompletedTargetCount,
                misses: runtimeFailedTargetCount,
                nextIndex: libraryPendingNextIndex
            )
            clearLibraryPendingGrade()
        }
        resetPhraseRuntimeState()
        syncLibraryHp()
        seamlessPreScheduleKey = nil
        seamlessChainHandoff = false
        scoreTimelineArmed = false
        phraseEnding = true
        phraseRunId += 1
        targets = []
        libraryResume = true
        gameState = .idle
        statusText = message ?? (isEnglishCopy ? "Paused" : "一時停止中")
        publishSnapshot()
    }

    private func endLibrary(completed: Bool) {
        guard let library, !libraryEnded else { return }
        libraryEnded = true
        cancelAllTasks()
        audio.stopDrumLoop()
        if libraryPendingJudgmentEndSec != nil {
            failRemainingTargets()
            libraryProgress.score.add(hits: runtimeCompletedTargetCount, misses: runtimeFailedTargetCount)
            clearLibraryPendingGrade()
        } else if gameState == .playingPhrase, !phraseEnding {
            libraryProgress.score.add(hits: runtimeCompletedTargetCount, misses: runtimeFailedTargetCount)
        }
        phraseEnding = true
        library.onResult(libraryProgress.score, completed)
    }

    private func clearLibraryPendingGrade() {
        libraryPendingJudgmentEndSec = nil
        libraryJudgmentOffsetSec = 0
        libraryPendingNextIndex = nil
        libraryPendingNextTargets = nil
        libraryPendingNextPhrase = nil
        libraryPendingNextXml = nil
    }

    func handleBack() {
        if library != nil, gameState != .idle || libraryResume {
            endLibrary(completed: false)
            return
        }
        cancelAllTasks()
        audio.stopDrumLoop()
        audio.stopPhrase()
        onExitCallback()
    }

    func startBattle() {
        if libraryResume {
            libraryResume = false
            phraseAudioStartAutoRetryCount = 0
            startPhrase(at: phraseIndex)
            return
        }
        if gameState == .idle && (!lobbyReady || lobbyFailed) {
            if lobbyFailed { scheduleLobbyMusicXMLPreload() }
            return
        }
        audio.ensureBattlePianoReady()
        guard !phrases.isEmpty else {
            finishGameOver(message: copy.noPhrases)
            return
        }
        cancelAllTasks(cancelAutoCombatPreload: false)
        audio.stopDrumLoop()
        audio.stopPhrase()
        phraseAudioStartAutoRetryCount = 0
        progressSaveStarted = false
        lessonProgressStatus = nil
        pendingImpactHandlers.removeAll()
        // phraseRunId / phraseIntroSeq / battleEffectIdCounter は 0 に戻さない。
        // EarTrainingBattleScene は phraseRunId の変化で clearTransientEffects()（osu! 円含む）を呼ぶため、
        // 巻き戻すと 1 ループ目のやり直しで runId が 1→1 のままになり円が残る。
        lastEmittedEffectId = -1
        if usesOsmdAutoCombat && osmdAutoEnemyMaxHp == nil {
            if autoCombatPreloadTask == nil {
                scheduleOsmdAutoCombatPreload()
            }
            let pendingPreloadTask = autoCombatPreloadTask
            enemyHp = 0
            playerHp = stage.playerHp
            phraseIndex = 0
            totalCompletedTargets = 0
            totalJudgedTargets = 0
            lastRankStorage = nil
            if tutorialHooks != nil {
                tutorialOsmdLoopCount = 0
            }
            targets = []
            resetPhraseRuntimeState()
            scoreTimelineArmed = false
            countInValue = 0
            gameState = .countIn
            statusText = copy.countIn
            publishSnapshot()

            phrasePrepareTask = Task { @MainActor [weak self] in
                guard let self else { return }
                if let pendingPreloadTask {
                    let maxHp = await pendingPreloadTask.value
                    guard !Task.isCancelled else { return }
                    self.osmdAutoEnemyMaxHp = maxHp
                }
                let resolvedEnemyStartHp = self.osmdAutoEnemyMaxHp ?? 0
                guard resolvedEnemyStartHp > 0 else {
                    self.finishGameOver(message: self.isEnglishCopy
                        ? "Could not determine battle targets."
                        : "判定ターゲットを算出できませんでした")
                    return
                }
                self.enemyHp = resolvedEnemyStartHp
                await self.prepareAndSchedulePhrase(at: 0)
            }
            return
        }

        let enemyStartHp = libraryMaxHp ?? (usesOsmdAutoCombat ? (osmdAutoEnemyMaxHp ?? 0) : stage.enemyHp)
        if usesOsmdAutoCombat && enemyStartHp <= 0 {
            finishGameOver(message: isEnglishCopy
                ? "Could not determine battle targets."
                : "判定ターゲットを算出できませんでした")
            return
        }
        enemyHp = enemyStartHp
        playerHp = libraryMaxHp ?? stage.playerHp
        syncLibraryHp()
        phraseIndex = 0
        totalCompletedTargets = 0
        totalJudgedTargets = 0
        lastRankStorage = nil
        if tutorialHooks != nil {
            tutorialOsmdLoopCount = 0
        }
        startPhrase(at: 0)
    }

    func setPracticeMode(_ value: Bool) {
        guard canChangePracticeMode else { return }
        if !value && practiceTransposeOffset != 0 { displayCache.removeAll() }
        practiceMode = value
        if !value {
            voicingHintIntensities = [:]
            practiceTransposeOffset = 0
            practiceSpeedPercent = 100
            audio.phrasePitchSemitones = 0
            audio.phrasePlaybackSpeedPercent = 100
        }
        publishSnapshot()
    }

    func handleNoteOn(midi: Int, velocity: Int = 100, playAudio: Bool = true) {
        handleNoteOn(midi: midi, velocity: velocity, playAudio: playAudio, midiHostTime: nil)
    }

    func handleNoteOn(midi: Int, velocity: Int, playAudio: Bool, midiHostTime: UInt64?) {
        if playAudio {
            SurvivalGameAudio.shared.pianoNoteOnRealtime(midi: midi, velocity: velocity)
        }
        let nowMs = resolveVoiceInputArrivalMs(midiHostTime: midiHostTime)
        guard gameState == .playingPhrase || gameState == .countIn else { return }
        let allowPitchClass = MusicXmlPartCount.ignoresOctave(musicXMLText ?? "")
        let audioTime: Double
        if let midiHostTime, let fromMidi = audio.phraseTimelineSecFromMidiHostTime(midiHostTime) {
            audioTime = fromMidi
        } else {
            guard let wall = osmdPhraseTimelineSecNow() else { return }
            audioTime = wall
        }
        let phraseTime = EarTrainingOsmdSeamlessPhrase.libraryJudgmentTimelineSec(
            audioTimelineSec: audioTime,
            judgmentOffsetSec: libraryJudgmentOffsetSec
        )
        if allowPitchClass {
            let earlySec = resolveEffectiveTimingWindowSec(Self.judgmentWindowEarlySec)
            let lateSec = resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec)
            let runtimeAt: (Int) -> ChordOsmdExpectedPitchRuntime? = { [self] index in
                chordOsmdExpectedPitchRuntime(at: index)
            }
            if ExpectedPitchCandidateCollectors.isChordOsmdWaitingForSamePitchRepeat(
                targetCount: targets.count,
                phraseTimeSec: phraseTime,
                judgedTargetTimeSec: { [self] index in
                    resolveCalibratedTargetTimeSec(targets[index].targetTimeSec)
                },
                runtimeAt: runtimeAt,
                targetMidisAt: { [self] index in Array(targets[index].midiCounts.keys) },
                earlySec: earlySec,
                lateSec: lateSec
            ) {
                let minIntervalMs = ExpectedPitchCandidateCollectors.resolveChordOsmdSamePitchRepeatMinIntervalMs(
                    targetCount: targets.count,
                    phraseTimeSec: phraseTime,
                    judgedTargetTimeSec: { [self] index in
                        resolveCalibratedTargetTimeSec(targets[index].targetTimeSec)
                    },
                    runtimeAt: runtimeAt,
                    targetMidisAt: { [self] index in Array(targets[index].midiCounts.keys) },
                    earlySec: earlySec,
                    lateSec: lateSec
                ) ?? 0
                let inputPc = ((midi % 12) + 12) % 12
                if SamePitchRepeatGate.isTooSoon(
                    inputPitchClass: inputPc,
                    lastAcceptedPitchClass: lastVoiceAcceptedPitchClass,
                    lastAcceptedAtMs: lastVoiceAcceptedAtMs,
                    inputTimeMs: nowMs,
                    minIntervalMs: minIntervalMs
                ) {
                    if let lastAcceptedAtMs = lastVoiceAcceptedAtMs {
                        EarTrainingInputTimingTelemetry.logSamePitchGateRejected(
                            mode: .chordOsmd,
                            slug: stage.slug,
                            timingSource: timingSource.rawValue,
                            midi: midi,
                            intervalMs: nowMs - lastAcceptedAtMs,
                            minIntervalMs: minIntervalMs
                        )
                    }
                    return
                }
            }
        }
        if nowMs - (lastInputAtByNote[midi] ?? 0) < Self.inputCooldownMs { return }
        lastInputAtByNote[midi] = nowMs
        compactActiveTargets()

        let judgmentWindowEarly = resolveEffectiveTimingWindowSec(Self.judgmentWindowEarlySec)
        let judgmentWindowLate = resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec)
        let canMatchTarget: (Int) -> Bool = { [self] index in
            guard targets[index].completed == false, targets[index].failed == false else { return false }
            return targets[index].canConsume(midi: midi, allowPitchClass: allowPitchClass)
        }
        let resolveJudgedTargetTimeSec: (Int) -> Double = { [self] index in
            resolveCalibratedTargetTimeSec(targets[index].targetTimeSec)
        }
        let matchedIndex: Int?
        if allowPitchClass {
            matchedIndex = EarTrainingChordOsmdTiming.pickEarliestTargetIndex(
                targetCount: targets.count,
                phraseTimeSec: phraseTime,
                judgedTargetTimeSec: resolveJudgedTargetTimeSec,
                canMatchTarget: canMatchTarget,
                earlySec: judgmentWindowEarly,
                lateSec: judgmentWindowLate
            )
        } else {
            matchedIndex = EarTrainingChordOsmdTiming.pickNearestTargetIndex(
                targetCount: targets.count,
                phraseTimeSec: phraseTime,
                judgedTargetTimeSec: resolveJudgedTargetTimeSec,
                canMatchTarget: canMatchTarget,
                earlySec: judgmentWindowEarly,
                lateSec: judgmentWindowLate
            )
        }
        guard let matchedIndex else {
            let nearest = EarTrainingChordOsmdTiming.pickNearestPendingTargetIndex(
                targetCount: targets.count,
                phraseTimeSec: phraseTime,
                judgedTargetTimeSec: { [self] index in
                    resolveCalibratedTargetTimeSec(targets[index].targetTimeSec)
                },
                canMatchTarget: { [self] index in
                    guard targets[index].completed == false, targets[index].failed == false else { return false }
                    return targets[index].canConsume(midi: midi, allowPitchClass: allowPitchClass)
                }
            )
            EarTrainingInputTimingTelemetry.logUnmatched(
                mode: .chordOsmd,
                slug: stage.slug,
                timingSource: timingSource.rawValue,
                inputSec: phraseTime,
                midi: midi,
                nearestTargetSec: nearest?.judgedTargetSec,
                nearestDeltaMs: nearest.map { (($0.deltaSec * 1000 * 10).rounded()) / 10 }
            )
            refreshPracticeVoicingHints()
            return
        }
        let target = targets[matchedIndex]
        EarTrainingInputTimingTelemetry.log(
            mode: .chordOsmd,
            slug: stage.slug,
            timingSource: timingSource.rawValue,
            nominalTargetSec: resolveCalibratedTargetTimeSec(target.targetTimeSec),
            inputSec: phraseTime,
            midi: midi,
            targetIndex: matchedIndex
        )
        guard targets[matchedIndex].consume(
            midi: midi,
            allowPitchClass: allowPitchClass
        ) else {
            refreshPracticeVoicingHints()
            return
        }
        if allowPitchClass {
            lastVoiceAcceptedPitchClass = ((midi % 12) + 12) % 12
            lastVoiceAcceptedAtMs = nowMs
        }
        if targets[matchedIndex].isComplete {
            completeTarget(at: matchedIndex, hitPhraseTimeSec: phraseTime)
        }
        refreshPracticeVoicingHints()
    }

    func handleNoteOff(midi: Int, playAudio: Bool = true) {
        if playAudio {
            SurvivalGameAudio.shared.pianoNoteOffRealtime(midi: midi)
        }
    }

    private var sanitizedCountInBeats: Int {
        max(0, min(32, stage.countInBeats))
    }

    private func countInBeatsForPhrase(at index: Int) -> Int {
        if library != nil, index > 0 || libraryProgress.lap > 1 { return 0 }
        return EarTrainingOsmdSeamlessPhrase.countInBeatsForPhrase(
            seamless: usesOsmdSeamlessPlayback,
            phraseIndex: index,
            stageCountInBeats: stage.countInBeats
        )
    }

    private func updatePhraseMusicalEndSec(for phrase: EarTrainingPhraseDetail) {
        let musicalLoop = 60.0 / Double(max(1, stage.bpm))
            * Double(max(1, stage.beatsPerMeasure))
            * Double(max(1, stage.loopMeasures))
        let safeLoop = library != nil ? musicalLoop : EarTrainingOsmdSeamlessPhrase.safeLoopDurationSec(
            loopDurationSec: phrase.loopDurationSec,
            bpm: stage.bpm,
            beatsPerMeasure: stage.beatsPerMeasure,
            loopMeasures: stage.loopMeasures
        )
        phraseMusicalEndSec = EarTrainingOsmdSeamlessPhrase.musicalDurationSec(
            loopDurationSec: safeLoop,
            speedPercent: effectivePracticeSpeedPercent()
        )
    }

    private func phraseTutorialLoopDurationSec(_ phrase: EarTrainingPhraseDetail) -> Double {
        let dur = phrase.loopDurationSec
        if dur.isFinite && dur > 0 {
            return EarTrainingPracticeSpeed.scalePracticePhraseLoopEndSec(
                dur,
                speedPercent: effectivePracticeSpeedPercent()
            )
        }
        let beatDuration = 60.0 / Double(max(1, resolveEffectivePracticeBpm()))
        return beatDuration * Double(max(1, stage.loopMeasures))
    }

    private func localizedTutorialOsmdTimedText(_ text: EarTrainingTutorialLocalizedText) -> String {
        isEnglishCopy ? text.en : text.ja
    }

    private func cancelTutorialOsmdTimedLineWorks() {
        for work in tutorialOsmdTimedLineWorks {
            work.cancel()
        }
        tutorialOsmdTimedLineWorks.removeAll()
    }

    private func computeOsmdTimedLineDelayMs(loopIndex: Int, line: EarTrainingTutorialOsmdTimedLine) -> Double? {
        let bpm = max(1, practiceMode ? resolveEffectivePracticeBpm() : stage.bpm)
        let beatDurationSec = 60.0 / Double(bpm)
        let measureDurationSec = beatDurationSec * Double(max(1, stage.beatsPerMeasure))
        let countInBeats = sanitizedCountInBeats
        let countInDurationSec = Double(countInBeats) * beatDurationSec
        let skipCountIn = loopIndex > 0

        switch line {
        case let .countIn(loop: optionalLoop, beat: beat, _):
            if skipCountIn {
                return nil
            }
            let targetLoop = optionalLoop ?? 0
            if targetLoop != loopIndex {
                return nil
            }
            let clampedBeat = max(1, beat)
            if clampedBeat > countInBeats {
                return nil
            }
            return Double(clampedBeat - 1) * beatDurationSec * 1000
        case let .at(loop: atLoop, measure: measure, beat: beat, _):
            if atLoop != loopIndex {
                return nil
            }
            let countInOffsetSec = skipCountIn ? 0 : countInDurationSec
            let measureIndex = max(1, measure) - 1
            let beatIndex = max(1, beat) - 1
            guard phrases.indices.contains(phraseIndex) else { return nil }
            let phrase = phrases[phraseIndex]
            let phraseOffsetSec = Double(measureIndex) * measureDurationSec + Double(beatIndex) * beatDurationSec
            let loopDur = phraseTutorialLoopDurationSec(phrase)
            let loopOffsetSec = Double(loopIndex) * loopDur
            return (loopOffsetSec + countInOffsetSec + phraseOffsetSec) * 1000
        }
    }

    private func scheduleTutorialOsmdTimedDialogue(loopIndex: Int, runId: Int) {
        cancelTutorialOsmdTimedLineWorks()
        guard tutorialHooks != nil, let rows = tutorialHooks?.osmdTimedLines, !rows.isEmpty else { return }

        let mainQueue = DispatchQueue.main
        for line in rows {
            guard let delayMs = computeOsmdTimedLineDelayMs(loopIndex: loopIndex, line: line) else { continue }
            let text: String
            switch line {
            case let .countIn(_, _, loc),
                 let .at(_, _, _, loc):
                text = localizedTutorialOsmdTimedText(loc)
            }
            let capturedRunId = runId
            let work = DispatchWorkItem { [weak self] in
                guard let self else { return }
                guard self.phraseRunId == capturedRunId else { return }
                guard self.gameState == .countIn || self.gameState == .playingPhrase else { return }
                self.scene?.setPlayerQuote(text)
                self.tutorialHooks?.onCharacterText(text)
            }
            tutorialOsmdTimedLineWorks.append(work)
            let delaySeconds = delayMs / 1000
            mainQueue.asyncAfter(deadline: .now() + delaySeconds, execute: work)
        }
    }

    private func resolvedTutorialDrumLoopURL() -> URL? {
        guard let raw = tutorialHooks?.tutorialDrumLoopUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !raw.isEmpty else {
            return nil
        }
        return URL(string: raw)
    }

    private func startTutorialDrumIfNeeded(phraseAudioUrl: String) {
        guard tutorialHooks != nil else { return }
        guard EarTrainingTutorialOsmdDrumLoopResolver.shouldStartTutorialOsmdDrumLoop(
            phraseAudioUrl: phraseAudioUrl,
            drumLoopUrl: tutorialHooks?.tutorialDrumLoopUrl
        ) else { return }
        guard let url = resolvedTutorialDrumLoopURL() else { return }
        Task { @MainActor [weak self] in
            guard let self else { return }
            let ok = await self.audio.prepareDrumLoop(url: url)
            guard ok else { return }
            self.audio.startDrumLoop()
        }
    }

    private func startPhrase(at index: Int) {
        guard phrases.indices.contains(index) else {
            finishStageClear()
            return
        }
        phrasePrepareTask?.cancel()
        phrasePrepareTask = Task { @MainActor [weak self] in
            await self?.prepareAndSchedulePhrase(at: index)
        }
    }

    private func prepareAndSchedulePhrase(at index: Int) async {
        guard phrases.indices.contains(index) else { return }
        if NoteInputPreferences.inputMethod == .voice {
            _ = await NoteInputManager.shared.waitUntilVoiceInputReady()
        }
        guard !Task.isCancelled else { return }
        let phrase = phrases[index]
        guard let audioURL = URL(string: phrase.audioUrl.trimmingCharacters(in: .whitespacesAndNewlines)), audioURL.scheme != nil else {
            handleAudioStartFailureBeforePlayback()
            return
        }

        countdownTask?.cancel()
        cancelTutorialOsmdTimedLineWorks()
        if tutorialHooks == nil {
            audio.stopDrumLoop()
        }
        if usesChainedPlayback && index == 0 && (library == nil || libraryProgress.lap == 1) {
            seamlessMusicalDurations = []
            seamlessPreScheduleKey = nil
            seamlessPendingGradeTargets = nil
            seamlessChainHandoff = false
            clearLibraryPendingGrade()
        }
        if !seamlessChainHandoff {
            audio.stopPhrase()
        }
        seamlessChainHandoff = false

        phraseIndex = index
        phraseRunId += 1
        phraseIntroSeq += 1
        activeMeasureNumber = 1
        let runId = phraseRunId
        targets = []
        resetPhraseRuntimeState()
        scoreTimelineArmed = false
        countInValue = 0
        gameState = .countIn
        statusText = library != nil ? (isEnglishCopy ? "Loading…" : "読み込み中…") : copy.countIn
        publishSnapshot()

        async let audioPreparedTask: Bool = audio.preparePhraseForImmediatePlayback(url: audioURL)
        let rhythm = await prepareRhythm(for: phrase)
        guard !Task.isCancelled, phraseRunId == runId else { return }
        if library != nil {
            statusText = copy.countIn
            publishSnapshot()
        }
        guard let rhythm, let xml = musicXMLCache[Self.musicXmlCacheKey(phraseId: phrase.id)] else {
            finishGameOver(message: scoreLoadError)
            return
        }
        applyMusicXmlPrepared(xml, phrase: phrase)
        publishScoreWindow(at: index)
        let xmlAttacks = rhythm.attacks
        let preparedTargets = rhythm.targets
        timingSource = rhythm.timingSource
        guard !preparedTargets.isEmpty else {
            _ = await audioPreparedTask
            guard !Task.isCancelled, phraseRunId == runId else { return }
            audio.emitNegativePhraseTimelineBeforeAnchor = false
            finishGameOver(message: L10n.t("earTraining.noChordTimings", locale: locale, namespace: "game"))
            return
        }

        targets = preparedTargets
        updatePhraseMusicalEndSec(for: phrase)
        applyKeyboardScrollAnchor(
            maxMidi: Self.resolveKeyboardScrollMaxMidi(attacks: xmlAttacks, targets: preparedTargets),
            attacks: xmlAttacks
        )
        resetPhraseRuntimeState()
        targetMaxMeasure = targets.lazy.map(\.measureNumber).max() ?? 1
        audioAnchorSec = stage.resolvedOsmdTargetsFromScore && !xmlAttacks.isEmpty
            ? resolveEffectiveTargetTimeSec(Double(phrase.audioAnchorMs ?? 0) / 1000) : 0

        let prepared = await audioPreparedTask
        if Task.isCancelled || phraseRunId != runId { return }
        guard prepared else {
            audio.emitNegativePhraseTimelineBeforeAnchor = false
            handleAudioStartFailureBeforePlayback()
            return
        }
        await scheduleOsmdPhraseAudioAndCountIn(
            at: index,
            phrase: phrase,
            audioURL: audioURL,
            runId: runId
        )
    }

    /// 譜面・リズム準備後に OSMD の count-in と出力確認付きフレーズ予約だけ行う。
    private func scheduleOsmdPhraseAudioAndCountIn(
        at index: Int,
        phrase: EarTrainingPhraseDetail,
        audioURL: URL,
        runId: Int
    ) async {
        guard !Task.isCancelled, phraseRunId == runId else { return }
        audio.phrasePitchSemitones = Float(effectivePracticeTransposeOffset())
        audio.phrasePlaybackSpeedPercent = Float(effectivePracticeSpeedPercent())

        if !timingCalibrationMode {
            // SwiftUI が新しい XML と run を反映し、そのスロットの表示が確定するまで待つ。
            for await state in $scoreState.values {
                guard !Task.isCancelled, phraseRunId == runId else { return }
                if state == .failed {
                    finishGameOver(message: scoreLoadError)
                    return
                }
                if state == .active || state == .windowReady { break }
            }
        }
        guard !Task.isCancelled, phraseRunId == runId else { return }
        bindScoreFeedback()
        syncPlayheadForTimeline(-countInDurationSec, animating: false)
        scoreTimelineArmed = true
        preloadUpcomingPhrases(at: index, runId: runId)
        publishSnapshot()

        if tutorialHooks != nil {
            scheduleTutorialOsmdTimedDialogue(loopIndex: tutorialOsmdLoopCount, runId: runId)
        }

        let onStarted: () -> Void = { [weak self] in
            guard let self else { return }
            guard self.phraseRunId == runId else { return }
            self.phraseAudioStartAutoRetryCount = 0
            self.audio.emitNegativePhraseTimelineBeforeAnchor = false
            self.countInValue = 0
            self.gameState = .playingPhrase
            self.statusText = self.copy.phraseLabel(indexOneBased: index + 1)
            self.startTutorialDrumIfNeeded(phraseAudioUrl: phrase.audioUrl)
            self.handleAudioTimeUpdate(currentTime: 0)
            self.publishSnapshot()
        }

        #if DEBUG
        Log.battle.debug("OSMD phrase=\(index) timing=\(self.timingSource.rawValue, privacy: .public) anchorMs=\(self.audioAnchorSec * 1000)")
        #endif

        let pipelineReady = await audio.ensureOsmdOutputPipelineReady()
        guard !Task.isCancelled, phraseRunId == runId else { return }
        guard pipelineReady else {
            audio.emitNegativePhraseTimelineBeforeAnchor = false
            handleAudioStartFailureBeforePlayback(retryScheduleOnly: true, phraseIndex: index, runId: runId)
            return
        }

        audio.emitNegativePhraseTimelineBeforeAnchor = true
        if let meta = audio.schedulePreparedPhraseWithCountIn(
            url: audioURL,
            countInBeats: countInBeatsForPhrase(at: index),
            bpm: resolveEffectivePracticeBpm(),
            skipLeadIn: EarTrainingOsmdSeamlessPhrase.shouldSkipPhraseLeadInOnRestart(
                phraseIndex: index,
                libraryLap: library == nil ? 1 : libraryProgress.lap
            ) && countInBeatsForPhrase(at: index) == 0,
            onOutputStart: { [weak self] success in
                guard let self, self.phraseRunId == runId else { return }
                guard success else {
                    self.handleAudioStartFailureBeforePlayback(
                        retryScheduleOnly: true,
                        phraseIndex: index,
                        runId: runId
                    )
                    return
                }
                if self.usesChainedPlayback {
                    let anchor = self.audio.phrasePlaybackAnchorHost()
                    if anchor != 0, index == 0 || self.audio.sessionMusicalAnchorHost() == 0 {
                        self.audio.setSessionMusicalAnchor(hostTime: anchor)
                        self.seamlessMusicalDurations = []
                    }
                }
                onStarted()
            }
        ) {
            countdownTask = Task { @MainActor [weak self] in
                await self?.runCountInDisplayOnly(meta: meta)
            }
        } else {
            audio.emitNegativePhraseTimelineBeforeAnchor = false
            handleAudioStartFailureBeforePlayback(retryScheduleOnly: true, phraseIndex: index, runId: runId)
        }
    }

    private func handleAudioStartFailureBeforePlayback(
        retryScheduleOnly: Bool = false,
        phraseIndex retryIndex: Int? = nil,
        runId retryRunId: Int? = nil
    ) {
        guard EarTrainingOsmdAudioStartRecovery.shouldTreatAsPrePlaybackFailure(gameState: gameState) else {
            finishGameOver(message: copy.audioFailed)
            return
        }
        let index = retryIndex ?? phraseIndex
        let runId = retryRunId ?? phraseRunId
        if EarTrainingOsmdAudioStartRecovery.canAutoRetry(autoRetryCount: phraseAudioStartAutoRetryCount),
           phrases.indices.contains(index) {
            phraseAudioStartAutoRetryCount += 1
            countdownTask?.cancel()
            audio.stopPhrase()
            audio.emitNegativePhraseTimelineBeforeAnchor = false
            scoreTimelineArmed = false
            syncPlayheadForTimeline(-countInDurationSec, animating: false)
            countInValue = 0
            statusText = copy.countIn
            publishSnapshot()
            phrasePrepareTask?.cancel()
            phrasePrepareTask = Task { @MainActor [weak self] in
                await self?.retryOsmdPhraseAudioStart(
                    at: index,
                    runId: runId,
                    scheduleOnly: retryScheduleOnly
                )
            }
            return
        }
        recoverToIdleAfterAudioStartFailure()
    }

    /// 出力確認前の失敗を 1 回再試行する。`scheduleOnly` のときはリズム再構築を省略する。
    private func retryOsmdPhraseAudioStart(at index: Int, runId: Int, scheduleOnly: Bool) async {
        guard phraseRunId == runId, gameState == .countIn else { return }
        guard phrases.indices.contains(index) else {
            recoverToIdleAfterAudioStartFailure()
            return
        }
        let phrase = phrases[index]
        guard let audioURL = URL(string: phrase.audioUrl.trimmingCharacters(in: .whitespacesAndNewlines)),
              audioURL.scheme != nil
        else {
            recoverToIdleAfterAudioStartFailure()
            return
        }
        if scheduleOnly {
            let reprepared = await audio.preparePhraseForImmediatePlayback(url: audioURL)
            guard !Task.isCancelled, phraseRunId == runId else { return }
            guard reprepared else {
                recoverToIdleAfterAudioStartFailure()
                return
            }
            await scheduleOsmdPhraseAudioAndCountIn(
                at: index,
                phrase: phrase,
                audioURL: audioURL,
                runId: runId
            )
            return
        }
        await prepareAndSchedulePhrase(at: index)
    }

    private func recoverToIdleAfterAudioStartFailure() {
        if library != nil {
            pauseLibrary(message: copy.audioFailed)
            return
        }
        guard gameState != .idle else { return }
        cancelAllTasks()
        audio.stopDrumLoop()
        audio.stopPhrase()
        audio.emitNegativePhraseTimelineBeforeAnchor = false
        scoreTimelineArmed = false
        countInValue = 0
        targets = []
        resetPhraseRuntimeState()
        phraseAudioStartAutoRetryCount = 0
        gameState = .idle
        lobbyFailed = true
        statusText = copy.audioFailed
        publishSnapshot()
    }

    private func resetPhraseRuntimeState() {
        resetScoreFeedback()
        activeTargetIndices.removeAll(keepingCapacity: true)
        lastInputAtByNote.removeAll(keepingCapacity: true)
        nextActiveTargetIndex = 0
        nextMissTargetIndex = 0
        nextHammerTargetIndex = 0
        nextApproachTargetIndex = 0
        nextAutoCompleteTargetIndex = 0
        parryChainAnchor = nil
        completedTargetCount = 0
        failedTargetCount = 0
        runtimeCompletedTargetCount = 0
        runtimeFailedTargetCount = 0
        phraseAccuracy = 0
        phraseEnding = false
        enemyAttackGaugePercent = 0
        nextLyricQuoteIndex = 0
        scene?.setPlayerQuote(nil)
        syncLibraryHp()
    }

    private func runCountInDisplayOnly(meta: EarTrainingScheduledCountInPhrase) async {
        let beats = meta.countInBeats
        guard beats > 0 else {
            countInValue = 0
            publishSnapshot()
            return
        }
        countInValue = 0
        statusText = copy.countIn
        publishSnapshot()
        for beatIndex in 0..<beats {
            let targetClick = meta.scheduledAtSec + meta.leadInSec + Double(beatIndex) * meta.beatDurationSec
            let sleepSec = targetClick - CACurrentMediaTime()
            if sleepSec > 0 {
                try? await Task.sleep(nanoseconds: UInt64(sleepSec * 1_000_000_000))
            }
            guard !Task.isCancelled, gameState == .countIn else { return }
            countInValue = max(beats - beatIndex, 1)
            statusText = copy.countIn
            publishSnapshot()
        }
    }

    private func prepareMusicXML(for phrase: EarTrainingPhraseDetail) async -> MusicXmlPrepared? {
        let cacheKey = Self.musicXmlCacheKey(phraseId: phrase.id)
        if let cached = musicXMLCache[cacheKey] { return cached }
        guard let rawURL = phrase.musicXmlUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
              !rawURL.isEmpty, let text = await EarTrainingMusicXmlTextCache.fetchOrLoad(url: rawURL),
              !Task.isCancelled else { return nil }
        let prepared = await Self.normalizeScore(text, stage: stage)
        guard !Task.isCancelled else { return nil }
        musicXMLCache[cacheKey] = prepared
        return prepared
    }

    nonisolated private static func normalizeScore(_ text: String, stage: EarTrainingStageDetail) async -> MusicXmlPrepared {
        let prepared = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXmlWithMeta(text, phraseRelativeMeasures: true)
        let baseDisplayXml = EarTrainingChordOsmdMusicXmlNormalizer.stripLyricsFromMusicXml(prepared.xml)
        let lyricEvents = EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdMusicXmlLyrics(
            prepared.xml,
            bpm: Double(stage.bpm),
            beatsPerMeasure: stage.beatsPerMeasure,
            isSwing: stage.resolvedIsSwing
        )
        return MusicXmlPrepared(
            baseRhythmXml: prepared.xml,
            baseDisplayXml: baseDisplayXml,
            maxStaffLayers: prepared.maxStaffLayers,
            lyricEvents: lyricEvents
        )
    }

    private func displayXml(for phrase: EarTrainingPhraseDetail, cached: MusicXmlPrepared) -> String {
        if let xml = displayCache[phrase.id] { return xml }
        let offset = effectivePracticeTransposeOffset()
        let rhythmXml = EarTrainingMusicXmlTransposer.applyPracticeTransposeToMusicXml(cached.baseRhythmXml, offset: offset)
        let displaySource = EarTrainingChordOsmdMusicXmlNormalizer.resolveChordOsmdBattleDisplaySourceXml(
            showScoreLyricsInBattle: stage.resolvedShowScoreLyricsInBattle,
            baseRhythmXml: cached.baseRhythmXml,
            baseDisplayXml: cached.baseDisplayXml,
            transposedRhythmXml: rhythmXml,
            transposeOffset: offset
        )
        let notationDisplayXml = EarTrainingMusicXmlTransposer.applyNotationInstrumentToDisplayMusicXml(displaySource)
        let displayXml = EarTrainingChordOsmdMusicXmlNormalizer.applyGuideNoteColors(notationDisplayXml)
        displayCache[phrase.id] = displayXml
        return displayXml
    }

    private func applyMusicXmlPrepared(_ cached: MusicXmlPrepared, phrase: EarTrainingPhraseDetail) {
        let offset = effectivePracticeTransposeOffset()
        let rhythmXml = EarTrainingMusicXmlTransposer.applyPracticeTransposeToMusicXml(cached.baseRhythmXml, offset: offset)
        let displayXml = displayXml(for: phrase, cached: cached)
        let rhythm = preparedRhythms[phrase.id]
        let attacks = rhythm.flatMap { $0.offset == offset ? $0.attacks : nil }
            ?? EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdMusicXmlAttacks(rhythmXml)
        let lyricEvents = offset == 0
            ? cached.lyricEvents
            : EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdMusicXmlLyrics(
                rhythmXml,
                bpm: Double(stage.bpm),
                beatsPerMeasure: stage.beatsPerMeasure,
                isSwing: stage.resolvedIsSwing
            )
        let originalFifths = EarTrainingMusicXmlTransposer.readKeyFifths(fromMusicXml: cached.baseRhythmXml)
        practiceOriginalKeyFifths = originalFifths
        practiceOriginalKeyName = EarTrainingMusicXmlTransposer.preferredKeyName(fifths: originalFifths)
        if musicXMLText != displayXml {
            musicXMLText = displayXml
        }
        musicXMLMaxStaffLayers = cached.maxStaffLayers
        rhythmAttacks = attacks
        phraseLyricEvents = lyricEvents
        applyKeyboardScrollAnchor(maxMidi: Self.maxMidiFromAttacks(attacks), attacks: attacks)
    }

    private func applyKeyboardScrollAnchor(maxMidi: Int?, attacks: [ChordOsmdMusicXmlAttack] = []) {
        if let maxMidi {
            keyboardScrollAnchorMidi = SurvivalPhraseKeyboardScroll.scrollAnchorWhiteMidi(maxPhraseMidi: maxMidi)
        } else {
            keyboardScrollAnchorMidi = stageFallbackKeyboardScrollAnchorMidi
        }
        refreshKeyboardDisplayRange(attacks: attacks)
    }

    func refreshKeyboardDisplayRangeForPreferencesChange() {
        refreshKeyboardDisplayRange(attacks: rhythmAttacks)
    }

    private func refreshKeyboardDisplayRange(attacks: [ChordOsmdMusicXmlAttack] = []) {
        let effectiveAttacks = attacks.isEmpty ? rhythmAttacks : attacks
        var midis = EarTrainingKeyboardScroll.allPitchMidis(in: stage)
        for attack in effectiveAttacks {
            midis.append(contentsOf: attack.midis)
        }
        keyboardDisplayRange = PianoKeyboardScrollGeometry.resolveDisplayKeyboardRange(
            noteMidis: midis,
            displayMode: PianoKeyboardDisplayPreferences.load()
        )
    }

    /// 鍵盤スクロールは MusicXML 譜面の音域を優先し、パース済みアタックが無いときだけ判定ターゲットへフォールバックする。
    private static func resolveKeyboardScrollMaxMidi(
        attacks: [ChordOsmdMusicXmlAttack],
        targets: [RhythmTarget]
    ) -> Int? {
        if let fromAttacks = maxMidiFromAttacks(attacks), !attacks.isEmpty {
            return fromAttacks
        }
        return maxMidiFromTargets(targets)
    }

    private static func maxMidiFromAttacks(_ attacks: [ChordOsmdMusicXmlAttack]) -> Int? {
        var maxValue: Int?
        for attack in attacks {
            for midi in attack.midis {
                if maxValue == nil || midi > maxValue! {
                    maxValue = midi
                }
            }
        }
        return maxValue
    }

    private static func maxMidiFromTargets(_ targets: [RhythmTarget]) -> Int? {
        var maxValue: Int?
        for target in targets {
            for midi in target.midiCounts.keys {
                if maxValue == nil || midi > maxValue! {
                    maxValue = midi
                }
            }
        }
        return maxValue
    }

    private func maybePreScheduleSeamlessNext(phraseTimeSec: Double, runId: Int) {
        guard usesChainedPlayback, !phraseEnding else { return }
        guard EarTrainingOsmdSeamlessPhrase.shouldBeginPreSchedule(
            phraseTimelineSec: phraseTimeSec,
            musicalDurationSec: phraseMusicalEndSec
        ) else { return }
        let currentIndex = phraseIndex
        let nextIndex: Int
        if let library {
            guard let resolved = library.settings.next(after: currentIndex, lap: libraryProgress.lap) else { return }
            nextIndex = resolved
        } else {
            nextIndex = (currentIndex + 1) % max(1, phrases.count)
        }
        let preKey = "\(runId):\(currentIndex)->\(nextIndex)"
        if seamlessPreScheduleKey == preKey { return }
        seamlessPreScheduleKey = preKey
        seamlessPreScheduleTask?.cancel()
        seamlessPreScheduleTask = Task { @MainActor [weak self] in
            guard let self, !Task.isCancelled, self.phraseRunId == runId else { return }
            let nextPhrase = self.phrases[nextIndex]
            guard let audioURL = URL(string: nextPhrase.audioUrl.trimmingCharacters(in: .whitespacesAndNewlines)),
                  audioURL.scheme != nil else {
                self.seamlessPreScheduleKey = nil
                return
            }
            #if DEBUG
            let cacheHitBeforePreload = self.audio.isDecodedPhraseCached(url: audioURL)
            #endif
            let assetsReady = await self.preloadAssets(at: nextIndex)
            guard !Task.isCancelled, assetsReady, self.phraseRunId == runId else {
                self.seamlessPreScheduleKey = nil
                return
            }
            let rhythm = await self.prepareRhythm(for: nextPhrase)
            guard !Task.isCancelled, let rhythm, self.phraseRunId == runId else {
                self.seamlessPreScheduleKey = nil
                return
            }
            guard let cached = self.musicXMLCache[Self.musicXmlCacheKey(phraseId: nextPhrase.id)] else {
                self.seamlessPreScheduleKey = nil
                return
            }
            self.publishScoreWindow(at: currentIndex)
            for await state in self.$scoreState.values {
                guard !Task.isCancelled, self.phraseRunId == runId else { return }
                if state == .failed {
                    self.seamlessPreScheduleKey = nil
                    return
                }
                if state == .active || state == .windowReady { break }
            }
            guard !Task.isCancelled, self.phraseRunId == runId else { return }
            let anchor = self.audio.sessionMusicalAnchorHost()
            guard anchor != 0 else {
                self.seamlessPreScheduleKey = nil
                return
            }
            let beatDurationSec = 60.0 / Double(max(1, self.resolveEffectivePracticeBpm()))
            let priorMusical = self.seamlessMusicalDurations + [self.phraseMusicalEndSec]
            let audibleHost = EarTrainingOsmdSeamlessPhrase.phraseStartHostTime(
                sessionAnchorHostTime: anchor,
                priorPhraseMusicalDurationsSec: priorMusical,
                beatDurationSec: beatDurationSec
            )
            let scheduleToken = self.audio.currentPlaybackToken()
            let preparedTargets = rhythm.targets
            #if DEBUG
            let pcmSec = self.audio.decodedPhraseDurationSec(url: audioURL) ?? -1
            Log.battle.debug(
                "OSMD chain \(currentIndex)->\(nextIndex) cacheHit=\(cacheHitBeforePreload) pcmSec=\(pcmSec) musicalSec=\(self.phraseMusicalEndSec)"
            )
            #endif
            let scheduled = self.audio.scheduleDecodedPhraseChainAt(
                url: audioURL,
                audibleHostTime: audibleHost,
                scheduleToken: scheduleToken,
                onPhraseStarted: { [weak self] in
                    guard let self, self.phraseRunId == runId else { return }
                    self.seamlessMusicalDurations.append(self.phraseMusicalEndSec)
                    self.seamlessChainHandoff = true
                    let pendingJudgmentEndSec = self.resolvePhraseLoopEndSec()
                    self.phraseIndex = nextIndex
                    if self.library != nil {
                        self.resetScoreFeedback()
                        self.libraryPendingJudgmentEndSec = pendingJudgmentEndSec
                        self.libraryJudgmentOffsetSec = self.phraseMusicalEndSec
                        self.libraryPendingNextIndex = nextIndex
                        self.libraryPendingNextTargets = preparedTargets
                        self.libraryPendingNextPhrase = nextPhrase
                        self.libraryPendingNextXml = cached
                        self.applyMusicXmlPrepared(cached, phrase: nextPhrase)
                        self.publishScoreWindow(at: nextIndex)
                        self.statusText = self.copy.phraseLabel(indexOneBased: nextIndex + 1)
                        self.seamlessPreScheduleKey = nil
                        self.publishSnapshot()
                        return
                    }
                    self.retireTargetsForSeamlessHandoff()
                    self.seamlessPendingGradeTargets = self.targets
                    self.seamlessPendingCompletedCount = self.runtimeCompletedTargetCount
                    self.targets = preparedTargets
                    self.resetPhraseRuntimeState()
                    self.updatePhraseMusicalEndSec(for: nextPhrase)
                    self.applyMusicXmlPrepared(cached, phrase: nextPhrase)
                    self.publishScoreWindow(at: nextIndex)
                    self.bindScoreFeedback()
                    self.targetMaxMeasure = preparedTargets.lazy.map(\.measureNumber).max() ?? 1
                    self.nextHammerTargetIndex = 0
                    self.nextApproachTargetIndex = 0
                    self.nextMissTargetIndex = 0
                    self.nextAutoCompleteTargetIndex = 0
                    self.statusText = self.copy.phraseLabel(indexOneBased: nextIndex + 1)
                    self.seamlessPreScheduleKey = nil
                    self.publishSnapshot()
                }
            )
            if !scheduled {
                #if DEBUG
                Log.battle.debug("OSMD chain \(currentIndex)->\(nextIndex) schedule failed; keep current phrase")
                #endif
                self.seamlessPreScheduleKey = nil
            }
        }
    }

    private func handleAudioTimeUpdate(currentTime: Double) {
        guard !phraseEnding else { return }
        guard gameState == .countIn || gameState == .playingPhrase else { return }

        let audioTime: Double
        if let wallClock = osmdPhraseTimelineSecNow() {
            audioTime = gameState == .countIn ? wallClock : max(0, wallClock)
        } else {
            audioTime = gameState == .countIn ? currentTime : max(0, currentTime)
        }
        let phraseTime = gameState == .playingPhrase
            ? EarTrainingOsmdSeamlessPhrase.libraryJudgmentTimelineSec(
                audioTimelineSec: audioTime,
                judgmentOffsetSec: libraryJudgmentOffsetSec
            )
            : audioTime

        if gameState == .playingPhrase {
            maybePreScheduleSeamlessNext(phraseTimeSec: audioTime, runId: phraseRunId)
        }

        syncPlayheadForTimeline(audioTime, animating: true)
        advanceScorePulses(at: phraseTime)
        openJudgmentWindows(at: phraseTime)
        throwDueHammers(at: phraseTime)
        spawnDueApproachCircles(at: phraseTime)
        autoCompleteDueTargetsInTimingCalibration(at: phraseTime)
        failExpiredTargets(at: phraseTime)
        if NoteInputPreferences.inputMethod == .voice {
            let earlySec = resolveEffectiveTimingWindowSec(Self.judgmentWindowEarlySec)
            let lateSec = resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec)
            let nextCandidates = ExpectedPitchCandidateCollectors.collectChordOsmd(
                targetCount: targets.count,
                phraseTimeSec: phraseTime,
                judgedTargetTimeSec: { [self] index in
                    resolveCalibratedTargetTimeSec(targets[index].targetTimeSec)
                },
                runtimeAt: { [self] index in
                    chordOsmdExpectedPitchRuntime(at: index)
                },
                earlySec: earlySec,
                lateSec: lateSec,
                targetMidisAt: { [self] index in
                    Array(targets[index].midiCounts.keys)
                }
            )
            if nextCandidates != voiceExpectedPitchCandidates {
                voiceExpectedPitchCandidates = nextCandidates
                NoteInputManager.shared.setExpectedPitchCandidates(nextCandidates)
            }
        }
        refreshPracticeVoicingHints()
        applyMusicXmlLyricQuotesIfNeeded(phraseTime: phraseTime)

        guard gameState == .playingPhrase else { return }
        if let pendingEnd = libraryPendingJudgmentEndSec {
            if EarTrainingOsmdSeamlessPhrase.shouldFinalizeLibraryPendingGrade(
                judgmentTimeSec: phraseTime,
                pendingJudgmentEndSec: pendingEnd
            ) {
                finalizeLibraryPendingGrade()
            }
            return
        }
        if phraseTime >= resolvePhraseLoopEndSec() {
            finishCurrentPhraseIfNeeded()
        }
    }

    private func finalizeLibraryPendingGrade() {
        guard library != nil, libraryPendingJudgmentEndSec != nil else { return }
        failRemainingTargets()
        libraryProgress.settle(
            hits: runtimeCompletedTargetCount,
            misses: runtimeFailedTargetCount,
            nextIndex: libraryPendingNextIndex
        )
        guard let nextIndex = libraryPendingNextIndex,
              let nextTargets = libraryPendingNextTargets,
              let nextPhrase = libraryPendingNextPhrase,
              let nextXml = libraryPendingNextXml else {
            clearLibraryPendingGrade()
            phraseEnding = true
            endLibrary(completed: true)
            return
        }
        clearLibraryPendingGrade()
        phraseIndex = nextIndex
        targets = nextTargets
        resetPhraseRuntimeState()
        updatePhraseMusicalEndSec(for: nextPhrase)
        applyMusicXmlPrepared(nextXml, phrase: nextPhrase)
        publishScoreWindow(at: nextIndex)
        bindScoreFeedback()
        targetMaxMeasure = nextTargets.lazy.map(\.measureNumber).max() ?? 1
        nextHammerTargetIndex = 0
        nextApproachTargetIndex = 0
        nextMissTargetIndex = 0
        nextAutoCompleteTargetIndex = 0
        phraseEnding = false
        seamlessChainHandoff = false
        seamlessPreScheduleKey = nil
        gameState = .playingPhrase
        statusText = copy.phraseLabel(indexOneBased: nextIndex + 1)
        publishSnapshot()
    }

    private func resolvePhraseLoopEndSec() -> Double {
        guard phrases.indices.contains(phraseIndex) else { return 0 }
        let phrase = phrases[phraseIndex]
        let lastTargetEnd = resolveCalibratedTargetTimeSec(targets.last?.targetTimeSec ?? 0)
            + resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec) + Self.hammerImpactOffsetSec
        let scaledLoopDuration = EarTrainingPracticeSpeed.scalePracticePhraseLoopEndSec(
            phrase.loopDurationSec,
            speedPercent: effectivePracticeSpeedPercent()
        )
        if library != nil {
            return max(phraseMusicalEndSec, lastTargetEnd + EarTrainingChordOsmdTiming.voiceJudgmentArrivalGraceSec)
        }
        return max(scaledLoopDuration, lastTargetEnd) + Self.phraseEndPaddingSec
    }

    private func applyMusicXmlLyricQuotesIfNeeded(phraseTime: Double) {
        guard !phraseLyricEvents.isEmpty else { return }
        while nextLyricQuoteIndex < phraseLyricEvents.count,
              phraseTime + 1e-9 >= resolveCalibratedTargetTimeSec(phraseLyricEvents[nextLyricQuoteIndex].targetTimeSec)
        {
            scene?.setPlayerQuote(phraseLyricEvents[nextLyricQuoteIndex].text)
            nextLyricQuoteIndex += 1
        }
    }

    private func refreshPracticeVoicingHints() {
        guard practiceMode || stage.resolvedShowKeyboardHintsInBattle else {
            if !voicingHintIntensities.isEmpty {
                voicingHintIntensities = [:]
            }
            return
        }
        guard gameState == .countIn || gameState == .playingPhrase else {
            if !voicingHintIntensities.isEmpty {
                voicingHintIntensities = [:]
            }
            return
        }
        let audioTime: Double
        if let wallClock = osmdPhraseTimelineSecNow() {
            audioTime = gameState == .countIn ? wallClock : max(0, wallClock)
        } else {
            audioTime = gameState == .countIn ? audio.phraseJudgmentTimelineSecNow() : max(0, audio.phraseJudgmentTimelineSecNow())
        }
        let phraseTime = gameState == .playingPhrase
            ? EarTrainingOsmdSeamlessPhrase.libraryJudgmentTimelineSec(
                audioTimelineSec: audioTime,
                judgmentOffsetSec: libraryJudgmentOffsetSec
            )
            : audioTime
        let hintDurationSec = resolveEffectiveTimingWindowSec(Self.voicingHintDurationSec)
        var next: [Int: VoicingHintIntensity] = [:]
        for target in targets {
            if target.completed || target.failed {
                continue
            }
            let judged = resolveCalibratedTargetTimeSec(target.targetTimeSec)
            guard EarTrainingChordOsmdTiming.isWithinVoicingHintWindow(
                phraseTimeSec: phraseTime,
                judgedTargetTimeSec: judged,
                durationSec: hintDurationSec
            ) else {
                continue
            }
            for (midi, count) in target.remainingMidiCounts where count > 0 {
                next[midi] = .strong
            }
        }
        if next != voicingHintIntensities {
            voicingHintIntensities = next
        }
    }

    private func updateActiveMeasure(for time: Double) -> Int {
        let beatDuration = 60.0 / Double(max(1, resolveEffectivePracticeBpm()))
        let measureDuration = beatDuration * Double(max(1, stage.beatsPerMeasure))
        guard measureDuration > 0 else { return max(1, activeMeasureNumber) }
        let rawMeasure = Int(floor(time / measureDuration)) + 1
        /// Web の `tickerMeasureCount`（phrase.loop_duration_sec から算出）と揃える
        let loopMeasureCapFromPhraseDuration: Int
        if phrases.indices.contains(phraseIndex), phrases[phraseIndex].loopDurationSec > 0 {
            loopMeasureCapFromPhraseDuration = min(
                512,
                max(1, Int(ceil(phrases[phraseIndex].loopDurationSec / measureDuration)))
            )
        } else {
            loopMeasureCapFromPhraseDuration = stage.loopMeasures
        }
        let maxMeasure = max(loopMeasureCapFromPhraseDuration, stage.loopMeasures, targetMaxMeasure)
        let nextMeasure = max(1, min(maxMeasure, rawMeasure))
        if nextMeasure != activeMeasureNumber {
            activeMeasureNumber = nextMeasure
        }
        return nextMeasure
    }

    private func resetScoreFeedback() {
        scoreFeedbackEpoch += 1
        nextScorePulseIndex = 0
        lastScorePulseTime = nil
        osmdCoordinator?.resetScoreFeedback()
    }

    private func resetScorePulseClock() {
        osmdCoordinator?.stopScorePulses()
        lastScorePulseTime = nil
    }

    private func bindScoreFeedback() {
        guard !timingCalibrationMode, libraryPendingJudgmentEndSec == nil,
              !targets.isEmpty, scoreRunId == phraseRunId, battleSlotOrder.first == phraseIndex else { return }
        // 同じ run・同じスロットの連続ループでも epoch は異なる。表示 ID はこの演奏内の添字。
        osmdCoordinator?.bindScoreFeedback(run: phraseRunId, slot: phraseIndex, epoch: scoreFeedbackEpoch) {
            targets.indices.compactMap { index in
                guard let attack = targets[index].scoreAttack, let part = attack.partIndex else { return nil }
                return EarTrainingOSMDScoreWebView.FeedbackTarget(
                    id: String(index), measureNumber: attack.measureNumber,
                    beatStartInMeasure: attack.beatStartInMeasure, partIndex: part,
                    staff: attack.staff ?? 1, count: attack.midis.count, voice: attack.voice,
                    completed: targets[index].completed
                )
            }
        }
    }

    private func advanceScorePulses(at time: Double) {
        guard !timingCalibrationMode, libraryPendingJudgmentEndSec == nil, time.isFinite else { return }
        if let previous = lastScorePulseTime, time < previous - 0.01 || time - previous > 0.25 {
            resetScorePulseClock()
        }
        lastScorePulseTime = time
        while nextScorePulseIndex < targets.count {
            let start = nextScorePulseIndex
            let due = resolveCalibratedTargetTimeSec(targets[start].targetTimeSec)
            guard due <= time + 1e-9 else { return }
            repeat {
                nextScorePulseIndex += 1
            } while nextScorePulseIndex < targets.count &&
                abs(targets[nextScorePulseIndex].targetTimeSec - targets[start].targetTimeSec) < 1e-9

            // 再開・時刻ジャンプで過ぎた発音はまとめて再生しない。
            let untilNext = nextScorePulseIndex < targets.count
                ? resolveCalibratedTargetTimeSec(targets[nextScorePulseIndex].targetTimeSec) - time
                : 0.1
            guard time - due < 0.1, untilNext > 0 else { continue }
            osmdCoordinator?.pulseScoreNotes(
                epoch: scoreFeedbackEpoch, indices: start..<nextScorePulseIndex,
                durationMs: Int(min(0.1, untilNext) * 1000)
            ) { index in
                targets[index].scoreAttack != nil && !targets[index].completed && !targets[index].failed
            }
        }
    }

    private func syncPlayheadForTimeline(_ phraseTimeSec: Double, animating: Bool) {
        let playheadTimeSec = EarTrainingOsmdTimingAdjustment.playheadTimelineSec(
            phraseTimelineSec: phraseTimeSec - audioAnchorSec,
            timingAdjustmentMs: timingAdjustmentMs
        )
        let measureNumber = playheadTimeSec < 0 ? 1 : updateActiveMeasure(for: playheadTimeSec)
        osmdCoordinator?.syncPlayhead(
            phraseTimelineSec: playheadTimeSec,
            activeMeasureNumber: measureNumber,
            measureDurationSec: effectiveMeasureDurationSec,
            animating: animating
        )
    }

    private func openJudgmentWindows(at time: Double) {
        let judgmentWindowEarly = resolveEffectiveTimingWindowSec(Self.judgmentWindowEarlySec)
        while nextActiveTargetIndex < targets.count {
            let target = targets[nextActiveTargetIndex]
            guard time >= resolveCalibratedTargetTimeSec(target.targetTimeSec) - judgmentWindowEarly else { break }
            activeTargetIndices.append(nextActiveTargetIndex)
            nextActiveTargetIndex += 1
        }
        compactActiveTargets(currentTime: time)
    }

    private func throwDueHammers(at time: Double) {
        while nextHammerTargetIndex < targets.count {
            let target = targets[nextHammerTargetIndex]
            let throwTime = resolveCalibratedTargetTimeSec(target.targetTimeSec) - hammerLeadSec()
            guard time >= throwTime else { break }
            let impactTime = resolveCalibratedTargetTimeSec(target.targetTimeSec) + Self.hammerImpactOffsetSec
            let travel = max(0.12, impactTime - time)
            let effectId = triggerBattleEffect(
                kind: .osmdHammer,
                label: nil,
                damage: libraryMaxHp != nil ? 1 : nil,
                phraseNoteCount: nil,
                travelDurationSec: travel
            )
            let targetIndex = nextHammerTargetIndex
            targets[targetIndex].hammerEffectId = effectId
            registerBattleEffectImpact(effectId: effectId) { [weak self] in
                self?.handleHammerImpact(targetIndex: targetIndex)
            }
            nextHammerTargetIndex += 1
        }
    }

    private func spawnDueApproachCircles(at time: Double) {
        let leadSec = approachLeadSec()
        let wallNowMs = CACurrentMediaTime() * 1000
        while nextApproachTargetIndex < targets.count {
            let target = targets[nextApproachTargetIndex]
            let judged = resolveCalibratedTargetTimeSec(target.targetTimeSec)
            let spawnTime = judged - leadSec
            guard time >= spawnTime else { break }
            if targets[nextApproachTargetIndex].completed || targets[nextApproachTargetIndex].failed {
                nextApproachTargetIndex += 1
                continue
            }
            let timing = EarTrainingBattleOsuCircleTiming.resolvePerfTiming(
                judgedPhraseTimeSec: judged,
                phraseTimeSec: time,
                approachLeadSec: leadSec,
                wallNowMs: wallNowMs
            )
            let effectId = triggerBattleEffect(
                kind: .osmdApproachCircle,
                label: nil,
                damage: nil,
                phraseNoteCount: nil,
                approachStartMs: timing.approachStartMs,
                judgedMs: timing.judgedMs,
                osuCircleLayoutIndex: nextApproachTargetIndex,
                osuCircleNoteLabels: EarTrainingBattleOsuCircleNoteLabels.resolve(
                    from: Array(target.midiCounts.keys),
                    musicXmlSpellings: target.noteSpellings
                ),
                osuCircleColorIndex: EarTrainingBattleOsuCircleColors.resolveColorIndex(
                    measureNumber: target.measureNumber,
                    loopMeasures: stage.loopMeasures
                )
            )
            targets[nextApproachTargetIndex].osuCircleEffectId = effectId
            nextApproachTargetIndex += 1
        }
    }

    private func syncActiveOsuApproachCircleTimings() {
        guard let phraseTime = osmdPhraseTimelineSecNow() else { return }
        let leadSec = approachLeadSec()
        let wallNowMs = CACurrentMediaTime() * 1000
        var updates: [(commandId: Int, approachStartMs: Double, judgedMs: Double)] = []
        for target in targets where !target.completed && !target.failed {
            guard let effectId = target.osuCircleEffectId else { continue }
            let judged = resolveCalibratedTargetTimeSec(target.targetTimeSec)
            let timing = EarTrainingBattleOsuCircleTiming.resolvePerfTiming(
                judgedPhraseTimeSec: judged,
                phraseTimeSec: phraseTime,
                approachLeadSec: leadSec,
                wallNowMs: wallNowMs
            )
            updates.append((effectId, timing.approachStartMs, timing.judgedMs))
        }
        if !updates.isEmpty {
            scene?.resyncOsuApproachCircles(updates: updates)
        }
    }

    private func autoCompleteDueTargetsInTimingCalibration(at time: Double) {
        guard timingCalibrationMode else { return }
        while nextAutoCompleteTargetIndex < targets.count {
            let judged = resolveCalibratedTargetTimeSec(targets[nextAutoCompleteTargetIndex].targetTimeSec)
            guard time + 1e-9 >= judged else { break }
            if targets[nextAutoCompleteTargetIndex].completed == false,
               targets[nextAutoCompleteTargetIndex].failed == false {
                completeTarget(at: nextAutoCompleteTargetIndex, hitPhraseTimeSec: judged)
            }
            nextAutoCompleteTargetIndex += 1
        }
    }

    private func dismissOsuCircle(for targetIndex: Int) {
        guard targets.indices.contains(targetIndex),
              let effectId = targets[targetIndex].osuCircleEffectId else { return }
        _ = triggerBattleEffect(
            kind: .osmdApproachCircleDismiss,
            label: nil,
            damage: nil,
            phraseNoteCount: nil,
            relatedEffectId: effectId
        )
        targets[targetIndex].osuCircleEffectId = nil
    }

    private func clearParryVisualSlowEffect() {
        _ = triggerBattleEffect(kind: .clearParryVisualSlow, label: nil, damage: nil, phraseNoteCount: nil)
    }

    private func resetParryChainState() {
        parryChainAnchor = nil
        clearParryVisualSlowEffect()
    }

    private func failExpiredTargets(at time: Double) {
        let judgmentWindowLate = resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec)
        let arrivalGraceSec = NoteInputPreferences.inputMethod == .voice
            ? EarTrainingChordOsmdTiming.voiceJudgmentArrivalGraceSec
            : 0
        var changed = false
        while nextMissTargetIndex < targets.count {
            let target = targets[nextMissTargetIndex]
            guard time > resolveCalibratedTargetTimeSec(target.targetTimeSec) + judgmentWindowLate + arrivalGraceSec else { break }
            if targets[nextMissTargetIndex].completed == false, targets[nextMissTargetIndex].failed == false {
                dismissOsuCircle(for: nextMissTargetIndex)
                targets[nextMissTargetIndex].failed = true
                changed = true
                resetParryChainState()
                triggerFeedback(.miss)
                statusText = L10n.t("earTraining.miss", locale: locale, namespace: "game")
            }
            nextMissTargetIndex += 1
        }
        if changed {
            updateTargetCounters(publish: false)
            compactActiveTargets(currentTime: time)
        }
    }

    private func completeTarget(at index: Int, hitPhraseTimeSec: Double) {
        guard targets.indices.contains(index) else { return }
        guard targets[index].completed == false, targets[index].failed == false else { return }
        targets[index].completed = true
        if !timingCalibrationMode, libraryPendingJudgmentEndSec == nil, targets[index].scoreAttack != nil {
            osmdCoordinator?.hitScoreNote(epoch: scoreFeedbackEpoch, index: index)
        }
        targets[index].reflected = true
        let incomingHammerEffectId = targets[index].hammerEffectId
        if let incomingHammerEffectId {
            pendingImpactHandlers[incomingHammerEffectId] = nil
        }
        if let circleEffectId = targets[index].osuCircleEffectId {
            _ = triggerBattleEffect(
                kind: .osmdApproachCircleBurst,
                label: nil,
                damage: nil,
                phraseNoteCount: nil,
                relatedEffectId: circleEffectId
            )
            targets[index].osuCircleEffectId = nil
        }
        let chordName = targets[index].label
        let damage: Int
        if libraryMaxHp != nil {
            damage = 1
        } else if practiceMode {
            damage = 0
        } else if usesOsmdAutoCombat {
            damage = EarTrainingOsmdCombatStats.rollHitDamage()
        } else {
            damage = stage.perCorrectNoteDamage
        }
        let reflectRelatedId = incomingHammerEffectId
        let target = targets[index]
        let parryTargets = targets.map {
            EarTrainingChordOsmdParryTarget(
                id: $0.id,
                measureNumber: $0.measureNumber,
                targetTimeSec: $0.targetTimeSec,
                orderIndex: $0.orderIndex
            )
        }
        let parryTarget = EarTrainingChordOsmdParryTarget(
            id: target.id,
            measureNumber: target.measureNumber,
            targetTimeSec: target.targetTimeSec,
            orderIndex: target.orderIndex
        )
        let spanState = EarTrainingChordOsmdParrySpan.resolveSpanState(
            targets: parryTargets,
            target: parryTarget,
            chainAnchor: parryChainAnchor,
            spanMeasures: stage.resolvedHammerLeadMeasures,
            bpm: Double(resolveEffectivePracticeBpm()),
            beatsPerMeasure: stage.beatsPerMeasure,
            isSwing: stage.resolvedIsSwing
        )
        parryChainAnchor = spanState.anchor
        let nextTarget = targets.first(where: { !$0.completed && !$0.failed })
        var visualSlowSustainMs: Double?
        if let finishTarget = spanState.finishTarget, hitPhraseTimeSec.isFinite {
            let sustainPhraseSec = resolveCalibratedTargetTimeSec(finishTarget.targetTimeSec)
                + resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec)
                + Self.hammerImpactOffsetSec
            visualSlowSustainMs = max(0, ceil((sustainPhraseSec - hitPhraseTimeSec) * 1000))
        }
        let effectId = triggerBattleEffect(
            kind: .osmdHammerReflect,
            label: chordName,
            damage: damage,
            phraseNoteCount: nil,
            relatedEffectId: reflectRelatedId,
            precise: Self.parryPreciseRingOnSuccess,
            parryFinishOnly: spanState.isFinish,
            hitPhraseTimeSec: hitPhraseTimeSec,
            effectiveBpm: Double(resolveEffectivePracticeBpm()),
            isSwing: stage.resolvedIsSwing,
            nextTargetPhraseTimeSec: nextTarget.map { resolveCalibratedTargetTimeSec($0.targetTimeSec) },
            extendParryVisualSlow: spanState.extendVisualSlow,
            clearParryVisualSlow: false,
            visualSlowSustainMs: visualSlowSustainMs
        )
        if spanState.isFinish {
            parryChainAnchor = nil
        }
        registerBattleEffectImpact(effectId: effectId) { [weak self] in
            self?.applyEnemyDamage(damage)
        }
        let statusNow = CACurrentMediaTime()
        if statusNow - lastStatusUpdateAt >= Self.statusTextThrottleSec {
            lastStatusUpdateAt = statusNow
            statusText = copy.chordCompleted(chordName: chordName)
        }
        updateTargetCounters(publish: false)
        compactActiveTargets(currentTime: osmdPhraseTimelineSecNow() ?? audio.currentTimeSec)
    }

    private func handleHammerImpact(targetIndex: Int) {
        guard targets.indices.contains(targetIndex) else { return }
        guard targets[targetIndex].completed == false, targets[targetIndex].reflected == false else { return }
        dismissOsuCircle(for: targetIndex)
        if targets[targetIndex].failed == false {
            targets[targetIndex].failed = true
            updateTargetCounters(publish: false)
        }
        resetParryChainState()
        applyMissedHammerDamage()
    }

    /// 連結切替後に着弾した旧フレーズのハンマー。次フレーズのターゲットには触れず、ミスダメージだけ与える。
    private func applyMissedHammerDamage() {
        guard practiceMode == false, tutorialNoCombat == false else { return }
        let damage = usesOsmdAutoCombat ? EarTrainingOsmdCombatStats.missDamage : stage.missDamage
        guard damage > 0 else { return }
        playerHp = max(0, playerHp - damage)
        if playerHp <= 0 {
            finishGameOver(message: copy.gameOver, failureReason: "lose")
        }
    }

    /// ターゲット差し替え前に、残っている円を消し、未判定をミス確定し、飛行中ハンマーを旧フレーズから切り離す。
    private func retireTargetsForSeamlessHandoff() {
        let cleanup = EarTrainingOsmdSeamlessPhrase.collectHandoffCleanup(
            targets.map {
                EarTrainingOsmdSeamlessPhrase.HandoffTargetState(
                    completed: $0.completed,
                    failed: $0.failed,
                    osuCircleEffectId: $0.osuCircleEffectId,
                    hammerEffectId: $0.hammerEffectId
                )
            }
        )
        for circleId in cleanup.dismissCircleEffectIds {
            guard let index = targets.firstIndex(where: { $0.osuCircleEffectId == circleId }) else { continue }
            dismissOsuCircle(for: index)
        }
        if !cleanup.failTargetIndices.isEmpty {
            for index in cleanup.failTargetIndices where targets.indices.contains(index) {
                guard targets[index].completed == false, targets[index].failed == false else { continue }
                targets[index].failed = true
            }
            resetParryChainState()
            triggerFeedback(.miss)
            statusText = L10n.t("earTraining.miss", locale: locale, namespace: "game")
            updateTargetCounters(publish: false)
        }
        for hammerId in cleanup.retargetHammerEffectIds {
            guard pendingImpactHandlers[hammerId] != nil else { continue }
            pendingImpactHandlers[hammerId] = { [weak self] in
                self?.applyMissedHammerDamage()
            }
        }
    }

    private func finishCurrentPhraseIfNeeded() {
        guard gameState == .playingPhrase, !phraseEnding else { return }
        if let hooks = tutorialHooks {
            phraseEnding = true
            tutorialOsmdLoopCount += 1
            if tutorialOsmdLoopCount >= hooks.requiredSuccessfulLoops {
                cancelTutorialOsmdTimedLineWorks()
                audio.stopDrumLoop()
                audio.stopPhrase()
                failRemainingTargets()
                if timingCalibrationMode {
                    loopConfirmVisible = true
                    return
                }
                let noteHitPercent = Int(round(Self.noteHitRatio(targets) * 100))
                hooks.onSceneComplete(
                    EarTrainingTutorialOsmdSceneResult(noteHitPercent: noteHitPercent)
                )
                return
            }
            phraseEnding = false
            audio.stopPhrase()
            startPhrase(at: phraseIndex)
            return
        }
        phraseEnding = true
        if let library {
            audio.stopPhrase()
            failRemainingTargets()
            let next = library.settings.next(after: phraseIndex, lap: libraryProgress.lap)
            libraryProgress.settle(
                hits: runtimeCompletedTargetCount,
                misses: runtimeFailedTargetCount,
                nextIndex: next
            )
            guard let next else {
                endLibrary(completed: true)
                return
            }
            gameState = .phraseComplete
            phraseIndex = next
            startPhrase(at: next)
            return
        }
        let didChainHandoff = seamlessChainHandoff
        if didChainHandoff {
            seamlessChainHandoff = false
        } else {
            #if DEBUG
            Log.battle.debug("OSMD finish stopPhrase index=\(self.phraseIndex) handoff=false")
            #endif
            audio.stopPhrase()
        }
        audio.emitNegativePhraseTimelineBeforeAnchor = false
        let hadPendingGrade = seamlessPendingGradeTargets != nil
        let gradeTargets = seamlessPendingGradeTargets ?? targets
        let gradedCompleted = seamlessPendingCompletedCount ?? runtimeCompletedTargetCount
        seamlessPendingGradeTargets = nil
        seamlessPendingCompletedCount = nil
        if !hadPendingGrade {
            failRemainingTargets()
            updateTargetCounters(publish: true)
        }
        let phraseTotal = max(1, gradeTargets.count)
        let accuracy = Double(gradedCompleted) / Double(phraseTotal)
        phraseAccuracy = accuracy
        totalCompletedTargets += gradedCompleted
        totalJudgedTargets += phraseTotal

        let rank = rank(for: accuracy)
        let completionDamageAmount: Int
        let playerFailDamage: Int
        if usesOsmdAutoCombat {
            completionDamageAmount = 0
            playerFailDamage = 0
        } else {
            completionDamageAmount = practiceMode ? 0 : completionDamage(for: rank)
            playerFailDamage = (!practiceMode && !tutorialNoCombat && rank == .fail) ? stage.failDamage : 0
        }

        gameState = .phraseComplete
        statusText = isEnglishCopy
            ? "Phrase accuracy \(Int(round(accuracy * 100)))%"
            : "フレーズ正解率 \(Int(round(accuracy * 100)))%"
        publishSnapshot()
        if !EarTrainingOsmdSeamlessPhrase.shouldRestartPhraseAfterFinish(
            seamless: usesOsmdSeamlessPlayback,
            didChainHandoff: didChainHandoff
        ) {
            phraseEnding = false
            seamlessPreScheduleKey = nil
            gameState = .playingPhrase
        }

        if completionDamageAmount > 0 {
            let phraseNoteCount = Self.totalChordOsmdNoteCount(targets)
            let effectKind: EarTrainingBattleEffectKind = rank == .perfect ? .osmdMeteor : .complete
            let effectId = triggerBattleEffect(
                kind: effectKind,
                label: rank.rawValue,
                damage: completionDamageAmount,
                phraseNoteCount: phraseNoteCount
            )
            registerBattleEffectImpact(effectId: effectId) { [weak self] in
                self?.applyEnemyDamage(completionDamageAmount)
            }
        }

        if playerFailDamage > 0 {
            let effectId = triggerBattleEffect(
                kind: .fail,
                label: "Fail",
                damage: playerFailDamage,
                phraseNoteCount: nil
            )
            registerBattleEffectImpact(effectId: effectId) { [weak self] in
                self?.applyPlayerDamage(playerFailDamage)
            }
        }

        if !practiceMode && enemyHp - completionDamageAmount <= 0 {
            return
        }
        if !practiceMode && playerHp - playerFailDamage <= 0 {
            return
        }

        let nextIndex = (phraseIndex + 1) % max(1, phrases.count)
        guard enemyHp > 0, playerHp > 0 else { return }
        if !EarTrainingOsmdSeamlessPhrase.shouldRestartPhraseAfterFinish(
            seamless: usesOsmdSeamlessPlayback,
            didChainHandoff: didChainHandoff
        ) {
            phraseEnding = false
            seamlessPreScheduleKey = nil
            gameState = .playingPhrase
            statusText = copy.phraseLabel(indexOneBased: phraseIndex + 1)
            publishSnapshot()
            return
        }
        if usesOsmdSeamlessPlayback && phraseIndex == nextIndex {
            phraseEnding = false
            seamlessPreScheduleKey = nil
            return
        }
        startPhrase(at: nextIndex)
    }

    private func failRemainingTargets() {
        var changed = false
        for index in targets.indices {
            if targets[index].completed == false, targets[index].failed == false {
                dismissOsuCircle(for: index)
                targets[index].failed = true
                changed = true
            }
        }
        if changed {
            resetParryChainState()
            updateTargetCounters(publish: true)
        }
    }

    private func applyEnemyDamage(_ damage: Int) {
        guard !practiceMode else { return }
        guard damage > 0 else { return }
        enemyHp = max(0, enemyHp - damage)
        if enemyHp <= 0 {
            finishStageClear()
        }
    }

    private func applyPlayerDamage(_ damage: Int) {
        guard !practiceMode, !tutorialNoCombat else { return }
        guard damage > 0 else { return }
        playerHp = max(0, playerHp - damage)
        if playerHp <= 0 {
            finishGameOver(message: copy.gameOver, failureReason: "lose")
        }
    }

    private func updateTargetCounters(publish: Bool) {
        var completed = 0
        var failed = 0
        for target in targets {
            if target.completed {
                completed += 1
            } else if target.failed {
                failed += 1
            }
        }
        runtimeCompletedTargetCount = completed
        runtimeFailedTargetCount = failed
        syncLibraryHp()
        guard publish else { return }
        completedTargetCount = completed
        failedTargetCount = failed
        phraseAccuracy = targets.isEmpty ? 0 : Double(completed) / Double(targets.count)
    }

    private typealias ChordOsmdExpectedPitchRuntime = (completed: Bool, failed: Bool, remainingMidis: [Int])

    private func chordOsmdExpectedPitchRuntime(at index: Int) -> ChordOsmdExpectedPitchRuntime? {
        guard targets.indices.contains(index) else { return nil }
        let target = targets[index]
        let remainingMidis = target.remainingMidiCounts.compactMap { midi, count in
            count > 0 ? midi : nil
        }
        return (completed: target.completed, failed: target.failed, remainingMidis: remainingMidis)
    }

    private func compactActiveTargets(currentTime: Double? = nil) {
        let judgmentWindowLate = resolveEffectiveTimingWindowSec(Self.judgmentWindowLateSec)
        var writeIndex = 0
        for index in activeTargetIndices {
            guard targets.indices.contains(index) else { continue }
            let target = targets[index]
            if target.completed || target.failed {
                continue
            }
            if let currentTime, currentTime > resolveCalibratedTargetTimeSec(target.targetTimeSec) + judgmentWindowLate {
                continue
            }
            activeTargetIndices[writeIndex] = index
            writeIndex += 1
        }
        if writeIndex < activeTargetIndices.count {
            activeTargetIndices.removeSubrange(writeIndex..<activeTargetIndices.count)
        }
    }

    private func finishStageClear() {
        guard gameState != .stageClear else { return }
        cancelAllTasks(keepsAudio: true)
        audio.stopDrumLoop()
        audio.stopPhrase()
        gameState = .stageClear
        QuestJinglePlayer.playComplete()
        let accuracy = totalJudgedTargets == 0 ? phraseAccuracy : Double(totalCompletedTargets) / Double(max(1, totalJudgedTargets))
        lastRankStorage = rank(for: accuracy)
        statusText = copy.stageClear
        publishSnapshot()
        saveLessonProgressIfNeeded(rank: lastRankStorage ?? .good)
    }

    private func finishGameOver(message: String, failureReason: String? = nil) {
        if library != nil {
            pauseLibrary(message: message)
            return
        }
        guard gameState != .gameOver else { return }
        pendingImpactHandlers.removeAll()
        cancelAllTasks(keepsAudio: true)
        audio.stopDrumLoop()
        audio.stopPhrase()
        gameState = .gameOver
        QuestJinglePlayer.playGameOver()
        statusText = message
        publishSnapshot()

        if let failureReason, !practiceMode, let lessonContext, !progressSaveStarted {
            progressSaveStarted = true
            let mode = stage.mode?.rawValue ?? "chord_osmd"
            Task { [supabase, lessonContext, mode] in
                await supabase.recordAssignmentAttempt(
                    target: lessonContext.target,
                    taskType: "ear_training",
                    outcome: .gameOver,
                    metrics: [
                        "mode": .string(mode),
                        "result": .string(failureReason)
                    ]
                )
            }
        }
    }

    private func rank(for accuracy: Double) -> EarTrainingRank {
        if accuracy >= 0.98 { return .perfect }
        if accuracy >= 0.8 { return .great }
        if accuracy >= 0.4 { return .good }
        return .fail
    }

    private func completionDamage(for rank: EarTrainingRank) -> Int {
        switch rank {
        case .perfect: return stage.perfectCompletionDamage
        case .great: return stage.greatCompletionDamage
        case .good: return stage.goodCompletionDamage
        case .fail: return 0
        }
    }

    private static func totalChordOsmdNoteCount(_ targets: [RhythmTarget]) -> Int {
        targets.reduce(0) { partial, target in
            partial + target.midiCounts.values.reduce(0, +)
        }
    }

    private static func noteHitRatio(_ targets: [RhythmTarget]) -> Double {
        var expected: [Int: Int] = [:]
        var remaining: [Int: Int] = [:]
        for target in targets {
            for (midi, count) in target.midiCounts {
                expected[midi, default: 0] += count
            }
            for (midi, count) in target.remainingMidiCounts {
                remaining[midi, default: 0] += count
            }
        }
        return EarTrainingChordOsmdRhythm.noteHitRatio(
            expectedMidiCounts: expected,
            remainingMidiCounts: remaining
        )
    }

    private func saveLessonProgressIfNeeded(rank: EarTrainingRank) {
        guard let lessonContext, !practiceMode, !progressSaveStarted else { return }
        progressSaveStarted = true
        lessonProgressStatus = .saving
        Task { @MainActor [weak self] in
            guard let self else { return }
            do {
                _ = try await self.supabase.recordAssignmentProgress(
                    target: lessonContext.target,
                    rank: rank.rawValue,
                    clearConditions: lessonContext.clearConditions
                )
                self.lessonProgressStatus = .saved
            } catch {
                self.lessonProgressStatus = .saving
            }
        }
    }

    private func triggerFeedback(_ value: EarTrainingBattleController.Feedback) {
        feedback = value
        feedbackTask?.cancel()
        feedbackTask = Task { @MainActor [weak self] in
            try? await Task.sleep(nanoseconds: 220_000_000)
            if self?.feedback == value {
                self?.feedback = nil
            }
        }
    }

    private func registerBattleEffectImpact(effectId: Int, handler: @escaping () -> Void) {
        pendingImpactHandlers[effectId] = handler
    }

    private func triggerBattleEffect(
        kind: EarTrainingBattleEffectKind,
        label: String?,
        damage: Int?,
        phraseNoteCount: Int?,
        relatedEffectId: Int? = nil,
        travelDurationSec: Double? = nil,
        precise: Bool = false,
        parryFinishOnly: Bool = false,
        approachStartMs: Double? = nil,
        judgedMs: Double? = nil,
        hitPhraseTimeSec: Double? = nil,
        effectiveBpm: Double? = nil,
        isSwing: Bool? = nil,
        nextTargetPhraseTimeSec: Double? = nil,
        extendParryVisualSlow: Bool = false,
        clearParryVisualSlow: Bool = false,
        visualSlowSustainMs: Double? = nil,
        osuCircleLayoutIndex: Int? = nil,
        osuCircleNoteLabels: [String]? = nil,
        osuCircleColorIndex: Int? = nil
    ) -> Int {
        battleEffectIdCounter += 1
        let id = battleEffectIdCounter
        let command = EarTrainingBattleEffectCommand(
            id: id,
            kind: kind,
            label: label,
            damage: damage,
            phraseNoteCount: phraseNoteCount,
            relatedEffectId: relatedEffectId,
            travelDurationSec: travelDurationSec,
            precise: precise,
            parryFinishOnly: parryFinishOnly,
            approachStartMs: approachStartMs,
            judgedMs: judgedMs,
            hitPhraseTimeSec: hitPhraseTimeSec,
            effectiveBpm: effectiveBpm,
            isSwing: isSwing,
            nextTargetPhraseTimeSec: nextTargetPhraseTimeSec,
            extendParryVisualSlow: extendParryVisualSlow,
            clearParryVisualSlow: clearParryVisualSlow,
            visualSlowSustainMs: visualSlowSustainMs,
            osuCircleLayoutIndex: osuCircleLayoutIndex,
            osuCircleNoteLabels: osuCircleNoteLabels,
            osuCircleColorIndex: osuCircleColorIndex
        )
        if lastEmittedEffectId != id {
            lastEmittedEffectId = id
            scene?.runEffect(command)
        }
        Log.battle.debug("EarTrainingChordOSMD battleEffect id=\(id) kind=\(String(describing: kind))")
        return id
    }

    private func publishSnapshot() {
        let snapshot = EarTrainingBattleSceneSnapshot(
            gameState: gameState,
            stageId: stage.id,
            stageTitle: stage.localizedTitle(isEnglishCopy ? .en : .ja),
            phraseIndex: phraseIndex,
            phraseRunId: phraseRunId,
            phraseIntroSeq: phraseIntroSeq,
            phraseIntroEmphasis: false,
            totalPhrases: phrases.count,
            phraseIntroLine: "",
            demoLoopActive: false,
            playerAvatarName: EarTrainingBattleController.playerAvatarAssetName,
            enemyAvatarName: EarTrainingBattleController.avatarAssetName(stageId: stage.id, enemyId: enemyId),
            enemyAvatarFlipX: EarTrainingBattleController.shouldFlipEnemyAvatar(name: EarTrainingBattleController.avatarAssetName(stageId: stage.id, enemyId: enemyId)),
            fixedCharacterPositions: true,
            showLobbyControls: showLobbyControls,
            isEnglishCopy: isEnglishCopy
        )
        scene?.applySnapshot(snapshot)
    }

    private func cancelAllTasks(keepsAudio: Bool = false, cancelAutoCombatPreload: Bool = true) {
        if keepsAudio { resetScorePulseClock() } else { resetScoreFeedback() }
        cancelTutorialOsmdTimedLineWorks()
        lobbyPreloadTask?.cancel(); lobbyPreloadTask = nil
        backgroundPreloadTask?.cancel(); backgroundPreloadTask = nil
        if cancelAutoCombatPreload {
            autoCombatPreloadTask?.cancel(); autoCombatPreloadTask = nil
        }
        countdownTask?.cancel(); countdownTask = nil
        feedbackTask?.cancel(); feedbackTask = nil
        phrasePrepareTask?.cancel(); phrasePrepareTask = nil
        if !keepsAudio {
            audio.stopPhrase()
        }
    }

    /// 画面録画再構成でフレーズ即時再開に失敗したとき。キャッシュから再 prepare してオフセット再開を試みる。
    private func handlePhraseSuspendedAfterScreenCapture() {
        resetScorePulseClock()
        guard gameState == .countIn || gameState == .playingPhrase else { return }
        guard phrases.indices.contains(phraseIndex) else { return }
        if gameState == .countIn {
            guard EarTrainingOsmdAudioStartRecovery.canAutoRetry(autoRetryCount: phraseAudioStartAutoRetryCount) else {
                recoverToIdleAfterAudioStartFailure()
                return
            }
            phraseAudioStartAutoRetryCount += 1
            countdownTask?.cancel()
            audio.stopPhrase()
            phrasePrepareTask?.cancel()
            phrasePrepareTask = Task { @MainActor [weak self] in
                await self?.retryOsmdPhraseAudioStart(
                    at: self?.phraseIndex ?? 0,
                    runId: self?.phraseRunId ?? 0,
                    scheduleOnly: true
                )
            }
            return
        }
        let phrase = phrases[phraseIndex]
        guard let audioURL = URL(string: phrase.audioUrl.trimmingCharacters(in: .whitespacesAndNewlines)) else {
            audio.stopPhrase()
            return
        }
        let resumeOffset = osmdPhraseTimelineSecNow() ?? max(0, audio.currentTimeSec)
        phrasePrepareTask?.cancel()
        phrasePrepareTask = Task { @MainActor [weak self] in
            guard let self else { return }
            let prepared = await self.audio.preparePhraseForImmediatePlayback(url: audioURL)
            guard !Task.isCancelled, prepared else {
                self.audio.stopPhrase()
                return
            }
            let resumed = self.audio.playPreparedPhraseFromTimelineOffset(
                url: audioURL,
                timelineOffsetSec: resumeOffset
            )
            if !resumed {
                self.audio.stopPhrase()
            }
        }
    }

    var hudModel: EarTrainingHudModel {
        let currentIndex = firstUnresolvedTargetIndex()
        let chips = currentChordChips()
        let libraryCombat = libraryMaxHp != nil
        let hideLibraryHpBars = library != nil && libraryMaxHp == nil
        let base = EarTrainingHudModel(
            playerHp: libraryCombat ? playerHp : (practiceMode ? stage.playerHp : playerHp),
            playerMaxHp: libraryMaxHp ?? stage.playerHp,
            enemyHp: libraryCombat ? enemyHp : (practiceMode ? resolvedEnemyMaxHp : enemyHp),
            enemyMaxHp: libraryMaxHp ?? resolvedEnemyMaxHp,
            practiceMode: practiceMode,
            timeRemaining: timeRemaining,
            timeLabel: "\(min(phraseIndex + 1, max(1, phrases.count)))/\(max(1, phrases.count))",
            hideTimeLabel: true,
            hidePlayerHpBar: hideLibraryHpBars,
            hideEnemyHpBar: hideLibraryHpBars,
            hideSettingsButton: false,
            hideBackButton: false,
            enemyAttackGaugePercent: 0,
            hideEnemyAttackGauge: true,
            hideChordChips: true,
            hideSlotsRow: true,
            hudLabels: hudLabels,
            gameState: gameState,
            phraseRunId: phraseRunId,
            chordChips: chips,
            slotRow: .chordVoicing(
                slotCount: max(1, targets.count),
                completed: targets.map(\.completed),
                currentIndex: currentIndex
            )
        )
        if let ui = tutorialHooks?.ui {
            return ui.apply(to: base, timingCalibrationMode: timingCalibrationMode)
        }
        return base
    }

    private func firstUnresolvedTargetIndex() -> Int {
        guard let index = targets.firstIndex(where: { !$0.completed && !$0.failed }) else {
            return max(0, targets.count - 1)
        }
        return index
    }

    private func currentChordChips() -> [EarTrainingChordChip] {
        guard gameState == .playingPhrase || gameState == .countIn else { return [] }
        var chips: [EarTrainingChordChip] = []
        for target in targets where target.measureNumber == activeMeasureNumber {
            chips.append(EarTrainingChordChip(id: target.id, name: target.label, active: !target.completed && !target.failed))
        }
        return chips
    }

    /// 段ごとの Swing 判定に使うため、アタック自身の part/staff をスコープとして渡す。
    nonisolated private static func chordOsmdAttackTargetTimeSec(
        _ attack: ChordOsmdMusicXmlAttack,
        bpm: Int,
        beatsPerMeasure: Int,
        isSwing: Bool = false,
        straightBeatKeys: Set<String>? = nil
    ) -> Double {
        EarTrainingChordOsmdMusicXmlNormalizer.chordOsmdBeatToTargetTimeSec(
            measureNumber: attack.measureNumber,
            beatStartInMeasure: attack.beatStartInMeasure,
            bpm: Double(bpm),
            beatsPerMeasure: beatsPerMeasure,
            isSwing: isSwing,
            straightBeatKeys: straightBeatKeys,
            swingPartIndex: attack.partIndex,
            swingStaff: attack.partIndex == nil ? nil : (attack.staff ?? 1)
        )
    }

    /// Web `buildChordOsmdRhythmTargetsFromScore` と同等。
    nonisolated static func buildRhythmTargetsFromScore(
        chords: [EarTrainingPhraseChordDetail],
        bpm: Int,
        beatsPerMeasure: Int,
        attacks: [ChordOsmdMusicXmlAttack],
        transposeOffset: Int = 0,
        isSwing: Bool = false,
        straightBeatKeys: Set<String>? = nil
    ) -> [(
        id: UUID,
        label: String,
        targetTimeSec: Double,
        measureNumber: Int,
        midiCounts: [Int: Int],
        noteSpellings: [String],
        scoreAttack: ChordOsmdMusicXmlAttack
    )] {
        var measureLabels: [Int: String] = [:]
        var playableMeasures = Set<Int>()
        var disabledMeasures = Set<Int>()
        for chord in chords {
            guard let measureNumber = chord.measureNumber else { continue }
            let measure = max(1, measureNumber)
            if chord.inputDisabled {
                disabledMeasures.insert(measure)
                continue
            }
            playableMeasures.insert(measure)
            if measureLabels[measure] == nil {
                measureLabels[measure] = EarTrainingMusicXmlTransposer.transposeChordLabel(
                    chord.chordName,
                    semitones: transposeOffset
                )
            }
        }
        guard !attacks.isEmpty else { return [] }
        // chords を持たないフレーズ（MusicXML の音符のみで判定）は全アタックを採用する。
        let useAllScoreMeasures = playableMeasures.isEmpty && disabledMeasures.isEmpty

        let sortedAttacks = attacks
            .filter { attack in
                if useAllScoreMeasures { return true }
                if playableMeasures.isEmpty { return false }
                return playableMeasures.contains(attack.measureNumber)
            }
            .sorted { lhs, rhs in
                let lhsTime = chordOsmdAttackTargetTimeSec(
                    lhs,
                    bpm: bpm,
                    beatsPerMeasure: beatsPerMeasure,
                    isSwing: isSwing,
                    straightBeatKeys: straightBeatKeys
                )
                let rhsTime = chordOsmdAttackTargetTimeSec(
                    rhs,
                    bpm: bpm,
                    beatsPerMeasure: beatsPerMeasure,
                    isSwing: isSwing,
                    straightBeatKeys: straightBeatKeys
                )
                if abs(lhsTime - rhsTime) > 0.0005 { return lhsTime < rhsTime }
                if lhs.measureNumber != rhs.measureNumber { return lhs.measureNumber < rhs.measureNumber }
                return lhs.beatStartInMeasure < rhs.beatStartInMeasure
            }

        return sortedAttacks.map { attack in
            var midiCounts: [Int: Int] = [:]
            for midi in attack.midis {
                midiCounts[midi, default: 0] += 1
            }
            let noteSpellings = EarTrainingBattleOsuCircleNoteLabels.uniqueSpellings(
                midis: attack.midis,
                spellings: attack.spellings
            )
            let targetTimeSec = chordOsmdAttackTargetTimeSec(
                attack,
                bpm: bpm,
                beatsPerMeasure: beatsPerMeasure,
                isSwing: isSwing,
                straightBeatKeys: straightBeatKeys
            )
            let beatKey = Int((attack.beatStartInMeasure * 10_000).rounded())
            let lo = UInt64(max(0, attack.measureNumber)) << 32 | UInt64(bitPattern: Int64(beatKey))
            let idString = String(format: "a0000000-0000-4000-8000-%012llx", lo & 0x0000FFFFFFFFFFFF)
            let id = UUID(uuidString: idString) ?? UUID()
            return (
                id: id,
                label: measureLabels[attack.measureNumber] ?? "—",
                targetTimeSec: targetTimeSec,
                measureNumber: attack.measureNumber,
                midiCounts: midiCounts,
                noteSpellings: noteSpellings,
                scoreAttack: attack
            )
        }
    }

    nonisolated private static func makeRhythmTargets(
        phrase: EarTrainingPhraseDetail,
        bpm: Int,
        beatsPerMeasure: Int,
        attacks: [ChordOsmdMusicXmlAttack],
        fromScore: Bool = false,
        transposeOffset: Int = 0,
        isSwing: Bool = false,
        musicXmlText: String? = nil,
        midiData: Data? = nil,
        audioAnchorMs: Int? = nil,
        timingSource: inout EarTrainingCanonicalPhraseNotes.TimingSource
    ) -> [RhythmTarget] {
        if fromScore, let musicXmlText, !musicXmlText.isEmpty, !attacks.isEmpty {
            let canonical = EarTrainingCanonicalPhraseNotes.build(
                EarTrainingCanonicalPhraseNotes.BuildParams(
                    musicXmlText: musicXmlText,
                    midiData: midiData,
                    midiNotes: nil,
                    bpm: bpm,
                    beatsPerMeasure: beatsPerMeasure,
                    isSwing: isSwing,
                    transposeOffset: transposeOffset,
                    audioAnchorMs: audioAnchorMs
                )
            )
            timingSource = canonical.timingSource
            let drafts = EarTrainingCanonicalPhraseNotes.toOsmdRhythmTargets(
                notes: canonical.notes,
                chords: phrase.chords ?? [],
                attacks: canonical.attacks,
                transposeOffset: transposeOffset
            )
            return drafts.map {
                RhythmTarget(
                    id: $0.id,
                    label: $0.label,
                    targetTimeSec: $0.targetTimeSec,
                    measureNumber: $0.measureNumber,
                    midiCounts: $0.midiCounts,
                    noteSpellings: $0.noteSpellings,
                    orderIndex: $0.orderIndex,
                    scoreAttack: $0.scoreAttack
                )
            }
        }

        let straightBeatKeys: Set<String>? = {
            guard isSwing, let musicXmlText else { return nil }
            return EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdStraightBeatKeys(musicXmlText)
        }()
        if fromScore, !attacks.isEmpty {
            let drafts = Self.buildRhythmTargetsFromScore(
                chords: phrase.chords ?? [],
                bpm: bpm,
                beatsPerMeasure: beatsPerMeasure,
                attacks: attacks,
                transposeOffset: transposeOffset,
                isSwing: isSwing,
                straightBeatKeys: straightBeatKeys
            )
            return drafts.enumerated().map { index, draft in
                RhythmTarget(
                    id: draft.id,
                    label: draft.label,
                    targetTimeSec: draft.targetTimeSec,
                    measureNumber: draft.measureNumber,
                    midiCounts: draft.midiCounts,
                    noteSpellings: draft.noteSpellings,
                    orderIndex: index,
                    scoreAttack: draft.scoreAttack
                )
            }
        }

        let beatDuration = 60.0 / Double(max(1, bpm))
        let sorted = (phrase.chords ?? []).sorted { lhs, rhs in
            let lhsTime = chordStartTime(lhs, beatDuration: beatDuration, beatsPerMeasure: beatsPerMeasure)
            let rhsTime = chordStartTime(rhs, beatDuration: beatDuration, beatsPerMeasure: beatsPerMeasure)
            if abs(lhsTime - rhsTime) > 0.0005 {
                return lhsTime < rhsTime
            }
            return lhs.orderIndex < rhs.orderIndex
        }
        var result: [RhythmTarget] = []
        for chord in sorted {
            guard let voicing = chord.voicing, !voicing.isEmpty else { continue }
            var midiCounts: [Int: Int] = [:]
            for noteName in voicing {
                guard let midi = EarTrainingChordVoicingEngine.noteNameToMidi(noteName) else { continue }
                midiCounts[midi, default: 0] += 1
            }
            guard !midiCounts.isEmpty else { continue }
            let time = chordStartTime(chord, beatDuration: beatDuration, beatsPerMeasure: beatsPerMeasure)
            let measure = max(1, chord.measureNumber ?? Int(floor(time / (beatDuration * Double(max(1, beatsPerMeasure))))) + 1)

            var noteSpellings: [String] = []
            var scoreAttack: ChordOsmdMusicXmlAttack?
            if !attacks.isEmpty, let beatOff = chord.beatOffset,
               let xmlMerged = EarTrainingChordOsmdMusicXmlNormalizer.mergeMidisFromXmlAttacks(
                   attacks,
                   measureNumber: measure,
                   beatOffset: beatOff
               )
            {
                midiCounts = xmlMerged
                // 複数の声部・段にまたがる合算判定は、単独の発音に対応しない。
                let matches = attacks.filter {
                    $0.measureNumber == measure && abs($0.beatStartInMeasure - beatOff) < 0.01
                }
                if matches.count == 1 { scoreAttack = matches.first }
                noteSpellings = Self.mergeSpellingsFromXmlAttacks(
                    attacks,
                    measureNumber: measure,
                    beatOffset: beatOff
                )
            }

            if let lastIndex = result.indices.last,
               abs(result[lastIndex].targetTimeSec - time) <= 0.0005,
               result[lastIndex].measureNumber == measure {
                let transposedName = EarTrainingMusicXmlTransposer.transposeChordLabel(
                    chord.chordName,
                    semitones: transposeOffset
                )
                result[lastIndex].merge(
                    label: transposedName,
                    midiCounts: midiCounts,
                    noteSpellings: noteSpellings
                )
            } else {
                result.append(
                    RhythmTarget(
                        id: chord.id,
                        label: EarTrainingMusicXmlTransposer.transposeChordLabel(
                            chord.chordName,
                            semitones: transposeOffset
                        ),
                        targetTimeSec: time,
                        measureNumber: measure,
                        midiCounts: midiCounts,
                        noteSpellings: noteSpellings,
                        orderIndex: result.count,
                        scoreAttack: scoreAttack
                    )
                )
            }
        }
        return result
    }

    nonisolated static func rhythmTargetCountForCombat(
        phrase: EarTrainingPhraseDetail,
        stage: EarTrainingStageDetail,
        attacks: [ChordOsmdMusicXmlAttack],
        musicXmlText: String?,
        midiData: Data?
    ) -> Int {
        var timingSource = EarTrainingCanonicalPhraseNotes.TimingSource.musicxml
        let targets = makeRhythmTargets(
            phrase: phrase,
            bpm: stage.bpm,
            beatsPerMeasure: stage.beatsPerMeasure,
            attacks: attacks,
            fromScore: stage.resolvedOsmdTargetsFromScore,
            transposeOffset: 0,
            isSwing: stage.resolvedIsSwing,
            musicXmlText: musicXmlText,
            midiData: midiData,
            audioAnchorMs: phrase.audioAnchorMs,
            timingSource: &timingSource
        )
        return targets.count
    }

    nonisolated private static func mergeSpellingsFromXmlAttacks(
        _ attacks: [ChordOsmdMusicXmlAttack],
        measureNumber: Int,
        beatOffset: Double
    ) -> [String] {
        var byMidi: [Int: String] = [:]
        for attack in attacks where attack.measureNumber == measureNumber {
            if abs(attack.beatStartInMeasure - beatOffset) >= 0.01 {
                continue
            }
            let n = min(attack.midis.count, attack.spellings.count)
            guard n > 0 else { continue }
            for index in 0..<n {
                let midi = attack.midis[index]
                let spelling = attack.spellings[index].trimmingCharacters(in: .whitespacesAndNewlines)
                guard !spelling.isEmpty, byMidi[midi] == nil else { continue }
                byMidi[midi] = spelling
            }
        }
        return byMidi.keys.sorted().compactMap { byMidi[$0] }
    }

    nonisolated private static func chordStartTime(
        _ chord: EarTrainingPhraseChordDetail,
        beatDuration: Double,
        beatsPerMeasure: Int
    ) -> Double {
        if let start = chord.startTimeSec, start.isFinite {
            return max(0, start)
        }
        if let measure = chord.measureNumber, let beatOffset = chord.beatOffset {
            let beatIndex = max(0, beatOffset - 1)
            return (Double(max(0, measure - 1) * max(1, beatsPerMeasure)) + beatIndex) * beatDuration
        }
        return Double(max(0, chord.orderIndex)) * beatDuration
    }

    private struct RhythmTarget: Sendable {
        let id: UUID
        var label: String
        let targetTimeSec: Double
        let measureNumber: Int
        let orderIndex: Int
        var scoreAttack: ChordOsmdMusicXmlAttack?
        var midiCounts: [Int: Int]
        var noteSpellings: [String]
        var remainingMidiCounts: [Int: Int]
        var completed: Bool = false
        var failed: Bool = false
        var hammerEffectId: Int?
        var osuCircleEffectId: Int?
        var reflected: Bool = false

        init(
            id: UUID,
            label: String,
            targetTimeSec: Double,
            measureNumber: Int,
            midiCounts: [Int: Int],
            noteSpellings: [String] = [],
            orderIndex: Int,
            scoreAttack: ChordOsmdMusicXmlAttack? = nil
        ) {
            self.scoreAttack = scoreAttack
            self.id = id
            self.label = label
            self.targetTimeSec = targetTimeSec
            self.measureNumber = measureNumber
            self.orderIndex = orderIndex
            self.midiCounts = midiCounts
            self.noteSpellings = noteSpellings
            self.remainingMidiCounts = midiCounts
        }

        var isComplete: Bool {
            remainingMidiCounts.values.allSatisfy { $0 <= 0 }
        }

        func canConsume(midi: Int, allowPitchClass: Bool) -> Bool {
            if (remainingMidiCounts[midi] ?? 0) > 0 { return true }
            guard allowPitchClass else { return false }
            let inputPc = ((midi % 12) + 12) % 12
            for (targetMidi, count) in remainingMidiCounts where count > 0 {
                if ((targetMidi % 12) + 12) % 12 == inputPc { return true }
            }
            return false
        }

        mutating func consume(
            midi: Int,
            allowPitchClass: Bool = false
        ) -> Bool {
            if let count = remainingMidiCounts[midi], count > 0 {
                remainingMidiCounts[midi] = count - 1
                return true
            }
            guard allowPitchClass else { return false }
            let inputPc = ((midi % 12) + 12) % 12
            for (targetMidi, count) in remainingMidiCounts where count > 0 {
                if ((targetMidi % 12) + 12) % 12 == inputPc {
                    remainingMidiCounts[targetMidi] = count - 1
                    return true
                }
            }
            return false
        }

        mutating func merge(
            label nextLabel: String,
            midiCounts nextCounts: [Int: Int],
            noteSpellings nextSpellings: [String] = []
        ) {
            scoreAttack = nil
            if label != nextLabel, !label.contains(nextLabel) {
                label += " / \(nextLabel)"
            }
            for (midi, count) in nextCounts {
                midiCounts[midi, default: 0] += count
                remainingMidiCounts[midi, default: 0] += count
            }
            if noteSpellings.isEmpty, !nextSpellings.isEmpty {
                noteSpellings = nextSpellings
            }
        }
    }
}

private extension EarTrainingPhraseDetail {
    func localizedTitle(isEnglish: Bool) -> String? {
        let raw = isEnglish ? (titleEn ?? title) : title
        let trimmed = raw?.trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed?.isEmpty == false ? trimmed : nil
    }
}

extension EarTrainingChordOSMDBattleController: EarTrainingBattleSceneDriving {}

extension EarTrainingChordOSMDBattleController: EarTrainingPianoPlayable {
    var voicingHintsByMidi: [Int: VoicingHintState] { [:] }

    var voicingHintIntensitiesByMidi: [Int: VoicingHintIntensity]? {
        guard practiceMode || stage.resolvedShowKeyboardHintsInBattle else { return nil }
        return voicingHintIntensities
    }
}

extension EarTrainingChordOSMDBattleController: EarTrainingLobbyPresentable {
    var canChangePracticeMode: Bool {
        gameState == .idle || gameState == .stageClear || gameState == .gameOver
    }

    var showLobbyControls: Bool {
        if tutorialHooks?.ui.hideLobby == true && !lobbyFailed && gameState != .gameOver {
            return false
        }
        return canChangePracticeMode
    }

    var startButtonDisabled: Bool { gameState == .idle && !libraryResume && !lobbyReady && !lobbyFailed }

    var startButtonLabel: String {
        if libraryResume { return isEnglishCopy ? "Retry key" : "このキーから再開" }
        if startButtonDisabled { return L10n.t("earTraining.loadingUpper", locale: locale, namespace: "game") }
        if lobbyFailed { return L10n.t("earTraining.reloadUpper", locale: locale, namespace: "game") }
        return gameState == .idle ? "START" : "RETRY"
    }

    var resultState: EarTrainingResultState? {
        switch gameState {
        case .stageClear: return .win
        case .gameOver: return .lose
        default: return nil
        }
    }

    var lastRank: EarTrainingRank? {
        lastRankStorage
    }

    var resultRankLine: String? {
        nil
    }

    var lessonProgressText: String? {
        guard lessonContext != nil, gameState == .stageClear else { return nil }
        switch lessonProgressStatus {
        case .saved: return copy.lessonSaved
        case .saving: return copy.lessonSaving
        case nil: return copy.lessonSaving
        }
    }

    var stageTitleForLobby: String {
        library?.phrase.title ?? stage.localizedTitle(isEnglishCopy ? .en : .ja)
    }

    var quizRulesLine: String? {
        if lobbyFailed || libraryResume { return statusText }
        if let library {
            return library.settings.keys.sorted().map { PhrasePractice.names[$0] }.joined(separator: " · ") + "  /  BPM " + String(stage.bpm)
        }
        if tutorialHooks != nil { return nil }
        return stage.battleClearConditionText(isEnglish: isEnglishCopy)
    }
}
