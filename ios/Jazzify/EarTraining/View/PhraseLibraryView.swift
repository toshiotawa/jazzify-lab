import SwiftUI
import StoreKit

struct PhraseLibraryRun {
    let phrase: LibraryPhrase
    let settings: PhrasePractice
    let phrases: [EarTrainingPhraseDetail]
    let onResult: (PhraseScore, Bool) -> Void
}

struct PhraseMaterial: Decodable {
    let stage: EarTrainingStageDetail
    let phrases: [EarTrainingPhraseDetail]
    let sectionMeasures: Int?

    enum Denial: Error { case unauthorized, subscription }

    /// 保存済み（同梱またはダウンロード時）の practice 応答。preview は先頭キーだけにする。
    static func stored(_ phrase: LibraryPhrase, bpm: Int, preview: Bool) -> Self? {
        guard let data = PhraseLibraryOfflineStore.shared.storedMaterialData(phrase: phrase.rawValue, bpm: bpm),
              var object = try? JSONSerialization.jsonObject(with: data) as? [String: Any] else { return nil }
        if preview, let phrases = object["phrases"] as? [Any] {
            object["phrases"] = Array(phrases.prefix(1))
        }
        guard let sliced = try? JSONSerialization.data(withJSONObject: object),
              let material = try? JSONDecoder().decode(Self.self, from: sliced),
              material.stage.bpm == bpm,
              material.phrases.count == (preview ? 1 : 12) else { return nil }
        return material
    }

    static func fetch(_ phrase: LibraryPhrase, bpm: Int, preview: Bool, userID: UUID?) async throws -> Self {
        do {
            return try await fetchRemote(phrase, bpm: bpm, preview: preview)
        } catch let denial as Denial {
            PhraseOfflineAccess.clear()
            throw denial
        } catch {
            try Task.checkCancellation()
            if phrase.requiresSubscription && !preview {
                guard PhraseOfflineAccess.permits(userID),
                      PhraseLibraryOfflineStore.shared.downloadedURLs(phrase: phrase.rawValue) != nil
                else { throw error }
            }
            if let cached = stored(phrase, bpm: bpm, preview: preview) { return cached }
            throw error
        }
    }

    private static func fetchRemote(_ phrase: LibraryPhrase, bpm: Int, preview: Bool) async throws -> Self {
        let url = Config.webAppBaseURL.appendingPathComponent(".netlify/functions/phraseLibrary")
            .appending(queryItems: [
                URLQueryItem(name: "phrase", value: phrase.rawValue),
                URLQueryItem(name: "bpm", value: String(bpm)),
                URLQueryItem(name: "mode", value: preview ? "preview" : "practice")
            ])
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        if phrase.requiresSubscription && !preview {
            do {
                let token = try await SupabaseService.shared.accessToken()
                request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            } catch {
                try Task.checkCancellation()
                if PhraseOfflineAccess.isNetworkFailure(error) { throw error }
                throw Denial.unauthorized
            }
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode
        if status == 401, phrase.requiresSubscription, !preview { throw Denial.unauthorized }
        if status == 403, phrase.requiresSubscription, !preview { throw Denial.subscription }
        guard status == 200 else { throw URLError(.badServerResponse) }
        let material = try decode(data, phrase: phrase, bpm: bpm, preview: preview)
        try Task.checkCancellation()
        if !preview {
            await PhraseLibraryDownloadManager.shared.noteMaterial(phrase: phrase, bpm: bpm, practiceData: data)
        }
        return material
    }

    static func decode(_ data: Data, phrase: LibraryPhrase, bpm: Int, preview: Bool) throws -> Self {
        let material = try JSONDecoder().decode(Self.self, from: data)
        let slugOk = phrase.isAll
            ? material.stage.slug == "phrase-library-all-v1-\(bpm)-\(phrase.category)"
            : material.stage.slug.contains(phrase.category + "-p" + phrase.number)
        guard material.stage.bpm == bpm, material.stage.osmdTargetsFromScore == true,
              slugOk,
              material.phrases.count == (preview ? 1 : 12),
              material.phrases.enumerated().allSatisfy({ index, item in
                  item.stageId == material.stage.id && item.loopDurationSec > 0
                      && !item.audioUrl.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty
                      && item.musicXmlUrl?.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty == false
                      && item.orderIndex == (preview ? 0 : index)
              })
        else { throw URLError(.cannotParseResponse) }
        return material
    }
}

private struct PhraseLibraryCatalog {
    struct Category: Decodable, Identifiable {
        let id: String
        let titles: [String: String]

        func title(locale: String) -> String {
            if id == "05-major-7th" { return "Major 7th" }
            return titles[locale] ?? titles["en"] ?? titles["ja"] ?? id
        }
    }
    private struct Categories: Decodable { let categories: [Category] }
    private struct Entries: Decodable {
        struct Entry: Decodable { let id: String; let number: Int }
        struct AllEntry: Decodable { let id: String }
        let category: String
        let phrases: [Entry]
        let all: AllEntry?
        let revisions: [String: String]?
    }

    private static func getData(_ query: [URLQueryItem]) async throws -> Data {
        let url = Config.webAppBaseURL.appendingPathComponent(".netlify/functions/phraseLibrary")
            .appending(queryItems: query)
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return data
    }

    private static func get<T: Decodable>(_ query: [URLQueryItem], as type: T.Type) async throws -> T {
        try JSONDecoder().decode(type, from: try await getData(query))
    }

    /// 同梱インデックス（または前回取得分）のカテゴリ一覧。オフラインでも即座に表示する。
    static func offlineCategories() -> [Category]? {
        if let cached = PhraseLibraryOfflineStore.shared.cachedCatalogData(name: "catalog"),
           let decoded = try? JSONDecoder().decode(Categories.self, from: cached), !decoded.categories.isEmpty {
            return decoded.categories
        }
        guard let index = PhraseLibraryBundledIndex.index else { return nil }
        return index.categories.compactMap { item in
            guard let data = try? JSONSerialization.data(withJSONObject: ["id": item.id, "titles": item.titles]) else { return nil }
            return try? JSONDecoder().decode(Category.self, from: data)
        }
    }

    static func offlinePhrases(category: String) -> [LibraryPhrase]? {
        if let cached = PhraseLibraryOfflineStore.shared.cachedCatalogData(name: "category-" + category),
           let decoded = try? JSONDecoder().decode(Entries.self, from: cached), decoded.category == category {
            return entries(decoded, category: category)
        }
        guard let ids = PhraseLibraryBundledIndex.index?.phrases[category] else { return nil }
        let items = ids.compactMap { LibraryPhrase(rawValue: $0) }
        return items.isEmpty ? nil : items
    }

    private static func entries(_ data: Entries, category: String) -> [LibraryPhrase]? {
        var items = data.phrases.compactMap { entry -> LibraryPhrase? in
            guard let phrase = LibraryPhrase(rawValue: entry.id), phrase.category == category else { return nil }
            return phrase
        }
        if let allEntry = data.all,
           let allPhrase = LibraryPhrase(rawValue: allEntry.id),
           allPhrase.category == category, allPhrase.isAll {
            items.append(allPhrase)
        }
        return items
    }

    static func categories() async throws -> [Category] {
        let data = try await getData([URLQueryItem(name: "mode", value: "catalog")])
        let categories = try JSONDecoder().decode(Categories.self, from: data).categories
        if !categories.isEmpty { PhraseLibraryOfflineStore.shared.cacheCatalogData(data, name: "catalog") }
        return categories
    }

    static func phrases(category: String) async throws -> [LibraryPhrase] {
        let saved = (offlinePhrases(category: category) ?? []).compactMap { phrase -> String? in
            guard !phrase.isAll, phrase == .first ||
                PhraseLibraryOfflineStore.shared.downloadedURLs(phrase: phrase.rawValue) != nil else { return nil }
            return phrase.title
        }
        var query = [
            URLQueryItem(name: "mode", value: "category"),
            URLQueryItem(name: "category", value: category),
            URLQueryItem(name: "bpm", value: "160")
        ]
        if !saved.isEmpty { query.append(URLQueryItem(name: "offline", value: saved.joined(separator: ","))) }
        let raw = try await getData(query)
        let data = try JSONDecoder().decode(Entries.self, from: raw)
        guard data.category == category else { throw URLError(.cannotParseResponse) }
        var items = try data.phrases.map { entry -> LibraryPhrase in
            guard let phrase = LibraryPhrase(rawValue: entry.id), phrase.category == category else {
                throw URLError(.cannotParseResponse)
            }
            return phrase
        }
        if let allEntry = data.all,
           let allPhrase = LibraryPhrase(rawValue: allEntry.id),
           allPhrase.category == category, allPhrase.isAll {
            items.append(allPhrase)
        }
        try Task.checkCancellation()
        if let revisions = data.revisions {
            await PhraseLibraryDownloadManager.shared.noteRevisions(revisions)
        }
        PhraseLibraryOfflineStore.shared.cacheCatalogData(raw, name: "category-" + category)
        return items
    }
}

private struct PhraseLibraryCategoryLoader: View {
    let category: String
    let complete: ([LibraryPhrase]?) -> Void

    var body: some View {
        ProgressView()
            .frame(maxWidth: .infinity)
            .padding()
            .task(id: category) {
                let offline = PhraseLibraryCatalog.offlinePhrases(category: category)
                if let offline { complete(offline) }
                do {
                    let phrases = try await PhraseLibraryCatalog.phrases(category: category)
                    if !Task.isCancelled { complete(phrases) }
                } catch {
                    if !Task.isCancelled, offline == nil { complete(nil) }
                }
            }
    }

    /// 一覧を表示したまま API から最新の一覧を取り直す。
    static func refresh(category: String, complete: ([LibraryPhrase]) -> Void) async {
        if let phrases = try? await PhraseLibraryCatalog.phrases(category: category), !Task.isCancelled {
            complete(phrases)
        }
    }
}

@MainActor
private final class PhraseLibraryScorePlayhead: NSObject, ObservableObject, EarTrainingOsmdPlayheadBinding {
    weak var player: PhraseLibraryPreviewPlayer?
    var loopSec: Double = 1
    var measureDurationSec: Double = 1.5
    @Published private(set) var activeMeasureNumber = 1
    private weak var coordinator: EarTrainingOSMDScoreWebView.Coordinator?
    private var link: CADisplayLink?

    func bindOsmdCoordinator(_ coordinator: EarTrainingOSMDScoreWebView.Coordinator?) {
        self.coordinator = coordinator
        if coordinator == nil {
            stop()
        } else {
            start()
        }
    }

    func waitForOsmdScoreReady() async {
        await coordinator?.waitForActiveScoreReady()
    }

    func start() {
        stop()
        let link = CADisplayLink(target: self, selector: #selector(tick))
        link.add(to: .main, forMode: .common)
        self.link = link
    }

    func stop() {
        link?.invalidate()
        link = nil
    }

    func resetMeasure() {
        activeMeasureNumber = 1
    }

    @objc private func tick() {
        guard let player, loopSec > 0, measureDurationSec > 0 else { return }
        let raw = player.currentTimeSec
        let timeline = raw.isFinite ? raw.truncatingRemainder(dividingBy: loopSec) : 0
        let measure = max(1, Int(timeline / measureDurationSec) + 1)
        if measure != activeMeasureNumber {
            activeMeasureNumber = measure
        }
        coordinator?.syncPlayhead(
            phraseTimelineSec: max(0, timeline),
            activeMeasureNumber: measure,
            measureDurationSec: measureDurationSec,
            animating: player.isPlaying
        )
    }
}

enum PhraseEntry: Identifiable {
    case demo, list, practice(LibraryPhrase)
    var id: String {
        switch self {
        case .demo: return "demo"
        case .list: return "list"
        case .practice(let phrase): return phrase.rawValue
        }
    }
}

struct PhraseLibraryView: View {
    let entry: PhraseEntry
    var embedded = false
    var active = true
    @EnvironmentObject private var app: AppState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var expanded: Set<String> = ["05-major-7th"]
    @State private var catalog: [PhraseLibraryCatalog.Category]?
    @State private var catalogFailed = false
    @State private var catalogAttempt = 0
    @State private var catalogRefreshed = false
    @State private var categoryPhrases: [String: [LibraryPhrase]] = [:]
    @State private var failedCategories: Set<String> = []
    @State private var selected = LibraryPhrase.first
    @State private var settings = PhrasePractice()
    @State private var panel: Panel?
    @State private var action: Action?
    @State private var retry: Action?
    @State private var previewPlayer = PhraseLibraryPreviewPlayer()
    @State private var playing: LibraryPhrase?
    @State private var pendingScoreAfterListen: LibraryPhrase?
    @State private var listenMeasureDurationSec = 1.5
    @State private var listenLoopMeasures = 4
    @StateObject private var scorePlayhead = PhraseLibraryScorePlayhead()
    @State private var run: PhraseLibraryRun?
    @State private var stage: EarTrainingStageDetail?
    @State private var didOpen = false
    @State private var score = PhraseScore()
    @State private var prior = PhraseScore()
    @State private var completed = false
    @State private var showPlans = false
    @StateObject private var downloads = PhraseLibraryDownloadManager.shared
    @State private var deleteTarget: LibraryPhrase?
    @State private var categoryDownloadTarget: PhraseLibraryCatalog.Category?
    @State private var highScoreTick = 0
    @State private var challengeInfo = false

    private enum Panel: Identifiable {
        case options, result, offer, login, notation(String)
        var id: Int {
            switch self {
            case .options: return 0
            case .result: return 1
            case .offer: return 2
            case .login: return 3
            case .notation: return 4
            }
        }
    }
    private enum Action: Equatable { case listen, notation, check, play }
    private var ja: Bool { app.locale == .ja }
    private var isDemoEntry: Bool {
        if case .demo = entry { return true }
        return false
    }
    private var guest: Bool { app.authState == .unauthenticated }
    private var offlineUser: UUID? { app.phraseUserID }
    private func canPracticeOffline(_ phrase: LibraryPhrase) -> Bool {
        PhraseOfflineAccess.permits(offlineUser) && downloads.store.downloadedURLs(phrase: phrase.rawValue) != nil
    }

    private var locked: Bool {
        if guest { return true }
        guard let billing = app.billingStatus, !app.billingStatusLoadFailed else { return true }
        let states: [EntitlementState] = [.active, .paymentIssueWithAccess, .cancelledButActiveUntilEnd]
        return !states.contains(billing.entitlementState) &&
            !states.contains(where: { $0 == billing.coachingSubscription?.entitlementState })
    }

    var body: some View {
        Group {
            if let run, let stage {
                EarTrainingChordOSMDGameView(
                    source: .embedded(stage), library: run, lessonContext: nil,
                    locale: app.locale, initialPracticeMode: true,
                    onClose: { self.run = nil }
                )
            } else {
                library
            }
        }
        .preferredColorScheme(.dark)
        .tint(.mint)
        .toolbar(run == nil ? .automatic : .hidden, for: .tabBar)
        .onAppear {
            guard !didOpen else { return }
            didOpen = true
            switch entry {
            case .demo:
                startDemo()
            case .practice(let phrase): choose(phrase)
            case .list: break
            }
        }
        .task(id: offlineUser) { app.syncPhraseScores(libraryOpened: true) }
        .onReceive(NotificationCenter.default.publisher(for: .phraseScoresUpdated)) { event in
            if (event.object as? UUID) == offlineUser { highScoreTick += 1 }
        }
        .task(id: catalogAttempt) {
            guard !isDemoEntry else { return }
            if catalog == nil, let offline = PhraseLibraryCatalog.offlineCategories() {
                await loadOfflinePhrases(for: offline)
                catalog = offline
            }
            guard catalogAttempt > 0 || catalog == nil || !catalogRefreshed else { return }
            catalogFailed = false
            do {
                let result = try await PhraseLibraryCatalog.categories()
                await loadOfflinePhrases(for: result)
                if !Task.isCancelled {
                    catalog = result
                    catalogRefreshed = true
                }
            } catch {
                if !Task.isCancelled, catalog == nil { catalogFailed = true }
            }
        }
        .task(id: action) {
            guard let operation = action else { return }
            await load(operation)
            if operation == .listen, let pending = pendingScoreAfterListen, playing == pending {
                pendingScoreAfterListen = nil
                self.action = .notation
            } else if operation == .listen {
                pendingScoreAfterListen = nil
            }
        }
        .onDisappear { stopPreview() }
        .onChange(of: active) { isActive in
            if !isActive { stopPreview() }
        }
        .onChange(of: scenePhase) { phase in
            if phase == .background {
                if action == .listen { action = nil }
                stopPreview()
                PhraseLibraryOfflineStore.shared.flushManifest()
            }
        }
        .modifier(PhraseLibraryDownloadDialogs(
            downloads: downloads, ja: ja, locale: app.locale.rawValue,
            deleteTarget: $deleteTarget, categoryTarget: $categoryDownloadTarget,
            categoryMessage: categoryDownloadMessage,
            startCategory: { category in
                downloads.startCategoryDownload(category.id, phrases: regularPhrases(in: category.id))
            }
        ))
        .sheet(item: $panel) { item in
            NavigationStack {
                sheet(item)
                    .padding(24)
                    .navigationTitle(selected.title)
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button(ja ? "閉じる" : "Close") { panel = nil }
                        }
                    }
            }
            .presentationDetents([.medium, .large], selection: .constant(.large))
            .preferredColorScheme(.dark)
            .tint(.mint)
        }
    }

    private var library: some View {
        NavigationStack {
            ScrollView {
                LazyVStack(spacing: 0, pinnedViews: [.sectionHeaders]) {
                        if guest {
                            demoCard
                        }
                        if catalogFailed {
                            Button(ja ? "読込に失敗しました。再試行" : "Unable to load. Retry") {
                                catalogAttempt += 1
                            }.padding()
                        } else if let catalog {
                            ForEach(catalog) { category in
                                Section {
                                    if expanded.contains(category.id) {
                                        if let phrases = categoryPhrases[category.id] {
                                            VStack(spacing: 0) {
                                                ForEach(phrases) { phrase in row(phrase) }
                                            }
                                            .task(id: category.id) {
                                                await PhraseLibraryCategoryLoader.refresh(category: category.id) { fresh in
                                                    categoryPhrases[category.id] = fresh
                                                }
                                            }
                                        } else if failedCategories.contains(category.id) {
                                            Button(ja ? "読込に失敗しました。再試行" : "Unable to load. Retry") {
                                                failedCategories.remove(category.id)
                                            }.padding()
                                        } else {
                                            PhraseLibraryCategoryLoader(category: category.id) { phrases in
                                                if let phrases {
                                                    categoryPhrases[category.id] = phrases
                                                } else {
                                                    failedCategories.insert(category.id)
                                                }
                                            }
                                        }
                                    }
                                } header: {
                                    HStack(spacing: 0) {
                                        Button {
                                            toggleCategory(category.id)
                                        } label: {
                                            HStack {
                                                Text(category.title(locale: app.locale.rawValue)).font(.title2.bold())
                                                Spacer()
                                            }
                                            .padding(.leading).padding(.vertical)
                                            .contentShape(Rectangle())
                                        }
                                        categoryDownloadButton(category)
                                        Button {
                                            toggleCategory(category.id)
                                        } label: {
                                            Image(systemName: expanded.contains(category.id) ? "chevron.up" : "chevron.down").font(.caption.bold())
                                                .frame(width: 36, height: 44)
                                                .contentShape(Rectangle())
                                        }
                                        .padding(.trailing, 8)
                                        .accessibilityLabel(expanded.contains(category.id) ? (ja ? "閉じる" : "Collapse") : (ja ? "開く" : "Expand"))
                                    }
                                    .buttonStyle(.plain)
                                    .background(Color(hex: "162539"))
                                    .id(category.id)
                                }
                            }
                        } else {
                            ProgressView().frame(maxWidth: .infinity).padding()
                        }
                    }
                }
                .background(Color(hex: "0f172a"))
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if !embedded {
                    ToolbarItem(placement: .confirmationAction) {
                        Button(ja ? "閉じる" : "Close") { dismiss() }
                    }
                }
            }
            .safeAreaInset(edge: .bottom) {
                if let retry {
                    Button(ja ? "読込に失敗しました。再試行" : "Unable to load. Retry") {
                        self.retry = nil
                        action = retry
                    }.padding()
                } else if action != nil {
                    ProgressView().padding()
                }
            }
        }
    }

    private func toggleCategory(_ id: String) {
        if expanded.contains(id) { expanded.remove(id) }
        else { expanded.insert(id) }
    }

    private func regularPhrases(in category: String) -> [LibraryPhrase] {
        (categoryPhrases[category] ?? []).filter { !$0.isAll }
    }

    /// 保存済みの一覧をまとめて読み、描画のたびにファイルを読まないようにする。
    private func loadOfflinePhrases(for categories: [PhraseLibraryCatalog.Category]) async {
        let missing = categories.map(\.id).filter { categoryPhrases[$0] == nil }
        guard !missing.isEmpty else { return }
        let loaded = await Task.detached(priority: .userInitiated) {
            var result: [String: [LibraryPhrase]] = [:]
            for id in missing { result[id] = PhraseLibraryCatalog.offlinePhrases(category: id) }
            return result
        }.value
        categoryPhrases.merge(loaded) { current, _ in current }
    }

    // MARK: ダウンロード

    @ViewBuilder private func downloadButton(_ phrase: LibraryPhrase) -> some View {
        let state = downloads.state(for: phrase)
        Group {
            switch state {
            case .bundled:
                Image(systemName: "checkmark.circle.fill")
                    .foregroundStyle(.mint.opacity(0.7))
                    .frame(width: 44, height: 44)
                    .accessibilityLabel(ja ? "同梱済み（オフラインで利用可）" : "Included (available offline)")
            case .updateAvailable:
                Button { startDownload(phrase) } label: {
                    Image(systemName: "arrow.triangle.2.circlepath.circle")
                        .foregroundStyle(.orange)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(ja ? "音源と楽譜を更新" : "Update audio and scores")
            case .downloaded:
                Button { deleteTarget = phrase } label: {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(.mint)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(ja ? "ダウンロード済み。タップで削除" : "Downloaded. Tap to delete")
            case .downloading(let progress):
                Button { downloads.cancelDownload(phrase) } label: {
                    ZStack {
                        Circle().stroke(.mint.opacity(0.25), lineWidth: 3)
                        Circle().trim(from: 0, to: max(0.03, progress))
                            .stroke(.mint, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                            .rotationEffect(.degrees(-90))
                        Image(systemName: "stop.fill").font(.caption2)
                    }
                    .frame(width: 26, height: 26)
                    .frame(width: 44, height: 44)
                }
                .accessibilityLabel(ja ? "ダウンロード中。タップで中止" : "Downloading. Tap to cancel")
            case .failed:
                Button { startDownload(phrase) } label: {
                    Image(systemName: "exclamationmark.arrow.circlepath")
                        .foregroundStyle(.orange)
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(ja ? "ダウンロードに失敗しました。再試行" : "Download failed. Retry")
            case .notDownloaded:
                Button { startDownload(phrase) } label: {
                    Image(systemName: "arrow.down.circle")
                        .frame(width: 44, height: 44)
                }
                .accessibilityLabel(ja ? "ダウンロード" : "Download")
            }
        }
        .buttonStyle(.borderless)
        .contextMenu {
            if state == .downloaded || ((state == .updateAvailable || state == .failed)
                && downloads.store.downloadedURLs(phrase: phrase.rawValue) != nil) {
                Button(role: .destructive) { deleteTarget = phrase } label: {
                    Label(ja ? "ダウンロードを削除" : "Delete download", systemImage: "trash")
                }
            }
        }
    }

    private func startDownload(_ phrase: LibraryPhrase) {
        if phrase.requiresSubscription && locked {
            selected = phrase
            panel = guest ? .login : .offer
            return
        }
        downloads.startDownload(phrase)
    }

    @ViewBuilder private func categoryDownloadButton(_ category: PhraseLibraryCatalog.Category) -> some View {
        let state = downloads.categoryState(category.id)
        let phrases = regularPhrases(in: category.id)
        let allAvailable = !phrases.isEmpty && phrases.allSatisfy {
            let s = downloads.state(for: $0)
            return s == .bundled || s == .downloaded
        }
        if state.running {
            Button { downloads.cancelCategoryDownload(category.id) } label: {
                ZStack {
                    Circle().stroke(.mint.opacity(0.25), lineWidth: 3)
                    Circle().trim(from: 0, to: max(0.03, state.progress))
                        .stroke(.mint, style: StrokeStyle(lineWidth: 3, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    Image(systemName: "stop.fill").font(.caption2)
                }
                .frame(width: 24, height: 24)
                .frame(width: 44, height: 44)
            }
            .accessibilityLabel(ja ? "カテゴリのダウンロード中 \(state.completed)/\(state.total)。タップで中止"
                                   : "Downloading category \(state.completed)/\(state.total). Tap to cancel")
        } else if allAvailable {
            Image(systemName: "checkmark.circle.fill")
                .foregroundStyle(.mint.opacity(0.7))
                .frame(width: 44, height: 44)
                .accessibilityLabel(ja ? "カテゴリをダウンロード済み" : "Category downloaded")
        } else {
            Button { categoryDownloadTarget = category } label: {
                Image(systemName: state.failed > 0 ? "exclamationmark.arrow.circlepath" : "arrow.down.to.line.circle")
                    .foregroundStyle(state.failed > 0 ? Color.orange : Color.mint)
                    .frame(width: 44, height: 44)
            }
            .accessibilityLabel(ja ? "カテゴリをまとめてダウンロード" : "Download category")
        }
    }

    private func categoryDownloadMessage(_ category: PhraseLibraryCatalog.Category) -> String {
        let phrases = regularPhrases(in: category.id)
        var text = ja ? "このカテゴリの\(phrases.count)フレーズ（12キー×4テンポの音源と楽譜）をダウンロードします。All は含まれません。"
                      : "Downloads \(phrases.count) phrases in this category (audio and scores for 12 keys × 4 tempos). All is not included."
        if let bytes = downloads.estimatedCategoryBytes(phrases), bytes > 0 {
            let size = ByteCountFormatter.string(fromByteCount: Int64(bytes), countStyle: .file)
            text += ja ? "\n目安: 約\(size)" : "\nApproximate size: \(size)"
        }
        return text
    }

    private func row(_ phrase: LibraryPhrase) -> some View {
        let showLock = phrase.requiresSubscription && locked && !canPracticeOffline(phrase)
        return HStack(spacing: 6) {
            Button { choose(phrase) } label: {
                HStack {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack {
                            Text(phrase.title).font(.headline)
                            if showLock { Image(systemName: "lock.fill").font(.caption) }
                        }
                        let best = PhraseHighScoreStore.label(phrase.rawValue, userId: offlineUser)
                        Text((ja ? "ハイスコア " : "High score ") + best.score + " · " + (ja ? "ランク " : "Rank ") + best.rank)
                            .font(.caption).foregroundStyle(.secondary)
                            .id(highScoreTick)
                    }
                    Spacer()
                }
                .foregroundStyle(.white)
                .opacity(showLock ? 0.6 : 1)
                .frame(height: 76).contentShape(Rectangle())
            }
            Button { choose(phrase) } label: {
                Image(systemName: "play.fill")
                    .frame(width: 44, height: 44).background(.mint.opacity(0.14), in: Circle())
            }.accessibilityLabel(ja ? "練習する" : "Practice")
            Button {
                if playing == phrase { stopPreview() }
                else { request(.listen, phrase) }
            } label: {
                Image(systemName: playing == phrase ? "stop.fill" : "ear")
                    .frame(width: 44, height: 44).background(.mint.opacity(0.14), in: Circle())
            }.accessibilityLabel(ja ? "試聴" : "Listen")
            Button { request(.notation, phrase) } label: {
                Image(systemName: "music.note.list").frame(width: 44, height: 44)
            }.accessibilityLabel(ja ? "楽譜" : "Score")
            downloadButton(phrase)
        }
        .padding(.horizontal).disabled(action != nil)
        .overlay(alignment: .bottom) { Divider() }
    }

    @ViewBuilder private func sheet(_ item: Panel) -> some View {
        switch item {
        case .options:
            ScrollView {
                VStack(alignment: .leading, spacing: 22) {
                    HStack {
                        Text(ja ? "キー" : "Keys").font(.headline)
                        Spacer()
                        Button("All Keys") {
                            if !selected.isAll { settings.keys = Set(0..<12) }
                        }.disabled(selected.isAll)
                    }
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 6), spacing: 8) {
                        ForEach(0..<12, id: \.self) { index in
                            let checked = settings.keys.contains(index)
                            Button {
                                if selected.isAll {
                                    settings.keys = [index]
                                } else if checked {
                                    settings.keys.remove(index)
                                } else {
                                    settings.keys.insert(index)
                                }
                            } label: {
                                Text(PhrasePractice.names[index])
                                    .font(.subheadline.weight(.semibold))
                                    .frame(maxWidth: .infinity, minHeight: 44)
                                    .background(.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 10))
                                    .overlay {
                                        RoundedRectangle(cornerRadius: 10)
                                            .stroke(checked ? Color.mint : Color.white.opacity(0.18), lineWidth: 1)
                                    }
                            }
                            .foregroundStyle(checked ? Color.mint : .secondary)
                            .accessibilityAddTraits(checked ? .isSelected : [])
                        }
                    }
                    Text("BPM").font(.headline)
                    Picker("BPM", selection: $settings.bpm) {
                        ForEach(PhrasePractice.tempos, id: \.self) { Text(String($0)) }
                    }.pickerStyle(.segmented)
                    Picker(ja ? "周回数" : "Rounds", selection: $settings.laps) {
                        ForEach(1...9, id: \.self) { Text(String($0)) }
                        Text("∞").tag(0)
                    }.pickerStyle(.navigationLink)
                    NotationInstrumentSection(locale: app.locale, tint: .mint)
                    primary(ja ? "練習する" : "Practice") { begin(challenge: false) }.disabled(settings.keys.isEmpty)
                    HStack(spacing: 8) {
                        Button {
                            begin(challenge: true)
                        } label: {
                            Text(ja ? "ハイスコア挑戦" : "High score challenge")
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 8)
                        }
                        .buttonStyle(.bordered)
                        Button {
                            challengeInfo = true
                        } label: {
                            Image(systemName: "info.circle")
                                .frame(width: 44, height: 44)
                        }
                        .accessibilityLabel(ja ? "ハイスコア挑戦の説明" : "High score challenge details")
                    }
                }
            }
            .scrollIndicators(.hidden)
            .alert(ja ? "ハイスコア挑戦" : "High score challenge", isPresented: $challengeInfo) {
                Button(ja ? "閉じる" : "Close", role: .cancel) {}
            } message: {
                Text(ja
                     ? "ハイスコア挑戦は BPM 120・すべてのキーで行います。正解数が記録され、ライブラリにハイスコアとランクが表示されます。ランクは 100% が S、80–99% が A、60–79% が B、40–59% が C、20–39% が D、0–19% が E です。"
                     : "A high score challenge uses 120 BPM and all keys. The correct-note count is saved, and the library shows the high score and rank. Rank is S at 100%, A at 80–99%, B at 60–79%, C at 40–59%, D at 20–39%, and E at 0–19%.")
            }
        case .notation(let xml):
            VStack(spacing: 12) {
                HStack {
                    Button {
                        if playing == selected { stopPreview() }
                        else { request(.listen, selected) }
                    } label: {
                        Image(systemName: playing == selected ? "stop.fill" : "play.fill")
                            .frame(width: 44, height: 44)
                            .background(.mint.opacity(0.14), in: Circle())
                    }
                    .accessibilityLabel(playing == selected ? (ja ? "停止" : "Stop") : (ja ? "再生" : "Play"))
                    Spacer()
                }
                EarTrainingOSMDScoreWebView(
                    scoreScrollActive: playing != nil,
                    activeMeasureNumber: playing != nil ? scorePlayhead.activeMeasureNumber : 1,
                    measureDurationSec: listenMeasureDurationSec,
                    musicXMLText: xml, renderKey: 1, playheadAnimating: playing != nil,
                    playheadController: playing != nil ? scorePlayhead : nil,
                    zoom: 0.8, scrollLayout: .precision,
                    maxOsmdMeasure: listenLoopMeasures,
                    manualScrollEnabled: playing == nil
                )
            }
            .onDisappear { scorePlayhead.stop() }
        case .login:
            accessPrompt(login: true)
        case .offer:
            accessPrompt(login: false)
                .task { await app.refreshOfferRegion() }
                .sheet(isPresented: $showPlans, onDismiss: resumeAfterPlans) {
                    SubscriptionView(entry: .phraseLibrary)
                        .environmentObject(app)
                }
        case .result:
            VStack(spacing: 20) {
                Text(completed ? score.resultHeadline : (ja ? "途中終了" : "Practice stopped")).font(.title.bold())
                Text(score.percent.map { String($0) + "%" } ?? (ja ? "判定なし" : "No judgments"))
                    .font(.system(size: 52, weight: .bold, design: .rounded)).foregroundStyle(.mint)
                if score.judged > 0 { Text("\(score.hits) / \(score.judged)").foregroundStyle(.secondary) }
                if completed, let rank = score.rank {
                    Text((ja ? "ランク " : "Rank ") + rank).foregroundStyle(.secondary)
                }
                if completed, settings.challenge, score.judged > 0 {
                    Text((ja ? "ハイスコア " : "High score ") + String(score.hits)).foregroundStyle(.secondary)
                }
                if completed && settings.demo && settings.keys == [0] {
                    primary(ja ? "残り11キーへ" : "Play the other 11 keys") {
                        prior = score
                        settings.keys = Set(1..<12)
                        begin(challenge: false)
                    }
                }
                Button(ja ? "もう一度" : "Try again") {
                    prior = PhraseScore()
                    begin(challenge: settings.challenge)
                }.buttonStyle(.bordered)
                Button(ja ? "フレーズ一覧" : "Browse phrases") { panel = nil }
                if completed && PhraseShell.showsLessonIntro(region: app.offerRegion, locale: app.locale) {
                    Button(ja ? "レッスンを見る" : "View lessons") {
                        panel = nil
                        if embedded {
                            if guest { app.requestedGuestTab = .lesson }
                            else { app.requestedTab = .coaching }
                        } else {
                            // フルスクリーンのライブラリを閉じ終えてからタブを切り替える（JazzifyApp の onDismiss）
                            app.openLessonTabAfterDismissingPhraseLibrary()
                            dismiss()
                        }
                    }
                }
            }
        }
    }

    private func accessPrompt(login: Bool) -> some View {
        VStack(spacing: 24) {
            Image(systemName: "music.note.list").font(.largeTitle).foregroundStyle(.mint)
            Text(ja ? "フレーズライブラリ" : "Phrase Library").font(.title.bold())
            if login {
                Text(ja ? "ログインして利用権を確認してください。" : "Sign in to check your access.")
                primary(ja ? "ログイン" : "Sign in") {
                    app.phraseAfterLogin = selected
                    panel = nil
                    app.presentLogin = true
                    if !embedded { dismiss() }
                }
            } else {
                Text(offerText)
                // 日本ストア × 非日本語UI: 購入導線・再確認ボタンは出さず、案内のみ表示する
                if !isRegionLanguageUnavailable {
                    if canOfferPlans {
                        primary(L10n.t("library.viewPlans", locale: app.locale, namespace: "game")) { showPlans = true }
                        Button(ja ? "利用権を再確認" : "Check access again", action: recheckAccess)
                    } else {
                        primary(ja ? "利用権を再確認" : "Check access again", recheckAccess)
                    }
                }
            }
        }
        .multilineTextAlignment(.center)
    }

    private var canOfferPlans: Bool {
        SalesPlan.offersPlans(
            signedIn: !guest,
            billing: app.billingStatus,
            billingLoadFailed: app.billingStatusLoadFailed,
            region: app.offerRegion,
            locale: app.locale
        )
    }

    private var isRegionLanguageUnavailable: Bool {
        SalesPlan.isRegionLanguageUnavailable(region: app.offerRegion, locale: app.locale)
    }

    private func recheckAccess() {
        panel = nil
        choose(selected)
    }

    /// 購入画面を閉じた後、利用権があれば元のフレーズへ戻す。
    private func resumeAfterPlans() {
        Task {
            await app.refreshBillingStatus()
            if !locked { recheckAccess() }
        }
    }

    private var offerText: String {
        if isRegionLanguageUnavailable {
            return L10n.t("library.unavailableInRegionLanguage", locale: app.locale, namespace: "game")
        }
        switch app.offerRegion {
        case .japan:
            return ja ? "レッスンの月額プランで練習できます。" : "Practice with a monthly Lesson plan."
        case .overseas:
            return ja ? "ライブラリの契約で練習できます。" : "Practice with a Library subscription."
        case .unknown:
            return ja ? "利用できるプランは販売地域の確定後に案内します。" : "Available plans appear after the sales region is confirmed."
        }
    }

    private func primary(_ title: String, _ handler: @escaping () -> Void) -> some View {
        Button(action: handler) {
            Text(title).bold().frame(maxWidth: .infinity).padding(.vertical, 8)
        }.buttonStyle(.borderedProminent).foregroundStyle(.black)
    }

    private var demoCard: some View {
        Button(action: startDemo) {
            HStack {
                VStack(alignment: .leading, spacing: 4) {
                    Text(ja ? "Major 7th フレーズ1を試す" : "Try Major 7th Phrase 1").font(.headline)
                    Text(ja ? "C・BPM 160で1回返す" : "Play once in C at 160 BPM")
                        .font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                Image(systemName: "pianokeys")
            }
            .padding()
            .foregroundStyle(.mint)
            .background(.mint.opacity(0.1), in: RoundedRectangle(cornerRadius: 14))
        }
        .padding()
        .disabled(action != nil)
    }

    private func startDemo() {
        selected = .first
        settings = PhrasePractice(demo: true)
        prior = PhraseScore()
        action = .play
    }

    private func begin(challenge: Bool) {
        settings.challenge = challenge
        if challenge {
            settings.bpm = 120
            settings.laps = 1
            if !selected.isAll { settings.keys = Set(0..<12) }
        }
        panel = nil
        request(.play, selected)
    }

    private func choose(_ phrase: LibraryPhrase) {
        stopPreview()
        selected = phrase
        retry = nil
        settings = PhrasePractice()
        prior = PhraseScore()
        if phrase == .first { panel = .options }
        else if guest && !canPracticeOffline(phrase) { panel = .login }
        else { action = .check }
    }

    private func request(_ operation: Action, _ phrase: LibraryPhrase) {
        if operation == .notation {
            if playing != phrase {
                stopPreview()
                selected = phrase
                retry = nil
                pendingScoreAfterListen = phrase
                action = .listen
                return
            }
        } else {
            stopPreview()
        }
        selected = phrase
        retry = nil
        action = operation
    }

    private func stopPreview() {
        previewPlayer.stop()
        playing = nil
        pendingScoreAfterListen = nil
        scorePlayhead.player = nil
        scorePlayhead.stop()
        scorePlayhead.resetMeasure()
    }

    @MainActor private func load(_ operation: Action) async {
        defer { if !Task.isCancelled { action = nil } }
        do {
            let material = try await PhraseMaterial.fetch(
                selected, bpm: operation == .play ? settings.bpm : 160,
                preview: operation == .listen || operation == .notation, userID: offlineUser
            )
            try Task.checkCancellation()
            let first = material.phrases[0]
            switch operation {
            case .listen:
                guard let remote = URL(string: first.audioUrl) else { throw URLError(.badURL) }
                let loopSec = PhrasePractice.listenLoopSec(
                    loopDurationSec: first.loopDurationSec,
                    loopMeasures: material.stage.loopMeasures,
                    sectionMeasures: material.sectionMeasures
                )
                previewPlayer.onFailed = {
                    stopPreview()
                    retry = .listen
                }
                try await previewPlayer.play(remoteURL: remote, loopSec: loopSec)
                try Task.checkCancellation()
                playing = selected
                listenMeasureDurationSec = 60.0 * Double(max(1, material.stage.beatsPerMeasure)) / 160.0
                listenLoopMeasures = PhrasePractice.listenPlayMeasureCount(
                    loopMeasures: material.stage.loopMeasures,
                    sectionMeasures: material.sectionMeasures
                )
                scorePlayhead.player = previewPlayer
                scorePlayhead.loopSec = loopSec
                scorePlayhead.measureDurationSec = listenMeasureDurationSec
            case .notation:
                guard let url = first.musicXmlUrl,
                      let xml = await EarTrainingMusicXmlTextCache.fetchOrLoad(url: url) else {
                    throw URLError(.cannotDecodeContentData)
                }
                try Task.checkCancellation()
                listenMeasureDurationSec = 60.0 * Double(max(1, material.stage.beatsPerMeasure)) / 160.0
                let source = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXmlWithMeta(xml, phraseRelativeMeasures: true)
                let stripped = EarTrainingChordOsmdMusicXmlNormalizer.stripLyricsFromMusicXml(source.xml)
                let playScore = PhraseLibraryListenScore.playScore(
                    xml: stripped,
                    loopMeasures: material.stage.loopMeasures,
                    sectionMeasures: material.sectionMeasures
                )
                listenLoopMeasures = playScore.loopMeasures
                panel = .notation(EarTrainingMusicXmlTransposer.applyNotationInstrumentToDisplayMusicXml(playScore.xml))
            case .check: panel = .options
            case .play:
                var activeSettings = settings
                activeSettings.sectionMeasures = material.sectionMeasures
                if selected.isAll {
                    activeSettings.keys = [activeSettings.keys.min() ?? 0]
                }
                stage = material.stage
                let scoreOwner = offlineUser
                run = PhraseLibraryRun(phrase: selected, settings: activeSettings,
                                        phrases: activeSettings.storageIndices.map { material.phrases[$0] }) { result, finished in
                    run = nil
                    var combined = prior
                    combined.add(result)
                    score = combined
                    completed = finished
                    if finished && settings.demo {
                        let key = settings.keys == [0] ? "firstResponse" : "allKeys"
                        UserDefaults.standard.set(Date(), forKey: "phraseLibrary.demo." + key)
                    }
                    if finished && settings.challenge && settings.bpm == 120
                        && (selected.isAll || settings.keys.count == 12) {
                        let phrase = selected.rawValue
                        PhraseHighScoreStore.record(phrase, combined, userId: scoreOwner)
                        highScoreTick += 1
                        if scoreOwner == offlineUser { app.syncPhraseScores() }
                    }
                    panel = .result
                }
            }
        } catch PhraseMaterial.Denial.unauthorized {
            if !Task.isCancelled { panel = .login }
        } catch PhraseMaterial.Denial.subscription {
            if !Task.isCancelled { panel = .offer }
        } catch {
            if !Task.isCancelled { retry = operation }
        }
    }
}

/// ダウンロード削除・カテゴリ一括ダウンロード・利用権エラーのダイアログ。body の型チェックを軽くするため分離。
private struct PhraseLibraryDownloadDialogs: ViewModifier {
    @ObservedObject var downloads: PhraseLibraryDownloadManager
    let ja: Bool
    let locale: String
    @Binding var deleteTarget: LibraryPhrase?
    @Binding var categoryTarget: PhraseLibraryCatalog.Category?
    let categoryMessage: (PhraseLibraryCatalog.Category) -> String
    let startCategory: (PhraseLibraryCatalog.Category) -> Void

    func body(content: Content) -> some View {
        content
            .confirmationDialog(
                ja ? "ダウンロードを削除しますか？" : "Delete this download?",
                isPresented: Binding(get: { deleteTarget != nil }, set: { if !$0 { deleteTarget = nil } }),
                titleVisibility: .visible,
                presenting: deleteTarget
            ) { phrase in
                Button(ja ? "削除" : "Delete", role: .destructive) { downloads.delete(phrase) }
                Button(ja ? "キャンセル" : "Cancel", role: .cancel) {}
            }
            .confirmationDialog(
                categoryTarget.map { $0.title(locale: locale) } ?? "",
                isPresented: Binding(get: { categoryTarget != nil }, set: { if !$0 { categoryTarget = nil } }),
                titleVisibility: .visible,
                presenting: categoryTarget
            ) { category in
                Button(ja ? "ダウンロード" : "Download") { startCategory(category) }
                Button(ja ? "キャンセル" : "Cancel", role: .cancel) {}
            } message: { category in
                Text(categoryMessage(category))
            }
            .alert(
                downloads.accessDenied == .unauthorized
                    ? (ja ? "ログインして利用権を確認してください。" : "Sign in to check your access.")
                    : (ja ? "このフレーズのダウンロードには利用権が必要です。" : "Downloading this phrase requires access."),
                isPresented: Binding(get: { downloads.accessDenied != nil }, set: { if !$0 { downloads.accessDenied = nil } })
            ) {
                Button("OK", role: .cancel) {}
            }
    }
}
