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
  discountedMonths: 1,
  /** Domestic first paid month after trial (regular ¥5,980). */
  priceJpy: 500,
  /** Overseas first paid month after trial (regular $39.99). */
  priceUsd: 4.99,
  /** amount_off on Stripe coupons: 5980-500=5480 JPY; 3999-499=3500 USD cents */
  stripeAmountOffJpy: 5480,
  stripeAmountOffUsdCents: 3500,
  /** Live Stripe coupons with redeem_by = regional 2027-01-31 23:59:59. */
  stripeCouponIdJpy: 'jazzify_2027_coaching_first1_500_jpy_20270131',
  stripeCouponIdUsd: 'jazzify_2027_coaching_first1_499_usd_20270131',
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
  regularPriceJpy: 5980,
  regularPriceUsd: 39.99,
  /**
   * Exact `billing_campaigns` rows to insert later (admin / SQL) — NOT applied by this PR.
   * Coupons are created in Stripe live separately (same IDs planned for live).
   *
   * Trial interaction:
   * - First-time Coaching plan from Free: checkout sets trial_period_days=7 AND applies coupon
   *   when allow_with_trial=true (required).
   * - Coupon duration may be `once` or `repeating` / 1 month. Checkout re-attaches the coupon
   *   after a $0 trial invoice if Stripe consumed it before the first paid invoice.
   * - Users who already used a trial: willApplyTrial=false, so the campaign still matches
   *   (!willApplyTrial || allow_with_trial). They get the first-month discount without a
   *   second trial.
   * - Stripe Checkout for Coaching plan trial collects a payment method (do not claim
   *   “no credit card required” on paid-trial CTAs).
   *
   * EN blog CTA assets: campaign PNGs bake in $4.99; evergreen PNGs live beside them in
   * `en-blog/cta-assets/`. After `endsAtOverseasIso`, run
   * `node en-blog/scripts/select-cta-variant.mjs --evergreen` and upload evergreen CDN keys.
   */
  plannedBillingRows: [
    {
      name: 'Coaching plan first-month JPY Jan 2027',
      stripe_coupon_id: 'jazzify_2027_coaching_first1_500_jpy_20270131',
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
        '期間限定。7日間無料のあと、初月は¥500。コーチングプラン（月額）の新規申し込み向け。プレミアム単体は対象外。',
      copy_en:
        'Limited-time. 7-day free trial, then ¥500 for your first month. For new Coaching plan monthly signups. Standalone Premium is not eligible.',
      discounted_price_label_ja: '¥500（初月）',
      discounted_price_label_en: '¥500 for the first month',
      promotion_code_note: 'COACHING2027JP',
    },
    {
      name: 'Coaching plan first-month USD Jan 2027',
      stripe_coupon_id: 'jazzify_2027_coaching_first1_499_usd_20270131',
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
        '期間限定。7日間無料のあと、初月は$4.99。コーチングプラン（月額）の新規申し込み向け。プレミアム単体は対象外。',
      copy_en:
        'Limited-time. 7-day free trial, then $4.99 for your first month. For new Coaching plan monthly signups. Standalone Premium is not eligible.',
      discounted_price_label_ja: '$4.99（初月）',
      discounted_price_label_en: '$4.99 for the first month',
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

// Display helpers live in marketingCampaign.ts. Keep this module free of browser-only
// imports (@/platform): Netlify functions import it at load time.
