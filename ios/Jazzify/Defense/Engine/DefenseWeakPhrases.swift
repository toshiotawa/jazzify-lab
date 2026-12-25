import Foundation

struct DefensePhraseLoopLogEntry: Sendable, Equatable {
    let phraseId: String
    let phraseIndex: Int
    let label: String
    let voicingKey: String?
    let loopsTaken: Int
    let switched: Bool
}

struct DefensePhraseLoopLogPayload: Encodable, Sendable, Equatable {
    let phrase_id: String
    let phrase_index: Int
    let label: String
    let voicing_key: String?
    let loops: Int
    let switched: Bool
}

struct DefenseWeakPhraseItem: Identifiable, Sendable, Equatable {
    let id: String
    let phraseId: String
    let phraseIndex: Int
    let label: String
    let voicingKey: String?
    let maxLoopsTaken: Int
    var wrongAttempts: Int? = nil
    var activeQuestionSeconds: TimeInterval? = nil
}

struct DefenseWeakReviewQueue: Sendable, Equatable {
    let playStyle: DefensePlayStyle
    let items: [DefenseWeakPhraseItem]
}

struct DefenseWeakQuestionStats {
    var misses = 0
    var longestAttemptSeconds: TimeInterval = 0
}

enum DefenseWeakPhrases {
    static let weakLoopThreshold = 3
    static let maxLogItems = 200

    static func resolvePhraseLoopBars(
        stage: DefenseStageDefinition,
        phrase: DefensePhraseDefinition?
    ) -> Int {
        if let phrase,
           let start = phrase.loopStartMeasure,
           let end = phrase.loopEndMeasure {
            return max(1, end - start + 1)
        }
        return max(1, phrase?.chords.count ?? 0, stage.phraseBars)
    }

    static func resolveBarSec(
        bpm: Double,
        speedRatio: Double,
        beatsPerBar: Int
    ) -> Double {
        let effectiveBpm = max(1.0, bpm * max(0.1, speedRatio))
        return (60.0 / effectiveBpm) * Double(max(1, beatsPerBar))
    }

    static func computeLoopsTaken(
        elapsedBars: Double,
        phraseLoopBars: Int
    ) -> Int {
        guard elapsedBars.isFinite, elapsedBars >= 0 else {
            return 1
        }
        let safeLoopBars = max(1, phraseLoopBars)
        return max(1, Int(floor(elapsedBars / Double(safeLoopBars))) + 1)
    }

    static func displayLabel(
        playStyle: DefensePlayStyle,
        phraseTitle: String,
        phraseIndex: Int,
        voicingKey: String?,
        locale: AppLocale
    ) -> String {
        let trimmedKey = voicingKey?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if playStyle == .chordVoicing, !trimmedKey.isEmpty {
            return "Key of \(trimmedKey)"
        }
        let trimmedTitle = phraseTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmedTitle.isEmpty {
            return trimmedTitle
        }
        return locale != .ja
            ? "Phrase \(phraseIndex + 1)"
            : "フレーズ\(phraseIndex + 1)"
    }

    private static func aggregationKey(for entry: DefensePhraseLoopLogEntry) -> String {
        let trimmedKey = entry.voicingKey?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        if !trimmedKey.isEmpty {
            return "voicing:\(trimmedKey)"
        }
        if !entry.phraseId.isEmpty {
            return "phrase:\(entry.phraseId)"
        }
        return "index:\(entry.phraseIndex)"
    }

    static func buildWeakPhrases(
        logs: [DefensePhraseLoopLogEntry],
        locale: AppLocale
    ) -> [DefenseWeakPhraseItem] {
        struct AggregatedEntry {
            let id: String
            let phraseId: String
            let phraseIndex: Int
            let label: String
            let voicingKey: String?
            var maxLoopsTaken: Int
            let firstSeenOrder: Int
        }

        var byKey: [String: AggregatedEntry] = [:]

        for (order, entry) in logs.enumerated() {
            let key = aggregationKey(for: entry)
            let loops = max(1, entry.loopsTaken)
            if var existing = byKey[key] {
                if loops > existing.maxLoopsTaken {
                    existing.maxLoopsTaken = loops
                    byKey[key] = existing
                }
                continue
            }
            let trimmedLabel = entry.label.trimmingCharacters(in: .whitespacesAndNewlines)
            let resolvedLabel: String
            if !trimmedLabel.isEmpty {
                resolvedLabel = trimmedLabel
            } else {
                let hasVoicingKey = !(entry.voicingKey?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ?? true)
                resolvedLabel = displayLabel(
                    playStyle: hasVoicingKey ? .chordVoicing : .phrase,
                    phraseTitle: "",
                    phraseIndex: entry.phraseIndex,
                    voicingKey: entry.voicingKey,
                    locale: locale
                )
            }
            byKey[key] = AggregatedEntry(
                id: key,
                phraseId: entry.phraseId,
                phraseIndex: entry.phraseIndex,
                label: resolvedLabel,
                voicingKey: entry.voicingKey,
                maxLoopsTaken: loops,
                firstSeenOrder: order
            )
        }

        let weak = byKey.values
            .filter { $0.maxLoopsTaken >= weakLoopThreshold }
            .sorted { lhs, rhs in
                if lhs.maxLoopsTaken != rhs.maxLoopsTaken {
                    return lhs.maxLoopsTaken > rhs.maxLoopsTaken
                }
                return lhs.firstSeenOrder < rhs.firstSeenOrder
            }

        return weak.map { item in
            DefenseWeakPhraseItem(
                id: item.id,
                phraseId: item.phraseId,
                phraseIndex: item.phraseIndex,
                label: item.label,
                voicingKey: item.voicingKey,
                maxLoopsTaken: item.maxLoopsTaken
            )
        }
    }

    static func buildWeakQuestions(
        pool: [DefensePhraseDefinition],
        stats: [Int: DefenseWeakQuestionStats]
    ) -> [DefenseWeakPhraseItem] {
        return stats
            .filter { pool.indices.contains($0.key) && ($0.value.misses > 0 || $0.value.longestAttemptSeconds >= 10) }
            .sorted { lhs, rhs in
                if lhs.value.misses != rhs.value.misses { return lhs.value.misses > rhs.value.misses }
                if lhs.value.longestAttemptSeconds != rhs.value.longestAttemptSeconds {
                    return lhs.value.longestAttemptSeconds > rhs.value.longestAttemptSeconds
                }
                return lhs.key < rhs.key
            }
            .prefix(10)
            .map { index, stats in
                let question = pool[index]
                return DefenseWeakPhraseItem(
                    id: "question:\(index)", phraseId: question.chords.first?.id ?? question.id,
                    phraseIndex: index, label: question.title, voicingKey: nil,
                    maxLoopsTaken: 0, wrongAttempts: stats.misses,
                    activeQuestionSeconds: stats.longestAttemptSeconds
                )
            }
    }

    static func buildReviewQueue(
        stage: DefenseStageDefinition,
        weakPhrases: [DefenseWeakPhraseItem]
    ) -> DefenseWeakReviewQueue? {
        guard !weakPhrases.isEmpty, stage.hasPlayableQuestions else { return nil }
        let items: [DefenseWeakPhraseItem]
        if stage.questionDrill != nil {
            items = weakPhrases.filter { $0.wrongAttempts != nil }
        } else if stage.playStyle == .chordVoicing {
            items = weakPhrases.filter { item in
                let trimmed = item.voicingKey?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
                return !trimmed.isEmpty
            }
        } else {
            items = weakPhrases.filter { stage.phrases.indices.contains($0.phraseIndex) }
        }
        guard !items.isEmpty else {
            return nil
        }
        return DefenseWeakReviewQueue(playStyle: stage.playStyle, items: items)
    }

    static func serializePayload(
        logs: [DefensePhraseLoopLogEntry],
        maxItems: Int = maxLogItems
    ) -> [DefensePhraseLoopLogPayload] {
        let limit = max(0, maxItems)
        return Array(logs.prefix(limit)).map { entry in
            DefensePhraseLoopLogPayload(
                phrase_id: entry.phraseId,
                phrase_index: entry.phraseIndex,
                label: entry.label,
                voicing_key: entry.voicingKey,
                loops: max(1, entry.loopsTaken),
                switched: entry.switched
            )
        }
    }
}
