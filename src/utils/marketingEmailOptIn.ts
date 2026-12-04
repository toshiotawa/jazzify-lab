export const MARKETING_EMAIL_OPT_IN_LABEL_JA =
  'Jazzifyの使い方や練習のヒントをメールで受け取る（現在受付停止中）';

export const MARKETING_EMAIL_OPT_IN_LABEL_EN =
  'Get Jazzify guides and practice tips by email (currently paused)';

/** バナー・登録フォーム共通の説明（チェックボックス専用の注記は含まない） */
export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA =
  'メール配信と新規受付を一時停止しています。';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN =
  "Email delivery and new subscriptions are currently paused.";

/** 登録時チェックボックス専用。バナーには出さない */
const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_JA =
  'チェックしなくても無料登録できます。';

const MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_EN =
  'You can sign up without checking this box.';

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA}${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_JA}`;

export const MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN =
  `${MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN} ${MARKETING_EMAIL_OPT_IN_SIGNUP_NOTE_EN}`;

// 同意の証跡としてDB（profiles.marketing_email_opt_in_text）に保存する文言
export const MARKETING_EMAIL_OPT_IN_TEXT_JA =
  `${MARKETING_EMAIL_OPT_IN_LABEL_JA}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_JA}`;

export const MARKETING_EMAIL_OPT_IN_TEXT_EN =
  `${MARKETING_EMAIL_OPT_IN_LABEL_EN}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_SIGNUP_EN}`;

/** ダッシュボードバナーからの同意証跡（チェックボックス注記なし） */
export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_JA =
  `${MARKETING_EMAIL_OPT_IN_LABEL_JA}。${MARKETING_EMAIL_OPT_IN_DESCRIPTION_JA}`;

export const MARKETING_EMAIL_OPT_IN_BANNER_TEXT_EN =
  `${MARKETING_EMAIL_OPT_IN_LABEL_EN}. ${MARKETING_EMAIL_OPT_IN_DESCRIPTION_EN}`;

export const MARKETING_EMAIL_OPT_IN_SOURCE = 'signup_wizard';
