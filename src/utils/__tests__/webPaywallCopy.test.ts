import {
  BUNDLE_COACHING_FEATURES,
  PREMIUM_BENEFIT_FEATURES,
  resolveWebPaywallCopy,
} from '@/utils/webPaywallCopy';

const jaPremiumFeatures = [...PREMIUM_BENEFIT_FEATURES.ja];
const jaBundleFeatures = [...BUNDLE_COACHING_FEATURES.ja];

describe('resolveWebPaywallCopy', () => {
  it('omits free trial copy for standalone Premium monthly and yearly plans', () => {
    const monthly = resolveWebPaywallCopy('chapter_complete', false, false, 'JPY', 'monthly');
    expect(monthly.headline).toBe('プレミアムで続きをプレイ');
    expect(monthly.features).toEqual(jaPremiumFeatures);
    expect(monthly.ctaLabel).toBe('プレミアムを始める');
    expect(monthly.ctaFootnote).toBe('月額¥3,980（税込）。いつでも解約できます。');
    expect(monthly.trialUsedNotice).toBeUndefined();

    const yearly = resolveWebPaywallCopy('dashboard', false, false, 'JPY', 'yearly');
    expect(yearly.ctaLabel).toBe('プレミアムを始める');
    expect(yearly.ctaFootnote).toBe('年額¥34,800（税込）。いつでも解約できます。');
    expect(yearly.trialUsedNotice).toBeUndefined();

    const usdYearly = resolveWebPaywallCopy('lesson_list', true, false, 'USD', 'yearly');
    expect(usdYearly.ctaLabel).toBe('Start Premium');
    expect(usdYearly.ctaFootnote).toBe('Billed at $199/year. Cancel anytime.');
  });

  it('applies 7-day free trial copy only to bundle_monthly when trial is unused', () => {
    const jpyTrial = resolveWebPaywallCopy('account_modal', false, false, 'JPY', 'bundle_monthly');
    expect(jpyTrial.headline).toBe('プレミアム＋個別コーチングで最短上達');
    expect(jpyTrial.features).toEqual(jaBundleFeatures);
    expect(jpyTrial.ctaLabel).toBe('7日間無料で始める');
    expect(jpyTrial.ctaFootnote).toBe(
      '本日のお支払いはありません。7日後から月額¥13,780。いつでもキャンセルできます。',
    );
    expect(jpyTrial.trialUsedNotice).toBeUndefined();

    const usdTrial = resolveWebPaywallCopy('account_modal', true, false, 'USD', 'bundle_monthly');
    expect(usdTrial.ctaLabel).toBe('Start 7-day free trial');
    expect(usdTrial.ctaFootnote).toBe(
      'No charge today. $63.99/month after 7 days. Cancel anytime.',
    );
    expect(usdTrial.trialUsedNotice).toBeUndefined();
  });

  it('shows trial-used notice for bundle_monthly when trial was already used', () => {
    const jpyUsed = resolveWebPaywallCopy('account_modal', false, true, 'JPY', 'bundle_monthly');
    expect(jpyUsed.ctaLabel).toBe('プレミアム＋コーチングを始める');
    expect(jpyUsed.trialUsedNotice).toBe(
      '無料トライアルは利用済みです。購入時に月額¥13,780が請求されます。',
    );
    expect(jpyUsed.ctaFootnote).toBe('月額¥13,780（税込）。いつでも解約できます。');

    const usdUsed = resolveWebPaywallCopy('account_modal', true, true, 'USD', 'bundle_monthly');
    expect(usdUsed.ctaLabel).toBe('Start Premium + Coaching');
    expect(usdUsed.trialUsedNotice).toBe(
      'Your free trial has already been used. You will be charged $63.99/month at purchase.',
    );
  });
});
