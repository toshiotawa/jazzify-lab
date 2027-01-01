import Foundation

enum AnalyticsClientID {
    private static let storageKey = "jazzify_analytics_client_id"
    private static let firstOpenSentKey = "jazzify_analytics_first_open_sent"

    static func current(defaults: UserDefaults = .standard) -> String {
        if let existing = defaults.string(forKey: storageKey), !existing.isEmpty {
            return existing
        }
        let created = UUID().uuidString.lowercased()
        defaults.set(created, forKey: storageKey)
        return created
    }

    static func consumeFirstOpenIfNeeded(defaults: UserDefaults = .standard) -> Bool {
        guard !defaults.bool(forKey: firstOpenSentKey) else {
            return false
        }
        defaults.set(true, forKey: firstOpenSentKey)
        return true
    }

    /// 既存アプリのアップデート起動かどうかを判定する。
    /// `AnalyticsTracker.trackFirstOpenIfNeeded()` がフラグを書き込む前に呼ぶこと。
    static func hasExistingInstallSignals(defaults: UserDefaults = .standard) -> Bool {
        if defaults.bool(forKey: firstOpenSentKey) {
            return true
        }
        if let existingClientId = defaults.string(forKey: storageKey), !existingClientId.isEmpty {
            return true
        }
        return false
    }
}
