import SwiftUI

struct CoachingBannerCard: View {
    let banner: CoachingDashboardBannerRow
    let coachingSubscribed: Bool
    let locale: AppLocale
    let onCoaching: () -> Void
    let onCoachingInfo: () -> Void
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
            if !coachingSubscribed && banner.actionTarget.hasPrefix("http") {
                Button(L10n.t("launchSheet.open", locale: locale, namespace: "coaching"), action: onCoaching)
                    .buttonStyle(.bordered)
            }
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
        if coachingSubscribed {
            onCoaching()
            return
        }
        let target = banner.actionTarget
        if target == "coaching" || target == "coaching-info" {
            onCoaching()
            return
        }
        if let url = URL(string: target), target.hasPrefix("http") {
            onExternal(url)
            return
        }
        onCoachingInfo()
    }
}