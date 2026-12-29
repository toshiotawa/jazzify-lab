import XCTest
@testable import Jazzify

final class VoiceRecognitionModeTests: XCTestCase {
    override func setUp() {
        super.setUp()
        UserDefaults.standard.removeObject(forKey: "jazzify.input.voiceRecognitionEngine")
    }

    func testStoredPestoReadsAsSingleAndEverythingElseAsChord() {
        XCTAssertEqual(VoiceRecognitionEngine.parseStored(nil), .pitchPlease)
        XCTAssertEqual(VoiceRecognitionEngine.parseStored("pesto"), .pesto)
        XCTAssertEqual(VoiceRecognitionEngine.parseStored("pitchPlease"), .pitchPlease)
        XCTAssertEqual(VoiceRecognitionEngine.parseStored("effetune"), .pitchPlease)
        XCTAssertEqual(VoiceRecognitionEngine.parseStored("unknown"), .pitchPlease)
    }

    func testDefaultEngineIsChord() {
        XCTAssertEqual(NoteInputPreferences.voiceRecognitionEngine, .pitchPlease)
    }

    func testSavingSingleAndChordRoundTrips() {
        NoteInputPreferences.voiceRecognitionEngine = .pesto
        XCTAssertEqual(NoteInputPreferences.voiceRecognitionEngine, .pesto)
        NoteInputPreferences.voiceRecognitionEngine = .pitchPlease
        XCTAssertEqual(NoteInputPreferences.voiceRecognitionEngine, .pitchPlease)
    }
}
