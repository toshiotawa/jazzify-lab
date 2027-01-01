import XCTest
@testable import Jazzify

final class LocalizationTests: XCTestCase {
    func testNormalizeAppLocaleSupportsAllEightLocalesAndTraditionalChineseAliases() {
        XCTAssertEqual(AppLocale.normalize("ja"), .ja)
        XCTAssertEqual(AppLocale.normalize("ja-JP"), .ja)
        XCTAssertEqual(AppLocale.normalize("en-US"), .en)
        XCTAssertEqual(AppLocale.normalize("de-DE"), .de)
        XCTAssertEqual(AppLocale.normalize("fr_CA"), .fr)
        XCTAssertEqual(AppLocale.normalize("ko-KR"), .ko)
        XCTAssertEqual(AppLocale.normalize("zh-Hant"), .zhHant)
        XCTAssertEqual(AppLocale.normalize("zh-TW"), .zhHant)
        XCTAssertEqual(AppLocale.normalize("zh-HK"), .zhHant)
        XCTAssertEqual(AppLocale.normalize("zh-MO"), .zhHant)
        XCTAssertEqual(AppLocale.normalize("it-IT"), .it)
        XCTAssertEqual(AppLocale.normalize("es-MX"), .es)
    }

    func testNormalizeAppLocaleRejectsSimplifiedChineseAndBareZh() {
        XCTAssertNil(AppLocale.normalize("zh-Hans"))
        XCTAssertNil(AppLocale.normalize("zh-CN"))
        XCTAssertNil(AppLocale.normalize("zh"))
        XCTAssertNil(AppLocale.normalize("nl-NL"))
        XCTAssertNil(AppLocale.normalize(nil))
    }

    func testFallbackChainFollowsLocaleThenEnglishThenJapanese() {
        XCTAssertEqual(AppLocale.ja.fallbackChain, [.ja])
        XCTAssertEqual(AppLocale.en.fallbackChain, [.en, .ja])
        XCTAssertEqual(AppLocale.de.fallbackChain, [.de, .en, .ja])
        XCTAssertEqual(AppLocale.zhHant.fallbackChain, [.zhHant, .en, .ja])
    }

    func testLocalizedFieldFallsBackCorrectly() {
        let i18n: [String: [String: String]] = [
            "de": ["title": "Akkorde"],
            "ko": ["title": "   "],
        ]

        XCTAssertEqual(
            L10n.localizedField(i18n: i18n, field: "title", ja: "コード", en: "Chords", locale: .ja),
            "コード"
        )
        XCTAssertEqual(
            L10n.localizedField(i18n: i18n, field: "title", ja: "コード", en: "Chords", locale: .en),
            "Chords"
        )
        XCTAssertEqual(
            L10n.localizedField(i18n: i18n, field: "title", ja: "コード", en: "Chords", locale: .de),
            "Akkorde"
        )
        XCTAssertEqual(
            L10n.localizedField(i18n: i18n, field: "title", ja: "コード", en: "Chords", locale: .ko),
            "Chords"
        )
        XCTAssertEqual(
            L10n.localizedField(i18n: i18n, field: "title", ja: "コード", en: nil, locale: .fr),
            "コード"
        )
    }

    @MainActor
    func testResolveSavedLocalePreservesGuestChoiceUntilCleared() throws {
        let suite = "LocalizationTests.\(UUID().uuidString)"
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }

        XCTAssertEqual(AppState.resolveSavedLocale(defaults: defaults, fallback: .en), .en)

        defaults.set("fr", forKey: AppState.preferredLocaleKey)
        XCTAssertEqual(AppState.resolveSavedLocale(defaults: defaults, fallback: .en), .fr)

        // ログアウト相当: 保存値を消すとフォールバックに戻る
        defaults.removeObject(forKey: AppState.preferredLocaleKey)
        XCTAssertEqual(AppState.resolveSavedLocale(defaults: defaults, fallback: .en), .en)

        defaults.set("xx-invalid", forKey: AppState.preferredLocaleKey)
        XCTAssertEqual(AppState.resolveSavedLocale(defaults: defaults, fallback: .ja), .ja)
    }

    func testNewSubscriptionAndLibraryKeysExistInAllEightLocales() {
        XCTAssertEqual(AppLocale.publishedCases.count, 8)
        for locale in AppLocale.publishedCases {
            for key in [
                "sub.bestValueBadge",
                "sub.savePercentBadge",
                "sub.monthlyEquivalent",
                "sub.unavailableInRegionLanguage",
            ] {
                let value = L10n.t(key, locale: locale, namespace: "billing", params: ["percent": "36", "price": "$8.33"])
                XCTAssertNotEqual(value, key, "\(key) missing for \(locale.rawValue)")
                XCTAssertFalse(value.contains("{{"), "\(key) has unresolved placeholder for \(locale.rawValue)")
            }
            let library = L10n.t("library.unavailableInRegionLanguage", locale: locale, namespace: "game")
            XCTAssertNotEqual(library, "library.unavailableInRegionLanguage", "missing for \(locale.rawValue)")

            let save = L10n.t("sub.savePercentBadge", locale: locale, namespace: "billing", params: ["percent": "36"])
            XCTAssertTrue(save.contains("36"), "percent not interpolated for \(locale.rawValue)")
            let monthly = L10n.t("sub.monthlyEquivalent", locale: locale, namespace: "billing", params: ["price": "$8.33"])
            XCTAssertTrue(monthly.contains("$8.33"), "price not interpolated for \(locale.rawValue)")
        }
    }
}
