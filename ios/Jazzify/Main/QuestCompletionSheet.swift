import SwiftUI

extension View {
    /// Deployment target は iOS 16.0。`presentationBackground` は 16.4+ のため、それ未満は本体背景で代替する。
    @ViewBuilder
    func jazzifyPresentationBackground(_ color: Color) -> some View {
        if #available(iOS 16.4, *) {
            self
                .background(color)
                .presentationBackground(color)
        } else {
            self.background(color)
        }
    }

    /// iOS 26+ のスクロール端エフェクト（ぼかし）を結果オーバーレイでは無効にする。
    @ViewBuilder
    func resultOverlayScrollEdgeEffectHidden() -> some View {
        #if compiler(>=6.2)
        if #available(iOS 26.0, *) {
            self.scrollEdgeEffectHidden(true, for: .all)
        } else {
            self
        }
        #else
        self
        #endif
    }
}

private enum ChapterPremiumUpsellCopy {
    static func label(locale: AppLocale) -> String {
        L10n.t("quests.freeTierCompleteLabel", locale: locale, namespace: "learning")
    }

    static func heading(locale: AppLocale) -> String {
        L10n.t("quests.continueWithPremium", locale: locale, namespace: "learning")
    }

    static func body(locale: AppLocale) -> String {
        L10n.t("quests.freeTierClearedBody", locale: locale, namespace: "learning")
    }

    static func nextChapterLabel(locale: AppLocale) -> String {
        L10n.t("quests.withPremiumLabel", locale: locale, namespace: "learning")
    }

    static func nextChapterTitle(locale: AppLocale) -> String {
        L10n.t("quests.withPremiumTitle", locale: locale, namespace: "learning")
    }

    static func nextChapterBody(locale: AppLocale) -> String {
        L10n.t("quests.withPremiumBody", locale: locale, namespace: "learning")
    }

    static func softLandingLabel(locale: AppLocale) -> String {
        L10n.t("quests.ch1SoftLanding", locale: locale, namespace: "learning")
    }

    static func trialLabel(locale: AppLocale) -> String {
        L10n.t("quests.startPremium", locale: locale, namespace: "learning")
    }

    static func stayLabel(locale: AppLocale) -> String {
        L10n.t("quests.ch1Stay", locale: locale, namespace: "learning")
    }
}

struct QuestCompletionSheet: View {
    let model: QuestCompletionSheetModel
    let locale: AppLocale
    let onStay: () -> Void
    let onContinue: (() -> Void)?
    let onPremium: (() -> Void)?
    let onSoftLanding: (() -> Void)?

    private var isJapanese: Bool { locale == .ja }

    private var heading: String {
        switch model.kind {
        case .chapterCompletePremiumUpsell:
            return ChapterPremiumUpsellCopy.heading(locale: locale)
        case .chapterCompleteWithNext, .chapterCompleteOnly:
            return L10n.t("quests.chapterCompleteTitle", locale: locale, namespace: "learning", params: ["chapter": L10n.t("courses.chapterLabel", locale: locale, namespace: "learning", params: ["number": String(model.chapterNumber)])])
        case .nextQuest, .none:
            return L10n.t("quests.completeTitle", locale: locale, namespace: "learning")
        }
    }

    private var bodyText: String {
        switch model.kind {
        case .chapterCompletePremiumUpsell:
            return ChapterPremiumUpsellCopy.body(locale: locale)
        case .chapterCompleteWithNext:
            return L10n.t("quests.completeBody", locale: locale, namespace: "learning")
        case .chapterCompleteOnly:
            return L10n.t("quests.chapterCompleteBody", locale: locale, namespace: "learning")
        case .nextQuest, .none:
            return L10n.t("quests.goNextQuestion", locale: locale, namespace: "learning")
        }
    }

    private var stayLabel: String {
        if model.kind == .chapterCompletePremiumUpsell {
            return ChapterPremiumUpsellCopy.stayLabel(locale: locale)
        }
        return model.kind == .chapterCompleteOnly
            ? "OK"
            : (L10n.t("quests.stayHere", locale: locale, namespace: "learning"))
    }

    var body: some View {
        VStack(spacing: 20) {
            if model.kind == .chapterCompletePremiumUpsell {
                premiumUpsellContent
            } else {
                standardContent
            }
        }
        .padding(24)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .top)
        .presentationDetents([.medium, .large])
        .jazzifyPresentationBackground(Color(hex: "0f172a"))
        .preferredColorScheme(.dark)
    }

    @ViewBuilder
    private var premiumUpsellContent: some View {
        Text(ChapterPremiumUpsellCopy.label(locale: locale))
            .font(.caption.weight(.semibold))
            .foregroundStyle(Color(hex: "6ee7b7"))
            .textCase(.uppercase)
            .tracking(1.5)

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

        VStack(alignment: .leading, spacing: 8) {
            Text(ChapterPremiumUpsellCopy.nextChapterLabel(locale: locale))
                .font(.caption.weight(.semibold))
                .foregroundStyle(Color(hex: "93c5fd"))
                .textCase(.uppercase)

            Text(ChapterPremiumUpsellCopy.nextChapterTitle(locale: locale))
                .font(.headline)
                .foregroundStyle(.white)
                .multilineTextAlignment(.leading)

            Text(ChapterPremiumUpsellCopy.nextChapterBody(locale: locale))
                .font(.subheadline)
                .foregroundStyle(.white.opacity(0.72))
                .multilineTextAlignment(.leading)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(16)
        .background(Color.white.opacity(0.05))
        .cornerRadius(12)
        .overlay(
            RoundedRectangle(cornerRadius: 12)
                .stroke(Color.white.opacity(0.08), lineWidth: 1)
        )

        if model.kind == .chapterCompletePremiumUpsell, let onSoftLanding {
            Button(ChapterPremiumUpsellCopy.softLandingLabel(locale: locale), action: onSoftLanding)
                .buttonStyle(.borderedProminent)
                .frame(maxWidth: .infinity)
        }

        if model.kind == .chapterCompletePremiumUpsell, let onPremium {
            Button(ChapterPremiumUpsellCopy.trialLabel(locale: locale), action: onPremium)
                .buttonStyle(.bordered)
                .frame(maxWidth: .infinity)
        }

        Button(stayLabel, action: onStay)
            .buttonStyle(.plain)
            .font(.subheadline)
            .foregroundStyle(.white.opacity(0.55))
    }

    @ViewBuilder
    private var standardContent: some View {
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
        if let next = model.nextLesson,
           model.kind != .chapterCompleteOnly {
            Text(next.localizedTitle(locale))
                .font(.subheadline.bold())
                .foregroundStyle(Color(hex: "93c5fd"))
                .multilineTextAlignment(.center)
        }
        HStack(spacing: 12) {
            Button(stayLabel, action: onStay)
                .buttonStyle(.bordered)
                .frame(maxWidth: .infinity)
            if model.kind != .chapterCompleteOnly,
               let onContinue {
                Button(L10n.t("quests.nextAction", locale: locale, namespace: "learning"), action: onContinue)
                    .buttonStyle(.borderedProminent)
                    .frame(maxWidth: .infinity)
            }
        }
    }
}
