import XCTest
@testable import Jazzify

final class DefenseSeparateTracksTransportTests: XCTestCase {
    func testVoiceInputDuckingIsAppliedBeforeFirstRender() async {
        await MainActor.run {
            let grid = DefenseSeparateTracksTransport.computeGrid(
                sampleRate: 1_000, bpm: 120, beatsPerBar: 4,
                phraseBars: .two, progressionBars: 12, playbackRatio: 1
            )
            let phrase = DefenseSeparateTracksPhrasePcm(
                left: Array(repeating: 0.8, count: grid.cycleFrames),
                right: Array(repeating: 0.6, count: grid.cycleFrames)
            )
            let prepared = DefenseSeparateTracksPreparedSet(
                grid: grid,
                bgmLeft: Array(repeating: 0.2, count: grid.bgmFrames),
                bgmRight: Array(repeating: 0.4, count: grid.bgmFrames),
                phrasePcms: [phrase],
                speedPercent: 100,
                setId: 1
            )
            let speaker = VoiceInputPolicySnapshot(
                voiceInputActive: true, hasHeadphones: false, duckFactor: 0.25,
                separateTracksMelodyGain: 0, noteOnThresholdDb: -44
            )
            let headphones = VoiceInputPolicySnapshot(
                voiceInputActive: true, hasHeadphones: true, duckFactor: 1,
                separateTracksMelodyGain: 0.5, noteOnThresholdDb: -120
            )
            let inactive = VoiceInputPolicySnapshot(
                voiceInputActive: false, hasHeadphones: false, duckFactor: 1,
                separateTracksMelodyGain: 0.5, noteOnThresholdDb: -44
            )

            func freshState() -> DefenseSeparateTracksMixerState {
                DefenseSeparateTracksMixerState(
                    preparedSet: prepared, sessionGeneration: 1, initialPhraseIndex: 0
                )
            }

            func assertSample(
                _ state: DefenseSeparateTracksMixerState, left expectedLeft: Float,
                right expectedRight: Float, _ context: String
            ) {
                var left: Float = 0
                var right: Float = 0
                _ = DefenseSeparateTracksMix.renderBlock(
                    state: state, outputLeft: &left, outputRight: &right, blockFrames: 1,
                    phraseRequest: nil, tempoRequest: nil,
                    phraseEvalAbsoluteCycle: state.absoluteCycle, phraseEvalPhaseFrame: state.phaseFrame
                )
                XCTAssertEqual(left, expectedLeft, accuracy: 0.0001, context)
                XCTAssertEqual(right, expectedRight, accuracy: 0.0001, context)
            }

            let voiceFirst = DefenseSeparateTracksAudio(fixedVoicePolicy: speaker)
            voiceFirst.setVoiceInputDucking(true)
            let firstState = freshState()
            voiceFirst.installMixerState(firstState)
            assertSample(firstState, left: 0.1, right: 0.2, "voice first")

            let replacement = freshState()
            voiceFirst.installMixerState(replacement)
            assertSample(replacement, left: 0.1, right: 0.2, "warm replacement")

            let prepareFirst = DefenseSeparateTracksAudio(fixedVoicePolicy: speaker)
            let readyState = freshState()
            prepareFirst.installMixerState(readyState)
            assertSample(readyState, left: 0.5, right: 0.5, "before local ducking")
            prepareFirst.setVoiceInputDucking(true)
            assertSample(readyState, left: 0.1, right: 0.2, "after local ducking")

            for (label, policy) in [("headphones", headphones), ("inactive", inactive)] {
                let audio = DefenseSeparateTracksAudio(fixedVoicePolicy: policy)
                let state = freshState()
                audio.setVoiceInputDucking(true)
                audio.installMixerState(state)
                assertSample(state, left: 0.5, right: 0.5, label)
            }
        }
    }

    func testGridMatchesWebFixtureDefault() {
        let grid = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: 44100,
            bpm: 120,
            beatsPerBar: 4,
            phraseBars: .two,
            progressionBars: 12,
            playbackRatio: 1
        )
        XCTAssertEqual(grid.cycleFrames, 176400)
        XCTAssertEqual(grid.cyclesPerForm, 6)
        XCTAssertEqual(grid.bgmFrames, 1058400)
    }

    func testPhraseWindowRankOne() {
        let window = DefenseSeparateTracksTransport.phraseLoopWindow(
            rank: 1,
            phraseBars: .two,
            bpm: 120,
            beatsPerBar: 4,
            sampleRate: 44100
        )
        XCTAssertEqual(window.startMeasure, 3)
        XCTAssertEqual(window.endMeasure, 4)
        XCTAssertEqual(window.sourceStartFrame, 176400)
        XCTAssertEqual(window.sourceEndFrame, 352800)
    }

    func testReservationNearBoundaryTargetsNextCycle() {
        let plan = DefenseSeparateTracksTransport.planPhraseReservation(
            absoluteCycle: 3,
            phaseFrame: 174000,
            cycleFrames: 176400,
            beatFrames: 22050,
            phraseIndex: 2,
            revision: 2,
            generation: 1
        )
        XCTAssertEqual(plan.targetCycle, 4)
        XCTAssertEqual(plan.phraseIndex, 2)
        XCTAssertFalse(plan.immediate)
    }

    func testReservationAtBoundaryIsImmediate() {
        let plan = DefenseSeparateTracksTransport.planPhraseReservation(
            absoluteCycle: 4,
            phaseFrame: 0,
            cycleFrames: 176400,
            beatFrames: 22050,
            phraseIndex: 0,
            revision: 3,
            generation: 1
        )
        XCTAssertEqual(plan.targetCycle, 4)
        XCTAssertTrue(plan.immediate)
    }

    func testBeatInFormCycleTwoHalf() {
        let beat = DefenseSeparateTracksTransport.beatInForm(
            absoluteCycle: 2,
            phaseFrame: 88200,
            cycleFrames: 176400,
            phraseBars: 2,
            beatsPerBar: 4,
            cyclesPerForm: 6
        )
        XCTAssertEqual(beat, 20, accuracy: 0.001)
    }

    func testSourceFrameCountValidAllowsOneFrame() {
        XCTAssertTrue(
            DefenseSeparateTracksTransport.isSourceFrameCountValid(actualFrames: 793_801, expectedFrames: 793_800)
        )
        XCTAssertFalse(
            DefenseSeparateTracksTransport.isSourceFrameCountValid(actualFrames: 793_802, expectedFrames: 793_800)
        )
    }

    func testBgmReadFrameWrapsWithinForm() {
        let frame = DefenseSeparateTracksTransport.bgmReadFrame(
            absoluteCycle: 7,
            phaseFrame: 100,
            cycleFrames: 176400,
            cyclesPerForm: 6
        )
        XCTAssertEqual(frame, 176400 + 100)
    }

    func testSourceFormatUsesPreparedSampleRate() {
        let grid = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: 44100,
            bpm: 120,
            beatsPerBar: 4,
            phraseBars: .two,
            progressionBars: 12,
            playbackRatio: 1
        )
        let format = DefenseSeparateTracksPlayback.sourceFormat(sampleRate: grid.sampleRate)
        XCTAssertEqual(format.sampleRate, 44100, accuracy: 0.001)
        XCTAssertEqual(format.channelCount, 2)
    }

    func testMelodyLoopCrossfadePreservesHeadAttack() {
        var samples = [Float](repeating: 0, count: 4410)
        samples[0] = 0.8
        samples[1] = 0.6
        DefenseSeparateTracksBuffers.applyMelodyLoopCrossfade(&samples, sampleRate: 44100)
        XCTAssertEqual(samples[0], 0.8, accuracy: 0.0001)
        XCTAssertEqual(samples[1], 0.6, accuracy: 0.0001)
    }

    func testMelodyLoopCrossfadePreservesSilentTail() {
        var samples = [Float](repeating: 0, count: 4410)
        samples[0] = 0.9
        let overlapFrames = max(1, Int((44100 * 0.015).rounded()))
        for index in (samples.count - overlapFrames)..<samples.count {
            samples[index] = 0
        }
        DefenseSeparateTracksBuffers.applyMelodyLoopCrossfade(&samples, sampleRate: 44100)
        XCTAssertEqual(samples[0], 0.9, accuracy: 0.0001)
        for index in (samples.count - overlapFrames)..<samples.count {
            XCTAssertEqual(samples[index], 0, accuracy: 0.0001)
        }
    }

    func testMelodyLoopCrossfadePreservesInteriorSamples() {
        var samples = [Float](repeating: 0.75, count: 4410)
        DefenseSeparateTracksBuffers.applyMelodyLoopCrossfade(&samples, sampleRate: 44100)
        XCTAssertEqual(samples[2205], 0.75, accuracy: 0.0001)
    }

    func testPhraseSwitchUsesAudiblePhaseFrameNotHostClock() {
        let grid = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: 44100,
            bpm: 120,
            beatsPerBar: 4,
            phraseBars: .two,
            progressionBars: 12,
            playbackRatio: 1
        )
        let phraseZero = DefenseSeparateTracksPhrasePcm(
            left: [Float](repeating: 0.1, count: grid.cycleFrames),
            right: [Float](repeating: 0.1, count: grid.cycleFrames)
        )
        let phraseOne = DefenseSeparateTracksPhrasePcm(
            left: [Float](repeating: 0.9, count: grid.cycleFrames),
            right: [Float](repeating: 0.9, count: grid.cycleFrames)
        )
        let prepared = DefenseSeparateTracksPreparedSet(
            grid: grid,
            bgmLeft: [Float](repeating: 0.2, count: grid.bgmFrames),
            bgmRight: [Float](repeating: 0.2, count: grid.bgmFrames),
            phrasePcms: [phraseZero, phraseOne],
            speedPercent: 100,
            setId: 99
        )
        let state = DefenseSeparateTracksMixerState(
            preparedSet: prepared,
            sessionGeneration: 1,
            initialPhraseIndex: 0
        )
        state.absoluteCycle = 0
        state.phaseFrame = grid.beatFrames

        var left = [Float](repeating: 0, count: grid.cycleFrames)
        var right = [Float](repeating: 0, count: grid.cycleFrames)
        left.withUnsafeMutableBufferPointer { leftPointer in
            right.withUnsafeMutableBufferPointer { rightPointer in
                guard let leftBase = leftPointer.baseAddress,
                      let rightBase = rightPointer.baseAddress else {
                    XCTFail("scratch buffers unavailable")
                    return
                }
                _ = DefenseSeparateTracksMix.renderBlock(
                    state: state,
                    outputLeft: leftBase,
                    outputRight: rightBase,
                    blockFrames: grid.cycleFrames,
                    phraseRequest: DefenseSeparateTracksPhraseRequest(
                        phraseIndex: 1,
                        revision: 1,
                        generation: 1
                    ),
                    tempoRequest: nil,
                    phraseEvalAbsoluteCycle: state.absoluteCycle,
                    phraseEvalPhaseFrame: state.phaseFrame
                )
            }
        }

        XCTAssertEqual(state.audiblePhraseIndex, 1)
        XCTAssertGreaterThan(left[grid.beatFrames], 0.5)
    }

    func testMixPausedBlockIsSilent() {
        let grid = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: 44100,
            bpm: 120,
            beatsPerBar: 4,
            phraseBars: .two,
            progressionBars: 12,
            playbackRatio: 1
        )
        let phrase = DefenseSeparateTracksPhrasePcm(
            left: [Float](repeating: 1, count: grid.cycleFrames),
            right: [Float](repeating: 1, count: grid.cycleFrames)
        )
        let prepared = DefenseSeparateTracksPreparedSet(
            grid: grid,
            bgmLeft: [Float](repeating: 1, count: grid.bgmFrames),
            bgmRight: [Float](repeating: 1, count: grid.bgmFrames),
            phrasePcms: [phrase],
            speedPercent: 100,
            setId: 1
        )
        let state = DefenseSeparateTracksMixerState(
            preparedSet: prepared,
            sessionGeneration: 1,
            initialPhraseIndex: 0
        )
        state.paused = true

        var left = [Float](repeating: 9, count: 64)
        var right = [Float](repeating: 9, count: 64)
        left.withUnsafeMutableBufferPointer { leftPointer in
            right.withUnsafeMutableBufferPointer { rightPointer in
                guard let leftBase = leftPointer.baseAddress,
                      let rightBase = rightPointer.baseAddress else {
                    XCTFail("scratch buffers unavailable")
                    return
                }
                _ = DefenseSeparateTracksMix.renderBlock(
                    state: state,
                    outputLeft: leftBase,
                    outputRight: rightBase,
                    blockFrames: 64,
                    phraseRequest: nil,
                    tempoRequest: nil,
                    phraseEvalAbsoluteCycle: state.absoluteCycle,
                    phraseEvalPhaseFrame: state.phaseFrame
                )
            }
        }

        XCTAssertTrue(left.allSatisfy { $0 == 0 })
        XCTAssertTrue(right.allSatisfy { $0 == 0 })
    }

    func testRemapPhaseFramePreservesBeatInFormAcrossSampleRates() {
        let bpm = 120.0
        let beatsPerBar = 4
        let phraseBars = DefenseSeparateTracksPhraseBars.two
        let progressionBars = 12
        let playbackRatio = 1.0

        let grid441 = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: 44_100,
            bpm: bpm,
            beatsPerBar: beatsPerBar,
            phraseBars: phraseBars,
            progressionBars: progressionBars,
            playbackRatio: playbackRatio
        )
        let grid48 = DefenseSeparateTracksTransport.computeGrid(
            sampleRate: 48_000,
            bpm: bpm,
            beatsPerBar: beatsPerBar,
            phraseBars: phraseBars,
            progressionBars: progressionBars,
            playbackRatio: playbackRatio
        )

        let phase441 = grid441.cycleFrames / 2
        let mappedPhase = AudioOutputFormatResolver.remapPhaseFrame(
            phaseFrame: phase441,
            oldCycleFrames: grid441.cycleFrames,
            newCycleFrames: grid48.cycleFrames
        )

        let beat441 = DefenseSeparateTracksTransport.beatInForm(
            absoluteCycle: 3,
            phaseFrame: phase441,
            cycleFrames: grid441.cycleFrames,
            phraseBars: phraseBars.rawValue,
            beatsPerBar: beatsPerBar,
            cyclesPerForm: grid441.cyclesPerForm
        )
        let beat48 = DefenseSeparateTracksTransport.beatInForm(
            absoluteCycle: 3,
            phaseFrame: mappedPhase,
            cycleFrames: grid48.cycleFrames,
            phraseBars: phraseBars.rawValue,
            beatsPerBar: beatsPerBar,
            cyclesPerForm: grid48.cyclesPerForm
        )
        XCTAssertEqual(beat441, beat48, accuracy: 0.01)
    }
}
