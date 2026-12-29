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
    expect(monthly.headline).toBe('続きをプレイ');
    expect(monthly.features).toEqual(jaPremiumFeatures);
    expect(monthly.ctaLabel).toBe('プランを見る');
    expect(monthly.ctaFootnote).toBe('月額¥2,980（税込）。いつでも解約できます。');
    expect(monthly.trialUsedNotice).toBeUndefined();

    const usdMonthly = resolveWebPaywallCopy('lesson_list', true, false, 'USD', 'monthly');
    expect(usdMonthly.ctaLabel).toBe('View plans');
    expect(usdMonthly.ctaFootnote).toBe('Billed at $19.99/month. Cancel anytime.');
  });

  it('applies 7-day free trial copy only to bundle_monthly when trial is unused', () => {
    const jpyTrial = resolveWebPaywallCopy('account_modal', false, false, 'JPY', 'bundle_monthly');
    expect(jpyTrial.headline).toBe('プレミアム＋個別コーチングで最短上達');
    expect(jpyTrial.features).toEqual(jaBundleFeatures);
    expect(jpyTrial.ctaLabel).toBe('7日間無料で始める');
    expect(jpyTrial.ctaFootnote).toBe(
      '本日のお支払いはありません。7日後から月額¥5,980。いつでもキャンセルできます。',
    );
    expect(jpyTrial.trialUsedNotice).toBeUndefined();

    const usdTrial = resolveWebPaywallCopy('account_modal', true, false, 'USD', 'bundle_monthly');
    expect(usdTrial.ctaLabel).toBe('Start 7-day free trial');
    expect(usdTrial.ctaFootnote).toBe(
      'No charge today. $39.99/month after 7 days. Cancel anytime.',
    );
    expect(usdTrial.trialUsedNotice).toBeUndefined();
  });

  it('shows trial-used notice for bundle_monthly when trial was already used', () => {
    const jpyUsed = resolveWebPaywallCopy('account_modal', false, true, 'JPY', 'bundle_monthly');
    expect(jpyUsed.ctaLabel).toBe('プレミアム＋コーチングを始める');
    expect(jpyUsed.trialUsedNotice).toBe(
      '無料トライアルは利用済みです。購入時に月額¥5,980が請求されます。',
    );
    expect(jpyUsed.ctaFootnote).toBe('月額¥5,980（税込）。いつでも解約できます。');

    const usdUsed = resolveWebPaywallCopy('account_modal', true, true, 'USD', 'bundle_monthly');
    expect(usdUsed.ctaLabel).toBe('Start Premium + Coaching');
    expect(usdUsed.trialUsedNotice).toBe(
      'Your free trial has already been used. You will be charged $39.99/month at purchase.',
    );
  });

  it('reflects campaign promo price when trial is used and a campaign applies', () => {
    const campaign = { discountedPriceLabel: '¥500/月 (初月)' };
    const jpy = resolveWebPaywallCopy(
      'account_modal',
      false,
      true,
      'JPY',
      'bundle_monthly',
      campaign,
    );
    expect(jpy.trialUsedNotice).toContain('¥500/月 (初月)');
    expect(jpy.trialUsedNotice).toContain('月額¥5,980');
    expect(jpy.trialUsedNotice).not.toMatch(/購入時に月額¥5,980が請求されます/);
    expect(jpy.ctaFootnote).toContain('¥500/月 (初月)');
    expect(jpy.campaignBodyOverride).toContain('トライアル利用済み');
    expect(jpy.campaignBodyOverride).toContain('¥500/月 (初月)');

    const usdCampaign = { discountedPriceLabel: '$4.99 (first month)' };
    const usd = resolveWebPaywallCopy(
      'account_modal',
      true,
      true,
      'USD',
      'bundle_monthly',
      usdCampaign,
    );
    expect(usd.trialUsedNotice).toContain('$4.99 (first month)');
    expect(usd.trialUsedNotice).toContain('$39.99/month');
    expect(usd.ctaFootnote).toContain('$4.99 (first month)');
    expect(usd.campaignBodyOverride).toContain('Trial already used');
  });

  it('mentions campaign after the free trial when trial is still available', () => {
    const campaign = { discountedPriceLabel: '¥500/月 (初月)' };
    const jpy = resolveWebPaywallCopy(
      'account_modal',
      false,
      false,
      'JPY',
      'bundle_monthly',
      campaign,
    );
    expect(jpy.ctaLabel).toBe('7日間無料で始める');
    expect(jpy.ctaFootnote).toContain('7日後から¥500/月 (初月)');
    expect(jpy.ctaFootnote).toContain('月額¥5,980');
    expect(jpy.campaignBodyOverride).toBeUndefined();
  });
});
