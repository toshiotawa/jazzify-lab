import Foundation

enum CourseDifficultyTier: String, CaseIterable, Codable, Sendable {
    case tutorial
    case beginner
    case intermediate
    case advanced

    static let displayOrder: [CourseDifficultyTier] = [.tutorial, .beginner, .intermediate, .advanced]

    init(dbValue: String?) {
        if let raw = dbValue, let t = CourseDifficultyTier(rawValue: raw) {
            self = t
        } else {
            self = .beginner
        }
    }

    func sectionTitle(locale: AppLocale) -> String {
        switch self {
        case .tutorial:
            return locale == .ja ? "チュートリアル" : "Tutorial"
        case .beginner:
            return locale == .ja ? "初級" : "Beginner"
        case .intermediate:
            return locale == .ja ? "中級" : "Intermediate"
        case .advanced:
            return locale == .ja ? "上級" : "Advanced"
        }
    }

    var sortIndex: Int {
        switch self {
        case .tutorial: return 0
        case .beginner: return 1
        case .intermediate: return 2
        case .advanced: return 3
        }
    }
}

struct Course: Codable, Identifiable, Sendable {
    let id: UUID
    let title: String
    let titleEn: String?
    let description: String?
    let descriptionEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let orderIndex: Int
    let premiumOnly: Bool?
    let isTutorial: Bool?
    let audience: String?
    let difficultyTier: String?
    let isDeveloperOnly: Bool?
    let isMainCourse: Bool?
    let mainQuestInstrument: String?
    let softLandingOrder: Int?
    /// 日本のコーチングプラン専用。列が無いレスポンスでも壊れないよう optional。
    let coachingOnly: Bool? = nil

    enum CodingKeys: String, CodingKey {
        case id, title, description, i18n, audience
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case orderIndex = "order_index"
        case premiumOnly = "premium_only"
        case isTutorial = "is_tutorial"
        case difficultyTier = "difficulty_tier"
        case isDeveloperOnly = "is_developer_only"
        case isMainCourse = "is_main_course"
        case mainQuestInstrument = "main_quest_instrument"
        case softLandingOrder = "soft_landing_order"
        case coachingOnly = "coaching_only"
    }

    init(
        id: UUID,
        title: String,
        titleEn: String?,
        description: String?,
        descriptionEn: String?,
        orderIndex: Int,
        premiumOnly: Bool?,
        isTutorial: Bool?,
        audience: String?,
        difficultyTier: String?,
        isDeveloperOnly: Bool?,
        isMainCourse: Bool?,
        mainQuestInstrument: String?,
        softLandingOrder: Int?,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.title = title
        self.titleEn = titleEn
        self.description = description
        self.descriptionEn = descriptionEn
        self.i18n = i18n
        self.orderIndex = orderIndex
        self.premiumOnly = premiumOnly
        self.isTutorial = isTutorial
        self.audience = audience
        self.difficultyTier = difficultyTier
        self.isDeveloperOnly = isDeveloperOnly
        self.isMainCourse = isMainCourse
        self.mainQuestInstrument = mainQuestInstrument
        self.softLandingOrder = softLandingOrder
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        descriptionEn = try c.decodeIfPresent(String.self, forKey: .descriptionEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        orderIndex = try c.decode(Int.self, forKey: .orderIndex)
        premiumOnly = try c.decodeIfPresent(Bool.self, forKey: .premiumOnly)
        isTutorial = try c.decodeIfPresent(Bool.self, forKey: .isTutorial)
        audience = try c.decodeIfPresent(String.self, forKey: .audience)
        difficultyTier = try c.decodeIfPresent(String.self, forKey: .difficultyTier)
        isDeveloperOnly = try c.decodeIfPresent(Bool.self, forKey: .isDeveloperOnly)
        isMainCourse = try c.decodeIfPresent(Bool.self, forKey: .isMainCourse)
        mainQuestInstrument = try c.decodeIfPresent(String.self, forKey: .mainQuestInstrument)
        softLandingOrder = try c.decodeIfPresent(Int.self, forKey: .softLandingOrder)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String? {
        if locale == .ja { return description }
        let resolved = L10n.localizedField(
            i18n: i18n,
            field: "description",
            ja: description ?? "",
            en: descriptionEn,
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }

    var resolvedDifficultyTier: CourseDifficultyTier {
        CourseDifficultyTier(dbValue: difficultyTier)
    }
}

struct Lesson: Codable, Identifiable, Sendable {
    let id: UUID
    let courseId: UUID?
    let title: String
    let titleEn: String?
    let description: String?
    let descriptionEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let orderIndex: Int
    let premiumOnly: Bool?
    let blockNumber: Int?
    let blockName: String?
    let blockNameEn: String?
    let blockDescription: String?
    let blockDescriptionEn: String?

    enum CodingKeys: String, CodingKey {
        case id, title, description, i18n
        case courseId = "course_id"
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case orderIndex = "order_index"
        case premiumOnly = "premium_only"
        case blockNumber = "block_number"
        case blockName = "block_name"
        case blockNameEn = "block_name_en"
        case blockDescription = "block_description"
        case blockDescriptionEn = "block_description_en"
    }

    init(
        id: UUID,
        courseId: UUID?,
        title: String,
        titleEn: String?,
        description: String?,
        descriptionEn: String?,
        orderIndex: Int,
        premiumOnly: Bool?,
        blockNumber: Int?,
        blockName: String?,
        blockNameEn: String?,
        blockDescription: String?,
        blockDescriptionEn: String?,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.courseId = courseId
        self.title = title
        self.titleEn = titleEn
        self.description = description
        self.descriptionEn = descriptionEn
        self.i18n = i18n
        self.orderIndex = orderIndex
        self.premiumOnly = premiumOnly
        self.blockNumber = blockNumber
        self.blockName = blockName
        self.blockNameEn = blockNameEn
        self.blockDescription = blockDescription
        self.blockDescriptionEn = blockDescriptionEn
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        courseId = try c.decodeIfPresent(UUID.self, forKey: .courseId)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        descriptionEn = try c.decodeIfPresent(String.self, forKey: .descriptionEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        orderIndex = try c.decode(Int.self, forKey: .orderIndex)
        premiumOnly = try c.decodeIfPresent(Bool.self, forKey: .premiumOnly)
        blockNumber = try c.decodeIfPresent(Int.self, forKey: .blockNumber)
        blockName = try c.decodeIfPresent(String.self, forKey: .blockName)
        blockNameEn = try c.decodeIfPresent(String.self, forKey: .blockNameEn)
        blockDescription = try c.decodeIfPresent(String.self, forKey: .blockDescription)
        blockDescriptionEn = try c.decodeIfPresent(String.self, forKey: .blockDescriptionEn)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        let raw = L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
        return LessonTitleFormatting.stripQuestTitlePrefix(raw, locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String? {
        if locale == .ja { return description }
        let resolved = L10n.localizedField(
            i18n: i18n,
            field: "description",
            ja: description ?? "",
            en: descriptionEn,
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }
}

private enum LessonLocalization {
    static let tutorialBlockNameJa = "チュートリアル"
    static let tutorialBlockNameEn = "Tutorial"
}

private enum LessonTitleFormatting {
    static func stripQuestTitlePrefix(_ title: String, locale: AppLocale) -> String {
        let pattern: String
        if locale != .ja {
            pattern = #"^Quest\s+\d+[:：]\s*"#
        } else {
            pattern = #"^クエスト\d+[:：]\s*"#
        }
        return title.replacingOccurrences(of: pattern, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }

    /// Web `stripLessonSongIndexPrefix` と同様。UI がリスト番号を付けるため「1-1. 」を除去する。
    static func stripLessonSongIndexPrefix(_ title: String) -> String {
        title.replacingOccurrences(of: #"^\d+-\d+\.\s*"#, with: "", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
    }
}

extension Lesson {
    /// Web `lessonDisplayBlockName` と同様。
    func localizedBlockName(_ locale: AppLocale) -> String {
        let blockNumber = blockNumber ?? 1
        if locale != .ja {
            let localized = L10n.localizedField(i18n: i18n, field: "block_name", ja: "", en: blockNameEn, locale: locale)
            if !localized.isEmpty {
                return localized
            }
        }
        if let name = blockName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            if locale != .ja, name == LessonLocalization.tutorialBlockNameJa {
                return LessonLocalization.tutorialBlockNameEn
            }
            return name
        }
        return locale == .ja ? "ブロック \(blockNumber)" : "Block \(blockNumber)"
    }
}

extension Lesson: Hashable {
    static func == (lhs: Lesson, rhs: Lesson) -> Bool { lhs.id == rhs.id }
    func hash(into hasher: inout Hasher) { hasher.combine(id) }
}

struct LessonDetail: Codable, Identifiable, Sendable {
    let id: UUID
    let courseId: UUID?
    let title: String
    let titleEn: String?
    let description: String?
    let descriptionEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let assignmentDescription: String?
    let assignmentDescriptionEn: String?
    let lessonSongs: [LessonSong]
    let blockNumber: Int?
    let blockName: String?
    let blockNameEn: String?
    let blockDescription: String?
    let blockDescriptionEn: String?

    enum CodingKeys: String, CodingKey {
        case id, title, description, i18n
        case courseId = "course_id"
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case assignmentDescription = "assignment_description"
        case assignmentDescriptionEn = "assignment_description_en"
        case lessonSongs = "lesson_songs"
        case blockNumber = "block_number"
        case blockName = "block_name"
        case blockNameEn = "block_name_en"
        case blockDescription = "block_description"
        case blockDescriptionEn = "block_description_en"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        courseId = try c.decodeIfPresent(UUID.self, forKey: .courseId)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        descriptionEn = try c.decodeIfPresent(String.self, forKey: .descriptionEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        assignmentDescription = try c.decodeIfPresent(String.self, forKey: .assignmentDescription)
        assignmentDescriptionEn = try c.decodeIfPresent(String.self, forKey: .assignmentDescriptionEn)
        lessonSongs = try c.decode([LessonSong].self, forKey: .lessonSongs)
        blockNumber = try c.decodeIfPresent(Int.self, forKey: .blockNumber)
        blockName = try c.decodeIfPresent(String.self, forKey: .blockName)
        blockNameEn = try c.decodeIfPresent(String.self, forKey: .blockNameEn)
        blockDescription = try c.decodeIfPresent(String.self, forKey: .blockDescription)
        blockDescriptionEn = try c.decodeIfPresent(String.self, forKey: .blockDescriptionEn)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String? {
        if locale == .ja { return description }
        let resolved = L10n.localizedField(
            i18n: i18n,
            field: "description",
            ja: description ?? "",
            en: descriptionEn,
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }

    func localizedAssignmentDescription(_ locale: AppLocale) -> String? {
        if locale == .ja {
            if let ja = assignmentDescription, !ja.isEmpty { return ja }
            if let en = assignmentDescriptionEn, !en.isEmpty { return en }
            return nil
        }
        let resolved = L10n.localizedField(
            i18n: i18n,
            field: "assignment_description",
            ja: assignmentDescription ?? "",
            en: assignmentDescriptionEn,
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }
}

struct BalloonRushStageSummary: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String?
    let title: String
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?
    /// Web `BalloonRushStageRow.stage_type`（nil は progression とみなす）
    let stageType: String?
    let timeLimitSec: Int?
    let popQuota: Int?

    enum CodingKeys: String, CodingKey {
        case id, slug, title, i18n
        case titleEn = "title_en"
        case stageType = "stage_type"
        case timeLimitSec = "time_limit_sec"
        case popQuota = "pop_quota"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decodeIfPresent(String.self, forKey: .slug)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        stageType = try c.decodeIfPresent(String.self, forKey: .stageType)
        timeLimitSec = try c.decodeIfPresent(Int.self, forKey: .timeLimitSec)
        popQuota = try c.decodeIfPresent(Int.self, forKey: .popQuota)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func lessonRequirementModeLabel(locale: AppLocale) -> String {
        if stageType == "random" {
            return locale == .ja ? "ランダムコード" : "Random chords"
        }
        return locale == .ja ? "プログレッションコード" : "Progression chords"
    }

    /// ボディのみ（プレフィックスなし）。Web `buildBalloonRushLessonRequirementDisplay` と同文言。
    func lessonClearConditionBody(locale: AppLocale, timeLimit: Int, popQuota: Int) -> String {
        locale == .ja
            ? "\(timeLimit)秒以内に風船を\(popQuota)個割る"
            : "pop \(popQuota) balloons within \(timeLimit)s"
    }
}

struct VideoLessonStageSummary: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String?
    let title: String
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let videoUrl: String?
    let videoUrlEn: String?
    let durationSec: Double?
    let durationEnSec: Double?
    let thumbnailUrl: String?
    let thumbnailUrlEn: String?
    let requiredWatchRatio: Double?

    enum CodingKeys: String, CodingKey {
        case id, slug, title, i18n
        case titleEn = "title_en"
        case videoUrl = "video_url"
        case videoUrlEn = "video_url_en"
        case durationSec = "duration_sec"
        case durationEnSec = "duration_en_sec"
        case thumbnailUrl = "thumbnail_url"
        case thumbnailUrlEn = "thumbnail_url_en"
        case requiredWatchRatio = "required_watch_ratio"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decodeIfPresent(String.self, forKey: .slug)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        videoUrl = try c.decodeIfPresent(String.self, forKey: .videoUrl)
        videoUrlEn = try c.decodeIfPresent(String.self, forKey: .videoUrlEn)
        durationSec = try c.decodeIfPresent(Double.self, forKey: .durationSec)
        durationEnSec = try c.decodeIfPresent(Double.self, forKey: .durationEnSec)
        thumbnailUrl = try c.decodeIfPresent(String.self, forKey: .thumbnailUrl)
        thumbnailUrlEn = try c.decodeIfPresent(String.self, forKey: .thumbnailUrlEn)
        requiredWatchRatio = try c.decodeIfPresent(Double.self, forKey: .requiredWatchRatio)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func resolvedVideoURL(locale: AppLocale) -> URL? {
        let ja = videoUrl?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        let en = videoUrlEn?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if locale != .ja, !en.isEmpty {
            return URL(string: en)
        }
        guard !ja.isEmpty else { return nil }
        return URL(string: ja)
    }

    func resolvedLocaleKey(locale: AppLocale) -> String {
        let en = videoUrlEn?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if locale != .ja, !en.isEmpty {
            return "en"
        }
        return "ja"
    }

    var effectiveRequiredWatchRatio: Double {
        let r = requiredWatchRatio ?? 0.9
        return min(1, max(0.5, r))
    }
}

/// `lesson_songs` からネストで取得する `trainings` の要約（一覧・詳細表示用）。
struct TrainingRowSummary: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String?
    let titleJa: String
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?

    enum CodingKeys: String, CodingKey {
        case id, slug, i18n
        case titleJa = "title_ja"
        case titleEn = "title_en"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decodeIfPresent(String.self, forKey: .slug)
        titleJa = try c.decode(String.self, forKey: .titleJa)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: titleJa, en: titleEn, locale: locale)
    }
}

/// `lesson_songs` からネストで取得する `training_goal_set_items` 行。
struct TrainingGoalSetItemSummary: Codable, Sendable, Equatable {
    let trainingId: UUID
    let targetRank: TrainingLetterRank
    let sortOrder: Int

    enum CodingKeys: String, CodingKey {
        case trainingId = "training_id"
        case targetRank = "target_rank"
        case sortOrder = "sort_order"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        trainingId = try container.decode(UUID.self, forKey: .trainingId)
        let rankRaw = try container.decode(String.self, forKey: .targetRank)
        targetRank = TrainingLetterRank(rawValue: rankRaw) ?? .C
        sortOrder = try container.decode(Int.self, forKey: .sortOrder)
    }
}

/// `lesson_songs` からネストで取得する `training_goal_sets` の要約（一覧・詳細表示用）。
struct TrainingGoalSetSummary: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String?
    let titleJa: String
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let items: [TrainingGoalSetItemSummary]

    enum CodingKeys: String, CodingKey {
        case id, slug, i18n
        case titleJa = "title_ja"
        case titleEn = "title_en"
        case items = "training_goal_set_items"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        slug = try container.decodeIfPresent(String.self, forKey: .slug)
        titleJa = try container.decode(String.self, forKey: .titleJa)
        titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: container, forKey: .i18n)
        items = (try container.decodeIfPresent([TrainingGoalSetItemSummary].self, forKey: .items) ?? [])
            .sorted { $0.sortOrder < $1.sortOrder }
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: titleJa, en: titleEn, locale: locale)
    }

    var goalSetItems: [TrainingGoalSetItem] {
        items.map {
            TrainingGoalSetItem(
                trainingId: $0.trainingId,
                targetRank: $0.targetRank,
                sortOrder: $0.sortOrder
            )
        }
    }
}

/// `lesson_songs` からネストで取得する `defense_stages` の要約（一覧・詳細表示用）。
struct DefenseStageSummary: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String?
    let title: String
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let surviveSeconds: Int?
    let difficultyLevel: Int?
    let callResponseLaps: Int?

    enum CodingKeys: String, CodingKey {
        case id, slug, title, i18n
        case titleEn = "title_en"
        case surviveSeconds = "survive_seconds"
        case difficultyLevel = "difficulty_level"
        case callResponseLaps = "call_response_laps"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decodeIfPresent(String.self, forKey: .slug)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        surviveSeconds = try c.decodeIfPresent(Int.self, forKey: .surviveSeconds)
        difficultyLevel = try c.decodeIfPresent(Int.self, forKey: .difficultyLevel)
        callResponseLaps = try c.decodeIfPresent(Int.self, forKey: .callResponseLaps)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }
}

struct LessonSong: Codable, Identifiable, Sendable {
    let id: UUID
    let lessonId: UUID
    let songId: UUID?
    let fantasyStageId: UUID?
    let earTrainingStageId: UUID?
    let isBalloonRush: Bool?
    let balloonRushStageId: UUID?
    let isVideoLesson: Bool?
    let videoLessonStageId: UUID?
    let isDefense: Bool?
    let isInputTutorial: Bool?
    let defenseStageId: UUID?
    let isTraining: Bool?
    let trainingId: UUID?
    let isTrainingGoalSet: Bool?
    let trainingGoalSetId: UUID?
    let isFantasy: Bool
    let isSurvival: Bool?
    let isSurvivalTutorial: Bool?
    let survivalTutorialScriptId: String?
    let isEarTraining: Bool?
    let isEarTrainingTutorial: Bool?
    let earTrainingTutorialScriptId: String?
    let survivalStageNumber: Int?
    /// Web `lesson_songs.survival_map_category`。nil のときアプリ側では basic。
    let survivalMapCategory: String?
    let survivalCompositeConfig: SurvivalLessonCompositeConfig?
    /// Web `lesson_songs.survival_random_chords`。Random 課題のカスタム出題プール。
    let survivalRandomChords: [SurvivalLessonRandomChordEntry]?
    let survivalLessonOverrides: SurvivalLessonOverrides?
    let overrideProductionStaffHintMode: String?
    let overrideProductionKeyboardHintMode: String?
    let clearConditions: LessonClearConditions?
    /// 表示用。false のとき任意課題（クエスト完了ボタン条件には含めない）。
    let isClearRequired: Bool?
    let orderIndex: Int?
    let title: String?
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let fantasyStage: FantasyStage?
    let earTrainingStage: EarTrainingStage?
    let balloonRushStage: BalloonRushStageSummary?
    let videoLessonStage: VideoLessonStageSummary?
    let defenseStage: DefenseStageSummary?
    let training: TrainingRowSummary?
    let trainingGoalSet: TrainingGoalSetSummary?

    enum CodingKeys: String, CodingKey {
        case id, title, i18n
        case titleEn = "title_en"
        case lessonId = "lesson_id"
        case songId = "song_id"
        case fantasyStageId = "fantasy_stage_id"
        case earTrainingStageId = "ear_training_stage_id"
        case isBalloonRush = "is_balloon_rush"
        case balloonRushStageId = "balloon_rush_stage_id"
        case balloonRushStage = "balloon_rush_stage"
        case isVideoLesson = "is_video_lesson"
        case videoLessonStageId = "video_lesson_stage_id"
        case videoLessonStage
        case isDefense = "is_defense"
        case isInputTutorial = "is_input_tutorial"
        case defenseStageId = "defense_stage_id"
        case defenseStage
        case isTraining = "is_training"
        case trainingId = "training_id"
        case training
        case isTrainingGoalSet = "is_training_goal_set"
        case trainingGoalSetId = "training_goal_set_id"
        case trainingGoalSet = "training_goal_set"
        case isFantasy = "is_fantasy"
        case isSurvival = "is_survival"
        case isSurvivalTutorial = "is_survival_tutorial"
        case survivalTutorialScriptId = "survival_tutorial_script_id"
        case isEarTraining = "is_ear_training"
        case isEarTrainingTutorial = "is_ear_training_tutorial"
        case earTrainingTutorialScriptId = "ear_training_tutorial_script_id"
        case survivalStageNumber = "survival_stage_number"
        case survivalMapCategory = "survival_map_category"
        case survivalCompositeConfig = "survival_composite_config"
        case survivalRandomChords = "survival_random_chords"
        case survivalLessonOverrides = "survival_lesson_overrides"
        case overrideProductionStaffHintMode = "override_production_staff_hint_mode"
        case overrideProductionKeyboardHintMode = "override_production_keyboard_hint_mode"
        case clearConditions = "clear_conditions"
        case isClearRequired = "is_clear_required"
        case orderIndex = "order_index"
        case fantasyStage
        case earTrainingStage
    }

    init(
        id: UUID,
        lessonId: UUID,
        songId: UUID?,
        fantasyStageId: UUID?,
        earTrainingStageId: UUID?,
        isBalloonRush: Bool?,
        balloonRushStageId: UUID?,
        isVideoLesson: Bool?,
        videoLessonStageId: UUID?,
        isDefense: Bool?,
        isInputTutorial: Bool?,
        defenseStageId: UUID?,
        isTraining: Bool?,
        trainingId: UUID?,
        isTrainingGoalSet: Bool?,
        trainingGoalSetId: UUID?,
        isFantasy: Bool,
        isSurvival: Bool?,
        isSurvivalTutorial: Bool?,
        survivalTutorialScriptId: String?,
        isEarTraining: Bool?,
        isEarTrainingTutorial: Bool?,
        earTrainingTutorialScriptId: String?,
        survivalStageNumber: Int?,
        survivalMapCategory: String?,
        survivalCompositeConfig: SurvivalLessonCompositeConfig?,
        survivalRandomChords: [SurvivalLessonRandomChordEntry]?,
        survivalLessonOverrides: SurvivalLessonOverrides?,
        overrideProductionStaffHintMode: String?,
        overrideProductionKeyboardHintMode: String?,
        clearConditions: LessonClearConditions?,
        isClearRequired: Bool?,
        orderIndex: Int?,
        title: String?,
        titleEn: String?,
        fantasyStage: FantasyStage?,
        earTrainingStage: EarTrainingStage?,
        balloonRushStage: BalloonRushStageSummary?,
        videoLessonStage: VideoLessonStageSummary?,
        defenseStage: DefenseStageSummary?,
        training: TrainingRowSummary?,
        trainingGoalSet: TrainingGoalSetSummary?,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.lessonId = lessonId
        self.songId = songId
        self.fantasyStageId = fantasyStageId
        self.earTrainingStageId = earTrainingStageId
        self.isBalloonRush = isBalloonRush
        self.balloonRushStageId = balloonRushStageId
        self.isVideoLesson = isVideoLesson
        self.videoLessonStageId = videoLessonStageId
        self.isDefense = isDefense
        self.isInputTutorial = isInputTutorial
        self.defenseStageId = defenseStageId
        self.isTraining = isTraining
        self.trainingId = trainingId
        self.isTrainingGoalSet = isTrainingGoalSet
        self.trainingGoalSetId = trainingGoalSetId
        self.isFantasy = isFantasy
        self.isSurvival = isSurvival
        self.isSurvivalTutorial = isSurvivalTutorial
        self.survivalTutorialScriptId = survivalTutorialScriptId
        self.isEarTraining = isEarTraining
        self.isEarTrainingTutorial = isEarTrainingTutorial
        self.earTrainingTutorialScriptId = earTrainingTutorialScriptId
        self.survivalStageNumber = survivalStageNumber
        self.survivalMapCategory = survivalMapCategory
        self.survivalCompositeConfig = survivalCompositeConfig
        self.survivalRandomChords = survivalRandomChords
        self.survivalLessonOverrides = survivalLessonOverrides
        self.overrideProductionStaffHintMode = overrideProductionStaffHintMode
        self.overrideProductionKeyboardHintMode = overrideProductionKeyboardHintMode
        self.clearConditions = clearConditions
        self.isClearRequired = isClearRequired
        self.orderIndex = orderIndex
        self.title = title
        self.titleEn = titleEn
        self.i18n = i18n
        self.fantasyStage = fantasyStage
        self.earTrainingStage = earTrainingStage
        self.balloonRushStage = balloonRushStage
        self.videoLessonStage = videoLessonStage
        self.defenseStage = defenseStage
        self.training = training
        self.trainingGoalSet = trainingGoalSet
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        lessonId = try c.decode(UUID.self, forKey: .lessonId)
        songId = try c.decodeIfPresent(UUID.self, forKey: .songId)
        fantasyStageId = try c.decodeIfPresent(UUID.self, forKey: .fantasyStageId)
        earTrainingStageId = try c.decodeIfPresent(UUID.self, forKey: .earTrainingStageId)
        isBalloonRush = try c.decodeIfPresent(Bool.self, forKey: .isBalloonRush)
        balloonRushStageId = try c.decodeIfPresent(UUID.self, forKey: .balloonRushStageId)
        isVideoLesson = try c.decodeIfPresent(Bool.self, forKey: .isVideoLesson)
        videoLessonStageId = try c.decodeIfPresent(UUID.self, forKey: .videoLessonStageId)
        isDefense = try c.decodeIfPresent(Bool.self, forKey: .isDefense)
        isInputTutorial = try c.decodeIfPresent(Bool.self, forKey: .isInputTutorial)
        defenseStageId = try c.decodeIfPresent(UUID.self, forKey: .defenseStageId)
        isTraining = try c.decodeIfPresent(Bool.self, forKey: .isTraining)
        trainingId = try c.decodeIfPresent(UUID.self, forKey: .trainingId)
        isTrainingGoalSet = try c.decodeIfPresent(Bool.self, forKey: .isTrainingGoalSet)
        trainingGoalSetId = try c.decodeIfPresent(UUID.self, forKey: .trainingGoalSetId)
        isFantasy = try c.decode(Bool.self, forKey: .isFantasy)
        isSurvival = try c.decodeIfPresent(Bool.self, forKey: .isSurvival)
        isSurvivalTutorial = try c.decodeIfPresent(Bool.self, forKey: .isSurvivalTutorial)
        survivalTutorialScriptId = try c.decodeIfPresent(String.self, forKey: .survivalTutorialScriptId)
        isEarTraining = try c.decodeIfPresent(Bool.self, forKey: .isEarTraining)
        isEarTrainingTutorial = try c.decodeIfPresent(Bool.self, forKey: .isEarTrainingTutorial)
        earTrainingTutorialScriptId = try c.decodeIfPresent(String.self, forKey: .earTrainingTutorialScriptId)
        survivalStageNumber = try c.decodeIfPresent(Int.self, forKey: .survivalStageNumber)
        survivalMapCategory = try c.decodeIfPresent(String.self, forKey: .survivalMapCategory)
        survivalCompositeConfig = try c.decodeIfPresent(SurvivalLessonCompositeConfig.self, forKey: .survivalCompositeConfig)
        survivalRandomChords = try c.decodeIfPresent([SurvivalLessonRandomChordEntry].self, forKey: .survivalRandomChords)
        survivalLessonOverrides = try c.decodeIfPresent(SurvivalLessonOverrides.self, forKey: .survivalLessonOverrides)
        overrideProductionStaffHintMode = try c.decodeIfPresent(String.self, forKey: .overrideProductionStaffHintMode)
        overrideProductionKeyboardHintMode = try c.decodeIfPresent(String.self, forKey: .overrideProductionKeyboardHintMode)
        clearConditions = try c.decodeIfPresent(LessonClearConditions.self, forKey: .clearConditions)
        isClearRequired = try c.decodeIfPresent(Bool.self, forKey: .isClearRequired)
        orderIndex = try c.decodeIfPresent(Int.self, forKey: .orderIndex)
        title = try c.decodeIfPresent(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        fantasyStage = try c.decodeIfPresent(FantasyStage.self, forKey: .fantasyStage)
        earTrainingStage = try c.decodeIfPresent(EarTrainingStage.self, forKey: .earTrainingStage)
        balloonRushStage = try c.decodeIfPresent(BalloonRushStageSummary.self, forKey: .balloonRushStage)
        videoLessonStage = try c.decodeIfPresent(VideoLessonStageSummary.self, forKey: .videoLessonStage)
        defenseStage = try c.decodeIfPresent(DefenseStageSummary.self, forKey: .defenseStage)
        training = try c.decodeIfPresent(TrainingRowSummary.self, forKey: .training)
        trainingGoalSet = try c.decodeIfPresent(TrainingGoalSetSummary.self, forKey: .trainingGoalSet)
    }
}

struct EarTrainingStage: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String?
    let title: String
    let titleEn: String?
    let description: String?
    let descriptionEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let bpm: Int?
    let timeLimitSec: Int?
    let mode: EarTrainingMode?
    let quizDurationSeconds: Int?
    let quizRequiredCorrectCount: Int?
    let showKeyboardHintsInBattle: Bool?
    /// Web `osmd_hp_passes`。未配信アプリは未知キーを無視する。nil は従来の敵HP（目安2周）。
    let osmdHpPasses: Int? = nil

    enum CodingKeys: String, CodingKey {
        case id, slug, title, description, i18n, bpm, mode
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case timeLimitSec = "time_limit_sec"
        case quizDurationSeconds = "quiz_duration_seconds"
        case quizRequiredCorrectCount = "quiz_required_correct_count"
        case showKeyboardHintsInBattle = "show_keyboard_hints_in_battle"
        case osmdHpPasses = "osmd_hp_passes"
    }

    init(
        id: UUID,
        slug: String?,
        title: String,
        titleEn: String?,
        description: String?,
        descriptionEn: String?,
        bpm: Int?,
        timeLimitSec: Int?,
        mode: EarTrainingMode?,
        quizDurationSeconds: Int?,
        quizRequiredCorrectCount: Int?,
        showKeyboardHintsInBattle: Bool?,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.slug = slug
        self.title = title
        self.titleEn = titleEn
        self.description = description
        self.descriptionEn = descriptionEn
        self.i18n = i18n
        self.bpm = bpm
        self.timeLimitSec = timeLimitSec
        self.mode = mode
        self.quizDurationSeconds = quizDurationSeconds
        self.quizRequiredCorrectCount = quizRequiredCorrectCount
        self.showKeyboardHintsInBattle = showKeyboardHintsInBattle
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decodeIfPresent(String.self, forKey: .slug)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        descriptionEn = try c.decodeIfPresent(String.self, forKey: .descriptionEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        bpm = try c.decodeIfPresent(Int.self, forKey: .bpm)
        timeLimitSec = try c.decodeIfPresent(Int.self, forKey: .timeLimitSec)
        mode = try c.decodeIfPresent(EarTrainingMode.self, forKey: .mode)
        quizDurationSeconds = try c.decodeIfPresent(Int.self, forKey: .quizDurationSeconds)
        quizRequiredCorrectCount = try c.decodeIfPresent(Int.self, forKey: .quizRequiredCorrectCount)
        showKeyboardHintsInBattle = try c.decodeIfPresent(Bool.self, forKey: .showKeyboardHintsInBattle)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        if locale == .ja {
            return title
        }
        return L10n.localizedField(i18n: i18n, field: "title", ja: "", en: titleEn, locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String? {
        if locale == .ja {
            return description
        }
        let resolved = L10n.localizedField(i18n: i18n, field: "description", ja: "", en: descriptionEn, locale: locale)
        return resolved.isEmpty ? nil : resolved
    }

    func battleClearConditionText(locale: AppLocale) -> String {
        let isEnglish = locale != .ja
        switch mode ?? .phrase {
        case .chordQuiz:
            let r = max(1, quizRequiredCorrectCount ?? 80)
            return isEnglish
                ? "Answer at least \(r) questions correctly."
                : "\(r)問以上正解"
        case .chordOSMD:
            if let passes = osmdHpPasses, passes >= 1, passes != 2 {
                return isEnglish
                    ? "Reduce the enemy HP to 0. Clearing all targets in \(passes) passes is the default goal."
                    : "敵HPを0にする。全問正解なら譜面\(passes)周が目安。"
            }
            return isEnglish
                ? "Reduce the enemy HP to 0. Clearing all targets in two passes is the default goal."
                : "敵HPを0にする。全問正解なら譜面2周が目安。"
        case .chordPrecision:
            return isEnglish
                ? "Achieve 70% or more GOOD notes."
                : "GOOD率70%以上でクリア"
        case .chordVoicing, .phrase, .adlib, .phrasePairAdlib, .adlibCallResponse:
            return isEnglish
                ? "Reduce the enemy HP to 0 within the time limit."
                : "制限時間以内に敵HPを0にする"
        }
    }
}

enum LessonMediaLocaleScope: String, Codable, Sendable {
    case jaOnly = "ja_only"
    case enOnly = "en_only"
    case both = "both"

    func isVisible(for appLocale: AppLocale) -> Bool {
        switch self {
        case .both:
            return true
        case .jaOnly:
            return appLocale == .ja
        case .enOnly:
            return appLocale != .ja
        }
    }
}

struct LessonClearConditions: Codable, Sendable {
    let key: Int?
    let speed: Double?
    let rank: String?
    let count: Int?
    let notationSetting: String?
    let requiresDays: Bool?
    let dailyCount: Int?

    enum CodingKeys: String, CodingKey {
        case key, speed, rank, count
        case notationSetting = "notation_setting"
        case requiresDays = "requires_days"
        case dailyCount = "daily_count"
    }
}

struct LessonVideoResource: Codable, Identifiable, Sendable {
    let id: UUID
    let lessonId: UUID
    let vimeoUrl: String
    let orderIndex: Int
    let videoUrl: String?
    let r2Key: String?
    let contentType: String?
    let localeScope: LessonMediaLocaleScope?

    enum CodingKeys: String, CodingKey {
        case id
        case lessonId = "lesson_id"
        case vimeoUrl = "vimeo_url"
        case orderIndex = "order_index"
        case videoUrl = "video_url"
        case r2Key = "r2_key"
        case contentType = "content_type"
        case localeScope = "locale_scope"
    }

    func isVisible(for appLocale: AppLocale) -> Bool {
        (localeScope ?? .both).isVisible(for: appLocale)
    }
}

struct LessonAttachmentResource: Codable, Identifiable, Sendable {
    let id: UUID
    let lessonId: UUID
    let fileName: String
    let url: String
    let r2Key: String
    let contentType: String?
    let size: Int?
    let orderIndex: Int
    let platinumOnly: Bool
    let localeScope: LessonMediaLocaleScope?

    enum CodingKeys: String, CodingKey {
        case id, url, size
        case lessonId = "lesson_id"
        case fileName = "file_name"
        case r2Key = "r2_key"
        case contentType = "content_type"
        case orderIndex = "order_index"
        case platinumOnly = "platinum_only"
        case localeScope = "locale_scope"
    }

    func isVisible(for appLocale: AppLocale) -> Bool {
        (localeScope ?? .both).isVisible(for: appLocale)
    }
}

struct LessonRequirementProgressRow: Codable, Identifiable, Sendable {
    let id: UUID
    let userId: UUID
    let lessonId: UUID
    let songId: UUID?
    let lessonSongId: UUID?
    let clearCount: Int
    let clearDates: [String]
    let bestRank: String?
    let isCompleted: Bool
    let clearSource: String? = nil
    let dailyProgress: [String: LessonRequirementDailyProgress]?

    enum CodingKeys: String, CodingKey {
        case id
        case userId = "user_id"
        case lessonId = "lesson_id"
        case songId = "song_id"
        case lessonSongId = "lesson_song_id"
        case clearCount = "clear_count"
        case clearDates = "clear_dates"
        case bestRank = "best_rank"
        case isCompleted = "is_completed"
        case clearSource = "clear_source"
        case dailyProgress = "daily_progress"
    }
}

struct LessonRequirementDailyProgress: Codable, Sendable {
    let count: Int
    let completed: Bool
}

extension LessonDetail {
    /// Web `lessonDisplayBlockName` と同様。
    func localizedBlockName(_ locale: AppLocale) -> String {
        let blockNumber = blockNumber ?? 1
        if locale != .ja {
            let localized = L10n.localizedField(i18n: i18n, field: "block_name", ja: "", en: blockNameEn, locale: locale)
            if !localized.isEmpty {
                return localized
            }
        }
        if let name = blockName?.trimmingCharacters(in: .whitespacesAndNewlines), !name.isEmpty {
            if locale != .ja, name == LessonLocalization.tutorialBlockNameJa {
                return LessonLocalization.tutorialBlockNameEn
            }
            return name
        }
        return locale == .ja ? "ブロック \(blockNumber)" : "Block \(blockNumber)"
    }
}

extension LessonSong {
    /// Web `lessonSongDisplayTitle` と同様。非日本語 UI では `i18n[locale].title -> title_en -> i18n.en.title`（日本語へフォールバックしない）。
    /// 先頭の「1-1. 」は除去する（リスト側で `2.` を付けるため）。
    func localizedTitle(_ locale: AppLocale) -> String? {
        if locale != .ja {
            let raw = L10n.localizedField(i18n: i18n, field: "title", ja: "", en: titleEn, locale: locale)
            guard !raw.isEmpty else {
                return nil
            }
            let stripped = LessonTitleFormatting.stripLessonSongIndexPrefix(raw)
            return stripped.isEmpty ? nil : stripped
        }
        guard let ja = title?.trimmingCharacters(in: .whitespacesAndNewlines), !ja.isEmpty else {
            return nil
        }
        let stripped = LessonTitleFormatting.stripLessonSongIndexPrefix(ja)
        return stripped.isEmpty ? nil : stripped
    }
}
