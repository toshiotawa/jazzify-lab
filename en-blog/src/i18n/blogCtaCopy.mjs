/**
 * Localized copy for the Jazzify blog CTA cards (shared text-free visual + HTML text).
 *
 * Used by src/lib/rehypeBlogCtaCard.mjs at build time, so the Markdown sources keep
 * their original <a class="blog-cta"><img …></a> markup and are never rewritten.
 *
 * Campaign rules (keep in sync with src/utils/marketingCampaign.ts):
 * - Overseas campaign ends 2027-01-31T23:59:59-08:00 (MARKETING_CAMPAIGN.endsAtOverseasIso).
 * - Offer: Coaching plan (monthly) — 7-day free trial, then $4.99 for the first month.
 * - Campaign discount applies to Web checkout only, not to iOS App Store in-app purchases.
 */

export const BLOG_CTA_SHARED_ASSET = 'jazzify-cta-shared-notext.webp';
/** Served from en-blog/public/_shared/cta/ -> dist/blog/_shared/cta/ (and dist/blog/<locale>/_shared/cta/). */
export const BLOG_CTA_SHARED_ASSET_PATH = `/blog/_shared/cta/${BLOG_CTA_SHARED_ASSET}`;

export const OVERSEAS_CAMPAIGN_ENDS_AT_MS = Date.parse('2027-01-31T23:59:59-08:00');

export const BLOG_CTA_COPY = {
  en: {
    eyebrow: 'Jazzify · Jazz piano practice',
    headline: 'Get daily jazz coaching',
    lead: 'Play today’s challenge on your instrument. Get a personal 14-day plan and ask questions by message as you practice.',
    campaignOffer: 'Coaching plan campaign: 7-day free trial, then $4.99 for your first month',
    campaignDeadline: 'Sign up by Jan 31, 2027, 11:59 PM PT',
    evergreenOffer: 'Coaching plan: 7-day free trial for first-time signups',
    button: 'Start Coaching plan free trial',
    webOnlyNote: 'Campaign discount applies to Web checkout only, not to iOS App Store in-app purchases.',
    appStoreKicker: 'Download on the',
    appStoreLabel: 'Download on the App Store',
  },
  de: {
    eyebrow: 'Jazzify · Jazz-Klavier üben',
    headline: 'Tägliches Jazz-Coaching für dich',
    lead: 'Übe mit deinem persönlichen 14-Tage-Plan auf deinem Instrument. Spiele die Tagesaufgabe und stelle Fragen per Nachricht.',
    campaignOffer: 'Coaching-Tarif-Aktion: 7 Tage kostenlos testen, danach 4,99 $ im ersten Monat',
    campaignDeadline: 'Anmeldung bis 31. Januar 2027, 23:59 Uhr PT',
    evergreenOffer: 'Coaching-Tarif: 7 Tage kostenlos testen für Neuanmeldungen',
    button: 'Coaching-Tarif kostenlos testen',
    webOnlyNote: 'Aktionsrabatte gelten nur für den Web-Checkout und nicht für iOS-App-Store-In-App-Käufe.',
    appStoreKicker: 'Laden im',
    appStoreLabel: 'Im App Store laden',
  },
  fr: {
    eyebrow: 'Jazzify · Pratique du piano jazz',
    headline: 'Profitez d’un coaching jazz au quotidien',
    lead: 'Relevez le défi du jour sur votre instrument avec un programme personnalisé de 14 jours. Posez vos questions par message.',
    campaignOffer: 'Offre formule Coaching : essai gratuit de 7 jours, puis 4,99 $ le premier mois',
    campaignDeadline: 'Inscription avant le 31 janvier 2027, 23 h 59 PT',
    evergreenOffer: 'Formule Coaching : essai gratuit de 7 jours pour une première inscription',
    button: 'Commencer l’essai gratuit Coaching',
    webOnlyNote: 'Les remises promotionnelles s’appliquent uniquement au paiement sur le Web et non aux achats intégrés sur l’App Store iOS.',
    appStoreKicker: 'Télécharger dans l’',
    appStoreLabel: 'Télécharger dans l’App Store',
  },
  ko: {
    eyebrow: 'Jazzify · 재즈 피아노 연습',
    headline: '매일 맞춤 재즈 코칭을 받아 보세요',
    lead: '나만의 14일 연습 계획에 따라 내 악기로 오늘의 게임에 도전하세요. 막히는 부분은 메시지로 물어보세요.',
    campaignOffer: 'Coaching 플랜 캠페인: 7일 무료 체험 후 첫 달 $4.99',
    campaignDeadline: '2027년 1월 31일 23:59(미국 태평양 시간)까지 신청',
    evergreenOffer: 'Coaching 플랜: 첫 구독 시 7일 무료 체험',
    button: 'Coaching 플랜 무료 체험 시작',
    webOnlyNote: '캠페인 할인은 웹 결제에만 적용되며, iOS 앱 내 결제(App Store)에는 적용되지 않습니다.',
    appStoreKicker: '다운로드',
    appStoreLabel: 'App Store에서 다운로드',
  },
  'zh-Hant': {
    eyebrow: 'Jazzify · 爵士鋼琴練習',
    headline: '每天都能獲得專屬爵士指導',
    lead: '跟著專屬的 14 天練習計畫，用自己的樂器挑戰每日遊戲。練習遇到困難，隨時可以傳訊息提問。',
    campaignOffer: 'Coaching 方案優惠：7 天免費試用，之後首月 $4.99',
    campaignDeadline: '請於 2027 年 1 月 31 日 23:59（美國太平洋時間）前訂閱',
    evergreenOffer: 'Coaching 方案：首次訂閱可享 7 天免費試用',
    button: '開始 Coaching 方案免費試用',
    webOnlyNote: '優惠活動折扣僅適用於網頁版結帳，不適用於 iOS App Store 應用程式內購買。',
    appStoreKicker: '下載請至',
    appStoreLabel: '前往 App Store 下載',
  },
  it: {
    eyebrow: 'Jazzify · Pratica del pianoforte jazz',
    headline: 'Ricevi ogni giorno il tuo coaching jazz',
    lead: 'Segui il tuo piano personalizzato di 14 giorni e affronta la sfida quotidiana con il tuo strumento. Hai dubbi? Scrivici.',
    campaignOffer: 'Promozione piano Coaching: prova gratuita di 7 giorni, poi 4,99 $ il primo mese',
    campaignDeadline: 'Iscriviti entro il 31 gennaio 2027, ore 23:59 PT',
    evergreenOffer: 'Piano Coaching: prova gratuita di 7 giorni per i nuovi iscritti',
    button: 'Inizia la prova gratuita Coaching',
    webOnlyNote: 'Gli sconti promozionali si applicano solo al pagamento via Web e non agli acquisti in-app su App Store iOS.',
    appStoreKicker: 'Scarica su',
    appStoreLabel: 'Scarica su App Store',
  },
  es: {
    eyebrow: 'Jazzify · Práctica de piano jazz',
    headline: 'Recibe coaching de jazz cada día',
    lead: 'Sigue tu plan personal de 14 días y supera el reto diario con tu instrumento. Si tienes dudas, pregunta por mensaje.',
    campaignOffer: 'Campaña del plan Coaching: prueba gratis de 7 días y luego 4,99 $/mes el primer mes',
    campaignDeadline: 'Suscríbete antes del 31 de enero de 2027, 23:59 PT',
    evergreenOffer: 'Plan Coaching: prueba gratis de 7 días para nuevas suscripciones',
    button: 'Empieza la prueba gratis de Coaching',
    webOnlyNote: 'Los descuentos de campaña aplican solo al pago por Web y no a las compras dentro de la app de iOS (App Store).',
    appStoreKicker: 'Descargar en',
    appStoreLabel: 'Descargar en App Store',
  },
};

export const getBlogCtaCopy = (locale) => BLOG_CTA_COPY[locale] ?? BLOG_CTA_COPY.en;

/**
 * Resolve campaign vs evergreen.
 * BLOG_CTA_VARIANT=campaign|evergreen forces a variant; otherwise decided by build clock.
 */
export const resolveBlogCtaVariant = (
  nowMs = Date.now(),
  forced = process.env.BLOG_CTA_VARIANT,
) => {
  if (forced === 'campaign' || forced === 'evergreen') return forced;
  return Number.isFinite(nowMs) && nowMs <= OVERSEAS_CAMPAIGN_ENDS_AT_MS ? 'campaign' : 'evergreen';
};
