import SwiftUI

@MainActor
final class SurvivalTutorialContainer: ObservableObject {
    enum Gate {
        case loading
        case readyV2
        case readyV3(SurvivalTutorialScriptPayloadV3)
        case failed
    }

    @Published private(set) var gate: Gate = .loading
    @Published private(set) var stageDefinition: SurvivalStageDefinition = OnboardingChords.stageDefinition
    private(set) var interpreter: TutorialScriptInterpreter?

    let scriptId: String
    let locale: AppLocale

    init(scriptId: String, locale: AppLocale) {
        self.scriptId = scriptId
        self.locale = locale
    }

    func loadIfNeeded() async {
        guard case .loading = gate else { return }
        guard let loaded = await TutorialScriptService.fetchTutorialPayload(scriptId: scriptId) else {
            gate = .failed
            return
        }
        switch loaded {
        case let .interpretedV3(payload):
            interpreter = nil
            gate = .readyV3(payload)
        case let .interpretedV2(payload):
            stageDefinition = TutorialStageBuilder.buildStageDefinition(from: payload)
            interpreter = TutorialScriptInterpreter(locale: locale, payload: payload)
            gate = .readyV2
        }
    }

    func attach(session: SurvivalGameSession, controller: SurvivalScenarioController, onFinish: @escaping () -> Void) {
        interpreter?.attach(session: session, controller: controller, onFinish: onFinish)
    }

    func cancel() {
        interpreter?.cancel()
    }
}

/// DB 駆動サバイバルチュートリアル（レッスン課題 / オンボーディング共通）。
struct SurvivalTutorialView: View {
    let scriptId: String
    let locale: AppLocale
    let showSkip: Bool
    var lessonId: UUID?
    var lessonSongId: UUID?
    let onClose: () -> Void
    var onComplete: (() async -> Void)?

    @EnvironmentObject private var appState: AppState

    @StateObject private var container: SurvivalTutorialContainer
    @StateObject private var scenarioController = SurvivalScenarioController()
    @StateObject private var bgm = OnboardingBgmController()
    @State private var fadeOpacity: Double = 0
    @State private var assignmentStartRecorded = false

    init(
        scriptId: String,
        locale: AppLocale,
        showSkip: Bool = true,
        lessonId: UUID? = nil,
        lessonSongId: UUID? = nil,
        onClose: @escaping () -> Void,
        onComplete: (() async -> Void)? = nil
    ) {
        self.scriptId = scriptId
        self.locale = locale
        self.showSkip = showSkip
        self.lessonId = lessonId
        self.lessonSongId = lessonSongId
        self.onClose = onClose
        self.onComplete = onComplete
        _container = StateObject(wrappedValue: SurvivalTutorialContainer(scriptId: scriptId, locale: locale))
    }

    private var isJa: Bool { locale == .ja }

    var body: some View {
        Group {
            switch container.gate {
            case .loading:
                ProgressView(L10n.t("tutorial.loading", locale: locale, namespace: "game"))
            case .failed:
                VStack(spacing: 16) {
                    Text(L10n.t("tutorial.unavailableLesson", locale: locale, namespace: "game"))
                        .font(.headline)
                        .multilineTextAlignment(.center)
                    Button(L10n.t("tutorial.back", locale: locale, namespace: "game")) { onClose() }
                }
                .padding()
            case .readyV3(let scriptV3):
                SurvivalTutorialV3LessonView(
                    script: scriptV3,
                    locale: locale,
                    showSkip: showSkip,
                    onClose: onClose,
                    onComplete: onComplete
                )
            case .readyV2:
                if let interpreter = container.interpreter {
                    SurvivalTutorialReadyView(
                        interpreter: interpreter,
                        container: container,
                        scenarioController: scenarioController,
                        bgm: bgm,
                        locale: locale,
                        isJa: isJa,
                        showSkip: showSkip,
                        fadeOpacity: $fadeOpacity,
                        onClose: onClose,
                        onComplete: onComplete
                    )
                }
            }
        }
        .task(id: scriptId) {
            await container.loadIfNeeded()
            switch container.gate {
            case .readyV2, .readyV3:
                recordAssignmentStartIfNeeded()
            default:
                break
            }
        }
    }

    private func recordAssignmentStartIfNeeded() {
        guard !assignmentStartRecorded,
              let lessonId,
              let lessonSongId,
              let userId = appState.profile?.id else {
            return
        }
        assignmentStartRecorded = true
        AnalyticsTracker.trackAssignmentStart(
            userId: userId,
            lessonId: lessonId,
            lessonSongId: lessonSongId,
            isPractice: false
        )
    }
}

private struct SurvivalTutorialReadyView: View {
    @ObservedObject var interpreter: TutorialScriptInterpreter
    @ObservedObject var container: SurvivalTutorialContainer
    @ObservedObject var scenarioController: SurvivalScenarioController
    @ObservedObject var bgm: OnboardingBgmController

    let locale: AppLocale
    let isJa: Bool
    let showSkip: Bool
    @Binding var fadeOpacity: Double
    let onClose: () -> Void
    let onComplete: (() async -> Void)?

    var body: some View {
        ZStack {
            SurvivalGameView(
                stage: container.stageDefinition,
                hintMode: true,
                characterId: "fai",
                locale: locale,
                onClose: onClose,
                isDemo: true,
                configOverride: OnboardingChords.stageConfig,
                scenarioOverrides: OnboardingBootstrap.initial,
                scenarioController: scenarioController,
                onSessionReady: { session in
                    container.attach(session: session, controller: scenarioController, onFinish: {
                        Task {
                            await onComplete?()
                            await MainActor.run {
                                withAnimation(.easeInOut(duration: 0.55)) { fadeOpacity = 1 }
                            }
                            try? await Task.sleep(nanoseconds: 550_000_000)
                            await MainActor.run { onClose() }
                        }
                    })
                }
            )

            OnboardingCharacterDialogView(text: interpreter.characterText)
            OnboardingNarrationCaptionView(text: interpreter.narrationText)
            Group {
                if let line = interpreter.connectedDeviceLine {
                    OnboardingDeviceConnectedBannerView(line: line)
                }
            }
            Group {
                if interpreter.showPillarCard,
                   let cap = interpreter.pillarCaption,
                   let sym = interpreter.pillarSystemImage {
                    OnboardingPillarCardView(
                        caption: cap,
                        systemImage: sym,
                        imageAssetName: interpreter.pillarImageAsset
                    )
                }
            }
            Group {
                if interpreter.showCta {
                    OnboardingCtaView(
                        isJa: isJa,
                        buttonTitle: SurvivalTutorialV3Scenario.demoPlayCtaLabel(isEnglish: locale != .ja)
                    ) {
                        interpreter.userFinishedCta()
                    }
                }
            }

            if showSkip {
                VStack {
                    HStack {
                        Spacer()
                        OnboardingSkipButton(isJa: isJa) {
                            interpreter.skipTapped()
                        }
                        .padding(.trailing, 16)
                        .padding(.top, 16)
                    }
                    Spacer()
                }
            }

            Color.black.opacity(fadeOpacity)
                .ignoresSafeArea()
                .allowsHitTesting(fadeOpacity > 0.1)
        }
        .onAppear { bgm.start() }
        .onDisappear {
            bgm.stop()
            container.cancel()
        }
    }
}
