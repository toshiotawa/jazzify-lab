import AVFoundation
import Combine
import CryptoKit
import Foundation

/// フレーズライブラリのオフライン素材。
/// 参照順: アプリ同梱 → ダウンロード済み → 再生時キャッシュ → CDN。
/// 同梱・ダウンロード済みのファイルは URL 文字列が完全一致するときだけ有効。
final class PhraseLibraryOfflineStore: @unchecked Sendable {
    static let shared = PhraseLibraryOfflineStore()

    static let tempos = [120, 160, 200, 240]
    static let bundledPhraseID = "01"

    private let lock = NSLock()
    private let bundleRoot: URL?
    private let downloadsRoot: URL
    private var bundledFiles: [String: String] = [:]
    private var bundledMaterials: [String: [String: Data]] = [:]
    private var manifest = Manifest()
    private var manifestLoaded = false
    private var manifestSavePending = false
    private let manifestQueue = DispatchQueue(label: "jp.jazzify.phrase-library.manifest", qos: .utility)

    struct Manifest: Codable {
        /// phrase id -> ダウンロード時に API が返した URL 一覧（4テンポ × 12キー × 音源/譜面）
        var phrases: [String: [String]] = [:]
        /// phrase id -> bpm -> practice モードの API 応答（オフライン時の素材情報）
        var materials: [String: [String: Data]] = [:]
    }

    private struct BundledManifest: Decodable {
        let files: [String: String]
    }

    init(bundleRoot: URL? = PhraseLibraryOfflineStore.defaultBundleRoot(),
         downloadsRoot: URL = PhraseLibraryOfflineStore.defaultDownloadsRoot()) {
        self.bundleRoot = bundleRoot
        self.downloadsRoot = downloadsRoot
        if let bundleRoot,
           let data = try? Data(contentsOf: bundleRoot.appendingPathComponent("manifest.json")),
           let decoded = try? JSONDecoder().decode(BundledManifest.self, from: data) {
            bundledFiles = decoded.files
            // 素材 JSON は元の構造のまま保持する。
            if let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
               let materials = object["materials"] as? [String: [String: Any]] {
                for (phrase, byBpm) in materials {
                    var out: [String: Data] = [:]
                    for (bpm, value) in byBpm {
                        out[bpm] = try? JSONSerialization.data(withJSONObject: value)
                    }
                    bundledMaterials[phrase] = out
                }
            }
        }
    }

    static func defaultBundleRoot() -> URL? {
        Bundle.main.url(forResource: "PhraseLibraryBundle", withExtension: nil)
    }

    static func defaultDownloadsRoot() -> URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("PhraseLibraryDownloads", isDirectory: true)
    }

    static func fileName(for urlString: String) -> String {
        let digest = SHA256.hash(data: Data(urlString.utf8))
        let hex = digest.map { String(format: "%02x", $0) }.joined()
        let ext = URL(string: urlString)?.pathExtension.lowercased() ?? ""
        return ext.isEmpty ? hex : "\(hex).\(ext)"
    }

    private var filesDirectory: URL { downloadsRoot.appendingPathComponent("files", isDirectory: true) }
    private var manifestURL: URL { downloadsRoot.appendingPathComponent("manifest.json") }

    private func loadManifestLocked() {
        guard !manifestLoaded else { return }
        manifestLoaded = true
        if let data = try? Data(contentsOf: manifestURL),
           let decoded = try? JSONDecoder().decode(Manifest.self, from: data) {
            manifest = decoded
        }
    }

    /// 続けて届く変更を 1 回の書き込みにまとめ、呼び出し元のスレッドでは書かない。
    private func scheduleManifestSaveLocked() {
        guard !manifestSavePending else { return }
        manifestSavePending = true
        manifestQueue.asyncAfter(deadline: .now() + 0.5) { [self] in writePendingManifest() }
    }

    private func writePendingManifest() {
        lock.lock()
        guard manifestSavePending else {
            lock.unlock()
            return
        }
        manifestSavePending = false
        let snapshot = manifest
        lock.unlock()
        guard let data = try? JSONEncoder().encode(snapshot) else { return }
        try? prepareDownloadsDirectory()
        try? data.write(to: manifestURL, options: .atomic)
    }

    /// 未保存の変更をすぐに書き出す。
    func flushManifest() {
        manifestQueue.sync { writePendingManifest() }
    }

    // MARK: - Catalog cache (最後に取得した一覧。オフライン時に同梱インデックスの代わりに使う)

    private func catalogCacheURL(_ name: String) -> URL {
        downloadsRoot.appendingPathComponent("catalog", isDirectory: true).appendingPathComponent(name + ".json")
    }

    func cachedCatalogData(name: String) -> Data? {
        lock.lock()
        defer { lock.unlock() }
        return try? Data(contentsOf: catalogCacheURL(name))
    }

    func cacheCatalogData(_ data: Data, name: String) {
        lock.lock()
        defer { lock.unlock() }
        try? prepareDownloadsDirectory()
        try? FileManager.default.createDirectory(
            at: downloadsRoot.appendingPathComponent("catalog", isDirectory: true),
            withIntermediateDirectories: true
        )
        try? data.write(to: catalogCacheURL(name), options: .atomic)
    }

    private func prepareDownloadsDirectory() throws {
        try FileManager.default.createDirectory(at: filesDirectory, withIntermediateDirectories: true)
        var root = downloadsRoot
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try? root.setResourceValues(values)
    }

    // MARK: - Lookup

    /// 同梱 → ダウンロード済み の順でローカルファイルを返す。どちらにもなければ nil。
    func localFileURL(for remote: URL) -> URL? {
        guard !remote.isFileURL else { return nil }
        let key = remote.absoluteString
        lock.lock()
        defer { lock.unlock() }
        if let bundled = bundledFileLocked(for: key) { return bundled }
        return downloadedFileLocked(for: key)
    }

    func localFileURL(forRemoteString string: String) -> URL? {
        let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
        guard let url = URL(string: trimmed) else { return nil }
        return localFileURL(for: url)
    }

    private func bundledFileLocked(for key: String) -> URL? {
        guard let bundleRoot, let name = bundledFiles[key] else { return nil }
        let url = bundleRoot.appendingPathComponent("files", isDirectory: true).appendingPathComponent(name)
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    private func downloadedFileLocked(for key: String) -> URL? {
        loadManifestLocked()
        let url = filesDirectory.appendingPathComponent(Self.fileName(for: key))
        return FileManager.default.fileExists(atPath: url.path) ? url : nil
    }

    func isBundled(urlString: String) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return bundledFileLocked(for: urlString) != nil
    }

    func isAvailableLocally(urlString: String) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return bundledFileLocked(for: urlString) != nil || downloadedFileLocked(for: urlString) != nil
    }

    // MARK: - Materials

    /// 更新が完了した素材を優先し、未更新・削除時は同梱版に戻す。
    func storedMaterialData(phrase: String, bpm: Int) -> Data? {
        lock.lock()
        defer { lock.unlock() }
        loadManifestLocked()
        if manifest.phrases[phrase] != nil, let data = manifest.materials[phrase]?[String(bpm)] {
            return data
        }
        return bundledMaterials[phrase]?[String(bpm)] ?? manifest.materials[phrase]?[String(bpm)]
    }

    func storeMaterialData(_ data: Data, phrase: String, bpm: Int) {
        lock.lock()
        defer { lock.unlock() }
        loadManifestLocked()
        guard manifest.phrases[phrase] == nil, bundledMaterials[phrase] == nil else { return }
        if manifest.materials[phrase]?[String(bpm)] == data { return }
        manifest.materials[phrase, default: [:]][String(bpm)] = data
        scheduleManifestSaveLocked()
    }

    /// 素材 JSON から audio_url / music_xml_url を取り出す。
    static func assetURLs(inMaterial data: Data) -> [String] {
        guard let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
              let phrases = object["phrases"] as? [[String: Any]] else { return [] }
        var urls: [String] = []
        for phrase in phrases {
            if let audio = phrase["audio_url"] as? String, !audio.isEmpty { urls.append(audio) }
            if let xml = phrase["music_xml_url"] as? String, !xml.isEmpty { urls.append(xml) }
        }
        return urls
    }

    // MARK: - Download records

    func downloadedURLs(phrase: String) -> [String]? {
        lock.lock()
        defer { lock.unlock() }
        loadManifestLocked()
        return manifest.phrases[phrase]
    }

    func recordDownload(phrase: String, urls: [String]) {
        lock.lock()
        defer { lock.unlock() }
        loadManifestLocked()
        manifest.phrases[phrase] = urls
        scheduleManifestSaveLocked()
    }

    static func fingerprint(_ urls: [String]) -> String {
        SHA256.hash(data: Data(urls.joined(separator: "\n").utf8))
            .map { String(format: "%02x", $0) }.joined()
    }

    /// API 応答とファイル一覧をまとめて確定する。書き込み失敗時は旧版を維持する。
    func commitDownload(phrase: String, materials: [String: Data]) throws {
        var urls: [String] = []
        for tempo in Self.tempos {
            guard let data = materials[String(tempo)] else { throw PhraseDownloadError.unavailable }
            let part = Self.assetURLs(inMaterial: data)
            guard part.count == 24 else { throw PhraseDownloadError.unavailable }
            urls += part
        }
        try replaceDownload(phrase: phrase, urls: urls, materials: materials)
    }

    private func replaceDownload(phrase: String, urls: [String]?, materials: [String: Data]?) throws {
        try manifestQueue.sync {
            lock.lock()
            defer { lock.unlock() }
            loadManifestLocked()
            if let urls, !urls.allSatisfy({ bundledFileLocked(for: $0) != nil || downloadedFileLocked(for: $0) != nil }) {
                throw PhraseDownloadError.unavailable
            }
            let old = manifest.phrases[phrase] ?? []
            var next = manifest
            next.phrases[phrase] = urls
            next.materials[phrase] = materials
            try prepareDownloadsDirectory()
            try JSONEncoder().encode(next).write(to: manifestURL, options: .atomic)
            manifest = next
            manifestSavePending = false
            removeUnusedLocked(old)
        }
    }

    private func removeUnusedLocked(_ urls: [String]) {
        let stillUsed = Set(manifest.phrases.values.flatMap { $0 })
        for url in Set(urls) where !stillUsed.contains(url) && bundledFiles[url] == nil {
            try? FileManager.default.removeItem(at: filesDirectory.appendingPathComponent(Self.fileName(for: url)))
        }
    }

    func discardUncommitted(_ urls: [String]) {
        lock.lock()
        defer { lock.unlock() }
        loadManifestLocked()
        removeUnusedLocked(urls)
    }

    func removeDownload(phrase: String) {
        try? replaceDownload(phrase: phrase, urls: nil, materials: nil)
    }

    func writeDownloadedFile(_ data: Data, for urlString: String) throws {
        try prepareDownloadsDirectory()
        try data.write(to: filesDirectory.appendingPathComponent(Self.fileName(for: urlString)), options: .atomic)
    }

    func downloadedFileExists(for urlString: String) -> Bool {
        lock.lock()
        defer { lock.unlock() }
        return downloadedFileLocked(for: urlString) != nil
    }

    /// 期待する URL 一覧がすべて同梱またはダウンロード済みか。
    func allAvailable(_ urls: [String]) -> Bool {
        !urls.isEmpty && urls.allSatisfy { isAvailableLocally(urlString: $0) }
    }

    func allBundled(_ urls: [String]) -> Bool {
        !urls.isEmpty && urls.allSatisfy { isBundled(urlString: $0) }
    }
}

// MARK: - Download manager

enum PhraseDownloadState: Equatable {
    case bundled
    case updateAvailable
    case notDownloaded
    case downloading(progress: Double)
    case downloaded
    case failed
}

struct PhraseCategoryDownloadState: Equatable {
    var running = false
    var completed = 0
    var total = 0
    var failed = 0
    var progress: Double { total == 0 ? 0 : Double(completed) / Double(total) }
}

enum PhraseDownloadError: Error { case unauthorized, subscription, unavailable }

@MainActor
final class PhraseLibraryDownloadManager: ObservableObject {
    static let shared = PhraseLibraryDownloadManager()

    @Published private(set) var revision = 0
    @Published private(set) var phraseProgress: [String: Double] = [:]
    @Published private(set) var failedPhrases: Set<String> = []
    @Published private(set) var categoryStates: [String: PhraseCategoryDownloadState] = [:]
    private var updates: Set<String> = []
    @Published var accessDenied: PhraseDownloadError?

    let store: PhraseLibraryOfflineStore
    /// 端末内のファイル確認の結果。素材、ダウンロード、削除のときだけ捨てる。
    private var availability: [String: PhraseDownloadState] = [:]
    private var phraseTasks: [String: Task<Void, Never>] = [:]
    private var categoryTasks: [String: Task<Void, Never>] = [:]

    init(store: PhraseLibraryOfflineStore = .shared) {
        self.store = store
    }

    // MARK: state

    func state(for phrase: LibraryPhrase) -> PhraseDownloadState {
        _ = revision
        let id = phrase.rawValue
        if let progress = phraseProgress[id] { return .downloading(progress: progress) }
        let available = availability[id] ?? resolveAvailability(id)
        availability[id] = available
        if failedPhrases.contains(id) { return .failed }
        if updates.contains(id), available == .downloaded || available == .bundled { return .updateAvailable }
        return available
    }

    private func resolveAvailability(_ id: String) -> PhraseDownloadState {
        if let recorded = store.downloadedURLs(phrase: id) {
            return store.allAvailable(recorded) ? .downloaded : .notDownloaded
        }
        if id == PhraseLibraryOfflineStore.bundledPhraseID,
           let urls = currentURLs(phrase: id), store.allBundled(urls) { return .bundled }
        return .notDownloaded
    }

    /// 保存済み素材（同梱または以前の取得）から 4 テンポ分の URL 一覧。そろっていなければ nil。
    func currentURLs(phrase id: String) -> [String]? {
        var urls: [String] = []
        for tempo in PhraseLibraryOfflineStore.tempos {
            guard let data = store.storedMaterialData(phrase: id, bpm: tempo) else { return nil }
            let part = PhraseLibraryOfflineStore.assetURLs(inMaterial: data)
            guard !part.isEmpty else { return nil }
            urls += part
        }
        return urls
    }

    func noteRevisions(_ revisions: [String: String]) {
        var changed = false
        for (id, remote) in revisions where phraseProgress[id] == nil {
            guard let urls = store.downloadedURLs(phrase: id) ?? currentURLs(phrase: id) else { continue }
            if PhraseLibraryOfflineStore.fingerprint(urls) != remote {
                if updates.insert(id).inserted { changed = true }
            } else if updates.remove(id) != nil {
                changed = true
            }
        }
        if changed { revision += 1 }
    }

    /// 練習時に別の版を見つけても、保存済みの全キーを部分的に上書きしない。
    func noteMaterial(phrase: LibraryPhrase, bpm: Int, practiceData: Data) {
        let id = phrase.rawValue
        if id == PhraseLibraryOfflineStore.bundledPhraseID || store.downloadedURLs(phrase: id) != nil {
            if let old = store.storedMaterialData(phrase: id, bpm: bpm),
               PhraseLibraryOfflineStore.assetURLs(inMaterial: old) != PhraseLibraryOfflineStore.assetURLs(inMaterial: practiceData),
               updates.insert(id).inserted { revision += 1 }
            return
        }
        store.storeMaterialData(practiceData, phrase: id, bpm: bpm)
    }

    // MARK: fetching

    nonisolated static func fetchMaterialData(_ phrase: LibraryPhrase, bpm: Int) async throws -> Data {
        let url = Config.webAppBaseURL.appendingPathComponent(".netlify/functions/phraseLibrary")
            .appending(queryItems: [
                URLQueryItem(name: "phrase", value: phrase.rawValue),
                URLQueryItem(name: "bpm", value: String(bpm)),
                URLQueryItem(name: "mode", value: "practice")
            ])
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        if phrase.requiresSubscription {
            guard let token = try? await SupabaseService.shared.accessToken() else {
                throw PhraseDownloadError.unauthorized
            }
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode
        if phrase.requiresSubscription, status == 401 || status == 403 { PhraseOfflineAccess.clear() }
        if status == 401 { throw PhraseDownloadError.unauthorized }
        if status == 403 { throw PhraseDownloadError.subscription }
        guard status == 200 else { throw PhraseDownloadError.unavailable }
        return data
    }

    private nonisolated func resolveMaterials(_ phrase: LibraryPhrase) async throws -> ([String: Data], [String]) {
        var materials: [String: Data] = [:]
        var urls: [String] = []
        for tempo in PhraseLibraryOfflineStore.tempos {
            try Task.checkCancellation()
            let data = try await Self.fetchMaterialData(phrase, bpm: tempo)
            _ = try PhraseMaterial.decode(data, phrase: phrase, bpm: tempo, preview: false)
            let part = PhraseLibraryOfflineStore.assetURLs(inMaterial: data)
            guard part.count == 24 else { throw PhraseDownloadError.unavailable }
            materials[String(tempo)] = data
            urls += part
        }
        return (materials, urls)
    }

    private nonisolated func downloadFile(_ urlString: String) async throws {
        guard let url = URL(string: urlString) else { throw URLError(.badURL) }
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        let (data, response) = try await URLSession.shared.data(for: request)
        try Task.checkCancellation()
        if let http = response as? HTTPURLResponse, !(200...299).contains(http.statusCode) {
            throw URLError(.badServerResponse)
        }
        guard !data.isEmpty else { throw URLError(.zeroByteResource) }
        if ["xml", "musicxml"].contains(url.pathExtension.lowercased()) {
            guard let text = String(data: data, encoding: .utf8),
                  text.contains("<score-partwise") || text.contains("<score-timewise"),
                  XMLParser(data: data).parse() else { throw URLError(.cannotDecodeContentData) }
        } else {
            let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
                .appendingPathExtension(url.pathExtension)
            defer { try? FileManager.default.removeItem(at: temp) }
            try data.write(to: temp)
            let audio = try AVAudioFile(forReading: temp)
            guard audio.length > 0 else { throw URLError(.cannotDecodeContentData) }
        }
        try store.writeDownloadedFile(data, for: urlString)
    }

    /// 1フレーズをダウンロードする。戻り値は成功したか。
    @discardableResult
    func download(_ phrase: LibraryPhrase, progress: ((Int, Int) -> Void)? = nil) async -> Bool {
        let id = phrase.rawValue
        guard phraseProgress[id] == nil else { return false }
        failedPhrases.remove(id)
        phraseProgress[id] = 0
        var staged: [String] = []
        defer {
            if !staged.isEmpty { store.discardUncommitted(staged) }
            availability[id] = nil
            phraseProgress[id] = nil
            revision += 1
        }
        do {
            let (materials, urls) = try await resolveMaterials(phrase)
            var seen = Set<String>()
            let missing = urls.filter { seen.insert($0).inserted && !store.isAvailableLocally(urlString: $0) }
            let total = urls.count
            var done = total - missing.count
            phraseProgress[id] = Double(done) / Double(max(total, 1))
            progress?(done, total)
            for url in missing {
                try Task.checkCancellation()
                try await downloadFile(url)
                staged.append(url)
                done += 1
                phraseProgress[id] = Double(done) / Double(max(total, 1))
                progress?(done, total)
            }
            try Task.checkCancellation()
            try await Task.detached(priority: .utility) { [store] in
                try store.commitDownload(phrase: id, materials: materials)
            }.value
            staged.removeAll()
            updates.remove(id)
            return true
        } catch is CancellationError {
            return false
        } catch let error as PhraseDownloadError where error == .unauthorized || error == .subscription {
            accessDenied = error
            failedPhrases.insert(id)
            return false
        } catch {
            if (error as? URLError)?.code == .cancelled { return false }
            failedPhrases.insert(id)
            return false
        }
    }

    func startDownload(_ phrase: LibraryPhrase) {
        let id = phrase.rawValue
        guard phraseTasks[id] == nil, phraseProgress[id] == nil else { return }
        phraseTasks[id] = Task { [weak self] in
            await self?.download(phrase)
            self?.phraseTasks[id] = nil
        }
    }

    func cancelDownload(_ phrase: LibraryPhrase) {
        if let task = phraseTasks[phrase.rawValue] {
            task.cancel()
        } else if phraseProgress[phrase.rawValue] != nil {
            categoryTasks[phrase.category]?.cancel()
        }
    }

    func delete(_ phrase: LibraryPhrase) {
        let id = phrase.rawValue
        let previous = store.downloadedURLs(phrase: id)
        store.removeDownload(phrase: id)
        if phrase == .first, let previous, previous != currentURLs(phrase: id) {
            updates.insert(id)
        } else {
            updates.remove(id)
        }
        failedPhrases.remove(phrase.rawValue)
        availability.removeAll()
        revision += 1
    }

    // MARK: category

    func categoryState(_ category: String) -> PhraseCategoryDownloadState {
        categoryStates[category] ?? PhraseCategoryDownloadState()
    }

    /// カテゴリ内の通常フレーズ（All を除く）をまとめてダウンロードする。
    func startCategoryDownload(_ category: String, phrases: [LibraryPhrase]) {
        guard categoryTasks[category] == nil else { return }
        let targets = phrases.filter { !$0.isAll && $0.category == category }
        guard !targets.isEmpty else { return }
        categoryStates[category] = PhraseCategoryDownloadState(running: true, completed: 0, total: targets.count, failed: 0)
        categoryTasks[category] = Task { [weak self] in
            guard let self else { return }
            var failed = 0
            for (index, phrase) in targets.enumerated() {
                if Task.isCancelled { break }
                if self.state(for: phrase) == .bundled || self.state(for: phrase) == .downloaded {
                    self.categoryStates[category]?.completed = index + 1
                    continue
                }
                guard self.phraseProgress[phrase.rawValue] == nil else {
                    self.categoryStates[category]?.completed = index + 1
                    continue
                }
                let ok = await self.download(phrase)
                if Task.isCancelled { break }
                if !ok { failed += 1 }
                if self.accessDenied != nil { failed += targets.count - index - 1; break }
                self.categoryStates[category]?.completed = index + 1
                self.categoryStates[category]?.failed = failed
            }
            self.categoryStates[category]?.running = false
            self.categoryStates[category]?.failed = failed
            self.categoryTasks[category] = nil
            self.revision += 1
        }
    }

    func cancelCategoryDownload(_ category: String) {
        categoryTasks[category]?.cancel()
    }

    /// おおよそのサイズ（バイト）。素材情報の audio_duration_sec から 1 秒あたり約 32KB で見積もる。
    func estimatedCategoryBytes(_ phrases: [LibraryPhrase]) -> Int? {
        var seconds = 0.0
        for phrase in phrases where !phrase.isAll {
            for tempo in PhraseLibraryOfflineStore.tempos {
                guard let data = store.storedMaterialData(phrase: phrase.rawValue, bpm: tempo),
                      let object = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
                      let rows = object["phrases"] as? [[String: Any]] else {
                    // 素材情報がまだない場合は Major 7th #1 の平均（約 0.24MB/本）で見積もる。
                    seconds += 12 * 6.0 * 160.0 / Double(tempo)
                    continue
                }
                for row in rows {
                    if let audio = row["audio_url"] as? String, store.isAvailableLocally(urlString: audio) { continue }
                    seconds += (row["audio_duration_sec"] as? Double) ?? Double(row["audio_duration_sec"] as? Int ?? 0)
                }
            }
        }
        if seconds == 0 { return nil }
        return Int(seconds * 32_000)
    }
}

// MARK: - Bundled index

enum PhraseLibraryBundledIndex {
    struct Index: Decodable {
        struct Category: Decodable {
            let id: String
            let titles: [String: String]
        }
        let categories: [Category]
        let phrases: [String: [String]]
    }

    static let index: Index? = {
        guard let root = PhraseLibraryOfflineStore.defaultBundleRoot(),
              let data = try? Data(contentsOf: root.appendingPathComponent("index.json")) else { return nil }
        return try? JSONDecoder().decode(Index.self, from: data)
    }()
}

/// 有料練習のオフライン許可は最後に契約を確認した本人だけ。通常のログインには使わない。
enum PhraseOfflineAccess {
    private static let key = "phraseLibrary.offlineGrant.v1"

    static func isNetworkFailure(_ error: Error) -> Bool {
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain {
            return [NSURLErrorNotConnectedToInternet, NSURLErrorNetworkConnectionLost,
                    NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost, NSURLErrorTimedOut,
                    NSURLErrorDNSLookupFailed, NSURLErrorDataNotAllowed].contains(ns.code)
        }
        guard let underlying = ns.userInfo[NSUnderlyingErrorKey] as? NSError else { return false }
        return underlying.domain == NSURLErrorDomain && isNetworkFailure(underlying)
    }

    static func record(_ billing: BillingStatusResponse, userID: UUID, now: Date = Date(),
                       defaults: UserDefaults = .standard) {
        let limit = now.addingTimeInterval(7 * 86400)
        func expiry(_ state: EntitlementState, _ end: Date?, _ cancel: Date?) -> Date? {
            guard [.active, .paymentIssueWithAccess, .cancelledButActiveUntilEnd].contains(state),
                  let end else { return nil }
            return min(limit, end, cancel ?? limit)
        }
        let base = expiry(billing.entitlementState, billing.currentPeriodEndsAt, nil)
        let lesson = billing.coachingSubscription.flatMap {
            expiry($0.entitlementState, $0.currentPeriodEndsAt, $0.pendingCancelEffectiveAt)
        }
        guard let until = [base, lesson].compactMap({ $0 }).max(), until > now else {
            clear(defaults: defaults)
            return
        }
        defaults.set(["id": userID.uuidString, "checked": now, "until": until], forKey: key)
    }

    static func permits(_ userID: UUID?, now: Date = Date(), defaults: UserDefaults = .standard) -> Bool {
        guard let userID, let grant = defaults.dictionary(forKey: key),
              grant["id"] as? String == userID.uuidString,
              let checked = grant["checked"] as? Date, let until = grant["until"] as? Date else { return false }
        return checked <= now && now < until
    }

    static func clear(defaults: UserDefaults = .standard) {
        defaults.removeObject(forKey: key)
    }
}
