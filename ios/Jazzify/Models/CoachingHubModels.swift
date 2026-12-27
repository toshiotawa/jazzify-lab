import Foundation

struct CoachingDashboardBannerRow: Codable, Identifiable, Sendable {
    let id: UUID
    let platform: String
    let locale: String
    let audienceState: String
    let badgeText: String
    let title: String
    let body: String
    let actionLabel: String
    let actionTarget: String
    let isPublished: Bool

    enum CodingKeys: String, CodingKey {
        case id, platform, locale, title, body
        case audienceState = "audience_state"
        case badgeText = "badge_text"
        case actionLabel = "action_label"
        case actionTarget = "action_target"
        case isPublished = "is_published"
    }
}

struct CoachingCycleRow: Codable, Identifiable, Sendable {
    let id: UUID
    let userId: UUID
    let cycleNumber: Int
    let title: String
    let titleEn: String
    let goalSummary: String
    let goalSummaryEn: String
    let startDate: String
    let endDate: String
    let status: String

    enum CodingKeys: String, CodingKey {
        case id, title, status
        case userId = "user_id"
        case cycleNumber = "cycle_number"
        case titleEn = "title_en"
        case goalSummary = "goal_summary"
        case goalSummaryEn = "goal_summary_en"
        case startDate = "start_date"
        case endDate = "end_date"
    }
}

enum CoachingCompletionStatus: String, Codable, Sendable, Equatable {
    case incomplete
    case partial
    case full
}

struct CoachingDayRow: Codable, Identifiable, Sendable {
    let id: UUID
    let cycleId: UUID
    let userId: UUID
    let dayNumber: Int
    let scheduledDate: String
    let title: String
    let titleEn: String
    let coachMessage: String
    let coachMessageEn: String
    let isCompleted: Bool
    let clearSource: String?
    let completionStatus: String?

    enum CodingKeys: String, CodingKey {
        case id, title
        case cycleId = "cycle_id"
        case userId = "user_id"
        case dayNumber = "day_number"
        case scheduledDate = "scheduled_date"
        case titleEn = "title_en"
        case coachMessage = "coach_message"
        case coachMessageEn = "coach_message_en"
        case isCompleted = "is_completed"
        case clearSource = "clear_source"
        case completionStatus = "completion_status"
    }

    init(
        id: UUID,
        cycleId: UUID,
        userId: UUID,
        dayNumber: Int,
        scheduledDate: String,
        title: String,
        titleEn: String,
        coachMessage: String,
        coachMessageEn: String,
        isCompleted: Bool,
        clearSource: String? = nil,
        completionStatus: String? = nil
    ) {
        self.id = id
        self.cycleId = cycleId
        self.userId = userId
        self.dayNumber = dayNumber
        self.scheduledDate = scheduledDate
        self.title = title
        self.titleEn = titleEn
        self.coachMessage = coachMessage
        self.coachMessageEn = coachMessageEn
        self.isCompleted = isCompleted
        self.clearSource = clearSource
        self.completionStatus = completionStatus
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        cycleId = try container.decode(UUID.self, forKey: .cycleId)
        userId = try container.decode(UUID.self, forKey: .userId)
        dayNumber = try container.decode(Int.self, forKey: .dayNumber)
        scheduledDate = try container.decode(String.self, forKey: .scheduledDate)
        title = try container.decodeIfPresent(String.self, forKey: .title) ?? ""
        titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn) ?? ""
        coachMessage = try container.decodeIfPresent(String.self, forKey: .coachMessage) ?? ""
        coachMessageEn = try container.decodeIfPresent(String.self, forKey: .coachMessageEn) ?? ""
        isCompleted = try container.decodeIfPresent(Bool.self, forKey: .isCompleted) ?? false
        clearSource = try container.decodeIfPresent(String.self, forKey: .clearSource)
        completionStatus = try container.decodeIfPresent(String.self, forKey: .completionStatus)
    }
}

struct CoachingDayTaskRow: Codable, Identifiable, Sendable {
    let id: UUID
    let dayId: UUID
    let userId: UUID
    let orderIndex: Int
    let taskType: String
    let title: String
    let titleEn: String
    let description: String
    let descriptionEn: String
    let slideId: UUID?
    let slideTitle: String?
    let slideTitleEn: String?
    let slideI18n: L10n.LocalizedI18nMap?
    let slideCourseSlug: String?
    let targetRefId: String?
    let launchConfig: [String: CoachingJSONValue]
    let clearConditions: [String: CoachingJSONValue]
    let isRequired: Bool
    let isCompleted: Bool
    let clearSource: String?
    let completionNote: String
    var earTrainingMode: String?
    var goalSetTargetRankSummary: String?

    private struct CourseSlugJoin: Codable, Sendable {
        let slug: String?
    }

    private struct SlideTitleJoin: Codable, Sendable {
        let title: String?
        let titleEn: String?
        let i18n: L10n.LocalizedI18nMap?
        let course: CourseSlugJoin?

        enum CodingKeys: String, CodingKey {
            case title, i18n, course
            case titleEn = "title_en"
        }

        init(from decoder: Decoder) throws {
            let container = try decoder.container(keyedBy: CodingKeys.self)
            title = try container.decodeIfPresent(String.self, forKey: .title)
            titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn)
            i18n = L10n.decodeI18n(from: container, forKey: .i18n)
            if let single = try? container.decodeIfPresent(CourseSlugJoin.self, forKey: .course) {
                course = single
            } else if let array = try? container.decodeIfPresent([CourseSlugJoin].self, forKey: .course) {
                course = array.first
            } else {
                course = nil
            }
        }
    }

    enum CodingKeys: String, CodingKey {
        case id, title, description, slide
        case dayId = "day_id"
        case userId = "user_id"
        case orderIndex = "order_index"
        case taskType = "task_type"
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case slideId = "slide_id"
        case targetRefId = "target_ref_id"
        case launchConfig = "launch_config"
        case clearConditions = "clear_conditions"
        case isRequired = "is_required"
        case isCompleted = "is_completed"
        case clearSource = "clear_source"
        case completionNote = "completion_note"
    }

    init(
        id: UUID,
        dayId: UUID,
        userId: UUID,
        orderIndex: Int,
        taskType: String,
        title: String,
        titleEn: String,
        description: String,
        descriptionEn: String,
        slideId: UUID?,
        slideTitle: String? = nil,
        slideTitleEn: String? = nil,
        slideCourseSlug: String? = nil,
        targetRefId: String?,
        launchConfig: [String: CoachingJSONValue],
        clearConditions: [String: CoachingJSONValue],
        isRequired: Bool,
        isCompleted: Bool,
        clearSource: String? = nil,
        completionNote: String,
        earTrainingMode: String? = nil,
        goalSetTargetRankSummary: String? = nil,
        slideI18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.dayId = dayId
        self.userId = userId
        self.orderIndex = orderIndex
        self.taskType = taskType
        self.title = title
        self.titleEn = titleEn
        self.description = description
        self.descriptionEn = descriptionEn
        self.slideId = slideId
        self.slideTitle = slideTitle
        self.slideTitleEn = slideTitleEn
        self.slideI18n = slideI18n
        self.slideCourseSlug = slideCourseSlug
        self.targetRefId = targetRefId
        self.launchConfig = launchConfig
        self.clearConditions = clearConditions
        self.isRequired = isRequired
        self.isCompleted = isCompleted
        self.clearSource = clearSource
        self.completionNote = completionNote
        self.earTrainingMode = earTrainingMode
        self.goalSetTargetRankSummary = goalSetTargetRankSummary
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        dayId = try container.decode(UUID.self, forKey: .dayId)
        userId = try container.decode(UUID.self, forKey: .userId)
        orderIndex = try container.decodeIfPresent(Int.self, forKey: .orderIndex) ?? 0
        taskType = try container.decode(String.self, forKey: .taskType)
        title = try container.decodeIfPresent(String.self, forKey: .title) ?? ""
        titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn) ?? ""
        description = try container.decodeIfPresent(String.self, forKey: .description) ?? ""
        descriptionEn = try container.decodeIfPresent(String.self, forKey: .descriptionEn) ?? ""
        slideId = try container.decodeIfPresent(UUID.self, forKey: .slideId)
        if let join = try? container.decodeIfPresent(SlideTitleJoin.self, forKey: .slide) {
            slideTitle = join.title
            slideTitleEn = join.titleEn
            slideI18n = join.i18n
            slideCourseSlug = join.course?.slug
        } else if let joins = try? container.decodeIfPresent([SlideTitleJoin].self, forKey: .slide),
                  let first = joins.first {
            slideTitle = first.title
            slideTitleEn = first.titleEn
            slideI18n = first.i18n
            slideCourseSlug = first.course?.slug
        } else {
            slideTitle = nil
            slideTitleEn = nil
            slideI18n = nil
            slideCourseSlug = nil
        }
        targetRefId = try container.decodeIfPresent(String.self, forKey: .targetRefId)
        launchConfig = try container.decodeIfPresent([String: CoachingJSONValue].self, forKey: .launchConfig) ?? [:]
        clearConditions = try container.decodeIfPresent([String: CoachingJSONValue].self, forKey: .clearConditions) ?? [:]
        isRequired = try container.decodeIfPresent(Bool.self, forKey: .isRequired) ?? true
        isCompleted = try container.decodeIfPresent(Bool.self, forKey: .isCompleted) ?? false
        clearSource = try container.decodeIfPresent(String.self, forKey: .clearSource)
        completionNote = try container.decodeIfPresent(String.self, forKey: .completionNote) ?? ""
        earTrainingMode = nil
        goalSetTargetRankSummary = nil
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(id, forKey: .id)
        try container.encode(dayId, forKey: .dayId)
        try container.encode(userId, forKey: .userId)
        try container.encode(orderIndex, forKey: .orderIndex)
        try container.encode(taskType, forKey: .taskType)
        try container.encode(title, forKey: .title)
        try container.encode(titleEn, forKey: .titleEn)
        try container.encode(description, forKey: .description)
        try container.encode(descriptionEn, forKey: .descriptionEn)
        try container.encodeIfPresent(slideId, forKey: .slideId)
        try container.encodeIfPresent(targetRefId, forKey: .targetRefId)
        try container.encode(launchConfig, forKey: .launchConfig)
        try container.encode(clearConditions, forKey: .clearConditions)
        try container.encode(isRequired, forKey: .isRequired)
        try container.encode(isCompleted, forKey: .isCompleted)
        try container.encodeIfPresent(clearSource, forKey: .clearSource)
        try container.encode(completionNote, forKey: .completionNote)
    }
}

struct CoachingDayTaskContextRow: Decodable, Sendable {
    let id: UUID
    let dayId: UUID
    let slideId: UUID?
    let isCompleted: Bool
    let clearSource: String?
    let scheduledDate: String?
    let dayNumber: Int?

    private struct DayJoin: Decodable, Sendable {
        let scheduledDate: String?
        let dayNumber: Int?
        enum CodingKeys: String, CodingKey {
            case scheduledDate = "scheduled_date"
            case dayNumber = "day_number"
        }
    }

    enum CodingKeys: String, CodingKey {
        case id, day
        case dayId = "day_id"
        case slideId = "slide_id"
        case isCompleted = "is_completed"
        case clearSource = "clear_source"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        dayId = try container.decode(UUID.self, forKey: .dayId)
        slideId = try container.decodeIfPresent(UUID.self, forKey: .slideId)
        isCompleted = try container.decodeIfPresent(Bool.self, forKey: .isCompleted) ?? false
        clearSource = try container.decodeIfPresent(String.self, forKey: .clearSource)
        if let join = try? container.decodeIfPresent(DayJoin.self, forKey: .day) {
            scheduledDate = join.scheduledDate
            dayNumber = join.dayNumber
        } else if let joins = try? container.decodeIfPresent([DayJoin].self, forKey: .day),
                  let first = joins.first {
            scheduledDate = first.scheduledDate
            dayNumber = first.dayNumber
        } else {
            scheduledDate = nil
            dayNumber = nil
        }
    }
}

struct CoachingDayTaskActionResult: Decodable, Sendable {
    let ok: Bool
    let taskId: UUID?
    let clearSource: String?
    let dayId: UUID?
    let dayIsCompleted: Bool
    let dayCompletionStatus: String?
    let dayJustCompleted: Bool
    let reason: String?

    enum CodingKeys: String, CodingKey {
        case ok, reason
        case taskId = "task_id"
        case clearSource = "clear_source"
        case dayId = "day_id"
        case dayIsCompleted = "day_is_completed"
        case dayCompletionStatus = "day_completion_status"
        case dayJustCompleted = "day_just_completed"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        taskId = try container.decodeIfPresent(UUID.self, forKey: .taskId)
        clearSource = try container.decodeIfPresent(String.self, forKey: .clearSource)
        dayId = try container.decodeIfPresent(UUID.self, forKey: .dayId)
        dayIsCompleted = try container.decodeIfPresent(Bool.self, forKey: .dayIsCompleted) ?? false
        dayCompletionStatus = try container.decodeIfPresent(String.self, forKey: .dayCompletionStatus)
        dayJustCompleted = try container.decodeIfPresent(Bool.self, forKey: .dayJustCompleted) ?? false
        reason = try container.decodeIfPresent(String.self, forKey: .reason)
    }
}

struct CoachingReviewItemRow: Decodable, Sendable, Equatable {
    let itemKey: String
    let sourceType: String
    let sourceTaskId: UUID?
    let slideId: UUID?
    let blockId: String?
    let taskType: String
    let title: String
    let titleEn: String
    let description: String
    let descriptionEn: String
    let targetRefId: String?
    let launchConfig: [String: CoachingJSONValue]
    let clearConditions: [String: CoachingJSONValue]
    let earTrainingMode: String?
    let resolvedTargetRank: String?
    let hasUnmasteredSource: Bool

    enum CodingKeys: String, CodingKey {
        case title, description
        case itemKey = "item_key"
        case sourceType = "source_type"
        case sourceTaskId = "source_task_id"
        case slideId = "slide_id"
        case blockId = "block_id"
        case taskType = "task_type"
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case targetRefId = "target_ref_id"
        case launchConfig = "launch_config"
        case clearConditions = "clear_conditions"
        case earTrainingMode = "ear_training_mode"
        case resolvedTargetRank = "resolved_target_rank"
        case hasUnmasteredSource = "has_unmastered_source"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        itemKey = try container.decode(String.self, forKey: .itemKey)
        sourceType = try container.decodeIfPresent(String.self, forKey: .sourceType) ?? "day_task"
        sourceTaskId = try container.decodeIfPresent(UUID.self, forKey: .sourceTaskId)
        slideId = try container.decodeIfPresent(UUID.self, forKey: .slideId)
        blockId = try container.decodeIfPresent(String.self, forKey: .blockId)
        taskType = try container.decode(String.self, forKey: .taskType)
        title = try container.decodeIfPresent(String.self, forKey: .title) ?? ""
        titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn) ?? ""
        description = try container.decodeIfPresent(String.self, forKey: .description) ?? ""
        descriptionEn = try container.decodeIfPresent(String.self, forKey: .descriptionEn) ?? ""
        targetRefId = try container.decodeIfPresent(String.self, forKey: .targetRefId)
        launchConfig = try container.decodeIfPresent([String: CoachingJSONValue].self, forKey: .launchConfig) ?? [:]
        clearConditions = try container.decodeIfPresent([String: CoachingJSONValue].self, forKey: .clearConditions) ?? [:]
        earTrainingMode = try container.decodeIfPresent(String.self, forKey: .earTrainingMode)
        resolvedTargetRank = try container.decodeIfPresent(String.self, forKey: .resolvedTargetRank)
        hasUnmasteredSource = try container.decodeIfPresent(Bool.self, forKey: .hasUnmasteredSource) ?? false
    }
}

struct CoachingBlockReviewStateRow: Decodable, Sendable, Equatable {
    let ok: Bool
    let cycleId: UUID
    let hasItems: Bool
    let totalCount: Int
    let position: Int
    let cycleRound: Int
    let currentItem: CoachingReviewItemRow?

    enum CodingKeys: String, CodingKey {
        case ok, position
        case cycleId = "cycle_id"
        case hasItems = "has_items"
        case totalCount = "total_count"
        case cycleRound = "cycle_round"
        case currentItem = "current_item"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        cycleId = try container.decode(UUID.self, forKey: .cycleId)
        currentItem = try container.decodeIfPresent(CoachingReviewItemRow.self, forKey: .currentItem)
        hasItems = (try container.decodeIfPresent(Bool.self, forKey: .hasItems) ?? false) && currentItem != nil
        totalCount = try container.decodeIfPresent(Int.self, forKey: .totalCount) ?? 0
        position = try container.decodeIfPresent(Int.self, forKey: .position) ?? 0
        cycleRound = try container.decodeIfPresent(Int.self, forKey: .cycleRound) ?? 1
    }
}

struct CoachingReviewAdvanceResult: Decodable, Sendable {
    let ok: Bool
    let advanced: Bool
    let alreadyAdvanced: Bool
    let reason: String?
    let upgradedStepNumbers: [Int]
    let state: CoachingBlockReviewStateRow?

    enum CodingKeys: String, CodingKey {
        case ok, advanced, reason, state
        case alreadyAdvanced = "already_advanced"
        case upgradedStepNumbers = "upgraded_step_numbers"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? true
        advanced = try container.decodeIfPresent(Bool.self, forKey: .advanced) ?? false
        alreadyAdvanced = try container.decodeIfPresent(Bool.self, forKey: .alreadyAdvanced) ?? false
        reason = try container.decodeIfPresent(String.self, forKey: .reason)
        upgradedStepNumbers = try container.decodeIfPresent([Int].self, forKey: .upgradedStepNumbers) ?? []
        state = try container.decodeIfPresent(CoachingBlockReviewStateRow.self, forKey: .state)
    }
}

struct CoachingStepCelebrationItem: Identifiable, Equatable, Sendable {
    let id = UUID()
    let dayId: UUID
    let cycleId: UUID
    let stepNumber: Int
    let completionStatus: CoachingCompletionStatus
}

enum CoachingJSONValue: Codable, Sendable, Hashable {
    case string(String)
    case strings([String])
    case int(Int)
    case double(Double)
    case bool(Bool)

    init(from decoder: Decoder) throws {
        let container = try decoder.singleValueContainer()
        if let value = try? container.decode(Bool.self) {
            self = .bool(value)
        } else if let value = try? container.decode(Int.self) {
            self = .int(value)
        } else if let value = try? container.decode(Double.self) {
            self = .double(value)
        } else if let value = try? container.decode(String.self) {
            self = .string(value)
        } else if let values = try? container.decode([String].self) {
            self = .strings(values)
        } else {
            self = .string("")
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let value): try container.encode(value)
        case .strings(let values): try container.encode(values)
        case .int(let value): try container.encode(value)
        case .double(let value): try container.encode(value)
        case .bool(let value): try container.encode(value)
        }
    }

    var stringValue: String? {
        if case .string(let value) = self { return value }
        return nil
    }

    var intValue: Int? {
        if case .int(let value) = self { return value }
        if case .double(let value) = self { return Int(value) }
        return nil
    }

    var doubleValue: Double? {
        if case .double(let value) = self { return value }
        if case .int(let value) = self { return Double(value) }
        return nil
    }

    var boolValue: Bool? {
        if case .bool(let value) = self { return value }
        return nil
    }
}

struct CoachingSlideCourseRow: Codable, Identifiable, Sendable {
    let id: UUID
    let slug: String
    let title: String
    let titleEn: String
    let description: String
    let descriptionEn: String
    let category: String?
    let categoryEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let orderIndex: Int
    let audience: String?

    enum CodingKeys: String, CodingKey {
        case id, slug, title, description, category, i18n, audience
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case categoryEn = "category_en"
        case orderIndex = "order_index"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        slug = try c.decode(String.self, forKey: .slug)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decode(String.self, forKey: .titleEn)
        description = try c.decode(String.self, forKey: .description)
        descriptionEn = try c.decode(String.self, forKey: .descriptionEn)
        category = try c.decodeIfPresent(String.self, forKey: .category)
        categoryEn = try c.decodeIfPresent(String.self, forKey: .categoryEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        orderIndex = try c.decode(Int.self, forKey: .orderIndex)
        audience = try c.decodeIfPresent(String.self, forKey: .audience)
    }
}

struct CoachingSlideListRow: Codable, Identifiable, Sendable {
    let id: UUID
    let courseId: UUID
    let orderIndex: Int
    let title: String
    let titleEn: String
    let i18n: L10n.LocalizedI18nMap?
    var isCleared: Bool
    var completionStatus: CoachingCompletionStatus
    var isDirectlyUnlocked: Bool
    var isOnboardingDefault: Bool
    var maxUnlockedOrder: Int

    enum CodingKeys: String, CodingKey {
        case id, title, i18n
        case courseId = "course_id"
        case orderIndex = "order_index"
        case titleEn = "title_en"
        case isCleared = "is_cleared"
        case completionStatus = "completion_status"
        case isDirectlyUnlocked = "is_directly_unlocked"
        case isOnboardingDefault = "is_onboarding_default"
        case maxUnlockedOrder = "max_unlocked_order"
    }

    init(
        id: UUID,
        courseId: UUID,
        orderIndex: Int,
        title: String,
        titleEn: String,
        isCleared: Bool,
        completionStatus: CoachingCompletionStatus,
        isDirectlyUnlocked: Bool,
        isOnboardingDefault: Bool,
        maxUnlockedOrder: Int,
        i18n: L10n.LocalizedI18nMap? = nil
    ) {
        self.id = id
        self.courseId = courseId
        self.orderIndex = orderIndex
        self.title = title
        self.titleEn = titleEn
        self.i18n = i18n
        self.isCleared = isCleared
        self.completionStatus = completionStatus
        self.isDirectlyUnlocked = isDirectlyUnlocked
        self.isOnboardingDefault = isOnboardingDefault
        self.maxUnlockedOrder = maxUnlockedOrder
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        id = try c.decode(UUID.self, forKey: .id)
        courseId = try c.decode(UUID.self, forKey: .courseId)
        orderIndex = try c.decode(Int.self, forKey: .orderIndex)
        title = try c.decode(String.self, forKey: .title)
        titleEn = try c.decode(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        isCleared = try c.decode(Bool.self, forKey: .isCleared)
        completionStatus = try c.decode(CoachingCompletionStatus.self, forKey: .completionStatus)
        isDirectlyUnlocked = try c.decode(Bool.self, forKey: .isDirectlyUnlocked)
        isOnboardingDefault = try c.decode(Bool.self, forKey: .isOnboardingDefault)
        maxUnlockedOrder = try c.decode(Int.self, forKey: .maxUnlockedOrder)
    }
}

struct CoachingMessageRow: Codable, Identifiable, Sendable {
    let id: UUID
    let userId: UUID
    let senderId: UUID
    let senderRole: String
    let body: String
    let attachmentType: String?
    let attachmentPath: String?
    let attachmentName: String?
    let deletedAt: String?
    let createdAt: String

    enum CodingKeys: String, CodingKey {
        case id, body
        case userId = "user_id"
        case senderId = "sender_id"
        case senderRole = "sender_role"
        case attachmentType = "attachment_type"
        case attachmentPath = "attachment_path"
        case attachmentName = "attachment_name"
        case deletedAt = "deleted_at"
        case createdAt = "created_at"
    }

    var isDeleted: Bool { deletedAt != nil }
}

struct CoachingWebGameLaunch: Identifiable {
    let id = UUID()
    let hash: String
}

struct CoachingNativeLaunchTrigger: Identifiable {
    let id: UUID
    let task: CoachingDayTaskRow
    let clearTargetOverride: AssignmentClearTarget?

    init(id: UUID, task: CoachingDayTaskRow, clearTargetOverride: AssignmentClearTarget? = nil) {
        self.id = id
        self.task = task
        self.clearTargetOverride = clearTargetOverride
    }
}

struct CoachingSlideBlockDTO: Decodable, Sendable {
    let type: String
    let id: String?
    let text: String?
    let textEn: String?
    let url: String?
    let urlEn: String?
    let caption: String?
    let captionEn: String?
    let taskType: String?
    let title: String?
    let titleEn: String?
    let description: String?
    let descriptionEn: String?
    let targetRefId: String?
    let launchConfig: [String: CoachingJSONValue]?
    let clearConditions: [String: CoachingJSONValue]?
    let earTrainingMode: String?
    let resolvedTargetRank: String?
    let i18n: L10n.LocalizedI18nMap?

    enum CodingKeys: String, CodingKey {
        case type, id, text, url, caption, title, description, i18n
        case textEn = "text_en"
        case urlEn = "url_en"
        case captionEn = "caption_en"
        case taskType = "task_type"
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case targetRefId = "target_ref_id"
        case launchConfig = "launch_config"
        case clearConditions = "clear_conditions"
        case earTrainingMode = "ear_training_mode"
        case resolvedTargetRank = "resolved_target_rank"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        type = try c.decode(String.self, forKey: .type)
        id = try c.decodeIfPresent(String.self, forKey: .id)
        text = try c.decodeIfPresent(String.self, forKey: .text)
        textEn = try c.decodeIfPresent(String.self, forKey: .textEn)
        url = try c.decodeIfPresent(String.self, forKey: .url)
        urlEn = try c.decodeIfPresent(String.self, forKey: .urlEn)
        caption = try c.decodeIfPresent(String.self, forKey: .caption)
        captionEn = try c.decodeIfPresent(String.self, forKey: .captionEn)
        taskType = try c.decodeIfPresent(String.self, forKey: .taskType)
        title = try c.decodeIfPresent(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        description = try c.decodeIfPresent(String.self, forKey: .description)
        descriptionEn = try c.decodeIfPresent(String.self, forKey: .descriptionEn)
        targetRefId = try c.decodeIfPresent(String.self, forKey: .targetRefId)
        launchConfig = try c.decodeIfPresent([String: CoachingJSONValue].self, forKey: .launchConfig)
        clearConditions = try c.decodeIfPresent([String: CoachingJSONValue].self, forKey: .clearConditions)
        earTrainingMode = try c.decodeIfPresent(String.self, forKey: .earTrainingMode)
        resolvedTargetRank = try c.decodeIfPresent(String.self, forKey: .resolvedTargetRank)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
    }

    /// Localized image URL for `image` blocks (`url_en` when non-Japanese and non-empty after trim).
    func displayImageURL(locale: AppLocale) -> URL? {
        let preferred: String?
        if locale != .ja,
           let english = urlEn?.trimmingCharacters(in: .whitespacesAndNewlines),
           !english.isEmpty {
            preferred = english
        } else {
            preferred = url?.trimmingCharacters(in: .whitespacesAndNewlines)
        }
        guard let raw = preferred, !raw.isEmpty else { return nil }
        return URL(string: raw)
    }

    /// Localized caption for `image` blocks (`i18n[locale].caption -> caption_en -> i18n.en.caption -> caption`).
    func displayImageCaption(locale: AppLocale) -> String? {
        let resolved = L10n.localizedField(
            i18n: i18n,
            field: "caption",
            ja: caption ?? "",
            en: captionEn,
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }
}

struct CoachingQuestionnaireOptionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let label: String
    let labelEn: String?

    enum CodingKeys: String, CodingKey {
        case id, label
        case labelEn = "label_en"
    }
}

struct CoachingQuestionnaireQuestionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let type: String
    let prompt: String
    let promptEn: String?
    let placeholder: String?
    let placeholderEn: String?
    let required: Bool?
    let options: [CoachingQuestionnaireOptionDTO]?

    enum CodingKeys: String, CodingKey {
        case id, type, prompt, placeholder, required, options
        case promptEn = "prompt_en"
        case placeholderEn = "placeholder_en"
    }
}

enum CoachingQuestionnaireAnswerValue: Encodable, Sendable {
    case string(String)
    case multi([String])

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case let .string(value): try container.encode(value)
        case let .multi(values): try container.encode(values)
        }
    }
}

private func coachingLocalizedText(
    ja: String,
    en: String?,
    i18n: L10n.LocalizedI18nMap?,
    field: String,
    locale: AppLocale
) -> String {
    L10n.localizedField(i18n: i18n, field: field, ja: ja, en: en, locale: locale)
}

struct CoachingQuizOptionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let label: String
    let labelEn: String?

    enum CodingKeys: String, CodingKey {
        case id, label
        case labelEn = "label_en"
    }

    func displayLabel(locale: AppLocale) -> String {
        coachingLocalizedText(ja: label, en: labelEn, i18n: nil, field: "label", locale: locale)
    }
}

struct CoachingQuizQuestionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let prompt: String
    let promptEn: String?
    let options: [CoachingQuizOptionDTO]

    enum CodingKeys: String, CodingKey {
        case id, prompt, options
        case promptEn = "prompt_en"
    }

    func displayPrompt(locale: AppLocale) -> String {
        coachingLocalizedText(ja: prompt, en: promptEn, i18n: nil, field: "prompt", locale: locale)
    }
}

struct CoachingSlideDetailDTO: Decodable, Sendable {
    let locked: Bool
    let id: UUID?
    let courseId: UUID?
    let orderIndex: Int?
    let title: String?
    let titleEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let blocks: [CoachingSlideBlockDTO]?
    let quizQuestions: [CoachingQuizQuestionDTO]?
    let questionnaireQuestions: [CoachingQuestionnaireQuestionDTO]?
    let completedEmbeddedTaskIds: [String]?
    let fullCompletedEmbeddedTaskIds: [String]?
    let skippedEmbeddedTaskIds: [String]?
    let embeddedTasksRequiredCount: Int?
    let embeddedTasksTotalCount: Int?
    let embeddedTasksCompletedCount: Int?
    let embeddedTasksFullCompletedCount: Int?
    let embeddedTasksSkippedCount: Int?
    let embeddedTasksEffectiveRequiredCount: Int?
    let embeddedTasksSatisfied: Bool?
    let embeddedTasksFullySatisfied: Bool?
    let slideCompletionStatus: String?
    let questionnaireSubmissionCount: Int?
    let questionnaireAnsweredInContext: Bool?
    let quizAttemptedInContext: Bool?

    enum CodingKeys: String, CodingKey {
        case locked, id, title, i18n, blocks
        case courseId = "course_id"
        case orderIndex = "order_index"
        case titleEn = "title_en"
        case quizQuestions = "quiz_questions"
        case questionnaireQuestions = "questionnaire_questions"
        case completedEmbeddedTaskIds = "completed_embedded_task_ids"
        case fullCompletedEmbeddedTaskIds = "full_completed_embedded_task_ids"
        case skippedEmbeddedTaskIds = "skipped_embedded_task_ids"
        case embeddedTasksRequiredCount = "embedded_tasks_required_count"
        case embeddedTasksTotalCount = "embedded_tasks_total_count"
        case embeddedTasksCompletedCount = "embedded_tasks_completed_count"
        case embeddedTasksFullCompletedCount = "embedded_tasks_full_completed_count"
        case embeddedTasksSkippedCount = "embedded_tasks_skipped_count"
        case embeddedTasksEffectiveRequiredCount = "embedded_tasks_effective_required_count"
        case embeddedTasksSatisfied = "embedded_tasks_satisfied"
        case embeddedTasksFullySatisfied = "embedded_tasks_fully_satisfied"
        case slideCompletionStatus = "slide_completion_status"
        case questionnaireSubmissionCount = "questionnaire_submission_count"
        case questionnaireAnsweredInContext = "questionnaire_answered_in_context"
        case quizAttemptedInContext = "quiz_attempted_in_context"
    }

    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy: CodingKeys.self)
        locked = try c.decode(Bool.self, forKey: .locked)
        id = try c.decodeIfPresent(UUID.self, forKey: .id)
        courseId = try c.decodeIfPresent(UUID.self, forKey: .courseId)
        orderIndex = try c.decodeIfPresent(Int.self, forKey: .orderIndex)
        title = try c.decodeIfPresent(String.self, forKey: .title)
        titleEn = try c.decodeIfPresent(String.self, forKey: .titleEn)
        i18n = L10n.decodeI18n(from: c, forKey: .i18n)
        blocks = try c.decodeIfPresent([CoachingSlideBlockDTO].self, forKey: .blocks)
        quizQuestions = try c.decodeIfPresent([CoachingQuizQuestionDTO].self, forKey: .quizQuestions)
        questionnaireQuestions = try c.decodeIfPresent([CoachingQuestionnaireQuestionDTO].self, forKey: .questionnaireQuestions)
        completedEmbeddedTaskIds = try c.decodeIfPresent([String].self, forKey: .completedEmbeddedTaskIds)
        fullCompletedEmbeddedTaskIds = try c.decodeIfPresent([String].self, forKey: .fullCompletedEmbeddedTaskIds)
        skippedEmbeddedTaskIds = try c.decodeIfPresent([String].self, forKey: .skippedEmbeddedTaskIds)
        embeddedTasksRequiredCount = try c.decodeIfPresent(Int.self, forKey: .embeddedTasksRequiredCount)
        embeddedTasksTotalCount = try c.decodeIfPresent(Int.self, forKey: .embeddedTasksTotalCount)
        embeddedTasksCompletedCount = try c.decodeIfPresent(Int.self, forKey: .embeddedTasksCompletedCount)
        embeddedTasksFullCompletedCount = try c.decodeIfPresent(Int.self, forKey: .embeddedTasksFullCompletedCount)
        embeddedTasksSkippedCount = try c.decodeIfPresent(Int.self, forKey: .embeddedTasksSkippedCount)
        embeddedTasksEffectiveRequiredCount = try c.decodeIfPresent(Int.self, forKey: .embeddedTasksEffectiveRequiredCount)
        embeddedTasksSatisfied = try c.decodeIfPresent(Bool.self, forKey: .embeddedTasksSatisfied)
        embeddedTasksFullySatisfied = try c.decodeIfPresent(Bool.self, forKey: .embeddedTasksFullySatisfied)
        slideCompletionStatus = try c.decodeIfPresent(String.self, forKey: .slideCompletionStatus)
        questionnaireSubmissionCount = try c.decodeIfPresent(Int.self, forKey: .questionnaireSubmissionCount)
        questionnaireAnsweredInContext = try c.decodeIfPresent(Bool.self, forKey: .questionnaireAnsweredInContext)
        quizAttemptedInContext = try c.decodeIfPresent(Bool.self, forKey: .quizAttemptedInContext)
    }
}

struct CoachingSlideQuestionnaireSubmitResult: Decodable, Sendable {
    let ok: Bool
    let cleared: Bool
    let completionStatus: String?
    let embeddedTasksSatisfied: Bool
    let embeddedTasksFullySatisfied: Bool
    let remainingEmbeddedCount: Int
    let dayJustCompleted: Bool
    let dayCompletionStatus: String?

    enum CodingKeys: String, CodingKey {
        case ok, cleared
        case completionStatus = "completion_status"
        case embeddedTasksSatisfied = "embedded_tasks_satisfied"
        case embeddedTasksFullySatisfied = "embedded_tasks_fully_satisfied"
        case remainingEmbeddedCount = "remaining_embedded_count"
        case dayJustCompleted = "day_just_completed"
        case dayCompletionStatus = "day_completion_status"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? false
        cleared = try container.decodeIfPresent(Bool.self, forKey: .cleared) ?? false
        completionStatus = try container.decodeIfPresent(String.self, forKey: .completionStatus)
        embeddedTasksSatisfied = try container.decodeIfPresent(Bool.self, forKey: .embeddedTasksSatisfied) ?? true
        embeddedTasksFullySatisfied = try container.decodeIfPresent(Bool.self, forKey: .embeddedTasksFullySatisfied) ?? true
        remainingEmbeddedCount = try container.decodeIfPresent(Int.self, forKey: .remainingEmbeddedCount) ?? 0
        dayJustCompleted = try container.decodeIfPresent(Bool.self, forKey: .dayJustCompleted) ?? false
        dayCompletionStatus = try container.decodeIfPresent(String.self, forKey: .dayCompletionStatus)
    }
}

struct CoachingSlideCompleteResult: Decodable, Sendable {
    let ok: Bool
    let cleared: Bool
    let completionStatus: String?
    let reason: String?
    let remainingEmbeddedCount: Int
    let dayJustCompleted: Bool
    let dayCompletionStatus: String?

    enum CodingKeys: String, CodingKey {
        case ok, cleared, reason
        case completionStatus = "completion_status"
        case remainingEmbeddedCount = "remaining_embedded_count"
        case dayJustCompleted = "day_just_completed"
        case dayCompletionStatus = "day_completion_status"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? false
        cleared = try container.decodeIfPresent(Bool.self, forKey: .cleared) ?? false
        completionStatus = try container.decodeIfPresent(String.self, forKey: .completionStatus)
        reason = try container.decodeIfPresent(String.self, forKey: .reason)
        remainingEmbeddedCount = try container.decodeIfPresent(Int.self, forKey: .remainingEmbeddedCount) ?? 0
        dayJustCompleted = try container.decodeIfPresent(Bool.self, forKey: .dayJustCompleted) ?? false
        dayCompletionStatus = try container.decodeIfPresent(String.self, forKey: .dayCompletionStatus)
    }
}

struct CoachingSlideEmbeddedTaskClearResult: Decodable, Sendable {
    let ok: Bool
    let blockId: String
    let clearSource: String?
    let embeddedTasksTotalCount: Int
    let embeddedTasksCompletedCount: Int
    let embeddedTasksFullCompletedCount: Int
    let embeddedTasksSkippedCount: Int
    let embeddedTasksEffectiveRequiredCount: Int
    let embeddedTasksSatisfied: Bool
    let embeddedTasksFullySatisfied: Bool

    enum CodingKeys: String, CodingKey {
        case ok
        case blockId = "block_id"
        case clearSource = "clear_source"
        case embeddedTasksTotalCount = "embedded_tasks_total_count"
        case embeddedTasksCompletedCount = "embedded_tasks_completed_count"
        case embeddedTasksFullCompletedCount = "embedded_tasks_full_completed_count"
        case embeddedTasksSkippedCount = "embedded_tasks_skipped_count"
        case embeddedTasksEffectiveRequiredCount = "embedded_tasks_effective_required_count"
        case embeddedTasksSatisfied = "embedded_tasks_satisfied"
        case embeddedTasksFullySatisfied = "embedded_tasks_fully_satisfied"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        ok = try container.decodeIfPresent(Bool.self, forKey: .ok) ?? false
        blockId = try container.decodeIfPresent(String.self, forKey: .blockId) ?? ""
        clearSource = try container.decodeIfPresent(String.self, forKey: .clearSource)
        embeddedTasksTotalCount = try container.decodeIfPresent(Int.self, forKey: .embeddedTasksTotalCount) ?? 0
        embeddedTasksCompletedCount = try container.decodeIfPresent(Int.self, forKey: .embeddedTasksCompletedCount) ?? 0
        embeddedTasksFullCompletedCount = try container.decodeIfPresent(Int.self, forKey: .embeddedTasksFullCompletedCount) ?? embeddedTasksCompletedCount
        embeddedTasksSkippedCount = try container.decodeIfPresent(Int.self, forKey: .embeddedTasksSkippedCount) ?? 0
        embeddedTasksEffectiveRequiredCount = try container.decodeIfPresent(Int.self, forKey: .embeddedTasksEffectiveRequiredCount) ?? 0
        embeddedTasksSatisfied = try container.decodeIfPresent(Bool.self, forKey: .embeddedTasksSatisfied) ?? true
        embeddedTasksFullySatisfied = try container.decodeIfPresent(Bool.self, forKey: .embeddedTasksFullySatisfied) ?? embeddedTasksSatisfied
    }
}

struct CoachingSlideQuizResultRow: Decodable, Sendable {
    let questionId: String
    let correct: Bool
    let correctOptionId: String?

    enum CodingKeys: String, CodingKey {
        case questionId = "question_id"
        case correct
        case correctOptionId = "correct_option_id"
    }
}

struct CoachingSlideCourseWithSlides: Identifiable, Sendable {
    var id: UUID { course.id }
    let course: CoachingSlideCourseRow
    let maxUnlockedOrder: Int
    let slides: [CoachingSlideListRow]
    let allowsDefaultUnlock: Bool
}

struct CoachingSlideDeepLink: Equatable, Sendable {
    let slideId: UUID
    let coachingTaskId: UUID?
}

struct CoachingSlideQuizSubmitResult: Decodable, Sendable {
    let allCorrect: Bool
    let correctCount: Int
    let totalCount: Int
    let cleared: Bool
    let completionStatus: String?
    let results: [CoachingSlideQuizResultRow]
    let embeddedTasksSatisfied: Bool
    let embeddedTasksFullySatisfied: Bool
    let remainingEmbeddedCount: Int
    let dayJustCompleted: Bool
    let dayCompletionStatus: String?

    enum CodingKeys: String, CodingKey {
        case allCorrect = "all_correct"
        case correctCount = "correct_count"
        case totalCount = "total_count"
        case cleared
        case completionStatus = "completion_status"
        case results
        case embeddedTasksSatisfied = "embedded_tasks_satisfied"
        case embeddedTasksFullySatisfied = "embedded_tasks_fully_satisfied"
        case remainingEmbeddedCount = "remaining_embedded_count"
        case dayJustCompleted = "day_just_completed"
        case dayCompletionStatus = "day_completion_status"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        allCorrect = try container.decodeIfPresent(Bool.self, forKey: .allCorrect) ?? false
        results = try container.decodeIfPresent([CoachingSlideQuizResultRow].self, forKey: .results) ?? []
        totalCount = try container.decodeIfPresent(Int.self, forKey: .totalCount) ?? results.count
        correctCount = try container.decodeIfPresent(Int.self, forKey: .correctCount) ?? results.filter(\.correct).count
        cleared = try container.decodeIfPresent(Bool.self, forKey: .cleared) ?? allCorrect
        completionStatus = try container.decodeIfPresent(String.self, forKey: .completionStatus)
        embeddedTasksSatisfied = try container.decodeIfPresent(Bool.self, forKey: .embeddedTasksSatisfied) ?? true
        embeddedTasksFullySatisfied = try container.decodeIfPresent(Bool.self, forKey: .embeddedTasksFullySatisfied) ?? true
        remainingEmbeddedCount = try container.decodeIfPresent(Int.self, forKey: .remainingEmbeddedCount) ?? 0
        dayJustCompleted = try container.decodeIfPresent(Bool.self, forKey: .dayJustCompleted) ?? false
        dayCompletionStatus = try container.decodeIfPresent(String.self, forKey: .dayCompletionStatus)
    }
}

extension CoachingDayRow {
    func localizedTitle(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: title, en: titleEn, i18n: nil, field: "title", locale: locale)
    }

    func localizedCoachMessage(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: coachMessage, en: coachMessageEn, i18n: nil, field: "coach_message", locale: locale)
    }
}

extension CoachingDayTaskRow {
    func localizedDisplayTitle(locale: AppLocale) -> String {
        if taskType == "slide" {
            let resolved = coachingLocalizedText(
                ja: slideTitle ?? "",
                en: slideTitleEn,
                i18n: slideI18n,
                field: "title",
                locale: locale
            )
            let trimmed = resolved.trimmingCharacters(in: .whitespacesAndNewlines)
            if !trimmed.isEmpty { return trimmed }
        }
        return coachingLocalizedText(ja: title, en: titleEn, i18n: nil, field: "title", locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: description, en: descriptionEn, i18n: nil, field: "description", locale: locale)
    }
}

extension CoachingReviewItemRow {
    func localizedTitle(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: title, en: titleEn, i18n: nil, field: "title", locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: description, en: descriptionEn, i18n: nil, field: "description", locale: locale)
    }
}

extension CoachingSlideCourseRow {
    func localizedTitle(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: title, en: titleEn, i18n: i18n, field: "title", locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: description, en: descriptionEn, i18n: i18n, field: "description", locale: locale)
    }

    func localizedCategory(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: category ?? "", en: categoryEn, i18n: i18n, field: "category", locale: locale)
    }
}

extension CoachingSlideListRow {
    func localizedTitle(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: title, en: titleEn, i18n: i18n, field: "title", locale: locale)
    }
}

extension CoachingSlideDetailDTO {
    func localizedTitle(_ locale: AppLocale) -> String {
        coachingLocalizedText(ja: title ?? "", en: titleEn, i18n: i18n, field: "title", locale: locale)
    }
}

extension CoachingSlideBlockDTO {
    func displayBodyText(locale: AppLocale) -> String {
        coachingLocalizedText(ja: text ?? "", en: textEn, i18n: i18n, field: "text", locale: locale)
    }

    func displayTitle(locale: AppLocale) -> String {
        coachingLocalizedText(ja: title ?? "", en: titleEn, i18n: i18n, field: "title", locale: locale)
    }

    func displayDescription(locale: AppLocale) -> String {
        coachingLocalizedText(ja: description ?? "", en: descriptionEn, i18n: i18n, field: "description", locale: locale)
    }
}

extension CoachingQuestionnaireOptionDTO {
    func displayLabel(locale: AppLocale) -> String {
        coachingLocalizedText(ja: label, en: labelEn, i18n: nil, field: "label", locale: locale)
    }
}

extension CoachingQuestionnaireQuestionDTO {
    func displayPrompt(locale: AppLocale) -> String {
        coachingLocalizedText(ja: prompt, en: promptEn, i18n: nil, field: "prompt", locale: locale)
    }

    func displayPlaceholder(locale: AppLocale) -> String? {
        let resolved = coachingLocalizedText(
            ja: placeholder ?? "",
            en: placeholderEn,
            i18n: nil,
            field: "placeholder",
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }
}