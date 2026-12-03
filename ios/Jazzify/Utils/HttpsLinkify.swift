import SwiftUI
import UIKit

enum HttpsLinkify {
    struct Segment: Equatable {
        enum Kind: Equatable {
            case text
            case link
        }

        let kind: Kind
        let text: String
        let href: String?
    }

    private static let urlExpression = try? NSRegularExpression(pattern: #"https://[^\s<>"']+"#)

    static func segments(in text: String) -> [Segment] {
        guard !text.isEmpty else { return [] }
        guard let expression = urlExpression else {
            return [Segment(kind: .text, text: text, href: nil)]
        }

        let nsText = text as NSString
        let matches = expression.matches(in: text, range: NSRange(location: 0, length: nsText.length))
        var result: [Segment] = []
        var cursor = 0

        for match in matches {
            let raw = nsText.substring(with: match.range)
            let split = splitTrailing(raw)
            guard isSafeHttps(split.href) else { continue }
            if match.range.location > cursor {
                let length = match.range.location - cursor
                result.append(
                    Segment(
                        kind: .text,
                        text: nsText.substring(with: NSRange(location: cursor, length: length)),
                        href: nil
                    )
                )
            }
            result.append(Segment(kind: .link, text: split.href, href: split.href))
            cursor = match.range.location + match.range.length
            if !split.trailing.isEmpty {
                result.append(Segment(kind: .text, text: split.trailing, href: nil))
            }
        }

        if cursor < nsText.length {
            result.append(Segment(kind: .text, text: nsText.substring(from: cursor), href: nil))
        }
        if result.isEmpty {
            return [Segment(kind: .text, text: text, href: nil)]
        }
        return result
    }

    static func attributed(_ text: String) -> AttributedString {
        var result = AttributedString()
        for segment in segments(in: text) {
            var piece = AttributedString(segment.text)
            if segment.kind == .link,
               let href = segment.href,
               let url = URL(string: href),
               url.scheme?.lowercased() == "https" {
                piece.link = url
                piece.underlineStyle = .single
            }
            result += piece
        }
        return result
    }

    private static func splitTrailing(_ raw: String) -> (href: String, trailing: String) {
        var end = raw.endIndex
        while end > raw.startIndex {
            let previous = raw.index(before: end)
            let character = raw[previous]
            if character == "." || character == "," || character == ";" || character == ":"
                || character == "!" || character == "?" || character == "]" {
                end = previous
                continue
            }
            if character == ")" {
                let head = raw[..<end]
                let open = head.reduce(into: 0) { count, item in
                    if item == "(" { count += 1 }
                }
                let close = head.reduce(into: 0) { count, item in
                    if item == ")" { count += 1 }
                }
                if close > open {
                    end = previous
                    continue
                }
            }
            break
        }
        if end == raw.endIndex || end == raw.startIndex {
            return (raw, "")
        }
        return (String(raw[..<end]), String(raw[end...]))
    }

    private static func isSafeHttps(_ value: String) -> Bool {
        guard let url = URL(string: value), let host = url.host, !host.isEmpty else { return false }
        return url.scheme?.lowercased() == "https"
    }
}

struct ExternalHttpsText: View {
    let text: String

    var body: some View {
        Text(HttpsLinkify.attributed(text))
            .environment(\.openURL, OpenURLAction { url in
                guard url.scheme?.lowercased() == "https" else { return .discarded }
                UIApplication.shared.open(url)
                return .handled
            })
    }
}
