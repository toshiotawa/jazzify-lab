import Foundation

enum LibraryPhrase: String, CaseIterable, Identifiable {
    case first = "01", second = "02"
    var id: String { rawValue }
    var title: String { self == .first ? "1" : "2" }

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

    var storageIndices: [Int] {
        Self.names.indices.filter(keys.contains).map { (12 - $0) % 12 }
    }

    func next(after index: Int, lap: Int) -> Int? {
        if index + 1 < keys.count { return index + 1 }
        return laps == 0 || lap < laps ? 0 : nil
    }

    static func inResponse(measure: Int, measures: Int) -> Bool {
        measure > measures / 2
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
