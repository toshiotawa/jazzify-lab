import XCTest
@testable import Jazzify

final class CoachingProgressionTests: XCTestCase {
    func testDayAccessFutureIsLocked() {
        let days = [
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 1,
                scheduledDate: "2099-01-01",
                isCompleted: false
            ),
        ]
        let state = CoachingProgression.dayAccessState(
            day: days[0],
            days: days,
            userTodayIso: "2026-01-01"
        )
        XCTAssertEqual(state, .locked)
    }

    func testFutureDayStaysLockedWhenMarkedCompleted() {
        let tomorrowId = UUID()
        let days = [
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 1,
                scheduledDate: "2026-01-05",
                isCompleted: true
            ),
            CoachingDayProgressInput(
                id: tomorrowId,
                dayNumber: 2,
                scheduledDate: "2026-01-06",
                isCompleted: true
            ),
        ]
        XCTAssertEqual(
            CoachingProgression.dayAccessState(day: days[1], days: days, userTodayIso: "2026-01-05"),
            .locked
        )
    }

    func testTomorrowStaysLockedAfterTodayIsCleared() {
        let todayId = UUID()
        let tomorrowId = UUID()
        let days = [
            CoachingDayProgressInput(
                id: todayId,
                dayNumber: 1,
                scheduledDate: "2026-01-05",
                isCompleted: true
            ),
            CoachingDayProgressInput(
                id: tomorrowId,
                dayNumber: 2,
                scheduledDate: "2026-01-06",
                isCompleted: false
            ),
        ]
        XCTAssertEqual(
            CoachingProgression.dayAccessState(day: days[1], days: days, userTodayIso: "2026-01-05"),
            .locked
        )
        XCTAssertTrue(
            CoachingProgression.showsRestUntilTomorrow(
                scheduledDate: "2026-01-05",
                isCompleted: true,
                userTodayIso: "2026-01-05"
            )
        )
        XCTAssertFalse(
            CoachingProgression.showsRestUntilTomorrow(
                scheduledDate: "2026-01-05",
                isCompleted: false,
                userTodayIso: "2026-01-05"
            )
        )
    }

    func testSlideStatusLocksFirstWhenMaxUnlockedIsZero() {
        let slides = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 1, isCleared: false),
        ]
        let status = CoachingProgression.slideStatus(
            slide: slides[0],
            slides: slides,
            maxUnlockedOrder: 0
        )
        XCTAssertEqual(status, .locked)
        let adminStatus = CoachingProgression.slideStatus(
            slide: slides[0],
            slides: slides,
            maxUnlockedOrder: 0,
            isAdmin: true
        )
        XCTAssertEqual(adminStatus, .unlocked)
    }

    func testSlideStatusRequiresPreviousCleared() {
        let slides = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 1, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 2, isCleared: false),
        ]
        let status = CoachingProgression.slideStatus(
            slide: slides[1],
            slides: slides,
            maxUnlockedOrder: 5
        )
        XCTAssertEqual(status, .locked)
    }

    func testBuildBlockDaySlotsFillsMissingDays() {
        let day1 = UUID()
        let day2 = UUID()
        let days = [
            CoachingDayProgressInput(
                id: day1,
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true
            ),
            CoachingDayProgressInput(
                id: day2,
                dayNumber: 2,
                scheduledDate: "2026-12-04",
                isCompleted: false
            ),
        ]
        let slots = CoachingPlanLayout.buildBlockDaySlots(
            startDate: "2026-12-03",
            days: days,
            userTodayIso: "2026-12-04"
        )
        XCTAssertEqual(slots.count, 14)
        XCTAssertEqual(slots[1].dayId, day2)
        XCTAssertNil(slots[2].dayId)
        XCTAssertEqual(slots[2].slotState, .unpublished)
    }

    func testDefaultFocusOpensFirstIncompleteDay() {
        let day1 = UUID()
        let day2 = UUID()
        let days = [
            CoachingDayProgressInput(
                id: day1,
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true
            ),
            CoachingDayProgressInput(
                id: day2,
                dayNumber: 2,
                scheduledDate: "2026-12-05",
                isCompleted: false
            ),
        ]
        XCTAssertEqual(
            CoachingProgression.defaultFocusDayId(days: days, userTodayIso: "2026-12-04"),
            day1
        )
    }

    func testMissingDayContinuesFromPreviousLessonDate() {
        let days = [
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true
            ),
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 3,
                scheduledDate: "2026-12-05",
                isCompleted: false
            ),
        ]
        let slots = CoachingPlanLayout.buildBlockDaySlots(
            startDate: "2026-12-04",
            days: days,
            userTodayIso: "2026-12-04"
        )
        XCTAssertEqual(slots[3].scheduledDate, "2026-12-06")
    }

    func testUnpublishedNoteFromFirstLockedSlot() {
        let days = [
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true
            ),
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 2,
                scheduledDate: "2026-12-04",
                isCompleted: false
            ),
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 3,
                scheduledDate: "2026-12-05",
                isCompleted: false
            ),
        ]
        let slots = CoachingPlanLayout.buildBlockDaySlots(
            startDate: "2026-12-03",
            days: days,
            userTodayIso: "2026-12-04"
        )
        let note = CoachingPlanLayout.unpublishedNote(slots: slots)
        XCTAssertEqual(note?.fromDayNumber, 3)
        XCTAssertEqual(note?.nextReleaseDate, "2026-12-05")
    }

    func testDirectUnlockSlide50RemainsLockedUntilClearedThenReviewable() {
        let beforeClear = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 49, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 50, isCleared: false, isDirectlyUnlocked: true),
        ]
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: beforeClear[1], slides: beforeClear, maxUnlockedOrder: 0),
            .locked
        )

        let afterClear = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 49, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 50, isCleared: true, isDirectlyUnlocked: true),
        ]
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: afterClear[1], slides: afterClear, maxUnlockedOrder: 0),
            .cleared
        )
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: afterClear[0], slides: afterClear, maxUnlockedOrder: 0),
            .locked
        )
    }

    func testClearingSlide4ViaTaskDoesNotUnlockSlide5WhenPriorSlidesAreUncleared() {
        let slides = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 1, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 2, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 3, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 4, isCleared: true),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 5, isCleared: false),
        ]
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[3], slides: slides, maxUnlockedOrder: 5),
            .cleared
        )
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[4], slides: slides, maxUnlockedOrder: 5),
            .locked
        )
    }

    func testAdjacentDaysBlocksFutureDayAndAllowsPastDay() {
        let cycleId = UUID()
        let d1 = UUID()
        let d2 = UUID()
        let d3 = UUID()
        let entries = [
            CoachingDayNavigationEntry(id: d1, cycleId: cycleId, cycleNumber: 1, dayNumber: 1, scheduledDate: "2026-12-03", isCompleted: true),
            CoachingDayNavigationEntry(id: d2, cycleId: cycleId, cycleNumber: 1, dayNumber: 2, scheduledDate: "2026-12-04", isCompleted: true),
            CoachingDayNavigationEntry(id: d3, cycleId: cycleId, cycleNumber: 1, dayNumber: 3, scheduledDate: "2026-12-05", isCompleted: false),
        ]
        let adj = CoachingProgression.adjacentDays(entries: entries, selectedDayId: d2, userTodayIso: "2026-12-04")
        XCTAssertEqual(adj.prev?.id, d1)
        XCTAssertEqual(adj.prev?.locked, false)
        XCTAssertEqual(adj.next?.id, d3)
        XCTAssertEqual(adj.next?.locked, true)
    }

    func testSlideAssignmentNoticeDistinguishesRepeatAndFirstTime() {
        let repeatJa = CoachingPlanLayout.slideAssignmentNotice(
            scheduledDate: "2026-12-04",
            slideAlreadyCleared: true,
            taskCompleted: false,
            locale: .ja
        )
        XCTAssertEqual(repeatJa, "12/4分の課題として、再度クリアしてください。")

        let firstJa = CoachingPlanLayout.slideAssignmentNotice(
            scheduledDate: "2026-12-04",
            slideAlreadyCleared: false,
            taskCompleted: false,
            locale: .ja
        )
        XCTAssertEqual(firstJa, "12/4分の課題としてクリアしてください。")
    }
}