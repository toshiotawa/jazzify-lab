import XCTest
@testable import Jazzify

final class CoachingAccessTests: XCTestCase {
    func testJapanCountryCodes() {
        XCTAssertTrue(CoachingAccess.isJapanCountry("jp"))
        XCTAssertTrue(CoachingAccess.isJapanCountry(" JPN "))
        XCTAssertTrue(CoachingAccess.isJapanCountry("Japan"))
        XCTAssertFalse(CoachingAccess.isJapanCountry(""))
        XCTAssertFalse(CoachingAccess.isJapanCountry(nil))
        XCTAssertFalse(CoachingAccess.isJapanCountry("US"))
    }

    func testViewingRules() {
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: "JP", rank: .premium, entitlementState: "active"
        ))
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: "JP", rank: .coaching, entitlementState: nil
        ))
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: "JP", rank: .premium, entitlementState: "cancelled_but_active_until_end"
        ))
        XCTAssertFalse(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: "JP", rank: .premium, entitlementState: "payment_issue_no_access"
        ))
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: nil, rank: .coaching, entitlementState: "active"
        ))
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: "US", rank: .coaching, entitlementState: nil
        ))
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: false, country: "US", rank: .premium, entitlementState: "active"
        ))
        XCTAssertTrue(CoachingAccess.canViewCoachingCourses(
            isAdmin: true, country: "US", rank: .free, entitlementState: nil
        ))
    }

    func testForceClearVisibility() {
        XCTAssertTrue(CoachingAccess.shouldShowForceClear(coachingOnly: true, alreadyCompleted: false))
        XCTAssertFalse(CoachingAccess.shouldShowForceClear(coachingOnly: true, alreadyCompleted: true))
        XCTAssertFalse(CoachingAccess.shouldShowForceClear(coachingOnly: false, alreadyCompleted: false))
    }
}
