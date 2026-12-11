import XCTest
@testable import Jazzify

final class TrainingReviewQueueTests: XCTestCase {
    private struct SeededRNG: RandomNumberGenerator {
        private var state: UInt64

        init(seed: UInt64) {
            self.state = seed == 0 ? 0x9E37_79B9_7F4A_7C15 : seed
        }

        mutating func next() -> UInt64 {
            state &+= 0x9E37_79B9_7F4A_7C15
            var z = state
            z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
            z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
            return z ^ (z >> 31)
        }
    }

    private var tempDir: URL!

    override func setUpWithError() throws {
        tempDir = FileManager.default.temporaryDirectory
            .appendingPathComponent("TrainingReviewQueueTests-\(UUID().uuidString)", isDirectory: true)
        try FileManager.default.createDirectory(at: tempDir, withIntermediateDirectories: true)
    }

    override func tearDownWithError() throws {
        if let tempDir {
            try? FileManager.default.removeItem(at: tempDir)
        }
    }

    func testInitialShuffleContainsAllEligibleIds() {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        var queue = TrainingReviewQueue()
        var rng = SeededRNG(seed: 42)

        queue.reconcile(eligibleIds: [id1, id2, id3, id1], using: &rng)

        XCTAssertEqual(queue.queue.count, 3)
        XCTAssertEqual(Set(queue.queue), Set([id1, id2, id3]))
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertEqual(queue.currentTrainingId, queue.queue.first)
        XCTAssertEqual(queue.knownIds, Set([id1, id2, id3]))
        XCTAssertEqual(queue.cycleRound, 1)
    }

    func testLockedAndUnplayedTrainingsAreExcludedFromEligibleIds() {
        let freeCategoryId = UUID()
        let premiumCategoryId = UUID()
        let freePlayed = makeTraining(id: UUID(), categoryId: freeCategoryId)
        let freeUnplayed = makeTraining(id: UUID(), categoryId: freeCategoryId)
        let premiumPlayed = makeTraining(id: UUID(), categoryId: premiumCategoryId)

        let categories = [
            TrainingCategoryWithTrainings(
                category: makeCategory(id: freeCategoryId, isFree: true),
                trainings: [freePlayed, freeUnplayed]
            ),
            TrainingCategoryWithTrainings(
                category: makeCategory(id: premiumCategoryId, isFree: false),
                trainings: [premiumPlayed]
            ),
        ]
        let summaries: [UUID: TrainingScoreSummary] = [
            freePlayed.id: TrainingScoreSummary(trainingId: freePlayed.id, bestScore: 30, bestRank: .C, rankPosition: nil),
            premiumPlayed.id: TrainingScoreSummary(trainingId: premiumPlayed.id, bestScore: 50, bestRank: .A, rankPosition: nil),
        ]

        let freeUserEligible = TrainingReviewQueue.eligibleTrainingIds(
            categories: categories,
            summaryById: summaries,
            isPremium: false
        )
        XCTAssertEqual(freeUserEligible, [freePlayed.id])

        let premiumUserEligible = TrainingReviewQueue.eligibleTrainingIds(
            categories: categories,
            summaryById: summaries,
            isPremium: true
        )
        XCTAssertEqual(Set(premiumUserEligible), Set([freePlayed.id, premiumPlayed.id]))
    }

    func testReconcileDropsIneligibleIdsAndKeepsCurrentWhenStillEligible() {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        var queue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: 1,
            currentTrainingId: id2,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        var rng = SeededRNG(seed: 7)

        // id1 がロック等で対象外になっても currentTrainingId (id2) を維持し index を補正する
        queue.reconcile(eligibleIds: [id2, id3], using: &rng)

        XCTAssertEqual(queue.queue, [id2, id3])
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertEqual(queue.currentTrainingId, id2)
        XCTAssertEqual(queue.cycleRound, 1)
    }

    func testReloadKeepsCurrentFixedWithoutReshuffling() {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        var queue = TrainingReviewQueue()
        var rng1 = SeededRNG(seed: 101)
        queue.reconcile(eligibleIds: [id1, id2, id3], using: &rng1)

        let beforeQueue = queue.queue
        let beforeCurrent = queue.currentTrainingId

        var rng2 = SeededRNG(seed: 999)
        queue.reconcile(eligibleIds: [id1, id2, id3], using: &rng2)

        XCTAssertEqual(queue.queue, beforeQueue)
        XCTAssertEqual(queue.currentTrainingId, beforeCurrent)
        XCTAssertEqual(queue.currentIndex, 0)
    }

    func testNewEligibleIdsAreShuffledIntoTailAfterCurrentIndex() {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        let id4 = UUID()
        var queue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: 1,
            currentTrainingId: id2,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        var rng = SeededRNG(seed: 55)

        queue.reconcile(eligibleIds: [id1, id2, id3, id4], using: &rng)

        XCTAssertEqual(Array(queue.queue.prefix(2)), [id1, id2])
        XCTAssertEqual(Set(queue.queue.dropFirst(2)), Set([id3, id4]))
        XCTAssertEqual(queue.currentIndex, 1)
        XCTAssertEqual(queue.currentTrainingId, id2)
        XCTAssertEqual(queue.knownIds, Set([id1, id2, id3, id4]))
    }

    func testAdvanceThroughRoundStartsNewRoundAndAvoidsBackToBackRepeat() {
        let id1 = UUID()
        let id2 = UUID()
        var queue = TrainingReviewQueue()
        var rng = SeededRNG(seed: 12)
        queue.reconcile(eligibleIds: [id1, id2], using: &rng)

        var previous = queue.currentTrainingId
        XCTAssertNotNil(previous)
        XCTAssertEqual(queue.cycleRound, 1)

        // 2件キューで50回連続進めても、ラウンド境界を含めて絶対に同じ曲が連続しない
        for step in 1...50 {
            queue.advance(using: &rng)
            let current = queue.currentTrainingId
            XCTAssertNotNil(current)
            XCTAssertNotEqual(current, previous, "Back-to-back repeat at step \(step)")
            previous = current
        }

        XCTAssertGreaterThan(queue.cycleRound, 20)
    }

    func testAdvanceThreeItemsVisitsAllInRoundBeforeNewRound() throws {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        var queue = TrainingReviewQueue()
        var rng = SeededRNG(seed: 33)
        queue.reconcile(eligibleIds: [id1, id2, id3], using: &rng)

        var roundOneVisited: [UUID] = []
        roundOneVisited.append(try XCTUnwrap(queue.currentTrainingId))
        queue.advance(using: &rng)
        roundOneVisited.append(try XCTUnwrap(queue.currentTrainingId))
        queue.advance(using: &rng)
        roundOneVisited.append(try XCTUnwrap(queue.currentTrainingId))

        XCTAssertEqual(Set(roundOneVisited), Set([id1, id2, id3]))
        XCTAssertEqual(queue.cycleRound, 1)

        let lastOfRoundOne = try XCTUnwrap(queue.currentTrainingId)
        queue.advance(using: &rng)
        XCTAssertEqual(queue.cycleRound, 2)
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertNotEqual(queue.currentTrainingId, lastOfRoundOne)
    }

    func testReconcileWhenCurrentItemBecomesLockedOrRemoved() throws {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        let id4 = UUID()
        var rng = SeededRNG(seed: 77)

        // 中央の currentTrainingId がロック等で除外された場合は後続項目へ繰り上がり、cycleRound を維持する
        var midQueue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: 1,
            currentTrainingId: id2,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        midQueue.reconcile(eligibleIds: [id1, id3], using: &rng)
        XCTAssertEqual(midQueue.queue, [id1, id3])
        XCTAssertEqual(midQueue.currentIndex, 1)
        XCTAssertEqual(try XCTUnwrap(midQueue.currentTrainingId), id3)
        XCTAssertEqual(midQueue.cycleRound, 1)
        XCTAssertEqual(midQueue.knownIds, Set([id1, id3]))

        // 末尾の currentTrainingId が除外された場合は新ラウンドへ進む
        var tailQueue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: 2,
            currentTrainingId: id3,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        tailQueue.reconcile(eligibleIds: [id1, id2], using: &rng)
        XCTAssertEqual(Set(tailQueue.queue), Set([id1, id2]))
        XCTAssertEqual(tailQueue.currentIndex, 0)
        XCTAssertNotNil(tailQueue.currentTrainingId)
        XCTAssertEqual(tailQueue.cycleRound, 2)

        // 既存キューの全件が無効化された場合は cycleRound をインクリメントしない（SQL 版と一致）
        var replacedQueue = TrainingReviewQueue(
            queue: [id1, id2],
            currentIndex: 0,
            currentTrainingId: id1,
            knownIds: [id1, id2],
            cycleRound: 1
        )
        replacedQueue.reconcile(eligibleIds: [id4], using: &rng)
        XCTAssertEqual(replacedQueue.queue, [id4])
        XCTAssertEqual(replacedQueue.currentIndex, 0)
        XCTAssertEqual(try XCTUnwrap(replacedQueue.currentTrainingId), id4)
        XCTAssertEqual(replacedQueue.cycleRound, 1)
    }

    func testReconcileWithEmptyEligibleIdsClearsQueue() {
        let id1 = UUID()
        let id2 = UUID()
        var queue = TrainingReviewQueue(
            queue: [id1, id2],
            currentIndex: 1,
            currentTrainingId: id2,
            knownIds: [id1, id2],
            cycleRound: 2
        )
        var rng = SeededRNG(seed: 19)

        queue.reconcile(eligibleIds: [], using: &rng)

        XCTAssertTrue(queue.queue.isEmpty)
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertNil(queue.currentTrainingId)
        XCTAssertTrue(queue.knownIds.isEmpty)
        XCTAssertEqual(queue.cycleRound, 2)
    }

    func testReUnlockedItemIsAddedToTailAfterCurrent() throws {
        let id1 = UUID()
        let id2 = UUID()
        let premiumId = UUID()
        var queue = TrainingReviewQueue(
            queue: [id1, id2, premiumId],
            currentIndex: 0,
            currentTrainingId: id1,
            knownIds: [id1, id2, premiumId],
            cycleRound: 1
        )
        var rng = SeededRNG(seed: 88)

        // 一度ロックされるとキュー・knownIds から外れる
        queue.reconcile(eligibleIds: [id1, id2], using: &rng)
        XCTAssertEqual(queue.queue, [id1, id2])
        XCTAssertEqual(queue.knownIds, Set([id1, id2]))
        XCTAssertEqual(try XCTUnwrap(queue.currentTrainingId), id1)

        // 再課金で対象に戻ると、現在の項目を維持したまま末尾にシャッフル追加される
        queue.reconcile(eligibleIds: [id1, id2, premiumId], using: &rng)
        XCTAssertEqual(queue.queue.first, id1)
        XCTAssertEqual(Set(queue.queue.dropFirst()), Set([id2, premiumId]))
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertEqual(try XCTUnwrap(queue.currentTrainingId), id1)
        XCTAssertEqual(queue.knownIds, Set([id1, id2, premiumId]))
    }

    func testAdvanceHandlesCorruptedIndexWithoutCrashing() throws {
        let id1 = UUID()
        let id2 = UUID()
        let id3 = UUID()
        var rng = SeededRNG(seed: 64)

        // 負の currentIndex かつ currentTrainingId 欠落でも安全に先頭次要素へ進む
        var negativeQueue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: -5,
            currentTrainingId: nil,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        negativeQueue.advance(using: &rng)
        XCTAssertEqual(negativeQueue.currentIndex, 1)
        XCTAssertEqual(try XCTUnwrap(negativeQueue.currentTrainingId), id2)

        // 範囲外 (Int.max) の currentIndex でもオーバーフロー・クラッシュせず新ラウンドへ進む
        var overflowQueue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: Int.max,
            currentTrainingId: nil,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        overflowQueue.advance(using: &rng)
        XCTAssertEqual(overflowQueue.currentIndex, 0)
        XCTAssertEqual(overflowQueue.cycleRound, 2)
        XCTAssertNotNil(overflowQueue.currentTrainingId)

        // currentTrainingId と currentIndex がずれていても currentTrainingId 基準で次へ進む
        var mismatchedQueue = TrainingReviewQueue(
            queue: [id1, id2, id3],
            currentIndex: -1,
            currentTrainingId: id2,
            knownIds: [id1, id2, id3],
            cycleRound: 1
        )
        mismatchedQueue.advance(using: &rng)
        XCTAssertEqual(mismatchedQueue.currentIndex, 2)
        XCTAssertEqual(try XCTUnwrap(mismatchedQueue.currentTrainingId), id3)
    }

    func testSingleItemQueueWorksCleanly() {
        let id1 = UUID()
        var queue = TrainingReviewQueue()
        var rng = SeededRNG(seed: 1)

        queue.reconcile(eligibleIds: [id1], using: &rng)
        XCTAssertEqual(queue.queue, [id1])
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertEqual(queue.currentTrainingId, id1)
        XCTAssertEqual(queue.cycleRound, 1)

        queue.advance(using: &rng)
        XCTAssertEqual(queue.queue, [id1])
        XCTAssertEqual(queue.currentIndex, 0)
        XCTAssertEqual(queue.currentTrainingId, id1)
        XCTAssertEqual(queue.cycleRound, 2)
    }

    func testStoreRoundTripAndUserSeparation() throws {
        let store = TrainingReviewStore(baseDirectoryURL: tempDir)
        let userA = UUID()
        let userB = UUID()
        let itemA1 = UUID()
        let itemA2 = UUID()
        let itemB1 = UUID()

        let queueA = TrainingReviewQueue(
            queue: [itemA1, itemA2],
            currentIndex: 1,
            currentTrainingId: itemA2,
            knownIds: [itemA1, itemA2],
            cycleRound: 3
        )
        let queueB = TrainingReviewQueue(
            queue: [itemB1],
            currentIndex: 0,
            currentTrainingId: itemB1,
            knownIds: [itemB1],
            cycleRound: 1
        )

        store.save(queueA, userId: userA)
        store.save(queueB, userId: userB)

        XCTAssertEqual(store.load(userId: userA), queueA)
        XCTAssertEqual(store.load(userId: userB), queueB)
        XCTAssertEqual(store.load(userId: UUID()), TrainingReviewQueue())

        // 破損データでもクラッシュせず空キューにフォールバックする
        try Data("invalid json".utf8).write(to: store.fileURL(for: userA))
        XCTAssertEqual(store.load(userId: userA), TrainingReviewQueue())
    }

    private func makeCategory(id: UUID, isFree: Bool) -> TrainingCategoryRow {
        TrainingCategoryRow(
            id: id,
            slug: id.uuidString,
            titleJa: "カテゴリ",
            titleEn: "Category",
            descriptionJa: "",
            descriptionEn: "",
            sortOrder: 0,
            isFree: isFree,
            isActive: true
        )
    }

    private func makeTraining(id: UUID, categoryId: UUID) -> TrainingRow {
        TrainingRow(
            id: id,
            categoryId: categoryId,
            slug: id.uuidString,
            titleJa: "トレーニング",
            titleEn: "Training",
            sortOrder: 0,
            kind: .noteReading,
            clefMode: .instrument,
            useKeySignature: false,
            playRootOnCorrect: false,
            bgmUrl: "",
            config: TrainingConfig(clef: "treble", includeAccidentals: false),
            isActive: true
        )
    }
}
