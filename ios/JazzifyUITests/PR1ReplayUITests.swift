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
        XCTAssertEqual(overState["recordCounts"], "none")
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

    // MARK: - 4. Overlay is portrait and blocks keyboard

    func testDefenseOverlayIsPortraitAndBlocksKeyboard() {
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

        let overlay = app.otherElements["qa.defenseResultOverlay"]
        XCTAssertTrue(overlay.waitForExistence(timeout: 6))
        XCTAssertTrue(app.staticTexts["クリア！"].waitForExistence(timeout: 6))
        XCTAssertGreaterThan(overlay.frame.height, overlay.frame.width, "Result overlay should be portrait on iPhone")
        XCTAssertTrue(overlay.isHittable, "Result overlay must be hittable")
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
}
