import SwiftUI

struct SoftLandingOfferSheet: View {
    let locale: AppLocale
    let course: Course
    let onAccept: () -> Void
    let onDismiss: () -> Void

    private var isJapanese: Bool { locale == .ja }

    var body: some View {
        VStack(spacing: 20) {
            Image(systemName: "gift.fill")
                .font(.jazzifySystem(size: 36))
                .foregroundStyle(.green)

            Text(L10n.t("softLanding.title", locale: locale, namespace: "learning"))
                .font(.title3.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)

            Text(course.localizedTitle(locale))
                .font(.headline)
                .foregroundStyle(Color(hex: "fcd34d"))
                .multilineTextAlignment(.center)

            if let description = course.localizedDescription(locale), !description.isEmpty {
                ExternalHttpsText(text: description)
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.75))
                    .multilineTextAlignment(.center)
                    .lineLimit(4)
            }

            Text(L10n.t("softLanding.freeBlock1", locale: locale, namespace: "learning"))
                .font(.subheadline)
                .foregroundStyle(.green.opacity(0.9))
                .multilineTextAlignment(.center)

            VStack(spacing: 12) {
                Button(L10n.t("softLanding.startFree", locale: locale, namespace: "learning"), action: onAccept)
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                    .controlSize(.large)
                    .frame(maxWidth: .infinity)
                Button(L10n.t("common.later", locale: locale, namespace: "common"), action: onDismiss)
                    .buttonStyle(.bordered)
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium])
        .jazzifyPresentationBackground(Color(hex: "0f172a"))
        .preferredColorScheme(.dark)
    }
}
