import XCTest
@testable import Jazzify

final class PhrasePracticeTests: XCTestCase {
    func testStorageAndLaps() {
        var settings = PhrasePractice(keys: Set(0...11), laps: 3)
        XCTAssertEqual(settings.storageIndices, [0,11,10,9,8,7,6,5,4,3,2,1])
        XCTAssertEqual(settings.next(after: 11, lap: 2), 0)
        XCTAssertNil(settings.next(after: 11, lap: 3))
        settings.laps = 0
        XCTAssertEqual(settings.next(after: 11, lap: 999), 0)
        settings.keys.remove(0)
        XCTAssertEqual(settings.storageIndices.first, 11)
        XCTAssertEqual(settings.storageIndices.last, 1)
        settings.laps = 1
        settings.keys = Set(1..<12)
        XCTAssertEqual(settings.storageIndices, [11,10,9,8,7,6,5,4,3,2,1])
        XCTAssertEqual(PhrasePractice.names[1], "D♭")
        XCTAssertNil(settings.next(after: 10, lap: 1))
        XCTAssertEqual(PhrasePractice.tempos, [120, 160, 200, 240])
    }

    func testResponseAndWeightedScore() {
        XCTAssertFalse(PhrasePractice.inResponse(measure: 2, measures: 4))
        XCTAssertTrue(PhrasePractice.inResponse(measure: 3, measures: 4))
        var score = PhraseScore()
        XCTAssertNil(score.percent)
        score.add(hits: 8, misses: 0)
        XCTAssertEqual(score.percent, 100)
        score = PhraseScore()
        score.add(hits: 0, misses: 8)
        XCTAssertEqual(score.percent, 0)
        score = PhraseScore()
        score.add(hits: 2, misses: 0)
        score.add(hits: 0, misses: 6)
        XCTAssertEqual(score.percent, 25)
        var combined = PhraseScore()
        combined.add(hits: 2, misses: 2)
        combined.add(score)
        XCTAssertEqual(combined.hits, 4)
        XCTAssertEqual(combined.judged, 12)
        combined = PhraseScore()
        XCTAssertNil(combined.percent)
        XCTAssertEqual(PhraseOfferRegion.fromStorefront(nil), .unknown)
        XCTAssertEqual(PhraseOfferRegion.fromStorefront("JPN"), .japan)
        XCTAssertEqual(PhraseOfferRegion.fromStorefront("USA"), .overseas)
        XCTAssertTrue(PhraseShell.showsLessonIntro(region: .japan, locale: .ja))
        XCTAssertFalse(PhraseShell.showsLessonIntro(region: .japan, locale: .en))
        XCTAssertFalse(PhraseShell.showsLessonIntro(region: .overseas, locale: .ja))
        XCTAssertTrue(PhraseShell.prefersLessonHome(region: .japan, locale: .ja))
        XCTAssertFalse(PhraseShell.prefersLessonHome(region: .japan, locale: .en))
        XCTAssertFalse(PhraseShell.prefersLessonHome(region: .overseas, locale: .ja))
        XCTAssertTrue(PhraseShell.prefersLessonHome(region: .unknown, locale: .ja))
        XCTAssertFalse(PhraseShell.prefersLessonHome(region: .unknown, locale: .en))
        XCTAssertTrue(PhraseShell.showsLessonTab(region: .japan, locale: .ja, hasLessonAccess: false))
        XCTAssertFalse(PhraseShell.showsLessonTab(region: .japan, locale: .en, hasLessonAccess: false))
        XCTAssertTrue(PhraseShell.showsLessonTab(region: .overseas, locale: .en, hasLessonAccess: true))
    }

    func testLink() throws {
        XCTAssertEqual(LibraryPhrase(url: try XCTUnwrap(URL(string: "jazzify://phrases/02"))), .second)
        XCTAssertNil(LibraryPhrase(url: try XCTUnwrap(URL(string: "jazzify://other/01"))))
    }
}
