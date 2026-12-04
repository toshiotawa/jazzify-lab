import { describe, expect, it } from 'vitest';
import { buildMarketingEmail, type MarketingEmailKey } from '../../../netlify/functions/lib/marketingEmails';

const keys: MarketingEmailKey[] = ['day0', 'day1', 'day2', 'day3', 'day7', 'day10', 'day14', 'day21', 'day30', 'trial_start', 'paywall_nudge', 'dormant_14d', 'never_played_5d'];
describe('marketing emails', () => {
  it.each(keys)('provides safe, tracked guidance and unsubscribe in both languages for %s', (key) => {
    for (const locale of ['ja', 'en'] as const) {
      const { subject, html } = buildMarketingEmail(key, { locale, unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2', includeTrialCta: true, platform: 'ios' });
      expect(subject).toBeTruthy();
      expect(html).toContain('unsubscribe?uid=1&amp;token=2');
      expect(html).toContain(`utm_campaign=${key}`);
      expect(html).not.toMatch(/main quest|メインクエスト|bluesy licks|\/main\/lessons|\/sozai\//i);
    }
  });
});
