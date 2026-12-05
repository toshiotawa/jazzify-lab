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
    let isDirectlyUnlocked: Bool
    let isOnboardingDefault: Bool

    init(
        slideId: UUID,
        orderIndex: Int,
        isCleared: Bool,
        isDirectlyUnlocked: Bool = false,
        isOnboardingDefault: Bool = false
    ) {
        self.slideId = slideId
        self.orderIndex = orderIndex
        self.isCleared = isCleared
        self.isDirectlyUnlocked = isDirectlyUnlocked
        self.isOnboardingDefault = isOnboardingDefault
    }
}

enum CoachingProgression {
    private static let gregorianUTC: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return cal
    }()

    private static func parseDateOnly(_ isoDate: String) -> Date? {
        let parts = isoDate.split(separator: "-").compactMap { Int($0) }
        guard parts.count >= 3 else { return nil }
        var components = DateComponents()
        components.calendar = gregorianUTC
        components.timeZone = gregorianUTC.timeZone
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        return gregorianUTC.date(from: components)
    }

    static func dayAccessState(
        day: CoachingDayProgressInput,
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> CoachingDayAccessState {
        guard let today = parseDateOnly(userTodayIso),
              let scheduled = parseDateOnly(day.scheduledDate) else {
            return .locked
        }
        if scheduled > today { return .locked }
        if day.isCompleted { return .completed }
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
        if isAdmin || slide.isOnboardingDefault { return .unlocked }
        let withinOrderLimit = maxUnlockedOrder > 0 && slide.orderIndex <= maxUnlockedOrder
        if !withinOrderLimit && !slide.isDirectlyUnlocked { return .locked }
        if slide.orderIndex > 1 {
            let priorSlides = slides.filter { $0.orderIndex < slide.orderIndex }
            if priorSlides.isEmpty || priorSlides.contains(where: { !$0.isCleared }) {
                return .locked
            }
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
    let isAwaitingPlan: Bool

    init(fromDayNumber: Int, nextReleaseDate: String, isAwaitingPlan: Bool = false) {
        self.fromDayNumber = fromDayNumber
        self.nextReleaseDate = nextReleaseDate
        self.isAwaitingPlan = isAwaitingPlan
    }
}

enum CoachingPlanLayout {
    private static let gregorianUTC: Calendar = {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = TimeZone(secondsFromGMT: 0) ?? .current
        return cal
    }()

    static func addDaysToIsoDate(_ isoDate: String, days: Int) -> String? {
        guard let base = parseDateOnly(isoDate) else { return nil }
        guard let shifted = gregorianUTC.date(byAdding: .day, value: days, to: base) else {
            return nil
        }
        return localDateKey(shifted)
    }

    private static func localDateKey(_ date: Date) -> String {
        let comps = gregorianUTC.dateComponents([.year, .month, .day], from: date)
        let y = comps.year ?? 2000
        let m = comps.month ?? 1
        let d = comps.day ?? 1
        return String(format: "%04d-%02d-%02d", y, m, d)
    }

    private static func parseDateOnly(_ isoDate: String) -> Date? {
        let parts = isoDate.split(separator: "-").compactMap { Int($0) }
        guard parts.count >= 3 else { return nil }
        var components = DateComponents()
        components.calendar = gregorianUTC
        components.timeZone = gregorianUTC.timeZone
        components.year = parts[0]
        components.month = parts[1]
        components.day = parts[2]
        return gregorianUTC.date(from: components)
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

    static func unpublishedNote(slots: [CoachingBlockDaySlot], userTodayIso: String? = nil) -> CoachingUnpublishedNote? {
        guard let first = slots.first(where: { slot in
            if slot.slotState == .unpublished { return true }
            guard slot.slotState == .locked else { return false }
            if let userTodayIso {
                return slot.scheduledDate > userTodayIso
            }
            return !slot.isToday
        }) else {
            return nil
        }
        let isAwaitingPlan = first.slotState == .unpublished
            && (userTodayIso.map { first.scheduledDate <= $0 } ?? first.isToday)
        return CoachingUnpublishedNote(
            fromDayNumber: first.dayNumber,
            nextReleaseDate: first.scheduledDate,
            isAwaitingPlan: isAwaitingPlan
        )
    }

    static func todayDayId(days: [CoachingDayProgressInput], userTodayIso: String) -> UUID? {
        days.first(where: { $0.scheduledDate == userTodayIso })?.id
    }

    static func resolveCoachingTimezone(profile: Profile?) -> String {
        if let tz = profile?.timezone?.trimmingCharacters(in: .whitespacesAndNewlines), !tz.isEmpty {
            return tz
        }
        let deviceTz = TrainingActivity.detectDeviceTimezone().trimmingCharacters(in: .whitespacesAndNewlines)
        if !deviceTz.isEmpty {
            return deviceTz
        }
        return TrainingActivity.countryToTimezone(profile?.country) ?? "UTC"
    }

    static func practiceNotePlaceholder(locale: AppLocale) -> String {
        if locale == .en {
            return "Share how today's practice felt and how the difficulty was (e.g., too easy or too hard)."
        }
        return "今日の感想や課題の難易度を教えてください。簡単すぎる/難しすぎるなどあれば教えてください。"
    }

    static func taskDisplayTitle(_ task: CoachingDayTaskRow, locale: AppLocale) -> String {
        if task.taskType == "slide" {
            let slideTitle: String? = locale == .en
                ? ((task.slideTitleEn?.isEmpty == false) ? task.slideTitleEn : task.slideTitle)
                : task.slideTitle
            if let trimmed = slideTitle?.trimmingCharacters(in: .whitespacesAndNewlines), !trimmed.isEmpty {
                return trimmed
            }
        }
        return locale == .en && !task.titleEn.isEmpty ? task.titleEn : task.title
    }

    static func slideAssignmentNotice(
        scheduledDate: String?,
        slideAlreadyCleared: Bool,
        taskCompleted: Bool,
        locale: AppLocale
    ) -> String {
        let md: String? = scheduledDate.flatMap { iso -> String? in
            let parts = iso.split(separator: "-")
            guard parts.count >= 3, let m = Int(parts[1]), let d = Int(parts[2]) else { return nil }
            return "\(m)/\(d)"
        }
        if taskCompleted {
            if locale == .en {
                return md.map { "Your \($0) assignment is complete." } ?? "This practice plan assignment is complete."
            }
            return md.map { "\($0)分の課題はクリア済みです。" } ?? "この日の課題はクリア済みです。"
        }
        if slideAlreadyCleared {
            if locale == .en {
                return md.map { "Please complete this again for your \($0) assignment." }
                    ?? "Please complete this again for your practice plan assignment."
            }
            return md.map { "\($0)分の課題として、再度クリアしてください。" }
                ?? "練習プランの課題として、再度クリアしてください。"
        }
        if locale == .en {
            return md.map { "Complete this for your \($0) assignment." }
                ?? "Complete this for your practice plan assignment."
        }
        return md.map { "\($0)分の課題としてクリアしてください。" }
            ?? "練習プランの課題としてクリアしてください。"
    }
}

struct CoachingDayNavigationEntry: Equatable {
    let id: UUID
    let cycleId: UUID
    let cycleNumber: Int
    let dayNumber: Int
    let scheduledDate: String
    let isCompleted: Bool
}

struct CoachingAdjacentDayTarget: Equatable {
    let id: UUID
    let dayNumber: Int
    let scheduledDate: String
    let locked: Bool
}

struct CoachingAdjacentDaysResult: Equatable {
    let prev: CoachingAdjacentDayTarget?
    let next: CoachingAdjacentDayTarget?
}

extension CoachingProgression {
    static func adjacentDays(
        entries: [CoachingDayNavigationEntry],
        selectedDayId: UUID?,
        userTodayIso: String
    ) -> CoachingAdjacentDaysResult {
        guard let selectedDayId, !entries.isEmpty else {
            return CoachingAdjacentDaysResult(prev: nil, next: nil)
        }
        let ordered = entries.sorted { lhs, rhs in
            if lhs.cycleNumber != rhs.cycleNumber {
                return lhs.cycleNumber < rhs.cycleNumber
            }
            return lhs.dayNumber < rhs.dayNumber
        }
        guard let index = ordered.firstIndex(where: { $0.id == selectedDayId }) else {
            return CoachingAdjacentDaysResult(prev: nil, next: nil)
        }
        let grouped = Dictionary(grouping: ordered, by: \.cycleId)

        func makeTarget(_ entry: CoachingDayNavigationEntry?) -> CoachingAdjacentDayTarget? {
            guard let entry else { return nil }
            let cycleDays = (grouped[entry.cycleId] ?? []).map {
                CoachingDayProgressInput(
                    id: $0.id,
                    dayNumber: $0.dayNumber,
                    scheduledDate: $0.scheduledDate,
                    isCompleted: $0.isCompleted
                )
            }
            let input = CoachingDayProgressInput(
                id: entry.id,
                dayNumber: entry.dayNumber,
                scheduledDate: entry.scheduledDate,
                isCompleted: entry.isCompleted
            )
            let state = dayAccessState(day: input, days: cycleDays, userTodayIso: userTodayIso)
            return CoachingAdjacentDayTarget(
                id: entry.id,
                dayNumber: entry.dayNumber,
                scheduledDate: entry.scheduledDate,
                locked: state == .locked
            )
        }

        let prevEntry = index > 0 ? ordered[index - 1] : nil
        let nextEntry = index + 1 < ordered.count ? ordered[index + 1] : nil
        return CoachingAdjacentDaysResult(
            prev: makeTarget(prevEntry),
            next: makeTarget(nextEntry)
        )
    }
}