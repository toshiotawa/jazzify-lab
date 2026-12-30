import SwiftUI

enum TaskClearPromptMode {
    case afterClear
    case entry
}

struct TaskClearNextStepSheet: View {
    let nextTaskTitle: String
    let locale: AppLocale
    var mode: TaskClearPromptMode = .afterClear
    let onNext: () -> Void
    let onStopForToday: () -> Void

    private var isJapanese: Bool { locale == .ja }

    private var heading: String {
        switch mode {
        case .afterClear:
            return L10n.t("quests.taskClearedTitle", locale: locale, namespace: "learning")
        case .entry:
            return L10n.t("quests.letsBegin", locale: locale, namespace: "learning")
        }
    }

    private var bodyText: String {
        switch mode {
        case .afterClear:
            return L10n.t("quests.nextTaskBodyMomentum", locale: locale, namespace: "learning")
        case .entry:
            return L10n.t("quests.nextTaskBodyReady", locale: locale, namespace: "learning")
        }
    }

    private var primaryButtonTitle: String {
        switch mode {
        case .afterClear:
            return L10n.t("quests.nextTask", locale: locale, namespace: "learning")
        case .entry:
            return L10n.t("quests.start", locale: locale, namespace: "learning")
        }
    }

    var body: some View {
        VStack(spacing: 20) {
            if mode == .afterClear {
                Text("🎉")
                    .font(.jazzifySystem(size: 44))
            }
            Text(heading)
                .font(.title3.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)
            Text(bodyText)
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.7))
                .multilineTextAlignment(.center)
            Text(nextTaskTitle)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(Color(hex: "93c5fd"))
                .multilineTextAlignment(.center)
            VStack(spacing: 12) {
                Button(primaryButtonTitle, action: onNext)
                    .buttonStyle(.borderedProminent)
                    .controlSize(.large)
                    .frame(maxWidth: .infinity)
                Button(L10n.t("quests.cancel", locale: locale, namespace: "learning"), action: onStopForToday)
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
