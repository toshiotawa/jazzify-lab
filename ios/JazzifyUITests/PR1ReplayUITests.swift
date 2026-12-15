import XCTest

final class PR1ReplayUITests: XCTestCase {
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

    private func attachScreenshot(_ app: XCUIApplication, name: String) {
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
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

    // MARK: - 1. Defense clear -> retry in place -> second clear

    func testDefenseClearRetryAndSecondClear() {
        let app = launchHarness("defense")
        let initial = waitForState(app, description: "defense playing") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let sessionId = initial["sessionId"]
        let audioLoadCount = initial["audioLoadCount"]
        XCTAssertNotNil(sessionId)
        XCTAssertNotEqual(sessionId, "none")
        XCTAssertEqual(initial["viewAppearCount"], "1")
        XCTAssertEqual(initial["runGeneration"], "0")

        waitAndTap(app.buttons["qa.forceClear"])

        XCTAssertTrue(app.staticTexts["クリア！"].waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["もう一度"].waitForExistence(timeout: 6))
        let cleared1 = waitForState(app, description: "first clear recorded") {
            let counts = self.parseRecordCounts($0["recordCounts"])
            return counts["recordDefenseClearV2"] == 1 && counts["onPlayMapCleared"] == 1
        }
        XCTAssertEqual(cleared1["result"], "clear")
        attachScreenshot(app, name: "defense-clear-1")

        app.buttons["もう一度"].tap()

        let restarted = waitForState(app, description: "defense playing after retry") {
            $0["phase"] == "playing" && $0["result"] == "playing" && $0["audioPlaying"] == "true"
        }
        XCTAssertFalse(app.staticTexts["クリア！"].exists)
        XCTAssertEqual(restarted["sessionId"], sessionId)
        XCTAssertEqual(restarted["viewAppearCount"], "1")
        XCTAssertEqual(restarted["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(restarted["runGeneration"], "1")

        waitAndTap(app.buttons["qa.forceClear"])

        XCTAssertTrue(app.staticTexts["クリア！"].waitForExistence(timeout: 6))
        let cleared2 = waitForState(app, description: "second clear recorded") {
            let counts = self.parseRecordCounts($0["recordCounts"])
            return counts["recordDefenseClearV2"] == 2 && counts["onPlayMapCleared"] == 2
        }
        XCTAssertEqual(cleared2["sessionId"], sessionId)
        XCTAssertEqual(cleared2["viewAppearCount"], "1")
        attachScreenshot(app, name: "defense-clear-2")
    }

    // MARK: - 2. Defense game over -> overlay -> retry in place

    func testDefenseGameOverAndRetryInPlace() {
        let app = launchHarness("defense")
        let initial = waitForState(app, description: "defense playing") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let sessionId = initial["sessionId"]
        let audioLoadCount = initial["audioLoadCount"]

        waitAndTap(app.buttons["qa.forceGameOver"])

        XCTAssertTrue(app.staticTexts["ゲームオーバー"].waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["もう一度"].waitForExistence(timeout: 6))
        let overState = waitForState(app, description: "game over summary") {
            $0["result"] == "gameOver" && $0["hasSummary"] == "true"
        }
        // PR5: 本編ゲームオーバー時はフレーズ周回ログのみ 1 回送信される（クリア記録等は送らない）
        var overCounts = parseRecordCounts(overState["recordCounts"])
        XCTAssertLessThanOrEqual(overCounts.removeValue(forKey: "recordDefensePhraseLoopLogs") ?? 0, 1)
        XCTAssertTrue(overCounts.isEmpty, "unexpected records on game over: \(overCounts)")
        attachScreenshot(app, name: "defense-gameover")

        app.buttons["もう一度"].tap()

        let restarted = waitForState(app, description: "playing after game over retry") {
            $0["phase"] == "playing" && $0["result"] == "playing" && $0["audioPlaying"] == "true"
        }
        XCTAssertFalse(app.staticTexts["ゲームオーバー"].exists)
        XCTAssertEqual(restarted["sessionId"], sessionId)
        XCTAssertEqual(restarted["viewAppearCount"], "1")
        XCTAssertEqual(restarted["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(restarted["runGeneration"], "1")
    }

    // MARK: - 3. Defense endless prompt -> いいえ -> もう一度 -> audioPlaying == true

    func testDefenseEndlessNoThenRetry() {
        let app = launchHarness("defense")
        let initial = waitForState(app, description: "defense playing") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let sessionId = initial["sessionId"]
        let audioLoadCount = initial["audioLoadCount"]

        waitAndTap(app.buttons["qa.forceEndlessPrompt"])

        XCTAssertTrue(app.staticTexts["ステージクリア！"].waitForExistence(timeout: 6))
        XCTAssertTrue(app.buttons["いいえ"].waitForExistence(timeout: 6))
        attachScreenshot(app, name: "defense-endless-prompt")

        app.buttons["いいえ"].tap()

        XCTAssertTrue(app.staticTexts["クリア！"].waitForExistence(timeout: 6))
        waitAndTap(app.buttons["もう一度"])

        let restarted = waitForState(app, description: "playing after endless no + retry") {
            $0["phase"] == "playing" && $0["result"] == "playing" && $0["audioPlaying"] == "true"
        }
        XCTAssertEqual(restarted["sessionId"], sessionId)
        XCTAssertEqual(restarted["viewAppearCount"], "1")
        XCTAssertEqual(restarted["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(restarted["runGeneration"], "1")
    }

    // MARK: - 4. Overlay is landscape and blocks keyboard

    func testDefenseOverlayIsLandscapeAndBlocksKeyboard() {
        let app = launchHarness("defense")
        _ = waitForState(app, description: "defense playing") {
            $0["phase"] == "playing"
        }

        let keyboard = app.otherElements["qa.pianoKeyboard"]
        XCTAssertTrue(keyboard.waitForExistence(timeout: 6))
        XCTAssertTrue(keyboard.isHittable, "Keyboard must be hittable while playing")
        let keyboardFrame = keyboard.frame
        let keyboardCoord = keyboard.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))

        // Verify tapping the keyboard while uncovered increments noteInputCount.
        keyboardCoord.tap()
        let afterActiveTap = waitForState(app, timeout: 4, description: "note input accepted while playing") {
            (Int($0["noteInputCount"] ?? "0") ?? 0) >= 1
        }
        let countBeforeOverlay = Int(afterActiveTap["noteInputCount"] ?? "0") ?? 0
        XCTAssertGreaterThanOrEqual(countBeforeOverlay, 1)

        waitAndTap(app.buttons["qa.forceClear"])

        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 6))
        let clearTitle = app.staticTexts["クリア！"]
        XCTAssertTrue(clearTitle.waitForExistence(timeout: 6))
        let retryButton = overlayButton("もう一度", inContainer: "qa.defenseResultOverlay", app: app)
        let backButton = overlayButton("マップに戻る", inContainer: "qa.defenseResultOverlay", app: app)
        assertRotatedLandscapeText(clearTitle, in: app)
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(backButton, in: app)
        let windowFrame = app.windows.firstMatch.frame
        if windowFrame.height > windowFrame.width && windowFrame.width < 600 {
            XCTAssertLessThan(
                clearTitle.frame.midY,
                retryButton.frame.midY,
                "Left column title should sit above right column action buttons when rotated +90° on iPhone"
            )
        }
        XCTAssertFalse(app.buttons["qa.forceClear"].exists, "QADebugStrip action buttons must stay hidden while result overlay is shown")
        XCTAssertTrue(overlay.isHittable || retryButton.isHittable, "Result overlay must be hittable")
        XCTAssertTrue(
            overlay.frame.contains(keyboardFrame),
            "Result overlay frame (\(overlay.frame)) must cover keyboard frame (\(keyboardFrame))"
        )
        // iOS 27 以降の XCUITest では覆われた要素でも isHittable が true を返すため、keyboard.isHittable は判定しない。
        // 被覆は上のフレーム包含と overlay.isHittable で、ゲーム入力が受理されないことは下の noteInputCount で検証する。

        // Tap the exact same screen coordinate where the keyboard sits underneath.
        keyboardCoord.tap()
        RunLoop.current.run(until: Date().addingTimeInterval(0.6))

        let afterOverlayTap = readState(app)
        let countAfterOverlayTap = Int(afterOverlayTap["noteInputCount"] ?? "-1") ?? -1
        XCTAssertEqual(countAfterOverlayTap, countBeforeOverlay, "Result overlay must block keyboard input")
        attachScreenshot(app, name: "defense-overlay-blocks-keyboard")
    }

    // MARK: - 5. Practice <-> Performance in-place switch from settings sheet

    func testDefensePracticePerformanceSwitchInPlace() {
        let app = launchHarness("defense")
        let initial = waitForState(app, description: "defense playing in performance mode") {
            $0["phase"] == "playing" && $0["practiceMode"] == "false"
        }
        let sessionId = initial["sessionId"]
        let audioLoadCount = initial["audioLoadCount"]

        waitAndTap(app.buttons["設定"])
        XCTAssertTrue(app.staticTexts["練習 / 本番"].waitForExistence(timeout: 6))
        waitAndTap(app.buttons["練習"])
        waitAndTap(app.buttons["適用して最初から挑戦"])

        let practiceState = waitForState(app, description: "switched to practice mode in place") {
            $0["phase"] == "playing" && $0["practiceMode"] == "true"
        }
        XCTAssertEqual(practiceState["sessionId"], sessionId)
        XCTAssertEqual(practiceState["viewAppearCount"], "1")
        XCTAssertEqual(practiceState["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(practiceState["runGeneration"], "1")
        attachScreenshot(app, name: "defense-practice-mode")

        waitAndTap(app.buttons["設定"])
        XCTAssertTrue(app.staticTexts["練習 / 本番"].waitForExistence(timeout: 6))
        waitAndTap(app.buttons["本番"])
        waitAndTap(app.buttons["適用して最初から挑戦"])

        let perfState = waitForState(app, description: "switched back to performance mode in place") {
            $0["phase"] == "playing" && $0["practiceMode"] == "false"
        }
        XCTAssertEqual(perfState["sessionId"], sessionId)
        XCTAssertEqual(perfState["viewAppearCount"], "1")
        XCTAssertEqual(perfState["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(perfState["runGeneration"], "2")
    }

    // MARK: - 5b. Shared progression fixture smoke test

    func testDefenseSharedProgressionRetryInPlace() {
        let app = launchHarness("defenseSharedProgression")
        let initial = waitForState(app, description: "shared progression playing") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let sessionId = initial["sessionId"]
        let audioLoadCount = initial["audioLoadCount"]

        waitAndTap(app.buttons["qa.forceClear"])
        XCTAssertTrue(app.staticTexts["クリア！"].waitForExistence(timeout: 6))
        waitAndTap(app.buttons["もう一度"])

        let restarted = waitForState(app, description: "shared progression playing after retry") {
            $0["phase"] == "playing" && $0["result"] == "playing" && $0["audioPlaying"] == "true"
        }
        XCTAssertEqual(restarted["sessionId"], sessionId)
        XCTAssertEqual(restarted["viewAppearCount"], "1")
        XCTAssertEqual(restarted["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(restarted["runGeneration"], "1")
    }

    // MARK: - 6. Training: finish -> overlay -> retry in place -> share sheet -> ranking & exit

    func testTrainingReplayShareAndExitPaths() {
        let app = launchHarness("training")
        let initial = waitForState(app, description: "training playing") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let sessionId = initial["sessionId"]
        let audioLoadCount = initial["audioLoadCount"]
        XCTAssertEqual(initial["viewAppearCount"], "1")

        waitAndTap(app.buttons["qa.forceClear"])

        XCTAssertTrue(app.staticTexts["トレーニング結果"].waitForExistence(timeout: 6))
        _ = waitForState(app, description: "training score upsert 1") {
            self.parseRecordCounts($0["recordCounts"])["upsertTrainingScore"] == 1
        }
        assertRotatedLandscapeText(app.staticTexts["トレーニング結果"], in: app)
        assertRotatedLandscapeButton(overlayButton("再挑戦", inContainer: "qa.trainingResultOverlay", app: app), in: app)
        assertRotatedLandscapeButton(overlayButton("ランキング", inContainer: "qa.trainingResultOverlay", app: app), in: app)
        assertRotatedLandscapeButton(overlayButton("画像保存", inContainer: "qa.trainingResultOverlay", app: app), in: app)
        let initialResultExit = overlayButton("終了", inContainer: "qa.trainingResultOverlay", app: app)
        assertRotatedLandscapeButton(initialResultExit, in: app)
        attachScreenshot(app, name: "training-result")

        // Open share sheet (UIActivityViewController) and dismiss it.
        waitAndTap(app.buttons["画像保存"])
        let activityList = app.otherElements["ActivityListView"]
        let shareClose = app.buttons["Close"].exists ? app.buttons["Close"] : app.buttons["閉じる"]
        XCTAssertTrue(
            activityList.waitForExistence(timeout: 6) || shareClose.waitForExistence(timeout: 6),
            "Share sheet (UIActivityViewController) should be visible"
        )
        attachScreenshot(app, name: "training-share-sheet")

        if app.buttons["Close"].exists {
            app.buttons["Close"].tap()
        } else if app.buttons["閉じる"].exists {
            app.buttons["閉じる"].tap()
        } else if app.navigationBars.buttons.firstMatch.exists {
            app.navigationBars.buttons.firstMatch.tap()
        } else {
            app.swipeDown()
        }

        XCTAssertTrue(app.buttons["再挑戦"].waitForExistence(timeout: 6))
        app.buttons["再挑戦"].tap()

        let restarted = waitForState(app, description: "training playing after retry") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        XCTAssertEqual(restarted["sessionId"], sessionId)
        XCTAssertEqual(restarted["viewAppearCount"], "1")
        XCTAssertEqual(restarted["audioLoadCount"], audioLoadCount)
        XCTAssertEqual(restarted["runGeneration"], "1")

        waitAndTap(app.buttons["qa.forceClear"])
        XCTAssertTrue(app.staticTexts["トレーニング結果"].waitForExistence(timeout: 6))
        _ = waitForState(app, description: "training score upsert 2") {
            self.parseRecordCounts($0["recordCounts"])["upsertTrainingScore"] == 2
        }

        waitAndTap(app.buttons["ランキング"])
        let homeRanking = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(homeRanking.waitForExistence(timeout: 6), "Expected qa.harnessHome after ranking. state=\(readState(app))")
        XCTAssertTrue(homeRanking.label.contains("screen=ranking"))
        attachScreenshot(app, name: "training-after-ranking")

        waitAndTap(app.buttons["qa.relaunchTraining"])
        _ = waitForState(app, description: "training relaunched") {
            $0["phase"] == "playing"
        }

        waitAndTap(app.buttons["qa.forceClear"])
        XCTAssertTrue(app.staticTexts["トレーニング結果"].waitForExistence(timeout: 6))
        _ = waitForState(app, description: "training score upsert 3") {
            self.parseRecordCounts($0["recordCounts"])["upsertTrainingScore"] == 3
        }

        let resultExitButton = app.descendants(matching: .any)
            .matching(identifier: "qa.trainingResultOverlay")
            .buttons["終了"]
            .firstMatch
        waitAndTap(resultExitButton)
        let homeExit = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(homeExit.waitForExistence(timeout: 6))
        XCTAssertTrue(homeExit.label.contains("screen=home"))
        attachScreenshot(app, name: "training-after-exit")
    }

    // MARK: - 7. Defense clear with next step 3-button landscape layout & stealth strip

    func testDefenseClearWithNextStepLandscapeLayout() {
        let app = launchHarness("defense", extraArgs: ["-UITestDefenseNextStep", "-UITestHideDebugStrip"])
        _ = waitForState(app, description: "defense playing") {
            $0["phase"] == "playing"
        }

        waitAndTap(app.buttons["qa.forceClear"])

        let title = app.staticTexts["クリア！"]
        XCTAssertTrue(title.waitForExistence(timeout: 6))
        let nextButton = overlayButton("次のステージ", inContainer: "qa.defenseResultOverlay", app: app)
        let retryButton = overlayButton("もう一度", inContainer: "qa.defenseResultOverlay", app: app)
        let backButton = overlayButton("マップに戻る", inContainer: "qa.defenseResultOverlay", app: app)
        assertRotatedLandscapeText(title, in: app)
        assertRotatedLandscapeButton(nextButton, in: app)
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(backButton, in: app)
        XCTAssertFalse(app.buttons["qa.forceClear"].exists)
        attachScreenshot(app, name: "defense-clear-next-step-landscape")

        nextButton.tap()

        let nextHome = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(nextHome.waitForExistence(timeout: 6))
        XCTAssertTrue(nextHome.label.contains("screen=nextStep"))
        let finalState = waitForState(app, description: "onNextStep recorded") {
            self.parseRecordCounts($0["recordCounts"])["onNextStep"] == 1
        }
        XCTAssertEqual(finalState["screen"], "nextStep")
    }

    // MARK: - 8. Defense endless complete landscape layout

    func testDefenseEndlessCompleteLandscapeLayout() {
        let app = launchHarness("defense", extraArgs: ["-UITestHideDebugStrip"])
        _ = waitForState(app, description: "defense playing") {
            $0["phase"] == "playing"
        }

        waitAndTap(app.buttons["qa.forceEndlessPrompt"])
        XCTAssertTrue(app.staticTexts["ステージクリア！"].waitForExistence(timeout: 6))
        waitAndTap(app.buttons["はい"])

        _ = waitForState(app, description: "endless mode active") {
            $0["endless"] == "true" && $0["awaitingEndless"] == "false"
        }

        waitAndTap(app.buttons["qa.forceGameOver"])

        let endlessTitle = app.staticTexts["エンドレス終了！"]
        XCTAssertTrue(endlessTitle.waitForExistence(timeout: 6))
        let retryButton = overlayButton("もう一度", inContainer: "qa.defenseResultOverlay", app: app)
        let backButton = overlayButton("マップに戻る", inContainer: "qa.defenseResultOverlay", app: app)
        assertRotatedLandscapeText(endlessTitle, in: app)
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(backButton, in: app)
        attachScreenshot(app, name: "defense-endless-complete-landscape")

        backButton.tap()
        let home = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(home.waitForExistence(timeout: 6))
        XCTAssertTrue(home.label.contains("screen=home"))
    }

    // MARK: - 9. EarTraining lobby & win result landscape layout

    func testEarTrainingResultLandscapeLayout() {
        let app = launchHarness("earTraining", extraArgs: ["-UITestHideDebugStrip"])
        _ = waitForState(app, description: "earTraining lobby ready") {
            $0["gameState"] == "idle" && $0["showLobby"] == "true"
        }

        let overlay = overlayContainer("qa.earTrainingResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 8))
        let startButton = overlayButton("START", inContainer: "qa.earTrainingResultOverlay", app: app)
        let lobbyBack = overlayButton("戻る", inContainer: "qa.earTrainingResultOverlay", app: app)
        XCTAssertTrue(waitUntilHittable(startButton, timeout: 6), "START button should become hittable after preparing overlay finishes")
        assertRotatedLandscapeButton(startButton, in: app)
        assertRotatedLandscapeButton(lobbyBack, in: app)
        XCTAssertFalse(app.buttons["qa.forceClear"].exists)
        attachScreenshot(app, name: "eartraining-lobby-landscape")

        startButton.tap()
        _ = waitForState(app, description: "earTraining playing") {
            $0["gameState"] == "playingPhrase" && $0["showLobby"] == "false"
        }

        waitAndTap(app.buttons["qa.forceClear"])

        XCTAssertTrue(overlay.waitForExistence(timeout: 6))
        let retryButton = overlayButton("RETRY", inContainer: "qa.earTrainingResultOverlay", app: app)
        let winBack = overlayButton("戻る", inContainer: "qa.earTrainingResultOverlay", app: app)
        XCTAssertTrue(waitUntilHittable(retryButton, timeout: 6))
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(winBack, in: app)
        attachScreenshot(app, name: "eartraining-win-landscape")

        winBack.tap()
        let home = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(home.waitForExistence(timeout: 6))
        XCTAssertTrue(home.label.contains("screen=home"))
    }

    // MARK: - 10. CodeRun clear & game over result landscape layout

    func testCodeRunResultLandscapeLayout() {
        let app = launchHarness("codeRun", extraArgs: ["-UITestHideDebugStrip"])
        _ = waitForState(app, description: "codeRun ready") {
            $0["ready"] == "true" && $0["showResult"] == "false"
        }

        waitAndTap(app.buttons["qa.forceClear"])

        let overlay = overlayContainer("qa.codeRunResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 6))
        let clearTitle = app.staticTexts["STAGE CLEAR!"]
        XCTAssertTrue(clearTitle.waitForExistence(timeout: 6))
        let retryButton = overlayButton("リトライ", inContainer: "qa.codeRunResultOverlay", app: app)
        let backButton = overlayButton("戻る", inContainer: "qa.codeRunResultOverlay", app: app)
        assertRotatedLandscapeText(clearTitle, in: app)
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(backButton, in: app)
        attachScreenshot(app, name: "coderun-clear-landscape")

        retryButton.tap()
        _ = waitForState(app, description: "codeRun restarted") {
            $0["showResult"] == "false" && $0["status"] == "playing"
        }

        waitAndTap(app.buttons["qa.forceGameOver"])

        XCTAssertTrue(overlay.waitForExistence(timeout: 6))
        let gameOverTitle = app.staticTexts["ゲームオーバー"]
        XCTAssertTrue(gameOverTitle.waitForExistence(timeout: 6))
        let gameOverRetry = overlayButton("リトライ", inContainer: "qa.codeRunResultOverlay", app: app)
        let gameOverBack = overlayButton("戻る", inContainer: "qa.codeRunResultOverlay", app: app)
        assertRotatedLandscapeText(gameOverTitle, in: app)
        assertRotatedLandscapeButton(gameOverRetry, in: app)
        assertRotatedLandscapeButton(gameOverBack, in: app)
        attachScreenshot(app, name: "coderun-gameover-landscape")

        gameOverBack.tap()
        let home = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(home.waitForExistence(timeout: 6))
        XCTAssertTrue(home.label.contains("screen=home"))
    }

    // MARK: - 11. Coaching Defense clear & game over landscape layout

    func testCoachingDefenseClearAndBackToCoaching() {
        let app = launchHarness("coachingDefense", extraArgs: ["-UITestAutoClear", "-UITestHideDebugStrip"])
        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 8))
        let clearTitle = app.staticTexts["クリア！"]
        XCTAssertTrue(clearTitle.waitForExistence(timeout: 6))
        let retryButton = overlayButton("もう一度", inContainer: "qa.defenseResultOverlay", app: app)
        let backButton = overlayButton("コーチングに戻る", inContainer: "qa.defenseResultOverlay", app: app)

        assertRotatedLandscapeText(clearTitle, in: app)
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(backButton, in: app)
        _ = waitForState(app, description: "coaching defense assignment recorded") {
            self.parseRecordCounts($0["recordCounts"])["recordAssignmentProgress"] == 1
        }
        attachScreenshot(app, name: "coaching-defense-clear-landscape")

        backButton.tap()
        let home = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(home.waitForExistence(timeout: 6))
        XCTAssertTrue(home.label.contains("screen=home"))
    }

    func testCoachingDefenseGameOverAndBackToCoaching() {
        let app = launchHarness("coachingDefense", extraArgs: ["-UITestAutoGameOver", "-UITestHideDebugStrip"])
        let overlay = overlayContainer("qa.defenseResultOverlay", in: app)
        XCTAssertTrue(overlay.waitForExistence(timeout: 8))
        let gameOverTitle = app.staticTexts["ゲームオーバー"]
        XCTAssertTrue(gameOverTitle.waitForExistence(timeout: 6))
        let retryButton = overlayButton("もう一度", inContainer: "qa.defenseResultOverlay", app: app)
        let backButton = overlayButton("コーチングに戻る", inContainer: "qa.defenseResultOverlay", app: app)

        assertRotatedLandscapeText(gameOverTitle, in: app)
        assertRotatedLandscapeButton(retryButton, in: app)
        assertRotatedLandscapeButton(backButton, in: app)
        attachScreenshot(app, name: "coaching-defense-gameover-landscape")

        backButton.tap()
        let home = app.staticTexts["qa.harnessHome"]
        XCTAssertTrue(home.waitForExistence(timeout: 6))
        XCTAssertTrue(home.label.contains("screen=home"))
    }

    // MARK: - 12. Coaching Training clear & not-reached landscape layout

    func testCoachingTrainingClearAndNotReachedResults() {
        let clearApp = launchHarness("coachingTraining", extraArgs: ["-UITestAutoClear", "-UITestHideDebugStrip"])
        let clearOverlay = overlayContainer("qa.trainingResultOverlay", in: clearApp)
        XCTAssertTrue(clearOverlay.waitForExistence(timeout: 8))
        let clearTitle = clearApp.staticTexts["トレーニング結果"]
        XCTAssertTrue(clearTitle.waitForExistence(timeout: 6))

        let retryClear = overlayButton("再挑戦", inContainer: "qa.trainingResultOverlay", app: clearApp)
        let rankingClear = overlayButton("ランキング", inContainer: "qa.trainingResultOverlay", app: clearApp)
        let shareClear = overlayButton("画像保存", inContainer: "qa.trainingResultOverlay", app: clearApp)
        let exitClear = overlayButton("終了", inContainer: "qa.trainingResultOverlay", app: clearApp)

        assertRotatedLandscapeText(clearTitle, in: clearApp)
        assertRotatedLandscapeButton(retryClear, in: clearApp)
        assertRotatedLandscapeButton(rankingClear, in: clearApp)
        assertRotatedLandscapeButton(shareClear, in: clearApp)
        assertRotatedLandscapeButton(exitClear, in: clearApp)
        _ = waitForState(clearApp, description: "coaching training clear recorded") {
            let counts = self.parseRecordCounts($0["recordCounts"])
            return counts["upsertTrainingScore"] == 1 && counts["recordAssignmentProgress"] == 1
        }
        attachScreenshot(clearApp, name: "coaching-training-clear-landscape")

        exitClear.tap()
        let clearHome = clearApp.staticTexts["qa.harnessHome"]
        XCTAssertTrue(clearHome.waitForExistence(timeout: 6))
        XCTAssertTrue(clearHome.label.contains("screen=home"))
        clearApp.terminate()

        let failApp = launchHarness("coachingTraining", extraArgs: ["-UITestAutoGameOver", "-UITestHideDebugStrip"])
        let failOverlay = overlayContainer("qa.trainingResultOverlay", in: failApp)
        XCTAssertTrue(failOverlay.waitForExistence(timeout: 8))
        let failTitle = failApp.staticTexts["トレーニング結果"]
        XCTAssertTrue(failTitle.waitForExistence(timeout: 6))

        let retryFail = overlayButton("再挑戦", inContainer: "qa.trainingResultOverlay", app: failApp)
        let rankingFail = overlayButton("ランキング", inContainer: "qa.trainingResultOverlay", app: failApp)
        let shareFail = overlayButton("画像保存", inContainer: "qa.trainingResultOverlay", app: failApp)
        let exitFail = overlayButton("終了", inContainer: "qa.trainingResultOverlay", app: failApp)

        assertRotatedLandscapeText(failTitle, in: failApp)
        assertRotatedLandscapeButton(retryFail, in: failApp)
        assertRotatedLandscapeButton(rankingFail, in: failApp)
        assertRotatedLandscapeButton(shareFail, in: failApp)
        assertRotatedLandscapeButton(exitFail, in: failApp)
        attachScreenshot(failApp, name: "coaching-training-not-achieved-landscape")

        exitFail.tap()
        let failHome = failApp.staticTexts["qa.harnessHome"]
        XCTAssertTrue(failHome.waitForExistence(timeout: 6))
        XCTAssertTrue(failHome.label.contains("screen=home"))
    }
}

final class CoachingAppearanceUITests: XCTestCase {
    override func setUpWithError() throws { continueAfterFailure = false }

    func testLightAppearance() { verify(appearance: "light") }
    func testDarkAppearance() { verify(appearance: "dark") }

    private func verify(appearance: String) {
        let app = XCUIApplication()
        app.launchArguments = ["-UITestCoachingAppearance"]
        app.launch()
        let systemAppearance = app.staticTexts["qa.coaching.appearance"]
        XCTAssertTrue(systemAppearance.waitForExistence(timeout: 10))
        XCTAssertEqual(systemAppearance.label, appearance)
        app.buttons["qa.coaching.open"].tap()
        let navigation = app.navigationBars["コーチング"]
        XCTAssertTrue(navigation.waitForExistence(timeout: 8))
        XCTAssertTrue(app.buttons["閉じる"].exists)
        XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "練習プラン").firstMatch.exists)
        XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "スライド").firstMatch.exists)
        XCTAssertTrue(app.descendants(matching: .any).matching(identifier: "メッセージ").firstMatch.exists)
        let plan = app.scrollViews.matching(identifier: "qa.coaching.plan-scroll").firstMatch
        XCTAssertTrue(plan.waitForExistence(timeout: 8), "Could not find the coaching plan scroll view")
        let scroll = plan
        let submit = app.buttons["完了報告する"]
        let share = app.switches.matching(NSPredicate(format: "label BEGINSWITH %@", "練習メモをDiscord")).firstMatch
        let shareTasks = app.switches.matching(NSPredicate(format: "label BEGINSWITH %@", "今日の練習課題もDiscord")).firstMatch
        XCTAssertTrue(scroll.waitForExistence(timeout: 8))
        XCTAssertTrue(submit.waitForExistence(timeout: 8))
        let verticallyGrowing = app.textViews.firstMatch
        let input = verticallyGrowing.exists ? verticallyGrowing : app.textFields.firstMatch
        XCTAssertTrue(reveal(input, in: scroll, app: app))
        XCTAssertTrue(reveal(submit, in: scroll, app: app))
        XCTAssertTrue(visible(share, in: scroll, app: app))
        XCTAssertTrue(visible(shareTasks, in: scroll, app: app))
        XCTAssertEqual(share.value as? String, "1")
        XCTAssertEqual(shareTasks.value as? String, "0")
        capture("\(appearance)-practice-note-empty")

        XCTAssertTrue(reveal(input, in: scroll, app: app))
        input.tap()
        let keyboard = app.keyboards.firstMatch
        XCTAssertTrue(keyboard.waitForExistence(timeout: 8))
        input.typeText("QA practice note")
        XCTAssertTrue((input.value as? String)?.contains("QA practice note") == true)
        capture("\(appearance)-practice-note-typing")
        let submitRevealed = reveal(submit, in: scroll, app: app)
        capture("\(appearance)-practice-note-after-scroll")
        XCTAssertTrue(submitRevealed, "Submit must be reachable by scrolling above the keyboard")
        XCTAssertTrue(visible(share, in: scroll, app: app))
        XCTAssertTrue(visible(shareTasks, in: scroll, app: app))
        XCTAssertTrue(keyboard.exists)
        XCTAssertTrue(submit.isEnabled)
        capture("\(appearance)-practice-note-keyboard-and-submit")

        app.buttons["閉じる"].tap()
        XCTAssertTrue(systemAppearance.waitForExistence(timeout: 8))
        XCTAssertEqual(systemAppearance.label, appearance)
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }

    private func viewport(_ scroll: XCUIElement, _ app: XCUIApplication) -> CGRect {
        // The keyboard exposes a separate ~44-point prediction-strip scroll view.
        // All swipes must stay in the specifically identified coaching plan.
        var bounds = scroll.frame
        let keyboard = app.keyboards.firstMatch
        let tabBar = app.tabBars.firstMatch
        if keyboard.exists && keyboard.frame.minY > bounds.minY {
            bounds.size.height = min(bounds.height, keyboard.frame.minY - bounds.minY)
        } else if tabBar.exists && tabBar.frame.minY > bounds.minY {
            bounds.size.height = min(bounds.height, tabBar.frame.minY - bounds.minY)
        }
        return bounds
    }

    private func visible(_ element: XCUIElement, in scroll: XCUIElement, app: XCUIApplication) -> Bool {
        guard element.exists, element.isHittable else { return false }
        let region = viewport(scroll, app)
        return element.frame.minY >= region.minY - 2 && element.frame.maxY <= region.maxY + 2
    }

    @discardableResult
    private func reveal(_ element: XCUIElement, in scroll: XCUIElement, app: XCUIApplication) -> Bool {
        for _ in 0..<6 {
            if visible(element, in: scroll, app: app) { return true }
            let region = viewport(scroll, app)
            let scrollFrame = scroll.frame
            let elementFrame = element.frame
            print("QA scroll viewport: \(region); scrollFrame: \(scrollFrame); target: \(elementFrame)")
            guard !region.isNull, region.height > 65, scrollFrame.height > 65 else { return false }
            let origin = scroll.coordinate(withNormalizedOffset: .zero)
            func location(_ y: CGFloat) -> XCUICoordinate {
                origin.withOffset(CGVector(dx: region.midX - scrollFrame.minX, dy: y - scrollFrame.minY))
            }
            let upper = location(region.minY + region.height * 0.24)
            let lower = location(region.minY + region.height * 0.80)
            if element.exists && element.frame.minY < region.minY {
                upper.press(forDuration: 0.05, thenDragTo: lower)
            } else {
                lower.press(forDuration: 0.05, thenDragTo: upper)
            }
        }
        return visible(element, in: scroll, app: app)
    }
}
