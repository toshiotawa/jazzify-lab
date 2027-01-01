import XCTest
@testable import Jazzify

final class PhrasePracticeTests: XCTestCase {
    func testStorageAndLaps() {
        var settings = PhrasePractice(keys: Set(0...11), laps: 3)
        XCTAssertEqual(settings.storageIndices, [0,11,10,9,8,7,6,5,4,3,2,1])
        XCTAssertEqual(settings.next(after: 11, lap: 2), 0)
        XCTAssertNil(settings.next(after: 11, lap: 3))
        settings.laps = 0
        XCTAssertEqual(settings.next(after: 11, lap: 999), 0)
        settings.keys.remove(0)
        XCTAssertEqual(settings.storageIndices.first, 11)
        XCTAssertEqual(settings.storageIndices.last, 1)
        settings.laps = 1
        settings.keys = Set(1..<12)
        XCTAssertEqual(settings.storageIndices, [11,10,9,8,7,6,5,4,3,2,1])
        XCTAssertEqual(PhrasePractice.names[1], "D♭")
        XCTAssertNil(settings.next(after: 10, lap: 1))
        XCTAssertEqual(PhrasePractice.tempos, [120, 160, 200, 240])
    }

    func testResponseAndWeightedScore() {
        XCTAssertFalse(PhrasePractice.inResponse(measure: 2, measures: 4))
        XCTAssertTrue(PhrasePractice.inResponse(measure: 3, measures: 4))
        var score = PhraseScore()
        XCTAssertNil(score.percent)
        score.add(hits: 8, misses: 0)
        XCTAssertEqual(score.percent, 100)
        score = PhraseScore()
        score.add(hits: 0, misses: 8)
        XCTAssertEqual(score.percent, 0)
        score = PhraseScore()
        score.add(hits: 2, misses: 0)
        score.add(hits: 0, misses: 6)
        XCTAssertEqual(score.percent, 25)
        XCTAssertEqual(score.rank, "D")
        XCTAssertEqual(PhraseResultCopy.scoreRank(100), "S")
        XCTAssertEqual(PhraseResultCopy.scoreRank(80), "A")
        XCTAssertEqual(PhraseResultCopy.scoreRank(0), "E")
        XCTAssertEqual(PhraseResultCopy.resultHeadline(100), "S")
        XCTAssertEqual(PhraseHighScore.from(score)?.rank, "D")
        var combined = PhraseScore()
        combined.add(hits: 2, misses: 2)
        combined.add(score)
        XCTAssertEqual(combined.hits, 4)
        XCTAssertEqual(combined.judged, 12)
        combined = PhraseScore()
        XCTAssertNil(combined.percent)
        XCTAssertEqual(PhraseOfferRegion.fromStorefront(nil), .unknown)
        XCTAssertEqual(PhraseOfferRegion.fromStorefront("JPN"), .japan)
        XCTAssertEqual(PhraseOfferRegion.fromStorefront("USA"), .overseas)
        XCTAssertTrue(PhraseShell.showsLessonIntro(region: .japan, locale: .ja))
        XCTAssertFalse(PhraseShell.showsLessonIntro(region: .japan, locale: .en))
        XCTAssertFalse(PhraseShell.showsLessonIntro(region: .overseas, locale: .ja))
        XCTAssertTrue(PhraseShell.prefersLessonHome(region: .japan, locale: .ja))
        XCTAssertFalse(PhraseShell.prefersLessonHome(region: .japan, locale: .en))
        XCTAssertFalse(PhraseShell.prefersLessonHome(region: .overseas, locale: .ja))
        XCTAssertTrue(PhraseShell.prefersLessonHome(region: .unknown, locale: .ja))
        XCTAssertFalse(PhraseShell.prefersLessonHome(region: .unknown, locale: .en))
        XCTAssertTrue(PhraseShell.showsLessonTab(region: .japan, locale: .ja, hasLessonAccess: false))
        XCTAssertFalse(PhraseShell.showsLessonTab(region: .japan, locale: .en, hasLessonAccess: false))
        XCTAssertTrue(PhraseShell.showsLessonTab(region: .overseas, locale: .en, hasLessonAccess: true))
    }

    func testGuestDefaultsToLibraryTabAndSignedInJapaneseKeepsLessonHome() {
        XCTAssertEqual(PhraseShell.defaultGuestTab(region: .japan, locale: .ja), .library)
        XCTAssertEqual(PhraseShell.defaultGuestTab(region: .japan, locale: .en), .library)
        XCTAssertEqual(PhraseShell.defaultGuestTab(region: .overseas, locale: .en), .library)
        XCTAssertEqual(PhraseShell.defaultGuestTab(region: .unknown, locale: .ja), .library)
        XCTAssertTrue(PhraseShell.prefersLessonHome(region: .japan, locale: .ja))
    }

    func testSalesPlanProductIDsByRegionAndLocale() {
        XCTAssertEqual(SalesPlan.productIDs(for: .japan, locale: .ja), [Config.iapCoachingProductID])
        XCTAssertEqual(SalesPlan.defaultProductID(for: .japan, locale: .ja), Config.iapCoachingProductID)
        XCTAssertFalse(SalesPlan.isRegionLanguageUnavailable(region: .japan, locale: .ja))

        for locale in AppLocale.publishedCases where locale != .ja {
            XCTAssertEqual(SalesPlan.productIDs(for: .japan, locale: locale), [])
            XCTAssertNil(SalesPlan.defaultProductID(for: .japan, locale: locale))
            XCTAssertTrue(SalesPlan.isRegionLanguageUnavailable(region: .japan, locale: locale))
        }

        for locale in [AppLocale.en, .ja] {
            XCTAssertEqual(
                SalesPlan.productIDs(for: .overseas, locale: locale),
                [Config.iapYearlyProductID, Config.iapProductID]
            )
            XCTAssertEqual(SalesPlan.defaultProductID(for: .overseas, locale: locale), Config.iapYearlyProductID)
            XCTAssertFalse(SalesPlan.isRegionLanguageUnavailable(region: .overseas, locale: locale))
        }

        for locale in [AppLocale.ja, .en] {
            XCTAssertEqual(SalesPlan.productIDs(for: .unknown, locale: locale), [])
            XCTAssertNil(SalesPlan.defaultProductID(for: .unknown, locale: locale))
            XCTAssertFalse(SalesPlan.isRegionLanguageUnavailable(region: .unknown, locale: locale))
        }
    }

    func testYearlyDiscountPercentAndMonthlyEquivalent() throws {
        let monthly = try XCTUnwrap(Decimal(string: "12.99"))
        let yearly = try XCTUnwrap(Decimal(string: "99.99"))
        XCTAssertEqual(SalesPlan.yearlyDiscountPercent(monthlyPrice: monthly, yearlyPrice: yearly), 36)

        XCTAssertNil(SalesPlan.yearlyDiscountPercent(monthlyPrice: monthly, yearlyPrice: monthly * 12))
        XCTAssertNil(SalesPlan.yearlyDiscountPercent(monthlyPrice: monthly, yearlyPrice: monthly * 13))
        XCTAssertNil(SalesPlan.yearlyDiscountPercent(monthlyPrice: monthly, yearlyPrice: 0))
        XCTAssertNil(SalesPlan.yearlyDiscountPercent(monthlyPrice: 0, yearlyPrice: yearly))

        XCTAssertEqual(SalesPlan.yearlyMonthlyEquivalentPrice(yearlyPrice: yearly), yearly / 12)
        XCTAssertNil(SalesPlan.yearlyMonthlyEquivalentPrice(yearlyPrice: 0))
        XCTAssertNil(SalesPlan.yearlyMonthlyEquivalentPrice(yearlyPrice: -1))
    }

    func testPlansOfferRequiresKnownRegionAndSignedInUserWithoutContract() {
        func billing(
            _ state: EntitlementState,
            provider: BillingProvider = .apple,
            coaching: CoachingBillingStatus? = nil
        ) -> BillingStatusResponse {
            BillingStatusResponse(
                provider: provider, status: .expired, entitlementState: state, planCode: "",
                trialUsed: false, currentPeriodEndsAt: nil, coachingSubscription: coaching
            )
        }
        func offers(
            _ billing: BillingStatusResponse?,
            signedIn: Bool = true,
            failed: Bool = false,
            region: PhraseOfferRegion = .overseas,
            locale: AppLocale = .ja
        ) -> Bool {
            SalesPlan.offersPlans(
                signedIn: signedIn, billing: billing, billingLoadFailed: failed, region: region, locale: locale
            )
        }
        let lesson = CoachingBillingStatus(
            provider: .apple, status: .active, entitlementState: .active,
            currentPeriodEndsAt: nil, pendingCancelEffectiveAt: nil
        )

        XCTAssertTrue(offers(billing(.expired)))
        XCTAssertFalse(offers(billing(.expired), signedIn: false))
        XCTAssertFalse(offers(billing(.expired), failed: true))
        XCTAssertFalse(offers(nil))
        XCTAssertTrue(offers(billing(.expired), region: .japan))
        XCTAssertFalse(offers(billing(.expired), signedIn: false, region: .japan))
        XCTAssertFalse(offers(billing(.expired, coaching: lesson), region: .japan))
        XCTAssertFalse(offers(billing(.expired), region: .unknown))
        XCTAssertFalse(offers(billing(.expired), region: .japan, locale: .en))
        XCTAssertFalse(offers(billing(.expired), region: .japan, locale: .de))
        XCTAssertTrue(offers(billing(.expired), region: .japan, locale: .ja))
        XCTAssertTrue(offers(billing(.expired), region: .overseas, locale: .en))
        XCTAssertFalse(offers(billing(.active)))
        XCTAssertFalse(offers(billing(.paymentIssueNoAccess)))
        XCTAssertFalse(offers(billing(.expired, coaching: lesson)))
    }

    @MainActor
    func testPauseDuringJudgmentGraceSettlesOnceAndKeepsNextKey() {
        let stageId = UUID()
        let phraseId = UUID()
        let stage = EarTrainingStageDetail(
            id: stageId,
            slug: "library-pause",
            title: "Library Pause",
            titleEn: nil,
            description: nil,
            descriptionEn: nil,
            bpm: 160,
            beatsPerMeasure: 4,
            beatType: 4,
            loopMeasures: 4,
            maxLoopsPerPhrase: 1,
            countInBeats: 0,
            timeLimitSec: 120,
            playerHp: 100,
            enemyHp: 100,
            perCorrectNoteDamage: 10,
            goodCompletionDamage: 20,
            greatCompletionDamage: 30,
            perfectCompletionDamage: 40,
            missDamage: 5,
            failDamage: 10,
            perfectMaxMisses: 0,
            greatMaxMisses: 2,
            backgroundTheme: nil,
            isActive: true,
            mode: .chordOSMD,
            keyFifths: 0,
            phrases: nil,
            chordVoicingSelfPaced: nil,
            quizDurationSeconds: nil,
            quizQuestionOrder: nil,
            quizShowNotationInBattle: nil,
            hideChordNamesInBattle: nil,
            quizRequiredCorrectCount: nil,
            showKeyboardHintsInBattle: nil,
            chordQuizItems: nil,
            chordVoicingCompositePhrase: nil,
            compositePhraseBootstrap: nil,
            phrasePairAdlibBootstrap: nil
        )
        let phrase = EarTrainingPhraseDetail(
            id: phraseId,
            stageId: stageId,
            orderIndex: 0,
            keyFifths: nil,
            title: nil,
            titleEn: nil,
            musicXmlUrl: nil,
            midiUrl: nil,
            audioUrl: "https://example.com/a.mp3",
            loopDurationSec: 4,
            audioDurationSec: 4,
            noteCount: 1,
            audioAnchorMs: nil,
            notes: nil,
            chords: nil,
            demoLoops: nil
        )
        let controller = EarTrainingChordOSMDBattleController(
            stage: stage,
            phrases: [phrase, phrase],
            lessonContext: nil,
            isEnglishCopy: false,
            enemyId: "library",
            enemyName: "library",
            audio: EarTrainingAudio(),
            initialPracticeMode: true,
            onExit: {}
        )
        controller.library = PhraseLibraryRun(
            phrase: .first,
            settings: PhrasePractice(),
            phrases: [phrase, phrase],
            onResult: { _, _ in }
        )
        controller.prepareLibraryJudgmentPauseForTesting(hits: 6, misses: 2, nextIndex: 1)
        controller.pauseLibrary()
        let paused = controller.libraryPauseResultForTesting
        XCTAssertEqual(paused.hits, 6)
        XCTAssertEqual(paused.judged, 8)
        XCTAssertEqual(paused.phraseIndex, 1)
        XCTAssertTrue(paused.canResume)
        controller.pauseLibrary()
        XCTAssertEqual(controller.libraryPauseResultForTesting.judged, 8)
    }

    func testProgressSettlesOnceAndAdvancesLapAtFirstKey() {
        var progress = PhraseLibraryProgress()
        progress.settle(hits: 6, misses: 2, nextIndex: 1)
        XCTAssertEqual(progress.lap, 1)
        progress.settle(hits: 8, misses: 0, nextIndex: 0)
        XCTAssertEqual(progress.lap, 2)
        progress.settle(hits: 1, misses: 7, nextIndex: nil)
        XCTAssertEqual(progress.lap, 2)
        XCTAssertEqual(progress.score.hits, 15)
        XCTAssertEqual(progress.score.judged, 24)
    }

    func testHighScoresAreSeparatedByAccount() {
        let phrase = "test-" + UUID().uuidString
        let first = UUID()
        let second = UUID()
        defer {
            UserDefaults.standard.removeObject(forKey: PhraseHighScoreStore.pendingKey(first))
            for user in [nil, first] as [UUID?] {
                UserDefaults.standard.removeObject(forKey: PhraseHighScoreStore.key(phrase, userId: user))
            }
        }
        var score = PhraseScore()
        score.add(hits: 8, misses: 0)
        PhraseHighScoreStore.record(phrase, score, userId: first)
        XCTAssertEqual(PhraseHighScoreStore.read(phrase, userId: first)?.correct, 8)
        XCTAssertNil(PhraseHighScoreStore.read(phrase, userId: second))
        XCTAssertNil(PhraseHighScoreStore.read(phrase, userId: nil))
    }

    func testPendingBestSurvivesOlderAcknowledgement() throws {
        let owner = UUID()
        let phrase = "01"
        defer {
            UserDefaults.standard.removeObject(forKey: PhraseHighScoreStore.key(phrase, userId: owner))
            UserDefaults.standard.removeObject(forKey: PhraseHighScoreStore.pendingKey(owner))
        }
        var score = PhraseScore()
        score.add(hits: 8, misses: 2)
        PhraseHighScoreStore.record(phrase, score, userId: owner)
        let sent = try XCTUnwrap(PhraseHighScoreStore.read(phrase, userId: owner))
        var newer = PhraseScore()
        newer.add(hits: 8, misses: 1)
        PhraseHighScoreStore.record(phrase, newer, userId: owner)
        PhraseHighScoreStore.record(phrase, score, userId: owner)
        let receipt = Data(#"[{"best_correct":8,"best_rank":"A"}]"#.utf8)
        PhraseHighScoreStore.acknowledge(phrase, sent: sent, userId: owner, response: receipt)
        XCTAssertEqual(PhraseHighScoreStore.pending(owner), [phrase])
        XCTAssertTrue(PhraseHighScoreStore.pending(UUID()).isEmpty)
        let best = try XCTUnwrap(PhraseHighScoreStore.read(phrase, userId: owner))
        XCTAssertEqual(best.percent, 89)
        for invalid in ["", "[]", #"[{"best_correct":7,"best_rank":"A"}]"#,
                        #"[{"best_correct":8,"best_rank":null}]"#] {
            PhraseHighScoreStore.acknowledge(phrase, sent: best, userId: owner, response: Data(invalid.utf8))
            XCTAssertEqual(PhraseHighScoreStore.pending(owner), [phrase])
        }
        PhraseHighScoreStore.acknowledge(phrase, sent: best, userId: owner, response: receipt)
        XCTAssertTrue(PhraseHighScoreStore.pending(owner).isEmpty)
    }

    func testMergeRecoversLocalScoresAndAcceptsMoreHitsAtLowerAccuracy() throws {
        let owner = UUID()
        let queue = PhraseHighScoreStore.pendingKey(owner)
        let defaults = UserDefaults.standard
        defer {
            for phrase in ["01", "02"] {
                defaults.removeObject(forKey: PhraseHighScoreStore.key(phrase, userId: owner))
            }
            defaults.removeObject(forKey: queue)
            defaults.removeObject(forKey: queue + ".migrated")
        }
        let local = PhraseHighScore(correct: 8, judged: 8, percent: 100, rank: "S")
        for phrase in ["01", "02"] {
            defaults.set(try JSONEncoder().encode(local), forKey: PhraseHighScoreStore.key(phrase, userId: owner))
        }
        let remote = PhraseHighScore(correct: 9, judged: 12, percent: 75, rank: "B")
        PhraseHighScoreStore.merge(["02": remote], userId: owner)
        XCTAssertEqual(PhraseHighScoreStore.pending(owner), ["01"])
        XCTAssertEqual(PhraseHighScoreStore.read("02", userId: owner), remote)
        PhraseHighScoreStore.merge(["01": local], userId: owner)
        XCTAssertTrue(PhraseHighScoreStore.pending(owner).isEmpty)
    }

    func testLink() throws {
        XCTAssertEqual(LibraryPhrase(url: try XCTUnwrap(URL(string: "jazzify://phrases/02"))), .second)
        XCTAssertNil(LibraryPhrase(url: try XCTUnwrap(URL(string: "jazzify://other/01"))))
        let all = try XCTUnwrap(LibraryPhrase(rawValue: "05-major-7th-all"))
        XCTAssertTrue(all.isAll)
        XCTAssertEqual(all.category, "05-major-7th")
        XCTAssertEqual(all.title, "All")
        XCTAssertTrue(all.requiresSubscription)
        XCTAssertNil(LibraryPhrase(rawValue: "13-unknown-all"))
        XCTAssertNotNil(LibraryPhrase(rawValue: "21-sample-p01"))
        XCTAssertNil(LibraryPhrase(rawValue: "22-unknown-p01"))
        XCTAssertFalse(PhrasePractice.inResponse(measure: 5, measures: 64, sectionMeasures: 4))
        XCTAssertFalse(PhrasePractice.inResponse(measure: 6, measures: 64, sectionMeasures: 4))
        XCTAssertTrue(PhrasePractice.inResponse(measure: 7, measures: 64, sectionMeasures: 4))
        XCTAssertTrue(PhrasePractice.inResponse(measure: 8, measures: 64, sectionMeasures: 4))
        XCTAssertFalse(PhrasePractice.inResponse(measure: 9, measures: 90, sectionMeasures: 6))
        XCTAssertTrue(PhrasePractice.inResponse(measure: 10, measures: 90, sectionMeasures: 6))
    }

    func testFiniteLibraryCombatHpKeepsBothSidesAtLeastOne() {
        XCTAssertEqual(PhrasePractice.combatMaxHp(questionCount: 8, laps: 1), 9)
        XCTAssertEqual(PhrasePractice.combatMaxHp(questionCount: 8, laps: 2), 17)
        XCTAssertNil(PhrasePractice.combatMaxHp(questionCount: 8, laps: 0))
        XCTAssertNil(PhrasePractice.combatMaxHp(questionCount: nil, laps: 1))
        XCTAssertNil(PhrasePractice.combatMaxHp(questionCount: 0, laps: 1))
        XCTAssertEqual(PhrasePractice.combatHp(maxHp: 9, damageTaken: 8), 1)

        let perfect = PhrasePractice.combatHpFromGrade(
            maxHp: 9, settledHits: 0, settledJudged: 0, currentHits: 8, currentJudged: 8
        )
        XCTAssertEqual(perfect?.playerHp, 9)
        XCTAssertEqual(perfect?.enemyHp, 1)

        let missed = PhrasePractice.combatHpFromGrade(
            maxHp: 9, settledHits: 0, settledJudged: 0, currentHits: 0, currentJudged: 8
        )
        XCTAssertEqual(missed?.playerHp, 1)
        XCTAssertEqual(missed?.enemyHp, 9)

        let midRun = PhrasePractice.combatHpFromGrade(
            maxHp: 17, settledHits: 6, settledJudged: 8, currentHits: 2, currentJudged: 4
        )
        XCTAssertEqual(midRun?.playerHp, 13)
        XCTAssertEqual(midRun?.enemyHp, 9)
        XCTAssertNil(PhrasePractice.combatHpFromGrade(
            maxHp: nil, settledHits: 1, settledJudged: 1, currentHits: 0, currentJudged: 0
        ))
    }

    func testSettlingAKeyThenClearingRuntimeDoesNotDoubleCountHp() {
        let beforeSettle = PhrasePractice.combatHpFromGrade(
            maxHp: 9, settledHits: 0, settledJudged: 0, currentHits: 3, currentJudged: 4
        )
        let afterSettle = PhrasePractice.combatHpFromGrade(
            maxHp: 9, settledHits: 3, settledJudged: 4, currentHits: 0, currentJudged: 0
        )
        XCTAssertEqual(beforeSettle?.playerHp, afterSettle?.playerHp)
        XCTAssertEqual(beforeSettle?.enemyHp, afterSettle?.enemyHp)

        let retriedKey = PhrasePractice.combatHpFromGrade(
            maxHp: 9, settledHits: 3, settledJudged: 4, currentHits: 0, currentJudged: 0
        )
        XCTAssertEqual(retriedKey?.playerHp, 8)
        XCTAssertEqual(retriedKey?.enemyHp, 6)
    }
}
