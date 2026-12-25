import Foundation

/// `balloon_rush_stages` 1 行。Web `BalloonRushResolvedStage` と同期。
struct BalloonRushStageDefinition: Sendable, Identifiable {
    enum StageType: String, Sendable {
        case random
        case progression
    }

    let id: UUID
    let slug: String
    let title: String
    let titleEn: String
    let description: String?
    let descriptionEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let stageType: StageType
    let chordSuffix: String
    let rootPattern: String?
    let allowedChordIds: [String]
    let chordProgression: [SurvivalChordProgressionEntry]?
    let timeLimitSec: Int
    let popQuota: Int
    let balloonLifetimeSec: Double
    let maxConcurrent: Int
    let respawnDelaySec: Double
    let bgmUrl: String?
    let keyFifths: Int
    let productionStaffHintMode: ProductionHintMode
    let productionKeyboardHintMode: ProductionHintMode
    let hideChordNamesInBattle: Bool

    init(
        id: UUID,
        slug: String,
        title: String,
        titleEn: String,
        description: String?,
        descriptionEn: String?,
        stageType: StageType,
        chordSuffix: String,
        rootPattern: String?,
        allowedChordIds: [String],
        chordProgression: [SurvivalChordProgressionEntry]?,
        timeLimitSec: Int,
        popQuota: Int,
        balloonLifetimeSec: Double,
        maxConcurrent: Int,
        respawnDelaySec: Double,
        bgmUrl: String?,
        keyFifths: Int,
        productionStaffHintMode: ProductionHintMode = .fade15s,
        productionKeyboardHintMode: ProductionHintMode = .fade15s,
        hideChordNamesInBattle: Bool = false,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.slug = slug
        self.title = title
        self.titleEn = titleEn
        self.description = description
        self.descriptionEn = descriptionEn
        self.i18n = i18n
        self.stageType = stageType
        self.chordSuffix = chordSuffix
        self.rootPattern = rootPattern
        self.allowedChordIds = allowedChordIds
        self.chordProgression = chordProgression
        self.timeLimitSec = timeLimitSec
        self.popQuota = popQuota
        self.balloonLifetimeSec = balloonLifetimeSec
        self.maxConcurrent = maxConcurrent
        self.respawnDelaySec = respawnDelaySec
        self.bgmUrl = bgmUrl
        self.keyFifths = keyFifths
        self.productionStaffHintMode = productionStaffHintMode
        self.productionKeyboardHintMode = productionKeyboardHintMode
        self.hideChordNamesInBattle = hideChordNamesInBattle
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func runPrepModeLabel(locale: AppLocale) -> String {
        switch stageType {
        case .progression:
            return locale != .ja ? "Progression chords" : "プログレッションコード"
        case .random:
            return locale != .ja ? "Random chords" : "ランダムコード"
        }
    }

    func runPrepClearSummary(locale: AppLocale) -> String {
        if locale != .ja {
            return "Clear: pop \(popQuota) balloons within \(timeLimitSec)s (practice does not save progress)."
        }
        return "クリア条件: \(timeLimitSec)秒以内に風船を\(popQuota)個割る（練習時は進捗が保存されません）。"
    }

    /// random: DB `allowed_chords` または root_pattern + chord_suffix。
    func resolvedAllowedChordIds() -> [String] {
        if !allowedChordIds.isEmpty { return allowedChordIds }
        guard stageType == .random, let pattern = rootPattern?.trimmingCharacters(in: .whitespacesAndNewlines), !pattern.isEmpty else {
            return []
        }
        return BalloonRushChordCatalog.chordsForSuffix(chordSuffix, rootPattern: pattern)
    }

    func buildProgressionChords() -> [SurvivalResolvedChord] {
        guard stageType == .progression, let entries = chordProgression, !entries.isEmpty else { return [] }
        let resolved = entries.enumerated().map { index, entry in
            SurvivalResolvedChord.fromProgressionEntry(entry, index: index)
        }
        let valid = resolved.filter { !$0.pitchClasses.isEmpty }
        if !valid.isEmpty { return valid }
        return resolvedAllowedChordIds().compactMap { SurvivalChordResolver.resolve(id: $0) }
    }
}

/// Web `buildAllowedChordsForSuffix` 相当（random 用）。
enum BalloonRushChordCatalog {
    private static let rootsByPattern: [String: [String]] = [
        "cde": ["C", "D", "E"],
        "fgab": ["F", "G", "A", "B"],
        "sharp": ["C#", "D#", "F#", "G#", "A#"],
        "flat": ["Db", "Eb", "Gb", "Ab", "Bb"],
        "all": ["C", "C#", "Db", "D", "D#", "Eb", "E", "F", "F#", "Gb", "G", "G#", "Ab", "A", "A#", "Bb", "B"],
    ]

    static func chordsForSuffix(_ suffix: String, rootPattern: String) -> [String] {
        guard let roots = rootsByPattern[rootPattern] else { return [] }
        return roots.map { "\($0)\(suffix)" }
    }
}

struct BalloonRushStageRow: Decodable, Sendable {
    let id: UUID
    let slug: String
    let title: String
    let title_en: String?
    let description: String?
    let description_en: String?
    let stage_type: String
    let chord_suffix: String?
    let root_pattern: String?
    let allowed_chords: [String]?
    let chord_progression: [SurvivalChordProgressionEntry]?
    let time_limit_sec: Int?
    let pop_quota: Int?
    let balloon_lifetime_sec: Double?
    let max_concurrent: Int?
    let respawn_delay_sec: Double?
    let bgm_url: String?
    let key_fifths: Int?
    let production_staff_hint_mode: String?
    let production_keyboard_hint_mode: String?
    let hide_chord_names_in_battle: Bool?
    let i18n: L10n.LocalizedI18nMap?

    private enum CodingKeys: String, CodingKey {
        case id, slug, title, title_en, description, description_en, stage_type
        case chord_suffix, root_pattern, allowed_chords, chord_progression
        case time_limit_sec, pop_quota, balloon_lifetime_sec, max_concurrent, respawn_delay_sec
        case bgm_url, key_fifths, production_staff_hint_mode, production_keyboard_hint_mode
        case hide_chord_names_in_battle, i18n
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decode(String.self, forKey: .slug)
        title = try c.decode(String.self, forKey: .title)
        title_en = try c.decodeIfPresent(String.self, forKey: .title_en)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        description_en = try c.decodeIfPresent(String.self, forKey: .description_en)
        stage_type = try c.decode(String.self, forKey: .stage_type)
        chord_suffix = try c.decodeIfPresent(String.self, forKey: .chord_suffix)
        root_pattern = try c.decodeIfPresent(String.self, forKey: .root_pattern)
        allowed_chords = try c.decodeIfPresent([String].self, forKey: .allowed_chords)
        chord_progression = try c.decodeIfPresent([SurvivalChordProgressionEntry].self, forKey: .chord_progression)
        time_limit_sec = try c.decodeIfPresent(Int.self, forKey: .time_limit_sec)
        pop_quota = try c.decodeIfPresent(Int.self, forKey: .pop_quota)
        balloon_lifetime_sec = try c.decodeIfPresent(Double.self, forKey: .balloon_lifetime_sec)
        max_concurrent = try c.decodeIfPresent(Int.self, forKey: .max_concurrent)
        respawn_delay_sec = try c.decodeIfPresent(Double.self, forKey: .respawn_delay_sec)
        bgm_url = try c.decodeIfPresent(String.self, forKey: .bgm_url)
        key_fifths = try c.decodeIfPresent(Int.self, forKey: .key_fifths)
        production_staff_hint_mode = try c.decodeIfPresent(String.self, forKey: .production_staff_hint_mode)
        production_keyboard_hint_mode = try c.decodeIfPresent(String.self, forKey: .production_keyboard_hint_mode)
        hide_chord_names_in_battle = try c.decodeIfPresent(Bool.self, forKey: .hide_chord_names_in_battle)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
    }

    func toDefinition() -> BalloonRushStageDefinition {
        let st: BalloonRushStageDefinition.StageType =
            stage_type == "random" ? .random : .progression
        return BalloonRushStageDefinition(
            id: id,
            slug: slug,
            title: title,
            titleEn: title_en ?? "",
            description: description,
            descriptionEn: description_en,
            stageType: st,
            chordSuffix: chord_suffix ?? "major",
            rootPattern: root_pattern,
            allowedChordIds: allowed_chords ?? [],
            chordProgression: chord_progression,
            timeLimitSec: time_limit_sec ?? 90,
            popQuota: pop_quota ?? 20,
            balloonLifetimeSec: balloon_lifetime_sec ?? 10,
            maxConcurrent: max_concurrent ?? 5,
            respawnDelaySec: respawn_delay_sec ?? 5,
            bgmUrl: bgm_url,
            keyFifths: key_fifths ?? 0,
            productionStaffHintMode: ProductionHintMode.parse(production_staff_hint_mode),
            productionKeyboardHintMode: ProductionHintMode.parse(production_keyboard_hint_mode),
            hideChordNamesInBattle: hide_chord_names_in_battle == true,
            i18n: i18n
        )
    }
}

struct BalloonRushLessonContext: Sendable {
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
