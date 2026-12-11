import Foundation

/// コーチングのエンドレス復習キュー (`coaching_block_review_states`) と同等のローカル復習キュー状態。
struct TrainingReviewQueue: Codable, Equatable, Sendable {
    var queue: [UUID]
    var currentIndex: Int
    var currentTrainingId: UUID?
    var knownIds: Set<UUID>
    var cycleRound: Int

    init(
        queue: [UUID] = [],
        currentIndex: Int = 0,
        currentTrainingId: UUID? = nil,
        knownIds: Set<UUID> = [],
        cycleRound: Int = 0
    ) {
        self.queue = queue
        self.currentIndex = currentIndex
        self.currentTrainingId = currentTrainingId
        self.knownIds = knownIds
        self.cycleRound = cycleRound
    }

    /// 通常のトレーニングタブにおける復習対象 ID を抽出する。
    /// 条件: 一度でも本番記録があり (`summaryById[id] != nil`)、かつ現在ロックされていない (`isFree || isPremium`)。
    static func eligibleTrainingIds(
        categories: [TrainingCategoryWithTrainings],
        summaryById: [UUID: TrainingScoreSummary],
        isPremium: Bool
    ) -> [UUID] {
        var ids: [UUID] = []
        for group in categories {
            let locked = !group.category.isFree && !isPremium
            guard !locked else { continue }
            for training in group.trainings where summaryById[training.id] != nil {
                ids.append(training.id)
            }
        }
        return ids
    }

    /// 現在の対象候補 (`eligibleIds`) に合わせてキューを同期する。
    /// - 現在の `currentTrainingId` がまだ対象であれば位置・表示を維持する。
    /// - 対象外の ID（ロック化や削除）はキューから取り除く。
    /// - 新たに対象となった ID は `currentIndex` より後ろの末尾にシャッフルして追加する。
    /// - キューが空の場合は全体をシャッフルして初期化する。
    mutating func reconcile(eligibleIds: [UUID]) {
        var rng = SystemRandomNumberGenerator()
        reconcile(eligibleIds: eligibleIds, using: &rng)
    }

    mutating func reconcile<R: RandomNumberGenerator>(eligibleIds: [UUID], using rng: inout R) {
        let uniqueEligible = Self.deduplicated(eligibleIds)
        let eligibleSet = Set(uniqueEligible)

        guard !uniqueEligible.isEmpty else {
            queue = []
            currentIndex = 0
            currentTrainingId = nil
            knownIds = []
            return
        }

        if queue.isEmpty {
            var shuffled = uniqueEligible
            shuffled.shuffle(using: &rng)
            queue = shuffled
            currentIndex = 0
            currentTrainingId = shuffled.first
            knownIds = eligibleSet
            cycleRound = max(cycleRound, 1)
            return
        }

        let filteredQueue = Self.deduplicated(queue).filter { eligibleSet.contains($0) }

        let resolvedIndex: Int
        if let activeId = currentTrainingId, let foundIndex = filteredQueue.firstIndex(of: activeId) {
            resolvedIndex = foundIndex
        } else {
            resolvedIndex = min(max(currentIndex, 0), filteredQueue.count)
        }

        let filteredSet = Set(filteredQueue)
        let newIds = uniqueEligible.filter { !knownIds.contains($0) && !filteredSet.contains($0) }

        if filteredQueue.isEmpty || resolvedIndex >= filteredQueue.count {
            let previousId = currentTrainingId
            var shuffled = uniqueEligible
            shuffled.shuffle(using: &rng)
            if shuffled.count >= 2, let previousId, shuffled.first == previousId {
                let first = shuffled.removeFirst()
                shuffled.append(first)
            }
            queue = shuffled
            currentIndex = 0
            currentTrainingId = shuffled.first
            if !filteredQueue.isEmpty {
                cycleRound = max(cycleRound, 1) + 1
            } else {
                cycleRound = max(cycleRound, 1)
            }
        } else if !newIds.isEmpty {
            let head = Array(filteredQueue.prefix(resolvedIndex + 1))
            let tail = Array(filteredQueue.dropFirst(resolvedIndex + 1))
            var shuffledTail = tail + newIds
            shuffledTail.shuffle(using: &rng)
            queue = head + shuffledTail
            currentIndex = resolvedIndex
            currentTrainingId = queue[resolvedIndex]
        } else {
            queue = filteredQueue
            currentIndex = resolvedIndex
            currentTrainingId = queue[resolvedIndex]
        }

        knownIds = eligibleSet
    }

    /// プレイ完了またはスキップ時に次の復習項目へ進める。
    /// ラウンド末尾に達した場合は新しいシャッフル済みラウンドを開始し、2 件以上あるときは連続重複を避ける。
    mutating func advance() {
        var rng = SystemRandomNumberGenerator()
        advance(using: &rng)
    }

    mutating func advance<R: RandomNumberGenerator>(using rng: inout R) {
        let deduplicatedQueue = Self.deduplicated(queue)
        guard !deduplicatedQueue.isEmpty else {
            queue = []
            currentIndex = 0
            currentTrainingId = nil
            return
        }

        let resolvedIndex: Int
        if let activeId = currentTrainingId, let found = deduplicatedQueue.firstIndex(of: activeId) {
            resolvedIndex = found
        } else {
            resolvedIndex = min(max(currentIndex, 0), deduplicatedQueue.count)
        }
        let previousId = currentTrainingId ?? (
            deduplicatedQueue.indices.contains(resolvedIndex) ? deduplicatedQueue[resolvedIndex] : nil
        )
        let nextIndex = resolvedIndex + 1

        if nextIndex < deduplicatedQueue.count {
            queue = deduplicatedQueue
            currentIndex = nextIndex
            currentTrainingId = deduplicatedQueue[nextIndex]
            return
        }

        var nextQueue = deduplicatedQueue
        nextQueue.shuffle(using: &rng)
        if nextQueue.count >= 2, let previousId, nextQueue.first == previousId {
            let first = nextQueue.removeFirst()
            nextQueue.append(first)
        }
        queue = nextQueue
        currentIndex = 0
        currentTrainingId = nextQueue.first
        cycleRound = cycleRound >= 1 ? cycleRound + 1 : 1
    }

    private static func deduplicated(_ ids: [UUID]) -> [UUID] {
        var seen = Set<UUID>()
        var result: [UUID] = []
        result.reserveCapacity(ids.count)
        for id in ids where seen.insert(id).inserted {
            result.append(id)
        }
        return result
    }
}
