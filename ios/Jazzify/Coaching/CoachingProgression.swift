import Foundation

enum CoachingDayAccessState: Equatable {
    case locked
    case available
    case completed
}

enum CoachingSlideStatus: Equatable {
    case locked
    case unlocked
    case partial
    case cleared
}

enum CoachingNextPracticeAction: Equatable {
    case step(dayId: UUID, dayNumber: Int)
    case review
}

struct CoachingDayProgressInput: Equatable {
    let id: UUID
    let dayNumber: Int
    let scheduledDate: String
    let isCompleted: Bool
    let completionStatus: String?
    let clearSource: String?

    init(
        id: UUID,
        dayNumber: Int,
        scheduledDate: String,
        isCompleted: Bool,
        completionStatus: String? = nil,
        clearSource: String? = nil
    ) {
        self.id = id
        self.dayNumber = dayNumber
        self.scheduledDate = scheduledDate
        self.isCompleted = isCompleted
        self.completionStatus = completionStatus
        self.clearSource = clearSource
    }
}

struct CoachingSlideProgressInput: Equatable {
    let slideId: UUID
    let orderIndex: Int
    let isCleared: Bool
    let completionStatus: CoachingCompletionStatus
    let isDirectlyUnlocked: Bool
    let isOnboardingDefault: Bool

    init(
        slideId: UUID,
        orderIndex: Int,
        isCleared: Bool,
        completionStatus: CoachingCompletionStatus? = nil,
        isDirectlyUnlocked: Bool = false,
        isOnboardingDefault: Bool = false
    ) {
        self.slideId = slideId
        self.orderIndex = orderIndex
        self.isCleared = isCleared
        self.completionStatus = completionStatus ?? (isCleared ? .full : .incomplete)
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

    static func resolveDayCompletionStatus(
        isCompleted: Bool,
        completionStatus: String?,
        clearSource: String?
    ) -> CoachingCompletionStatus {
        guard isCompleted else { return .incomplete }
        if completionStatus == CoachingCompletionStatus.partial.rawValue {
            return .partial
        }
        if completionStatus == CoachingCompletionStatus.full.rawValue {
            return .full
        }
        if clearSource == "force" || clearSource == "skip" || clearSource == "partial" {
            return .partial
        }
        return .full
    }

    static func resolveTaskCompletionStatus(
        isCompleted: Bool,
        clearSource: String?
    ) -> CoachingCompletionStatus {
        guard isCompleted else { return .incomplete }
        if clearSource == "skip" || clearSource == "partial" || clearSource == "force" {
            return .partial
        }
        return .full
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

    /// 解放済みステップのうち未完了のいちばん若いステップ。無ければ解放済みの最終ステップ。
    static func defaultFocusDayId(
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> UUID? {
        let sorted = days.sorted { $0.dayNumber < $1.dayNumber }
        let reached = sorted.filter { $0.scheduledDate <= userTodayIso }
        if let firstAvailable = reached.first(where: {
            dayAccessState(day: $0, days: sorted, userTodayIso: userTodayIso) == .available
        }) {
            return firstAvailable.id
        }
        if let firstIncomplete = reached.first(where: { !$0.isCompleted }) {
            return firstIncomplete.id
        }
        return reached.last?.id
    }

    /// 選択中ブロックの解放済みステップがすべて完了しているか（復習セクション表示条件）
    static func blockAllReleasedStepsCompleted(
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> Bool {
        guard !days.isEmpty else { return false }
        let reached = days.filter { $0.scheduledDate <= userTodayIso }
        guard !reached.isEmpty else { return false }
        return reached.allSatisfy(\.isCompleted)
    }

    /// 達成画面で「もう少し練習する」を押したときの自動遷移先
    static func selectNextPracticeAction(
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> CoachingNextPracticeAction {
        let sorted = days.sorted { $0.dayNumber < $1.dayNumber }
        if let nextAvailable = sorted.first(where: {
            dayAccessState(day: $0, days: sorted, userTodayIso: userTodayIso) == .available
        }) {
            return .step(dayId: nextAvailable.id, dayNumber: nextAvailable.dayNumber)
        }
        return .review
    }

    static func slideStatus(
        slide: CoachingSlideProgressInput,
        slides: [CoachingSlideProgressInput],
        maxUnlockedOrder: Int,
        isAdmin: Bool = false,
        allowsDefaultUnlock: Bool = true
    ) -> CoachingSlideStatus {
        if slide.isCleared {
            return slide.completionStatus == .partial ? .partial : .cleared
        }
        if isAdmin || slide.isOnboardingDefault { return .unlocked }
        if allowsDefaultUnlock && (1...5).contains(slide.orderIndex) { return .unlocked }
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
    let completionStatus: CoachingCompletionStatus
}

struct CoachingUnpublishedNote: Equatable {
    let fromDayNumber: Int
    let isAwaitingPlan: Bool

    init(fromDayNumber: Int, isAwaitingPlan: Bool = false) {
        self.fromDayNumber = fromDayNumber
        self.isAwaitingPlan = isAwaitingPlan
    }
}

struct CoachingBlockStepProgressSummary: Equatable {
    let completedSteps: Int
    let fullClearedSteps: Int
    let partialClearedSteps: Int
    let totalSteps: Int
}

enum CoachingPlanLayout {
    static let totalBlockSteps = 14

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
        for dayNumber in 1...totalBlockSteps {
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
                        completionStatus: .incomplete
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
            let completionStatus: CoachingCompletionStatus = slotState == .completed
                ? CoachingProgression.resolveDayCompletionStatus(
                    isCompleted: row.isCompleted,
                    completionStatus: row.completionStatus,
                    clearSource: row.clearSource
                )
                : .incomplete
            slots.append(
                CoachingBlockDaySlot(
                    dayNumber: dayNumber,
                    scheduledDate: row.scheduledDate,
                    dayId: row.id,
                    slotState: slotState,
                    completionStatus: completionStatus
                )
            )
        }
        return slots
    }

    static func blockStepProgress(
        days: [CoachingDayProgressInput],
        userTodayIso: String
    ) -> CoachingBlockStepProgressSummary {
        var completed = 0
        var full = 0
        var partial = 0
        for day in days {
            guard CoachingProgression.dayAccessState(day: day, days: days, userTodayIso: userTodayIso) == .completed else {
                continue
            }
            completed += 1
            let status = CoachingProgression.resolveDayCompletionStatus(
                isCompleted: day.isCompleted,
                completionStatus: day.completionStatus,
                clearSource: day.clearSource
            )
            if status == .partial {
                partial += 1
            } else {
                full += 1
            }
        }
        return CoachingBlockStepProgressSummary(
            completedSteps: completed,
            fullClearedSteps: full,
            partialClearedSteps: partial,
            totalSteps: totalBlockSteps
        )
    }

    static func blockStepProgressLabel(
        _ summary: CoachingBlockStepProgressSummary,
        locale: AppLocale
    ) -> String {
        locale == .en
            ? "\(summary.completedSteps) / \(summary.totalSteps) steps"
            : "\(summary.completedSteps) / \(summary.totalSteps) ステップ"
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

    static func unpublishedNote(
        slots: [CoachingBlockDaySlot],
        userTodayIso: String? = nil
    ) -> CoachingUnpublishedNote? {
        guard let first = slots.first(where: { slot in
            if slot.slotState == .unpublished { return true }
            guard slot.slotState == .locked else { return false }
            if let userTodayIso {
                return slot.scheduledDate > userTodayIso
            }
            return true
        }) else {
            return nil
        }
        let isAwaitingPlan = first.slotState == .unpublished
            && (userTodayIso.map { first.scheduledDate <= $0 } ?? false)
        return CoachingUnpublishedNote(
            fromDayNumber: first.dayNumber,
            isAwaitingPlan: isAwaitingPlan
        )
    }

    static func unpublishedNoteText(_ note: CoachingUnpublishedNote, locale: AppLocale) -> String {
        if note.isAwaitingPlan {
            if locale == .ja {
                return "STEP \(note.fromDayNumber) 以降のプランは準備中です"
            }
            return "STEP \(note.fromDayNumber) and later are being prepared"
        }
        if locale == .ja {
            return "STEP \(note.fromDayNumber) 以降は順次解放されます"
        }
        return "STEP \(note.fromDayNumber) and later unlock sequentially"
    }

    static func stepLabel(_ dayNumber: Int) -> String {
        "STEP \(dayNumber)"
    }

    static func stepProgressLabel(_ dayNumber: Int) -> String {
        "STEP \(dayNumber) / \(totalBlockSteps)"
    }

    static func practiceSectionHeading(dayNumber: Int, locale: AppLocale) -> String {
        locale == .en ? "STEP \(dayNumber) practice" : "STEP \(dayNumber) の練習"
    }

    static func canSkipDayTask(_ task: CoachingDayTaskRow) -> Bool {
        if task.isCompleted { return false }
        if task.taskType == "text_report" { return false }
        if task.taskType == "slide" && task.slideCourseSlug == "onboarding-questionnaire" {
            return false
        }
        return true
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
            return "Share how this practice felt and how the difficulty was (e.g., too easy or too hard)."
        }
        return "今回の感想や課題の難易度を教えてください。簡単すぎる/難しすぎるなどあれば教えてください。"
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
        dayNumber: Int?,
        slideAlreadyCleared: Bool,
        taskCompleted: Bool,
        taskCompletionStatus: CoachingCompletionStatus = .incomplete,
        locale: AppLocale
    ) -> String {
        let step = dayNumber.map { "STEP \($0)" }
        if taskCompleted {
            if taskCompletionStatus == .partial {
                if locale == .en {
                    return step.map { "\($0) assignment is partially cleared (△). Clear skipped game challenges to achieve ○." }
                        ?? "This assignment is partially cleared (△). Clear skipped game challenges to achieve ○."
                }
                return step.map { "\($0) の課題は一部クリア（△）です。スキップしたゲーム課題をクリアすると○になります。" }
                    ?? "この課題は一部クリア（△）です。スキップしたゲーム課題をクリアすると○になります。"
            }
            if locale == .en {
                return step.map { "Your \($0) assignment is complete." }
                    ?? "This practice plan assignment is complete."
            }
            return step.map { "\($0) の課題はクリア済みです。" } ?? "このステップの課題はクリア済みです。"
        }
        if slideAlreadyCleared {
            if locale == .en {
                return step.map { "Please complete this again for your \($0) assignment." }
                    ?? "Please complete this again for your practice plan assignment."
            }
            return step.map { "\($0) の課題として、再度クリアしてください。" }
                ?? "練習プランの課題として、再度クリアしてください。"
        }
        if locale == .en {
            return step.map { "Complete this for your \($0) assignment." }
                ?? "Complete this for your practice plan assignment."
        }
        return step.map { "\($0) の課題としてクリアしてください。" }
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
