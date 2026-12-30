import SwiftUI

private enum DefenseTutorialSaveStatus: Equatable {
    case idle
    case saving
    case saved
    case error
}

private struct DefenseTutorialClearModalView: View {
    let isEnglishCopy: Bool
    var localeOverride: AppLocale? = nil
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy, override: localeOverride) }
    let fromLesson: Bool
    let fromCoaching: Bool
    let fromPlayMap: Bool
    let saveStatus: DefenseTutorialSaveStatus
    let onDone: () -> Void
    let onKeepAdjusting: () -> Void

    var body: some View {
        VStack(spacing: 0) {
            Spacer(minLength: 0)
            VStack(spacing: 16) {
                Image(systemName: "checkmark.circle.fill")
                    .font(.jazzifySystem(size: 44))
                    .foregroundStyle(.green)
                Text(L10n.t("defense.clear", locale: locale, namespace: "game"))
                    .font(.title.bold())
                    .foregroundStyle(.green)
                Text(L10n.t("defenseTut.clearBody", locale: locale, namespace: "game"))
                    .font(.subheadline)
                    .multilineTextAlignment(.center)
                    .foregroundStyle(.primary)
                if let saveLine = saveStatusLine {
                    Text(saveLine)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
                Button(doneLabel, action: onDone)
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                    .disabled(saveStatus == .saving)
                Button(L10n.t("defenseTut.keepAdjusting", locale: locale, namespace: "game"), action: onKeepAdjusting)
                    .buttonStyle(.bordered)
            }
            .padding(24)
            .frame(maxWidth: 340)
            .background(Color(white: 0.12))
            .clipShape(RoundedRectangle(cornerRadius: 14))
            .overlay(
                RoundedRectangle(cornerRadius: 14)
                    .stroke(Color.green.opacity(0.35), lineWidth: 1)
            )
            .padding(.horizontal, 20)
            Spacer(minLength: 0)
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Color(hex: "09070f"))
        .accessibilityAddTraits(.isModal)
    }

    private var doneLabel: String {
        if fromCoaching { return L10n.t("defenseTut.finishToCoaching", locale: locale, namespace: "game") }
        if fromLesson { return L10n.t("defenseTut.doneToQuest", locale: locale, namespace: "game") }
        if fromPlayMap { return L10n.t("defenseTut.doneToMap", locale: locale, namespace: "game") }
        return L10n.t("defenseTut.done", locale: locale, namespace: "game")
    }

    private var saveStatusLine: String? {
        switch saveStatus {
        case .idle:
            return nil
        case .saving:
            return L10n.t("defenseTut.savingProgress", locale: locale, namespace: "game")
        case .saved:
            return L10n.t("defenseTut.progressSaved", locale: locale, namespace: "game")
        case .error:
            return L10n.t("defenseTut.saveFailed", locale: locale, namespace: "game")
        }
    }
}

struct DefenseTutorialView: View {
    @EnvironmentObject private var appState: AppState

    let playMapNodeId: UUID?
    let lessonId: UUID?
    let lessonSongId: UUID?
    let clearConditions: LessonClearConditions?
    let coachingTaskId: UUID?
    let coachingClearTarget: AssignmentClearTarget?
    let onExit: (Bool) -> Void

    @State private var session: DefenseTutorialSessionState
    @State private var playNonce = 0
    @State private var saveStatus: DefenseTutorialSaveStatus = .idle
    @State private var saveStarted = false
    @State private var saveInFlight: Task<Void, Never>?
    @State private var isExiting = false

    private var locale: AppLocale { appState.locale }
    private var isEnglishCopy: Bool { locale != .ja }

    init(
        playMapNodeId: UUID?,
        lessonId: UUID? = nil,
        lessonSongId: UUID? = nil,
        clearConditions: LessonClearConditions? = nil,
        coachingTaskId: UUID? = nil,
        coachingClearTarget: AssignmentClearTarget? = nil,
        onExit: @escaping (Bool) -> Void
    ) {
        self.playMapNodeId = playMapNodeId
        self.lessonId = lessonId
        self.lessonSongId = lessonSongId
        self.clearConditions = clearConditions
        self.coachingTaskId = coachingTaskId
        self.coachingClearTarget = coachingClearTarget
        self.onExit = onExit
        let instrumentId = NotationInstrumentPreferences.loadInstrumentId()
        let preset = NotationInstrumentCatalog.preset(for: instrumentId)
        let notation = DefenseTutorialNotation.defaultSettings(
            notationInstrumentId: instrumentId,
            notationOctaveShift: DefenseTutorialNotation.resolveDefaultOctaveShift(preset.clef)
        )
        _session = State(initialValue: DefenseTutorialState.createSession(notation: notation))
    }

    private var phraseBuild: DefenseTutorialPhraseBuildResult {
        BuildDefenseTutorialPhrase.build(settings: session.notation)
    }

    private var notationLabel: String {
        DefenseTutorialNotation.formatTutorialNotationLabel(session.notation, isEnglishCopy: isEnglishCopy)
    }

    private var isCleared: Bool {
        DefenseTutorialState.hasCleared(session)
    }

    private var showPlayClearedBadge: Bool {
        session.screen == .play && isCleared && !session.clearModalVisible
    }

    private var canRetreat: Bool {
        session.screen != .notation && !session.clearModalVisible
    }

    var body: some View {
        VStack(spacing: 0) {
            header
            content
        }
        .background(Color(hex: "09070f").ignoresSafeArea())
        .preferredColorScheme(.dark)
        .onChange(of: session.clearModalVisible) { visible in
            guard visible, session.phraseSucceeded, !session.completionSaved, !saveStarted else { return }
            saveStarted = true
            saveStatus = .saving
            saveInFlight = Task {
                let saved = await persistCompletion()
                await MainActor.run {
                    saveStatus = saved ? .saved : .error
                    if !saved {
                        saveStarted = false
                    }
                    saveInFlight = nil
                }
            }
        }
    }

    private var header: some View {
        HStack(alignment: .top) {
            if canRetreat {
                Button {
                    handleRetreat()
                } label: {
                    Image(systemName: "chevron.left")
                }
                .buttonStyle(.bordered)
            }

            VStack(alignment: .leading, spacing: 4) {
                HStack(spacing: 6) {
                    Text(notationLabel)
                        .font(.subheadline.weight(.semibold))
                        .lineLimit(1)
                    if session.screen == .play, !session.clearModalVisible {
                        if showPlayClearedBadge {
                            Label(
                                L10n.t("defenseTut.cleared", locale: locale, namespace: "game"),
                                systemImage: "checkmark.circle.fill"
                            )
                            .font(.caption2.weight(.semibold))
                            .foregroundStyle(.green)
                        } else {
                            Text(L10n.t("defenseTut.notCleared", locale: locale, namespace: "game"))
                                .font(.caption2.weight(.medium))
                                .foregroundStyle(.secondary)
                                .padding(.horizontal, 6)
                                .padding(.vertical, 2)
                                .background(Color.white.opacity(0.08))
                                .clipShape(Capsule())
                        }
                    }
                }
                if session.screen == .play, !session.clearModalVisible {
                    Text(DefenseTutorialNotation.formatTutorialPlaySubtitle(
                        concertMidis: phraseBuild.concertMidis,
                        isEnglishCopy: isEnglishCopy
                    ))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                }
            }
            Spacer(minLength: 8)
            if !session.clearModalVisible {
                if isCleared {
                    Button(exitButtonLabel) {
                        Task { await finishExit() }
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(.green)
                    .disabled(isExiting)
                } else {
                    Button(exitButtonLabel) {
                        Task { await finishExit() }
                    }
                    .buttonStyle(.bordered)
                    .disabled(isExiting)
                }
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 12)
        .background(Color.black.opacity(0.35))
    }

    private var exitButtonLabel: String {
        isCleared
            ? (L10n.t("defenseTut.done", locale: locale, namespace: "game"))
            : (L10n.t("controls.exit", locale: locale, namespace: "game"))
    }

    @ViewBuilder
    private var content: some View {
        switch session.screen {
        case .notation, .notationConfirm:
            ScrollView {
                DefenseTutorialSetupView(
                    settings: session.notation,
                    isEnglishCopy: isEnglishCopy,
                    mode: session.screen == .notationConfirm ? .confirm : .edit,
                    onChange: { session = DefenseTutorialState.updateNotation(session, notation: $0) },
                    onConfirm: handleNotationConfirm,
                    onBackToEdit: session.screen == .notationConfirm
                        ? { session = DefenseTutorialState.advanceScreen(session, to: .notation) }
                        : nil
                )
            }
        case .inputChoice:
            ScrollView {
                DefenseTutorialInputChoiceView(isEnglishCopy: isEnglishCopy, onSelect: handleSelectInput)
            }
        case .inputSetup:
            if let inputMethod = session.inputMethod {
                DefenseTutorialInputPanelView(
                    inputMethod: inputMethod,
                    isEnglishCopy: isEnglishCopy,
                    onReady: handleStartPlay,
                    onFallbackInput: handleFallbackInput
                )
            }
        case .play:
            if session.clearModalVisible {
                DefenseTutorialClearModalView(
                    isEnglishCopy: isEnglishCopy,
                    localeOverride: locale,
                    fromLesson: lessonId != nil && coachingTaskId == nil && coachingClearTarget == nil,
                    fromCoaching: coachingTaskId != nil || coachingClearTarget != nil,
                    fromPlayMap: playMapNodeId != nil && lessonId == nil && coachingTaskId == nil && coachingClearTarget == nil,
                    saveStatus: saveStatus,
                    onDone: { Task { await finishExit() } },
                    onKeepAdjusting: handleKeepAdjusting
                )
            } else if let inputMethod = session.inputMethod {
                VStack(spacing: 0) {
                    if !instructionText.isEmpty {
                        Text(instructionText)
                            .font(.subheadline)
                            .multilineTextAlignment(.center)
                            .padding(.horizontal, 16)
                            .padding(.vertical, 8)
                    }
                    DefenseGameView(
                        stage: phraseBuild.stage,
                        difficulty: Self.tutorialDifficulty,
                        practiceMode: false,
                        lessonContext: nil,
                        locale: locale,
                        playMapNodeId: playMapNodeId,
                        tutorialOptions: .inputSetupV1,
                        tutorialInputMethod: inputMethod,
                        tutorialStaffGroups: phraseBuild.staffGroups,
                        tutorialClefOverride: DefenseTutorialNotation.resolveClef(session.notation),
                        tutorialConcertPitchClasses: phraseBuild.concertMidis.map { (($0 % 12) + 12) % 12 },
                        tutorialConcertMidis: phraseBuild.concertMidis,
                        suppressResultScreen: true,
                        onClose: { Task { await finishExit() } },
                        onApplyPracticeModeAndRestart: { _ in playNonce += 1 },
                        onTutorialPhraseSucceeded: {
                            session = DefenseTutorialState.markPhraseSucceeded(session)
                        }
                    )
                    .id(playNonce)
                }
            }
        }
    }

    private var instructionText: String {
        if showPlayClearedBadge {
            return L10n.t("defenseTut.completeHint", locale: locale, namespace: "game")
        }
        if session.screen == .play {
            return L10n.t("defenseTut.listenPlayHint", locale: locale, namespace: "game")
        }
        return ""
    }

    private func handleNotationConfirm() {
        if session.screen == .notation {
            session = DefenseTutorialState.advanceScreen(session, to: .notationConfirm)
            return
        }
        persistNotationSettings(session.notation)
        session = DefenseTutorialState.advanceScreen(session, to: .inputChoice)
    }

    private func handleSelectInput(_ method: NoteInputMethod) {
        NoteInputManager.shared.inputMethod = method
        session = DefenseTutorialState.selectInputMethod(
            DefenseTutorialState.advanceScreen(session, to: .inputSetup),
            inputMethod: method
        )
    }

    private func handleFallbackInput(_ method: NoteInputMethod) {
        NoteInputManager.shared.inputMethod = method
        session = DefenseTutorialState.selectInputMethod(session, inputMethod: method)
    }

    private func handleStartPlay() {
        playNonce += 1
        session = DefenseTutorialState.advanceScreen(session, to: .play)
    }

    private func handleRetreat() {
        if session.screen == .play {
            playNonce += 1
        }
        if let next = DefenseTutorialState.retreatScreen(session) {
            session = next
        }
    }

    private func handleKeepAdjusting() {
        playNonce += 1
        session = DefenseTutorialState.dismissClearModal(session)
    }

    private func persistNotationSettings(_ notation: DefenseTutorialNotationSettings) {
        NotationInstrumentPreferences.saveInstrumentId(notation.notationInstrumentId)
        NotationInstrumentPreferences.saveOctaveShift(notation.notationOctaveShift)
        let lowRegister = NotationInstrumentCatalog.isLowRegisterInstrument(id: notation.notationInstrumentId)
        NoteInputPreferences.voiceLowRegister = lowRegister
        PitchInputEngine.shared.setLowRegister(lowRegister)
        Task { await appState.updateNotationInstrument(notation.notationInstrumentId) }
    }

    @discardableResult
    private func persistCompletion() async -> Bool {
        guard DefenseTutorialState.shouldSaveCompletionOnExit(session) else {
            return session.completionSaved
        }
        if let playMapNodeId {
            do {
                _ = try await SupabaseService.shared.recordPlayMapNodeClear(nodeId: playMapNodeId)
            } catch {
                return false
            }
        }
        if let coachingClearTarget {
            do {
                try await SupabaseService.shared.recordAssignmentProgress(
                    target: coachingClearTarget,
                    rank: "S",
                    clearConditions: clearConditions
                )
            } catch {
                return false
            }
        } else if let coachingTaskId {
            do {
                try await SupabaseService.shared.recordCoachingDayTaskClear(taskId: coachingTaskId, rank: "S")
            } catch {
                return false
            }
        } else if let lessonId, let lessonSongId {
            do {
                try await SupabaseService.shared.recordAssignmentProgress(
                    target: .lesson(lessonId: lessonId, lessonSongId: lessonSongId),
                    rank: "S",
                    clearConditions: clearConditions
                )
            } catch {
                return false
            }
        }
        await MainActor.run {
            session = DefenseTutorialState.markCompletionSaved(session)
        }
        return true
    }

    private func finishExit() async {
        let alreadyExiting = await MainActor.run { () -> Bool in
            if isExiting {
                return true
            }
            isExiting = true
            return false
        }
        guard !alreadyExiting else { return }
        if let saveInFlight {
            await saveInFlight.value
        }
        if DefenseTutorialState.shouldSaveCompletionOnExit(session) {
            await MainActor.run {
                saveStatus = .saving
            }
            let saved = await persistCompletion()
            await MainActor.run {
                saveStatus = saved ? .saved : .error
            }
        }
        await MainActor.run {
            let cleared = DefenseTutorialState.hasCleared(session)
            isExiting = false
            onExit(cleared)
        }
    }

    private static let tutorialDifficulty = DefenseDifficultyDefinition(
        level: 1,
        enemyHp: 1,
        spawnIntervalSec: 4,
        maxEnemies: 2,
        enemySpeedPxPerSec: 60,
        enemyDamage: 1,
        attackIntervalSec: 999,
        attackRangePx: 48
    )
}