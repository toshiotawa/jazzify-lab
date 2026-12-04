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
    let targetRefId: String?
    let launchConfig: [String: CoachingJSONValue]
    let clearConditions: [String: CoachingJSONValue]
    let isRequired: Bool
    let isCompleted: Bool
    let completionNote: String

    enum CodingKeys: String, CodingKey {
        case id, title, description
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
        case completionNote = "completion_note"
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
        targetRefId = try container.decodeIfPresent(String.self, forKey: .targetRefId)
        launchConfig = try container.decodeIfPresent([String: CoachingJSONValue].self, forKey: .launchConfig) ?? [:]
        clearConditions = try container.decodeIfPresent([String: CoachingJSONValue].self, forKey: .clearConditions) ?? [:]
        isRequired = try container.decodeIfPresent(Bool.self, forKey: .isRequired) ?? true
        isCompleted = try container.decodeIfPresent(Bool.self, forKey: .isCompleted) ?? false
        completionNote = try container.decodeIfPresent(String.self, forKey: .completionNote) ?? ""
    }
}

enum CoachingJSONValue: Codable, Sendable, Hashable {
    case string(String)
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
        } else {
            self = .string("")
        }
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.singleValueContainer()
        switch self {
        case .string(let value): try container.encode(value)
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
    let orderIndex: Int

    enum CodingKeys: String, CodingKey {
        case id, slug, title, description
        case titleEn = "title_en"
        case descriptionEn = "description_en"
        case orderIndex = "order_index"
    }
}

struct CoachingSlideListRow: Codable, Identifiable, Sendable {
    let id: UUID
    let courseId: UUID
    let orderIndex: Int
    let title: String
    let titleEn: String
    var isCleared: Bool
    var maxUnlockedOrder: Int

    enum CodingKeys: String, CodingKey {
        case id, title
        case courseId = "course_id"
        case orderIndex = "order_index"
        case titleEn = "title_en"
        case isCleared = "is_cleared"
        case maxUnlockedOrder = "max_unlocked_order"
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
}

struct CoachingSlideBlockDTO: Decodable, Sendable {
    let type: String
    let text: String?
    let url: String?
    let caption: String?

    enum CodingKeys: String, CodingKey {
        case type, text, url, caption
    }
}

struct CoachingQuizOptionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let label: String
}

struct CoachingQuizQuestionDTO: Decodable, Sendable, Identifiable {
    let id: String
    let prompt: String
    let options: [CoachingQuizOptionDTO]
}

struct CoachingSlideDetailDTO: Decodable, Sendable {
    let locked: Bool
    let id: UUID?
    let title: String?
    let titleEn: String?
    let blocks: [CoachingSlideBlockDTO]?
    let quizQuestions: [CoachingQuizQuestionDTO]?

    enum CodingKeys: String, CodingKey {
        case locked, id, title, blocks
        case titleEn = "title_en"
        case quizQuestions = "quiz_questions"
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
    let results: [CoachingSlideQuizResultRow]

    enum CodingKeys: String, CodingKey {
        case allCorrect = "all_correct"
        case correctCount = "correct_count"
        case totalCount = "total_count"
        case cleared
        case results
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        allCorrect = try container.decodeIfPresent(Bool.self, forKey: .allCorrect) ?? false
        results = try container.decodeIfPresent([CoachingSlideQuizResultRow].self, forKey: .results) ?? []
        totalCount = try container.decodeIfPresent(Int.self, forKey: .totalCount) ?? results.count
        correctCount = try container.decodeIfPresent(Int.self, forKey: .correctCount) ?? results.filter(\.correct).count
        cleared = try container.decodeIfPresent(Bool.self, forKey: .cleared) ?? allCorrect
    }
}