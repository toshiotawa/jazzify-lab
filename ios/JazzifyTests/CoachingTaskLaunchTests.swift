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

    func testCoachingReviewTarget_isNotLesson() {
        let cycleId = UUID()
        let target = AssignmentClearTarget.coachingReviewItem(cycleId: cycleId, itemKey: "defense|abc|{}")
        if case let .coachingReviewItem(id, key) = target {
            XCTAssertEqual(id, cycleId)
            XCTAssertEqual(key, "defense|abc|{}")
        } else {
            XCTFail("expected coaching review item target")
        }
        XCTAssertFalse(target.isLesson)
    }

    func testReviewItemVirtualTaskAndWebGameHash() throws {
        let cycleId = UUID()
        let userId = UUID()
        let stageId = UUID()
        let json = """
        {
          "item_key": "fantasy|\(stageId.uuidString.lowercased())|{}",
          "source_type": "day_task",
          "task_type": "fantasy",
          "title": "ブルース実践",
          "title_en": "Blues Practice",
          "description": "",
          "description_en": "",
          "target_ref_id": "\(stageId.uuidString.lowercased())",
          "launch_config": { "stageId": "\(stageId.uuidString.lowercased())" },
          "clear_conditions": {},
          "has_unmastered_source": true
        }
        """
        let item = try JSONDecoder().decode(CoachingReviewItemRow.self, from: Data(json.utf8))
        let virtualTask = CoachingTaskLaunch.virtualTaskRow(from: item, cycleId: cycleId, userId: userId)
        XCTAssertEqual(virtualTask.taskType, "fantasy")
        XCTAssertEqual(virtualTask.title, "ブルース実践")
        XCTAssertEqual(virtualTask.targetRefId, stageId.uuidString.lowercased())

        let hash = try XCTUnwrap(
            CoachingTaskLaunch.webGameHash(for: item, cycleId: cycleId, userId: userId)
        )
        XCTAssertTrue(hash.hasPrefix("fantasy?"))
        XCTAssertTrue(hash.contains("coachingReviewCycleId=\(cycleId.uuidString.lowercased())"))
        XCTAssertTrue(hash.contains("returnTo=coaching-review"))
        XCTAssertFalse(hash.contains("coachingTaskId="))
    }
}