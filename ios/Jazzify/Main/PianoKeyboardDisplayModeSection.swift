import SwiftUI

extension View {
    /// 設定変更時に `@State` の表示モードを UserDefaults と同期する。
    func syncPianoKeyboardDisplayMode(_ displayMode: Binding<PianoKeyboardDisplayMode>) -> some View {
        onReceive(NotificationCenter.default.publisher(for: .pianoKeyboardDisplayModeDidChange)) { _ in
            displayMode.wrappedValue = PianoKeyboardDisplayPreferences.load()
        }
    }
}

/// 鍵盤表示モード（全モード共通）。
struct PianoKeyboardDisplayModeSection: View {
    @Binding var displayMode: PianoKeyboardDisplayMode
    let isEnglishCopy: Bool
    var localeOverride: AppLocale? = nil
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy, override: localeOverride) }

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(L10n.t("keyboard.displayLabel", locale: locale, namespace: "game"))
                .font(.subheadline.weight(.semibold))
            Picker(L10n.t("keyboard.displayLabel", locale: locale, namespace: "game"), selection: $displayMode) {
                Text(L10n.t("keyboard.fitRange", locale: locale, namespace: "game"))
                    .tag(PianoKeyboardDisplayMode.questionRangeFit)
                Text(L10n.t("keyboard.full88", locale: locale, namespace: "game"))
                    .tag(PianoKeyboardDisplayMode.full88Keys)
            }
            .pickerStyle(.segmented)
            .onChange(of: displayMode) { newValue in
                PianoKeyboardDisplayPreferences.save(newValue)
            }
        }
    }
}
