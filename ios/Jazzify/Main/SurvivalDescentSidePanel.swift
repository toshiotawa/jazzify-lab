import SwiftUI

/// サバイバル降下マップの情報パネル (iOS 版)
/// Web 版 `src/components/survival/descent/DescentSidePanel.tsx` を SwiftUI に移植。
/// - 全体進捗 / 現在ブロック進捗 / 選択ステージ詳細 / ヒントモード / 開始ボタン
/// - iPhone: ボトムシート (中サイズ/大サイズ) で表示
/// - iPad: マップ右側の固定サイドパネル (幅 320pt) で常時表示
struct SurvivalDescentSidePanel: View {
    let locale: AppLocale
    let totalClearedCount: Int
    let totalStages: Int
    let activeBlock: SurvivalBlockMeta?
    let blockClearedCount: Int
    let selectedStage: SurvivalStageDefinition?
    /// ログインユーザーが当該ステージをクリアした累計回数（未プレイは0）
    let selectedStageClearCount: Int
    let selectedStageIsUnlocked: Bool
    let selectedStageIsCleared: Bool
    @Binding var hintMode: Bool
    @Binding var autoRun: Bool
    let playLocked: Bool
    let onStart: () -> Void
    let onRequestUpgrade: () -> Void
    @ObservedObject var phrasePreview: SurvivalPhrasePreviewModel
    let mapCategory: SurvivalMapCategory
    let phrasesBgmSettingUrl: String

    private var isEnglishCopy: Bool { locale != .ja }

    private var compositePhraseStageSelected: Bool {
        selectedStage?.survivalUsesCompositePhrasePattern ?? false
    }

    private var totalProgressPct: Int {
        Int((Double(totalClearedCount) / Double(max(1, totalStages)) * 100).rounded())
    }

    private var blockProgressPct: Int {
        guard let activeBlock, !activeBlock.stageNumbers.isEmpty else { return 0 }
        return Int((Double(blockClearedCount) / Double(activeBlock.stageNumbers.count) * 100).rounded())
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                totalProgressCard
                if let activeBlock {
                    blockProgressCard(activeBlock)
                }
                stageCard
                Text(L10n.t("survival.tapStageHint", locale: locale, namespace: "game"))
                    .font(.jazzifySystem(size: 10))
                    .tracking(1)
                    .foregroundStyle(.gray)
                    .frame(maxWidth: .infinity, alignment: .center)
                    .padding(.top, 4)
            }
            .padding(18)
        }
        .background(
            LinearGradient(
                colors: [
                    Color(red: 20 / 255, green: 12 / 255, blue: 31 / 255).opacity(0.9),
                    Color(red: 6 / 255, green: 4 / 255, blue: 16 / 255).opacity(0.95),
                ],
                startPoint: .top,
                endPoint: .bottom
            )
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.yellow.opacity(0.18), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 14))
    }

    // MARK: - Cards

    private var totalProgressCard: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(L10n.t("survival.totalProgress", locale: locale, namespace: "game"))
                    .font(.jazzifySystem(size: 11, weight: .semibold))
                    .tracking(1.5)
                    .foregroundStyle(.gray)
                Spacer()
                Text("\(totalProgressPct)%")
                    .font(.jazzifySystem(size: 14, design: .monospaced).bold())
                    .foregroundStyle(Color(hex: "fde68a"))
            }
            ProgressBar(
                value: Double(totalProgressPct) / 100.0,
                colors: [Color(hex: "fbbf24"), Color(hex: "fb923c")],
                glow: true
            )
            .frame(height: 6)
        }
        .padding(12)
        .background(Color.black.opacity(0.3))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.white.opacity(0.06), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    private func blockProgressCard(_ block: SurvivalBlockMeta) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(alignment: .firstTextBaseline) {
                Text(L10n.t("survival.currentBlock", locale: locale, namespace: "game"))
                    .font(.jazzifySystem(size: 11, weight: .semibold))
                    .tracking(1.5)
                    .foregroundStyle(.gray)
                Spacer()
                Text("\(blockClearedCount) / \(block.stageNumbers.count)")
                    .font(.jazzifySystem(size: 12, design: .monospaced))
                    .foregroundStyle(.gray)
            }
            Text(block.localizedLabel(locale))
                .font(.jazzifySystem(size: 20, weight: .bold))
                .foregroundStyle(.white)
            ProgressBar(
                value: Double(blockProgressPct) / 100.0,
                colors: [Color(hex: "c084fc"), Color(hex: "f472b6")],
                glow: false
            )
            .frame(height: 4)
        }
        .padding(12)
        .background(Color.black.opacity(0.3))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.white.opacity(0.06), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    @ViewBuilder
    private var stageCard: some View {
        VStack(alignment: .leading, spacing: 10) {
            if let stage = selectedStage {
                HStack(alignment: .firstTextBaseline) {
                    Text(L10n.t("survival.stageNum", locale: locale, namespace: "game", params: ["num": String(stage.stageNumber)]))
                        .font(.jazzifySystem(size: 11, weight: .semibold))
                        .tracking(1.8)
                        .foregroundStyle(Color(hex: "fde68a").opacity(0.85))
                    Spacer()
                    statusBadge
                }

                Text(stage.localizedName(locale))
                    .font(.jazzifySystem(size: 18, weight: .bold))
                    .foregroundStyle(.white)
                    .fixedSize(horizontal: false, vertical: true)
                    .padding(.bottom, 2)

                if stage.mapCategory == .phrases, !stage.survivalUsesCompositePhrasePattern {
                    phrasePreviewControls(stage: stage)
                }

                if stage.survivalUsesCompositePhrasePattern,
                   let src = stage.compositePhraseSources,
                   !src.isEmpty {
                    let srcLabel = src.map(String.init).joined(separator: ", ")
                    Text(
                        L10n.t("survival.phrasesLabel", locale: locale, namespace: "game") + ": " + srcLabel
                    )
                    .font(.jazzifySystem(size: 12, weight: .semibold))
                    .foregroundStyle(Color(hex: "a7f3d0"))
                    .padding(.bottom, 4)
                }
                LazyVGrid(
                    columns: [GridItem(.flexible(), spacing: 8), GridItem(.flexible(), spacing: 8)],
                    spacing: 8
                ) {
                    infoTile(
                        label: L10n.t("survival.typeLabel", locale: locale, namespace: "game"),
                        value: stageTypeText(stage: stage),
                        valueColor: .white
                    )
                    if stage.mapCategory == .basic && stage.playMode != .codeRun {
                        infoTile(
                            label: L10n.t("survival.chordTypeLabel", locale: locale, namespace: "game"),
                            value: stage.localizedChordDisplay(locale),
                            valueColor: .white
                        )
                        infoTile(
                            label: L10n.t("survival.rootLabel", locale: locale, namespace: "game"),
                            value: stage.localizedRootPattern(locale),
                            valueColor: .white
                        )
                    }
                    infoTile(
                        label: L10n.t("survival.totalClears", locale: locale, namespace: "game"),
                        value: "\(selectedStageClearCount)",
                        valueColor: Color(hex: "bae6fd")
                    )
                    infoTile(
                        label: L10n.t("survival.clearLabel", locale: locale, namespace: "game"),
                        value: clearConditionText(stage: stage),
                        valueColor: Color(hex: "6ee7b7")
                    )
                    .gridCellColumns(2)
                }

                if compositePhraseStageSelected {
                    compositePhraseHintNotice
                } else {
                    hintToggle(disabled: playLocked)
                }

                if !selectedStageIsUnlocked && !playLocked {
                    HStack(spacing: 6) {
                        Image(systemName: "lock.fill")
                            .font(.jazzifySystem(size: 11, weight: .bold))
                        Text(L10n.t("survival.clearPrevStage", locale: locale, namespace: "game", params: ["num": String(stage.stageNumber - 1)]))
                            .font(.jazzifySystem(size: 11))
                    }
                    .foregroundStyle(Color(hex: "fca5a5"))
                    .padding(8)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .background(Color(red: 120 / 255, green: 20 / 255, blue: 30 / 255).opacity(0.2))
                    .overlay(
                        RoundedRectangle(cornerRadius: 6)
                            .stroke(Color.red.opacity(0.2), lineWidth: 1)
                    )
                    .clipShape(RoundedRectangle(cornerRadius: 6))
                }

                startButton
            } else {
                Text(L10n.t("survival.selectStageHint", locale: locale, namespace: "game"))
                    .font(.jazzifySystem(size: 13))
                    .foregroundStyle(.gray)
                    .multilineTextAlignment(.center)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 24)
            }
        }
        .padding(16)
        .background(Color.black.opacity(0.4))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.yellow.opacity(0.22), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
    }

    // MARK: - Pieces

    private var compositePhraseHintNotice: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(L10n.t("survival.practiceMode", locale: locale, namespace: "game"))
                .font(.jazzifySystem(size: 12, weight: .bold))
                .foregroundStyle(Color(hex: "fde68a"))
            Text(
                isEnglishCopy
                    ? "HINT practice is not available on this stage. Only performance mode applies."
                    : L10n.t("survival.practiceUnavailableBoss", locale: locale, namespace: "game")
            )
            .font(.jazzifySystem(size: 10))
            .foregroundStyle(.gray)
            .fixedSize(horizontal: false, vertical: true)
        }
        .padding(10)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.black.opacity(0.35))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(Color.yellow.opacity(0.25), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
    }

    private func phrasePreviewControls(stage: SurvivalStageDefinition) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            Button {
                phrasePreview.requestPreview(
                    stage: stage,
                    mapCategory: mapCategory,
                    phrasesDefaultBgmUrlString: phrasesBgmSettingUrl,
                    locale: locale
                )
            } label: {
                HStack(spacing: 8) {
                    Image(systemName: "speaker.wave.2.fill")
                        .font(.jazzifySystem(size: 13, weight: .semibold))
                    Text(phrasePreviewButtonTitle)
                        .font(.jazzifySystem(size: 12, weight: .bold))
                }
                .foregroundStyle(Color(hex: "bae6fd"))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 10)
                .background(Color.black.opacity(0.35))
                .overlay(
                    RoundedRectangle(cornerRadius: 8)
                        .stroke(Color.cyan.opacity(0.35), lineWidth: 1)
                )
                .clipShape(RoundedRectangle(cornerRadius: 8))
            }
            .buttonStyle(.plain)
            .disabled(phrasePreview.status == .loading || phrasePreview.status == .playing)

            if let err = phrasePreview.errorMessage {
                Text(err)
                    .font(.jazzifySystem(size: 10))
                    .foregroundStyle(Color(hex: "fca5a5"))
                    .fixedSize(horizontal: false, vertical: true)
            }
        }
    }

    private var phrasePreviewButtonTitle: String {
        switch phrasePreview.status {
        case .idle:
            return L10n.t("survival.playDemo", locale: locale, namespace: "game")
        case .loading:
            return L10n.t("controls.loading", locale: locale, namespace: "game")
        case .playing:
            return L10n.t("survival.playing", locale: locale, namespace: "game")
        }
    }

    @ViewBuilder
    private var statusBadge: some View {
        if selectedStageIsCleared {
            badgeView(
                text: L10n.t("survival.cleared", locale: locale, namespace: "game"),
                icon: "checkmark",
                bg: Color.green.opacity(0.2),
                fg: Color(hex: "6ee7b7")
            )
        } else if selectedStageIsUnlocked {
            badgeView(
                text: L10n.t("survival.unlocked", locale: locale, namespace: "game"),
                icon: nil,
                bg: Color.yellow.opacity(0.2),
                fg: Color(hex: "fde68a")
            )
        } else {
            badgeView(
                text: L10n.t("survival.locked", locale: locale, namespace: "game"),
                icon: "lock.fill",
                bg: Color.gray.opacity(0.2),
                fg: Color(hex: "9ca3af")
            )
        }
    }

    private func badgeView(text: String, icon: String?, bg: Color, fg: Color) -> some View {
        HStack(spacing: 3) {
            if let icon {
                Image(systemName: icon)
                    .font(.jazzifySystem(size: 9, weight: .bold))
            }
            Text(text)
                .font(.jazzifySystem(size: 10, weight: .semibold))
        }
        .foregroundStyle(fg)
        .padding(.horizontal, 8)
        .padding(.vertical, 3)
        .background(bg)
        .clipShape(Capsule())
    }

    private func infoTile(label: String, value: String, valueColor: Color) -> some View {
        VStack(alignment: .leading, spacing: 3) {
            Text(label)
                .font(.jazzifySystem(size: 10))
                .foregroundStyle(.gray)
            Text(value)
                .font(.jazzifySystem(size: 13, weight: .bold))
                .foregroundStyle(valueColor)
                .lineLimit(1)
                .minimumScaleFactor(0.7)
        }
        .padding(.horizontal, 8)
        .padding(.vertical, 6)
        .frame(maxWidth: .infinity, alignment: .leading)
        .background(Color.white.opacity(0.05))
        .clipShape(RoundedRectangle(cornerRadius: 6))
    }

    private func hintToggle(disabled: Bool) -> some View {
        Button {
            if !disabled { hintMode.toggle() }
        } label: {
            HStack(alignment: .top, spacing: 10) {
                Image(systemName: hintMode ? "checkmark.square.fill" : "square")
                    .font(.jazzifySystem(size: 16, weight: .bold))
                    .foregroundStyle(hintMode ? Color(hex: "fbbf24") : Color.gray)
                VStack(alignment: .leading, spacing: 2) {
                    Text(L10n.t("survival.hintModeHeader", locale: locale, namespace: "game"))
                        .font(.jazzifySystem(size: 12, weight: .bold))
                        .foregroundStyle(Color(hex: "fde68a"))
                    Text(isEnglishCopy
                         ? "Shows keyboard hints. Clears not recorded."
                         : L10n.t("survival.hintModeDesc", locale: locale, namespace: "game"))
                        .font(.jazzifySystem(size: 10))
                        .foregroundStyle(.gray)
                        .fixedSize(horizontal: false, vertical: true)
                }
                Spacer(minLength: 0)
            }
            .padding(10)
            .background(Color.black.opacity(0.35))
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(Color.yellow.opacity(0.3), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 8))
            .opacity(disabled ? 0.5 : 1.0)
        }
        .buttonStyle(.plain)
        .disabled(disabled)
    }

    private func autoRunToggle(disabled: Bool) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("survival.charControl", locale: locale, namespace: "game"))
                .font(.jazzifySystem(size: 12, weight: .bold))
                .foregroundStyle(Color(hex: "67e8f9"))
            HStack(spacing: 8) {
                controlModeButton(
                    title: L10n.t("survival.manual", locale: locale, namespace: "game"),
                    selected: !autoRun,
                    disabled: disabled
                ) {
                    autoRun = false
                }
                controlModeButton(
                    title: L10n.t("survival.skillAuto", locale: locale, namespace: "game"),
                    selected: autoRun,
                    disabled: disabled
                ) {
                    autoRun = true
                }
            }
        }
        .padding(10)
        .background(Color.black.opacity(0.35))
        .overlay(
            RoundedRectangle(cornerRadius: 8)
                .stroke(Color.cyan.opacity(0.25), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 8))
        .opacity(disabled ? 0.5 : 1.0)
    }

    private func controlModeButton(
        title: String,
        selected: Bool,
        disabled: Bool,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: {
            if !disabled { action() }
        }) {
            Text(title)
                .font(.jazzifySystem(size: 11, weight: .bold))
                .foregroundStyle(selected ? Color.black : Color(hex: "cffafe"))
                .frame(maxWidth: .infinity)
                .padding(.vertical, 8)
                .background(selected ? Color(hex: "22d3ee") : Color.white.opacity(0.08))
                .clipShape(RoundedRectangle(cornerRadius: 6))
        }
        .buttonStyle(.plain)
        .disabled(disabled)
    }

    @ViewBuilder
    private var startButton: some View {
        let enabled = playLocked || selectedStageIsUnlocked
        let isUpgrade = playLocked
        Button {
            if playLocked { onRequestUpgrade() } else { onStart() }
        } label: {
            HStack(spacing: 8) {
                Image(systemName: isUpgrade ? "lock.fill" : "play.fill")
                    .font(.jazzifySystem(size: 14, weight: .bold))
                Text(startButtonLabel)
                    .font(.jazzifySystem(size: 14, weight: .bold))
            }
            .foregroundStyle(.white)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 12)
            .background(
                Group {
                    if isUpgrade {
                        LinearGradient(
                            colors: [Color(hex: "d97706"), Color(hex: "ea580c")],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    } else if selectedStageIsUnlocked {
                        LinearGradient(
                            colors: [Color(hex: "9333ea"), Color(hex: "db2777")],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    } else {
                        LinearGradient(
                            colors: [Color(hex: "374151"), Color(hex: "1f2937")],
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    }
                }
            )
            .clipShape(RoundedRectangle(cornerRadius: 10))
            .shadow(color: .black.opacity(0.35), radius: 6, y: 2)
        }
        .buttonStyle(.plain)
        .disabled(!enabled)
    }

    private var startButtonLabel: String {
        if playLocked { return L10n.t("survival.upgrade", locale: locale, namespace: "game") }
        return L10n.t("play.start", locale: locale, namespace: "game")
    }

    private func clearConditionText(stage: SurvivalStageDefinition) -> String {
        if stage.playMode == .codeRun {
            return L10n.t("survival.reachGoal", locale: locale, namespace: "game")
        }
        if isBossStage(stage) {
            return L10n.t("survival.bossClearShort", locale: locale, namespace: "game")
        }
        let quota = stage.stageKillQuota
        return L10n.t("survival.surviveClearShort", locale: locale, namespace: "game", params: ["kills": String(quota)])
    }

    /// ステージのタイプ表示（Progression / Random / Phrases / Composite phrases）。
    private func stageTypeText(stage: SurvivalStageDefinition) -> String {
        if stage.playMode == .codeRun {
            return L10n.t("survival.modeRun", locale: locale, namespace: "game")
        }
        if stage.survivalUsesCompositePhrasePattern {
            return L10n.t("survival.modeComposite", locale: locale, namespace: "game")
        }
        switch stage.stageType {
        case .progression:
            return L10n.t("survival.modeProgression", locale: locale, namespace: "game")
        case .phrases:
            return L10n.t("survival.modePhrases", locale: locale, namespace: "game")
        case .random:
            return L10n.t("survival.modeRandom", locale: locale, namespace: "game")
        }
    }

    /// 詳細パネルのクリア条件がボス表記になるか（ブロック末尾 or Phrases 途中複合）。
    private func isBossStage(_ stage: SurvivalStageDefinition) -> Bool {
        if stage.playMode == .codeRun { return false }
        return SurvivalBossEngine.isBlockLastStage(stageNumber: stage.stageNumber, in: stage.mapCategory)
            || stage.isPhraseMapCompositeStage
    }
}

/// 共通プログレスバー
struct ProgressBar: View {
    let value: Double
    let colors: [Color]
    let glow: Bool

    var body: some View {
        GeometryReader { geo in
            ZStack(alignment: .leading) {
                RoundedRectangle(cornerRadius: 999)
                    .fill(Color.white.opacity(0.05))
                RoundedRectangle(cornerRadius: 999)
                    .fill(
                        LinearGradient(
                            colors: colors,
                            startPoint: .leading,
                            endPoint: .trailing
                        )
                    )
                    .frame(width: max(0, min(1, value)) * geo.size.width)
                    .shadow(
                        color: glow ? colors.last?.opacity(0.6) ?? .clear : .clear,
                        radius: glow ? 5 : 0
                    )
            }
        }
    }
}
