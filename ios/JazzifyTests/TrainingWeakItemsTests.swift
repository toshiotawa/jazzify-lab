import XCTest
@testable import Jazzify

final class TrainingWeakItemsTests: XCTestCase {
    private func makeQuestion(
        questionKey: String,
        promptLabel: String,
        noteName: String = "C4",
        midi: Int = 60
    ) -> TrainingQuestion {
        TrainingQuestion(
            questionKey: questionKey,
            promptLabel: promptLabel,
            notes: [
                TrainingQuestionNote(
                    noteName: noteName,
                    midi: midi,
                    pitchClass: ((midi % 12) + 12) % 12,
                    staff: 1,
                    isTarget: true
                )
            ],
            layout: .stacked,
            ordered: false,
            keyFifths: 0,
            rootMidi: midi
        )
    }

    private func makeLog(
        question: TrainingQuestion,
        durationMs: Int,
        completed: Bool = true,
        unitIndex: Int? = nil,
        unitAttemptId: Int? = nil,
        keyFifths: Int? = nil,
        keyLabel: String? = nil
    ) -> TrainingAnswerLogEntry {
        TrainingAnswerLogEntry(
            questionKey: question.questionKey,
            label: TrainingWeakItems.displayLabel(for: question),
            durationMs: durationMs,
            completed: completed,
            unitIndex: unitIndex,
            unitAttemptId: unitAttemptId,
            keyFifths: keyFifths,
            keyLabel: keyLabel,
            questionSnapshot: question
        )
    }

    func testThresholdAndTenthsRoundingConsistency() {
        XCTAssertFalse(TrainingWeakItems.isWeakDuration(0))
        XCTAssertFalse(TrainingWeakItems.isWeakDuration(2999))
        XCTAssertFalse(TrainingWeakItems.isWeakDuration(3000))
        XCTAssertTrue(TrainingWeakItems.isWeakDuration(3001))
        XCTAssertTrue(TrainingWeakItems.isWeakDuration(3099))
        XCTAssertTrue(TrainingWeakItems.isWeakDuration(3100))
        XCTAssertTrue(TrainingWeakItems.isWeakDuration(4230))

        XCTAssertEqual(TrainingWeakItems.roundedUpTenths(for: 0), 0)
        XCTAssertEqual(TrainingWeakItems.roundedUpTenths(for: 3000), 30)
        XCTAssertEqual(TrainingWeakItems.roundedUpTenths(for: 3001), 31)
        XCTAssertEqual(TrainingWeakItems.roundedUpTenths(for: 3099), 31)
        XCTAssertEqual(TrainingWeakItems.roundedUpTenths(for: 3100), 31)
        XCTAssertEqual(TrainingWeakItems.roundedUpTenths(for: 4230), 43)

        XCTAssertEqual(TrainingWeakItems.formatDuration(3000, locale: .ja), "3.0秒")
        XCTAssertEqual(TrainingWeakItems.formatDuration(3001, locale: .ja), "3.1秒")
        XCTAssertEqual(TrainingWeakItems.formatDuration(4230, locale: .ja), "4.3秒")
        XCTAssertEqual(TrainingWeakItems.formatDuration(4230, locale: .en), "4.3s")
    }

    func testDisplayLabelResolvesNoteReadingWrittenSpelling() {
        let chordQ = makeQuestion(questionKey: "chord:C:maj7:0", promptLabel: "CM7")
        XCTAssertEqual(TrainingWeakItems.displayLabel(for: chordQ), "CM7")

        let noteQ = makeQuestion(questionKey: "note:58:C4", promptLabel: "", noteName: "Bb3", midi: 58)
        XCTAssertEqual(TrainingWeakItems.displayLabel(for: noteQ), "C4")

        let fallbackQ = makeQuestion(questionKey: "other:key", promptLabel: "", noteName: "F#4", midi: 66)
        XCTAssertEqual(TrainingWeakItems.displayLabel(for: fallbackQ), "F#4")
    }

    func testSingleQuestionDeduplicationSortAndTieBreaks() {
        let qA = makeQuestion(questionKey: "chord:A:maj7:0", promptLabel: "AM7")
        let qB = makeQuestion(questionKey: "chord:B:maj7:0", promptLabel: "BM7")
        let qC = makeQuestion(questionKey: "chord:C:maj7:0", promptLabel: "CM7")
        let qFast = makeQuestion(questionKey: "chord:D:maj7:0", promptLabel: "DM7")

        let logs: [TrainingAnswerLogEntry] = [
            makeLog(question: qA, durationMs: 3500),
            makeLog(question: qB, durationMs: 4000, completed: true),
            makeLog(question: qC, durationMs: 4000, completed: false),
            makeLog(question: qA, durationMs: 5200),
            makeLog(question: qB, durationMs: 4000, completed: false),
            makeLog(question: qFast, durationMs: 3000)
        ]

        let weak = TrainingWeakItems.buildWeakItems(logs: logs, aggregateByUnit: false, progressionUnits: nil)
        XCTAssertEqual(weak.map(\.label), ["AM7", "BM7", "CM7"])
        XCTAssertEqual(weak.map(\.durationMs), [5200, 4000, 4000])
        XCTAssertEqual(weak.map(\.timedOut), [false, true, true])
    }

    func testTimedOutUnansweredIncludedOnlyOver3000Ms() {
        let qSlow = makeQuestion(questionKey: "note:67:G4", promptLabel: "", noteName: "G4", midi: 67)
        let qQuick = makeQuestion(questionKey: "note:60:C4", promptLabel: "", noteName: "C4", midi: 60)

        let weak = TrainingWeakItems.buildWeakItems(
            logs: [
                makeLog(question: qSlow, durationMs: 3001, completed: false),
                makeLog(question: qQuick, durationMs: 3000, completed: false)
            ],
            aggregateByUnit: false,
            progressionUnits: nil
        )

        XCTAssertEqual(weak.count, 1)
        XCTAssertEqual(weak.first?.label, "G4")
        XCTAssertEqual(weak.first?.timedOut, true)
        XCTAssertEqual(weak.first?.durationMs, 3001)
    }

    func testProgressionKeyAggregationAndMinorKeyDerivation() {
        let unitC = TrainingProgressionUnit(
            unitIndex: 0,
            keyFifths: 0,
            questions: [
                makeQuestion(questionKey: "progression:0:0:Dm7", promptLabel: "Dm7"),
                makeQuestion(questionKey: "progression:0:1:G7", promptLabel: "G7"),
                makeQuestion(questionKey: "progression:0:2:CM7", promptLabel: "CM7")
            ]
        )
        let unitF = TrainingProgressionUnit(
            unitIndex: 1,
            keyFifths: -1,
            questions: [
                makeQuestion(questionKey: "progression:1:0:Gm7", promptLabel: "Gm7"),
                makeQuestion(questionKey: "progression:1:1:C7", promptLabel: "C7"),
                makeQuestion(questionKey: "progression:1:2:FM7", promptLabel: "FM7")
            ]
        )
        let unitCSharpMinor = TrainingProgressionUnit(
            unitIndex: 2,
            keyFifths: 4,
            questions: [
                makeQuestion(questionKey: "progression:2:0:D#m7b5", promptLabel: "D#m7b5"),
                makeQuestion(questionKey: "progression:2:1:G#7", promptLabel: "G#7"),
                makeQuestion(questionKey: "progression:2:2:C#m6(9)", promptLabel: "C#m6(9)")
            ]
        )
        let unitAMinor = TrainingProgressionUnit(
            unitIndex: 3,
            keyFifths: 0,
            questions: [
                makeQuestion(questionKey: "progression:3:0:Bm7b5", promptLabel: "Bm7b5"),
                makeQuestion(questionKey: "progression:3:1:E7", promptLabel: "E7"),
                makeQuestion(questionKey: "progression:3:2:AmM7(omit 6)", promptLabel: "AmM7(omit 6)")
            ]
        )
        let units = [unitC, unitF, unitCSharpMinor, unitAMinor]

        XCTAssertTrue(TrainingWeakItems.isProgressionKeyAggregation(units: units))
        XCTAssertEqual(TrainingWeakItems.deriveProgressionUnitKeyLabel(unitC), "C")
        XCTAssertEqual(TrainingWeakItems.deriveProgressionUnitKeyLabel(unitCSharpMinor), "C#m")
        XCTAssertEqual(TrainingWeakItems.deriveProgressionUnitKeyLabel(unitAMinor), "Am")

        let logs: [TrainingAnswerLogEntry] = [
            // Unit 0 (Key of C): attempt 1 = 2000ms, attempt 2 = 2000ms -> must NOT merge to 4000ms
            makeLog(question: unitC.questions[0], durationMs: 700, unitIndex: 0, unitAttemptId: 1, keyFifths: 0, keyLabel: "C"),
            makeLog(question: unitC.questions[1], durationMs: 700, unitIndex: 0, unitAttemptId: 1, keyFifths: 0, keyLabel: "C"),
            makeLog(question: unitC.questions[2], durationMs: 600, unitIndex: 0, unitAttemptId: 1, keyFifths: 0, keyLabel: "C"),
            makeLog(question: unitC.questions[0], durationMs: 800, unitIndex: 0, unitAttemptId: 2, keyFifths: 0, keyLabel: "C"),
            makeLog(question: unitC.questions[1], durationMs: 600, unitIndex: 0, unitAttemptId: 2, keyFifths: 0, keyLabel: "C"),
            makeLog(question: unitC.questions[2], durationMs: 600, unitIndex: 0, unitAttemptId: 2, keyFifths: 0, keyLabel: "C"),
            // Unit 1 (Key of F): 1200 + 1100 + 900 = 3200ms
            makeLog(question: unitF.questions[0], durationMs: 1200, unitIndex: 1, unitAttemptId: 3, keyFifths: -1, keyLabel: "F"),
            makeLog(question: unitF.questions[1], durationMs: 1100, unitIndex: 1, unitAttemptId: 3, keyFifths: -1, keyLabel: "F"),
            makeLog(question: unitF.questions[2], durationMs: 900, unitIndex: 1, unitAttemptId: 3, keyFifths: -1, keyLabel: "F"),
            // Unit 2 (Key of C#m): 1500 + 2000 (timedOut) = 3500ms
            makeLog(question: unitCSharpMinor.questions[0], durationMs: 1500, unitIndex: 2, unitAttemptId: 4, keyFifths: 4, keyLabel: "C#m"),
            makeLog(question: unitCSharpMinor.questions[1], durationMs: 2000, completed: false, unitIndex: 2, unitAttemptId: 4, keyFifths: 4, keyLabel: "C#m")
        ]

        let weak = TrainingWeakItems.buildWeakItems(logs: logs, aggregateByUnit: true, progressionUnits: units)
        XCTAssertEqual(weak.map(\.label), ["Key of C#m", "Key of F"])
        XCTAssertEqual(weak.map(\.durationMs), [3500, 3200])
        XCTAssertEqual(weak.map(\.timedOut), [true, false])
        XCTAssertEqual(weak[0].questions.count, 3)
        XCTAssertEqual(weak[1].questions.count, 3)
    }

    func testDoesNotAggregateByKeyForSingleUnitOrUnitSizeOne() {
        let singleSong = [
            TrainingProgressionUnit(
                unitIndex: 0,
                keyFifths: -1,
                questions: [
                    makeQuestion(questionKey: "progression:0:0:F7", promptLabel: "F7"),
                    makeQuestion(questionKey: "progression:0:1:Bb7", promptLabel: "Bb7")
                ]
            )
        ]
        XCTAssertFalse(TrainingWeakItems.isProgressionKeyAggregation(units: singleSong))

        let unitSizeOne = [
            TrainingProgressionUnit(unitIndex: 0, keyFifths: 0, questions: [makeQuestion(questionKey: "p:0:0", promptLabel: "CM7")]),
            TrainingProgressionUnit(unitIndex: 1, keyFifths: -1, questions: [makeQuestion(questionKey: "p:1:0", promptLabel: "FM7")])
        ]
        XCTAssertFalse(TrainingWeakItems.isProgressionKeyAggregation(units: unitSizeOne))
        XCTAssertFalse(TrainingWeakItems.isProgressionKeyAggregation(units: nil))
    }

    func testReviewQueueAndPayloadTruncation() {
        XCTAssertNil(TrainingWeakItems.buildReviewQueue(from: []))

        let q = makeQuestion(questionKey: "chord:C:maj7:0", promptLabel: "CM7")
        let logs = (0..<350).map { makeLog(question: q, durationMs: 1000 + $0) }
        let payload = TrainingWeakItems.serializePayload(logs: logs)
        XCTAssertEqual(payload.count, 300)
        XCTAssertEqual(payload.first?.q, "chord:C:maj7:0")
        XCTAssertEqual(payload.first?.ms, 1000)
    }
}
