import type { TermsLocale, TermsVariant } from '@/components/legal/termsContent';

export interface TermsPageSeoMeta {
  title: string;
  description: string;
}

const TERMS_SEO: Record<TermsVariant, Partial<Record<TermsLocale, TermsPageSeoMeta>> & { ja: TermsPageSeoMeta; en: TermsPageSeoMeta }> = {
  web: {
    ja: {
      title: '利用規約 — Jazzify',
      description:
        'Jazzify（ジャズピアノ学習ゲーム）の利用規約。サービスの利用条件、会員登録、有料プラン、禁止事項などを定めています。',
    },
    en: {
      title: 'Terms of Service — Jazzify',
      description:
        'Terms of Service for Jazzify, the jazz piano learning game. Membership, Premium plans, acceptable use, and other conditions.',
    },
    de: {
      title: 'Nutzungsbedingungen — Jazzify',
      description:
        'Nutzungsbedingungen für Jazzify, das interaktive Jazz-Lernspiel. Mitgliedschaft, kostenpflichtige Pläne, zulässige Nutzung und weitere Bedingungen.',
    },
    fr: {
      title: 'Conditions d’utilisation — Jazzify',
      description:
        'Conditions d’utilisation de Jazzify, le jeu d’apprentissage du jazz. Inscription, offres payantes, utilisation autorisée et modalités.',
    },
    ko: {
      title: '이용약관 — Jazzify',
      description:
        '재즈 학습 게임 Jazzify의 이용약관. 회원 가입, 유료 플랜, 허용된 이용 및 기타 조건을 안내합니다.',
    },
    it: {
      title: 'Termini di servizio — Jazzify',
      description:
        'Termini di servizio di Jazzify, il gioco per imparare il jazz. Iscrizione, piani a pagamento, uso consentito e altre condizioni.',
    },
    es: {
      title: 'Términos de servicio — Jazzify',
      description:
        'Términos de servicio de Jazzify, el juego de aprendizaje de jazz. Registro, planes de pago, uso permitido y condiciones.',
    },
    'zh-Hant': {
      title: '服務條款 — Jazzify',
      description: 'Jazzify 爵士學習遊戲服務條款。會員註冊、付費方案、允許的使用方式與其他條件。',
    },
  },
  ios: {
    ja: {
      title: '利用規約（iOSアプリ版）— Jazzify',
      description:
        'Jazzify iOSアプリの利用規約。App Store経由の課金、利用条件、禁止事項などを定めています。',
    },
    en: {
      title: 'Terms of Service (iOS) — Jazzify',
      description:
        'Terms of Service for the Jazzify iOS app. App Store billing, membership, acceptable use, and related conditions.',
    },
    de: {
      title: 'Nutzungsbedingungen (iOS-App) — Jazzify',
      description:
        'Nutzungsbedingungen für die Jazzify iOS-App. App Store-Abrechnung, Mitgliedschaft, zulässige Nutzung und weitere Bedingungen.',
    },
    fr: {
      title: 'Conditions d’utilisation (app iOS) — Jazzify',
      description:
        'Conditions d’utilisation de l’application iOS Jazzify. Facturation App Store, compte, utilisation autorisée et modalités.',
    },
    ko: {
      title: '이용약관 (iOS 앱) — Jazzify',
      description:
        'Jazzify iOS 앱 이용약관. App Store 결제, 계정, 허용된 이용 및 관련 조건을 안내합니다.',
    },
    it: {
      title: 'Termini di servizio (app iOS) — Jazzify',
      description:
        'Termini di servizio dell’app iOS Jazzify. Fatturazione App Store, account, uso consentito e condizioni correlate.',
    },
    es: {
      title: 'Términos de servicio (app iOS) — Jazzify',
      description:
        'Términos de la app iOS Jazzify. Facturación App Store, cuenta, uso permitido y condiciones relacionadas.',
    },
    'zh-Hant': {
      title: '服務條款（iOS App）— Jazzify',
      description: 'Jazzify iOS App 服務條款。App Store 付款、帳號、允許的使用方式與相關條件。',
    },
  },
};

export const getTermsPageSeo = (variant: TermsVariant, locale: TermsLocale): TermsPageSeoMeta =>
  TERMS_SEO[variant][locale] ?? TERMS_SEO[variant].en;
