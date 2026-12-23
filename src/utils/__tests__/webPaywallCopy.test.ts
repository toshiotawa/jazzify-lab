import {
  BUNDLE_COACHING_FEATURES,
  PREMIUM_BENEFIT_FEATURES,
  resolveWebPaywallCopy,
} from '@/utils/webPaywallCopy';

const jaPremiumFeatures = [...PREMIUM_BENEFIT_FEATURES.ja];
const jaBundleFeatures = [...BUNDLE_COACHING_FEATURES.ja];

describe('resolveWebPaywallCopy', () => {
  it('omits free trial copy for standalone Premium monthly plans', () => {
    const monthly = resolveWebPaywallCopy('chapter_complete', false, false, 'JPY', 'monthly');
    expect(monthly.headline).toBe('プレミアムで続きをプレイ');
    expect(monthly.features).toEqual(jaPremiumFeatures);
    expect(monthly.ctaLabel).toBe('プレミアムを始める');
    expect(monthly.ctaFootnote).toBe('月額¥3,980（税込）。いつでも解約できます。');
    expect(monthly.trialUsedNotice).toBeUndefined();

    const usdMonthly = resolveWebPaywallCopy('lesson_list', true, false, 'USD', 'monthly');
    expect(usdMonthly.ctaLabel).toBe('Start Premium');
    expect(usdMonthly.ctaFootnote).toBe('Billed at $24.99/month. Cancel anytime.');
  });

  it('applies 7-day free trial copy only to bundle_monthly when trial is unused', () => {
    const jpyTrial = resolveWebPaywallCopy('account_modal', false, false, 'JPY', 'bundle_monthly');
    expect(jpyTrial.headline).toBe('プレミアム＋個別コーチングで最短上達');
    expect(jpyTrial.features).toEqual(jaBundleFeatures);
    expect(jpyTrial.ctaLabel).toBe('7日間無料で始める');
    expect(jpyTrial.ctaFootnote).toBe(
      '本日のお支払いはありません。7日後から月額¥9,960。いつでもキャンセルできます。',
    );
    expect(jpyTrial.trialUsedNotice).toBeUndefined();

    const usdTrial = resolveWebPaywallCopy('account_modal', true, false, 'USD', 'bundle_monthly');
    expect(usdTrial.ctaLabel).toBe('Start 7-day free trial');
    expect(usdTrial.ctaFootnote).toBe(
      'No charge today. $59.99/month after 7 days. Cancel anytime.',
    );
    expect(usdTrial.trialUsedNotice).toBeUndefined();
  });

  it('shows trial-used notice for bundle_monthly when trial was already used', () => {
    const jpyUsed = resolveWebPaywallCopy('account_modal', false, true, 'JPY', 'bundle_monthly');
    expect(jpyUsed.ctaLabel).toBe('プレミアム＋コーチングを始める');
    expect(jpyUsed.trialUsedNotice).toBe(
      '無料トライアルは利用済みです。購入時に月額¥9,960が請求されます。',
    );
    expect(jpyUsed.ctaFootnote).toBe('月額¥9,960（税込）。いつでも解約できます。');

    const usdUsed = resolveWebPaywallCopy('account_modal', true, true, 'USD', 'bundle_monthly');
    expect(usdUsed.ctaLabel).toBe('Start Premium + Coaching');
    expect(usdUsed.trialUsedNotice).toBe(
      'Your free trial has already been used. You will be charged $59.99/month at purchase.',
    );
  });

  it('reflects campaign promo price when trial is used and a campaign applies', () => {
    const campaign = { discountedPriceLabel: '¥2,027/月 (最初の2ヶ月)' };
    const jpy = resolveWebPaywallCopy(
      'account_modal',
      false,
      true,
      'JPY',
      'bundle_monthly',
      campaign,
    );
    expect(jpy.trialUsedNotice).toContain('¥2,027/月 (最初の2ヶ月)');
    expect(jpy.trialUsedNotice).toContain('月額¥9,960');
    expect(jpy.trialUsedNotice).not.toMatch(/購入時に月額¥9,960が請求されます/);
    expect(jpy.ctaFootnote).toContain('¥2,027/月 (最初の2ヶ月)');
    expect(jpy.campaignBodyOverride).toContain('トライアル利用済み');
    expect(jpy.campaignBodyOverride).toContain('¥2,027/月 (最初の2ヶ月)');

    const usdCampaign = { discountedPriceLabel: '$13/mo (first 2 months)' };
    const usd = resolveWebPaywallCopy(
      'account_modal',
      true,
      true,
      'USD',
      'bundle_monthly',
      usdCampaign,
    );
    expect(usd.trialUsedNotice).toContain('$13/mo (first 2 months)');
    expect(usd.trialUsedNotice).toContain('$59.99/month');
    expect(usd.ctaFootnote).toContain('$13/mo (first 2 months)');
    expect(usd.campaignBodyOverride).toContain('Trial already used');
  });

  it('mentions campaign after the free trial when trial is still available', () => {
    const campaign = { discountedPriceLabel: '¥2,027/月 (最初の2ヶ月)' };
    const jpy = resolveWebPaywallCopy(
      'account_modal',
      false,
      false,
      'JPY',
      'bundle_monthly',
      campaign,
    );
    expect(jpy.ctaLabel).toBe('7日間無料で始める');
    expect(jpy.ctaFootnote).toContain('7日後から¥2,027/月 (最初の2ヶ月)');
    expect(jpy.ctaFootnote).toContain('月額¥9,960');
    expect(jpy.campaignBodyOverride).toBeUndefined();
  });
});
