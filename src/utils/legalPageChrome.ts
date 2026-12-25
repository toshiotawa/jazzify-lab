import type { AppLocale } from '@/i18n/locales';

export interface LegalPageChromeCopy {
  backButtonLabel: string;
  backButtonAria: string;
  pageTitleWeb: string;
  pageTitleIos: string;
  lastUpdatedLabel: string;
}

const CHROME: Partial<Record<AppLocale, LegalPageChromeCopy>> & {
  ja: LegalPageChromeCopy;
  en: LegalPageChromeCopy;
  de: LegalPageChromeCopy;
  fr: LegalPageChromeCopy;
  ko: LegalPageChromeCopy;
  'zh-Hant': LegalPageChromeCopy;
  it: LegalPageChromeCopy;
  es: LegalPageChromeCopy;
} = {
  ja: {
    backButtonLabel: '← 戻る',
    backButtonAria: '前のページに戻る',
    pageTitleWeb: '利用規約',
    pageTitleIos: '利用規約（iOSアプリ版）',
    lastUpdatedLabel: '最終更新日:',
  },
  en: {
    backButtonLabel: '← Back',
    backButtonAria: 'Go back to the previous page',
    pageTitleWeb: 'Terms of Service',
    pageTitleIos: 'Terms of Service (iOS App)',
    lastUpdatedLabel: 'Last updated:',
  },
  de: {
    backButtonLabel: '← Zurück',
    backButtonAria: 'Zur vorherigen Seite zurückkehren',
    pageTitleWeb: 'Nutzungsbedingungen',
    pageTitleIos: 'Nutzungsbedingungen (iOS-App)',
    lastUpdatedLabel: 'Zuletzt aktualisiert:',
  },
  fr: {
    backButtonLabel: '← Retour',
    backButtonAria: 'Revenir à la page précédente',
    pageTitleWeb: 'Conditions d’utilisation',
    pageTitleIos: 'Conditions d’utilisation (app iOS)',
    lastUpdatedLabel: 'Dernière mise à jour :',
  },
  ko: {
    backButtonLabel: '← 뒤로',
    backButtonAria: '이전 페이지로 돌아가기',
    pageTitleWeb: '이용약관',
    pageTitleIos: '이용약관 (iOS 앱)',
    lastUpdatedLabel: '최종 업데이트:',
  },
  it: {
    backButtonLabel: '← Indietro',
    backButtonAria: 'Torna alla pagina precedente',
    pageTitleWeb: 'Termini di servizio',
    pageTitleIos: 'Termini di servizio (app iOS)',
    lastUpdatedLabel: 'Ultimo aggiornamento:',
  },
  'zh-Hant': {
    backButtonLabel: '← 返回',
    backButtonAria: '返回上一頁',
    pageTitleWeb: '服務條款',
    pageTitleIos: '服務條款（iOS App）',
    lastUpdatedLabel: '最後更新：',
  },
  es: {
    backButtonLabel: '← Volver',
    backButtonAria: 'Volver a la página anterior',
    pageTitleWeb: 'Términos del servicio',
    pageTitleIos: 'Términos del servicio (app iOS)',
    lastUpdatedLabel: 'Última actualización:',
  },
};

export const resolveLegalPageChrome = (locale: AppLocale): LegalPageChromeCopy => {
  const copy = CHROME[locale];
  if (copy) {
    return copy;
  }
  return locale === 'ja' ? CHROME.ja : CHROME.en;
};