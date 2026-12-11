import XCTest

final class PR5DefenseWeakReviewUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    // MARK: - Helpers

    private func launchHarness(_ mode: String, extraArgs: [String] = []) -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-UITestHarness", mode] + extraArgs
        app.launch()
        return app
    }

    private func attachScreenshot(_ app: XCUIApplication, name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func readState(_ app: XCUIApplication) -> [String: String] {
        let stateElement = app.staticTexts["qa.state"]
        guard stateElement.exists else { return [:] }
        let raw = stateElement.label.isEmpty ? (stateElement.value as? String ?? "") : stateElement.label
        var parsed: [String: String] = [:]
        for token in raw.split(separator: " ") {
            let parts = token.split(separator: "=", maxSplits: 1)
            if parts.count == 2 {
                parsed[String(parts[0])] = String(parts[1])
            }
        }
        return parsed
    }

    private func parseRecordCounts(_ raw: String?) -> [String: Int] {
        guard let raw, raw != "none", !raw.isEmpty else { return [:] }
        var out: [String: Int] = [:]
        for pair in raw.split(separator: ",") {
            let parts = pair.split(separator: ":", maxSplits: 1)
            if parts.count == 2, let count = Int(parts[1]) {
                out[String(parts[0])] = count
            }
        }
        return out
    }

    @discardableResult
    private func waitForState(
        _ app: XCUIApplication,
        timeout: TimeInterval = 12,
        description: String,
        predicate: @escaping ([String: String]) -> Bool
    ) -> [String: String] {
        let deadline = Date().addingTimeInterval(timeout)
        var lastState: [String: String] = [:]
        while Date() < deadline {
            lastState = readState(app)
            if !lastState.isEmpty, predicate(lastState) {
                return lastState
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.15))
        }
        XCTFail("Timed out waiting for state (\(description)). Last state: \(lastState)")
        return lastState
    }

    private func waitAndTap(_ element: XCUIElement, timeout: TimeInterval = 8, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertTrue(element.waitForExistence(timeout: timeout), "Missing element: \(element)", file: file, line: line)
        element.tap()
    }

    private func overlayContainer(_ identifier: String, in app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any).matching(identifier: identifier).firstMatch
    }

    private func overlayButton(_ label: String, inContainer identifier: String, app: XCUIApplication) -> XCUIElement {
        app.descendants(matching: .any)
            .matching(identifier: identifier)
            .buttons[label]
            .firstMatch
    }

    @discardableResult
    private func waitUntilHittable(_ element: XCUIElement, timeout: TimeInterval = 6) -> Bool {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            if element.exists && element.isHittable {
                return true
            }
            RunLoop.current.run(until: Date().addingTimeInterval(0.1))
        }
        return element.exists && element.isHittable
    }

    private func assertRotatedLandscapeText(
        _ element: XCUIElement,
        in app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let windowFrame = app.windows.firstMatch.frame
        XCTAssertTrue(element.exists, "Expected text to exist: \(element)", file: file, line: line)
        XCTAssertTrue(
            windowFrame.insetBy(dx: -1, dy: -1).contains(element.frame),
            "Text \(element.frame) must be within window \(windowFrame)",
            file: file,
            line: line
        )
        if windowFrame.height > windowFrame.width && windowFrame.width < 600 {
            XCTAssertGreaterThan(
                element.frame.height,
                element.frame.width,
                "Text should be rendered in landscape (90° rotated on iPhone): \(element.frame)",
                file: file,
                line: line
            )
        }
    }

    /// 短いラベル（音名など）は回転後もほぼ正方形になるため、縦横比ではなく存在＋ウィンドウ内包含のみ検証する。
    private func assertVisibleText(
        _ element: XCUIElement,
        in app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let windowFrame = app.windows.firstMatch.frame
        XCTAssertTrue(element.exists, "Expected text to exist: \(element)", file: file, line: line)
        XCTAssertTrue(
            windowFrame.insetBy(dx: -1, dy: -1).contains(element.frame),
            "Text \(element.frame) must be within window \(windowFrame)",
            file: file,
            line: line
        )
    }

    /// 表示順（上から下）を検証する。iPhone の横向き回転表示では画面座標の X 軸、それ以外は Y 軸で並ぶ。
    private func assertDisplayOrder(
        _ elements: [XCUIElement],
        in app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let windowFrame = app.windows.firstMatch.frame
        let rotated = windowFrame.height > windowFrame.width && windowFrame.width < 600
        let positions = elements.map { rotated ? $0.frame.midX : $0.frame.midY }
        guard positions.count >= 2 else { return }
        let increasing = zip(positions, positions.dropFirst()).allSatisfy { $0 < $1 }
        let decreasing = zip(positions, positions.dropFirst()).allSatisfy { $0 > $1 }
        if rotated {
            XCTAssertTrue(increasing || decreasing, "Rotated items must be in a consistent order: \(positions)", file: file, line: line)
        } else {
            XCTAssertTrue(increasing, "Items must be ordered top-to-bottom: \(positions)", file: file, line: line)
        }
    }

    private func assertRotatedLandscapeButton(
        _ element: XCUIElement,
        in app: XCUIApplication,
        file: StaticString = #filePath,
        line: UInt = #line
    ) {
        let windowFrame = app.windows.firstMatch.frame
        XCTAssertTrue(waitUntilHittable(element, timeout: 4), "Expected button to exist and be hittable: \(element)", file: file, line: line)
        XCTAssertTrue(element.exists, "Expected button to exist: \(element)", file: file, line: line)
        XCTAssertTrue(element.isHittable, "Expected button to be hittable: \(element)", file: file, line: line)
        XCTAssertTrue(
            windowFrame.insetBy(dx: -1, dy: -1).contains(element.frame),
            "Button \(element.frame) must be within window \(windowFrame)",
            file: file,
            line: line
        )
        if windowFrame.height > windowFrame.width && windowFrame.width < 600 {
            XCTAssertGreaterThan(
                element.frame.height,
                element.frame.width,
                "Button should be rendered in landscape (90° rotated on iPhone): \(element.frame)",
                file: file,
                line: line
            )
        }
    }

    private let weakReplayLabel = "苦手なフレーズだけ再プレイ（3件）"

    private func waitForInitialResult(_ app: XCUIApplication, expectedResult: String) -> [String: String] {
        waitForState(app, timeout: 20, description: "defense result with seeded weak phrases (\(expectedResult))") {
            let counts = self.parseRecordCounts($0["recordCounts"])
            return $0["hasSummary"] == "true"
                && $0["result"] == expectedResult
                && counts["recordDefensePhraseLoopLogs"] == 1
        }
    }

    private func assertWeakPhraseList(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        assertRotatedLandscapeText(app.staticTexts["苦手なフレーズ（3周以上）"], in: app, file: file, line: line)
        assertRotatedLandscapeText(app.staticTexts["QA Phrase 3"], in: app, file: file, line: line)
        assertRotatedLandscapeText(app.staticTexts["QA Phrase 2"], in: app, file: file, line: line)
        assertRotatedLandscapeText(app.staticTexts["QA Phrase 4"], in: app, file: file, line: line)
        assertVisibleText(app.staticTexts["5周"], in: app, file: file, line: line)
        assertVisibleText(app.staticTexts["3周"].firstMatch, in: app, file: file, line: line)
        XCTAssertEqual(app.staticTexts.matching(identifier: "3周").count, 2, file: file, line: line)
        XCTAssertFalse(app.staticTexts["QA Phrase 1"].exists, file: file, line: line)
        XCTAssertFalse(app.staticTexts["2周"].exists, file: file, line: line)
        assertDisplayOrder(
            [app.staticTexts["QA Phrase 3"], app.staticTexts["QA Phrase 2"], app.staticTexts["QA Phrase 4"]],
            in: app,
            file: file,
            line: line
        )
    }

    // MARK: - 1. Clear result: weak phrases sorted & all 4 buttons hittable in landscape

    func testDefenseClearResultShowsWeakPhrasesSortedAndAllButtonsHittableInLandscape() {
        let app = launchHarness(
            "defenseWeak",
            extraArgs: ["-UITestDefenseWeakSeed", "-UITestAutoClear", "-UITestDefenseNextStep", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 20))

        let finished = waitForInitialResult(app, expectedResult: "clear")
        XCTAssertEqual(finished["weakPhraseCount"], "3")
        XCTAssertEqual(finished["phraseLoopLogsCount"], "4")
        XCTAssertEqual(finished["sentPhraseLoopLogsCount"], "4")

        assertWeakPhraseList(app)

        for label in [weakReplayLabel, "次のステージ", "もう一度", "マップに戻る"] {
            assertRotatedLandscapeButton(overlayButton(label, inContainer: "qa.defenseResultOverlay", app: app), in: app)
        }
        attachScreenshot(app, name: "pr5-01-defense-clear-result-weak-phrases")
    }

    // MARK: - 2. Game over result also shows weak phrases and persists loop logs once

    func testDefenseGameOverResultShowsWeakPhrasesAndPersistsLoopLogs() {
        let app = launchHarness(
            "defenseWeak",
            extraArgs: ["-UITestDefenseWeakSeed", "-UITestAutoGameOver", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 20))

        let finished = waitForInitialResult(app, expectedResult: "gameOver")
        XCTAssertEqual(finished["weakPhraseCount"], "3")
        XCTAssertTrue(app.staticTexts["ゲームオーバー"].exists)

        assertWeakPhraseList(app)
        assertRotatedLandscapeButton(overlayButton(weakReplayLabel, inContainer: "qa.defenseResultOverlay", app: app), in: app)
        assertRotatedLandscapeButton(overlayButton("もう一度", inContainer: "qa.defenseResultOverlay", app: app), in: app)
        XCTAssertEqual(parseRecordCounts(finished["recordCounts"])["recordDefensePhraseLoopLogs"], 1)
        attachScreenshot(app, name: "pr5-02-defense-gameover-result-weak-phrases")
    }

    // MARK: - 3. Weak review flow: replay -> complete overlay (2 buttons) -> retry in place -> finish

    func testDefenseWeakReviewFlowRetryInPlaceAndFinishReview() {
        let app = launchHarness(
            "defenseWeak",
            extraArgs: ["-UITestDefenseWeakSeed", "-UITestAutoClear", "-UITestAutoCompleteWeakReview", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 20))
        _ = waitForInitialResult(app, expectedResult: "clear")
        // 非同期の記録（クリア保存・マップクリア）が落ち着くのを待ってからスナップショットする
        RunLoop.current.run(until: Date().addingTimeInterval(1.0))
        let initialResult = readState(app)
        let sessionId = initialResult["sessionId"]
        let audioLoadCount = initialResult["audioLoadCount"]
        let initialRecords = initialResult["recordCounts"]
        let initialGeneration = Int(initialResult["runGeneration"] ?? "0") ?? 0

        let replayWeakBtn = overlayButton(weakReplayLabel, inContainer: "qa.defenseResultOverlay", app: app)
        assertRotatedLandscapeButton(replayWeakBtn, in: app)
        replayWeakBtn.tap()

        let completeOverlay = overlayContainer("qa.weakReviewCompleteOverlay", in: app)
        XCTAssertTrue(completeOverlay.waitForExistence(timeout: 15))
        assertRotatedLandscapeText(app.staticTexts["復習完了！"], in: app)
        attachScreenshot(app, name: "pr5-04-defense-weak-review-complete-overlay")

        let retryBtn = overlayButton("もう一度", inContainer: "qa.weakReviewCompleteOverlay", app: app)
        let finishBtn = overlayButton("復習終了", inContainer: "qa.weakReviewCompleteOverlay", app: app)
        assertRotatedLandscapeButton(retryBtn, in: app)
        assertRotatedLandscapeButton(finishBtn, in: app)
        XCTAssertEqual(completeOverlay.buttons.count, 2)
        XCTAssertFalse(app.buttons["マップに戻る"].exists)
        XCTAssertFalse(app.buttons[weakReplayLabel].exists)
        XCTAssertFalse(app.descendants(matching: .any).matching(identifier: "qa.defenseResultOverlay").firstMatch.exists)

        let afterFirstReview = waitForState(app, description: "first weak review completed") {
            $0["weakReviewCompleted"] == "true" && $0["isWeakReview"] == "true"
        }
        XCTAssertEqual(afterFirstReview["sessionId"], sessionId)
        XCTAssertEqual(afterFirstReview["viewAppearCount"], "1")
        XCTAssertEqual(afterFirstReview["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(afterFirstReview["recordCounts"], initialRecords)
        let firstReviewGen = Int(afterFirstReview["runGeneration"] ?? "0") ?? 0
        XCTAssertEqual(firstReviewGen, initialGeneration + 1)

        retryBtn.tap()

        let afterSecondReview = waitForState(app, timeout: 15, description: "second weak review completed") {
            let gen = Int($0["runGeneration"] ?? "0") ?? 0
            return $0["weakReviewCompleted"] == "true" && gen == firstReviewGen + 1
        }
        XCTAssertTrue(completeOverlay.waitForExistence(timeout: 8))
        XCTAssertEqual(afterSecondReview["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(afterSecondReview["recordCounts"], initialRecords)

        finishBtn.tap()
        XCTAssertTrue(app.staticTexts["qa.harnessHome"].waitForExistence(timeout: 8))
        let homeState = waitForState(app, description: "returned to harness home") {
            $0["screen"] == "home"
        }
        XCTAssertEqual(homeState["recordCounts"], initialRecords)
    }

    // MARK: - 4. Step-by-step remaining count and no HP damage during review

    func testDefenseWeakReviewStepByStepRemainingCountAndNoHpDamage() {
        let app = launchHarness("defenseWeak", extraArgs: ["-UITestDefenseWeakSeed"])

        waitForState(app, timeout: 20, description: "main run playing") {
            $0["phase"] == "playing" && $0["result"] == "playing"
        }
        waitAndTap(app.buttons["qa.forceClear"])

        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 20))
        _ = waitForInitialResult(app, expectedResult: "clear")

        let replayWeakBtn = overlayButton(weakReplayLabel, inContainer: "qa.defenseResultOverlay", app: app)
        assertRotatedLandscapeButton(replayWeakBtn, in: app)
        replayWeakBtn.tap()

        let started = waitForState(app, timeout: 15, description: "weak review playing") {
            $0["isWeakReview"] == "true" && $0["phase"] == "playing" && $0["result"] == "playing"
        }
        XCTAssertEqual(started["weakReviewRemaining"], "3")
        XCTAssertEqual(started["weakReviewTotal"], "3")
        let maxHp = started["playerMaxHp"]
        attachScreenshot(app, name: "pr5-03-defense-weak-review-playing-3of3")

        waitAndTap(app.buttons["qa.simulateEnemyHit"])
        let afterHit = waitForState(app, description: "hp unchanged after enemy hit") {
            $0["isWeakReview"] == "true" && $0["phase"] == "playing"
        }
        XCTAssertEqual(afterHit["playerHp"], maxHp)
        XCTAssertEqual(afterHit["result"], "playing")

        waitAndTap(app.buttons["qa.completePhrase"])
        waitForState(app, description: "remaining 2") { $0["weakReviewRemaining"] == "2" }
        waitAndTap(app.buttons["qa.completePhrase"])
        waitForState(app, description: "remaining 1") { $0["weakReviewRemaining"] == "1" }
        waitAndTap(app.buttons["qa.completePhrase"])
        let completed = waitForState(app, description: "weak review completed") {
            $0["weakReviewCompleted"] == "true"
        }
        XCTAssertEqual(completed["weakReviewRemaining"], "0")
        XCTAssertEqual(completed["playerHp"], maxHp)
        XCTAssertTrue(overlayContainer("qa.weakReviewCompleteOverlay", in: app).waitForExistence(timeout: 8))
    }
}
