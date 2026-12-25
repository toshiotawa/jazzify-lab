import { describe, expect, it } from 'vitest';
import { buildMarketingEmail, MARKETING_CHORD_RUN_BEGINNER_PATH, type MarketingEmailKey } from '../../../netlify/functions/lib/marketingEmails';

const keys: MarketingEmailKey[] = ['day0', 'day1', 'day2', 'day3', 'day7', 'day10', 'day14', 'day21', 'day30', 'trial_start', 'paywall_nudge', 'dormant_14d', 'never_played_5d'];
describe('marketing emails', () => {
  it.each(keys)('provides safe, tracked guidance and unsubscribe in both languages for %s', (key) => {
    for (const locale of ['ja', 'en'] as const) {
      const { subject, html } = buildMarketingEmail(key, { locale, unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2', includeTrialCta: true, platform: 'ios' });
      expect(subject).toBeTruthy();
      expect(html).toContain('unsubscribe?uid=1&amp;token=2');
      expect(html).toContain(`utm_campaign=${key}`);
      expect(html).toContain(locale === 'ja' ? '特定商取引法に基づく表記' : 'Specified Commercial Transactions Act');
      expect(html).toContain('/legal/tokushoho/ios');
      expect(html).not.toMatch(/main quest|メインクエスト|bluesy licks|\/main\/lessons|\/sozai\//i);
      if (key === 'day3') {
        expect(html).toContain(MARKETING_CHORD_RUN_BEGINNER_PATH);
        expect(html).not.toContain('/main/play/code-run');
      }
      if (key === 'paywall_nudge') {
        expect(html).not.toContain('/main/account');
        expect(html).toContain(locale === 'ja' ? '設定 → サブスクリプション' : 'Settings → Subscriptions');
      }
    }
  });

  it('keeps the web paywall on the account page and mentions a trial only when one is available', () => {
    const withTrial = buildMarketingEmail('paywall_nudge', {
      locale: 'ja',
      unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2',
      includeTrialCta: true,
      platform: 'web',
    });
    const withoutTrial = buildMarketingEmail('paywall_nudge', {
      locale: 'en',
      unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2',
      includeTrialCta: false,
      platform: 'web',
    });
    expect(withTrial.html).toContain('/main/account');
    expect(withTrial.html).toContain('/legal/tokushoho');
    expect(withTrial.html).not.toContain('/legal/tokushoho/ios');
    expect(withTrial.html).toContain('無料トライアル');
    expect(withoutTrial.html).toContain('/main/account');
    expect(withoutTrial.html).not.toContain('free trial');
  });

  it('sends German copy with de.jazzify.jp links for de locale', () => {
    const { subject, html } = buildMarketingEmail('day0', {
      locale: 'de',
      unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2',
      includeTrialCta: false,
      platform: 'web',
    });
    expect(subject).toBe('Erste Schritte mit Jazzify');
    expect(html).toContain('<html lang="de">');
    expect(html).toContain('https://de.jazzify.jp/main/courses');
    expect(html).toContain('In Jazzify öffnen');
  });

  it('sends French copy with fr.jazzify.jp links for fr locale', () => {
    const { subject, html } = buildMarketingEmail('day0', {
      locale: 'fr',
      unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2',
      includeTrialCta: false,
      platform: 'web',
    });
    expect(subject).toBe('Premiers pas avec Jazzify');
    expect(html).toContain('<html lang="fr">');
    expect(html).toContain('https://fr.jazzify.jp/main/courses');
    expect(html).toContain('Ouvrir dans Jazzify');
  });

  it('falls back to English copy while keeping target locale origin for untranslated locales', () => {
    const { subject, html } = buildMarketingEmail('day0', {
      locale: 'ko',
      unsubscribeUrl: 'https://jazzify.jp/unsubscribe?uid=1&token=2',
      includeTrialCta: false,
      platform: 'web',
    });
    expect(subject).toBe('Getting started with Jazzify');
    expect(html).toContain('<html lang="ko">');
    expect(html).toContain('https://ko.jazzify.jp/main/courses');
  });
});
