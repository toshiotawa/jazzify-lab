import Foundation

struct AppReleaseVersionRow: Codable, Sendable {
    let platform: String
    let latestVersion: String
    let appStoreUrl: String
    let title: String
    let message: String
    let titleEn: String?
    let messageEn: String?
    let i18n: L10n.LocalizedI18nMap?

    enum CodingKeys: String, CodingKey {
        case platform, title, message, i18n
        case latestVersion = "latest_version"
        case appStoreUrl = "app_store_url"
        case titleEn = "title_en"
        case messageEn = "message_en"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        platform = try container.decode(String.self, forKey: .platform)
        latestVersion = try container.decode(String.self, forKey: .latestVersion)
        appStoreUrl = try container.decode(String.self, forKey: .appStoreUrl)
        title = try container.decode(String.self, forKey: .title)
        message = try container.decode(String.self, forKey: .message)
        titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn)
        messageEn = try container.decodeIfPresent(String.self, forKey: .messageEn)
        i18n = L10n.decodeI18n(from: container, forKey: .i18n)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func localizedMessage(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "message", ja: message, en: messageEn, locale: locale)
    }
}

struct AppUpdateNotice: Identifiable, Equatable, Sendable {
    let latestVersion: String
    let currentVersion: String
    let title: String
    let message: String

    var id: String { latestVersion }
}
