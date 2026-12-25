import type { AppLocale } from '@/i18n/locales';

export const MARKETING_EMAIL_OPT_IN_LABEL_JA =
  'Jazzifyの使い方や練習のヒントをメールで受け取る（現在受付停止中）';

export const MARKETING_EMAIL_OPT_IN_LABEL_EN =
  'Get Jazzify guides and practice tips by email (currently paused)';

export const MARKETING_EMAIL_OPT_IN_LABEL_DE =
  'Jazzify-Anleitungen und Übetipps per E-Mail erhalten (derzeit pausiert)';

export const MARKETING_EMAIL_OPT_IN_LABEL_FR =
  'Recevoir les guides et conseils Jazzify par e-mail (actuellement en pause)';

export const MARKETING_EMAIL_OPT_IN_LABEL_KO =
  'Jazzify 가이드와 연습 팁을 이메일로 받기(현재 일시 중지)';

export const MARKETING_EMAIL_OPT_IN_LABEL_ZH_HANT =
  '以電子郵件接收 Jazzify 指南與練習技巧（目前暫停）';

export const MARKETING_EMAIL_OPT_IN_LABEL_IT =
  'Ricevi guide e consigli di pratica Jazzify via e-mail (attualmente in pausa)';

export const MARKETING_EMAIL_OPT_IN_LABEL_ES =
  'Recibe guías y consejos de práctica Jazzify por correo (actualmente en pausa)';

/** バナー・登録フォーム共通の説明（チェックボックス専用の注記は含まない） */
export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA =
  'メール配信と新規受付を一時停止しています。';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN =
  "Email delivery and new subscriptions are currently paused.";

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE =
  'E-Mail-Versand und neue Anmeldungen sind derzeit pausiert.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_FR =
  'L’envoi d’e-mails et les nouvelles inscriptions sont actuellement en pause.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_KO =
  '이메일 발송과 신규 수신 신청은 현재 일시 중지되어 있어요.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_ZH_HANT =
  '電子郵件寄送與新訂閱目前暫停。';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_IT =
  'L’invio di e-mail e le nuove iscrizioni sono attualmente in pausa.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_ES =
  'El envío de correos y las nuevas suscripciones están en pausa.';

/** 登録時チェックボックス専用。バナーには出さない */
const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_JA =
  'チェックしなくても無料登録できます。';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_EN =
  'You can sign up without checking this box.';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_DE =
  'Du kannst dich auch ohne dieses Häkchen kostenlos registrieren.';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_FR =
  'Vous pouvez vous inscrire gratuitement sans cocher cette case.';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_KO =
  '체크하지 않아도 무료로 가입할 수 있어요.';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_ZH_HANT =
  '不勾選此項也可免費註冊。';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_IT =
  'Puoi iscriverti gratuitamente anche senza spuntare questa casella.';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_ES =
  'Puedes registrarte gratis sin marcar esta casilla.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA}${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_JA}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_EN}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_DE =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_DE}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_FR =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_FR} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_FR}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_KO =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_KO} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_KO}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_ZH_HANT =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_ZH_HANT} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_ZH_HANT}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_IT =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_IT} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_IT}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_ES =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_ES} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_ES}`;

// 同意の証跡としてDB（profiles.marketing_email_opt_in_text）に保存する文言
export const MARKETING_EMAIL_OPT_IN_TEXT_JA =
  `${MARKETING_EMAIL_OPT_IN_LABEL_JA}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_EN =
  `${MARKETING_EMAIL_OPT_IN_LABEL_EN}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_DE =
  `${MARKETING_EMAIL_OPT_IN_LABEL_DE}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_DE}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_FR =
  `${MARKETING_EMAIL_OPT_IN_LABEL_FR}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_FR}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_KO =
  `${MARKETING_EMAIL_OPT_IN_LABEL_KO}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_KO}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_ZH_HANT =
  `${MARKETING_EMAIL_OPT_IN_LABEL_ZH_HANT}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_ZH_HANT}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_IT =
  `${MARKETING_EMAIL_OPT_IN_LABEL_IT}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_IT}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_ES =
  `${MARKETING_EMAIL_OPT_IN_LABEL_ES}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_ES}`;

/** ダッシュボードバナーからの同意証跡（チェックボックス注記なし） */
export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_JA =
  `${MARKETING_EMAIL_OPT_IN_LABEL_JA}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_EN =
  `${MARKETING_EMAIL_OPT_IN_LABEL_EN}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_DE =
  `${MARKETING_EMAIL_OPT_IN_LABEL_DE}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_DE}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_FR =
  `${MARKETING_EMAIL_OPT_IN_LABEL_FR}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_FR}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_KO =
  `${MARKETING_EMAIL_OPT_IN_LABEL_KO}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_KO}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_ZH_HANT =
  `${MARKETING_EMAIL_OPT_IN_LABEL_ZH_HANT}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_ZH_HANT}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_IT =
  `${MARKETING_EMAIL_OPT_IN_LABEL_IT}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_IT}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_ES =
  `${MARKETING_EMAIL_OPT_IN_LABEL_ES}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_ES}`;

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
  fr: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_FR,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_FR,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_FR,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_FR,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_FR,
  },
  ko: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_KO,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_KO,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_KO,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_KO,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_KO,
  },
  'zh-Hant': {
    label: MARKETING_EMAIL_OPT_IN_LABEL_ZH_HANT,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_ZH_HANT,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_ZH_HANT,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_ZH_HANT,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_ZH_HANT,
  },
  it: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_IT,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_IT,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_IT,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_IT,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_IT,
  },
  es: {
    label: MARKETING_EMAIL_OPT_IN_LABEL_ES,
    description: MARKETING_EMAIL_OPT_IN_DESCRIPTION_ES,
    signupDescription: MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_ES,
    signupConsentText: MARKETING_EMAIL_OPT_IN_TEXT_ES,
    bannerConsentText: MARKETING_EMAIL_OPT_IN_BANNER_TEXT_ES,
  },
};

export const getMarketingEmailOptInCopy = (locale: AppLocale): MarketingEmailOptInCopy =>
  OPT_IN_COPY_BY_LOCALE[locale] ?? OPT_IN_COPY_BY_LOCALE.en;

export const MARKETING_EMAIL_OPT_IN_SOURCE = 'signup_wizard';
