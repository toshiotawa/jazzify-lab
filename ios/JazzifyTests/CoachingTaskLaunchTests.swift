import XCTest
@testable import Jazzify

final class CoachingTaskLaunchTests: XCTestCase {
    func testSupportsNativeLaunch_excludesFantasyAndSlide() {
        XCTAssertTrue(CoachingTaskLaunch.supportsNativeLaunch("defense"))
        XCTAssertTrue(CoachingTaskLaunch.supportsNativeLaunch("input_tutorial"))
        XCTAssertFalse(CoachingTaskLaunch.supportsNativeLaunch("fantasy"))
        XCTAssertFalse(CoachingTaskLaunch.supportsNativeLaunch("slide"))
        XCTAssertFalse(CoachingTaskLaunch.supportsNativeLaunch("text_report"))
    }

    func testClearConditionsParser_mapsRankAndSpeed() {
        let raw: [String: CoachingJSONValue] = [
            "rank": .string("A"),
            "speed": .double(1.25),
            "count": .int(2),
        ]
        let parsed = CoachingClearConditionsParser.parse(raw)
        XCTAssertEqual(parsed?.rank, "A")
        XCTAssertEqual(parsed?.speed, 1.25)
        XCTAssertEqual(parsed?.count, 2)
    }

    func testAttachmentHelper_rejectsOversizedPayload() {
        XCTAssertTrue(CoachingMessageAttachmentHelper.validateByteCount(Data(count: 1)))
        XCTAssertFalse(
            CoachingMessageAttachmentHelper.validateByteCount(
                Data(count: CoachingMessageAttachmentHelper.maxByteCount + 1)
            )
        )
    }

    func testAttachmentHelper_detectsJpeg() {
        let jpegHeader = Data([0xFF, 0xD8, 0xFF, 0x00])
        XCTAssertEqual(CoachingMessageAttachmentHelper.detectImageContentType(data: jpegHeader), "image/jpeg")
    }

    func testAttachmentHelper_audioMimeForMp3Extension() {
        let url = URL(fileURLWithPath: "/tmp/voice.mp3")
        XCTAssertEqual(CoachingMessageAttachmentHelper.contentTypeForAudio(url: url), "audio/mpeg")
    }

    func testCoachingTarget_isTaskScoped() {
        let taskId = UUID()
        let target = AssignmentClearTarget.coachingTask(taskId: taskId)
        if case let .coachingTask(id) = target {
            XCTAssertEqual(id, taskId)
        } else {
            XCTFail("expected coaching task target")
        }
        XCTAssertFalse(target.isLesson)
    }
}