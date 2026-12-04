import Foundation

enum CoachingDayAccessState: Equatable {
    case locked
    case available
    case completed
}

enum CoachingSlideStatus: Equatable {
    case locked
    case unlocked
    case cleared
}

struct CoachingDayProgressInput: Equatable {
    let id: UUID
    let dayNumber: Int
    let scheduledDate: String
    let isCompleted: Bool
}

struct CoachingSlideProgressInput: Equatable {
    let slideId: UUID
    let orderIndex: Int
    let isCleared: Bool
}

enum CoachingProgression {
    private static func parseDateOnly(_ isoDate: String) -> Date? {
        let parts = isoDate.split(separator: "-").compactMap { Int($0) }
        guard parts.count >= 3 else { return nil }
        var components = DateComponents()
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        return Calendar.current.date(from: components)
    }

    static func dayAccessState(
        day: CoachingDayProgressInput,
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> CoachingDayAccessState {
        if day.isCompleted { return .completed }
        guard let today = parseDateOnly(userTodayIso),
              let scheduled = parseDateOnly(day.scheduledDate) else {
            return .locked
        }
        if scheduled > today { return .locked }
        if day.dayNumber <= 1 { return .available }
        let previous = days.first(where: { $0.dayNumber == day.dayNumber - 1 })
        return previous?.isCompleted == true ? .available : .locked
    }

    static func showsRestUntilTomorrow(
        scheduledDate: String,
        isCompleted: Bool,
        userTodayIso: String
    ) -> Bool {
        scheduledDate == userTodayIso && isCompleted
    }

    static func defaultFocusDayId(
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> UUID? {
        let sorted = days.sorted { $0.dayNumber < $1.dayNumber }
        var deepestAvailable: CoachingDayProgressInput?
        for day in sorted {
            let state = dayAccessState(day: day, days: sorted, userTodayIso: userTodayIso)
            if state == .available {
                deepestAvailable = day
            }
        }
        return deepestAvailable?.id ?? sorted.first?.id
    }

    static func slideStatus(
        slide: CoachingSlideProgressInput,
        slides: [CoachingSlideProgressInput],
        maxUnlockedOrder: Int,
        isAdmin: Bool = false
    ) -> CoachingSlideStatus {
        if slide.isCleared { return .cleared }
        if isAdmin { return .unlocked }
        if maxUnlockedOrder <= 0 || slide.orderIndex > maxUnlockedOrder { return .locked }
        if slide.orderIndex > 1 {
            let previous = slides.first(where: { $0.orderIndex == slide.orderIndex - 1 })
            if previous?.isCleared != true { return .locked }
        }
        return .unlocked
    }
}