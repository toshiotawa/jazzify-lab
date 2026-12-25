import type { AppLocale } from '@/i18n/locales';

export const MARKETING_EMAIL_OPT_IN_LABEL_JA =
  'Jazzifyの使い方や練習のヒントをメールで受け取る（現在受付停止中）';

export const MARKETING_EMAIL_OPT_IN_LABEL_EN =
  'Get Jazzify guides and practice tips by email (currently paused)';

export const MARKETING_EMAIL_OPT_IN_LABEL_DE =
  'Jazzify-Anleitungen und Übetipps per E-Mail erhalten (derzeit pausiert)';

/** バナー・登録フォーム共通の説明（チェックボックス専用の注記は含まない） */
export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA =
  'メール配信と新規受付を一時停止しています。';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN =
  "Email delivery and new subscriptions are currently paused.";

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE =
  'E-Mail-Versand und neue Anmeldungen sind derzeit pausiert.';

/** 登録時チェックボックス専用。バナーには出さない */
const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_JA =
  'チェックしなくても無料登録できます。';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_EN =
  'You can sign up without checking this box.';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_DE =
  'Du kannst dich auch ohne dieses Häkchen kostenlos registrieren.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA}${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_JA}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_EN}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_DE =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_DE}`;

// 同意の証跡としてDB（profiles.marketing_email_opt_in_text）に保存する文言
export const MARKETING_EMAIL_OPT_IN_TEXT_JA =
  `${MARKETING_EMAIL_OPT_IN_LABEL_JA}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_EN =
  `${MARKETING_EMAIL_OPT_IN_LABEL_EN}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_DE =
  `${MARKETING_EMAIL_OPT_IN_LABEL_DE}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_DE}`;

/** ダッシュボードバナーからの同意証跡（チェックボックス注記なし） */
export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_JA =
  `${MARKETING_EMAIL_OPT_IN_LABEL_JA}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_EN =
  `${MARKETING_EMAIL_OPT_IN_LABEL_EN}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_DE =
  `${MARKETING_EMAIL_OPT_IN_LABEL_DE}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE}`;

export interface MarketingEmailOptInCopy {
  label: string;
  description: string;
  signupDescription: string;
  signupConsentText: string;
  bannerConsentText: string;
}

const OPT_IN_COPY_BY_LOCALE: Partial<Record<AppLocale, MarketingEmailOptInCopy>> & {
  ja: MarketingEmailOptInCopy;
  en: MarketingEmailOptInCopy;
} = {
  ja: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_JA,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_JA,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_JA,
  },
  en: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_EN,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_EN,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_EN,
  },
  de: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_DE,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_DE,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_DE,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_DE,
  },
};

export const getMarketingEmailOptInCopy = (locale: AppLocale): MarketingEmailOptInCopy =>
  OPT_IN_COPY_BY_LOCALE[locale] ?? OPT_IN_COPY_BY_LOCALE.en;

export const MARKETING_EMAIL_OPT_IN_SOURCE = 'signup_wizard';
