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

    private var isStageCleared: Bool {
        summary.result == .clear || summary.endlessMode
    }

    private var titleText: String {
        if summary.endlessMode {
            return locale == .ja ? "エンドレス終了！" : "Endless Complete!"
        }
        if summary.result == .clear {
            return locale == .ja ? "クリア！" : "Clear!"
        }
        return locale == .ja ? "ゲームオーバー" : "Game Over"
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
                summaryBlock(isLandscape: true)
                    .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(maxWidth: .infinity, maxHeight: contentHeight)

            ScrollView(.vertical, showsIndicators: false) {
                actionButtons
                    .frame(maxWidth: .infinity, minHeight: contentHeight, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(width: min(240, max(190, width * 0.34)))
            .frame(maxHeight: contentHeight)
        }
        .padding(.horizontal, 24)
        .padding(.vertical, 16)
        .frame(maxWidth: 680)
    }

    private var portraitContent: some View {
        VStack(spacing: 16) {
            summaryBlock(isLandscape: false)
            actionButtons
                .padding(.top, 8)
        }
        .frame(maxWidth: 420)
    }

    private func summaryBlock(isLandscape: Bool) -> some View {
        VStack(spacing: isLandscape ? 10 : 16) {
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
            Text(locale == .ja
                 ? "生存 \(summary.surviveSec)秒 / 撃破 \(summary.enemiesDefeated)"
                 : "Survived \(summary.surviveSec)s / Defeated \(summary.enemiesDefeated)")
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)
            if summary.endlessMode {
                HStack(spacing: 6) {
                    Text(locale == .ja
                         ? "エンドレス撃破数: \(summary.enemiesDefeated)"
                         : "Endless total KO: \(summary.enemiesDefeated)")
                        .font(.caption.bold())
                        .foregroundStyle(Color.indigo.opacity(0.9))
                    if summary.improvedEndlessBest {
                        Text(locale == .ja ? "自己ベスト更新！" : "New best!")
                            .font(.caption.bold())
                            .foregroundStyle(Color.yellow)
                    }
                }
            }
        }
    }

    private var actionButtons: some View {
        VStack(spacing: 10) {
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
                Text(locale == .ja ? "もう一度" : "Retry")
                    .lineLimit(1)
                    .minimumScaleFactor(0.8)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
            Button(action: onBackToMap) {
                Text(backButtonLabel ?? (locale == .ja ? "マップに戻る" : "Back to map"))
                    .lineLimit(1)
                    .minimumScaleFactor(0.75)
                    .frame(maxWidth: .infinity)
            }
            .buttonStyle(.bordered)
        }
    }
}
