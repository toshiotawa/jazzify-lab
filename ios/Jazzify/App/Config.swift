import Foundation

enum Config {
    static let supabaseURL: URL = {
        guard let urlString = Bundle.main.infoDictionary?["SUPABASE_URL"] as? String,
              !urlString.isEmpty,
              let url = URL(string: urlString) else {
            fatalError("SUPABASE_URL is not set in Info.plist / build settings")
        }
        return url
    }()

    static let supabaseAnonKey: String = {
        guard let key = Bundle.main.infoDictionary?["SUPABASE_ANON_KEY"] as? String,
              !key.isEmpty else {
            fatalError("SUPABASE_ANON_KEY is not set in Info.plist / build settings")
        }
        let segments = key.split(separator: ".", omittingEmptySubsequences: false)
        guard segments.count == 3 else {
            fatalError(
                "SUPABASE_ANON_KEY must be a single JWT (3 dot-separated segments). " +
                    "Secrets.xcconfig に anon / service_role を連結して貼っていないか確認し、Dashboard の anon public key のみを設定してください。"
            )
        }
        return key
    }()

    static let webAppBaseURL: URL = {
        guard let urlString = Bundle.main.infoDictionary?["WEB_APP_BASE_URL"] as? String,
              !urlString.isEmpty,
              let url = URL(string: urlString) else {
            return URL(string: "https://jazzify.jp")!
        }
        return url
    }()

    /// Web app terms & privacy (browser / marketing).
    static var termsWebURL: URL { webAppBaseURL.appendingPathComponent("terms") }
    static var privacyWebURL: URL { webAppBaseURL.appendingPathComponent("privacy") }

    /// iOS-specific legal pages (match App Store Connect privacy policy URL).
    /// Uses explicit string concatenation to avoid trailing-slash issues with appendingPathComponent.
    static var termsIosURL: URL {
        URL(string: webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/terms/ios")!
    }
    static var privacyIosURL: URL {
        URL(string: webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/")) + "/privacy/ios")!
    }

    static let cdnBaseURL = URL(string: "https://jazzify-cdn.com")!

    static let passwordLoginEmails: Set<String> = [
        "toshiotawa@me.com",
        "test@jazzify.jp",
        "kazuya@test.com",
        "sawachi@test.com",
    ]

    static let iapProductID = "jp.jazzify.premium.monthly"
    static let iapYearlyProductID = "jp.jazzify.premium.yearly"
    static let iapCoachingProductID = "jp.jazzify.coaching.monthly"

    /// App Store 公開ページ（任意アップデート案内など）。Web LP と同じ US 一覧 URL を使用。
    static let iosAppStoreListingURL =
        URL(string: "https://apps.apple.com/us/app/jazzify/id6761457001")!

    static var iosAnalyticsEventURL: URL {
        URL(string: webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            + "/.netlify/functions/iosAnalyticsEvent")!
    }

    /// 登録直後メール（day0・PDF配布）送信。要 Authorization: Bearer <supabase access token>。
    static var sendMarketingWelcomeURL: URL {
        URL(string: webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            + "/.netlify/functions/sendMarketingWelcome")!
    }

    /// お問い合わせ送信（Supabase 保存 + Netlify Forms 転送）。
    static var submitContactURL: URL {
        URL(string: webAppBaseURL.absoluteString.trimmingCharacters(in: CharacterSet(charactersIn: "/"))
            + "/.netlify/functions/submitContact")!
    }

    /// 開発者専用レッスンコースを一覧に含めるか（DEBUG では既定 true。Release では Info.plist の `IncludeDevLessonCourses` が true のときのみ true）
    static var includeDeveloperLessonCourses: Bool {
        #if DEBUG
        let debugDefault = true
        #else
        let debugDefault = false
        #endif
        if let flag = Bundle.main.object(forInfoDictionaryKey: "IncludeDevLessonCourses") as? Bool {
            return flag
        }
        if let raw = Bundle.main.object(forInfoDictionaryKey: "IncludeDevLessonCourses") as? String {
            let upper = raw.uppercased()
            if upper == "YES" || upper == "1" || upper == "TRUE" { return true }
            if upper == "NO" || upper == "0" || upper == "FALSE" { return false }
        }
        return debugDefault
    }

    static var appLocale: AppLocale {
        let preferred = Locale.preferredLanguages.first ?? "ja"
        if preferred.hasPrefix("ja") {
            if #available(iOS 16, *) {
                let currentLang = Locale.current.language.languageCode?.identifier ?? "ja"
                if !currentLang.hasPrefix("ja") {
                    return .en
                }
            }
            return .ja
        }
        return .en
    }
}

enum AppLocale: String, Codable, CaseIterable {
    case ja
    case en

    var displayName: String {
        switch self {
        case .ja: return "日本語"
        case .en: return "English"
        }
    }
}
