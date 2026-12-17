import XCTest
@testable import Jazzify

final class DefenseWeakPhrasesTests: XCTestCase {
    private func makePhrase(
        id: String = "phrase-1",
        orderIndex: Int = 0,
        title: String = "Phrase 1",
        loopStartMeasure: Int? = nil,
        loopEndMeasure: Int? = nil,
        chordCount: Int = 0
    ) -> DefensePhraseDefinition {
        let chords: [SurvivalPhraseChord] = (0..<chordCount).map { idx in
            SurvivalPhraseChord(
                id: "\(id)-c-\(idx)",
                orderIndex: idx,
                chordName: "Cmaj7",
                measureNumber: idx + 1,
                notes: []
            )
        }
        return DefensePhraseDefinition(
            id: id,
            orderIndex: orderIndex,
            title: title,
            audioUrl: "https://example.com/\(id).mp3",
            loopStartMeasure: loopStartMeasure,
            loopEndMeasure: loopEndMeasure,
            keyFifths: 0,
            requiredCompletionCount: 1,
            chords: chords
        )
    }

    private func makeStage(
        playStyle: DefensePlayStyle = .phrase,
        phraseBars: Int = 2,
        phrases: [DefensePhraseDefinition]? = nil
    ) -> DefenseStageDefinition {
        DefenseStageDefinition(
            id: "00000000-0000-4000-8000-00000000d001",
            slug: "stage-1",
            stageNumber: 1,
            title: "テストステージ",
            titleEn: "Test Stage",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: phraseBars,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 1,
            difficultyLevel: 1,
            surviveSeconds: 60,
            playerHp: 5,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: playStyle,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: phrases ?? [
                makePhrase(id: "p0", orderIndex: 0, title: "Phrase 1"),
                makePhrase(id: "p1", orderIndex: 1, title: "Phrase 2"),
                makePhrase(id: "p2", orderIndex: 2, title: "Phrase 3")
            ],
            progressionChords: []
        )
    }

    func testQuestionReviewFiltersRanksAndKeepsOriginalPoolIdentity() {
        let pool = [
            makePhrase(id: "q0", title: "C ♭9", chordCount: 1),
            makePhrase(id: "q1", title: "F ♯11", chordCount: 1),
            makePhrase(id: "q2", title: "B♭ 13", chordCount: 1),
            makePhrase(id: "q3", title: "D 9", chordCount: 1),
            makePhrase(id: "q4", title: "E ♭13", chordCount: 1),
        ]
        let weak = DefenseWeakPhrases.buildWeakQuestions(pool: pool, stats: [
            0: DefenseWeakQuestionStats(misses: 0, longestAttemptSeconds: 10),
            1: DefenseWeakQuestionStats(misses: 1, longestAttemptSeconds: 4),
            2: DefenseWeakQuestionStats(misses: 2, longestAttemptSeconds: 1),
            3: DefenseWeakQuestionStats(misses: 0, longestAttemptSeconds: 9.9),
            4: DefenseWeakQuestionStats(misses: 1, longestAttemptSeconds: 6),
            99: DefenseWeakQuestionStats(misses: 9, longestAttemptSeconds: 80),
        ])
        XCTAssertEqual(weak.map(\.phraseIndex), [2, 4, 1, 0])
        XCTAssertEqual(weak.map(\.phraseId), ["q2-c-0", "q4-c-0", "q1-c-0", "q0-c-0"])
        XCTAssertEqual(weak.map(\.label), ["B♭ 13", "E ♭13", "F ♯11", "C ♭9"])
        XCTAssertEqual(weak.compactMap(\.wrongAttempts), [2, 1, 1, 0])
        XCTAssertEqual(weak.last?.activeQuestionSeconds, 10)
    }

    func testComputeLoopsTakenBoundariesAndInvalidGuards() {
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: 0, phraseLoopBars: 2), 1)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: 1.98, phraseLoopBars: 2), 1)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: 2.0, phraseLoopBars: 2), 2)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: 4.0, phraseLoopBars: 2), 3)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: -1, phraseLoopBars: 2), 1)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: .nan, phraseLoopBars: 2), 1)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: .infinity, phraseLoopBars: 2), 1)
        XCTAssertEqual(DefenseWeakPhrases.computeLoopsTaken(elapsedBars: 3, phraseLoopBars: 0), 4)
    }

    func testResolveBarSecAndPhraseLoopBars() {
        XCTAssertEqual(DefenseWeakPhrases.resolveBarSec(bpm: 120, speedRatio: 1, beatsPerBar: 4), 2.0, accuracy: 0.0001)
        XCTAssertEqual(DefenseWeakPhrases.resolveBarSec(bpm: 120, speedRatio: 0.5, beatsPerBar: 4), 4.0, accuracy: 0.0001)
        XCTAssertEqual(DefenseWeakPhrases.resolveBarSec(bpm: 0, speedRatio: 0, beatsPerBar: 0), 60.0, accuracy: 0.0001)

        let stage2 = makeStage(phraseBars: 2)
        let withMeasures = makePhrase(loopStartMeasure: 3, loopEndMeasure: 6)
        XCTAssertEqual(DefenseWeakPhrases.resolvePhraseLoopBars(stage: stage2, phrase: withMeasures), 4)

        let withChords = makePhrase(chordCount: 3)
        XCTAssertEqual(DefenseWeakPhrases.resolvePhraseLoopBars(stage: stage2, phrase: withChords), 3)

        let stage4 = makeStage(phraseBars: 4)
        XCTAssertEqual(DefenseWeakPhrases.resolvePhraseLoopBars(stage: stage4, phrase: withChords), 4)

        let stage0 = makeStage(phraseBars: 0)
        XCTAssertEqual(DefenseWeakPhrases.resolvePhraseLoopBars(stage: stage0, phrase: nil), 1)
    }

    func testDisplayLabelResolvesVoicingTitlesAndFallbacks() {
        XCTAssertEqual(
            DefenseWeakPhrases.displayLabel(
                playStyle: .chordVoicing,
                phraseTitle: "Db",
                phraseIndex: 0,
                voicingKey: "Db",
                locale: .ja
            ),
            "Key of Db"
        )
        XCTAssertEqual(
            DefenseWeakPhrases.displayLabel(
                playStyle: .phrase,
                phraseTitle: "  II-V Lick  ",
                phraseIndex: 1,
                voicingKey: nil,
                locale: .ja
            ),
            "II-V Lick"
        )
        XCTAssertEqual(
            DefenseWeakPhrases.displayLabel(
                playStyle: .phrase,
                phraseTitle: "   ",
                phraseIndex: 2,
                voicingKey: nil,
                locale: .ja
            ),
            "フレーズ3"
        )
        XCTAssertEqual(
            DefenseWeakPhrases.displayLabel(
                playStyle: .phrase,
                phraseTitle: "",
                phraseIndex: 2,
                voicingKey: nil,
                locale: .en
            ),
            "Phrase 3"
        )
    }

    func testBuildWeakPhrasesSortingTieBreakAggregationAndSwitchedFalse() {
        let logs: [DefensePhraseLoopLogEntry] = [
            DefensePhraseLoopLogEntry(phraseId: "p0", phraseIndex: 0, label: "Phrase 1", voicingKey: nil, loopsTaken: 2, switched: true),
            DefensePhraseLoopLogEntry(phraseId: "p1", phraseIndex: 1, label: "Phrase 2", voicingKey: nil, loopsTaken: 3, switched: true),
            DefensePhraseLoopLogEntry(phraseId: "p2", phraseIndex: 2, label: "Phrase 3", voicingKey: nil, loopsTaken: 5, switched: true),
            DefensePhraseLoopLogEntry(phraseId: "p3", phraseIndex: 3, label: "Phrase 4", voicingKey: nil, loopsTaken: 3, switched: false),
            DefensePhraseLoopLogEntry(phraseId: "p1", phraseIndex: 1, label: "Phrase 2", voicingKey: nil, loopsTaken: 2, switched: true),
            DefensePhraseLoopLogEntry(phraseId: "p0", phraseIndex: 0, label: "Phrase 1", voicingKey: nil, loopsTaken: 1, switched: true)
        ]

        let weak = DefenseWeakPhrases.buildWeakPhrases(logs: logs, locale: .ja)
        XCTAssertEqual(weak.map(\.label), ["Phrase 3", "Phrase 2", "Phrase 4"])
        XCTAssertEqual(weak.map(\.maxLoopsTaken), [5, 3, 3])

        let repeated = DefenseWeakPhrases.buildWeakPhrases(
            logs: [
                DefensePhraseLoopLogEntry(phraseId: "p1", phraseIndex: 1, label: "", voicingKey: nil, loopsTaken: 3, switched: true),
                DefensePhraseLoopLogEntry(phraseId: "p1", phraseIndex: 1, label: "", voicingKey: nil, loopsTaken: 4, switched: false)
            ],
            locale: .en
        )
        XCTAssertEqual(repeated.count, 1)
        XCTAssertEqual(repeated.first?.label, "Phrase 2")
        XCTAssertEqual(repeated.first?.maxLoopsTaken, 4)
    }

    func testBuildWeakPhrasesChordVoicingAggregation() {
        let logs: [DefensePhraseLoopLogEntry] = [
            DefensePhraseLoopLogEntry(phraseId: "tmpl", phraseIndex: 0, label: "Key of C", voicingKey: "C", loopsTaken: 2, switched: true),
            DefensePhraseLoopLogEntry(phraseId: "tmpl", phraseIndex: 0, label: "Key of Db", voicingKey: "Db", loopsTaken: 4, switched: true),
            DefensePhraseLoopLogEntry(phraseId: "tmpl", phraseIndex: 0, label: "Key of F", voicingKey: "F", loopsTaken: 3, switched: false),
            DefensePhraseLoopLogEntry(phraseId: "tmpl", phraseIndex: 0, label: "Key of Db", voicingKey: "Db", loopsTaken: 2, switched: true)
        ]

        let weak = DefenseWeakPhrases.buildWeakPhrases(logs: logs, locale: .en)
        XCTAssertEqual(weak.map(\.label), ["Key of Db", "Key of F"])
        XCTAssertEqual(weak.map(\.maxLoopsTaken), [4, 3])
        XCTAssertEqual(weak.map(\.voicingKey), ["Db", "F"])
    }

    func testBuildReviewQueueAndSerializeTruncation() {
        let stage = makeStage()
        XCTAssertNil(DefenseWeakPhrases.buildReviewQueue(stage: stage, weakPhrases: []))

        let phraseQueue = DefenseWeakPhrases.buildReviewQueue(
            stage: stage,
            weakPhrases: [
                DefenseWeakPhraseItem(id: "phrase:p2", phraseId: "p2", phraseIndex: 2, label: "Phrase 3", voicingKey: nil, maxLoopsTaken: 5),
                DefenseWeakPhraseItem(id: "phrase:p1", phraseId: "p1", phraseIndex: 1, label: "Phrase 2", voicingKey: nil, maxLoopsTaken: 3)
            ]
        )
        XCTAssertEqual(phraseQueue?.playStyle, .phrase)
        XCTAssertEqual(phraseQueue?.items.map(\.phraseIndex), [2, 1])

        let voicingStage = makeStage(playStyle: .chordVoicing)
        let voicingQueue = DefenseWeakPhrases.buildReviewQueue(
            stage: voicingStage,
            weakPhrases: [
                DefenseWeakPhraseItem(id: "voicing:Db", phraseId: "p0", phraseIndex: 0, label: "Key of Db", voicingKey: "Db", maxLoopsTaken: 4),
                DefenseWeakPhraseItem(id: "voicing:F", phraseId: "p0", phraseIndex: 0, label: "Key of F", voicingKey: "F", maxLoopsTaken: 3)
            ]
        )
        XCTAssertEqual(voicingQueue?.playStyle, .chordVoicing)
        XCTAssertEqual(voicingQueue?.items.compactMap(\.voicingKey), ["Db", "F"])

        let manyLogs: [DefensePhraseLoopLogEntry] = (0..<(DefenseWeakPhrases.maxLogItems + 25)).map { idx in
            DefensePhraseLoopLogEntry(
                phraseId: "p-\(idx)",
                phraseIndex: idx,
                label: "Phrase \(idx + 1)",
                voicingKey: idx % 2 == 0 ? nil : "Eb",
                loopsTaken: (idx % 5) + 1,
                switched: idx < 224
            )
        }
        let payload = DefenseWeakPhrases.serializePayload(logs: manyLogs)
        XCTAssertEqual(payload.count, DefenseWeakPhrases.maxLogItems)
        XCTAssertEqual(payload.first?.phrase_id, "p-0")
        XCTAssertNil(payload.first?.voicing_key)
        XCTAssertEqual(payload[1].voicing_key, "Eb")
        XCTAssertEqual(payload[1].loops, 2)
    }
}
