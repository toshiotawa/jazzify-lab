import Foundation

/// Web `earTrainingOsmdCombatStats.ts` と同一の OSMD 本番バトル定数。
enum EarTrainingOsmdCombatStats {
    static let hpPerTarget = 100
    /// single_pass: 1周×平均50ダメージ分の表示HP。
    static let singlePassHpPerTarget = 50
    static let hitDamageMin = 40
    static let hitDamageMax = 60
    static let missDamage = 20

    static func enemyMaxHp(
        targetCountPerLoop: Int,
        clearMode: EarTrainingOsmdClearMode = .hp
    ) -> Int {
        let perTarget = clearMode == .singlePass ? singlePassHpPerTarget : hpPerTarget
        return max(0, targetCountPerLoop) * perTarget
    }

    /// single_pass ではヒット乱数で最終フレーズ途中に HP 0 へしない。クリアは1周完了時。
    static func nextEnemyHpAfterHit(
        current: Int,
        damage: Int,
        clearMode: EarTrainingOsmdClearMode
    ) -> Int {
        let safeCurrent = max(0, current)
        guard damage > 0, safeCurrent > 0 else { return safeCurrent }
        let next = max(0, safeCurrent - damage)
        if clearMode == .singlePass {
            return max(1, next)
        }
        return next
    }

    static func shouldClearOnPhraseEnd(
        clearMode: EarTrainingOsmdClearMode,
        phraseIndex: Int,
        totalPhrases: Int,
        practiceMode: Bool,
        hasTutorial: Bool,
        playerHp: Int
    ) -> Bool {
        clearMode == .singlePass
            && !practiceMode
            && !hasTutorial
            && playerHp > 0
            && totalPhrases > 0
            && phraseIndex >= totalPhrases - 1
    }

    static func rollHitDamage() -> Int {
        Int.random(in: hitDamageMin...hitDamageMax)
    }

    static func usesAutoCombat(stage: EarTrainingStageDetail, hasTutorial: Bool) -> Bool {
        stage.resolvedMode == .chordOSMD && !hasTutorial
    }
}

enum EarTrainingOsmdStageTargetCounter {
    @MainActor
    static func countTargetsPerLoop(
        stage: EarTrainingStageDetail,
        phrases: [EarTrainingPhraseDetail]
    ) async -> Int {
        let sorted = phrases.sorted { $0.orderIndex < $1.orderIndex }
        var total = 0
        for phrase in sorted {
            guard let raw = phrase.musicXmlUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
                  !raw.isEmpty else {
                continue
            }
            let baseText: String?
            if let cached = EarTrainingMusicXmlTextCache.text(for: raw) {
                baseText = cached
            } else if let url = URL(string: raw) {
                do {
                    let (data, response) = try await URLSession.shared.data(from: url)
                    if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
                        continue
                    }
                    guard let downloaded = String(data: data, encoding: .utf8),
                          !downloaded.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
                        continue
                    }
                    baseText = downloaded
                } catch {
                    continue
                }
            } else {
                continue
            }
            guard let baseText else { continue }
            let prepared = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXmlWithMeta(baseText).xml
            let attacks = EarTrainingChordOsmdMusicXmlNormalizer.collectChordOsmdMusicXmlAttacks(prepared)

            var midiData: Data?
            if let midiRaw = phrase.midiUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
               !midiRaw.isEmpty,
               let midiURL = URL(string: midiRaw) {
                midiData = try? await URLSession.shared.data(from: midiURL).0
            }

            total += EarTrainingChordOSMDBattleController.rhythmTargetCountForCombat(
                phrase: phrase,
                stage: stage,
                attacks: attacks,
                musicXmlText: prepared,
                midiData: midiData
            )
        }
        return total
    }
}
