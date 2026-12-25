/**
 * Limited-time Coaching plan marketing campaign (LP + checkout coupon hook).
 *
 * Applies ONLY to Premium + Coaching (`coaching_plan` / `bundle`,
 * billing_campaigns target `bundle_monthly`).
 * Lookup keys: jazzify_coaching_plan_monthly_jpy / jazzify_coaching_plan_monthly_usd.
 * Does NOT apply to standalone Premium or the retired coaching add-on.
 *
 * Checkout discounts are applied from Supabase `billing_campaigns.stripe_coupon_id`
 * (do NOT insert production rows from this PR — see MARKETING_CAMPAIGN_BILLING_ROWS).
 * 7-day free trial for first-time Coaching plan signups is already applied in
 * buildStripeCheckoutSessionCreateParams when trial is unused.
 */

export type MarketingCampaignAudience = 'domestic' | 'overseas';

export const MARKETING_CAMPAIGN = {
  id: 'coaching_plan_jan2027',
  trialDays: 7,
  discountedMonths: 2,
  /** Domestic first 2 paid months after trial (regular ¥9,960). */
  priceJpy: 2027,
  /** Overseas first 2 paid months after trial (regular $59.99). */
  priceUsd: 13,
  /** amount_off on Stripe coupons: 9960-2027=7933 JPY; 5999-1300=4699 USD cents */
  stripeAmountOffJpy: 7933,
  stripeAmountOffUsdCents: 4699,
  /** Live Stripe coupons with redeem_by = regional 2027-01-31 23:59:59. */
  stripeCouponIdJpy: 'jazzify_2027_coaching_first2_jpy_20270131',
  stripeCouponIdUsd: 'jazzify_2027_coaching_first2_usd_20270131',
  promotionCodeJpy: 'COACHING2027JP',
  promotionCodeUsd: 'COACHING2027US',
  /** Domestic: 2027-01-31 23:59:59 JST */
  endsAtDomesticIso: '2027-01-31T23:59:59+09:00',
  /** Overseas: 2027-01-31 23:59:59 America/Los_Angeles (PST in January) */
  endsAtOverseasIso: '2027-01-31T23:59:59-08:00',
  targetPlan: 'bundle_monthly' as const,
  allowWithTrial: true,
  checkoutProductKinds: ['coaching_plan', 'bundle'] as const,
  lookupKeys: {
    jpy: 'jazzify_coaching_plan_monthly_jpy',
    usd: 'jazzify_coaching_plan_monthly_usd',
  } as const,
  regularPriceJpy: 9960,
  regularPriceUsd: 59.99,
  /**
   * Exact `billing_campaigns` rows to insert later (admin / SQL) — NOT applied by this PR.
   * Coupons already exist in Stripe test mode (same IDs planned for live).
   *
   * Trial interaction:
   * - First-time Coaching plan from Free: checkout sets trial_period_days=7 AND applies coupon
   *   when allow_with_trial=true (required).
   * - Users who already used a trial: willApplyTrial=false, so the campaign still matches
   *   (!willApplyTrial || allow_with_trial). They get the first-2-months discount without a
   *   second trial.
   * - Stripe Checkout for Coaching plan trial collects a payment method (do not claim
   *   “no credit card required” on paid-trial CTAs).
   *
   * EN blog CTA assets: campaign PNGs bake in $13; evergreen PNGs live beside them in
   * `en-blog/cta-assets/`. After `endsAtOverseasIso`, run
   * `node en-blog/scripts/select-cta-variant.mjs --evergreen` and upload evergreen CDN keys.
   */
  plannedBillingRows: [
    {
      name: 'Coaching plan first-2-months JPY Jan 2027',
      stripe_coupon_id: 'jazzify_2027_coaching_first2_jpy_20270131',
      billing_currency: 'JPY',
      target_plans: ['bundle_monthly'],
      allow_with_trial: true,
      is_active: true,
      priority: 10,
      starts_at: '2026-12-23T00:00:00+09:00',
      ends_at: '2027-01-31T23:59:59+09:00',
      badge_text_ja: '期間限定キャンペーン',
      badge_text_en: 'Limited-time campaign',
      copy_ja:
        '期間限定。7日間無料のあと、最初の2ヶ月は月額¥2,027。コーチングプラン（月額）の新規申し込み向け。プレミアム単体は対象外。',
      copy_en:
        'Limited-time. 7-day free trial, then ¥2,027/mo for your first 2 months. For new Coaching plan monthly signups. Standalone Premium is not eligible.',
      discounted_price_label_ja: '¥2,027/月（最初の2ヶ月）',
      discounted_price_label_en: '¥2,027/mo for first 2 months',
      promotion_code_note: 'COACHING2027JP',
    },
    {
      name: 'Coaching plan first-2-months USD Jan 2027',
      stripe_coupon_id: 'jazzify_2027_coaching_first2_usd_20270131',
      billing_currency: 'USD',
      target_plans: ['bundle_monthly'],
      allow_with_trial: true,
      is_active: true,
      priority: 10,
      starts_at: '2026-12-23T00:00:00-08:00',
      ends_at: '2027-01-31T23:59:59-08:00',
      badge_text_ja: '期間限定キャンペーン',
      badge_text_en: 'Limited-time campaign',
      copy_ja:
        '期間限定。7日間無料のあと、最初の2ヶ月は月額$13。コーチングプラン（月額）の新規申し込み向け。プレミアム単体は対象外。',
      copy_en:
        'Limited-time. 7-day free trial, then $13/mo for your first 2 months. For new Coaching plan monthly signups. Standalone Premium is not eligible.',
      discounted_price_label_ja: '$13/月（最初の2ヶ月）',
      discounted_price_label_en: '$13/mo for first 2 months',
      promotion_code_note: 'COACHING2027US',
    },
  ],
} as const;

const marketingCampaignEndsAtMs = (audience: MarketingCampaignAudience): number => {
  const iso =
    audience === 'domestic'
      ? MARKETING_CAMPAIGN.endsAtDomesticIso
      : MARKETING_CAMPAIGN.endsAtOverseasIso;
  return Date.parse(iso);
};

export const isMarketingCampaignActive = (
  audience: MarketingCampaignAudience,
  nowMs: number = Date.now(),
): boolean => {
  const endsAt = marketingCampaignEndsAtMs(audience);
  return Number.isFinite(endsAt) && nowMs <= endsAt;
};

const formatMarketingCampaignDeadlineLabel = (
  audience: MarketingCampaignAudience,
  english: boolean,
): string => {
  if (audience === 'domestic') {
    return english ? 'Jan 31, 2027 (Sun) 23:59 JST' : '2027年1月31日（日）23:59 JST';
  }
  return english
    ? 'Jan 31, 2027 23:59 US Pacific'
    : '2027年1月31日（日）23:59（米国太平洋時間）';
};

export const formatMarketingCampaignPriceLabel = (
  audience: MarketingCampaignAudience,
  english: boolean,
): string => {
  if (audience === 'domestic') {
    return english
      ? `¥${MARKETING_CAMPAIGN.priceJpy.toLocaleString('en-US')}`
      : `¥${MARKETING_CAMPAIGN.priceJpy.toLocaleString('ja-JP')}`;
  }
  return `$${MARKETING_CAMPAIGN.priceUsd}`;
};

interface MarketingCampaignDisplayCopy {
  bannerEyebrow: string;
  bannerTitle: string;
  bannerBody: string;
  /** Short hero-level campaign name for in-app pricing / LP emphasis. */
  heroTitle: string;
  /** Explicit signup cutoff including time-of-day (for banners + plan cards). */
  signupDeadlineLabel: string;
  pricingBadge: string;
  pricingDeadlineHighlight: string;
  pricingHighlight: string;
  pricingLeadAddon: string;
  trialHeading: string;
  trialNote: string;
  /** LP banner CTA ("See campaign pricing"). */
  bannerCta: string;
  /** LP Coaching plan card CTA during the campaign. */
  startCta: string;
  /** LP Coaching plan price suffix during the campaign. */
  campaignPriceSuffix: string;
  /** LP line under the campaign price; {regular} = regular price + suffix. */
  thenRegular: string;
}

const getBinaryMarketingCampaignDisplayCopy = (
  audience: MarketingCampaignAudience,
  english: boolean,
): MarketingCampaignDisplayCopy => {
  const price = formatMarketingCampaignPriceLabel(audience, english);
  const deadline = formatMarketingCampaignDeadlineLabel(audience, english);

  if (english) {
    const signupDeadlineLabel =
      audience === 'domestic'
        ? 'Sign up by Jan 31, 2027, 11:59 PM JST'
        : 'Sign up by Jan 31, 2027, 11:59 PM PT';
    return {
      bannerEyebrow: 'Limited-time campaign',
      bannerTitle: `Coaching plan: 7-day free trial, then ${price}/mo for your first 2 months`,
      bannerBody: `For new Coaching plan (Premium + Coaching) monthly signups only. Limited-time offer ends ${deadline}. Available via Web checkout only (not applicable to iOS App Store in-app purchases).`,
      heroTitle: '2027 Start Jazz Campaign',
      signupDeadlineLabel,
      pricingBadge: 'Limited-time campaign',
      pricingDeadlineHighlight: `Ends ${deadline}`,
      pricingHighlight: `7-day free trial → first 2 months at ${price}/mo`,
      pricingLeadAddon: `Limited-time Coaching plan campaign pricing available through ${deadline}.`,
      trialHeading: 'Limited-time campaign (Coaching plan)',
      trialNote:
        `During this limited-time campaign, first-time Coaching plan (Premium + Coaching) signups from Free get a ${MARKETING_CAMPAIGN.trialDays}-day free trial, then ${price}/mo for the first ${MARKETING_CAMPAIGN.discountedMonths} months. If you already used a free trial, you can still get the first-${MARKETING_CAMPAIGN.discountedMonths}-month campaign price without a second trial. Standalone Premium is not eligible. Campaign pricing applies to Web checkout only and does not apply to iOS App Store in-app purchases.`,
      bannerCta: 'See campaign pricing',
      startCta: 'Start campaign offer',
      campaignPriceSuffix: '/mo for first 2 months',
      thenRegular: 'Then regular Coaching plan ({regular})',
    };
  }

  const signupDeadlineLabel =
    audience === 'domestic'
      ? '2027/01/31(日) 23:59までのお申し込み'
      : '2027/01/31(日) 23:59（米国太平洋時間）までのお申し込み';

  return {
    bannerEyebrow: '期間限定キャンペーン',
    bannerTitle: `コーチングプラン：7日間無料のあと、最初の2ヶ月は月額${price}`,
    bannerBody: `対象はコーチングプラン（プレミアム＋コーチング）月額の新規申し込みのみ。期間限定・期限は${deadline}まで。Webからの決済のみ対象（iOSアプリ内課金／App Store経由は対象外）。`,
    heroTitle: '2027年ジャズ始めようキャンペーン',
    signupDeadlineLabel,
    pricingBadge: '期間限定キャンペーン',
    pricingDeadlineHighlight: `期限：${deadline}`,
    pricingHighlight: `7日間無料 → 最初の2ヶ月は月額${price}`,
    pricingLeadAddon: `期間限定：コーチングプランのキャンペーン価格は${deadline}まで。`,
    trialHeading: '期間限定キャンペーン（コーチングプラン）',
    trialNote:
      `期間限定キャンペーン中は、Freeからの初回コーチングプラン（プレミアム＋コーチング）申し込みに${MARKETING_CAMPAIGN.trialDays}日間の無料トライアルが付き、その後最初の${MARKETING_CAMPAIGN.discountedMonths}ヶ月は月額${price}です。過去に無料トライアルを利用済みの場合も、2回目のトライアルなしで最初の${MARKETING_CAMPAIGN.discountedMonths}ヶ月のキャンペーン価格は適用されます。プレミアム単体は対象外です。キャンペーン価格はWebからの決済のみ適用され、iOSアプリ内課金（App Store）経由では適用されません。`,
    bannerCta: 'キャンペーン料金を見る',
    startCta: 'キャンペーンで始める',
    campaignPriceSuffix: '/月（最初の2ヶ月・税込）',
    thenRegular: 'その後は通常のコーチングプラン（{regular}）',
  };
};

export type MarketingCampaignCopyLocale =
  | 'ja'
  | 'en'
  | 'de'
  | 'fr'
  | 'ko'
  | 'zh-Hant'
  | 'it'
  | 'es';

interface LocalizedCampaignTemplates {
  deadlineDomestic: string;
  deadlineOverseas: string;
  signupDomestic: string;
  signupOverseas: string;
  bannerEyebrow: string;
  bannerTitle: string;
  bannerBody: string;
  heroTitle: string;
  pricingBadge: string;
  pricingDeadlineHighlight: string;
  pricingHighlight: string;
  pricingLeadAddon: string;
  trialHeading: string;
  trialNote: string;
  bannerCta: string;
  startCta: string;
  campaignPriceSuffix: string;
  thenRegular: string;
}

/**
 * Campaign copy for the 6 non-ja / non-en LP locales.
 * Placeholders: {price} campaign monthly price, {deadline} regional deadline,
 * {trialDays}, {months} discounted months.
 * Rules kept identical to ja/en: Coaching plan (Premium + Coaching) monthly only,
 * 7-day free trial for first-time signups from Free, first 2 months discounted,
 * prior trial users still get the discount, standalone Premium excluded,
 * Web checkout only (not iOS App Store in-app purchases), ends Jan 31, 2027.
 */
const LOCALIZED_CAMPAIGN_TEMPLATES: Readonly<
  Record<'de' | 'fr' | 'ko' | 'zh-Hant' | 'it' | 'es', LocalizedCampaignTemplates>
> = {
  de: {
    deadlineDomestic: '31. Januar 2027 (So.), 23:59 Uhr JST',
    deadlineOverseas: '31. Januar 2027, 23:59 Uhr US-Pazifikzeit',
    signupDomestic: 'Anmeldung bis 31.01.2027, 23:59 Uhr JST',
    signupOverseas: 'Anmeldung bis 31.01.2027, 23:59 Uhr US-Pazifikzeit',
    bannerEyebrow: 'Zeitlich begrenzte Aktion',
    bannerTitle:
      'Coaching-Tarif: {trialDays} Tage kostenlos testen, danach {price}/Monat für die ersten {months} Monate',
    bannerBody:
      'Nur für neue Monatsabonnements des Coaching-Tarifs (Premium + Coaching). Das zeitlich begrenzte Angebot endet am {deadline}. Nur über den Web-Checkout verfügbar (gilt nicht für In-App-Käufe im iOS App Store).',
    heroTitle: 'Jazz-Start-Aktion 2027',
    pricingBadge: 'Zeitlich begrenzte Aktion',
    pricingDeadlineHighlight: 'Endet am {deadline}',
    pricingHighlight: '{trialDays} Tage kostenlos → erste {months} Monate für {price}/Monat',
    pricingLeadAddon:
      'Zeitlich begrenzt: Die Aktionspreise für den Coaching-Tarif gelten bis {deadline}.',
    trialHeading: 'Zeitlich begrenzte Aktion (Coaching-Tarif)',
    trialNote:
      'Während dieser zeitlich begrenzten Aktion erhalten alle, die aus dem Free-Tarif erstmals den Coaching-Tarif (Premium + Coaching) abonnieren, eine {trialDays}-tägige kostenlose Testphase; danach kostet er in den ersten {months} Monaten {price}/Monat. Wer bereits eine kostenlose Testphase genutzt hat, erhält den Aktionspreis für die ersten {months} Monate trotzdem, ohne eine zweite Testphase. Premium allein ist nicht Teil der Aktion. Die Aktionspreise gelten nur für den Web-Checkout und nicht für In-App-Käufe im iOS App Store.',
    bannerCta: 'Aktionspreise ansehen',
    startCta: 'Mit der Aktion starten',
    campaignPriceSuffix: '/Monat für die ersten 2 Monate',
    thenRegular: 'Danach gilt der reguläre Coaching-Tarif ({regular})',
  },
  fr: {
    deadlineDomestic: '31 janvier 2027 (dim.) à 23:59 JST',
    deadlineOverseas: '31 janvier 2027 à 23:59, heure du Pacifique (États-Unis)',
    signupDomestic: 'Inscription jusqu’au 31/01/2027 à 23:59 JST',
    signupOverseas: 'Inscription jusqu’au 31/01/2027 à 23:59, heure du Pacifique (États-Unis)',
    bannerEyebrow: 'Offre à durée limitée',
    bannerTitle:
      'Formule Coaching : {trialDays} jours d’essai gratuit, puis {price}/mois pendant les {months} premiers mois',
    bannerBody:
      'Réservée aux nouvelles souscriptions mensuelles à la formule Coaching (Premium + Coaching). Offre à durée limitée jusqu’au {deadline}. Disponible uniquement via le paiement sur le Web (non applicable aux achats intégrés de l’App Store iOS).',
    heroTitle: 'Offre « Commencez le jazz en 2027 »',
    pricingBadge: 'Offre à durée limitée',
    pricingDeadlineHighlight: 'Jusqu’au {deadline}',
    pricingHighlight: '{trialDays} jours d’essai gratuit → {months} premiers mois à {price}/mois',
    pricingLeadAddon:
      'Durée limitée : les tarifs promotionnels de la formule Coaching sont valables jusqu’au {deadline}.',
    trialHeading: 'Offre à durée limitée (formule Coaching)',
    trialNote:
      'Pendant cette offre à durée limitée, la première souscription à la formule Coaching (Premium + Coaching) depuis Free donne droit à un essai gratuit de {trialDays} jours, puis à {price}/mois pendant les {months} premiers mois. Si vous avez déjà utilisé un essai gratuit, vous bénéficiez quand même du tarif promotionnel des {months} premiers mois, sans second essai. Premium seul n’est pas éligible. Les tarifs promotionnels s’appliquent uniquement au paiement sur le Web et non aux achats intégrés de l’App Store iOS.',
    bannerCta: 'Voir les tarifs de l’offre',
    startCta: 'Profiter de l’offre',
    campaignPriceSuffix: '/mois pendant les 2 premiers mois',
    thenRegular: 'Ensuite, tarif normal de la formule Coaching ({regular})',
  },
  ko: {
    deadlineDomestic: '2027년 1월 31일(일) 23:59 JST',
    deadlineOverseas: '2027년 1월 31일(일) 23:59(미국 태평양 시간)',
    signupDomestic: '2027/01/31(일) 23:59 JST까지 신청',
    signupOverseas: '2027/01/31(일) 23:59(미국 태평양 시간)까지 신청',
    bannerEyebrow: '기간 한정 캠페인',
    bannerTitle: '코칭 플랜: {trialDays}일 무료 체험 후, 처음 {months}개월은 월 {price}',
    bannerBody:
      '코칭 플랜(프리미엄 + 코칭) 월간 신규 가입에만 적용됩니다. 기간 한정 혜택은 {deadline}까지입니다. 웹 결제에만 적용되며, iOS App Store 인앱 결제에는 적용되지 않습니다.',
    heroTitle: '2027 재즈 시작 캠페인',
    pricingBadge: '기간 한정 캠페인',
    pricingDeadlineHighlight: '기한: {deadline}',
    pricingHighlight: '{trialDays}일 무료 체험 → 처음 {months}개월은 월 {price}',
    pricingLeadAddon: '기간 한정: 코칭 플랜 캠페인 가격은 {deadline}까지 적용됩니다.',
    trialHeading: '기간 한정 캠페인(코칭 플랜)',
    trialNote:
      '기간 한정 캠페인 기간에는 Free에서 코칭 플랜(프리미엄 + 코칭)을 처음 신청하면 {trialDays}일 무료 체험이 제공되고, 이후 처음 {months}개월은 월 {price}입니다. 이전에 무료 체험을 사용한 경우에도 두 번째 체험 없이 처음 {months}개월 캠페인 가격이 적용됩니다. 프리미엄 단독 플랜은 대상이 아닙니다. 캠페인 가격은 웹 결제에만 적용되며, iOS 앱 내 결제(App Store)에는 적용되지 않습니다.',
    bannerCta: '캠페인 요금 보기',
    startCta: '캠페인으로 시작하기',
    campaignPriceSuffix: '/월(처음 2개월)',
    thenRegular: '이후에는 일반 코칭 플랜({regular})',
  },
  'zh-Hant': {
    deadlineDomestic: '2027年1月31日（日）23:59 JST',
    deadlineOverseas: '2027年1月31日（日）23:59（美國太平洋時間）',
    signupDomestic: '請於 2027/01/31（日）23:59 JST 前申請',
    signupOverseas: '請於 2027/01/31（日）23:59（美國太平洋時間）前申請',
    bannerEyebrow: '期間限定優惠',
    bannerTitle: 'Coaching 方案：{trialDays} 天免費試用，之後前 {months} 個月每月 {price}',
    bannerBody:
      '僅限 Coaching 方案（Premium + Coaching）月繳的新訂閱。期間限定優惠至{deadline}為止。僅適用於網頁版結帳（不適用於 iOS App Store 應用程式內購買）。',
    heroTitle: '2027 開始學爵士優惠活動',
    pricingBadge: '期間限定優惠',
    pricingDeadlineHighlight: '截止：{deadline}',
    pricingHighlight: '{trialDays} 天免費試用 → 前 {months} 個月每月 {price}',
    pricingLeadAddon: '期間限定：Coaching 方案優惠價格適用至 {deadline}。',
    trialHeading: '期間限定優惠（Coaching 方案）',
    trialNote:
      '期間限定優惠期間，從 Free 首次訂閱 Coaching 方案（Premium + Coaching）可享 {trialDays} 天免費試用，之後前 {months} 個月每月 {price}。若先前已使用過免費試用，仍可享有前 {months} 個月的優惠價格，但不會再次提供試用。單獨訂閱 Premium 不適用。優惠價格僅適用於網頁版結帳，不適用於 iOS App Store 應用程式內購買。',
    bannerCta: '查看優惠價格',
    startCta: '以優惠方案開始',
    campaignPriceSuffix: '/月（前 2 個月）',
    thenRegular: '之後恢復一般 Coaching 方案（{regular}）',
  },
  it: {
    deadlineDomestic: '31 gennaio 2027 (dom.), 23:59 JST',
    deadlineOverseas: '31 gennaio 2027, 23:59 ora del Pacifico (USA)',
    signupDomestic: 'Iscrizione entro il 31/01/2027, 23:59 JST',
    signupOverseas: 'Iscrizione entro il 31/01/2027, 23:59 ora del Pacifico (USA)',
    bannerEyebrow: 'Promozione a tempo limitato',
    bannerTitle:
      'Piano Coaching: {trialDays} giorni di prova gratuita, poi {price}/mese per i primi {months} mesi',
    bannerBody:
      'Solo per i nuovi abbonamenti mensili al piano Coaching (Premium + Coaching). L’offerta a tempo limitato termina il {deadline}. Disponibile solo con il pagamento via Web (non si applica agli acquisti in-app dell’App Store iOS).',
    heroTitle: 'Promozione «Inizia il jazz nel 2027»',
    pricingBadge: 'Promozione a tempo limitato',
    pricingDeadlineHighlight: 'Termina il {deadline}',
    pricingHighlight: '{trialDays} giorni di prova gratuita → primi {months} mesi a {price}/mese',
    pricingLeadAddon:
      'A tempo limitato: i prezzi promozionali del piano Coaching sono disponibili fino al {deadline}.',
    trialHeading: 'Promozione a tempo limitato (piano Coaching)',
    trialNote:
      'Durante questa promozione a tempo limitato, chi si abbona per la prima volta al piano Coaching (Premium + Coaching) partendo da Free ottiene una prova gratuita di {trialDays} giorni, poi paga {price}/mese per i primi {months} mesi. Se hai già usato una prova gratuita, puoi comunque ottenere il prezzo promozionale dei primi {months} mesi, senza una seconda prova. Il Premium da solo non è incluso. I prezzi promozionali si applicano solo al pagamento via Web e non agli acquisti in-app dell’App Store iOS.',
    bannerCta: 'Vedi i prezzi della promozione',
    startCta: 'Inizia con la promozione',
    campaignPriceSuffix: '/mese per i primi 2 mesi',
    thenRegular: 'Poi il piano Coaching al prezzo normale ({regular})',
  },
  es: {
    deadlineDomestic: '31 de enero de 2027 (dom.), 23:59 JST',
    deadlineOverseas: '31 de enero de 2027, 23:59 hora del Pacífico (EE. UU.)',
    signupDomestic: 'Suscríbete antes del 31/01/2027, 23:59 JST',
    signupOverseas: 'Suscríbete antes del 31/01/2027, 23:59 hora del Pacífico (EE. UU.)',
    bannerEyebrow: 'Campaña por tiempo limitado',
    bannerTitle:
      'Plan Coaching: {trialDays} días de prueba gratis, luego {price}/mes durante los primeros {months} meses',
    bannerBody:
      'Solo para nuevas suscripciones mensuales al plan Coaching (Premium + Coaching). La oferta por tiempo limitado termina el {deadline}. Disponible solo mediante el pago por Web (no se aplica a las compras dentro de la app de iOS en App Store).',
    heroTitle: 'Campaña «Empieza el jazz en 2027»',
    pricingBadge: 'Campaña por tiempo limitado',
    pricingDeadlineHighlight: 'Termina el {deadline}',
    pricingHighlight: '{trialDays} días de prueba gratis → primeros {months} meses a {price}/mes',
    pricingLeadAddon:
      'Por tiempo limitado: los precios de campaña del plan Coaching están disponibles hasta el {deadline}.',
    trialHeading: 'Campaña por tiempo limitado (plan Coaching)',
    trialNote:
      'Durante esta campaña por tiempo limitado, la primera suscripción al plan Coaching (Premium + Coaching) desde Free incluye una prueba gratis de {trialDays} días y, después, {price}/mes durante los primeros {months} meses. Si ya usaste una prueba gratis, igualmente puedes obtener el precio de campaña de los primeros {months} meses, sin una segunda prueba. Premium por sí solo no está incluido. Los precios de campaña se aplican solo al pago por Web y no a las compras dentro de la app de iOS (App Store).',
    bannerCta: 'Ver precios de la campaña',
    startCta: 'Empezar con la campaña',
    campaignPriceSuffix: '/mes durante los primeros 2 meses',
    thenRegular: 'Después, el plan Coaching a precio normal ({regular})',
  },
};

const isLocalizedCampaignLocale = (
  locale: string | undefined,
): locale is keyof typeof LOCALIZED_CAMPAIGN_TEMPLATES =>
  locale !== undefined && Object.prototype.hasOwnProperty.call(LOCALIZED_CAMPAIGN_TEMPLATES, locale);

/**
 * Campaign display copy. Pass locale to get the 6 additional LP locales
 * (de, fr, ko, zh-Hant, it, es); without it (or for ja/en) the legacy
 * ja/en choice from english is used, so existing callers are unchanged.
 */
export const getMarketingCampaignDisplayCopy = (
  audience: MarketingCampaignAudience,
  english: boolean,
  locale?: MarketingCampaignCopyLocale | string,
): MarketingCampaignDisplayCopy => {
  if (!isLocalizedCampaignLocale(locale)) {
    return getBinaryMarketingCampaignDisplayCopy(audience, english);
  }
  const t = LOCALIZED_CAMPAIGN_TEMPLATES[locale];
  const domestic = audience === 'domestic';
  const price = formatMarketingCampaignPriceLabel(audience, true);
  const deadline = domestic ? t.deadlineDomestic : t.deadlineOverseas;
  const fill = (template: string): string =>
    template
      .replace(/\{price\}/g, price)
      .replace(/\{deadline\}/g, deadline)
      .replace(/\{trialDays\}/g, String(MARKETING_CAMPAIGN.trialDays))
      .replace(/\{months\}/g, String(MARKETING_CAMPAIGN.discountedMonths));
  return {
    bannerEyebrow: fill(t.bannerEyebrow),
    bannerTitle: fill(t.bannerTitle),
    bannerBody: fill(t.bannerBody),
    heroTitle: fill(t.heroTitle),
    signupDeadlineLabel: domestic ? t.signupDomestic : t.signupOverseas,
    pricingBadge: fill(t.pricingBadge),
    pricingDeadlineHighlight: fill(t.pricingDeadlineHighlight),
    pricingHighlight: fill(t.pricingHighlight),
    pricingLeadAddon: fill(t.pricingLeadAddon),
    trialHeading: fill(t.trialHeading),
    trialNote: fill(t.trialNote),
    bannerCta: t.bannerCta,
    startCta: t.startCta,
    campaignPriceSuffix: t.campaignPriceSuffix,
    thenRegular: t.thenRegular,
  };
};
