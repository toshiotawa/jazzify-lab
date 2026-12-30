import SwiftUI

/// クリア / ゲームオーバー モーダル。
///
/// 表示項目:
/// - ステージ名 (日本語/英語)
/// - 結果タイトル (クリア / HINT クリア / ゲームオーバー)
/// - 撃破数 (通常ステージのみ) / 生存時間 / HP
/// - HINT モード時は「クリア記録に反映されない」旨の注記
///
/// アクションボタンはクリア / ゲームオーバーのいずれでも共通で
/// [リトライ] + [マップに戻る] の 2 つのみを表示する。
/// (ヒント切り替えや次ステージ遷移はマップ画面側で行う想定)
struct SurvivalGameResultView: View {
    let isCleared: Bool
    let stage: SurvivalStageDefinition
    let enemiesDefeated: Int
    var enemiesDefeatedQuota: Int?
    var enemiesDefeatedLabel: String?
    let elapsedSeconds: Int
    let playerHp: Int
    let playerMaxHp: Int
    let hintMode: Bool
    let isBossStage: Bool
    let locale: AppLocale
    let clearReportInFlight: Bool
    let clearReportError: String?
    /// デモプレイ中は「タイトルに戻る」表記にする。
    var isDemo: Bool = false
    /// 「リトライ」: 同ステージ・同 hintMode で再起動する。
    let onRetry: () -> Void
    /// 「マップに戻る」(または「タイトルに戻る"): ゲーム画面を閉じる。
    let onExit: () -> Void

    var body: some View {
        VStack(spacing: 20) {
            header

            VStack(spacing: 8) {
                resultRow(label: L10n.t("survival.stageLabel", locale: locale, namespace: "game"), value: stage.localizedName(locale))
                // ボス戦は 1 体撃破なので撃破数表示を省略する
                if !isBossStage {
                    let quota = enemiesDefeatedQuota ?? stage.stageKillQuota
                    let label = enemiesDefeatedLabel ?? (L10n.t("survival.enemiesDefeated", locale: locale, namespace: "game"))
                    resultRow(label: label, value: "\(enemiesDefeated) / \(quota)")
                }
                resultRow(label: L10n.t("survival.survivalTime", locale: locale, namespace: "game"), value: timeLabel)
                resultRow(label: "HP", value: "\(playerHp) / \(playerMaxHp)")
            }

            if hintMode {
                Text(L10n.t("survival.hintNoRecord", locale: locale, namespace: "game"))
                    .font(.caption)
                    .foregroundStyle(.yellow)
                    .multilineTextAlignment(.center)
            } else if isCleared {
                saveStatusView
            }

            actionButtons
        }
        .padding(24)
        .background(
            RoundedRectangle(cornerRadius: 16)
                .fill(Color(red: 0.08, green: 0.06, blue: 0.12))
                .overlay(
                    RoundedRectangle(cornerRadius: 16)
                        .stroke(isCleared ? Color.yellow.opacity(0.7) : Color.red.opacity(0.7), lineWidth: 2)
                )
        )
        .padding(32)
    }

    // MARK: - Header

    private var header: some View {
        VStack(spacing: 6) {
            Image(systemName: isCleared ? "trophy.fill" : "xmark.octagon.fill")
                .font(.jazzifySystem(size: 36))
                .foregroundStyle(headerIconColor)
            Text(title)
                .font(.title.bold())
                .foregroundStyle(.white)
        }
    }

    private var headerIconColor: Color {
        if isCleared {
            // HINT クリアは黄色系で警告ニュアンスを残す
            return hintMode ? Color.yellow : Color.green
        }
        return Color.red
    }

    private var title: String {
        if isCleared {
            return L10n.t("fantasy.stageClearTitle", locale: locale, namespace: "game")
        }
        return L10n.t("survival.gameOverTitle", locale: locale, namespace: "game")
    }

    // MARK: - Save status

    @ViewBuilder
    private var saveStatusView: some View {
        if clearReportInFlight {
            HStack(spacing: 8) {
                ProgressView().tint(.white)
                Text(L10n.t("controls.saving", locale: locale, namespace: "game"))
                    .font(.caption)
                    .foregroundStyle(.white)
            }
        } else if let error = clearReportError {
            Text(error)
                .font(.caption)
                .foregroundStyle(.red)
                .multilineTextAlignment(.center)
        } else {
            Text(L10n.t("survival.clearSaved", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.green)
        }
    }

    // MARK: - Action buttons

    @ViewBuilder
    private var actionButtons: some View {
        VStack(spacing: 10) {
            primaryButton(
                label: L10n.t("survival.retryBtn", locale: locale, namespace: "game"),
                background: isCleared ? Color.green : Color.red,
                action: onRetry
            )

            secondaryButton(
                label: exitLabel,
                action: onExit
            )
        }
    }

    private func primaryButton(
        label: String,
        background: Color,
        textColor: Color = .white,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Text(label)
                .font(.headline)
                .foregroundStyle(textColor)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(background)
                .cornerRadius(10)
        }
    }

    private func secondaryButton(
        label: String,
        action: @escaping () -> Void
    ) -> some View {
        Button(action: action) {
            Text(label)
                .font(.headline)
                .foregroundStyle(.purple)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 12)
                .background(Color.white)
                .cornerRadius(10)
        }
    }

    // MARK: - Helpers

    /// デモ中はマップ画面へ戻れないため、タイトル画面への遷移として表示する。
    private var exitLabel: String {
        if isDemo {
            return L10n.t("survival.backToTitle", locale: locale, namespace: "game")
        }
        return L10n.t("survival.backToMap", locale: locale, namespace: "game")
    }

    private var timeLabel: String {
        String(format: "%02d:%02d", elapsedSeconds / 60, elapsedSeconds % 60)
    }

    private func resultRow(label: String, value: String) -> some View {
        HStack {
            Text(label)
                .font(.caption)
                .foregroundStyle(.white.opacity(0.7))
            Spacer()
            Text(value)
                .font(.caption.bold())
                .foregroundStyle(.white)
        }
    }
}
