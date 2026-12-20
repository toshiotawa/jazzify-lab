import Foundation

/// Web `earTrainingOsmdCombatStats.ts` と同一の OSMD 本番バトル定数。
enum EarTrainingOsmdCombatStats {
    static let hpPerTarget = 100
    /// 正解ヒットの期待ダメージ。`osmd_hp_passes` の HP はこれ × 周回数。
    static let hitDamageAverage = 50
    static let hitDamageMin = 40
    static let hitDamageMax = 60
    static let missDamage = 20

    /// `hpPasses == nil` は現行式（ターゲット数 × 100）。1以上は round(ターゲット数 × 50 × N)。
    static func enemyMaxHp(
        targetCountPerLoop: Int,
        hpPasses: Int? = nil
    ) -> Int {
        let safe = max(0, targetCountPerLoop)
        guard let hpPasses, hpPasses >= 1 else {
            return safe * hpPerTarget
        }
        return Int((Double(safe) * Double(hitDamageAverage) * Double(hpPasses)).rounded())
    }

    static func rollHitDamage() -> Int {
        Int.random(in: hitDamageMin...hitDamageMax)
    }

    static func usesAutoCombat(stage: EarTrainingStageDetail, hasTutorial: Bool) -> Bool {
        stage.resolvedMode == .chordOSMD && !hasTutorial
    }
}

enum EarTrainingOsmdStageTargetCounter {
    private struct TargetCountInput: Sendable {
        let phrase: EarTrainingPhraseDetail
        let preparedXml: String
        let attacks: [ChordOsmdMusicXmlAttack]
        let midiData: Data?
    }

    static func countTargetsPerLoop(
        stage: EarTrainingStageDetail,
        phrases: [EarTrainingPhraseDetail]
    ) async -> Int {
        let sorted = phrases.sorted { $0.orderIndex < $1.orderIndex }
        let validPhrases = sorted.filter { phrase in
            guard let raw = phrase.musicXmlUrl?.trimmingCharacters(in: .whitespacesAndNewlines) else {
                return false
            }
            return !raw.isEmpty
        }
        guard !validPhrases.isEmpty else { return 0 }

        var iterator = validPhrases.makeIterator()
        var total = 0

        await withTaskGroup(of: Int.self) { group in
            for _ in 0..<min(4, validPhrases.count) {
                if let phrase = iterator.next() {
                    group.addTask {
                        guard let input = await prepareTargetCountInput(for: phrase) else {
                            return 0
                        }
                        return EarTrainingChordOSMDBattleController.rhythmTargetCountForCombat(
                            phrase: input.phrase,
                            stage: stage,
                            attacks: input.attacks,
                            musicXmlText: input.preparedXml,
                            midiData: input.midiData
                        )
                    }
                }
            }
            while let count = await group.next() {
                total += count
                if let nextPhrase = iterator.next() {
                    group.addTask {
                        guard let input = await prepareTargetCountInput(for: nextPhrase) else {
                            return 0
                        }
                        return EarTrainingChordOSMDBattleController.rhythmTargetCountForCombat(
                            phrase: input.phrase,
                            stage: stage,
                            attacks: input.attacks,
                            musicXmlText: input.preparedXml,
                            midiData: input.midiData
                        )
                    }
                }
            }
        }
        return total
    }

    private static func prepareTargetCountInput(for phrase: EarTrainingPhraseDetail) async -> TargetCountInput? {
        guard let raw = phrase.musicXmlUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
              !raw.isEmpty else {
            return nil
        }

        async let xmlTask: String? = EarTrainingMusicXmlTextCache.fetchOrLoad(url: raw)
        async let midiTask: Data? = {
            guard let midiRaw = phrase.midiUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !midiRaw.isEmpty else {
                return nil
            }
            return await EarTrainingMidiDataCache.fetchOrLoad(url: midiRaw)
        }()

        guard let baseText = await xmlTask else {
            _ = await midiTask
            return nil
        }
        let prepared = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXmlWithMeta(baseText).xml
        let attacks = EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdMusicXmlAttacks(prepared)
        let midiData = await midiTask
        return TargetCountInput(
            phrase: phrase,
            preparedXml: prepared,
            attacks: attacks,
            midiData: midiData
        )
    }
}
