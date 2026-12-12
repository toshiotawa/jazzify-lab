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


/// 復習進行 RPC `advance_coaching_review_item` のパラメータ。
/// `p_play_id` は 1 プレイにつき 1 つ発行する冪等キーで、同じプレイの再送・同時送信を DB 側で 1 回に畳む。
/// nil のときはキー自体を送らない（旧 DB / スキップ操作との互換）。
struct CoachingReviewAdvanceParams: Encodable, Equatable, Sendable {
    let cycleId: UUID
    let expectedItemKey: String
    let action: String
    let rank: String
    let playId: UUID?

    enum CodingKeys: String, CodingKey {
        case cycleId = "p_cycle_id"
        case expectedItemKey = "p_expected_item_key"
        case action = "p_action"
        case rank = "p_rank"
        case playId = "p_play_id"
    }

    func encode(to encoder: Encoder) throws {
        var container = encoder.container(keyedBy: CodingKeys.self)
        try container.encode(cycleId, forKey: .cycleId)
        try container.encode(expectedItemKey, forKey: .expectedItemKey)
        try container.encode(action, forKey: .action)
        try container.encode(rank, forKey: .rank)
        try container.encodeIfPresent(playId?.uuidString.lowercased(), forKey: .playId)
    }

    func withoutPlayId() -> CoachingReviewAdvanceParams {
        CoachingReviewAdvanceParams(
            cycleId: cycleId,
            expectedItemKey: expectedItemKey,
            action: action,
            rank: rank,
            playId: nil
        )
    }
}

enum CoachingRpcCompatibility {
    /// PostgREST が「その引数の組み合わせの関数が無い」（PGRST202）と返したか。
    /// p_play_id 対応マイグレーション未適用の DB へフォールバックするために使う。
    static func isMissingFunctionSignature(_ error: Error) -> Bool {
        let text = String(describing: error) + " " + error.localizedDescription
        return text.contains("PGRST202")
            || text.range(of: "could not find the function", options: .caseInsensitive) != nil
    }
}
