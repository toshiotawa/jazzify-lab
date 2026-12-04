import Foundation
import CoreGraphics

/// Web 版 `EarTrainingGameState` + 練習 transport 用 `paused`（Web は `'paused'` 拡張）。
enum EarTrainingGameState: String, Sendable {
    case idle
    case countIn
    case playingPhrase
    case paused
    case phraseComplete
    case phraseFail
    case transitionToNextPhrase
    case stageClear
    case gameOver
}

/// Web 版 `EarTrainingRank` と一致。
enum EarTrainingRank: String, Sendable {
    case perfect = "Perfect"
    case great = "Great"
    case good = "Good"
    case fail = "Fail"
}

/// SpriteKit シーンへ通知するエフェクト種別。Web `EarTrainingBattleEffectKind` と同義。
enum EarTrainingBattleEffectKind: String, Sendable {
    case correct
    case miss
    case complete
    case fail
    case voicingCast
    case quotaReached
    case osmdHammer
    case osmdHammerReflect
    case osmdApproachCircle
    case osmdApproachCircleBurst
    case osmdApproachCircleDismiss
    case clearParryVisualSlow
    case osmdMeteor
    case pairComplete
}

/// Web `EarTrainingBattleEffectCommand` と同等。
/// originPoint はシーン (SKScene) 座標。コード名→自キャラ間のエネルギー演出の起点に利用。
struct EarTrainingBattleEffectCommand: Sendable, Equatable {
    let id: Int
    let kind: EarTrainingBattleEffectKind
    let label: String?
    let damage: Int?
    let phraseNoteCount: Int?
    let originPoint: CGPoint?
    let relatedEffectId: Int?
    let travelDurationSec: Double?
    let precise: Bool
    /// 小節最終音符: 最初からフィニッシュモーション（連続パリィでもキャンセルしない）
    let parryFinishOnly: Bool
    /// OSMD: OSU! アプローチ円の wall-clock 基準タイムスタンプ（ms）
    let approachStartMs: Double?
    let judgedMs: Double?
    /// OSMD: パリィヒット時の phrase タイムライン秒
    let hitPhraseTimeSec: Double?
    let effectiveBpm: Double?
    let isSwing: Bool?
    let nextTargetPhraseTimeSec: Double?
    let extendParryVisualSlow: Bool
    let clearParryVisualSlow: Bool
    let visualSlowSustainMs: Double?
    let osuCircleLayoutIndex: Int?
    let osuCircleNoteLabels: [String]?
    let osuCircleColorIndex: Int?

    init(
        id: Int,
        kind: EarTrainingBattleEffectKind,
        label: String? = nil,
        damage: Int? = nil,
        phraseNoteCount: Int? = nil,
        originPoint: CGPoint? = nil,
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
    ) {
        self.id = id
        self.kind = kind
        self.label = label
        self.damage = damage
        self.phraseNoteCount = phraseNoteCount
        self.originPoint = originPoint
        self.relatedEffectId = relatedEffectId
        self.travelDurationSec = travelDurationSec
        self.precise = precise
        self.parryFinishOnly = parryFinishOnly
        self.approachStartMs = approachStartMs
        self.judgedMs = judgedMs
        self.hitPhraseTimeSec = hitPhraseTimeSec
        self.effectiveBpm = effectiveBpm
        self.isSwing = isSwing
        self.nextTargetPhraseTimeSec = nextTargetPhraseTimeSec
        self.extendParryVisualSlow = extendParryVisualSlow
        self.clearParryVisualSlow = clearParryVisualSlow
        self.visualSlowSustainMs = visualSlowSustainMs
        self.osuCircleLayoutIndex = osuCircleLayoutIndex
        self.osuCircleNoteLabels = osuCircleNoteLabels
        self.osuCircleColorIndex = osuCircleColorIndex
    }
}

/// Web `EarTrainingBattleHudLabels` と同等。
struct EarTrainingBattleHudLabels: Sendable, Equatable {
    let settings: String
    let backShort: String
    let practiceBadge: String
    let battleMode: String
    let practiceMode: String
    let lobbyBack: String
    let resultWin: String
    let resultLose: String
    let resultTimeOver: String

    static func make(isEnglish: Bool) -> EarTrainingBattleHudLabels {
        if isEnglish {
            return EarTrainingBattleHudLabels(
                settings: "Settings",
                backShort: "Back",
                practiceBadge: "Practice",
                battleMode: "Battle",
                practiceMode: "Practice",
                lobbyBack: "Back",
                resultWin: "You win",
                resultLose: "You lose",
                resultTimeOver: "Time over"
            )
        }
        return EarTrainingBattleHudLabels(
            settings: "設定",
            backShort: "戻る",
            practiceBadge: "練習",
            battleMode: "バトル",
            practiceMode: "練習",
            lobbyBack: "戻る",
            resultWin: "勝利",
            resultLose: "敗北",
            resultTimeOver: "タイムオーバー"
        )
    }
}

/// 試行中フレーズの状態。Web `EarTrainingPhraseAttempt` と同等。
struct EarTrainingPhraseAttempt: Sendable, Equatable {
    let phraseId: UUID
    var currentNoteIndex: Int
    var revealedNotes: [String]
    var missedNoteCounts: [Int: Int]
    let startedAtAudioTime: Double
    var completed: Bool
    var failed: Bool
}

/// 採点・ダメージ計算用の設定値。Web `EarTrainingDamageConfig` と同等。
struct EarTrainingDamageConfig: Sendable, Equatable {
    let perCorrectNote: Int
    let good: Int
    let great: Int
    let perfect: Int
    let miss: Int
    let fail: Int

    static let zero = EarTrainingDamageConfig(perCorrectNote: 0, good: 0, great: 0, perfect: 0, miss: 0, fail: 0)
}

/// 採点ランクのしきい値。Web `EarTrainingRankRule` と同等。
struct EarTrainingRankRule: Sendable, Equatable {
    let perfectMaxMisses: Int
    let greatMaxMisses: Int
}

/// HUD やシーンに渡す表示用コードチップ。Web `EarTrainingBattleChordView` と同等。
struct EarTrainingChordChip: Identifiable, Sendable, Equatable {
    let id: UUID
    let name: String
    let active: Bool
}

/// バトル UI の判定結果状態。Web の `resultState` と一致。
enum EarTrainingResultState: Sendable, Equatable {
    case win
    case lose
    case timeOver
}

/// レッスン進捗保存テキスト。
enum EarTrainingLessonProgressStatus: Sendable, Equatable {
    case saving
    case saved
}

/// SpriteKit シーンへ渡すスナップショット。Web `EarTrainingBattleSnapshot` と同義（HUD/結果は SwiftUI 側で描画するため必要最小限）。
struct EarTrainingBattleSceneSnapshot: Sendable, Equatable {
    let gameState: EarTrainingGameState
    let stageId: UUID
    let stageTitle: String
    let phraseIndex: Int
    let phraseRunId: Int
    /// フレーズ紹介テキストの再フェード制御用（コードクイズは正解のたびに phraseRunId が変わるため分離）
    let phraseIntroSeq: Int
    /// コードクイズ開始バナーなど、イントロを大きく長く表示する
    let phraseIntroEmphasis: Bool
    let totalPhrases: Int
    let phraseIntroLine: String
    let demoLoopActive: Bool
    let playerAvatarName: String
    let enemyAvatarName: String
    let enemyAvatarFlipX: Bool
    let fixedCharacterPositions: Bool
    let showLobbyControls: Bool
    let isEnglishCopy: Bool
}

/// レッスン起動コンテキスト。
struct EarTrainingLessonContext: Sendable {
    let lessonId: UUID
    let lessonSongId: UUID
    let clearConditions: LessonClearConditions?
    /// レッスン課題の `survival_lesson_overrides.bgmUrl`（コードクイズ BGM 上書き。未設定時は従来どおり）。
    let bgmUrl: String?
    let target: AssignmentClearTarget

    init(
        lessonId: UUID,
        lessonSongId: UUID,
        clearConditions: LessonClearConditions?,
        bgmUrl: String?,
        target: AssignmentClearTarget? = nil
    ) {
        self.lessonId = lessonId
        self.lessonSongId = lessonSongId
        self.clearConditions = clearConditions
        self.bgmUrl = bgmUrl
        self.target = target ?? .lesson(lessonId: lessonId, lessonSongId: lessonSongId)
    }
}
