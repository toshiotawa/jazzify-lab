import Foundation
import Combine

// MARK: - SpriteKit 橋渡し

/// `EarTrainingBattleController` / `EarTrainingChordVoicingBattleController` が SpriteKit シーンへ接続するための最小 API。
@MainActor
protocol EarTrainingBattleSceneDriving: AnyObject {
    func attachScene(_ scene: EarTrainingBattleSceneHandle)
    func detachScene()
    func handleEffectImpact(effectId: Int)
}

// MARK: - ピアノ入力

/// 耳コピ用ピアノオーバーレイからの MIDI 入力を受け取る。
@MainActor
protocol EarTrainingPianoPlayable: ObservableObject {
    var midiHeldKeys: Set<Int> { get }
    /// 耳コピヴォイシング練習モード時の鍵盤ヒント。MIDI → 状態。
    /// 表示が不要なモードでは空辞書を返してよい。
    var voicingHintsByMidi: [Int: VoicingHintState] { get }
    /// OSMD バトル専用。距離別ヒントを表示するときだけ非 nil。
    var voicingHintIntensitiesByMidi: [Int: VoicingHintIntensity]? { get }
    /// OSMD バトル専用。MusicXML 由来の鍵盤スクロールアンカー。他モードは nil。
    var keyboardScrollAnchorMidi: Int? { get }

    func handleNoteOn(midi: Int, velocity: Int, playAudio: Bool)
    func handleNoteOff(midi: Int, playAudio: Bool)
}

extension EarTrainingPianoPlayable {
    var voicingHintIntensitiesByMidi: [Int: VoicingHintIntensity]? { nil }
    var keyboardScrollAnchorMidi: Int? { nil }
}

// MARK: - ロビー / 結果オーバーレイ

/// `EarTrainingResultView` が単音／コードヴォイシングの両方で使う表示用 API。
@MainActor
protocol EarTrainingLobbyPresentable: ObservableObject {
    var showLobbyControls: Bool { get }
    var gameState: EarTrainingGameState { get }
    var resultState: EarTrainingResultState? { get }
    var lastRank: EarTrainingRank? { get }
    var resultRankLine: String? { get }
    var statusText: String { get }
    var startButtonLabel: String { get }
    var startButtonDisabled: Bool { get }
    var practiceMode: Bool { get }
    var canChangePracticeMode: Bool { get }
    var lessonProgressText: String? { get }
    var lessonProgressStatus: EarTrainingLessonProgressStatus? { get }
    var hudLabels: EarTrainingBattleHudLabels { get }
    var stageTitleForLobby: String { get }
    var isEnglishCopy: Bool { get }
    /// コードクイズ: ロビーモーダルに常時表示するルール文（他モードは nil）
    var quizRulesLine: String? { get }
    /// 練習モード選択時の説明文（精密モードループ練習など）
    var lobbyPracticeModeDescription: String? { get }

    func startBattle()
    func handleBack()
    func setPracticeMode(_ value: Bool)
}

extension EarTrainingLobbyPresentable {
    var startButtonDisabled: Bool { false }

    /// ロビーのモード切替（左）。バトル系は `battleMode`、精密モードは `本番` / Performance。
    var lobbyNonPracticeModeLabel: String { hudLabels.battleMode }

    /// ロビーのモード切替（右）。通常は `練習` / Practice。
    var lobbyPracticeModeLabel: String { hudLabels.practiceMode }

    var lobbyPracticeModeDescription: String? { nil }
}
