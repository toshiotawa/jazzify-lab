import Foundation

enum CoachingTaskAttemptScope: String, Encodable, Sendable, Equatable {
    case dayTask = "day_task"
    case slideEmbedded = "slide_embedded"
    case reviewItem = "review_item"
}

enum CoachingTaskAttemptOutcome: String, Encodable, Sendable, Equatable {
    case cleared = "cleared"
    case conditionFailed = "condition_failed"
    case gameOver = "game_over"
    case abandoned = "abandoned"
}

struct CoachingTaskAttemptPayload: Equatable, Sendable {
    let scope: CoachingTaskAttemptScope
    let coachingTaskId: UUID?
    let slideId: UUID?
    let blockId: String?
    let cycleId: UUID?
    let reviewItemKey: String?
    let taskType: String
    let outcome: CoachingTaskAttemptOutcome
    let achievedRank: String?
    let score: Int?
    let metrics: [String: CoachingJSONValue]
}

enum CoachingTaskAttemptPayloadBuilder {
    static func build(
        target: AssignmentClearTarget,
        taskType: String,
        outcome: CoachingTaskAttemptOutcome,
        achievedRank: String? = nil,
        score: Int? = nil,
        metrics: [String: CoachingJSONValue] = [:]
    ) -> CoachingTaskAttemptPayload? {
        let normalizedRank: String? = {
            guard let trimmed = achievedRank?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !trimmed.isEmpty else {
                return nil
            }
            return trimmed
        }()

        switch target {
        case .lesson:
            return nil
        case let .coachingTask(taskId):
            return CoachingTaskAttemptPayload(
                scope: .dayTask,
                coachingTaskId: taskId,
                slideId: nil,
                blockId: nil,
                cycleId: nil,
                reviewItemKey: nil,
                taskType: taskType,
                outcome: outcome,
                achievedRank: normalizedRank,
                score: score,
                metrics: metrics
            )
        case let .coachingSlideEmbeddedTask(slideId, blockId, coachingTaskId):
            let trimmedBlockId = blockId.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmedBlockId.isEmpty else {
                return nil
            }
            return CoachingTaskAttemptPayload(
                scope: .slideEmbedded,
                coachingTaskId: coachingTaskId,
                slideId: slideId,
                blockId: trimmedBlockId,
                cycleId: nil,
                reviewItemKey: nil,
                taskType: taskType,
                outcome: outcome,
                achievedRank: normalizedRank,
                score: score,
                metrics: metrics
            )
        case let .coachingReviewItem(cycleId, itemKey):
            let trimmedItemKey = itemKey.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !trimmedItemKey.isEmpty else {
                return nil
            }
            return CoachingTaskAttemptPayload(
                scope: .reviewItem,
                coachingTaskId: nil,
                slideId: nil,
                blockId: nil,
                cycleId: cycleId,
                reviewItemKey: trimmedItemKey,
                taskType: taskType,
                outcome: outcome,
                achievedRank: normalizedRank,
                score: score,
                metrics: metrics
            )
        }
    }
}

struct CoachingAttemptSubmitGuard: Sendable, Equatable {
    private(set) var hasSubmitted = false

    mutating func tryClaim() -> Bool {
        guard !hasSubmitted else {
            return false
        }
        hasSubmitted = true
        return true
    }

    mutating func reset() {
        hasSubmitted = false
    }
}
