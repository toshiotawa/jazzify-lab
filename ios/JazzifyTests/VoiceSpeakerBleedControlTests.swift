import XCTest
@testable import Jazzify

final class VoiceSpeakerBleedControlTests: XCTestCase {
    func testDuckFactorWhenVoiceInactive() {
        XCTAssertEqual(
            VoiceInputAudioPolicy.duckFactor(hasHeadphones: false, voiceInputActive: false),
            1,
            accuracy: 0.0001
        )
    }

    func testDuckFactorSpeakerVsHeadphones() {
        XCTAssertEqual(
            VoiceInputAudioPolicy.duckFactor(hasHeadphones: false, voiceInputActive: true),
            VoiceInputAudioPolicy.defaultSpeakerDuckFactor,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            VoiceInputAudioPolicy.duckFactor(hasHeadphones: true, voiceInputActive: true),
            1,
            accuracy: 0.0001
        )
    }

    func testSeparateTracksMelodyGainMutesOnSpeakerWithVoice() {
        XCTAssertEqual(
            VoiceInputAudioPolicy.separateTracksMelodyGain(hasHeadphones: false, voiceInputActive: true),
            0,
            accuracy: 0.0001
        )
        XCTAssertEqual(
            VoiceInputAudioPolicy.separateTracksMelodyGain(hasHeadphones: true, voiceInputActive: true),
            VoiceInputAudioPolicy.defaultMelodyGain,
            accuracy: 0.0001
        )
    }

    func testNoteOnThresholdScalesWithOutputLevel() {
        let quiet = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false,
            effectiveOutputLevel: 0,
            micSensitivity: 3
        )
        let loud = VoiceInputAudioPolicy.noteOnThresholdDb(
            hasHeadphones: false,
            effectiveOutputLevel: 1,
            micSensitivity: 3
        )
        XCTAssertLessThan(quiet, loud)
        XCTAssertEqual(quiet, -44, accuracy: 0.01)
        XCTAssertEqual(loud, -32, accuracy: 0.01)
        XCTAssertEqual(
            VoiceInputAudioPolicy.noteOnThresholdDb(hasHeadphones: true, effectiveOutputLevel: 1),
            -120,
            accuracy: 0.01
        )
    }

    func testInputGatePeakHoldAndBypass() {
        var gate = VoiceSpeakerInputGate()
        gate.recordChunkRms(linearRms: 0.1, nowMs: 0)
        let threshold = -30.0
        XCTAssertTrue(gate.allowsNoteOn(hasHeadphones: true, thresholdDb: threshold))
        XCTAssertTrue(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: threshold))
        XCTAssertTrue(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -50))

        gate.recordChunkRms(linearRms: 1e-6, nowMs: 50)
        XCTAssertTrue(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: threshold))

        gate.recordChunkRms(linearRms: 1e-6, nowMs: 150)
        XCTAssertTrue(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: threshold))

        gate.recordChunkRms(linearRms: 1e-6, nowMs: 200)
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: threshold))

        gate.reset()
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: threshold))
    }

    func testQuietAttackNeedsFrameEvidenceAndRespectsSpeakerLevel() {
        var gate = VoiceSpeakerInputGate()
        gate.recordChunkRms(linearRms: 0.003, nowMs: 0)
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -40))
        XCTAssertTrue(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -40, verifiedAttackDb: -52))
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -32, verifiedAttackDb: -52))
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -44, verifiedAttackDb: -60))
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -44, verifiedAttackDb: .nan))
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: -44, verifiedAttackDb: .infinity))
    }

    func testDistantStrikeNeedsIndependentEvidenceAndStillHasAFloor() {
        let gate = VoiceSpeakerInputGate()
        let threshold = VoiceInputAudioPolicy.noteOnThresholdDb(hasHeadphones: false, effectiveOutputLevel: 0.7)
        XCTAssertFalse(gate.allowsNoteOn(hasHeadphones: false, thresholdDb: threshold, verifiedAttackDb: -61))
        XCTAssertTrue(gate.allowsNoteOn(
            hasHeadphones: false, thresholdDb: threshold, verifiedAttackDb: -61, clearAttack: true
        ))
        XCTAssertFalse(gate.allowsNoteOn(
            hasHeadphones: false, thresholdDb: -32, verifiedAttackDb: -61, clearAttack: true
        ))
        for db: Double? in [nil, .nan, .infinity, 1, -67] {
            XCTAssertFalse(gate.allowsNoteOn(
                hasHeadphones: false, thresholdDb: -44, verifiedAttackDb: db, clearAttack: true
            ))
        }
    }

    func testRmsLinearToDb() {
        XCTAssertEqual(VoiceSpeakerInputGate.rmsLinearToDb(0), -120, accuracy: 0.01)
        XCTAssertEqual(VoiceSpeakerInputGate.rmsLinearToDb(0.1), -20, accuracy: 0.1)
    }
}

#if DEBUG && os(iOS)
private final class FakeDebugEchoSession: DebugEchoABSession {
    var available = true
    var preference = false
    var enabled = false
    var builtInRoute = true
    var recordingDefault = true
    var throwsOnSet = false
    var calls: [Bool] = []
    func setPreference(_ value: Bool) throws {
        calls.append(value)
        if throwsOnSet { throw NSError(domain: "fake", code: 1) }
        preference = value
        enabled = value
    }
}

final class DebugEchoABExperimentTests: XCTestCase {
    func testNoFlagMakesNoSetterCall() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: [])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        trial.restore(fake)
        XCTAssertTrue(fake.calls.isEmpty)
        XCTAssertFalse(trial.valid)
    }
    func testExplicitTrialRestoresOriginalOnce() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        XCTAssertTrue(trial.valid)
        trial.begin(fake, categoryOK: true) // repeated configure must not rearm
        trial.restore(fake)
        trial.restore(fake)
        XCTAssertEqual(fake.calls, [true, false])
        XCTAssertNil(trial.priorChangedPreference)
    }
    func testUnavailableAndWrongRouteFailWithoutSetter() {
        for unavailable in [true, false] {
            let fake = FakeDebugEchoSession()
            if unavailable { fake.available = false } else { fake.builtInRoute = false }
            let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
            trial.begin(fake, categoryOK: true)
            XCTAssertTrue(trial.invalid)
            XCTAssertTrue(fake.calls.isEmpty)
        }
    }
    func testActivationMismatchAndRouteChangeInvalidateAndRestore() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: false)
        XCTAssertTrue(trial.invalid)
        XCTAssertEqual(fake.calls, [true, false])
        let another = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        another.begin(fake, categoryOK: true)
        another.activated(fake, activationOK: true)
        fake.builtInRoute = false
        another.revalidate(fake)
        XCTAssertTrue(another.invalid)
        XCTAssertFalse(another.valid)
        XCTAssertEqual(fake.calls, [true, false, true])
        XCTAssertEqual(another.priorChangedPreference, false)
        fake.builtInRoute = true
        another.revalidate(fake) // even invalid trials retry safe cleanup
        XCTAssertEqual(fake.calls, [true, false, true, false])
    }
    func testOffFromTrueRestoresTrueOnEnd() {
        let fake = FakeDebugEchoSession()
        fake.preference = true; fake.enabled = true
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=off"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        XCTAssertTrue(trial.valid)
        trial.end(fake)
        XCTAssertEqual(fake.calls, [false, true])
        XCTAssertTrue(trial.ended)
    }
    func testDuplicateFlagNeverCallsSetter() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on", "--jazzify-echo-ab=off"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        trial.end(fake)
        XCTAssertTrue(fake.calls.isEmpty)
    }
    func testThrownSetterInvalidatesAndDoesNotClaimValid() {
        let fake = FakeDebugEchoSession()
        fake.throwsOnSet = true
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        XCTAssertTrue(trial.invalid)
        XCTAssertFalse(trial.valid)
    }
    func testRepeatedCategoryFailureInvalidates() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        trial.begin(fake, categoryOK: false)
        XCTAssertTrue(trial.invalid)
        XCTAssertFalse(trial.valid)
        XCTAssertEqual(fake.calls, [true, false])
    }
    func testEndedOnOtherRouteDefersCleanupUntilSafe() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        fake.builtInRoute = false
        trial.end(fake)
        XCTAssertEqual(fake.calls, [true])
        XCTAssertEqual(trial.priorChangedPreference, false)
        fake.builtInRoute = true
        trial.revalidate(fake)
        XCTAssertEqual(fake.calls, [true, false])
    }
    func testPreferenceDivergenceInvalidates() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.activated(fake, activationOK: true)
        fake.preference = false
        trial.revalidate(fake)
        XCTAssertTrue(trial.invalid)
        XCTAssertFalse(trial.valid)
        XCTAssertEqual(fake.calls, [true])
    }
    func testFailedCleanupKeepsPriorForLaterRetry() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        fake.available = false
        trial.restore(fake)
        XCTAssertEqual(trial.priorChangedPreference, false)
        fake.available = true
        trial.restore(fake)
        XCTAssertNil(trial.priorChangedPreference)
        XCTAssertEqual(fake.calls, [true, false])
    }
    func testResetDoesNotRestoreStalePreference() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        trial.mediaReset()
        trial.restore(fake)
        XCTAssertTrue(trial.invalid)
        XCTAssertEqual(fake.calls, [true])
    }
    func testExternalPreferenceChangeIsNotOverwritten() {
        let fake = FakeDebugEchoSession()
        let trial = DebugEchoABExperiment(arguments: ["--jazzify-echo-ab=on"])
        trial.begin(fake, categoryOK: true)
        fake.preference = false
        trial.restore(fake)
        XCTAssertEqual(fake.calls, [true])
        XCTAssertNil(trial.priorChangedPreference)
    }
}
#endif
