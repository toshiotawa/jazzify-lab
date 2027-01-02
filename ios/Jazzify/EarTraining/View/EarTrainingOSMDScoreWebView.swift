import SwiftUI
import UIKit
import WebKit
import QuartzCore
import os.log

struct EarTrainingOSMDScoreWebView: UIViewRepresentable {
    /// `WKScriptMessageHandler` と JavaScript で共有する名前（`WKUserContentController` に登録）。
    private static let osmdRenderScriptMessageName = "osmdRender"

    let scoreScrollActive: Bool
    let activeMeasureNumber: Int
    let measureDurationSec: Double
    let musicXMLText: String
    /// 半音別譜面（練習ループ）。空のときは `musicXMLText` をスロット0として扱う。
    var scoreXmlBySemitone: [Int: String] = [:]
    var activeSemitone: Int = 0
    /// バトルではスロットキーがフレーズ番号。先頭が表示対象。
    var battleSlotOrder: [Int] = []
    var multiStaffScoreSlots: Set<Int> = []
    var onBattleScoreState: ((Int, BattleScoreState) -> Void)?
    enum BattleScoreState { case active, windowReady, failed }
    var loopTransposeDirection: EarTrainingLoopTransposeDirection = .none
    var loopBaseSemitone: Int = 0
    var loopCycleIndex: Int = 0
    var drawMeasureNumbers: Bool = false
    let renderKey: Int
    /// 省略時は小節頭からの従来アニメーション（prop 駆動プレイヘッド）。
    var phraseTimelineSec: Double? = nil
    /// 省略時は overlay 表示状態に追随。
    var playheadAnimating: Bool? = nil
    /// 指定時はプレイヘッドを imperative API で更新し、上記 timeline props は無視する。
    var playheadController: EarTrainingOsmdPlayheadBinding? = nil
    /// OSMD の描画倍率。コンテナ高さを変えずに譜面を縮小する（主に iPhone）。
    let zoom: Double
    /// 小節スクロールのアンカーと 1 小節フィット（精密モード向け）。省略時はリズムバトル既定。
    var scrollLayout: EarTrainingOsmdScrollLayout = .battleDefault
    var countInDurationSec: Double = 0
    var maxOsmdMeasure: Int = 1
    var manualScrollEnabled: Bool = false
    /// OSMD 描画ステップ（0...1）を通知する。
    var onRenderProgress: ((Double) -> Void)? = nil

    func makeCoordinator() -> Coordinator {
        Coordinator(scrollLayout: scrollLayout)
    }

    static func prewarmScoreWebView(scrollLayout: EarTrainingOsmdScrollLayout = .battleDefault) {
        guard Thread.isMainThread else {
            DispatchQueue.main.async {
                prewarmScoreWebView(scrollLayout: scrollLayout)
            }
            return
        }
        let key = PrewarmLayoutKey(scrollLayout)
        if let existing = warmedWebViews[key] {
            if existing.observer.state != .failed {
                return
            }
            existing.webView.stopLoading()
            existing.webView.navigationDelegate = nil
            existing.observer.onFinish = nil
            existing.webView.removeFromSuperview()
            existing.hostView?.removeFromSuperview()
            warmedWebViews.removeValue(forKey: key)
        }
        let configuration = WKWebViewConfiguration()
        let preferences = WKWebpagePreferences()
        preferences.allowsContentJavaScript = true
        configuration.defaultWebpagePreferences = preferences
        let webView = WKWebView(frame: CGRect(x: 0, y: 0, width: 960, height: 320), configuration: configuration)
        applyScoreWebViewAppearance(webView)
        let hostView: UIView?
        if let window = activePrewarmWindow() {
            let host = UIView(frame: CGRect(x: -2000, y: -2000, width: 960, height: 320))
            host.isUserInteractionEnabled = false
            host.backgroundColor = .clear
            host.alpha = 0.01
            host.isHidden = false
            host.clipsToBounds = true
            host.accessibilityElementsHidden = true
            host.addSubview(webView)
            window.addSubview(host)
            hostView = host
        } else {
            hostView = nil
        }
        let observer = PrewarmNavigationObserver()
        webView.navigationDelegate = observer
        webView.loadHTMLString(embeddedScorePageHTML(for: scrollLayout), baseURL: Bundle.main.bundleURL)
        warmedWebViews[key] = PrewarmedScoreWebView(webView: webView, observer: observer, hostView: hostView)
        installMemoryWarningObserverIfNeeded()
    }

    static func releasePrewarmedScoreWebView() {
        guard Thread.isMainThread else {
            DispatchQueue.main.async {
                releasePrewarmedScoreWebView()
            }
            return
        }
        for entry in warmedWebViews.values {
            entry.webView.stopLoading()
            entry.webView.navigationDelegate = nil
            entry.observer.onFinish = nil
            entry.webView.removeFromSuperview()
            entry.hostView?.removeFromSuperview()
        }
        warmedWebViews.removeAll()
    }

    private static func activePrewarmWindow() -> UIWindow? {
        let scenes = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }
        let activeWindows = scenes
            .filter { $0.activationState == .foregroundActive }
            .flatMap(\.windows)
        let candidateWindows = activeWindows.isEmpty ? scenes.flatMap(\.windows) : activeWindows
        return candidateWindows.first(where: \.isKeyWindow)
            ?? candidateWindows.first(where: { $0.windowLevel == .normal && !$0.isHidden })
            ?? candidateWindows.first
    }

    private struct PrewarmLayoutKey: Hashable {
        let playheadPx: Double
        let anchorToMeasureLeft: Bool
        let minVisibleMeasures: Int?
        let stepMeasures: Int?

        init(_ layout: EarTrainingOsmdScrollLayout) {
            self.playheadPx = Double(layout.playheadPx)
            self.anchorToMeasureLeft = layout.anchorToMeasureLeft
            self.minVisibleMeasures = layout.fitWindow?.minVisibleMeasures
            self.stepMeasures = layout.fitWindow?.stepMeasures
        }
    }

    private static var warmedWebViews: [PrewarmLayoutKey: PrewarmedScoreWebView] = [:]
    private static var didInstallMemoryWarningObserver = false

    /// 事前起動中の HTML 読み込み結果。Coordinator 接続前に `didFinish` が済んでも取りこぼさない。
    fileprivate final class PrewarmNavigationObserver: NSObject, WKNavigationDelegate {
        enum LoadState {
            case loading
            case finished
            case failed
        }

        private(set) var state: LoadState = .loading
        var onFinish: ((WKWebView) -> Void)?

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation?) {
            guard state == .loading else { return }
            state = .finished
            onFinish?(webView)
        }

        func webView(_ webView: WKWebView, didFail navigation: WKNavigation?, withError error: Error) {
            state = .failed
        }

        func webView(
            _ webView: WKWebView,
            didFailProvisionalNavigation navigation: WKNavigation?,
            withError error: Error
        ) {
            state = .failed
        }

        func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
            state = .failed
        }
    }

    private struct PrewarmedScoreWebView {
        let webView: WKWebView
        let observer: PrewarmNavigationObserver
        let hostView: UIView?
    }

    private static func applyScoreWebViewAppearance(_ webView: WKWebView) {
        webView.isOpaque = false
        webView.backgroundColor = .clear
        webView.scrollView.backgroundColor = .clear
        webView.scrollView.isScrollEnabled = false
        webView.scrollView.bounces = false
        webView.scrollView.contentInset = .zero
    }

    private static func installMemoryWarningObserverIfNeeded() {
        guard !didInstallMemoryWarningObserver else { return }
        didInstallMemoryWarningObserver = true
        NotificationCenter.default.addObserver(
            forName: UIApplication.didReceiveMemoryWarningNotification,
            object: nil,
            queue: .main
        ) { _ in
            releasePrewarmedScoreWebView()
        }
    }

    private static func takePrewarmedWebView(scrollLayout: EarTrainingOsmdScrollLayout) -> PrewarmedScoreWebView? {
        guard let entry = warmedWebViews.removeValue(forKey: PrewarmLayoutKey(scrollLayout)) else {
            return nil
        }
        entry.webView.removeFromSuperview()
        entry.hostView?.removeFromSuperview()
        return entry
    }

    func makeUIView(context: Context) -> WKWebView {
        if let prewarmed = Self.takePrewarmedWebView(scrollLayout: scrollLayout) {
            switch prewarmed.observer.state {
            case .failed:
                prewarmed.webView.stopLoading()
                prewarmed.webView.navigationDelegate = nil
            case .finished:
                return adoptPrewarmedWebView(prewarmed.webView, context: context, alreadyLoaded: true, observer: nil)
            case .loading:
                return adoptPrewarmedWebView(
                    prewarmed.webView,
                    context: context,
                    alreadyLoaded: false,
                    observer: prewarmed.observer
                )
            }
        }
        return makeFreshWebView(context: context)
    }

    private func adoptPrewarmedWebView(
        _ webView: WKWebView,
        context: Context,
        alreadyLoaded: Bool,
        observer: PrewarmNavigationObserver?
    ) -> WKWebView {
        Self.applyScoreWebViewAppearance(webView)
        webView.isUserInteractionEnabled = true
        webView.configuration.userContentController.add(
            context.coordinator,
            name: Self.osmdRenderScriptMessageName
        )
        context.coordinator.attach(webView: webView)
        if alreadyLoaded {
            webView.navigationDelegate = context.coordinator
            context.coordinator.markHtmlReady(webView: webView)
            return webView
        }
        if let observer {
            context.coordinator.retainPrewarmObserver(observer)
            observer.onFinish = { [weak coordinator = context.coordinator] finishedWebView in
                finishedWebView.navigationDelegate = coordinator
                coordinator?.markHtmlReady(webView: finishedWebView)
            }
            webView.navigationDelegate = observer
        }
        return webView
    }

    private func makeFreshWebView(context: Context) -> WKWebView {
        let configuration = WKWebViewConfiguration()
        let preferences = WKWebpagePreferences()
        preferences.allowsContentJavaScript = true
        configuration.defaultWebpagePreferences = preferences

        configuration.userContentController.add(
            context.coordinator,
            name: Self.osmdRenderScriptMessageName
        )

        let webView = WKWebView(frame: .zero, configuration: configuration)
        Self.applyScoreWebViewAppearance(webView)
        webView.navigationDelegate = context.coordinator
        context.coordinator.attach(webView: webView)
        webView.loadHTMLString(Self.embeddedScorePageHTML(for: scrollLayout), baseURL: Bundle.main.bundleURL)
        return webView
    }

    func updateUIView(_ webView: WKWebView, context: Context) {
        playheadController?.bindOsmdCoordinator(context.coordinator)
        context.coordinator.configurePlayhead(show: scoreScrollActive)
        context.coordinator.updateScrollConfig(
            scrollLayout: scrollLayout,
            countInDurationSec: countInDurationSec,
            maxOsmdMeasure: maxOsmdMeasure
        )
        context.coordinator.updateManualScroll(enabled: manualScrollEnabled)
        context.coordinator.updateDrawMeasureNumbers(drawMeasureNumbers)
        context.coordinator.onRenderProgress = onRenderProgress
        context.coordinator.battleSlotOrder = battleSlotOrder
        context.coordinator.multiStaffScoreSlots = multiStaffScoreSlots
        context.coordinator.onBattleScoreState = onBattleScoreState
        context.coordinator.update(
            webView: webView,
            musicXMLText: musicXMLText,
            scoreXmlBySemitone: scoreXmlBySemitone,
            activeSemitone: activeSemitone,
            loopTransposeDirection: loopTransposeDirection,
            loopBaseSemitone: loopBaseSemitone,
            loopCycleIndex: loopCycleIndex,
            renderKey: renderKey,
            activeMeasureNumber: activeMeasureNumber,
            measureDurationSec: measureDurationSec,
            phraseTimelineSec: playheadController == nil ? phraseTimelineSec : nil,
            playheadAnimating: playheadController == nil ? playheadAnimating : nil,
            zoom: zoom
        )
    }

    static func dismantleUIView(_ uiView: WKWebView, coordinator: Coordinator) {
        coordinator.tearDown()
        uiView.stopLoading()
        uiView.navigationDelegate = nil
        uiView.configuration.userContentController.removeScriptMessageHandler(forName: Self.osmdRenderScriptMessageName)
    }

    private enum Log {
        private static let subsystem = Bundle.main.bundleIdentifier ?? "Jazzify"
        static let osmd = Logger(subsystem: subsystem, category: "EarTrainingOSMDScoreWebView")
    }

    struct FeedbackTarget: Encodable {
        let id: String
        let measureNumber: Int
        let beatStartInMeasure: Double
        let partIndex: Int
        let staff: Int
        let count: Int
        let voice: Int?
        let completed: Bool
    }

    final class Coordinator: NSObject, WKNavigationDelegate, WKScriptMessageHandler {
        private let scrollLayout: EarTrainingOsmdScrollLayout
        private var countInDurationSec: Double = 0
        private var maxOsmdMeasure: Int = 1
        private var lastCountInDurationSec: Double?
        private var lastMaxOsmdMeasure: Int?
        private var lastSentScrollLayout: EarTrainingOsmdScrollLayout?

        init(scrollLayout: EarTrainingOsmdScrollLayout) {
            self.scrollLayout = scrollLayout
        }

        private weak var webView: WKWebView?
        private var prewarmObserver: PrewarmNavigationObserver?
        private var htmlReady = false
        private var isTornDown = false
        private var renderGeneration: Int = 0
        private var pendingMusicXMLText: String?
        private var pendingRenderKey: Int?
        private var pendingMeasureNumber: Int?
        private var pendingMeasureDurationSec: Double = 2
        private var pendingPhraseTimelineSec: Double?
        private var pendingPlayheadAnimating: Bool?
        private var pendingZoom: Double = 1.0
        private var lastRenderedMusicXMLText: String?
        private var lastRenderedKey: Int?
        private var lastRenderedZoom: Double?
        private var lastMeasureNumber: Int?
        private var lastMeasureDurationSec: Double?
        private var lastPhraseTimelineSec: Double?
        private var lastPlayheadAnimating: Bool?
        private var pendingOverlayVisible = false
        private var lastSentOverlayVisible: Bool?
        private var pendingManualScrollEnabled = false
        private var lastSentManualScrollEnabled: Bool?
        private var pendingDrawMeasureNumbers = false
        private var lastSentDrawMeasureNumbers: Bool?
        private var pendingScoreXmlBySemitone: [Int: String] = [:]
        private var pendingActiveSemitone: Int = 0
        private var slotRenderQueue: [Int] = []
        private var readyScoreSlots: Set<Int> = []
        private var slotRenderInFlight = false
        private var slotRenderInFlightSemitone: Int?
        private var lastActivatedSemitone: Int?
        private var lastSlotRenderKey: Int?
        private var lastUsedScoreSlots = false
        private var expectedReadyRenderKey: Int?
        private var activeReadyRenderKey: Int?
        private var pendingZoomForSlots: Double = 1.0
        private var pendingTransposeDirection: EarTrainingLoopTransposeDirection = .none
        private var pendingTransposeBaseSemitone: Int = 0
        private var pendingLoopCycleIndex: Int = 0
        var onRenderProgress: ((Double) -> Void)?

        var battleSlotOrder: [Int] = []
        var multiStaffScoreSlots: Set<Int> = []
        var onBattleScoreState: ((Int, BattleScoreState) -> Void)?

        private var activeBattleGeneration: Int?
        private var feedbackEpoch: Int?

        func bindScoreFeedback(run: Int, slot: Int, epoch: Int, targets: () -> [FeedbackTarget]) {
            guard let webView, !isTornDown, activeBattleGeneration == renderGeneration,
                  pendingRenderKey == run, battleSlotOrder.first == slot, feedbackEpoch != epoch,
                  let data = try? JSONEncoder().encode(targets()) else { return }
            feedbackEpoch = epoch
            let json = String(decoding: data, as: UTF8.self)
            webView.evaluateJavaScript(
                "void window.JazzifyOSMD.bindFeedback(\(run),\(slot),\(renderGeneration),\(epoch),\(json))"
            )
        }

        func hitScoreNote(epoch: Int, index: Int) {
            guard feedbackEpoch == epoch else { return }
            webView?.evaluateJavaScript("void window.JazzifyOSMD.hitFeedback(\(renderGeneration),\(epoch),'\(index)')")
        }

        func pulseScoreNotes(epoch: Int, indices: Range<Int>, durationMs: Int, pending: (Int) -> Bool) {
            guard feedbackEpoch == epoch, durationMs > 0, !UIAccessibility.isReduceMotionEnabled else { return }
            var ids = ""
            for index in indices where pending(index) {
                if !ids.isEmpty { ids += "," }
                ids += "'\(index)'"
            }
            guard !ids.isEmpty else { return }
            webView?.evaluateJavaScript(
                "void window.JazzifyOSMD.pulseFeedback(\(renderGeneration),\(epoch),[\(ids)],\(durationMs))"
            )
        }

        func stopScorePulses() {
            guard let feedbackEpoch else { return }
            webView?.evaluateJavaScript("void window.JazzifyOSMD.stopFeedback(\(feedbackEpoch))")
        }

        func resetScoreFeedback() {
            guard let feedbackEpoch else { return }
            self.feedbackEpoch = nil
            webView?.evaluateJavaScript("void window.JazzifyOSMD.resetFeedback(\(feedbackEpoch))")
        }

        /// 未変更の XML は JS に再転送しない。先読み追加では再生位置をリセットしない。
        private func updateBattleSlots() {
            guard let webView, htmlReady, let key = pendingRenderKey, !battleSlotOrder.isEmpty else { return }
            let order = battleSlotOrder.map(String.init).joined(separator: ",")
            let zooms = battleSlotOrder.map { index in
                let zoom = EarTrainingOsmdScoreScroll.battleZoom(
                    isPhone: UIDevice.current.userInterfaceIdiom == .phone,
                    multiStaff: multiStaffScoreSlots.contains(index)
                )
                return "\(index):\(Self.javascriptNumber(zoom))"
            }.joined(separator: ",")
            let updates = battleSlotOrder.compactMap { index -> String? in
                guard let xml = pendingScoreXmlBySemitone[index],
                      lastPreparedGuideXmlBySemitone[index] != xml else { return nil }
                return "\(index):\(Self.javaScriptStringLiteral(xml))"
            }.joined(separator: ",")
            lastPreparedGuideXmlBySemitone = pendingScoreXmlBySemitone
            renderGeneration += 1
            let generation = renderGeneration
            let script = """
            void window.JazzifyOSMD.syncBattleSlots([\(order)], {\(updates)}, {\(zooms)}, \(key), \(generation));
            """
            webView.evaluateJavaScript(script) { [weak self] _, error in
                guard let self, error != nil, self.renderGeneration == generation, !self.isTornDown else { return }
                self.lastPreparedGuideXmlBySemitone.removeAll()
                self.onBattleScoreState?(key, .failed)
            }
        }

        private struct ScoreIdentitySignature: Equatable {
            let renderKey: Int
            let activeSemitone: Int
            let zoom: Double
            let loopCycleIndex: Int
            let semitoneKeys: [Int]
            let primaryXml: String
            let slotXmlBySemitone: [Int: String]
        }

        private struct ReadyWaiter {
            let continuation: CheckedContinuation<Void, Never>
            let timeoutTask: Task<Void, Never>
        }

        private static let readyWaitTimeoutNanoseconds: UInt64 = 2_500_000_000

        private var lastScoreIdentitySignature: ScoreIdentitySignature?
        private var lastPreparedGuideXmlBySemitone: [Int: String] = [:]
        private var lastPreparedZoom: Double?
        private var activeScoreRenderComplete = false
        private var readyWaitContinuations: [UUID: ReadyWaiter] = [:]
        private var guideColorPrimaryInput: String?
        private var guideColorPrimaryOutput: String?
        private var guideColorInputBySemitone: [Int: String] = [:]
        private var guideColorOutputBySemitone: [Int: String] = [:]
        /// 表示用 XML キャッシュを作った時点の簡略表示フラグ。設定変更の検出にのみ使う。
        private var guideColorSimplifyFlag = EnharmonicDisplayPreferences.load()
        private var enharmonicDisplayObserver: NSObjectProtocol?
        private var lastRawMusicXMLText: String?
        private var lastRawScoreXmlBySemitone: [Int: String] = [:]

        private func prepareDisplayXml(_ raw: String) -> String {
            let simplified = EarTrainingMusicXmlEnharmonicSimplifier.simplifyMusicXml(raw)
            return EarTrainingChordOsmdMusicXmlNormalizer.applyGuideNoteColors(simplified)
        }

        private func clearGuideColorCache() {
            guideColorPrimaryInput = nil
            guideColorPrimaryOutput = nil
            guideColorInputBySemitone.removeAll(keepingCapacity: true)
            guideColorOutputBySemitone.removeAll(keepingCapacity: true)
        }

        private func guideColoredPrimary(raw: String) -> String {
            if guideColorPrimaryInput == raw, let cached = guideColorPrimaryOutput {
                return cached
            }
            let applied = prepareDisplayXml(raw)
            guideColorPrimaryInput = raw
            guideColorPrimaryOutput = applied
            return applied
        }

        private func guideColored(semitone: Int, raw: String) -> String {
            if guideColorInputBySemitone[semitone] == raw,
               let cached = guideColorOutputBySemitone[semitone] {
                return cached
            }
            let applied = prepareDisplayXml(raw)
            guideColorInputBySemitone[semitone] = raw
            guideColorOutputBySemitone[semitone] = applied
            return applied
        }

        /// 簡略表示設定が変わったときだけ呼ばれる。キャッシュを捨て、直前の生 XML で update を再実行して再描画する。
        private func handleEnharmonicDisplayChange() {
            let next = EnharmonicDisplayPreferences.load()
            guard next != guideColorSimplifyFlag else { return }
            guideColorSimplifyFlag = next
            clearGuideColorCache()
            guard let webView, !isTornDown,
                  let raw = lastRawMusicXMLText,
                  let renderKey = pendingRenderKey,
                  let measureNumber = pendingMeasureNumber else { return }
            update(
                webView: webView,
                musicXMLText: raw,
                scoreXmlBySemitone: lastRawScoreXmlBySemitone,
                activeSemitone: pendingActiveSemitone,
                loopTransposeDirection: pendingTransposeDirection,
                loopBaseSemitone: pendingTransposeBaseSemitone,
                loopCycleIndex: pendingLoopCycleIndex,
                renderKey: renderKey,
                activeMeasureNumber: measureNumber,
                measureDurationSec: pendingMeasureDurationSec,
                phraseTimelineSec: pendingPhraseTimelineSec,
                playheadAnimating: pendingPlayheadAnimating,
                zoom: pendingZoom
            )
        }

        private func guideColoredXmlBySemitone(
            scoreXmlBySemitone: [Int: String],
            fallbackMusicXMLText: String
        ) -> [Int: String] {
            if scoreXmlBySemitone.isEmpty {
                return [0: guideColoredPrimary(raw: fallbackMusicXMLText)]
            }
            var result: [Int: String] = [:]
            result.reserveCapacity(scoreXmlBySemitone.count)
            for (semitone, raw) in scoreXmlBySemitone {
                result[semitone] = guideColored(semitone: semitone, raw: raw)
            }
            return result
        }

        func invalidateForNewRenderRun(renderKey: Int) {
            guard !isTornDown else { return }
            pendingRenderKey = renderKey
            expectedReadyRenderKey = renderKey
            activeReadyRenderKey = nil
            activeScoreRenderComplete = false
            readyScoreSlots.removeAll()
            slotRenderQueue.removeAll()
            slotRenderInFlight = false
            slotRenderInFlightSemitone = nil
            lastActivatedSemitone = nil
            lastPhraseTimelineSec = nil
            lastPlayheadAnimating = nil
            lastMeasureNumber = nil
            lastScoreIdentitySignature = nil
        }

        func prepareScoreSlots(
            xmlBySemitone: [Int: String],
            activeSemitone: Int,
            renderKey: Int,
            transposeDirection: EarTrainingLoopTransposeDirection,
            baseSemitone: Int,
            cycleIndex: Int
        ) {
            let guideColored = guideColoredXmlBySemitone(
                scoreXmlBySemitone: xmlBySemitone,
                fallbackMusicXMLText: xmlBySemitone[activeSemitone] ?? xmlBySemitone.values.first ?? ""
            )
            pendingScoreXmlBySemitone = guideColored
            pendingActiveSemitone = activeSemitone
            pendingRenderKey = renderKey
            pendingTransposeDirection = transposeDirection
            pendingTransposeBaseSemitone = baseSemitone
            pendingLoopCycleIndex = cycleIndex
            expectedReadyRenderKey = renderKey

            let xmlChanged = guideColored != lastPreparedGuideXmlBySemitone
            let zoomChanged = lastPreparedZoom.map { abs($0 - pendingZoomForSlots) > 0.000_1 } ?? true
            let renderKeyChanged = lastSlotRenderKey.map { $0 != renderKey } ?? true
            let onlyAddedExtraSlots = !zoomChanged
                && !renderKeyChanged
                && !lastPreparedGuideXmlBySemitone.isEmpty
                && lastPreparedGuideXmlBySemitone.allSatisfy { key, value in
                    guideColored[key] == value
                }
            let canReuseRenderedSingleSlotZero = renderKeyChanged
                && !lastUsedScoreSlots
                && activeScoreRenderComplete
                && lastRenderedKey == renderKey
                && (lastRenderedZoom.map { abs($0 - pendingZoomForSlots) <= 0.000_1 } ?? false)
                && activeSemitone == 0
                && guideColored[0] == lastRenderedMusicXMLText

            if canReuseRenderedSingleSlotZero {
                lastPreparedGuideXmlBySemitone = guideColored
                lastPreparedZoom = pendingZoomForSlots
                readyScoreSlots = [0]
                slotRenderQueue.removeAll()
                slotRenderInFlight = false
                slotRenderInFlightSemitone = nil
                lastActivatedSemitone = 0
                activeScoreRenderComplete = true
                activeReadyRenderKey = renderKey
            } else if onlyAddedExtraSlots {
                lastPreparedGuideXmlBySemitone = guideColored
            } else if xmlChanged || zoomChanged || renderKeyChanged {
                lastPreparedGuideXmlBySemitone = guideColored
                lastPreparedZoom = pendingZoomForSlots
                activeScoreRenderComplete = false
                activeReadyRenderKey = nil
                readyScoreSlots.removeAll()
                slotRenderQueue.removeAll()
                slotRenderInFlight = false
                slotRenderInFlightSemitone = nil
                lastActivatedSemitone = nil
                if xmlChanged {
                    clearGuideColorCache()
                }
            }
            lastSlotRenderKey = renderKey
            lastUsedScoreSlots = guideColored.count > 1
            enqueueScoreSlotPreparation(
                prioritySemitones: prioritizedSlotSemitones(
                    cycleIndex: cycleIndex,
                    direction: transposeDirection,
                    baseSemitone: baseSemitone
                )
            )
            sendActiveScoreSlotIfNeeded()
            notifyReadyWaitersIfNeeded()
        }

        @MainActor
        func waitForActiveScoreReady() async {
            guard !isTornDown else { return }
            if isActiveScoreReady() {
                return
            }
            let waiterId = UUID()
            await withTaskCancellationHandler {
                await withCheckedContinuation { (continuation: CheckedContinuation<Void, Never>) in
                    guard !isTornDown, !isActiveScoreReady(), !Task.isCancelled else {
                        continuation.resume()
                        return
                    }
                    let timeoutTask = Task { @MainActor [weak self] in
                        try? await Task.sleep(nanoseconds: Self.readyWaitTimeoutNanoseconds)
                        guard !Task.isCancelled else { return }
                        self?.resumeReadyWaiter(id: waiterId, timedOut: true)
                    }
                    readyWaitContinuations[waiterId] = ReadyWaiter(
                        continuation: continuation,
                        timeoutTask: timeoutTask
                    )
                }
            } onCancel: {
                Task { @MainActor [weak self] in
                    self?.resumeReadyWaiter(id: waiterId, timedOut: false)
                }
            }
        }

        private func resumeReadyWaiter(id: UUID, timedOut: Bool) {
            guard let waiter = readyWaitContinuations.removeValue(forKey: id) else { return }
            waiter.timeoutTask.cancel()
            if timedOut {
                Log.osmd.warning("waitForActiveScoreReady timed out after 2.5s; resuming playback.")
            }
            waiter.continuation.resume()
        }

        private func resumeAllReadyWaiters() {
            let waiters = readyWaitContinuations
            readyWaitContinuations.removeAll()
            for waiter in waiters.values {
                waiter.timeoutTask.cancel()
                waiter.continuation.resume()
            }
        }

        private func isActiveScoreReady() -> Bool {
            guard htmlReady, !isTornDown else { return false }
            let usesSlots = pendingScoreXmlBySemitone.count > 1
            if usesSlots {
                guard readyScoreSlots.contains(pendingActiveSemitone) else { return false }
                if let expectedReadyRenderKey {
                    return lastSlotRenderKey == expectedReadyRenderKey
                }
                return true
            }
            guard activeScoreRenderComplete else { return false }
            if let expectedReadyRenderKey {
                return activeReadyRenderKey == expectedReadyRenderKey
            }
            return true
        }

        private func markActiveScoreReadyForCurrentRenderKey() {
            activeReadyRenderKey = pendingRenderKey
        }

        private func notifyReadyWaitersIfNeeded() {
            guard isActiveScoreReady() else { return }
            resumeAllReadyWaiters()
        }

        func setActiveScoreSlot(semitone: Int) {
            pendingActiveSemitone = semitone
            sendActiveScoreSlotIfNeeded()
        }

        private func prioritizedSlotSemitones(
            cycleIndex: Int,
            direction: EarTrainingLoopTransposeDirection,
            baseSemitone: Int
        ) -> [Int] {
            if direction == .none {
                return [
                    EarTrainingPrecisionLoop.loopSemitoneForCycle(
                        0,
                        direction: direction,
                        baseSemitone: baseSemitone
                    ),
                ]
            }
            var seen = Set<Int>()
            var result: [Int] = []
            for offset in 0...2 {
                let semitone = EarTrainingPrecisionLoop.loopSemitoneForCycle(
                    cycleIndex + offset,
                    direction: direction,
                    baseSemitone: baseSemitone
                )
                if seen.insert(semitone).inserted {
                    result.append(semitone)
                }
            }
            return result
        }

        private func enqueueSlotRenderPriority(_ semitone: Int) {
            slotRenderQueue.removeAll { $0 == semitone }
            slotRenderQueue.insert(semitone, at: 0)
        }

        private func shouldPrepareScoreSlot(_ semitone: Int, available: Set<Int>) -> Bool {
            available.contains(semitone)
                && !readyScoreSlots.contains(semitone)
                && slotRenderInFlightSemitone != semitone
        }

        private func enqueueScoreSlotPreparation(prioritySemitones: [Int]) {
            let available = Set(pendingScoreXmlBySemitone.keys)
            var merged: [Int] = []
            var seen = Set<Int>()

            for semitone in prioritySemitones {
                guard shouldPrepareScoreSlot(semitone, available: available),
                      seen.insert(semitone).inserted else { continue }
                merged.append(semitone)
            }
            for semitone in slotRenderQueue {
                guard shouldPrepareScoreSlot(semitone, available: available),
                      seen.insert(semitone).inserted else { continue }
                merged.append(semitone)
            }
            slotRenderQueue = merged
            processNextScoreSlotRender()
        }

        private func processNextScoreSlotRender() {
            guard !slotRenderInFlight, !slotRenderQueue.isEmpty, let webView, htmlReady, !isTornDown else { return }
            let semitone = slotRenderQueue.removeFirst()
            guard let xml = pendingScoreXmlBySemitone[semitone] else {
                processNextScoreSlotRender()
                return
            }
            slotRenderInFlight = true
            slotRenderInFlightSemitone = semitone
            activeScoreRenderComplete = false
            let generation = renderGeneration
            let literal = Self.javaScriptStringLiteral(xml)
            let z = Self.javascriptNumber(pendingZoomForSlots)
            let semitoneLiteral = semitone
            let script = """
            void window.JazzifyOSMD.prepareScoreSlot(\(semitoneLiteral), \(literal), \(z));
            """
            Self.evaluate(
                script,
                on: webView,
                generation: generation,
                coordinator: self
            )
        }

        private func disposeScoreSlotsIfNeeded() {
            guard let webView, htmlReady, !isTornDown else { return }
            webView.evaluateJavaScript(
                Self.voidWrappedJavaScript("window.JazzifyOSMD.disposeScoreSlots();"),
                completionHandler: nil
            )
        }

        private func sendActiveScoreSlotIfNeeded() {
            guard let webView, htmlReady, !isTornDown else { return }
            let semitone = pendingActiveSemitone
            guard readyScoreSlots.contains(semitone) else {
                enqueueSlotRenderPriority(semitone)
                processNextScoreSlotRender()
                return
            }
            guard lastActivatedSemitone != semitone else { return }
            lastActivatedSemitone = semitone
            webView.evaluateJavaScript(
                Self.voidWrappedJavaScript("window.JazzifyOSMD.setActiveScoreSlot(\(semitone));"),
                completionHandler: nil
            )
        }

        func updateDrawMeasureNumbers(_ enabled: Bool) {
            pendingDrawMeasureNumbers = enabled
            sendDrawMeasureNumbersIfNeeded()
        }

        private func sendDrawMeasureNumbersIfNeeded() {
            guard let webView, htmlReady, !isTornDown else { return }
            let enabled = pendingDrawMeasureNumbers
            guard lastSentDrawMeasureNumbers != enabled else { return }
            lastSentDrawMeasureNumbers = enabled
            let literal = enabled ? "true" : "false"
            webView.evaluateJavaScript(
                Self.voidWrappedJavaScript("window.JazzifyOSMD.setDrawMeasureNumbers(\(literal));"),
                completionHandler: nil
            )
        }

        fileprivate func retainPrewarmObserver(_ observer: PrewarmNavigationObserver) {
            prewarmObserver = observer
        }

        func attach(webView: WKWebView) {
            self.webView = webView
            if enharmonicDisplayObserver == nil {
                enharmonicDisplayObserver = NotificationCenter.default.addObserver(
                    forName: .enharmonicDisplayDidChange,
                    object: nil,
                    queue: .main
                ) { [weak self] _ in
                    self?.handleEnharmonicDisplayChange()
                }
            }
        }

        func tearDown() {
            resetScoreFeedback()
            if let enharmonicDisplayObserver {
                NotificationCenter.default.removeObserver(enharmonicDisplayObserver)
                self.enharmonicDisplayObserver = nil
            }
            isTornDown = true
            prewarmObserver?.onFinish = nil
            prewarmObserver = nil
            renderGeneration += 1
            htmlReady = false
            pendingMusicXMLText = nil
            pendingRenderKey = nil
            pendingMeasureNumber = nil
            lastSentOverlayVisible = nil
            lastSentScrollLayout = nil
            slotRenderQueue.removeAll()
            readyScoreSlots.removeAll()
            slotRenderInFlight = false
            slotRenderInFlightSemitone = nil
            lastActivatedSemitone = nil
            lastScoreIdentitySignature = nil
            lastPreparedGuideXmlBySemitone = [:]
            lastPreparedZoom = nil
            activeScoreRenderComplete = false
            activeReadyRenderKey = nil
            expectedReadyRenderKey = nil
            lastUsedScoreSlots = false
            resumeAllReadyWaiters()
            clearGuideColorCache()
            webView?.stopLoading()
            webView = nil
        }

        deinit {
            for waiter in readyWaitContinuations.values {
                waiter.timeoutTask.cancel()
                waiter.continuation.resume()
            }
            readyWaitContinuations.removeAll()
        }

        func configurePlayhead(show: Bool) {
            pendingOverlayVisible = show
            sendOverlayVisibleIfNeeded()
        }

        func updateManualScroll(enabled: Bool) {
            pendingManualScrollEnabled = enabled
            sendManualScrollEnabledIfNeeded()
        }

        private func sendManualScrollEnabledIfNeeded() {
            guard let webView, htmlReady, !isTornDown else { return }
            let enabled = pendingManualScrollEnabled
            guard lastSentManualScrollEnabled != enabled else { return }
            lastSentManualScrollEnabled = enabled
            let literal = enabled ? "true" : "false"
            webView.evaluateJavaScript(
                Self.voidWrappedJavaScript(
                    "window.JazzifyOSMD.setManualScrollEnabled(\(literal));"
                ),
                completionHandler: nil
            )
        }

        func updateScrollConfig(
            scrollLayout: EarTrainingOsmdScrollLayout,
            countInDurationSec: Double,
            maxOsmdMeasure: Int
        ) {
            self.countInDurationSec = countInDurationSec
            self.maxOsmdMeasure = max(1, maxOsmdMeasure)
            if lastSentScrollLayout != scrollLayout {
                pendingScrollLayout = scrollLayout
            }
            sendScrollConfigIfNeeded()
        }

        private var pendingScrollLayout: EarTrainingOsmdScrollLayout?

        private func sendScrollConfigIfNeeded() {
            guard let webView, htmlReady, !isTornDown else { return }
            var scripts: [String] = []
            if let layout = pendingScrollLayout {
                pendingScrollLayout = nil
                lastSentScrollLayout = layout
                let playheadLiteral = String(format: "%.10g", Double(layout.playheadPx))
                let anchorLiteral = layout.anchorToMeasureLeft ? "true" : "false"
                scripts.append(
                    "window.JazzifyOSMD.setScrollLayout(\(playheadLiteral), \(anchorLiteral));"
                )
            }
            if lastCountInDurationSec.map({ abs($0 - countInDurationSec) > 0.000_1 }) ?? true {
                lastCountInDurationSec = countInDurationSec
                scripts.append(
                    "window.JazzifyOSMD.setCountInDurationSec(\(Self.javascriptNumber(countInDurationSec)));"
                )
            }
            if lastMaxOsmdMeasure != maxOsmdMeasure {
                lastMaxOsmdMeasure = maxOsmdMeasure
                scripts.append("window.JazzifyOSMD.setMaxMeasureNumber(\(maxOsmdMeasure));")
            }
            guard !scripts.isEmpty else { return }
            webView.evaluateJavaScript(
                Self.voidWrappedJavaScript(scripts.joined(separator: "\n")),
                completionHandler: nil
            )
        }

        func syncPlayhead(
            phraseTimelineSec: Double,
            activeMeasureNumber: Int,
            measureDurationSec: Double,
            animating: Bool
        ) {
            guard !isTornDown else { return }
            pendingMeasureNumber = activeMeasureNumber
            pendingMeasureDurationSec = measureDurationSec
            pendingPhraseTimelineSec = phraseTimelineSec
            pendingPlayheadAnimating = animating
            guard let webView, htmlReady else { return }
            var scripts: [String] = []
            if lastMeasureDurationSec.map({ abs($0 - measureDurationSec) > 0.000_1 }) ?? true {
                lastMeasureDurationSec = measureDurationSec
                let durationLiteral = Self.javascriptNumber(measureDurationSec)
                scripts.append("window.JazzifyOSMD.setMeasureDurationSec(\(durationLiteral));")
            }
            let measureChanged = lastMeasureNumber != activeMeasureNumber
            if measureChanged {
                lastMeasureNumber = activeMeasureNumber
                scripts.append("window.JazzifyOSMD.setActiveMeasure(\(activeMeasureNumber));")
            }
            appendPlayheadTimelineScriptIfNeeded(
                to: &scripts,
                timelineSec: phraseTimelineSec,
                animating: animating,
                measureChanged: measureChanged
            )
            guard !scripts.isEmpty else { return }
            let generation = renderGeneration
            Self.evaluate(
                scripts.joined(separator: "\n"),
                on: webView,
                generation: generation,
                coordinator: self
            )
        }

        private func appendPlayheadTimelineScriptIfNeeded(
            to scripts: inout [String],
            timelineSec: Double,
            animating: Bool,
            measureChanged: Bool
        ) {
            let shouldPush = EarTrainingOsmdScoreScroll.shouldResyncPlayheadTimeline(
                previousTimelineSec: lastPhraseTimelineSec,
                nextTimelineSec: timelineSec,
                previousAnimating: lastPlayheadAnimating,
                nextAnimating: animating,
                measureChanged: measureChanged
            )
            lastPhraseTimelineSec = timelineSec
            lastPlayheadAnimating = animating
            guard shouldPush else { return }
            let timelineLiteral = Self.javascriptNumber(timelineSec)
            let animatingLiteral = animating ? "true" : "false"
            scripts.append(
                "window.JazzifyOSMD.setPlayheadTimeline(\(timelineLiteral), \(animatingLiteral));"
            )
        }

        /// 可視状態が変わったときだけ JS へ反映。非同期 render 完了後は `resyncOverlayAfterRender` から再適用する。
        private func sendOverlayVisibleIfNeeded() {
            guard let webView, htmlReady, !isTornDown else { return }
            let show = pendingOverlayVisible
            guard lastSentOverlayVisible != show else { return }
            lastSentOverlayVisible = show
            let visible = show ? "true" : "false"
            webView.evaluateJavaScript(
                "void (window.JazzifyOSMD && window.JazzifyOSMD.setScoreOverlayVisible(\(visible)));",
                completionHandler: nil
            )
        }

        /// renderMusicXML の .then 後、開始時にキャプチャした overlay ではなく現在の pending を反映する。
        private func resyncOverlayAfterRender() {
            guard !isTornDown, htmlReady else { return }
            lastSentOverlayVisible = nil
            lastMeasureNumber = nil
            lastPhraseTimelineSec = nil
            lastPlayheadAnimating = nil
            sendOverlayVisibleIfNeeded()
        }

        func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
            guard !isTornDown else { return }
            guard message.name == EarTrainingOSMDScoreWebView.osmdRenderScriptMessageName else { return }
            let body = message.body as? [String: Any]
            let type = body?["type"] as? String ?? "unknown"
            let detail = body?["detail"] as? String ?? ""
            switch type {
            case "battleActive", "battleWindowReady", "battleFailed":
                guard Int(detail) == renderGeneration, let key = pendingRenderKey else { return }
                if type == "battleActive" {
                    activeBattleGeneration = renderGeneration
                    feedbackEpoch = nil
                    resyncOverlayAfterRender()
                    flushPendingMeasureUpdatesIfReady()
                    onBattleScoreState?(key, .active)
                } else {
                    onBattleScoreState?(key, type == "battleWindowReady" ? .windowReady : .failed)
                }
            case "loadStart", "xmlLoaded", "renderProgress":
                if let value = Double(detail) {
                    DispatchQueue.main.async { [weak self] in
                        self?.onRenderProgress?(value)
                    }
                }
            case "ready":
                if let value = Double(detail) {
                    DispatchQueue.main.async { [weak self] in
                        self?.onRenderProgress?(value)
                    }
                }
                activeScoreRenderComplete = true
                markActiveScoreReadyForCurrentRenderKey()
                notifyReadyWaitersIfNeeded()
                Log.osmd.debug("OSMD score render ready: \(detail, privacy: .public)")
            case "slotReady":
                if let semitone = Int(detail) {
                    readyScoreSlots.insert(semitone)
                    slotRenderInFlight = false
                    slotRenderInFlightSemitone = nil
                    if EarTrainingOsmdScoreScroll.shouldSendActiveScoreSlotOnSlotReady(
                        preparedSlotCount: pendingScoreXmlBySemitone.count
                    ) {
                        sendActiveScoreSlotIfNeeded()
                    }
                    processNextScoreSlotRender()
                    notifyReadyWaitersIfNeeded()
                }
            case "slotActivated":
                guard webView != nil else { return }
                activeScoreRenderComplete = true
                markActiveScoreReadyForCurrentRenderKey()
                resyncOverlayAfterRender()
                flushPendingMeasureUpdatesIfReady()
                notifyReadyWaitersIfNeeded()
            case "setupComplete":
                guard webView != nil else { return }
                activeScoreRenderComplete = true
                markActiveScoreReadyForCurrentRenderKey()
                resyncOverlayAfterRender()
                flushPendingMeasureUpdatesIfReady()
                notifyReadyWaitersIfNeeded()
            case "playheadState":
                Log.osmd.debug("OSMD playheadState: \(detail, privacy: .public)")
            case "layoutDiagnostics":
#if DEBUG
                Log.osmd.debug("OSMD layoutDiagnostics: \(detail, privacy: .public)")
#endif
            case "error":
                Log.osmd.error("OSMD score render error: \(detail, privacy: .public)")
                slotRenderInFlight = false
                slotRenderInFlightSemitone = nil
                processNextScoreSlotRender()
            default:
                Log.osmd.debug("OSMD score message type=\(type, privacy: .public)")
            }
        }

        fileprivate func markHtmlReady(webView: WKWebView) {
            guard !isTornDown, !htmlReady else { return }
            self.webView = webView
            prewarmObserver?.onFinish = nil
            prewarmObserver = nil
            htmlReady = true
            lastSentOverlayVisible = nil
            lastCountInDurationSec = nil
            lastMaxOsmdMeasure = nil
            lastSentScrollLayout = nil
            sendOverlayVisibleIfNeeded()
            sendScrollConfigIfNeeded()
            lastSentManualScrollEnabled = nil
            sendManualScrollEnabledIfNeeded()
            sendDrawMeasureNumbersIfNeeded()
            if !battleSlotOrder.isEmpty {
                updateBattleSlots()
            } else if pendingScoreXmlBySemitone.count > 1 {
                prepareScoreSlots(
                    xmlBySemitone: pendingScoreXmlBySemitone,
                    activeSemitone: pendingActiveSemitone,
                    renderKey: pendingRenderKey ?? 0,
                    transposeDirection: pendingTransposeDirection,
                    baseSemitone: pendingTransposeBaseSemitone,
                    cycleIndex: pendingLoopCycleIndex
                )
            } else {
                flushPending(webView: webView)
            }
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation?) {
            markHtmlReady(webView: webView)
        }

        func update(
            webView: WKWebView,
            musicXMLText: String,
            scoreXmlBySemitone: [Int: String],
            activeSemitone: Int,
            loopTransposeDirection: EarTrainingLoopTransposeDirection,
            loopBaseSemitone: Int,
            loopCycleIndex: Int,
            renderKey: Int,
            activeMeasureNumber: Int,
            measureDurationSec: Double,
            phraseTimelineSec: Double?,
            playheadAnimating: Bool?,
            zoom: Double
        ) {
            guard !isTornDown else { return }

            lastRawMusicXMLText = musicXMLText
            lastRawScoreXmlBySemitone = scoreXmlBySemitone
            let semitoneKeys = scoreXmlBySemitone.isEmpty
                ? [0]
                : scoreXmlBySemitone.keys.sorted()
            pendingMusicXMLText = guideColoredPrimary(raw: musicXMLText)
            let xmlBySemitone = guideColoredXmlBySemitone(
                scoreXmlBySemitone: scoreXmlBySemitone,
                fallbackMusicXMLText: musicXMLText
            )
            pendingScoreXmlBySemitone = xmlBySemitone
            pendingActiveSemitone = activeSemitone
            pendingTransposeDirection = loopTransposeDirection
            pendingTransposeBaseSemitone = loopBaseSemitone
            pendingLoopCycleIndex = loopCycleIndex
            let runChanged = pendingRenderKey != renderKey
            pendingRenderKey = renderKey
            pendingMeasureNumber = activeMeasureNumber
            pendingMeasureDurationSec = measureDurationSec
            if runChanged || phraseTimelineSec != nil {
                pendingPhraseTimelineSec = phraseTimelineSec
                pendingPlayheadAnimating = playheadAnimating
            }
            pendingZoom = zoom
            pendingZoomForSlots = zoom

            let identity = ScoreIdentitySignature(
                renderKey: renderKey,
                activeSemitone: activeSemitone,
                zoom: zoom,
                loopCycleIndex: loopCycleIndex,
                semitoneKeys: semitoneKeys,
                primaryXml: pendingMusicXMLText ?? "",
                slotXmlBySemitone: xmlBySemitone
            )
            let identityChanged = identity != lastScoreIdentitySignature
            if identityChanged {
                let onlyAddedExtraSlots = Self.isAdditiveSlotSignatureUpdate(
                    previous: lastScoreIdentitySignature,
                    next: identity
                )
                lastScoreIdentitySignature = identity
                expectedReadyRenderKey = renderKey
                if !onlyAddedExtraSlots {
                    activeReadyRenderKey = nil
                    activeScoreRenderComplete = false
                }
            }

            guard htmlReady else { return }

            if !battleSlotOrder.isEmpty {
                if identityChanged {
                    updateBattleSlots()
                } else {
                    flushPendingMeasureUpdatesIfReady()
                }
                return
            }
            if identityChanged {
                if pendingScoreXmlBySemitone.count > 1 || !scoreXmlBySemitone.isEmpty {
                    prepareScoreSlots(
                        xmlBySemitone: scoreXmlBySemitone,
                        activeSemitone: activeSemitone,
                        renderKey: renderKey,
                        transposeDirection: loopTransposeDirection,
                        baseSemitone: loopBaseSemitone,
                        cycleIndex: loopCycleIndex
                    )
                } else {
                    flushPending(webView: webView)
                }
            } else {
                flushPendingMeasureUpdatesIfReady()
                if pendingScoreXmlBySemitone.count > 1 || !scoreXmlBySemitone.isEmpty {
                    sendActiveScoreSlotIfNeeded()
                }
            }
        }

        private func flushPendingMeasureUpdatesIfReady() {
            guard let webView, htmlReady, !isTornDown else { return }
            flushPendingMeasureUpdates(webView: webView)
        }

        private func flushPendingMeasureUpdates(webView: WKWebView) {
            guard !isTornDown, htmlReady else { return }
            guard let measure = pendingMeasureNumber else { return }
            var scripts: [String] = []
            let nextMeasureDurationSec = pendingMeasureDurationSec
            if lastMeasureDurationSec.map({ abs($0 - nextMeasureDurationSec) > 0.000_1 }) ?? true {
                lastMeasureDurationSec = nextMeasureDurationSec
                let durationLiteral = Self.javascriptNumber(nextMeasureDurationSec)
                scripts.append("window.JazzifyOSMD.setMeasureDurationSec(\(durationLiteral));")
            }
            let measureChanged = lastMeasureNumber != measure
            if measureChanged {
                lastMeasureNumber = measure
                scripts.append("window.JazzifyOSMD.setActiveMeasure(\(measure));")
            }
            if let timelineSec = pendingPhraseTimelineSec,
               let animating = pendingPlayheadAnimating {
                appendPlayheadTimelineScriptIfNeeded(
                    to: &scripts,
                    timelineSec: timelineSec,
                    animating: animating,
                    measureChanged: measureChanged
                )
            }
            guard !scripts.isEmpty else { return }
            let generation = renderGeneration
            Self.evaluate(
                scripts.joined(separator: "\n"),
                on: webView,
                generation: generation,
                coordinator: self
            )
        }

        private func flushPending(webView: WKWebView) {
            guard !isTornDown, htmlReady else { return }
            guard let xml = pendingMusicXMLText,
                  let key = pendingRenderKey,
                  let measure = pendingMeasureNumber else { return }
            let nextZoom = pendingZoom
            let nextMeasureDurationSec = pendingMeasureDurationSec
            let nextUsesScoreSlots = pendingScoreXmlBySemitone.count > 1
            let needsRender = EarTrainingOsmdScoreScroll.shouldRenderSingleScore(
                EarTrainingOsmdScoreScroll.SingleScoreRenderDecisionInput(
                    lastRenderedMusicXMLText: lastRenderedMusicXMLText,
                    nextMusicXMLText: xml,
                    lastRenderedZoom: lastRenderedZoom,
                    nextZoom: nextZoom,
                    lastRenderedKey: lastRenderedKey,
                    nextRenderKey: key,
                    lastUsedScoreSlots: lastUsedScoreSlots,
                    nextUsesScoreSlots: nextUsesScoreSlots
                )
            )
            if needsRender {
                renderGeneration += 1
                let generation = renderGeneration
                activeScoreRenderComplete = false
                activeReadyRenderKey = nil
                expectedReadyRenderKey = key
                readyScoreSlots.removeAll()
                lastActivatedSemitone = nil
                lastSlotRenderKey = nil
                slotRenderQueue.removeAll()
                slotRenderInFlight = false
                slotRenderInFlightSemitone = nil
                lastRenderedMusicXMLText = xml
                lastRenderedKey = key
                lastRenderedZoom = nextZoom
                lastMeasureNumber = measure
                lastMeasureDurationSec = nextMeasureDurationSec
                lastUsedScoreSlots = false
                let literal = Self.javaScriptStringLiteral(xml)
                let z = Self.javascriptNumber(nextZoom)
                let durationLiteral = Self.javascriptNumber(nextMeasureDurationSec)
                let script = """
                void window.JazzifyOSMD.renderMusicXML(\(literal), \(z)).then(function(applied) {
                  if (!applied) {
                    return;
                  }
                  window.JazzifyOSMD.setMeasureDurationSec(\(durationLiteral));
                  try {
                    var handler =
                      window.webkit &&
                      window.webkit.messageHandlers &&
                      window.webkit.messageHandlers.osmdRender;
                    if (handler) {
                      handler.postMessage({ type: 'setupComplete', detail: '' });
                    }
                  } catch (_e) {
                    /* no-op */
                  }
                });
                """
                Self.evaluate(
                    script,
                    on: webView,
                    generation: generation,
                    coordinator: self
                )
                return
            }
            var scripts: [String] = []
            if lastMeasureDurationSec.map({ abs($0 - nextMeasureDurationSec) > 0.000_1 }) ?? true {
                lastMeasureDurationSec = nextMeasureDurationSec
                let durationLiteral = Self.javascriptNumber(nextMeasureDurationSec)
                scripts.append("window.JazzifyOSMD.setMeasureDurationSec(\(durationLiteral));")
            }
            let measureChanged = lastMeasureNumber != measure
            if measureChanged {
                lastMeasureNumber = measure
                scripts.append("window.JazzifyOSMD.setActiveMeasure(\(measure));")
            }
            if let timelineSec = pendingPhraseTimelineSec,
               let animating = pendingPlayheadAnimating {
                appendPlayheadTimelineScriptIfNeeded(
                    to: &scripts,
                    timelineSec: timelineSec,
                    animating: animating,
                    measureChanged: measureChanged
                )
            }
            guard !scripts.isEmpty else { return }
            let generation = renderGeneration
            Self.evaluate(
                scripts.joined(separator: "\n"),
                on: webView,
                generation: generation,
                coordinator: self
            )
        }

        private static func isAdditiveSlotSignatureUpdate(
            previous: ScoreIdentitySignature?,
            next: ScoreIdentitySignature
        ) -> Bool {
            guard let previous else { return false }
            guard previous.renderKey == next.renderKey,
                  previous.activeSemitone == next.activeSemitone,
                  abs(previous.zoom - next.zoom) <= 0.000_1,
                  previous.loopCycleIndex == next.loopCycleIndex,
                  previous.primaryXml == next.primaryXml,
                  !previous.slotXmlBySemitone.isEmpty else {
                return false
            }
            return previous.slotXmlBySemitone.allSatisfy { key, value in
                next.slotXmlBySemitone[key] == value
            }
        }

        /// WKWebView は Promise 等を Swift に返せず Code=5 になるため、式の評価結果を void に潰す。
        private static func voidWrappedJavaScript(_ script: String) -> String {
            """
            (function() {
            \(script)
            })();
            """
        }

        private static func evaluate(
            _ script: String,
            on webView: WKWebView,
            generation: Int,
            coordinator: Coordinator,
            onSuccess: ((Coordinator) -> Void)? = nil
        ) {
            guard !coordinator.isTornDown, coordinator.renderGeneration == generation else { return }
            webView.evaluateJavaScript(voidWrappedJavaScript(script)) { _, error in
                if let error {
                    guard !coordinator.isTornDown, coordinator.renderGeneration == generation else { return }
                    Log.osmd.error("evaluateJavaScript failed: \(String(describing: error), privacy: .public)")
                    if coordinator.slotRenderInFlight {
                        coordinator.slotRenderInFlight = false
                        coordinator.slotRenderInFlightSemitone = nil
                        coordinator.processNextScoreSlotRender()
                    }
                    return
                }
                guard !coordinator.isTornDown, coordinator.renderGeneration == generation else { return }
                onSuccess?(coordinator)
            }
        }

        private static func javascriptNumber(_ value: Double) -> String {
            if !value.isFinite {
                return "1"
            }
            return String(value)
        }

        private static func javaScriptStringLiteral(_ value: String) -> String {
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
    }

    internal static func embeddedScorePageHTML(for layout: EarTrainingOsmdScrollLayout) -> String {
        let fitWindowEnabled = layout.fitWindow != nil
        let fitWindowMinVisible = layout.fitWindow?.minVisibleMeasures
            ?? EarTrainingOsmdScoreScroll.windowMinVisibleMeasuresIOS
        let fitWindowStep = layout.fitWindow?.stepMeasures
            ?? EarTrainingOsmdScoreScroll.windowStepMeasures
        return htmlTemplate
            .replacingOccurrences(of: "__PLAYHEAD_PX__", with: String(format: "%.10g", Double(layout.playheadPx)))
            .replacingOccurrences(of: "__ANCHOR_TO_MEASURE_LEFT__", with: layout.anchorToMeasureLeft ? "true" : "false")
            .replacingOccurrences(
                of: "__MIN_FIT_SCALE__",
                with: String(format: "%.10g", Double(EarTrainingOsmdScoreScroll.precisionMinFitScale))
            )
            .replacingOccurrences(of: "__FIT_WINDOW_ENABLED__", with: fitWindowEnabled ? "true" : "false")
            .replacingOccurrences(of: "__FIT_WINDOW_MIN_VISIBLE__", with: String(fitWindowMinVisible))
            .replacingOccurrences(of: "__FIT_WINDOW_STEP__", with: String(fitWindowStep))
            .replacingOccurrences(
                of: "__WINDOW_DENSE_FALLBACK_SCALE__",
                with: String(format: "%.10g", Double(EarTrainingOsmdScoreScroll.windowDenseFallbackScale))
            )
            .replacingOccurrences(
                of: "__WINDOW_DENSE_FALLBACK_MEASURES__",
                with: String(EarTrainingOsmdScoreScroll.windowDenseFallbackMeasures)
            )
    }

    static let chordSymbolLabelsScript = #"""
    const CHORD_SYMBOL_TICK_EPSILON = 1e-6;
    const chordSymbolOverrideMap = new WeakMap();
    let originalCalculateChordText = null;

    function chordSymbolDirectChild(parent, localName) {
      for (let i = 0; i < parent.children.length; i += 1) {
        const child = parent.children[i];
        if (child && child.localName === localName) {
          return child;
        }
      }
      return null;
    }

    function chordSymbolDirectChildren(parent, localName) {
      const result = [];
      for (let i = 0; i < parent.children.length; i += 1) {
        const child = parent.children[i];
        if (child && child.localName === localName) {
          result.push(child);
        }
      }
      return result;
    }

    function chordSymbolDirectChildText(parent, localName) {
      const child = chordSymbolDirectChild(parent, localName);
      return child && child.textContent ? child.textContent.trim() : null;
    }

    function chordSymbolParsePositiveInt(raw, fallback) {
      if (!raw) return fallback;
      const parsed = parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
    }

    function chordSymbolParseFiniteNumber(raw, fallback) {
      if (!raw) return fallback;
      const parsed = parseFloat(raw);
      return Number.isFinite(parsed) ? parsed : fallback;
    }

    function chordSymbolDegreeAlterToAscii(alter) {
      if (alter === -2) return 'bb';
      if (alter === -1) return 'b';
      if (alter === 1) return '#';
      if (alter === 2) return 'x';
      if (alter < -2) return 'b'.repeat(Math.abs(alter));
      if (alter > 2) return '#'.repeat(alter);
      return '';
    }

    function chordSymbolNormalizeAccidentalText(text) {
      return text
        .replace(/♭/g, 'b')
        .replace(/♯/g, '#')
        .replace(/𝄫/g, 'bb')
        .replace(/𝄪/g, 'x')
        .replace(/\s+/g, '')
        .toLowerCase();
    }

    function chordSymbolIsDegreeInKindText(normalizedKindText, degreeType, alterText, valueText) {
      if (!normalizedKindText) return false;
      if (degreeType === 'subtract') {
        return normalizedKindText.includes('omit' + valueText)
          || normalizedKindText.includes('no' + valueText);
      }
      const token = (alterText + valueText).toLowerCase();
      if (!token) return false;
      let searchFrom = 0;
      while (searchFrom < normalizedKindText.length) {
        const idx = normalizedKindText.indexOf(token, searchFrom);
        if (idx < 0) return false;
        const prev = idx > 0 ? normalizedKindText[idx - 1] : '';
        const next = idx + token.length < normalizedKindText.length
          ? normalizedKindText[idx + token.length]
          : '';
        const prevCollision = alterText === '' && (prev === 'b' || prev === '#');
        const nextIsDigit = next >= '0' && next <= '9';
        if (!prevCollision && !nextIsDigit) return true;
        searchFrom = idx + 1;
      }
      return false;
    }

    function buildHarmonyOverrideFromElement(harmonyEl) {
      const kindEl = chordSymbolDirectChild(harmonyEl, 'kind');
      if (!kindEl) return null;
      const kindValue = (kindEl.textContent || '').trim().toLowerCase();
      const isNoneKind = kindValue === 'none';
      if (!kindEl.hasAttribute('text')) return null;
      const kindText = (kindEl.getAttribute('text') || '').trim();
      if (isNoneKind) {
        return { kindText: kindText, suffix: kindText, isNoneKind: true };
      }

      const normalizedKindText = chordSymbolNormalizeAccidentalText(kindText);
      const degreeElements = chordSymbolDirectChildren(harmonyEl, 'degree');
      const missingParts = [];
      for (let i = 0; i < degreeElements.length; i += 1) {
        const degreeEl = degreeElements[i];
        const valueText = chordSymbolDirectChildText(degreeEl, 'degree-value');
        if (!valueText) continue;
        const alter = Math.round(chordSymbolParseFiniteNumber(
          chordSymbolDirectChildText(degreeEl, 'degree-alter'),
          0
        ));
        const degreeTypeEl = chordSymbolDirectChild(degreeEl, 'degree-type');
        const degreeType = (degreeTypeEl && degreeTypeEl.textContent ? degreeTypeEl.textContent : '')
          .trim()
          .toLowerCase();
        const degreeTypeTextAttr = degreeTypeEl && degreeTypeEl.hasAttribute('text')
          ? (degreeTypeEl.getAttribute('text') || '').trim()
          : null;
        const alterText = chordSymbolDegreeAlterToAscii(alter);
        if (chordSymbolIsDegreeInKindText(normalizedKindText, degreeType, alterText, valueText)) {
          continue;
        }
        if (degreeTypeTextAttr !== null && degreeTypeTextAttr.length > 0) {
          missingParts.push(degreeTypeTextAttr + alterText + valueText);
        } else if (degreeType === 'subtract') {
          missingParts.push('omit ' + alterText + valueText);
        } else {
          missingParts.push(alterText + valueText);
        }
      }
      const suffix = missingParts.length > 0
        ? kindText + '(' + missingParts.join(',') + ')'
        : kindText;
      return { kindText: kindText, suffix: suffix, isNoneKind: false };
    }

    function extractHarmonyXmlTextOverrides(xmlText) {
      const result = new Map();
      if (typeof DOMParser === 'undefined' || !xmlText || !xmlText.trim()) {
        return result;
      }
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlText, 'application/xml');
      if (doc.querySelector('parsererror')) {
        return result;
      }
      const parts = chordSymbolDirectChildren(doc.documentElement, 'part');
      let partStaffOffset = 0;

      for (let pi = 0; pi < parts.length; pi += 1) {
        const measures = chordSymbolDirectChildren(parts[pi], 'measure');
        let divisions = 1;
        let partStaves = 1;
        for (let measureIndex = 0; measureIndex < measures.length; measureIndex += 1) {
          const measure = measures[measureIndex];
          let cursorBeat = 0;
          let order = 0;
          const entriesByStaff = new Map();

          for (let ci = 0; ci < measure.children.length; ci += 1) {
            const child = measure.children[ci];
            const tag = child.localName;
            if (tag === 'attributes') {
              const divisionsRaw = chordSymbolDirectChildText(child, 'divisions');
              if (divisionsRaw) {
                divisions = chordSymbolParsePositiveInt(divisionsRaw, divisions);
              }
              const stavesRaw = chordSymbolDirectChildText(child, 'staves');
              if (stavesRaw) {
                partStaves = chordSymbolParsePositiveInt(stavesRaw, partStaves);
              }
            } else if (tag === 'note') {
              const isGrace = chordSymbolDirectChild(child, 'grace') !== null;
              const isChord = chordSymbolDirectChild(child, 'chord') !== null;
              if (!isGrace && !isChord) {
                const dur = chordSymbolParseFiniteNumber(chordSymbolDirectChildText(child, 'duration'), 0);
                cursorBeat += dur / Math.max(1, divisions);
              }
            } else if (tag === 'forward') {
              const dur = chordSymbolParseFiniteNumber(chordSymbolDirectChildText(child, 'duration'), 0);
              cursorBeat += dur / Math.max(1, divisions);
            } else if (tag === 'backup') {
              const dur = chordSymbolParseFiniteNumber(chordSymbolDirectChildText(child, 'duration'), 0);
              cursorBeat = Math.max(0, cursorBeat - dur / Math.max(1, divisions));
            } else if (tag === 'harmony') {
              const staff = chordSymbolParsePositiveInt(chordSymbolDirectChildText(child, 'staff'), 1);
              const globalStaffIndex = partStaffOffset + (staff - 1);
              const list = entriesByStaff.get(globalStaffIndex) || [];
              list.push({
                beat: cursorBeat,
                order: order,
                override: buildHarmonyOverrideFromElement(child)
              });
              order += 1;
              entriesByStaff.set(globalStaffIndex, list);
            }
          }

          if (entriesByStaff.size > 0) {
            const measureMap = result.get(measureIndex) || new Map();
            entriesByStaff.forEach(function (list, globalStaffIndex) {
              list.sort(function (left, right) {
                const diff = left.beat - right.beat;
                if (Math.abs(diff) > CHORD_SYMBOL_TICK_EPSILON) return diff;
                return left.order - right.order;
              });
              measureMap.set(globalStaffIndex, list.map(function (item) { return item.override; }));
            });
            result.set(measureIndex, measureMap);
          }
        }
        partStaffOffset += partStaves;
      }
      return result;
    }

    function formatOverriddenChordSymbolText(osmdLib, chordSymbolContainer, override, transposeHalftones, keyInstruction) {
      const ChordSymbolEnum = osmdLib.ChordSymbolEnum;
      const AccidentalEnum = osmdLib.AccidentalEnum;
      const Pitch = osmdLib.Pitch;
      const MusicSheetCalculator = osmdLib.MusicSheetCalculator;
      if (override.isNoneKind || (ChordSymbolEnum && chordSymbolContainer.ChordKind === ChordSymbolEnum.none)) {
        return typeof override.kindText === 'string' ? override.kindText : null;
      }
      if (typeof override.kindText !== 'string' || typeof override.suffix !== 'string') {
        return null;
      }
      const transposeCalc = MusicSheetCalculator && MusicSheetCalculator.transposeCalculator;
      function formatPitch(pitch) {
        const resolved = transposeCalc
          ? transposeCalc.transposePitch(pitch, keyInstruction, transposeHalftones)
          : pitch;
        let label = Pitch.getNoteEnumString(resolved.FundamentalNote);
        if (resolved.Accidental !== AccidentalEnum.NONE) {
          label += chordSymbolContainer.getTextForAccidental(resolved.Accidental);
        }
        return label;
      }
      let text = formatPitch(chordSymbolContainer.RootPitch) + override.suffix;
      if (chordSymbolContainer.BassPitch) {
        text += '/' + formatPitch(chordSymbolContainer.BassPitch);
      }
      return text;
    }

    function ensureCalculateChordTextPatched(osmdLib) {
      const ChordSymbolContainer = osmdLib && osmdLib.ChordSymbolContainer;
      if (!ChordSymbolContainer || originalCalculateChordText !== null) {
        return;
      }
      const orig = ChordSymbolContainer.calculateChordText;
      if (typeof orig !== 'function') {
        return;
      }
      originalCalculateChordText = orig;
      ChordSymbolContainer.calculateChordText = function (
        chordSymbolContainer,
        transposeHalftones,
        keyInstruction
      ) {
        const override = chordSymbolOverrideMap.get(chordSymbolContainer);
        if (override) {
          const formatted = formatOverriddenChordSymbolText(
            osmdLib,
            chordSymbolContainer,
            override,
            transposeHalftones,
            keyInstruction
          );
          if (formatted !== null) {
            return formatted;
          }
        }
        return orig(chordSymbolContainer, transposeHalftones, keyInstruction);
      };
    }

    function installEarTrainingOsmdChordSymbolLabels(osmdInst, xmlText) {
      const osmdLib = window.opensheetmusicdisplay;
      const sheet = osmdInst && osmdInst.Sheet;
      const sourceMeasures = sheet && sheet.SourceMeasures;
      if (!osmdLib || !sourceMeasures || !sourceMeasures.length) {
        return;
      }
      const overridesByMeasure = extractHarmonyXmlTextOverrides(xmlText);
      if (overridesByMeasure.size === 0) {
        return;
      }
      ensureCalculateChordTextPatched(osmdLib);
      overridesByMeasure.forEach(function (measureOverrides, measureIndex) {
        const sourceMeasure = sourceMeasures[measureIndex];
        const containers = sourceMeasure && sourceMeasure.VerticalSourceStaffEntryContainers;
        if (!containers || !containers.length) {
          return;
        }
        measureOverrides.forEach(function (overrideList, globalStaffIndex) {
          if (!overrideList.length) return;
          let overrideIndex = 0;
          for (let ci = 0; ci < containers.length; ci += 1) {
            const staffEntries = containers[ci] && containers[ci].StaffEntries;
            const staffEntry = staffEntries && staffEntries[globalStaffIndex];
            const chordContainers = staffEntry && staffEntry.ChordContainers;
            if (!chordContainers || !chordContainers.length) continue;
            for (let ki = 0; ki < chordContainers.length; ki += 1) {
              if (overrideIndex >= overrideList.length) break;
              const override = overrideList[overrideIndex];
              overrideIndex += 1;
              const chordContainer = chordContainers[ki];
              if (chordContainer && override) {
                chordSymbolOverrideMap.set(chordContainer, override);
              }
            }
          }
        });
      });
    }
    """#

    private static let htmlTemplate = """
    <!doctype html>
    <html>
    <head>
      <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
      <style>
        html, body {
          margin: 0;
          width: 100%;
          height: 100%;
          overflow: hidden;
          background: transparent;
          color: #fff;
          font-family: -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif;
        }
        #viewport {
          position: fixed;
          inset: 0;
          overflow: hidden;
          background: transparent;
        }
        #score-content {
          position: absolute;
          left: 0;
          top: 0;
          min-width: 100%;
          transform-origin: left top;
          will-change: transform;
        }
        .score-slot-wrapper {
          transform-origin: left top;
        }
        #score {
          position: relative;
          min-width: 100%;
        }
        #score canvas, #score svg {
          display: block;
          background: transparent !important;
        }
        #measure-highlight {
          position: absolute;
          top: 0;
          bottom: 0;
          left: 0;
          width: 0;
          background: transparent;
          pointer-events: none;
          z-index: 9;
          display: none;
          overflow: hidden;
        }
        #measure-playhead {
          display: none;
          position: absolute;
          top: 0;
          bottom: 0;
          left: 0;
          width: 2px;
          background: rgba(255, 0, 0, 0.95);
          pointer-events: none;
          z-index: 10;
          will-change: transform;
        }
        #status {
          position: fixed;
          inset: 0;
          display: none;
          place-items: center;
          color: rgba(255, 255, 255, 0.7);
          font-size: 13px;
          pointer-events: none;
        }
        .status-panel {
          width: 72%;
          max-width: 220px;
          text-align: center;
        }
        .status-track {
          height: 6px;
          margin-top: 8px;
          overflow: hidden;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.15);
        }
        #status-bar {
          width: 0%;
          height: 100%;
          border-radius: 999px;
          background: linear-gradient(90deg, #6366f1 0%, #a855f7 100%);
          transition: width 0.3s ease-out;
        }
      </style>
      <script src="opensheetmusicdisplay.min.js"></script>
      <script src="osmdBattleFeedback.js"></script>
    </head>
    <body>
      <div id="viewport">
        <div id="measure-highlight"></div>
        <div id="measure-playhead"></div>
        <div id="score-content"></div>
        <div id="status">
          <div class="status-panel">
            <div id="status-label">Loading OSMD...</div>
            <div class="status-track"><div id="status-bar"></div></div>
          </div>
        </div>
      </div>
      <script>
        (function() {
          const viewport = document.getElementById('viewport');
          const scoreContent = document.getElementById('score-content');
          const playheadElement = document.getElementById('measure-playhead');
          const status = document.getElementById('status');
          const statusLabel = document.getElementById('status-label');
          const statusBar = document.getElementById('status-bar');
          let score = null;
          let drawMeasureNumbersEnabled = false;
          let slotsBySemitone = {};
          let activeSemitone = 0;
          let PLAYHEAD_PX = __PLAYHEAD_PX__;
          let ANCHOR_TO_MEASURE_LEFT = __ANCHOR_TO_MEASURE_LEFT__;
          const MIN_FIT_SCALE = __MIN_FIT_SCALE__;
          const FIT_WINDOW_ENABLED = __FIT_WINDOW_ENABLED__;
          const FIT_WINDOW_MIN_VISIBLE = __FIT_WINDOW_MIN_VISIBLE__;
          const FIT_WINDOW_STEP = __FIT_WINDOW_STEP__;
          const WINDOW_DENSE_FALLBACK_SCALE = __WINDOW_DENSE_FALLBACK_SCALE__;
          const WINDOW_DENSE_FALLBACK_MEASURES = __WINDOW_DENSE_FALLBACK_MEASURES__;
          let osmd = null;
          let measureCentersByNumber = {};
          let measureBoundsByNumber = {};
          // 窓フィット倍率は全小節走査で決まるため、入力が変わらない限り使い回す。
          const fitScaleCache = { bounds: null, cssScale: 0, viewportWidth: 0, maxMeasureNumber: 0, scale: 1 };
          let scoreWidth = 0;
          let cssScale = 1;
          let effectiveScale = 1;
          let overlayVisible = false;
          let activeMeasureNumber = 1;
          let currentScrollOffset = 0;
          let measureDurationSec = 2;
          let countInDurationSec = 0;
          let maxMeasureNumber = 1;
          let manualScrollEnabled = false;
          let manualScrollOffsetPx = 0;
          let manualDragActive = false;
          let manualDragStartClientX = 0;
          let manualDragStartOffsetPx = 0;

          function finiteNum(value) {
            return typeof value === 'number' && Number.isFinite(value) ? value : null;
          }

          function resolveOsmdLayoutScaleFactorFromOsmd(osmdInst) {
            const zoomRaw = osmdInst && (osmdInst.Zoom !== undefined ? osmdInst.Zoom : osmdInst.zoom);
            const zoom = finiteNum(zoomRaw);
            const safeZoom = zoom !== null && zoom > 0 ? zoom : 1;
            return 10 * safeZoom;
          }

          function resolveOsmdLayoutScaleFactor() {
            return resolveOsmdLayoutScaleFactorFromOsmd(osmd);
          }

          const OSMD_PLACEMENT_BELOW = 1;
          const PENDING_DEFAULT_Y_KEY = '__earTrainingPendingDefaultYXml';

          function resolveDefaultYLaneY(defaultYXml, yOffset) {
            return -defaultYXml / 10 + (yOffset || 0);
          }

          function staffLineHasMultiExpression(staffLine, multiExpression) {
            const exprs = staffLine && staffLine.AbstractExpressions;
            if (!Array.isArray(exprs)) {
              return false;
            }
            for (let i = 0; i < exprs.length; i += 1) {
              if (exprs[i] && exprs[i].sourceMultiExpression === multiExpression) {
                return true;
              }
            }
            return false;
          }

          function enableEarTrainingOsmdWordsLayoutRules(osmdInst) {
            const rules = osmdInst && (osmdInst.EngravingRules || osmdInst.rules);
            if (!rules) {
              return;
            }
            rules.PlaceWordsInsideStafflineFromXml = true;
          }

          function createFixedDefaultYLabel(
            calculator,
            osmdLib,
            staffLine,
            relativePosition,
            text,
            fontStyle,
            placement,
            fontHeight,
            textAlignment,
            spacing
          ) {
            const rules = calculator.rules;
            const LabelCtor = osmdLib.Label;
            const GraphicalLabelCtor = osmdLib.GraphicalLabel;
            const PointF2DCtor = osmdLib.PointF2D;
            const TextAlignmentEnum = osmdLib.TextAlignmentEnum;
            const label = new LabelCtor(text, textAlignment);
            label.fontStyle = fontStyle;
            label.fontHeight = fontHeight;
            const graphicalLabel = new GraphicalLabelCtor(
              label,
              fontHeight,
              label.textAlignment,
              rules,
              staffLine.PositionAndShape
            );
            const marginScale = 1.1;
            if (placement === OSMD_PLACEMENT_BELOW) {
              graphicalLabel.Label.textAlignment = TextAlignmentEnum.LeftTop;
            }
            graphicalLabel.setLabelPositionAndShapeBorders();
            graphicalLabel.PositionAndShape.BorderMarginBottom *= marginScale;
            graphicalLabel.PositionAndShape.BorderMarginTop *= marginScale;
            graphicalLabel.PositionAndShape.BorderMarginLeft *= marginScale;
            graphicalLabel.PositionAndShape.BorderMarginRight *= marginScale;

            let xPos = relativePosition.x;
            let left = xPos + graphicalLabel.PositionAndShape.BorderMarginLeft;
            let right = xPos + graphicalLabel.PositionAndShape.BorderMarginRight;
            const staffWidth =
              staffLine.PositionAndShape && staffLine.PositionAndShape.Size
                ? staffLine.PositionAndShape.Size.width
                : 0;
            const measureRightMargin = rules.MeasureRightMargin || 0;
            if (right > staffWidth && staffWidth > 0) {
              right = staffWidth - measureRightMargin;
              const marginWidth = graphicalLabel.PositionAndShape.MarginSize
                ? graphicalLabel.PositionAndShape.MarginSize.width
                : 0;
              xPos =
                right -
                marginWidth -
                graphicalLabel.PositionAndShape.BorderMarginLeft;
              left = xPos + graphicalLabel.PositionAndShape.BorderMarginLeft;
              right = xPos + graphicalLabel.PositionAndShape.BorderMarginRight;
            }

            const pendingDefaultY = calculator[PENDING_DEFAULT_Y_KEY];
            const defaultYXml = finiteNum(pendingDefaultY) || 0;
            const yOffset = rules.PlaceWordsInsideStafflineYOffset || 0;
            const y = resolveDefaultYLaneY(defaultYXml, yOffset);
            graphicalLabel.PositionAndShape.RelativePosition = new PointF2DCtor(xPos, y);

            const skyCalc = staffLine.SkyBottomLineCalculator;
            if (skyCalc) {
              const bottom =
                graphicalLabel.PositionAndShape.BorderMarginBottom + y + spacing;
              if (placement === OSMD_PLACEMENT_BELOW) {
                skyCalc.updateBottomLineInRange(left, right, bottom);
              } else {
                const top =
                  graphicalLabel.PositionAndShape.BorderMarginTop + y - spacing;
                skyCalc.updateSkyLineInRange(left, right, top);
              }
            }
            return graphicalLabel;
          }

          \(chordSymbolLabelsScript)

          function installEarTrainingOsmdWordsLayout(osmdInst) {
            const osmdLib = window.opensheetmusicdisplay;
            const graphicSheet = osmdInst && osmdInst.GraphicSheet;
            const calculator =
              graphicSheet &&
              (graphicSheet.calculator || graphicSheet.GetCalculator);
            if (!calculator || !osmdLib) {
              return;
            }
            if (calculator[PENDING_DEFAULT_Y_KEY] === undefined) {
              calculator[PENDING_DEFAULT_Y_KEY] = null;
            }

            const originalMoodAndUnknown =
              calculator.calculateMoodAndUnknownExpression.bind(calculator);
            const originalCalculateLabel = calculator.calculateLabel.bind(calculator);
            const TextAlignmentEnum = osmdLib.TextAlignmentEnum;

            calculator.calculateLabel = function (
              staffLine,
              relativePosition,
              text,
              fontStyle,
              placement,
              fontHeight,
              textAlignment,
              spacing
            ) {
              const pendingDefaultY = calculator[PENDING_DEFAULT_Y_KEY];
              if (pendingDefaultY === null || pendingDefaultY === undefined) {
                return originalCalculateLabel(
                  staffLine,
                  relativePosition,
                  text,
                  fontStyle,
                  placement,
                  fontHeight,
                  textAlignment,
                  spacing
                );
              }
              return createFixedDefaultYLabel(
                calculator,
                osmdLib,
                staffLine,
                relativePosition,
                text,
                fontStyle,
                placement,
                fontHeight,
                textAlignment || TextAlignmentEnum.CenterBottom,
                spacing || 0
              );
            };

            calculator.calculateMoodAndUnknownExpression = function (
              multiExpression,
              measureIndex,
              staffIndex
            ) {
              const measureRow = calculator.graphicalMusicSheet.MeasureList[measureIndex];
              const graphicMeasure = measureRow && measureRow[staffIndex];
              const staffLine = graphicMeasure && graphicMeasure.ParentStaffLine;
              if (!staffLine) {
                return;
              }
              const moodCount =
                multiExpression.MoodList && multiExpression.MoodList.length
                  ? multiExpression.MoodList.length
                  : 0;
              const unknownCount =
                multiExpression.UnknownList && multiExpression.UnknownList.length
                  ? multiExpression.UnknownList.length
                  : 0;
              if (moodCount === 0 && unknownCount === 0) {
                return;
              }
              if (staffLineHasMultiExpression(staffLine, multiExpression)) {
                return;
              }
              const unknownList = multiExpression.UnknownList || [];
              const defaultYXml =
                unknownList[0] && unknownList[0].defaultYXml !== undefined
                  ? unknownList[0].defaultYXml
                  : null;
              const useFixedDefaultY =
                typeof defaultYXml === 'number' &&
                Number.isFinite(defaultYXml) &&
                defaultYXml < 0;
              if (useFixedDefaultY) {
                calculator[PENDING_DEFAULT_Y_KEY] = defaultYXml;
              }
              try {
                originalMoodAndUnknown(multiExpression, measureIndex, staffIndex);
              } finally {
                calculator[PENDING_DEFAULT_Y_KEY] = null;
              }
            };
          }

          function readMeasureList(osmdInst) {
            const gs = osmdInst && osmdInst.GraphicSheet;
            if (!gs) return [];
            const raw = gs.MeasureList || gs.measureList;
            return Array.isArray(raw) ? raw : [];
          }

          function assignMeasureLayout(measureNumber, noteMinX, noteMaxX, measureMinX, measureMaxX, centers, bounds) {
            const left = Number.isFinite(measureMinX) ? measureMinX : noteMinX;
            const right = Number.isFinite(measureMaxX) ? measureMaxX : noteMaxX;
            if (!Number.isFinite(left) || !Number.isFinite(right)) {
              return;
            }
            centers[measureNumber] = (left + right) / 2;
            const entry = { left: left, right: right };
            if (Number.isFinite(noteMinX)) {
              entry.noteLeft = noteMinX;
            }
            if (Number.isFinite(noteMaxX)) {
              entry.noteRight = noteMaxX;
            }
            bounds[measureNumber] = entry;
          }

          function resolveGraphicMeasureNumber(measure, fallbackOrdinal) {
            const direct = finiteNum(measure.MeasureNumber);
            if (direct !== null && direct > 0) {
              return Math.floor(direct);
            }
            const src =
              measure.parentSourceMeasure &&
              finiteNum(measure.parentSourceMeasure.MeasureNumber);
            if (src !== null && src > 0) {
              return Math.floor(src);
            }
            return fallbackOrdinal;
          }

          function mergeMeasureBoundsEntry(entry, noteMinX, noteMaxX, measureMinX, measureMaxX) {
            const left = Number.isFinite(measureMinX) ? measureMinX : noteMinX;
            const right = Number.isFinite(measureMaxX) ? measureMaxX : noteMaxX;
            if (!Number.isFinite(left) || !Number.isFinite(right)) {
              return;
            }
            entry.left = Math.min(entry.left, left);
            entry.right = Math.max(entry.right, right);
            if (Number.isFinite(noteMinX)) {
              entry.noteLeft =
                entry.noteLeft === undefined ? noteMinX : Math.min(entry.noteLeft, noteMinX);
            }
            if (Number.isFinite(noteMaxX)) {
              entry.noteRight =
                entry.noteRight === undefined ? noteMaxX : Math.max(entry.noteRight, noteMaxX);
            }
          }

          function measureSurfaceUnscaledWidth(surface) {
            if (!surface) return 0;
            return surface.clientWidth || (surface.width && surface.width.baseVal && surface.width.baseVal.value)
              || Number(surface.getAttribute('width')) || surface.getBoundingClientRect().width || 0;
          }

          function collectMeasureCentersFromMeasureList(gs, surface, viewportWidth, scaleFactor) {
            const renderedWidth = measureSurfaceUnscaledWidth(surface);
            const layoutScale = typeof scaleFactor === 'number' && Number.isFinite(scaleFactor) && scaleFactor > 0
              ? scaleFactor
              : resolveOsmdLayoutScaleFactor();
            const centers = {};
            const bounds = {};
            let maxX = 0;

            const list = readMeasureList({ GraphicSheet: gs });
            let measureOrdinal = 0;
            for (let measureIndex = 0; measureIndex < list.length; measureIndex += 1) {
              const row = list[measureIndex] || [];
              const measures = row.filter(Boolean);
              if (measures.length === 0) continue;

              measureOrdinal += 1;
              const measureNumber = battleGeneration > 0
                ? measureOrdinal : resolveGraphicMeasureNumber(measures[0], measureOrdinal);

              let noteMinX = Number.POSITIVE_INFINITY;
              let noteMaxX = Number.NEGATIVE_INFINITY;
              let measureMinX = Number.POSITIVE_INFINITY;
              let measureMaxX = Number.NEGATIVE_INFINITY;

              for (let mi = 0; mi < measures.length; mi += 1) {
                const measure = measures[mi];

                const measureX = finiteNum(measure.PositionAndShape && measure.PositionAndShape.AbsolutePosition && measure.PositionAndShape.AbsolutePosition.x);
                const measureWidth = finiteNum(measure.PositionAndShape && measure.PositionAndShape.BorderRight) || 0;
                if (measureX !== null) {
                  const scaledMeasureX = measureX * layoutScale;
                  measureMinX = Math.min(measureMinX, scaledMeasureX);
                  measureMaxX = Math.max(measureMaxX, scaledMeasureX + measureWidth * layoutScale);
                  maxX = Math.max(maxX, measureMaxX);
                }
                const staffEntries = measure.staffEntries || [];
                for (let si = 0; si < staffEntries.length; si += 1) {
                  const entry = staffEntries[si];
                  const gves = entry.graphicalVoiceEntries || [];
                  for (let gi = 0; gi < gves.length; gi += 1) {
                    const voiceEntry = gves[gi];
                    const notes = voiceEntry.notes || [];
                    for (let ni = 0; ni < notes.length; ni += 1) {
                      const note = notes[ni];
                      const src = note.sourceNote;
                      const hasPitch =
                        !!(src && (src.Pitch || src.pitch || src.TransposedPitch || src.transposedPitch));
                      if (!hasPitch) continue;
                      const nx = finiteNum(note.PositionAndShape && note.PositionAndShape.AbsolutePosition && note.PositionAndShape.AbsolutePosition.x);
                      if (nx !== null) {
                        const sx = nx * layoutScale;
                        noteMinX = Math.min(noteMinX, sx);
                        noteMaxX = Math.max(noteMaxX, sx);
                        maxX = Math.max(maxX, sx);
                      }
                    }
                  }
                }
              }

              if (Number.isFinite(noteMinX) && Number.isFinite(noteMaxX)) {
                const existing = bounds[measureNumber];
                if (existing) {
                  mergeMeasureBoundsEntry(existing, noteMinX, noteMaxX, measureMinX, measureMaxX);
                  centers[measureNumber] = (existing.left + existing.right) / 2;
                } else {
                  assignMeasureLayout(measureNumber, noteMinX, noteMaxX, measureMinX, measureMaxX, centers, bounds);
                }
              } else if (Number.isFinite(measureMinX) && Number.isFinite(measureMaxX)) {
                const existing = bounds[measureNumber];
                if (existing) {
                  mergeMeasureBoundsEntry(existing, noteMinX, noteMaxX, measureMinX, measureMaxX);
                  centers[measureNumber] = (existing.left + existing.right) / 2;
                } else {
                  assignMeasureLayout(measureNumber, noteMinX, noteMaxX, measureMinX, measureMaxX, centers, bounds);
                }
              }
            }

            return {
              measureCentersByNumber: centers,
              measureBoundsByNumber: bounds,
              scoreWidth: Math.max(viewportWidth, renderedWidth, maxX + viewportWidth / 2),
            };
          }

          function collectMeasureCentersFromStaffLines(gs, surface, viewportWidth, scaleFactor) {
            const renderedWidth = measureSurfaceUnscaledWidth(surface);
            const layoutScale = typeof scaleFactor === 'number' && Number.isFinite(scaleFactor) && scaleFactor > 0
              ? scaleFactor
              : resolveOsmdLayoutScaleFactor();
            const byNumberBounds = {};
            let maxX = 0;

            const pages = (gs && gs.MusicPages) || [];

            function ensureBounds(num) {
              if (!byNumberBounds[num]) {
                byNumberBounds[num] = {
                  nMin: Number.POSITIVE_INFINITY,
                  nMax: Number.NEGATIVE_INFINITY,
                  mMin: Number.POSITIVE_INFINITY,
                  mMax: Number.NEGATIVE_INFINITY,
                };
              }
              return byNumberBounds[num];
            }

            for (let pi = 0; pi < pages.length; pi += 1) {
              const systems = pages[pi].MusicSystems || [];
              for (let syi = 0; syi < systems.length; syi += 1) {
                const staffLines = systems[syi].StaffLines || [];
                if (staffLines.length === 0) continue;
                let measureCount = 0;
                for (let li = 0; li < staffLines.length; li += 1) {
                  const len = (staffLines[li].Measures || []).length;
                  if (len > measureCount) measureCount = len;
                }
                for (let mi = 0; mi < measureCount; mi += 1) {
                  const mn = mi + 1;
                  const b = ensureBounds(mn);
                  for (let li = 0; li < staffLines.length; li += 1) {
                    const measure = (staffLines[li].Measures || [])[mi];
                    if (!measure) continue;

                    const measureX = finiteNum(measure.PositionAndShape && measure.PositionAndShape.AbsolutePosition && measure.PositionAndShape.AbsolutePosition.x);
                    const measureWidth = finiteNum(measure.PositionAndShape && measure.PositionAndShape.BorderRight) || 0;
                    if (measureX !== null) {
                      const smx = measureX * layoutScale;
                      b.mMin = Math.min(b.mMin, smx);
                      b.mMax = Math.max(b.mMax, smx + measureWidth * layoutScale);
                    }

                    const staffEntries = measure.staffEntries || [];
                    for (let sei = 0; sei < staffEntries.length; sei += 1) {
                      const entry = staffEntries[sei];
                      const gves = entry.graphicalVoiceEntries || [];
                      for (let gi = 0; gi < gves.length; gi += 1) {
                        const voiceEntry = gves[gi];
                        const notes = voiceEntry.notes || [];
                        for (let ni = 0; ni < notes.length; ni += 1) {
                          const note = notes[ni];
                          const src = note.sourceNote;
                          const hasPitch =
                            !!(src && (src.Pitch || src.pitch || src.TransposedPitch || src.transposedPitch));
                          if (!hasPitch) continue;
                          const nx = finiteNum(note.PositionAndShape && note.PositionAndShape.AbsolutePosition && note.PositionAndShape.AbsolutePosition.x);
                          if (nx !== null) {
                            const sx = nx * layoutScale;
                            b.nMin = Math.min(b.nMin, sx);
                            b.nMax = Math.max(b.nMax, sx);
                            maxX = Math.max(maxX, sx);
                          }
                        }
                      }
                    }
                  }
                }
              }
            }

            const out = {};
            const boundsOut = {};
            const boundsKeys = Object.keys(byNumberBounds);
            for (let ki = 0; ki < boundsKeys.length; ki += 1) {
              const num = Number(boundsKeys[ki]);
              const b = byNumberBounds[num];
              assignMeasureLayout(num, b.nMin, b.nMax, b.mMin, b.mMax, out, boundsOut);
            }

            return {
              measureCentersByNumber: out,
              measureBoundsByNumber: boundsOut,
              scoreWidth: Math.max(viewportWidth, renderedWidth, maxX + viewportWidth / 2),
            };
          }

          function measureLayoutFromOsmdForSlot(slot) {
            const surface = slot.root.querySelector('canvas, svg');
            const graphicSheet = slot.osmd && slot.osmd.GraphicSheet;
            const viewportWidth = viewport.clientWidth || 0;
            if (!graphicSheet) {
              slot.measureCentersByNumber = {};
              slot.measureBoundsByNumber = {};
              slot.scoreWidth = viewportWidth;
              return;
            }
            const scaleFactor = resolveOsmdLayoutScaleFactorFromOsmd(slot.osmd);
            const primary = collectMeasureCentersFromMeasureList(
              graphicSheet,
              surface,
              viewportWidth,
              scaleFactor
            );
            const mnKeys = Object.keys(primary.measureCentersByNumber);
            if (mnKeys.length > 0) {
              slot.measureCentersByNumber = primary.measureCentersByNumber;
              slot.measureBoundsByNumber = primary.measureBoundsByNumber;
              slot.scoreWidth = primary.scoreWidth;
              return;
            }
            const fallback = collectMeasureCentersFromStaffLines(
              graphicSheet,
              surface,
              viewportWidth,
              scaleFactor
            );
            slot.measureCentersByNumber = fallback.measureCentersByNumber;
            slot.measureBoundsByNumber = fallback.measureBoundsByNumber;
            slot.scoreWidth = fallback.scoreWidth;
          }

          function resolveScrollAnchorX(bounds, measureNumber) {
            if (bounds) {
              if (ANCHOR_TO_MEASURE_LEFT) {
                return bounds.left;
              }
              if (Number.isFinite(bounds.noteLeft)) {
                return bounds.noteLeft;
              }
              return bounds.left;
            }
            return measureCentersByNumber[measureNumber]
              || measureCentersByNumber[1]
              || viewport.clientWidth / 2;
          }

          function computeWindowStartMeasureNumber(measureNumber) {
            const mn = Math.max(1, Math.floor(Number(measureNumber || 1)));
            const safeStep = Math.max(1, Math.floor(FIT_WINDOW_STEP || 2));
            return 1 + Math.floor((mn - 1) / safeStep) * safeStep;
          }

          function computeWindowMeasureSpanWidth(windowStart, visibleMeasures) {
            const safeVisible = Math.max(1, Math.floor(visibleMeasures));
            const windowEnd = Math.min(maxMeasureNumber, windowStart + safeVisible - 1);
            const startBounds = measureBoundsByNumber[windowStart];
            const endBounds = measureBoundsByNumber[windowEnd];
            if (!startBounds || !endBounds) {
              return null;
            }
            const width = endBounds.right - startBounds.left;
            if (!Number.isFinite(width) || width <= 0) {
              return null;
            }
            return width;
          }

          function computeWindowFitMultiplier(visibleMeasures) {
            const viewportWidth = viewport.clientWidth || 0;
            if (cssScale <= 0 || viewportWidth <= 0 || maxMeasureNumber <= 0) {
              return 1;
            }
            const safeVisible = Math.max(2, Math.floor(visibleMeasures));
            const safeStep = Math.max(1, Math.floor(FIT_WINDOW_STEP || 2));
            let maxWindowWidth = 0;
            for (let windowStart = 1; windowStart <= maxMeasureNumber; windowStart += safeStep) {
              const spanWidth = computeWindowMeasureSpanWidth(windowStart, visibleMeasures);
              if (spanWidth !== null && spanWidth > maxWindowWidth) {
                maxWindowWidth = spanWidth;
              }
            }
            if (maxWindowWidth <= 0) {
              return 1;
            }
            const fitScale = viewportWidth / (maxWindowWidth * cssScale);
            return Math.min(1, Math.max(MIN_FIT_SCALE, fitScale));
          }

          function computeWindowFitScale() {
            const viewportWidth = viewport.clientWidth || 0;
            if (
              fitScaleCache.bounds === measureBoundsByNumber &&
              fitScaleCache.cssScale === cssScale &&
              fitScaleCache.viewportWidth === viewportWidth &&
              fitScaleCache.maxMeasureNumber === maxMeasureNumber
            ) {
              return fitScaleCache.scale;
            }
            const safeMinVisible = Math.max(2, Math.floor(FIT_WINDOW_MIN_VISIBLE || 4));
            let multiplier = computeWindowFitMultiplier(safeMinVisible);
            if (multiplier < WINDOW_DENSE_FALLBACK_SCALE && safeMinVisible > WINDOW_DENSE_FALLBACK_MEASURES) {
              multiplier = computeWindowFitMultiplier(WINDOW_DENSE_FALLBACK_MEASURES);
            }
            const scale = cssScale * multiplier;
            fitScaleCache.bounds = measureBoundsByNumber;
            fitScaleCache.cssScale = cssScale;
            fitScaleCache.viewportWidth = viewportWidth;
            fitScaleCache.maxMeasureNumber = maxMeasureNumber;
            fitScaleCache.scale = scale;
            return scale;
          }

          function invalidateFitScaleCache() {
            fitScaleCache.bounds = null;
            fitScaleCache.cssScale = 0;
            fitScaleCache.viewportWidth = 0;
            fitScaleCache.maxMeasureNumber = 0;
            fitScaleCache.scale = 1;
          }

          function readViewportDimensions() {
            return {
              width: viewport.clientWidth || 0,
              height: viewport.clientHeight || 0,
            };
          }

          function computeCssScaleForMeasuredHeight(measuredHeight, zoomValue, viewportHeight) {
            const safeHeight =
              typeof measuredHeight === 'number' && Number.isFinite(measuredHeight)
                ? measuredHeight
                : 0;
            const vh =
              typeof viewportHeight === 'number' && Number.isFinite(viewportHeight)
                ? viewportHeight
                : 0;
            if (safeHeight <= 0 || vh <= 0) {
              return 1;
            }
            const aggressiveShrink =
              typeof zoomValue === 'number' && Number.isFinite(zoomValue) && zoomValue <= 0.5;
            const targetHeight = Math.max(48, vh * (aggressiveShrink ? 0.92 : 0.98));
            if (safeHeight <= targetHeight) {
              return 1;
            }
            return Math.max(0.28, targetHeight / safeHeight);
          }

          function postLayoutDiagnostics(reason, slot) {
            if (!slot) {
              return;
            }
            const dims = readViewportDimensions();
            postOsmdMessage(
              'layoutDiagnostics',
              JSON.stringify({
                reason: String(reason || ''),
                semitone: slot.semitone,
                viewportWidth: dims.width,
                viewportHeight: dims.height,
                layoutViewportWidth: slot.layoutViewportWidth,
                layoutViewportHeight: slot.layoutViewportHeight,
                measuredContentHeight: slot.measuredContentHeight,
                zoom: slot.zoom,
                cssScale: slot.cssScale,
                effectiveScale:
                  slot.semitone === resolveVisibleSemitone(activeSemitone)
                    ? effectiveScale
                    : slot.effectiveScale,
                boundsCount: Object.keys(slot.measureBoundsByNumber || {}).length,
              })
            );
          }

          function slotLayoutMatchesViewport(slot) {
            if (!slot) {
              return false;
            }
            const dims = readViewportDimensions();
            if (dims.width <= 0 || dims.height <= 0) {
              return false;
            }
            if (!(slot.measuredContentHeight > 0)) {
              return false;
            }
            return (
              slot.layoutViewportWidth === dims.width && slot.layoutViewportHeight === dims.height
            );
          }

          function refitSlotLayout(slot, reason) {
            if (!slot || !slot.osmd) {
              return false;
            }
            const dims = readViewportDimensions();
            if (dims.width <= 0 || dims.height <= 0) {
              return false;
            }
            const isBackground = slot.semitone !== activeSemitone;
            if (!(slot.measuredContentHeight > 0)) {
              if (!isBackground && scoreContent) {
                scoreContent.style.transform = 'translate3d(0, 0, 0) scale(1)';
              }
              slot.measuredContentHeight = measureContentHeightForRoot(slot.root, isBackground);
            }
            const nextCssScale = computeCssScaleForMeasuredHeight(
              slot.measuredContentHeight,
              slot.zoom,
              dims.height
            );
            const viewportChanged =
              slot.layoutViewportWidth !== dims.width || slot.layoutViewportHeight !== dims.height;
            const cssChanged = Math.abs(slot.cssScale - nextCssScale) > 0.0001;
            if (!viewportChanged && !cssChanged && slot.measureBoundsByNumber[1]) {
              return true;
            }
            slot.cssScale = nextCssScale;
            slot.layoutViewportWidth = dims.width;
            slot.layoutViewportHeight = dims.height;
            measureLayoutFromOsmdForSlot(slot);
            slot.root.style.width = slot.scoreWidth + 'px';
            const visibleSemitone = resolveVisibleSemitone(activeSemitone);
            if (slot.semitone === visibleSemitone) {
              bindSlot(slot);
              invalidateFitScaleCache();
              refreshEffectiveScale();
              slot.effectiveScale = effectiveScale;
              persistGlobalsToActiveSlot();
              applyIdleScoreLayout();
              updateMeasureHighlight(false);
            }
            postLayoutDiagnostics(reason, slot);
            return true;
          }

          let layoutResizePending = false;
          let lastObservedViewportWidth = 0;
          let lastObservedViewportHeight = 0;

          function scheduleViewportLayoutReflow() {
            if (layoutResizePending) {
              return;
            }
            layoutResizePending = true;
            requestAnimationFrame(function () {
              layoutResizePending = false;
              const dims = readViewportDimensions();
              if (dims.width <= 0 || dims.height <= 0) {
                return;
              }
              if (
                dims.width === lastObservedViewportWidth
                && dims.height === lastObservedViewportHeight
              ) {
                return;
              }
              lastObservedViewportWidth = dims.width;
              lastObservedViewportHeight = dims.height;
              const visibleSemitone = resolveVisibleSemitone(activeSemitone);
              const slot = slotsBySemitone[visibleSemitone];
              if (slot && slot.ready) {
                refitSlotLayout(slot, 'resize');
              }
            });
          }

          if (typeof ResizeObserver !== 'undefined' && viewport) {
            const viewportLayoutObserver = new ResizeObserver(function () {
              scheduleViewportLayoutReflow();
            });
            viewportLayoutObserver.observe(viewport);
          }

          function computeEffectiveScale() {
            if (FIT_WINDOW_ENABLED) {
              return computeWindowFitScale();
            }
            return cssScale;
          }

          function refreshEffectiveScale() {
            effectiveScale = computeEffectiveScale();
          }

          function snapLayoutPx(value) {
            const dpr = window.devicePixelRatio || 1;
            return Math.round(value * dpr) / dpr;
          }

          function maxScrollOffsetPx() {
            return Math.max(0, scoreWidth * effectiveScale - (viewport.clientWidth || 0));
          }

          function applyScoreTransform(scrollOffset) {
            const totalOffset = scrollOffset + manualScrollOffsetPx;
            const snapped = snapLayoutPx(totalOffset);
            const transform = 'translate3d(' + (-snapped) + 'px, 0, 0) scale(' + effectiveScale + ')';
            if (scoreContent) {
              scoreContent.style.transform = transform;
            }
          }

          function computeScrollOffset(measureNumber) {
            const mn = Math.max(1, Math.floor(Number(measureNumber || 1)));
            refreshEffectiveScale();
            const viewportWidth = viewport.clientWidth || 0;
            const maxOffset = Math.max(0, scoreWidth * effectiveScale - viewportWidth);
            if (FIT_WINDOW_ENABLED) {
              const windowStart = computeWindowStartMeasureNumber(mn);
              if (windowStart === 1) {
                return 0;
              }
              const bounds = measureBoundsByNumber[windowStart] || measureBoundsByNumber[1];
              const xPos = bounds && Number.isFinite(bounds.left)
                ? bounds.left
                : (measureCentersByNumber[windowStart]
                  || measureCentersByNumber[1]
                  || viewportWidth / 2);
              return Math.max(0, Math.min(maxOffset, xPos * effectiveScale));
            }
            const bounds = measureBoundsByNumber[mn] || measureBoundsByNumber[1];
            const xPos = resolveScrollAnchorX(bounds, mn);
            return Math.max(0, Math.min(maxOffset, xPos * effectiveScale - PLAYHEAD_PX));
          }

          function setStatusProgress(label, ratio) {
            if (statusLabel && label) {
              statusLabel.textContent = label;
            }
            if (statusBar && typeof ratio === 'number' && Number.isFinite(ratio)) {
              const clamped = Math.max(0, Math.min(1, ratio));
              statusBar.style.width = String(Math.round(clamped * 100)) + '%';
            }
            if (status) {
              status.style.display = 'grid';
            }
          }

          function postOsmdMessage(type, detail) {
            try {
              var handler =
                window.webkit &&
                window.webkit.messageHandlers &&
                window.webkit.messageHandlers.osmdRender;
              if (!handler) {
                return;
              }
              handler.postMessage({
                type: String(type || ''),
                detail: detail === undefined || detail === null ? '' : String(detail),
              });
            } catch (_e) {
              /* no-op */
            }
          }

          window.onerror = function(message, _source, _lineno, _colno, error) {
            const detail = error && error.message ? String(error.message) : String(message || 'unknown');
            postOsmdMessage('error', detail);
          };

          function relaxOsmdCompactTightSpacingForBattle(osmdInst, xmlText) {
            const rules = osmdInst && (osmdInst.EngravingRules || osmdInst.rules);
            if (!rules) {
              return;
            }
            rules.ClefRightMargin = 1;
            rules.RhythmRightMargin = 2.5;
            rules.VoiceSpacingMultiplierVexflow = 1;
            rules.VoiceSpacingAddendVexflow = 5;
            if (typeof rules.SoftmaxFactorVexFlow === 'number' && rules.SoftmaxFactorVexFlow < 10) {
              rules.SoftmaxFactorVexFlow = 10;
            }
            let xmlBetweenStaff = null;
            if (typeof xmlText === 'string' && xmlText.length > 0) {
              const twoStaff = xmlText.match(
                /<staff-layout\\b[^>]*\\bnumber="2"[^>]*>[\\s\\S]*?<staff-distance>(\\d+(?:\\.\\d+)?)<\\/staff-distance>/
              );
              const fallback = twoStaff || xmlText.match(
                /<staff-layout>[\\s\\S]*?<staff-distance>(\\d+(?:\\.\\d+)?)<\\/staff-distance>/
              );
              if (fallback && typeof rules.BetweenStaffDistance === 'number') {
                const tenths = Number.parseFloat(fallback[1]);
                if (Number.isFinite(tenths) && tenths > 0) {
                  xmlBetweenStaff = tenths / 40;
                }
              }
            }
            if (xmlBetweenStaff !== null && typeof rules.BetweenStaffDistance === 'number') {
              rules.BetweenStaffDistance = xmlBetweenStaff;
              if (typeof rules.MinSkyBottomDistBetweenStaves === 'number') {
                rules.MinSkyBottomDistBetweenStaves = Math.min(
                  rules.MinSkyBottomDistBetweenStaves,
                  xmlBetweenStaff
                );
              }
            }
          }

          function resolveVisibleSemitone(requested) {
            const slot = slotsBySemitone[requested];
            if (slot && slot.ready) {
              return requested;
            }
            const current = slotsBySemitone[activeSemitone];
            if (current && current.ready) {
              return activeSemitone;
            }
            const keys = Object.keys(slotsBySemitone);
            for (let i = 0; i < keys.length; i += 1) {
              const semitone = Number(keys[i]);
              const candidate = slotsBySemitone[semitone];
              if (candidate && candidate.ready) {
                return semitone;
              }
            }
            return requested;
          }

          function pruneScoreSlotsExcept(keepKeys) {
            const keys = Object.keys(slotsBySemitone);
            for (let i = 0; i < keys.length; i += 1) {
              const semitone = Number(keys[i]);
              if (keepKeys.includes(semitone)) {
                continue;
              }
              const slot = slotsBySemitone[semitone];
              if (slot && slot.wrapper && slot.wrapper.parentNode) {
                slot.wrapper.parentNode.removeChild(slot.wrapper);
              }
              delete slotsBySemitone[semitone];
            }
          }

          function createSlotState(semitone) {
            const wrapper = document.createElement('div');
            wrapper.className = 'score-slot-wrapper';
            wrapper.dataset.semitone = String(semitone);
            wrapper.style.position = 'absolute';
            wrapper.style.inset = '0';
            wrapper.style.opacity = '0';
            wrapper.style.pointerEvents = 'none';
            wrapper.style.transformOrigin = 'left top';
            wrapper.setAttribute('aria-hidden', 'true');
            const root = document.createElement('div');
            root.className = 'score-slot-root';
            wrapper.appendChild(root);
            scoreContent.appendChild(wrapper);
            return {
              semitone: semitone,
              wrapper: wrapper,
              root: root,
              osmd: null,
              measureCentersByNumber: {},
              measureBoundsByNumber: {},
              scoreWidth: 0,
              cssScale: 1,
              effectiveScale: 1,
              measuredContentHeight: 0,
              layoutViewportWidth: 0,
              layoutViewportHeight: 0,
              zoom: 1,
              currentScrollOffset: 0,
              manualScrollOffsetPx: 0,
              ready: false,
            };
          }

          function ensureSlot(semitone) {
            if (!slotsBySemitone[semitone]) {
              slotsBySemitone[semitone] = createSlotState(semitone);
            }
            return slotsBySemitone[semitone];
          }

          function bindSlot(slot) {
            if (!slot) return;
            score = slot.root;
            osmd = slot.osmd;
            measureCentersByNumber = slot.measureCentersByNumber;
            measureBoundsByNumber = slot.measureBoundsByNumber;
            scoreWidth = slot.scoreWidth;
            cssScale = slot.cssScale;
            effectiveScale = slot.effectiveScale;
            currentScrollOffset = slot.currentScrollOffset;
            manualScrollOffsetPx = slot.manualScrollOffsetPx;
          }

          function persistGlobalsToActiveSlot() {
            const slot = slotsBySemitone[activeSemitone];
            if (!slot) return;
            slot.osmd = osmd;
            slot.measureCentersByNumber = measureCentersByNumber;
            slot.measureBoundsByNumber = measureBoundsByNumber;
            slot.scoreWidth = scoreWidth;
            slot.cssScale = cssScale;
            slot.effectiveScale = effectiveScale;
            slot.currentScrollOffset = currentScrollOffset;
            slot.manualScrollOffsetPx = manualScrollOffsetPx;
          }

          function applySlotVisibility() {
            const visibleSemitone = resolveVisibleSemitone(activeSemitone);
            const keys = Object.keys(slotsBySemitone);
            for (let i = 0; i < keys.length; i += 1) {
              const semitone = Number(keys[i]);
              const slot = slotsBySemitone[semitone];
              const isVisible = semitone === visibleSemitone && slot.ready;
              slot.wrapper.style.opacity = isVisible ? '1' : '0';
              slot.wrapper.style.visibility = isVisible ? 'visible' : 'hidden';
              slot.wrapper.style.pointerEvents = isVisible ? 'auto' : 'none';
              slot.wrapper.setAttribute('aria-hidden', isVisible ? 'false' : 'true');
            }
          }

          function disposeScoreSlots() {
            resetFeedback();
            persistGlobalsToActiveSlot();
            const keys = Object.keys(slotsBySemitone);
            for (let i = 0; i < keys.length; i += 1) {
              const slot = slotsBySemitone[keys[i]];
              if (slot && slot.wrapper && slot.wrapper.parentNode) {
                slot.wrapper.parentNode.removeChild(slot.wrapper);
              }
            }
            slotsBySemitone = {};
            score = null;
            osmd = null;
            measureCentersByNumber = {};
            measureBoundsByNumber = {};
            scoreWidth = 0;
            cssScale = 1;
            effectiveScale = 1;
            currentScrollOffset = 0;
            manualScrollOffsetPx = 0;
            activeSemitone = 0;
            lastObservedViewportWidth = 0;
            lastObservedViewportHeight = 0;
          }

          function setDrawMeasureNumbers(enabled) {
            drawMeasureNumbersEnabled = !!enabled;
          }

          function setActiveScoreSlot(semitone, initialMeasureNumber) {
            if (slotsBySemitone[activeSemitone]) {
              persistGlobalsToActiveSlot();
            }
            activeSemitone = semitone;
            const visibleSemitone = resolveVisibleSemitone(semitone);
            const slot = slotsBySemitone[visibleSemitone];
            if (!slot || !slot.ready) {
              applySlotVisibility();
              return false;
            }
            bindSlot(slot);
            if (initialMeasureNumber !== undefined) {
              activeMeasureNumber = initialMeasureNumber;
              manualScrollOffsetPx = 0;
              cancelPlayheadTransitionRaf();
              playheadRunningMeasure = null;
              playheadTimelineConfigured = true;
              playheadAnimating = false;
              playheadAnchorSec = 0;
              phraseTimelineSec = 0;
            }
            if (battleGeneration > 0) {
              maxMeasureNumber = Math.max(1, Object.keys(measureBoundsByNumber).length);
            }
            applySlotVisibility();
            if (!refitSlotLayout(slot, 'activate')) {
              applyIdleScoreLayout();
            }
            updateMeasureHighlight(true);
            if (!battleGeneration) {
              if (visibleSemitone === semitone) pruneScoreSlotsExcept([visibleSemitone]);
              postOsmdMessage('slotActivated', String(visibleSemitone));
            }
            return true;
          }

          let battleGeneration = 0;
          let activeBattleRun = null;

          let feedback = null;

          function resetFeedback(epoch) {
            if (!feedback || (epoch !== undefined && feedback.epoch !== epoch)) return;
            feedback.binding.reset();
            feedback = null;
          }

          function stopFeedback(epoch) {
            if (feedback && feedback.epoch === epoch) feedback.binding.stop();
          }

          function bindFeedback(run, key, generation, epoch, targets) {
            const slot = slotsBySemitone[key];
            if (generation !== battleGeneration || run !== activeBattleRun || key !== activeSemitone ||
                !slot || !slot.ready || score !== slot.root || !window.createOsmdBattleFeedback) return;
            if (!feedback || feedback.epoch !== epoch || feedback.slot !== slot) {
              resetFeedback();
              const binding = window.createOsmdBattleFeedback(slot.osmd);
              binding.bind(targets);
              feedback = { binding, slot, epoch };
            }
            for (const target of targets) {
              if (target.completed) feedback.binding.hit(target.id);
            }
          }

          function currentFeedback(generation, epoch) {
            return generation === battleGeneration && feedback && feedback.epoch === epoch &&
              feedback.slot === slotsBySemitone[activeSemitone] && feedback.slot.ready &&
              feedback.slot.root === score;
          }

          function hitFeedback(generation, epoch, id) {
            if (currentFeedback(generation, epoch)) feedback.binding.hit(id);
          }

          function pulseFeedback(generation, epoch, ids, durationMs) {
            if (!currentFeedback(generation, epoch) || document.hidden) return;
            for (const id of ids) feedback.binding.pulse(id, durationMs);
          }

          document.addEventListener('visibilitychange', function () {
            if (document.hidden && feedback) feedback.binding.stop();
          });

          function syncBattleSlots(order, changes, zooms, run, generation) {
            battleGeneration = generation;
            const current = order[0];
            const isCurrent = () => generation === battleGeneration;
            const fail = () => {
              if (isCurrent()) postOsmdMessage('battleFailed', String(generation));
            };
            for (const key of order) {
              const slot = ensureSlot(key);
              const zoom = zooms[key];
              if (changes[key] !== undefined || slot.zoom !== zoom) {
                slot.xml = changes[key] ?? slot.xml;
                slot.zoom = zoom;
                slot.ready = false;
              }
            }
            if (activeBattleRun !== run || activeSemitone !== current || !slotsBySemitone[current].ready) {
              resetFeedback();
            }
            const activate = () => {
              if (activeBattleRun !== run || activeSemitone !== current || score !== slotsBySemitone[current].root) {
                setActiveScoreSlot(current, 1);
              } else {
                applySlotVisibility();
              }
              activeBattleRun = run;
              pruneScoreSlotsExcept(order);
              postOsmdMessage('battleActive', String(generation));
            };
            // キャッシュヒットならバックグラウンド描画の完了も待たずここで切り替える。
            const activated = slotsBySemitone[current].ready;
            if (activated) activate();
            void queueScoreRender(async function () {
              for (const key of order) {
                if (!isCurrent()) return;
                const slot = slotsBySemitone[key];
                if (!slot.ready) {
                  const xml = slot.xml;
                  const ok = await renderMusicXMLInternal(xml, slot.zoom, slot);
                  if (!isCurrent()) return;
                  if (!ok || !slot.measureBoundsByNumber[1]) {
                    fail();
                    return;
                  }
                  slot.ready = true;
                }
                if (key === current && !activated) activate();
              }
              if (isCurrent()) postOsmdMessage('battleWindowReady', String(generation));
            }).catch(fail);
          }

          let scoreRenderToken = 0;
          let scoreRenderChain = Promise.resolve();

          // 描画要求は必ず直列化する。並行実行すると後発の disposeScoreSlots で
          // 先発の描画中スロットが外れ、globals が空の測定結果に束縛されたまま残る。
          function queueScoreRender(task) {
            scoreRenderToken += 1;
            const token = scoreRenderToken;
            geometrySelfHealAttempted = false;
            const run = scoreRenderChain.then(function () {
              return task(token);
            });
            scoreRenderChain = run.then(
              function () { /* keep chain alive */ },
              function () { /* keep chain alive */ }
            );
            return run;
          }

          async function prepareScoreSlotInternal(semitone, xmlText, zoomValue) {
            const slot = ensureSlot(semitone);
            const renderSucceeded = await renderMusicXMLInternal(xmlText, zoomValue, slot);
            if (renderSucceeded) {
              slot.ready = true;
              postOsmdMessage('slotReady', String(semitone));
            } else if (Object.keys(slotsBySemitone).length === 1 || semitone === activeSemitone) {
              setStatusProgress('Could not render MusicXML.', 0.7);
            }
            return renderSucceeded;
          }

          function prepareScoreSlot(semitone, xmlText, zoomValue) {
            return queueScoreRender(function () {
              return prepareScoreSlotInternal(semitone, xmlText, zoomValue);
            });
          }

          function buildOsmd(targetRoot) {
            const ctor = window.opensheetmusicdisplay && window.opensheetmusicdisplay.OpenSheetMusicDisplay;
            if (!ctor) {
              throw new Error('OpenSheetMusicDisplay missing');
            }
            const osmdInst = new ctor(targetRoot || score, {
              backend: 'svg',
              autoResize: false,
              drawTitle: false,
              drawComposer: false,
              drawLyricist: false,
              drawPartNames: false,
              drawMeasureNumbers: drawMeasureNumbersEnabled,
              drawingParameters: 'compacttight',
              renderSingleHorizontalStaffline: true,
              pageFormat: 'Endless',
              defaultColorMusic: '#ffffff',
              defaultColorNotehead: '#ffffff',
              defaultColorStem: '#ffffff',
              defaultColorLabel: '#ffffff',
              defaultColorTitle: '#ffffff',
              defaultColorLyrics: '#ffffff'
            });
            const rules = osmdInst.EngravingRules || osmdInst.rules;
            if (rules && drawMeasureNumbersEnabled) {
              if (typeof rules.MeasureNumberLabelOffset === 'number') {
                rules.MeasureNumberLabelOffset = 1;
              }
            }
            return osmdInst;
          }

          function measureSurfaceHeightForRoot(root) {
            const surface = root.querySelector('canvas, svg');
            if (!surface) return 0;
            const rect = surface.getBoundingClientRect();
            return rect.height || surface.height || 0;
          }

          function measureContentHeightForRoot(root, preferUnscaledOnly) {
            const surface = root.querySelector('canvas, svg');
            if (!surface) return 0;
            if (surface.tagName && surface.tagName.toLowerCase() === 'svg') {
              try {
                const bbox = surface.getBBox();
                if (bbox.height > 0) {
                  return bbox.height;
                }
              } catch (_e) {
                /* fall through */
              }
            }
            if (preferUnscaledOnly) {
              return 0;
            }
            return measureSurfaceHeightForRoot(root);
          }

          async function renderMusicXMLInternal(xmlText, zoomValue, slot) {
            const isBackgroundSlot = slot.semitone !== activeSemitone;
            if (!isBackgroundSlot) {
              resetManualScroll();
              bindSlot(slot);
            }

            slot.root.replaceChildren();
            slot.currentScrollOffset = 0;
            slot.wrapper.style.transform = '';
            if (!isBackgroundSlot) {
              setStatusProgress('Rendering...', 0.2);
              postOsmdMessage('loadStart', '0.2');
            }

            let renderSucceeded = false;
            let completedAsActive = false;
            try {
              const OpenSheetMusicDisplay =
                window.opensheetmusicdisplay && window.opensheetmusicdisplay.OpenSheetMusicDisplay;
              if (!OpenSheetMusicDisplay) {
                if (!isBackgroundSlot) {
                  setStatusProgress('OSMD failed to load', 0.2);
                }
                postOsmdMessage('error', 'OpenSheetMusicDisplay missing');
                return;
              }

              const displayXml = xmlText;
              const z = typeof zoomValue === 'number' && Number.isFinite(zoomValue) ? zoomValue : 1;

              slot.osmd = buildOsmd(slot.root);
              enableEarTrainingOsmdWordsLayoutRules(slot.osmd);
              slot.osmd.zoom = z;
              if (!isBackgroundSlot) {
                setStatusProgress('Rendering...', 0.45);
                postOsmdMessage('loadStart', '0.45');
              }
              await slot.osmd.load(displayXml);
              if (!isBackgroundSlot) {
                setStatusProgress('Rendering...', 0.7);
                postOsmdMessage('xmlLoaded', '0.7');
              }
              relaxOsmdCompactTightSpacingForBattle(slot.osmd, displayXml);
              installEarTrainingOsmdChordSymbolLabels(slot.osmd, displayXml);
              installEarTrainingOsmdWordsLayout(slot.osmd);
              slot.osmd.render();
              await new Promise(function (resolve) {
                requestAnimationFrame(function () {
                  requestAnimationFrame(resolve);
                });
              });

              if (!isBackgroundSlot && scoreContent) {
                scoreContent.style.transform = 'translate3d(0, 0, 0) scale(1)';
              }
              await new Promise(function (resolve) {
                requestAnimationFrame(resolve);
              });

              const measured = measureContentHeightForRoot(slot.root, isBackgroundSlot);
              slot.measuredContentHeight = measured;
              slot.zoom = z;
              const dims = readViewportDimensions();
              if (measured > 0 && dims.height > 0) {
                slot.cssScale = computeCssScaleForMeasuredHeight(measured, z, dims.height);
                slot.layoutViewportWidth = dims.width;
                slot.layoutViewportHeight = dims.height;
              } else {
                slot.cssScale = 1;
                slot.layoutViewportWidth = 0;
                slot.layoutViewportHeight = 0;
              }

              measureLayoutFromOsmdForSlot(slot);
              slot.root.style.width = slot.scoreWidth + 'px';

              completedAsActive = slot.semitone === activeSemitone
                || Object.keys(slotsBySemitone).length === 1;
              if (completedAsActive) {
                bindSlot(slot);
                if (slotLayoutMatchesViewport(slot)) {
                  invalidateFitScaleCache();
                  refreshEffectiveScale();
                  slot.effectiveScale = effectiveScale;
                  applyIdleScoreLayout();
                  postLayoutDiagnostics(
                    isBackgroundSlot ? 'render-background' : 'render-active',
                    slot
                  );
                } else {
                  refitSlotLayout(slot, isBackgroundSlot ? 'render-background' : 'render-active');
                }
              } else {
                postLayoutDiagnostics('render-background', slot);
              }
              renderSucceeded = true;
            } catch (err) {
              const msg = err && err.message ? String(err.message) : String(err);
              if (!isBackgroundSlot) {
                setStatusProgress('Could not render MusicXML.', 0.7);
              }
              postOsmdMessage('error', msg);
            } finally {
              if (renderSucceeded && completedAsActive) {
                setStatusProgress('Rendering...', 1);
                postOsmdMessage('renderProgress', '1');
                status.style.display = 'none';
              }
            }
            return renderSucceeded;
          }

          // 後続要求で追い越された描画は false を返し、譜面のアクティベートと
          // ready 通知を行わない（Swift 側の再生開始待ちは勝者の ready だけで解除する）。
          function renderMusicXML(xmlText, zoomValue) {
            return queueScoreRender(async function (token) {
              disposeScoreSlots();
              await prepareScoreSlotInternal(0, xmlText, zoomValue);
              if (token !== scoreRenderToken) {
                return false;
              }
              setActiveScoreSlot(0);
              postOsmdMessage('ready', '1');
              return true;
            });
          }

          function countInPlayheadProgress(timelineSec) {
            if (timelineSec >= 0 || countInDurationSec <= 0) {
              return 0;
            }
            return Math.max(0, Math.min(1, (timelineSec + countInDurationSec) / countInDurationSec));
          }

          function measureAnchorX(bounds) {
            if (Number.isFinite(bounds.noteLeft) && bounds.noteLeft > bounds.left) {
              return bounds.noteLeft;
            }
            return bounds.left;
          }

          function measureHighlightGeometry(measureNumber) {
            const mn = Math.max(1, Math.floor(Number(measureNumber || 1)));
            const bounds = measureBoundsByNumber[mn] || measureBoundsByNumber[1];
            if (!bounds || !Number.isFinite(bounds.left) || !Number.isFinite(bounds.right)) {
              return null;
            }
            const measureWidth = bounds.right - bounds.left;
            if (!Number.isFinite(measureWidth) || measureWidth <= 0) {
              return null;
            }
            const highlightWidthPx = measureWidth * effectiveScale;
            const highlightLeftPx = bounds.left * effectiveScale - currentScrollOffset - manualScrollOffsetPx;
            const noteOffsetPx = Math.max(
              0,
              Math.min(highlightWidthPx, (measureAnchorX(bounds) - bounds.left) * effectiveScale)
            );
            const nextBounds = measureBoundsByNumber[mn + 1];
            const rawNextOffsetPx = nextBounds
              ? (measureAnchorX(nextBounds) - bounds.left) * effectiveScale
              : highlightWidthPx;
            // 改行で次小節が左へ戻る譜面では小節右端を終点にする。
            const nextNoteOffsetPx = Math.max(
              noteOffsetPx,
              Number.isFinite(rawNextOffsetPx) && rawNextOffsetPx > highlightWidthPx
                ? rawNextOffsetPx
                : highlightWidthPx
            );
            return {
              leftPx: highlightLeftPx,
              widthPx: highlightWidthPx,
              noteOffsetPx: noteOffsetPx,
              nextNoteOffsetPx: nextNoteOffsetPx
            };
          }

          let lastPlayheadStateMeasure = null;
          let geometrySelfHealAttempted = false;

          function trySelfHealMeasureGeometry() {
            if (geometrySelfHealAttempted) {
              return false;
            }
            const visibleSemitone = resolveVisibleSemitone(activeSemitone);
            const slot = slotsBySemitone[visibleSemitone];
            if (!slot || !slot.ready || !slot.osmd || !slot.osmd.GraphicSheet) {
              return false;
            }
            geometrySelfHealAttempted = true;
            measureLayoutFromOsmdForSlot(slot);
            slot.root.style.width = slot.scoreWidth + 'px';
            if (slot.semitone === activeSemitone || Object.keys(slotsBySemitone).length === 1) {
              bindSlot(slot);
              refreshEffectiveScale();
            }
            return true;
          }

          function postPlayheadStateIfNeeded(measureNumber, geometry, forcePlayheadRestart, selfHealed) {
            const mn = Math.max(1, Math.floor(Number(measureNumber || 1)));
            if (mn !== lastPlayheadStateMeasure || !!forcePlayheadRestart) {
              lastPlayheadStateMeasure = mn;
              postOsmdMessage(
                'playheadState',
                JSON.stringify({
                  measure: mn,
                  overlayVisible: overlayVisible,
                  hasGeometry: !!geometry,
                  effectiveScale: effectiveScale,
                  playheadTimelineConfigured: playheadTimelineConfigured,
                  boundsCount: Object.keys(measureBoundsByNumber).length,
                  activeSemitone: activeSemitone,
                  slotCount: Object.keys(slotsBySemitone).length,
                  selfHealed: !!selfHealed,
                })
              );
            }
          }

          function updateMeasureHighlight(forcePlayheadRestart) {
            const highlight = document.getElementById('measure-highlight');
            if (!highlight) {
              return;
            }
            if (!overlayVisible) {
              postPlayheadStateIfNeeded(activeMeasureNumber, null, forcePlayheadRestart, false);
              highlight.style.display = 'none';
              playheadElement.style.display = 'none';
              cancelPlayheadTransitionRaf();
              playheadRunningMeasure = null;
              return;
            }
            let geometry = measureHighlightGeometry(activeMeasureNumber);
            let selfHealed = false;
            if (!geometry) {
              selfHealed = trySelfHealMeasureGeometry();
              if (selfHealed) {
                geometry = measureHighlightGeometry(activeMeasureNumber);
              }
            }
            postPlayheadStateIfNeeded(activeMeasureNumber, geometry, forcePlayheadRestart, selfHealed);
            if (!geometry) {
              highlight.style.display = 'none';
              playheadElement.style.display = 'none';
              return;
            }
            highlight.style.left = geometry.leftPx + 'px';
            highlight.style.width = geometry.widthPx + 'px';
            highlight.style.display = 'block';
            playheadElement.style.display = 'block';
            updatePlayheadPosition(geometry, !!forcePlayheadRestart);
          }

          let phraseTimelineSec = 0;
          let playheadAnimating = false;
          let playheadTimelineConfigured = false;
          let playheadRunningMeasure = null;
          let playheadTransitionRaf = null;
          let playheadAnchorSec = 0;
          let playheadAnchorPerfMs = 0;

          function currentTimelineSec() {
            if (!playheadAnimating) {
              return phraseTimelineSec;
            }
            return playheadAnchorSec + (performance.now() - playheadAnchorPerfMs) / 1000;
          }

          function cancelPlayheadTransitionRaf() {
            if (playheadTransitionRaf !== null) {
              cancelAnimationFrame(playheadTransitionRaf);
              playheadTransitionRaf = null;
            }
          }

          function setPlayheadTransform(xPx) {
            const playhead = playheadElement;
            if (!playhead) {
              return;
            }
            playhead.style.transform = 'translate3d(' + xPx + 'px, 0, 0)';
          }

          function computeProgressInMeasure() {
            const timelineSec = currentTimelineSec();
            if (timelineSec < 0) {
              return countInPlayheadProgress(timelineSec);
            }
            const mn = Math.max(1, Math.floor(Number(activeMeasureNumber || 1)));
            const safeDur = Math.max(1e-6, measureDurationSec);
            const timeInMeasure = timelineSec - (mn - 1) * safeDur;
            return Math.max(0, Math.min(1, timeInMeasure / safeDur));
          }

          function updatePlayheadPosition(geometry, forceRestart) {
            const playhead = playheadElement;
            if (!playhead || !overlayVisible) {
              return;
            }
            const widthPx = Number.isFinite(geometry.widthPx) ? geometry.widthPx : 0;
            const baseLeftPx = Number.isFinite(geometry.leftPx) ? geometry.leftPx : 0;
            if (!playheadTimelineConfigured) {
              restartPlayheadAnimationLegacy(baseLeftPx, widthPx);
              return;
            }
            const progress = computeProgressInMeasure();
            const inCountInPhase = currentTimelineSec() < 0;
            const mn = Math.max(1, Math.floor(Number(activeMeasureNumber || 1)));
            const startPx = 0;
            const endPx = inCountInPhase ? 0 : widthPx;
            const innerLeftPx = startPx + progress * (endPx - startPx);
            const animating = playheadAnimating && overlayVisible && !inCountInPhase;
            if (!animating) {
              cancelPlayheadTransitionRaf();
              playheadRunningMeasure = null;
              playhead.style.transition = 'none';
              setPlayheadTransform(baseLeftPx + innerLeftPx);
              return;
            }
            if (!forceRestart && playheadRunningMeasure === mn) {
              return;
            }
            playheadRunningMeasure = mn;
            const safeDur = Math.max(1e-6, measureDurationSec);
            const remainingMs = Math.max(16, (1 - progress) * safeDur * 1000);
            cancelPlayheadTransitionRaf();
            playhead.style.transition = 'none';
            setPlayheadTransform(baseLeftPx + innerLeftPx);
            void playhead.offsetWidth;
            playheadTransitionRaf = requestAnimationFrame(function () {
              playheadTransitionRaf = null;
              playhead.style.transition = 'transform ' + remainingMs + 'ms linear';
              setPlayheadTransform(baseLeftPx + endPx);
            });
          }

          function restartPlayheadAnimationLegacy(highlightLeftPx, highlightWidthPx) {
            const playhead = playheadElement;
            if (!playhead || !overlayVisible) {
              return;
            }
            const widthPx = Number.isFinite(highlightWidthPx) ? highlightWidthPx : 0;
            const baseLeftPx = Number.isFinite(highlightLeftPx) ? highlightLeftPx : 0;
            const durationMs = Math.max(100, measureDurationSec * 1000);
            cancelPlayheadTransitionRaf();
            playhead.style.transition = 'none';
            setPlayheadTransform(baseLeftPx);
            void playhead.offsetWidth;
            playheadTransitionRaf = requestAnimationFrame(function () {
              playheadTransitionRaf = null;
              playhead.style.transition = 'transform ' + durationMs + 'ms linear';
              setPlayheadTransform(baseLeftPx + widthPx);
            });
          }

          function setPlayheadTimeline(sec, animating) {
            playheadTimelineConfigured = true;
            phraseTimelineSec = Number.isFinite(Number(sec)) ? Number(sec) : 0;
            playheadAnimating = !!animating;
            playheadAnchorSec = phraseTimelineSec;
            playheadAnchorPerfMs = performance.now();
            updateMeasureHighlight(true);
          }

          function applyIdleScoreLayout() {
            currentScrollOffset = computeScrollOffset(activeMeasureNumber);
            applyScoreTransform(currentScrollOffset);
          }

          function setScoreOverlayVisible(show) {
            resetManualScroll();
            overlayVisible = !!show;
            applyIdleScoreLayout();
            updateMeasureHighlight(true);
          }

          function setMeasureDurationSec(sec) {
            const parsed = Number(sec);
            measureDurationSec = Number.isFinite(parsed) && parsed > 0 ? parsed : 2;
          }

          function setCountInDurationSec(sec) {
            const parsed = Number(sec);
            countInDurationSec = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
          }

          function setMaxMeasureNumber(value) {
            const parsed = Math.floor(Number(value || 1));
            maxMeasureNumber = battleGeneration > 0 && Object.keys(measureBoundsByNumber).length
              ? Object.keys(measureBoundsByNumber).length : Math.max(1, parsed);
          }

          function setScrollLayout(playheadPxValue, anchorToMeasureLeft) {
            resetManualScroll();
            if (typeof playheadPxValue === 'number' && Number.isFinite(playheadPxValue)) {
              PLAYHEAD_PX = playheadPxValue;
            }
            if (typeof anchorToMeasureLeft === 'boolean') {
              ANCHOR_TO_MEASURE_LEFT = anchorToMeasureLeft;
            }
            if (overlayVisible) {
              currentScrollOffset = computeScrollOffset(activeMeasureNumber);
              applyScoreTransform(currentScrollOffset);
              updateMeasureHighlight(true);
            }
          }

          function setActiveMeasure(measureNumber) {
            resetManualScroll();
            activeMeasureNumber = Math.max(1, Math.floor(Number(measureNumber || 1)));
            if (!overlayVisible) {
              currentScrollOffset = 0;
              refreshEffectiveScale();
              applyScoreTransform(0);
              updateMeasureHighlight(true);
              return;
            }
            currentScrollOffset = computeScrollOffset(activeMeasureNumber);
            applyScoreTransform(currentScrollOffset);
            updateMeasureHighlight(true);
          }

          function resetManualScroll() {
            manualDragActive = false;
            if (manualScrollOffsetPx === 0) return;
            manualScrollOffsetPx = 0;
            applyScoreTransform(currentScrollOffset);
          }

          function setManualScrollEnabled(enabled) {
            manualScrollEnabled = !!enabled;
            if (!manualScrollEnabled) {
              resetManualScroll();
              updateMeasureHighlight();
            }
          }

          viewport.addEventListener('touchstart', function(event) {
            if (!manualScrollEnabled || event.touches.length !== 1) return;
            manualDragActive = true;
            manualDragStartClientX = event.touches[0].clientX;
            manualDragStartOffsetPx = manualScrollOffsetPx;
          }, { passive: true });

          viewport.addEventListener('touchmove', function(event) {
            if (!manualScrollEnabled || !manualDragActive || event.touches.length !== 1) return;
            event.preventDefault();
            const delta = manualDragStartClientX - event.touches[0].clientX;
            manualScrollOffsetPx = Math.max(
              -currentScrollOffset,
              Math.min(maxScrollOffsetPx() - currentScrollOffset, manualDragStartOffsetPx + delta)
            );
            applyScoreTransform(currentScrollOffset);
            updateMeasureHighlight();
          }, { passive: false });

          viewport.addEventListener('touchend', function() {
            manualDragActive = false;
          }, { passive: true });

          viewport.addEventListener('touchcancel', function() {
            manualDragActive = false;
          }, { passive: true });

          window.JazzifyOSMD = {
            renderMusicXML,
            prepareScoreSlot,
            syncBattleSlots,
            bindFeedback, hitFeedback, pulseFeedback, stopFeedback, resetFeedback,
            setActiveScoreSlot,
            disposeScoreSlots,
            setDrawMeasureNumbers,
            setActiveMeasure,
            setMeasureDurationSec,
            setScoreOverlayVisible,
            setPlayheadTimeline,
            setScrollLayout,
            setCountInDurationSec,
            setMaxMeasureNumber,
            setManualScrollEnabled,
            debugReadLayout: function () {
              const visibleSemitone = resolveVisibleSemitone(activeSemitone);
              const slot = slotsBySemitone[visibleSemitone];
              return JSON.stringify({
                visibleSemitone: visibleSemitone,
                cssScale: cssScale,
                effectiveScale: effectiveScale,
                viewportWidth: viewport.clientWidth || 0,
                viewportHeight: viewport.clientHeight || 0,
                slot: slot
                  ? {
                      semitone: slot.semitone,
                      measuredContentHeight: slot.measuredContentHeight,
                      layoutViewportWidth: slot.layoutViewportWidth,
                      layoutViewportHeight: slot.layoutViewportHeight,
                      cssScale: slot.cssScale,
                      ready: slot.ready,
                    }
                  : null,
              });
            },
            refitVisibleSlotLayout: function (reason) {
              const visibleSemitone = resolveVisibleSemitone(activeSemitone);
              const slot = slotsBySemitone[visibleSemitone];
              if (!slot || !slot.ready) {
                return false;
              }
              return refitSlotLayout(slot, reason || 'manual');
            },
          };
        })();
      </script>
    </body>
    </html>
    """
}

@MainActor
protocol EarTrainingOsmdPlayheadBinding: AnyObject {
    func bindOsmdCoordinator(_ coordinator: EarTrainingOSMDScoreWebView.Coordinator?)
    func waitForOsmdScoreReady() async
}

