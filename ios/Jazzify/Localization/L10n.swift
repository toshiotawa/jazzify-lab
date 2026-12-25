import Foundation

/// Web 共通の JSON 翻訳辞書および DB `i18n` JSONB フィールドを解決する軽量ローダー。
/// ホットパスでのディスク I/O や JSON 再パースを避けるため、読み込み済み辞書はメモリにキャッシュする。
enum L10n {
    private static let lock = NSLock()
    private static var cache: [String: [String: String]] = [:]

    static func loadCatalog(
        locale: AppLocale,
        namespace: String = "common",
        bundle: Bundle = .main
    ) -> [String: String] {
        let key = "\(locale.rawValue):\(namespace)"
        lock.lock()
        if let cached = cache[key] {
            lock.unlock()
            return cached
        }
        lock.unlock()

        let url = bundle.url(
            forResource: namespace,
            withExtension: "json",
            subdirectory: "Locales/\(locale.rawValue)"
        ) ?? bundle.url(forResource: "\(locale.rawValue).\(namespace)", withExtension: "json")

        let loaded: [String: String]
        if let url,
           let data = try? Data(contentsOf: url),
           let decoded = try? JSONDecoder().decode([String: String].self, from: data) {
            loaded = decoded
        } else {
            loaded = [:]
        }

        lock.lock()
        cache[key] = loaded
        lock.unlock()
        return loaded
    }

    static func t(
        _ key: String,
        locale: AppLocale,
        namespace: String = "common",
        params: [String: String] = [:],
        bundle: Bundle = .main
    ) -> String {
        for candidate in locale.fallbackChain {
            let catalog = loadCatalog(locale: candidate, namespace: namespace, bundle: bundle)
            if let template = catalog[key] {
                return interpolate(template, params: params)
            }
        }
        return key
    }

    /// DB コンテンツの `i18n` JSONB (`{ "de": { "title": "..." } }`) を
    /// `locale -> en (*_en / i18n.en) -> ja` の順で解決する。
    static func localizedField(
        i18n: [String: [String: String]]?,
        field: String,
        ja: String,
        en: String?,
        locale: AppLocale
    ) -> String {
        if locale == .ja {
            return ja
        }
        let trimmedEn = en?.trimmingCharacters(in: .whitespacesAndNewlines)
        let nonEmptyEn = (trimmedEn?.isEmpty == false) ? trimmedEn : nil
        if locale == .en {
            return nonEmptyEn
                ?? nonEmpty(i18n?["en"]?[field])
                ?? ja
        }
        if let localized = nonEmpty(i18n?[locale.rawValue]?[field]) {
            return localized
        }
        return nonEmptyEn
            ?? nonEmpty(i18n?["en"]?[field])
            ?? ja
    }

    static func clearCache() {
        lock.lock()
        cache.removeAll()
        lock.unlock()
    }

    static func resolveFallbackLocale(isEnglishCopy: Bool, override: AppLocale? = nil) -> AppLocale {
        if let override {
            return override
        }
        if !isEnglishCopy {
            return .ja
        }
        if let saved = UserDefaults.standard.string(forKey: "preferred_locale"),
           let normalized = AppLocale.normalize(saved),
           normalized != .ja {
            return normalized
        }
        if let osLang = Locale.preferredLanguages.first,
           let normalized = AppLocale.normalize(osLang),
           normalized != .ja {
            return normalized
        }
        return .en
    }

    typealias LocalizedI18nMap = [String: [String: String]]

    /// DB `i18n` JSONB (`{ "de": { "title": "..." } }`) を安全にデコードする。
    /// `null` や非オブジェクト・非文字列エントリが含まれていても例外を投げずにスキップする。
    struct LocalizedI18n: Codable, Sendable, Equatable, Hashable {
        let values: LocalizedI18nMap

        init(_ values: LocalizedI18nMap = [:]) {
            self.values = values
        }

        init(from decoder: Decoder) throws {
            guard let container = try? decoder.container(keyedBy: DynamicCodingKey.self) else {
                self.values = [:]
                return
            }
            var parsed: LocalizedI18nMap = [:]
            for key in container.allKeys {
                guard let nested = try? container.nestedContainer(keyedBy: DynamicCodingKey.self, forKey: key) else {
                    continue
                }
                var fields: [String: String] = [:]
                for fieldKey in nested.allKeys {
                    if let stringValue = try? nested.decode(String.self, forKey: fieldKey) {
                        fields[fieldKey.stringValue] = stringValue
                    }
                }
                if !fields.isEmpty {
                    parsed[key.stringValue] = fields
                }
            }
            self.values = parsed
        }

        func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            try container.encode(values)
        }

        private struct DynamicCodingKey: CodingKey {
            let stringValue: String
            var intValue: Int? { nil }

            init?(stringValue: String) {
                self.stringValue = stringValue
            }

            init?(intValue: Int) {
                return nil
            }
        }
    }

    static func decodeI18n<K: CodingKey>(
        from container: KeyedDecodingContainer<K>,
        forKey key: K
    ) -> LocalizedI18nMap? {
        guard let wrapper = try? container.decodeIfPresent(LocalizedI18n.self, forKey: key) else {
            return nil
        }
        return wrapper.values.isEmpty ? nil : wrapper.values
    }

    private static func nonEmpty(_ value: String?) -> String? {
        guard let trimmed = value?.trimmingCharacters(in: .whitespacesAndNewlines),
              !trimmed.isEmpty else {
            return nil
        }
        return trimmed
    }

    private static func interpolate(_ template: String, params: [String: String]) -> String {
        guard !params.isEmpty else { return template }
        var result = template
        for (name, value) in params {
            result = result.replacingOccurrences(of: "{{\(name)}}", with: value)
        }
        return result
    }
}
