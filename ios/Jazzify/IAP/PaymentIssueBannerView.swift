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
            return "お支払いに問題があります。現在は利用できます。支払い情報を更新してください。"
        case (.webWithAccess, .en):
            return "There is an issue with your payment. You still have access. Please update your payment information."
        case (.appleWithAccess, .ja):
            return "お支払いに問題がありますが、猶予期間中のため現在もご利用いただけます。App Store で支払い情報を更新してください。"
        case (.appleWithAccess, .en):
            return "There is an issue with your payment. You still have access during the grace period. Please update your payment method in the App Store."
        case (.appleNoAccess, .ja):
            return "お支払いに問題があります。現在ご利用を停止しています。支払い情報を更新してください。"
        case (.appleNoAccess, .en):
            return "There is an issue with your payment. Your access is currently paused. Please update your payment information."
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
