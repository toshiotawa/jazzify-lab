import XCTest
@testable import Jazzify

final class CoachingTaskLaunchTests: XCTestCase {
    func testLongToneTrainingIncludesCategoryAndNotationInstrument() throws {
        for category in ["white", "black", "mixed"] {
            let preset = LongTonePreset(id: category, category: category, notes: ["C4", "F#4"],
                                        note_order: "random", duration_seconds: 60, allow_octaves: true, transpose: 0)
            for practice in [true, false] {
                let url = try XCTUnwrap(LongToneLaunch.training(preset, practice: practice).url)
                let items = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
                XCTAssertEqual(items.first { $0.name == "category" }?.value, category)
                XCTAssertEqual(items.first { $0.name == "instrument" }?.value, NotationInstrumentPreferences.loadInstrumentId())
                XCTAssertEqual(items.first { $0.name == "mode" }?.value, practice ? "practice" : "challenge")
            }
        }
    }

    func testLongToneCoachingPreservesNotesAndHasNoRank() throws {
        let data = Data(#"{"miniGame":"balloon_long_tone","notes":["C#4","G5"],"order":"ordered","seconds":45,"octaves":false,"transpose":-2}"#.utf8)
        let config = try JSONDecoder().decode([String: CoachingJSONValue].self, from: data)
        let target = AssignmentClearTarget.coachingTask(taskId: UUID())
        let launch = try XCTUnwrap(LongToneLaunch.coaching(config, target: target))
        XCTAssertEqual(launch.target, target)
        let url = try XCTUnwrap(launch.url)
        XCTAssertEqual(url.host, "jazzify.jp")
        XCTAssertNil(url.fragment)
        let items = try XCTUnwrap(URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems)
        XCTAssertEqual(Dictionary(uniqueKeysWithValues: items.map { ($0.name, $0.value ?? "") }), [
            "mode": "challenge", "notes": "C#4,G5", "order": "ordered",
            "seconds": "45", "octaves": "0", "transpose": "-2"
        ])
        XCTAssertNil(CoachingTargetRank.resolve(taskType: "training", clearConditions: [:], launchConfig: config))
        XCTAssertNil(LongToneLaunch.coaching(["notes": .strings([])], target: target))
        XCTAssertNil(LongToneLaunch.coaching(["notes": .strings(["G7"])], target: target))
        let defaults = try XCTUnwrap(LongToneLaunch.coaching(["notes": .strings(["Ab3"])], target: target))
        XCTAssertEqual(defaults.preset.note_order, "ordered")
        XCTAssertEqual(defaults.preset.duration_seconds, 60)
        XCTAssertTrue(defaults.preset.allow_octaves)
        XCTAssertEqual(defaults.preset.transpose, 0)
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
}