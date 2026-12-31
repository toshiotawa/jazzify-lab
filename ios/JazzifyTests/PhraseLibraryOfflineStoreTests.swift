import XCTest
@testable import Jazzify

final class PhraseLibraryOfflineStoreTests: XCTestCase {
    private var root: URL!
    private var bundleRoot: URL!
    private var downloadsRoot: URL!

    private let bundledURL = "https://cdn.example.com/p01_k01_c.mp3"
    private let downloadedURL = "https://cdn.example.com/p02_k01_c.mp3"
    private let remoteURL = "https://cdn.example.com/p03_k01_c.mp3"

    override func setUpWithError() throws {
        root = FileManager.default.temporaryDirectory.appendingPathComponent("PhraseLibraryOfflineStoreTests-" + UUID().uuidString)
        bundleRoot = root.appendingPathComponent("bundle", isDirectory: true)
        downloadsRoot = root.appendingPathComponent("downloads", isDirectory: true)
        try FileManager.default.createDirectory(at: bundleRoot.appendingPathComponent("files"), withIntermediateDirectories: true)
        let name = PhraseLibraryOfflineStore.fileName(for: bundledURL)
        try Data("bundled".utf8).write(to: bundleRoot.appendingPathComponent("files").appendingPathComponent(name))
        let manifest: [String: Any] = [
            "files": [bundledURL: name],
            "materials": ["01": ["160": ["stage": ["bpm": 160], "phrases": [["audio_url": bundledURL]]]]]
        ]
        try JSONSerialization.data(withJSONObject: manifest).write(to: bundleRoot.appendingPathComponent("manifest.json"))
    }

    override func tearDownWithError() throws {
        try? FileManager.default.removeItem(at: root)
    }

    private func makeStore() -> PhraseLibraryOfflineStore {
        PhraseLibraryOfflineStore(bundleRoot: bundleRoot, downloadsRoot: downloadsRoot)
    }

    func testBundledFileResolvesByExactURL() throws {
        let store = makeStore()
        let local = store.localFileURL(for: URL(string: bundledURL)!)
        XCTAssertNotNil(local)
        XCTAssertEqual(try String(contentsOf: local!, encoding: .utf8), "bundled")
        XCTAssertTrue(store.isBundled(urlString: bundledURL))
        // バージョン違いの URL は同梱扱いにしない
        XCTAssertNil(store.localFileURL(for: URL(string: bundledURL + "?v=2")!))
        XCTAssertNil(store.localFileURL(for: URL(string: remoteURL)!))
        XCTAssertNil(store.localFileURL(for: local!))
    }

    func testDownloadedFileResolvesAndPersistsAcrossInstances() throws {
        let store = makeStore()
        try store.writeDownloadedFile(Data("downloaded".utf8), for: downloadedURL)
        store.recordDownload(phrase: "02", urls: [downloadedURL])
        let local = store.localFileURL(for: URL(string: downloadedURL)!)
        XCTAssertEqual(try String(contentsOf: local!, encoding: .utf8), "downloaded")

        store.flushManifest()
        let reopened = makeStore()
        XCTAssertEqual(reopened.downloadedURLs(phrase: "02"), [downloadedURL])
        XCTAssertTrue(reopened.downloadedFileExists(for: downloadedURL))
        XCTAssertNotNil(reopened.localFileURL(for: URL(string: downloadedURL)!))
    }

    func testChangedURLIsTreatedAsNotDownloaded() throws {
        let store = makeStore()
        let old = "https://cdn.example.com/p05_v12.mp3"
        let new = "https://cdn.example.com/p05_v13.mp3"
        try store.writeDownloadedFile(Data("old".utf8), for: old)
        store.recordDownload(phrase: "05-major-7th-p05", urls: [old])
        XCTAssertTrue(store.allAvailable([old]))
        XCTAssertFalse(store.allAvailable([new]))
        XCTAssertNil(store.localFileURL(for: URL(string: new)!))
    }

    func testBundledTakesPrecedenceOverDownloaded() throws {
        let store = makeStore()
        try store.writeDownloadedFile(Data("downloaded-copy".utf8), for: bundledURL)
        let local = store.localFileURL(for: URL(string: bundledURL)!)
        XCTAssertEqual(try String(contentsOf: local!, encoding: .utf8), "bundled")
        XCTAssertTrue(local!.path.hasPrefix(bundleRoot.path))
    }

    func testRemoveDownloadDeletesOnlyUnusedFiles() throws {
        let store = makeStore()
        let shared = "https://cdn.example.com/shared.mp3"
        let only = "https://cdn.example.com/only.mp3"
        try store.writeDownloadedFile(Data("s".utf8), for: shared)
        try store.writeDownloadedFile(Data("o".utf8), for: only)
        store.recordDownload(phrase: "a", urls: [shared, only])
        store.recordDownload(phrase: "b", urls: [shared])
        store.removeDownload(phrase: "a")
        XCTAssertNil(store.downloadedURLs(phrase: "a"))
        XCTAssertFalse(store.downloadedFileExists(for: only))
        XCTAssertTrue(store.downloadedFileExists(for: shared))
        store.removeDownload(phrase: "b")
        XCTAssertFalse(store.downloadedFileExists(for: shared))
    }

    func testStoredMaterialPrefersBundledAndFallsBackToSaved() throws {
        let store = makeStore()
        let bundled = store.storedMaterialData(phrase: "01", bpm: 160)
        XCTAssertNotNil(bundled)
        XCTAssertEqual(PhraseLibraryOfflineStore.assetURLs(inMaterial: bundled!), [bundledURL])
        XCTAssertNil(store.storedMaterialData(phrase: "01", bpm: 120))

        let saved = Data(#"{"phrases":[{"audio_url":"https://cdn.example.com/a.mp3","music_xml_url":"https://cdn.example.com/a.musicxml"}]}"#.utf8)
        store.storeMaterialData(saved, phrase: "07-m7b5-p01", bpm: 200)
        store.flushManifest()
        let reopened = makeStore()
        XCTAssertEqual(reopened.storedMaterialData(phrase: "07-m7b5-p01", bpm: 200), saved)
        XCTAssertEqual(
            PhraseLibraryOfflineStore.assetURLs(inMaterial: saved),
            ["https://cdn.example.com/a.mp3", "https://cdn.example.com/a.musicxml"]
        )
    }

    func testCatalogCacheRoundTrip() throws {
        let store = makeStore()
        XCTAssertNil(store.cachedCatalogData(name: "catalog"))
        let data = Data(#"{"categories":[]}"#.utf8)
        store.cacheCatalogData(data, name: "catalog")
        XCTAssertEqual(makeStore().cachedCatalogData(name: "catalog"), data)
    }

    func testOnPlayCacheFallsBackAfterOfflineStore() throws {
        // 同梱・ダウンロードにない URL は nil を返し、呼び出し側が再生時キャッシュ → CDN に進む。
        let store = makeStore()
        XCTAssertNil(store.localFileURL(forRemoteString: "  " + remoteURL + " "))
        let cache = RemoteAudioFileCache(subdirectory: "PhraseLibraryOfflineStoreTests-" + UUID().uuidString)
        XCTAssertNil(cache.cachedLocalFileURLIfPresent(for: URL(string: remoteURL)!))
    }

    func testAppBundleContainsMajor7thPhrase1AndIndex() throws {
        let store = PhraseLibraryOfflineStore.shared
        for tempo in PhraseLibraryOfflineStore.tempos {
            let data = try XCTUnwrap(store.storedMaterialData(phrase: "01", bpm: tempo), "missing bundled material \(tempo)")
            let urls = PhraseLibraryOfflineStore.assetURLs(inMaterial: data)
            XCTAssertEqual(urls.count, 24, "tempo \(tempo)")
            XCTAssertTrue(store.allBundled(urls), "tempo \(tempo)")
        }
        let index = try XCTUnwrap(PhraseLibraryBundledIndex.index)
        XCTAssertEqual(index.categories.count, 20)
        XCTAssertEqual(index.categories.first?.id, "05-major-7th")
        XCTAssertEqual(index.phrases.values.reduce(0) { $0 + $1.count }, 333)
        XCTAssertEqual(index.phrases["05-major-7th"]?.first, "01")
    }

    @MainActor
    func testDownloadStateFollowsNewMaterialAndDeletion() throws {
        let store = makeStore()
        let manager = PhraseLibraryDownloadManager(store: store)
        let phrase = try XCTUnwrap(LibraryPhrase(rawValue: "07-m7b5-p01"))
        try store.writeDownloadedFile(Data("d".utf8), for: downloadedURL)
        let old = Data(#"{"phrases":[{"audio_url":"https://cdn.example.com/p02_k01_c.mp3"}]}"#.utf8)
        store.storeMaterialData(old, phrase: phrase.rawValue, bpm: 160)
        store.recordDownload(phrase: phrase.rawValue, urls: [downloadedURL])
        XCTAssertEqual(manager.state(for: phrase), .downloaded)

        let changed = Data(#"{"phrases":[{"audio_url":"https://cdn.example.com/new.mp3"}]}"#.utf8)
        for tempo in PhraseLibraryOfflineStore.tempos {
            manager.noteMaterial(phrase: phrase, bpm: tempo, practiceData: changed)
        }
        XCTAssertEqual(manager.state(for: phrase), .updateAvailable)
        XCTAssertEqual(store.storedMaterialData(phrase: phrase.rawValue, bpm: 160), old)
        manager.noteRevisions([phrase.rawValue: PhraseLibraryOfflineStore.fingerprint([downloadedURL])])
        XCTAssertEqual(manager.state(for: phrase), .downloaded)
        manager.noteRevisions([phrase.rawValue: "different"])
        XCTAssertEqual(manager.state(for: phrase), .updateAvailable)

        try store.writeDownloadedFile(Data("n".utf8), for: "https://cdn.example.com/new.mp3")
        store.recordDownload(phrase: phrase.rawValue, urls: ["https://cdn.example.com/new.mp3"])
        manager.delete(phrase)
        XCTAssertEqual(manager.state(for: phrase), .notDownloaded)
    }

    private func package(_ audio: String, xml: String) throws -> [String: Data] {
        let rows = Array(repeating: ["audio_url": audio, "music_xml_url": xml], count: 12)
        let data = try JSONSerialization.data(withJSONObject: ["phrases": rows])
        return Dictionary(uniqueKeysWithValues: PhraseLibraryOfflineStore.tempos.map { (String($0), data) })
    }

    func testAtomicUpdateKeepsPlayableVersionUntilCompleteAndPrunesOldFiles() throws {
        let store = makeStore()
        let xml = "https://cdn.example.com/score.musicxml"
        let nextXML = xml + "?jzrev=2"
        let old = try package(downloadedURL, xml: xml)
        let next = try package(downloadedURL, xml: nextXML)
        for url in [downloadedURL, xml] {
            try store.writeDownloadedFile(Data("old".utf8), for: url)
        }
        try store.commitDownload(phrase: "02", materials: old)
        XCTAssertThrowsError(try store.commitDownload(phrase: "02", materials: next))
        XCTAssertEqual(makeStore().storedMaterialData(phrase: "02", bpm: 160), old["160"])
        XCTAssertTrue(store.downloadedFileExists(for: xml))
        try store.writeDownloadedFile(Data("new".utf8), for: nextXML)
        try store.commitDownload(phrase: "02", materials: next)
        XCTAssertFalse(store.downloadedFileExists(for: xml))
        XCTAssertTrue(store.downloadedFileExists(for: downloadedURL))
        XCTAssertEqual(makeStore().storedMaterialData(phrase: "02", bpm: 240), next["240"])
        store.removeDownload(phrase: "02")
        XCTAssertNil(makeStore().storedMaterialData(phrase: "02", bpm: 240))
    }

    func testUpdatedPackageWinsOverBundledMetadataUntilDeleted() throws {
        let store = makeStore()
        let xml = "https://cdn.example.com/score.musicxml"
        let next = try package(downloadedURL, xml: xml)
        for url in [downloadedURL, xml] {
            try store.writeDownloadedFile(Data("new".utf8), for: url)
        }
        try store.commitDownload(phrase: "01", materials: next)
        XCTAssertEqual(makeStore().storedMaterialData(phrase: "01", bpm: 160), next["160"])
        store.removeDownload(phrase: "01")
        let restored = try XCTUnwrap(makeStore().storedMaterialData(phrase: "01", bpm: 160))
        XCTAssertEqual(PhraseLibraryOfflineStore.assetURLs(inMaterial: restored), [bundledURL])
    }

    func testOfflineGrantRequiresSameUserAndExpiresAtEarlierOfPeriodOrSevenDays() throws {
        let name = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: name))
        defer { defaults.removePersistentDomain(forName: name) }
        let id = UUID()
        let now = Date(timeIntervalSince1970: 1800000000)
        for days in [2, 30] {
            let billing = BillingStatusResponse(provider: .apple, status: .active, entitlementState: .active,
                planCode: "core_monthly", trialUsed: false,
                currentPeriodEndsAt: now.addingTimeInterval(Double(days) * 86400))
            PhraseOfflineAccess.record(billing, userID: id, now: now, defaults: defaults)
            XCTAssertTrue(PhraseOfflineAccess.permits(id, now: now, defaults: defaults))
            XCTAssertFalse(PhraseOfflineAccess.permits(UUID(), now: now, defaults: defaults))
            let limit = now.addingTimeInterval(Double(min(days, 7)) * 86400)
            XCTAssertFalse(PhraseOfflineAccess.permits(id, now: limit, defaults: defaults))
            PhraseOfflineAccess.clear(defaults: defaults)
            XCTAssertFalse(PhraseOfflineAccess.permits(id, now: now, defaults: defaults))
        }
    }

    @MainActor
    func testDownloadStateForBundledPhrase() throws {
        let manager = PhraseLibraryDownloadManager(store: .shared)
        XCTAssertEqual(manager.state(for: .first), .bundled)
    }
}
