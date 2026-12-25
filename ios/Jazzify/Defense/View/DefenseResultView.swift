import SwiftUI

struct DefenseFinishSummary: Equatable {
    let result: DefenseGameResult
    let surviveSec: Int
    let enemiesDefeated: Int
    let starRank: Int?
    let endlessMode: Bool
    let improvedEndlessBest: Bool
}

struct DefenseResultView: View {
    let stageTitle: String
    let summary: DefenseFinishSummary
    let locale: AppLocale
    let nextStepLabel: String?
    let onNextStep: (() -> Void)?
    let onRetry: () -> Void
    var backButtonLabel: String? = nil
    let onBackToMap: () -> Void
    var weakPhrases: [DefenseWeakPhraseItem] = []
    var onStartWeakReview: (() -> Void)? = nil

    private var hasWeakReplayButton: Bool {
        !weakPhrases.isEmpty && onStartWeakReview != nil
    }

    private var isFourButtonLayout: Bool {
        hasWeakReplayButton && isStageCleared && nextStepLabel != nil && onNextStep != nil
    }

    private var isStageCleared: Bool {
        summary.result == .clear || summary.endlessMode
    }

    private var titleText: String {
        if summary.endlessMode {
            return L10n.t("defense.endlessComplete", locale: locale, namespace: "game")
        }
        if summary.result == .clear {
            return L10n.t("defense.clear", locale: locale, namespace: "game")
        }
        return L10n.t("defense.gameOver", locale: locale, namespace: "game")
    }

    private var titleColor: Color {
        if summary.endlessMode { return Color.yellow }
        return summary.result == .clear ? Color.green : Color.red
    }

    var body: some View {
        ZStack {
            Color(hex: "09070f").opacity(0.94).ignoresSafeArea()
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
        .qaAccessibilityContainer("qa.defenseResultOverlay")
        #endif
    }

    private func landscapeContent(width: CGFloat, availableHeight: CGFloat) -> some View {
        let contentHeight = max(0, availableHeight - 32)
        return HStack(alignment: .center, spacing: 24) {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: weakPhrases.isEmpty ? 0 : 8) {
                    summaryBlock(isLandscape: true, compact: !weakPhrases.isEmpty)
                    if !weakPhrases.isEmpty {
                        weakPhrasesSection
                    }
                }
                .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(maxWidth: .infinity, maxHeight: contentHeight)

            ScrollView(.vertical, showsIndicators: false) {
                actionButtons
                    .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(width: hasWeakReplayButton ? min(250, max(200, width * 0.36)) : min(240, max(190, width * 0.34)))
            .frame(maxHeight: contentHeight)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(maxWidth: 680)
    }

    private var portraitContent: some View {
        VStack(spacing: 16) {
            summaryBlock(isLandscape: false)
            if !weakPhrases.isEmpty {
                weakPhrasesSection
            }
            actionButtons
                .padding(.top, 8)
        }
        .frame(maxWidth: 420)
    }

    private func summaryBlock(isLandscape: Bool, compact: Bool = false) -> some View {
        VStack(spacing: isLandscape ? (compact ? 6 : 10) : 16) {
            Text(titleText)
                .font(isLandscape ? .title.bold() : .largeTitle.bold())
                .foregroundStyle(titleColor)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                .multilineTextAlignment(.center)
            Text(stageTitle)
                .font(.headline)
                .foregroundStyle(.white)
                .lineLimit(2)
                .minimumScaleFactor(0.75)
                .multilineTextAlignment(.center)
            if let starRank = summary.starRank {
                Text(DefenseCallResponseTier.formatStarRank(starRank))
                    .font(.title2)
                    .tracking(4)
                    .foregroundStyle(Color.yellow.opacity(0.9))
            }
            Text(L10n.t("defense.summaryStats", locale: locale, namespace: "game", params: ["sec": String(summary.surviveSec), "kills": String(summary.enemiesDefeated)]))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            if summary.endlessMode {
                HStack(spacing: 6) {
                    Text(L10n.t("defense.endlessTotalKo", locale: locale, namespace: "game", params: ["kills": String(summary.enemiesDefeated)]))
                        .font(.caption.bold())
                        .foregroundStyle(Color.indigo.opacity(0.9))
                    if summary.improvedEndlessBest {
                        Text(L10n.t("defense.newBest", locale: locale, namespace: "game").trimmingCharacters(in: .whitespaces))
                            .font(.caption.bold())
                            .foregroundStyle(Color.yellow)
                    }
                }
            }
        }
    }

    private var weakReplayButtonTitle: String {
        if weakPhrases.first?.wrongAttempts != nil {
            return L10n.t("defense.replayWeakQuestions", locale: locale, namespace: "game", params: ["count": String(weakPhrases.count)])
        }
        return L10n.t("defense.replayWeakPhrases", locale: locale, namespace: "game", params: ["count": String(weakPhrases.count)])
    }

    private func weakItemMetric(_ item: DefenseWeakPhraseItem) -> String {
        if let count = item.wrongAttempts, let seconds = item.activeQuestionSeconds {
            let wholeSeconds = Int(seconds.rounded(.down))
            if count == 0 { return L10n.t("defense.secondsShort", locale: locale, namespace: "game", params: ["sec": String(wholeSeconds)]) }
            return L10n.t("defense.missesCount", locale: locale, namespace: "game", params: ["count": String(count)])
        }
        return L10n.t("defense.loopsCount", locale: locale, namespace: "game", params: ["count": String(item.maxLoopsTaken)])
    }

    private var weakPhrasesSection: some View {
        VStack(alignment: .leading, spacing: 5) {
            Text(weakPhrases.first?.wrongAttempts != nil
                 ? (L10n.t("defense.weakQuestions", locale: locale, namespace: "game"))
                 : (L10n.t("defense.weakPhrases", locale: locale, namespace: "game")))
                .font(.caption.bold())
                .foregroundStyle(.orange)

            ForEach(Array(weakPhrases.enumerated()), id: \.element.id) { index, item in
                HStack(spacing: 8) {
                    Text("\(index + 1).")
                        .font(.caption2.bold())
                        .foregroundStyle(.secondary)
                    Text(item.label)
                        .font(.caption.weight(.semibold))
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    Spacer(minLength: 4)
                    Text(weakItemMetric(item))
                        .font(.caption.bold().monospacedDigit())
                        .foregroundStyle(.orange)
                }
                .padding(.horizontal, 8)
                .padding(.vertical, 4)
                .background(Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 6))
            }
        }
        .padding(10)
        .background(Color.black.opacity(0.28))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.orange.opacity(0.3), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .frame(maxWidth: 420)
        #if DEBUG
        .qaAccessibilityContainer("qa.defenseWeakList")
        #endif
    }

    private var actionButtons: some View {
        VStack(spacing: hasWeakReplayButton ? 6 : 10) {
            if hasWeakReplayButton, let onStartWeakReview {
                Button(action: onStartWeakReview) {
                    Text(weakReplayButtonTitle)
                        .lineLimit(2)
                        .multilineTextAlignment(.center)
                        .minimumScaleFactor(0.7)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.orange)
            }
            if isStageCleared,
               let nextStepLabel,
               let onNextStep {
                Button(action: onNextStep) {
                    Text(nextStepLabel)
                        .lineLimit(1)
                        .minimumScaleFactor(0.8)
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
            }
            Button(action: onRetry) {
                Text(L10n.t("controls.retry", locale: locale, namespace: "game"))
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            Button(action: onBackToMap) {
                Text(backButtonLabel ?? (L10n.t("controls.backToMap", locale: locale, namespace: "game")))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
        }
        .controlSize(isFourButtonLayout ? .small : .regular)
    }
}
