import SwiftUI

enum SurvivalRunPrepVariant: Equatable {
    case lesson
    case map
    case balloonRush
}

private enum SurvivalRunPrepSheetLayout {
    static let navigationBarHeight: CGFloat = 56
    static let fallbackSheetHeight: CGFloat = 520
    static let minimumSheetHeight: CGFloat = 420
    static let maximumSheetHeightRatio: CGFloat = 0.92
}

private struct SurvivalRunPrepContentHeightKey: PreferenceKey {
    static var defaultValue: CGFloat = 0

    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) {
        value = max(value, nextValue())
    }
}

/// ステージ開始前の本番 / 練習（HINT）選択。Web 版 `SurvivalRunPrepModal` 相当。
struct SurvivalRunPrepSheet: View {
    let stage: SurvivalStageDefinition
    let locale: AppLocale
    let variant: SurvivalRunPrepVariant
    let initialHintMode: Bool
    let initialAutoRun: Bool
    let lessonRuntime: ResolvedSurvivalLessonRuntime?
    let onCancel: () -> Void
    let onConfirm: (Bool, Bool) -> Void
    private let balloonStage: BalloonRushStageDefinition?

    @State private var hintDraft: Bool
    @State private var autoRunDraft: Bool
    @State private var sheetHeight: CGFloat = SurvivalRunPrepSheetLayout.fallbackSheetHeight

    private var isEnglishCopy: Bool { locale != .ja }

    init(
        stage: SurvivalStageDefinition,
        locale: AppLocale,
        variant: SurvivalRunPrepVariant = .map,
        initialHintMode: Bool,
        initialAutoRun: Bool = false,
        lessonRuntime: ResolvedSurvivalLessonRuntime? = nil,
        onCancel: @escaping () -> Void,
        onConfirm: @escaping (Bool, Bool) -> Void
    ) {
        self.stage = stage
        self.locale = locale
        self.variant = variant
        self.initialHintMode = initialHintMode
        self.initialAutoRun = initialAutoRun
        self.lessonRuntime = lessonRuntime
        self.onCancel = onCancel
        self.onConfirm = onConfirm
        self.balloonStage = nil
        _hintDraft = State(initialValue: initialHintMode)
        _autoRunDraft = State(initialValue: initialAutoRun)
    }

    init(
        balloonStage: BalloonRushStageDefinition,
        locale: AppLocale,
        initialHintMode: Bool,
        onCancel: @escaping () -> Void,
        onConfirm: @escaping (Bool, Bool) -> Void
    ) {
        self.stage = BalloonRushSurvivalBridge.presentationStage(from: balloonStage)
        self.locale = locale
        self.variant = .balloonRush
        self.initialHintMode = initialHintMode
        self.initialAutoRun = false
        self.lessonRuntime = nil
        self.onCancel = onCancel
        self.onConfirm = onConfirm
        self.balloonStage = balloonStage
        _hintDraft = State(initialValue: initialHintMode)
        _autoRunDraft = State(initialValue: false)
    }

    var body: some View {
        NavigationStack {
            VStack(alignment: .leading, spacing: 20) {
                VStack(alignment: .leading, spacing: 8) {
                    infoRow(
                        label: L10n.t("defense.stageLabel", locale: locale, namespace: "game"),
                        value: balloonStage?.localizedTitle(locale) ?? stage.localizedName(locale)
                    )
                    infoRow(
                        label: L10n.t("survival.modeLabel", locale: locale, namespace: "game"),
                        value: balloonStage?.runPrepModeLabel(locale: locale)
                            ?? stage.runPrepModeLabel(locale: locale)
                    )
                    if balloonStage == nil {
                        infoRow(
                            label: L10n.t("survival.encounterLabel", locale: locale, namespace: "game"),
                            value: stage.runPrepEncounterLabel(locale: locale)
                        )
                    }
                    Text(clearSummaryText)
                        .font(.caption)
                        .foregroundStyle(.gray)
                        .fixedSize(horizontal: false, vertical: true)
                    if isCompositeLocked {
                        Text(L10n.t("survival.bossOnlyHint", locale: locale, namespace: "game"))
                            .font(.caption2)
                            .foregroundStyle(Color(hex: "fde68a"))
                            .padding(10)
                            .frame(maxWidth: .infinity, alignment: .leading)
                            .background(Color(hex: "451a03").opacity(0.35))
                            .clipShape(RoundedRectangle(cornerRadius: 8))
                    }
                }

                if !isCompositeLocked {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(L10n.t("fantasy.runMode", locale: locale, namespace: "game"))
                            .font(.subheadline.bold())
                            .foregroundStyle(Color(hex: "fde68a"))

                        runModeRow(
                            title: L10n.t("controls.performance", locale: locale, namespace: "game"),
                            selected: !hintDraft
                        ) {
                            hintDraft = false
                        }

                        runModeRow(
                            title: L10n.t("survival.practiceHintLabel", locale: locale, namespace: "game"),
                            selected: hintDraft
                        ) {
                            hintDraft = true
                        }
                    }
                }

                if showCodeRunControl {
                    VStack(alignment: .leading, spacing: 10) {
                        Text(L10n.t("survival.characterControl", locale: locale, namespace: "game"))
                            .font(.subheadline.bold())
                            .foregroundStyle(Color(hex: "67e8f9"))

                        runModeRow(
                            title: L10n.t("survival.manual", locale: locale, namespace: "game"),
                            selected: !autoRunDraft
                        ) {
                            autoRunDraft = false
                        }

                        runModeRow(
                            title: L10n.t("survival.auto", locale: locale, namespace: "game"),
                            selected: autoRunDraft
                        ) {
                            autoRunDraft = true
                        }
                    }
                }

                startButton
            }
            .padding(20)
            .background {
                GeometryReader { proxy in
                    Color.clear.preference(
                        key: SurvivalRunPrepContentHeightKey.self,
                        value: proxy.size.height
                    )
                }
            }
            .onPreferenceChange(SurvivalRunPrepContentHeightKey.self) { contentHeight in
                guard contentHeight > 0 else { return }
                let maximumHeight = UIScreen.main.bounds.height * SurvivalRunPrepSheetLayout.maximumSheetHeightRatio
                let fittedHeight = contentHeight + SurvivalRunPrepSheetLayout.navigationBarHeight
                sheetHeight = min(
                    max(fittedHeight, SurvivalRunPrepSheetLayout.minimumSheetHeight),
                    maximumHeight
                )
            }
            .background(Color(hex: "0a0610").ignoresSafeArea())
            .navigationTitle(navigationTitleText)
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(L10n.t("controls.back", locale: locale, namespace: "game")) {
                        onCancel()
                    }
                    .foregroundStyle(.gray)
                }
            }
            .toolbarColorScheme(.dark, for: .navigationBar)
        }
        .presentationDetents([.height(sheetHeight)])
        .presentationDragIndicator(.visible)
        .preferredColorScheme(.dark)
    }

    private var isCompositeLocked: Bool {
        stage.playMode != .codeRun
            && (stage.survivalUsesCompositePhrasePattern || stage.blockKey.rawValue == "lesson_composite")
    }

    private var showCodeRunControl: Bool {
        stage.playMode == .codeRun && variant == .lesson
    }

    private var clearSummaryText: String {
        if let br = balloonStage {
            return br.runPrepClearSummary(locale: locale)
        }
        if stage.playMode == .codeRun {
            if variant == .lesson {
                return L10n.t("survival.goalReachReal", locale: locale, namespace: "game")
            }
            return L10n.t("survival.goalReachHint", locale: locale, namespace: "game")
        }

        let limit = Int(lessonRuntime?.timeLimitSec ?? SurvivalConstants.stageTimeLimitSec)
        let killQuota = lessonRuntime?.killQuota ?? stage.stageKillQuota
        let isBossEncounter = stage.survivalUsesCompositePhrasePattern
            || stage.blockKey.rawValue == "lesson_composite"
            || SurvivalBossEngine.isBlockLastStage(stageNumber: stage.stageNumber, in: stage.mapCategory)
        if isBossEncounter {
            return L10n.t("survival.goalBoss", locale: locale, namespace: "game")
        }
        if variant == .lesson {
            return L10n.t("survival.goalSurviveReal", locale: locale, namespace: "game", params: ["sec": String(limit), "kills": String(killQuota)])
        }
        return L10n.t("survival.goalSurviveHint", locale: locale, namespace: "game", params: ["sec": String(limit), "kills": String(killQuota)])
    }

    private var navigationTitleText: String {
        switch variant {
        case .balloonRush:
            return L10n.t("survival.startBalloon", locale: locale, namespace: "game")
        case .lesson:
            if stage.playMode == .codeRun {
                return L10n.t("survival.startCodeRun", locale: locale, namespace: "game")
            }
            return L10n.t("survival.startTask", locale: locale, namespace: "game")
        case .map:
            return L10n.t("survival.startStage", locale: locale, namespace: "game")
        }
    }

    private var startButton: some View {
        Button {
            onConfirm(isCompositeLocked ? false : hintDraft, showCodeRunControl ? autoRunDraft : false)
        } label: {
            Text(L10n.t("play.start", locale: locale, namespace: "game"))
                .font(.headline)
                .foregroundStyle(.black)
                .frame(maxWidth: .infinity)
                .padding(.vertical, 14)
                .background(Color(hex: "f59e0b"))
                .cornerRadius(12)
        }
        .buttonStyle(.plain)
    }

    private func infoRow(label: String, value: String) -> some View {
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Text("\(label):")
                .font(.subheadline)
                .foregroundStyle(.gray)
            Text(value)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.white)
        }
    }

    private func runModeRow(title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 10) {
                Image(systemName: selected ? "largecircle.fill.circle" : "circle")
                    .foregroundStyle(selected ? Color(hex: "f59e0b") : .gray)
                Text(title)
                    .font(.subheadline)
                    .foregroundStyle(.white)
                Spacer(minLength: 0)
            }
            .padding(12)
            .background(Color.white.opacity(0.06))
            .overlay(
                RoundedRectangle(cornerRadius: 10)
                    .stroke(selected ? Color(hex: "f59e0b").opacity(0.5) : Color.white.opacity(0.1), lineWidth: 1)
            )
            .clipShape(RoundedRectangle(cornerRadius: 10))
        }
        .buttonStyle(.plain)
    }
}
