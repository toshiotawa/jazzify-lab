import XCTest
@testable import Jazzify

final class CoachingSlideAudioPlayerTests: XCTestCase {
    func testFormatTimeHandlesFiniteValues() {
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(0), "0:00")
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(5), "0:05")
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(65), "1:05")
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(12.9), "0:12")
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(3723), "62:03")
    }

    func testFormatTimeHandlesInvalidValues() {
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(-1), "0:00")
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(.nan), "0:00")
        XCTAssertEqual(CoachingSlideAudioFormatting.formatTime(.infinity), "0:00")
    }

    func testClampSeekSeconds() {
        XCTAssertEqual(CoachingSlideAudioFormatting.clampSeekSeconds(12, duration: 65), 12)
        XCTAssertEqual(CoachingSlideAudioFormatting.clampSeekSeconds(-3, duration: 65), 0)
        XCTAssertEqual(CoachingSlideAudioFormatting.clampSeekSeconds(90, duration: 65), 65)
        XCTAssertEqual(CoachingSlideAudioFormatting.clampSeekSeconds(10, duration: 0), 0)
        XCTAssertEqual(CoachingSlideAudioFormatting.clampSeekSeconds(.nan, duration: 65), 0)
    }
}
