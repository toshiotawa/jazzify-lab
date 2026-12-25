import SwiftUI

/// 設定画面・ゲーム内設定モーダル共通の 180° 回転トグル。
struct ScreenRotation180Toggle: View {
    let locale: AppLocale
    var tint: Color = .purple
    var labelColor: Color = .white
    var footerColor: Color = Color.white.opacity(0.65)
    var showsFooter: Bool = true

    @State private var rotateScreen180 = ScreenRotationPreferences.load()

    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            Toggle(isOn: $rotateScreen180) {
                Text(L10n.t("rotate180.title", locale: locale, namespace: "settings"))
                    .foregroundStyle(labelColor)
            }
            .tint(tint)
            .onChange(of: rotateScreen180) { enabled in
                ScreenRotationPreferences.save(enabled)
                ScreenRotationApplier.shared.applyCurrentPreference()
            }

            if showsFooter {
                Text(
                    L10n.t("rotate180.hint", locale: locale, namespace: "settings")
                )
                .font(.caption)
                .foregroundStyle(footerColor)
                .fixedSize(horizontal: false, vertical: true)
            }
        }
        .onAppear {
            rotateScreen180 = ScreenRotationPreferences.load()
            ScreenRotationApplier.shared.applyCurrentPreference()
        }
    }
}
