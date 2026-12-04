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

    /// 日付が来ている日のうち未完了のいちばん若い日。無ければ今日。未来の日は開かない。
    static func defaultFocusDayId(
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> UUID? {
        let sorted = days.sorted { $0.dayNumber < $1.dayNumber }
        let reached = sorted.filter { $0.scheduledDate <= userTodayIso }
        if let firstIncomplete = reached.first(where: { !$0.isCompleted }) {
            return firstIncomplete.id
        }
        if let today = reached.last(where: { $0.scheduledDate == userTodayIso }) {
            return today.id
        }
        return reached.last?.id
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

enum CoachingBlockDaySlotState: Equatable {
    case completed
    case available
    case locked
    case unpublished
}

struct CoachingBlockDaySlot: Equatable {
    let dayNumber: Int
    let scheduledDate: String
    let dayId: UUID?
    let slotState: CoachingBlockDaySlotState
    let isToday: Bool
}

struct CoachingUnpublishedNote: Equatable {
    let fromDayNumber: Int
    let nextReleaseDate: String
}

enum CoachingPlanLayout {
    static func addDaysToIsoDate(_ isoDate: String, days: Int) -> String? {
        guard let base = parseDateOnly(isoDate) else { return nil }
        guard let shifted = Calendar.current.date(byAdding: .day, value: days, to: base) else {
            return nil
        }
        return localDateKey(shifted)
    }

  private static func localDateKey(_ date: Date) -> String {
        let comps = Calendar.current.dateComponents([.year, .month, .day], from: date)
        let y = comps.year ?? 2000
        let m = comps.month ?? 1
        let d = comps.day ?? 1
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    private static func parseDateOnly(_ isoDate: String) -> Date? {
        let parts = isoDate.split(separator: "-").compactMap { Int($0) }
        guard parts.count >= 3 else { return nil }
        var components = DateComponents()
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        return Calendar.current.date(from: components)
    }

    static func buildBlockDaySlots(
        startDate: String,
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> [CoachingBlockDaySlot] {
        var byNumber: [Int: CoachingDayProgressInput] = [:]
        for day in days {
            byNumber[day.dayNumber] = day
        }
        var slots: [CoachingBlockDaySlot] = []
        let sortedDays = days.sorted { $0.dayNumber < $1.dayNumber }
        for dayNumber in 1...14 {
            let fallbackDate = blockDayDate(
                startDate: startDate,
                sortedDays: sortedDays,
                dayNumber: dayNumber
            )
            guard let row = byNumber[dayNumber] else {
                slots.append(
                    CoachingBlockDaySlot(
                        dayNumber: dayNumber,
                        scheduledDate: fallbackDate,
                        dayId: nil,
                        slotState: .unpublished,
                        isToday: fallbackDate == userTodayIso
                    )
                )
                continue
            }
            let access = CoachingProgression.dayAccessState(
                day: row,
                days: days,
                userTodayIso: userTodayIso
            )
            let slotState: CoachingBlockDaySlotState
            switch access {
            case .completed: slotState = .completed
            case .available: slotState = .available
            case .locked: slotState = .locked
            }
            slots.append(
                CoachingBlockDaySlot(
                    dayNumber: dayNumber,
                    scheduledDate: row.scheduledDate,
                    dayId: row.id,
                    slotState: slotState,
                    isToday: row.scheduledDate == userTodayIso
                )
            )
        }
        return slots
    }

    static func blockDayDate(
        startDate: String,
        sortedDays: [CoachingDayProgressInput],
        dayNumber: Int
    ) -> String {
        if let exact = sortedDays.first(where: { $0.dayNumber == dayNumber }) {
            return exact.scheduledDate
        }
        if let previous = sortedDays.last(where: { $0.dayNumber < dayNumber }),
           let shifted = addDaysToIsoDate(previous.scheduledDate, days: dayNumber - previous.dayNumber) {
            return shifted
        }
        if let next = sortedDays.first(where: { $0.dayNumber > dayNumber }),
           let shifted = addDaysToIsoDate(next.scheduledDate, days: dayNumber - next.dayNumber) {
            return shifted
        }
        return addDaysToIsoDate(startDate, days: dayNumber - 1) ?? startDate
    }

    static func unpublishedNote(slots: [CoachingBlockDaySlot]) -> CoachingUnpublishedNote? {
        guard let first = slots.first(where: {
            $0.slotState == .locked || $0.slotState == .unpublished
        }) else {
            return nil
        }
        return CoachingUnpublishedNote(
            fromDayNumber: first.dayNumber,
            nextReleaseDate: first.scheduledDate
        )
    }

    static func todayDayId(days: [CoachingDayProgressInput], userTodayIso: String) -> UUID? {
        days.first(where: { $0.scheduledDate == userTodayIso })?.id
    }
}