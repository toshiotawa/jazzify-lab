import Foundation

enum NoteInputMethod: String {
    case midi
    case voice
    case touch
}

enum NoteInputPreferences {
    private static let methodKey = "jazzify.input.method"
    private static let legacyMicSensitivityKey = "jazzify.input.micSensitivity"
    private static let micSensitivityKey = "jazzify.input.micSensitivityV2"
    private static let voiceLowRegisterKey = "jazzify.input.voiceLowRegister"
    private static let voiceInputChannelKey = "jazzify.input.voiceInputChannel"

    private static func migrateLegacyMicSensitivity(_ legacy: Int) -> Int {
        if legacy <= 2 { return 1 }
        if legacy <= 4 { return 2 }
        if legacy == 5 { return 3 }
        if legacy <= 7 { return 4 }
        return 5
    }

    static var inputMethod: NoteInputMethod {
        get {
            guard let raw = UserDefaults.standard.string(forKey: methodKey),
                  let method = NoteInputMethod(rawValue: raw) else {
                return .midi
            }
            return method
        }
        set {
            UserDefaults.standard.set(newValue.rawValue, forKey: methodKey)
        }
    }

    static var micSensitivity: Int {
        get {
            let stored = UserDefaults.standard.integer(forKey: micSensitivityKey)
            if stored > 0 {
                return min(5, max(1, stored))
            }
            let legacy = UserDefaults.standard.integer(forKey: legacyMicSensitivityKey)
            if legacy > 0 {
                let migrated = migrateLegacyMicSensitivity(legacy)
                UserDefaults.standard.set(migrated, forKey: micSensitivityKey)
                return migrated
            }
            return 3
        }
        set {
            UserDefaults.standard.set(min(5, max(1, newValue)), forKey: micSensitivityKey)
        }
    }

    /// 1 始まりの入力チャンネル（USB オーディオインターフェースの多チャンネルにも対応）。
    static var voiceInputChannel: Int {
        get {
            let stored = UserDefaults.standard.integer(forKey: voiceInputChannelKey)
            return stored >= 1 ? min(32, stored) : 1
        }
        set {
            UserDefaults.standard.set(max(1, min(32, newValue)), forKey: voiceInputChannelKey)
        }
    }

    static var voiceLowRegister: Bool {
        get { UserDefaults.standard.bool(forKey: voiceLowRegisterKey) }
        set { UserDefaults.standard.set(newValue, forKey: voiceLowRegisterKey) }
    }

    static var pitchShiftSemitones: Int {
        voiceLowRegister ? 12 : 0
    }

    static var pitchStableFrames: Int {
        4
    }

    static var midiVolume: Float {
        get { SurvivalGameAudio.shared.pianoVolume }
        set { SurvivalGameAudio.shared.setPianoVolume(max(0, min(1, newValue))) }
    }
}
