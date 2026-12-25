import type { AppLocale } from '@/i18n/locales';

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
  },
};

export const getAuthLandingSeo = (
  mode: AuthLandingMode,
  isEnglish: boolean,
  locale?: AppLocale,
): AuthLandingSeoMeta => {
  const effective: AppLocale = locale ?? (isEnglish ? 'en' : 'ja');
  return AUTH_SEO[mode][effective] ?? AUTH_SEO[mode][isEnglish ? 'en' : 'ja'];
};
