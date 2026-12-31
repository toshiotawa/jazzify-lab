import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from '@/i18n/locales';
import { getLandingCopy } from '@/components/landing/landingCopy';

describe('landing marketing campaign copy', () => {
  it('shows the active campaign only on the Japanese LP', () => {
    const during = Date.parse('2027-01-10T12:00:00+09:00');
    const ja = getLandingCopy(false, { nowMs: during, inJapan: true });
    const en = getLandingCopy(true, { nowMs: during, inJapan: true });

    expect(ja.campaign).not.toBeNull();
    expect(ja.campaign?.title).toContain('レッスンプラン');
    expect(ja.campaign?.title).toContain('¥500');
    expect(ja.campaign?.title).toContain('初月は¥500');
    expect(ja.campaign?.body).toContain('Webからの決済のみ');
    expect(ja.pricing.notes).toEqual([]);
    expect(ja.pricing.paidPlan.price).toBe('¥500');
    expect(ja.pricing.paidPlan.badge).toBe('期間限定キャンペーン');
    expect(ja.pricing.paidPlan.highlights[0]?.text).toBe(
      '期限：2027年1月31日（日）23:59 JST',
    );
    expect(ja.pricing.lead).toContain('期間限定');
    expect(ja.community.communities).toEqual([]);
    expect(ja.community.body.join(' ')).not.toContain('Jazzify Global');
    expect(ja.community.cta).toContain('有料プラン');
    expect(ja.community.note).toContain('無料プラン');
    expect(ja.community.lead).toContain('有料プラン限定');
    expect(ja.pricing.paidPlan.features.join(' ')).toContain('Discord');
    expect(ja.pricing.free.features.join(' ')).not.toContain('Discord');

    expect(en.campaign).toBeNull();
    expect(en.pricing.paidPlan.price).toBe('¥5,980');
    expect(en.community.heading.toLowerCase()).toContain('practice');
    expect(en.community.communities).toEqual([]);
    expect(en.community.body.join(' ')).not.toContain('Jazzify Japan');
    expect(en.community.cta.toLowerCase()).toContain('paid plan');
    expect(en.community.lead.toLowerCase()).toContain('paid-plan');
    expect(en.pricing.paidPlan.features.join(' ')).toContain('Discord');
    expect(en.pricing.free.features.join(' ')).not.toContain('Discord');
  });

  it('hides campaign copy after the regional deadline', () => {
    const afterDomestic = Date.parse('2027-02-01T00:00:00+09:00');
    const ja = getLandingCopy(false, { nowMs: afterDomestic, inJapan: true });
    const en = getLandingCopy(true, { nowMs: afterDomestic, inJapan: true });
    expect(ja.campaign).toBeNull();
    expect(en.campaign).toBeNull();
    expect(ja.pricing.paidPlan.price).toBe('¥5,980');
    expect(en.pricing.paidPlan.price).toBe('¥5,980');
  });

  it('keeps regular pricing and no banner for every non-Japanese locale, including in Japan', () => {
    for (const locale of SUPPORTED_LOCALES) {
      if (locale === 'ja') continue;
      for (const inJapan of [true, false]) {
        const active = getLandingCopy(true, { locale, inJapan, nowMs: Date.parse('2027-01-10T00:00:00Z') });
        const expired = getLandingCopy(true, { locale, inJapan, nowMs: Date.parse('2027-02-02T00:00:00Z') });
        expect(active.campaign).toBeNull();
        expect(active.pricing).toEqual(expired.pricing);
        expect(active.pricing.paidPlan.price).toBe(inJapan ? '¥5,980' : '$12.99');
      }
    }
  });
});
