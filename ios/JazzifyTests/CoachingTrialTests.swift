import XCTest
@testable import Jazzify

final class CoachingTrialTests: XCTestCase {
    func testEligibleFreeUserWithoutArchive() {
        XCTAssertTrue(
            CoachingTrial.isEligible(
                isAdmin: false,
                rank: .free,
                entitlementState: nil,
                archive: false
            )
        )
    }

    func testIneligibleWhenCoachingActiveOrArchive() {
        XCTAssertFalse(
            CoachingTrial.isEligible(
                isAdmin: false,
                rank: .coaching,
                entitlementState: "active",
                archive: false
            )
        )
        XCTAssertFalse(
            CoachingTrial.isEligible(
                isAdmin: false,
                rank: .free,
                entitlementState: "expired",
                archive: true
            )
        )
    }

    func testIntroSlidesOnlyForUnseenFreeMembers() {
        XCTAssertTrue(
            CoachingTrial.shouldShowIntroSlides(eligible: true, isPremium: false, introSeenAt: nil)
        )
        XCTAssertFalse(
            CoachingTrial.shouldShowIntroSlides(eligible: true, isPremium: true, introSeenAt: nil)
        )
        XCTAssertFalse(
            CoachingTrial.shouldShowIntroSlides(
                eligible: true,
                isPremium: false,
                introSeenAt: "2026-12-28T00:00:00Z"
            )
        )
    }

    func testWebIntroSeenDoesNotHideTheAppIntro() {
        let progress = CoachingTrial.mergeProgress(
            CoachingTrialProgress(
                introSeenAt: "2026-12-28T00:00:00Z",
                completedAt: nil,
                iosIntroSeenAt: nil
            ),
            pendingIntroSeen: false,
            pendingCompleted: false
        )
        XCTAssertTrue(
            CoachingTrial.shouldShowIntroSlides(
                eligible: true,
                isPremium: false,
                introSeenAt: progress.iosIntroSeenAt
            )
        )
        XCTAssertFalse(
            CoachingTrial.shouldShowIntroSlides(
                eligible: true,
                isPremium: false,
                introSeenAt: progress.introSeenAt
            )
        )
    }

    func testAutoOpenInputBeforeClear() {
        XCTAssertTrue(
            CoachingTrial.shouldAutoOpenInput(
                startImmediately: true,
                alreadyApplied: false,
                completed: false
            )
        )
    }

    func testAutoOpenInputSkippedAfterClear() {
        XCTAssertFalse(
            CoachingTrial.shouldAutoOpenInput(
                startImmediately: true,
                alreadyApplied: false,
                completed: true
            )
        )
    }

    func testAutoOpenInputSkippedWhenAlreadyApplied() {
        XCTAssertFalse(
            CoachingTrial.shouldAutoOpenInput(
                startImmediately: true,
                alreadyApplied: true,
                completed: false
            )
        )
    }

    func testAutoOpenInputSkippedWhenNotStartingImmediately() {
        XCTAssertFalse(
            CoachingTrial.shouldAutoOpenInput(
                startImmediately: false,
                alreadyApplied: false,
                completed: false
            )
        )
    }

    func testTodayCardKinds() {
        XCTAssertEqual(
            CoachingTrial.todayCardKind(canOpenCoaching: true, archive: false, completedAt: nil),
            .subscribed
        )
        XCTAssertEqual(
            CoachingTrial.todayCardKind(canOpenCoaching: false, archive: true, completedAt: nil),
            .archive
        )
        XCTAssertEqual(
            CoachingTrial.todayCardKind(
                canOpenCoaching: false,
                archive: false,
                completedAt: "2026-12-28T00:00:00Z"
            ),
            .trialDone
        )
        XCTAssertEqual(
            CoachingTrial.todayCardKind(canOpenCoaching: false, archive: false, completedAt: nil),
            .trialBefore
        )
    }

    func testFetchFailureDoesNotForceIntroSlidesOrTrialBeforeCard() {
        let entitlementFailed = CoachingTrial.todayCardPresentation(
            entitlementFailed: true,
            canOpenCoaching: false,
            archiveLoaded: true,
            archive: false,
            progressLoaded: true,
            completedAt: nil,
            introSeenAt: nil,
            isAdmin: false,
            rank: .free,
            entitlementState: nil,
            isPremium: false
        )
        XCTAssertEqual(entitlementFailed.kind, .open)
        XCTAssertFalse(entitlementFailed.showIntro)

        let progressFailed = CoachingTrial.todayCardPresentation(
            entitlementFailed: false,
            canOpenCoaching: false,
            archiveLoaded: true,
            archive: false,
            progressLoaded: false,
            completedAt: nil,
            introSeenAt: nil,
            isAdmin: false,
            rank: .free,
            entitlementState: nil,
            isPremium: false
        )
        XCTAssertEqual(progressFailed.kind, .open)
        XCTAssertFalse(progressFailed.showIntro)
    }

    func testPendingCompletionStaysVisibleAfterProgressFetchFailure() {
        let presentation = CoachingTrial.todayCardPresentation(
            entitlementFailed: false,
            canOpenCoaching: false,
            archiveLoaded: true,
            archive: false,
            progressLoaded: false,
            completedAt: CoachingTrial.pendingStamp,
            introSeenAt: CoachingTrial.pendingStamp,
            isAdmin: false,
            rank: .free,
            entitlementState: nil,
            isPremium: false
        )
        XCTAssertEqual(presentation.kind, .trialDone)
        XCTAssertFalse(presentation.showIntro)
    }

    func testPendingStoreKeepsFailedEventsPerUser() {
        let userId = UUID()
        CoachingTrialPendingStore.clear(userId: userId, event: .introSeen)
        CoachingTrialPendingStore.clear(userId: userId, event: .completed)
        CoachingTrialPendingStore.remember(userId: userId, event: .completed)
        let pending = CoachingTrialPendingStore.pending(userId: userId)
        XCTAssertTrue(pending.introSeen)
        XCTAssertTrue(pending.completed)
        CoachingTrialPendingStore.clear(userId: userId, event: .introSeen)
        CoachingTrialPendingStore.clear(userId: userId, event: .completed)
    }

    func testTrialClosingReplacesOnlyAfterDoSol() {
        XCTAssertTrue(CoachingTrialClosing.replaces(entry: .trial, previousContentRef: "mq-b1-q1-osmd"))
        XCTAssertFalse(CoachingTrialClosing.replaces(entry: .quest, previousContentRef: "mq-b1-q1-osmd"))
        XCTAssertFalse(CoachingTrialClosing.replaces(entry: .trial, previousContentRef: "osmd-timing-adjustment"))
        XCTAssertEqual(CoachingTrialClosing.closingLines().count, 2)
        XCTAssertEqual(CoachingTrialClosing.closingLines()[0].ja, "これが気に入ったら明日も来るといい")
        XCTAssertEqual(CoachingTrialClosing.closingLines()[1].ja, "お主にふさわしい課題を用意して待っておるぞ")
    }

    func testClearJingleOnlyForQuestEntry() {
        XCTAssertTrue(CoachingTrialClosing.playsClearJingle(entry: .quest))
        XCTAssertFalse(CoachingTrialClosing.playsClearJingle(entry: .trial))
        XCTAssertFalse(CoachingTrialClosing.playsClearJingle(entry: .settings))
    }

    func testGuestTrialCompletionPersistsAndMigratesToUserPending() throws {
        let suite = "CoachingTrialTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let userId = UUID()

        XCTAssertFalse(CoachingTrialGuestStore.isCompleted(defaults: defaults))

        CoachingTrialGuestStore.markCompleted(defaults: defaults)
        XCTAssertTrue(CoachingTrialGuestStore.isCompleted(defaults: defaults))
        // 再起動相当: 同じ suite を開き直しても完了状態が残る
        let reopened = try XCTUnwrap(UserDefaults(suiteName: suite))
        XCTAssertTrue(CoachingTrialGuestStore.isCompleted(defaults: reopened))

        CoachingTrialGuestStore.migrateGuestCompletionToPendingIfNeeded(userId: userId, defaults: defaults)
        XCTAssertFalse(CoachingTrialGuestStore.isCompleted(defaults: defaults))
        XCTAssertTrue(CoachingTrialPendingStore.pending(userId: userId, defaults: defaults).completed)

        CoachingTrialGuestStore.markCompleted(defaults: defaults)
        CoachingTrialGuestStore.clear(defaults: defaults)
        XCTAssertFalse(CoachingTrialGuestStore.isCompleted(defaults: defaults))
    }

    func testMigrateWithoutGuestCompletionDoesNotCreatePending() throws {
        let suite = "CoachingTrialTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let userId = UUID()

        CoachingTrialGuestStore.migrateGuestCompletionToPendingIfNeeded(userId: userId, defaults: defaults)
        XCTAssertFalse(CoachingTrialPendingStore.pending(userId: userId, defaults: defaults).completed)
    }
}
