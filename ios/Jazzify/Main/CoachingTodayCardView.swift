import SwiftUI

struct CoachingTodayCardView: View {
    let locale: AppLocale
    let kind: CoachingTodayCardKind
    let onOpen: () -> Void

    var body: some View {
        Button(action: onOpen) {
            VStack(alignment: .leading, spacing: 8) {
                Text(L10n.t("todayCard.eyebrow", locale: locale, namespace: "dashboard"))
                    .font(.caption.bold())
                    .foregroundStyle(Color(hex: "c4b5fd"))
                HStack(alignment: .center, spacing: 12) {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(L10n.t(titleKey, locale: locale, namespace: "dashboard"))
                            .font(.title3.bold())
                            .foregroundStyle(.white)
                        Text(L10n.t(bodyKey, locale: locale, namespace: "dashboard"))
                            .font(.subheadline)
                            .foregroundStyle(Color(hex: "cbd5e1"))
                    }
                    Spacer()
                    Text(L10n.t(actionKey, locale: locale, namespace: "dashboard"))
                        .font(.subheadline.bold())
                        .foregroundStyle(Color(hex: "ddd6fe"))
                    Image(systemName: "chevron.right")
                        .font(.caption)
                        .foregroundStyle(Color(hex: "ddd6fe"))
                }
            }
            .padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(
                LinearGradient(
                    colors: [Color(hex: "4c1d95").opacity(0.7), Color(hex: "0f172a")],
                    startPoint: .leading,
                    endPoint: .trailing
                ),
                in: RoundedRectangle(cornerRadius: 12)
            )
            .overlay(
                RoundedRectangle(cornerRadius: 12)
                    .stroke(Color(hex: "8b5cf6").opacity(0.4), lineWidth: 1)
            )
        }
        .buttonStyle(.plain)
    }

    private var titleKey: String {
        switch kind {
        case .subscribed: return "todayCard.subscribedTitle"
        case .archive: return "todayCard.archiveTitle"
        case .trialDone: return "todayCard.trialDoneTitle"
        case .trialBefore: return "todayCard.trialBeforeTitle"
        case .open: return "todayCard.openTitle"
        }
    }

    private var bodyKey: String {
        switch kind {
        case .subscribed: return "todayCard.subscribedBody"
        case .archive: return "todayCard.archiveBody"
        case .trialDone: return "todayCard.trialDoneBody"
        case .trialBefore: return "todayCard.trialBeforeBody"
        case .open: return "todayCard.openBody"
        }
    }

    private var actionKey: String {
        switch kind {
        case .subscribed: return "todayCard.subscribedAction"
        case .archive: return "todayCard.archiveAction"
        case .trialDone: return "todayCard.trialDoneAction"
        case .trialBefore: return "todayCard.trialBeforeAction"
        case .open: return "todayCard.openAction"
        }
    }
}

struct SelfStudySectionView: View {
    let locale: AppLocale
    let onQuests: () -> Void
    let onPhrase: () -> Void
    let onTraining: () -> Void

    var body: some View {
        VStack(alignment: .leading, spacing: 12) {
            Text(L10n.t("selfStudy.title", locale: locale, namespace: "dashboard"))
                .font(.headline)
                .foregroundStyle(.white)
            studyButton("selfStudy.quests", systemImage: "book.fill", action: onQuests)
            studyButton("selfStudy.phrase", systemImage: "gamecontroller.fill", action: onPhrase)
            studyButton("selfStudy.training", systemImage: "figure.strengthtraining.traditional", action: onTraining)
        }
    }

    private func studyButton(_ key: String, systemImage: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            HStack(spacing: 12) {
                Image(systemName: systemImage)
                    .foregroundStyle(Color(hex: "c4b5fd"))
                Text(L10n.t(key, locale: locale, namespace: "dashboard"))
                    .font(.subheadline.bold())
                    .foregroundStyle(.white)
                Spacer()
            }
            .padding(14)
            .background(Color(hex: "1e293b"), in: RoundedRectangle(cornerRadius: 12))
        }
        .buttonStyle(.plain)
    }
}
