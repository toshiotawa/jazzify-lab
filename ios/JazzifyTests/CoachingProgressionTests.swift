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
            CoachingProgression.blockAllReleasedStepsCompleted(
                days: days,
                userTodayIso: "2026-01-05"
            )
        )
    }

    func testFirstFiveLessonsOpenWithoutGrantOrPriorClears() {
        let slides = (1...6).map { CoachingSlideProgressInput(slideId: UUID(), orderIndex: $0, isCleared: false) }
        for slide in slides.prefix(5) {
            XCTAssertEqual(CoachingProgression.slideStatus(slide: slide, slides: slides, maxUnlockedOrder: 0), .unlocked)
        }
        XCTAssertEqual(CoachingProgression.slideStatus(slide: slides[5], slides: slides, maxUnlockedOrder: 0), .locked)
        XCTAssertEqual(CoachingProgression.slideStatus(slide: slides[5], slides: slides, maxUnlockedOrder: 0, isAdmin: true), .unlocked)
        XCTAssertEqual(CoachingProgression.slideStatus(slide: slides[1], slides: slides, maxUnlockedOrder: 0, allowsDefaultUnlock: false), .locked)
        let onboarding = CoachingSlideProgressInput(slideId: UUID(), orderIndex: 1, isCleared: false, isOnboardingDefault: true)
        XCTAssertEqual(CoachingProgression.slideStatus(slide: onboarding, slides: [onboarding], maxUnlockedOrder: 0, allowsDefaultUnlock: false), .unlocked)
    }

    func testLessonSixStillRequiresGrantAndPreviousClears() {
        let slides = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 5, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 6, isCleared: false),
        ]
        XCTAssertEqual(CoachingProgression.slideStatus(slide: slides[1], slides: slides, maxUnlockedOrder: 6), .locked)
        let priorClear = [CoachingSlideProgressInput(slideId: slides[0].slideId, orderIndex: 5, isCleared: true), slides[1]]
        XCTAssertEqual(CoachingProgression.slideStatus(slide: priorClear[1], slides: priorClear, maxUnlockedOrder: 5), .locked)
        XCTAssertEqual(CoachingProgression.slideStatus(slide: priorClear[1], slides: priorClear, maxUnlockedOrder: 6), .unlocked)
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
        let note = CoachingPlanLayout.unpublishedNote(slots: slots, userTodayIso: "2026-12-04")
        XCTAssertEqual(note?.fromDayNumber, 3)
        XCTAssertEqual(note?.isAwaitingPlan, false)
        if let note {
            let textJa = CoachingPlanLayout.unpublishedNoteText(note, locale: .ja)
            XCTAssertTrue(textJa.contains("STEP 3"))
            XCTAssertFalse(textJa.contains("12/5"))
            XCTAssertFalse(textJa.contains("2026-12-05"))
        }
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

    func testClearingSlide4ViaTaskDoesNotUnlockSlide6WhenPriorSlidesAreUncleared() {
        let slides = [
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 1, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 2, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 3, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 4, isCleared: true),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 5, isCleared: false),
            CoachingSlideProgressInput(slideId: UUID(), orderIndex: 6, isCleared: false),
        ]
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[3], slides: slides, maxUnlockedOrder: 5),
            .cleared
        )
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[4], slides: slides, maxUnlockedOrder: 6),
            .unlocked
        )
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[5], slides: slides, maxUnlockedOrder: 6),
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
            dayNumber: 4,
            slideAlreadyCleared: true,
            taskCompleted: false,
            locale: .ja
        )
        XCTAssertEqual(repeatJa, "STEP 4 の課題として、再度クリアしてください。")

        let firstJa = CoachingPlanLayout.slideAssignmentNotice(
            dayNumber: 4,
            slideAlreadyCleared: false,
            taskCompleted: false,
            locale: .ja
        )
        XCTAssertEqual(firstJa, "STEP 4 の課題としてクリアしてください。")

        let partialJa = CoachingPlanLayout.slideAssignmentNotice(
            dayNumber: 4,
            slideAlreadyCleared: true,
            taskCompleted: true,
            taskCompletionStatus: .partial,
            locale: .ja
        )
        XCTAssertTrue(partialJa.contains("STEP 4"))
        XCTAssertTrue(partialJa.contains("△"))
        XCTAssertTrue(partialJa.contains("○"))
    }

    func testResolveDayCompletionStatusHandlesFullPartialAndLegacyForce() {
        XCTAssertEqual(
            CoachingProgression.resolveDayCompletionStatus(
                isCompleted: false,
                completionStatus: "full",
                clearSource: "play"
            ),
            .incomplete
        )
        XCTAssertEqual(
            CoachingProgression.resolveDayCompletionStatus(
                isCompleted: true,
                completionStatus: "full",
                clearSource: "play"
            ),
            .full
        )
        XCTAssertEqual(
            CoachingProgression.resolveDayCompletionStatus(
                isCompleted: true,
                completionStatus: "partial",
                clearSource: "partial"
            ),
            .partial
        )
        XCTAssertEqual(
            CoachingProgression.resolveDayCompletionStatus(
                isCompleted: true,
                completionStatus: nil,
                clearSource: "force"
            ),
            .partial
        )
        XCTAssertEqual(
            CoachingProgression.resolveDayCompletionStatus(
                isCompleted: true,
                completionStatus: nil,
                clearSource: nil
            ),
            .full
        )
    }

    func testResolveTaskCompletionStatusDistinguishesPlayAndSkip() {
        XCTAssertEqual(
            CoachingProgression.resolveTaskCompletionStatus(isCompleted: false, clearSource: nil),
            .incomplete
        )
        XCTAssertEqual(
            CoachingProgression.resolveTaskCompletionStatus(isCompleted: true, clearSource: "play"),
            .full
        )
        XCTAssertEqual(
            CoachingProgression.resolveTaskCompletionStatus(isCompleted: true, clearSource: "skip"),
            .partial
        )
        XCTAssertEqual(
            CoachingProgression.resolveTaskCompletionStatus(isCompleted: true, clearSource: "partial"),
            .partial
        )
        XCTAssertEqual(
            CoachingProgression.resolveTaskCompletionStatus(isCompleted: true, clearSource: "force"),
            .partial
        )
    }

    func testSelectNextPracticeActionPrioritizesAvailableStepThenReview() {
        let day1 = UUID()
        let day2 = UUID()
        let day3 = UUID()
        let withAvailableStep = [
            CoachingDayProgressInput(
                id: day1,
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true,
                completionStatus: "partial",
                clearSource: "partial"
            ),
            CoachingDayProgressInput(
                id: day2,
                dayNumber: 2,
                scheduledDate: "2026-12-04",
                isCompleted: false
            ),
            CoachingDayProgressInput(
                id: day3,
                dayNumber: 3,
                scheduledDate: "2026-12-05",
                isCompleted: false
            ),
        ]
        XCTAssertEqual(
            CoachingProgression.selectNextPracticeAction(days: withAvailableStep, userTodayIso: "2026-12-04"),
            .step(dayId: day2, dayNumber: 2)
        )
        XCTAssertFalse(
            CoachingProgression.blockAllReleasedStepsCompleted(days: withAvailableStep, userTodayIso: "2026-12-04")
        )

        let allReleasedDone = [
            CoachingDayProgressInput(
                id: day1,
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true,
                completionStatus: "full",
                clearSource: "play"
            ),
            CoachingDayProgressInput(
                id: day2,
                dayNumber: 2,
                scheduledDate: "2026-12-04",
                isCompleted: true,
                completionStatus: "partial",
                clearSource: "partial"
            ),
            CoachingDayProgressInput(
                id: day3,
                dayNumber: 3,
                scheduledDate: "2026-12-05",
                isCompleted: false
            ),
        ]
        XCTAssertEqual(
            CoachingProgression.selectNextPracticeAction(days: allReleasedDone, userTodayIso: "2026-12-04"),
            .review
        )
        XCTAssertTrue(
            CoachingProgression.blockAllReleasedStepsCompleted(days: allReleasedDone, userTodayIso: "2026-12-04")
        )
    }

    func testSlideStatusPartialUnlocksNextSlide() {
        let slides = [
            CoachingSlideProgressInput(
                slideId: UUID(),
                orderIndex: 1,
                isCleared: true,
                completionStatus: .partial
            ),
            CoachingSlideProgressInput(
                slideId: UUID(),
                orderIndex: 2,
                isCleared: false
            ),
        ]
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[0], slides: slides, maxUnlockedOrder: 2),
            .partial
        )
        XCTAssertEqual(
            CoachingProgression.slideStatus(slide: slides[1], slides: slides, maxUnlockedOrder: 2),
            .unlocked
        )
    }

    func testBlockStepProgressCountsFullAndPartialWithinFourteenSteps() {
        let days = [
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 1,
                scheduledDate: "2026-12-03",
                isCompleted: true,
                completionStatus: "full",
                clearSource: "play"
            ),
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 2,
                scheduledDate: "2026-12-04",
                isCompleted: true,
                completionStatus: "partial",
                clearSource: "partial"
            ),
            CoachingDayProgressInput(
                id: UUID(),
                dayNumber: 3,
                scheduledDate: "2026-12-05",
                isCompleted: false
            ),
        ]
        let summary = CoachingPlanLayout.blockStepProgress(days: days, userTodayIso: "2026-12-04")
        XCTAssertEqual(summary.completedSteps, 2)
        XCTAssertEqual(summary.fullClearedSteps, 1)
        XCTAssertEqual(summary.partialClearedSteps, 1)
        XCTAssertEqual(summary.totalSteps, 14)
        XCTAssertEqual(CoachingPlanLayout.blockStepProgressLabel(summary, locale: .ja), "2 / 14 ステップ")
        XCTAssertEqual(CoachingPlanLayout.blockStepProgressLabel(summary, locale: .en), "2 / 14 steps")
    }

    func testCanSkipDayTaskBlocksCompletedTextReportAndOnboardingQuestionnaire() {
        let dayId = UUID()
        let userId = UUID()
        let gameTask = CoachingDayTaskRow(
            id: UUID(),
            dayId: dayId,
            userId: userId,
            orderIndex: 0,
            taskType: "defense",
            title: "Defense",
            titleEn: "Defense",
            description: "",
            descriptionEn: "",
            slideId: nil,
            targetRefId: UUID().uuidString,
            launchConfig: [:],
            clearConditions: [:],
            isRequired: true,
            isCompleted: false,
            completionNote: ""
        )
        XCTAssertTrue(CoachingPlanLayout.canSkipDayTask(gameTask))

        let completedTask = CoachingDayTaskRow(
            id: UUID(),
            dayId: dayId,
            userId: userId,
            orderIndex: 1,
            taskType: "defense",
            title: "Defense",
            titleEn: "Defense",
            description: "",
            descriptionEn: "",
            slideId: nil,
            targetRefId: UUID().uuidString,
            launchConfig: [:],
            clearConditions: [:],
            isRequired: true,
            isCompleted: true,
            clearSource: "play",
            completionNote: ""
        )
        XCTAssertFalse(CoachingPlanLayout.canSkipDayTask(completedTask))

        let textReportTask = CoachingDayTaskRow(
            id: UUID(),
            dayId: dayId,
            userId: userId,
            orderIndex: 2,
            taskType: "text_report",
            title: "Memo",
            titleEn: "Memo",
            description: "",
            descriptionEn: "",
            slideId: nil,
            targetRefId: nil,
            launchConfig: [:],
            clearConditions: [:],
            isRequired: false,
            isCompleted: false,
            completionNote: ""
        )
        XCTAssertFalse(CoachingPlanLayout.canSkipDayTask(textReportTask))

        let onboardingSlide = CoachingDayTaskRow(
            id: UUID(),
            dayId: dayId,
            userId: userId,
            orderIndex: 3,
            taskType: "slide",
            title: "Questionnaire",
            titleEn: "Questionnaire",
            description: "",
            descriptionEn: "",
            slideId: UUID(),
            slideCourseSlug: "onboarding-questionnaire",
            targetRefId: nil,
            launchConfig: [:],
            clearConditions: [:],
            isRequired: true,
            isCompleted: false,
            completionNote: ""
        )
        XCTAssertFalse(CoachingPlanLayout.canSkipDayTask(onboardingSlide))

        let regularSlide = CoachingDayTaskRow(
            id: UUID(),
            dayId: dayId,
            userId: userId,
            orderIndex: 4,
            taskType: "slide",
            title: "Lesson",
            titleEn: "Lesson",
            description: "",
            descriptionEn: "",
            slideId: UUID(),
            slideCourseSlug: "jazz-basics",
            targetRefId: nil,
            launchConfig: [:],
            clearConditions: [:],
            isRequired: true,
            isCompleted: false,
            completionNote: ""
        )
        XCTAssertTrue(CoachingPlanLayout.canSkipDayTask(regularSlide))
    }
}

final class CoachingQuizLocalizationTests: XCTestCase {
    func testBilingualQuizDecodingKeepsOriginalIDsAndOrder() throws {
        let data = Data(#"""
        {"locked":false,"quiz_questions":[
          {"id":"q1","prompt":"ガイドトーンは？","prompt_en":" Which tones? ","options":[
            {"id":"b","label":"3度と7度","label_en":"3rd and 7th"},
            {"id":"a","label":"ルート","label_en":" \n "}
          ]},
          {"id":"q2","prompt":"旧問題","options":[{"id":"c","label":"旧選択肢"}]},
          {"id":"q3","prompt":"日本語","prompt_en":"　","options":[
            {"id":"d","label":"選択肢","label_en":null}
          ]}
        ]}
        """#.utf8)
        let slide = try JSONDecoder().decode(CoachingSlideDetailDTO.self, from: data)
        let questions = try XCTUnwrap(slide.quizQuestions)
        XCTAssertEqual(questions.map(\.id), ["q1", "q2", "q3"])
        XCTAssertEqual(questions.map { $0.displayPrompt(locale: .en) }, ["Which tones?", "旧問題", "日本語"])
        XCTAssertEqual(questions.map { $0.displayPrompt(locale: .ja) }, ["ガイドトーンは？", "旧問題", "日本語"])
        let options = questions.flatMap(\.options)
        XCTAssertEqual(options.map(\.id), ["b", "a", "c", "d"])
        XCTAssertEqual(options.map { $0.displayLabel(locale: .en) }, ["3rd and 7th", "ルート", "旧選択肢", "選択肢"])
        XCTAssertEqual(options.map { $0.displayLabel(locale: .ja) }, ["3度と7度", "ルート", "旧選択肢", "選択肢"])
    }
}
