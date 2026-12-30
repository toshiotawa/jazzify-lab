import Combine
import QuartzCore
import SpriteKit
import SwiftUI
import UIKit

/// サバイバル ゲーム画面のルート (fullScreenCover から表示されるネイティブ版)。
/// - SpriteKit ゲーム世界 + SwiftUI オーバーレイ (HUD / スロット / スティック / 鍵盤)
/// - `SurvivalGameSession` がゲームループ・入力バッファ・UI 公開を束ねる
struct SurvivalGameView: View {
    let stage: SurvivalStageDefinition
    let characterId: String
    let locale: AppLocale
    let onClose: () -> Void
    var isDemo: Bool = false
    var configOverride: SurvivalStageConfig? = nil
    var scenarioOverrides: SurvivalScenarioOverrides = .init()
    var scenarioController: SurvivalScenarioController? = nil
    var inlinePhraseDefinition: SurvivalPhraseDefinition? = nil
    var inlineCompositePhrases: [SurvivalPhraseDefinition]? = nil
    var lessonRuntime: ResolvedSurvivalLessonRuntime? = nil
    var productionHintModes: ResolvedProductionHintModes? = nil
    var randomChordOverrides: [String: SurvivalResolvedChord] = [:]
    var lessonContext: SurvivalLessonContext? = nil
    /// チュートリアル等: ステージ intro より優先するジャ爺吹き出し。
    var externalJajiiBubbleText: String = ""
    /// チュートリアル等: ステージ intro より優先するファイ吹き出し。
    var externalPlayerBubbleText: String = ""
    var onSessionReady: ((SurvivalGameSession) -> Void)? = nil
    var playMapNodeId: UUID? = nil
    var playMapMode: PlayMapMode? = nil
    var rankThresholds: [CodeRunRankThreshold] = CodeRunRankCalculator.defaultThresholds
    var onPlayMapCleared: ((Double) -> Void)? = nil
    var onPlayMapNextNode: (() -> Void)? = nil

    @EnvironmentObject private var appState: AppState

    init(
        stage: SurvivalStageDefinition,
        hintMode: Bool,
        autoRun: Bool = false,
        characterId: String,
        locale: AppLocale,
        onClose: @escaping () -> Void,
        isDemo: Bool = false,
        configOverride: SurvivalStageConfig? = nil,
        scenarioOverrides: SurvivalScenarioOverrides = .init(),
        scenarioController: SurvivalScenarioController? = nil,
        inlinePhraseDefinition: SurvivalPhraseDefinition? = nil,
        inlineCompositePhrases: [SurvivalPhraseDefinition]? = nil,
        lessonRuntime: ResolvedSurvivalLessonRuntime? = nil,
        productionHintModes: ResolvedProductionHintModes? = nil,
        randomChordOverrides: [String: SurvivalResolvedChord] = [:],
        lessonContext: SurvivalLessonContext? = nil,
        externalJajiiBubbleText: String = "",
        externalPlayerBubbleText: String = "",
        onSessionReady: ((SurvivalGameSession) -> Void)? = nil,
        playMapNodeId: UUID? = nil,
        playMapMode: PlayMapMode? = nil,
        rankThresholds: [CodeRunRankThreshold] = CodeRunRankCalculator.defaultThresholds,
        onPlayMapCleared: ((Double) -> Void)? = nil,
        onPlayMapNextNode: (() -> Void)? = nil
    ) {
        self.stage = stage
        self.characterId = characterId
        self.locale = locale
        self.onClose = onClose
        self.isDemo = isDemo
        self.configOverride = configOverride
        self.scenarioOverrides = scenarioOverrides
        self.scenarioController = scenarioController
        self.inlinePhraseDefinition = inlinePhraseDefinition
        self.inlineCompositePhrases = inlineCompositePhrases
        self.lessonRuntime = lessonRuntime
        self.productionHintModes = productionHintModes
        self.randomChordOverrides = randomChordOverrides
        self.lessonContext = lessonContext
        self.externalJajiiBubbleText = externalJajiiBubbleText
        self.externalPlayerBubbleText = externalPlayerBubbleText
        self.onSessionReady = onSessionReady
        self.playMapNodeId = playMapNodeId
        self.playMapMode = playMapMode
        self.rankThresholds = rankThresholds
        self.onPlayMapCleared = onPlayMapCleared
        self.onPlayMapNextNode = onPlayMapNextNode
        _activeHintMode = State(initialValue: hintMode)
        _activeAutoRun = State(initialValue: autoRun)
    }

    @State private var session: SurvivalGameSession?
    @State private var activeHintMode: Bool
    @State private var activeAutoRun: Bool
    @State private var bootstrapTask: Task<Void, Never>?
    @State private var bootstrapID = UUID()
    @State private var midiSubscriptionHolder = MIDISubscriptionHolder()
    @State private var isLoading: Bool = true
    @State private var isCodeRunContentReady = false
    @State private var loadError: String?
    @State private var assignmentStartRecorded = false
    @StateObject private var orientation = OrientationManager.shared

    var body: some View {
        ZStack {
            if stage.playMode == .codeRun {
                ZStack {
                    SurvivalCodeRunGameContent(
                        stage: stage,
                        hintMode: activeHintMode,
                        autoRun: activeAutoRun,
                        characterId: characterId,
                        locale: locale,
                        lessonRuntime: lessonRuntime,
                        productionHintModes: productionHintModes,
                        randomChordOverrides: randomChordOverrides,
                        lessonContext: lessonContext,
                        playMapNodeId: playMapNodeId,
                        rankThresholds: rankThresholds,
                        onPlayMapCleared: onPlayMapCleared,
                        onPlayMapNextNode: onPlayMapNextNode,
                        onApplyHintModeAndRestart: isDemo ? nil : { nextHint in
                            activeHintMode = nextHint
                        },
                        onClose: onClose,
                        onContentAppeared: { isCodeRunContentReady = true }
                    )
                    .id("\(activeHintMode)-\(activeAutoRun)")
                    .opacity(isCodeRunContentReady ? 1 : 0)

                    if !isCodeRunContentReady {
                        GameLaunchLoadingOverlay(locale: locale, tint: .purple)
                    }
                }
            } else if let session = session {
                SurvivalGameContent(
                    session: session,
                    stage: stage,
                    locale: locale,
                    isDemo: isDemo,
                    externalJajiiBubbleText: externalJajiiBubbleText,
                    externalPlayerBubbleText: externalPlayerBubbleText,
                    onApplyHintModeAndRestart: isDemo ? nil : { newHint in
                        applyHintModeRestart(newHint)
                    }
                )
            } else if isLoading {
                loadingView
            } else if loadError != nil {
                errorView
            } else {
                loadingView
            }

            PlayerXpToastOverlay()
                .allowsHitTesting(false)
        }
        .background(Color.black)
        .onChange(of: activeHintMode) { _ in
            if stage.playMode == .codeRun {
                isCodeRunContentReady = false
            }
        }
        .onChange(of: activeAutoRun) { _ in
            if stage.playMode == .codeRun {
                isCodeRunContentReady = false
            }
        }
        .task {
            guard stage.playMode != .codeRun else {
                // 子ビューの onAppear（onContentAppeared）が先に走る場合があるため、ここでは ready を戻さない。
                // ヒント/自動走行の切替時は onChange で false に戻す。
                isLoading = false
                return
            }
            bootstrapTask?.cancel()
            let id = UUID()
            bootstrapID = id
            bootstrapTask = Task {
                await bootstrap(id: id)
            }
        }
        .onDisappear {
            bootstrapTask?.cancel()
            bootstrapID = UUID()
            midiSubscriptionHolder.cancel()
            session?.dispose()
        }
        .preferredColorScheme(.dark)
    }

    // MARK: - Subviews

    private var loadingView: some View {
        GameLaunchLoadingOverlay(
            locale: locale,
            tint: .yellow,
            message: L10n.t("defense.preparingStage", locale: locale, namespace: "game")
        )
    }

    private var errorView: some View {
        VStack(spacing: 12) {
            Image(systemName: "exclamationmark.triangle.fill")
                .font(.jazzifySystem(size: 40))
                .foregroundStyle(.yellow)
            Text(loadError ?? (L10n.t("survival.loadFailed", locale: locale, namespace: "game")))
                .foregroundStyle(.white)
            Button(action: { onClose() }) {
                Text(L10n.t("survival.backToMap", locale: locale, namespace: "game"))
                    .font(.headline)
                    .foregroundStyle(.black)
                    .padding(.horizontal, 24)
                    .padding(.vertical, 10)
                    .background(Color.yellow)
                    .cornerRadius(8)
            }
        }
    }

    // MARK: - Bootstrap

    @MainActor
    private func bootstrap(id: UUID) async {
        guard session == nil else { return }

        isLoading = true
        loadError = nil

        let profile: SurvivalCharacterProfile
        var config: SurvivalStageConfig

        if isDemo {
            profile = SurvivalCharacterProfile.defaultFai
            config = configOverride ?? SurvivalStageConfig.default
        } else {
            let supabase = SupabaseService.shared
            async let profileTask: SurvivalCharacterProfile = {
                (try? await supabase.fetchFaiProfile()) ?? SurvivalCharacterProfile.defaultFai
            }()
            async let configTask: SurvivalStageConfig = {
                if let override = configOverride { return override }
                let difficulty = stage.difficulty.rawValue
                if let fetched = try? await supabase.fetchSurvivalStageConfig(difficulty: difficulty, stageType: stage.survivalBgmConfigStageType) {
                    return fetched
                }
                return SurvivalStageConfig.default
            }()

            profile = await profileTask
            config = await configTask
        }

        if let bgmStr = stage.compositePhraseBgmUrl?.trimmingCharacters(in: .whitespacesAndNewlines),
           !bgmStr.isEmpty,
           let compositeBgm = URL(string: bgmStr) {
            config = config.withBgmUrl(compositeBgm)
        }

        // 古い task / cancel 済み task は UI を壊さず静かに終了
        guard !Task.isCancelled, bootstrapID == id else { return }

        let created = SurvivalGameSession(
            stage: stage,
            hintMode: activeHintMode,
            characterId: characterId,
            profile: profile,
            config: config,
            onExit: { _ in onClose() },
            isDemo: isDemo,
            lessonContext: lessonContext,
            usesEnglishToastCopy: locale != .ja,
            scenarioOverrides: scenarioOverrides,
            scenarioController: scenarioController,
            inlinePhraseDefinition: inlinePhraseDefinition,
            inlineCompositePhrases: inlineCompositePhrases,
            lessonRuntime: lessonRuntime,
            productionHintModes: productionHintModes,
            randomChordOverrides: randomChordOverrides
        )
        created.start()
        onSessionReady?(created)

        guard !Task.isCancelled, bootstrapID == id else {
            created.dispose()
            return
        }

        self.session = created
        self.isLoading = false
        recordAssignmentStartIfNeeded()

        midiSubscriptionHolder.cancel()
        midiSubscriptionHolder.subscription = NoteInputManager.shared.subscribe { [weak created] status, data1, data2 in
            let messageType = status & 0xF0
            let note = Int(data1)
            let velocity = Int(data2)
            let isNoteOn = messageType == 0x90 && velocity > 0
            let isNoteOff = messageType == 0x80 || (messageType == 0x90 && velocity == 0)
            if isNoteOn {
                if !NoteInputManager.shared.isVoiceInputActive {
                    created?.audioController.pianoNoteOnRealtime(midi: note, velocity: velocity)
                }
            } else if isNoteOff {
                if !NoteInputManager.shared.isVoiceInputActive {
                    created?.audioController.pianoNoteOffRealtime(midi: note)
                }
            } else {
                return
            }
            DispatchQueue.main.async { [weak created] in
                guard let created else { return }
                if isNoteOn {
                    created.midiGameNoteOn(note, velocity: velocity)
                    created.viewModel.registerMidiKeyDown(note)
                } else {
                    created.midiGameNoteOff(note)
                    created.viewModel.registerMidiKeyUp(note)
                }
            }
        }
    }

    @MainActor
    private func applyHintModeRestart(_ newHintMode: Bool) {
        guard !isDemo else { return }
        activeHintMode = newHintMode
        session?.restartSameStage(hintMode: newHintMode)
    }

    @MainActor
    private func recordAssignmentStartIfNeeded() {
        guard !assignmentStartRecorded,
              let lessonContext,
              lessonContext.target.isLesson,
              let userId = appState.profile?.id else {
            return
        }
        assignmentStartRecorded = true
        AnalyticsTracker.trackAssignmentStart(
            userId: userId,
            lessonId: lessonContext.lessonId,
            lessonSongId: lessonContext.lessonSongId,
            isPractice: false
        )
    }

}

private enum SurvivalCodeRunNativeStatus: Equatable {
    case playing
    case clear
    case failed
}

private struct SurvivalCodeRunNativePlayer {
    var x: CGFloat = 96
    var y: CGFloat = 390
    var vx: CGFloat = 0
    var vy: CGFloat = 0
    var facing: CGFloat = 1
    var onGround: Bool = false
    var jumpCount: Int = 0
    var chordLockedUntilLanding: Bool = false
    var hp: Int = SurvivalCodeRunNativeRules.maxHP
    var maxHP: Int = SurvivalCodeRunNativeRules.maxHP
    var invulnerableTime: TimeInterval = SurvivalCodeRunNativeRules.startInvulnerability
    var hurtTime: TimeInterval = 0
    var runPhase: CGFloat = 0
    var coyoteFrames: CGFloat = 0
    var jumpBufferFrames: CGFloat = 0
}

private struct SurvivalCodeRunJumpFeedbackEffect: Equatable {
    let x: CGFloat
    let y: CGFloat
    let startedAt: TimeInterval
    let duration: TimeInterval
}

private struct SurvivalCodeRunChordNameText: Equatable {
    let text: String
    let startedAt: TimeInterval
    let lifetime: TimeInterval
}

private enum SurvivalCodeRunNativeLayout {
    /// Web 版の固定ビューポート表示に対する追加ズームアウト係数。
    static let zoomOutFactor: CGFloat = 0.88
    /// iPhone 擬似横画面向けの引き表示係数。
    static let phoneZoomOutFactor: CGFloat = 0.8
    static let chordBadgeTopPadding: CGFloat = 6
    static let gameAreaBackground = Color(red: 0.027, green: 0.063, blue: 0.149)

    static func computeCanvasSize(available: CGSize, viewSize: CGSize) -> CGSize {
        guard available.width > 0, available.height > 0, viewSize.width > 0, viewSize.height > 0 else {
            return CGSize(width: 1, height: 1)
        }
        let viewAspect = viewSize.width / viewSize.height
        let areaAspect = available.width / available.height
        if areaAspect > viewAspect {
            let height = available.height
            return CGSize(width: height * viewAspect, height: height)
        }
        let width = available.width
        return CGSize(width: width, height: width / viewAspect)
    }
}

private enum SurvivalCodeRunNativeRules {
    static let maxHP = 10
    static let gravity: CGFloat = 0.8
    static let maxFall: CGFloat = 17
    static let walkAccel: CGFloat = 0.7
    static let walkMax: CGFloat = 4.6
    static let groundDecel: CGFloat = 0.6
    static let airDecel: CGFloat = 0.18
    static let jumpVelocity: CGFloat = -15.4
    static let stompBounce: CGFloat = -11.5
    static let knockbackVX: CGFloat = 5.5
    static let knockbackVY: CGFloat = -7
    static let coyoteFrames: CGFloat = 7
    static let jumpBufferFrames: CGFloat = 8
    static let jumpFeedbackDuration: TimeInterval = 0.36
    static let chordNameTextLifetime: TimeInterval = 1.0
    static let startInvulnerability: TimeInterval = 40.0 / 60.0
    static let damageInvulnerability: TimeInterval = 90.0 / 60.0
    static let hurtDuration: TimeInterval = 26.0 / 60.0
    static let oneWayPlatformLandingEpsilon: CGFloat = 0.01
}

private enum SurvivalCodeRunNativeAssets {
    static let background = Image("code_run_background")
    static let playerFrames = [
        Image("code_run_player_1"),
        Image("code_run_player_2"),
        Image("code_run_player_3"),
        Image("code_run_player_4")
    ]
    static let playerHurt = Image("code_run_player_hurt")
    static let slimeFrames = [Image("code_run_slime_1"), Image("code_run_slime_2")]
    static let groundFill = Image("code_run_ground_fill")
    static let groundTop = Image("code_run_ground_top")
    static let groundTopLeft = Image("code_run_ground_top_left")
    static let groundTopRight = Image("code_run_ground_top_right")
    static let brick = Image("code_run_brick")
    static let platform = Image("code_run_platform")
    static let block = Image("code_run_block")
    static let spike = Image("code_run_spike")
    static let flag = Image("code_run_flag")

    static func solidImage(for solid: SurvivalCodeRunNativeSolid, groundSurfaceY: CGFloat) -> Image {
        switch solid.kind {
        case .ground:
            return solid.rect.minY <= groundSurfaceY ? groundTop : groundFill
        case .brick:
            return brick
        case .platform:
            return platform
        case .block:
            return block
        }
    }
}

private struct SurvivalCodeRunGridPoint: Codable, Sendable {
    let c: Int
    let r: Int

    init(c: Int, r: Int) {
        self.c = c
        self.r = r
    }
}

private struct SurvivalCodeRunPitPlacement: Codable, Sendable {
    let c0: Int
    let c1: Int

    init(c0: Int, c1: Int) {
        self.c0 = c0
        self.c1 = c1
    }
}

private struct SurvivalCodeRunSolidPlacement: Codable, Sendable {
    let kind: String
    let c: Int?
    let r: Int?
    let row: Int?
    let col: Int?
    let c0: Int?
    let c1: Int?
    let r0: Int?
    let r1: Int?

    init(kind: String, c: Int? = nil, r: Int? = nil, row: Int? = nil, col: Int? = nil, c0: Int? = nil, c1: Int? = nil, r0: Int? = nil, r1: Int? = nil) {
        self.kind = kind
        self.c = c
        self.r = r
        self.row = row
        self.col = col
        self.c0 = c0
        self.c1 = c1
        self.r0 = r0
        self.r1 = r1
    }
}

private struct SurvivalCodeRunSpikePlacement: Codable, Sendable {
    let c: Int
    let row: Int?
    let offsetX: CGFloat?
    let width: CGFloat?
    let height: CGFloat?

    init(c: Int, row: Int? = nil, offsetX: CGFloat? = nil, width: CGFloat? = nil, height: CGFloat? = nil) {
        self.c = c
        self.row = row
        self.offsetX = offsetX
        self.width = width
        self.height = height
    }
}

private struct SurvivalCodeRunEnemyPlacement: Codable, Sendable, Equatable {
    let c: Int
    let r: Int?
    let id: String?
    let width: CGFloat?
    let height: CGFloat?
    let speed: CGFloat?
    let minX: CGFloat?
    let maxX: CGFloat?

    init(c: Int, r: Int? = nil, id: String? = nil, width: CGFloat? = nil, height: CGFloat? = nil, speed: CGFloat? = nil, minX: CGFloat? = nil, maxX: CGFloat? = nil) {
        self.c = c
        self.r = r
        self.id = id
        self.width = width
        self.height = height
        self.speed = speed
        self.minX = minX
        self.maxX = maxX
    }
}

private struct SurvivalCodeRunMapData: Codable, Sendable {
    let id: String?
    let name: String?
    let viewWidth: CGFloat?
    let viewHeight: CGFloat?
    let tileSize: CGFloat?
    let worldTilesWide: Int?
    let worldHeight: CGFloat?
    let groundRow: Int?
    let manualGround: Bool?
    let spawn: SurvivalCodeRunGridPoint?
    let goal: SurvivalCodeRunGridPoint?
    let goalColumn: Int?
    let goalOffsetX: CGFloat?
    let pits: [SurvivalCodeRunPitPlacement]?
    let solids: [SurvivalCodeRunSolidPlacement]?
    let spikes: [SurvivalCodeRunSpikePlacement]?
    let enemies: [SurvivalCodeRunEnemyPlacement]?

    init(
        id: String? = nil,
        name: String? = nil,
        viewWidth: CGFloat? = 960,
        viewHeight: CGFloat? = 528,
        tileSize: CGFloat? = 48,
        worldTilesWide: Int? = 168,
        worldHeight: CGFloat? = nil,
        groundRow: Int? = 9,
        manualGround: Bool? = nil,
        spawn: SurvivalCodeRunGridPoint? = SurvivalCodeRunGridPoint(c: 2, r: 9),
        goal: SurvivalCodeRunGridPoint? = nil,
        goalColumn: Int? = 160,
        goalOffsetX: CGFloat? = 18,
        pits: [SurvivalCodeRunPitPlacement],
        solids: [SurvivalCodeRunSolidPlacement],
        spikes: [SurvivalCodeRunSpikePlacement],
        enemies: [SurvivalCodeRunEnemyPlacement]
    ) {
        self.id = id
        self.name = name
        self.viewWidth = viewWidth
        self.viewHeight = viewHeight
        self.tileSize = tileSize
        self.worldTilesWide = worldTilesWide
        self.worldHeight = worldHeight
        self.groundRow = groundRow
        self.manualGround = manualGround
        self.spawn = spawn
        self.goal = goal
        self.goalColumn = goalColumn
        self.goalOffsetX = goalOffsetX
        self.pits = pits
        self.solids = solids
        self.spikes = spikes
        self.enemies = enemies
    }
}

private struct SurvivalCodeRunMapRow: Decodable, Sendable {
    let id: String
    let name: String
    let mapData: SurvivalCodeRunMapData?

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case mapData = "map_data"
    }
}

private extension SurvivalCodeRunMapData {
    static var nightCityRun01: SurvivalCodeRunMapData {
        SurvivalCodeRunMapData(
            pits: [pit(26, 28), pit(60, 63), pit(96, 98), pit(128, 129)],
            solids: [
                single("block", 9, 6),
                row("brick", 8, 21, 23),
                row("platform", 7, 32, 35),
                single("block", 38, 6),
                single("block", 39, 6),
                col("brick", 47, 8, 8),
                col("brick", 48, 7, 8),
                col("brick", 49, 6, 8),
                col("brick", 50, 5, 8),
                row("platform", 7, 61, 62),
                single("block", 70, 6),
                single("block", 71, 6),
                single("block", 84, 6),
                row("platform", 7, 88, 88),
                row("platform", 6, 90, 90),
                row("platform", 5, 92, 92),
                row("platform", 7, 97, 97),
                row("platform", 7, 106, 106),
                row("platform", 6, 108, 108),
                single("block", 112, 6),
                single("block", 113, 6),
                single("block", 114, 6),
                single("block", 136, 6),
                col("brick", 148, 8, 8),
                col("brick", 149, 7, 8),
                col("brick", 150, 6, 8),
                col("brick", 151, 5, 8),
                col("brick", 152, 4, 8)
            ],
            spikes: [spike(75), spike(76), spike(120), spike(121)],
            enemies: [
                enemy(17), enemy(33, 7), enemy(42), enemy(66), enemy(72), enemy(86), enemy(90),
                enemy(104), enemy(110), enemy(118), enemy(134), enemy(140)
            ]
        )
    }

    static var graveyardRun02: SurvivalCodeRunMapData {
        SurvivalCodeRunMapData(
            pits: [pit(22, 24), pit(54, 56), pit(92, 94), pit(132, 133)],
            solids: [
                single("block", 8, 6),
                row("platform", 7, 28, 31),
                row("brick", 8, 40, 42),
                col("brick", 46, 8, 8),
                col("brick", 47, 7, 8),
                col("brick", 48, 6, 8),
                col("brick", 49, 5, 8),
                row("platform", 7, 62, 63),
                single("block", 67, 6),
                single("block", 68, 6),
                row("platform", 7, 84, 86),
                row("platform", 6, 88, 89),
                single("block", 98, 6),
                single("block", 99, 6),
                row("platform", 7, 110, 111),
                row("platform", 6, 113, 114),
                single("block", 140, 6),
                col("brick", 152, 8, 8),
                col("brick", 153, 7, 8),
                col("brick", 154, 6, 8),
                col("brick", 155, 5, 8),
                col("brick", 156, 4, 8)
            ],
            spikes: [spike(71), spike(72), spike(122), spike(123)],
            enemies: [
                enemy(14), enemy(19), enemy(29, 7), enemy(50), enemy(52), enemy(74), enemy(80),
                enemy(85, 7), enemy(90), enemy(105), enemy(112, 6), enemy(128), enemy(138), enemy(148), enemy(154)
            ]
        )
    }

    static var tutorialRun: SurvivalCodeRunMapData {
        SurvivalCodeRunMapData(
            worldTilesWide: 150,
            worldHeight: 528,
            manualGround: true,
            spawn: SurvivalCodeRunGridPoint(c: 2, r: 8),
            goal: SurvivalCodeRunGridPoint(c: 148, r: 9),
            pits: [],
            solids: [
                row("ground", 7, 102, 103),
                row("ground", 7, 110, 111),
                row("ground", 7, 118, 119),
                row("ground", 7, 127, 128),
                row("ground", 7, 136, 137),
                row("ground", 8, 102, 103),
                row("ground", 8, 110, 111),
                row("ground", 8, 118, 119),
                row("ground", 8, 127, 128),
                row("ground", 8, 136, 137),
                row("ground", 9, 0, 149),
                row("ground", 10, 0, 149),
                single("brick", 14, 1),
                row("brick", 1, 72, 76),
                row("brick", 4, 65, 74),
                row("brick", 4, 106, 107),
                row("brick", 4, 114, 115),
                row("brick", 4, 122, 124),
                row("brick", 4, 131, 133),
                single("brick", 6, 5),
                row("brick", 5, 12, 16),
                row("brick", 5, 21, 25),
                row("platform", 4, 43, 44),
                row("platform", 5, 43, 44),
                row("platform", 6, 43, 44),
                row("platform", 7, 43, 44),
                row("platform", 8, 43, 44),
                row("block", 0, 59, 60),
                row("block", 1, 59, 60),
                row("block", 2, 59, 60),
                row("block", 2, 95, 96),
                row("block", 3, 49, 50),
                row("block", 3, 55, 56),
                row("block", 3, 59, 60),
                row("block", 3, 94, 96),
                row("block", 4, 45, 56),
                row("block", 4, 59, 60),
                row("block", 4, 93, 96),
                row("block", 5, 45, 46),
                row("block", 5, 92, 96),
                row("block", 6, 45, 46),
                row("block", 6, 91, 96),
                row("block", 7, 45, 46),
                single("block", 71, 7),
                single("block", 78, 7),
                row("block", 7, 90, 96),
                row("block", 8, 30, 31),
                row("block", 8, 38, 39),
                row("block", 8, 45, 46),
                single("block", 65, 8),
                single("block", 71, 8),
                single("block", 78, 8),
                row("block", 8, 89, 96)
            ],
            spikes: [
                spike(47, 9),
                spike(48, 9),
                spike(49, 9),
                spike(50, 9),
                spike(51, 9)
            ],
            enemies: [
                enemy(23, 5),
                enemy(74, 1),
                enemy(14, 5)
            ]
        )
    }

    static var towerRun01: SurvivalCodeRunMapData {
        SurvivalCodeRunMapData(
            viewWidth: 960,
            viewHeight: 528,
            worldTilesWide: 32,
            worldHeight: 1248,
            groundRow: 24,
            spawn: SurvivalCodeRunGridPoint(c: 2, r: 24),
            goal: SurvivalCodeRunGridPoint(c: 27, r: 3),
            goalOffsetX: 8,
            pits: [pit(7, 10), pit(17, 19)],
            solids: [
                row("brick", 23, 0, 5),
                row("brick", 23, 11, 16),
                row("brick", 23, 20, 31),
                row("platform", 21, 5, 8),
                row("platform", 20, 12, 15),
                row("platform", 18, 18, 21),
                row("platform", 17, 24, 27),
                row("platform", 15, 20, 22),
                row("platform", 14, 14, 17),
                row("platform", 12, 8, 11),
                row("platform", 11, 3, 6),
                row("platform", 9, 8, 10),
                row("platform", 8, 14, 17),
                row("platform", 6, 20, 23),
                row("platform", 5, 25, 28),
                row("brick", 3, 26, 30),
                col("brick", 0, 18, 24),
                col("brick", 31, 15, 24),
                col("brick", 1, 8, 12),
                col("brick", 30, 4, 9),
                single("block", 9, 16),
                single("block", 16, 10),
                single("block", 24, 4)
            ],
            spikes: [
                spike(13, 23),
                spike(14, 23),
                spike(21, 23),
                spike(22, 23),
                spike(15, 14),
                spike(21, 6)
            ],
            enemies: [
                enemy(13, 20), enemy(20, 18), enemy(25, 17), enemy(15, 14),
                enemy(9, 12), enemy(16, 8), enemy(27, 5)
            ]
        )
    }

    private static func pit(_ c0: Int, _ c1: Int) -> SurvivalCodeRunPitPlacement {
        SurvivalCodeRunPitPlacement(c0: c0, c1: c1)
    }

    private static func single(_ kind: String, _ c: Int, _ r: Int) -> SurvivalCodeRunSolidPlacement {
        SurvivalCodeRunSolidPlacement(kind: kind, c: c, r: r)
    }

    private static func row(_ kind: String, _ r: Int, _ c0: Int, _ c1: Int) -> SurvivalCodeRunSolidPlacement {
        SurvivalCodeRunSolidPlacement(kind: kind, row: r, c0: c0, c1: c1)
    }

    private static func col(_ kind: String, _ c: Int, _ r0: Int, _ r1: Int) -> SurvivalCodeRunSolidPlacement {
        SurvivalCodeRunSolidPlacement(kind: kind, col: c, r0: r0, r1: r1)
    }

    private static func spike(_ c: Int, _ row: Int? = nil) -> SurvivalCodeRunSpikePlacement {
        SurvivalCodeRunSpikePlacement(c: c, row: row)
    }

    private static func enemy(_ c: Int, _ r: Int = 9) -> SurvivalCodeRunEnemyPlacement {
        SurvivalCodeRunEnemyPlacement(c: c, r: r)
    }
}

private struct SurvivalCodeRunNativeMapSpec: Equatable {
    let id: String
    let name: String
    let viewSize: CGSize
    let tile: CGFloat
    let groundRow: CGFloat
    let worldWidth: CGFloat
    let worldHeight: CGFloat
    let playerSize: CGSize
    let spawn: CGPoint
    let goalX: CGFloat
    let goalY: CGFloat?
    let solids: [SurvivalCodeRunNativeSolid]
    let spikes: [CGRect]
    private let enemyPlacements: [SurvivalCodeRunEnemyPlacement]

    static let playerSize = CGSize(width: 34, height: 42)
    static let defaultTile: CGFloat = 48
    static let defaultEnemySize = CGSize(width: 38, height: 34)

    func enemies() -> [SurvivalCodeRunNativeEnemy] {
        enemyPlacements.map { placement in
            let width = placement.width ?? Self.defaultEnemySize.width
            let height = placement.height ?? Self.defaultEnemySize.height
            let row = CGFloat(placement.r ?? Int(groundRow))
            let x = CGFloat(placement.c) * tile + (tile - width) / 2
            let y = row * tile - height
            return SurvivalCodeRunNativeEnemy(
                id: placement.id ?? "slime-\(placement.c)-\(Int(row))",
                rect: CGRect(x: x, y: y, width: width, height: height),
                vx: -(placement.speed ?? 1.25),
                minX: placement.minX ?? max(0, x - tile * 2),
                maxX: placement.maxX ?? min(worldWidth - width, x + tile * 2)
            )
        }
    }

    static func fallback(mapId: String?) -> SurvivalCodeRunNativeMapSpec {
        let id = mapId ?? "night_city_run_01"
        switch id {
        case "auto_run_01":
            return bundledFromResource(id: "auto_run_01", name: "オートラン1", resourceName: "auto_run_01")
                ?? bundled(id: "night_city_run_01", name: "Night City Run 01", data: .nightCityRun01)
        case "graveyard_run_02":
            return bundled(id: "graveyard_run_02", name: "Graveyard Run 02", data: .graveyardRun02)
        case "tutorial":
            return bundled(id: "tutorial", name: "Tutorial", data: .tutorialRun)
        case "tower_run_01":
            return bundled(id: "tower_run_01", name: "Tower Run 01", data: .towerRun01)
        default:
            return bundled(id: "night_city_run_01", name: "Night City Run 01", data: .nightCityRun01)
        }
    }

    private static func bundledFromResource(id: String, name: String, resourceName: String) -> SurvivalCodeRunNativeMapSpec? {
        guard let url = Bundle.main.url(forResource: resourceName, withExtension: "layout.json"),
              let data = try? Data(contentsOf: url),
              let decoded = try? JSONDecoder().decode(SurvivalCodeRunMapData.self, from: data),
              let spec = build(id: id, name: name, data: decoded) else {
            return nil
        }
        return spec
    }

    static func from(row: SurvivalCodeRunMapRow) -> SurvivalCodeRunNativeMapSpec? {
        guard let data = row.mapData else { return nil }
        return build(id: row.id, name: row.name, data: data)
    }

    private static func build(id: String, name: String, data: SurvivalCodeRunMapData) -> SurvivalCodeRunNativeMapSpec? {
        guard let pits = data.pits, let placements = data.solids, let spikes = data.spikes, let enemies = data.enemies else {
            return nil
        }
        return build(id: id, name: name, data: data, pits: pits, placements: placements, spikes: spikes, enemies: enemies)
    }

    private static func bundled(id: String, name: String, data: SurvivalCodeRunMapData) -> SurvivalCodeRunNativeMapSpec {
        build(id: id, name: name, data: data) ?? minimal(id: id, name: name)
    }

    private static func minimal(id: String, name: String) -> SurvivalCodeRunNativeMapSpec {
        let tile = defaultTile
        let groundRow = 9
        let worldWidth = 168 * tile
        let ground = (0..<168).flatMap { c in
            [
                SurvivalCodeRunNativeSolid(
                    kind: .ground,
                    rect: CGRect(x: CGFloat(c) * tile, y: CGFloat(groundRow) * tile, width: tile, height: tile)
                ),
                SurvivalCodeRunNativeSolid(
                    kind: .ground,
                    rect: CGRect(x: CGFloat(c) * tile, y: CGFloat(groundRow + 1) * tile, width: tile, height: tile)
                )
            ]
        }
        return SurvivalCodeRunNativeMapSpec(
            id: id,
            name: name,
            viewSize: CGSize(width: 960, height: 528),
            tile: tile,
            groundRow: CGFloat(groundRow),
            worldWidth: worldWidth,
            worldHeight: 528,
            playerSize: playerSize,
            spawn: CGPoint(x: 2 * tile, y: CGFloat(groundRow) * tile - playerSize.height),
            goalX: 160 * tile + 18,
            goalY: nil,
            solids: ground,
            spikes: [],
            enemyPlacements: []
        )
    }

    private static func build(
        id: String,
        name: String,
        data: SurvivalCodeRunMapData,
        pits: [SurvivalCodeRunPitPlacement],
        placements: [SurvivalCodeRunSolidPlacement],
        spikes spikePlacements: [SurvivalCodeRunSpikePlacement],
        enemies enemyPlacements: [SurvivalCodeRunEnemyPlacement]
    ) -> SurvivalCodeRunNativeMapSpec {
        let tile = data.tileSize ?? defaultTile
        let viewSize = CGSize(width: data.viewWidth ?? 960, height: data.viewHeight ?? 528)
        let worldTilesWide = data.worldTilesWide ?? 168
        let groundRow = data.groundRow ?? 9
        let worldWidth = CGFloat(worldTilesWide) * tile
        let worldHeight = data.worldHeight ?? viewSize.height
        let spawnGrid = data.spawn ?? SurvivalCodeRunGridPoint(c: 2, r: groundRow)
        let goalGrid = data.goal
        var solids: [SurvivalCodeRunNativeSolid] = []

        func isPit(_ c: Int) -> Bool { pits.contains { c >= $0.c0 && c <= $0.c1 } }
        func tileKind(_ raw: String) -> SurvivalCodeRunNativeTileKind {
            SurvivalCodeRunNativeTileKind(rawValue: raw) ?? .block
        }
        func tileRect(_ kind: SurvivalCodeRunNativeTileKind, _ c: Int, _ r: Int) -> SurvivalCodeRunNativeSolid {
            SurvivalCodeRunNativeSolid(
                kind: kind,
                rect: CGRect(x: CGFloat(c) * tile, y: CGFloat(r) * tile, width: tile, height: tile)
            )
        }
        if data.manualGround != true {
            for c in 0..<worldTilesWide where !isPit(c) {
                solids.append(tileRect(.ground, c, groundRow))
                solids.append(tileRect(.ground, c, groundRow + 1))
            }
        }
        for placement in placements {
            let kind = tileKind(placement.kind)
            if let c = placement.c, let r = placement.r {
                solids.append(tileRect(kind, c, r))
            } else if let row = placement.row, let c0 = placement.c0, let c1 = placement.c1, c0 <= c1 {
                for c in c0...c1 { solids.append(tileRect(kind, c, row)) }
            } else if let col = placement.col, let r0 = placement.r0, let r1 = placement.r1, r0 <= r1 {
                for r in r0...r1 { solids.append(tileRect(kind, col, r)) }
            }
        }

        let spikeRects = spikePlacements.map { placement in
            let height = placement.height ?? 26
            let offsetX = placement.offsetX ?? 9
            return CGRect(
                x: CGFloat(placement.c) * tile + offsetX,
                y: CGFloat(placement.row ?? groundRow) * tile - height,
                width: placement.width ?? tile - offsetX * 2,
                height: height
            )
        }

        let displayName = data.name?.trimmingCharacters(in: .whitespacesAndNewlines)
        return SurvivalCodeRunNativeMapSpec(
            id: id,
            name: displayName?.isEmpty == false ? displayName ?? name : name,
            viewSize: viewSize,
            tile: tile,
            groundRow: CGFloat(groundRow),
            worldWidth: worldWidth,
            worldHeight: worldHeight,
            playerSize: playerSize,
            spawn: CGPoint(x: CGFloat(spawnGrid.c) * tile, y: CGFloat(spawnGrid.r) * tile - playerSize.height),
            goalX: CGFloat(goalGrid?.c ?? data.goalColumn ?? 160) * tile + (data.goalOffsetX ?? 18),
            goalY: goalGrid.map { CGFloat($0.r) * tile - 84 },
            solids: solids,
            spikes: spikeRects,
            enemyPlacements: enemyPlacements
        )
    }
}

private extension SupabaseService {
    func fetchSurvivalCodeRunMap(id: String) async throws -> SurvivalCodeRunMapRow? {
        let rows: [SurvivalCodeRunMapRow] = try await client
            .from("survival_run_maps")
            .select("id, name, map_data")
            .eq("id", value: id)
            .limit(1)
            .execute()
            .value
        return rows.first
    }
}

private struct SurvivalCodeRunSettingsSheet: View {
    let locale: AppLocale
    let hintMode: Bool
    let onApplyHintModeAndRestart: ((Bool) -> Void)?
    let onClose: () -> Void

    @StateObject private var midiManager = MIDIManager.shared
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(spacing: 18) {
                    if let onApplyHintModeAndRestart {
                        Button(action: { onApplyHintModeAndRestart(!hintMode); onClose() }) {
                            Text(hintMode ? L10n.t("survival.restartPerformance", locale: locale, namespace: "game") : L10n.t("survival.restartHint", locale: locale, namespace: "game"))
                                .font(.headline)
                                .frame(maxWidth: .infinity)
                        }
                        .buttonStyle(.borderedProminent)
                    }
                    SurvivalAudioVolumeSection(
                        locale: locale,
                        title: L10n.t("survival.audioVolume", locale: locale, namespace: "game")
                    )
                    PianoKeyboardDisplayModeSection(
                        displayMode: $keyboardDisplayMode,
                        isEnglishCopy: locale != .ja
                    )
                    NotationInstrumentSection(
                        locale: locale,
                        tint: .yellow,
                        labelColor: .primary,
                        footerColor: .secondary
                    )
                    EnharmonicDisplayToggle(
                        locale: locale,
                        tint: .yellow,
                        labelColor: .primary,
                        footerColor: .secondary
                    )
                    .padding(12)
                    .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 8))
                    ScreenRotation180Toggle(
                        locale: locale,
                        tint: .yellow,
                        labelColor: .primary,
                        footerColor: .secondary
                    )
                    .padding(12)
                    .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 8))
                    InputMethodSection(isEnglishCopy: locale != .ja)
                        .padding(12)
                        .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 8))
                    Button(L10n.t("controls.close", locale: locale, namespace: "game"), action: onClose)
                        .frame(maxWidth: .infinity)
                }
                .padding(20)
            }
            .navigationTitle(L10n.t("survival.codeRunSettings", locale: locale, namespace: "game"))
            .navigationBarTitleDisplayMode(.inline)
            .onAppear {
                midiManager.refreshDevices()
                ScreenRotationApplier.shared.applyCurrentPreference()
            }
        }
        .syncPianoKeyboardDisplayMode($keyboardDisplayMode)
        .presentationDetents([.medium, .large])
    }

    private var midiSettingsSection: some View {
        VStack(alignment: .leading, spacing: 12) {
            HStack {
                Label(L10n.t("survival.midiKeyboard", locale: locale, namespace: "game"), systemImage: "pianokeys")
                    .font(.headline)
                Spacer()
                Button(L10n.t("survival.rescan", locale: locale, namespace: "game")) {
                    midiManager.refreshDevices()
                }
                .buttonStyle(.bordered)
            }

            if midiManager.availableDevices.isEmpty {
                Text(L10n.t("survival.noMidiConnectedShort", locale: locale, namespace: "game"))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 8))
            } else {
                VStack(spacing: 8) {
                    ForEach(midiManager.availableDevices, id: \.uniqueID) { device in
                        midiDeviceRow(device)
                    }
                }
            }
        }
    }

    private func midiDeviceRow(_ device: MIDIDeviceInfo) -> some View {
        Button {
            midiManager.selectDevice(uniqueID: device.uniqueID)
        } label: {
            HStack(spacing: 10) {
                VStack(alignment: .leading, spacing: 2) {
                    Text(device.displayName)
                        .font(.subheadline.weight(.semibold))
                        .foregroundStyle(.primary)
                    if !device.manufacturer.isEmpty {
                        Text(device.manufacturer)
                            .font(.caption)
                            .foregroundStyle(.secondary)
                    }
                }
                Spacer()
                if midiManager.selectedDeviceID == device.uniqueID {
                    Image(systemName: "checkmark.circle.fill")
                        .foregroundStyle(.green)
                }
            }
            .padding(12)
            .background(Color.white.opacity(0.06), in: RoundedRectangle(cornerRadius: 8))
        }
        .buttonStyle(.plain)
    }
}

private struct SurvivalCodeRunGameContent: View {
    let stage: SurvivalStageDefinition
    let hintMode: Bool
    let autoRun: Bool
    let characterId: String
    let locale: AppLocale
    let lessonRuntime: ResolvedSurvivalLessonRuntime?
    let productionHintModes: ResolvedProductionHintModes?
    let randomChordOverrides: [String: SurvivalResolvedChord]
    let lessonContext: SurvivalLessonContext?
    let playMapNodeId: UUID?
    let rankThresholds: [CodeRunRankThreshold]
    let onPlayMapCleared: ((Double) -> Void)?
    let onPlayMapNextNode: (() -> Void)?
    let onApplyHintModeAndRestart: ((Bool) -> Void)?
    let onClose: () -> Void
    let onContentAppeared: (() -> Void)?
    private let isRandomStage: Bool
    private let progressionChords: [SurvivalResolvedChord]
    private let keyboardScrollAnchorMidi: Int?

    init(
        stage: SurvivalStageDefinition,
        hintMode: Bool,
        autoRun: Bool,
        characterId: String,
        locale: AppLocale,
        lessonRuntime: ResolvedSurvivalLessonRuntime?,
        productionHintModes: ResolvedProductionHintModes?,
        randomChordOverrides: [String: SurvivalResolvedChord] = [:],
        lessonContext: SurvivalLessonContext?,
        playMapNodeId: UUID? = nil,
        rankThresholds: [CodeRunRankThreshold] = CodeRunRankCalculator.defaultThresholds,
        onPlayMapCleared: ((Double) -> Void)? = nil,
        onPlayMapNextNode: (() -> Void)? = nil,
        onApplyHintModeAndRestart: ((Bool) -> Void)?,
        onClose: @escaping () -> Void,
        onContentAppeared: (() -> Void)? = nil
    ) {
        self.stage = stage
        self.hintMode = hintMode
        self.autoRun = autoRun
        self.characterId = characterId
        self.locale = locale
        self.lessonRuntime = lessonRuntime
        self.productionHintModes = productionHintModes
        self.randomChordOverrides = randomChordOverrides
        self.lessonContext = lessonContext
        self.playMapNodeId = playMapNodeId
        self.rankThresholds = rankThresholds
        self.onPlayMapCleared = onPlayMapCleared
        self.onPlayMapNextNode = onPlayMapNextNode
        self.onApplyHintModeAndRestart = onApplyHintModeAndRestart
        self.onClose = onClose
        self.onContentAppeared = onContentAppeared
        let randomStage = stage.stageType == .random && !stage.allowedChords.isEmpty
        self.isRandomStage = randomStage
        let resolvedChords = randomStage
            ? []
            : (stage.chordProgression ?? []).enumerated().map { idx, entry in
                SurvivalResolvedChord.fromProgressionEntry(entry, index: idx, grandStaffMode: stage.grandStaffMode)
            }
        self.progressionChords = resolvedChords
        let stageMaxMidi: Int? = randomStage
            ? SurvivalPhraseKeyboardScroll.maxHintMidi(
                fromChordIds: stage.allowedChords,
                overrides: randomChordOverrides
            )
            : SurvivalPhraseKeyboardScroll.maxPitchMidi(in: resolvedChords)
        if let maxMidi = stageMaxMidi {
            self.keyboardScrollAnchorMidi = SurvivalPhraseKeyboardScroll.scrollAnchorWhiteMidi(maxPhraseMidi: maxMidi)
        } else {
            self.keyboardScrollAnchorMidi = nil
        }
        let initialKeyboardDisplayMode = PianoKeyboardDisplayPreferences.load()
        _keyboardDisplayMode = State(initialValue: initialKeyboardDisplayMode)
        _chordPadDisplayRange = State(
            initialValue: Self.resolvedKeyboardDisplayRange(
                isRandomStage: randomStage,
                allowedChords: stage.allowedChords,
                progressionChords: resolvedChords,
                randomChordOverrides: randomChordOverrides,
                displayMode: initialKeyboardDisplayMode
            )
        )
        let initialMap = SurvivalCodeRunNativeMapSpec.fallback(mapId: stage.resolvedCodeRunMapId(autoRun: autoRun))
        _mapSpec = State(initialValue: initialMap)
        _player = State(initialValue: SurvivalCodeRunNativePlayer(x: initialMap.spawn.x, y: initialMap.spawn.y))
        _enemies = State(initialValue: initialMap.enemies())
    }

    private static func resolvedKeyboardDisplayRange(
        isRandomStage: Bool,
        allowedChords: [String],
        progressionChords: [SurvivalResolvedChord],
        randomChordOverrides: [String: SurvivalResolvedChord],
        displayMode: PianoKeyboardDisplayMode
    ) -> PianoStagePitchRange {
        if isRandomStage {
            return SurvivalPhraseKeyboardScroll.resolvedDisplayRange(
                fromChordIds: allowedChords,
                overrides: randomChordOverrides,
                displayMode: displayMode
            )
        }
        return SurvivalPhraseKeyboardScroll.resolvedDisplayRange(
            in: progressionChords,
            displayMode: displayMode
        )
    }

    private func resolvedKeyboardDisplayRange(for mode: PianoKeyboardDisplayMode) -> PianoStagePitchRange {
        Self.resolvedKeyboardDisplayRange(
            isRandomStage: isRandomStage,
            allowedChords: stage.allowedChords,
            progressionChords: progressionChords,
            randomChordOverrides: randomChordOverrides,
            displayMode: mode
        )
    }

    @State private var mapSpec: SurvivalCodeRunNativeMapSpec
    @ObservedObject private var noteInputManager = NoteInputManager.shared
    @State private var player: SurvivalCodeRunNativePlayer
    @State private var enemies: [SurvivalCodeRunNativeEnemy]
    @State private var elapsed: TimeInterval = 0
    @State private var inputX: CGFloat = 0
    @State private var status: SurvivalCodeRunNativeStatus = .playing
    @State private var currentChordIndex = 0
    @State private var randomCurrentChord: SurvivalResolvedChord?
    @State private var randomNextChord: SurvivalResolvedChord?
    @State private var jumpFeedbackEffect: SurvivalCodeRunJumpFeedbackEffect?
    @State private var pendingJumpChordName: String?
    @State private var chordNameTexts: [SurvivalCodeRunChordNameText] = []
    @State private var completedPitchClasses: Set<Int> = []
    @State private var heldKeys: Set<Int> = []
    @State private var showSettings = false
    @State private var showResult = false
    @State private var submittedClear = false
    @State private var attemptSubmitGuard = CoachingAttemptSubmitGuard()
    @State private var midiSubscriptionHolder = MIDISubscriptionHolder()
    @State private var audioStartupTask: Task<Void, Never>?
    @State private var mapLoadTask: Task<Void, Never>?
    @State private var lifecycleID = UUID()
    @State private var isViewActive = false
    @State private var assignmentStartRecorded = false
    @State private var frameTick: UInt = 0
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()
    @State private var chordPadDisplayRange = PianoStagePitchRange.full88
    @StateObject private var frameClock = SurvivalCodeRunFrameClock()
    @EnvironmentObject private var appState: AppState

    private let audio = SurvivalAudioController()
    private var currentChord: SurvivalResolvedChord? {
        if isRandomStage { return randomCurrentChord }
        return progressionChords.isEmpty ? nil : progressionChords[currentChordIndex % progressionChords.count]
    }

    private var nextChord: SurvivalResolvedChord? {
        if isRandomStage { return randomNextChord }
        return progressionChords.isEmpty ? nil : progressionChords[(currentChordIndex + 1) % progressionChords.count]
    }
    private var keyboardHintMode: ProductionHintMode { productionHintModes?.keyboardHintMode ?? stage.productionKeyboardHintMode }
    private static let jumpFeedbackParticles: [(symbol: String, dx: CGFloat, dy: CGFloat, color: Color)] = [
        ("♪", -22, -13, Color(red: 0.50, green: 0.92, blue: 1.00)),
        ("✦", 0, -20, Color(red: 1.00, green: 0.88, blue: 0.48)),
        ("♪", 23, -11, Color(red: 1.00, green: 0.96, blue: 0.72))
    ]

    var body: some View {
        Group {
            if Self.isPhone {
                GeometryReader { proxy in
                    let portraitSize = proxy.size
                    let landscapeSize = CGSize(
                        width: max(1, portraitSize.height),
                        height: max(1, portraitSize.width)
                    )
                    codeRunRoot(size: landscapeSize, letterboxed: false, applyPhoneZoom: true)
                        .frame(width: landscapeSize.width, height: landscapeSize.height)
                        .clipped()
                        .rotationEffect(.degrees(90))
                        .frame(width: portraitSize.width, height: portraitSize.height)
                        .position(x: portraitSize.width / 2, y: portraitSize.height / 2)
                }
            } else {
                GeometryReader { proxy in
                    codeRunRoot(size: proxy.size, letterboxed: Self.isPad, applyPhoneZoom: false)
                }
            }
        }
        .background {
            SurvivalCodeRunDisplayLinkDriver(frameClock: frameClock)
        }
        .syncPianoKeyboardDisplayMode($keyboardDisplayMode)
        .onChange(of: keyboardDisplayMode) { newMode in
            refreshChordPadDisplayRange(for: newMode)
        }
        .onChange(of: showSettings) { isOpen in
            if isOpen {
                inputX = 0
            } else if autoRun {
                inputX = 1
            }
        }
        .onReceive(frameClock.publisher) { dt in
            tick(deltaTime: dt)
        }
        .onAppear {
            isViewActive = true
            recordAssignmentStartIfNeeded()
            let id = UUID()
            lifecycleID = id
            if autoRun {
                inputX = 1
            }
            OrientationManager.shared.lockDefault()
            startAudioAndMidi(lifecycleID: id)
            onContentAppeared?()
            #if DEBUG
            if QAHarness.isActive {
                QAHarness.shared.registerCodeRunFinish { clear in
                    finish(clear ? .clear : .failed)
                }
                if QAHarness.shared.autoClear {
                    finish(.clear)
                } else if QAHarness.shared.autoGameOver {
                    finish(.failed)
                }
                QAHarness.shared.setCodeRunState(showingResult: showResult, status: Self.qaStatusString(status))
            }
            #endif
        }
        .onDisappear {
            #if DEBUG
            if QAHarness.isActive {
                QAHarness.shared.unregisterCodeRunFinish()
            }
            #endif
            isViewActive = false
            lifecycleID = UUID()
            audioStartupTask?.cancel()
            audioStartupTask = nil
            mapLoadTask?.cancel()
            mapLoadTask = nil
            OrientationManager.shared.lockDefault()
            midiSubscriptionHolder.cancel()
            audio.stop()
        }
        .sheet(isPresented: $showSettings) {
            SurvivalCodeRunSettingsSheet(
                locale: locale,
                hintMode: hintMode,
                onApplyHintModeAndRestart: onApplyHintModeAndRestart,
                onClose: { showSettings = false }
            )
        }
        #if DEBUG
        .onChange(of: showResult) { showing in
            if QAHarness.isActive {
                QAHarness.shared.setCodeRunState(showingResult: showing, status: Self.qaStatusString(status))
            }
        }
        .onChange(of: status) { nextStatus in
            if QAHarness.isActive {
                QAHarness.shared.setCodeRunState(showingResult: showResult, status: Self.qaStatusString(nextStatus))
            }
        }
        #endif
    }

    @ViewBuilder
    private func codeRunRoot(size: CGSize, letterboxed: Bool, applyPhoneZoom: Bool) -> some View {
        let keyboardHeight: CGFloat = min(96, max(76, size.height * 0.11))
        let gameAreaHeight = max(1, size.height - keyboardHeight)
        let availableGameArea = CGSize(width: size.width, height: gameAreaHeight)
        let canvasSize = letterboxed
            ? SurvivalCodeRunNativeLayout.computeCanvasSize(
                available: availableGameArea,
                viewSize: mapSpec.viewSize
            )
            : availableGameArea
        VStack(spacing: 0) {
            ZStack {
                SurvivalCodeRunNativeLayout.gameAreaBackground
                gameCanvas(size: canvasSize, letterboxed: letterboxed, applyPhoneZoom: applyPhoneZoom)
                if !autoRun {
                    SurvivalJoystickRepresentable(
                        hitMask: .full,
                        isInteractive: status == .playing && !showSettings
                    ) { analog in
                        inputX = max(-1, min(1, analog.dx))
                    }
                    .allowsHitTesting(status == .playing && !showSettings)
                }
                chordBadges
                    .padding(.top, SurvivalCodeRunNativeLayout.chordBadgeTopPadding)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
                    .allowsHitTesting(false)
            }
            .frame(width: size.width, height: gameAreaHeight)
            .overlay(alignment: .topLeading) { topButtons }
            .overlay(alignment: .topTrailing) { statusBadges }
            SurvivalChordPadView(
                snapshot: chordPadSnapshot,
                displayRange: chordPadDisplayRange,
                onPress: { noteOn($0, playPiano: true) },
                onRelease: { noteOff($0, playPiano: true) },
                keyboardHeight: keyboardHeight
            )
            .equatable()
            .id("\(chordPadDisplayRange.minMidi)-\(chordPadDisplayRange.maxMidi)")
            .frame(height: keyboardHeight)
        }
        .allowsHitTesting(!showResult)
        .background(Color.black)
        .overlay { resultOverlay }
        .overlay {
            if NoteInputPreferences.inputMethod == .voice && noteInputManager.voicePreparing {
                ZStack {
                    Color.black.opacity(0.55)
                    VStack(spacing: 12) {
                        ProgressView()
                            .tint(.white)
                        Text(L10n.t("survival.preparingMic", locale: locale, namespace: "game"))
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(.white)
                    }
                }
                .ignoresSafeArea()
            }
        }
    }

    private func refreshChordPadDisplayRange(for mode: PianoKeyboardDisplayMode) {
        let nextRange = resolvedKeyboardDisplayRange(for: mode)
        if nextRange != chordPadDisplayRange {
            chordPadDisplayRange = nextRange
        }
    }

    private var chordPadSnapshot: SurvivalChordPadSnapshot {
        let canPlay = status == .playing && !showResult
        guard canPlay, !player.chordLockedUntilLanding, let chord = currentChord else {
            return SurvivalChordPadSnapshot(hintMidis: [], nextHintMidis: [], completedHintMidis: [], hintPendingOpacity: 0, midiHeldKeys: heldKeys, isEnabled: canPlay, scrollAnchorMidi: keyboardScrollAnchorMidi)
        }
        let completedMidis = Set(chord.midiNotes.filter { completedPitchClasses.contains(Self.pitchClass($0)) })
        let pendingOpacity = SurvivalStaffHintOpacity.computeKeyboardHintOpacity(
            elapsed: elapsed,
            hintMode: hintMode,
            hintBuffActive: false,
            productionHintMode: keyboardHintMode,
            phase: .playing
        )
        let nextHintMidis: Set<Int>
        if NoteInputManager.shared.isVoiceInputActive,
           let nextPc = SurvivalChordResolver.nextExpectedPitchClass(
               fromMidis: chord.midiNotes,
               inputPitchClasses: Array(completedPitchClasses)
           ) {
            nextHintMidis = Set(chord.midiNotes.filter { Self.pitchClass($0) == nextPc })
        } else {
            nextHintMidis = []
        }
        return SurvivalChordPadSnapshot(
            hintMidis: Set(chord.midiNotes),
            nextHintMidis: nextHintMidis,
            completedHintMidis: completedMidis,
            hintPendingOpacity: pendingOpacity,
            midiHeldKeys: heldKeys,
            isEnabled: canPlay,
            scrollAnchorMidi: keyboardScrollAnchorMidi
        )
    }

    private var topButtons: some View {
        HStack(spacing: 8) {
            codeRunChromeButton(title: L10n.t("controls.back", locale: locale, namespace: "game"), action: onClose)
            codeRunChromeButton(title: L10n.t("controls.settings", locale: locale, namespace: "game"), action: { showSettings = true })
        }
        .padding(12)
    }

    private func codeRunChromeButton(title: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption.bold())
                .foregroundStyle(.white)
                .padding(.horizontal, 12)
                .padding(.vertical, 8)
                .frame(minHeight: 44)
                .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .background(.black.opacity(0.45), in: RoundedRectangle(cornerRadius: 6))
        .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.white.opacity(0.15), lineWidth: 1))
    }

    private var statusBadges: some View {
        VStack(alignment: .trailing, spacing: 6) {
            hpBadge
            if hintMode {
                hintBadge
            }
        }
        .padding(12)
    }

    private var hpBadge: some View {
        HStack(spacing: 8) {
            HStack(spacing: 2) {
                ForEach(0..<SurvivalCodeRunNativeRules.maxHP, id: \.self) { index in
                    Text(verbatim: "♥")
                        .font(.jazzifySystem(size: 14, weight: .bold))
                        .foregroundStyle(index < player.hp ? Color(red: 0.98, green: 0.35, blue: 0.48) : Color.white.opacity(0.25))
                }
            }
        }
        .padding(.horizontal, 12)
        .padding(.vertical, 7)
        .background(.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
        .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.white.opacity(0.15), lineWidth: 1))
    }

    private var hintBadge: some View {
        Text("HINT")
            .font(.caption2.bold())
            .foregroundStyle(.white.opacity(0.65))
            .padding(.horizontal, 12)
            .padding(.vertical, 6)
            .background(.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 6))
            .overlay(RoundedRectangle(cornerRadius: 6).stroke(Color.white.opacity(0.15), lineWidth: 1))
    }

    private var chordBadges: some View {
        VStack(spacing: 0) {
            codeBadge(title: "", value: player.chordLockedUntilLanding ? "-" : (currentChord?.displayName ?? "-"), primary: true)
            codeBadge(title: "next", value: player.chordLockedUntilLanding ? "-" : (nextChord?.displayName ?? "-"), primary: false)
        }
    }

    private static var isPad: Bool {
        UIDevice.current.userInterfaceIdiom == .pad
    }

    private static var isPhone: Bool {
        UIDevice.current.userInterfaceIdiom == .phone
    }

    private func codeBadge(title: String, value: String, primary: Bool) -> some View {
        let titleFontSize: CGFloat = Self.isPad ? 11 : (primary ? 11 : 10)
        let valueFontSize: CGFloat = primary ? (Self.isPad ? 42 : 34) : (Self.isPad ? 26 : 20)
        let minWidth: CGFloat = primary ? (Self.isPad ? 180 : 160) : (Self.isPad ? 110 : 96)
        let maxWidth: CGFloat = primary ? (Self.isPad ? 280 : 240) : (Self.isPad ? 150 : 128)
        return VStack(spacing: 2) {
            if !title.isEmpty {
                Text(title)
                    .font(.jazzifySystem(size: titleFontSize, weight: .heavy, design: .rounded))
                    .foregroundStyle(.white.opacity(0.68))
                    .shadow(color: .black.opacity(0.75), radius: 2, x: 0, y: 1)
            }
            Text(value)
                .font(.jazzifySystem(size: valueFontSize, weight: .heavy, design: .rounded))
                .foregroundStyle(primary ? Color(red: 1.0, green: 0.88, blue: 0.30) : .white.opacity(0.88))
                .lineLimit(1)
                .minimumScaleFactor(0.65)
                .shadow(color: Color(red: 0.90, green: 0.22, blue: 0.34).opacity(primary ? 0.9 : 0.55), radius: primary ? 4 : 2, x: 0, y: 2)
                .shadow(color: .black.opacity(0.85), radius: 1, x: 0, y: 1)
        }
        .frame(minWidth: minWidth, maxWidth: maxWidth)
        .padding(.horizontal, primary ? 12 : 6)
        .padding(.vertical, primary ? 6 : 4)
    }

    @ViewBuilder private var resultOverlay: some View {
        if showResult {
            ZStack {
                Color.black.opacity(0.6).ignoresSafeArea()
                GeometryReader { proxy in
                    ScrollView(.vertical, showsIndicators: false) {
                        VStack(spacing: 14) {
                            Text(status == .clear ? L10n.t("fantasy.stageClearTitle", locale: locale, namespace: "game") : L10n.t("survival.gameOverTitle", locale: locale, namespace: "game"))
                                .font(.title.bold())
                                .foregroundStyle(status == .clear ? .green : .red)
                            Text(status == .clear
                                 ? (locale == .ja ? "クリア時間: \(formatElapsed())" : "Clear time: \(formatElapsed())")
                                 : (locale == .ja ? "経過時間: \(formatElapsed())" : "Elapsed time: \(formatElapsed())"))
                                .font(.headline.monospacedDigit())
                            HStack(spacing: 12) {
                                Button(L10n.t("survival.retryBtn", locale: locale, namespace: "game")) { resetRun() }
                                    .buttonStyle(.borderedProminent)
                                Button(L10n.t("controls.back", locale: locale, namespace: "game")) { onClose() }
                                    .buttonStyle(.bordered)
                            }
                        }
                        .padding(24)
                        .background(.black.opacity(0.82), in: RoundedRectangle(cornerRadius: 14))
                        .overlay(RoundedRectangle(cornerRadius: 14).stroke(Color.white.opacity(0.16), lineWidth: 1))
                        .padding(16)
                        .frame(maxWidth: .infinity, minHeight: proxy.size.height, alignment: .center)
                    }
                    .resultOverlayScrollEdgeEffectHidden()
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .contentShape(Rectangle())
            #if DEBUG
            .qaAccessibilityContainer("qa.codeRunResultOverlay")
            #endif
        }
    }

    #if DEBUG
    private static func qaStatusString(_ status: SurvivalCodeRunNativeStatus) -> String {
        switch status {
        case .playing: return "playing"
        case .clear: return "clear"
        case .failed: return "failed"
        }
    }
    #endif

    private func gameCanvas(size: CGSize, letterboxed: Bool, applyPhoneZoom: Bool) -> some View {
        Canvas { context, canvasSize in
            let viewW = mapSpec.viewSize.width
            let viewH = mapSpec.viewSize.height
            let fitScale = min(canvasSize.width / viewW, canvasSize.height / viewH)
            let scale: CGFloat
            let visibleWorldWidth: CGFloat
            let visibleWorldHeight: CGFloat
            if letterboxed {
                scale = fitScale * SurvivalCodeRunNativeLayout.zoomOutFactor
                visibleWorldWidth = viewW
                visibleWorldHeight = viewH
            } else {
                let coverScale = max(canvasSize.width / viewW, canvasSize.height / viewH)
                var coverLimited = min(coverScale, fitScale * 2.2)
                if applyPhoneZoom {
                    coverLimited *= SurvivalCodeRunNativeLayout.phoneZoomOutFactor
                }
                scale = coverLimited
                visibleWorldWidth = max(1, canvasSize.width / max(scale, 0.01))
                visibleWorldHeight = max(1, canvasSize.height / max(scale, 0.01))
            }
            let maxCameraX = max(0, mapSpec.worldWidth - visibleWorldWidth)
            let maxCameraY = max(0, mapSpec.worldHeight - visibleWorldHeight)
            let camera = max(0, min(player.x + mapSpec.playerSize.width / 2 - visibleWorldWidth / 2, maxCameraX))
            let cameraY = max(0, min(player.y + mapSpec.playerSize.height / 2 - visibleWorldHeight / 2, maxCameraY))
            let ox: CGFloat
            let oy: CGFloat
            if letterboxed {
                let viewportPixelW = visibleWorldWidth * scale
                let viewportPixelH = visibleWorldHeight * scale
                ox = (canvasSize.width - viewportPixelW) / 2
                oy = (canvasSize.height - viewportPixelH) / 2
            } else {
                ox = max(0, (canvasSize.width - mapSpec.worldWidth * scale) / 2)
                oy = max(0, (canvasSize.height - mapSpec.worldHeight * scale) / 2)
            }
            let visibleRect = CGRect(x: camera, y: cameraY, width: visibleWorldWidth, height: visibleWorldHeight)
            context.fill(Path(CGRect(origin: .zero, size: canvasSize)), with: .linearGradient(Gradient(colors: [Color(red: 0.03, green: 0.06, blue: 0.16), Color(red: 0.01, green: 0.015, blue: 0.04)]), startPoint: .zero, endPoint: CGPoint(x: 0, y: canvasSize.height)))
            context.translateBy(x: ox - camera * scale, y: oy - cameraY * scale)
            context.scaleBy(x: scale, y: scale)
            drawWorld(context: &context, visibleRect: visibleRect)
        }
        .frame(width: size.width, height: size.height)
        .id(frameTick)
    }

    private func drawWorld(context: inout GraphicsContext, visibleRect: CGRect) {
        drawBackground(context: &context, visibleRect: visibleRect)
        let groundSurfaceY = mapSpec.groundRow * mapSpec.tile
        for solid in mapSpec.solids where solid.rect.intersects(visibleRect) {
            context.draw(
                SurvivalCodeRunNativeAssets.solidImage(for: solid, groundSurfaceY: groundSurfaceY),
                in: solid.rect
            )
        }
        for rect in mapSpec.spikes where rect.intersects(visibleRect) {
            context.draw(SurvivalCodeRunNativeAssets.spike, in: rect)
        }
        let flagY = mapSpec.goalY ?? 348
        let flagRect = CGRect(x: mapSpec.goalX - 4, y: flagY, width: 70, height: 84)
        if flagRect.intersects(visibleRect) {
            context.draw(SurvivalCodeRunNativeAssets.flag, in: flagRect)
        }
        for enemy in enemies where enemy.alive && enemy.rect.intersects(visibleRect) {
            let frameIndex = Int(enemy.anim) % SurvivalCodeRunNativeAssets.slimeFrames.count
            context.draw(SurvivalCodeRunNativeAssets.slimeFrames[frameIndex], in: enemy.rect)
        }
        drawJumpFeedback(context: &context)
        let playerFootY = player.y + 42
        let playerCenterX = player.x + 17
        let playerDrawSize = CGSize(width: 43, height: 64)
        let playerRect = CGRect(
            x: playerCenterX - playerDrawSize.width / 2,
            y: playerFootY - playerDrawSize.height,
            width: playerDrawSize.width,
            height: playerDrawSize.height
        )
        let playerImage: Image
        if player.hurtTime > 0 {
            playerImage = SurvivalCodeRunNativeAssets.playerHurt
        } else if !player.onGround {
            playerImage = SurvivalCodeRunNativeAssets.playerFrames[min(3, SurvivalCodeRunNativeAssets.playerFrames.count - 1)]
        } else if abs(player.vx) > 0.3 {
            let frameCount = max(1, SurvivalCodeRunNativeAssets.playerFrames.count - 1)
            let frameIndex = max(0, Int(player.runPhase) % frameCount)
            playerImage = SurvivalCodeRunNativeAssets.playerFrames[frameIndex]
        } else {
            playerImage = SurvivalCodeRunNativeAssets.playerFrames[0]
        }
        let shouldBlink = player.invulnerableTime > 0 && Int(player.invulnerableTime * 20) % 2 == 0
        if !shouldBlink {
            if player.facing < 0 {
                context.translateBy(x: playerCenterX, y: 0)
                context.scaleBy(x: -1, y: 1)
                context.translateBy(x: -playerCenterX, y: 0)
                context.draw(playerImage, in: playerRect)
                context.translateBy(x: playerCenterX, y: 0)
                context.scaleBy(x: -1, y: 1)
                context.translateBy(x: -playerCenterX, y: 0)
            } else {
                context.draw(playerImage, in: playerRect)
            }
        }
        drawChordNameTexts(context: &context, playerCenterX: playerCenterX)
    }

    private func drawChordNameTexts(context: inout GraphicsContext, playerCenterX: CGFloat) {
        let headY = player.y - 12
        for text in chordNameTexts {
            let age = elapsed - text.startedAt
            guard age >= 0, age < text.lifetime else { continue }
            let progress = age / text.lifetime
            let alpha = 1 - progress
            let offsetY = -40 * progress
            let position = CGPoint(x: playerCenterX, y: headY + offsetY)
            context.draw(
                Text(text.text)
                    .font(.jazzifySystem(size: 26, weight: .bold))
                    .foregroundColor(Color(red: 0.85, green: 0.95, blue: 1.00).opacity(Double(alpha))),
                at: position
            )
        }
    }

    private func drawJumpFeedback(context: inout GraphicsContext) {
        guard let effect = jumpFeedbackEffect else { return }
        let rawProgress = (elapsed - effect.startedAt) / effect.duration
        guard rawProgress >= 0, rawProgress <= 1 else { return }

        let progress = CGFloat(rawProgress)
        let inverseProgress = 1 - progress
        let easeOut = 1 - inverseProgress * inverseProgress * inverseProgress
        let fade = 1 - progress
        let center = CGPoint(x: effect.x, y: effect.y - 2)
        let radiusX = 18 + 24 * easeOut
        let radiusY = 5 + 7 * easeOut
        let outerRect = CGRect(
            x: center.x - radiusX,
            y: center.y - radiusY,
            width: radiusX * 2,
            height: radiusY * 2
        )
        let innerRect = CGRect(
            x: center.x - radiusX * 0.68,
            y: center.y - radiusY * 0.72,
            width: radiusX * 1.36,
            height: radiusY * 1.44
        )

        context.stroke(
            Path(ellipseIn: outerRect),
            with: .color(Color(red: 0.50, green: 0.92, blue: 1.00).opacity(Double(0.48 * fade))),
            lineWidth: 2
        )
        context.stroke(
            Path(ellipseIn: innerRect),
            with: .color(Color(red: 1.00, green: 0.87, blue: 0.45).opacity(Double(0.38 * fade))),
            lineWidth: 1
        )

        for particle in Self.jumpFeedbackParticles {
            let spread = 0.72 + easeOut * 0.38
            let position = CGPoint(
                x: center.x + particle.dx * spread,
                y: center.y + particle.dy - progress * 14
            )
            context.draw(
                Text(particle.symbol)
                    .font(.jazzifySystem(size: 13, weight: .bold))
                    .foregroundColor(particle.color.opacity(Double(0.56 * fade))),
                at: position
            )
        }
    }

    private func drawBackground(context: inout GraphicsContext, visibleRect: CGRect) {
        let imageAspect: CGFloat = 1672.0 / 941.0
        let viewportAspect = visibleRect.width / max(visibleRect.height, 1)
        let drawSize: CGSize
        if viewportAspect > imageAspect {
            drawSize = CGSize(width: visibleRect.width, height: visibleRect.width / imageAspect)
        } else {
            drawSize = CGSize(width: visibleRect.height * imageAspect, height: visibleRect.height)
        }
        let drawRect = CGRect(
            x: visibleRect.midX - drawSize.width / 2,
            y: visibleRect.midY - drawSize.height / 2,
            width: drawSize.width,
            height: drawSize.height
        )
        context.draw(SurvivalCodeRunNativeAssets.background, in: drawRect)
    }

    private func tick(deltaTime: TimeInterval) {
        guard isViewActive, status == .playing, !showSettings else { return }
        let dt = min(1.0 / 20.0, max(0, deltaTime))
        elapsed += dt
        let step = CGFloat(dt * 60)
        var nextPlayer = player
        let effectiveInputX = autoRun ? CGFloat(1) : inputX
        if abs(effectiveInputX) > 0.08 {
            nextPlayer.vx = max(-SurvivalCodeRunNativeRules.walkMax, min(SurvivalCodeRunNativeRules.walkMax, nextPlayer.vx + SurvivalCodeRunNativeRules.walkAccel * effectiveInputX * step))
            nextPlayer.facing = effectiveInputX >= 0 ? 1 : -1
        } else {
            let decel = (nextPlayer.onGround ? SurvivalCodeRunNativeRules.groundDecel : SurvivalCodeRunNativeRules.airDecel) * step
            if abs(nextPlayer.vx) <= decel { nextPlayer.vx = 0 } else { nextPlayer.vx -= nextPlayer.vx.sign == .minus ? -decel : decel }
        }
        nextPlayer.vy = min(SurvivalCodeRunNativeRules.maxFall, nextPlayer.vy + SurvivalCodeRunNativeRules.gravity * step)
        nextPlayer.runPhase += abs(nextPlayer.vx) * 0.035 * step
        nextPlayer = updateCoyoteFrames(player: nextPlayer)
        let jumpResult = processJumpBuffer(player: nextPlayer, pendingJumpChordName: pendingJumpChordName)
        nextPlayer = jumpResult.player
        pendingJumpChordName = jumpResult.pendingJumpChordName
        if let feedback = jumpResult.jumpFeedbackEffect {
            jumpFeedbackEffect = feedback
        }
        if let chordText = jumpResult.newChordNameText {
            chordNameTexts.append(chordText)
        }
        chordNameTexts.removeAll { elapsed - $0.startedAt >= $0.lifetime }
        let movedPlayer = movePlayer(player: nextPlayer, step: step)
        nextPlayer = movedPlayer.player
        if movedPlayer.fellOffWorld {
            player = nextPlayer
            failRun()
            return
        }
        nextPlayer.invulnerableTime = max(0, nextPlayer.invulnerableTime - dt)
        nextPlayer.hurtTime = max(0, nextPlayer.hurtTime - dt)
        player = nextPlayer
        enemies = SurvivalCodeRunNativeEngine.moveEnemies(
            enemies: enemies,
            solids: mapSpec.solids,
            step: step
        )
        resolveHazards(step: step)
        frameTick &+= 1
        if hasReachedGoal() { finish(.clear) }
    }

    private struct CodeRunJumpBufferResult {
        var player: SurvivalCodeRunNativePlayer
        var jumpFeedbackEffect: SurvivalCodeRunJumpFeedbackEffect?
        var newChordNameText: SurvivalCodeRunChordNameText?
        var pendingJumpChordName: String?
    }

    private struct CodeRunMovePlayerResult {
        var player: SurvivalCodeRunNativePlayer
        var fellOffWorld: Bool
    }

    private func updateCoyoteFrames(player: SurvivalCodeRunNativePlayer) -> SurvivalCodeRunNativePlayer {
        var next = player
        if next.onGround {
            next.coyoteFrames = SurvivalCodeRunNativeRules.coyoteFrames
        } else if next.coyoteFrames > 0 {
            next.coyoteFrames -= 1
        }
        return next
    }

    private func processJumpBuffer(
        player: SurvivalCodeRunNativePlayer,
        pendingJumpChordName: String?
    ) -> CodeRunJumpBufferResult {
        guard player.jumpBufferFrames > 0 else {
            return CodeRunJumpBufferResult(
                player: player,
                jumpFeedbackEffect: nil,
                newChordNameText: nil,
                pendingJumpChordName: pendingJumpChordName
            )
        }
        if canExecuteBufferedJump(player: player) {
            return applyBufferedJump(player: player, pendingJumpChordName: pendingJumpChordName)
        }
        var next = player
        next.jumpBufferFrames -= 1
        let clearedPending = next.jumpBufferFrames <= 0 ? nil : pendingJumpChordName
        return CodeRunJumpBufferResult(
            player: next,
            jumpFeedbackEffect: nil,
            newChordNameText: nil,
            pendingJumpChordName: clearedPending
        )
    }

    private func canExecuteBufferedJump(player: SurvivalCodeRunNativePlayer) -> Bool {
        if player.chordLockedUntilLanding || player.jumpCount >= 2 { return false }
        return true
    }

    private func applyBufferedJump(
        player: SurvivalCodeRunNativePlayer,
        pendingJumpChordName: String?
    ) -> CodeRunJumpBufferResult {
        var next = player
        let feedback = SurvivalCodeRunJumpFeedbackEffect(
            x: next.x + 17,
            y: next.y + 42,
            startedAt: elapsed,
            duration: SurvivalCodeRunNativeRules.jumpFeedbackDuration
        )
        let chordText = pendingJumpChordName.map {
            SurvivalCodeRunChordNameText(
                text: $0,
                startedAt: elapsed,
                lifetime: SurvivalCodeRunNativeRules.chordNameTextLifetime
            )
        }
        next.vy = SurvivalCodeRunNativeRules.jumpVelocity
        next.onGround = false
        next.jumpCount += 1
        next.coyoteFrames = 0
        next.jumpBufferFrames = 0
        if next.jumpCount >= 2 {
            next.chordLockedUntilLanding = true
            completedPitchClasses.removeAll()
        }
        return CodeRunJumpBufferResult(
            player: next,
            jumpFeedbackEffect: feedback,
            newChordNameText: chordText,
            pendingJumpChordName: nil
        )
    }

    private func movePlayer(player: SurvivalCodeRunNativePlayer, step: CGFloat) -> CodeRunMovePlayerResult {
        var next = player
        var rect = CGRect(x: next.x + next.vx * step, y: next.y, width: 34, height: 42)
        for solid in mapSpec.solids where solid.kind != .platform && rect.intersects(solid.rect) {
            if next.vx > 0 { rect.origin.x = solid.rect.minX - rect.width }
            if next.vx < 0 { rect.origin.x = solid.rect.maxX }
            next.vx = 0
        }
        next.x = max(0, min(mapSpec.worldWidth - rect.width, rect.origin.x))
        rect = CGRect(x: next.x, y: next.y + next.vy * step, width: 34, height: 42)
        next.onGround = false
        for solid in mapSpec.solids where rect.intersects(solid.rect) {
            if solid.kind == .platform && !canLandOnPlatform(player: next, solid: solid) { continue }
            if next.vy > 0 {
                rect.origin.y = solid.rect.minY - rect.height
                next.vy = 0
                next.onGround = true
                next.jumpCount = 0
                next.chordLockedUntilLanding = false
            } else if next.vy < 0 {
                rect.origin.y = solid.rect.maxY
                next.vy = 0
            }
        }
        next.y = rect.origin.y
        return CodeRunMovePlayerResult(player: next, fellOffWorld: next.y > mapSpec.worldHeight + 96)
    }

    private func canLandOnPlatform(player: SurvivalCodeRunNativePlayer, solid: SurvivalCodeRunNativeSolid) -> Bool {
        solid.kind == .platform
            && player.vy > 0
            && player.y + 42 <= solid.rect.minY + SurvivalCodeRunNativeRules.oneWayPlatformLandingEpsilon
    }

    private func hasReachedGoal() -> Bool {
        guard let goalY = mapSpec.goalY else {
            return player.x + 17 >= mapSpec.goalX
        }
        return player.x < mapSpec.goalX + mapSpec.tile + 16
            && player.x + 34 > mapSpec.goalX
            && player.y < goalY + 84
            && player.y + 42 > goalY
    }

    private func resolveHazards(step: CGFloat) {
        guard player.invulnerableTime <= 0 else { return }
        let rect = CGRect(x: player.x, y: player.y, width: 34, height: 42)
        if let spike = mapSpec.spikes.first(where: { rect.intersects($0) }) {
            applyDamage(sourceCenterX: spike.midX)
            return
        }
        switch SurvivalCodeRunNativeEngine.resolveEnemyContact(
            enemies: enemies,
            playerRect: rect,
            playerVy: player.vy,
            step: step
        ) {
        case .none:
            break
        case .stomped(let nextEnemies):
            enemies = nextEnemies
            var nextPlayer = player
            nextPlayer.vy = SurvivalCodeRunNativeRules.stompBounce
            nextPlayer.onGround = false
            nextPlayer.jumpCount = 0
            nextPlayer.chordLockedUntilLanding = false
            player = nextPlayer
        case .damaged(let sourceCenterX):
            applyDamage(sourceCenterX: sourceCenterX)
        }
    }

    private func noteOn(_ midi: Int, playPiano: Bool = true) {
        if playPiano {
            audio.pianoNoteOnRealtime(midi: midi, velocity: 100)
        }
        heldKeys.insert(midi)
        guard status == .playing, !player.chordLockedUntilLanding, let chord = currentChord else { return }
        let pc = Self.pitchClass(midi)
        let sequential = false
        if sequential {
            let prefix = orderedCompletedPrefix(for: chord)
            guard SurvivalChordResolver.acceptsSequentialInput(
                inputPc: pc,
                inputPitchClasses: prefix,
                target: chord
            ) else { return }
        } else {
            guard chord.pitchClasses.contains(pc) else { return }
        }
        completedPitchClasses.insert(pc)
        if Set(chord.pitchClasses).isSubset(of: completedPitchClasses) {
            audio.playSynthBassRoot(midi: 36 + chord.rootPitchClass)
            triggerJump(chordName: chord.displayName)
            advanceChordAfterCompletion(completedChordId: chord.id)
            completedPitchClasses.removeAll()
        }
    }

    private func orderedCompletedPrefix(for chord: SurvivalResolvedChord) -> [Int] {
        let ordered = SurvivalChordResolver.orderedPitchClasses(from: chord)
        var prefix: [Int] = []
        for pitchClass in ordered {
            guard completedPitchClasses.contains(pitchClass) else { break }
            prefix.append(pitchClass)
        }
        return prefix
    }

    private func advanceChordAfterCompletion(completedChordId: String) {
        if isRandomStage {
            let advanced = randomNextChord
                ?? SurvivalGameEngine.pickRandomResolvedChord(
                    allowedChordIds: stage.allowedChords,
                    excludingId: completedChordId,
                    overrides: randomChordOverrides
                )
            let following = advanced.flatMap { next in
                SurvivalGameEngine.pickRandomResolvedChord(
                    allowedChordIds: stage.allowedChords,
                    excludingId: next.id,
                    overrides: randomChordOverrides
                )
            }
            randomCurrentChord = advanced
            randomNextChord = following
            return
        }
        currentChordIndex = progressionChords.isEmpty
            ? 0
            : (currentChordIndex + 1) % progressionChords.count
    }

    private func drawRandomChords(excludingId: String? = nil) {
        guard isRandomStage else {
            randomCurrentChord = nil
            randomNextChord = nil
            return
        }
        let current = SurvivalGameEngine.pickRandomResolvedChord(
            allowedChordIds: stage.allowedChords,
            excludingId: excludingId,
            overrides: randomChordOverrides
        )
        let next = current.flatMap { chord in
            SurvivalGameEngine.pickRandomResolvedChord(
                allowedChordIds: stage.allowedChords,
                excludingId: chord.id,
                overrides: randomChordOverrides
            )
        }
        randomCurrentChord = current
        randomNextChord = next
    }

    private func noteOff(_ midi: Int, playPiano: Bool = true) {
        if playPiano {
            audio.pianoNoteOffRealtime(midi: midi)
        }
        heldKeys.remove(midi)
    }

    private func triggerJump(chordName: String) {
        guard player.jumpCount < 2, !player.chordLockedUntilLanding else { return }
        var nextPlayer = player
        nextPlayer.jumpBufferFrames = SurvivalCodeRunNativeRules.jumpBufferFrames
        player = nextPlayer
        pendingJumpChordName = chordName
    }

    private func applyDamage(sourceCenterX: CGFloat) {
        guard status == .playing, player.invulnerableTime <= 0 else { return }
        let playerCenterX = player.x + 17
        let dir: CGFloat = playerCenterX < sourceCenterX ? -1 : 1
        var nextPlayer = player
        nextPlayer.hp -= 1
        nextPlayer.hurtTime = SurvivalCodeRunNativeRules.hurtDuration
        nextPlayer.invulnerableTime = SurvivalCodeRunNativeRules.damageInvulnerability
        nextPlayer.vx = dir * SurvivalCodeRunNativeRules.knockbackVX
        nextPlayer.vy = SurvivalCodeRunNativeRules.knockbackVY
        nextPlayer.onGround = false
        player = nextPlayer
        if player.hp <= 0 {
            failRun()
        }
    }

    private func failRun() {
        guard status == .playing else { return }
        finish(.failed)
    }

    private func applyMapSpec(_ nextMap: SurvivalCodeRunNativeMapSpec) {
        guard nextMap != mapSpec else { return }
        mapSpec = nextMap
        player = SurvivalCodeRunNativePlayer(x: nextMap.spawn.x, y: nextMap.spawn.y)
        enemies = nextMap.enemies()
        jumpFeedbackEffect = nil
        pendingJumpChordName = nil
        chordNameTexts.removeAll()
        completedPitchClasses.removeAll()
        heldKeys.removeAll()
    }

    private func finish(_ next: SurvivalCodeRunNativeStatus) {
        guard status == .playing else { return }
        status = next
        showResult = true
        audio.playEffect(next == .clear ? .stageClear : .stageGameOver)
        if next == .clear {
            submitClearIfNeeded()
        } else {
            submitFailureAttemptIfNeeded(status: next)
        }
    }

    private func resetRun() {
        player = SurvivalCodeRunNativePlayer(x: mapSpec.spawn.x, y: mapSpec.spawn.y)
        enemies = mapSpec.enemies()
        jumpFeedbackEffect = nil
        pendingJumpChordName = nil
        chordNameTexts.removeAll()
        elapsed = 0
        frameTick = 0
        status = .playing
        showResult = false
        submittedClear = false
        attemptSubmitGuard.reset()
        currentChordIndex = 0
        inputX = autoRun ? 1 : 0
        completedPitchClasses.removeAll()
        if isRandomStage {
            drawRandomChords()
        } else {
            randomCurrentChord = nil
            randomNextChord = nil
        }
        audio.start(playBackgroundMusic: true)
    }

    private func startAudioAndMidi(lifecycleID id: UUID) {
        audioStartupTask?.cancel()
        mapLoadTask?.cancel()
        MIDIManager.shared.refreshDevices()
        if isRandomStage {
            drawRandomChords()
        }
        audioStartupTask = Task {
            let config = (try? await SupabaseService.shared.fetchSurvivalStageConfig(difficulty: stage.difficulty.rawValue, stageType: stage.survivalBgmConfigStageType)) ?? .default
            await MainActor.run {
                guard lifecycleID == id, status == .playing else { return }
                audio.setBgmUrl(lessonRuntime?.bgmUrl ?? config.bgmUrl)
                audio.start(playBackgroundMusic: true)
            }
        }
        mapLoadTask = Task {
            let mapId = stage.resolvedCodeRunMapId(autoRun: autoRun)
            guard let row = try? await SupabaseService.shared.fetchSurvivalCodeRunMap(id: mapId),
                  let nextMap = SurvivalCodeRunNativeMapSpec.from(row: row)
            else { return }
            await MainActor.run {
                guard lifecycleID == id, status == .playing else { return }
                applyMapSpec(nextMap)
            }
        }
        midiSubscriptionHolder.cancel()
        midiSubscriptionHolder.subscription = NoteInputManager.shared.subscribe { status, data1, data2 in
            let messageType = status & 0xF0
            let note = Int(data1)
            let velocity = Int(data2)
            DispatchQueue.main.async {
                guard lifecycleID == id else { return }
                let playPiano = !NoteInputManager.shared.isVoiceInputActive
                if messageType == 0x90 && velocity > 0 { noteOn(note, playPiano: playPiano) }
                if messageType == 0x80 || (messageType == 0x90 && velocity == 0) { noteOff(note, playPiano: playPiano) }
            }
        }
    }

    private func recordAssignmentStartIfNeeded() {
        guard !assignmentStartRecorded,
              let lessonContext,
              lessonContext.target.isLesson,
              let userId = appState.profile?.id else {
            return
        }
        assignmentStartRecorded = true
        AnalyticsTracker.trackAssignmentStart(
            userId: userId,
            lessonId: lessonContext.lessonId,
            lessonSongId: lessonContext.lessonSongId,
            isPractice: false
        )
    }

    private func submitClearIfNeeded() {
        guard !hintMode, !submittedClear else { return }
        submittedClear = true
        let elapsedSec = elapsed
        Task {
            do {
                if let lessonContext {
                    try await SupabaseService.shared.recordAssignmentProgress(
                        target: lessonContext.target,
                        rank: "S",
                        clearConditions: lessonContext.clearConditions
                    )
                    return
                }
                if let playMapNodeId {
                    await MainActor.run {
                        onPlayMapCleared?(elapsedSec)
                    }
                    return
                }
                let userId = try await SupabaseService.shared.currentUserId()
                let first = try await SupabaseService.shared.upsertSurvivalStageClear(
                    userId: userId,
                    stageNumber: stage.stageNumber,
                    survivalTimeSeconds: Int(elapsedSec.rounded()),
                    finalLevel: 1,
                    enemiesDefeated: 0,
                    characterId: characterId,
                    totalStages: SurvivalStageCatalog.totalStages(in: stage.mapCategory),
                    mapCategory: stage.mapCategory
                )
                if first && stage.mapCategory != .lesson {
                    let badges = try await SupabaseService.shared.grantUserBadgesForEvent(event: "survival_stage_clear", mapCategory: stage.mapCategory.rawValue, stageNumber: stage.stageNumber)
                    await MainActor.run { PlayerLevelHub.shared.ingestAchievementBadges(badges, locale: locale) }
                }
                let award = try await SupabaseService.shared.awardPlayerXp(reason: "survival_stage_first_clear", sourceId: "\(stage.mapCategory.rawValue):\(stage.stageNumber)", amount: 80)
                await MainActor.run { PlayerLevelHub.shared.ingestAwardResponse(award, usesEnglishUi: locale != .ja) }
            } catch {
                /* Result UI remains available even if reporting fails. */
            }
        }
    }

    private func submitFailureAttemptIfNeeded(status nextStatus: SurvivalCodeRunNativeStatus) {
        guard !hintMode, let lessonContext, attemptSubmitGuard.tryClaim() else { return }
        let elapsedSec = Int(elapsed.rounded(.down))
        let hp = player.hp
        let statusLabel: String
        switch nextStatus {
        case .playing: statusLabel = "playing"
        case .clear: statusLabel = "clear"
        case .failed: statusLabel = "failed"
        }
        Task {
            await SupabaseService.shared.recordAssignmentAttempt(
                target: lessonContext.target,
                taskType: "survival",
                outcome: .gameOver,
                metrics: [
                    "elapsed_sec": .int(elapsedSec),
                    "player_hp": .int(hp),
                    "play_mode": .string("code_run"),
                    "status": .string(statusLabel)
                ]
            )
        }
    }

    private func formatElapsed() -> String {
        let sec = Int(elapsed.rounded())
        return String(format: "%d:%02d", sec / 60, sec % 60)
    }

    private static func pitchClass(_ midi: Int) -> Int { ((midi % 12) + 12) % 12 }
}

// MARK: - Stage intro (timed lines for stage 1)

@MainActor
private final class SurvivalStageIntroUIModel: ObservableObject {
    @Published var faiLine = ""
    @Published var jajiiLine = ""
    private let player = SurvivalStageIntroPlayer()

    func cancelAll() {
        player.cancel(setLineEmpty: { [weak self] in
            self?.faiLine = ""
            self?.jajiiLine = ""
        })
    }

    func loadAndSchedule(mapCategory: SurvivalMapCategory, locale: AppLocale) async {
        cancelAll()
        let script = await SupabaseService.shared.fetchSurvivalStageIntroScript(mapCategory: mapCategory)
        player.schedule(
            script: script,
            locale: locale,
            onFaiLine: { [weak self] text in self?.faiLine = text },
            onJajiiLine: { [weak self] text in self?.jajiiLine = text }
        )
    }
}

@MainActor
private final class SurvivalBlockBossIntroUIModel: ObservableObject {
    @Published var faiLine = ""
    @Published var jajiiLine = ""
    private let player = SurvivalStageIntroPlayer()

    func cancelAll() {
        player.cancel(setLineEmpty: { [weak self] in
            self?.faiLine = ""
            self?.jajiiLine = ""
        })
    }

    func loadAndSchedule(mapCategory: SurvivalMapCategory, locale: AppLocale) async {
        cancelAll()
        let script = await SupabaseService.shared.fetchSurvivalBlockBossIntroScript(mapCategory: mapCategory)
        player.schedule(
            script: script,
            locale: locale,
            onFaiLine: { [weak self] text in self?.faiLine = text },
            onJajiiLine: { [weak self] text in self?.jajiiLine = text }
        )
    }
}

@MainActor
private final class SurvivalStagePlayDialogueUIModel: ObservableObject {
    @Published var faiLine = ""
    @Published var jajiiLine = ""
    private let player = SurvivalStageIntroPlayer()

    func cancelAll() {
        player.cancel(setLineEmpty: { [weak self] in
            self?.faiLine = ""
            self?.jajiiLine = ""
        })
    }

    func loadAndSchedule(
        mapCategory: SurvivalMapCategory,
        stageNumber: Int,
        locale: AppLocale
    ) async {
        cancelAll()
        guard let script = await SupabaseService.shared.fetchSurvivalStagePlayDialogue(
            mapCategory: mapCategory,
            stageNumber: stageNumber
        ) else { return }
        scheduleScript(script, locale: locale)
    }

    func loadAndScheduleBalloonRush(stageId: UUID, locale: AppLocale) async {
        cancelAll()
        guard let script = await SupabaseService.shared.fetchBalloonRushPlayDialogue(stageId: stageId) else { return }
        scheduleScript(script, locale: locale)
    }

    private func scheduleScript(_ script: SurvivalStageIntroScriptPayload, locale: AppLocale) {
        player.schedule(
            script: script,
            locale: locale,
            onFaiLine: { [weak self] text in self?.faiLine = text },
            onJajiiLine: { [weak self] text in self?.jajiiLine = text }
        )
    }
}

// MARK: - Session-observing content view

struct SurvivalGameContent<Session: SurvivalPlaySession>: View {
    @ObservedObject var session: Session
    let stage: SurvivalStageDefinition
    var balloonRushPlayDialogueStageId: UUID?
    let locale: AppLocale
    let isDemo: Bool
    let externalJajiiBubbleText: String
    let externalPlayerBubbleText: String
    let onApplyHintModeAndRestart: ((Bool) -> Void)?


    @StateObject private var stageIntroUIModel = SurvivalStageIntroUIModel()
    @StateObject private var blockBossIntroUIModel = SurvivalBlockBossIntroUIModel()
    @StateObject private var playDialogueUIModel = SurvivalStagePlayDialogueUIModel()
    @State private var hudHeight: CGFloat = 72
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()

    private var vm: SurvivalViewModel { session.viewModel }

    private var wantsStageIntroTimedLines: Bool {
        !isDemo &&
            stage.stageNumber == 1 &&
            SurvivalMapCategory.descentDisplayCategories.contains(stage.mapCategory) &&
            !vm.uiSnapshot.scenario.isActive
    }

    /// 第一ブロック末尾ボス（ステージ1のイントロと同時実行しない）。
    private var wantsBlockBossTimedLines: Bool {
        !isDemo &&
            SurvivalMapCategory.descentDisplayCategories.contains(stage.mapCategory) &&
            vm.isBossStage &&
            stage.isFirstBlockBossStage &&
            !vm.uiSnapshot.scenario.isActive &&
            !wantsStageIntroTimedLines
    }

    private var wantsStagePlayDialogue: Bool {
        if balloonRushPlayDialogueStageId != nil {
            // 風船ラッシュは UI 制御のため scenario.isActive == true になり、
            // サバイバル本編のシナリオ台本とは別物なので isActive は見ない。
            return !isDemo
        }
        return !isDemo
            && stage.mapCategory == .basic
            && stage.stageNumber == 9901
            && !vm.uiSnapshot.scenario.isActive
            && !wantsStageIntroTimedLines
            && !wantsBlockBossTimedLines
    }

    private var faiTimedBubbleText: String {
        let external = externalPlayerBubbleText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !external.isEmpty { return external }
        if !playDialogueUIModel.faiLine.isEmpty { return playDialogueUIModel.faiLine }
        if !blockBossIntroUIModel.faiLine.isEmpty { return blockBossIntroUIModel.faiLine }
        return stageIntroUIModel.faiLine
    }

    private var jajiiTimedBubbleText: String {
        let trimmed = externalJajiiBubbleText.trimmingCharacters(in: .whitespacesAndNewlines)
        if !trimmed.isEmpty { return trimmed }
        if !playDialogueUIModel.jajiiLine.isEmpty { return playDialogueUIModel.jajiiLine }
        if !blockBossIntroUIModel.jajiiLine.isEmpty { return blockBossIntroUIModel.jajiiLine }
        return stageIntroUIModel.jajiiLine
    }

    private var balloonRushStaffPayload: SurvivalStageCenterStaffPayload? {
        guard let balloonSession = session as? BalloonRushGameSession else {
            return nil
        }
        return SurvivalStageCenterStaffPayload.make(from: balloonSession.gameLoop, grandStaffMode: stage.grandStaffMode)
    }

    private var balloonRushStaffVisible: Bool {
        guard session is BalloonRushGameSession,
              !vm.uiSnapshot.scenario.hideStaff else {
            return false
        }
        if let balloonStaff = balloonRushStaffPayload, !balloonStaff.voicingNames.isEmpty {
            return true
        }
        return false
    }

    var body: some View {
        ZStack(alignment: .top) {
            SurvivalSceneContainer(
                session: session,
                faiBubbleText: faiTimedBubbleText,
                jajiiBubbleText: jajiiTimedBubbleText,
                speechBubblesBelowCharacter: vm.uiSnapshot.scenario.speechBubblesBelowCharacter
            )
                .ignoresSafeArea()

            SurvivalJoystickRepresentable(
                hitMask: .full,
                isInteractive: vm.uiSnapshot.phase == .playing && !vm.isPaused && !vm.uiSnapshot.scenario.disableJoystick
            ) { analog in
                session.input.setAnalog(analog)
            }
            .allowsHitTesting(vm.uiSnapshot.phase == .playing && !vm.isPaused && !vm.uiSnapshot.scenario.disableJoystick)

            if vm.uiSnapshot.phase == .playing,
               !vm.isPaused,
               !vm.uiSnapshot.scenario.hideStaff,
               let balloonStaff = balloonRushStaffPayload,
               !balloonStaff.voicingNames.isEmpty {
                SurvivalStageCenterStaffOverlay(
                    payload: balloonStaff,
                    hudHeight: hudHeight,
                    unpressedNoteOpacity: vm.uiSnapshot.unpressedNoteOpacity,
                    hideChordLabel: stage.hideChordNamesInBattle
                )
                .allowsHitTesting(false)
            } else if vm.uiSnapshot.phase == .playing,
               !vm.isPaused,
               !vm.uiSnapshot.scenario.hideStaff,
               scenarioStaffSnapshot == nil,
               let phraseStaff = vm.phraseStaffSnapshot {
                SurvivalPhraseStaffOverlay(snapshot: phraseStaff, hudHeight: hudHeight)
                    .allowsHitTesting(false)
            } else if vm.uiSnapshot.phase == .playing,
               !vm.isPaused,
               !vm.uiSnapshot.scenario.hideStaff,
               !vm.uiSnapshot.scenario.suppressScenarioStaff,
               scenarioStaffSnapshot == nil,
               let staffPayload = SurvivalStageCenterStaffPayload.make(from: vm.uiSnapshot),
               !staffPayload.voicingNames.isEmpty {
                SurvivalStageCenterStaffOverlay(
                    payload: staffPayload,
                    hudHeight: hudHeight,
                    unpressedNoteOpacity: vm.uiSnapshot.unpressedNoteOpacity,
                    hideChordLabel: stage.hideChordNamesInBattle
                )
                .allowsHitTesting(false)
            }

            VStack(spacing: 0) {
                SurvivalHUDView(
                    uiSnapshot: vm.uiSnapshot,
                    bossHud: vm.bossHud,
                    isPaused: vm.isPaused,
                    stage: stage,
                    enemyQuotaOverride: session.playLoopFacade.effectiveStageKillQuota,
                    locale: locale,
                    onTogglePause: { session.togglePause() }
                )
                Spacer()
            }
            .onPreferenceChange(SurvivalHUDHeightKey.self) { hudHeight = $0 }

            if session is BalloonRushGameSession,
               vm.uiSnapshot.phase == .playing,
               !vm.isPaused {
                let staffBandHeight = BalloonRushStatusOverlayLayout.staffBandHeight(
                    stageType: stage.stageType,
                    staffVisible: balloonRushStaffVisible
                )
                BalloonRushStatusOverlay(
                    remainingSeconds: vm.uiSnapshot.remainingSecondsCoarse,
                    remainingCount: max(
                        0,
                        session.playLoopFacade.effectiveStageKillQuota - vm.uiSnapshot.enemiesDefeated
                    ),
                    locale: locale,
                    topInset: BalloonRushStatusOverlayLayout.topInset(
                        hudHeight: hudHeight,
                        staffBandHeight: staffBandHeight
                    )
                )
                .equatable()
            }

            if let staffSnapshot = scenarioStaffSnapshot {
                VStack(spacing: 0) {
                    SurvivalScenarioStaffPanel(snapshot: staffSnapshot)
                        .padding(.top, 48)
                    Spacer()
                }
                .allowsHitTesting(false)
            }

            if !vm.uiSnapshot.scenario.hideComboBadge {
                VStack {
                    Spacer()
                    HStack {
                        Spacer()
                        SurvivalComboBadgeView(comboCount: vm.uiSnapshot.comboCount)
                            .padding(Edge.Set.trailing, 16)
                            .padding(Edge.Set.bottom, 140)
                    }
                }
                .allowsHitTesting(false)
            }

            if !vm.uiSnapshot.scenario.hideChordPad {
                VStack {
                    Spacer()
                    chordPadBar
                }
            }

            if vm.isPaused && vm.uiSnapshot.phase == .playing && !vm.uiSnapshot.scenario.hidePauseButton {
                pauseOverlay
            }

            if vm.uiSnapshot.phase != .playing && !vm.uiSnapshot.scenario.disableResultScreen {
                resultOverlay
            }
        }
        .syncPianoKeyboardDisplayMode($keyboardDisplayMode)
        .onChange(of: keyboardDisplayMode) { newMode in
            refreshKeyboardDisplayRangeForMode(newMode)
        }
        .onChange(of: ObjectIdentifier(session)) { _ in
            stageIntroUIModel.cancelAll()
            blockBossIntroUIModel.cancelAll()
            playDialogueUIModel.cancelAll()
        }
        .onChange(of: session.viewModel.sceneRestartGeneration) { _ in
            rescheduleStageIntroTimedLinesIfEligible()
            rescheduleBlockBossIntroTimedLinesIfEligible()
            reschedulePlayDialogueTimedLinesIfEligible()
        }
        .onChange(of: vm.uiSnapshot.phase) { phase in
            if wantsStageIntroTimedLines {
                if phase != .playing {
                    stageIntroUIModel.cancelAll()
                }
            } else {
                stageIntroUIModel.cancelAll()
            }

            if wantsBlockBossTimedLines {
                if phase != .playing {
                    blockBossIntroUIModel.cancelAll()
                }
            } else {
                blockBossIntroUIModel.cancelAll()
            }

            if wantsStagePlayDialogue {
                if phase != .playing {
                    playDialogueUIModel.cancelAll()
                }
            } else {
                playDialogueUIModel.cancelAll()
            }
        }
        .onAppear {
            rescheduleStageIntroTimedLinesIfEligible()
            rescheduleBlockBossIntroTimedLinesIfEligible()
            reschedulePlayDialogueTimedLinesIfEligible()
        }
        .onDisappear {
            stageIntroUIModel.cancelAll()
            blockBossIntroUIModel.cancelAll()
            playDialogueUIModel.cancelAll()
        }
    }

    private func refreshKeyboardDisplayRangeForMode(_ mode: PianoKeyboardDisplayMode) {
        if let survivalSession = session as? SurvivalGameSession {
            survivalSession.gameLoop.refreshKeyboardDisplayRange(displayMode: mode)
            vm.syncKeyboardScrollAnchor(from: survivalSession.gameLoop)
        } else if let balloonSession = session as? BalloonRushGameSession {
            balloonSession.gameLoop.refreshKeyboardDisplayRange(displayMode: mode)
            vm.updateChordPadDisplayRange(balloonSession.gameLoop.keyboardDisplayRange)
        }
    }

    private func reschedulePlayDialogueTimedLinesIfEligible() {
        guard wantsStagePlayDialogue else {
            playDialogueUIModel.cancelAll()
            return
        }
        DispatchQueue.main.async {
            guard self.vm.uiSnapshot.phase == .playing else {
                self.playDialogueUIModel.cancelAll()
                return
            }
            Task { @MainActor in
                if let brId = self.balloonRushPlayDialogueStageId {
                    await self.playDialogueUIModel.loadAndScheduleBalloonRush(
                        stageId: brId,
                        locale: self.locale
                    )
                } else {
                    await self.playDialogueUIModel.loadAndSchedule(
                        mapCategory: self.stage.mapCategory,
                        stageNumber: self.stage.stageNumber,
                        locale: self.locale
                    )
                }
            }
        }
    }

    private func rescheduleStageIntroTimedLinesIfEligible() {
        guard wantsStageIntroTimedLines else {
            stageIntroUIModel.cancelAll()
            return
        }
        DispatchQueue.main.async {
            guard self.vm.uiSnapshot.phase == .playing else {
                self.stageIntroUIModel.cancelAll()
                return
            }
            Task { @MainActor in
                await self.stageIntroUIModel.loadAndSchedule(
                    mapCategory: self.stage.mapCategory,
                    locale: self.locale
                )
            }
        }
    }

    private func rescheduleBlockBossIntroTimedLinesIfEligible() {
        guard wantsBlockBossTimedLines else {
            blockBossIntroUIModel.cancelAll()
            return
        }
        DispatchQueue.main.async {
            guard self.vm.uiSnapshot.phase == .playing else {
                self.blockBossIntroUIModel.cancelAll()
                return
            }
            Task { @MainActor in
                await self.blockBossIntroUIModel.loadAndSchedule(
                    mapCategory: self.stage.mapCategory,
                    locale: self.locale
                )
            }
        }
    }

    private var chordPadBar: some View {
        SurvivalChordPadView(
            snapshot: SurvivalChordPadSnapshot(
                hintMidis: vm.chordPadHintMidis,
                nextHintMidis: vm.chordPadNextHintMidis,
                completedHintMidis: vm.chordPadCompletedHintMidis,
                hintPendingOpacity: vm.chordPadHintPendingOpacity,
                midiHeldKeys: vm.midiHeldKeys,
                isEnabled: vm.uiSnapshot.phase == .playing && !vm.isPaused,
                scrollAnchorMidi: vm.chordPadScrollAnchorMidi
            ),
            displayRange: vm.chordPadDisplayRange,
            onPress: { session.chordPadNoteOn($0, velocity: 100) },
            onRelease: { session.chordPadNoteOff($0) }
        )
        .equatable()
        .ignoresSafeArea(.container, edges: .horizontal)
        .padding(.bottom, 8)
    }

    private var scenarioStaffSnapshot: SurvivalScenarioStaffPanel.Snapshot? {
        if balloonRushPlayDialogueStageId != nil {
            return nil
        }
        let sc = vm.uiSnapshot.scenario
        guard sc.isActive, !sc.hideStaff else { return nil }
        guard !sc.suppressScenarioStaff else { return nil }
        guard session.playLoopFacade.phraseStaffSnapshot() == nil else { return nil }
        guard vm.uiSnapshot.slots.indices.contains(1) else { return nil }
        let slot = vm.uiSnapshot.slots[1]
        guard slot.isEnabled else { return nil }
        guard let chord = slot.chord,
              let staffNames = chord.progressionStaffVoicingNames,
              !staffNames.isEmpty else {
            return nil
        }
        let staves = chord.progressionStaffVoicingStaves
        let perNoteStaves: [Int]? = {
            guard let staves, staves.count == staffNames.count else { return nil }
            return staves
        }()
        return SurvivalScenarioStaffPanel.Snapshot(
            chordDisplayName: chord.displayName,
            voicingNames: staffNames,
            keyFifths: chord.progressionStaffKeyFifths ?? 0,
            correctPitchClasses: SurvivalChordResolver.correctNotes(
                inputPitchClasses: slot.inputPitchClasses,
                target: chord
            ),
            staffClef: sc.scenarioStaffClef,
            voicingStavesPerNote: perNoteStaves
        )
    }

    // MARK: - Overlays

    private var pauseOverlay: some View {
        ZStack {
            Color.black.opacity(0.6).ignoresSafeArea()
            SurvivalPauseSettingsSheet(
                locale: locale,
                isDemo: isDemo,
                stageRunMode: (isDemo || stage.survivalUsesCompositePhrasePattern) ? nil : onApplyHintModeAndRestart.map { restart in
                    SurvivalStageRunModeConfig(
                        hintMode: session.currentHintMode,
                        onApplyHintModeAndRestart: restart
                    )
                },
                onResume: { session.togglePause() },
                onExit: { session.requestExit() }
            )
        }
    }

    private var resultOverlay: some View {
        let isCleared = vm.uiSnapshot.phase == .cleared
        return ZStack {
            Color.black.opacity(0.6).ignoresSafeArea()
            SurvivalGameResultView(
                isCleared: isCleared,
                stage: stage,
                enemiesDefeated: vm.uiSnapshot.enemiesDefeated,
                enemiesDefeatedQuota: session.playLoopFacade.effectiveStageKillQuota,
                enemiesDefeatedLabel: balloonRushPlayDialogueStageId != nil
                    ? L10n.t("survival.balloonsLabel", locale: locale, namespace: "game")
                    : L10n.t("survival.enemiesDefeated", locale: locale, namespace: "game"),
                elapsedSeconds: vm.uiSnapshot.elapsedSecondsRounded,
                playerHp: vm.uiSnapshot.hp,
                playerMaxHp: vm.uiSnapshot.maxHp,
                hintMode: session.currentHintMode,
                isBossStage: vm.isBossStage,
                locale: locale,
                clearReportInFlight: vm.clearReportInFlight,
                clearReportError: vm.clearReportError,
                isDemo: isDemo,
                onRetry: { session.restartSameStage(hintMode: nil) },
                onExit: { session.requestExit() }
            )
        }
    }
}

// MARK: - Stage center staff (slots removed; matches Web SurvivalGameScreen overlay)

private struct SurvivalStageCenterStaffPayload: Equatable {
    let chordDisplayName: String
    let voicingNames: [String]
    let keyFifths: Int
    let correctPitchClasses: [Int]
    let staffClef: Int
    /// 中央スタッフ用。`progressionStaffVoicingStaves` があれば構成音単位。
    let voicingStavesPerNote: [Int]?
    /// DB `grand_staff_mode`。demo 準拠の大譜表レイアウト切替用。
    let grandStaffMode: Bool

    private static func resolvedVoicingStaves(
        chord: SurvivalResolvedChord,
        staffNames: [String],
        grandStaffMode: Bool
    ) -> [Int]? {
        SurvivalResolvedChord.displayVoicingStavesPerNote(
            voicingNames: staffNames,
            storedStaves: chord.progressionStaffVoicingStaves,
            midiNotesAscending: chord.midiNotes.sorted(),
            grandStaffMode: grandStaffMode
        )
    }

    static func make(from snapshot: SurvivalUISnapshot) -> Self? {
        guard snapshot.slots.indices.contains(1) else { return nil }
        let slot = snapshot.slots[1]
        guard slot.isEnabled else { return nil }

        if let chord = slot.chord,
           chord.quality == .progression,
           let staffNames = chord.progressionStaffVoicingNames,
           !staffNames.isEmpty,
           let keyFf = chord.progressionStaffKeyFifths {
            let pcs = SurvivalChordResolver.correctNotes(
                inputPitchClasses: slot.inputPitchClasses,
                target: chord
            )
            return Self(
                chordDisplayName: chord.displayName,
                voicingNames: staffNames,
                keyFifths: keyFf,
                correctPitchClasses: pcs,
                staffClef: 2,
                voicingStavesPerNote: resolvedVoicingStaves(
                    chord: chord,
                    staffNames: staffNames,
                    grandStaffMode: snapshot.grandStaffMode
                ),
                grandStaffMode: snapshot.grandStaffMode
            )
        }

        if snapshot.stageType != .progression,
           let chord = slot.chord,
           chord.quality != .progression,
           let directVoicing = SurvivalRandomHintStaff.directVoicing(for: chord) {
            let pcs = SurvivalChordResolver.correctNotes(
                inputPitchClasses: slot.inputPitchClasses,
                target: chord
            )
            return Self(
                chordDisplayName: chord.displayName,
                voicingNames: directVoicing.names,
                keyFifths: directVoicing.keyFifths,
                correctPitchClasses: pcs,
                staffClef: 1,
                voicingStavesPerNote: nil,
                grandStaffMode: snapshot.grandStaffMode
            )
        }

        return nil
    }

    @MainActor
    static func make(from loop: BalloonRushGameLoop, grandStaffMode: Bool) -> Self? {
        guard loop.slots.indices.contains(SurvivalSlotIndex.B.rawValue) else { return nil }
        let slot = loop.slots[SurvivalSlotIndex.B.rawValue]
        guard slot.isEnabled, let chord = slot.chord else { return nil }
        let pcs = SurvivalChordResolver.correctNotes(
            inputPitchClasses: slot.inputPitchClasses,
            target: chord
        )

        if chord.quality == .progression,
           let staffNames = chord.progressionStaffVoicingNames,
           !staffNames.isEmpty,
           let keyFf = chord.progressionStaffKeyFifths {
            return Self(
                chordDisplayName: chord.displayName,
                voicingNames: staffNames,
                keyFifths: keyFf,
                correctPitchClasses: pcs,
                staffClef: 2,
                voicingStavesPerNote: resolvedVoicingStaves(
                    chord: chord,
                    staffNames: staffNames,
                    grandStaffMode: grandStaffMode
                ),
                grandStaffMode: grandStaffMode
            )
        }

        if chord.quality != .progression,
           let directVoicing = SurvivalRandomHintStaff.directVoicing(for: chord) {
            return Self(
                chordDisplayName: chord.displayName,
                voicingNames: directVoicing.names,
                keyFifths: directVoicing.keyFifths,
                correctPitchClasses: pcs,
                staffClef: 1,
                voicingStavesPerNote: nil,
                grandStaffMode: grandStaffMode
            )
        }

        return nil
    }
}

private struct SurvivalStageCenterStaffOverlay: View {
    let payload: SurvivalStageCenterStaffPayload
    let hudHeight: CGFloat
    let unpressedNoteOpacity: CGFloat
    let hideChordLabel: Bool

    private var usesGrandStaffLayout: Bool {
        if payload.grandStaffMode {
            return true
        }
        return SurvivalStaffOverlayLayout.usesGrandStaff(voicingStavesPerNote: payload.voicingStavesPerNote)
    }

    private var isGrandStaffLayout: Bool {
        payload.grandStaffMode || usesGrandStaffLayout
    }

    var body: some View {
        let isPad = SurvivalStaffOverlayLayout.isPad
        SurvivalProgressionStaffView(
            chordDisplayName: payload.chordDisplayName,
            voicingNames: payload.voicingNames,
            keyFifths: payload.keyFifths,
            correctPitchClasses: payload.correctPitchClasses,
            staffClef: payload.staffClef,
            unpressedNoteOpacity: unpressedNoteOpacity,
            compactVerticalLayout: !payload.grandStaffMode,
            voicingStavesPerNote: payload.voicingStavesPerNote,
            staffSpacingScale: SurvivalStaffOverlayLayout.staffSpacingScale,
            hideChordLabels: hideChordLabel
        )
        .frame(
            maxWidth: payload.grandStaffMode
                ? SurvivalStaffOverlayLayout.scenarioStaffMaxWidth(isPad: isPad)
                : SurvivalStaffOverlayLayout.centerStaffMaxWidth(isPad: isPad),
            maxHeight: payload.grandStaffMode
                ? SurvivalStaffOverlayLayout.scenarioStaffMaxHeight(isPad: isPad, grandStaff: usesGrandStaffLayout)
                : SurvivalStaffOverlayLayout.centerStaffMaxHeight(isPad: isPad, grandStaff: usesGrandStaffLayout),
            alignment: .top
        )
        .modifier(SurvivalBattleStaffOverlayPlacement(hudHeight: hudHeight, grandStaff: isGrandStaffLayout))
    }
}

private struct SurvivalPhraseStaffOverlay: View {
    let snapshot: SurvivalPhraseStaffSnapshot
    let hudHeight: CGFloat

    private var grandStaff: Bool {
        SurvivalStaffOverlayLayout.usesGrandStaff(notes: snapshot.currentChord?.notes)
    }

    var body: some View {
        let isPad = SurvivalStaffOverlayLayout.isPad
        SurvivalPhraseStaffView(
            snapshot: snapshot,
            staffSpacingScale: SurvivalStaffOverlayLayout.staffSpacingScale
        )
        .frame(
            maxWidth: SurvivalStaffOverlayLayout.centerStaffMaxWidth(isPad: isPad),
            maxHeight: SurvivalStaffOverlayLayout.centerStaffMaxHeight(isPad: isPad, grandStaff: grandStaff),
            alignment: .top
        )
        .modifier(SurvivalBattleStaffOverlayPlacement(hudHeight: hudHeight, grandStaff: grandStaff))
    }
}

private struct SurvivalScenarioStaffPanel: View, Equatable {
    struct Snapshot: Equatable {
        let chordDisplayName: String
        let voicingNames: [String]
        let keyFifths: Int
        let correctPitchClasses: [Int]
        let staffClef: Int
        /// 1=ト音・2=ヘ音。`voicingNames` と同長のとき大譜表。
        let voicingStavesPerNote: [Int]?
    }

    let snapshot: Snapshot

    private var usesGrandStaffLayout: Bool {
        guard let staves = snapshot.voicingStavesPerNote, staves.count == snapshot.voicingNames.count else {
            return false
        }
        return staves.contains(1) && staves.contains(2)
    }

    var body: some View {
        let isPad = SurvivalStaffOverlayLayout.isPad
        SurvivalProgressionStaffView(
            chordDisplayName: snapshot.chordDisplayName,
            voicingNames: snapshot.voicingNames,
            keyFifths: snapshot.keyFifths,
            correctPitchClasses: snapshot.correctPitchClasses,
            staffClef: snapshot.staffClef,
            compactVerticalLayout: true,
            voicingStavesPerNote: snapshot.voicingStavesPerNote,
            staffSpacingScale: SurvivalStaffOverlayLayout.staffSpacingScale
        )
        .frame(
            maxWidth: SurvivalStaffOverlayLayout.scenarioStaffMaxWidth(isPad: isPad),
            maxHeight: SurvivalStaffOverlayLayout.scenarioStaffMaxHeight(
                isPad: isPad,
                grandStaff: usesGrandStaffLayout
            ),
            alignment: .top
        )
        .modifier(SurvivalTutorialStaffBackdropModifier())
    }
}

/// 鍵盤付近に重ねる A/B コンボ数表示（途切れで非表示）。
private struct SurvivalComboBadgeView: View {
    let comboCount: Int

    var body: some View {
        if comboCount > 0 {
            HStack(spacing: 4) {
                Text("COMBO")
                    .font(.caption.bold())
                    .foregroundStyle(.white.opacity(0.85))
                Text("\(comboCount)")
                    .font(.title2.bold())
                    .foregroundStyle(.yellow)
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 6)
            .background(.black.opacity(0.55), in: Capsule())
            .overlay(
                Capsule()
                    .stroke(.yellow.opacity(0.6), lineWidth: 1)
            )
        }
    }
}

// MARK: - SpriteKit ブリッジ

private func playfieldSize(for session: any SurvivalPlaySession) -> CGSize {
    if session is BalloonRushGameSession {
        return CGSize(width: BalloonRushMap.width, height: BalloonRushMap.height)
    }
    return CGSize(width: SurvivalMap.width, height: SurvivalMap.height)
}

private struct SurvivalSceneContainer: UIViewRepresentable {
    let session: any SurvivalPlaySession
    let faiBubbleText: String
    let jajiiBubbleText: String
    let speechBubblesBelowCharacter: Bool

    func makeCoordinator() -> Coordinator {
        Coordinator()
    }

    func makeUIView(context: Context) -> SKView {
        let initialFrame = UIScreen.main.bounds
        let view = SKView(frame: initialFrame)
        view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.ignoresSiblingOrder = true
        view.preferredFramesPerSecond = 60
        view.isAsynchronous = false
        view.isPaused = false
        view.isUserInteractionEnabled = false

        let sceneSize = initialFrame.size.width > 0 && initialFrame.size.height > 0
            ? initialFrame.size
            : CGSize(width: 1, height: 1)
        let playfield = playfieldSize(for: session)
        let scene = SurvivalScene(size: sceneSize, driver: session, playfieldSize: playfield)
        scene.scaleMode = .resizeFill
        scene.isPaused = false
        view.presentScene(scene)

        context.coordinator.attach(view: view, scene: scene, session: session)
        context.coordinator.lastSceneRestartGeneration = session.viewModel.sceneRestartGeneration
        return view
    }

    func updateUIView(_ uiView: SKView, context: Context) {
        if let scene = uiView.scene as? SurvivalScene {
            scene.setSpeechBubblesBelowCharacter(speechBubblesBelowCharacter)
            scene.setPlayerQuoteText(faiBubbleText)
            scene.setJajiiQuoteText(jajiiBubbleText)
        }

        let gen = session.viewModel.sceneRestartGeneration
        guard gen != context.coordinator.lastSceneRestartGeneration else { return }
        context.coordinator.lastSceneRestartGeneration = gen
        let bounds = uiView.bounds
        let sceneSize: CGSize
        if bounds.width > 0, bounds.height > 0 {
            sceneSize = bounds.size
        } else {
            sceneSize = UIScreen.main.bounds.size
        }
        if let existing = uiView.scene as? SurvivalScene {
            existing.size = sceneSize
            existing.scaleMode = .resizeFill
            existing.isPaused = false
            existing.resetForRestart()
            uiView.isPaused = false
            uiView.isUserInteractionEnabled = false
            context.coordinator.attach(view: uiView, scene: existing, session: session)
            return
        }
        let playfield = playfieldSize(for: session)
        let scene = SurvivalScene(size: sceneSize, driver: session, playfieldSize: playfield)
        scene.scaleMode = .resizeFill
        scene.isPaused = false
        uiView.isPaused = false
        uiView.isUserInteractionEnabled = false
        uiView.presentScene(scene)
        context.coordinator.attach(view: uiView, scene: scene, session: session)
    }

    static func dismantleUIView(_ uiView: SKView, coordinator: Coordinator) {
        coordinator.detach()
        // View 破棄後も SpriteKit/Metal の描画ループが走り続けて
        // teardown と競合しないよう、scene を確実に止めてから外す。
        uiView.isPaused = true
        uiView.scene?.removeAllActions()
        uiView.presentScene(nil)
    }

    final class Coordinator {
        private weak var view: SKView?
        private weak var scene: SurvivalScene?
        private weak var session: (any SurvivalPlaySession)?
        private var watchdog: Timer?

        private var activeObserver: NSObjectProtocol?
        private var willResignObserver: NSObjectProtocol?
        var lastSceneRestartGeneration: Int = 0

        func attach(view: SKView, scene: SurvivalScene, session: any SurvivalPlaySession) {
            detach()

            self.view = view
            self.scene = scene
            self.session = session

            activeObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.didBecomeActiveNotification,
                object: nil,
                queue: .main
            ) { [weak self] _ in
                Task { @MainActor in
                    self?.resumeIfPausedExternally()
                }
            }
            willResignObserver = NotificationCenter.default.addObserver(
                forName: UIApplication.willResignActiveNotification,
                object: nil,
                queue: .main
            ) { _ in }

            let w = Timer(timeInterval: 0.25, repeats: true) { [weak self] _ in
                Task { @MainActor in
                    self?.resumeIfSceneLoopStalled()
                }
            }
            watchdog = w
            RunLoop.main.add(w, forMode: .common)
        }

        func detach() {
            watchdog?.invalidate()
            watchdog = nil
            if let o = activeObserver { NotificationCenter.default.removeObserver(o) }
            if let o = willResignObserver { NotificationCenter.default.removeObserver(o) }
            activeObserver = nil
            willResignObserver = nil
            view = nil
            scene = nil
            session = nil
        }

        @MainActor
        private func resumeIfPausedExternally() {
            guard let view, let scene else { return }
            if view.isPaused { view.isPaused = false }
            if scene.isPaused { scene.isPaused = false }
        }

        @MainActor
        private func resumeIfSceneLoopStalled() {
            guard let view, let scene, let session else { return }
            guard view.window != nil else { return }
            guard session.allowsGameplayWatchdog else { return }
            let vm = session.viewModel
            guard vm.uiSnapshot.phase == .playing, !vm.isPaused else { return }

            let wallNow = CACurrentMediaTime()
            let stalled = wallNow - scene.lastUpdateWallTime > 0.5
            let viewWasPaused = view.isPaused
            let sceneWasPaused = scene.isPaused
            if viewWasPaused || sceneWasPaused || stalled {
                view.isPaused = false
                scene.isPaused = false
            }
        }
    }
}
