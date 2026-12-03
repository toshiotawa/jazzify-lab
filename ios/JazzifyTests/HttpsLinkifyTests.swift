import XCTest
@testable import Jazzify

final class HttpsLinkifyTests: XCTestCase {
    func testEmptyText() {
        XCTAssertTrue(HttpsLinkify.segments(in: "").isEmpty)
    }

    func testPlainText() {
        let segments = HttpsLinkify.segments(in: "課題の説明です")
        XCTAssertEqual(segments, [HttpsLinkify.Segment(kind: .text, text: "課題の説明です", href: nil)])
    }

    func testHttpsLink() {
        let segments = HttpsLinkify.segments(in: "資料 https://example.com/a を見て")
        XCTAssertEqual(segments.count, 3)
        XCTAssertEqual(segments[1].kind, .link)
        XCTAssertEqual(segments[1].href, "https://example.com/a")
    }

    func testTrailingPunctuation() {
        let segments = HttpsLinkify.segments(in: "参照: https://example.com/path.")
        XCTAssertEqual(segments.last?.text, ".")
        XCTAssertEqual(segments[1].href, "https://example.com/path")
    }

    func testQueryAndSecondLink() {
        let segments = HttpsLinkify.segments(in: "https://a.example/x?y=1 と https://b.example/z)")
        let links = segments.filter { $0.kind == .link }
        XCTAssertEqual(links.map(\.href), ["https://a.example/x?y=1", "https://b.example/z"])
    }

    func testKeepsBalancedParenthesis() {
        let segments = HttpsLinkify.segments(in: "参照 https://example.com/wiki/Jazz_(music).")
        XCTAssertEqual(segments[1].href, "https://example.com/wiki/Jazz_(music)")
        XCTAssertEqual(segments.last?.text, ".")
    }

    func testRejectsUnsafeSchemes() {
        let input = "http://example.com javascript:alert(1) https://"
        let segments = HttpsLinkify.segments(in: input)
        XCTAssertEqual(segments, [HttpsLinkify.Segment(kind: .text, text: input, href: nil)])
    }
}
