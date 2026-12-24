import XCTest
@testable import Jazzify

final class DefenseVoicingKeysTests: XCTestCase {
    func testBuildActivePhrasesTransposesChordNamesFromFToC() {
        let templatePhrase = DefensePhraseDefinition(
            id: "p0",
            orderIndex: 0,
            title: "Template",
            audioUrl: "https://example.com/a.mp3",
            loopStartMeasure: 1,
            loopEndMeasure: 3,
            keyFifths: -1,
            requiredCompletionCount: nil,
            chords: [
                SurvivalPhraseChord(
                    id: "c0",
                    orderIndex: 0,
                    chordName: "Gm7(9) | C7(9.13)",
                    measureNumber: 1,
                    notes: [
                        SurvivalPhraseChordNote(
                            orderIndex: 0,
                            pitchMidi: 53,
                            pitchClass: 5,
                            noteName: "F3",
                            staff: 2,
                            stepIndex: 0,
                            staffChordName: "Gm7(9)"
                        ),
                        SurvivalPhraseChordNote(
                            orderIndex: 1,
                            pitchMidi: 52,
                            pitchClass: 4,
                            noteName: "E3",
                            staff: 2,
                            stepIndex: 1,
                            staffChordName: "C7(9.13)"
                        ),
                    ]
                ),
            ]
        )
        let stage = DefenseStageDefinition(
            id: "s0",
            slug: "defense-dev-cv-test",
            stageNumber: 913,
            title: "Test",
            titleEn: "Test",
            bpm: 100,
            beatsPerBar: 4,
            audioRegistrationMode: .singleSource,
            audioUrl: "https://example.com/a.mp3",
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            staffLayout: .grand,
            attackTrigger: .measure,
            keyFifths: -1,
            requiredCompletionCount: 1,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 20,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .chordVoicing,
            voicingKeyMode: .order,
            voicingLowestKey: "F",
            voicingStartKey: "F",
            voicingMinLowestNote: "F3",
            playRootOnChordChange: true,
            phrases: [templatePhrase],
            progressionChords: []
        )
        let keys = DefenseVoicingKeys.buildOrderedKeyCycle(startKey: "F")
        let cIndex = keys.firstIndex(of: "C") ?? 0
        let keyState = DefenseVoicingKeyState(mode: .order, keys: keys, index: cIndex)
        let active = DefenseVoicingKeys.buildActivePhrases(stage: stage, keyState: keyState)
        XCTAssertEqual(active.count, 1)
        XCTAssertEqual(active[0].title, "C")
        XCTAssertEqual(active[0].chords.first?.chordName, "Dm7(9) | G7(9.13)")
        XCTAssertEqual(active[0].chords.first?.notes.first?.staffChordName, "Dm7(9)")
        XCTAssertEqual(active[0].chords.first?.notes.last?.staffChordName, "G7(9.13)")
    }

    func testKeepsFMajorTwoFiveOneInTrainingRegister() {
        guard let fSet = TrainingTwoHandVoicingTables.abaSet(key: "F") else {
            XCTFail("missing F ABA set")
            return
        }
        func chord(id: String, order: Int, name: String, notes: [String], measure: Int) -> SurvivalPhraseChord {
            SurvivalPhraseChord(
                id: id,
                orderIndex: order,
                chordName: name,
                measureNumber: measure,
                notes: notes.enumerated().map { index, noteName in
                    SurvivalPhraseChordNote(
                        orderIndex: index,
                        pitchMidi: TrainingMusicTheory.parseVoicingMidi(noteName) ?? 0,
                        pitchClass: 0,
                        noteName: noteName,
                        staff: 2,
                        stepIndex: 0
                    )
                }
            )
        }
        let template = DefensePhraseDefinition(
            id: "p0",
            orderIndex: 0,
            title: "Template",
            audioUrl: "https://example.com/a.mp3",
            loopStartMeasure: 1,
            loopEndMeasure: 3,
            keyFifths: -1,
            requiredCompletionCount: nil,
            chords: [
                chord(id: "c0", order: 0, name: fSet.ii.name, notes: fSet.ii.notes, measure: 1),
                chord(id: "c1", order: 1, name: fSet.v.name, notes: fSet.v.notes, measure: 2),
                chord(id: "c2", order: 2, name: fSet.i.name, notes: fSet.i.notes, measure: 3),
            ]
        )
        let stage = DefenseStageDefinition(
            id: "s0",
            slug: "defense-dev-cv-test",
            stageNumber: 913,
            title: "Test",
            titleEn: "Test",
            bpm: 100,
            beatsPerBar: 4,
            audioRegistrationMode: .singleSource,
            audioUrl: "https://example.com/a.mp3",
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            staffLayout: .grand,
            attackTrigger: .measure,
            keyFifths: -1,
            requiredCompletionCount: 1,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 20,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .chordVoicing,
            voicingKeyMode: .order,
            voicingLowestKey: "F",
            voicingStartKey: "F",
            voicingMinLowestNote: "E3",
            playRootOnChordChange: true,
            phrases: [template],
            progressionChords: []
        )
        let keyState = DefenseVoicingKeys.createInitialKeyState(mode: .order, startKey: "F")
        let placed = DefenseVoicingKeys.buildActivePhrases(stage: stage, keyState: keyState)
        XCTAssertEqual(placed.first?.chords[0].notes.map(\.noteName), Array(fSet.ii.notes))
        XCTAssertEqual(placed.first?.chords[1].notes.map(\.noteName), Array(fSet.v.notes))
        XCTAssertEqual(placed.first?.chords[2].notes.map(\.noteName), Array(fSet.i.notes))
    }

    func testCollectKeyboardMidisIsStableAcrossKeys() {
        guard let fSet = TrainingTwoHandVoicingTables.abaSet(key: "F") else {
            XCTFail("missing F ABA set")
            return
        }
        let template = DefensePhraseDefinition(
            id: "p0",
            orderIndex: 0,
            title: "Template",
            audioUrl: "https://example.com/a.mp3",
            loopStartMeasure: 1,
            loopEndMeasure: 3,
            keyFifths: -1,
            requiredCompletionCount: nil,
            chords: [
                SurvivalPhraseChord(
                    id: "c0",
                    orderIndex: 0,
                    chordName: fSet.ii.name,
                    measureNumber: 1,
                    notes: fSet.ii.notes.enumerated().map { index, noteName in
                        SurvivalPhraseChordNote(
                            orderIndex: index,
                            pitchMidi: TrainingMusicTheory.parseVoicingMidi(noteName) ?? 0,
                            pitchClass: 0,
                            noteName: noteName,
                            staff: 2,
                            stepIndex: 0
                        )
                    }
                ),
            ]
        )
        let stage = DefenseStageDefinition(
            id: "s0",
            slug: "defense-dev-cv-test",
            stageNumber: 913,
            title: "Test",
            titleEn: "Test",
            bpm: 100,
            beatsPerBar: 4,
            audioRegistrationMode: .singleSource,
            audioUrl: "https://example.com/a.mp3",
            melodyAudioUrl: nil,
            progressionBars: nil,
            phraseBars: 1,
            staffLayout: .grand,
            attackTrigger: .measure,
            keyFifths: -1,
            requiredCompletionCount: 1,
            difficultyLevel: 3,
            surviveSeconds: 120,
            playerHp: 20,
            productionStaffHintMode: "always",
            productionKeyboardHintMode: "always",
            playStyle: .chordVoicing,
            voicingKeyMode: .order,
            voicingLowestKey: "F",
            voicingStartKey: "F",
            voicingMinLowestNote: "F3",
            playRootOnChordChange: true,
            phrases: [template],
            progressionChords: []
        )
        let fRange = DefenseKeyboardRange.resolvedDisplayRange(
            for: stage,
            phrases: DefenseVoicingKeys.buildActivePhrases(
                stage: stage,
                keyState: DefenseVoicingKeys.createInitialKeyState(mode: .order, startKey: "F")
            ),
            displayMode: .questionRangeFit
        )
        let keys = DefenseVoicingKeys.buildOrderedKeyCycle(startKey: "F")
        let cIndex = keys.firstIndex(of: "C") ?? 0
        let cRange = DefenseKeyboardRange.resolvedDisplayRange(
            for: stage,
            phrases: DefenseVoicingKeys.buildActivePhrases(
                stage: stage,
                keyState: DefenseVoicingKeyState(mode: .order, keys: keys, index: cIndex)
            ),
            displayMode: .questionRangeFit
        )
        XCTAssertEqual(fRange.minMidi, cRange.minMidi)
        XCTAssertEqual(fRange.maxMidi, cRange.maxMidi)
    }

    func testConfiguredKeyBagCompletesAllItemsEachRound() {
        let config = DefenseVoicingDrill(mode: .keys, rounds: 3, keys: ["C", "F", "Bb", "Eb"])
        var state = DefenseVoicingDrillState(config: config, itemCount: 4)
        for round in 0..<3 {
            var seen = Set<Int>()
            for index in 0..<4 {
                XCTAssertTrue(seen.insert(state.currentItem).inserted)
                let done = state.completeCurrent()
                XCTAssertEqual(done, round == 2 && index == 3)
                XCTAssertEqual(state.completedItems, round * 4 + index + 1)
            }
            XCTAssertEqual(seen, Set(0..<4))
        }
    }

    func testSingleChordCanCompleteSeveralRoundsAndPracticeDoesNotCount() {
        let config = DefenseVoicingDrill(mode: .chords, rounds: 2, keys: nil)
        var state = DefenseVoicingDrillState(config: config, itemCount: 1)
        state.stepPractice(1)
        XCTAssertEqual(state.completedRounds, 0)
        XCTAssertFalse(state.completeCurrent())
        XCTAssertTrue(state.completeCurrent())
    }

    func testBagPracticeSteppingNeverCompletesRounds() {
        let config = DefenseVoicingDrill(mode: .keys, rounds: 2, keys: ["C", "F", "Bb", "Eb"])
        var state = DefenseVoicingDrillState(config: config, itemCount: 4, practiceMode: true)
        XCTAssertEqual(state.bag, [0, 1, 2, 3])
        let original = state.currentItem
        state.stepPractice(-1)
        state.stepPractice(1)
        XCTAssertEqual(state.currentItem, original)
        XCTAssertEqual(state.completedRounds, 0)
    }

    func testQuestionSubsetReusesOnlyItsSampleWithoutImmediateRepeat() throws {
        var bag = try XCTUnwrap(DefenseQuestionBag(poolSize: 12, sampleSize: 4, practiceMode: false))
        let sample = Set(bag.sample)
        XCTAssertEqual(sample.count, 4)
        var previous: Int?
        for _ in 0..<8 {
            var seen = Set<Int>()
            for _ in 0..<4 {
                XCTAssertNotEqual(previous, Optional(bag.currentIndex))
                XCTAssertTrue(seen.insert(bag.currentIndex).inserted)
                previous = bag.currentIndex
                bag.advance()
            }
            XCTAssertEqual(seen, sample)
        }
        XCTAssertNil(DefenseQuestionBag(poolSize: 2, sampleSize: 3, practiceMode: false))
        var practice = try XCTUnwrap(DefenseQuestionBag(poolSize: 12, sampleSize: 4, practiceMode: true))
        XCTAssertEqual(practice.order, Array(0..<12))
        practice.stepPractice(-1)
        XCTAssertEqual(practice.currentIndex, 11)
    }

    func testTensionQuestionsGenerateWithoutAuthoredPhrasesAndUseChromaticKeyboard() throws {
        let data = Data(##"{"mode":"tension","roots":["C","Bb"],"degrees":["b9","#11"],"target_kos":8}"##.utf8)
        let config = try JSONDecoder().decode(DefenseQuestionDrill.self, from: data)
        let stage = DefenseStageDefinition(
            id: "test", slug: "test", stageNumber: 1, title: "Test", titleEn: "Test",
            bpm: 100, beatsPerBar: 4, audioRegistrationMode: .singleSource,
            audioUrl: "https://example.com/backing.wav", melodyAudioUrl: nil, progressionBars: nil, phraseBars: 1,
            staffLayout: .treble, attackTrigger: .measure, keyFifths: 0, requiredCompletionCount: 1,
            difficultyLevel: 1, surviveSeconds: 30, playerHp: 20, productionStaffHintMode: "always",
            productionKeyboardHintMode: "always", playStyle: .chordVoicing, voicingKeyMode: nil,
            voicingLowestKey: nil, voicingStartKey: nil, voicingMinLowestNote: nil,
            playRootOnChordChange: false, phrases: [], progressionChords: [], questionDrill: config
        )
        XCTAssertTrue(stage.phrases.isEmpty)
        XCTAssertTrue(stage.hasPlayableQuestions)
        let questions = try XCTUnwrap(DefenseQuestionPool.candidates(stage: stage))
        XCTAssertEqual(questions.map(\.title), ["C ♭9", "C ♯11", "B♭ ♭9", "B♭ ♯11"])
        XCTAssertEqual(questions.compactMap { $0.chords.first?.notes.first?.pitchClass }, [1, 6, 11, 4])
        XCTAssertEqual(config.targetKOs, 8)
        XCTAssertEqual(Set(DefenseVoicingKeys.collectKeyboardMidis(stage: stage).map { $0 % 12 }).count, 12)
    }

    private var testDifficulty: DefenseDifficultyDefinition {
        DefenseDifficultyDefinition(
            level: 1, enemyHp: 1, spawnIntervalSec: 10, maxEnemies: 1,
            enemySpeedPxPerSec: 0, enemyDamage: 1, attackIntervalSec: 10, attackRangePx: 10
        )
    }

    func testConfiguredDrillDisablesTimerClearEvenWithoutKillTarget() {
        var runtime = DefenseRuntimeState(playerHp: 20, surviveSeconds: 1, maxEnemies: 1)
        runtime.elapsedSec = 2
        runtime.coverageClearOnly = true
        var legacy = runtime
        legacy.coverageClearOnly = false
        DefenseGameLoop.tick(runtime: &runtime, difficulty: testDifficulty, deltaTime: 0)
        DefenseGameLoop.tick(runtime: &legacy, difficulty: testDifficulty, deltaTime: 0)
        XCTAssertEqual(runtime.result, .playing)
        XCTAssertEqual(legacy.result, .clear)
    }

    func testConfiguredDrillDisablesKillClearButStillDefeatsEnemies() {
        var runtime = DefenseRuntimeState(playerHp: 20, surviveSeconds: 120, maxEnemies: 1)
        runtime.coverageClearOnly = true
        runtime.targetEnemiesDefeated = 1
        runtime.enemies[0].isActive = true
        runtime.enemies[0].hp = 1
        var legacy = runtime
        legacy.coverageClearOnly = false
        runtime.endlessPromptEnabled = true
        XCTAssertTrue(DefenseGameLoop.performSlash(runtime: &runtime, difficulty: testDifficulty))
        XCTAssertTrue(DefenseGameLoop.performSlash(runtime: &legacy, difficulty: testDifficulty))
        XCTAssertEqual(runtime.enemiesDefeated, 1)
        XCTAssertEqual(runtime.result, .playing)
        XCTAssertEqual(legacy.result, .clear)

        runtime.enemies[0].isActive = true
        runtime.enemies[0].hp = 1
        XCTAssertTrue(DefenseGameLoop.performSlash(runtime: &runtime, difficulty: testDifficulty))
        XCTAssertEqual(runtime.enemiesDefeated, 2)
        XCTAssertEqual(runtime.result, .playing)
        XCTAssertFalse(runtime.awaitingEndlessChoice)
    }

    func testTrebleLayoutKeepsStaffOneEvenBelowMiddleC() {
        let template = DefensePhraseDefinition(
            id: "p-treble",
            orderIndex: 0,
            title: "Chord Tones",
            audioUrl: "https://example.com/a.mp3",
            loopStartMeasure: nil,
            loopEndMeasure: nil,
            keyFifths: 0,
            requiredCompletionCount: 1,
            chords: [
                SurvivalPhraseChord(
                    id: "c-cm7",
                    orderIndex: 0,
                    chordName: "CM7",
                    measureNumber: 1,
                    notes: [
                        SurvivalPhraseChordNote(orderIndex: 0, pitchMidi: 60, pitchClass: 0, noteName: "C4", staff: 1, stepIndex: 0),
                        SurvivalPhraseChordNote(orderIndex: 1, pitchMidi: 64, pitchClass: 4, noteName: "E4", staff: 1, stepIndex: 0),
                        SurvivalPhraseChordNote(orderIndex: 2, pitchMidi: 67, pitchClass: 7, noteName: "G4", staff: 1, stepIndex: 0),
                        SurvivalPhraseChordNote(orderIndex: 3, pitchMidi: 71, pitchClass: 11, noteName: "B4", staff: 1, stepIndex: 0),
                    ]
                ),
            ]
        )
        func makeStage(staffLayout: DefenseStaffLayout) -> DefenseStageDefinition {
            DefenseStageDefinition(
                id: "s-treble",
                slug: "s-treble",
                stageNumber: 1,
                title: "Test",
                titleEn: "Test",
                bpm: 120,
                beatsPerBar: 4,
                audioRegistrationMode: .singleSource,
                audioUrl: "https://example.com/a.mp3",
                melodyAudioUrl: nil,
                progressionBars: nil,
                phraseBars: 4,
                staffLayout: staffLayout,
                attackTrigger: .measure,
                keyFifths: 0,
                requiredCompletionCount: 1,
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
                phrases: [template],
                progressionChords: []
            )
        }
        let keyState = DefenseVoicingKeys.createInitialKeyState(mode: .order, startKey: "C")
        let trebleNotes = DefenseVoicingKeys.buildActivePhrases(
            stage: makeStage(staffLayout: .treble),
            keyState: keyState
        ).first?.chords.first?.notes ?? []
        XCTAssertEqual(trebleNotes.count, 4)
        XCTAssertTrue(trebleNotes.allSatisfy { $0.pitchMidi < 60 })
        XCTAssertTrue(trebleNotes.allSatisfy { $0.staff == 1 })

        let grandNotes = DefenseVoicingKeys.buildActivePhrases(
            stage: makeStage(staffLayout: .grand),
            keyState: keyState
        ).first?.chords.first?.notes ?? []
        XCTAssertTrue(grandNotes.allSatisfy { $0.staff == 2 })
    }
}
