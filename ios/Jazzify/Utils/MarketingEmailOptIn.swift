import Foundation

/// メルマガ許諾チェックボックスの表示文言・同意証跡。
/// Web版 `src/utils/marketingEmailOptIn.ts` と内容を揃える。
enum MarketingEmailOptIn {
    static let labelJa = "Jazzifyの使い方や練習のヒントをメールで受け取る（現在受付停止中）"
    static let labelEn = "Get Jazzify guides and practice tips by email (currently paused)"

    /// バナー・登録フォーム共通の説明（チェックボックス専用の注記は含まない）
    static let descriptionJa =
        "メール配信と新規受付を一時停止しています。"
    static let descriptionEn =
        "Email delivery and new subscriptions are currently paused."

    /// 登録時チェックボックス専用。バナーには出さない
    static let signupNoteJa = "チェックしなくても無料登録できます。"
    static let signupNoteEn = "You can sign up without checking this box."

    static var descriptionSignupJa: String { descriptionJa + signupNoteJa }
    static var descriptionSignupEn: String { "\(descriptionEn) \(signupNoteEn)" }

    static func label(locale: AppLocale) -> String {
        L10n.t("marketingOptIn.label", locale: locale, namespace: "dashboard")
    }

    static func description(locale: AppLocale) -> String {
        L10n.t("marketingOptIn.description", locale: locale, namespace: "dashboard")
    }

    static func descriptionSignup(locale: AppLocale) -> String {
        let base = L10n.t("marketingOptIn.description", locale: locale, namespace: "dashboard")
        let note = L10n.t("marketingOptIn.signupNote", locale: locale, namespace: "dashboard")
        return locale == .ja ? "\(base)\(note)" : "\(base) \(note)"
    }

    /// 同意の証跡としてDB（profiles.marketing_email_opt_in_text）に保存する文言（登録時）
    static func consentText(locale: AppLocale) -> String {
        locale == .ja
            ? "\(labelJa)。\(descriptionSignupJa)"
            : "\(labelEn). \(descriptionSignupEn)"
    }

    /// ダッシュボードバナーからの同意証跡（チェックボックス注記なし）
    static func bannerConsentText(locale: AppLocale) -> String {
        locale == .ja
            ? "\(labelJa)。\(descriptionJa)"
            : "\(labelEn). \(descriptionEn)"
    }

    static let source = "ios_signup_wizard"
    /// 登録時にチェックし損ねた既存ユーザーを、トップ画面のバナーから回収するときの出所
    static let bannerSource = "ios_dashboard_banner"
}
