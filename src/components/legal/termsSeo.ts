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
  },
};

export const getTermsPageSeo = (variant: TermsVariant, locale: TermsLocale): TermsPageSeoMeta =>
  TERMS_SEO[variant][locale] ?? TERMS_SEO[variant].en;
