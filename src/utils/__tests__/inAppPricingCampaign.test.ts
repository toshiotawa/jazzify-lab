import {
  buildBundleCampaignCardDisplay,
  buildInAppPricingCampaignHero,
  resolveInAppPricingCampaignAudience,
} from '@/utils/inAppPricingCampaign';
import type { ActiveBillingCampaign } from '@/utils/billingCampaigns';

const baseCampaign: ActiveBillingCampaign = {
  id: 'camp-1',
  name: 'promo',
  billing_currency: 'JPY',
  target_plans: ['bundle_monthly'],
  starts_at: '2020-01-01T00:00:00Z',
  ends_at: '2027-01-31T14:59:59Z',
  priority: 1,
  allow_with_trial: true,
  badge_text_ja: 'キャンペーン',
  badge_text_en: 'Campaign',
  copy_ja: '最初の2ヶ月は月額¥2,027。',
  copy_en: 'First 2 months are $13/mo.',
  discounted_price_label_ja: '¥2,027/月 (最初の2ヶ月)',
  discounted_price_label_en: '$13/mo (first 2 months)',
};

describe('buildBundleCampaignCardDisplay', () => {
  it('builds JA card copy with limited badge, promo price, after-promo note, and deadline', () => {
    const display = buildBundleCampaignCardDisplay(
      baseCampaign,
      false,
      '月額¥9,960',
      '2027/01/31(日) 23:59までのお申し込み',
    );
    expect(display).not.toBeNull();
    expect(display?.limitedBadge).toBe('期間限定');
    expect(display?.discountedPriceLabel).toBe('¥2,027/月 (最初の2ヶ月)');
    expect(display?.afterPromoNote).toBe('その後は月額¥9,960');
    expect(display?.deadlineNote).toBe('2027/01/31(日) 23:59までのお申し込み');
  });

  it('builds EN card copy with limited badge and USD promo price', () => {
    const usdCampaign: ActiveBillingCampaign = {
      ...baseCampaign,
      billing_currency: 'USD',
    };
    const display = buildBundleCampaignCardDisplay(
      usdCampaign,
      true,
      '$59.99/month',
      'Sign up by Jan 31, 2027, 11:59 PM PT',
    );
    expect(display?.limitedBadge).toBe('Limited-time');
    expect(display?.discountedPriceLabel).toBe('$13/mo (first 2 months)');
    expect(display?.afterPromoNote).toBe('Then $59.99/month');
    expect(display?.deadlineNote).toBe('Sign up by Jan 31, 2027, 11:59 PM PT');
  });

  it('returns null when discounted price label is empty', () => {
    const empty: ActiveBillingCampaign = {
      ...baseCampaign,
      discounted_price_label_ja: '   ',
      discounted_price_label_en: '',
    };
    expect(buildBundleCampaignCardDisplay(empty, false, '月額¥9,960')).toBeNull();
  });

  it('omits deadline note when ends_at is null and no override is provided', () => {
    const openEnded: ActiveBillingCampaign = {
      ...baseCampaign,
      ends_at: null,
    };
    const display = buildBundleCampaignCardDisplay(
      openEnded,
      false,
      '月額¥9,960',
    );
    expect(display?.deadlineNote).toBeNull();
  });
});

describe('buildInAppPricingCampaignHero', () => {
  it('returns branded JA hero with signup deadline while campaign is active', () => {
    const hero = buildInAppPricingCampaignHero(
      'domestic',
      false,
      Date.parse('2026-12-23T12:00:00+09:00'),
    );
    expect(hero?.title).toBe('2027年ジャズ始めようキャンペーン');
    expect(hero?.signupDeadlineLabel).toBe('2027/01/31(日) 23:59までのお申し込み');
  });

  it('returns branded EN hero with PT signup deadline while campaign is active', () => {
    const hero = buildInAppPricingCampaignHero(
      'overseas',
      true,
      Date.parse('2026-12-23T12:00:00-08:00'),
    );
    expect(hero?.title).toBe('2027 Start Jazz Campaign');
    expect(hero?.signupDeadlineLabel).toBe('Sign up by Jan 31, 2027, 11:59 PM PT');
  });

  it('returns null after the regional deadline', () => {
    expect(
      buildInAppPricingCampaignHero(
        'domestic',
        false,
        Date.parse('2027-02-01T00:00:00+09:00'),
      ),
    ).toBeNull();
  });

  it('maps billing currency to campaign audience', () => {
    expect(resolveInAppPricingCampaignAudience('JPY')).toBe('domestic');
    expect(resolveInAppPricingCampaignAudience('USD')).toBe('overseas');
  });
});
