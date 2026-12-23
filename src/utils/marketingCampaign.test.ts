import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  selectBestBillingCampaignRow,
  shouldApplyCoachingPlanCampaignCoupon,
} from '../../netlify/functions/lib/stripeBilling';
import {
  MARKETING_CAMPAIGN,
  formatMarketingCampaignPriceLabel,
  getMarketingCampaignDisplayCopy,
  isMarketingCampaignActive,
} from '@/utils/marketingCampaign';

describe('marketingCampaign', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('pins Coaching plan overseas price at $13 and documents Stripe coupon ids', () => {
    expect(MARKETING_CAMPAIGN.priceUsd).toBe(13);
    expect(MARKETING_CAMPAIGN.priceJpy).toBe(2027);
    expect(MARKETING_CAMPAIGN.stripeCouponIdJpy).toBe(
      'jazzify_2027_coaching_first2_jpy_20270131',
    );
    expect(MARKETING_CAMPAIGN.stripeCouponIdUsd).toBe(
      'jazzify_2027_coaching_first2_usd_20270131',
    );
    expect(MARKETING_CAMPAIGN.stripeAmountOffJpy).toBe(7933);
    expect(MARKETING_CAMPAIGN.stripeAmountOffUsdCents).toBe(4699);
    expect(MARKETING_CAMPAIGN.promotionCodeJpy).toBe('COACHING2027JP');
    expect(MARKETING_CAMPAIGN.promotionCodeUsd).toBe('COACHING2027US');
    expect(MARKETING_CAMPAIGN.targetPlan).toBe('bundle_monthly');
    expect(MARKETING_CAMPAIGN.lookupKeys.jpy).toBe('jazzify_coaching_plan_monthly_jpy');
    expect(MARKETING_CAMPAIGN.lookupKeys.usd).toBe('jazzify_coaching_plan_monthly_usd');
  });

  it('describes exact billing_campaigns rows for later insert without applying them', () => {
    expect(MARKETING_CAMPAIGN.plannedBillingRows).toHaveLength(2);
    expect(MARKETING_CAMPAIGN.plannedBillingRows[0]?.stripe_coupon_id).toBe(
      'jazzify_2027_coaching_first2_jpy_20270131',
    );
    expect(MARKETING_CAMPAIGN.plannedBillingRows[0]?.target_plans).toEqual(['bundle_monthly']);
    expect(MARKETING_CAMPAIGN.plannedBillingRows[0]?.allow_with_trial).toBe(true);
    expect(MARKETING_CAMPAIGN.plannedBillingRows[0]?.ends_at).toBe('2027-01-31T23:59:59+09:00');
    expect(MARKETING_CAMPAIGN.plannedBillingRows[1]?.stripe_coupon_id).toBe(
      'jazzify_2027_coaching_first2_usd_20270131',
    );
    expect(MARKETING_CAMPAIGN.plannedBillingRows[1]?.ends_at).toBe('2027-01-31T23:59:59-08:00');
  });

  it('hides campaign automatically after each regional deadline (23:59:59)', () => {
    expect(isMarketingCampaignActive('domestic', Date.parse('2027-01-31T23:59:59+09:00'))).toBe(
      true,
    );
    expect(isMarketingCampaignActive('domestic', Date.parse('2027-01-31T24:00:00+09:00'))).toBe(
      false,
    );
    expect(isMarketingCampaignActive('overseas', Date.parse('2027-01-31T23:59:59-08:00'))).toBe(
      true,
    );
    expect(isMarketingCampaignActive('overseas', Date.parse('2027-02-01T00:00:00-08:00'))).toBe(
      false,
    );
  });

  it('formats regional campaign prices from the shared constant', () => {
    expect(formatMarketingCampaignPriceLabel('domestic', false)).toBe('¥2,027');
    expect(formatMarketingCampaignPriceLabel('overseas', true)).toBe('$13');
  });

  it('builds Coaching-plan-only display copy at $13 / ¥2,027', () => {
    const ja = getMarketingCampaignDisplayCopy('domestic', false);
    expect(ja.bannerTitle).toContain('コーチングプラン');
    expect(ja.bannerTitle).toContain('¥2,027');
    expect(ja.pricingBadge).toBe('期間限定キャンペーン');
    expect(ja.heroTitle).toBe('2027年ジャズ始めようキャンペーン');
    expect(ja.signupDeadlineLabel).toBe('2027/01/31(日) 23:59までのお申し込み');
    expect(ja.pricingDeadlineHighlight).toBe('期限：2027年1月31日（日）23:59 JST');
    expect(ja.pricingLeadAddon).toContain('期間限定');
    expect(ja.trialHeading).toBe('期間限定キャンペーン（コーチングプラン）');
    expect(ja.trialNote).toContain('トライアルを利用済み');
    expect(ja.trialNote).toContain('プレミアム単体は対象外');

    const en = getMarketingCampaignDisplayCopy('overseas', true);
    expect(en.bannerTitle).toContain('Coaching plan');
    expect(en.bannerTitle).toContain('$13');
    expect(en.pricingBadge).toBe('Limited-time campaign');
    expect(en.heroTitle).toBe('2027 Start Jazz Campaign');
    expect(en.signupDeadlineLabel).toBe('Sign up by Jan 31, 2027, 11:59 PM PT');
    expect(en.pricingDeadlineHighlight).toBe('Ends Jan 31, 2027 23:59 US Pacific');
    expect(en.pricingLeadAddon).toContain('Limited-time');
    expect(en.trialHeading).toBe('Limited-time campaign (Coaching plan)');
    expect(en.trialNote.toLowerCase()).toContain('already used a free trial');
    expect(en.trialNote).toContain('Standalone Premium is not eligible');
  });

  it('only allows Coaching plan monthly lookup keys for campaign coupons', () => {
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'coaching_plan',
        lookupKey: 'jazzify_coaching_plan_monthly_jpy',
      }),
    ).toBe(true);
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'bundle',
        lookupKey: 'jazzify_coaching_plan_monthly_usd',
      }),
    ).toBe(true);
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'premium',
        lookupKey: 'jazzify_premium_monthly_jpy',
      }),
    ).toBe(false);
    expect(
      shouldApplyCoachingPlanCampaignCoupon({
        productKind: 'coaching',
        lookupKey: 'jazzify_coaching_monthly_jpy',
      }),
    ).toBe(false);
  });

  it('still matches the campaign coupon when trial will not be applied again', () => {
    const rows = [
      {
        id: 'camp-jpy',
        name: 'JPY',
        stripe_coupon_id: MARKETING_CAMPAIGN.stripeCouponIdJpy,
        billing_currency: 'JPY' as const,
        target_plans: ['bundle_monthly'],
        priority: 10,
        allow_with_trial: true,
      },
    ];

    const withTrial = selectBestBillingCampaignRow(rows, 'bundle_monthly', 'JPY', true);
    expect(withTrial?.stripe_coupon_id).toBe('jazzify_2027_coaching_first2_jpy_20270131');

    const trialAlreadyUsed = selectBestBillingCampaignRow(rows, 'bundle_monthly', 'JPY', false);
    expect(trialAlreadyUsed?.stripe_coupon_id).toBe(
      'jazzify_2027_coaching_first2_jpy_20270131',
    );

    const premiumPlan = selectBestBillingCampaignRow(rows, 'premium_monthly', 'JPY', false);
    expect(premiumPlan).toBeNull();
  });
});
