import XCTest
@testable import Jazzify

final class CoachingCourseGroupingTests: XCTestCase {
    private struct StubCourse: Identifiable {
        let id: String
        let title: String
        let category: String?
    }

    func testResolveDisplayStripsJapaneseCategoryAndExtractsNumber() {
        let majorPenta = CoachingCourseGrouping.resolveDisplay(
            title: "アドリブ入門コース1.メジャーペンタトニックスケール",
            category: "アドリブ入門"
        )
        XCTAssertEqual(majorPenta.category, "アドリブ入門")
        XCTAssertEqual(majorPenta.number, "1")
        XCTAssertEqual(majorPenta.shortTitle, "メジャーペンタトニックスケール")
        XCTAssertEqual(majorPenta.compactTitle, "1. メジャーペンタトニックスケール")

        let loop1625 = CoachingCourseGrouping.resolveDisplay(
            title: "4小節ループアドリブコース1.1625",
            category: "4小節ループアドリブ"
        )
        XCTAssertEqual(loop1625.category, "4小節ループアドリブ")
        XCTAssertEqual(loop1625.number, "1")
        XCTAssertEqual(loop1625.shortTitle, "1625")
        XCTAssertEqual(loop1625.compactTitle, "1. 1625")
    }

    func testResolveDisplayStripsEnglishCategoryAndExtractsNumber() {
        let minorPenta = CoachingCourseGrouping.resolveDisplay(
            title: "Ad-lib Intro Course 2: Minor Pentatonic Scale",
            category: "Ad-lib Intro"
        )
        XCTAssertEqual(minorPenta.category, "Ad-lib Intro")
        XCTAssertEqual(minorPenta.number, "2")
        XCTAssertEqual(minorPenta.shortTitle, "Minor Pentatonic Scale")
        XCTAssertEqual(minorPenta.compactTitle, "2. Minor Pentatonic Scale")
    }

    func testResolveDisplayFallbackInfersCategoryWhenColumnEmpty() {
        let dominant = CoachingCourseGrouping.resolveDisplay(
            title: "アドリブ入門コース3.ドミナントモーション",
            category: ""
        )
        XCTAssertEqual(dominant.category, "アドリブ入門")
        XCTAssertEqual(dominant.number, "3")
        XCTAssertEqual(dominant.shortTitle, "ドミナントモーション")
        XCTAssertEqual(dominant.compactTitle, "3. ドミナントモーション")

        let onboarding = CoachingCourseGrouping.resolveDisplay(
            title: "はじめる前に",
            category: ""
        )
        XCTAssertEqual(onboarding.category, "")
        XCTAssertNil(onboarding.number)
        XCTAssertEqual(onboarding.shortTitle, "はじめる前に")
        XCTAssertEqual(onboarding.compactTitle, "はじめる前に")
    }

    func testGroupMergesSameCategoryInFirstSeenOrder() {
        let courses = [
            StubCourse(id: "0", title: "はじめる前に", category: ""),
            StubCourse(id: "1", title: "アドリブ入門コース1.メジャーペンタトニックスケール", category: "アドリブ入門"),
            StubCourse(id: "2", title: "コードタイプ別アドリブ攻略1.マイナーセブンス", category: "コードタイプ別アドリブ攻略"),
            StubCourse(id: "3", title: "アドリブ入門コース2.マイナーペンタトニックスケール", category: "アドリブ入門"),
        ]

        let groups = CoachingCourseGrouping.group(courses) { ($0.title, $0.category) }
        XCTAssertEqual(groups.map(\.category), ["", "アドリブ入門", "コードタイプ別アドリブ攻略"])
        XCTAssertEqual(groups[0].items.map(\.display.shortTitle), ["はじめる前に"])
        XCTAssertEqual(
            groups[1].items.map(\.display.compactTitle),
            ["1. メジャーペンタトニックスケール", "2. マイナーペンタトニックスケール"]
        )
        XCTAssertEqual(groups[2].items.map(\.display.compactTitle), ["1. マイナーセブンス"])
    }
}
