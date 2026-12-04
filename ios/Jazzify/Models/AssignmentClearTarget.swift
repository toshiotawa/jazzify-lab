import Foundation

enum AssignmentClearTarget: Sendable, Equatable {
    case lesson(lessonId: UUID, lessonSongId: UUID)
    case coachingTask(taskId: UUID)

    var isLesson: Bool {
        if case .lesson = self { return true }
        return false
    }

    static func resolve(
        coachingTaskId: UUID?,
        lessonId: UUID,
        lessonSongId: UUID
    ) -> AssignmentClearTarget {
        if let coachingTaskId {
            return .coachingTask(taskId: coachingTaskId)
        }
        return .lesson(lessonId: lessonId, lessonSongId: lessonSongId)
    }
}