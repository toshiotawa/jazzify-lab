import SwiftUI

enum PaymentIssueBannerKind: Equatable, Sendable {
    case webWithAccess
    case appleWithAccess
    case appleNoAccess
}

struct PaymentIssueBannerView: View {
    let kind: PaymentIssueBannerKind
    let locale: AppLocale

    private var message: String {
        switch (kind, locale) {
        case (.webWithAccess, .ja):
            return L10n.t("paymentIssue.retry", locale: locale, namespace: "billing")
        case (.webWithAccess, _):
            return L10n.t("paymentIssue.retry", locale: locale, namespace: "billing")
        case (.appleWithAccess, .ja):
            return L10n.t("paymentIssue.grace", locale: locale, namespace: "billing")
        case (.appleWithAccess, _):
            return L10n.t("paymentIssue.grace", locale: locale, namespace: "billing")
        case (.appleNoAccess, .ja):
            return L10n.t("paymentIssue.paused", locale: locale, namespace: "billing")
        case (.appleNoAccess, _):
            return L10n.t("paymentIssue.paused", locale: locale, namespace: "billing")
        }
    }

    private var style: (border: Color, bg: Color, icon: Color) {
        switch kind {
        case .webWithAccess, .appleWithAccess:
            return (.orange.opacity(0.55), .orange.opacity(0.12), .orange)
        case .appleNoAccess:
            return (.red.opacity(0.55), .red.opacity(0.12), .red)
        }
    }

    var body: some View {
        let s = style
        HStack(alignment: .top, spacing: 10) {
            Image(systemName: "exclamationmark.triangle.fill")
                .foregroundStyle(s.icon)
                .font(.body)
            Text(message)
                .font(.subheadline)
                .foregroundStyle(.white)
                .fixedSize(horizontal: false, vertical: true)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(12)
        .background(s.bg)
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(s.border, lineWidth: 1)
        )
        .cornerRadius(10)
        .accessibilityElement(children: .combine)
        .accessibilityLabel(message)
    }
}
