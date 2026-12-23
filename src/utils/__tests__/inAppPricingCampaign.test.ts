import { buildBundleCampaignCardDisplay } from '@/utils/inAppPricingCampaign';
import type { ActiveBillingCampaign } from '@/utils/billingCampaigns';

const baseCampaign: ActiveBillingCampaign = {
  id: 'camp-1',
  name: 'promo',
  billing_currency: 'JPY',
  target_plans: ['bundle_monthly'],
  starts_at: '2020-01-01T00:00:00Z',
  ends_at: '2027-01-15T14:59:59Z',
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
    );
    expect(display).not.toBeNull();
    expect(display?.limitedBadge).toBe('期間限定');
    expect(display?.discountedPriceLabel).toBe('¥2,027/月 (最初の2ヶ月)');
    expect(display?.afterPromoNote).toBe('その後は月額¥9,960');
    expect(display?.deadlineNote).toMatch(/まで$/);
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
    );
    expect(display?.limitedBadge).toBe('Limited-time');
    expect(display?.discountedPriceLabel).toBe('$13/mo (first 2 months)');
    expect(display?.afterPromoNote).toBe('Then $59.99/month');
    expect(display?.deadlineNote).toMatch(/^Ends /);
  });

  it('returns null when discounted price label is empty', () => {
    const empty: ActiveBillingCampaign = {
      ...baseCampaign,
      discounted_price_label_ja: '   ',
      discounted_price_label_en: '',
    };
    expect(buildBundleCampaignCardDisplay(empty, false, '月額¥9,960')).toBeNull();
  });

  it('omits deadline note when ends_at is null', () => {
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
