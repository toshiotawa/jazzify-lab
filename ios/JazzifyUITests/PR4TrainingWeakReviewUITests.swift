import XCTest

final class PR4TrainingWeakReviewUITests: XCTestCase {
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

    // MARK: - 1. Weak items list sorted & all 5 buttons hittable in landscape

    func testTrainingResultShowsWeakItemsSortedAndAllButtonsHittableInLandscape() {
        let app = launchHarness(
            "training",
            extraArgs: ["-UITestTrainingWeakSeed", "-UITestAutoClear", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.trainingResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 12))

        let finished = waitForState(app, description: "training result with seeded weak items") {
            let counts = self.parseRecordCounts($0["recordCounts"])
            return $0["phase"] == "finished" && counts["upsertTrainingScore"] == 1
        }
        XCTAssertEqual(finished["weakItemCount"], "3")
        XCTAssertEqual(finished["answerLogsCount"], "4")

        assertRotatedLandscapeText(app.staticTexts["苦手な問題（3.1秒以上）"], in: app)
        assertVisibleText(app.staticTexts["G4"], in: app)
        assertRotatedLandscapeText(app.staticTexts["5.4秒"], in: app)
        assertRotatedLandscapeText(app.staticTexts["(時間切れ)"], in: app)
        assertVisibleText(app.staticTexts["F#4"], in: app)
        assertRotatedLandscapeText(app.staticTexts["4.2秒"], in: app)
        assertVisibleText(app.staticTexts["D4"], in: app)
        assertRotatedLandscapeText(app.staticTexts["3.1秒"], in: app)
        assertDisplayOrder(
            [app.staticTexts["5.4秒"], app.staticTexts["4.2秒"], app.staticTexts["3.1秒"]],
            in: app
        )
        assertDisplayOrder(
            [app.staticTexts["G4"], app.staticTexts["F#4"], app.staticTexts["D4"]],
            in: app
        )

        XCTAssertFalse(app.staticTexts["2.8秒"].exists)

        let buttonLabels = [
            "苦手な問題だけ再プレイ（3件）",
            "再挑戦",
            "ランキング",
            "画像保存",
            "終了"
        ]
        for label in buttonLabels {
            assertRotatedLandscapeButton(overlayButton(label, inContainer: "qa.trainingResultOverlay", app: app), in: app)
        }
        attachScreenshot(app, name: "pr4-01-training-result-weak-list")
    }

    // MARK: - 2. Weak review flow: replay weak items -> complete overlay (2 buttons) -> retry -> finish review

    func testTrainingWeakReviewFlowRetryInPlaceAndFinishReview() {
        let app = launchHarness(
            "training",
            extraArgs: ["-UITestTrainingWeakSeed", "-UITestAutoClear", "-UITestAutoCompleteWeakReview", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.trainingResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 12))

        let initialResult = waitForState(app, description: "initial result recorded") {
            let counts = self.parseRecordCounts($0["recordCounts"])
            return $0["phase"] == "finished" && counts["upsertTrainingScore"] == 1
        }
        let sessionId = initialResult["sessionId"]
        let audioLoadCount = initialResult["audioLoadCount"]
        let initialGeneration = Int(initialResult["runGeneration"] ?? "0") ?? 0

        let replayWeakBtn = overlayButton("苦手な問題だけ再プレイ（3件）", inContainer: "qa.trainingResultOverlay", app: app)
        assertRotatedLandscapeButton(replayWeakBtn, in: app)
        replayWeakBtn.tap()

        let completeOverlay = overlayContainer("qa.weakReviewCompleteOverlay", in: app)
        XCTAssertTrue(completeOverlay.waitForExistence(timeout: 12))
        assertRotatedLandscapeText(app.staticTexts["復習完了！"], in: app)
        attachScreenshot(app, name: "pr4-03-weak-review-complete-overlay")

        let retryBtn = overlayButton("もう一度", inContainer: "qa.weakReviewCompleteOverlay", app: app)
        let finishBtn = overlayButton("復習終了", inContainer: "qa.weakReviewCompleteOverlay", app: app)
        assertRotatedLandscapeButton(retryBtn, in: app)
        assertRotatedLandscapeButton(finishBtn, in: app)
        XCTAssertEqual(completeOverlay.buttons.count, 2)
        XCTAssertFalse(app.buttons["再挑戦"].exists)
        XCTAssertFalse(app.buttons["ランキング"].exists)
        XCTAssertFalse(app.buttons["終了"].exists)

        let afterFirstReview = waitForState(app, description: "first weak review completed") {
            $0["weakReviewCompleted"] == "true" && $0["phase"] == "finished"
        }
        XCTAssertEqual(parseRecordCounts(afterFirstReview["recordCounts"])["upsertTrainingScore"], 1)
        XCTAssertEqual(afterFirstReview["sessionId"], sessionId)
        XCTAssertEqual(afterFirstReview["viewAppearCount"], "1")
        XCTAssertEqual(afterFirstReview["audioLoadCount"], audioLoadCount)
        let firstReviewGen = Int(afterFirstReview["runGeneration"] ?? "0") ?? 0
        XCTAssertEqual(firstReviewGen, initialGeneration + 1)

        retryBtn.tap()

        let afterSecondReview = waitForState(app, description: "second weak review completed") {
            let gen = Int($0["runGeneration"] ?? "0") ?? 0
            return $0["weakReviewCompleted"] == "true" && $0["phase"] == "finished" && gen == firstReviewGen + 1
        }
        XCTAssertTrue(completeOverlay.waitForExistence(timeout: 8))
        XCTAssertEqual(afterSecondReview["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(parseRecordCounts(afterSecondReview["recordCounts"])["upsertTrainingScore"], 1)

        finishBtn.tap()
        XCTAssertTrue(app.staticTexts["qa.harnessHome"].waitForExistence(timeout: 8))
        let homeState = waitForState(app, description: "returned to harness home") {
            $0["screen"] == "home"
        }
        XCTAssertEqual(parseRecordCounts(homeState["recordCounts"])["upsertTrainingScore"], 1)
    }

    // MARK: - 3. Step-by-step weak review remaining count

    func testTrainingWeakReviewStepByStepRemainingCount() {
        let app = launchHarness(
            "training",
            extraArgs: ["-UITestTrainingWeakSeed"]
        )

        waitForState(app, description: "training playing") {
            $0["phase"] == "playing"
        }

        waitAndTap(app.buttons["qa.forceClear"])
        let resultOverlay = overlayContainer("qa.trainingResultOverlay", in: app)
        XCTAssertTrue(resultOverlay.waitForExistence(timeout: 10))
        waitForState(app, description: "score upserted once") {
            self.parseRecordCounts($0["recordCounts"])["upsertTrainingScore"] == 1
        }

        let replayWeakBtn = overlayButton("苦手な問題だけ再プレイ（3件）", inContainer: "qa.trainingResultOverlay", app: app)
        assertRotatedLandscapeButton(replayWeakBtn, in: app)
        replayWeakBtn.tap()

        let reviewStart = waitForState(app, description: "weak review playing 3/3") {
            $0["phase"] == "playing"
                && $0["isWeakReview"] == "true"
                && $0["weakReviewRemaining"] == "3"
                && $0["weakReviewTotal"] == "3"
        }
        XCTAssertEqual(reviewStart["isWeakReview"], "true")
        XCTAssertTrue(app.staticTexts["残り 3/3"].waitForExistence(timeout: 6))
        attachScreenshot(app, name: "pr4-02-weak-review-playing-3of3")

        waitAndTap(app.buttons["qa.answerCurrent"])
        waitForState(app, description: "weak review 2/3") {
            $0["weakReviewRemaining"] == "2"
        }
        XCTAssertTrue(app.staticTexts["残り 2/3"].waitForExistence(timeout: 6))

        waitAndTap(app.buttons["qa.answerCurrent"])
        waitForState(app, description: "weak review 1/3") {
            $0["weakReviewRemaining"] == "1"
        }
        XCTAssertTrue(app.staticTexts["残り 1/3"].waitForExistence(timeout: 6))

        waitAndTap(app.buttons["qa.answerCurrent"])
        let completeOverlay = overlayContainer("qa.weakReviewCompleteOverlay", in: app)
        XCTAssertTrue(completeOverlay.waitForExistence(timeout: 8))
        let afterComplete = waitForState(app, description: "weak review completed after 3 answers") {
            $0["weakReviewCompleted"] == "true"
        }
        XCTAssertEqual(parseRecordCounts(afterComplete["recordCounts"])["upsertTrainingScore"], 1)
    }

    // MARK: - 4. Progression weak items aggregated by key

    func testTrainingProgressionWeakByKeyTotalAndReview() {
        let app = launchHarness(
            "trainingProgression",
            extraArgs: ["-UITestTrainingWeakSeed", "-UITestAutoClear", "-UITestAutoCompleteWeakReview", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.trainingResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 12))

        let resultState = waitForState(app, description: "progression result with 2 weak keys") {
            $0["phase"] == "finished" && $0["weakItemCount"] == "2"
        }
        XCTAssertEqual(parseRecordCounts(resultState["recordCounts"])["upsertTrainingScore"], 1)

        assertRotatedLandscapeText(app.staticTexts["Key of Bb"], in: app)
        assertRotatedLandscapeText(app.staticTexts["5.2秒"], in: app)
        assertRotatedLandscapeText(app.staticTexts["(時間切れ)"], in: app)
        assertRotatedLandscapeText(app.staticTexts["Key of F"], in: app)
        assertRotatedLandscapeText(app.staticTexts["3.6秒"], in: app)
        XCTAssertFalse(app.staticTexts["Key of C"].exists)
        XCTAssertFalse(app.staticTexts["2.7秒"].exists)
        attachScreenshot(app, name: "pr4-04-progression-result-weak-by-key")

        let replayWeakBtn = overlayButton("苦手な問題だけ再プレイ（2件）", inContainer: "qa.trainingResultOverlay", app: app)
        assertRotatedLandscapeButton(replayWeakBtn, in: app)
        replayWeakBtn.tap()

        let completeOverlay = overlayContainer("qa.weakReviewCompleteOverlay", in: app)
        XCTAssertTrue(completeOverlay.waitForExistence(timeout: 12))
        assertRotatedLandscapeText(app.staticTexts["復習完了！"], in: app)
    }

    // MARK: - 5. Hide weak section when no weak items

    func testTrainingResultHidesWeakSectionWhenNoWeakItems() {
        let app = launchHarness(
            "training",
            extraArgs: ["-UITestAutoClear", "-UITestHideDebugStrip"]
        )

        let overlay = overlayContainer("qa.trainingResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 12))

        waitForState(app, description: "finished with 0 weak items") {
            $0["phase"] == "finished" && $0["weakItemCount"] == "0"
        }

        XCTAssertFalse(app.staticTexts["苦手な問題（3.1秒以上）"].exists)
        XCTAssertFalse(app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@", "苦手な問題だけ再プレイ")).firstMatch.exists)
        assertRotatedLandscapeButton(overlayButton("再挑戦", inContainer: "qa.trainingResultOverlay", app: app), in: app)
        attachScreenshot(app, name: "pr4-05-training-result-no-weak-items")
    }
}
