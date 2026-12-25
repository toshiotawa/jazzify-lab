import SwiftUI

struct DefenseTrainingResumeSheet: View {
    let locale: AppLocale
    let guidance: DefenseTrainingGuidance
    var kind: DefenseTrainingPromptKind = .resume
    var todayStreakUpdated: Bool = false
    let onContinue: () -> Void
    let onLater: () -> Void

    private var isJapanese: Bool { locale == .ja }
    private var laterLabel: String {
        kind == .nextStep
            ? L10n.t("survival.backToMap", locale: locale, namespace: "game")
            : L10n.t("common.later", locale: locale, namespace: "common")
    }

    var body: some View {
        VStack(spacing: 20) {
            Text(
                DefenseTrainingGuidanceResolver.sheetTitle(
                    for: guidance,
                    kind: kind,
                    locale: locale,
                    todayStreakUpdated: todayStreakUpdated
                )
            )
                .font(.title3.bold())
                .foregroundStyle(.white)
                .multilineTextAlignment(.center)

            if let bodyCopy = DefenseTrainingGuidanceResolver.bodyCopy(
                for: guidance,
                locale: locale,
                todayStreakUpdated: todayStreakUpdated
            ) {
                Text(bodyCopy)
                    .font(.subheadline)
                    .foregroundStyle(.white.opacity(0.75))
                    .multilineTextAlignment(.center)
            }

            VStack(spacing: 12) {
                if let primaryLabel = DefenseTrainingGuidanceResolver.primaryLabel(
                    for: guidance,
                    locale: locale,
                    todayStreakUpdated: todayStreakUpdated
                ) {
                    Button(action: onContinue) {
                        Text(primaryLabel)
                            .font(.headline)
                            .foregroundStyle(.white)
                            .frame(maxWidth: .infinity)
                            .padding(.vertical, 6)
                    }
                    .buttonStyle(.borderedProminent)
                    .tint(Color.purple)
                    .controlSize(.large)
                }

                Button(laterLabel, action: onLater)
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

enum DefenseTrainingResumePreferences {
    private static let lastShownAtKey = "defenseTrainingResumeSheetLastShownAt"
    private static let resumeThresholdSeconds: TimeInterval = 3 * 60 * 60

    static func shouldShowResumeSheet(lastPlayedAt: Date) -> Bool {
        let now = Date()
        guard now.timeIntervalSince(lastPlayedAt) >= resumeThresholdSeconds else {
            return false
        }
        let lastShownAt = UserDefaults.standard.object(forKey: lastShownAtKey) as? TimeInterval
        guard let lastShownAt else {
            return true
        }
        return now.timeIntervalSince(Date(timeIntervalSince1970: lastShownAt)) >= resumeThresholdSeconds
    }

    static func markShown() {
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: lastShownAtKey)
    }
}
