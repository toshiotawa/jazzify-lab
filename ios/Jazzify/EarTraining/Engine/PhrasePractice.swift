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
        let pattern = "^(?:0[1-9]|1[0-2]|1[4-9]|2[01])-[a-z0-9-]+-(?:p(?:0[1-9]|[1-9][0-9])|all)$"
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

    /// 有限周回だけ全問数+1のHPを使う。∞と問題数不明はダメージなし。
    static func combatMaxHp(questionCount: Int?, laps: Int) -> Int? {
        guard let questionCount, questionCount > 0, laps >= 1 else { return nil }
        return questionCount * laps + 1
    }

    static func combatHp(maxHp: Int, damageTaken: Int) -> Int {
        max(1, maxHp - max(0, damageTaken))
    }

    static func combatHpFromGrade(
        maxHp: Int?,
        settledHits: Int,
        settledJudged: Int,
        currentHits: Int,
        currentJudged: Int
    ) -> (maxHp: Int, playerHp: Int, enemyHp: Int)? {
        guard let maxHp else { return nil }
        let correct = settledHits + currentHits
        let misses = (settledJudged - settledHits) + (currentJudged - currentHits)
        return (
            maxHp: maxHp,
            playerHp: combatHp(maxHp: maxHp, damageTaken: misses),
            enemyHp: combatHp(maxHp: maxHp, damageTaken: correct)
        )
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

/// 練習中の合計スコアと周回数。1キー分の採点は `settle` で一度だけ確定する。
struct PhraseLibraryProgress: Equatable {
    var score = PhraseScore()
    private(set) var lap = 1

    mutating func settle(hits: Int, misses: Int, nextIndex: Int?) {
        score.add(hits: hits, misses: misses)
        if nextIndex == 0 { lap += 1 }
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
    /// 未ログイン時は従来のキー、ログイン中はアカウントごとのキーに保存する。
    static func key(_ phrase: String, userId: UUID?) -> String {
        guard let userId else { return "phraseLibrary.highScore." + phrase }
        return "phraseLibrary.highScore.user." + userId.uuidString.lowercased() + "." + phrase
    }

    static func read(_ phrase: String, userId: UUID?) -> PhraseHighScore? {
        guard let data = UserDefaults.standard.data(forKey: key(phrase, userId: userId)) else { return nil }
        return try? JSONDecoder().decode(PhraseHighScore.self, from: data)
    }

    private static func write(_ phrase: String, _ score: PhraseHighScore, userId: UUID?) {
        if let data = try? JSONEncoder().encode(score) {
            UserDefaults.standard.set(data, forKey: key(phrase, userId: userId))
        }
    }

    static func pendingKey(_ userId: UUID) -> String {
        "phraseLibrary.pending." + userId.uuidString.lowercased()
    }

    // 未送信のIDだけを保持し、送信時に必ず最新の自己ベストを読む。
    static func pending(_ userId: UUID) -> Set<String> {
        Set(UserDefaults.standard.stringArray(forKey: pendingKey(userId)) ?? [])
    }

    static func record(_ phrase: String, _ score: PhraseScore, userId: UUID?) {
        guard let next = PhraseHighScore.from(score) else { return }
        let current = read(phrase, userId: userId)
        let best = PhraseHighScore.better(current, next)
        guard best != current else { return }
        write(phrase, best, userId: userId)
        guard let userId else { return }
        var ids = pending(userId)
        if ids.insert(phrase).inserted {
            UserDefaults.standard.set(Array(ids), forKey: pendingKey(userId))
        }
    }

    static func acknowledge(_ phrase: String, sent: PhraseHighScore, userId: UUID, response: Data) {
        struct Receipt: Decodable {
            let best_correct: Int
            let best_rank: String
        }
        guard let rows = try? JSONDecoder().decode([Receipt].self, from: response),
              rows.count == 1, let row = rows.first, row.best_correct >= sent.correct,
              ["S", "A", "B", "C", "D", "E"].contains(row.best_rank),
              read(phrase, userId: userId) == sent else { return }
        var ids = pending(userId)
        ids.remove(phrase)
        UserDefaults.standard.set(Array(ids), forKey: pendingKey(userId))
    }

    static func label(_ phrase: String, userId: UUID?) -> (score: String, rank: String) {
        guard let best = read(phrase, userId: userId) else { return ("-", "-") }
        return (String(best.correct), best.rank)
    }

    /// 旧版で端末にしか残らなかった自己ベストも、初回の取得成功時に一度だけ回収。
    static func merge(_ remote: [String: PhraseHighScore], userId: UUID) {
        let defaults = UserDefaults.standard
        let migrated = pendingKey(userId) + ".migrated"
        var ids = pending(userId)
        let needsMigration = !defaults.bool(forKey: migrated)
        if needsMigration {
            let prefix = key("", userId: userId)
            for name in defaults.dictionaryRepresentation().keys where name.hasPrefix(prefix) {
                let phrase = String(name.dropFirst(prefix.count))
                if remote[phrase] == nil, LibraryPhrase(rawValue: phrase) != nil,
                   read(phrase, userId: userId) != nil {
                    ids.insert(phrase)
                }
            }
        }
        for (phrase, score) in remote {
            let local = read(phrase, userId: userId)
            let best = PhraseHighScore.better(score, local ?? score)
            if best != local { write(phrase, best, userId: userId) }
            if best == score {
                ids.remove(phrase)
            } else {
                ids.insert(phrase)
            }
        }
        defaults.set(Array(ids), forKey: pendingKey(userId))
        if needsMigration { defaults.set(true, forKey: migrated) }
    }

}

enum PhraseOfferRegion: Equatable {
    case japan, overseas, unknown

    static func fromStorefront(_ countryCode: String?) -> Self {
        guard let countryCode, !countryCode.isEmpty else { return .unknown }
        return countryCode.uppercased() == "JPN" || countryCode.uppercased() == "JP" ? .japan : .overseas
    }
}

/// 新規販売の対象。日本（日本語UIのみ）はレッスン、海外はライブラリ（年額・月額）。
/// 国が不明、または日本ストア×非日本語UIの場合は新規販売しない。
enum SalesPlan {
    /// 新規販売する商品ID（表示順。先頭が既定選択）。
    static func productIDs(for region: PhraseOfferRegion, locale: AppLocale) -> [String] {
        switch region {
        case .japan:
            return locale == .ja ? [Config.iapCoachingProductID] : []
        case .overseas:
            return [Config.iapYearlyProductID, Config.iapProductID]
        case .unknown:
            return []
        }
    }

    static func defaultProductID(for region: PhraseOfferRegion, locale: AppLocale) -> String? {
        productIDs(for: region, locale: locale).first
    }

    /// 日本ストアで日本語以外のUI: 購入導線を一切出さない。
    static func isRegionLanguageUnavailable(region: PhraseOfferRegion, locale: AppLocale) -> Bool {
        region == .japan && locale != .ja
    }

    /// 年額プランの月額×12 に対する割引率（%）。割引がない・算出不能なら nil。
    static func yearlyDiscountPercent(monthlyPrice: Decimal, yearlyPrice: Decimal) -> Int? {
        let annualAtMonthly = monthlyPrice * 12
        guard monthlyPrice > 0, yearlyPrice > 0, yearlyPrice < annualAtMonthly else { return nil }
        let ratio = (annualAtMonthly - yearlyPrice) / annualAtMonthly * 100
        let rounded = NSDecimalNumber(decimal: ratio)
            .rounding(accordingToBehavior: NSDecimalNumberHandler(
                roundingMode: .plain,
                scale: 0,
                raiseOnExactness: false,
                raiseOnOverflow: false,
                raiseOnUnderflow: false,
                raiseOnDivideByZero: false
            ))
            .intValue
        return rounded > 0 ? rounded : nil
    }

    /// 年額プランの月あたり換算価格。
    static func yearlyMonthlyEquivalentPrice(yearlyPrice: Decimal) -> Decimal? {
        guard yearlyPrice > 0 else { return nil }
        return yearlyPrice / 12
    }

    /// ライブラリ画面から購入画面へ案内してよいか（ログイン済み・契約なし・販売地域が確定済み）。
    static func offersPlans(
        signedIn: Bool,
        billing: BillingStatusResponse?,
        billingLoadFailed: Bool,
        region: PhraseOfferRegion,
        locale: AppLocale
    ) -> Bool {
        guard signedIn, !billingLoadFailed, !productIDs(for: region, locale: locale).isEmpty, let billing else {
            return false
        }
        let hasNoLesson = billing.coachingSubscription.map { $0.entitlementState == .expired } ?? true
        return billing.canShowIAP && billing.entitlementState == .expired && hasNoLesson
    }
}

enum GuestTab: Hashable {
    case lesson, library, account
}

enum PhraseShell {
    /// ゲストの既定タブは地域・言語にかかわらず常に Library。
    /// （ログイン済みの日本×日本語は `prefersLessonHome` により Lesson ホームを維持する）
    static func defaultGuestTab(region: PhraseOfferRegion, locale: AppLocale) -> GuestTab {
        .library
    }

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
