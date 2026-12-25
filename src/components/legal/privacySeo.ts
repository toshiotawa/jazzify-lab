import type { PrivacyVariant } from '@/components/legal/privacyContent';
import type { TermsLocale } from '@/components/legal/termsContent';

export interface PrivacyPageSeoMeta {
  title: string;
  description: string;
}

const PRIVACY_SEO: Record<PrivacyVariant, Partial<Record<TermsLocale, PrivacyPageSeoMeta>> & { ja: PrivacyPageSeoMeta; en: PrivacyPageSeoMeta }> = {
  web: {
    ja: {
      title: 'プライバシーポリシー — Jazzify',
      description:
        'Jazzifyのプライバシーポリシー。取得する個人情報、利用目的、第三者提供、Cookie、お問い合わせ先を説明しています。',
    },
    en: {
      title: 'Privacy Policy — Jazzify',
      description:
        'Jazzify Privacy Policy. What data we collect, how we use it, third-party services, cookies, and contact information.',
    },
    de: {
      title: 'Datenschutzerklärung — Jazzify',
      description:
        'Datenschutzerklärung von Jazzify. Welche Daten wir erheben, wie wir sie nutzen, Drittanbieter, Cookies und Kontaktinformationen.',
    },
  },
  ios: {
    ja: {
      title: 'プライバシーポリシー（iOSアプリ版）— Jazzify',
      description:
        'Jazzify iOSアプリのプライバシーポリシー。取得する情報、利用目的、App Store課金に関する取扱いなど。',
    },
    en: {
      title: 'Privacy Policy (iOS) — Jazzify',
      description:
        'Privacy Policy for the Jazzify iOS app. Data collection, usage, App Store billing-related handling, and contact.',
    },
    de: {
      title: 'Datenschutzerklärung (iOS-App) — Jazzify',
      description:
        'Datenschutzerklärung für die Jazzify iOS-App. Datenerhebung, Nutzung, App Store-Abrechnung und Kontakt.',
    },
  },
};

export const getPrivacyPageSeo = (variant: PrivacyVariant, locale: TermsLocale): PrivacyPageSeoMeta =>
  PRIVACY_SEO[variant][locale] ?? PRIVACY_SEO[variant].en;
