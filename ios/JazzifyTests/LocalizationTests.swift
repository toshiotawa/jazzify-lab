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
}
