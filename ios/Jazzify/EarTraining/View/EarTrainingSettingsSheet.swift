import SwiftUI

/// レッスン経由時の本番 / 練習切替＋最初から再開（Web `practiceRunMode` / Survival `SurvivalStageRunModeConfig` 相当）。
struct EarTrainingStageRunModeConfig {
    let practiceMode: Bool
    let onApplyPracticeModeAndRestart: (Bool) -> Void
}

/// OSMD 練習移調（Web `practiceTranspose` prop 相当）。
struct EarTrainingPracticeTransposeConfig {
    let enabled: Bool
    let practiceMode: Bool
    let originalKeyFifths: Int
    let originalKeyName: String
    let appliedOffset: Int
}

/// OSMD 練習速度（Web `practiceSpeed` prop 相当）。
struct EarTrainingPracticeSpeedConfig {
    let practiceMode: Bool
    let appliedSpeedPercent: Int
    let onApplyAndRestart: (_ offset: Int, _ speedPercent: Int) -> Void
}

/// OSMD タイミング調整（Web `osmdTimingAdjustment` prop 相当）。
struct EarTrainingOsmdTimingAdjustmentConfig {
    let appliedOffsetMs: Int
    let onChange: (_ offsetMs: Int) -> Void
}

/// 精密モード Auto Play（管理者向け、Web `precisionAutoPlay` prop 相当）。
struct EarTrainingPrecisionAutoPlayConfig {
    let enabled: Bool
    let onChange: (_ enabled: Bool) -> Void
}

/// Web `EarTrainingSettingsScope` 相当。
enum EarTrainingSettingsScope {
    case battle
    case tutorial
}

/// 耳コピバトル ゲーム画面の設定モーダル。Web `EarTrainingSettingsModal.tsx` と項目を一致させる:
/// - （任意）練習 / 本番 + 最初から挑戦
/// - MIDI デバイス選択
/// - マスター / フレーズ音源 / 入力ピアノ / 効果音 のスライダー
struct EarTrainingSettingsSheet: View {
    let isEnglishCopy: Bool
    var localeOverride: AppLocale? = nil
    private var locale: AppLocale {
        L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy, override: localeOverride)
    }
    var audio: EarTrainingAudio? = nil
    var scope: EarTrainingSettingsScope = .battle
    var stageRunMode: EarTrainingStageRunModeConfig?
    var practiceTranspose: EarTrainingPracticeTransposeConfig?
    var practiceSpeed: EarTrainingPracticeSpeedConfig?
    var osmdTimingAdjustment: EarTrainingOsmdTimingAdjustmentConfig?
    var onLaunchTimingAdjustment: (() -> Void)?
    /// OSMD バトル専用。ターゲット演奏成功時のカメラズームを設定から抑制する。
    var showsOsmdTargetCameraEffectToggle: Bool = false
    var precisionAutoPlay: EarTrainingPrecisionAutoPlayConfig?
    var onRestartFromBeginning: (() -> Void)?
    let onDismiss: () -> Void
    let onExit: () -> Void

    private var isTutorialScope: Bool { scope == .tutorial }

    @State private var practiceDraft: Bool = false
    @State private var transposeDraft: Double = 0
    @State private var speedDraft: Double = 100
    @State private var timingAdjustmentDraft: Double = Double(EarTrainingOsmdTimingAdjustment.timingAdjustmentMsDefault)
    @State private var autoPlayDraft = false
    @State private var masterVolume: Double = EarTrainingBattleVolumePreferences.loadDouble(
        key: EarTrainingBattleVolumePreferences.masterKey,
        fallback: EarTrainingBattleVolumePreferences.defaultMaster
    )
    @State private var musicVolume: Double = EarTrainingBattleVolumePreferences.loadDouble(
        key: EarTrainingBattleVolumePreferences.musicKey,
        fallback: EarTrainingBattleVolumePreferences.defaultMusic
    )
    @State private var pianoVolume: Double = Double(SurvivalGameAudio.shared.pianoVolume)
    @State private var sfxVolume: Double = Double(SurvivalGameAudio.shared.sfxVolume)
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()
    @State private var suppressTargetSuccessCameraZoom =
        EarTrainingOsmdCameraEffectPreferences.loadSuppressTargetSuccessCameraZoom()
    @StateObject private var midiManager = MIDIManager.shared

    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Text(L10n.t("earTraining.battleSettings", locale: locale, namespace: "game"))
                    .font(.title3.bold())
                    .foregroundStyle(.white)

                if !isTutorialScope {
                    if let stageRunMode {
                        stageRunModeSection(
                            stageRunMode,
                            showPlaybackHint: practiceSpeed != nil || practiceTranspose?.enabled == true
                        )
                    } else if practiceSpeed != nil || practiceTranspose?.enabled == true {
                        playbackHintOnlySection
                    }
                }

                volumeBlock
                if !isTutorialScope {
                    displayRotationSection
                }
                if showsOsmdTargetCameraEffectToggle {
                    osmdCameraEffectSection
                }
                PianoKeyboardDisplayModeSection(
                    displayMode: $keyboardDisplayMode,
                    isEnglishCopy: isEnglishCopy
                )
                NotationInstrumentSection(
                    locale: isEnglishCopy ? .en : .ja,
                    tint: .yellow,
                    labelColor: .white,
                    footerColor: .white.opacity(0.65)
                )
                .padding(.horizontal, 18)
                .padding(.vertical, 14)
                .background(
                    RoundedRectangle(cornerRadius: 14)
                        .fill(Color.white.opacity(0.08))
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 14)
                        .stroke(Color.white.opacity(0.18), lineWidth: 1)
                )
                EnharmonicDisplayToggle(
                    locale: isEnglishCopy ? .en : .ja,
                    tint: .yellow,
                    labelColor: .white,
                    footerColor: .white.opacity(0.65)
                )
                .padding(.horizontal, 18)
                .padding(.vertical, 14)
                .background(
                    RoundedRectangle(cornerRadius: 14)
                        .fill(Color.white.opacity(0.08))
                )
                .overlay(
                    RoundedRectangle(cornerRadius: 14)
                        .stroke(Color.white.opacity(0.18), lineWidth: 1)
                )
                InputMethodSection(isEnglishCopy: isEnglishCopy)

                if let osmdTimingAdjustment {
                    osmdTimingAdjustmentSection(osmdTimingAdjustment, onLaunch: onLaunchTimingAdjustment)
                }

                if let precisionAutoPlay {
                    precisionAutoPlaySection(precisionAutoPlay)
                }

                if !isTutorialScope {
                    if let practiceSpeed {
                        practicePlaybackSection(practiceSpeed)
                    } else if let practiceTranspose, practiceTranspose.enabled {
                        practiceTransposeLegacyHintSection
                    }
                }

                VStack(spacing: 10) {
                    Button(action: { applyAll(); onDismiss() }) {
                        Text(L10n.t("defenseTut.done", locale: locale, namespace: "game"))
                            .font(.headline)
                            .foregroundStyle(.black)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(Color.yellow)
                            .cornerRadius(10)
                    }
                    if isTutorialScope, let onRestartFromBeginning {
                        Button(action: {
                            applyAll()
                            persistAll()
                            onRestartFromBeginning()
                            onDismiss()
                        }) {
                            Text(L10n.t("earTraining.restartFromStart", locale: locale, namespace: "game"))
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.85))
                        }
                    } else if !isTutorialScope {
                        Button(action: onExit) {
                            Text(L10n.t("earTraining.quitBattle", locale: locale, namespace: "game"))
                                .font(.subheadline)
                                .foregroundStyle(.white.opacity(0.85))
                        }
                    }
                }
            }
            .padding(22)
            .frame(maxWidth: 360)
            .background(
                RoundedRectangle(cornerRadius: 18)
                    .fill(Color(red: 0.08, green: 0.09, blue: 0.14).opacity(0.95))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 18)
                    .stroke(Color.yellow.opacity(0.4), lineWidth: 1)
            )
            .shadow(color: .black.opacity(0.4), radius: 12, x: 0, y: 6)
            .padding(.horizontal, 24)
            .padding(.vertical, 20)
        }
        .onAppear {
            midiManager.refreshDevices()
            ScreenRotationApplier.shared.applyCurrentPreference()
            if let stageRunMode {
                practiceDraft = stageRunMode.practiceMode
            }
            if let practiceTranspose {
                transposeDraft = Double(practiceTranspose.appliedOffset)
            }
            if let practiceSpeed {
                speedDraft = Double(practiceSpeed.appliedSpeedPercent)
            }
            if let osmdTimingAdjustment {
                timingAdjustmentDraft = Double(osmdTimingAdjustment.appliedOffsetMs)
            }
            if let precisionAutoPlay {
                autoPlayDraft = precisionAutoPlay.enabled
            }
            if showsOsmdTargetCameraEffectToggle {
                suppressTargetSuccessCameraZoom =
                    EarTrainingOsmdCameraEffectPreferences.loadSuppressTargetSuccessCameraZoom()
            }
        }
        .onChange(of: stageRunMode?.practiceMode) { newValue in
            if let newValue {
                practiceDraft = newValue
            }
        }
        .onChange(of: practiceTranspose?.appliedOffset) { newValue in
            if let newValue {
                transposeDraft = Double(newValue)
            }
        }
        .onChange(of: practiceSpeed?.appliedSpeedPercent) { newValue in
            if let newValue {
                speedDraft = Double(newValue)
            }
        }
        .onChange(of: osmdTimingAdjustment?.appliedOffsetMs) { newValue in
            if let newValue {
                timingAdjustmentDraft = Double(newValue)
            }
        }
        .onChange(of: precisionAutoPlay?.enabled) { newValue in
            if let newValue {
                autoPlayDraft = newValue
            }
        }
        .onDisappear {
            applyAll()
            persistAll()
        }
    }

    private var playbackHintOnlySection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("earTraining.practiceSpeedHint", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(Color(hex: "67e8f9").opacity(0.85))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.cyan.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.cyan.opacity(0.35), lineWidth: 1)
        )
    }

    private func stageRunModeSection(_ config: EarTrainingStageRunModeConfig, showPlaybackHint: Bool) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L10n.t("earTraining.modeToggle", locale: locale, namespace: "game"))
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "67e8f9"))

            runModeRadio(title: L10n.t("controls.performance", locale: locale, namespace: "game"), selected: !practiceDraft) {
                practiceDraft = false
            }
            runModeRadio(title: L10n.t("controls.practice", locale: locale, namespace: "game"), selected: practiceDraft) {
                practiceDraft = true
            }

            Button {
                config.onApplyPracticeModeAndRestart(practiceDraft)
            } label: {
                Text(L10n.t("fantasy.applyAndRestart", locale: locale, namespace: "game"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(Color(hex: "06b6d4"))
                    .cornerRadius(10)
            }
            .buttonStyle(.plain)

            Text(L10n.t("earTraining.practiceNoSave", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.55))

            if showPlaybackHint {
                Text(L10n.t("earTraining.practiceSpeedHint", locale: locale, namespace: "game"))
                    .font(.caption)
                    .foregroundStyle(Color(hex: "67e8f9").opacity(0.85))
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.cyan.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.cyan.opacity(0.35), lineWidth: 1)
        )
    }

    private func runModeRadio(title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Image(systemName: selected ? "largecircle.fill.circle" : "circle")
                    .foregroundStyle(selected ? Color(hex: "06b6d4") : .gray)
                Text(title)
                    .font(.subheadline)
                    .foregroundStyle(.white)
                Spacer(minLength: 0)
            }
        }
        .buttonStyle(.plain)
    }

    private func osmdTimingAdjustmentSection(
        _ config: EarTrainingOsmdTimingAdjustmentConfig,
        onLaunch: (() -> Void)?
    ) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L10n.t("earTraining.timingTitle", locale: locale, namespace: "game"))
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "fcd34d"))

            Text(L10n.t("earTraining.timingDesc", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.75))

            HStack {
                Text(L10n.t("earTraining.offset", locale: locale, namespace: "game"))
                    .font(.subheadline)
                    .foregroundStyle(.white)
                Spacer()
                Text(EarTrainingOsmdTimingAdjustment.formatTimingAdjustmentLabel(Int(timingAdjustmentDraft.rounded())))
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.white.opacity(0.85))
            }

            Slider(
                value: $timingAdjustmentDraft,
                in: Double(EarTrainingOsmdTimingAdjustment.timingAdjustmentMsMin)...Double(EarTrainingOsmdTimingAdjustment.timingAdjustmentMsMax),
                step: Double(EarTrainingOsmdTimingAdjustment.timingAdjustmentMsStep)
            )
            .tint(Color(hex: "fbbf24"))
            .onChange(of: timingAdjustmentDraft) { newValue in
                let clamped = EarTrainingOsmdTimingAdjustment.clampTimingAdjustmentMs(Int(newValue.rounded()))
                if clamped != Int(newValue.rounded()) {
                    timingAdjustmentDraft = Double(clamped)
                }
                config.onChange(clamped)
            }

            HStack {
                Text("\(EarTrainingOsmdTimingAdjustment.timingAdjustmentMsMin)ms")
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.55))
                Spacer()
                Text("0ms")
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.55))
                Spacer()
                Text("\(EarTrainingOsmdTimingAdjustment.timingAdjustmentMsMax)ms")
                    .font(.caption2)
                    .foregroundStyle(.white.opacity(0.55))
            }

            if let onLaunch {
                Button(action: onLaunch) {
                    Text(L10n.t("earTraining.timingCalibBtn", locale: locale, namespace: "game"))
                        .font(.subheadline.bold())
                        .foregroundStyle(Color(hex: "fcd34d"))
                        .frame(maxWidth: .infinity)
                        .padding(.vertical, 10)
                        .background(Color.orange.opacity(0.15))
                        .clipShape(RoundedRectangle(cornerRadius: 10))
                }
                .buttonStyle(.plain)
                .padding(.top, 4)
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.orange.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.orange.opacity(0.35), lineWidth: 1)
        )
    }

    private func precisionAutoPlaySection(_ config: EarTrainingPrecisionAutoPlayConfig) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L10n.t("earTrainingUi.autoPlayHeading", locale: locale, namespace: "game"))
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "6ee7b7"))

            Text(L10n.t("earTrainingUi.autoPlayDesc", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.75))

            Toggle(isOn: Binding(
                get: { autoPlayDraft },
                set: { newValue in
                    autoPlayDraft = newValue
                    config.onChange(newValue)
                }
            )) {
                Text("Auto Play")
                    .font(.subheadline)
                    .foregroundStyle(.white)
            }
            .tint(Color(hex: "10b981"))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.green.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.green.opacity(0.35), lineWidth: 1)
        )
    }

    private func practicePlaybackSection(_ speedConfig: EarTrainingPracticeSpeedConfig) -> some View {
        let controlsActive = speedConfig.practiceMode
        let draftInt = EarTrainingMusicXmlTransposer.normalizeSignedSemitoneOffset(
            Int(transposeDraft.rounded())
        )
        let transposeConfig = practiceTranspose
        let sectionTitle: String = {
            if transposeConfig?.enabled == true {
                return L10n.t("earTraining.transposeAndSpeed", locale: locale, namespace: "game")
            }
            return L10n.t("earTraining.speedOnly", locale: locale, namespace: "game")
        }()
        let targetKey = transposeConfig.map {
            EarTrainingMusicXmlTransposer.targetKeyName(
                originalFifths: $0.originalKeyFifths,
                semitoneOffset: draftInt
            )
        }
        let offsetLabel = draftInt > 0 ? "+\(draftInt)" : "\(draftInt)"
        let keyLabel: String? = transposeConfig.map {
            draftInt == 0 ? $0.originalKeyName : "\(targetKey ?? $0.originalKeyName) (\(offsetLabel))"
        }

        return VStack(alignment: .leading, spacing: 10) {
            Text(sectionTitle)
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "c4b5fd"))

            HStack {
                Text(L10n.t("earTraining.speed", locale: locale, namespace: "game"))
                    .font(.subheadline)
                    .foregroundStyle(.white)
                Spacer()
                Text("\(EarTrainingPracticeSpeed.clampPracticeSpeedPercent(Int(speedDraft.rounded())))%")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.white.opacity(0.85))
            }

            Slider(
                value: $speedDraft,
                in: Double(EarTrainingPracticeSpeed.practiceSpeedMinPercent)...Double(EarTrainingPracticeSpeed.practiceSpeedMaxPercent),
                step: 1
            )
            .tint(Color(hex: "a78bfa"))
            .disabled(!controlsActive)

            if let transposeConfig, transposeConfig.enabled {
                Text(L10n.t("earTraining.originalKey", locale: locale, namespace: "game", params: ["key": transposeConfig.originalKeyName]))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.75))

                HStack {
                    Text(L10n.t("earTraining.semitones", locale: locale, namespace: "game"))
                        .font(.subheadline)
                        .foregroundStyle(.white)
                    Spacer()
                    Text(keyLabel ?? transposeConfig.originalKeyName)
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.white.opacity(0.85))
                }

                Slider(
                    value: $transposeDraft,
                    in: Double(EarTrainingMusicXmlTransposer.practiceTransposeMin)...Double(EarTrainingMusicXmlTransposer.practiceTransposeMax),
                    step: 1
                )
                .tint(Color(hex: "a78bfa"))
                .disabled(!controlsActive)
            }

            if !controlsActive {
                Text(L10n.t("earTraining.switchPracticeToAdjust", locale: locale, namespace: "game"))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.55))
            }

            Button {
                let speed = EarTrainingPracticeSpeed.clampPracticeSpeedPercent(Int(speedDraft.rounded()))
                let offset = EarTrainingMusicXmlTransposer.clampPracticeTransposeOffset(draftInt)
                speedConfig.onApplyAndRestart(offset, speed)
            } label: {
                Text(L10n.t("earTraining.applyAndRestart", locale: locale, namespace: "game"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(Color(hex: "a78bfa"))
                    .cornerRadius(10)
            }
            .buttonStyle(.plain)
            .disabled(!controlsActive)
            .opacity(controlsActive ? 1 : 0.45)

            Text(L10n.t("earTraining.applyHint", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.55))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.purple.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.purple.opacity(0.35), lineWidth: 1)
        )
    }

    private var practiceTransposeLegacyHintSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("earTraining.practiceKeyHint", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(Color(hex: "67e8f9").opacity(0.85))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.purple.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.purple.opacity(0.35), lineWidth: 1)
        )
    }

    private var osmdCameraEffectSection: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle(isOn: $suppressTargetSuccessCameraZoom) {
                Text(L10n.t("earTraining.suppressCamera", locale: locale, namespace: "game"))
                    .foregroundStyle(.white)
            }
            .tint(.yellow)
            .onChange(of: suppressTargetSuccessCameraZoom) { enabled in
                EarTrainingOsmdCameraEffectPreferences.saveSuppressTargetSuccessCameraZoom(enabled)
            }

            Text(L10n.t("earTraining.suppressCameraHint", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.white.opacity(0.65))
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.white.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
    }

    private var displayRotationSection: some View {
        ScreenRotation180Toggle(
            locale: isEnglishCopy ? .en : .ja,
            tint: .yellow,
            labelColor: .white,
            footerColor: .white.opacity(0.65)
        )
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.white.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
    }

    private var volumeBlock: some View {
        VStack(spacing: 12) {
            volumeRow(icon: "speaker.wave.3.fill",
                      label: L10n.t("survival.master", locale: locale, namespace: "game"),
                      binding: bind($masterVolume, apply: applyAll))
            volumeRow(icon: "music.note",
                      label: L10n.t("earTraining.phraseAudio", locale: locale, namespace: "game"),
                      binding: bind($musicVolume, apply: applyAll))
            volumeRow(icon: "pianokeys",
                      label: L10n.t("earTraining.inputPiano", locale: locale, namespace: "game"),
                      binding: bind($pianoVolume, apply: applyAll))
            volumeRow(icon: "waveform",
                      label: L10n.t("survival.sfxShort", locale: locale, namespace: "game"),
                      binding: bind($sfxVolume, apply: applyAll))
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.white.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
    }

    private var midiSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "pianokeys.inverse")
                    .foregroundStyle(.white)
                Text(L10n.t("survival.midiKeyboard", locale: locale, namespace: "game"))
                    .foregroundStyle(.white)
                    .font(.subheadline.bold())
                Spacer()
                Button { midiManager.refreshDevices() } label: {
                    Image(systemName: "arrow.clockwise")
                        .foregroundStyle(.white.opacity(0.7))
                        .font(.subheadline)
                }
                .buttonStyle(.plain)
            }
            if midiManager.availableDevices.isEmpty {
                Text(L10n.t("survival.noMidiConnect", locale: locale, namespace: "game"))
                    .font(.caption)
                    .foregroundStyle(.white.opacity(0.6))
                    .fixedSize(horizontal: false, vertical: true)
            } else {
                VStack(spacing: 6) {
                    ForEach(midiManager.availableDevices, id: \.uniqueID) { device in
                        midiDeviceRow(device: device)
                    }
                    if midiManager.selectedDeviceID != nil {
                        Button {
                            midiManager.selectDevice(uniqueID: nil)
                        } label: {
                            Text(L10n.t("survival.disconnect", locale: locale, namespace: "game"))
                                .font(.caption)
                                .foregroundStyle(.white.opacity(0.7))
                                .frame(maxWidth: .infinity)
                                .padding(.vertical, 6)
                                .background(
                                    RoundedRectangle(cornerRadius: 8)
                                        .stroke(Color.white.opacity(0.25), lineWidth: 1)
                                )
                        }
                        .buttonStyle(.plain)
                    }
                }
            }
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.white.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.white.opacity(0.18), lineWidth: 1)
        )
    }

    private func midiDeviceRow(device: MIDIDeviceInfo) -> some View {
        let isSelected = midiManager.selectedDeviceID == device.uniqueID
        return Button {
            if isSelected {
                midiManager.selectDevice(uniqueID: nil)
            } else {
                midiManager.selectDevice(uniqueID: device.uniqueID)
            }
        } label: {
            HStack(spacing: 10) {
                Image(systemName: isSelected ? "checkmark.circle.fill" : "circle")
                    .foregroundStyle(isSelected ? Color.yellow : Color.white.opacity(0.5))
                VStack(alignment: .leading, spacing: 2) {
                    Text(device.displayName)
                        .font(.caption.bold())
                        .foregroundStyle(.white)
                        .lineLimit(1)
                    if !device.manufacturer.isEmpty {
                        Text(device.manufacturer)
                            .font(.caption2)
                            .foregroundStyle(.white.opacity(0.6))
                            .lineLimit(1)
                    }
                }
                Spacer()
            }
            .padding(.horizontal, 10)
            .padding(.vertical, 8)
            .background(
                RoundedRectangle(cornerRadius: 8)
                    .fill(isSelected ? Color.yellow.opacity(0.15) : Color.white.opacity(0.05))
            )
            .overlay(
                RoundedRectangle(cornerRadius: 8)
                    .stroke(isSelected ? Color.yellow.opacity(0.5) : Color.white.opacity(0.12), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    private func volumeRow(icon: String, label: String, binding: Binding<Double>) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .foregroundStyle(.white.opacity(0.9))
                .frame(width: 22)
            Text(label)
                .font(.subheadline)
                .foregroundStyle(.white)
                .frame(width: 100, alignment: .leading)
            Slider(value: binding, in: 0...1)
                .tint(.yellow)
            Text("\(Int((binding.wrappedValue * 100).rounded()))")
                .font(.caption.monospacedDigit())
                .foregroundStyle(.white.opacity(0.8))
                .frame(width: 32, alignment: .trailing)
        }
    }

    private func applyAll() {
        let master = max(0, min(1, masterVolume))
        let music = max(0, min(1, musicVolume))
        let piano = Float(max(0, min(1, pianoVolume)))
        let sfx = Float(max(0, min(1, sfxVolume)))

        EarTrainingBattleVolumePreferences.save(master: master, music: music)
        SurvivalGameAudio.shared.setMasterVolume(Float(master))
        SurvivalGameAudio.shared.setPianoVolume(piano)
        SurvivalGameAudio.shared.setSfxVolume(sfx)
        audio?.setVolumes(master: master, music: music, piano: Double(piano), sfx: Double(sfx))
        let phraseVol = EarTrainingBattleVolumePreferences.phraseVolume(master: master, music: music)
        DefenseBackingAudio.shared.setUserVolume(phraseVol)
        DefenseSharedProgressionAudio.shared.setUserVolume(phraseVol)
        DefenseSeparateTracksAudio.shared.setUserVolume(phraseVol)
        VoiceSpeakerBleedCoordinator.shared.setEffectiveOutputLevel(phraseVol)
    }

    private func persistAll() {
        PianoKeyboardDisplayPreferences.save(keyboardDisplayMode)
    }

    private func bind(_ source: Binding<Double>, apply: @escaping () -> Void) -> Binding<Double> {
        Binding(
            get: { source.wrappedValue },
            set: { newValue in
                source.wrappedValue = newValue
                apply()
            }
        )
    }

}
