import Foundation

struct FantasyStage: Codable, Identifiable, Sendable {
    let id: UUID
    let stageNumber: String?
    let name: String
    let nameEn: String?
    let description: String?
    let descriptionEn: String?
    let i18n: L10n.LocalizedI18nMap?
    let difficulty: String?
    let requiredRank: String?
    let sortOrder: Int?

    enum CodingKeys: String, CodingKey {
        case id, name, description, i18n
        case stageNumber = "stage_number"
        case nameEn = "name_en"
        case descriptionEn = "description_en"
        case difficulty = "stage_tier"
        case requiredRank = "required_rank"
        case sortOrder = "sort_order"
    }

    init(from decoder: Decoder) throws {
        let container = try decoder.container(keyedBy: CodingKeys.self)
        id = try container.decode(UUID.self, forKey: .id)
        stageNumber = try container.decodeIfPresent(String.self, forKey: .stageNumber)
        name = try container.decode(String.self, forKey: .name)
        nameEn = try container.decodeIfPresent(String.self, forKey: .nameEn)
        description = try container.decodeIfPresent(String.self, forKey: .description)
        descriptionEn = try container.decodeIfPresent(String.self, forKey: .descriptionEn)
        i18n = L10n.decodeI18n(from: container, forKey: .i18n)
        difficulty = try container.decodeIfPresent(String.self, forKey: .difficulty)
        requiredRank = try container.decodeIfPresent(String.self, forKey: .requiredRank)
        sortOrder = try container.decodeIfPresent(Int.self, forKey: .sortOrder)
    }

    func localizedName(_ locale: AppLocale) -> String {
        if locale == .ja {
            return name
        }
        return L10n.localizedField(i18n: i18n, field: "name", ja: "", en: nameEn, locale: locale)
    }

    func localizedDescription(_ locale: AppLocale) -> String? {
        if locale == .ja {
            return description
        }
        let resolved = L10n.localizedField(i18n: i18n, field: "description", ja: "", en: descriptionEn, locale: locale)
        return resolved.isEmpty ? nil : resolved
    }

    var rankNumber: Int? {
        guard let sn = stageNumber, let dashIndex = sn.firstIndex(of: "-") else { return nil }
        return Int(sn[sn.startIndex..<dashIndex])
    }

    var isUnlockedForFree: Bool {
        guard let rank = rankNumber, let sn = stageNumber else { return false }
        let stage = sn.split(separator: "-").last.flatMap { Int($0) } ?? 0
        return rank == 1 && stage <= 3
    }
}
