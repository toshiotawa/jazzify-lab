import SwiftUI

/// 設定画面・ゲーム内設定モーダル共通の「異名同音の簡略表示」トグル。
struct EnharmonicDisplayToggle: View {
    let locale: AppLocale
    var tint: Color = .purple
    var labelColor: Color = .white
    var footerColor: Color = Color.white.opacity(0.65)
    var showsFooter: Bool = true

    @EnvironmentObject private var appState: AppState
    @State private var simpleEnharmonicDisplay = EnharmonicDisplayPreferences.load()

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle(isOn: $simpleEnharmonicDisplay) {
                Text(L10n.t("enharmonic.title", locale: locale, namespace: "settings"))
                    .foregroundStyle(labelColor)
            }
            .tint(tint)
            .onChange(of: simpleEnharmonicDisplay) { enabled in
                // 外部同期（ログイン時など）で state が追従した場合は保存済みなので再保存しない
                guard enabled != EnharmonicDisplayPreferences.load() else { return }
                Task { await appState.updateSimpleEnharmonicDisplay(enabled) }
            }

            if showsFooter {
                Text(
                    L10n.t("enharmonic.hint", locale: locale, namespace: "settings")
                )
                .font(.caption)
                .foregroundStyle(footerColor)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .onAppear {
            simpleEnharmonicDisplay = EnharmonicDisplayPreferences.load()
        }
        .onReceive(NotificationCenter.default.publisher(for: .enharmonicDisplayDidChange)) { _ in
            simpleEnharmonicDisplay = EnharmonicDisplayPreferences.load()
        }
    }
}
