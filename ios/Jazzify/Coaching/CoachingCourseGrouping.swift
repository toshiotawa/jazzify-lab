import Foundation

struct CoachingCourseDisplay: Equatable {
    let category: String
    let number: String?
    let shortTitle: String
    let compactTitle: String
}

struct CoachingCourseGroupItem<Item: Identifiable>: Identifiable {
    let item: Item
    let display: CoachingCourseDisplay
    var id: Item.ID { item.id }
}

struct CoachingCourseGroup<Item: Identifiable>: Identifiable {
    let id: String
    let category: String
    let items: [CoachingCourseGroupItem<Item>]
}

enum CoachingCourseGrouping {
    private static let leadingNumberRegex = try! NSRegularExpression(
        pattern: #"^(\d+)\s*[.．:：\-–—]\s*(.+)$"#
    )
    private static let fallbackCategoryRegex = try! NSRegularExpression(
        pattern: #"^(.+?)(?:コース|\s+Course)?\s*(\d+)\s*[.．:：]\s*(.+)$"#,
        options: [.caseInsensitive]
    )
    private static let trailingCourseSuffixRegex = try! NSRegularExpression(
        pattern: #"(?:コース|\s+Course)$"#,
        options: [.caseInsensitive]
    )
    private static let leadingCourseSuffixRegex = try! NSRegularExpression(
        pattern: #"^(?:コース|Course\b)\s*"#,
        options: [.caseInsensitive]
    )
    private static let leadingSeparatorRegex = try! NSRegularExpression(
        pattern: #"^[\s:：.．\-–—/・]+"#
    )

    static func resolveDisplay(title: String, category: String?) -> CoachingCourseDisplay {
        let trimmedTitle = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let explicitCategory = (category ?? "").trimmingCharacters(in: .whitespacesAndNewlines)

        if !explicitCategory.isEmpty {
            let stripped = stripCategoryPrefix(title: trimmedTitle, category: explicitCategory)
            let (number, shortTitle) = extractLeadingNumber(from: stripped)
            let compactTitle = number.map { "\($0). \(shortTitle)" } ?? shortTitle
            return CoachingCourseDisplay(
                category: explicitCategory,
                number: number,
                shortTitle: shortTitle,
                compactTitle: compactTitle
            )
        }

        let nsTitle = trimmedTitle as NSString
        let fullRange = NSRange(location: 0, length: nsTitle.length)
        if let match = fallbackCategoryRegex.firstMatch(in: trimmedTitle, range: fullRange),
           match.numberOfRanges == 4 {
            let rawPrefix = nsTitle.substring(with: match.range(at: 1))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let cleanedCategory = replacing(trailingCourseSuffixRegex, in: rawPrefix, with: "")
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let number = nsTitle.substring(with: match.range(at: 2))
            let shortTitle = nsTitle.substring(with: match.range(at: 3))
                .trimmingCharacters(in: .whitespacesAndNewlines)
            let isDigitsOnly = !cleanedCategory.isEmpty && cleanedCategory.allSatisfy(\.isNumber)
            if !cleanedCategory.isEmpty && !isDigitsOnly && !shortTitle.isEmpty {
                return CoachingCourseDisplay(
                    category: cleanedCategory,
                    number: number,
                    shortTitle: shortTitle,
                    compactTitle: "\(number). \(shortTitle)"
                )
            }
        }

        return CoachingCourseDisplay(
            category: "",
            number: nil,
            shortTitle: trimmedTitle,
            compactTitle: trimmedTitle
        )
    }

    static func group<Item: Identifiable>(
        _ items: [Item],
        meta: (Item) -> (title: String, category: String?)
    ) -> [CoachingCourseGroup<Item>] {
        var groupKeys: [String] = []
        var groupCategories: [String: String] = [:]
        var groupItems: [String: [CoachingCourseGroupItem<Item>]] = [:]

        for (index, item) in items.enumerated() {
            let info = meta(item)
            let display = resolveDisplay(title: info.title, category: info.category)
            let entry = CoachingCourseGroupItem(item: item, display: display)

            if display.category.isEmpty {
                if let lastKey = groupKeys.last, groupCategories[lastKey] == "" {
                    groupItems[lastKey, default: []].append(entry)
                } else {
                    let key = "__uncategorized_\(index)"
                    groupKeys.append(key)
                    groupCategories[key] = ""
                    groupItems[key] = [entry]
                }
                continue
            }

            let key = "cat:\(display.category)"
            if groupItems[key] != nil {
                groupItems[key, default: []].append(entry)
            } else {
                groupKeys.append(key)
                groupCategories[key] = display.category
                groupItems[key] = [entry]
            }
        }

        return groupKeys.map { key in
            CoachingCourseGroup(
                id: key,
                category: groupCategories[key] ?? "",
                items: groupItems[key] ?? []
            )
        }
    }

    private static func stripCategoryPrefix(title: String, category: String) -> String {
        guard !category.isEmpty else { return title }
        guard let prefixRange = title.range(of: category, options: [.anchored, .caseInsensitive]) else {
            return title
        }
        var rest = String(title[prefixRange.upperBound...])
            .trimmingCharacters(in: .whitespacesAndNewlines)
        rest = replacing(leadingCourseSuffixRegex, in: rest, with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        rest = replacing(leadingSeparatorRegex, in: rest, with: "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
        return rest.isEmpty ? title : rest
    }

    private static func extractLeadingNumber(from text: String) -> (String?, String) {
        let nsText = text as NSString
        let range = NSRange(location: 0, length: nsText.length)
        guard let match = leadingNumberRegex.firstMatch(in: text, range: range),
              match.numberOfRanges == 3 else {
            return (nil, text)
        }
        let number = nsText.substring(with: match.range(at: 1))
        let shortTitle = nsText.substring(with: match.range(at: 2))
            .trimmingCharacters(in: .whitespacesAndNewlines)
        if shortTitle.isEmpty {
            return (nil, text)
        }
        return (number, shortTitle)
    }

    private static func replacing(
        _ regex: NSRegularExpression,
        in text: String,
        with template: String
    ) -> String {
        let range = NSRange(location: 0, length: (text as NSString).length)
        return regex.stringByReplacingMatches(in: text, range: range, withTemplate: template)
    }
}
