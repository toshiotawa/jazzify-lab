import SwiftUI

struct DefenseTutorialSetupView: View {
    let settings: DefenseTutorialNotationSettings
    let isEnglishCopy: Bool
    var localeOverride: AppLocale? = nil
    private var locale: AppLocale { L10n.resolveFallbackLocale(isEnglishCopy: isEnglishCopy, override: localeOverride) }
    let mode: Mode
    let onChange: (DefenseTutorialNotationSettings) -> Void
    let onConfirm: () -> Void
    let onBackToEdit: (() -> Void)?

    enum Mode {
        case edit
        case confirm
    }

    var body: some View {
        if mode == .confirm {
            confirmBody
        } else {
            editBody
        }
    }

    private var confirmBody: some View {
        let preset = NotationInstrumentCatalog.preset(for: settings.notationInstrumentId)
        let instrumentLabel = isEnglishCopy ? preset.labelEn : preset.labelJa
        return VStack(spacing: 24) {
            Text(L10n.t("defenseTut.setupPreview", locale: locale, namespace: "game"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            Text(instrumentLabel)
                .font(.title2.bold())
                .multilineTextAlignment(.center)

            Text(DefenseTutorialNotation.formatTutorialNotationLabel(settings, isEnglishCopy: isEnglishCopy))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            Text(DefenseTutorialNotation.formatOctaveShiftLabel(
                settings.notationOctaveShift,
                isEnglishCopy: isEnglishCopy
            ))
            .font(.subheadline)
            .foregroundStyle(.primary)
            .multilineTextAlignment(.center)

            Text(L10n.t("defenseTut.confirmPrompt", locale: locale, namespace: "game"))
                .font(.subheadline)
                .foregroundStyle(.secondary)
                .multilineTextAlignment(.center)

            HStack(spacing: 12) {
                if let onBackToEdit {
                    Button(L10n.t("defenseTut.change", locale: locale, namespace: "game"), action: onBackToEdit)
                        .buttonStyle(.bordered)
                }
                Button(L10n.t("defenseTut.continueSetup", locale: locale, namespace: "game"), action: onConfirm)
                    .buttonStyle(.borderedProminent)
            }
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 32)
        .frame(maxWidth: 480)
        .frame(maxWidth: .infinity)
    }

    private var editBody: some View {
        VStack(alignment: .leading, spacing: 20) {
            VStack(spacing: 8) {
                Text(L10n.t("defenseTut.chooseInstrument", locale: locale, namespace: "game"))
                    .font(.title3.weight(.semibold))
                    .frame(maxWidth: .infinity, alignment: .center)
                Text(L10n.t("defenseTut.concertKeyHint", locale: locale, namespace: "game"))
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .frame(maxWidth: .infinity, alignment: .center)
            }

            VStack(alignment: .leading, spacing: 8) {
                Text(L10n.t("defenseTut.instrumentLabel", locale: locale, namespace: "game"))
                    .font(.caption.weight(.semibold))
                Picker(L10n.t("defenseTut.instrumentLabel", locale: locale, namespace: "game"), selection: instrumentBinding) {
                    ForEach(NotationInstrumentCatalog.presets, id: \.id) { preset in
                        Text(isEnglishCopy ? preset.labelEn : preset.labelJa).tag(preset.id)
                    }
                }
                .pickerStyle(.menu)
            }

            Button(L10n.t("defenseTut.next", locale: locale, namespace: "game"), action: onConfirm)
                .buttonStyle(.borderedProminent)
                .frame(maxWidth: .infinity, alignment: .center)
                .padding(.top, 8)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 32)
        .frame(maxWidth: 520)
        .frame(maxWidth: .infinity)
    }

    private var instrumentBinding: Binding<String> {
        Binding(
            get: { settings.notationInstrumentId },
            set: { newId in
                let preset = NotationInstrumentCatalog.preset(for: newId)
                onChange(DefenseTutorialNotationSettings(
                    notationInstrumentId: newId,
                    notationOctaveShift: DefenseTutorialNotation.resolveDefaultOctaveShift(preset.clef),
                    clefOverride: preset.clef,
                    transpositionOverride: preset.transposition
                ))
            }
        )
    }
}
