import SwiftUI

struct QuestReadyToCompleteSheet: View {
    let locale: AppLocale
    let hasOptionalRemaining: Bool
    let optionalTaskTitle: String?
    let onComplete: () -> Void
    let onLater: () -> Void
    let onTryOptionalTask: (() -> Void)?

    init(
        locale: AppLocale,
        hasOptionalRemaining: Bool = false,
        optionalTaskTitle: String? = nil,
        onComplete: @escaping () -> Void,
        onLater: @escaping () -> Void,
        onTryOptionalTask: (() -> Void)? = nil
    ) {
        self.locale = locale
        self.hasOptionalRemaining = hasOptionalRemaining
        self.optionalTaskTitle = optionalTaskTitle
        self.onComplete = onComplete
        self.onLater = onLater
        self.onTryOptionalTask = onTryOptionalTask
    }

    private var isJapanese: Bool { locale == .ja }

    private var heading: String {
        if hasOptionalRemaining {
            return L10n.t("quests.readyTitleOptional", locale: locale, namespace: "learning")
        }
        return L10n.t("quests.readyTitleAll", locale: locale, namespace: "learning")
    }

    private var bodyText: String {
        if hasOptionalRemaining {
            return L10n.t("quests.readyBodyOptional", locale: locale, namespace: "learning")
        }
        return L10n.t("quests.readyBodyAll", locale: locale, namespace: "learning")
    }

    var body: some View {
        VStack(spacing: 20) {
            Text("🎉")
                .font(.jazzifySystem(size: 44))
            Text(heading)
                .font(.title3.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
            Text(bodyText)
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.7))
                .multilineTextAlignment(.center)
            if hasOptionalRemaining, let optionalTaskTitle, onTryOptionalTask != nil {
                Text(optionalTaskTitle)
                    .font(.subheadline.weight(.medium))
                    .foregroundStyle(Color.blue.opacity(0.85))
                    .multilineTextAlignment(.center)
            }
            VStack(spacing: 12) {
                Button(L10n.t("quests.completeQuest", locale: locale, namespace: "learning"), action: onComplete)
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .frame(maxWidth: .infinity)
                if hasOptionalRemaining, let onTryOptionalTask {
                    Button(L10n.t("quests.tryOptionalTask", locale: locale, namespace: "learning"), action: onTryOptionalTask)
                        .buttonStyle(.bordered)
                        .frame(maxWidth: .infinity)
                }
                Button(L10n.t("quests.later", locale: locale, namespace: "learning"), action: onLater)
                    .buttonStyle(.bordered)
                    .frame(maxWidth: .infinity)
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium])
        .jazzifyPresentationBackground(Color(hex: "0f172a"))
        .preferredColorScheme(.dark)
    }
}
