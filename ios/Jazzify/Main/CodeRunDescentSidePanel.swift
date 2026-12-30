import SwiftUI

/// コードラン草原ワールドマップの情報パネル。
struct CodeRunDescentSidePanel: View {
    let locale: AppLocale
    let totalClearedCount: Int
    let totalStageNodes: Int
    let activeBlock: DefenseDescentBlockLayout?
    let blockClearedCount: Int
    let selectedNode: PlayMapNode?
    let selectedNodeCleared: Bool
    let selectedNodeUnlocked: Bool
    let bestRank: CodeRunLetterRank?
    let rankThresholds: [CodeRunRankThreshold]
    let startLocked: Bool
    let onStart: () -> Void
    let onRequestUpgrade: () -> Void

    private var isEnglishCopy: Bool { locale != .ja }

    private var totalProgressPct: Int {
        Int((Double(totalClearedCount) / Double(max(1, totalStageNodes)) * 100).rounded())
    }

    private var blockStageCount: Int {
        guard let activeBlock else { return 0 }
        return activeBlock.nodes.filter { $0.node.nodeKind == .stage }.count
    }

    private var blockProgressPct: Int {
        guard blockStageCount > 0 else { return 0 }
        return Int((Double(blockClearedCount) / Double(blockStageCount) * 100).rounded())
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                totalProgressCard
                if let activeBlock {
                    blockProgressCard(activeBlock)
                }
                selectedNodeCard
            }
            .padding(18)
        }
        .background(panelBackground)
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color(hex: "e8a040").opacity(0.2), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var totalProgressCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("descent.codeRunTitle", locale: locale, namespace: "game"))
                .font(.jazzifySystem(size: 10, weight: .bold))
                .tracking(2)
                .foregroundStyle(Color(hex: "fde68a").opacity(0.7))
            Text(L10n.t("descent.worldMap", locale: locale, namespace: "game"))
                .font(.title3.bold())
                .foregroundStyle(Color(hex: "fef3c7"))
            Text(totalProgressText)
                .font(.caption)
                .foregroundStyle(.gray)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.2))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func blockProgressCard(_ block: DefenseDescentBlockLayout) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(block.localizedLabel(locale))
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "ddd6fe").opacity(0.85))
            Text(blockProgressText)
                .font(.caption)
                .foregroundStyle(.gray)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.2))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private var selectedNodeCard: some View {
        if let selectedNode {
            VStack(alignment: .leading, spacing: 12) {
                Text(selectedNode.localizedTitle(locale))
                    .font(.headline.bold())
                    .foregroundStyle(.white)
                nodeStatusRow
                if selectedNode.nodeKind == .stage {
                    Text(CodeRunRankFormatter.rankCondition(
                        required: selectedNode.requiredRank,
                        thresholds: rankThresholds,
                        isEnglish: isEnglishCopy
                    ))
                    .font(.caption)
                    .foregroundStyle(.gray)
                }
                if let bestRank {
                    Text(L10n.t("descent.bestRankLine", locale: locale, namespace: "game", params: ["rank": bestRank.rawValue]))
                        .font(.caption)
                        .foregroundStyle(.green)
                }
                startButton
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.black.opacity(0.25))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(hex: "e8a040").opacity(0.2), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 12))
        } else {
            Text(L10n.t("descent.tapNodeHint", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.gray)
                .frame(maxWidth: .infinity, alignment: .center)
        }
    }

    @ViewBuilder
    private var nodeStatusRow: some View {
        if selectedNodeCleared {
            Label(
                L10n.t("survival.cleared", locale: locale, namespace: "game"),
                systemImage: "checkmark.circle.fill"
            )
            .font(.caption)
            .foregroundStyle(.green)
        } else if selectedNodeUnlocked {
            Text(L10n.t("descent.readyToPlay", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.gray)
        } else {
            Label(
                L10n.t("descent.clearPrevNode", locale: locale, namespace: "game"),
                systemImage: "lock.fill"
            )
            .font(.caption)
            .foregroundStyle(.gray)
        }
    }

    @ViewBuilder
    private var startButton: some View {
        if startLocked {
            Button(L10n.t("descent.upgradeUnlock", locale: locale, namespace: "game")) {
                onRequestUpgrade()
            }
            .buttonStyle(.borderedProminent)
            .tint(.orange)
        } else {
            Button(L10n.t("play.start", locale: locale, namespace: "game")) {
                onStart()
            }
            .buttonStyle(.borderedProminent)
            .tint(.indigo)
            .disabled(!selectedNodeUnlocked)
        }
    }

    private var panelBackground: LinearGradient {
        LinearGradient(
            colors: [
                Color(red: 20 / 255, green: 12 / 255, blue: 31 / 255).opacity(0.9),
                Color(red: 6 / 255, green: 4 / 255, blue: 16 / 255).opacity(0.95),
            ],
            startPoint: .top,
            endPoint: .bottom
        )
    }

    private var totalProgressText: String {
        if isEnglishCopy {
            return "Total progress: \(totalClearedCount)/\(totalStageNodes) (\(totalProgressPct)%)"
        }
        return L10n.t("descent.totalProgressLine", locale: locale, namespace: "game", params: ["cleared": String(totalClearedCount), "total": String(totalStageNodes), "pct": String(totalProgressPct)])
    }

    private var blockProgressText: String {
        if isEnglishCopy {
            return "Block progress: \(blockClearedCount)/\(blockStageCount) (\(blockProgressPct)%)"
        }
        return L10n.t("descent.blockProgressLine", locale: locale, namespace: "game", params: ["cleared": String(blockClearedCount), "total": String(blockStageCount), "pct": String(blockProgressPct)])
    }
}

