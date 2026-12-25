import SwiftUI

/// サバイバル画面の一時停止 / 設定モーダル。
/// - 一時停止中の BGM / SFX 音量調整 (`SurvivalGameAudio` へ直接反映)
/// - ミュート切替 (UserDefaults 永続化)
/// - 「再開」「マップに戻る」アクション
///
/// `SurvivalGameView` の `pauseOverlay` から呼び出され、
/// スライダー操作は即時反映 (`onEditingChanged` 不要) とするため `@State` で現在値を保持し、
/// 変更毎に `SurvivalGameAudio` の set API を呼ぶ。
/// ステージモード時の本番 / HINT 切替＋最初から再開（Web `SurvivalSettingsModal` `stageRunMode` 相当）。
struct SurvivalStageRunModeConfig {
    let hintMode: Bool
    let onApplyHintModeAndRestart: (Bool) -> Void
}

struct SurvivalAudioVolumeSection: View {
    let locale: AppLocale
    var title: String?

    @State private var masterVolume: Float = SurvivalGameAudio.shared.masterVolume
    @State private var pianoVolume: Float = SurvivalGameAudio.shared.pianoVolume
    @State private var rootBassVolume: Float = SurvivalGameAudio.shared.rootBassVolume
    @State private var sfxVolume: Float = SurvivalGameAudio.shared.sfxVolume
    @State private var bgmVolume: Float = SurvivalGameAudio.shared.bgmVolume

    private var isEnglishCopy: Bool { locale != .ja }

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            if let title {
                Text(title)
                    .font(.subheadline.bold())
                    .foregroundStyle(Color(hex: "fde68a"))
            }

            volumeRow(
                icon: "speaker.wave.3.fill",
                label: L10n.t("survival.master", locale: locale, namespace: "game"),
                value: masterBinding
            )

            volumeRow(
                icon: "pianokeys",
                label: L10n.t("survival.pianoShort", locale: locale, namespace: "game"),
                value: pianoBinding
            )

            volumeRow(
                icon: "circle.fill",
                label: L10n.t("survival.rootShort", locale: locale, namespace: "game"),
                value: rootBassBinding
            )

            volumeRow(
                icon: "waveform",
                label: L10n.t("survival.sfxShort", locale: locale, namespace: "game"),
                value: sfxBinding
            )

            volumeRow(
                icon: "music.note",
                label: isEnglishCopy ? "BGM" : "BGM",
                value: bgmBinding
            )
        }
        .padding(.horizontal, 14)
        .padding(.vertical, 12)
        .background(Color.white.opacity(0.06))
        .overlay(
            RoundedRectangle(cornerRadius: 10)
                .stroke(Color.white.opacity(0.12), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 10))
        .onAppear(perform: syncVolumes)
    }

    private var masterBinding: Binding<Float> {
        Binding(
            get: { masterVolume },
            set: { newValue in
                masterVolume = newValue
                SurvivalGameAudio.shared.setMasterVolume(newValue)
            }
        )
    }

    private var pianoBinding: Binding<Float> {
        Binding(
            get: { pianoVolume },
            set: { newValue in
                pianoVolume = newValue
                SurvivalGameAudio.shared.setPianoVolume(newValue)
            }
        )
    }

    private var rootBassBinding: Binding<Float> {
        Binding(
            get: { rootBassVolume },
            set: { newValue in
                rootBassVolume = newValue
                SurvivalGameAudio.shared.setRootBassVolume(newValue)
            }
        )
    }

    private var sfxBinding: Binding<Float> {
        Binding(
            get: { sfxVolume },
            set: { newValue in
                sfxVolume = newValue
                SurvivalGameAudio.shared.setSfxVolume(newValue)
            }
        )
    }

    private var bgmBinding: Binding<Float> {
        Binding(
            get: { bgmVolume },
            set: { newValue in
                bgmVolume = newValue
                SurvivalGameAudio.shared.setBgmVolume(newValue)
            }
        )
    }

    private func syncVolumes() {
        masterVolume = SurvivalGameAudio.shared.masterVolume
        pianoVolume = SurvivalGameAudio.shared.pianoVolume
        rootBassVolume = SurvivalGameAudio.shared.rootBassVolume
        sfxVolume = SurvivalGameAudio.shared.sfxVolume
        bgmVolume = SurvivalGameAudio.shared.bgmVolume
    }

    private func volumeRow(icon: String, label: String, value: Binding<Float>) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .foregroundStyle(.white.opacity(0.9))
                .frame(width: 22)
            Text(label)
                .font(.subheadline)
                .foregroundStyle(.white)
                .frame(width: 82, alignment: .leading)
            Slider(value: value, in: 0...1)
                .tint(.yellow)
            Text("\(Int((value.wrappedValue * 100).rounded()))")
                .font(.caption.monospacedDigit())
                .foregroundStyle(.white.opacity(0.8))
                .frame(width: 32, alignment: .trailing)
        }
    }
}

struct SurvivalPauseSettingsSheet: View {
    let locale: AppLocale
    /// デモプレイ中は「タイトルに戻る」表記にする。
    var isDemo: Bool = false
    var stageRunMode: SurvivalStageRunModeConfig?
    let onResume: () -> Void
    let onExit: () -> Void

    @State private var masterVolume: Float = SurvivalGameAudio.shared.masterVolume
    @State private var bgmVolume: Float = SurvivalGameAudio.shared.bgmVolume
    @State private var sfxVolume: Float = SurvivalGameAudio.shared.sfxVolume
    @State private var pianoVolume: Float = SurvivalGameAudio.shared.pianoVolume
    @State private var rootBassVolume: Float = SurvivalGameAudio.shared.rootBassVolume
    @State private var isMuted: Bool = SurvivalGameAudio.shared.isMuted
    @State private var survivalStaffSliderValue: Double = 0
    @StateObject private var midiManager = MIDIManager.shared
    @State private var hintDraft: Bool = false
    @State private var keyboardDisplayMode = PianoKeyboardDisplayPreferences.load()

    private var isEnglishCopy: Bool { locale != .ja }

    private var displayRotationSection: some View {
        ScreenRotation180Toggle(
            locale: locale,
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

    var body: some View {
        ScrollView {
            VStack(spacing: 18) {
                Text(L10n.t("survival.pausedSettings", locale: locale, namespace: "game"))
                    .font(.title3.bold())
                    .foregroundStyle(.white)

                VStack(alignment: .leading, spacing: 14) {
                    Toggle(isOn: muteBinding) {
                        HStack(spacing: 8) {
                            Image(systemName: isMuted ? "speaker.slash.fill" : "speaker.wave.2.fill")
                                .foregroundStyle(.white)
                            Text(L10n.t("survival.mute", locale: locale, namespace: "game"))
                                .foregroundStyle(.white)
                                .font(.subheadline)
                        }
                    }
                    .tint(.yellow)

                    volumeRow(
                        icon: "speaker.wave.3.fill",
                        label: L10n.t("survival.master", locale: locale, namespace: "game"),
                        value: masterBinding
                    )

                    volumeRow(
                        icon: "music.note",
                        label: L10n.t("settings.bgm", locale: locale, namespace: "settings"),
                        value: bgmBinding
                    )

                    volumeRow(
                        icon: "waveform",
                        label: L10n.t("survival.sfxShort", locale: locale, namespace: "game"),
                        value: sfxBinding
                    )

                    volumeRow(
                        icon: "pianokeys",
                        label: L10n.t("survival.pianoShort", locale: locale, namespace: "game"),
                        value: pianoBinding
                    )

                    volumeRow(
                        icon: "circle.fill",
                        label: L10n.t("survival.rootShort", locale: locale, namespace: "game"),
                        value: rootBassBinding
                    )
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

                PianoKeyboardDisplayModeSection(
                    displayMode: $keyboardDisplayMode,
                    isEnglishCopy: isEnglishCopy
                )
                .padding(.horizontal, 18)

                NotationInstrumentSection(
                    locale: locale,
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
                    locale: locale,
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

                displayRotationSection

                staffSizeSection

                InputMethodSection(isEnglishCopy: isEnglishCopy)
                    .padding(.horizontal, 18)

                if let stageRunMode, !isDemo {
                    stageRunModeSection(stageRunMode)
                }

                VStack(spacing: 10) {
                    Button(action: onResume) {
                        Text(L10n.t("codeRun.resume", locale: locale, namespace: "game"))
                            .font(.headline)
                            .foregroundStyle(.black)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 12)
                            .background(Color.yellow)
                            .cornerRadius(10)
                    }

                    Button(action: onExit) {
                        Text(exitLabel)
                            .font(.subheadline)
                            .foregroundStyle(.white.opacity(0.85))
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
            survivalStaffSliderValue = SurvivalStaffSizeSliderControl.loadSliderValue(
                isPad: UIDevice.current.userInterfaceIdiom == .pad
            )
            if let stageRunMode {
                hintDraft = stageRunMode.hintMode
            }
        }
        .onChange(of: stageRunMode?.hintMode) { newValue in
            if let newValue {
                hintDraft = newValue
            }
        }
    }

    // MARK: - Run mode (HINT)

    private func stageRunModeSection(_ config: SurvivalStageRunModeConfig) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(L10n.t("earTraining.modeToggle", locale: locale, namespace: "game"))
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "fde68a"))

            runModeRadio(title: L10n.t("controls.performance", locale: locale, namespace: "game"), selected: !hintDraft) {
                hintDraft = false
            }
            runModeRadio(title: L10n.t("survival.practiceHintLabel", locale: locale, namespace: "game"), selected: hintDraft) {
                hintDraft = true
            }

            Button {
                config.onApplyHintModeAndRestart(hintDraft)
            } label: {
                Text(L10n.t("fantasy.applyAndRestart", locale: locale, namespace: "game"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.black)
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .background(Color(hex: "f59e0b"))
                    .cornerRadius(10)
            }
            .buttonStyle(.plain)
        }
        .padding(.horizontal, 18)
        .padding(.vertical, 14)
        .background(
            RoundedRectangle(cornerRadius: 14)
                .fill(Color.yellow.opacity(0.08))
        )
        .overlay(
            RoundedRectangle(cornerRadius: 14)
                .stroke(Color.yellow.opacity(0.35), lineWidth: 1)
        )
    }

    private func runModeRadio(title: String, selected: Bool, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 8) {
                Image(systemName: selected ? "largecircle.fill.circle" : "circle")
                    .foregroundStyle(selected ? Color(hex: "f59e0b") : .gray)
                Text(title)
                    .font(.subheadline)
                    .foregroundStyle(.white)
                Spacer(minLength: 0)
            }
        }
        .buttonStyle(.plain)
    }

    // MARK: - Staff size

    private var staffSizeSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "music.quarternote.3")
                    .foregroundStyle(.white)
                Text(L10n.t("survival.sheetMusicSize", locale: locale, namespace: "game"))
                    .foregroundStyle(.white)
                    .font(.subheadline.bold())
            }

            SurvivalStaffSizeSliderControl(
                locale: locale,
                sliderValue: $survivalStaffSliderValue,
                labelColor: .white,
                hintColor: .white.opacity(0.65),
                accentColor: .yellow
            )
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

    // MARK: - MIDI Section

    private var midiSection: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack(spacing: 8) {
                Image(systemName: "pianokeys.inverse")
                    .foregroundStyle(.white)
                Text(L10n.t("survival.midiKeyboard", locale: locale, namespace: "game"))
                    .foregroundStyle(.white)
                    .font(.subheadline.bold())
                Spacer()
                Button {
                    midiManager.refreshDevices()
                } label: {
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

    // MARK: - Exit label

    /// デモ中はマップ画面が存在しないためタイトル画面への戻りとなる。
    private var exitLabel: String {
        if isDemo {
            return L10n.t("survival.backToTitle", locale: locale, namespace: "game")
        }
        return L10n.t("controls.backToMap", locale: locale, namespace: "game")
    }

    // MARK: - Bindings (SurvivalGameAudio へ即時反映)

    private var masterBinding: Binding<Float> {
        Binding(
            get: { masterVolume },
            set: { newValue in
                masterVolume = newValue
                SurvivalGameAudio.shared.setMasterVolume(newValue)
            }
        )
    }

    private var bgmBinding: Binding<Float> {
        Binding(
            get: { bgmVolume },
            set: { newValue in
                bgmVolume = newValue
                SurvivalGameAudio.shared.setBgmVolume(newValue)
            }
        )
    }

    private var sfxBinding: Binding<Float> {
        Binding(
            get: { sfxVolume },
            set: { newValue in
                sfxVolume = newValue
                SurvivalGameAudio.shared.setSfxVolume(newValue)
            }
        )
    }

    private var pianoBinding: Binding<Float> {
        Binding(
            get: { pianoVolume },
            set: { newValue in
                pianoVolume = newValue
                SurvivalGameAudio.shared.setPianoVolume(newValue)
            }
        )
    }

    private var rootBassBinding: Binding<Float> {
        Binding(
            get: { rootBassVolume },
            set: { newValue in
                rootBassVolume = newValue
                SurvivalGameAudio.shared.setRootBassVolume(newValue)
            }
        )
    }

    private var muteBinding: Binding<Bool> {
        Binding(
            get: { isMuted },
            set: { newValue in
                isMuted = newValue
                SurvivalGameAudio.shared.setMuted(newValue)
            }
        )
    }

    // MARK: - Volume row

    private func volumeRow(icon: String, label: String, value: Binding<Float>) -> some View {
        HStack(spacing: 10) {
            Image(systemName: icon)
                .foregroundStyle(.white.opacity(0.9))
                .frame(width: 22)
            Text(label)
                .font(.subheadline)
                .foregroundStyle(.white)
                .frame(width: 82, alignment: .leading)
            Slider(value: value, in: 0...1)
                .tint(.yellow)
                .disabled(isMuted)
                .opacity(isMuted ? 0.4 : 1)
            Text("\(Int((value.wrappedValue * 100).rounded()))")
                .font(.caption.monospacedDigit())
                .foregroundStyle(.white.opacity(0.8))
                .frame(width: 32, alignment: .trailing)
        }
    }
}
