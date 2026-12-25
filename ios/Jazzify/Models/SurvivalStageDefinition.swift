import Foundation

/// サバイバルモード「魔王城降下」ステージ定義（Web 版 `SurvivalStageDefinitions.ts` と同一仕様）
/// - 21 コードタイプブロック × 5 ステージ + 5 Mixed = 110 ステージ
/// - 各ブロックは 5 つのルートパターン（CDE / FGAB / #系 / ♭系 / 全鍵盤）を順に並べる
/// - Mixed ステージは難易度グループ末尾のブロックに 1 つ追加される
/// ステージのタイプ。Web 版 `StageType` と同義。
enum SurvivalStageType: String, Codable, Sendable {
    case random
    case progression
    case phrases
}

/// Survival play fork. Web `SurvivalPlayMode` と同義。
enum SurvivalPlayMode: String, Codable, Sendable, Hashable {
    case survival
    case codeRun = "code_run"
}

/// マップ種別。Web 版 `SurvivalMapCategory` と同義。
/// - basic: 既存の 110 ステージのコードタイプ別マップ
/// - songs: 曲ベースのステージ群（追加予定 / 現在は basic stage 1 のモック 1 件のみ）
enum SurvivalMapCategory: String, Codable, Sendable, CaseIterable, Hashable {
    case basic
    case songs
    case phrases
    case lesson

    static let `default`: SurvivalMapCategory = .basic

    /// 降下マップ UI に載せるカテゴリ（`lesson` はレッスン専用ステージ用ネームスペース）
    static let descentDisplayCategories: [SurvivalMapCategory] = [.basic, .songs, .phrases]

    /// Web `resolveLessonSurvivalMapCategory` と同義。`lesson_songs.survival_map_category` / URL の正規化。
    static func resolveLessonMapCategory(_ raw: String?) -> SurvivalMapCategory {
        let v = raw?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        switch v {
        case "basic", "songs", "phrases", "lesson":
            return SurvivalMapCategory(rawValue: v) ?? .default
        default:
            return .default
        }
    }
}

/// レッスン課題からサバイバルを起動するときのコンテキスト。
struct SurvivalLessonContext: Sendable {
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

enum SurvivalDifficulty: String, Codable, Sendable, CaseIterable {
    case easy
    case normal
    case hard
    case extreme

    func displayName(_ locale: AppLocale) -> String {
        switch self {
        case .easy:
            return L10n.t("survival.diffEasy", locale: locale, namespace: "game")
        case .normal:
            return L10n.t("survival.diffNormal", locale: locale, namespace: "game")
        case .hard:
            return L10n.t("survival.diffHard", locale: locale, namespace: "game")
        case .extreme:
            return L10n.t("survival.diffExtreme", locale: locale, namespace: "game")
        }
    }
}

/// ルートパターン (Web 側と同一)
enum SurvivalRootPattern: String, Sendable {
    case cde
    case fgab
    case sharp
    case flat
    case all

    static let displayOrder: [SurvivalRootPattern] = [.cde, .fgab, .sharp, .flat, .all]

    /// DB の `root_pattern` 値からの安全初期化（Progression 用に NULL/未知を許容）
    init?(dbValue: String?) {
        guard let raw = dbValue?.lowercased(), !raw.isEmpty else { return nil }
        self.init(rawValue: raw)
    }

    var roots: [String] {
        switch self {
        case .cde:
            return ["C", "D", "E"]
        case .fgab:
            return ["F", "G", "A", "B"]
        case .sharp:
            return ["C#", "D#", "F#", "G#", "A#"]
        case .flat:
            return ["Db", "Eb", "Gb", "Ab", "Bb"]
        case .all:
            return [
                "C", "C#", "Db", "D", "D#", "Eb", "E",
                "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"
            ]
        }
    }

    var nameJa: String {
        switch self {
        case .cde: return "CDE"
        case .fgab: return "FGAB"
        case .sharp: return "#系のみ"
        case .flat: return "♭系のみ"
        case .all: return "白鍵黒鍵全て"
        }
    }

    var nameEn: String {
        switch self {
        case .cde: return "CDE"
        case .fgab: return "FGAB"
        case .sharp: return "Sharps"
        case .flat: return "Flats"
        case .all: return "All Keys"
        }
    }
}

/// ブロックキーは Supabase `survival_stage_blocks.block_key` の値そのまま。
/// クライアント側で固定列挙はせず、DB に追加された任意のキーを受け入れる。
struct SurvivalBlockKey: RawRepresentable, Hashable, Sendable, ExpressibleByStringLiteral {
    let rawValue: String

    init(rawValue: String) {
        self.rawValue = rawValue
    }

    init(stringLiteral value: String) {
        self.rawValue = value
    }
}

/// ブロック並び順 (blockIndex) からボス A→B→C をローテーションするヘルパー。
/// `SurvivalBossType` 自体の宣言は `SurvivalBossEngine.swift` 側にある。
extension SurvivalBossType {
    static func forBlockIndex(_ index: Int) -> SurvivalBossType {
        let mod = ((index % 3) + 3) % 3
        switch mod {
        case 0: return .A
        case 1: return .B
        default: return .C
        }
    }
}

/// Progression ステージで出題する 1 コード分のエントリ。
/// `survival_stages.chord_progression` JSONB の各要素に対応する。
public struct SurvivalChordProgressionEntry: Codable, Sendable, Hashable {
    public let name: String
    public let voicing: [Int]
    /// Web / DB と同様の事前計算綴り（`voicing` と同じ長さ）。
    public let voicingNames: [String]?
    /// MusicXML の fifths と同じ -7…7。
    public let keyFifths: Int?
    /// 並びが `voicing` と対応するとき、コードヴォイシングごとの楽譜行（1=ト音／2=ヘ音）。
    public let voicingStaves: [Int]?

    enum CodingKeys: String, CodingKey {
        case name
        case voicing
        case voicingNames = "voicing_names"
        case keyFifths = "key_fifths"
        case voicingStaves = "voicing_staves"
    }

    public init(
        name: String,
        voicing: [Int],
        voicingNames: [String]? = nil,
        keyFifths: Int? = nil,
        voicingStaves: [Int]? = nil
    ) {
        self.name = name
        self.voicing = voicing
        self.voicingNames = voicingNames
        self.keyFifths = keyFifths
        self.voicingStaves = voicingStaves
    }
}

/// `survival_stages` テーブルの 1 行をデコードするための型。
/// Web 版 `fetchAllStages()` が読み取るのと同じ列セット。
struct SurvivalStageRow: Decodable, Sendable {
    /// `map_category` カラム。NULL/未設定時は `.basic` 扱い。
    let map_category: String?
    let stage_number: Int
    let stage_type: String
    let play_mode: String?
    let name: String
    let name_en: String
    let difficulty: String
    let chord_suffix: String?
    let chord_display_name: String?
    let chord_display_name_en: String?
    let root_pattern: String?
    let root_pattern_name: String?
    let root_pattern_name_en: String?
    let block_key: String
    let is_mixed_stage: Bool?
    let mixed_group_key: String?
    /// DB `lesson_only`。レッスン専用等のフラグ。カタログには含め、降下マップ UI は `.lesson` カテゴリ等で非表示。
    let lesson_only: Bool?
    /// DB `grand_staff_mode`。大譜表モード。
    let grand_staff_mode: Bool?
    /// Progression 用コード進行（`[{"name": "FM7", "voicing": [65, 69, 72, 76]}, ...]`）
    let chord_progression: [SurvivalChordProgressionEntry]?
    let production_staff_hint_mode: String?
    let production_keyboard_hint_mode: String?
    let hide_chord_names_in_battle: Bool?
    let run_map_id: String?
    let auto_run_map_id: String?
    let run_time_limit_sec: Int?
    let run_dialogue_script: SurvivalRunDialogueScript?
    let i18n: L10n.LocalizedI18nMap?

    private enum CodingKeys: String, CodingKey {
        case map_category, stage_number, stage_type, play_mode, name, name_en, difficulty
        case chord_suffix, chord_display_name, chord_display_name_en
        case root_pattern, root_pattern_name, root_pattern_name_en
        case block_key, is_mixed_stage, mixed_group_key, lesson_only, grand_staff_mode
        case chord_progression, production_staff_hint_mode, production_keyboard_hint_mode
        case hide_chord_names_in_battle, run_map_id, auto_run_map_id
        case run_time_limit_sec, run_dialogue_script, i18n
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        map_category = try c.decodeIfPresent(String.self, forKey: .map_category)
        stage_number = try c.decode(Int.self, forKey: .stage_number)
        stage_type = try c.decode(String.self, forKey: .stage_type)
        play_mode = try c.decodeIfPresent(String.self, forKey: .play_mode)
        name = try c.decode(String.self, forKey: .name)
        name_en = try c.decode(String.self, forKey: .name_en)
        difficulty = try c.decode(String.self, forKey: .difficulty)
        chord_suffix = try c.decodeIfPresent(String.self, forKey: .chord_suffix)
        chord_display_name = try c.decodeIfPresent(String.self, forKey: .chord_display_name)
        chord_display_name_en = try c.decodeIfPresent(String.self, forKey: .chord_display_name_en)
        root_pattern = try c.decodeIfPresent(String.self, forKey: .root_pattern)
        root_pattern_name = try c.decodeIfPresent(String.self, forKey: .root_pattern_name)
        root_pattern_name_en = try c.decodeIfPresent(String.self, forKey: .root_pattern_name_en)
        block_key = try c.decode(String.self, forKey: .block_key)
        is_mixed_stage = try c.decodeIfPresent(Bool.self, forKey: .is_mixed_stage)
        mixed_group_key = try c.decodeIfPresent(String.self, forKey: .mixed_group_key)
        lesson_only = try c.decodeIfPresent(Bool.self, forKey: .lesson_only)
        grand_staff_mode = try c.decodeIfPresent(Bool.self, forKey: .grand_staff_mode)
        chord_progression = try c.decodeIfPresent([SurvivalChordProgressionEntry].self, forKey: .chord_progression)
        production_staff_hint_mode = try c.decodeIfPresent(String.self, forKey: .production_staff_hint_mode)
        production_keyboard_hint_mode = try c.decodeIfPresent(String.self, forKey: .production_keyboard_hint_mode)
        hide_chord_names_in_battle = try c.decodeIfPresent(Bool.self, forKey: .hide_chord_names_in_battle)
        run_map_id = try c.decodeIfPresent(String.self, forKey: .run_map_id)
        auto_run_map_id = try c.decodeIfPresent(String.self, forKey: .auto_run_map_id)
        run_time_limit_sec = try c.decodeIfPresent(Int.self, forKey: .run_time_limit_sec)
        run_dialogue_script = try c.decodeIfPresent(SurvivalRunDialogueScript.self, forKey: .run_dialogue_script)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
    }
}

struct SurvivalRunDialogueScript: Codable, Sendable, Hashable {
    let lines: [SurvivalRunDialogueLine]
}

struct SurvivalRunDialogueLine: Codable, Sendable, Hashable {
    let atSeconds: TimeInterval
    let speaker: String?
    let text: String
    let textEn: String?
    let durationSeconds: TimeInterval?

    enum CodingKeys: String, CodingKey {
        case atSeconds = "at_seconds"
        case atSecondsCamel = "atSeconds"
        case speaker
        case text
        case textEn = "text_en"
        case textEnCamel = "textEn"
        case durationSeconds = "duration_seconds"
        case durationSecondsCamel = "durationSeconds"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        let at = try c.decodeIfPresent(TimeInterval.self, forKey: .atSeconds)
            ?? c.decodeIfPresent(TimeInterval.self, forKey: .atSecondsCamel)
            ?? 0
        atSeconds = max(0, at)
        speaker = try c.decodeIfPresent(String.self, forKey: .speaker)
        text = (try c.decodeIfPresent(String.self, forKey: .text)) ?? ""
        textEn = try c.decodeIfPresent(String.self, forKey: .textEn)
            ?? c.decodeIfPresent(String.self, forKey: .textEnCamel)
        durationSeconds = try c.decodeIfPresent(TimeInterval.self, forKey: .durationSeconds)
            ?? c.decodeIfPresent(TimeInterval.self, forKey: .durationSecondsCamel)
    }

    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(atSeconds, forKey: .atSeconds)
        try c.encodeIfPresent(speaker, forKey: .speaker)
        try c.encode(text, forKey: .text)
        try c.encodeIfPresent(textEn, forKey: .textEn)
        try c.encodeIfPresent(durationSeconds, forKey: .durationSeconds)
    }
}

/// `survival_stage_blocks` テーブル 1 行。降下マップのブロックヘッダー表示名と並び順。
struct SurvivalStageBlockRow: Decodable, Sendable {
    let map_category: String
    let block_key: String
    let label: String
    let label_en: String
    let sort_order: Int?
    let player_max_hp: Int?
    let kill_quota: Int?
    let boss_max_hp: Int?
    let i18n: L10n.LocalizedI18nMap?

    private enum CodingKeys: String, CodingKey {
        case map_category, block_key, label, label_en, sort_order
        case player_max_hp, kill_quota, boss_max_hp, i18n
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        map_category = try c.decode(String.self, forKey: .map_category)
        block_key = try c.decode(String.self, forKey: .block_key)
        label = try c.decode(String.self, forKey: .label)
        label_en = try c.decode(String.self, forKey: .label_en)
        sort_order = try c.decodeIfPresent(Int.self, forKey: .sort_order)
        player_max_hp = try c.decodeIfPresent(Int.self, forKey: .player_max_hp)
        kill_quota = try c.decodeIfPresent(Int.self, forKey: .kill_quota)
        boss_max_hp = try c.decodeIfPresent(Int.self, forKey: .boss_max_hp)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
    }
}

/// `survival_composite_phrase_stages` 1 行（Web の composite stage fetch と同列）。
struct SurvivalCompositePhraseStageRow: Decodable, Sendable {
    let id: String
    let map_category: String
    let stage_number: Int
    let boss_type: String
    let key_fifths: Int
    let bgm_url: String?
}

/// `survival_composite_phrase_sources` 1 行。
struct SurvivalCompositePhraseSourceRow: Decodable, Sendable {
    let composite_id: String
    let source_stage_number: Int
    let sort_order: Int
}

struct SurvivalStageDefinition: Identifiable, Sendable, Hashable {
    /// 所属マップ。Basic / Songs を分離する。
    let mapCategory: SurvivalMapCategory
    let stageNumber: Int
    let stageType: SurvivalStageType
    let playMode: SurvivalPlayMode
    let nameJa: String
    let nameEn: String
    let difficulty: SurvivalDifficulty
    let chordSuffix: String
    let chordDisplayJa: String
    let chordDisplayEn: String
    /// Progression ステージでは NULL 相当のため optional。
    let rootPattern: SurvivalRootPattern?
    let rootPatternJa: String
    let rootPatternEn: String
    let allowedChords: [String]
    let blockKey: SurvivalBlockKey
    let isMixedStage: Bool
    /// Progression ステージで使う事前ビルド済みのコード進行。Random ステージでは nil。
    let chordProgression: [SurvivalChordProgressionEntry]?
    /// DB `lesson_only`。降下マップのブロック構成・ボス判定からは除外する。
    let lessonOnly: Bool
    /// DB `grand_staff_mode`。大譜表モード。
    let grandStaffMode: Bool
    /// 複合フレーズの参照元ステージ番号（昇順、`survival_composite_phrase_sources`）。無ければ単一フレーズ。
    let compositePhraseSources: [Int]?
    /// DB `survival_composite_phrase_stages.boss_type`（複合のみ）。
    let compositePhraseBossType: SurvivalBossType?
    /// DB `survival_composite_phrase_stages.key_fifths`。
    let compositePhraseKeyFifths: Int?
    /// DB `survival_composite_phrase_stages.bgm_url`（複合のみ）。
    let compositePhraseBgmUrl: String?
    let productionStaffHintMode: ProductionHintMode
    let productionKeyboardHintMode: ProductionHintMode
    let hideChordNamesInBattle: Bool
    let runMapId: String?
    let autoRunMapId: String?
    let runTimeLimitSec: Int?
    let runDialogueScript: SurvivalRunDialogueScript?
    let i18n: L10n.LocalizedI18nMap?

    init(
        mapCategory: SurvivalMapCategory,
        stageNumber: Int,
        stageType: SurvivalStageType,
        nameJa: String,
        nameEn: String,
        difficulty: SurvivalDifficulty,
        chordSuffix: String,
        chordDisplayJa: String,
        chordDisplayEn: String,
        rootPattern: SurvivalRootPattern?,
        rootPatternJa: String,
        rootPatternEn: String,
        allowedChords: [String],
        blockKey: SurvivalBlockKey,
        isMixedStage: Bool,
        chordProgression: [SurvivalChordProgressionEntry]?,
        lessonOnly: Bool,
        grandStaffMode: Bool = false,
        compositePhraseSources: [Int]?,
        compositePhraseBossType: SurvivalBossType?,
        compositePhraseKeyFifths: Int?,
        compositePhraseBgmUrl: String?,
        productionStaffHintMode: ProductionHintMode = .fade15s,
        productionKeyboardHintMode: ProductionHintMode = .fade15s,
        hideChordNamesInBattle: Bool = false,
        playMode: SurvivalPlayMode = .survival,
        runMapId: String? = nil,
        autoRunMapId: String? = nil,
        runTimeLimitSec: Int? = nil,
        runDialogueScript: SurvivalRunDialogueScript? = nil,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.mapCategory = mapCategory
        self.stageNumber = stageNumber
        self.stageType = stageType
        self.playMode = playMode
        self.nameJa = nameJa
        self.nameEn = nameEn
        self.difficulty = difficulty
        self.chordSuffix = chordSuffix
        self.chordDisplayJa = chordDisplayJa
        self.chordDisplayEn = chordDisplayEn
        self.rootPattern = rootPattern
        self.rootPatternJa = rootPatternJa
        self.rootPatternEn = rootPatternEn
        self.allowedChords = allowedChords
        self.blockKey = blockKey
        self.isMixedStage = isMixedStage
        self.chordProgression = chordProgression
        self.lessonOnly = lessonOnly
        self.grandStaffMode = grandStaffMode
        self.compositePhraseSources = compositePhraseSources
        self.compositePhraseBossType = compositePhraseBossType
        self.compositePhraseKeyFifths = compositePhraseKeyFifths
        self.compositePhraseBgmUrl = compositePhraseBgmUrl
        self.productionStaffHintMode = productionStaffHintMode
        self.productionKeyboardHintMode = productionKeyboardHintMode
        self.hideChordNamesInBattle = hideChordNamesInBattle
        self.runMapId = runMapId
        self.autoRunMapId = autoRunMapId
        self.runTimeLimitSec = runTimeLimitSec
        self.runDialogueScript = runDialogueScript
        self.i18n = i18n
    }

    /// `Identifiable` 用 ID。マップ間で `stageNumber` が重複し得るため、`mapCategory` を含めて一意化する。
    var id: String { "\(mapCategory.rawValue)-\(stageNumber)" }

    /// DB の `survival_composite_phrase_*` に紐付く複合フレーズ出題ステージか。
    var survivalUsesCompositePhrasePattern: Bool {
        guard let compositePhraseSources, !compositePhraseSources.isEmpty else { return false }
        return true
    }

    /// Phrases マップ上の DB 複合フレーズステージ（レッスン専用は除外）。
    var isPhraseMapCompositeStage: Bool {
        survivalUsesCompositePhrasePattern
            && !lessonOnly
            && mapCategory == .phrases
    }

    /// 複合フレーズボス戦か（ランタイム分岐・ボス種別上書き用）。レッスン専用カタログも含む。
    var isCompositePhraseBossStage: Bool {
        survivalUsesCompositePhrasePattern && mapCategory == .phrases
    }

    /// BGM・難易度設定取得用。複合フレーズボス（ステージ6 等）は phrases の drum loop。
    var survivalBgmConfigStageType: SurvivalStageType {
        if survivalUsesCompositePhrasePattern || mapCategory == .phrases {
            return .phrases
        }
        return stageType
    }

    func localizedName(_ locale: AppLocale) -> String {
        if locale == .ja {
            return nameJa
        }
        return L10n.localizedField(i18n: i18n, field: "name", ja: "", en: nameEn, locale: locale)
    }

    func localizedChordDisplay(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "chord_display_name", ja: chordDisplayJa, en: chordDisplayEn, locale: locale)
    }

    func localizedRootPattern(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "root_pattern_name", ja: rootPatternJa, en: rootPatternEn, locale: locale)
    }
}

struct SurvivalBlockMeta: Identifiable, Sendable {
    let blockKey: SurvivalBlockKey
    let blockIndex: Int
    let labelJa: String
    let labelEn: String
    let i18n: L10n.LocalizedI18nMap?
    let stageNumbers: [Int]
    let mixedStageNumber: Int?
    let difficulty: SurvivalDifficulty
    /// ブロック並び順 (blockIndex) から決まるボスタイプ。
    let bossType: SurvivalBossType

    init(
        blockKey: SurvivalBlockKey,
        blockIndex: Int,
        labelJa: String,
        labelEn: String,
        stageNumbers: [Int],
        mixedStageNumber: Int?,
        difficulty: SurvivalDifficulty,
        bossType: SurvivalBossType,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.blockKey = blockKey
        self.blockIndex = blockIndex
        self.labelJa = labelJa
        self.labelEn = labelEn
        self.i18n = i18n
        self.stageNumbers = stageNumbers
        self.mixedStageNumber = mixedStageNumber
        self.difficulty = difficulty
        self.bossType = bossType
    }

    var id: String { blockKey.rawValue }
    var firstStage: Int { stageNumbers.first ?? 0 }
    var lastStage: Int { stageNumbers.last ?? 0 }
    var hasMixed: Bool { mixedStageNumber != nil }

    func localizedLabel(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "label", ja: labelJa, en: labelEn, locale: locale)
    }
}

/// ステージ定義と階層情報をまとめて提供するカタログ。
/// - 注: Web 版 [src/components/survival/SurvivalStageDefinitions.ts](src/components/survival/SurvivalStageDefinitions.ts) と
///   同様に、`survival_stages` がステージ正、`survival_stage_blocks` がブロック表示名。`load` で DB 行から再構築する。
///   起動直後はローカルフォールバック（`generateStages()` の結果）を返す。
/// - マップカテゴリごとに `_stagesByCategory` / `_blocksByCategory` で別々に保持する。
///   既存呼び出し互換のため、無印プロパティ (`stages` 等) は `.basic` を返す。
enum SurvivalStageCatalog {
    /// `nonisolated(unsafe)`: Supabase ロード前後の単発書き換えのみ想定。
    /// ロード完了は MainActor 上で行うことで実用上の競合を避ける。
    nonisolated(unsafe) private static var _stagesByCategory: [SurvivalMapCategory: [SurvivalStageDefinition]] = [
        .basic: Self.generateStages(),
        .songs: [],
        .phrases: []
    ]
    nonisolated(unsafe) private static var _blocksByCategory: [SurvivalMapCategory: [SurvivalBlockMeta]] = [
        .basic: Self.generateBlocks(from: Self.generateStages(), blockOverrides: [:]),
        .songs: [],
        .phrases: []
    ]

    /// `survival_stage_blocks` のブロック単位バランス上書き（Web `survivalStageDbBalanceFor` 相当）。
    fileprivate struct BlockDbBalance: Sendable {
        let playerMaxHp: Int?
        let killQuota: Int?
        let bossMaxHp: Int?
    }

    nonisolated(unsafe) private static var _blockBalanceByCategory: [SurvivalMapCategory: [SurvivalBlockKey: BlockDbBalance]] = [
        .basic: [:],
        .songs: [:],
        .phrases: [:],
        .lesson: [:]
    ]

    nonisolated(unsafe) private static var loadedAt: Date?
    private static let catalogTTL: TimeInterval = 600

    fileprivate static func blockDbKillQuota(for blockKey: SurvivalBlockKey, in category: SurvivalMapCategory) -> Int? {
        guard let q = _blockBalanceByCategory[category]?[blockKey]?.killQuota else { return nil }
        return q > 0 ? q : nil
    }

    fileprivate static func blockDbPlayerMaxHp(for blockKey: SurvivalBlockKey, in category: SurvivalMapCategory) -> Int? {
        guard let h = _blockBalanceByCategory[category]?[blockKey]?.playerMaxHp else { return nil }
        return h > 0 ? h : nil
    }

    fileprivate static func blockDbBossMaxHp(for blockKey: SurvivalBlockKey, in category: SurvivalMapCategory) -> Int? {
        guard let h = _blockBalanceByCategory[category]?[blockKey]?.bossMaxHp else { return nil }
        return h > 0 ? h : nil
    }

    /// `chord_progression` の `voicing_names` が `voicing` と同じ長さのときだけ採用。
    private static func sanitizedProgressionVoicingNames(_ raw: [String]?, voicingCount: Int) -> [String]? {
        guard let raw else { return nil }
        let trimmed = raw.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        guard trimmed.count == voicingCount else { return nil }
        return trimmed
    }

    /// `voicing_staves` が `voicing` と同じ長さのときのみ採用（1 or 2 に正規化）。
    private static func sanitizedProgressionVoicingStaves(_ raw: [Int]?, voicingCount: Int) -> [Int]? {
        guard let raw, raw.count == voicingCount else { return nil }
        return raw.map { $0 == 1 ? 1 : 2 }
    }

    /// 採用範囲は -6..+5（F# キーは Gb で表現する方針）。
    private static func clampProgressionKeyFifths(_ raw: Int?) -> Int? {
        guard let raw else { return nil }
        return min(5, max(-6, raw))
    }

    // MARK: - Backward compatible (basic 固定) アクセサ

    static var stages: [SurvivalStageDefinition] { _stagesByCategory[.basic] ?? [] }
    static var blocks: [SurvivalBlockMeta] { _blocksByCategory[.basic] ?? [] }
    static var totalStages: Int { stages.count }
    static let stageTimeLimitSeconds: Int = 90

    /// 無料プランで遊べるステージ番号（当該マップの第一ブロック。Basic は Major 1〜5 相当）
    static var freeTierStageNumbers: Set<Int> {
        guard let first = blocks.first else { return [] }
        return Set(first.stageNumbers)
    }

    static func stage(byNumber stageNumber: Int) -> SurvivalStageDefinition? {
        stage(byNumber: stageNumber, in: .basic)
    }

    static func block(forStage stageNumber: Int) -> SurvivalBlockMeta? {
        block(forStage: stageNumber, in: .basic)
    }

    static func block(byKey blockKey: SurvivalBlockKey) -> SurvivalBlockMeta? {
        block(byKey: blockKey, in: .basic)
    }

    // MARK: - カテゴリ別アクセサ

    static func stages(in category: SurvivalMapCategory) -> [SurvivalStageDefinition] {
        _stagesByCategory[category] ?? []
    }

    static func blocks(in category: SurvivalMapCategory) -> [SurvivalBlockMeta] {
        _blocksByCategory[category] ?? []
    }

    static func totalStages(in category: SurvivalMapCategory) -> Int {
        stages(in: category).count
    }

    static func freeTierStageNumbers(in category: SurvivalMapCategory) -> Set<Int> {
        guard let first = blocks(in: category).first else { return [] }
        return Set(first.stageNumbers)
    }

    static func stage(byNumber stageNumber: Int, in category: SurvivalMapCategory) -> SurvivalStageDefinition? {
        guard stageNumber >= 1 else { return nil }
        return stages(in: category).first { $0.stageNumber == stageNumber }
    }

    static func block(forStage stageNumber: Int, in category: SurvivalMapCategory) -> SurvivalBlockMeta? {
        if let direct = blocks(in: category).first(where: { $0.stageNumbers.contains(stageNumber) }) {
            return direct
        }
        guard let stage = stage(byNumber: stageNumber, in: category), stage.lessonOnly else {
            return nil
        }
        return block(byKey: stage.blockKey, in: category)
    }

    static func block(byKey blockKey: SurvivalBlockKey, in category: SurvivalMapCategory) -> SurvivalBlockMeta? {
        blocks(in: category).first { $0.blockKey == blockKey }
    }

    /// Supabase からステージカタログを取得してロードする（TTL 内はスキップ）。
    static func ensureLoaded() async {
        let stale = loadedAt.map { Date().timeIntervalSince($0) > catalogTTL } ?? true
        guard stale else { return }

        async let fetchedStages = SupabaseService.shared.fetchSurvivalStages()
        async let fetchedBlocks = SupabaseService.shared.fetchSurvivalStageBlocks()
        async let fetchedCompositeStages = SupabaseService.shared.fetchSurvivalCompositePhraseStages()
        async let fetchedCompositeSources = SupabaseService.shared.fetchSurvivalCompositePhraseSources()
        let rows = try? await fetchedStages
        let blockRows = (try? await fetchedBlocks) ?? []
        let compositeStages = (try? await fetchedCompositeStages) ?? []
        let compositeSources = (try? await fetchedCompositeSources) ?? []
        if let rows, !rows.isEmpty {
            load(
                rows: rows,
                blockLabelRows: blockRows,
                compositeStageRows: compositeStages,
                compositeSourceRows: compositeSources
            )
        }
    }

    /// Web `enrichStagesWithComposite` 相当。
    private static func mergeCompositeStageMetadata(
        _ stages: [SurvivalStageDefinition],
        compositeStages: [SurvivalCompositePhraseStageRow],
        compositeSources: [SurvivalCompositePhraseSourceRow]
    ) -> [SurvivalStageDefinition] {
        guard !compositeStages.isEmpty, !compositeSources.isEmpty else { return stages }
        struct Meta {
            let bossType: SurvivalBossType
            let keyFifths: Int
            let sources: [Int]
            let bgmUrl: String?
        }
        var sourcesByCompositeId: [String: [Int]] = [:]
        let sortedSources = compositeSources.sorted { $0.sort_order < $1.sort_order }
        for row in sortedSources {
            sourcesByCompositeId[row.composite_id, default: []].append(row.source_stage_number)
        }
        var metaByStageKey: [String: Meta] = [:]
        for row in compositeStages {
            let catRaw = row.map_category.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let mc = SurvivalMapCategory(rawValue: catRaw) else { continue }
            let src = sourcesByCompositeId[row.id] ?? []
            guard !src.isEmpty else { continue }
            let bt = Self.normalizeCompositeBossTypeString(row.boss_type)
            let kf = Self.clampCompositePhraseKeyFifths(row.key_fifths)
            let bgm = row.bgm_url?.trimmingCharacters(in: .whitespacesAndNewlines)
            let bgmUrl = (bgm?.isEmpty == false) ? bgm : nil
            metaByStageKey["\(mc.rawValue):\(row.stage_number)"] = Meta(
                bossType: bt,
                keyFifths: kf,
                sources: src,
                bgmUrl: bgmUrl
            )
        }
        return stages.map { def in
            guard let meta = metaByStageKey["\(def.mapCategory.rawValue):\(def.stageNumber)"] else { return def }
            return SurvivalStageDefinition(
                mapCategory: def.mapCategory,
                stageNumber: def.stageNumber,
                stageType: def.stageType,
                nameJa: def.nameJa,
                nameEn: def.nameEn,
                difficulty: def.difficulty,
                chordSuffix: def.chordSuffix,
                chordDisplayJa: def.chordDisplayJa,
                chordDisplayEn: def.chordDisplayEn,
                rootPattern: def.rootPattern,
                rootPatternJa: def.rootPatternJa,
                rootPatternEn: def.rootPatternEn,
                allowedChords: def.allowedChords,
                blockKey: def.blockKey,
                isMixedStage: def.isMixedStage,
                chordProgression: def.chordProgression,
                lessonOnly: def.lessonOnly,
                grandStaffMode: def.grandStaffMode,
                compositePhraseSources: meta.sources,
                compositePhraseBossType: meta.bossType,
                compositePhraseKeyFifths: meta.keyFifths,
                compositePhraseBgmUrl: meta.bgmUrl,
                productionStaffHintMode: def.productionStaffHintMode,
                productionKeyboardHintMode: def.productionKeyboardHintMode,
                i18n: def.i18n
            )
        }
    }

    private static func normalizeCompositeBossTypeString(_ raw: String) -> SurvivalBossType {
        switch raw.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() {
        case "A": return .A
        case "B": return .B
        case "C": return .C
        default: return .B
        }
    }

    private static func clampCompositePhraseKeyFifths(_ raw: Int) -> Int {
        min(7, max(-7, raw))
    }

    /// 既知の Mixed グループ識別子（Web `MixedGroupKey` と同義）
    enum MixedGroupKey: String {
        case easy
        case normalA
        case normalB
        case hard
        case extreme
    }

    /// Supabase の `survival_stages` 行から `SurvivalStageDefinition` を構築する。
    /// - `blockLabelRows` で `survival_stage_blocks` の表示名を上書き（未取得時は `blockLabels`）。
    /// - random ステージは Web 版同様、`root_pattern + chord_suffix` から実行時に allowed_chords を再生成する。
    /// - progression ステージは `allowedChords = []` で、MusicXML を後段の XMLパーサで処理する。
    static func load(
        rows: [SurvivalStageRow],
        blockLabelRows: [SurvivalStageBlockRow] = [],
        compositeStageRows: [SurvivalCompositePhraseStageRow] = [],
        compositeSourceRows: [SurvivalCompositePhraseSourceRow] = []
    ) {
        let blockOverridesByCategory = Self.blockOverrides(from: blockLabelRows)
        Self.ingestBlockBalances(from: blockLabelRows)
        let mixedConfigs: [MixedGroupKey: MixedGroupConfig] = [
            .easy: MixedGroupConfig(suffixes: ["", "m"], difficulty: .easy, blockKey: "minor"),
            .normalA: MixedGroupConfig(suffixes: ["M7", "m7", "7", "m7b5"], difficulty: .easy, blockKey: "m7b5"),
            .normalB: MixedGroupConfig(suffixes: ["mM7", "dim7", "aug7", "6", "m6"], difficulty: .easy, blockKey: "m6"),
            .hard: MixedGroupConfig(
                suffixes: ["M7(9)", "m7(9)", "7(9.6th)", "7(b9.b6th)", "6(9)", "m6(9)"],
                difficulty: .easy,
                blockKey: "m6_9"
            ),
            .extreme: MixedGroupConfig(
                suffixes: ["7(b9.6th)", "7(#9.b6th)", "m7(b5)(11)", "dim(M7)"],
                difficulty: .easy,
                blockKey: "dimM7"
            )
        ]

        let baseDefinitions: [SurvivalStageDefinition] = rows.compactMap { row -> SurvivalStageDefinition? in
            let mapCategory = SurvivalMapCategory(rawValue: row.map_category ?? "") ?? .basic
            let stageType = SurvivalStageType(rawValue: row.stage_type) ?? .random
            let playMode = SurvivalPlayMode(rawValue: row.play_mode ?? "survival") ?? .survival
            let blockKeyRaw = row.block_key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !blockKeyRaw.isEmpty else { return nil }
            let blockKey = SurvivalBlockKey(rawValue: blockKeyRaw)
            let difficulty = SurvivalDifficulty(rawValue: row.difficulty) ?? .easy
            let rootPattern = SurvivalRootPattern(dbValue: row.root_pattern)
            let isMixedStage = row.is_mixed_stage ?? false

            var allowed: [String] = []
            switch stageType {
            case .random:
                if isMixedStage,
                   let groupKeyRaw = row.mixed_group_key,
                   let groupKey = MixedGroupKey(rawValue: groupKeyRaw),
                   let config = mixedConfigs[groupKey] {
                    allowed = buildMixedAllowed(for: config)
                } else if let suffix = row.chord_suffix, let pattern = rootPattern {
                    allowed = buildAllowed(roots: pattern.roots, suffix: suffix)
                }
            case .progression, .phrases:
                allowed = []
            }

            // 不正なエントリ（name 空 / voicing 空）は除去
            let progression: [SurvivalChordProgressionEntry]? = {
                guard let entries = row.chord_progression else { return nil }
                let cleaned = entries.compactMap { entry -> SurvivalChordProgressionEntry? in
                    let trimmed = entry.name.trimmingCharacters(in: .whitespacesAndNewlines)
                    guard !trimmed.isEmpty, !entry.voicing.isEmpty else { return nil }
                    return SurvivalChordProgressionEntry(
                        name: trimmed,
                        voicing: entry.voicing,
                        voicingNames: Self.sanitizedProgressionVoicingNames(entry.voicingNames, voicingCount: entry.voicing.count),
                        keyFifths: Self.clampProgressionKeyFifths(entry.keyFifths),
                        voicingStaves: Self.sanitizedProgressionVoicingStaves(entry.voicingStaves, voicingCount: entry.voicing.count)
                    )
                }
                return cleaned.isEmpty ? nil : cleaned
            }()

            return SurvivalStageDefinition(
                mapCategory: mapCategory,
                stageNumber: row.stage_number,
                stageType: stageType,
                nameJa: row.name,
                nameEn: row.name_en,
                difficulty: difficulty,
                chordSuffix: row.chord_suffix ?? "",
                chordDisplayJa: row.chord_display_name ?? "",
                chordDisplayEn: row.chord_display_name_en ?? "",
                rootPattern: rootPattern,
                rootPatternJa: row.root_pattern_name ?? "",
                rootPatternEn: row.root_pattern_name_en ?? "",
                allowedChords: allowed,
                blockKey: blockKey,
                isMixedStage: isMixedStage,
                chordProgression: progression,
                lessonOnly: row.lesson_only == true,
                grandStaffMode: row.grand_staff_mode ?? false,
                compositePhraseSources: nil,
                compositePhraseBossType: nil,
                compositePhraseKeyFifths: nil,
                compositePhraseBgmUrl: nil,
                productionStaffHintMode: ProductionHintMode.parse(row.production_staff_hint_mode),
                productionKeyboardHintMode: ProductionHintMode.parse(row.production_keyboard_hint_mode),
                hideChordNamesInBattle: row.hide_chord_names_in_battle == true,
                playMode: playMode,
                runMapId: {
                    let v = row.run_map_id?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                    return v.isEmpty ? nil : v
                }(),
                autoRunMapId: {
                    let v = row.auto_run_map_id?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                    return v.isEmpty ? nil : v
                }(),
                runTimeLimitSec: row.run_time_limit_sec,
                runDialogueScript: row.run_dialogue_script,
                i18n: row.i18n
            )
        }
        let definitions = Self.mergeCompositeStageMetadata(
            baseDefinitions,
            compositeStages: compositeStageRows,
            compositeSources: compositeSourceRows
        )

        // カテゴリ別にグルーピングして格納する。空カテゴリはフォールバック挙動が
        // 期待されるため Songs はキー自体を保持しつつ空配列にする。
        var stagesByCategory: [SurvivalMapCategory: [SurvivalStageDefinition]] = [:]
        for category in SurvivalMapCategory.allCases {
            stagesByCategory[category] = []
        }
        for def in definitions {
            stagesByCategory[def.mapCategory, default: []].append(def)
        }
        for key in stagesByCategory.keys {
            stagesByCategory[key]?.sort { $0.stageNumber < $1.stageNumber }
        }

        var blocksByCategory: [SurvivalMapCategory: [SurvivalBlockMeta]] = [:]
        for (category, stages) in stagesByCategory {
            let overrides = blockOverridesByCategory[category] ?? [:]
            // lesson_only はカタログ検索用に残し、降下マップのブロック末尾判定からは除外する。
            let descentStages = stages.filter { !$0.lessonOnly }
            blocksByCategory[category] = generateBlocks(from: descentStages, blockOverrides: overrides)
        }

        _stagesByCategory = stagesByCategory
        _blocksByCategory = blocksByCategory
        loadedAt = Date()
    }

    private static func ingestBlockBalances(from rows: [SurvivalStageBlockRow]) {
        var next: [SurvivalMapCategory: [SurvivalBlockKey: BlockDbBalance]] = [:]
        for category in SurvivalMapCategory.allCases {
            next[category] = [:]
        }
        for row in rows {
            let catRaw = row.map_category.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let category = SurvivalMapCategory(rawValue: catRaw) else { continue }
            let keyRaw = row.block_key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !keyRaw.isEmpty else { continue }
            let blockKey = SurvivalBlockKey(rawValue: keyRaw)
            let ja = row.label.trimmingCharacters(in: .whitespacesAndNewlines)
            let en = row.label_en.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !ja.isEmpty, !en.isEmpty else { continue }

            let pm = row.player_max_hp.flatMap { $0 > 0 ? $0 : nil }
            let kq = row.kill_quota.flatMap { $0 > 0 ? $0 : nil }
            let bm = row.boss_max_hp.flatMap { $0 > 0 ? $0 : nil }
            guard pm != nil || kq != nil || bm != nil else { continue }
            next[category, default: [:]][blockKey] = BlockDbBalance(playerMaxHp: pm, killQuota: kq, bossMaxHp: bm)
        }
        _blockBalanceByCategory = next
    }

    fileprivate struct BlockOverride: Sendable {
        let labelJa: String
        let labelEn: String
        let sortOrder: Int
        let i18n: L10n.LocalizedI18nMap?
    }

    private static func blockOverrides(
        from rows: [SurvivalStageBlockRow]
    ) -> [SurvivalMapCategory: [SurvivalBlockKey: BlockOverride]] {
        var result: [SurvivalMapCategory: [SurvivalBlockKey: BlockOverride]] = [:]
        for row in rows {
            let catRaw = row.map_category.trimmingCharacters(in: .whitespacesAndNewlines)
            guard let category = SurvivalMapCategory(rawValue: catRaw) else { continue }
            let keyRaw = row.block_key.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !keyRaw.isEmpty else { continue }
            let blockKey = SurvivalBlockKey(rawValue: keyRaw)
            let ja = row.label.trimmingCharacters(in: .whitespacesAndNewlines)
            let en = row.label_en.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !ja.isEmpty, !en.isEmpty else { continue }
            var inner = result[category] ?? [:]
            inner[blockKey] = BlockOverride(
                labelJa: ja,
                labelEn: en,
                sortOrder: row.sort_order ?? Int.max,
                i18n: row.i18n
            )
            result[category] = inner
        }
        return result
    }

    // MARK: - Private generators

    private struct ChordTypeDef {
        let blockKey: SurvivalBlockKey
        let suffix: String
        let displayJa: String
        let displayEn: String
        let difficulty: SurvivalDifficulty
        /// true のときこのブロック末尾に難易度グループ用 Mixed ステージを挿入
        let trailingMixedGroup: MixedGroup?
    }

    private enum MixedGroup {
        case easy, normalA, normalB, hard, extreme
    }

    private struct MixedGroupConfig {
        let suffixes: [String]
        let difficulty: SurvivalDifficulty
        let blockKey: SurvivalBlockKey
    }

    /// DB 取得前の Basic マップ用ローカルフォールバック。
    /// 難易度は全ブロック `.easy` に統一し、敵強度カーブを揃える。
    private static let chordTypes: [ChordTypeDef] = [
        // Easy (2 blocks)
        ChordTypeDef(blockKey: "major", suffix: "", displayJa: "メジャー", displayEn: "Major", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "minor", suffix: "m", displayJa: "マイナー", displayEn: "Minor", difficulty: .easy, trailingMixedGroup: .easy),
        // Normal 前半 (4 blocks)
        ChordTypeDef(blockKey: "M7", suffix: "M7", displayJa: "M7", displayEn: "M7", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "m7", suffix: "m7", displayJa: "m7", displayEn: "m7", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "7", suffix: "7", displayJa: "7", displayEn: "7", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "m7b5", suffix: "m7b5", displayJa: "m7b5", displayEn: "m7b5", difficulty: .easy, trailingMixedGroup: .normalA),
        // Normal 後半 (5 blocks)
        ChordTypeDef(blockKey: "mM7", suffix: "mM7", displayJa: "mM7", displayEn: "mM7", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "dim7", suffix: "dim7", displayJa: "dim7", displayEn: "dim7", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "aug7", suffix: "aug7", displayJa: "aug7", displayEn: "aug7", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "6", suffix: "6", displayJa: "6", displayEn: "6", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "m6", suffix: "m6", displayJa: "m6", displayEn: "m6", difficulty: .easy, trailingMixedGroup: .normalB),
        // Hard (6 blocks)
        ChordTypeDef(blockKey: "M7_9", suffix: "M7(9)", displayJa: "M7(9)", displayEn: "M7(9)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "m7_9", suffix: "m7(9)", displayJa: "m7(9)", displayEn: "m7(9)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "7_9_13", suffix: "7(9.6th)", displayJa: "7(9.13)", displayEn: "7(9.13)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "7_b9_b13", suffix: "7(b9.b6th)", displayJa: "7(b9.b13)", displayEn: "7(b9.b13)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "6_9", suffix: "6(9)", displayJa: "6(9)", displayEn: "6(9)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "m6_9", suffix: "m6(9)", displayJa: "m6(9)", displayEn: "m6(9)", difficulty: .easy, trailingMixedGroup: .hard),
        // Extreme (4 blocks)
        ChordTypeDef(blockKey: "7_b9_13", suffix: "7(b9.6th)", displayJa: "7(b9.13)", displayEn: "7(b9.13)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "7_sharp9_b13", suffix: "7(#9.b6th)", displayJa: "7(#9.b13)", displayEn: "7(#9.b13)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "m7b5_11", suffix: "m7(b5)(11)", displayJa: "m7(b5)(11)", displayEn: "m7(b5)(11)", difficulty: .easy, trailingMixedGroup: nil),
        ChordTypeDef(blockKey: "dimM7", suffix: "dim(M7)", displayJa: "dim(M7)", displayEn: "dim(M7)", difficulty: .easy, trailingMixedGroup: .extreme)
    ]

    private static let mixedGroups: [MixedGroup: MixedGroupConfig] = [
        .easy: MixedGroupConfig(suffixes: ["", "m"], difficulty: .easy, blockKey: "minor"),
        .normalA: MixedGroupConfig(suffixes: ["M7", "m7", "7", "m7b5"], difficulty: .easy, blockKey: "m7b5"),
        .normalB: MixedGroupConfig(suffixes: ["mM7", "dim7", "aug7", "6", "m6"], difficulty: .easy, blockKey: "m6"),
        .hard: MixedGroupConfig(
            suffixes: ["M7(9)", "m7(9)", "7(9.6th)", "7(b9.b6th)", "6(9)", "m6(9)"],
            difficulty: .easy,
            blockKey: "m6_9"
        ),
        .extreme: MixedGroupConfig(
            suffixes: ["7(b9.6th)", "7(#9.b6th)", "m7(b5)(11)", "dim(M7)"],
            difficulty: .easy,
            blockKey: "dimM7"
        )
    ]

    private static func buildAllowed(roots: [String], suffix: String) -> [String] {
        if let special = SurvivalQuestionTypes.buildAllowed(roots: roots, suffix: suffix) {
            return special
        }
        if suffix == "_note" {
            return roots.map { "\($0)_note" }
        }
        return roots.map { "\($0)\(suffix)" }
    }

    private static func buildMixedAllowed(for group: MixedGroupConfig) -> [String] {
        let allRoots = SurvivalRootPattern.all.roots
        var combined: [String] = []
        for suffix in group.suffixes {
            combined.append(contentsOf: buildAllowed(roots: allRoots, suffix: suffix))
        }
        return combined
    }

    private static func generateStages() -> [SurvivalStageDefinition] {
        var result: [SurvivalStageDefinition] = []
        var stageNumber = 1

        for chordType in chordTypes {
            for pattern in SurvivalRootPattern.displayOrder {
                let roots = pattern.roots
                result.append(
                    SurvivalStageDefinition(
                        mapCategory: .basic,
                        stageNumber: stageNumber,
                        stageType: .random,
                        nameJa: "\(stageNumber). \(chordType.displayJa) \(pattern.nameJa)",
                        nameEn: "\(stageNumber). \(chordType.displayEn) \(pattern.nameEn)",
                        difficulty: chordType.difficulty,
                        chordSuffix: chordType.suffix,
                        chordDisplayJa: chordType.displayJa,
                        chordDisplayEn: chordType.displayEn,
                        rootPattern: pattern,
                        rootPatternJa: pattern.nameJa,
                        rootPatternEn: pattern.nameEn,
                        allowedChords: buildAllowed(roots: roots, suffix: chordType.suffix),
                        blockKey: chordType.blockKey,
                        isMixedStage: false,
                        chordProgression: nil,
                        lessonOnly: false,
                        compositePhraseSources: nil,
                        compositePhraseBossType: nil,
                        compositePhraseKeyFifths: nil,
                compositePhraseBgmUrl: nil
                    )
                )
                stageNumber += 1
            }

            if let groupKey = chordType.trailingMixedGroup, let group = mixedGroups[groupKey] {
                let patternAll = SurvivalRootPattern.all
                result.append(
                    SurvivalStageDefinition(
                        mapCategory: .basic,
                        stageNumber: stageNumber,
                        stageType: .random,
                        nameJa: "\(stageNumber). ミックス \(patternAll.nameJa)",
                        nameEn: "\(stageNumber). Mixed \(patternAll.nameEn)",
                        difficulty: group.difficulty,
                        chordSuffix: "mixed",
                        chordDisplayJa: "ミックス",
                        chordDisplayEn: "Mixed",
                        rootPattern: .all,
                        rootPatternJa: patternAll.nameJa,
                        rootPatternEn: patternAll.nameEn,
                        allowedChords: buildMixedAllowed(for: group),
                        blockKey: group.blockKey,
                        isMixedStage: true,
                        chordProgression: nil,
                        lessonOnly: false,
                        compositePhraseSources: nil,
                        compositePhraseBossType: nil,
                        compositePhraseKeyFifths: nil,
                compositePhraseBgmUrl: nil
                    )
                )
                stageNumber += 1
            }
        }

        return result
    }

    /// `survival_stage_blocks.sort_order` を最優先、なければ最小 `stage_number` でブロックを並べ、
     /// ラベルは DB 値を使う (未登録時は block_key そのもの)。
    private static func generateBlocks(
        from stages: [SurvivalStageDefinition],
        blockOverrides: [SurvivalBlockKey: BlockOverride]
    ) -> [SurvivalBlockMeta] {
        struct Bucket {
            var stages: [Int]
            var mixed: Int?
            var difficulty: SurvivalDifficulty
            var firstStageNumber: Int
        }
        var bucket: [SurvivalBlockKey: Bucket] = [:]
        for stage in stages {
            if var entry = bucket[stage.blockKey] {
                entry.stages.append(stage.stageNumber)
                if stage.isMixedStage { entry.mixed = stage.stageNumber }
                entry.difficulty = stage.difficulty
                if stage.stageNumber < entry.firstStageNumber {
                    entry.firstStageNumber = stage.stageNumber
                }
                bucket[stage.blockKey] = entry
            } else {
                bucket[stage.blockKey] = Bucket(
                    stages: [stage.stageNumber],
                    mixed: stage.isMixedStage ? stage.stageNumber : nil,
                    difficulty: stage.difficulty,
                    firstStageNumber: stage.stageNumber
                )
            }
        }

        let sortedKeys: [SurvivalBlockKey] = bucket.keys.sorted { lhs, rhs in
            let lo = blockOverrides[lhs]?.sortOrder
            let ro = blockOverrides[rhs]?.sortOrder
            switch (lo, ro) {
            case let (l?, r?) where l != r:
                return l < r
            case (.some, .none):
                return true
            case (.none, .some):
                return false
            default:
                let lf = bucket[lhs]?.firstStageNumber ?? Int.max
                let rf = bucket[rhs]?.firstStageNumber ?? Int.max
                if lf != rf { return lf < rf }
                return lhs.rawValue < rhs.rawValue
            }
        }

        var result: [SurvivalBlockMeta] = []
        result.reserveCapacity(sortedKeys.count)
        for (index, key) in sortedKeys.enumerated() {
            guard let entry = bucket[key] else { continue }
            let override = blockOverrides[key]
            let labelJa = override?.labelJa ?? key.rawValue
            let labelEn = override?.labelEn ?? key.rawValue
            let sortedStageNumbers = entry.stages.sorted()
            let lastStageNumber = sortedStageNumbers.last ?? 0
            let mapCategory = stages.first(where: { $0.blockKey == key })?.mapCategory ?? .basic
            let mapBossType = Self.resolveMapBossType(
                blockIndex: index,
                lastStageNumber: lastStageNumber,
                mapCategory: mapCategory,
                stages: stages
            )
            result.append(
                SurvivalBlockMeta(
                    blockKey: key,
                    blockIndex: index,
                    labelJa: labelJa,
                    labelEn: labelEn,
                    stageNumbers: sortedStageNumbers,
                    mixedStageNumber: entry.mixed,
                    difficulty: entry.difficulty,
                    bossType: mapBossType,
                    i18n: override?.i18n
                )
            )
        }
        return result
    }

    /// 降下マップ扉前ボスシルエット用。複合で終わる Phrases ブロックは B 固定。
    private static func resolveMapBossType(
        blockIndex: Int,
        lastStageNumber: Int,
        mapCategory: SurvivalMapCategory,
        stages: [SurvivalStageDefinition]
    ) -> SurvivalBossType {
        if mapCategory == .phrases,
           let lastStage = stages.first(where: { $0.stageNumber == lastStageNumber }),
           lastStage.survivalUsesCompositePhrasePattern {
            return .B
        }
        return SurvivalBossType.forBlockIndex(blockIndex)
    }
}

// MARK: - First block beginner assist (Web `survivalFirstBlockStage.ts` 相当)

extension SurvivalStageDefinition {
    /// 第一ブロックの通常ステージ（各ブロック末尾のボス戦は除く）。
    var isFirstBlockRegularStage: Bool {
        guard !SurvivalBossEngine.isBlockLastStage(stageNumber: stageNumber, in: mapCategory) else {
            return false
        }
        guard let block = SurvivalStageCatalog.block(forStage: stageNumber, in: mapCategory) else {
            return false
        }
        return block.blockIndex == 0
    }

    /// ステージごとの撃破ノルマ（第一ブロック通常は 10、それ以外は 150、DB 上書き優先）。
    var stageKillQuota: Int {
        if let db = SurvivalStageCatalog.blockDbKillQuota(for: blockKey, in: mapCategory) {
            return db
        }
        return isFirstBlockRegularStage
            ? SurvivalConstants.stageFirstBlockEnemyQuota
            : SurvivalConstants.stageEnemyQuota
    }

    /// 通常戦プレイヤー初期 HP（Phrases 既定 1000、DB 上書き優先）。
    var resolvedNonBossPlayerMaxHp: Int {
        if let db = SurvivalStageCatalog.blockDbPlayerMaxHp(for: blockKey, in: mapCategory) {
            return db
        }
        return mapCategory == .phrases
            ? SurvivalConstants.phrasesStagePlayerMaxHp
            : SurvivalConstants.stagePlayerMaxHp
    }

    /// 挑戦（本番）でも鍵盤ハイライト・譜面音符を維持する第一ブロックステージ（ボス戦を含む）。
    var hasBeginnerStageAssist: Bool {
        guard let block = SurvivalStageCatalog.block(forStage: stageNumber, in: mapCategory) else {
            return false
        }
        return block.blockIndex == 0
    }

    /// 第一ブロック末尾のボス戦か。
    var isFirstBlockBossStage: Bool {
        guard SurvivalBossEngine.isBlockLastStage(stageNumber: stageNumber, in: mapCategory) else {
            return false
        }
        guard let block = SurvivalStageCatalog.block(forStage: stageNumber, in: mapCategory) else {
            return false
        }
        return block.blockIndex == 0
    }

    /// ボス戦 HP（第一ブロックは 7000、Phrases それ以外は x5、通常 15000、DB 上書き優先）。
    var resolvedBossMaxHp: Int {
        if let db = SurvivalStageCatalog.blockDbBossMaxHp(for: blockKey, in: mapCategory) {
            return db
        }
        if isFirstBlockBossStage {
            return SurvivalConstants.firstBlockBossMaxHp
        }
        if mapCategory == .phrases {
            return SurvivalConstants.bossMaxHp * SurvivalConstants.phrasesBossHpMultiplier
        }
        return SurvivalConstants.bossMaxHp
    }
}

// MARK: - Run prep UI copy (Web `SurvivalRunPrepModal` / `formatSurvival*` 相当)

extension SurvivalStageDefinition {
    func runPrepModeLabel(locale: AppLocale) -> String {
        if playMode == .codeRun {
            return locale != .ja ? "Run" : "ラン"
        }
        if mapCategory == .phrases {
            return locale != .ja ? "Phrases" : "フレーズ"
        }
        if stageType == .progression {
            return locale != .ja ? "Progression" : "コード進行"
        }
        return locale != .ja ? "Random" : "ランダム"
    }

    func runPrepEncounterLabel(locale: AppLocale) -> String {
        if playMode == .codeRun {
            return locale != .ja ? "Run" : "ラン"
        }
        let isBoss = SurvivalBossEngine.isBlockLastStage(
            stageNumber: stageNumber,
            in: mapCategory
        )
        if isBoss {
            return locale != .ja ? "Boss" : "ボス"
        }
        return locale != .ja ? "Regular" : "通常"
    }

    func runPrepClearSummary(locale: AppLocale) -> String {
        if playMode == .codeRun {
            if locale != .ja {
                return "Objective: reach the goal (HINT runs do not record clears)."
            }
            return "目標: ゴールに到達（HINT時はクリア記録されません）。"
        }
        let sec = Int(SurvivalConstants.stageTimeLimitSec)
        let quota = stageKillQuota
        if locale != .ja {
            return "Objective: survive \(sec)s and defeat \(quota) enemies (HINT runs do not record clears)."
        }
        return "目標: \(sec)秒生存 + \(quota)体撃破（HINT時はクリア記録されません）。"
    }

    static let defaultAutoRunMapId = "auto_run_01"
    static let defaultManualRunMapId = "night_city_run_01"

    func resolvedCodeRunMapId(autoRun: Bool) -> String {
        if autoRun {
            let id = autoRunMapId?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return id.isEmpty ? Self.defaultAutoRunMapId : id
        }
        let id = runMapId?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return id.isEmpty ? Self.defaultManualRunMapId : id
    }
}
