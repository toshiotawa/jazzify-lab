import Foundation

enum DefenseAudioRegistrationMode: String, Sendable {
    case perPhrase = "per_phrase"
    case singleSource = "single_source"
    case sharedProgression = "shared_progression"
    case sharedProgressionSeparateTracks = "shared_progression_separate_tracks"
}

enum DefenseStaffLayout: String, Sendable {
    case treble
    case grand

    func displayStaves(for clef: NotationInstrumentClef) -> [Int] {
        if let staff = clef.singleStaffNumber {
            return [staff]
        }
        return self == .grand ? [1, 2] : [1]
    }
}

/// When player slash fires: each correct pitch (`.note`) or chord/measure complete (`.measure`).
enum DefenseAttackTrigger: String, Sendable {
    case note
    case measure
}

struct DefensePhraseDefinition: Sendable, Equatable, Identifiable {
    let id: String
    let orderIndex: Int
    let title: String
    let audioUrl: String
    let loopStartMeasure: Int?
    let loopEndMeasure: Int?
    let keyFifths: Int?
    let requiredCompletionCount: Int?
    let chords: [SurvivalPhraseChord]
}

struct DefenseVoicingDrill: Decodable, Sendable, Equatable {
    enum Mode: String, Decodable, Sendable { case chords, keys }
    let mode: Mode
    let rounds: Int
    let keys: [String]?
}

enum DefenseAnswerLayout: String, Decodable, Sendable, Equatable {
    case horizontalOrdered = "horizontal_ordered"
    case horizontalUnordered = "horizontal_unordered"
}

struct DefenseQuestionDrill: Decodable, Sendable, Equatable {
    enum Mode: String, Decodable, Sendable { case tension, authored }
    enum Degree: String, Decodable, Sendable, Hashable {
        case flatNine = "b9", nine = "9", sharpNine = "#9", eleven = "11"
        case sharpEleven = "#11", flatThirteen = "b13", thirteen = "13"

        var semitones: Int {
            switch self {
            case .flatNine: 1
            case .nine: 2
            case .sharpNine: 3
            case .eleven: 5
            case .sharpEleven: 6
            case .flatThirteen: 8
            case .thirteen: 9
            }
        }
    }

    let mode: Mode
    let roots: [String]?
    let degrees: [Degree]?
    let targetKOs: Int
    let sampleSize: Int?

    private enum CodingKeys: String, CodingKey {
        case mode, roots, degrees
        case targetKOs = "target_kos"
        case sampleSize = "sample_size"
    }
}

struct DefenseStageDefinition: Sendable, Equatable, Identifiable {
    let id: String
    let slug: String
    let stageNumber: Int
    let title: String
    let titleEn: String
    let i18n: L10n.LocalizedI18nMap?
    let bpm: Double
    let beatsPerBar: Int
    let audioRegistrationMode: DefenseAudioRegistrationMode
    let audioUrl: String?
    let melodyAudioUrl: String?
    let progressionBars: Int?
    let phraseBars: Int
    let audioLoopBars: Int?
    let callResponseBars: Int?
    let callResponseResponseBars: Int?
    let callResponseLaps: Int?
    let staffLayout: DefenseStaffLayout
    let attackTrigger: DefenseAttackTrigger
    let keyFifths: Int
    let requiredCompletionCount: Int
    let difficultyLevel: Int
    let surviveSeconds: Int
    let playerHp: Int
    let productionStaffHintMode: String
    let productionKeyboardHintMode: String
    let playStyle: DefensePlayStyle
    let voicingKeyMode: DefenseVoicingKeyMode?
    let voicingLowestKey: String?
    let voicingStartKey: String?
    let voicingMinLowestNote: String?
    let playRootOnChordChange: Bool
    let voicingDrill: DefenseVoicingDrill?
    let questionDrill: DefenseQuestionDrill?
    let answerLayout: DefenseAnswerLayout?
    let phrases: [DefensePhraseDefinition]
    let progressionChords: [DefenseStageProgressionChord]

    /// Database-loaded generated questions have already passed validation and need no authored rows.
    var hasPlayableQuestions: Bool { !phrases.isEmpty || questionDrill?.mode == .tension }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    init(
        id: String,
        slug: String,
        stageNumber: Int,
        title: String,
        titleEn: String,
        i18n: L10n.LocalizedI18nMap? = nil,
        bpm: Double,
        beatsPerBar: Int,
        audioRegistrationMode: DefenseAudioRegistrationMode,
        audioUrl: String?,
        melodyAudioUrl: String?,
        progressionBars: Int?,
        phraseBars: Int,
        audioLoopBars: Int? = nil,
        callResponseBars: Int? = nil,
        callResponseResponseBars: Int? = nil,
        callResponseLaps: Int? = nil,
        staffLayout: DefenseStaffLayout,
        attackTrigger: DefenseAttackTrigger,
        keyFifths: Int,
        requiredCompletionCount: Int,
        difficultyLevel: Int,
        surviveSeconds: Int,
        playerHp: Int,
        productionStaffHintMode: String,
        productionKeyboardHintMode: String,
        playStyle: DefensePlayStyle,
        voicingKeyMode: DefenseVoicingKeyMode?,
        voicingLowestKey: String?,
        voicingStartKey: String?,
        voicingMinLowestNote: String?,
        playRootOnChordChange: Bool,
        phrases: [DefensePhraseDefinition],
        progressionChords: [DefenseStageProgressionChord],
        voicingDrill: DefenseVoicingDrill? = nil,
        questionDrill: DefenseQuestionDrill? = nil,
        answerLayout: DefenseAnswerLayout? = nil
    ) {
        self.id = id
        self.slug = slug
        self.stageNumber = stageNumber
        self.title = title
        self.titleEn = titleEn
        self.i18n = i18n
        self.bpm = bpm
        self.beatsPerBar = beatsPerBar
        self.audioRegistrationMode = audioRegistrationMode
        self.audioUrl = audioUrl
        self.melodyAudioUrl = melodyAudioUrl
        self.progressionBars = progressionBars
        self.phraseBars = phraseBars
        self.audioLoopBars = audioLoopBars
        self.callResponseBars = callResponseBars
        self.callResponseResponseBars = callResponseResponseBars
        self.callResponseLaps = callResponseLaps
        self.staffLayout = staffLayout
        self.attackTrigger = attackTrigger
        self.keyFifths = keyFifths
        self.requiredCompletionCount = requiredCompletionCount
        self.difficultyLevel = difficultyLevel
        self.surviveSeconds = surviveSeconds
        self.playerHp = playerHp
        self.productionStaffHintMode = productionStaffHintMode
        self.productionKeyboardHintMode = productionKeyboardHintMode
        self.playStyle = playStyle
        self.voicingKeyMode = voicingKeyMode
        self.voicingLowestKey = voicingLowestKey
        self.voicingStartKey = voicingStartKey
        self.voicingMinLowestNote = voicingMinLowestNote
        self.playRootOnChordChange = playRootOnChordChange
        self.voicingDrill = voicingDrill
        self.questionDrill = questionDrill
        self.answerLayout = answerLayout
        self.phrases = phrases
        self.progressionChords = progressionChords
    }
}

struct DefenseDifficultyDefinition: Sendable, Equatable {
    let level: Int
    let enemyHp: Int
    let spawnIntervalSec: Double
    let maxEnemies: Int
    let enemySpeedPxPerSec: Double
    let enemyDamage: Int
    let attackIntervalSec: Double
    let attackRangePx: Double
}

enum DefenseEnemyType: String, Sendable, CaseIterable {
    case slime, bat, goblin, skeleton, ghost, mushroom, wolf, golem, mimic, dragon
}

struct DefenseEnemyState: Identifiable, Sendable {
    let id: UUID
    var isActive: Bool
    var type: DefenseEnemyType
    var x: CGFloat
    var y: CGFloat
    var hp: Int
    var maxHp: Int
    var speedPxPerSec: Double
    var damage: Int
    var attackIntervalSec: Double
    var attackRangePx: Double
    var knockbackMult: Double
    var knockbackVx: CGFloat
    /// Attack cycle start time (seconds); 0 = never attacked.
    var lastAttackAt: TimeInterval
    var isMoving: Bool
    var attackHitPending: Bool
    /// Elapsed seconds when hit flash started; -1 when inactive.
    var hitFlashAt: TimeInterval
    let slotIndex: Int
}

struct DefenseDamagePopupState: Sendable {
    var targetType: DefenseEnemyType = .slime
    var isActive: Bool = false
    var x: CGFloat = 0
    var y: CGFloat = 0
    var value: Int = 0
    var spawnedAt: TimeInterval = 0
}

struct DefenseFireballState: Sendable {
    var isActive: Bool = false
    var x: CGFloat = 0
    var y: CGFloat = 0
    var hitSlotMask: Int = 0
}

enum DefenseGameResult: Equatable {
    case playing
    case clear
    case gameOver
}

struct DefenseTutorialOptions: Equatable, Sendable {
    let key: String
    let enemyAttackEnabled: Bool
    let timedClearEnabled: Bool
    let autoAdvancePhrase: Bool
    let initialSpGauge: Int
    let maxEnemies: Int

    static let inputSetupV1 = DefenseTutorialOptions(
        key: DefenseTutorialConstants.key,
        enemyAttackEnabled: false,
        timedClearEnabled: false,
        autoAdvancePhrase: false,
        initialSpGauge: 4,
        maxEnemies: 2
    )
}

struct DefenseRuntimeState: Sendable {
    var elapsedSec: TimeInterval = 0
    var playerHp: Int
    var playerMaxHp: Int
    var surviveSeconds: TimeInterval
    var practiceMode: Bool
    var weakReviewMode: Bool = false
    var tutorial: DefenseTutorialOptions?
    var attackTrigger: DefenseAttackTrigger
    var result: DefenseGameResult = .playing
    var enemiesDefeated: Int = 0
    var targetEnemiesDefeated: Int = 0
    var coverageClearOnly: Bool = false
    var callResponseActive: Bool = false
    var endlessPromptEnabled: Bool = false
    var awaitingEndlessChoice: Bool = false
    var endlessMode: Bool = false
    var endlessElapsedSec: TimeInterval = 0
    var endlessSpeedMult: Double = 1
    var endlessSpawnMult: Double = 1
    var endlessHpMult: Double = 1
    var spawnTimerSec: TimeInterval = 0
    var nextEnemyIndex: Int = 0
    var waveIndex: Int = 0
    var waveSpawnCount: Int = 0
    var waveStartedAt: TimeInterval = DefenseEnemyConfig.noWaveStart
    var enemies: [DefenseEnemyState]
    var impactAt: TimeInterval = DefenseEnemyConfig.noImpact
    var impactX: CGFloat = 80
    var impactY: CGFloat = 300
    var slashAt: TimeInterval = DefenseEnemyConfig.noSlash
    var slashFromX: CGFloat = 80
    var slashToX: CGFloat = 80
    var slashTargetType: DefenseEnemyType = .slime
    var slashY: CGFloat = 300
    var guardPoseUntilSec: TimeInterval = 0
    var skillPoseStartSec: TimeInterval = DefenseEnemyConfig.noSkillPose
    var fireballSpawnAtSec: TimeInterval = DefenseEnemyConfig.noPendingFireball
    var spGauge: Int = 0
    var damagePopups: [DefenseDamagePopupState]
    var nextPopupIndex: Int = 0
    var fireballs: [DefenseFireballState]
    var enemyBehavior: DefenseEnemyBehavior = .approach
    var callResponseCue: DefenseCallResponseCue?
    var danceBeatPhase: Double = 0
    let playerX: CGFloat = 80
    let playerY: CGFloat = 300

    init(
        playerHp: Int,
        surviveSeconds: TimeInterval,
        maxEnemies: Int,
        practiceMode: Bool = false,
        tutorial: DefenseTutorialOptions? = nil,
        attackTrigger: DefenseAttackTrigger = .note,
        initialSpGauge: Int = 0,
        weakReviewMode: Bool = false
    ) {
        self.playerHp = playerHp
        self.playerMaxHp = playerHp
        self.surviveSeconds = surviveSeconds
        self.practiceMode = practiceMode
        self.weakReviewMode = weakReviewMode
        self.tutorial = tutorial
        self.attackTrigger = attackTrigger
        self.spGauge = initialSpGauge
        self.waveStartedAt = (practiceMode || weakReviewMode) ? DefenseEnemyConfig.noWaveStart : 0
        self.damagePopups = Array(repeating: DefenseDamagePopupState(), count: DefenseEnemyConfig.damagePopupPoolSize)
        self.fireballs = Array(repeating: DefenseFireballState(), count: DefenseEnemyConfig.fireballPoolSize)
        self.enemies = (0..<maxEnemies).map { index in
            DefenseEnemyState(
                id: UUID(),
                isActive: false,
                type: .slime,
                x: 760,
                y: 300,
                hp: 1,
                maxHp: 1,
                speedPxPerSec: 40,
                damage: 1,
                attackIntervalSec: 3,
                attackRangePx: 48,
                knockbackMult: 1,
                knockbackVx: 0,
                lastAttackAt: 0,
                isMoving: false,
                attackHitPending: false,
                hitFlashAt: DefenseEnemyConfig.noHitFlash,
                slotIndex: index
            )
        }
    }
}

struct DefensePhraseJudgeState: Equatable {
    var phraseIndex: Int
    var chordIndex: Int
    var targetStepIndex: Int
    var correctNoteIndices: Set<Int>
    var revealedNoteIndices: Set<Int>
    var completionCount: Int
    var pendingSwitch: Bool
    var lastAcceptedPitchClass: Int?
    let phrases: [DefensePhraseDefinition]
}

enum DefenseRunMode {
    case practice
    case performance
}

enum DefenseGamePhase: Equatable {
    case ready
    case loading
    case loadError
    case countdown
    case playing
}

enum DefenseStartCountdown {
    static let durationSec: TimeInterval = 2.1
    static let firstStepSec: TimeInterval = 1.1
    static let secondStepSec: TimeInterval = 1.0

    static func displaySec(remaining: TimeInterval) -> Int {
        guard remaining > 0 else { return 0 }
        return min(2, Int(ceil(remaining)))
    }
}
