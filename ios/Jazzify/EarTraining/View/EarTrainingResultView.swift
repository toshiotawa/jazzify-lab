import SwiftUI

/// ロビー / 結果モーダル。Web `drawLobbyOverlay` と等価のレイアウトで表示する。
struct EarTrainingResultView<Host: EarTrainingLobbyPresentable>: View {
    @ObservedObject var host: Host
    var showsMode = true
    @State private var voicePreparing = false

    var body: some View {
        if host.showLobbyControls {
            ZStack {
                Color.black.opacity(0.55).ignoresSafeArea()
                GeometryReader { proxy in
                    let isCompactLandscape = proxy.size.width > proxy.size.height && proxy.size.height < 450
                    if isCompactLandscape {
                        compactLandscapeCard(availableWidth: proxy.size.width, availableHeight: proxy.size.height)
                            .padding(.horizontal, 20)
                            .padding(.vertical, 12)
                            .frame(width: proxy.size.width, height: proxy.size.height, alignment: .center)
                    } else {
                        ScrollView(.vertical, showsIndicators: false) {
                            regularCard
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
            .qaAccessibilityContainer("qa.earTrainingResultOverlay")
            #endif
        }
    }

    private func compactLandscapeCard(availableWidth: CGFloat, availableHeight: CGFloat) -> some View {
        let columnMaxHeight = max(120, availableHeight - 64)
        return HStack(alignment: .center, spacing: 20) {
            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 10) {
                    titleLine
                    rulesView
                    rankLineView
                    gameOverStatusView
                }
                .frame(maxWidth: .infinity, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(maxWidth: .infinity, maxHeight: columnMaxHeight)

            ScrollView(.vertical, showsIndicators: false) {
                VStack(spacing: 10) {
                    if showsMode { practiceToggle }
                    practiceDescriptionView
                    if host.gameState == .idle {
                        GameStartInputSection(
                            isEnglishCopy: host.isEnglishCopy,
                            onVoicePreparingChange: { voicePreparing = $0 }
                        )
                    }
                    startButton
                    backButton
                    lessonProgressView
                }
                .frame(maxWidth: .infinity, alignment: .center)
            }
            .resultOverlayScrollEdgeEffectHidden()
            .frame(width: min(230, max(180, availableWidth * 0.36)))
            .frame(maxHeight: columnMaxHeight)
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding(20)
        .frame(maxWidth: max(0, min(availableWidth - 40, 560)))
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(Color(hex: "0f172a").opacity(0.88))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
    }

    private var regularCard: some View {
        VStack(spacing: 14) {
            titleLine
            rulesView
            rankLineView
            gameOverStatusView
            if showsMode { practiceToggle }
            practiceDescriptionView
            if host.gameState == .idle {
                GameStartInputSection(
                    isEnglishCopy: host.isEnglishCopy,
                    onVoicePreparingChange: { voicePreparing = $0 }
                )
            }
            startButton
            backButton
            lessonProgressView
        }
        .padding(24)
        .frame(maxWidth: 360)
        .background(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .fill(Color(hex: "0f172a").opacity(0.88))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 18, style: .continuous)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
    }

    @ViewBuilder
    private var rulesView: some View {
        if let rules = host.quizRulesLine?.trimmingCharacters(in: .whitespacesAndNewlines), !rules.isEmpty {
            Text(rules)
                .font(.jazzifySystem(size: 15, weight: .semibold))
                .foregroundColor(.white.opacity(0.88))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    @ViewBuilder
    private var rankLineView: some View {
        if let rankLine = host.resultRankLine {
            Text(rankLine)
                .font(.jazzifySystem(size: 16, weight: .heavy))
                .foregroundColor(rankColor)
        }
    }

    @ViewBuilder
    private var gameOverStatusView: some View {
        if host.gameState == .gameOver {
            Text(host.statusText)
                .font(.jazzifySystem(size: 14, weight: .semibold))
                .foregroundColor(.white.opacity(0.86))
                .multilineTextAlignment(.center)
        }
    }

    @ViewBuilder
    private var practiceDescriptionView: some View {
        if host.practiceMode, let description = host.lobbyPracticeModeDescription {
            Text(description)
                .font(.jazzifySystem(size: 13, weight: .medium))
                .foregroundColor(.white.opacity(0.75))
                .multilineTextAlignment(.center)
                .fixedSize(horizontal: false, vertical: true)
        }
    }

    private var startButton: some View {
        Button(action: { host.startBattle() }) {
            Text(host.startButtonLabel)
                .font(.jazzifySystem(size: 17, weight: .heavy))
                .foregroundColor(Color(hex: "0f172a"))
                .padding(.horizontal, 28)
                .padding(.vertical, 12)
                .background(Color(hex: "facc15"))
                .clipShape(Capsule())
        }
        .disabled(host.startButtonDisabled || voicePreparing)
        .opacity(host.startButtonDisabled || voicePreparing ? 0.55 : 1)
    }

    private var backButton: some View {
        Button(action: { host.handleBack() }) {
            Text(host.hudLabels.lobbyBack)
                .font(.jazzifySystem(size: 13, weight: .semibold))
                .foregroundColor(.white.opacity(0.85))
                .padding(.horizontal, 16)
                .padding(.vertical, 8)
                .overlay(
                    Capsule().stroke(Color.white.opacity(0.5), lineWidth: 1)
                )
        }
    }

    @ViewBuilder
    private var lessonProgressView: some View {
        if let progressText = host.lessonProgressText {
            HStack(spacing: 4) {
                if host.lessonProgressStatus == .saving {
                    ProgressView()
                        .progressViewStyle(.circular)
                        .scaleEffect(0.6)
                        .tint(.white)
                }
                Text(progressText)
                    .font(.jazzifySystem(size: 11, weight: .semibold))
                    .foregroundColor(.white.opacity(0.85))
            }
        }
    }

    private var titleLine: some View {
        let text: String
        switch host.resultState {
        case .win: text = host.hudLabels.resultWin
        case .lose: text = host.hudLabels.resultLose
        case .timeOver: text = host.hudLabels.resultTimeOver
        case nil: text = host.stageTitleForLobby
        }
        return Text(text)
            .font(.jazzifySystem(size: 22, weight: .heavy))
            .foregroundColor(.white)
    }

    private var rankColor: Color {
        switch host.lastRank {
        case .perfect: return Color(hex: "fde68a")
        case .great: return Color(hex: "bfdbfe")
        case .good: return Color(hex: "bbf7d0")
        case .fail: return Color(hex: "fca5a5")
        case nil: return .white
        }
    }

    private var practiceToggle: some View {
        Picker(L10n.t("earTraining.modeWord", locale: L10n.resolveFallbackLocale(isEnglishCopy: host.isEnglishCopy), namespace: "game"), selection: practiceBinding) {
            Text(host.lobbyNonPracticeModeLabel).tag(false)
            Text(host.lobbyPracticeModeLabel).tag(true)
        }
        .pickerStyle(.segmented)
        .frame(maxWidth: 220)
        .disabled(!host.canChangePracticeMode)
    }

    private var practiceBinding: Binding<Bool> {
        Binding(
            get: { host.practiceMode },
            set: { host.setPracticeMode($0) }
        )
    }
}
