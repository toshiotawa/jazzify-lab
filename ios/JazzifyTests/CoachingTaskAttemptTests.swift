import XCTest
@testable import Jazzify

final class CoachingTaskAttemptTests: XCTestCase {
    func testPayloadBuilder_lessonTargetReturnsNil() {
        let target = AssignmentClearTarget.lesson(lessonId: UUID(), lessonSongId: UUID())
        let payload = CoachingTaskAttemptPayloadBuilder.build(
            target: target,
            taskType: "defense",
            outcome: .gameOver,
            score: 3
        )
        XCTAssertNil(payload)
    }

    func testPayloadBuilder_coachingTaskMapsToDayTaskScope() {
        let taskId = UUID()
        let payload = CoachingTaskAttemptPayloadBuilder.build(
            target: .coachingTask(taskId: taskId),
            taskType: "training",
            outcome: .conditionFailed,
            achievedRank: " D ",
            score: 45,
            metrics: ["score": .int(45)]
        )

        XCTAssertEqual(payload?.scope, .dayTask)
        XCTAssertEqual(payload?.coachingTaskId, taskId)
        XCTAssertNil(payload?.slideId)
        XCTAssertNil(payload?.blockId)
        XCTAssertNil(payload?.cycleId)
        XCTAssertNil(payload?.reviewItemKey)
        XCTAssertEqual(payload?.taskType, "training")
        XCTAssertEqual(payload?.outcome, .conditionFailed)
        XCTAssertEqual(payload?.achievedRank, "D")
        XCTAssertEqual(payload?.score, 45)
        XCTAssertEqual(payload?.metrics, ["score": .int(45)])
    }

    func testPayloadBuilder_slideEmbeddedTrimsBlockIdAndRejectsEmpty() {
        let slideId = UUID()
        let taskId = UUID()

        let invalid = CoachingTaskAttemptPayloadBuilder.build(
            target: .coachingSlideEmbeddedTask(slideId: slideId, blockId: "   ", coachingTaskId: taskId),
            taskType: "ear_training",
            outcome: .gameOver
        )
        XCTAssertNil(invalid)

        let valid = CoachingTaskAttemptPayloadBuilder.build(
            target: .coachingSlideEmbeddedTask(slideId: slideId, blockId: " blk-1 ", coachingTaskId: taskId),
            taskType: "ear_training",
            outcome: .gameOver,
            achievedRank: "  "
        )
        XCTAssertEqual(valid?.scope, .slideEmbedded)
        XCTAssertEqual(valid?.slideId, slideId)
        XCTAssertEqual(valid?.blockId, "blk-1")
        XCTAssertEqual(valid?.coachingTaskId, taskId)
        XCTAssertNil(valid?.achievedRank)
    }

    func testPayloadBuilder_reviewItemTrimsItemKeyAndRejectsEmpty() {
        let cycleId = UUID()

        let invalid = CoachingTaskAttemptPayloadBuilder.build(
            target: .coachingReviewItem(cycleId: cycleId, itemKey: " \n "),
            taskType: "survival",
            outcome: .gameOver
        )
        XCTAssertNil(invalid)

        let valid = CoachingTaskAttemptPayloadBuilder.build(
            target: .coachingReviewItem(cycleId: cycleId, itemKey: " survival|1 "),
            taskType: "survival",
            outcome: .gameOver,
            score: 12
        )
        XCTAssertEqual(valid?.scope, .reviewItem)
        XCTAssertEqual(valid?.cycleId, cycleId)
        XCTAssertEqual(valid?.reviewItemKey, "survival|1")
        XCTAssertEqual(valid?.score, 12)
    }

    func testMetricsEncodesAsJsonObject() throws {
        let metrics: [String: CoachingJSONValue] = [
            "mode": .string("chord_precision"),
            "good_rate": .int(72),
            "perfect_ratio": .double(0.5),
            "retry": .bool(false),
        ]
        let data = try JSONEncoder().encode(metrics)
        let decoded = try JSONDecoder().decode([String: CoachingJSONValue].self, from: data)
        XCTAssertEqual(decoded, metrics)
    }

    func testSubmitGuard_claimsOnceUntilReset() {
        var guardState = CoachingAttemptSubmitGuard()
        XCTAssertFalse(guardState.hasSubmitted)
        XCTAssertTrue(guardState.tryClaim())
        XCTAssertTrue(guardState.hasSubmitted)
        XCTAssertFalse(guardState.tryClaim())

        guardState.reset()
        XCTAssertFalse(guardState.hasSubmitted)
        XCTAssertTrue(guardState.tryClaim())
    }

    func testReviewAdvanceParams_encodesPlayIdOnlyWhenPresent() throws {
        let cycleId = UUID(uuidString: "C1111111-1111-4111-8111-111111111111")!
        let playId = UUID(uuidString: "AAAAAAAA-0000-4000-8000-000000000001")!
        let withPlay = CoachingReviewAdvanceParams(
            cycleId: cycleId,
            expectedItemKey: "training::abc",
            action: "clear",
            rank: "S",
            playId: playId
        )
        let json = try XCTUnwrap(
            JSONSerialization.jsonObject(with: JSONEncoder().encode(withPlay)) as? [String: Any]
        )
        XCTAssertEqual(json["p_play_id"] as? String, "aaaaaaaa-0000-4000-8000-000000000001")
        XCTAssertEqual(json["p_expected_item_key"] as? String, "training::abc")
        XCTAssertEqual(json["p_action"] as? String, "clear")
        XCTAssertEqual(json["p_rank"] as? String, "S")

        let legacy = try XCTUnwrap(
            JSONSerialization.jsonObject(with: JSONEncoder().encode(withPlay.withoutPlayId())) as? [String: Any]
        )
        XCTAssertNil(legacy["p_play_id"])
        XCTAssertEqual(Set(legacy.keys), ["p_cycle_id", "p_expected_item_key", "p_action", "p_rank"])
    }

    func testRpcCompatibility_detectsMissingFunctionSignature() {
        struct FakeError: Error, CustomStringConvertible {
            let description: String
        }
        XCTAssertTrue(CoachingRpcCompatibility.isMissingFunctionSignature(
            FakeError(description: "PostgrestError(code: PGRST202, message: Could not find the function)")
        ))
        XCTAssertTrue(CoachingRpcCompatibility.isMissingFunctionSignature(
            FakeError(description: "Could not find the function public.advance_coaching_review_item(p_action, p_cycle_id, p_expected_item_key, p_play_id, p_rank) in the schema cache")
        ))
        XCTAssertFalse(CoachingRpcCompatibility.isMissingFunctionSignature(
            FakeError(description: "not allowed (42501)")
        ))
    }
}
