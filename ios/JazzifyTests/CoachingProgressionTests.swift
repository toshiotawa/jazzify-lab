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
}