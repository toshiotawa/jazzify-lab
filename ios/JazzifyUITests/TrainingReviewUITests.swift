import XCTest

final class TrainingReviewUITests: XCTestCase {
    private static let playedFreeFixtureTitles: Set<String> = [
        "音名読み（ト音記号）",
        "メジャートライアド",
    ]
    private static let unplayedFreeTitleJa = "音名読み（ヘ音記号）"
    private static let lockedTrainingTitleJa = "マイナーセブンス（プレミアム限定）"

    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    private func launchReviewHarness() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-UITestHarness", "trainingListReview"]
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

    func testReviewCardSkipAndPlay() {
        let app = launchReviewHarness()

        // (a) 復習カードが表示され、対象がプレイ済みの無料フィクスチャのみであること
        let card = app.descendants(matching: .any).matching(identifier: "qa.trainingReviewCard").firstMatch
        XCTAssertTrue(card.waitForExistence(timeout: 8), "Review card should appear on Training tab")

        let titleElement = app.staticTexts["qa.trainingReviewTitle"]
        XCTAssertTrue(titleElement.waitForExistence(timeout: 6), "Review item title should appear")
        let initialTitle = titleElement.label
        XCTAssertTrue(Self.playedFreeFixtureTitles.contains(initialTitle), "Unexpected initial title: \(initialTitle)")
        XCTAssertNotEqual(initialTitle, Self.lockedTrainingTitleJa)
        XCTAssertNotEqual(initialTitle, Self.unplayedFreeTitleJa)

        attachScreenshot(app, name: "training-review-card")

        // (b) スキップで次の課題へ切り替わること
        let skipButton = app.buttons["qa.trainingReviewSkip"]
        XCTAssertTrue(skipButton.waitForExistence(timeout: 6))
        skipButton.tap()

        let skippedPredicate = NSPredicate(format: "exists == true AND label != '' AND label != %@", initialTitle)
        expectation(for: skippedPredicate, evaluatedWith: titleElement)
        waitForExpectations(timeout: 4)

        let skippedTitle = titleElement.label
        XCTAssertTrue(Self.playedFreeFixtureTitles.contains(skippedTitle), "Unexpected skipped title: \(skippedTitle)")
        XCTAssertNotEqual(skippedTitle, initialTitle)
        XCTAssertNotEqual(skippedTitle, Self.lockedTrainingTitleJa)
        XCTAssertNotEqual(skippedTitle, Self.unplayedFreeTitleJa)

        // (c) 本番をプレイ -> playing 待機 -> 強制クリア -> 結果画面の終了で進行すること
        let playButton = app.buttons["qa.trainingReviewPlay"]
        XCTAssertTrue(playButton.waitForExistence(timeout: 6))
        playButton.tap()

        _ = waitForState(app, description: "training playing after review play") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let keyboard = app.otherElements["qa.pianoKeyboard"]
        XCTAssertTrue(keyboard.waitForExistence(timeout: 6), "Training game keyboard should appear while playing")

        attachScreenshot(app, name: "training-review-session")

        let forceClearButton = app.buttons["qa.forceClear"]
        XCTAssertTrue(forceClearButton.waitForExistence(timeout: 6))
        forceClearButton.tap()

        XCTAssertTrue(app.staticTexts["トレーニング結果"].waitForExistence(timeout: 6), "Result screen should appear")
        XCTAssertTrue(app.staticTexts["スコアを保存しました"].waitForExistence(timeout: 6), "Score save should complete")
        attachScreenshot(app, name: "training-review-result")

        let resultExitButton = app.descendants(matching: .any)
            .matching(identifier: "qa.trainingResultOverlay")
            .buttons["終了"]
            .firstMatch
        XCTAssertTrue(resultExitButton.waitForExistence(timeout: 6))
        resultExitButton.tap()

        XCTAssertTrue(card.waitForExistence(timeout: 8), "Review card should reappear after exiting result screen")
        let afterPlayPredicate = NSPredicate(format: "exists == true AND label != '' AND label != %@", skippedTitle)
        expectation(for: afterPlayPredicate, evaluatedWith: titleElement)
        waitForExpectations(timeout: 6)

        let afterCompleteTitle = titleElement.label
        XCTAssertTrue(
            Self.playedFreeFixtureTitles.contains(afterCompleteTitle),
            "Unexpected post-completion title: \(afterCompleteTitle)"
        )
        XCTAssertNotEqual(afterCompleteTitle, skippedTitle)
        XCTAssertNotEqual(afterCompleteTitle, Self.lockedTrainingTitleJa)
        XCTAssertNotEqual(afterCompleteTitle, Self.unplayedFreeTitleJa)

        // (d) プレイ中に HUD「終了」で途中離脱した場合は進まないこと
        XCTAssertTrue(playButton.waitForExistence(timeout: 6))
        playButton.tap()

        _ = waitForState(app, description: "training playing before mid-run quit") {
            $0["phase"] == "playing" && $0["audioPlaying"] == "true"
        }
        let hudExitButton = app.buttons["終了"]
        XCTAssertTrue(hudExitButton.waitForExistence(timeout: 6))
        hudExitButton.tap()

        XCTAssertTrue(card.waitForExistence(timeout: 8), "Review card should reappear after mid-run quit")
        let nonEmptyTitlePredicate = NSPredicate(format: "exists == true AND label != ''")
        expectation(for: nonEmptyTitlePredicate, evaluatedWith: titleElement)
        waitForExpectations(timeout: 4)
        XCTAssertEqual(titleElement.label, afterCompleteTitle, "Mid-run quit must not advance review queue")
    }
}
