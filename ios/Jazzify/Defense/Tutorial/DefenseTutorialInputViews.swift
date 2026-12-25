import SwiftUI

struct DefenseTutorialInputChoiceView: View {
    let isEnglishCopy: Bool
    var localeOverride: AppLocale? = nil
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy, override: localeOverride) }
    let onSelect: (NoteInputMethod) -> Void

    var body: some View {
        VStack(spacing: 16) {
            Text(L10n.t("defenseTut.chooseInput", locale: locale, namespace: "game"))
                .font(.title3.weight(.semibold))
                .frame(maxWidth: .infinity, alignment: .center)

            choiceButton(
                title: "MIDI",
                subtitle: L10n.t("defenseTut.midiDesc", locale: locale, namespace: "game"),
                method: .midi
            )
            choiceButton(
                title: L10n.t("defenseTut.micTitle", locale: locale, namespace: "game"),
                subtitle: L10n.t("defenseTut.micDesc", locale: locale, namespace: "game"),
                method: .voice
            )
            choiceButton(
                title: L10n.t("defenseTut.touchTitle", locale: locale, namespace: "game"),
                subtitle: L10n.t("defenseTut.touchDesc", locale: locale, namespace: "game"),
                method: .touch
            )
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 24)
        .frame(maxWidth: 560)
        .frame(maxWidth: .infinity)
    }

    private func choiceButton(title: String, subtitle: String, method: NoteInputMethod) -> some View {
        Button {
            onSelect(method)
        } label: {
            VStack(alignment: .leading, spacing: 8) {
                Text(title)
                    .font(.headline)
                Text(subtitle)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .padding(16)
            .background(Color.white.opacity(0.08))
            .clipShape(RoundedRectangle(cornerRadius: 12))
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color.white.opacity(0.18), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }
}

struct DefenseTutorialInputPanelView: View {
    let inputMethod: NoteInputMethod
    let isEnglishCopy: Bool
    var localeOverride: AppLocale? = nil
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy, override: localeOverride) }
    let onReady: () -> Void
    let onFallbackInput: ((NoteInputMethod) -> Void)?

    @ObservedObject private var midiManager = MIDIManager.shared
    @State private var micSensitivity = Double(NoteInputPreferences.micSensitivity)
    @State private var midiVolume = Double(NoteInputPreferences.midiVolume)
    @State private var permission = PitchInputEngine.MicrophonePermission.undetermined
    @State private var monitorNoteName: String?
    @State private var monitorTimer: Timer?

    init(
        inputMethod: NoteInputMethod,
        isEnglishCopy: Bool,
        onReady: @escaping () -> Void,
        onFallbackInput: ((NoteInputMethod) -> Void)? = nil
    ) {
        self.inputMethod = inputMethod
        self.isEnglishCopy = isEnglishCopy
        self.onReady = onReady
        self.onFallbackInput = onFallbackInput
    }

    private var isMidiConnected: Bool {
        guard let selected = midiManager.selectedDeviceID else { return false }
        return midiManager.availableDevices.contains(where: { $0.uniqueID == selected })
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 16) {
                if inputMethod == .touch {
                    Text(L10n.t("defenseTut.touchHint", locale: locale, namespace: "game"))
                        .font(.subheadline)
                        .foregroundStyle(.secondary)
                } else if inputMethod == .midi {
                    midiSetup
                } else {
                    voiceSetup
                }

                Button(L10n.t("defenseTut.start", locale: locale, namespace: "game"), action: onReady)
                    .buttonStyle(.borderedProminent)
                    .frame(maxWidth: .infinity)
                    .disabled(inputMethod == .midi && !isMidiConnected)
            }
            .padding(.horizontal, 16)
            .padding(.vertical, 24)
        }
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
        .onAppear {
            NoteInputManager.shared.inputMethod = inputMethod
            micSensitivity = Double(NoteInputPreferences.micSensitivity)
            midiVolume = Double(NoteInputPreferences.midiVolume)
            permission = PitchInputEngine.microphonePermission
            if inputMethod == .voice {
                Task {
                    await startVoicePreviewIfNeeded()
                    startMonitorTimer()
                }
            }
        }
        .onDisappear {
            stopMonitorTimer()
            if inputMethod == .voice {
                stopVoicePreviewIfNeeded()
            }
        }
    }

    @ViewBuilder
    private var midiSetup: some View {
        if midiManager.availableDevices.isEmpty {
            Text(L10n.t("defenseTut.noMidiDevice", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.secondary)
        } else {
            ForEach(midiManager.availableDevices) { device in
                Button {
                    midiManager.selectDevice(uniqueID: device.uniqueID)
                } label: {
                    HStack {
                        Text(device.displayName)
                        Spacer()
                        if midiManager.selectedDeviceID == device.uniqueID {
                            Image(systemName: "checkmark")
                        }
                    }
                }
                .buttonStyle(.plain)
            }
        }

        VStack(alignment: .leading, spacing: 4) {
            Text(L10n.t("defenseTut.keyboardVolume", locale: locale, namespace: "game"))
                .font(.caption)
            Slider(value: $midiVolume, in: 0...1)
                .onChange(of: midiVolume) { newValue in
                    NoteInputPreferences.midiVolume = Float(newValue)
                }
        }

        if !isMidiConnected, let onFallbackInput {
            VStack(alignment: .leading, spacing: 8) {
                Text(L10n.t("defenseTut.noMidiDevice", locale: locale, namespace: "game"))
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Button(L10n.t("defenseTut.continueMic", locale: locale, namespace: "game")) {
                    onFallbackInput(.voice)
                }
                .buttonStyle(.bordered)
                .frame(maxWidth: .infinity)
                Button(L10n.t("defenseTut.continueTouch", locale: locale, namespace: "game")) {
                    onFallbackInput(.touch)
                }
                .buttonStyle(.bordered)
                .frame(maxWidth: .infinity)
            }
            .padding(.top, 8)
        }
    }

    @ViewBuilder
    private var voiceSetup: some View {
        Text(L10n.t("defenseTut.headphoneHint", locale: locale, namespace: "game"))
            .font(.subheadline)
            .foregroundStyle(.orange)

        if permission == .denied {
            Text(L10n.t("defenseTut.micPermissionHint", locale: locale, namespace: "game"))
                .font(.caption)
                .foregroundStyle(.red)
        }

        if let monitorNoteName {
            Text(L10n.t("defenseTut.detectedNote", locale: locale, namespace: "game", params: ["note": monitorNoteName]))
                .font(.caption)
        }

        VStack(alignment: .leading, spacing: 4) {
            Text(L10n.t("defenseTut.micSensitivity", locale: locale, namespace: "game", params: ["val": String(Int(micSensitivity))]))
                .font(.caption)
            Slider(value: $micSensitivity, in: 1...5, step: 1)
                .onChange(of: micSensitivity) { newValue in
                    let level = Int(newValue.rounded())
                    NoteInputPreferences.micSensitivity = level
                    PitchInputEngine.shared.setSensitivity(level)
                    PitchPleaseVoiceEngine.shared.setMicSensitivity(level)
                }
            Text(L10n.t("defenseTut.micSensitivityHint", locale: locale, namespace: "game"))
                .font(.caption2)
                .foregroundStyle(.secondary)
        }
    }

    @MainActor
    private func startVoicePreviewIfNeeded() async {
        guard !NoteInputManager.shared.hasActiveSubscribers else { return }
        guard !PitchInputEngine.shared.isActive else { return }
        await PitchInputEngine.ensureMicrophonePermission()
        permission = PitchInputEngine.microphonePermission
        try? await PitchInputEngine.shared.start()
        PitchInputEngine.shared.setSensitivity(NoteInputPreferences.micSensitivity)
        PitchInputEngine.shared.setPitchStableFrames(NoteInputPreferences.pitchStableFrames)
        PitchInputEngine.shared.setLowRegister(NoteInputPreferences.voiceLowRegister)
        refreshMonitor()
    }

    @MainActor
    private func stopVoicePreviewIfNeeded() {
        guard !NoteInputManager.shared.hasActiveSubscribers else { return }
        PitchInputEngine.shared.stop()
    }

    private func startMonitorTimer() {
        stopMonitorTimer()
        monitorTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 30.0, repeats: true) { _ in
            Task { @MainActor in
                refreshMonitor()
            }
        }
    }

    private func stopMonitorTimer() {
        monitorTimer?.invalidate()
        monitorTimer = nil
    }

    @MainActor
    private func refreshMonitor() {
        let snapshot = PitchInputEngine.shared.monitorSnapshot(
            isActive: PitchInputEngine.shared.isActive
        )
        monitorNoteName = snapshot.detectedNoteName
    }
}
