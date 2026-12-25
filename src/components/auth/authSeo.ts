import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';

export type AuthLandingMode = 'signup' | 'login';

export interface AuthLandingSeoMeta {
  title: string;
  description: string;
}

const AUTH_SEO: Record<AuthLandingMode, { ja: AuthLandingSeoMeta; en: AuthLandingSeoMeta } & Partial<Record<AppLocale, AuthLandingSeoMeta>>> = {
  signup: {
    ja: {
      title: '会員登録 — Jazzify',
      description:
        'Jazzifyに無料登録。MIDIキーボードでジャズピアノをゲーム感覚で学べるオンライン学習サービスです。',
    },
    en: {
      title: 'Sign Up — Jazzify',
      description:
        'Create a free Jazzify account. Learn jazz piano like a game with your MIDI keyboard.',
    },
    de: {
      title: 'Registrieren — Jazzify',
      description:
        'Erstelle ein kostenloses Jazzify-Konto und lerne Jazz spielerisch mit MIDI-Keyboard oder Mikrofon.',
    },
    fr: {
      title: 'Inscription — Jazzify',
      description:
        'Créez un compte Jazzify gratuit et apprenez le jazz en jouant avec un clavier MIDI ou un micro.',
    },
    ko: {
      title: '가입 — Jazzify',
      description:
        '무료 Jazzify 계정을 만들고 MIDI 키보드나 마이크로 연주하며 재즈를 배워 보세요.',
    },
    it: {
      title: 'Registrazione — Jazzify',
      description:
        'Crea un account Jazzify gratuito e impara il jazz suonando con tastiera MIDI o microfono.',
    },
    es: {
      title: 'Registro — Jazzify',
      description:
        'Crea una cuenta Jazzify gratis y aprende jazz tocando con teclado MIDI o micrófono.',
    },
    'zh-Hant': {
      title: '註冊 — Jazzify',
      description: '建立免費 Jazzify 帳號，用 MIDI 鍵盤或麥克風演奏並學習爵士樂。',
    },
  },
  login: {
    ja: {
      title: 'ログイン — Jazzify',
      description: 'Jazzifyにログイン。メールアドレスで認証コードを受け取り、学習を再開できます。',
    },
    en: {
      title: 'Log In — Jazzify',
      description: 'Log in to Jazzify with your email and a verification code to continue learning.',
    },
    de: {
      title: 'Anmelden — Jazzify',
      description: 'Melde dich mit deiner E-Mail-Adresse und einem Bestätigungscode bei Jazzify an.',
    },
    fr: {
      title: 'Connexion — Jazzify',
      description: 'Connectez-vous à Jazzify avec votre adresse e-mail et un code de vérification.',
    },
    ko: {
      title: '로그인 — Jazzify',
      description: '이메일과 인증 코드로 Jazzify에 로그인하고 학습을 이어가세요.',
    },
    it: {
      title: 'Accedi — Jazzify',
      description: 'Accedi a Jazzify con e-mail e codice di verifica per continuare a imparare.',
    },
    es: {
      title: 'Iniciar sesión — Jazzify',
      description: 'Inicia sesión en Jazzify con tu correo y un código de verificación para seguir aprendiendo.',
    },
    'zh-Hant': {
      title: '登入 — Jazzify',
      description: '以電子郵件與驗證碼登入 Jazzify，繼續你的學習。',
    },
  },
};

export const getAuthLandingSeo = (
  mode: AuthLandingMode,
  isEnglish: boolean,
  locale?: AppLocale,
): AuthLandingSeoMeta => {
  const effective: AppLocale = resolveFallbackAppLocale(isEnglish, locale);
  return AUTH_SEO[mode][effective] ?? (isEnglish ? AUTH_SEO[mode].en : AUTH_SEO[mode].ja);
};
