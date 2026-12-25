/**
 * Localized copy for the Jazzify blog CTA cards (shared text-free visual + HTML text).
 *
 * Used by src/lib/rehypeBlogCtaCard.mjs at build time, so the Markdown sources keep
 * their original <a class="blog-cta"><img …></a> markup and are never rewritten.
 *
 * Campaign rules (keep in sync with src/utils/marketingCampaign.ts):
 * - Overseas campaign ends 2027-01-31T23:59:59-08:00 (MARKETING_CAMPAIGN.endsAtOverseasIso).
 * - Offer: Coaching plan (monthly) — 7-day free trial, then $13/mo for the first 2 months.
 * - Campaign discount applies to Web checkout only, not to iOS App Store in-app purchases.
 */

export const BLOG_CTA_SHARED_ASSET = 'jazzify-cta-shared-notext.webp';
/** Served from en-blog/public/_shared/cta/ -> dist/blog/_shared/cta/ (and dist/blog/<locale>/_shared/cta/). */
export const BLOG_CTA_SHARED_ASSET_PATH = `/blog/_shared/cta/${BLOG_CTA_SHARED_ASSET}`;

export const OVERSEAS_CAMPAIGN_ENDS_AT_MS = Date.parse('2027-01-31T23:59:59-08:00');

export const BLOG_CTA_COPY = {
  en: {
    eyebrow: 'Jazzify · Jazz piano practice',
    headline: 'Know what to practice on your instrument',
    lead: 'Personalized coaching for jazz musicians. Practice smarter. Play with more freedom.',
    campaignOffer: 'Coaching plan campaign: 7-day free trial, then $13/mo for your first 2 months',
    campaignDeadline: 'Sign up by Jan 31, 2027, 11:59 PM PT',
    evergreenOffer: 'Coaching plan: 7-day free trial for first-time signups',
    button: 'Start Coaching plan free trial',
    webOnlyNote: 'Campaign discount applies to Web checkout only, not to iOS App Store in-app purchases.',
  },
  de: {
    eyebrow: 'Jazzify · Jazz-Klavier üben',
    headline: 'Wisse genau, was du an deinem Instrument üben solltest',
    lead: 'Persönliches Coaching für Jazzmusiker. Smarter üben. Freier spielen.',
    campaignOffer: 'Coaching-Tarif-Aktion: 7 Tage kostenlos testen, danach 2 Monate lang 13 $/Monat',
    campaignDeadline: 'Anmeldung bis 31. Januar 2027, 23:59 Uhr PT',
    evergreenOffer: 'Coaching-Tarif: 7 Tage kostenlos testen für Neuanmeldungen',
    button: 'Coaching-Tarif kostenlos testen',
    webOnlyNote: 'Aktionsrabatte gelten nur für den Web-Checkout und nicht für iOS-App-Store-In-App-Käufe.',
  },
  fr: {
    eyebrow: 'Jazzify · Pratique du piano jazz',
    headline: 'Sachez quoi travailler sur votre instrument',
    lead: 'Un coaching personnalisé pour les musiciens de jazz. Travaillez plus intelligemment. Jouez plus librement.',
    campaignOffer: 'Offre formule Coaching : essai gratuit de 7 jours, puis 13 $/mois pendant vos 2 premiers mois',
    campaignDeadline: 'Inscription avant le 31 janvier 2027, 23 h 59 PT',
    evergreenOffer: 'Formule Coaching : essai gratuit de 7 jours pour une première inscription',
    button: 'Commencer l’essai gratuit Coaching',
    webOnlyNote: 'Les remises promotionnelles s’appliquent uniquement au paiement sur le Web et non aux achats intégrés sur l’App Store iOS.',
  },
  ko: {
    eyebrow: 'Jazzify · 재즈 피아노 연습',
    headline: '악기에서 무엇을 연습해야 할지 알아보세요',
    lead: '재즈 뮤지션을 위한 맞춤 코칭. 더 스마트하게 연습하고, 더 자유롭게 연주하세요.',
    campaignOffer: 'Coaching 플랜 캠페인: 7일 무료 체험 후 첫 2개월 동안 월 $13',
    campaignDeadline: '2027년 1월 31일 23:59(미국 태평양 시간)까지 신청',
    evergreenOffer: 'Coaching 플랜: 첫 구독 시 7일 무료 체험',
    button: 'Coaching 플랜 무료 체험 시작',
    webOnlyNote: '캠페인 할인은 웹 결제에만 적용되며, iOS 앱 내 결제(App Store)에는 적용되지 않습니다.',
  },
  'zh-Hant': {
    eyebrow: 'Jazzify · 爵士鋼琴練習',
    headline: '知道自己該在樂器上練習什麼',
    lead: '為爵士樂手打造的個人化指導。更聰明地練習，更自由地演奏。',
    campaignOffer: 'Coaching 方案優惠：7 天免費試用，之後前 2 個月每月 $13',
    campaignDeadline: '請於 2027 年 1 月 31 日 23:59（美國太平洋時間）前訂閱',
    evergreenOffer: 'Coaching 方案：首次訂閱可享 7 天免費試用',
    button: '開始 Coaching 方案免費試用',
    webOnlyNote: '優惠活動折扣僅適用於網頁版結帳，不適用於 iOS App Store 應用程式內購買。',
  },
  it: {
    eyebrow: 'Jazzify · Pratica del pianoforte jazz',
    headline: 'Scopri cosa esercitare sul tuo strumento',
    lead: 'Coaching personalizzato per musicisti jazz. Esercitati in modo più intelligente. Suona con più libertà.',
    campaignOffer: 'Promozione piano Coaching: prova gratuita di 7 giorni, poi 13 $/mese per i primi 2 mesi',
    campaignDeadline: 'Iscriviti entro il 31 gennaio 2027, ore 23:59 PT',
    evergreenOffer: 'Piano Coaching: prova gratuita di 7 giorni per i nuovi iscritti',
    button: 'Inizia la prova gratuita Coaching',
    webOnlyNote: 'Gli sconti promozionali si applicano solo al pagamento via Web e non agli acquisti in-app su App Store iOS.',
  },
  es: {
    eyebrow: 'Jazzify · Práctica de piano jazz',
    headline: 'Descubre qué practicar en tu instrumento',
    lead: 'Coaching personalizado para músicos de jazz. Practica de forma más inteligente. Toca con más libertad.',
    campaignOffer: 'Campaña del plan Coaching: prueba gratis de 7 días y luego 13 $/mes durante los primeros 2 meses',
    campaignDeadline: 'Suscríbete antes del 31 de enero de 2027, 23:59 PT',
    evergreenOffer: 'Plan Coaching: prueba gratis de 7 días para nuevas suscripciones',
    button: 'Empieza la prueba gratis de Coaching',
    webOnlyNote: 'Los descuentos de campaña aplican solo al pago por Web y no a las compras dentro de la app de iOS (App Store).',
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
