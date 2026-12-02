import XCTest
@testable import Jazzify

final class EarTrainingOsmdCombatStatsTests: XCTestCase {
    func testEnemyMaxHpIsTargetCountTimes100() {
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 10), 1000)
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 0), 0)
    }

    func testHpPassesScalesEnemyHpForNullOneTwoAndThree() {
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 12, hpPasses: nil), 1200)
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 12, hpPasses: 1), 600)
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 12, hpPasses: 2), 1200)
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 12, hpPasses: 3), 1800)
        XCTAssertEqual(EarTrainingOsmdCombatStats.enemyMaxHp(targetCountPerLoop: 12, hpPasses: 0), 1200)
    }

    func testRollHitDamageWithinRange() {
        for _ in 0..<200 {
            let damage = EarTrainingOsmdCombatStats.rollHitDamage()
            XCTAssertGreaterThanOrEqual(damage, EarTrainingOsmdCombatStats.hitDamageMin)
            XCTAssertLessThanOrEqual(damage, EarTrainingOsmdCombatStats.hitDamageMax)
        }
    }
}
