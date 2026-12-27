import WebKit
import XCTest
@testable import Jazzify

@MainActor
final class EarTrainingOSMDScoreLayoutWebViewTests: XCTestCase {
    private final class RenderMessageHandler: NSObject, WKScriptMessageHandler {
        private let lock = NSLock()
        private var events: [String] = []

        func userContentController(
            _ userContentController: WKUserContentController,
            didReceive message: WKScriptMessage
        ) {
            guard let body = message.body as? [String: Any],
                  let type = body["type"] as? String else { return }
            lock.lock()
            events.append(type)
            lock.unlock()
        }

        func contains(_ type: String) -> Bool {
            lock.lock()
            defer { lock.unlock() }
            return events.contains(type)
        }

        func waitFor(_ type: String, timeout: TimeInterval = 45) async -> Bool {
            let deadline = Date().addingTimeInterval(timeout)
            while Date() < deadline {
                if contains(type) { return true }
                try? await Task.sleep(nanoseconds: 100_000_000)
            }
            return false
        }
    }

    private struct LayoutSnapshot: Decodable {
        struct Slot: Decodable {
            let cssScale: Double
            let layoutViewportHeight: Double
            let measuredContentHeight: Double
        }

        let cssScale: Double
        let effectiveScale: Double
        let viewportHeight: Double
        let slot: Slot?
    }

    private let sampleMusicXML = """
    <?xml version="1.0" encoding="UTF-8"?>
    <score-partwise version="3.1">
      <part-list><score-part id="P1"><part-name/></score-part></part-list>
      <part id="P1">
        <measure number="1">
          <attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></attributes>
          <note><pitch><step>C</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
        </measure>
        <measure number="2">
          <note><pitch><step>D</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
        </measure>
        <measure number="3">
          <note><pitch><step>E</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
        </measure>
        <measure number="4">
          <note><pitch><step>F</step><octave>4</octave></pitch><duration>1</duration><type>quarter</type></note>
        </measure>
      </part>
    </score-partwise>
    """

    private func jazzifyResourceBundle() -> Bundle {
        Bundle(for: EarTrainingOSMDScoreWebView.Coordinator.self)
    }

    private func makeWebView(handler: RenderMessageHandler, size: CGSize) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        let preferences = WKWebpagePreferences()
        preferences.allowsContentJavaScript = true
        configuration.defaultWebpagePreferences = preferences
        configuration.userContentController.add(handler, name: "osmdRender")
        let webView = WKWebView(frame: CGRect(origin: .zero, size: size), configuration: configuration)
        return webView
    }

    private func waitForJazzifyOSMD(_ webView: WKWebView, timeout: TimeInterval = 30) async throws {
        let deadline = Date().addingTimeInterval(timeout)
        while Date() < deadline {
            let ready = try await evaluateJavaScriptBool(
                webView,
                script: "typeof window.JazzifyOSMD !== 'undefined' && typeof window.opensheetmusicdisplay !== 'undefined'"
            )
            if ready { return }
            try await Task.sleep(nanoseconds: 50_000_000)
        }
        XCTFail("JazzifyOSMD または OSMD が読み込まれませんでした")
    }

    private func evaluateJavaScriptBool(_ webView: WKWebView, script: String) async throws -> Bool {
        try await withCheckedThrowingContinuation { continuation in
            webView.evaluateJavaScript(script) { value, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                continuation.resume(returning: (value as? Bool) == true)
            }
        }
    }

    private func evaluateJavaScriptString(_ webView: WKWebView, script: String) async throws -> String {
        try await withCheckedThrowingContinuation { continuation in
            webView.evaluateJavaScript(script) { value, error in
                if let error {
                    continuation.resume(throwing: error)
                    return
                }
                continuation.resume(returning: String(describing: value ?? ""))
            }
        }
    }

    private func readLayout(_ webView: WKWebView) async throws -> LayoutSnapshot {
        let json = try await evaluateJavaScriptString(webView, script: "window.JazzifyOSMD.debugReadLayout()")
        let data = Data(json.utf8)
        return try JSONDecoder().decode(LayoutSnapshot.self, from: data)
    }

    private func loadBattleScorePage(_ webView: WKWebView) async throws {
        let html = EarTrainingOSMDScoreWebView.embeddedScorePageHTML(for: .battleDefault)
        webView.loadHTMLString(html, baseURL: jazzifyResourceBundle().bundleURL)
        try await waitForJazzifyOSMD(webView)
    }

    private func javascriptStringLiteral(_ value: String) -> String {
        guard
            let data = try? JSONSerialization.data(withJSONObject: [value], options: []),
            var json = String(data: data, encoding: .utf8),
            json.count >= 2
        else {
            return "\"\""
        }
        json.removeFirst()
        json.removeLast()
        return json
    }

    private func prepareSampleSlot(_ webView: WKWebView, semitone: Int) async throws {
        let escaped = javascriptStringLiteral(sampleMusicXML)
        _ = try await evaluateJavaScriptString(
            webView,
            script: "window.JazzifyOSMD.prepareScoreSlot(\(semitone), \(escaped), 0.72);"
        )
    }

    func testRefitIncreasesCssScaleWhenViewportGrows() async throws {
        let handler = RenderMessageHandler()
        let webView = makeWebView(handler: handler, size: CGSize(width: 360, height: 96))
        try await loadBattleScorePage(webView)
        try await prepareSampleSlot(webView, semitone: 0)
        let firstSlotReady = await handler.waitFor("slotReady")
        XCTAssertTrue(firstSlotReady)

        _ = try await evaluateJavaScriptString(webView, script: "window.JazzifyOSMD.setActiveScoreSlot(0);")
        let compactLayout = try await readLayout(webView)
        XCTAssertGreaterThan(compactLayout.viewportHeight, 0)

        webView.frame = CGRect(x: 0, y: 0, width: 360, height: 220)
        try await Task.sleep(nanoseconds: 200_000_000)
        let refitOk = try await evaluateJavaScriptBool(
            webView,
            script: "window.JazzifyOSMD.refitVisibleSlotLayout('test-grow');"
        )
        XCTAssertTrue(refitOk)
        let tallLayout = try await readLayout(webView)

        XCTAssertGreaterThan(tallLayout.viewportHeight, compactLayout.viewportHeight)
        XCTAssertGreaterThan(tallLayout.slot?.cssScale ?? 0, compactLayout.slot?.cssScale ?? 0)
    }

    func testActivateRefitsBackgroundSlotCachedAtShorterViewport() async throws {
        let handler = RenderMessageHandler()
        let webView = makeWebView(handler: handler, size: CGSize(width: 360, height: 96))
        try await loadBattleScorePage(webView)

        try await prepareSampleSlot(webView, semitone: 0)
        let cachedSlotReady = await handler.waitFor("slotReady")
        XCTAssertTrue(cachedSlotReady)
        _ = try await evaluateJavaScriptString(webView, script: "window.JazzifyOSMD.setActiveScoreSlot(0);")

        try await prepareSampleSlot(webView, semitone: 1)
        let backgroundSlotReady = await handler.waitFor("slotReady")
        XCTAssertTrue(backgroundSlotReady)

        webView.frame = CGRect(x: 0, y: 0, width: 360, height: 220)
        try await Task.sleep(nanoseconds: 200_000_000)

        _ = try await evaluateJavaScriptString(webView, script: "window.JazzifyOSMD.setActiveScoreSlot(1);")
        let activatedLayout = try await readLayout(webView)

        XCTAssertEqual(activatedLayout.slot?.layoutViewportHeight ?? 0, tallViewportHeight(webView), accuracy: 2)
        XCTAssertGreaterThan(activatedLayout.slot?.cssScale ?? 0, 0.28)
    }

    private func tallViewportHeight(_ webView: WKWebView) -> Double {
        Double(webView.bounds.height)
    }
}