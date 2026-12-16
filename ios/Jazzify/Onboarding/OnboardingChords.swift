import Foundation

/// オンボーディング用 ii-V-I。譜面とコード表示はサバイバル Progression HINT と同じ経路を使う。
enum OnboardingChords {
    private static let entries: [SurvivalChordProgressionEntry] = [
        SurvivalChordProgressionEntry(
            name: "Dm7",
            voicing: [53, 57, 60, 64],
            voicingNames: ["F3", "A3", "C4", "E4"],
            keyFifths: 0
        ),
        SurvivalChordProgressionEntry(
            name: "G7",
            voicing: [53, 57, 59, 64],
            voicingNames: ["F3", "A3", "B3", "E4"],
            keyFifths: 0
        ),
        SurvivalChordProgressionEntry(
            name: "CM7",
            voicing: [52, 55, 59, 62],
            voicingNames: ["E3", "G3", "B3", "D4"],
            keyFifths: 0
        ),
    ]

    static let stageDefinition: SurvivalStageDefinition = {
        let base = SurvivalStageCatalog.stage(byNumber: 1) ?? fallbackBase
        return SurvivalStageDefinition(
            mapCategory: base.mapCategory,
            stageNumber: base.stageNumber,
            stageType: .progression,
            nameJa: "オンボーディング ii-V-I",
            nameEn: "Onboarding ii-V-I",
            difficulty: base.difficulty,
            chordSuffix: "",
            chordDisplayJa: "ii-V-I",
            chordDisplayEn: "ii-V-I",
            rootPattern: nil,
            rootPatternJa: "",
            rootPatternEn: "",
            allowedChords: [],
            blockKey: base.blockKey,
            isMixedStage: false,
            chordProgression: entries,
            lessonOnly: true,
            compositePhraseSources: nil,
            compositePhraseBossType: nil,
            compositePhraseKeyFifths: nil,
            compositePhraseBgmUrl: nil
        )
    }()

    static let stageConfig = SurvivalStageConfig(
        difficulty: "onboarding",
        displayName: "Onboarding",
        description: nil,
        descriptionEn: nil,
        allowedChords: [],
        enemySpawnRate: 3,
        enemySpawnCount: 2,
        enemyStatMultiplier: 1.0,
        expMultiplier: 1.0,
        itemDropRate: 0.1,
        bgmUrl: nil
    )

    private static let fallbackBase = SurvivalStageDefinition(
        mapCategory: .basic,
        stageNumber: 1,
        stageType: .progression,
        nameJa: "オンボーディング ii-V-I",
        nameEn: "Onboarding ii-V-I",
        difficulty: .easy,
        chordSuffix: "",
        chordDisplayJa: "ii-V-I",
        chordDisplayEn: "ii-V-I",
        rootPattern: nil,
        rootPatternJa: "",
        rootPatternEn: "",
        allowedChords: [],
        blockKey: "major",
        isMixedStage: false,
        chordProgression: entries,
        lessonOnly: true,
        compositePhraseSources: nil,
        compositePhraseBossType: nil,
        compositePhraseKeyFifths: nil,
        compositePhraseBgmUrl: nil
    )
}
