import SpriteKit
import XCTest
@testable import Jazzify

final class DefenseCallResponseTests: XCTestCase {
    private let config8x1 = DefenseCallResponseConfig(
        audioLoopBars: 8,
        callBars: 1,
        responseBars: 1,
        cycleBars: 2
    )
    private let config4x1x3 = DefenseCallResponseConfig(
        audioLoopBars: 4,
        callBars: 1,
        responseBars: 3,
        cycleBars: 4
    )
    private let barSec = 2.0
    private let beatsPerBar = 4

    private func listeningPresentation(
        elapsed: Double,
        audibleElapsed: Double?,
        meter: Int = 4,
        barSec: Double? = nil,
        forceWait: Bool = false
    ) -> DefenseCallResponsePresentation? {
        let config = DefenseCallResponseConfig(audioLoopBars: 12, callBars: 3, responseBars: 3, cycleBars: 6)
        let barLength = barSec ?? Double(meter) * 0.5
        let snapshot = DefenseCallResponse.resolve(
            config: config,
            elapsedFromPhraseStartSec: elapsed,
            barSec: barLength,
            beatsPerBar: meter,
            transitionWaitUntilElapsedSec: nil,
            forceTransitionWait: forceWait
        )
        return DefenseCallResponse.presentation(
            snapshot: snapshot,
            config: config,
            audibleElapsedSec: audibleElapsed,
            barSec: barLength,
            beatsPerBar: meter
        )
    }

    func testListeningPresentationFollowsThreeBarsAndCountsUpFinalBar() {
        let samples: [(Double, Int, Int?)] = [
            (0, 1, nil), (1.999, 1, nil), (2, 2, nil), (3.999, 2, nil),
            (4, 3, 1), (4.499, 3, 1), (4.5, 3, 2), (5, 3, 3),
            (5.5, 3, 4), (5.99, 3, 4), (12, 1, nil), (16.5, 3, 2), (24, 1, nil),
        ]
        for (elapsed, measure, beat) in samples {
            XCTAssertEqual(
                listeningPresentation(elapsed: elapsed, audibleElapsed: elapsed),
                .init(cue: .listen, listeningMeasure: measure, listenBeat: beat),
                "elapsed: \(elapsed)"
            )
        }
    }

    func testListeningPresentationIsMeterAwareAndDoesNotAlterPlayOrWait() {
        XCTAssertEqual(listeningPresentation(elapsed: 1.5, audibleElapsed: 1.5, meter: 3)?.listeningMeasure, 2)
        XCTAssertEqual(
            listeningPresentation(elapsed: 3, audibleElapsed: 3, meter: 3),
            .init(cue: .listen, listeningMeasure: 3, listenBeat: 1)
        )
        XCTAssertEqual(
            listeningPresentation(elapsed: 3.5, audibleElapsed: 3.5, meter: 3),
            .init(cue: .listen, listeningMeasure: 3, listenBeat: 2)
        )
        XCTAssertEqual(
            listeningPresentation(elapsed: 4.49, audibleElapsed: 4.49, meter: 3),
            .init(cue: .listen, listeningMeasure: 3, listenBeat: 3)
        )
        XCTAssertEqual(
            listeningPresentation(elapsed: 4.5, audibleElapsed: 4.5, meter: 3),
            .init(cue: .play, listeningMeasure: nil, listenBeat: nil)
        )
        XCTAssertEqual(
            listeningPresentation(elapsed: -0.1, audibleElapsed: -0.1),
            .init(cue: .listen, listeningMeasure: nil, listenBeat: nil)
        )
        XCTAssertEqual(
            listeningPresentation(elapsed: 4.5, audibleElapsed: nil),
            .init(cue: .listen, listeningMeasure: nil, listenBeat: nil)
        )
        XCTAssertNil(listeningPresentation(elapsed: 5.5, audibleElapsed: 5.5, forceWait: true))
        let fastBarSec = 240.0 / 137
        let lastBarStart = 2 * fastBarSec
        let secondBeat = lastBarStart + 0.25 * fastBarSec
        let fourthBeat = lastBarStart + 0.75 * fastBarSec
        XCTAssertEqual(listeningPresentation(elapsed: lastBarStart, audibleElapsed: lastBarStart, barSec: fastBarSec),
                       .init(cue: .listen, listeningMeasure: 3, listenBeat: 1))
        XCTAssertEqual(listeningPresentation(elapsed: secondBeat, audibleElapsed: secondBeat, barSec: fastBarSec),
                       .init(cue: .listen, listeningMeasure: 3, listenBeat: 2))
        XCTAssertEqual(listeningPresentation(elapsed: fourthBeat, audibleElapsed: fourthBeat, barSec: fastBarSec),
                       .init(cue: .listen, listeningMeasure: 3, listenBeat: 4))
    }

    private func crStage() -> DefenseStageDefinition {
        DefenseStageDefinition(
            id: "cr-stage",
            slug: "cr",
            stageNumber: 101,
            title: "CR",
            titleEn: "CR",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            audioLoopBars: 8,
            callResponseBars: 1,
            callResponseResponseBars: nil,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 3,
            difficultyLevel: 5,
            surviveSeconds: 96,
            playerHp: 16,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .phrase,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [],
            progressionChords: []
        )
    }

    func testConfigFromStage() {
        XCTAssertEqual(DefenseCallResponse.config(for: crStage()), config8x1)
        XCTAssertNil(DefenseCallResponse.config(for: crStage().withAudioLoopBars(7)))
    }

    func testConfig1c3() {
        let stage = crStage().withLoopAndResponse(audioLoopBars: 4, responseBars: 3)
        XCTAssertEqual(DefenseCallResponse.config(for: stage), config4x1x3)
    }

    func testBarPhaseCallAndResponse() {
        let call = DefenseCallResponse.resolve(
            config: config8x1,
            elapsedFromPhraseStartSec: 0.5,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil
        )
        XCTAssertEqual(call.phase, .call)
        XCTAssertEqual(call.cue, .listen)
        XCTAssertEqual(call.enemyBehavior, .dance)
        XCTAssertFalse(call.judgeActive)

        let response = DefenseCallResponse.resolve(
            config: config8x1,
            elapsedFromPhraseStartSec: 2.5,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil
        )
        XCTAssertEqual(response.phase, .response)
        XCTAssertEqual(response.cue, .play)
        XCTAssertEqual(response.enemyBehavior, .approach)
        XCTAssertTrue(response.judgeActive)
    }

    func testLoopIndexOnWrap() {
        let snap = DefenseCallResponse.resolve(
            config: config4x1x3,
            elapsedFromPhraseStartSec: 8,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil
        )
        XCTAssertEqual(snap.loopIndex, 1)
        XCTAssertEqual(snap.phase, .call)
    }

    func testLeadWindow() {
        let before = DefenseCallResponse.resolve(
            config: config8x1,
            elapsedFromPhraseStartSec: 1.969,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil
        )
        XCTAssertFalse(before.judgeActive)

        let atLead = DefenseCallResponse.resolve(
            config: config8x1,
            elapsedFromPhraseStartSec: 1.97,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil
        )
        XCTAssertTrue(atLead.judgeActive)
    }

    func testTransitionWait() {
        let wait = DefenseCallResponse.resolve(
            config: config8x1,
            elapsedFromPhraseStartSec: 5.5,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: 6
        )
        XCTAssertEqual(wait.phase, .transitionWait)
        XCTAssertEqual(wait.enemyBehavior, .pause)
        XCTAssertNil(wait.cue)
        XCTAssertFalse(wait.judgeActive)

        let after = DefenseCallResponse.resolve(
            config: config8x1,
            elapsedFromPhraseStartSec: 8,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: 6
        )
        XCTAssertEqual(after.phase, .call)
        XCTAssertEqual(after.enemyBehavior, .dance)
    }

    func testPlanNextBarSwitchSkipsImmediateBeatWindow() {
        let transportStart = 10.0
        let next = DefenseTransport.planNextBarSwitch(now: 11.2, transportStart: transportStart, barSec: barSec)
        XCTAssertEqual(next, 12.0, accuracy: 1e-9)
        let late = DefenseTransport.planNextBarSwitch(now: 11.95, transportStart: transportStart, barSec: barSec)
        XCTAssertEqual(late, 12.0, accuracy: 1e-9)
    }

    func testTransitionEndBarIndex() {
        XCTAssertEqual(DefenseCallResponse.transitionEndBarIndex(elapsedFromPhraseStartSec: 5.5, barSec: barSec), 3)
        XCTAssertEqual(DefenseCallResponse.transitionEndBarIndex(elapsedFromPhraseStartSec: 0, barSec: barSec), 1)
    }

    func testDanceFramePicksCycle() {
        let frame0 = DefenseEnemyConfig.pickFrame(
            elapsedSec: 0,
            slotIndex: 0,
            moving: false,
            flying: false,
            attacking: false,
            enemyBehavior: .dance,
            danceBeatPhase: 0.25
        )
        let frame1 = DefenseEnemyConfig.pickFrame(
            elapsedSec: 0,
            slotIndex: 1,
            moving: false,
            flying: false,
            attacking: false,
            enemyBehavior: .dance,
            danceBeatPhase: 0.25
        )
        XCTAssertTrue(DefenseEnemyFrame.danceCycle.contains(frame0))
        XCTAssertTrue(DefenseEnemyFrame.danceCycle.contains(frame1))
        XCTAssertNotEqual(frame0, frame1)

        let danceOverridesAttack = DefenseEnemyConfig.pickFrame(
            elapsedSec: 0,
            slotIndex: 0,
            moving: false,
            flying: false,
            attacking: true,
            enemyBehavior: .dance,
            danceBeatPhase: 0.25
        )
        XCTAssertTrue(DefenseEnemyFrame.danceCycle.contains(danceOverridesAttack))

        let pauseOverridesAttack = DefenseEnemyConfig.pickFrame(
            elapsedSec: 0,
            slotIndex: 0,
            moving: true,
            flying: true,
            attacking: true,
            enemyBehavior: .pause,
            danceBeatPhase: 0.25
        )
        XCTAssertEqual(pauseOverridesAttack, .idle)
    }

    func testTutorialConstantsMatchCallResponseSpec() {
        XCTAssertEqual(DefenseTutorialConstants.bpm, 60)
        XCTAssertEqual(DefenseTutorialConstants.audioLoopBars, 8)
        XCTAssertEqual(DefenseTutorialConstants.callResponseBars, 1)
        XCTAssertEqual(DefenseTutorialConstants.loopSec, 32, accuracy: 1e-9)
        XCTAssertEqual(
            DefenseTutorialConstants.audioUrl,
            "https://jazzify-cdn.com/sozai/defense-call-response/defense-tutorial-call-response-cde-bpm60.mp3"
        )
    }

    func testResetProgressKeepsCompletionCount() {
        var state = DefensePhraseJudge.createInitialState(phrases: [])
        state.completionCount = 2
        state.chordIndex = 1
        state.correctNoteIndices = [0, 1]
        let reset = DefensePhraseJudge.resetProgressForNextCycle(state)
        XCTAssertEqual(reset.completionCount, 2)
        XCTAssertEqual(reset.chordIndex, 0)
        XCTAssertTrue(reset.correctNoteIndices.isEmpty)
    }

    func testStageDefinitionBackwardCompatibleInit() {
        let stage = DefenseStageDefinition(
            id: "legacy",
            slug: "legacy",
            stageNumber: 1,
            title: "T",
            titleEn: "T",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 1,
            difficultyLevel: 1,
            surviveSeconds: 60,
            playerHp: 10,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .phrase,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [],
            progressionChords: []
        )
        XCTAssertNil(stage.audioLoopBars)
        XCTAssertNil(stage.callResponseBars)
        XCTAssertNil(DefenseCallResponse.config(for: stage))
    }

    func testTierPresetClampAndStarRank() {
        XCTAssertEqual(DefenseCallResponseTier.clampTierLevel(0), 1)
        XCTAssertEqual(DefenseCallResponseTier.clampTierLevel(3), 3)
        XCTAssertEqual(DefenseCallResponseTier.clampTierLevel(9), 5)
        XCTAssertEqual(DefenseCallResponseTier.tierPreset(for: 1).enemyHp, 2)
        XCTAssertEqual(DefenseCallResponseTier.tierPreset(for: 5).maxEnemies, 10)
        XCTAssertEqual(DefenseCallResponseTier.starRank(playerHp: 16, playerMaxHp: 16), 3)
        XCTAssertEqual(DefenseCallResponseTier.starRank(playerHp: 9, playerMaxHp: 16), 2)
        XCTAssertEqual(DefenseCallResponseTier.starRank(playerHp: 4, playerMaxHp: 16), 1)
        XCTAssertEqual(DefenseCallResponseTier.formatStarRank(2), "★★☆")
    }

    func testBuildBaseDifficultyMeasureTriggerHalvesHp() {
        let stage = crStage().withAttackTrigger(.measure)
        let difficulty = DefenseCallResponseTier.buildBaseDifficulty(
            tierLevel: 5,
            bpm: stage.bpm,
            beatsPerBar: stage.beatsPerBar,
            phraseBars: stage.phraseBars,
            attackTrigger: .measure,
            phrases: []
        )
        XCTAssertEqual(difficulty.enemyHp, 3)
    }

    func testSparse2Bar7NoteClearGuardAllTiers() {
        let sparsePhrase = DefensePhraseDefinition(
            id: "sp",
            orderIndex: 0,
            title: "sparse",
            audioUrl: "",
            loopStartMeasure: nil,
            loopEndMeasure: nil,
            keyFifths: nil,
            requiredCompletionCount: 3,
            chords: [
                SurvivalPhraseChord(
                    id: "c",
                    orderIndex: 0,
                    chordName: "Dm7",
                    measureNumber: 1,
                    notes: (0..<7).map { idx in
                        SurvivalPhraseChordNote(
                            orderIndex: idx,
                            pitchMidi: 60 + idx,
                            pitchClass: idx % 12,
                            noteName: "C4",
                            staff: 1,
                            stepIndex: idx,
                            staffChordName: nil
                        )
                    }
                )
            ]
        )
        let stage = DefenseStageDefinition(
            id: "s-sparse",
            slug: "s-sparse",
            stageNumber: 1,
            title: "Sparse",
            titleEn: "Sparse",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 2,
            audioLoopBars: 8,
            callResponseBars: 2,
            callResponseResponseBars: 6,
            callResponseLaps: 1,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 3,
            difficultyLevel: 5,
            surviveSeconds: 120,
            playerHp: 16,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .phrase,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [sparsePhrase, sparsePhrase, sparsePhrase, sparsePhrase],
            progressionChords: []
        )
        let scale = DefenseCallResponseTier.phraseDensityScale(
            phrases: stage.phrases,
            bpm: stage.bpm,
            beatsPerBar: stage.beatsPerBar,
            phraseBars: stage.phraseBars,
            attackTrigger: .note
        )
        XCTAssertLessThan(scale, 0.75)

        for tier in 1...5 {
            let guarded = DefenseCallResponseClearGuard.resolveGuardedDifficulty(
                stage: stage,
                phrases: stage.phrases,
                tierLevel: tier
            )
            XCTAssertGreaterThanOrEqual(guarded.enemySpeedPxPerSec, 2)
        }
    }

    func testAntiWhiffInstantRespawnOnSameFrameSlash() {
        let diff = DefenseDifficultyDefinition(
            level: 1,
            enemyHp: 1,
            spawnIntervalSec: 5,
            maxEnemies: 4,
            enemySpeedPxPerSec: 40,
            enemyDamage: 1,
            attackIntervalSec: 2,
            attackRangePx: 50
        )
        var runtime = DefenseRuntimeState(
            playerHp: 10,
            surviveSeconds: 120,
            maxEnemies: 4,
            practiceMode: false,
            tutorial: nil,
            attackTrigger: .note
        )
        runtime.callResponseActive = true
        runtime.targetEnemiesDefeated = 5
        DefenseGameLoop.spawnCallResponseInitialEnemy(runtime: &runtime, difficulty: diff)
        XCTAssertTrue(DefenseGameLoop.performSlash(runtime: &runtime, difficulty: diff))
        XCTAssertEqual(runtime.enemiesDefeated, 1)
        XCTAssertEqual(runtime.enemies.filter(\.isActive).count, 1)
        XCTAssertTrue(DefenseGameLoop.performSlash(runtime: &runtime, difficulty: diff))
        XCTAssertEqual(runtime.enemiesDefeated, 2)
    }

    func testResolveEffectiveDifficultyUnifyAt154ForNonCallResponse() {
        var stage = crStage()
        stage = DefenseStageDefinition(
            id: stage.id,
            slug: stage.slug,
            stageNumber: stage.stageNumber,
            title: stage.title,
            titleEn: stage.titleEn,
            bpm: stage.bpm,
            beatsPerBar: stage.beatsPerBar,
            audioRegistrationMode: stage.audioRegistrationMode,
            audioUrl: stage.audioUrl,
            melodyAudioUrl: stage.melodyAudioUrl,
            progressionBars: stage.progressionBars,
            phraseBars: stage.phraseBars,
            audioLoopBars: nil,
            callResponseBars: nil,
            callResponseResponseBars: nil,
            callResponseLaps: 1,
            staffLayout: stage.staffLayout,
            attackTrigger: stage.attackTrigger,
            keyFifths: stage.keyFifths,
            requiredCompletionCount: stage.requiredCompletionCount,
            difficultyLevel: stage.difficultyLevel,
            surviveSeconds: stage.surviveSeconds,
            playerHp: stage.playerHp,
            productionStaffHintMode: stage.productionStaffHintMode,
            productionKeyboardHintMode: stage.productionKeyboardHintMode,
            playStyle: stage.playStyle,
            voicingKeyMode: stage.voicingKeyMode,
            voicingLowestKey: stage.voicingLowestKey,
            voicingStartKey: stage.voicingStartKey,
            voicingMinLowestNote: stage.voicingMinLowestNote,
            playRootOnChordChange: stage.playRootOnChordChange,
            phrases: stage.phrases,
            progressionChords: stage.progressionChords
        )
        XCTAssertNil(DefenseCallResponse.config(for: stage))
        let legacyDiff = DefenseDifficultyDefinition(
            level: 5,
            enemyHp: 3,
            spawnIntervalSec: 2,
            maxEnemies: 6,
            enemySpeedPxPerSec: 64,
            enemyDamage: 2,
            attackIntervalSec: 2,
            attackRangePx: 52
        )
        let unified = DefenseCallResponseCombat.resolveEffectiveDifficulty(
            stage: stage,
            phrases: stage.phrases,
            fetchedDifficulty: legacyDiff,
            marketingVersion: "1.5.4"
        )
        XCTAssertTrue(unified.usesTierPath)
    }

    func testClearTargetWithoutCallResponseConfig() {
        let stage = DefenseStageDefinition(
            id: "legacy",
            slug: "legacy",
            stageNumber: 1,
            title: "Legacy",
            titleEn: "Legacy",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 4,
            audioLoopBars: nil,
            callResponseBars: nil,
            callResponseResponseBars: nil,
            callResponseLaps: 1,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 1,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 16,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .phrase,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [
                DefensePhraseDefinition(
                    id: "p1",
                    orderIndex: 0,
                    title: "p",
                    audioUrl: "",
                    loopStartMeasure: nil,
                    loopEndMeasure: nil,
                    keyFifths: nil,
                    requiredCompletionCount: nil,
                    chords: [
                        SurvivalPhraseChord(
                            id: "c",
                            orderIndex: 0,
                            chordName: "C",
                            measureNumber: 1,
                            notes: (0..<10).map { idx in
                                SurvivalPhraseChordNote(
                                    orderIndex: idx,
                                    pitchMidi: 60 + idx,
                                    pitchClass: idx % 12,
                                    noteName: "C4",
                                    staff: 1,
                                    stepIndex: idx,
                                    staffChordName: nil
                                )
                            }
                        )
                    ]
                )
            ],
            progressionChords: []
        )
        let difficulty = DefenseDifficultyDefinition(
            level: 3,
            enemyHp: 3,
            spawnIntervalSec: 2,
            maxEnemies: 6,
            enemySpeedPxPerSec: 64,
            enemyDamage: 2,
            attackIntervalSec: 2,
            attackRangePx: 52
        )
        let target = DefenseCallResponseCombat.clearTarget(
            stage: stage,
            phrases: stage.phrases,
            difficulty: difficulty
        )
        XCTAssertNotNil(target)
    }

    private func voicingCombatStage(
        drill: DefenseVoicingDrill? = nil,
        phraseRepetitions: Int? = 1
    ) -> DefenseStageDefinition {
        let phrase = DefensePhraseDefinition(
            id: "cv",
            orderIndex: 0,
            title: "cv",
            audioUrl: "",
            loopStartMeasure: nil,
            loopEndMeasure: nil,
            keyFifths: nil,
            requiredCompletionCount: phraseRepetitions,
            chords: [
                SurvivalPhraseChord(
                    id: "c",
                    orderIndex: 0,
                    chordName: "Dm7",
                    measureNumber: 1,
                    notes: (0..<4).map { idx in
                        SurvivalPhraseChordNote(
                            orderIndex: idx,
                            pitchMidi: 60 + idx,
                            pitchClass: idx % 12,
                            noteName: "C4",
                            staff: 1,
                            stepIndex: idx,
                            staffChordName: nil
                        )
                    }
                )
            ]
        )
        return DefenseStageDefinition(
            id: "cv-stage",
            slug: "cv",
            stageNumber: 1,
            title: "CV",
            titleEn: "CV",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            audioLoopBars: nil,
            callResponseBars: nil,
            callResponseResponseBars: nil,
            callResponseLaps: 2,
            staffLayout: .treble,
            attackTrigger: drill == nil ? .note : .measure,
            keyFifths: 0,
            requiredCompletionCount: 5,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 16,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .chordVoicing,
            voicingKeyMode: .order,
            voicingLowestKey: nil,
            voicingStartKey: "C",
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [phrase],
            progressionChords: [],
            voicingDrill: drill
        )
    }

    func testEffectiveLapsChordVoicingUsesTwelveKeys() {
        let stage = voicingCombatStage()
        let laps = DefenseCallResponseCombat.effectiveLaps(stage: stage, phrases: stage.phrases)
        XCTAssertEqual(laps?.notesPerLap, 4 * TrainingTwoHandVoicingTables.allMajorKeys.count)
        XCTAssertEqual(laps?.laps, 2)
    }

    func testEffectiveLapsConfiguredKeyDrillUsesSelectedKeysRoundsAndPhraseRepeats() {
        let drill = DefenseVoicingDrill(mode: .keys, rounds: 3, keys: ["C", "F", "Bb", "Eb"])
        let stage = voicingCombatStage(drill: drill, phraseRepetitions: 2)
        let laps = DefenseCallResponseCombat.effectiveLaps(stage: stage, phrases: stage.phrases)
        XCTAssertEqual(laps?.notesPerLap, 4 * 4 * 2)
        XCTAssertEqual(laps?.measuresPerLap, 4 * 2)
        XCTAssertEqual(laps?.laps, 3)

        let fallback = voicingCombatStage(drill: drill, phraseRepetitions: nil)
        XCTAssertEqual(
            DefenseCallResponseCombat.effectiveLaps(stage: fallback, phrases: fallback.phrases)?.measuresPerLap,
            4 * 5
        )
    }

    func testEffectiveLapsConfiguredChordDrillIgnoresPhraseRepeatsAndLegacyLaps() {
        let drill = DefenseVoicingDrill(mode: .chords, rounds: 3, keys: nil)
        let stage = voicingCombatStage(drill: drill, phraseRepetitions: 9)
        let laps = DefenseCallResponseCombat.effectiveLaps(stage: stage, phrases: stage.phrases)
        XCTAssertEqual(laps?.notesPerLap, 4)
        XCTAssertEqual(laps?.measuresPerLap, 1)
        XCTAssertEqual(laps?.laps, 3)
    }

    func testResolveEffectiveDifficultyGatedByMarketingVersion() {
        let stage = crStage()
        let legacyDiff = DefenseDifficultyDefinition(
            level: 5,
            enemyHp: 3,
            spawnIntervalSec: 2,
            maxEnemies: 6,
            enemySpeedPxPerSec: 64,
            enemyDamage: 2,
            attackIntervalSec: 2,
            attackRangePx: 52
        )
        let oldVer = DefenseCallResponseCombat.resolveEffectiveDifficulty(
            stage: stage,
            phrases: stage.phrases,
            fetchedDifficulty: legacyDiff,
            marketingVersion: "1.5.1"
        )
        XCTAssertFalse(oldVer.usesTierPath)
        let newVer = DefenseCallResponseCombat.resolveEffectiveDifficulty(
            stage: stage,
            phrases: stage.phrases,
            fetchedDifficulty: legacyDiff,
            marketingVersion: "1.5.2"
        )
        XCTAssertTrue(newVer.usesTierPath)
    }

    func testClearTargetMinimumNotes() {
        let difficulty = DefenseDifficultyDefinition(
            level: 5,
            enemyHp: 3,
            spawnIntervalSec: 2,
            maxEnemies: 6,
            enemySpeedPxPerSec: 64,
            enemyDamage: 2,
            attackIntervalSec: 2,
            attackRangePx: 52
        )
        let phrase = DefensePhraseDefinition(
            id: "p",
            orderIndex: 0,
            title: "t",
            audioUrl: "",
            loopStartMeasure: nil,
            loopEndMeasure: nil,
            keyFifths: nil,
            requiredCompletionCount: nil,
            chords: [
                SurvivalPhraseChord(
                    id: "c",
                    orderIndex: 0,
                    chordName: "Dm7",
                    measureNumber: 1,
                    notes: (0..<6).map { idx in
                        SurvivalPhraseChordNote(
                            orderIndex: idx,
                            pitchMidi: 60 + idx,
                            pitchClass: idx % 12,
                            noteName: "C4",
                            staff: 1,
                            stepIndex: idx,
                            staffChordName: nil
                        )
                    }
                )
            ]
        )
        let stage = crStage()
        let target = DefenseCallResponseCombat.clearTarget(
            stage: stage,
            phrases: [phrase],
            difficulty: difficulty
        )
        XCTAssertNotNil(target)
        XCTAssertGreaterThan(target ?? 0, 0)
    }

    func testAvatarContainerNamedSpritesNotShadowedByCueNode() {
        let player = EarTrainingBattleStageKit.makeAvatarContainer(
            assetName: DefensePlayerPose.idleAssetNames[0],
            position: .zero,
            isPlayer: true
        )
        let cueNode = SKSpriteNode()
        cueNode.zPosition = 7
        player.addChild(cueNode)

        let bodySprite = player.childNode(withName: EarTrainingBattleStageKit.avatarSpriteNodeName) as? SKSpriteNode
        let rimSprite = player.childNode(withName: EarTrainingBattleStageKit.avatarRimNodeName) as? SKSpriteNode

        XCTAssertNotNil(bodySprite)
        XCTAssertNotNil(rimSprite)
        XCTAssertTrue(bodySprite !== cueNode)
        XCTAssertTrue(rimSprite !== cueNode)
        XCTAssertTrue(bodySprite !== rimSprite)
        XCTAssertEqual(rimSprite?.blendMode, .add)
        XCTAssertNotEqual(bodySprite?.blendMode, .add)
    }

    func testDescentLayoutStageNodesFiltersToAdvancedTierOnly() {
        let basicBlockId = UUID()
        let advBlock1Id = UUID()
        let advBlock2Id = UUID()
        let blocks: [PlayMapBlock] = [
            PlayMapBlock(id: basicBlockId, mode: .defense, tier: .basic, blockKey: "intro", label: "基本", labelEn: "Basic", sortOrder: 0),
            PlayMapBlock(id: advBlock2Id, mode: .defense, tier: .advanced, blockKey: "floor-2", label: "第2階層", labelEn: "Floor 2", sortOrder: 1),
            PlayMapBlock(id: advBlock1Id, mode: .defense, tier: .advanced, blockKey: "intro", label: "はじめに", labelEn: "Intro", sortOrder: 0),
        ]
        let basicStageId = UUID()
        let tutorialId = UUID()
        let stage11Id = UUID()
        let stage12Id = UUID()
        let stage21Id = UUID()
        let nodes: [PlayMapNode] = [
            PlayMapNode(id: basicStageId, blockId: basicBlockId, sortOrder: 0, nodeKind: .stage, survivalMapCategory: nil, survivalStageNumber: nil, defenseStageId: "stage-basic", lessonId: nil, title: "フレーズ I", titleEn: "Phrase I", requiredRank: .C, difficultyLevel: 4, tutorialKey: nil),
            PlayMapNode(id: tutorialId, blockId: advBlock1Id, sortOrder: -1, nodeKind: .tutorial, survivalMapCategory: nil, survivalStageNumber: nil, defenseStageId: nil, lessonId: nil, title: "はじめての設定", titleEn: "Setup", requiredRank: .C, difficultyLevel: nil, tutorialKey: "defense-input-setup-v1"),
            PlayMapNode(id: stage12Id, blockId: advBlock1Id, sortOrder: 1, nodeKind: .stage, survivalMapCategory: nil, survivalStageNumber: nil, defenseStageId: "stage-1-2", lessonId: nil, title: "ステージ 1-2", titleEn: "Stage 1-2", requiredRank: .C, difficultyLevel: 2, tutorialKey: nil),
            PlayMapNode(id: stage11Id, blockId: advBlock1Id, sortOrder: 0, nodeKind: .stage, survivalMapCategory: nil, survivalStageNumber: nil, defenseStageId: "stage-1-1", lessonId: nil, title: "ステージ 1-1", titleEn: "Stage 1-1", requiredRank: .C, difficultyLevel: 1, tutorialKey: nil),
            PlayMapNode(id: stage21Id, blockId: advBlock2Id, sortOrder: 0, nodeKind: .stage, survivalMapCategory: nil, survivalStageNumber: nil, defenseStageId: "stage-2-1", lessonId: nil, title: "ステージ 2-1", titleEn: "Stage 2-1", requiredRank: .C, difficultyLevel: 5, tutorialKey: nil),
        ]

        let layout = DefenseDescentLayoutBuilder.build(blocks: blocks, nodes: nodes, tier: .advanced)
        XCTAssertEqual(layout.stageNodes.map(\.id), [stage11Id, stage12Id, stage21Id])
    }

    func testEndlessRestartStartsCleanlyOnListenBar0AndTracks1c3rCycle() {
        let startLead = 0.15
        let startAt = 200.0 + startLead
        let latency = 0.02

        // During start lead (before audio bar 0 begins): elapsed clamps to 0 -> Listen (bar 0).
        let beforeStartElapsed = DefenseTransport.elapsedFromTransport(
            hostNow: 200.05,
            presentationLatency: latency,
            transportStart: startAt
        )
        let beforeSnap = DefenseCallResponse.resolve(
            config: config4x1x3,
            elapsedFromPhraseStartSec: beforeStartElapsed,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil
        )
        XCTAssertEqual(beforeSnap.phase, .call)
        XCTAssertEqual(beforeSnap.cue, .listen)
        XCTAssertEqual(beforeSnap.barIndexInLoop, 0)
        XCTAssertEqual(beforeSnap.loopIndex, 0)

        // Bar 0..3 -> Listen, Play, Play, Play; Bar 4 -> Listen (loopIndex 1).
        let expectations: [(Double, DefenseCallResponseCue, Int, Int)] = [
            (0.1, .listen, 0, 0),
            (2.1, .play, 1, 0),
            (4.1, .play, 2, 0),
            (6.1, .play, 3, 0),
            (8.1, .listen, 0, 1),
        ]
        for (offsetSec, expectedCue, expectedBarInLoop, expectedLoop) in expectations {
            let elapsed = DefenseTransport.elapsedFromTransport(
                hostNow: startAt + latency + offsetSec,
                presentationLatency: latency,
                transportStart: startAt
            )
            let snap = DefenseCallResponse.resolve(
                config: config4x1x3,
                elapsedFromPhraseStartSec: elapsed,
                barSec: barSec,
                beatsPerBar: beatsPerBar,
                transitionWaitUntilElapsedSec: nil
            )
            XCTAssertEqual(snap.cue, expectedCue)
            XCTAssertEqual(snap.barIndexInLoop, expectedBarInLoop)
            XCTAssertEqual(snap.loopIndex, expectedLoop)
        }
    }

    func testCappedEndlessAccelProgressAsymptoticAndMonotonic() {
        let cap = DefenseCallResponseTier.EndlessAccelCap.scaled(maxScale: 1)
        let early = DefenseCallResponseTier.endlessAccel(elapsedSec: 10, cap: cap)
        let late = DefenseCallResponseTier.endlessAccel(elapsedSec: 600, cap: cap)
        XCTAssertLessThanOrEqual(late.speedMult, cap.maxSpeedMult + 1e-9)
        XCTAssertLessThanOrEqual(late.spawnMult, cap.maxSpawnMult + 1e-9)
        XCTAssertLessThanOrEqual(late.hpMult, cap.maxHpMult + 1e-9)
        XCTAssertLessThan(early.speedMult, late.speedMult)
        XCTAssertEqual(DefenseCallResponseTier.endlessProgress(elapsedSec: 30), 0.283465, accuracy: 0.001)
    }

    func testNonCrGuardedDifficultyParityFixture() {
        let phrase = DefensePhraseDefinition(
            id: "p",
            orderIndex: 0,
            title: "t",
            audioUrl: "",
            loopStartMeasure: nil,
            loopEndMeasure: nil,
            keyFifths: nil,
            requiredCompletionCount: 2,
            chords: [
                SurvivalPhraseChord(
                    id: "c",
                    orderIndex: 0,
                    chordName: "Dm7",
                    measureNumber: 1,
                    notes: (0..<6).map { idx in
                        SurvivalPhraseChordNote(
                            orderIndex: idx,
                            pitchMidi: 60 + idx,
                            pitchClass: idx % 12,
                            noteName: "C4",
                            staff: 1,
                            stepIndex: idx,
                            staffChordName: nil
                        )
                    }
                ),
                SurvivalPhraseChord(
                    id: "c2",
                    orderIndex: 1,
                    chordName: "G7",
                    measureNumber: 2,
                    notes: []
                ),
            ]
        )
        let stage = DefenseStageDefinition(
            id: "non-cr",
            slug: "non-cr",
            stageNumber: 1,
            title: "Non CR",
            titleEn: "Non CR",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .perPhrase,
            audioUrl: nil,
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            audioLoopBars: 4,
            callResponseBars: nil,
            callResponseResponseBars: nil,
            callResponseLaps: 2,
            staffLayout: .treble,
            attackTrigger: .note,
            keyFifths: 0,
            requiredCompletionCount: 3,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 16,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .phrase,
            voicingKeyMode: nil,
            voicingLowestKey: nil,
            voicingStartKey: nil,
            voicingMinLowestNote: nil,
            playRootOnChordChange: false,
            phrases: [phrase],
            progressionChords: []
        )
        let guarded = DefenseCallResponseClearGuard.resolveGuardedDifficulty(
            stage: stage,
            phrases: stage.phrases,
            tierLevel: 3
        )
        let cap = DefenseCallResponseClearGuard.resolveEndlessAccelCap(
            stage: stage,
            phrases: stage.phrases,
            difficulty: guarded
        )
        XCTAssertEqual(guarded.enemySpeedPxPerSec, 26.480405582923765, accuracy: 1e-4)
        XCTAssertEqual(cap.maxSpeedMult, 1.5525, accuracy: 1e-3)
        XCTAssertEqual(cap.maxSpawnMult, 1.5525, accuracy: 1e-3)
        XCTAssertEqual(cap.maxHpMult, 1.34, accuracy: 1e-2)
    }

    func testResolveEndlessAccelCapStaysWithinBoundsForTierStages() {
        let stage = crStage()
        let guarded = DefenseCallResponseClearGuard.resolveGuardedDifficulty(
            stage: stage,
            phrases: stage.phrases,
            tierLevel: 1
        )
        let cap = DefenseCallResponseClearGuard.resolveEndlessAccelCap(
            stage: stage,
            phrases: stage.phrases,
            difficulty: guarded
        )
        XCTAssertGreaterThanOrEqual(cap.maxSpeedMult, cap.startSpeedMult)
        XCTAssertGreaterThanOrEqual(cap.maxSpawnMult, 1)
        XCTAssertGreaterThanOrEqual(cap.maxHpMult, 1)
    }

    func testEarlyClearBeat4AndHoldsTransitionWaitUntilBarBoundaryAndAudioSwitch() {
        let transportStart = 100.0
        var phraseIndex = 0
        var pending: DefenseCallResponsePendingSwitch? = DefenseCallResponse.beginPendingSwitch(
            targetPhraseIndex: 1,
            switchAtHostSec: transportStart + 8.0,
            audioSwitched: false
        )

        // Before bar 4: even after audioSwitched flips early (high presentation latency), wait for audible boundary.
        pending = DefenseCallResponse.markAudioSwitched(
            pending,
            switchedPhraseIndex: 1,
            fallbackSwitchAtHostSec: transportStart + 8.0
        )
        for elapsed in [7.75, 7.9, 7.99] {
            let outputTime = transportStart + elapsed
            XCTAssertFalse(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: outputTime))
            let snap = DefenseCallResponse.resolve(
                config: config4x1x3,
                elapsedFromPhraseStartSec: elapsed,
                barSec: barSec,
                beatsPerBar: beatsPerBar,
                transitionWaitUntilElapsedSec: nil,
                forceTransitionWait: pending != nil
            )
            XCTAssertEqual(phraseIndex, 0)
            XCTAssertEqual(snap.phase, .transitionWait)
            XCTAssertFalse(snap.judgeActive)
            XCTAssertNil(snap.cue)
        }

        // At bar 4 audible boundary: switch phraseIndex and enter Listen! together once.
        XCTAssertTrue(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: transportStart + 8.0))
        phraseIndex = pending?.targetPhraseIndex ?? phraseIndex
        pending = nil

        let afterCommit = DefenseCallResponse.resolve(
            config: config4x1x3,
            elapsedFromPhraseStartSec: 0,
            barSec: barSec,
            beatsPerBar: beatsPerBar,
            transitionWaitUntilElapsedSec: nil,
            forceTransitionWait: pending != nil
        )
        XCTAssertEqual(phraseIndex, 1)
        XCTAssertEqual(afterCommit.phase, .call)
        XCTAssertEqual(afterCommit.cue, .listen)
        XCTAssertFalse(afterCommit.judgeActive)
    }

    func testEarlyClearSlippedToNextBarDoesNotLeakOldListenOrDoubleAdvance() {
        // Beat 4-and (7.85s audible) with latency pushes audio switch to bar 5 (10.0s).
        let transportStart = 100.0
        var pending: DefenseCallResponsePendingSwitch? = DefenseCallResponse.beginPendingSwitch(
            targetPhraseIndex: 1,
            switchAtHostSec: transportStart + 10.0,
            audioSwitched: false
        )

        for elapsed in [7.85, 8.0, 8.5, 9.97, 9.99] {
            let outputTime = transportStart + elapsed
            XCTAssertFalse(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: outputTime))
            let snap = DefenseCallResponse.resolve(
                config: config4x1x3,
                elapsedFromPhraseStartSec: elapsed,
                barSec: barSec,
                beatsPerBar: beatsPerBar,
                transitionWaitUntilElapsedSec: nil,
                forceTransitionWait: pending != nil
            )
            XCTAssertEqual(snap.phase, .transitionWait)
            XCTAssertFalse(snap.judgeActive)
            XCTAssertNil(snap.cue)
        }

        // Low-latency case: outputTime crosses switchAtHostSec slightly before audioSwitched flips.
        XCTAssertFalse(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: transportStart + 10.005))

        pending = DefenseCallResponse.markAudioSwitched(
            pending,
            switchedPhraseIndex: 1,
            fallbackSwitchAtHostSec: transportStart + 10.0
        )
        XCTAssertTrue(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: transportStart + 10.005))
    }

    func testPendingSwitchDoesNotCommitWhileUnscheduledAndUsesFallbackWhenAudioSwitchedFirst() {
        var pending: DefenseCallResponsePendingSwitch? = DefenseCallResponse.beginPendingSwitch(
            targetPhraseIndex: 1,
            switchAtHostSec: nil,
            audioSwitched: false
        )
        XCTAssertFalse(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: 999))

        // Mismatched phrase index does not mutate pending switch.
        pending = DefenseCallResponse.schedulePendingSwitch(pending, targetPhraseIndex: 2, switchAtHostSec: 108.0)
        XCTAssertNil(pending?.switchAtHostSec)

        // If outgoingStopWorkItem runs before async continuation resumes, fallbackSwitchAtHostSec populates deadline.
        pending = DefenseCallResponse.markAudioSwitched(
            pending,
            switchedPhraseIndex: 1,
            fallbackSwitchAtHostSec: 108.0
        )
        XCTAssertEqual(pending?.switchAtHostSec, 108.0)
        XCTAssertFalse(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: 107.99))
        XCTAssertTrue(DefenseCallResponse.shouldCommitPendingSwitch(pending, outputTime: 108.0))
    }

    func testPlanNextBarSwitchWithMinLeadSkipsBarInsideLeadWindow() {
        let transportStart = 1.15
        let switchAt = DefenseTransport.planNextBarSwitch(
            now: 5.14,
            transportStart: transportStart,
            barSec: barSec,
            minLeadSec: 0.015
        )
        XCTAssertEqual(switchAt, 7.15, accuracy: 1e-9)
    }

    func testClearGuardKeepsNormalSpeedForLongRequiredCompletionCountStage() {
        let chords = (0..<4).map { idx in
            SurvivalPhraseChord(
                id: "c-\(idx)",
                orderIndex: idx,
                chordName: "CM7",
                measureNumber: idx + 1,
                notes: [
                    SurvivalPhraseChordNote(orderIndex: 0, pitchMidi: 60, pitchClass: 0, noteName: "C4", staff: 1, stepIndex: 0),
                    SurvivalPhraseChordNote(orderIndex: 1, pitchMidi: 64, pitchClass: 4, noteName: "E4", staff: 1, stepIndex: 0),
                    SurvivalPhraseChordNote(orderIndex: 2, pitchMidi: 67, pitchClass: 7, noteName: "G4", staff: 1, stepIndex: 0),
                    SurvivalPhraseChordNote(orderIndex: 3, pitchMidi: 71, pitchClass: 11, noteName: "B4", staff: 1, stepIndex: 0),
                ]
            )
        }
        let phrase = DefensePhraseDefinition(
            id: "p-long",
            orderIndex: 0,
            title: "Chord Tones",
            audioUrl: "https://example.com/a.mp3",
            loopStartMeasure: nil,
            loopEndMeasure: nil,
            keyFifths: 0,
            requiredCompletionCount: 999,
            chords: chords
        )
        let stage = DefenseStageDefinition(
            id: "s-long",
            slug: "s-long",
            stageNumber: 1319,
            title: "1625 L1",
            titleEn: "1625 L1",
            bpm: 120,
            beatsPerBar: 4,
            audioRegistrationMode: .singleSource,
            audioUrl: "https://example.com/a.mp3",
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 4,
            audioLoopBars: 32,
            callResponseBars: nil,
            callResponseResponseBars: nil,
            callResponseLaps: nil,
            staffLayout: .treble,
            attackTrigger: .measure,
            keyFifths: 0,
            requiredCompletionCount: 999,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 20,
            productionStaffHintMode: "hidden_until_pressed",
            productionKeyboardHintMode: "hidden_until_pressed",
            playStyle: .chordVoicing,
            voicingKeyMode: .order,
            voicingLowestKey: "C",
            voicingStartKey: "C",
            voicingMinLowestNote: "C3",
            playRootOnChordChange: false,
            phrases: [phrase],
            progressionChords: [],
            answerLayout: .horizontalUnordered
        )
        let guarded = DefenseCallResponseClearGuard.resolveGuardedDifficulty(
            stage: stage,
            phrases: [phrase],
            tierLevel: 3
        )
        XCTAssertGreaterThan(guarded.enemySpeedPxPerSec, 20)
    }
}

private extension DefenseStageDefinition {
    func withAudioLoopBars(_ bars: Int) -> DefenseStageDefinition {
        DefenseStageDefinition(
            id: id,
            slug: slug,
            stageNumber: stageNumber,
            title: title,
            titleEn: titleEn,
            bpm: bpm,
            beatsPerBar: beatsPerBar,
            audioRegistrationMode: audioRegistrationMode,
            audioUrl: audioUrl,
            melodyAudioUrl: melodyAudioUrl,
            progressionBars: progressionBars,
            phraseBars: phraseBars,
            audioLoopBars: bars,
            callResponseBars: callResponseBars,
            callResponseResponseBars: callResponseResponseBars,
            staffLayout: staffLayout,
            attackTrigger: attackTrigger,
            keyFifths: keyFifths,
            requiredCompletionCount: requiredCompletionCount,
            difficultyLevel: difficultyLevel,
            surviveSeconds: surviveSeconds,
            playerHp: playerHp,
            productionStaffHintMode: productionStaffHintMode,
            productionKeyboardHintMode: productionKeyboardHintMode,
            playStyle: playStyle,
            voicingKeyMode: voicingKeyMode,
            voicingLowestKey: voicingLowestKey,
            voicingStartKey: voicingStartKey,
            voicingMinLowestNote: voicingMinLowestNote,
            playRootOnChordChange: playRootOnChordChange,
            phrases: phrases,
            progressionChords: progressionChords
        )
    }

    func withAttackTrigger(_ trigger: DefenseAttackTrigger) -> DefenseStageDefinition {
        DefenseStageDefinition(
            id: id,
            slug: slug,
            stageNumber: stageNumber,
            title: title,
            titleEn: titleEn,
            bpm: bpm,
            beatsPerBar: beatsPerBar,
            audioRegistrationMode: audioRegistrationMode,
            audioUrl: audioUrl,
            melodyAudioUrl: melodyAudioUrl,
            progressionBars: progressionBars,
            phraseBars: phraseBars,
            audioLoopBars: audioLoopBars,
            callResponseBars: callResponseBars,
            callResponseResponseBars: callResponseResponseBars,
            callResponseLaps: callResponseLaps,
            staffLayout: staffLayout,
            attackTrigger: trigger,
            keyFifths: keyFifths,
            requiredCompletionCount: requiredCompletionCount,
            difficultyLevel: difficultyLevel,
            surviveSeconds: surviveSeconds,
            playerHp: playerHp,
            productionStaffHintMode: productionStaffHintMode,
            productionKeyboardHintMode: productionKeyboardHintMode,
            playStyle: playStyle,
            voicingKeyMode: voicingKeyMode,
            voicingLowestKey: voicingLowestKey,
            voicingStartKey: voicingStartKey,
            voicingMinLowestNote: voicingMinLowestNote,
            playRootOnChordChange: playRootOnChordChange,
            phrases: phrases,
            progressionChords: progressionChords
        )
    }

    func withLoopAndResponse(audioLoopBars: Int, responseBars: Int) -> DefenseStageDefinition {
        DefenseStageDefinition(
            id: id,
            slug: slug,
            stageNumber: stageNumber,
            title: title,
            titleEn: titleEn,
            bpm: bpm,
            beatsPerBar: beatsPerBar,
            audioRegistrationMode: audioRegistrationMode,
            audioUrl: audioUrl,
            melodyAudioUrl: melodyAudioUrl,
            progressionBars: progressionBars,
            phraseBars: phraseBars,
            audioLoopBars: audioLoopBars,
            callResponseBars: 1,
            callResponseResponseBars: responseBars,
            staffLayout: staffLayout,
            attackTrigger: attackTrigger,
            keyFifths: keyFifths,
            requiredCompletionCount: requiredCompletionCount,
            difficultyLevel: difficultyLevel,
            surviveSeconds: surviveSeconds,
            playerHp: playerHp,
            productionStaffHintMode: productionStaffHintMode,
            productionKeyboardHintMode: productionKeyboardHintMode,
            playStyle: playStyle,
            voicingKeyMode: voicingKeyMode,
            voicingLowestKey: voicingLowestKey,
            voicingStartKey: voicingStartKey,
            voicingMinLowestNote: voicingMinLowestNote,
            playRootOnChordChange: playRootOnChordChange,
            phrases: phrases,
            progressionChords: progressionChords
        )
    }
}