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
}

export const getMarketingCampaignDisplayCopy = (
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
  };
};
