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
    fr: {
      title: 'Politique de confidentialité — Jazzify',
      description:
        'Politique de confidentialité de Jazzify. Données collectées, utilisation, prestataires tiers, cookies et contact.',
    },
    ko: {
      title: '개인정보 처리방침 — Jazzify',
      description:
        'Jazzify 개인정보 처리방침. 수집 데이터, 이용 목적, 제3자 서비스, 쿠키 및 문의처를 안내합니다.',
    },
    it: {
      title: 'Informativa sulla privacy — Jazzify',
      description:
        'Informativa sulla privacy di Jazzify. Dati raccolti, finalità, servizi di terze parti, cookie e contatti.',
    },
    es: {
      title: 'Política de privacidad — Jazzify',
      description:
        'Política de privacidad de Jazzify. Datos recopilados, finalidades, servicios de terceros, cookies y contacto.',
    },
    'zh-Hant': {
      title: '隱私權政策 — Jazzify',
      description: 'Jazzify 隱私權政策。說明收集的資料、使用目的、第三方服務、Cookie 與聯絡方式。',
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
    fr: {
      title: 'Politique de confidentialité (app iOS) — Jazzify',
      description:
        'Politique de confidentialité de l’app iOS Jazzify. Collecte des données, usage, facturation App Store et contact.',
    },
    ko: {
      title: '개인정보 처리방침 (iOS 앱) — Jazzify',
      description:
        'Jazzify iOS 앱 개인정보 처리방침. 데이터 수집, 이용, App Store 결제 관련 처리 및 문의처를 안내합니다.',
    },
    it: {
      title: 'Informativa sulla privacy (app iOS) — Jazzify',
      description:
        'Informativa sulla privacy dell’app iOS Jazzify. Raccolta dati, utilizzo, gestione fatturazione App Store e contatti.',
    },
    es: {
      title: 'Política de privacidad (app iOS) — Jazzify',
      description:
        'Política de privacidad de la app iOS Jazzify. Recopilación de datos, uso, facturación App Store y contacto.',
    },
    'zh-Hant': {
      title: '隱私權政策（iOS App）— Jazzify',
      description: 'Jazzify iOS App 隱私權政策。資料收集、使用、App Store 付款相關處理與聯絡方式。',
    },
  },
};

export const getPrivacyPageSeo = (variant: PrivacyVariant, locale: TermsLocale): PrivacyPageSeoMeta =>
  PRIVACY_SEO[variant][locale] ?? PRIVACY_SEO[variant].en;
