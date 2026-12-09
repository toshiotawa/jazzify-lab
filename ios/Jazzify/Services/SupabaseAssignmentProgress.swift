import Foundation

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
        clearConditions: LessonClearConditions?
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
                rank: rank
            )
            if !result.ok {
                throw SupabaseServiceError.invalidResponse
            }
        }
    }
}
