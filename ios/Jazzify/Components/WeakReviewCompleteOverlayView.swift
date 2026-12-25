import SwiftUI

struct WeakReviewCompleteOverlayView: View {
    let title: String?
    let subtitle: String
    let summaryText: String
    let locale: AppLocale
    let backgroundColors: [Color]
    let accessibilityContainerId: String
    let onRetry: () -> Void
    let onFinish: () -> Void

    init(
        title: String? = nil,
        subtitle: String,
        summaryText: String,
        locale: AppLocale,
        backgroundColors: [Color] = [
            Color(red: 0.12, green: 0.11, blue: 0.29),
            Color(red: 0.19, green: 0.18, blue: 0.45)
        ],
        accessibilityContainerId: String = "qa.weakReviewCompleteOverlay",
        onRetry: @escaping () -> Void,
        onFinish: @escaping () -> Void
    ) {
        self.title = title
        self.subtitle = subtitle
        self.summaryText = summaryText
        self.locale = locale
        self.backgroundColors = backgroundColors
        self.accessibilityContainerId = accessibilityContainerId
        self.onRetry = onRetry
        self.onFinish = onFinish
    }

    private var resolvedTitle: String {
        title ?? L10n.t("weakReview.heading", locale: locale, namespace: "game")
    }

    private var retryLabel: String {
        L10n.t("weakReview.retry", locale: locale, namespace: "game")
    }

    private var finishLabel: String {
        L10n.t("weakReview.finish", locale: locale, namespace: "game")
    }

    var body: some View {
        ZStack {
            LinearGradient(
                colors: backgroundColors,
                startPoint: .topLeading,
                endPoint: .bottomTrailing
            )
            .ignoresSafeArea()

            GeometryReader { proxy in
                let isCompactLandscape = proxy.size.width > proxy.size.height && proxy.size.height < 450
                if isCompactLandscape {
                    landscapeContent(width: proxy.size.width, availableHeight: proxy.size.height)
                        .frame(width: proxy.size.width, height: proxy.size.height, alignment: .center)
                } else {
                    ScrollView(.vertical, showsIndicators: false) {
                        portraitContent
                            .padding(.horizontal, 24)
                            .padding(.vertical, 24)
                            .frame(maxWidth: .infinity, minHeight: proxy.size.height, alignment: .center)
                    }
                    .resultOverlayScrollEdgeEffectHidden()
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .contentShape(Rectangle())
        #if DEBUG
        .qaAccessibilityContainer(accessibilityContainerId)
        #endif
    }

    private func landscapeContent(width: CGFloat, availableHeight: CGFloat) -> some View {
        let contentHeight = max(0, availableHeight - 32)
        return HStack(alignment: .center, spacing: 24) {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 10) {
                    Text(L10n.t("weakReview.eyebrow", locale: locale, namespace: "game"))
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.yellow.opacity(0.9))

                    Text(resolvedTitle)
                        .font(.title.bold())
                        .foregroundStyle(.white)
                        .multilineTextAlignment(.center)

                    Text(subtitle)
                        .font(.headline.weight(.semibold))
                        .foregroundStyle(.indigo.opacity(0.95))
                        .multilineTextAlignment(.center)
                        .lineLimit(2)
                        .minimumScaleFactor(0.7)

                    Text(summaryText)
                        .font(.subheadline.weight(.medium))
                        .foregroundStyle(.white.opacity(0.9))
                        .multilineTextAlignment(.center)
                        .padding(.horizontal, 14)
                        .padding(.vertical, 10)
                        .background(Color.white.opacity(0.08))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(maxWidth: .infinity, maxHeight: contentHeight)

            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 10) {
                    Button(action: onRetry) {
                        Text(retryLabel)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.borderedProminent)

                    Button(action: onFinish) {
                        Text(finishLabel)
                            .lineLimit(1)
                            .minimumScaleFactor(0.8)
                            .frame(maxWidth: .infinity)
                    }
                    .buttonStyle(.bordered)
                }
                .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(width: min(240, max(190, width * 0.36)))
            .frame(maxHeight: contentHeight)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(maxWidth: 700)
    }

    private var portraitContent: some View {
        VStack(spacing: 16) {
            Text(L10n.t("weakReview.eyebrow", locale: locale, namespace: "game"))
                .font(.caption.weight(.semibold))
                .foregroundStyle(.yellow.opacity(0.9))

            Text(resolvedTitle)
                .font(.largeTitle.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)

            Text(subtitle)
                .font(.title3.weight(.semibold))
                .foregroundStyle(.indigo.opacity(0.95))
                .multilineTextAlignment(.center)
                .lineLimit(2)
                .minimumScaleFactor(0.7)

            Text(summaryText)
                .font(.body.weight(.medium))
                .foregroundStyle(.white.opacity(0.9))
                .multilineTextAlignment(.center)
                .padding(.horizontal, 16)
                .padding(.vertical, 12)
                .frame(maxWidth: .infinity)
                .background(Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 12))

            VStack(spacing: 10) {
                Button(action: onRetry) {
                    Text(retryLabel)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)

                Button(action: onFinish) {
                    Text(finishLabel)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.bordered)
            }
            .padding(.top, 8)
        }
        .frame(maxWidth: 420)
    }
}
