import SwiftUI

/// フレーズディフェンス降下マップの情報パネル（BGM / ヒント / プレビューなし）。
struct DefenseDescentSidePanel: View {
    let locale: AppLocale
    let totalClearedCount: Int
    let totalStageNodes: Int
    let activeBlock: DefenseDescentBlockLayout?
    let blockClearedCount: Int
    let selectedNode: PlayMapNode?
    let selectedNodeCleared: Bool
    let selectedNodeUnlocked: Bool
    let bestSurviveSec: Int?
    let bestStarRank: Int?
    let bestEndlessEnemiesDefeated: Int?
    let onOpenEndlessRanking: (() -> Void)?
    let startLocked: Bool
    let onStart: () -> Void
    let onStartPractice: () -> Void
    let onStartPerformance: () -> Void
    let onRequestUpgrade: () -> Void

    private var isEnglishCopy: Bool { locale != .ja }

    private var showStageLaunchButtons: Bool {
        selectedNode?.nodeKind == .stage
    }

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
                .stroke(Color.yellow.opacity(0.18), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    private var totalProgressCard: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("descent.defenseTitle", locale: locale, namespace: "game"))
                .font(.system(size: 10, weight: .bold))
                .tracking(2)
                .foregroundStyle(Color.yellow.opacity(0.7))
            Text(L10n.t("descent.castleDescent", locale: locale, namespace: "game"))
                .font(.title3.bold())
                .foregroundStyle(Color(hex: "fde68a"))
            Text(totalProgressText)
                .font(.caption)
                .foregroundStyle(.gray)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.3))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func blockProgressCard(_ block: DefenseDescentBlockLayout) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(block.localizedLabel(locale))
                .font(.subheadline.bold())
                .foregroundStyle(Color.yellow.opacity(0.85))
            Text(blockProgressText)
                .font(.caption)
                .foregroundStyle(.gray)
        }
        .padding(12)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.3))
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private var selectedNodeCard: some View {
        if let selectedNode {
            VStack(alignment: .leading, spacing: 12) {
                HStack(alignment: .firstTextBaseline, spacing: 8) {
                    Text(selectedNode.localizedTitle(locale))
                        .font(.headline.bold())
                        .foregroundStyle(.white)
                    Spacer(minLength: 4)
                    if selectedNode.nodeKind == .stage {
                        starRankRow(earned: selectedNodeCleared ? (bestStarRank ?? 0) : 0)
                    }
                }
                if let level = selectedNode.difficultyLevel {
                    Text("Lv.\(level)")
                        .font(.caption)
                        .foregroundStyle(Color.yellow.opacity(0.85))
                }
                nodeStatusRow
                if let bestSurviveSec {
                    Text(bestSurviveText(bestSurviveSec))
                        .font(.caption)
                        .foregroundStyle(.green)
                }
                if selectedNode.nodeKind == .stage {
                    VStack(alignment: .leading, spacing: 6) {
                        Text(L10n.t("descent.starRankHeader", locale: locale, namespace: "game"))
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(.gray)
                        Text(isEnglishCopy
                             ? "★★★ MAX HP · ★★☆ 50–99% · ★☆☆ 1–49%"
                             : "★★★ 体力MAX · ★★☆ 50〜99% · ★☆☆ 1〜49%")
                            .font(.caption2)
                            .foregroundStyle(.secondary)
                        Text(L10n.t("descent.endlessHeader", locale: locale, namespace: "game"))
                            .font(.system(size: 10, weight: .bold))
                            .foregroundStyle(.gray)
                            .padding(.top, 4)
                        Text(bestEndlessText(bestEndlessEnemiesDefeated))
                            .font(.caption)
                            .foregroundStyle(Color(hex: "fef3c7"))
                        if let onOpenEndlessRanking {
                            Button(action: onOpenEndlessRanking) {
                                Text(L10n.t("descent.viewRanking", locale: locale, namespace: "game"))
                                    .frame(maxWidth: .infinity)
                            }
                            .font(.caption.bold())
                            .buttonStyle(.bordered)
                            .tint(.indigo)
                            .padding(.top, 2)
                        }
                    }
                    .padding(10)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color.black.opacity(0.25))
                    .overlay(
                        RoundedRectangle(cornerRadius: 8)
                            .stroke(Color.gray.opacity(0.35), lineWidth: 1)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 8))
                }
                launchButtons
            }
            .padding(14)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(Color.black.opacity(0.35))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color.yellow.opacity(0.2), lineWidth: 1)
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
    private var launchButtons: some View {
        if startLocked {
            Button(L10n.t("descent.upgradeUnlock", locale: locale, namespace: "game")) {
                onRequestUpgrade()
            }
            .buttonStyle(.borderedProminent)
            .tint(.orange)
        } else if showStageLaunchButtons {
            HStack(spacing: 8) {
                Button {
                    onStartPractice()
                } label: {
                    Text(L10n.t("controls.practice", locale: locale, namespace: "game"))
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.green)
                .disabled(!selectedNodeUnlocked)

                Button {
                    onStartPerformance()
                } label: {
                    Text(L10n.t("controls.performance", locale: locale, namespace: "game"))
                        .frame(maxWidth: .infinity)
                }
                .buttonStyle(.borderedProminent)
                .tint(.indigo)
                .disabled(!selectedNodeUnlocked)
            }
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

    private func bestSurviveText(_ seconds: Int) -> String {
        L10n.t("descent.bestSurviveSec", locale: locale, namespace: "game", params: ["sec": String(seconds)])
    }

    private func bestEndlessText(_ defeated: Int?) -> String {
        let countText = defeated.map(String.init) ?? "—"
        return isEnglishCopy
            ? "Your best: \(countText)"
            : "自己ベスト撃破数: \(countText)"
    }

    private func starRankRow(earned: Int) -> some View {
        let clamped = max(0, min(3, earned))
        return HStack(spacing: 2) {
            ForEach(1...3, id: \.self) { index in
                Text(index <= clamped ? "★" : "☆")
                    .font(.subheadline.bold())
                    .foregroundStyle(index <= clamped ? Color(hex: "fde047") : Color.gray.opacity(0.45))
            }
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(L10n.t("descent.starsAria", locale: locale, namespace: "game", params: ["count": String(clamped)]))
    }
}

