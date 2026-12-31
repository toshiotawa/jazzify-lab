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

    /// Phrase library JSON is served by the current Netlify deploy preview until production includes the function.
    static let phraseLibraryBaseURL: URL = {
        #if DEBUG
        return URL(string: "https://deploy-preview-1206.jazzify.jp")!
        #else
        return webAppBaseURL
        #endif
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

    static func localizedIosLegalURL(path: String, locale: AppLocale) -> URL {
        let origin = locale.webOrigin
        let normalizedPath = path.hasPrefix("/") ? path : "/\(path)"
        return URL(string: origin + normalizedPath)!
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

    /// App Store 公開ページ（任意アップデート案内など）。国コードなしのユニバーサル URL。
    static let iosAppStoreListingURL =
        URL(string: "https://apps.apple.com/app/id6761457001")!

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
        for rawLanguage in Locale.preferredLanguages {
            guard let normalized = AppLocale.normalize(rawLanguage),
                  AppLocale.publishedCases.contains(normalized) else {
                continue
            }
            if normalized == .ja {
                if #available(iOS 16, *) {
                    let currentLang = Locale.current.language.languageCode?.identifier ?? "ja"
                    if !currentLang.hasPrefix("ja") {
                        return .en
                    }
                }
            }
            return normalized
        }
        return .en
    }
}

enum AppLocale: String, Codable, CaseIterable, Sendable {
    case ja
    case en
    case de
    case fr
    case ko
    case zhHant = "zh-Hant"
    case it
    case es

    /// ローンチ済みの言語（言語 Picker と OS 言語自動検出で選択対象にする）。
    static let publishedCases: [AppLocale] = [.ja, .en, .de, .fr, .ko, .zhHant, .it, .es]

    var displayName: String {
        switch self {
        case .ja: return "日本語"
        case .en: return "English"
        case .de: return "Deutsch"
        case .fr: return "Français"
        case .ko: return "한국어"
        case .zhHant: return "繁體中文"
        case .it: return "Italiano"
        case .es: return "Español"
        }
    }

    var fallbackChain: [AppLocale] {
        switch self {
        case .ja: return [.ja]
        case .en: return [.en, .ja]
        default: return [self, .en, .ja]
        }
    }

    var webOrigin: String {
        switch self {
        case .ja: return "https://jazzify.jp"
        case .en: return "https://en.jazzify.jp"
        case .de: return "https://de.jazzify.jp"
        case .fr: return "https://fr.jazzify.jp"
        case .ko: return "https://ko.jazzify.jp"
        case .zhHant: return "https://zh-hant.jazzify.jp"
        case .it: return "https://it.jazzify.jp"
        case .es: return "https://es.jazzify.jp"
        }
    }

    static func normalize(_ raw: String?) -> AppLocale? {
        guard let raw else { return nil }
        let normalized = raw
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
            .replacingOccurrences(of: "_", with: "-")
        guard !normalized.isEmpty else { return nil }

        let zhHantTags = ["zh-hant", "zh-tw", "zh-hk", "zh-mo"]
        if zhHantTags.contains(where: { normalized == $0 || normalized.hasPrefix("\($0)-") }) {
            return .zhHant
        }

        let simpleLocales: [AppLocale] = [.ja, .en, .de, .fr, .ko, .it, .es]
        for locale in simpleLocales {
            let code = locale.rawValue.lowercased()
            if normalized == code || normalized.hasPrefix("\(code)-") {
                return locale
            }
        }
        return nil
    }
}
