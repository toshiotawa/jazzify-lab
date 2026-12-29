import XCTest
@testable import Jazzify

final class CoachingTaskLaunchTests: XCTestCase {
    func testBalloonWebLoginOpensTrainingAndCoaching() throws {
        let training = try XCTUnwrap(BalloonWebLogin.url(locale: .ja, redirect: "/main/play/training"))
        XCTAssertEqual(training.host, "jazzify.jp")
        XCTAssertEqual(training.path, "/login")
        XCTAssertEqual(URLComponents(url: training, resolvingAgainstBaseURL: false)?.queryItems?.first?.value, "/main/play/training")

        let coaching = try XCTUnwrap(BalloonWebLogin.url(locale: .en, redirect: "/main/coaching"))
        XCTAssertEqual(coaching.host, "en.jazzify.jp")
        XCTAssertEqual(coaching.path, "/login")
        XCTAssertEqual(URLComponents(url: coaching, resolvingAgainstBaseURL: false)?.queryItems?.first?.value, "/main/coaching")

        let config: [String: CoachingJSONValue] = ["miniGame": .string("balloon_long_tone")]
        XCTAssertNil(CoachingTargetRank.resolve(taskType: "training", clearConditions: [:], launchConfig: config))
    }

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

    func testSlideBalloonGameTaskBlockIsWebOnlyAndHasNoTargetRank() throws {
        let slideId = UUID()
        let userId = UUID()
        let json = """
        {
          "type": "game_task",
          "id": "balloon-block-1",
          "task_type": "training",
          "title": "風船ロングトーン",
          "launch_config": {
            "miniGame": "balloon_long_tone",
            "notes": ["G4", "C5"],
            "order": "ordered",
            "seconds": 60,
            "octaves": true,
            "transpose": 0
          },
          "clear_conditions": {}
        }
        """
        let block = try JSONDecoder().decode(CoachingSlideBlockDTO.self, from: Data(json.utf8))
        let task = try XCTUnwrap(
            CoachingTaskLaunch.virtualTaskRow(from: block, slideId: slideId, userId: userId)
        )
        XCTAssertEqual(task.taskType, "training")
        XCTAssertEqual(task.launchConfig["miniGame"]?.stringValue, "balloon_long_tone")
        XCTAssertTrue(
            CoachingTaskLaunch.isWebOnlyMiniGame(taskType: task.taskType, launchConfig: task.launchConfig)
        )
        XCTAssertNil(
            CoachingTargetRank.resolve(
                taskType: task.taskType,
                clearConditions: task.clearConditions,
                launchConfig: task.launchConfig
            )
        )
    }

    func testIsWebOnlyMiniGame_onlyMatchesBalloonLongTone() {
        let balloon: [String: CoachingJSONValue] = ["miniGame": .string("balloon_long_tone")]
        let other: [String: CoachingJSONValue] = ["miniGame": .string("fingering_rainbow")]
        XCTAssertTrue(CoachingTaskLaunch.isWebOnlyMiniGame(taskType: "training", launchConfig: balloon))
        XCTAssertFalse(CoachingTaskLaunch.isWebOnlyMiniGame(taskType: "training", launchConfig: other))
        XCTAssertFalse(CoachingTaskLaunch.isWebOnlyMiniGame(taskType: "defense", launchConfig: balloon))
        XCTAssertFalse(CoachingTaskLaunch.isWebOnlyMiniGame(taskType: "training", launchConfig: nil))
    }
}