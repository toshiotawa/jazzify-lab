import Foundation
import os

extension Notification.Name {
    static let coachingStepJustCompleted = Notification.Name("JazzifyCoachingStepJustCompleted")
}

struct CoachingStepCompletedNotificationPayload: Sendable {
    let dayId: UUID
    let completionStatus: CoachingCompletionStatus
}

extension SupabaseService {
    func recordAssignmentProgress(
        target: AssignmentClearTarget,
        rank: String,
        clearConditions: LessonClearConditions?,
        playId: UUID? = nil
    ) async throws {
        #if DEBUG
        if QAHarness.isActive {
            QAHarness.shared.record("recordAssignmentProgress")
            return
        }
        #endif
        switch target {
        case let .lesson(lessonId, lessonSongId):
            _ = try await recordEarTrainingLessonProgress(
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                rank: rank,
                clearConditions: clearConditions
            )
        case let .coachingTask(taskId):
            let result = try await recordCoachingDayTaskClear(taskId: taskId, rank: rank)
            if result.dayJustCompleted, let dayId = result.dayId {
                let status = CoachingCompletionStatus(rawValue: result.dayCompletionStatus ?? "full") ?? .full
                await MainActor.run {
                    NotificationCenter.default.post(
                        name: .coachingStepJustCompleted,
                        object: CoachingStepCompletedNotificationPayload(
                            dayId: dayId,
                            completionStatus: status
                        )
                    )
                }
            }
        case let .coachingSlideEmbeddedTask(slideId, blockId, coachingTaskId):
            _ = try await recordCoachingSlideEmbeddedTaskClear(
                slideId: slideId,
                blockId: blockId,
                coachingTaskId: coachingTaskId,
                rank: rank
            )
        case let .coachingReviewItem(cycleId, itemKey):
            let result = try await advanceCoachingReviewItem(
                cycleId: cycleId,
                expectedItemKey: itemKey,
                action: "clear",
                rank: rank,
                // 1 回の呼び出し = 1 プレイ。呼び出し側が同一プレイの ID を渡せば再送も 1 回に畳まれる
                playId: playId ?? UUID()
            )
            if !result.ok {
                throw SupabaseServiceError.invalidResponse
            }
        }
    }

    func recordAssignmentAttempt(
        target: AssignmentClearTarget,
        taskType: String,
        outcome: CoachingTaskAttemptOutcome,
        achievedRank: String? = nil,
        score: Int? = nil,
        metrics: [String: CoachingJSONValue] = [:]
    ) async {
        #if DEBUG
        if QAHarness.isActive {
            QAHarness.shared.record("recordAssignmentAttempt")
            return
        }
        #endif
        guard let payload = CoachingTaskAttemptPayloadBuilder.build(
            target: target,
            taskType: taskType,
            outcome: outcome,
            achievedRank: achievedRank,
            score: score,
            metrics: metrics
        ) else {
            return
        }
        do {
            try await recordCoachingTaskAttempt(payload: payload)
        } catch {
            Logger(
                subsystem: Bundle.main.bundleIdentifier ?? "jp.jazzify.app",
                category: "CoachingAttempt"
            ).warning("Failed to record coaching attempt: \(error.localizedDescription, privacy: .public)")
        }
    }
}
