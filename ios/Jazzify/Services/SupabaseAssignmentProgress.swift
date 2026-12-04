import Foundation

extension SupabaseService {
    func recordAssignmentProgress(
        target: AssignmentClearTarget,
        rank: String,
        clearConditions: LessonClearConditions?
    ) async throws {
        switch target {
        case let .lesson(lessonId, lessonSongId):
            _ = try await recordEarTrainingLessonProgress(
                lessonId: lessonId,
                lessonSongId: lessonSongId,
                rank: rank,
                clearConditions: clearConditions
            )
        case let .coachingTask(taskId):
            try await recordCoachingDayTaskClear(taskId: taskId, rank: rank)
        }
    }
}