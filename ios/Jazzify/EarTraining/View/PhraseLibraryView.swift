import SwiftUI
import AVFoundation
import StoreKit

struct PhraseLibraryRun {
    let phrase: LibraryPhrase
    let settings: PhrasePractice
    let phrases: [EarTrainingPhraseDetail]
    let onResult: (PhraseScore, Bool) -> Void
}

private struct PhraseMaterial: Decodable {
    let stage: EarTrainingStageDetail
    let phrases: [EarTrainingPhraseDetail]

    enum Denial: Error { case unauthorized, subscription }

    static func fetch(_ phrase: LibraryPhrase, bpm: Int, preview: Bool) async throws -> Self {
        let url = Config.phraseLibraryBaseURL.appendingPathComponent(".netlify/functions/phraseLibrary")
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
                throw Denial.unauthorized
            }
        }
        let (data, response) = try await URLSession.shared.data(for: request)
        let status = (response as? HTTPURLResponse)?.statusCode
        if status == 401, phrase.requiresSubscription, !preview { throw Denial.unauthorized }
        if status == 403, phrase.requiresSubscription, !preview { throw Denial.subscription }
        guard status == 200 else { throw URLError(.badServerResponse) }
        let material = try JSONDecoder().decode(Self.self, from: data)
        guard material.stage.bpm == bpm, material.stage.osmdTargetsFromScore == true,
              material.stage.slug.contains(phrase.category + "-p" + phrase.number),
              material.phrases.count == (preview ? 1 : 12),
              material.phrases.enumerated().allSatisfy({ index, item in
                  item.stageId == material.stage.id && item.loopDurationSec > 0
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
        let category: String
        let phrases: [Entry]
    }

    private static func get<T: Decodable>(_ query: [URLQueryItem], as type: T.Type) async throws -> T {
        let url = Config.phraseLibraryBaseURL.appendingPathComponent(".netlify/functions/phraseLibrary")
            .appending(queryItems: query)
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(type, from: data)
    }

    static func categories() async throws -> [Category] {
        try await get([URLQueryItem(name: "mode", value: "catalog")], as: Categories.self).categories
    }

    static func phrases(category: String) async throws -> [LibraryPhrase] {
        let data = try await get([
            URLQueryItem(name: "mode", value: "category"),
            URLQueryItem(name: "category", value: category),
            URLQueryItem(name: "bpm", value: "160")
        ], as: Entries.self)
        guard data.category == category else { throw URLError(.cannotParseResponse) }
        return try data.phrases.map { entry in
            guard let phrase = LibraryPhrase(rawValue: entry.id), phrase.category == category else {
                throw URLError(.cannotParseResponse)
            }
            return phrase
        }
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
                do {
                    let phrases = try await PhraseLibraryCatalog.phrases(category: category)
                    if !Task.isCancelled { complete(phrases) }
                } catch {
                    if !Task.isCancelled { complete(nil) }
                }
            }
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
    @EnvironmentObject private var app: AppState
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @State private var expanded: Set<String> = ["05-major-7th"]
    @State private var catalog: [PhraseLibraryCatalog.Category]?
    @State private var catalogFailed = false
    @State private var catalogAttempt = 0
    @State private var categoryPhrases: [String: [LibraryPhrase]] = [:]
    @State private var failedCategories: Set<String> = []
    @State private var selected = LibraryPhrase.first
    @State private var settings = PhrasePractice()
    @State private var panel: Panel?
    @State private var action: Action?
    @State private var retry: Action?
    @State private var player: AVPlayer?
    @State private var observation: NSKeyValueObservation?
    @State private var playing: LibraryPhrase?
    @State private var run: PhraseLibraryRun?
    @State private var stage: EarTrainingStageDetail?
    @State private var didOpen = false
    @State private var score = PhraseScore()
    @State private var prior = PhraseScore()
    @State private var completed = false
    @State private var offerRegion = PhraseOfferRegion.unknown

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
        .task {
            let country = await Storefront.current?.countryCode
            offerRegion = PhraseOfferRegion.fromStorefront(country)
            app.updateOfferRegion(storefrontCountryCode: country)
        }
        .task(id: catalogAttempt) {
            guard !isDemoEntry, catalog == nil else { return }
            catalogFailed = false
            do {
                let result = try await PhraseLibraryCatalog.categories()
                if !Task.isCancelled { catalog = result }
            } catch {
                if !Task.isCancelled { catalogFailed = true }
            }
        }
        .task(id: action) { if let action { await load(action) } }
        .onDisappear { stopPreview() }
        .onChange(of: scenePhase) { phase in
            if phase == .background {
                if action == .listen { action = nil }
                stopPreview()
            }
        }
        .onReceive(NotificationCenter.default.publisher(for: .AVPlayerItemDidPlayToEndTime)) { note in
            if let item = note.object as? AVPlayerItem, item === player?.currentItem { stopPreview() }
        }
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
            ScrollViewReader { proxy in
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
                                            ForEach(phrases) { phrase in row(phrase) }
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
                                    Button {
                                        if expanded.contains(category.id) { expanded.remove(category.id) }
                                        else { expanded.insert(category.id) }
                                    } label: {
                                        HStack {
                                            Text(category.title(locale: app.locale.rawValue)).font(.title2.bold())
                                            Spacer()
                                            Image(systemName: expanded.contains(category.id) ? "chevron.up" : "chevron.down").font(.caption.bold())
                                        }
                                        .padding().background(Color(hex: "162539"))
                                    }
                                    .id(category.id)
                                }
                            }
                        } else {
                            ProgressView().frame(maxWidth: .infinity).padding()
                        }
                    }
                    .padding(.trailing, 24)
                }
                .overlay(alignment: .trailing) {
                    if let catalog {
                        ScrollView {
                            VStack(spacing: 0) {
                                ForEach(Array(catalog.enumerated()), id: \.element.id) { index, category in
                                    Button(String(index + 1)) {
                                        expanded.insert(category.id)
                                        proxy.scrollTo(category.id, anchor: .top)
                                    }
                                    .font(.caption.bold()).frame(width: 24, height: 30)
                                    .accessibilityLabel(category.title(locale: app.locale.rawValue))
                                }
                            }
                        }
                        .scrollIndicators(.hidden)
                        .frame(width: 24)
                        .frame(maxHeight: CGFloat(catalog.count * 30))
                    }
                }
                .background(Color(hex: "0f172a"))
            }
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

    private func row(_ phrase: LibraryPhrase) -> some View {
        HStack(spacing: 6) {
            Button { choose(phrase) } label: {
                HStack {
                    Text(phrase.title).font(.headline)
                    if phrase.requiresSubscription && locked { Image(systemName: "lock.fill").font(.caption) }
                    Spacer()
                }
                .foregroundStyle(.white)
                .opacity(phrase.requiresSubscription && locked ? 0.6 : 1)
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
                        Button("All Keys") { settings.keys = Set(0..<12) }
                    }
                    LazyVGrid(columns: Array(repeating: GridItem(.flexible()), count: 6), spacing: 8) {
                        ForEach(0..<12, id: \.self) { index in
                            let checked = settings.keys.contains(index)
                            Button {
                                if checked { settings.keys.remove(index) } else { settings.keys.insert(index) }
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
                    primary(ja ? "練習する" : "Practice") { begin() }.disabled(settings.keys.isEmpty)
                }
            }
            .scrollIndicators(.hidden)
        case .notation(let xml):
            EarTrainingOSMDScoreWebView(
                scoreScrollActive: false, activeMeasureNumber: 1, measureDurationSec: 1.5,
                musicXMLText: xml, renderKey: 1, playheadAnimating: false,
                zoom: 0.8, manualScrollEnabled: true
            )
        case .login:
            accessPrompt(login: true)
        case .offer:
            accessPrompt(login: false)
                .task {
                    offerRegion = PhraseOfferRegion.fromStorefront(await Storefront.current?.countryCode)
                }
        case .result:
            VStack(spacing: 20) {
                Text(completed ? score.resultHeadline : (ja ? "途中終了" : "Practice stopped")).font(.title.bold())
                Text(score.percent.map { String($0) + "%" } ?? (ja ? "判定なし" : "No judgments"))
                    .font(.system(size: 52, weight: .bold, design: .rounded)).foregroundStyle(.mint)
                if score.judged > 0 { Text("\(score.hits) / \(score.judged)").foregroundStyle(.secondary) }
                if completed && settings.demo && settings.keys == [0] {
                    primary(ja ? "残り11キーへ" : "Play the other 11 keys") {
                        prior = score
                        settings.keys = Set(1..<12)
                        begin()
                    }
                }
                Button(ja ? "もう一度" : "Try again") {
                    prior = PhraseScore()
                    begin()
                }.buttonStyle(.bordered)
                Button(ja ? "フレーズ一覧" : "Browse phrases") { panel = nil }
                if completed && PhraseShell.showsLessonIntro(region: offerRegion, locale: app.locale) {
                    Button(ja ? "レッスンを見る" : "View lessons") {
                        panel = nil
                        if guest { app.requestedGuestTab = .lesson }
                        else { app.requestedTab = .coaching }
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
                primary(ja ? "利用権を再確認" : "Check access again") {
                    panel = nil
                    choose(selected)
                }
            }
        }
        .multilineTextAlignment(.center)
    }

    private var offerText: String {
        switch offerRegion {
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

    private func begin() {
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
        else if guest { panel = .login }
        else { action = .check }
    }

    private func request(_ operation: Action, _ phrase: LibraryPhrase) {
        stopPreview()
        selected = phrase
        retry = nil
        action = operation
    }

    private func stopPreview() {
        observation = nil
        player?.pause()
        player = nil
        playing = nil
    }

    @MainActor private func load(_ operation: Action) async {
        defer { if !Task.isCancelled { action = nil } }
        do {
            let material = try await PhraseMaterial.fetch(
                selected, bpm: operation == .play ? settings.bpm : 160,
                preview: operation == .listen || operation == .notation
            )
            try Task.checkCancellation()
            let first = material.phrases[0]
            switch operation {
            case .listen:
                guard let url = URL(string: first.audioUrl) else { throw URLError(.badURL) }
                let item = AVPlayerItem(url: url)
                item.forwardPlaybackEndTime = CMTime(seconds: first.loopDurationSec / 2, preferredTimescale: 600)
                let preview = AVPlayer(playerItem: item)
                observation = item.observe(\.status, options: [.new]) { item, _ in
                    guard item.status == .failed else { return }
                    Task { @MainActor in
                        guard player?.currentItem === item else { return }
                        stopPreview()
                        retry = .listen
                    }
                }
                player = preview
                playing = selected
                preview.play()
            case .notation:
                guard let url = first.musicXmlUrl,
                      let xml = await EarTrainingMusicXmlTextCache.fetchOrLoad(url: url) else {
                    throw URLError(.cannotDecodeContentData)
                }
                try Task.checkCancellation()
                let source = EarTrainingChordOsmdMusicXmlNormalizer.normalizeChordOsmdMusicXmlWithMeta(xml, phraseRelativeMeasures: true)
                let stripped = EarTrainingChordOsmdMusicXmlNormalizer.stripLyricsFromMusicXml(source.xml)
                panel = .notation(EarTrainingMusicXmlTransposer.applyNotationInstrumentToDisplayMusicXml(stripped))
            case .check: panel = .options
            case .play:
                stage = material.stage
                run = PhraseLibraryRun(phrase: selected, settings: settings,
                                        phrases: settings.storageIndices.map { material.phrases[$0] }) { result, finished in
                    run = nil
                    var combined = prior
                    combined.add(result)
                    score = combined
                    completed = finished
                    if finished && settings.demo {
                        let key = settings.keys == [0] ? "firstResponse" : "allKeys"
                        UserDefaults.standard.set(Date(), forKey: "phraseLibrary.demo." + key)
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
