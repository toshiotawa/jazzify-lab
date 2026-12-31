import XCTest
@testable import Jazzify

final class PhraseLibraryPreviewTests: XCTestCase {
    func testListenLoopAndFrameCount() {
        XCTAssertEqual(PhrasePractice.listenLoopSec(loopDurationSec: 6, loopMeasures: 4), 3)
        XCTAssertEqual(PhrasePractice.listenLoopSec(loopDurationSec: 96, loopMeasures: 64, sectionMeasures: 4), 3)
        XCTAssertEqual(PhrasePractice.listenLoopFrameCount(sampleRate: 48_000, loopSec: 3, availableFrames: 200_000), 144_000)
        XCTAssertEqual(PhrasePractice.listenLoopFrameCount(sampleRate: 44_100, loopSec: 3, availableFrames: 1_000), 1_000)
        XCTAssertEqual(PhrasePractice.listenPlayMeasureCount(loopMeasures: 4), 2)
        XCTAssertEqual(PhrasePractice.listenPlayMeasureCount(loopMeasures: 64, sectionMeasures: 4), 2)
    }

    func testPlayScoreKeepsAttributesAndDropsListenMeasures() {
        let xml = """
        <?xml version="1.0"?><score-partwise><part id="P1">
        <measure number="1"><attributes><divisions>4</divisions><key><fifths>-1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>
        <note><pitch><step>C</step><octave>4</octave></pitch><duration>16</duration><voice>4</voice></note></measure>
        <measure number="2"><note><pitch><step>D</step><octave>4</octave></pitch><duration>16</duration><voice>4</voice><tie type="start"/></note></measure>
        <measure number="3"><note><pitch><step>D</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice><tie type="stop"/></note></measure>
        <measure number="4"><note><pitch><step>E</step><octave>4</octave></pitch><duration>16</duration><voice>1</voice></note></measure>
        </part></score-partwise>
        """
        let cropped = PhraseLibraryListenScore.playScore(xml: xml, loopMeasures: 4)
        XCTAssertEqual(cropped.loopMeasures, 2)
        XCTAssertTrue(cropped.xml.contains("number=\"1\""))
        XCTAssertTrue(cropped.xml.contains("number=\"2\""))
        XCTAssertFalse(cropped.xml.contains("number=\"3\""))
        XCTAssertTrue(cropped.xml.contains("<fifths>-1</fifths>"))
        XCTAssertFalse(cropped.xml.contains("tie type=\"stop\""))
        XCTAssertTrue(cropped.xml.contains("<step>D</step>"))

        let allXml = xml.replacingOccurrences(
            of: "</part>",
            with: "<measure number=\"5\"/><measure number=\"6\"/><measure number=\"7\"/><measure number=\"8\"/></part>"
        )
        let allCropped = PhraseLibraryListenScore.playScore(xml: allXml, loopMeasures: 8, sectionMeasures: 4)
        XCTAssertEqual(allCropped.loopMeasures, 2)
        XCTAssertFalse(allCropped.xml.contains("number=\"5\""))

        let playOnly = "<?xml version=\"1.0\"?><score-partwise><part id=\"P1\"><measure number=\"1\"/><measure number=\"2\"/></part></score-partwise>"
        XCTAssertEqual(PhraseLibraryListenScore.playScore(xml: playOnly, loopMeasures: 4).xml, playOnly)
        XCTAssertEqual(PhraseLibraryListenScore.playScore(xml: xml, loopMeasures: 3).loopMeasures, 3)
    }

    func testLibraryNextAndJudgmentTimeline() {
        var settings = PhrasePractice(keys: Set([0, 1, 2]), laps: 2)
        XCTAssertEqual(settings.next(after: 0, lap: 1), 1)
        XCTAssertEqual(settings.next(after: 2, lap: 1), 0)
        XCTAssertNil(settings.next(after: 2, lap: 2))
        settings.laps = 0
        XCTAssertEqual(settings.next(after: 2, lap: 9), 0)
        XCTAssertEqual(
            EarTrainingOsmdSeamlessPhrase.libraryJudgmentTimelineSec(audioTimelineSec: 0.1, judgmentOffsetSec: 6),
            6.1,
            accuracy: 1e-9
        )
        XCTAssertFalse(
            EarTrainingOsmdSeamlessPhrase.shouldFinalizeLibraryPendingGrade(
                judgmentTimeSec: 6.24,
                pendingJudgmentEndSec: 6.25
            )
        )
        XCTAssertTrue(
            EarTrainingOsmdSeamlessPhrase.shouldFinalizeLibraryPendingGrade(
                judgmentTimeSec: 6.25,
                pendingJudgmentEndSec: 6.25
            )
        )
        XCTAssertFalse(EarTrainingOsmdSeamlessPhrase.shouldSkipPhraseLeadInOnRestart(phraseIndex: 0, libraryLap: 1))
        XCTAssertTrue(EarTrainingOsmdSeamlessPhrase.shouldSkipPhraseLeadInOnRestart(phraseIndex: 1, libraryLap: 1))
        XCTAssertTrue(EarTrainingOsmdSeamlessPhrase.shouldSkipPhraseLeadInOnRestart(phraseIndex: 0, libraryLap: 2))
    }
}
