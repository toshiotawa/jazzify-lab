import AVFoundation
import SwiftUI
import UIKit

/// 入力方式（MIDI / マイク）の共通設定ブロック。
/// List と VStack のどちらに置かれても崩れないよう `Section` ではなく `VStack` で構成する。
struct InputMethodSection: View {
    let isEnglishCopy: Bool

    @ObservedObject private var midiManager = MIDIManager.shared
    @State private var inputMethod: NoteInputMethod = NoteInputPreferences.inputMethod
    @State private var permission: PitchInputEngine.MicrophonePermission = .undetermined
    @State private var hasHeadphones = true
    @State private var monitorVolume: Double = 0
    @State private var monitorNoteName: String?
    @State private var monitorError: String?
    @State private var monitorCaptureMs: Double?
    @State private var monitorInferenceMs: Double?
    @State private var engineActive = false
    @State private var monitorTimer: Timer?
    @State private var midiVolume = Double(NoteInputPreferences.midiVolume)
    @State private var micSensitivity = Double(NoteInputPreferences.micSensitivity)
    @State private var voiceInputChannel = NoteInputPreferences.voiceInputChannel
    @State private var availableInputChannels = AppAudioSession.shared.availableInputChannelCount
    @State private var isScreenCaptured = UIScreen.main.isCaptured

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(isEnglishCopy ? "Note input" : "入力方式")
                .font(.subheadline.weight(.semibold))

            Picker(isEnglishCopy ? "Note input" : "入力方式", selection: $inputMethod) {
                Text("MIDI").tag(NoteInputMethod.midi)
                Text(isEnglishCopy ? "Microphone" : "マイク").tag(NoteInputMethod.voice)
                Text(isEnglishCopy ? "Touch" : "画面").tag(NoteInputMethod.touch)
            }
            .pickerStyle(.segmented)
            .onChange(of: inputMethod) { newValue in
                NoteInputManager.shared.inputMethod = newValue
                guard newValue == .voice else {
                    stopVoicePreviewIfNeeded()
                    stopMonitorTimer()
                    return
                }
                Task {
                    await PitchInputEngine.ensureMicrophonePermission()
                    permission = PitchInputEngine.microphonePermission
                    await startVoicePreviewIfNeeded()
                    startMonitorTimer()
                }
            }

            if inputMethod == .touch {
                Text(isEnglishCopy
                     ? "Use the on-screen keyboard in the game."
                     : "ゲーム内の画面鍵盤を使って演奏します。")
                    .font(.caption)
                    .foregroundStyle(.secondary)
            } else if inputMethod == .midi {
                midiDeviceList
                midiVolumeControl
            } else {
                AudioInputGuideSummary(isEnglishCopy: isEnglishCopy)
                voiceSettings
                let maxSelectableChannels = max(2, availableInputChannels, voiceInputChannel)
                Picker(isEnglishCopy ? "Input channel" : "入力チャンネル", selection: $voiceInputChannel) {
                    ForEach(1...maxSelectableChannels, id: \.self) { ch in
                        Text(isEnglishCopy ? "Input \(ch)" : "入力\(ch)").tag(ch)
                    }
                }
                .font(.caption)
                .onChange(of: voiceInputChannel) { newChannel in
                    NoteInputPreferences.voiceInputChannel = newChannel
                    Task {
                        if NoteInputManager.shared.hasActiveSubscribers {
                            await NoteInputManager.shared.refreshActiveInput()
                        } else {
                            PitchPleaseVoiceEngine.shared.start(inputChannel: newChannel)
                        }
                        refreshMonitor()
                    }
                }
                if availableInputChannels > 1 {
                    Text(
                        isEnglishCopy
                            ? "Detected input channels: \(availableInputChannels)ch"
                            : "検出入力チャンネル数: \(availableInputChannels)ch"
                    )
                    .font(.caption2)
                    .foregroundStyle(.secondary)
                }
            }

        }
        .onAppear {
            inputMethod = NoteInputPreferences.inputMethod
            midiVolume = Double(NoteInputPreferences.midiVolume)
            micSensitivity = Double(NoteInputPreferences.micSensitivity)
            voiceInputChannel = NoteInputPreferences.voiceInputChannel
            permission = PitchInputEngine.microphonePermission
            isScreenCaptured = UIScreen.main.isCaptured
            refreshHeadphoneState()
            if inputMethod == .voice {
                Task {
                    await startVoicePreviewIfNeeded()
                    startMonitorTimer()
                }
            }
        }
        .onDisappear {
            stopMonitorTimer()
            stopVoicePreviewIfNeeded()
        }
        .onReceive(
            NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)
        ) { _ in
            refreshHeadphoneState()
        }
        .onReceive(
            NotificationCenter.default.publisher(for: UIScreen.capturedDidChangeNotification)
        ) { _ in
            isScreenCaptured = UIScreen.main.isCaptured
        }
    }

    @ViewBuilder
    private var midiVolumeControl: some View {
        VStack(alignment: .leading, spacing: 4) {
            Text(isEnglishCopy ? "Keyboard volume" : "鍵盤音量")
                .font(.caption)
            Slider(value: $midiVolume, in: 0...1)
                .onChange(of: midiVolume) { newValue in
                    NoteInputPreferences.midiVolume = Float(newValue)
                }
        }
    }

    @ViewBuilder
    private var midiDeviceList: some View {
        if midiManager.availableDevices.isEmpty {
            Text(isEnglishCopy ? "No MIDI device found" : "MIDIデバイスが見つかりません")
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
    }

    @ViewBuilder
    private var voiceSettings: some View {
        if permission == .denied {
            Text(
                isEnglishCopy
                    ? "Microphone access is denied. Enable it in Settings > Jazzify."
                    : "マイクが許可されていません。設定アプリの Jazzify から許可してください。"
            )
            .font(.caption)
            .foregroundStyle(.red)
        }

        Text(
            isEnglishCopy
                ? "Monophonic only. Chord modes detect one note at a time."
                : "単音入力専用です。和音モードでは1音ずつしか判定されません。"
        )
        .font(.caption)
        .foregroundStyle(.secondary)

        if !hasHeadphones {
            Label(
                isEnglishCopy
                    ? "On the built-in speaker, guide melody is muted and backing is lowered. Use headphones if notes are mis-detected."
                    : "スピーカー時はガイドメロディを抑え、伴奏を下げます。誤反応する場合はヘッドホンかフレーズ音量を下げてください。",
                systemImage: "headphones"
            )
            .font(.caption)
            .foregroundStyle(.orange)
        }

        if isScreenCaptured {
            Label(
                isEnglishCopy
                    ? "During screen recording: use headphones and turn off the recording microphone in Control Center for stable input."
                    : "画面収録中: ヘッドホン推奨。コントロールセンターの画面収録で「マイク」をオフにすると入力が安定します。",
                systemImage: "record.circle"
            )
            .font(.caption)
            .foregroundStyle(.orange)
        }

        VStack(alignment: .leading, spacing: 4) {
            Text(
                isEnglishCopy
                    ? "Input level"
                    : "入力レベル"
            )
            .font(.caption)
            GeometryReader { geometry in
                ZStack(alignment: .leading) {
                    Capsule()
                        .fill(Color.secondary.opacity(0.2))
                    Capsule()
                        .fill(engineActive ? Color.green : Color.secondary.opacity(0.4))
                        .frame(width: geometry.size.width * CGFloat(min(1, max(0, monitorVolume))))
                }
            }
            .frame(height: 8)

            if let monitorNoteName {
                Text(
                    isEnglishCopy
                        ? "Detected: \(monitorNoteName)"
                        : "検出: \(monitorNoteName)"
                )
                .font(.caption)
                .foregroundStyle(.primary)
            } else if engineActive {
                Text(
                    isEnglishCopy
                        ? "Listening…"
                        : "待機中…"
                )
                .font(.caption)
                .foregroundStyle(.secondary)
            }

            if let monitorError, !engineActive {
                Text(monitorError)
                    .font(.caption)
                    .foregroundStyle(.red)
            }

            #if DEBUG
            if engineActive, monitorCaptureMs != nil || monitorInferenceMs != nil {
                Text(
                    isEnglishCopy
                        ? "Input \(formattedLatencyMs(monitorCaptureMs)) / infer \(formattedLatencyMs(monitorInferenceMs))"
                        : "入力 \(formattedLatencyMs(monitorCaptureMs)) / 推論 \(formattedLatencyMs(monitorInferenceMs))"
                )
                .font(.caption2.monospacedDigit())
                .foregroundStyle(.secondary)
            }
            #endif
        }

        VStack(alignment: .leading, spacing: 4) {
            Text(
                isEnglishCopy
                    ? "Recognition sensitivity: \(Int(micSensitivity))"
                    : "認識感度: \(Int(micSensitivity))"
            )
            .font(.caption)
            Slider(value: $micSensitivity, in: 1...5, step: 1)
                .onChange(of: micSensitivity) { newValue in
                    let level = Int(newValue.rounded())
                    NoteInputPreferences.micSensitivity = level
                    PitchPleaseVoiceEngine.shared.setMicSensitivity(level)
                    PitchInputEngine.shared.setSensitivity(level)
                }
            Text(
                isEnglishCopy
                    ? "Recommended: 3. Higher values detect quieter notes; 5 is the most sensitive and may pick up noise."
                    : "おすすめ: 3。高いほど小さな音でも反応します。5 は最も高く、雑音も拾いやすいです。"
            )
            .font(.caption2)
            .foregroundStyle(.secondary)
        }
    }

    private func refreshHeadphoneState() {
        hasHeadphones = AudioRouteHelper.hasHeadphoneOutput()
        availableInputChannels = AppAudioSession.shared.availableInputChannelCount
    }

    @MainActor
    private func startVoicePreviewIfNeeded() async {
        guard inputMethod == .voice else { return }
        guard !NoteInputManager.shared.hasActiveSubscribers else { return }
        guard !PitchPleaseVoiceEngine.shared.isActive else {
            refreshMonitor()
            return
        }
        PitchPleaseVoiceEngine.shared.start(inputChannel: NoteInputPreferences.voiceInputChannel)
        refreshMonitor()
    }

    @MainActor
    private func stopVoicePreviewIfNeeded() {
        guard !NoteInputManager.shared.hasActiveSubscribers else { return }
        PitchPleaseVoiceEngine.shared.stop()
        engineActive = false
        monitorVolume = 0
        monitorNoteName = nil
        monitorCaptureMs = nil
        monitorInferenceMs = nil
    }

    private func startMonitorTimer() {
        stopMonitorTimer()
        monitorTimer = Timer.scheduledTimer(withTimeInterval: 1.0 / 15.0, repeats: true) { _ in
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
        let pitchEngine = PitchInputEngine.shared
        let voiceEngine = PitchPleaseVoiceEngine.shared
        engineActive = voiceEngine.isActive
        monitorNoteName = voiceEngine.detectedNoteName
        monitorError = voiceEngine.lastError
        let snapshot = pitchEngine.monitorSnapshot(isActive: pitchEngine.isActive)
        monitorVolume = snapshot.volume
        monitorCaptureMs = snapshot.captureIntervalMs
        monitorInferenceMs = snapshot.inferenceMs
    }

    private func formattedLatencyMs(_ value: Double?) -> String {
        guard let value else { return "—" }
        return String(format: "%.0fms", value)
    }
}

/// マイク入力を選んだときに表示する、音声入力の簡単な説明（画像つき）。
/// NavigationStack の外（ゲーム中の設定シート等）でも使えるよう、リンクは置かず説明を直接表示する。
private struct AudioInputGuideSummary: View {
    let isEnglishCopy: Bool

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Image("audio_input_guide")
                .resizable()
                .scaledToFit()
                .frame(maxWidth: .infinity, maxHeight: 200)
                .padding(8)
                .background(
                    RoundedRectangle(cornerRadius: 12)
                        .fill(Color.white.opacity(0.04))
                )
                .accessibilityLabel(isEnglishCopy
                     ? "An iPhone placed near an acoustic guitar, with a wireless lavalier microphone clipped to the guitar"
                     : "アコースティックギターの近くに置いたiPhoneと、ギターに付けたワイヤレスピンマイクの図")

            Text(isEnglishCopy
                 ? "Move your device's microphone close to where your instrument produces sound. Acoustic guitar, bass, and similar instruments can be hard to capture with the built-in microphone; in that case, a USB-C wireless (Bluetooth) lavalier microphone is recommended."
                 : "楽器の音が出るところに、端末のマイクを近づけてください。ギターやベースの生音などは本体のマイクだけでは拾いきれないことがあります。その場合は、USB-C接続のワイヤレス（Bluetooth）ピンマイクがおすすめです。")
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)

        }
        .padding(.vertical, 4)
    }
}
