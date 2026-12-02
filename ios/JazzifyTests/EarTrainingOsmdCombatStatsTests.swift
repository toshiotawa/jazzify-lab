import XCTest
@testable import Jazzify

final class EarTrainingOsmdCombatStatsTests: XCTestCase {
    func testEnemyMaxHpIsTargetCountTimes100() {
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 10), 1000)
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 0), 0)
    }

    func testSinglePassScalesHpToOneLoopAndClearsOnlyAtTheEnd() {
        XCTAssertEqual(
            EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 12, clearMode: .singlePass),
            600
        )
        XCTAssertEqual(
            EarTrainingOsmdCombatStats.nextEnemyHpAfterHit(current: 40, damage: 60, clearMode: .hp),
            0
        )
        XCTAssertEqual(
            EarTrainingOsmdCombatStats.nextEnemyHpAfterHit(current: 40, damage: 60, clearMode: .singlePass),
            1
        )
        XCTAssertTrue(EarTrainingOsmdCombatStats.shouldClearOnPhraseEnd(
            clearMode: .singlePass,
            phraseIndex: 1,
            totalPhrases: 2,
            practiceMode: false,
            hasTutorial: false,
            playerHp: 50
        ))
        XCTAssertFalse(EarTrainingOsmdCombatStats.shouldClearOnPhraseEnd(
            clearMode: .hp,
            phraseIndex: 1,
            totalPhrases: 2,
            practiceMode: false,
            hasTutorial: false,
            playerHp: 50
        ))
        XCTAssertFalse(EarTrainingOsmdCombatStats.shouldClearOnPhraseEnd(
            clearMode: .singlePass,
            phraseIndex: 0,
            totalPhrases: 2,
            practiceMode: false,
            hasTutorial: false,
            playerHp: 0
        ))
    }

    func testRollHitDamageWithinRange() {
        for _ in 0..<200 {
            let damage = EarTrainingOsmdCombatStats.rollHitDamage()
            XCTAssertGreaterThanOrEqual(damage, EarTrainingOsmdCombatStats.hitDamageMin)
            XCTAssertLessThanOrEqual(damage, EarTrainingOsmdCombatStats.hitDamageMax)
        }
    }
}
