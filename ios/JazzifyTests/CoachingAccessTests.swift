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

    func testJapanCoachingCopyRegionUsesProfileCountry() {
        XCTAssertTrue(CoachingAccess.isJapanCoachingCopyRegion(profileCountry: "JP"))
        XCTAssertTrue(CoachingAccess.isJapanCoachingCopyRegion(profileCountry: " jpn "))
        XCTAssertFalse(CoachingAccess.isJapanCoachingCopyRegion(profileCountry: "US"))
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

    func testExpiredBillingRecordOverridesCachedRank() {
        for state in ["expired", "payment_issue_no_access", "none"] {
            XCTAssertFalse(CoachingAccess.canAccessCoaching(
                isAdmin: false, rank: .coaching, entitlementState: state
            ))
        }
        XCTAssertTrue(CoachingAccess.canAccessCoaching(
            isAdmin: false, rank: .free, entitlementState: "cancelled_but_active_until_end"
        ))
    }

    func testLaunchModalFollowsDatabaseFlag() {
        XCTAssertTrue(CoachingAccess.shouldShowLaunchModal(enabled: true, canOpenCoaching: true, alreadyShown: false))
        XCTAssertFalse(CoachingAccess.shouldShowLaunchModal(enabled: false, canOpenCoaching: true, alreadyShown: false))
        XCTAssertFalse(CoachingAccess.shouldShowLaunchModal(enabled: true, canOpenCoaching: false, alreadyShown: false))
        XCTAssertFalse(CoachingAccess.shouldShowLaunchModal(enabled: true, canOpenCoaching: true, alreadyShown: true))
    }

    func testCoachingMenuIsAdminOnlyUntilOpened() {
        XCTAssertTrue(CoachingAccess.canShowCoachingMenu(isAdmin: true, audience: "admins_only"))
        XCTAssertFalse(CoachingAccess.canShowCoachingMenu(isAdmin: false, audience: "admins_only"))
        XCTAssertFalse(CoachingAccess.canShowCoachingMenu(isAdmin: false, audience: nil))
        XCTAssertTrue(CoachingAccess.canShowCoachingMenu(isAdmin: false, audience: "subscribers"))
    }

    func testForceClearVisibility() {
        XCTAssertTrue(CoachingAccess.shouldShowForceClear(coachingOnly: true, alreadyCompleted: false))
        XCTAssertFalse(CoachingAccess.shouldShowForceClear(coachingOnly: true, alreadyCompleted: true))
        XCTAssertFalse(CoachingAccess.shouldShowForceClear(coachingOnly: false, alreadyCompleted: false))
    }
}
