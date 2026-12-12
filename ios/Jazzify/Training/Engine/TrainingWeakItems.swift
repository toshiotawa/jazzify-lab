import Foundation

struct TrainingAnswerLogEntry: Sendable, Equatable {
    let questionKey: String
    let label: String
    let durationMs: Int
    let completed: Bool
    let unitIndex: Int?
    let unitAttemptId: Int?
    let keyFifths: Int?
    let keyLabel: String?
    let questionSnapshot: TrainingQuestion
}

struct TrainingAnswerLogPayload: Encodable, Sendable, Equatable {
    let q: String
    let label: String
    let ms: Int
    let completed: Bool
    let unit_index: Int?
    let key_fifths: Int?
    let key_label: String?
}

struct TrainingWeakSummaryItem: Identifiable, Sendable, Equatable {
    let id: String
    let label: String
    let durationMs: Int
    let timedOut: Bool
    let unitIndex: Int?
    let questions: [TrainingQuestion]
}

struct TrainingWeakReviewQueue: Sendable, Equatable {
    let items: [TrainingWeakSummaryItem]
}

enum TrainingWeakItems {
    static let weakThresholdMs = 3000
    static let defaultMaxAnswerLogItems = 300

    private static let fifthsToMajorKey = [
        "Cb", "Gb", "Db", "Ab", "Eb", "Bb", "F", "C", "G", "D", "A", "E", "B", "F#", "C#"
    ]

    /// 苦手判定は所要時間が 3,000ms を超えたかだけで決める（Web `isWeakTrainingDuration` と同じ）。
    /// 時間切れは独立した抽出条件ではなく、時間切れでも所要 3,000ms 以下（制限時間の直前に出題された問題）は意図的に除外する。
    /// 表示は 0.1 秒単位の切り上げなので 3,001ms は「3.1秒」になり、見出し「3.1秒以上」と一致する。
    static func isWeakDuration(_ durationMs: Int) -> Bool {
        durationMs > weakThresholdMs
    }

    static func roundedUpTenths(for durationMs: Int) -> Int {
        (max(0, durationMs) + 99) / 100
    }

    static func formatDuration(_ durationMs: Int, locale: AppLocale) -> String {
        let tenths = roundedUpTenths(for: durationMs)
        let whole = tenths / 10
        let frac = tenths % 10
        return locale == .en ? "\(whole).\(frac)s" : "\(whole).\(frac)秒"
    }

    static func displayLabel(for question: TrainingQuestion) -> String {
        let prompt = question.promptLabel.trimmingCharacters(in: .whitespacesAndNewlines)
        if !prompt.isEmpty {
            return prompt
        }
        if question.questionKey.hasPrefix("note:") {
            let parts = question.questionKey.split(separator: ":", omittingEmptySubsequences: false)
            if parts.count >= 3 {
                let written = parts[2].trimmingCharacters(in: .whitespacesAndNewlines)
                if !written.isEmpty {
                    return written
                }
            }
        }
        return question.notes.first?.noteName ?? question.questionKey
    }

    static func deriveProgressionUnitKeyLabel(_ unit: TrainingProgressionUnit) -> String {
        let lastChord = unit.questions.last?.promptLabel ?? ""
        if let root = TrainingProgression.parseProgressionChordRoot(lastChord) {
            let trimmed = lastChord.trimmingCharacters(in: .whitespacesAndNewlines)
            let rest = String(trimmed.dropFirst(root.count))
            let isMinor = rest.hasPrefix("m") && !rest.hasPrefix("maj")
            return isMinor ? "\(root)m" : root
        }
        let idx = unit.keyFifths + 7
        if idx >= 0, idx < fifthsToMajorKey.count {
            return fifthsToMajorKey[idx]
        }
        return "Unit \(unit.unitIndex + 1)"
    }

    static func isProgressionKeyAggregation(units: [TrainingProgressionUnit]?) -> Bool {
        guard let units, units.count > 1 else { return false }
        return units.contains { $0.questions.count > 1 }
    }

    static func buildWeakItems(
        logs: [TrainingAnswerLogEntry],
        aggregateByUnit: Bool,
        progressionUnits: [TrainingProgressionUnit]?
    ) -> [TrainingWeakSummaryItem] {
        if aggregateByUnit {
            return buildUnitWeakItems(logs: logs, progressionUnits: progressionUnits)
        }
        return buildSingleWeakItems(logs: logs)
    }

    static func buildReviewQueue(from weakItems: [TrainingWeakSummaryItem]) -> TrainingWeakReviewQueue? {
        let valid = weakItems.filter { !$0.questions.isEmpty }
        guard !valid.isEmpty else { return nil }
        return TrainingWeakReviewQueue(items: valid)
    }

    static func serializePayload(
        logs: [TrainingAnswerLogEntry],
        maxItems: Int = defaultMaxAnswerLogItems
    ) -> [TrainingAnswerLogPayload] {
        let limit = max(0, maxItems)
        return logs.prefix(limit).map { entry in
            TrainingAnswerLogPayload(
                q: entry.questionKey,
                label: entry.label,
                ms: max(0, entry.durationMs),
                completed: entry.completed,
                unit_index: entry.unitIndex,
                key_fifths: entry.keyFifths,
                key_label: entry.keyLabel
            )
        }
    }

    private struct SingleAccumulator {
        let firstSeenOrder: Int
        var durationMs: Int
        var completed: Bool
        var label: String
        var unitIndex: Int?
        var questionSnapshot: TrainingQuestion
    }

    private struct UnitAttemptAccumulator {
        let unitIndex: Int
        var totalDurationMs: Int
        var timedOut: Bool
        var keyLabel: String?
        var fallbackQuestions: [TrainingQuestion]
    }

    private struct UnitBestAccumulator {
        let unitIndex: Int
        var durationMs: Int
        var timedOut: Bool
        var keyLabel: String?
        var fallbackQuestions: [TrainingQuestion]
    }

    private static func buildSingleWeakItems(logs: [TrainingAnswerLogEntry]) -> [TrainingWeakSummaryItem] {
        var bestByKey: [String: SingleAccumulator] = [:]
        var orderedKeys: [String] = []

        for (order, entry) in logs.enumerated() {
            let ms = max(0, entry.durationMs)
            if var existing = bestByKey[entry.questionKey] {
                let shouldReplace = ms > existing.durationMs
                    || (ms == existing.durationMs && !entry.completed && existing.completed)
                if shouldReplace {
                    existing.durationMs = ms
                    existing.completed = entry.completed
                    existing.label = entry.label
                    existing.unitIndex = entry.unitIndex
                    existing.questionSnapshot = entry.questionSnapshot
                    bestByKey[entry.questionKey] = existing
                }
            } else {
                orderedKeys.append(entry.questionKey)
                bestByKey[entry.questionKey] = SingleAccumulator(
                    firstSeenOrder: order,
                    durationMs: ms,
                    completed: entry.completed,
                    label: entry.label,
                    unitIndex: entry.unitIndex,
                    questionSnapshot: entry.questionSnapshot
                )
            }
        }

        let filtered = orderedKeys.compactMap { key -> (String, SingleAccumulator)? in
            guard let acc = bestByKey[key], isWeakDuration(acc.durationMs) else { return nil }
            return (key, acc)
        }

        let sorted = filtered.sorted { lhs, rhs in
            if lhs.1.durationMs != rhs.1.durationMs {
                return lhs.1.durationMs > rhs.1.durationMs
            }
            return lhs.1.firstSeenOrder < rhs.1.firstSeenOrder
        }

        return sorted.map { questionKey, acc in
            TrainingWeakSummaryItem(
                id: questionKey,
                label: acc.label,
                durationMs: acc.durationMs,
                timedOut: !acc.completed,
                unitIndex: acc.unitIndex,
                questions: [acc.questionSnapshot]
            )
        }
    }

    private static func buildUnitWeakItems(
        logs: [TrainingAnswerLogEntry],
        progressionUnits: [TrainingProgressionUnit]?
    ) -> [TrainingWeakSummaryItem] {
        var attemptsByKey: [String: UnitAttemptAccumulator] = [:]
        var attemptOrder: [String] = []

        for (order, entry) in logs.enumerated() {
            guard let unitIndex = entry.unitIndex else { continue }
            let attemptToken = entry.unitAttemptId ?? order
            let attemptKey = "\(unitIndex):\(attemptToken)"
            let ms = max(0, entry.durationMs)
            if var existing = attemptsByKey[attemptKey] {
                existing.totalDurationMs += ms
                if !entry.completed {
                    existing.timedOut = true
                }
                if existing.keyLabel == nil, let keyLabel = entry.keyLabel {
                    existing.keyLabel = keyLabel
                }
                existing.fallbackQuestions.append(entry.questionSnapshot)
                attemptsByKey[attemptKey] = existing
            } else {
                attemptOrder.append(attemptKey)
                attemptsByKey[attemptKey] = UnitAttemptAccumulator(
                    unitIndex: unitIndex,
                    totalDurationMs: ms,
                    timedOut: !entry.completed,
                    keyLabel: entry.keyLabel,
                    fallbackQuestions: [entry.questionSnapshot]
                )
            }
        }

        var bestByUnit: [Int: UnitBestAccumulator] = [:]
        for attemptKey in attemptOrder {
            guard let attempt = attemptsByKey[attemptKey] else { continue }
            if var existing = bestByUnit[attempt.unitIndex] {
                let shouldReplace = attempt.totalDurationMs > existing.durationMs
                    || (attempt.totalDurationMs == existing.durationMs && attempt.timedOut && !existing.timedOut)
                if shouldReplace {
                    existing.durationMs = attempt.totalDurationMs
                    existing.timedOut = attempt.timedOut
                    if let keyLabel = attempt.keyLabel {
                        existing.keyLabel = keyLabel
                    }
                    existing.fallbackQuestions = attempt.fallbackQuestions
                    bestByUnit[attempt.unitIndex] = existing
                }
            } else {
                bestByUnit[attempt.unitIndex] = UnitBestAccumulator(
                    unitIndex: attempt.unitIndex,
                    durationMs: attempt.totalDurationMs,
                    timedOut: attempt.timedOut,
                    keyLabel: attempt.keyLabel,
                    fallbackQuestions: attempt.fallbackQuestions
                )
            }
        }

        let unitByIndex = Dictionary(
            uniqueKeysWithValues: (progressionUnits ?? []).map { ($0.unitIndex, $0) }
        )

        var items: [TrainingWeakSummaryItem] = []
        for best in bestByUnit.values where isWeakDuration(best.durationMs) {
            let unit = unitByIndex[best.unitIndex]
            let keyLabel = unit.map { deriveProgressionUnitKeyLabel($0) }
                ?? best.keyLabel
                ?? "Unit \(best.unitIndex + 1)"
            let questions = (unit?.questions.isEmpty == false ? unit?.questions : nil)
                ?? best.fallbackQuestions
            items.append(TrainingWeakSummaryItem(
                id: "unit:\(best.unitIndex)",
                label: "Key of \(keyLabel)",
                durationMs: best.durationMs,
                timedOut: best.timedOut,
                unitIndex: best.unitIndex,
                questions: questions
            ))
        }

        return items.sorted { lhs, rhs in
            if lhs.durationMs != rhs.durationMs {
                return lhs.durationMs > rhs.durationMs
            }
            return (lhs.unitIndex ?? 0) < (rhs.unitIndex ?? 0)
        }
    }
}
