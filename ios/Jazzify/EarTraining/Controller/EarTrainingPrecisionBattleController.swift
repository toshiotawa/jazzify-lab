import AVFoundation
import Combine
import Foundation
import QuartzCore

@MainActor
final class EarTrainingPrecisionBattleController: ObservableObject, EarTrainingOsmdPlayheadBinding {
    private static let inputCooldownMs: Double = 20
    private static let seekSliderUiUpdateIntervalSec: Double = 0.2

    @Published private(set) var gameState: EarTrainingGameState = .idle
    @Published private(set) var phraseRunId: Int = 1
    @Published private(set) var musicXMLText: String?
    @Published private(set) var scoreErrorText: String?
    @Published private(set) var osmdPlaybackPreparing = false
    @Published private(set) var activeMeasureNumber: Int = 1
    @Published private(set) var scoreTimelineArmed: Bool = false
    @Published private(set) var precisionNotes: [EarTrainingPrecisionNote] = []
    @Published private(set) var keyboardRange = EarTrainingPrecisionKeyboardRange(minMidi: 60, maxMidi: 83)
    private(set) var runtimeStates: [String: EarTrainingPrecisionJudge.NoteRuntimeState] = [:]
    @Published private(set) var activeLyricText: String = ""
    @Published private(set) var seekSliderSec: Double = 0
    @Published private(set) var phraseDurationSec: Double = 1
    @Published private(set) var statusText: String
    @Published private(set) var lessonProgressStatus: EarTrainingLessonProgressStatus?
    @Published var practiceMode: Bool
    @Published var loopBaseSemitone: Int = 0
    @Published var practiceSpeedPercent: Int = 100
    @Published var loopStartMeasure: Int = 1
    @Published var loopEndMeasure: Int
    @Published var loopTransposeDirection: EarTrainingLoopTransposeDirection = .none
    @Published private(set) var loopCycleIndex: Int = 0
    @Published private(set) var loopActiveSemitone: Int = 0
    @Published private(set) var loopScoreXmlBySemitone: [Int: String] = [:]
    @Published var timingAdjustmentMs: Int = EarTrainingOsmdTimingAdjustment.timingAdjustmentMsDefault
    @Published private(set) var practiceOriginalKeyFifths: Int = 0
    @Published private(set) var practiceOriginalKeyName: String = "—"
    @Published var isSettingsOpen: Bool = false
    @Published var isMidiConnected: Bool = false
    @Published private(set) var midiHeldKeys: Set<Int> = []
    @Published var precisionAutoPlayEnabled: Bool = false

    let stage: EarTrainingStageDetail
    let phrases: [EarTrainingPhraseDetail]
    let lessonContext: EarTrainingLessonContext?
    let isEnglishCopy: Bool
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy) }
    let isAdmin: Bool
    let hudLabels: EarTrainingBattleHudLabels
    let copy: EarTrainingGameCopy

    var scoreScrollActive: Bool {
        scoreTimelineArmed && (gameState == .countIn || gameState == .playingPhrase || gameState == .paused)
    }

    var playheadAnimating: Bool {
        gameState == .countIn || gameState == .playingPhrase
    }

    var effectiveMeasureDurationSec: Double {
        let bpm = resolveEffectivePracticeBpm()
        return 60.0 / Double(max(1, bpm)) * Double(max(1, stage.beatsPerMeasure))
    }

    var countInDurationSec: Double {
        let bpm = resolveEffectivePracticeBpm()
        let beatDuration = 60.0 / Double(max(1, bpm))
        return Double(max(0, stage.countInBeats)) * beatDuration
    }

    var maxOsmdMeasureForScroll: Int {
        maxOsmdMeasure
    }

    private let onExitCallback: () -> Void
    private let audio: EarTrainingAudio
    private let supabase = SupabaseService.shared

    private var phraseIndex = 0
    private var phraseScoreLyricEvents: [ChordOsmdScoreLyricEvent] = []
    private var nextLyricIndex = 0
    private var baseMusicXmlText: String?
    private var baseMidiData: Data?
    private var timingSource: EarTrainingCanonicalPhraseNotes.TimingSource = .musicxml
    private var notesBySemitone: [Int: [EarTrainingPrecisionNote]] = [:]
    private var loopWindow: EarTrainingPrecisionLoopWindow
    private var loopCycleWindowSize: Int = 2
    private var lastLoopCycleIndex: Int = -1
    private var phraseLoopEndSec: Double = 0
    private var phraseEnding = false
    private var progressSaveStarted = false
    private var lastInputAtByNote: [Int: Double] = [:]
    private var lastVoiceAcceptedAtMs: Double?
    private var lastVoiceAcceptedPitchClass: Int?
    private var voiceExpectedPitchCandidates = ExpectedPitchCandidates.empty
    private var activeGoodNotesByMidi: [Int: String] = [:]
    private var lastPrecisionRank: EarTrainingPrecisionJudge.LessonRank?
    private var lastGoodRatePercent: Int?
    private var pausedTimelineSec: Double?
    private var preparedPhraseURL: URL?
    private var lastSeekSliderUiUpdate: TimeInterval = 0
    private var wasPlayingBeforeSeekInteraction = false
    private var seekInteractionActive = false
    private var musicXmlCache: [String: String] = [:]
    private var musicXmlLoadGeneration = 0
    private var midiCache: [String: Data] = [:]
    private var lobbyPreloadTask: Task<Void, Never>?
    private var phrasePrepareTask: Task<Void, Never>?
    private var deferredLoopXmlTask: Task<Void, Never>?
    private var hasStartedAnyRunInCurrentPhrase = false
    private var lobbyRenderedDisplayXml: String?
    private var loopCacheSignature: LoopPracticeCacheSignature?
    private var loopCacheTaskRunId: Int?

    private struct LoopPracticeCacheSignature: Equatable {
        let baseXml: String
        let direction: EarTrainingLoopTransposeDirection
        let baseSemitone: Int
        let stripLyrics: Bool
        let notationPresetRaw: String
        let notationOctaveShift: Int
        let practiceSpeedPercent: Int
        let hasMidiData: Bool
    }
    private weak var osmdCoordinator: EarTrainingOSMDScoreWebView.Coordinator?
    private var maxOsmdMeasure: Int = 1
    private let autoPlayScheduler = EarTrainingPrecisionAutoPlayScheduler()
    private var autoPlayHoldCount: [Int: Int] = [:]
    private var hasSyncedPhraseStartPlayhead = false
    private var notationInstrumentObserver: NSObjectProtocol?

    init(
        stage: EarTrainingStageDetail,
        phrases: [EarTrainingPhraseDetail],
        lessonContext: EarTrainingLessonContext?,
        isEnglishCopy: Bool,
        isAdmin: Bool = false,
        audio: EarTrainingAudio,
        initialPracticeMode: Bool = false,
        onExit: @escaping () -> Void
    ) {
        self.stage = stage
        self.phrases = phrases
        self.lessonContext = lessonContext
        self.isEnglishCopy = isEnglishCopy
        self.isAdmin = isAdmin
        self.audio = audio
        self.onExitCallback = onExit
        self.hudLabels = EarTrainingBattleHudLabels.make(isEnglish: isEnglishCopy)
        self.copy = EarTrainingGameCopy.make(isEnglish: isEnglishCopy)
        self.practiceMode = initialPracticeMode
        self.loopEndMeasure = max(1, stage.loopMeasures)
        self.loopWindow = EarTrainingPrecisionLoop.resolveLoopWindow(
            startMeasure: 1,
            endMeasure: max(1, stage.loopMeasures),
            measureDurationSec: 60.0 / Double(max(1, stage.bpm)) * Double(max(1, stage.beatsPerMeasure))
        )
        self.timingAdjustmentMs = EarTrainingOsmdTimingAdjustment.loadTimingAdjustmentMs()
        if isAdmin {
            self.precisionAutoPlayEnabled = EarTrainingPrecisionAutoPlayPreferences.loadEnabled()
        }
        self.statusText = isEnglishCopy
            ? "Press START to begin precision mode."
            : "STARTで精密モードを開始します"
        notationInstrumentObserver = NotificationCenter.default.addObserver(
            forName: .notationInstrumentDidChange,
            object: nil,
            queue: .main
        ) { [weak self] _ in
            Task { @MainActor in
                guard let self else { return }
                self.deferredLoopXmlTask?.cancel()
                self.deferredLoopXmlTask = nil
                self.loopCacheSignature = nil
                self.loopCacheTaskRunId = nil
                self.loopScoreXmlBySemitone = [:]
                self.applyDisplayMusicXml()
                if self.gameState == .idle, !self.hasStartedAnyRunInCurrentPhrase {
                    self.lobbyRenderedDisplayXml = self.musicXMLText
                }
            }
        }
    }

    deinit {
        if let notationInstrumentObserver {
            NotificationCenter.default.removeObserver(notationInstrumentObserver)
        }
    }

    func bindOsmdCoordinator(_ coordinator: EarTrainingOSMDScoreWebView.Coordinator?) {
        osmdCoordinator = coordinator
    }

    func waitForOsmdScoreReady() async {
        await osmdCoordinator?.waitForActiveScoreReady()
    }

    private func awaitOsmdReadyForPlayback(runId: Int) async {
        osmdPlaybackPreparing = true
        defer { osmdPlaybackPreparing = false }
        guard phraseRunId == runId, !Task.isCancelled else { return }
        if practiceMode, !loopScoreXmlBySemitone.isEmpty {
            osmdCoordinator?.prepareScoreSlots(
                xmlBySemitone: loopScoreXmlBySemitone,
                activeSemitone: loopActiveSemitone,
                renderKey: phraseRunId,
                transposeDirection: loopTransposeDirection,
                baseSemitone: loopBaseSemitone,
                cycleIndex: loopCycleIndex
            )
        }
        await waitForOsmdScoreReady()
    }

    private func refreshMaxOsmdMeasure() {
        let measureDuration = effectiveMeasureDurationSec
        let targetMaxMeasure = precisionNotes.map(\.measureNumber).max() ?? 1
        let loopMeasureCapFromPhraseDuration: Int
        if let phrase = currentPhrase, phrase.loopDurationSec > 0, measureDuration > 0 {
            loopMeasureCapFromPhraseDuration = min(
                512,
                max(1, Int(ceil(phrase.loopDurationSec / measureDuration)))
            )
        } else {
            loopMeasureCapFromPhraseDuration = stage.loopMeasures
        }
        maxOsmdMeasure = max(loopMeasureCapFromPhraseDuration, stage.loopMeasures, targetMaxMeasure)
    }

    func start() {
        audio.stopPhrase()
        audio.start()
        audio.emitNegativePhraseTimelineBeforeAnchor = true
        audio.onTimeUpdate = { [weak self] _ in
            self?.handleAudioTimeUpdate()
        }
        audio.onEnded = { [weak self] in
            Task { @MainActor in
                guard let self else { return }
                let phraseTime = self.audio.phraseWallClockTimelineSecNowOrNil()
                if EarTrainingPrecisionJudge.shouldFinishPhraseOnAudioEnded(
                    phraseTimeSec: phraseTime,
                    phraseLoopEndSec: self.phraseLoopEndSec
                ) {
                    self.finishPhraseIfNeeded()
                }
            }
        }
        scheduleLobbyAssetPreload()
    }

    func tearDown() {
        lobbyPreloadTask?.cancel()
        lobbyPreloadTask = nil
        phrasePrepareTask?.cancel()
        phrasePrepareTask = nil
        deferredLoopXmlTask?.cancel()
        deferredLoopXmlTask = nil
        loopCacheSignature = nil
        loopCacheTaskRunId = nil
        audio.stopPhrase()
        audio.onTimeUpdate = nil
        audio.onEnded = nil
        voiceExpectedPitchCandidates = .empty
        PitchInputEngine.shared.setExpectedPitchCandidates(.empty)
    }

    /// ロビー idle 中に第1フレーズの譜面・MIDI・落下ノーツを先読みする（Web / chordOSMD と同様）。
    private func scheduleLobbyAssetPreload() {
        guard gameState == .idle, let phrase = phrases.first else { return }
        lobbyPreloadTask?.cancel()
        lobbyPreloadTask = Task { @MainActor [weak self] in
            guard let self else { return }
            await self.loadLobbyPhraseAssets(phrase: phrase)
        }
    }

    private func loadLobbyPhraseAssets(phrase: EarTrainingPhraseDetail) async {
        async let xmlTask: Void = { @MainActor in
            await self.loadMusicXml(for: phrase, runId: nil)
            guard !Task.isCancelled, self.gameState == .idle else { return }
            self.applyDisplayMusicXml()
            if !self.hasStartedAnyRunInCurrentPhrase {
                self.lobbyRenderedDisplayXml = self.musicXMLText
            }
        }()
        async let midiTask: Void = loadMidi(for: phrase, runId: nil)
        async let audioTask: Bool = {
            guard let audioUrl = URL(string: phrase.audioUrl) else { return false }
            return await self.audio.preparePhraseForImmediatePlayback(url: audioUrl)
        }()
        _ = await (xmlTask, midiTask, audioTask)
        guard !Task.isCancelled, self.gameState == .idle else { return }
        if self.musicXMLText == nil {
            self.applyDisplayMusicXml()
            if !self.hasStartedAnyRunInCurrentPhrase {
                self.lobbyRenderedDisplayXml = self.musicXMLText
            }
        }
        if self.practiceMode,
           let baseXml = self.baseMusicXmlText,
           !self.hasValidPriorityLoopCaches(for: baseXml, runId: self.phraseRunId) {
            self.buildLoopPracticeCaches(baseXml: baseXml, runId: self.phraseRunId)
            if !self.hasStartedAnyRunInCurrentPhrase {
                self.lobbyRenderedDisplayXml = self.musicXMLText
            }
        }
        self.rebuildPrecisionNotes()
    }

    func startBattle() {
        let isFirstUntouchedStart = !hasStartedAnyRunInCurrentPhrase && gameState == .idle
        hasStartedAnyRunInCurrentPhrase = true

        lobbyPreloadTask?.cancel()
        lobbyPreloadTask = nil
        phrasePrepareTask?.cancel()
        audio.ensureBattlePianoReady()
        audio.stopPhrase()
        phraseEnding = false
        progressSaveStarted = false
        lessonProgressStatus = nil
        lastPrecisionRank = nil
        lastGoodRatePercent = nil
        pausedTimelineSec = nil
        activeGoodNotesByMidi.removeAll()
        autoPlayHoldCount.removeAll()
        autoPlayScheduler.reset()
        hasSyncedPhraseStartPlayhead = false
        gameState = .countIn
        scoreTimelineArmed = false
        activeMeasureNumber = 1
        seekSliderSec = 0
        if !practiceMode {
            deferredLoopXmlTask?.cancel()
            deferredLoopXmlTask = nil
            loopCacheSignature = nil
            loopCacheTaskRunId = nil
            notesBySemitone = [:]
            loopScoreXmlBySemitone = [:]
            loopCycleIndex = 0
            lastLoopCycleIndex = -1
            seekInteractionActive = false
            wasPlayingBeforeSeekInteraction = false
        }
        let canReuseLobbyScore = isFirstUntouchedStart
            && (lobbyRenderedDisplayXml == nil || musicXMLText == lobbyRenderedDisplayXml)
        if !canReuseLobbyScore {
            phraseRunId += 1
            osmdCoordinator?.invalidateForNewRenderRun(renderKey: phraseRunId)
        }
        let runId = phraseRunId
        if practiceMode,
           let baseXml = baseMusicXmlText,
           !hasValidPriorityLoopCaches(for: baseXml, runId: runId) {
            deferredLoopXmlTask?.cancel()
            deferredLoopXmlTask = nil
            loopCacheSignature = nil
            loopCacheTaskRunId = nil
        }

        guard let phrase = currentPhrase else {
            scoreErrorText = L10n.t("earTraining.noPhrases", locale: locale, namespace: "game")
            return
        }

        phrasePrepareTask = Task { @MainActor [weak self] in
            guard let self, self.phraseRunId == runId else { return }
            let audioUrl = URL(string: phrase.audioUrl)
            self.preparedPhraseURL = audioUrl
            async let audioReady: Bool = {
                guard let audioUrl else { return false }
                return await self.audio.preparePhraseForImmediatePlayback(url: audioUrl)
            }()
            await self.preparePhraseAssets(phrase: phrase, runId: runId)
            guard !Task.isCancelled, self.phraseRunId == runId else { return }
            if self.practiceMode, let baseXml = self.baseMusicXmlText {
                if !self.hasValidPriorityLoopCaches(for: baseXml, runId: runId) {
                    self.buildLoopPracticeCaches(baseXml: baseXml, runId: runId)
                }
                self.refreshLoopWindow()
            }
            self.rebuildPrecisionNotes()
            async let osmdReady: Void = self.awaitOsmdReadyForPlayback(runId: runId)
            _ = await (osmdReady, audioReady)
            guard !Task.isCancelled, self.phraseRunId == runId else { return }
            if self.practiceMode {
                self.beginLoopPlaybackFromPrepared()
            } else {
                self.beginPhrasePlayback(phrase: phrase)
            }
        }
    }

    private var currentPhrase: EarTrainingPhraseDetail? {
        phrases.indices.contains(phraseIndex) ? phrases[phraseIndex] : phrases.first
    }

    private func preparePhraseAssets(phrase: EarTrainingPhraseDetail, runId: Int) async {
        guard phraseRunId == runId, !Task.isCancelled else { return }
        scoreTimelineArmed = false
        activeMeasureNumber = 1
        scoreErrorText = nil

        async let xmlTask: Void = { @MainActor in
            await self.loadMusicXml(for: phrase, runId: runId)
            guard self.phraseRunId == runId, !Task.isCancelled else { return }
            let willBuildMultiSlotPracticeCaches = self.practiceMode
                && self.loopTransposeDirection != .none
                && self.loopScoreXmlBySemitone.isEmpty
            if willBuildMultiSlotPracticeCaches {
                self.refreshPracticeOriginalKeyFromBaseXml()
            } else {
                self.applyDisplayMusicXml()
            }
            self.phraseScoreLyricEvents = self.baseMusicXmlText.map {
                EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdScoreLyricEvents(
                    $0,
                    bpm: Double(self.stage.bpm),
                    beatsPerMeasure: self.stage.beatsPerMeasure
                )
            } ?? []
            self.nextLyricIndex = 0
            self.activeLyricText = ""
        }()
        async let midiTask: Void = loadMidi(for: phrase, runId: runId)

        _ = await (xmlTask, midiTask)
    }

    private func loadMusicXml(for phrase: EarTrainingPhraseDetail, runId: Int?) async {
        musicXmlLoadGeneration += 1
        let generation = musicXmlLoadGeneration
        guard let xmlUrl = phrase.musicXmlUrl?.trimmingCharacters(in: .whitespacesAndNewlines), !xmlUrl.isEmpty else {
            return
        }
        if let cached = musicXmlCache[xmlUrl] {
            baseMusicXmlText = cached
            return
        }
        if let sharedText = EarTrainingMusicXmlTextCache.text(for: xmlUrl) {
            let normalized = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXml(sharedText)
            musicXmlCache[xmlUrl] = normalized
            baseMusicXmlText = normalized
            return
        }
        if let text = await EarTrainingMusicXmlTextCache.fetchOrLoad(url: xmlUrl) {
            guard !Task.isCancelled, musicXmlLoadGeneration == generation else { return }
            if let runId, phraseRunId != runId { return }
            let normalized = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXml(text)
            musicXmlCache[xmlUrl] = normalized
            if musicXmlLoadGeneration == generation, runId == nil || phraseRunId == runId {
                baseMusicXmlText = normalized
            } else if baseMusicXmlText == nil {
                baseMusicXmlText = normalized
            }
        } else {
            guard musicXmlLoadGeneration == generation else { return }
            if let runId, phraseRunId != runId { return }
            if let cached = musicXmlCache[xmlUrl] {
                baseMusicXmlText = cached
                return
            }
            if baseMusicXmlText == nil {
                scoreErrorText = L10n.t("earTraining.musicXmlLoadFailed", locale: locale, namespace: "game")
            }
        }
    }

    private func loadMidi(for phrase: EarTrainingPhraseDetail, runId: Int?) async {
        guard let midiUrl = phrase.midiUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
              !midiUrl.isEmpty else {
            baseMidiData = nil
            return
        }
        if let cached = midiCache[midiUrl] {
            baseMidiData = cached
            return
        }
        if let shared = EarTrainingMidiDataCache.data(for: midiUrl) {
            midiCache[midiUrl] = shared
            baseMidiData = shared
            return
        }
        if let data = await EarTrainingMidiDataCache.fetchOrLoad(url: midiUrl) {
            guard !Task.isCancelled else { return }
            if let runId, phraseRunId != runId { return }
            midiCache[midiUrl] = data
            baseMidiData = data
        } else {
            if let runId, phraseRunId != runId { return }
            baseMidiData = nil
        }
    }

    var maxLoopMeasure: Int {
        max(stage.loopMeasures, loopEndMeasure, 1)
    }

    var loopWindowDurationSec: Double {
        max(1, loopWindow.durationSec)
    }

    var loopCurrentKeyName: String {
        EarTrainingMusicXmlTransposer.targetKeyName(
            originalFifths: practiceOriginalKeyFifths,
            semitoneOffset: loopActiveSemitone
        )
    }

    var loopBaseKeyOptions: [(offset: Int, label: String)] {
        (EarTrainingPrecisionLoop.loopBaseSemitoneMin...EarTrainingPrecisionLoop.loopBaseSemitoneMax).map { offset in
            (
                offset,
                EarTrainingMusicXmlTransposer.targetKeyName(
                    originalFifths: practiceOriginalKeyFifths,
                    semitoneOffset: offset
                )
            )
        }
    }

    private func refreshLoopWindow() {
        loopWindow = EarTrainingPrecisionLoop.resolveLoopWindow(
            startMeasure: loopStartMeasure,
            endMeasure: loopEndMeasure,
            measureDurationSec: effectiveMeasureDurationSec
        )
        loopCycleWindowSize = EarTrainingPrecisionLoop.loopCycleWindowSize(durationSec: loopWindow.durationSec)
    }

    private func loopCycleBaseSec(_ globalSec: Double) -> Double {
        guard practiceMode else { return 0 }
        let durationSec = max(1e-6, loopWindow.durationSec)
        return floor(max(0, globalSec) / durationSec) * durationSec
    }

    private func applyLoopCycleTransition(cycleIndex: Int) {
        let semitone = EarTrainingPrecisionLoop.loopSemitoneForCycle(
            cycleIndex,
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone
        )
        let windowNotes = EarTrainingPrecisionLoop.buildLoopWindowNotes(
            notesBySemitone: notesBySemitone,
            cycleIndex: cycleIndex,
            windowSize: loopCycleWindowSize,
            loopWindow: loopWindow,
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone,
            resolveCalibratedStartSec: resolveCalibratedTargetTimeSec
        )
        precisionNotes = windowNotes
        runtimeStates = EarTrainingPrecisionJudge.createRuntimeStates(notes: windowNotes)
        keyboardRange = resolveLoopCycleKeyboardRange(semitone: semitone, windowNotes: windowNotes)
        autoPlayScheduler.setNotes(windowNotes)
        autoPlayScheduler.reset()
        loopCycleIndex = cycleIndex
        loopActiveSemitone = semitone
        lastLoopCycleIndex = cycleIndex
        osmdCoordinator?.setActiveScoreSlot(semitone: semitone)
    }

    private func resolveLoopCycleKeyboardRange(
        semitone: Int,
        windowNotes: [EarTrainingPrecisionNote]
    ) -> EarTrainingPrecisionKeyboardRange {
        let windowMidis = windowNotes.map(\.midi)
        if !windowMidis.isEmpty {
            return EarTrainingPrecisionNotes.resolveDisplayKeyboardRange(noteMidis: windowMidis)
        }
        if let cycleNotes = notesBySemitone[semitone], !cycleNotes.isEmpty {
            let loopMidis = cycleNotes.filter { note in
                let noteEndSec = note.startSec + note.durationSec
                return noteEndSec > loopWindow.startSec + 1e-9 && note.startSec < loopWindow.endSec - 1e-9
            }.map(\.midi)
            if !loopMidis.isEmpty {
                return EarTrainingPrecisionNotes.resolveDisplayKeyboardRange(noteMidis: loopMidis)
            }
        }
        return keyboardRange
    }

    private func makeLoopCacheSignature(baseXml: String) -> LoopPracticeCacheSignature {
        LoopPracticeCacheSignature(
            baseXml: baseXml,
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone,
            stripLyrics: !stage.resolvedShowScoreLyricsInBattle,
            notationPresetRaw: NotationInstrumentPreferences.loadPreset().id,
            notationOctaveShift: NotationInstrumentPreferences.loadOctaveShift(),
            practiceSpeedPercent: practiceSpeedPercent,
            hasMidiData: baseMidiData != nil
        )
    }

    private func priorityLoopSemitones(
        direction: EarTrainingLoopTransposeDirection,
        baseSemitone: Int,
        activeSemitone: Int
    ) -> [Int] {
        let unique = EarTrainingPrecisionLoop.loopPracticeUniqueSemitones(
            direction: direction,
            baseSemitone: baseSemitone
        )
        guard unique.count > 1 else { return unique }
        var seen = Set<Int>()
        var result: [Int] = []
        if unique.contains(activeSemitone), seen.insert(activeSemitone).inserted {
            result.append(activeSemitone)
        }
        for offset in 0...2 {
            let semitone = EarTrainingPrecisionLoop.loopSemitoneForCycle(
                offset,
                direction: direction,
                baseSemitone: baseSemitone
            )
            if seen.insert(semitone).inserted {
                result.append(semitone)
            }
            if result.count >= 3 {
                break
            }
        }
        return result
    }

    private func hasValidPriorityLoopCaches(for baseXml: String, runId: Int) -> Bool {
        guard let loopCacheSignature,
              loopCacheSignature == makeLoopCacheSignature(baseXml: baseXml) else {
            return false
        }
        if deferredLoopXmlTask != nil, loopCacheTaskRunId != runId {
            return false
        }
        let priority = priorityLoopSemitones(
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone,
            activeSemitone: loopActiveSemitone
        )
        return priority.allSatisfy { semitone in
            notesBySemitone[semitone] != nil && loopScoreXmlBySemitone[semitone] != nil
        }
    }

    private func buildLoopPracticeCaches(baseXml: String, runId: Int? = nil) {
        let targetRunId = runId ?? phraseRunId
        let signature = makeLoopCacheSignature(baseXml: baseXml)
        deferredLoopXmlTask?.cancel()
        deferredLoopXmlTask = nil
        loopCacheTaskRunId = nil

        let isSwing = stage.resolvedIsSwing
        let classificationBpm = resolveEffectivePracticeBpm()
        notesBySemitone = EarTrainingPrecisionLoop.buildPrecisionNotesBySemitone(
            xmlText: baseMidiData == nil ? baseXml : nil,
            midiData: baseMidiData,
            bpm: stage.bpm,
            beatsPerMeasure: stage.beatsPerMeasure,
            isSwing: isSwing,
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone,
            resolveCalibratedStartSec: resolveCalibratedTargetTimeSec,
            practiceMode: true,
            practiceSpeedPercent: practiceSpeedPercent,
            classificationBpm: classificationBpm
        )

        let allSemitones = EarTrainingPrecisionLoop.loopPracticeUniqueSemitones(
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone
        )
        let prioritySemitones = priorityLoopSemitones(
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone,
            activeSemitone: loopActiveSemitone
        )
        let prioritySet = Set(prioritySemitones)
        let remainingSemitones = allSemitones.filter { !prioritySet.contains($0) }

        let stripLyrics = !stage.resolvedShowScoreLyricsInBattle
        let preset = NotationInstrumentPreferences.loadPreset()
        let userOctaveShift = NotationInstrumentPreferences.loadOctaveShift()

        var xmlBySemitone: [Int: String] = [:]
        xmlBySemitone.reserveCapacity(prioritySemitones.count)
        for semitone in prioritySemitones {
            let transposed = EarTrainingMusicXmlTransposer.applyPracticeTransposeToMusicXml(baseXml, offset: semitone)
            let withNotation = EarTrainingMusicXmlTransposer.applyNotationInstrumentToMusicXml(
                transposed,
                preset: preset,
                userOctaveShift: userOctaveShift
            )
            xmlBySemitone[semitone] = stripLyrics
                ? EarTrainingChordOsmdMusicXmlNormalizer.stripLyricsFromMusicXml(withNotation)
                : withNotation
        }
        loopScoreXmlBySemitone = xmlBySemitone
        loopCacheSignature = signature
        if let activeXml = xmlBySemitone[loopBaseSemitone] ?? xmlBySemitone.values.first,
           musicXMLText != activeXml {
            musicXMLText = activeXml
        }

        guard !remainingSemitones.isEmpty else { return }
        loopCacheTaskRunId = targetRunId
        deferredLoopXmlTask = Task.detached(priority: .utility) { [weak self] in
            var deferredXml: [Int: String] = [:]
            deferredXml.reserveCapacity(remainingSemitones.count)
            for semitone in remainingSemitones {
                if Task.isCancelled { return }
                let transposed = EarTrainingMusicXmlTransposer.applyPracticeTransposeToMusicXml(
                    baseXml,
                    offset: semitone
                )
                let withNotation = EarTrainingMusicXmlTransposer.applyNotationInstrumentToMusicXml(
                    transposed,
                    preset: preset,
                    userOctaveShift: userOctaveShift
                )
                deferredXml[semitone] = stripLyrics
                    ? EarTrainingChordOsmdMusicXmlNormalizer.stripLyricsFromMusicXml(withNotation)
                    : withNotation
            }
            if Task.isCancelled { return }
            let completedDeferredXml = deferredXml
            await MainActor.run { [weak self] in
                guard let self,
                      !Task.isCancelled,
                      self.practiceMode,
                      self.phraseRunId == targetRunId,
                      self.loopCacheSignature == signature else {
                    return
                }
                var merged = self.loopScoreXmlBySemitone
                for (semitone, xml) in completedDeferredXml where merged[semitone] == nil {
                    merged[semitone] = xml
                }
                self.loopScoreXmlBySemitone = merged
                self.osmdCoordinator?.prepareScoreSlots(
                    xmlBySemitone: merged,
                    activeSemitone: self.loopActiveSemitone,
                    renderKey: self.phraseRunId,
                    transposeDirection: self.loopTransposeDirection,
                    baseSemitone: self.loopBaseSemitone,
                    cycleIndex: self.loopCycleIndex
                )
                self.deferredLoopXmlTask = nil
                self.loopCacheTaskRunId = nil
            }
        }
    }

    func applyLoopRangeAndRestart() {
        guard practiceMode else { return }
        let needed = EarTrainingPrecisionLoop.loopPracticeUniqueSemitones(
            direction: loopTransposeDirection,
            baseSemitone: loopBaseSemitone
        )
        let canReuse = needed.allSatisfy { semitone in
            guard let notes = notesBySemitone[semitone], !notes.isEmpty,
                  loopScoreXmlBySemitone[semitone] != nil else {
                return false
            }
            return true
        }
        if !canReuse {
            startBattle()
            return
        }
        refreshLoopWindow()
        lastLoopCycleIndex = -1
        phraseDurationSec = max(1, loopWindow.durationSec)
        refreshMaxOsmdMeasure()
        beginLoopPlaybackFromPrepared()
    }

    private func beginLoopPlaybackFromPrepared() {
        guard let url = preparedPhraseURL else { return }
        gameState = .countIn
        scoreTimelineArmed = true
        audio.phrasePlaybackSpeedPercent = Float(practiceSpeedPercent)
        audio.phraseTimelinePlaybackOffsetSec = 0
        lastLoopCycleIndex = -1
        applyLoopCycleTransition(cycleIndex: 0)
        activeMeasureNumber = loopWindow.startMeasure
        syncPlayheadForTimeline(0, animating: false)
        updateSeekSliderUi(phraseTimeSec: 0, force: true)

        let started = audio.startPhraseLoopSession(
            url: url,
            loopStartSec: loopWindow.startSec,
            loopDurationSec: loopWindow.durationSec,
            countInBeats: stage.countInBeats,
            bpm: stage.bpm,
            semitoneForCycle: { [weak self] cycle in
                guard let self else { return 0 }
                return EarTrainingPrecisionLoop.loopSemitoneForCycle(
                    cycle,
                    direction: self.loopTransposeDirection,
                    baseSemitone: self.loopBaseSemitone
                )
            },
            onPhraseStarted: { [weak self] in
                self?.gameState = .playingPhrase
            }
        )
        if !started {
            scoreErrorText = isEnglishCopy ? "Could not start loop playback." : "ループ再生を開始できませんでした"
        }
    }

    private func refreshPracticeOriginalKeyFromBaseXml() {
        guard let base = baseMusicXmlText else { return }
        practiceOriginalKeyFifths = EarTrainingMusicXmlTransposer.readKeyFifths(fromMusicXml: base)
        practiceOriginalKeyName = EarTrainingMusicXmlTransposer.preferredKeyName(fifths: practiceOriginalKeyFifths)
    }

    private func applyDisplayMusicXml() {
        guard let base = baseMusicXmlText else {
            musicXMLText = nil
            loopScoreXmlBySemitone = [:]
            return
        }
        refreshPracticeOriginalKeyFromBaseXml()

        if practiceMode, !loopScoreXmlBySemitone.isEmpty {
            let nextXml = loopScoreXmlBySemitone[loopBaseSemitone] ?? loopScoreXmlBySemitone.values.first
            if musicXMLText != nextXml {
                musicXMLText = nextXml
            }
            return
        }

        let offset = practiceMode ? loopBaseSemitone : 0
        let transposed = EarTrainingMusicXmlTransposer.applyPracticeTransposeToMusicXml(base, offset: offset)
        let withNotation = EarTrainingMusicXmlTransposer.applyNotationInstrumentToDisplayMusicXml(transposed)
        let nextXml = stage.resolvedShowScoreLyricsInBattle
            ? withNotation
            : EarTrainingChordOsmdMusicXmlNormalizer.stripLyricsFromMusicXml(withNotation)
        if musicXMLText != nextXml {
            musicXMLText = nextXml
        }
    }

    private func rebuildPrecisionNotes() {
        if practiceMode, !notesBySemitone.isEmpty, baseMusicXmlText != nil {
            refreshLoopWindow()
            applyLoopCycleTransition(cycleIndex: max(0, loopCycleIndex))
            phraseDurationSec = max(1, loopWindow.durationSec)
            refreshMaxOsmdMeasure()
            return
        }

        let classificationBpm = resolveEffectivePracticeBpm()
        let isSwing = stage.resolvedIsSwing

        let canonical = EarTrainingCanonicalPhraseNotes.build(
            EarTrainingCanonicalPhraseNotes.BuildParams(
                musicXmlText: baseMusicXmlText,
                midiData: baseMidiData,
                midiNotes: nil,
                bpm: stage.bpm,
                beatsPerMeasure: stage.beatsPerMeasure,
                isSwing: isSwing,
                transposeOffset: 0,
                audioAnchorMs: currentPhrase?.audioAnchorMs
            )
        )
        timingSource = canonical.timingSource
        let builtNotes = EarTrainingCanonicalPhraseNotes.toPrecisionNotes(canonical.notes, bpm: stage.bpm)

        let calibrated = EarTrainingPrecisionNotes.calibrateNotes(
            notes: builtNotes,
            resolveCalibratedStartSec: resolveCalibratedTargetTimeSec,
            practiceMode: practiceMode,
            practiceSpeedPercent: practiceSpeedPercent,
            classificationBpm: classificationBpm
        )
        precisionNotes = calibrated
        refreshKeyboardDisplayRangeForPreferencesChange()
        runtimeStates = EarTrainingPrecisionJudge.createRuntimeStates(notes: calibrated)
        autoPlayScheduler.setNotes(calibrated)
        autoPlayScheduler.reset()

        let lastStart = calibrated.map(\.startSec).max() ?? 0
        let lastDur = calibrated.last?.durationSec ?? 0
        let loopDuration = currentPhrase?.loopDurationSec ?? 0
        phraseLoopEndSec = max(loopDuration, lastStart + lastDur + 0.25)
        phraseDurationSec = max(1, practiceMode
            ? loopWindow.durationSec
            : phraseLoopEndSec)
        refreshMaxOsmdMeasure()
    }

    func refreshKeyboardDisplayRangeForPreferencesChange() {
        keyboardRange = EarTrainingPrecisionNotes.resolveDisplayKeyboardRange(
            noteMidis: precisionNotes.map(\.midi)
        )
    }

    private func beginPhrasePlayback(phrase: EarTrainingPhraseDetail) {
        guard let url = preparedPhraseURL else { return }
        gameState = .countIn
        scoreTimelineArmed = true
        audio.phrasePitchSemitones = 0
        audio.phrasePlaybackSpeedPercent = 100
        audio.phraseTimelinePlaybackOffsetSec = 0

        syncPlayheadForTimeline(0, animating: false)
        updateSeekSliderUi(phraseTimeSec: 0, force: true)

        let scheduled = audio.schedulePreparedPhraseWithCountIn(
            url: url,
            countInBeats: stage.countInBeats,
            bpm: stage.bpm,
            onPhraseStarted: { [weak self] in
                self?.gameState = .playingPhrase
            }
        )
        if scheduled == nil {
            scoreErrorText = isEnglishCopy
                ? "Could not start performance playback."
                : "本番再生を開始できませんでした"
            gameState = .idle
            scoreTimelineArmed = false
        }
    }

    private func handleAudioTimeUpdate() {
        guard gameState == .countIn || gameState == .playingPhrase else { return }

        let phraseTime: Double
        if practiceMode, audio.isLoopSessionActive() {
            guard let loopTime = audio.loopTimelineSecNowOrNil() else { return }
            phraseTime = loopTime
        } else {
            guard let wallTime = audio.phraseWallClockTimelineSecNowOrNil() else { return }
            phraseTime = wallTime
        }

        if phraseTime < 0 {
            hasSyncedPhraseStartPlayhead = false
            syncPlayheadForTimeline(phraseTime, animating: true)
        } else {
            hasSyncedPhraseStartPlayhead = true
            syncPlayheadForTimeline(phraseTime, animating: true)
        }

        let windowSec = resolveEffectiveTimingWindowSec(EarTrainingPrecisionJudge.judgmentWindowSec)
        let arrivalGraceSec = NoteInputPreferences.inputMethod == .voice
            ? EarTrainingPrecisionJudge.voiceJudgmentArrivalGraceSec
            : 0
        _ = EarTrainingPrecisionJudge.markExpiredNotesAsMiss(
            notes: precisionNotes,
            states: &runtimeStates,
            phraseTimeSec: phraseTime,
            windowSec: windowSec,
            arrivalGraceSec: arrivalGraceSec
        )
        if NoteInputPreferences.inputMethod == .voice {
            let nextCandidates = ExpectedPitchCandidateCollectors.collectPrecision(
                notes: precisionNotes,
                states: runtimeStates,
                phraseTimeSec: phraseTime,
                windowSec: windowSec
            )
            if nextCandidates != voiceExpectedPitchCandidates {
                voiceExpectedPitchCandidates = nextCandidates
                PitchInputEngine.shared.setExpectedPitchCandidates(nextCandidates)
            }
        }
        processAutoPlayIfNeeded(phraseTimeSec: phraseTime)
        applyLyricsIfNeeded(phraseTimeSec: phraseTime)
        updateHiddenNotesAtEnd(phraseTimeSec: phraseTime)

        if practiceMode, audio.isLoopSessionActive() {
            updateSeekSliderUi(phraseTimeSec: phraseTime)
            return
        }

        updateSeekSliderUi(phraseTimeSec: max(0, phraseTime))

        if phraseTime + 1e-9 >= phraseLoopEndSec {
            finishPhraseIfNeeded()
        }
    }

    private func updateHiddenNotesAtEnd(phraseTimeSec: Double) {
        for note in precisionNotes {
            guard var state = runtimeStates[note.id], state.judgment == .good else { continue }
            if state.hiddenFromLane == true { continue }
            if phraseTimeSec >= note.startSec + note.durationSec {
                state.hiddenFromLane = true
                runtimeStates[note.id] = state
            }
        }
    }

    private func applyLyricsIfNeeded(phraseTimeSec: Double) {
        while nextLyricIndex < phraseScoreLyricEvents.count {
            let batchTime = resolveCalibratedTargetTimeSec(
                phraseScoreLyricEvents[nextLyricIndex].targetTimeSec
            )
            if batchTime > phraseTimeSec {
                break
            }
            var batchLyrics: [ChordOsmdScoreLyricEvent] = []
            while nextLyricIndex < phraseScoreLyricEvents.count {
                let lyric = phraseScoreLyricEvents[nextLyricIndex]
                let time = resolveCalibratedTargetTimeSec(lyric.targetTimeSec)
                if abs(time - batchTime) > 1e-9 {
                    break
                }
                batchLyrics.append(lyric)
                nextLyricIndex += 1
            }
            let pickedText = EarTrainingChordOsmdMusicXmlNormalizer.joinScoreLyricVerseTexts(batchLyrics)
            if !pickedText.isEmpty {
                activeLyricText = pickedText
            }
        }
    }

    private func syncPlayheadForTimeline(_ phraseTimeSec: Double, animating: Bool? = nil) {
        let isAnimating = animating ?? playheadAnimating
        var measureNumber: Int
        var timelineForOsmd = phraseTimeSec

        if practiceMode, phraseTimeSec >= 0, audio.isLoopSessionActive() {
            let position = EarTrainingPrecisionLoop.globalToLoopPosition(
                phraseTimeSec,
                durationSec: loopWindow.durationSec
            )
            if position.cycleIndex != lastLoopCycleIndex {
                lastLoopCycleIndex = position.cycleIndex
                applyLoopCycleTransition(cycleIndex: position.cycleIndex)
            }
            let osmdTimeline = EarTrainingPrecisionLoop.loopOsmdTimelineSec(
                localSec: position.localSec,
                measureDurationSec: effectiveMeasureDurationSec,
                loopWindow: loopWindow
            )
            timelineForOsmd = EarTrainingOsmdTimingAdjustment.playheadTimelineSec(
                phraseTimelineSec: osmdTimeline.phraseTimelineSec,
                timingAdjustmentMs: timingAdjustmentMs
            )
            measureNumber = max(1, Int(floor(max(0, timelineForOsmd) / max(1e-6, effectiveMeasureDurationSec))) + 1)
        } else {
            timelineForOsmd = EarTrainingOsmdTimingAdjustment.playheadTimelineSec(
                phraseTimelineSec: phraseTimeSec,
                timingAdjustmentMs: timingAdjustmentMs
            )
            updateActiveMeasure(for: max(0, timelineForOsmd))
            measureNumber = activeMeasureNumber
        }

        if measureNumber != activeMeasureNumber {
            activeMeasureNumber = measureNumber
        }
        osmdCoordinator?.syncPlayhead(
            phraseTimelineSec: timelineForOsmd,
            activeMeasureNumber: measureNumber,
            measureDurationSec: effectiveMeasureDurationSec,
            animating: isAnimating
        )
    }

    private func updateActiveMeasure(for time: Double) {
        let measureDuration = effectiveMeasureDurationSec
        guard measureDuration > 0 else { return }
        let raw = Int(floor(time / measureDuration)) + 1
        let next = max(1, min(maxOsmdMeasure, raw))
        if next != activeMeasureNumber {
            activeMeasureNumber = next
        }
    }

    func handleNoteOn(midi: Int, velocity: Int, playAudio: Bool = true) {
        handleNoteOn(midi: midi, velocity: velocity, playAudio: playAudio, midiHostTime: nil)
    }

    func handleNoteOn(midi: Int, velocity: Int, playAudio: Bool, midiHostTime: UInt64?) {
        let now = resolveVoiceInputArrivalMs(midiHostTime: midiHostTime)
        guard gameState == .countIn || gameState == .playingPhrase else { return }
        let phraseTime: Double
        if let midiHostTime, let fromMidi = audio.phraseTimelineSecFromMidiHostTime(midiHostTime) {
            phraseTime = fromMidi
        } else {
            guard let wallTime = audio.phraseWallClockTimelineSecNowOrNil() else { return }
            phraseTime = wallTime
        }

        let windowSec = resolveEffectiveTimingWindowSec(EarTrainingPrecisionJudge.judgmentWindowSec)
        if NoteInputPreferences.inputMethod == .voice,
           ExpectedPitchCandidateCollectors.isPrecisionWaitingForSamePitchRepeat(
               notes: precisionNotes,
               states: runtimeStates,
               phraseTimeSec: phraseTime,
               windowSec: windowSec
           ) {
            let minIntervalMs = ExpectedPitchCandidateCollectors.resolvePrecisionSamePitchRepeatMinIntervalMs(
                notes: precisionNotes,
                states: runtimeStates,
                phraseTimeSec: phraseTime,
                windowSec: windowSec
            ) ?? 0
            let inputPc = ((midi % 12) + 12) % 12
            if SamePitchRepeatGate.isTooSoon(
                inputPitchClass: inputPc,
                lastAcceptedPitchClass: lastVoiceAcceptedPitchClass,
                lastAcceptedAtMs: lastVoiceAcceptedAtMs,
                inputTimeMs: now,
                minIntervalMs: minIntervalMs
            ) {
                if let lastAcceptedAtMs = lastVoiceAcceptedAtMs {
                    EarTrainingInputTimingTelemetry.logSamePitchGateRejected(
                        mode: .chordPrecision,
                        slug: stage.slug,
                        timingSource: timingSource.rawValue,
                        midi: midi,
                        intervalMs: now - lastAcceptedAtMs,
                        minIntervalMs: minIntervalMs
                    )
                }
                return
            }
        }
        if let last = lastInputAtByNote[midi], now - last < Self.inputCooldownMs {
            return
        }
        lastInputAtByNote[midi] = now
        midiHeldKeys.insert(midi)

        if playAudio {
            SurvivalGameAudio.shared.pianoNoteOnRealtime(midi: midi, velocity: velocity)
        }
        guard let matched = EarTrainingPrecisionJudge.findNoteForInput(
            notes: precisionNotes,
            states: runtimeStates,
            midi: midi,
            phraseTimeSec: phraseTime,
            windowSec: windowSec,
            ignoreOctave: MusicXmlPartCount.ignoresOctave(baseMusicXmlText ?? "")
        ) else {
            let nearest = EarTrainingPrecisionJudge.findNearestPendingNote(
                notes: precisionNotes,
                states: runtimeStates,
                midi: midi,
                phraseTimeSec: phraseTime,
                ignoreOctave: MusicXmlPartCount.ignoresOctave(baseMusicXmlText ?? "")
            )
            EarTrainingInputTimingTelemetry.logUnmatched(
                mode: .chordPrecision,
                slug: stage.slug,
                timingSource: timingSource.rawValue,
                inputSec: phraseTime,
                midi: midi,
                nearestTargetSec: nearest?.note.startSec,
                nearestDeltaMs: nearest.map { (($0.deltaSec * 1000 * 10).rounded()) / 10 }
            )
            return
        }

        EarTrainingInputTimingTelemetry.log(
            mode: .chordPrecision,
            slug: stage.slug,
            timingSource: timingSource.rawValue,
            nominalTargetSec: matched.startSec,
            inputSec: phraseTime,
            midi: midi
        )

        guard var state = runtimeStates[matched.id] else { return }
        state.judgment = .good
        state.hitAtSec = phraseTime
        if matched.isShortNote {
            state.hiddenFromLane = true
        }
        runtimeStates[matched.id] = state
        activeGoodNotesByMidi[midi] = matched.id
        if NoteInputPreferences.inputMethod == .voice {
            lastVoiceAcceptedPitchClass = ((midi % 12) + 12) % 12
            lastVoiceAcceptedAtMs = now
        }
    }

    func handleNoteOff(midi: Int, playAudio: Bool = true) {
        midiHeldKeys.remove(midi)
        if playAudio {
            SurvivalGameAudio.shared.pianoNoteOffRealtime(midi: midi)
        }
        guard let noteId = activeGoodNotesByMidi.removeValue(forKey: midi),
              var state = runtimeStates[noteId] else {
            return
        }
        guard let note = precisionNotes.first(where: { $0.id == noteId }), !note.isShortNote else {
            return
        }
        state.releasedEarly = true
        state.hiddenFromLane = true
        runtimeStates[noteId] = state
    }

    func applyPrecisionAutoPlayEnabled(_ enabled: Bool) {
        guard isAdmin else { return }
        if !enabled {
            releaseAllAutoPlayHeldNotes()
            autoPlayScheduler.reset()
        }
        precisionAutoPlayEnabled = enabled
        EarTrainingPrecisionAutoPlayPreferences.saveEnabled(enabled)
    }

    private func releaseAllAutoPlayHeldNotes() {
        let callbacks = EarTrainingPrecisionAutoPlayCallbacks(
            onNoteOn: { _, _ in },
            onNoteOff: { [weak self] midi, noteId in
                self?.applyAutoPlayNoteOff(midi: midi, noteId: noteId)
            }
        )
        autoPlayScheduler.releaseAllActive(callbacks: callbacks)
        autoPlayHoldCount.removeAll()
    }

    private func processAutoPlayIfNeeded(phraseTimeSec: Double) {
        guard precisionAutoPlayEnabled else { return }
        guard gameState == .countIn || gameState == .playingPhrase else { return }
        let callbacks = EarTrainingPrecisionAutoPlayCallbacks(
            onNoteOn: { [weak self] midi, noteId in
                self?.applyAutoPlayNoteOn(midi: midi, noteId: noteId)
            },
            onNoteOff: { [weak self] midi, noteId in
                self?.applyAutoPlayNoteOff(midi: midi, noteId: noteId)
            }
        )
        _ = autoPlayScheduler.tick(
            phraseTimeSec: phraseTimeSec,
            states: &runtimeStates,
            callbacks: callbacks
        )
    }

    private func applyAutoPlayNoteOn(midi: Int, noteId: String) {
        let holdCount = autoPlayHoldCount[midi] ?? 0
        autoPlayHoldCount[midi] = holdCount + 1
        activeGoodNotesByMidi[midi] = noteId
        if holdCount == 0 {
            midiHeldKeys.insert(midi)
            SurvivalGameAudio.shared.pianoNoteOnRealtime(midi: midi, velocity: 80)
        }
    }

    private func applyAutoPlayNoteOff(midi: Int, noteId: String) {
        let holdCount = autoPlayHoldCount[midi] ?? 0
        if holdCount <= 1 {
            autoPlayHoldCount.removeValue(forKey: midi)
            midiHeldKeys.remove(midi)
            SurvivalGameAudio.shared.pianoNoteOffRealtime(midi: midi)
        } else {
            autoPlayHoldCount[midi] = holdCount - 1
        }
        if activeGoodNotesByMidi[midi] == noteId {
            activeGoodNotesByMidi.removeValue(forKey: midi)
        }
    }

    private func finishPhraseIfNeeded() {
        guard !phraseEnding else { return }
        phraseEnding = true
        if precisionAutoPlayEnabled {
            releaseAllAutoPlayHeldNotes()
            autoPlayScheduler.reset()
        }
        let windowSec = resolveEffectiveTimingWindowSec(EarTrainingPrecisionJudge.judgmentWindowSec)
        _ = EarTrainingPrecisionJudge.markExpiredNotesAsMiss(
            notes: precisionNotes,
            states: &runtimeStates,
            phraseTimeSec: phraseLoopEndSec,
            windowSec: windowSec
        )
        audio.stopPhrase()
        let rate = EarTrainingPrecisionJudge.goodRate(notes: precisionNotes, states: runtimeStates)
        let rank = EarTrainingPrecisionJudge.rankForGoodRate(rate)
        if practiceMode {
            let endSec = phraseDurationSec
            pausedTimelineSec = endSec
            updateSeekSliderUi(phraseTimeSec: endSec, force: true)
            syncPlayheadForTimeline(endSec, animating: false)
            gameState = .paused
            phraseEnding = false
            return
        }
        lastPrecisionRank = rank
        lastGoodRatePercent = Int((rate * 100).rounded())
        gameState = .stageClear
        statusText = copy.stageClear
        saveLessonProgressIfNeeded(rank: rank)
    }

    private func saveLessonProgressIfNeeded(rank: EarTrainingPrecisionJudge.LessonRank) {
        guard let lessonContext, !practiceMode, !progressSaveStarted else {
            return
        }
        let effectiveRequiredRank = lessonContext.clearConditions?.rank ?? (lessonContext.target.isLesson ? nil : "B")
        let meetsRank = EarTrainingPrecisionJudge.isClearRank(rank) &&
            CoachingTargetRank.meetsTarget(achieved: rank.rawValue, required: effectiveRequiredRank)
        if !meetsRank {
            progressSaveStarted = true
            let achievedRank = rank.rawValue
            let goodRate = lastGoodRatePercent ?? 0
            let requiredRank = effectiveRequiredRank ?? "B"
            Task { [supabase, lessonContext, achievedRank, goodRate, requiredRank] in
                await supabase.recordAssignmentAttempt(
                    target: lessonContext.target,
                    taskType: "ear_training",
                    outcome: .conditionFailed,
                    achievedRank: achievedRank,
                    score: goodRate,
                    metrics: [
                        "mode": .string("chord_precision"),
                        "result": .string("rank_not_met"),
                        "good_rate": .int(goodRate),
                        "rank": .string(achievedRank),
                        "required_rank": .string(requiredRank)
                    ]
                )
            }
            return
        }
        progressSaveStarted = true
        lessonProgressStatus = .saving
        let lessonRank = EarTrainingPrecisionJudge.mapRankToLessonRank(rank)
        Task { @MainActor [weak self] in
            guard let self else { return }
            do {
                _ = try await self.supabase.recordAssignmentProgress(
                    target: lessonContext.target,
                    rank: lessonRank,
                    clearConditions: lessonContext.clearConditions
                )
                self.lessonProgressStatus = .saved
            } catch {
                self.lessonProgressStatus = .saving
            }
        }
    }

    private func resetRuntimeStatesForSeekTime(_ clamped: Double) {
        let windowSec = resolveEffectiveTimingWindowSec(EarTrainingPrecisionJudge.judgmentWindowSec)
        EarTrainingPrecisionJudge.resetRuntimeStatesFromTime(
            notes: precisionNotes,
            states: &runtimeStates,
            phraseTimeSec: clamped,
            windowSec: windowSec
        )
        autoPlayScheduler.syncAfterSeek(phraseTimeSec: clamped, states: runtimeStates)
        activeGoodNotesByMidi.removeAll()
        autoPlayHoldCount.removeAll()
        midiHeldKeys.removeAll()
        nextLyricIndex = 0
        activeLyricText = EarTrainingChordOsmdMusicXmlNormalizer.resolveActiveScoreLyricTextAtTime(
            events: phraseScoreLyricEvents,
            phraseTimeSec: clamped,
            calibrateTargetTimeSec: resolveCalibratedTargetTimeSec
        )
        for (index, lyric) in phraseScoreLyricEvents.enumerated() {
            if resolveCalibratedTargetTimeSec(lyric.targetTimeSec) <= clamped {
                nextLyricIndex = index + 1
            }
        }
    }

    func beginSeekInteraction() {
        guard practiceMode, !seekInteractionActive else { return }
        seekInteractionActive = true
        wasPlayingBeforeSeekInteraction = gameState == .playingPhrase || gameState == .countIn
        if wasPlayingBeforeSeekInteraction {
            pausedTimelineSec = audio.loopTimelineSecNowOrNil()
                ?? audio.phraseWallClockTimelineSecNowOrNil()
                ?? (loopCycleBaseSec(seekSliderSec) + seekSliderSec)
            audio.pausePhrasePlayback()
            gameState = .paused
            if let paused = pausedTimelineSec {
                syncPlayheadForTimeline(paused, animating: false)
            }
        }
    }

    func updateSeekPreview(_ targetSec: Double) {
        guard practiceMode, seekInteractionActive else { return }
        let clamped = max(0, min(loopWindow.durationSec, targetSec))
        seekSliderSec = clamped
    }

    func commitSeekPosition(_ targetSec: Double, resumePlayback: Bool) {
        guard practiceMode else {
            seekInteractionActive = false
            return
        }
        let clampedLocal = max(0, min(loopWindow.durationSec, targetSec))
        seekInteractionActive = false

        let globalBase = loopCycleBaseSec(pausedTimelineSec ?? audio.loopTimelineSecNowOrNil() ?? seekSliderSec)
        let clampedGlobal = globalBase + clampedLocal

        resetRuntimeStatesForSeekTime(clampedGlobal)
        pausedTimelineSec = clampedGlobal
        updateSeekSliderUi(phraseTimeSec: clampedGlobal, force: true)
        hasSyncedPhraseStartPlayhead = clampedGlobal >= 0
        syncPlayheadForTimeline(clampedGlobal, animating: resumePlayback)

        if resumePlayback {
            if audio.isLoopSessionActive() {
                audio.resumeLoopSessionFromTimelineSec(clampedGlobal)
                gameState = .playingPhrase
                scoreTimelineArmed = true
            } else if let url = preparedPhraseURL {
                audio.stopPhrase()
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    _ = await self.audio.preparePhraseForImmediatePlayback(url: url)
                    self.gameState = .playingPhrase
                    self.scoreTimelineArmed = true
                    if self.audio.startPhraseLoopSession(
                        url: url,
                        loopStartSec: self.loopWindow.startSec,
                        loopDurationSec: self.loopWindow.durationSec,
                        countInBeats: 0,
                        bpm: self.stage.bpm,
                        semitoneForCycle: { cycle in
                            EarTrainingPrecisionLoop.loopSemitoneForCycle(
                                cycle,
                                direction: self.loopTransposeDirection,
                                baseSemitone: self.loopBaseSemitone
                            )
                        },
                        onPhraseStarted: { [weak self] in
                            self?.gameState = .playingPhrase
                        }
                    ) {
                        self.audio.resumeLoopSessionFromTimelineSec(clampedGlobal)
                    }
                }
            }
        } else {
            audio.pausePhrasePlayback()
            gameState = .paused
        }
    }

    func applySeek(_ targetSec: Double) {
        let resume = gameState == .playingPhrase || gameState == .countIn
        commitSeekPosition(targetSec, resumePlayback: resume)
    }

    func togglePause() {
        guard practiceMode else { return }
        if gameState == .playingPhrase || gameState == .countIn {
            pausedTimelineSec = audio.loopTimelineSecNowOrNil()
                ?? audio.phraseWallClockTimelineSecNowOrNil()
                ?? (loopCycleBaseSec(seekSliderSec) + seekSliderSec)
            audio.pausePhrasePlayback()
            gameState = .paused
            let paused = pausedTimelineSec ?? seekSliderSec
            updateSeekSliderUi(phraseTimeSec: paused, force: true)
            syncPlayheadForTimeline(paused, animating: false)
        } else if gameState == .paused {
            let offset = pausedTimelineSec ?? (loopCycleBaseSec(seekSliderSec) + seekSliderSec)
            hasSyncedPhraseStartPlayhead = offset >= 0
            syncPlayheadForTimeline(offset, animating: true)
            gameState = .playingPhrase
            scoreTimelineArmed = true
            if audio.isLoopSessionActive() {
                audio.resumeLoopSessionFromTimelineSec(offset)
            } else if let url = preparedPhraseURL {
                Task { @MainActor [weak self] in
                    guard let self else { return }
                    _ = await self.audio.preparePhraseForImmediatePlayback(url: url)
                    if self.audio.startPhraseLoopSession(
                        url: url,
                        loopStartSec: self.loopWindow.startSec,
                        loopDurationSec: self.loopWindow.durationSec,
                        countInBeats: 0,
                        bpm: self.stage.bpm,
                        semitoneForCycle: { cycle in
                            EarTrainingPrecisionLoop.loopSemitoneForCycle(
                                cycle,
                                direction: self.loopTransposeDirection,
                                baseSemitone: self.loopBaseSemitone
                            )
                        },
                        onPhraseStarted: { [weak self] in
                            self?.gameState = .playingPhrase
                        }
                    ) {
                        self.audio.resumeLoopSessionFromTimelineSec(offset)
                    }
                    self.updateSeekSliderUi(phraseTimeSec: offset, force: true)
                }
            }
        }
    }

    func endSeekInteraction(at targetSec: Double) {
        commitSeekPosition(targetSec, resumePlayback: wasPlayingBeforeSeekInteraction)
    }

    func seekBySeconds(delta: Double) {
        let currentGlobal = gameState == .playingPhrase || gameState == .countIn
            ? (audio.loopTimelineSecNowOrNil() ?? audio.phraseWallClockTimelineSecNowOrNil() ?? seekSliderSec)
            : (pausedTimelineSec ?? (loopCycleBaseSec(seekSliderSec) + seekSliderSec))
        let resume = gameState == .playingPhrase || gameState == .countIn
        let targetLocal = (currentGlobal - loopCycleBaseSec(currentGlobal)) + delta
        commitSeekPosition(targetLocal, resumePlayback: resume)
    }

    private func updateSeekSliderUi(phraseTimeSec: Double, force: Bool = false) {
        let now = CFAbsoluteTimeGetCurrent()
        if !force, now - lastSeekSliderUiUpdate < Self.seekSliderUiUpdateIntervalSec {
            return
        }
        lastSeekSliderUiUpdate = now
        if practiceMode {
            seekSliderSec = phraseTimeSec - loopCycleBaseSec(phraseTimeSec)
        } else {
            seekSliderSec = phraseTimeSec
        }
    }

    func applyPracticeModeAndRestart(_ value: Bool) {
        phrasePrepareTask?.cancel()
        deferredLoopXmlTask?.cancel()
        deferredLoopXmlTask = nil
        loopCacheSignature = nil
        loopCacheTaskRunId = nil
        audio.stopPhrase()
        practiceMode = value
        if !value {
            loopBaseSemitone = 0
            loopActiveSemitone = 0
            practiceSpeedPercent = 100
            notesBySemitone = [:]
            loopScoreXmlBySemitone = [:]
            audio.phrasePitchSemitones = 0
            audio.phrasePlaybackSpeedPercent = 100
        }
        applyDisplayMusicXml()
        rebuildPrecisionNotes()
        startBattle()
    }

    func applyPracticePlaybackAndRestart(speedPercent: Int) {
        guard practiceMode else { return }
        phrasePrepareTask?.cancel()
        deferredLoopXmlTask?.cancel()
        deferredLoopXmlTask = nil
        loopCacheSignature = nil
        loopCacheTaskRunId = nil
        audio.stopPhrase()
        practiceSpeedPercent = EarTrainingPracticeSpeed.clampPracticeSpeedPercent(speedPercent)
        audio.phrasePlaybackSpeedPercent = Float(practiceSpeedPercent)
        if let baseXml = baseMusicXmlText {
            buildLoopPracticeCaches(baseXml: baseXml, runId: phraseRunId + (hasStartedAnyRunInCurrentPhrase ? 1 : 0))
        }
        isSettingsOpen = false
        startBattle()
    }

    func applyTimingAdjustmentMs(_ value: Int) {
        timingAdjustmentMs = EarTrainingOsmdTimingAdjustment.clampTimingAdjustmentMs(value)
        EarTrainingOsmdTimingAdjustment.saveTimingAdjustmentMs(timingAdjustmentMs)
        rebuildPrecisionNotes()
        if gameState == .countIn || gameState == .playingPhrase || gameState == .paused,
           let phraseTime = audio.phraseWallClockTimelineSecNowOrNil() {
            syncPlayheadForTimeline(phraseTime, animating: gameState != .paused)
        }
    }

    func handleOpenSettings() { isSettingsOpen = true }
    func handleCloseSettings() { isSettingsOpen = false }

    /// タイミング調整モード等のオーバーレイ表示前に、親バトルの再生を止める。
    func suspendForOverlay() {
        lobbyPreloadTask?.cancel()
        lobbyPreloadTask = nil
        phrasePrepareTask?.cancel()
        phrasePrepareTask = nil
        deferredLoopXmlTask?.cancel()
        deferredLoopXmlTask = nil
        loopCacheSignature = nil
        loopCacheTaskRunId = nil
        audio.stopPhrase()
        phraseEnding = false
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
        EarTrainingPracticeSpeed.effectivePracticeBpm(stage.bpm, speedPercent: practiceMode ? practiceSpeedPercent : 100)
    }

    private func resolveEffectiveTargetTimeSec(_ targetTimeSec: Double) -> Double {
        practiceMode
            ? EarTrainingPracticeSpeed.scalePracticeTargetTimeSec(targetTimeSec, speedPercent: practiceSpeedPercent)
            : targetTimeSec
    }

    private func resolveCalibratedTargetTimeSec(_ targetTimeSec: Double) -> Double {
        EarTrainingOsmdTimingAdjustment.resolveCalibratedTargetTimeSec(
            speedScaledTargetTimeSec: resolveEffectiveTargetTimeSec(targetTimeSec),
            timingAdjustmentMs: timingAdjustmentMs
        )
    }

    private func resolveEffectiveTimingWindowSec(_ baseSec: Double) -> Double {
        practiceMode
            ? EarTrainingPracticeSpeed.scalePracticeTimingWindowSec(baseSec, speedPercent: practiceSpeedPercent)
            : baseSec
    }

    func currentPhraseTimelineSec() -> Double? {
        if gameState == .paused {
            return pausedTimelineSec ?? seekSliderSec
        }
        return audio.phraseWallClockTimelineSecNowOrNil()
    }

    func currentEffectiveJudgmentWindowSec() -> Double {
        resolveEffectiveTimingWindowSec(EarTrainingPrecisionJudge.judgmentWindowSec)
    }
}

extension EarTrainingPrecisionBattleController: EarTrainingLobbyPresentable {
    var lobbyNonPracticeModeLabel: String {
        L10n.t("controls.performance", locale: locale, namespace: "game")
    }

    var lobbyPracticeModeLabel: String {
        L10n.t("controls.practice", locale: locale, namespace: "game")
    }

    var showLobbyControls: Bool {
        gameState == .idle || gameState == .stageClear || gameState == .gameOver
    }

    var resultState: EarTrainingResultState? {
        switch gameState {
        case .stageClear: return .win
        case .gameOver: return .lose
        default: return nil
        }
    }

    var lastRank: EarTrainingRank? {
        guard let rank = lastPrecisionRank else { return nil }
        switch rank {
        case .s: return .perfect
        case .a: return .great
        case .b, .c: return .good
        case .d: return .fail
        }
    }

    var resultRankLine: String? {
        guard !practiceMode, let rank = lastPrecisionRank, let percent = lastGoodRatePercent else {
            return nil
        }
        return "\(rank.rawValue) — \(percent)%"
    }

    var startButtonLabel: String {
        gameState == .idle ? "START" : "RETRY"
    }

    var canChangePracticeMode: Bool { lessonContext != nil }

    var lessonProgressText: String? {
        guard let lessonContext, gameState == .stageClear, !practiceMode else { return nil }
        if let rank = lastPrecisionRank {
            let requiredRank = CoachingTargetRank.normalize(lessonContext.clearConditions?.rank)
            if !EarTrainingPrecisionJudge.isClearRank(rank)
                || !CoachingTargetRank.meetsTarget(achieved: rank.rawValue, required: requiredRank) {
                if let requiredRank {
                    return isEnglishCopy
                        ? "Target rank \(requiredRank) or higher is required to clear."
                        : "クリアには目標ランク \(requiredRank) 以上が必要です。"
                }
                return isEnglishCopy
                    ? "Rank C or higher is required to clear."
                    : "クリアにはランク C 以上が必要です。"
            }
        }
        switch lessonProgressStatus {
        case .saving: return L10n.t("controls.saving", locale: locale, namespace: "game")
        case .saved: return L10n.t("earTraining.progressSaved", locale: locale, namespace: "game")
        case nil: return nil
        }
    }

    var stageTitleForLobby: String {
        stage.localizedTitle(isEnglishCopy ? .en : .ja)
    }

    var quizRulesLine: String? {
        stage.battleClearConditionText(isEnglish: isEnglishCopy)
    }

    func handleBack() { onExitCallback() }

    func setPracticeMode(_ value: Bool) {
        setPracticeModeFromLobby(value)
    }

    func setPracticeModeFromLobby(_ value: Bool) {
        deferredLoopXmlTask?.cancel()
        deferredLoopXmlTask = nil
        loopCacheSignature = nil
        loopCacheTaskRunId = nil
        practiceMode = value
        if !value {
            loopBaseSemitone = 0
            loopActiveSemitone = 0
            practiceSpeedPercent = 100
            notesBySemitone = [:]
            loopScoreXmlBySemitone = [:]
            audio.phrasePitchSemitones = 0
            audio.phrasePlaybackSpeedPercent = 100
        }
        applyDisplayMusicXml()
        if value, gameState == .idle, let baseXml = baseMusicXmlText {
            buildLoopPracticeCaches(baseXml: baseXml, runId: phraseRunId)
        }
        if gameState == .idle, !hasStartedAnyRunInCurrentPhrase {
            lobbyRenderedDisplayXml = musicXMLText
        }
        rebuildPrecisionNotes()
    }

    var lobbyPracticeModeDescription: String? {
        guard practiceMode else { return nil }
        return isEnglishCopy
            ? "Practice: loop the A-B section; optional transpose each loop."
            : "練習モード: A-B区間をループし、周ごとに移調できます。"
    }
}

extension EarTrainingPrecisionBattleController: EarTrainingPianoPlayable {
    var voicingHintsByMidi: [Int: VoicingHintState] { [:] }
}
