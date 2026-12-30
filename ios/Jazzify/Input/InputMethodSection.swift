import AVFoundation
import AVKit
import Combine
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
    @State private var recognitionEngine = NoteInputPreferences.voiceRecognitionEngine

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
                MicrophoneRouteControl(isEnglishCopy: isEnglishCopy)
                recognitionEnginePicker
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
                            NoteInputManager.shared.startVoicePreview(inputChannel: newChannel)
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
            recognitionEngine = NoteInputPreferences.voiceRecognitionEngine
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
                .receive(on: DispatchQueue.main)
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
    private var recognitionEnginePicker: some View {
        Picker(isEnglishCopy ? "Recognition" : "認識", selection: $recognitionEngine) {
            ForEach(VoiceRecognitionEngine.allCases, id: \.self) { engine in
                Text(engine.label(isEnglishCopy: isEnglishCopy)).tag(engine)
            }
        }
        .pickerStyle(.segmented)
        .font(.caption)
        .onChange(of: recognitionEngine) { newValue in
            NoteInputPreferences.voiceRecognitionEngine = newValue
            Task { await applyRecognitionEngineChange() }
        }
    }

    @MainActor
    private func applyRecognitionEngineChange() async {
        if NoteInputManager.shared.hasActiveSubscribers {
            await NoteInputManager.shared.refreshActiveInput()
        } else if inputMethod == .voice {
            NoteInputManager.shared.stopVoicePreview()
            await startVoicePreviewIfNeeded()
        }
        refreshMonitor()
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

        if !hasHeadphones {
            Label(
                isEnglishCopy
                    ? "On the built-in speaker, guide melody is muted and backing is lowered."
                    : "スピーカー使用時はガイドメロディを抑え、伴奏の音量を下げます。",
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
                    NoteInputManager.shared.setMicSensitivity(level)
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
        guard !NoteInputManager.shared.voiceEngineActive else {
            refreshMonitor()
            return
        }
        NoteInputManager.shared.startVoicePreview(inputChannel: NoteInputPreferences.voiceInputChannel)
        refreshMonitor()
    }

    @MainActor
    private func stopVoicePreviewIfNeeded() {
        guard !NoteInputManager.shared.hasActiveSubscribers else { return }
        NoteInputManager.shared.stopVoicePreview()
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
        let manager = NoteInputManager.shared
        engineActive = manager.voiceEngineActive
        monitorNoteName = manager.voiceDetectedNoteName
        monitorError = manager.voiceLastError
        let snapshot = pitchEngine.monitorSnapshot(isActive: pitchEngine.isActive)
        monitorVolume = snapshot.volume
        monitorCaptureMs = snapshot.captureIntervalMs
        monitorInferenceMs = manager.voiceInferenceMs ?? snapshot.inferenceMs
    }

    private func formattedLatencyMs(_ value: Double?) -> String {
        guard let value else { return "—" }
        return String(format: "%.0fms", value)
    }
}

/// 選択要求や保存値ではなく、iOS が実際にルーティングした入力を表示する。
private struct MicrophoneRouteControl: View {
    let isEnglishCopy: Bool

    @State private var activeName: String?
    @State private var outputName: String?
    @State private var canSelect = false
    @State private var legacyInputs: [AVAudioSessionPortDescription] = []
    @State private var selectionFailed = false

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            LabeledContent(isEnglishCopy ? "Current input" : "現在の入力") {
                Text(activeName ?? (isEnglishCopy ? "Unavailable" : "入力なし"))
                    .multilineTextAlignment(.trailing)
            }
            .font(.subheadline)

            if let outputName {
                LabeledContent(isEnglishCopy ? "Current output" : "現在の出力", value: outputName)
                    .font(.caption)
                    .foregroundStyle(.secondary)
            }

            if canSelect {
                let title = isEnglishCopy ? "Select microphone" : "マイクを選択"
                if #available(iOS 26.0, *) {
                    #if compiler(>=6.2)
                    SystemMicrophoneButton(title: title)
                        .frame(height: 44)
                    #else
                    Text(isEnglishCopy
                         ? "Select the microphone in Control Center → Jazzify → Audio Input."
                         : "コントロールセンター → Jazzify → オーディオ入力でマイクを選択できます。")
                        .font(.caption)
                    #endif
                } else {
                    Menu(title) {
                        Button(isEnglishCopy ? "Automatic" : "自動") {
                            selectLegacyInput(uid: nil)
                        }
                        ForEach(legacyInputs, id: \.uid) { input in
                            Button(input.portName) {
                                selectLegacyInput(uid: input.uid)
                            }
                        }
                    }
                    if selectionFailed {
                        Text(isEnglishCopy
                             ? "Could not change the microphone. Check the connection."
                             : "マイクを変更できませんでした。接続を確認してください。")
                            .font(.caption)
                            .foregroundStyle(.red)
                    }
                }
            }
        }
        .onAppear(perform: refresh)
        .onReceive(NotificationCenter.default.publisher(for: AVAudioSession.routeChangeNotification)
            .receive(on: DispatchQueue.main)) { _ in refresh() }
        .onReceive(NotificationCenter.default.publisher(for: AppAudioSession.didReconfigureNotification)) { _ in
            refresh()
        }
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.didBecomeActiveNotification)) { _ in
            refresh()
        }
    }

    private func refresh() {
        let session = AVAudioSession.sharedInstance()
        canSelect = session.category == .playAndRecord && PitchInputEngine.microphonePermission == .granted
        let route = session.currentRoute
        activeName = canSelect ? route.inputs.first?.portName : nil
        outputName = route.outputs.first?.portName
        if #unavailable(iOS 26.0) {
            legacyInputs = canSelect ? (session.availableInputs ?? []) : []
        }
    }

    // 旧 OS でも明示操作時だけ要求する。再接続・画面復帰時に以前の選択を再適用しない。
    private func selectLegacyInput(uid: String?) {
        guard #unavailable(iOS 26.0) else { return }
        let session = AVAudioSession.sharedInstance()
        defer { refresh() }
        guard session.category == .playAndRecord else { return }
        var port: AVAudioSessionPortDescription?
        if let uid {
            guard let connected = session.availableInputs?.first(where: { $0.uid == uid }) else {
                selectionFailed = true
                return
            }
            port = connected
        }
        do {
            try session.setPreferredInput(port)
            selectionFailed = false
        } catch {
            selectionFailed = true
        }
    }
}

#if compiler(>=6.2)
/// コントロールセンターと同じ入力選択 UI。選択の保持は iOS に任せる。
@available(iOS 26.0, *)
private struct SystemMicrophoneButton: UIViewRepresentable {
    let title: String

    func makeUIView(context: Context) -> UIButton {
        let button = UIButton(type: .system)
        let picker = AVInputPickerInteraction()
        button.addInteraction(picker)
        button.addAction(UIAction { [weak picker] _ in
            picker?.present()
        }, for: .primaryActionTriggered)
        return button
    }

    func updateUIView(_ button: UIButton, context: Context) {
        button.setTitle(title, for: .normal)
    }
}
#endif

/// マイク入力を選んだときに表示する、音声入力の簡単な説明（画像つき）。
/// ゲーム中の設定シートでも使えるよう、外部リンクには SwiftUI の Link を使う。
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
                     ? "An acoustic guitar next to an iPhone connected to wired USB-C earbuds with an inline microphone"
                     : "アコースティックギターと、マイク付きの有線イヤホンをUSB-CでつないだiPhone")

            Text(isEnglishCopy
                 ? "For some exercises, use headphones so the mic won’t pick up the backing track or demo. If your guitar sounds too quiet, move the active mic closer to the strings and check the input level."
                 : "一部の課題では、マイクが伴奏やお手本を拾わないよう、イヤホンを使ってください。ギターの音を拾いにくいときは、使用中のマイクを弦に近づけ、入力レベルを確認してください。")
                .font(.caption)
                .foregroundStyle(.secondary)
                .fixedSize(horizontal: false, vertical: true)

            EarPodsProductLink(isEnglish: isEnglishCopy)

            DisclosureGroup(isEnglishCopy ? "Audio interface example" : "オーディオインターフェースの接続例") {
                AudioInterfaceGuide(isEnglish: isEnglishCopy)
                    .padding(.top, 6)
            }
            .font(.subheadline)
        }
        .padding(.vertical, 4)
    }
}

/// 開始画面向けの入力選択。音量モニター用タイマーは持たない。
struct GameStartInputSection: View {
    let isEnglishCopy: Bool
    var onVoicePreparingChange: ((Bool) -> Void)? = nil

    @ObservedObject private var midiManager = MIDIManager.shared
    @ObservedObject private var noteInput = NoteInputManager.shared
    @State private var inputMethod: NoteInputMethod = NoteInputPreferences.inputMethod
    @State private var recognitionEngine = NoteInputPreferences.voiceRecognitionEngine

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(isEnglishCopy ? "Note input" : "入力方式")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.white.opacity(0.85))

            Picker(isEnglishCopy ? "Note input" : "入力方式", selection: $inputMethod) {
                Text("MIDI").tag(NoteInputMethod.midi)
                Text(isEnglishCopy ? "Microphone" : "マイク").tag(NoteInputMethod.voice)
                Text(isEnglishCopy ? "Touch" : "画面").tag(NoteInputMethod.touch)
            }
            .pickerStyle(.segmented)
            .onChange(of: inputMethod) { newValue in
                NoteInputManager.shared.inputMethod = newValue
                if newValue == .voice {
                    onVoicePreparingChange?(true)
                    Task {
                        await PitchInputEngine.ensureMicrophonePermission()
                        _ = await NoteInputManager.shared.waitUntilVoiceInputReady()
                        onVoicePreparingChange?(false)
                    }
                } else {
                    onVoicePreparingChange?(false)
                }
            }

            if inputMethod == .midi {
                if midiManager.availableDevices.isEmpty {
                    Text(isEnglishCopy ? "No MIDI device found" : "MIDIデバイスが見つかりません")
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.7))
                } else {
                    ForEach(midiManager.availableDevices) { device in
                        Button {
                            midiManager.selectDevice(uniqueID: device.uniqueID)
                        } label: {
                            HStack {
                                Text(device.displayName)
                                    .font(.caption)
                                    .foregroundStyle(.white)
                                Spacer()
                                if midiManager.selectedDeviceID == device.uniqueID {
                                    Image(systemName: "checkmark")
                                        .foregroundStyle(.white)
                                }
                            }
                        }
                        .buttonStyle(.plain)
                    }
                }
            } else if inputMethod == .voice {
                MicrophoneRouteControl(isEnglishCopy: isEnglishCopy)
                Picker(isEnglishCopy ? "Recognition" : "認識", selection: $recognitionEngine) {
                    ForEach(VoiceRecognitionEngine.allCases, id: \.self) { engine in
                        Text(engine.label(isEnglishCopy: isEnglishCopy)).tag(engine)
                    }
                }
                .pickerStyle(.segmented)
                .onChange(of: recognitionEngine) { newValue in
                    NoteInputPreferences.voiceRecognitionEngine = newValue
                    onVoicePreparingChange?(true)
                    Task {
                        if NoteInputManager.shared.hasActiveSubscribers {
                            await NoteInputManager.shared.refreshActiveInput()
                        }
                        _ = await NoteInputManager.shared.waitUntilVoiceInputReady()
                        onVoicePreparingChange?(false)
                    }
                }
                if noteInput.voicePreparing {
                    Text(isEnglishCopy ? "Preparing microphone…" : "マイクを準備しています…")
                        .font(.caption2)
                        .foregroundStyle(.white.opacity(0.7))
                }
            }
        }
        .onAppear {
            inputMethod = NoteInputPreferences.inputMethod
            recognitionEngine = NoteInputPreferences.voiceRecognitionEngine
            onVoicePreparingChange?(inputMethod == .voice && noteInput.voicePreparing)
        }
    }
}
