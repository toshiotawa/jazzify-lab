import SwiftUI

struct CoachingBannerCard: View {
    let banner: CoachingDashboardBannerRow
    let locale: AppLocale
    let onCoaching: () -> Void
    let onExternal: (URL) -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            if !banner.badgeText.isEmpty {
                Text(banner.badgeText)
                    .font(.caption2.weight(.semibold))
                    .foregroundStyle(.green)
            }
            Text(banner.title)
                .font(.headline)
            Text(banner.body)
                .font(.subheadline)
                .foregroundStyle(.secondary)
            Button(banner.actionLabel) {
                handleAction()
            }
            .buttonStyle(.borderedProminent)
            .tint(.green)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(Color.white.opacity(0.06))
        .overlay(RoundedRectangle(cornerRadius: 12).stroke(Color.green.opacity(0.35)))
        .clipShape(RoundedRectangle(cornerRadius: 12))
    }

    private func handleAction() {
        let target = banner.actionTarget
        if target == "coaching" {
            onCoaching()
            return
        }
        if let url = URL(string: target), target.hasPrefix("http") {
            onExternal(url)
            return
        }
        onCoaching()
    }
}