import Foundation

struct AnnouncementRow: Codable, Identifiable, Sendable {
    let id: UUID
    let title: String
    let content: String
    let linkUrl: String?
    let linkText: String?
    let titleEn: String?
    let contentEn: String?
    let linkTextEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let priority: Int
    let createdAt: Date

    enum CodingKeys: String, CodingKey {
        case id, title, content, priority, i18n
        case linkUrl = "link_url"
        case linkText = "link_text"
        case titleEn = "title_en"
        case contentEn = "content_en"
        case linkTextEn = "link_text_en"
        case createdAt = "created_at"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        title = try container.decode(String.self, forKey: .title)
        content = try container.decode(String.self, forKey: .content)
        linkUrl = try container.decodeIfPresent(String.self, forKey: .linkUrl)
        linkText = try container.decodeIfPresent(String.self, forKey: .linkText)
        titleEn = try container.decodeIfPresent(String.self, forKey: .titleEn)
        contentEn = try container.decodeIfPresent(String.self, forKey: .contentEn)
        linkTextEn = try container.decodeIfPresent(String.self, forKey: .linkTextEn)
        i18n = L10n.decodeI18n(from: container, forKey: .i18n)
        priority = try container.decode(Int.self, forKey: .priority)
        createdAt = try container.decode(Date.self, forKey: .createdAt)
    }

    func localizedTitle(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "title", ja: title, en: titleEn, locale: locale)
    }

    func localizedContent(_ locale: AppLocale) -> String {
        L10n.localizedField(i18n: i18n, field: "content", ja: content, en: contentEn, locale: locale)
    }

    func localizedLinkText(_ locale: AppLocale) -> String? {
        if locale == .ja { return linkText }
        let resolved = L10n.localizedField(
            i18n: i18n,
            field: "link_text",
            ja: linkText ?? "",
            en: linkTextEn,
            locale: locale
        )
        return resolved.isEmpty ? nil : resolved
    }
}
