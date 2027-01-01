import Combine
import Foundation

/// `badges.i18n` を 1 回だけ取得してメモリに保持する。
enum AchievementBadgeI18nCache {
    private static let lock = NSLock()
    private static var byId: [String: L10n.LocalizedI18nMap] = [:]
    private static var didLoad = false

    static func i18n(for badgeId: String) -> L10n.LocalizedI18nMap? {
        lock.lock()
        defer { lock.unlock() }
        return byId[badgeId]
    }

    static func ensureLoaded() async {
        lock.lock()
        let shouldLoad = !didLoad
        lock.unlock()
        guard shouldLoad else { return }
        guard let rows = try? await SupabaseService.shared.fetchBadgeI18nCatalog() else { return }
        var next: [String: L10n.LocalizedI18nMap] = [:]
        for row in rows {
            if let i18n = row.i18n, !i18n.isEmpty {
                next[row.id] = i18n
            }
        }
        lock.lock()
        byId = next
        didLoad = true
        lock.unlock()
    }
}

/// 称号獲得状態の共有ストア。UserDefaults に永続化し TopView / 一覧画面で再利用する。
@MainActor
final class AchievementBadgeStore: ObservableObject {
    static let shared = AchievementBadgeStore()

    @Published private(set) var earnedById: [String: SupabaseService.UserBadgeRow] = [:]
    @Published private(set) var isRefreshing = false
    @Published private(set) var hasLoadedFromServer = false

    var earnedCount: Int { earnedById.count }

    private static let userDefaultsKey = "AchievementBadgeStore.earnedBadges.v1"
    private var didSyncThisSession = false

    private init() {
        earnedById = Self.loadPersisted()
    }

    func refresh(userId: UUID, forceSync: Bool, locale: AppLocale) async {
        if isRefreshing { return }
        isRefreshing = true
        defer {
            isRefreshing = false
            hasLoadedFromServer = true
        }

        let shouldSync = forceSync || !didSyncThisSession
        if shouldSync {
            didSyncThisSession = true
        }

        async let syncTask: [SupabaseService.UserBadgeRow] = {
            guard shouldSync else { return [] }
            do {
                return try await SupabaseService.shared.syncUserBadges()
            } catch {
                return []
            }
        }()

        async let fetchTask: [SupabaseService.UserBadgeRow] = {
            do {
                return try await SupabaseService.shared.fetchUserBadges(userId: userId)
            } catch {
                return []
            }
        }()

        let (synced, fetched) = await (syncTask, fetchTask)
        if !synced.isEmpty {
            PlayerLevelHub.shared.ingestAchievementBadges(synced, locale: locale)
        }
        applyBadges(merge(synced: synced, fetched: fetched))
    }

    func applyBadges(_ badges: [SupabaseService.UserBadgeRow]) {
        earnedById = Dictionary(uniqueKeysWithValues: badges.map { ($0.badgeId, $0) })
        persist()
    }

    func ingestGranted(_ badges: [SupabaseService.UserBadgeRow]) {
        guard !badges.isEmpty else { return }
        var merged = earnedById
        for badge in badges {
            merged[badge.badgeId] = badge
        }
        earnedById = merged
        persist()
    }

    func clear() {
        earnedById = [:]
        hasLoadedFromServer = false
        UserDefaults.standard.removeObject(forKey: Self.userDefaultsKey)
    }

    private func merge(
        synced: [SupabaseService.UserBadgeRow],
        fetched: [SupabaseService.UserBadgeRow]
    ) -> [SupabaseService.UserBadgeRow] {
        var byId = Dictionary(uniqueKeysWithValues: fetched.map { ($0.badgeId, $0) })
        for badge in synced {
            byId[badge.badgeId] = badge
        }
        return byId.values.sorted { $0.earnedAt < $1.earnedAt }
    }

    private func persist() {
        let badges = earnedById.values.sorted { $0.earnedAt < $1.earnedAt }
        guard let data = try? JSONEncoder().encode(badges) else { return }
        UserDefaults.standard.set(data, forKey: Self.userDefaultsKey)
    }

    private static func loadPersisted() -> [String: SupabaseService.UserBadgeRow] {
        guard let data = UserDefaults.standard.data(forKey: userDefaultsKey),
              let badges = try? JSONDecoder().decode([SupabaseService.UserBadgeRow].self, from: data) else {
            return [:]
        }
        return Dictionary(uniqueKeysWithValues: badges.map { ($0.badgeId, $0) })
    }
}


struct AchievementBadgeCategory: Identifiable, Equatable {
    let id: String
    let labelJa: String
    let labelEn: String

    func localizedLabel(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: nil, field: "label", ja: labelJa, en: labelEn, locale: locale)
    }
}

struct AchievementBadgeDefinition: Identifiable, Equatable {
    let id: String
    let categoryId: String
    let rank: Int
    let nameJa: String
    let nameEn: String
    let conditionJa: String
    let conditionEn: String
    let imagePath: String
    let isActive: Bool

    var imageURL: URL? {
        let base = Config.webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
        return URL(string: base + imagePath)
    }

    func localizedName(_ locale: AppLocale) -> String {
        L10n.localizedField(
            i18n: AchievementBadgeI18nCache.i18n(for: id),
            field: "name",
            ja: nameJa,
            en: nameEn,
            locale: locale
        )
    }

    func localizedCondition(_ locale: AppLocale) -> String {
        L10n.localizedField(
            i18n: AchievementBadgeI18nCache.i18n(for: id),
            field: "condition_text",
            ja: conditionJa,
            en: conditionEn,
            locale: locale
        )
    }
}

enum AchievementBadgeCatalog {
    static let categories: [AchievementBadgeCategory] = [
        AchievementBadgeCategory(id: "defense", labelJa: "フレーズディフェンス", labelEn: "Phrase Defense"),
        AchievementBadgeCategory(id: "defense_advanced", labelJa: "フレーズディフェンス クリア回数", labelEn: "Phrase Defense clears"),
        AchievementBadgeCategory(id: "player_level", labelJa: "到達レベル", labelEn: "Player level reached"),
        AchievementBadgeCategory(id: "quest_clear", labelJa: "クエストクリア数", labelEn: "Quest clears"),
        AchievementBadgeCategory(id: "training_goal", labelJa: "トレーニング目標", labelEn: "Training goals")
    ]

    static let definitions: [AchievementBadgeDefinition] = [
        AchievementBadgeDefinition(id: "defense_first_1", categoryId: "defense", rank: 1, nameJa: "ディフェンダー", nameEn: "Defender", conditionJa: "フレーズディフェンスを初めてクリア", conditionEn: "Clear your first Phrase Defense node", imagePath: "/achivement/achievement_monster_13.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_basic_all_2", categoryId: "defense", rank: 2, nameJa: "ディフェンス Basic 制覇", nameEn: "Defense Basic Master", conditionJa: "フレーズディフェンス Basic を全クリア", conditionEn: "Clear all Phrase Defense Basic nodes", imagePath: "/achivement/achievement_monster_19.png", isActive: false),
        AchievementBadgeDefinition(id: "defense_advanced_all_3", categoryId: "defense", rank: 3, nameJa: "ディフェンス Advanced 制覇", nameEn: "Defense Advanced Master", conditionJa: "フレーズディフェンス Advanced を全クリア", conditionEn: "Clear all Phrase Defense Advanced nodes", imagePath: "/achivement/achievement_monster_22.png", isActive: false),
        AchievementBadgeDefinition(id: "defense_advanced_clears_50", categoryId: "defense_advanced", rank: 1, nameJa: "累計50回クリア", nameEn: "50 Clears", conditionJa: "フレーズディフェンスを累計50回クリア", conditionEn: "Clear Phrase Defense 50 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_advanced_clears_500", categoryId: "defense_advanced", rank: 2, nameJa: "累計500回クリア", nameEn: "500 Clears", conditionJa: "フレーズディフェンスを累計500回クリア", conditionEn: "Clear Phrase Defense 500 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_advanced_clears_1000", categoryId: "defense_advanced", rank: 3, nameJa: "累計1000回クリア", nameEn: "1,000 Clears", conditionJa: "フレーズディフェンスを累計1000回クリア", conditionEn: "Clear Phrase Defense 1,000 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "defense_advanced_clears_10000", categoryId: "defense_advanced", rank: 4, nameJa: "累計10000回クリア", nameEn: "10,000 Clears", conditionJa: "フレーズディフェンスを累計10000回クリア", conditionEn: "Clear Phrase Defense 10,000 times (cumulative)", imagePath: "/achivement/achievement_monster_22.png", isActive: true),
        AchievementBadgeDefinition(id: "player_level_2", categoryId: "player_level", rank: 1, nameJa: "駆け出しプレイヤー", nameEn: "Rising Player", conditionJa: "プレイヤーレベル2に到達", conditionEn: "Reach player level 2", imagePath: "/achivement/achievement_monster_47.png", isActive: true),
        AchievementBadgeDefinition(id: "player_level_50", categoryId: "player_level", rank: 2, nameJa: "実力派プレイヤー", nameEn: "Skilled Player", conditionJa: "プレイヤーレベル50に到達", conditionEn: "Reach player level 50", imagePath: "/achivement/achievement_monster_49.png", isActive: true),
        AchievementBadgeDefinition(id: "player_level_100", categoryId: "player_level", rank: 3, nameJa: "熟練プレイヤー", nameEn: "Veteran Player", conditionJa: "プレイヤーレベル100に到達", conditionEn: "Reach player level 100", imagePath: "/achivement/achievement_monster_51.png", isActive: true),
        AchievementBadgeDefinition(id: "quest_clear_1", categoryId: "quest_clear", rank: 1, nameJa: "クエスト見習い", nameEn: "Quest Rookie", conditionJa: "クエストを1個完了", conditionEn: "Complete 1 quest", imagePath: "/achivement/achievement_monster_53.png", isActive: true),
        AchievementBadgeDefinition(id: "quest_clear_50", categoryId: "quest_clear", rank: 2, nameJa: "クエスト冒険者", nameEn: "Quest Adventurer", conditionJa: "クエストを50個完了", conditionEn: "Complete 50 quests", imagePath: "/achivement/achievement_monster_55.png", isActive: true),
        AchievementBadgeDefinition(id: "quest_clear_100", categoryId: "quest_clear", rank: 3, nameJa: "クエスト制覇者", nameEn: "Quest Champion", conditionJa: "クエストを100個完了", conditionEn: "Complete 100 quests", imagePath: "/achivement/achievement_monster_59.png", isActive: true),
        AchievementBadgeDefinition(id: "training_goal_clear_1", categoryId: "training_goal", rank: 1, nameJa: "トレーニング目標クリア", nameEn: "Training Goal Clear", conditionJa: "トレーニング目標を1個クリア", conditionEn: "Clear 1 training goal set", imagePath: "/achivement/achievement_monster_33.png", isActive: true),
        AchievementBadgeDefinition(id: "training_goal_clear_10", categoryId: "training_goal", rank: 2, nameJa: "トレーニング目標10個クリア", nameEn: "10 Training Goals Cleared", conditionJa: "トレーニング目標を10個クリア", conditionEn: "Clear 10 training goal sets", imagePath: "/achivement/achievement_monster_33.png", isActive: true),
        AchievementBadgeDefinition(id: "training_goal_clear_20", categoryId: "training_goal", rank: 3, nameJa: "トレーニング目標20個クリア", nameEn: "20 Training Goals Cleared", conditionJa: "トレーニング目標を20個クリア", conditionEn: "Clear 20 training goal sets", imagePath: "/achivement/achievement_monster_33.png", isActive: true)
    ]

    static var activeDefinitions: [AchievementBadgeDefinition] {
        definitions.filter(\.isActive)
    }

    static var displayDefinitions: [AchievementBadgeDefinition] { activeDefinitions }

    static var displayCategories: [AchievementBadgeCategory] { categories }

    static var totalCount: Int { activeDefinitions.count }

    static func definition(id: String) -> AchievementBadgeDefinition? {
        displayDefinitions.first { $0.id == id }
    }

    static func definitionsForCategory(_ categoryId: String) -> [AchievementBadgeDefinition] {
        displayDefinitions.filter { $0.categoryId == categoryId }
    }
}
