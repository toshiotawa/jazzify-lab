import SwiftUI

/// 耳コピバトル ゲーム画面の上部 HUD。
/// - 上段：HP バー / 時間
/// - 中段：攻撃ゲージ / コードチップ / 解答スロット
struct EarTrainingHUDView: View {
    let hud: EarTrainingHudModel
    var horizontalPadding: CGFloat = 8
    var showsSlotsRow: Bool = true
    /// 右上の設定ギア／閉じるボタン（コードヴォイシング画面などで拡大可能）
    var rightControlIconPointSize: CGFloat = 13
    var rightControlCapsuleSize: CGFloat = 30
    var rightControlHitSize: CGFloat = 44
    /// `healthTimeRow` が右上コントロールと重ならないよう確保する trailing
    var healthRowTrailingReserve: CGFloat = 98
    let onSettings: () -> Void
    let onBack: () -> Void
    /// 設定ボタンの左に置く任意コントロール（ディフェンス速度ステッパーなど）
    var rightControlsLeading: AnyView? = nil
    /// 固定表示数（nil のときは幅から算出。Defense は 4）
    var chordChipVisibleCount: Int? = nil
    var timeBadgeSymbol: String = "clock.fill"

    private let chordChipWidth: CGFloat = 76
    private let phraseSlotGap: CGFloat = 5
    @State private var topInset: CGFloat = EarTrainingBattleStaffBandLayout.currentBattleHudTopInset()

    var body: some View {
        ZStack(alignment: .topTrailing) {
            VStack(spacing: 3) {
                if !hud.hidePlayerHpBar {
                    if rightControlsLeading != nil {
                        HStack(spacing: 8) {
                            healthTimeRow
                            rightControls
                        }
                    } else {
                        healthTimeRow
                            .padding(.trailing, healthRowTrailingReserve)
                    }
                }
                if !hud.hideEnemyAttackGauge {
                    attackGauge
                }
                if !hud.hideChordChips {
                    chordChips
                }
                if showsSlotsRow && !hud.hideSlotsRow {
                    slotsRow
                }
            }
            .padding(.horizontal, horizontalPadding)
            .padding(.top, 4)
            .padding(.bottom, 2)

            if (rightControlsLeading == nil || hud.hidePlayerHpBar)
                && (!hud.hideSettingsButton || !hud.hideBackButton || rightControlsLeading != nil) {
                rightControls
                    .padding(.top, 16)
                    .padding(.trailing, 14)
            }
        }
        .padding(.top, topInset)
        .onAppear {
            let resolved = EarTrainingBattleStaffBandLayout.currentBattleHudTopInset()
            if abs(resolved - topInset) > 0.5 {
                topInset = resolved
            }
        }
        .background(
            LinearGradient(
                colors: [
                    Color.black.opacity(0.58),
                    Color.black.opacity(0.22),
                    Color.black.opacity(0.0)
                ],
                startPoint: .top,
                endPoint: .bottom
            )
            .allowsHitTesting(false)
        )
    }

    private var healthTimeRow: some View {
        HStack(alignment: .center, spacing: 6) {
            hpPanel(
                current: hud.playerHp,
                max: hud.playerMaxHp,
                horizontalAlignment: .leading,
                frameAlignment: .leading,
                depleteFromLeading: true
            )

            if !hud.hideTimeLabel {
                timePill
                    .frame(minWidth: 64)
            }

            if hud.hideEnemyHpBar {
                Color.clear
                    .frame(maxWidth: .infinity)
                    .frame(height: 8)
                    .accessibilityHidden(true)
            } else {
                hpPanel(
                    current: hud.enemyHp,
                    max: hud.enemyMaxHp,
                    horizontalAlignment: .trailing,
                    frameAlignment: .trailing,
                    depleteFromLeading: false
                )
            }
        }
    }

    private var rightControls: some View {
        HStack(spacing: 4) {
            if let leading = rightControlsLeading {
                leading
            }
            if !hud.hideSettingsButton {
                iconButton(systemName: "gearshape.fill", label: hud.hudLabels.settings) {
                    onSettings()
                }
            }
            if !hud.hideBackButton {
                iconButton(systemName: "xmark", label: hud.hudLabels.backShort) {
                    onBack()
                }
            }
        }
    }

    private func hpPanel(
        current: Int,
        max: Int,
        horizontalAlignment: HorizontalAlignment,
        frameAlignment: Alignment,
        depleteFromLeading: Bool
    ) -> some View {
        VStack(alignment: horizontalAlignment, spacing: 2) {
            HpBar(currentHp: current, maxHp: max, depleteFromLeading: depleteFromLeading)
                .frame(height: 8)
        }
        .frame(maxWidth: .infinity, alignment: frameAlignment)
    }

    private var timePill: some View {
        let isInfinity = hud.practiceMode
        let isLow = hud.timeRemaining <= 10
        let textColor: Color
        if isInfinity {
            textColor = Color(hex: "67e8f9")
        } else if isLow {
            textColor = Color(hex: "fca5a5")
        } else {
            textColor = .white
        }
        return HStack(spacing: 4) {
            Image(systemName: timeBadgeSymbol)
                .font(.jazzifySystem(size: 9, weight: .bold))
                .foregroundColor(textColor.opacity(0.85))
            Text(hud.timeLabel)
                .font(.jazzifySystem(size: 12, weight: .heavy, design: .monospaced))
                .foregroundColor(textColor)
        }
        .padding(.horizontal, 7)
        .padding(.vertical, 4)
        .background(Color.black.opacity(0.55))
        .overlay(
            Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
        .clipShape(Capsule())
    }

    private func iconButton(systemName: String, label: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: systemName)
                .font(.jazzifySystem(size: rightControlIconPointSize, weight: .bold))
                .frame(width: rightControlCapsuleSize, height: rightControlCapsuleSize)
                .foregroundColor(.white)
                .background(Color.black.opacity(0.55))
                .overlay(
                    Capsule().stroke(Color.white.opacity(0.18), lineWidth: 1)
                )
                .clipShape(Capsule())
        }
        .accessibilityLabel(Text(label))
        .buttonStyle(.plain)
        .frame(width: rightControlHitSize, height: rightControlHitSize)
        .contentShape(Rectangle())
    }

    private struct ChordChipWindow {
        let firstVisibleIndex: Int
        let visibleCount: Int
    }

    private func resolveChordChipWindow(
        chips: [EarTrainingChordChip],
        availableWidth: CGFloat,
        activeIndex: Int
    ) -> ChordChipWindow {
        if let fixedCount = chordChipVisibleCount {
            let window = DefenseProgressionTimeline.resolveHudWindow(
                chipCount: chips.count,
                activeIndex: activeIndex,
                slotCount: fixedCount
            )
            return ChordChipWindow(
                firstVisibleIndex: window.firstVisibleIndex,
                visibleCount: window.visibleCount
            )
        }
        let visibleCount = max(1, min(chips.count, Int(floor(availableWidth / chordChipWidth))))
        let firstVisibleIndex = min(
            max(activeIndex - visibleCount + 1, 0),
            max(0, chips.count - visibleCount)
        )
        return ChordChipWindow(firstVisibleIndex: firstVisibleIndex, visibleCount: visibleCount)
    }

    private var chordChips: some View {
        let chips = hud.chordChips
        return Group {
            if chips.isEmpty {
                Color.clear.frame(height: 0)
            } else {
                GeometryReader { proxy in
                    let activeIndex = chips.firstIndex(where: { $0.active }) ?? 0
                    let window = resolveChordChipWindow(
                        chips: chips,
                        availableWidth: max(chordChipWidth, proxy.size.width),
                        activeIndex: activeIndex
                    )
                    let visibleChips = Array(
                        chips[window.firstVisibleIndex..<min(chips.count, window.firstVisibleIndex + window.visibleCount)]
                    )

                    HStack(spacing: 0) {
                        ForEach(visibleChips) { chip in
                            Text(chip.name)
                                .font(.jazzifySystem(size: 10, weight: .heavy))
                                .foregroundColor(chip.active ? Color(hex: "0f172a") : Color.white.opacity(0.92))
                                .frame(width: chordChipWidth - 5, height: 22)
                                .background(chip.active ? Color(hex: "facc15") : Color.black.opacity(0.58))
                                .overlay(
                                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                                        .stroke(chip.active ? Color(hex: "fef08a") : Color.white.opacity(0.14), lineWidth: 1)
                                )
                                .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                                .padding(.horizontal, 2)
                        }
                    }
                    .frame(maxWidth: .infinity, alignment: .center)
                }
                .frame(height: 24)
            }
        }
        .padding(.horizontal, 10)
    }

    @ViewBuilder
    private var slotsRow: some View {
        switch hud.slotRow {
        case let .melody(slots, revealed, currentIndex):
            melodySlots(slots: slots, revealed: revealed, currentIndex: currentIndex)
        case let .chordVoicing(slotCount, completed, _):
            chordVoicingCircleSlots(slotCount: slotCount, completed: completed)
        }
    }

    private func melodySlots(slots: [String], revealed: [String], currentIndex: Int) -> some View {
        let slotList = slots.isEmpty ? ["_"] : slots
        return GeometryReader { proxy in
            let availableWidth = max(30, proxy.size.width - 20)
            let slotBaseCount = min(max(9, slotList.count), 12)
            let slotSize = min(max((availableWidth - 20) / CGFloat(slotBaseCount), 28), 44)
            let totalSlotWidth = CGFloat(slotList.count) * slotSize + CGFloat(max(0, slotList.count - 1)) * phraseSlotGap
            let indicatorReserve: CGFloat = totalSlotWidth > availableWidth ? 28 : 0
            let visibleCount = max(1, min(slotList.count, Int(floor((availableWidth - indicatorReserve + phraseSlotGap) / (slotSize + phraseSlotGap)))))
            let focusedIndex = min(max(currentIndex, 0), max(0, slotList.count - 1))
            let firstVisibleIndex = min(
                max(focusedIndex - visibleCount / 2, 0),
                max(0, slotList.count - visibleCount)
            )
            let visibleSlots = Array(slotList.enumerated())[firstVisibleIndex..<min(slotList.count, firstVisibleIndex + visibleCount)]

            HStack(spacing: phraseSlotGap) {
                if firstVisibleIndex > 0 {
                    Text("‹")
                        .font(.jazzifySystem(size: 20, weight: .heavy))
                        .foregroundColor(Color(hex: "94a3b8"))
                        .frame(width: 8)
                }
                ForEach(Array(visibleSlots), id: \.offset) { index, name in
                    let revealedNote: String? = index < revealed.count ? revealed[index] : nil
                    let isActive = index == currentIndex && hud.gameState == .playingPhrase
                    let displayText = revealedNote ?? "_"
                    Text(displayText)
                        .font(.jazzifySystem(size: max(11, slotSize * 0.44), weight: .heavy, design: .monospaced))
                        .foregroundColor(isActive ? Color(hex: "ecfeff") : (revealedNote != nil ? Color(hex: "d1fae5") : Color(hex: "64748b")))
                        .frame(width: slotSize, height: slotSize)
                        .background(
                            isActive
                                ? Color(hex: "22d3ee").opacity(0.38)
                                : (revealedNote != nil ? Color(hex: "10b981").opacity(0.28) : Color.black.opacity(0.78))
                        )
                        .overlay(
                            RoundedRectangle(cornerRadius: 4, style: .continuous)
                                .stroke(isActive ? Color(hex: "a5f3fc").opacity(0.9) : Color.white.opacity(0.14), lineWidth: isActive ? 2 : 1)
                        )
                        .clipShape(RoundedRectangle(cornerRadius: 4, style: .continuous))
                        .accessibilityLabel(Text(revealedNote ?? name))
                }
                if firstVisibleIndex + visibleCount < slotList.count {
                    Text("›")
                        .font(.jazzifySystem(size: 20, weight: .heavy))
                        .foregroundColor(Color(hex: "94a3b8"))
                        .frame(width: 8)
                }
            }
            .frame(maxWidth: .infinity, alignment: .center)
        }
        .id(hud.phraseRunId)
        .frame(height: 32)
        .padding(.horizontal, 10)
    }

    private func chordVoicingCircleSlots(slotCount: Int, completed: [Bool]) -> some View {
        let count = max(1, slotCount)
        return GeometryReader { proxy in
            let availableWidth = max(40, proxy.size.width - 24)
            let raw = (availableWidth - CGFloat(max(0, count - 1)) * phraseSlotGap) / CGFloat(count)
            let slotSize = min(40, max(24, raw))
            HStack(spacing: phraseSlotGap) {
                ForEach(0..<count, id: \.self) { index in
                    let done = index < completed.count ? completed[index] : false
                    ZStack {
                        Circle()
                            .stroke(
                                done ? Color.green : Color.white.opacity(0.45),
                                lineWidth: 3
                            )
                            .frame(width: slotSize - 4, height: slotSize - 4)
                        if done {
                            Image(systemName: "checkmark")
                                .font(.jazzifySystem(size: slotSize * 0.38, weight: .bold))
                                .foregroundStyle(.green)
                        }
                    }
                    .frame(width: slotSize, height: slotSize)
                }
            }
            .frame(maxWidth: .infinity, alignment: .center)
        }
        .id(hud.phraseRunId)
        .frame(height: 36)
        .padding(.horizontal, 10)
    }

    private var attackGauge: some View {
        let percent = hud.enemyAttackGaugePercent
        let labelColor = percent >= 0.92 ? Color(hex: "fecaca") : Color(hex: "fda4af")
        return HStack(alignment: .center, spacing: 8) {
            Text("ATTACK")
                .font(.jazzifySystem(size: 10, weight: .heavy))
                .foregroundColor(labelColor)
                .frame(width: 52, alignment: .leading)
            GeometryReader { proxy in
                ZStack(alignment: .leading) {
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .fill(Color.white.opacity(0.14))
                    RoundedRectangle(cornerRadius: 4, style: .continuous)
                        .stroke(Color(hex: "fb7185").opacity(0.78), lineWidth: 1)
                    RoundedRectangle(cornerRadius: 3, style: .continuous)
                        .fill(Color(hex: "fb7185"))
                        .frame(width: max(0, proxy.size.width - 4) * CGFloat(max(0, min(1, percent))))
                        .padding(.leading, 2)
                        .padding(.vertical, 2)
                }
            }
            .frame(height: 10)
        }
        .frame(height: 14)
        .padding(.horizontal, 14)
    }
}

private struct HpBar: View {
    let currentHp: Int
    let maxHp: Int
    /// true のときダメージで左側から欠け、残り HP は右に寄せて表示する。
    var depleteFromLeading: Bool = false

    var body: some View {
        GeometryReader { proxy in
            let total = max(1, CGFloat(maxHp))
            let current = max(0, min(CGFloat(currentHp), total))
            let percent = current / total
            ZStack(alignment: depleteFromLeading ? .trailing : .leading) {
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .fill(Color.white.opacity(0.14))
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .fill(barColor(percent: percent))
                    .frame(width: proxy.size.width * percent)
            }
            .overlay(
                RoundedRectangle(cornerRadius: 4, style: .continuous)
                    .stroke(Color.white.opacity(0.2), lineWidth: 1)
            )
        }
    }

    private func barColor(percent: CGFloat) -> Color {
        if percent > 0.6 {
            return Color(hex: "4ade80")
        }
        if percent > 0.3 {
            return Color(hex: "facc15")
        }
        return Color(hex: "f87171")
    }
}
