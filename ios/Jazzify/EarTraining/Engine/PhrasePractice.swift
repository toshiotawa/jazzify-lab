import Foundation

struct LibraryPhrase: RawRepresentable, Hashable, Identifiable {
    let rawValue: String
    static let first = LibraryPhrase(validated: "01")
    static let second = LibraryPhrase(validated: "02")

    private init(validated: String) { rawValue = validated }

    init?(rawValue: String) {
        if rawValue == "01" || rawValue == "02" {
            self.rawValue = rawValue
            return
        }
        let pattern = "^(?:0[1-9]|1[0-2]|1[4-9]|20)-[a-z0-9-]+-(?:p(?:0[1-9]|[1-9][0-9])|all)$"
        guard rawValue.range(of: pattern, options: .regularExpression) != nil else { return nil }
        self.rawValue = rawValue
    }

    var id: String { rawValue }
    private var legacy: Bool { rawValue == "01" || rawValue == "02" }
    var isAll: Bool { rawValue.hasSuffix("-all") }
    var category: String { legacy ? "05-major-7th" : String(rawValue.dropLast(4)) }
    var number: String { legacy ? rawValue : (isAll ? "all" : String(rawValue.suffix(2))) }
    var requiresSubscription: Bool { category != "05-major-7th" || number != "01" }
    var title: String { isAll ? "All" : String(Int(number) ?? 0) }

    init?(url: URL) {
        guard url.scheme == "jazzify", url.host == "phrases" else { return nil }
        self.init(rawValue: url.lastPathComponent)
    }
}

struct PhrasePractice {
    static let names = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"]
    static let tempos = [120, 160, 200, 240]
    var keys: Set<Int> = [0]
    var bpm = 160
    var laps = 1 // 0 = unlimited
    var demo = false
    var challenge = false
    var sectionMeasures: Int? = nil

    var storageIndices: [Int] {
        Self.names.indices.filter(keys.contains).map { (12 - $0) % 12 }
    }

    func next(after index: Int, lap: Int) -> Int? {
        if index + 1 < keys.count { return index + 1 }
        return laps == 0 || lap < laps ? 0 : nil
    }

    static func inResponse(measure: Int, measures: Int, sectionMeasures: Int? = nil) -> Bool {
        let section = (sectionMeasures ?? measures) > 0 ? (sectionMeasures ?? measures) : measures
        guard section > 0, measure >= 1 else { return false }
        return ((measure - 1) % section) >= section / 2
    }

    static func listenLoopSec(loopDurationSec: Double, loopMeasures: Int, sectionMeasures: Int? = nil) -> Double {
        let safeLoop = loopDurationSec > 0 ? loopDurationSec : 0
        let ratio: Double
        if let sectionMeasures, sectionMeasures > 0, sectionMeasures < loopMeasures {
            ratio = Double(sectionMeasures) / Double(loopMeasures)
        } else {
            ratio = 1
        }
        return (safeLoop * ratio) / 2
    }

    static func listenLoopFrameCount(sampleRate: Double, loopSec: Double, availableFrames: Int) -> Int {
        guard sampleRate > 0, loopSec > 0, availableFrames > 0 else { return 0 }
        let frames = Int((loopSec * sampleRate).rounded())
        return max(1, min(availableFrames, frames))
    }

    static func listenPlayMeasureCount(loopMeasures: Int, sectionMeasures: Int? = nil) -> Int {
        let section: Int
        if let sectionMeasures, sectionMeasures > 0, sectionMeasures <= loopMeasures {
            section = sectionMeasures
        } else {
            section = loopMeasures
        }
        if section >= 2, section % 2 == 0 { return section / 2 }
        return max(1, loopMeasures)
    }
}

struct PhraseScore: Equatable {
    private(set) var hits = 0
    private(set) var judged = 0

    mutating func add(hits: Int, misses: Int) {
        self.hits += hits
        judged += hits + misses
    }

    mutating func add(_ other: PhraseScore) {
        add(hits: other.hits, misses: other.judged - other.hits)
    }

    var percent: Int? {
        judged == 0 ? nil : Int((Double(hits) * 100 / Double(judged)).rounded())
    }

    var resultHeadline: String {
        PhraseResultCopy.resultHeadline(percent)
    }

    var rank: String? {
        PhraseResultCopy.scoreRank(percent)
    }
}

enum PhraseResultCopy {
    static func scoreRank(_ percent: Int?) -> String? {
        guard let percent else { return nil }
        if percent >= 100 { return "S" }
        if percent >= 80 { return "A" }
        if percent >= 60 { return "B" }
        if percent >= 40 { return "C" }
        if percent >= 20 { return "D" }
        return "E"
    }

    static func resultHeadline(_ percent: Int?) -> String {
        scoreRank(percent) ?? "Complete!"
    }
}

struct PhraseHighScore: Equatable, Codable {
    var correct: Int
    var judged: Int
    var percent: Int
    var rank: String

    static func from(_ score: PhraseScore) -> PhraseHighScore? {
        guard let percent = score.percent, let rank = score.rank else { return nil }
        return PhraseHighScore(correct: score.hits, judged: score.judged, percent: percent, rank: rank)
    }

    static func better(_ current: PhraseHighScore?, _ next: PhraseHighScore) -> PhraseHighScore {
        guard let current else { return next }
        if next.correct != current.correct { return next.correct > current.correct ? next : current }
        return next.percent > current.percent ? next : current
    }
}

enum PhraseHighScoreStore {
    static func key(_ phrase: String) -> String { "phraseLibrary.highScore." + phrase }

    static func read(_ phrase: String) -> PhraseHighScore? {
        guard let data = UserDefaults.standard.data(forKey: key(phrase)) else { return nil }
        return try? JSONDecoder().decode(PhraseHighScore.self, from: data)
    }

    static func write(_ phrase: String, _ score: PhraseHighScore) {
        if let data = try? JSONEncoder().encode(score) {
            UserDefaults.standard.set(data, forKey: key(phrase))
        }
    }

    static func record(_ phrase: String, _ score: PhraseScore) -> PhraseHighScore? {
        guard let next = PhraseHighScore.from(score) else { return read(phrase) }
        let best = PhraseHighScore.better(read(phrase), next)
        write(phrase, best)
        return best
    }

    static func label(_ phrase: String) -> (score: String, rank: String) {
        guard let best = read(phrase) else { return ("-", "-") }
        return (String(best.correct), best.rank)
    }

    static func syncRemote() async {
        struct Row: Decodable {
            let phrase_id: String
            let correct: Int
            let judged: Int
            let percent: Int
            let rank: String
        }
        guard (try? await SupabaseService.shared.accessToken()) != nil else { return }
        guard let rows: [Row] = try? await SupabaseService.shared.client
            .from("phrase_library_high_scores")
            .select("phrase_id, correct, judged, percent, rank")
            .execute()
            .value else { return }
        for row in rows {
            let remote = PhraseHighScore(correct: row.correct, judged: row.judged, percent: row.percent, rank: row.rank)
            write(row.phrase_id, PhraseHighScore.better(read(row.phrase_id), remote))
        }
    }

    static func recordRemote(_ phrase: String, _ score: PhraseScore) async {
        _ = record(phrase, score)
        guard let next = PhraseHighScore.from(score) else { return }
        guard (try? await SupabaseService.shared.accessToken()) != nil else { return }
        struct Params: Encodable {
            let p_phrase_id: String
            let p_correct: Int
            let p_judged: Int
        }
        _ = try? await SupabaseService.shared.client
            .rpc("rpc_upsert_phrase_library_high_score", params: Params(
                p_phrase_id: phrase, p_correct: next.correct, p_judged: next.judged
            ))
            .execute()
    }
}

enum PhraseOfferRegion: Equatable {
    case japan, overseas, unknown

    static func fromStorefront(_ countryCode: String?) -> Self {
        guard let countryCode, !countryCode.isEmpty else { return .unknown }
        return countryCode.uppercased() == "JPN" || countryCode.uppercased() == "JP" ? .japan : .overseas
    }
}

enum GuestTab: Hashable {
    case lesson, library, account
}

enum PhraseShell {
    static func showsLessonIntro(region: PhraseOfferRegion, locale: AppLocale) -> Bool {
        region == .japan && locale == .ja
    }

    static func prefersLessonHome(region: PhraseOfferRegion, locale: AppLocale) -> Bool {
        if region == .overseas { return false }
        if region == .japan { return locale == .ja }
        return locale == .ja
    }

    static func showsLessonTab(region: PhraseOfferRegion, locale: AppLocale, hasLessonAccess: Bool) -> Bool {
        prefersLessonHome(region: region, locale: locale) || hasLessonAccess
    }
}
