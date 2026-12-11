import SwiftUI

struct TrainingReviewCardView: View {
    let training: TrainingRow?
    let categoryTitle: String?
    let summary: TrainingScoreSummary?
    let locale: AppLocale
    let onPlay: () -> Void
    let onSkip: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack(spacing: 8) {
                Image(systemName: "arrow.clockwise.circle.fill")
                    .foregroundStyle(Color(hex: "8b5cf6"))
                Text(locale == .ja ? "復習" : "Review")
                    .font(.headline.bold())
            }

            if let training {
                VStack(alignment: .leading, spacing: 10) {
                    VStack(alignment: .leading, spacing: 4) {
                        HStack(alignment: .firstTextBaseline, spacing: 6) {
                            Text(training.localizedTitle(locale))
                                .font(.subheadline.bold())
                                .foregroundStyle(.primary)
                                .multilineTextAlignment(.leading)
                                .fixedSize(horizontal: false, vertical: true)
                                .layoutPriority(1)
                                #if DEBUG
                                .accessibilityIdentifier("qa.trainingReviewTitle")
                                #endif
                            if let categoryTitle, !categoryTitle.isEmpty {
                                Text(categoryTitle)
                                    .font(.caption2)
                                    .foregroundStyle(.secondary)
                                    .lineLimit(1)
                            }
                        }
                        if let summary {
                            TrainingBestBadgesView(
                                bestScore: summary.bestScore,
                                bestRank: summary.bestRank,
                                rankPosition: summary.rankPosition,
                                locale: locale,
                                compact: true
                            )
                        }
                    }

                    HStack(spacing: 10) {
                        Button(action: onPlay) {
                            Label(
                                locale == .ja ? "本番をプレイ" : "Play",
                                systemImage: "play.fill"
                            )
                            .font(.subheadline.bold())
                        }
                        .buttonStyle(.borderedProminent)
                        .tint(Color(hex: "7c3aed"))
                        #if DEBUG
                        .accessibilityIdentifier("qa.trainingReviewPlay")
                        #endif

                        Button(
                            locale == .ja ? "スキップ" : "Skip",
                            action: onSkip
                        )
                        .buttonStyle(.bordered)
                        .font(.subheadline)
                        #if DEBUG
                        .accessibilityIdentifier("qa.trainingReviewSkip")
                        #endif
                    }
                }
                .padding(12)
                .frame(maxWidth: .infinity, alignment: .leading)
                .background(Color(.secondarySystemBackground).opacity(0.9))
                .clipShape(RoundedRectangle(cornerRadius: 10))
                .overlay(
                    RoundedRectangle(cornerRadius: 10)
                        .stroke(Color(hex: "a78bfa").opacity(0.25), lineWidth: 1)
                )
            } else {
                Text(
                    locale == .ja
                        ? "本番をプレイしたトレーニングがあると、ここから復習できます。"
                        : "Play any training in Production to unlock review here."
                )
                .font(.subheadline)
                .foregroundStyle(.secondary)
            }
        }
        .padding(14)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color(hex: "4c1d95").opacity(0.18))
        .clipShape(RoundedRectangle(cornerRadius: 14))
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color(hex: "a78bfa").opacity(0.5), lineWidth: 1)
        )
        .padding(.horizontal)
        #if DEBUG
        .qaAccessibilityContainer("qa.trainingReviewCard")
        #endif
    }
}
