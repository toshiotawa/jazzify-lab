import { describe, expect, it } from 'vitest';
import { SUPPORTED_LOCALES } from '@/i18n/locales';
import { getLandingCopy } from '@/components/landing/landingCopy';

describe('landing marketing campaign copy', () => {
  it('shows Coaching plan campaign near the top and in pricing while active', () => {
    const during = Date.parse('2027-01-10T12:00:00+09:00');
    const ja = getLandingCopy(false, { nowMs: during, campaignAudience: 'domestic' });
    const en = getLandingCopy(true, { nowMs: during, campaignAudience: 'overseas' });

    expect(ja.campaign).not.toBeNull();
    expect(ja.campaign?.title).toContain('コーチングプラン');
    expect(ja.campaign?.title).toContain('¥500');
    expect(ja.campaign?.title).toContain('初月は¥500');
    expect(en.campaign?.title).not.toContain('68円');
    expect(ja.campaign?.body).toContain('Webからの決済のみ');
    expect(ja.pricing.notes).toEqual([]);
    expect(ja.pricing.coachingBundle.price).toBe('¥500');
    expect(ja.pricing.coachingBundle.badge).toBe('期間限定キャンペーン');
    expect(ja.pricing.coachingBundle.highlights[0]?.text).toBe(
      '期限：2027年1月31日（日）23:59 JST',
    );
    expect(ja.pricing.lead).toContain('期間限定');
    expect(ja.pricing.premiumNote).toContain('¥2,980');
    expect(ja.community.communities).toEqual([]);
    expect(ja.community.body.join(' ')).not.toContain('Jazzify Global');
    expect(ja.community.cta).toContain('有料プラン');
    expect(ja.community.note).toContain('有料プラン');
    expect(ja.community.lead).toContain('有料プラン限定');
    expect(ja.pricing.coachingBundle.features.join(' ')).toContain('Discord');
    expect(ja.pricing.free.features.join(' ')).not.toContain('Discord');

    expect(en.campaign).not.toBeNull();
    expect(en.campaign?.title).toContain('Coaching plan');
    expect(en.campaign?.title).toContain('$4.99');
    expect(en.campaign?.body).toContain('Web checkout only');
    expect(en.pricing.notes).toEqual(['Prices are charged in US dollars (USD).']);
    expect(en.pricing.coachingBundle.price).toBe('$4.99');
    expect(en.pricing.coachingBundle.badge).toBe('Limited-time campaign');
    expect(en.pricing.coachingBundle.highlights[0]?.text).toBe(
      'Ends Jan 31, 2027 23:59 US Pacific',
    );
    expect(en.pricing.premiumNote).toContain('$19.99');
    expect(en.pricing.lead).toContain('Limited-time');
    expect(en.pricing.lead).toContain('Jan 31, 2027 23:59 US Pacific');
    expect(en.community.heading.toLowerCase()).toContain('practice');
    expect(en.community.communities).toEqual([]);
    expect(en.community.body.join(' ')).not.toContain('Jazzify Japan');
    expect(en.community.cta.toLowerCase()).toContain('paid plan');
    expect(en.community.note.toLowerCase()).toContain('premium');
    expect(en.community.lead.toLowerCase()).toContain('paid-plan');
    expect(en.pricing.coachingBundle.features.join(' ')).toContain('Discord');
    expect(en.pricing.free.features.join(' ')).not.toContain('Discord');
  });

  it('hides campaign copy after the regional deadline', () => {
    const afterDomestic = Date.parse('2027-02-01T00:00:00+09:00');
    const afterOverseas = Date.parse('2027-02-01T00:00:00-08:00');
    const ja = getLandingCopy(false, { nowMs: afterDomestic, campaignAudience: 'domestic' });
    const en = getLandingCopy(true, { nowMs: afterOverseas, campaignAudience: 'overseas' });
    expect(ja.campaign).toBeNull();
    expect(en.campaign).toBeNull();
    expect(ja.pricing.coachingBundle.price).toBe('¥5,980');
    expect(en.pricing.coachingBundle.price).toBe('$39.99');
  });

  it('localizes the campaign banner and pricing block for the 6 additional locales', () => {
    const during = Date.parse('2027-01-10T12:00:00+09:00');
    const expected = {
      de: { eyebrow: 'Zeitlich begrenzte Aktion', cta: 'Aktionspreise ansehen', start: 'Mit der Aktion starten' },
      fr: { eyebrow: 'Offre à durée limitée', cta: 'Voir les tarifs de l’offre', start: 'Profiter de l’offre' },
      ko: { eyebrow: '기간 한정 캠페인', cta: '캠페인 요금 보기', start: '캠페인으로 시작하기' },
      'zh-Hant': { eyebrow: '期間限定優惠', cta: '查看優惠價格', start: '以優惠方案開始' },
      it: { eyebrow: 'Promozione a tempo limitato', cta: 'Vedi i prezzi della promozione', start: 'Inizia con la promozione' },
      es: { eyebrow: 'Campaña por tiempo limitado', cta: 'Ver precios de la campaña', start: 'Empezar con la campaña' },
    } as const;
    const englishLeftovers = [
      'Limited-time',
      'Coaching plan:',
      'See campaign pricing',
      'Start campaign offer',
      'Web checkout only',
      'first month',
      'Then regular',
      'Ends Jan',
    ];
    for (const [locale, want] of Object.entries(expected)) {
      const copy = getLandingCopy(true, {
        nowMs: during,
        locale: locale as keyof typeof expected,
        campaignAudience: 'overseas',
      });
      expect(copy.campaign?.eyebrow).toBe(want.eyebrow);
      expect(copy.campaign?.cta).toBe(want.cta);
      expect(copy.campaign?.title).toContain('$4.99');
      expect(copy.pricing.coachingBundle.badge).toBe(want.eyebrow);
      expect(copy.pricing.coachingBundle.cta).toBe(want.start);
      expect(copy.pricing.coachingBundle.price).toBe('$4.99');
      const all = [
        copy.campaign?.eyebrow,
        copy.campaign?.title,
        copy.campaign?.body,
        copy.campaign?.cta,
        copy.pricing.lead,
        copy.pricing.coachingBundle.badge,
        copy.pricing.coachingBundle.priceSuffix,
        ...copy.pricing.coachingBundle.highlights.map((h) => h.text),
        copy.pricing.coachingBundle.cta,
      ].join('\n');
      for (const leftover of englishLeftovers) {
        expect(all, `${locale} still contains "${leftover}"`).not.toContain(leftover);
      }
      expect(all).not.toContain('{');
      expect(copy.campaign?.body).toContain('App Store');
    }
  });
});

describe('landing pricing by access country', () => {
  const nowMs = Date.parse('2027-01-10T12:00:00Z');

  it('uses JPY and JST in English from Japan, including the regular renewal price', () => {
    const { campaign, pricing } = getLandingCopy(true, { geoCountry: ' jp ', nowMs });
    expect(campaign?.title).toContain('Coaching plan');
    expect(campaign?.title).toContain('¥500');
    expect(campaign?.body).toContain('JST');
    expect(pricing.free.price).toBe('¥0');
    expect(pricing.coachingBundle.price).toBe('¥500');
    expect(pricing.coachingBundle.highlights[2]?.text).toContain('¥5,980/month');
    expect(pricing.coachingBundle.highlights[2]?.jpyAmount).toBe(5980);
    expect(pricing.premiumNote).toContain('¥2,980');
    expect(pricing.notes).toEqual([]);
  });

  it('uses USD and Pacific time in Japanese from overseas without promising tax inclusion', () => {
    const { campaign, pricing } = getLandingCopy(false, { geoCountry: 'US', nowMs });
    expect(campaign?.title).toContain('初月は$4.99');
    expect(campaign?.body).toContain('米国太平洋時間');
    expect(pricing.free.price).toBe('$0');
    expect(pricing.coachingBundle.price).toBe('$4.99');
    expect(pricing.coachingBundle.highlights[2]?.text).toContain('$39.99/月');
    expect(pricing.premiumNote).toContain('$19.99');
    expect(pricing.notes.join('')).toContain('USD');
    expect(JSON.stringify(pricing)).not.toMatch(/税込|¥/);
  });

  it('switches to regular prices at the local deadline, regardless of the UI language', () => {
    const between = Date.parse('2027-01-31T17:00:00Z');
    const jp = getLandingCopy(true, { geoCountry: 'JP', nowMs: between });
    const us = getLandingCopy(false, { geoCountry: 'US', nowMs: between });
    expect(jp.campaign).toBeNull();
    expect(jp.pricing.coachingBundle.price).toBe('¥5,980');
    expect(us.campaign?.title).toContain('$4.99');
  });

  it.each([null, undefined, '', 'invalid', 'ZZ', 'XX'])('avoids host-based price promises for %s', (geoCountry) => {
    const { campaign, pricing } = getLandingCopy(false, { geoCountry, inJapan: true, nowMs });
    expect(campaign).toBeNull();
    expect(JSON.stringify(pricing)).not.toMatch(/¥|\$|USD|税込/);
  });

  it.each([...SUPPORTED_LOCALES])('keeps regional prices consistent for %s', (locale) => {
    const { pricing, campaign } = getLandingCopy(locale !== 'ja', { locale, geoCountry: 'JP', nowMs });
    expect(pricing.premiumNote).toContain('¥2,980');
    expect(campaign?.body).toContain('JST');
    expect(JSON.stringify(pricing)).not.toMatch(/\$|USD/);
    const overseas = getLandingCopy(locale !== 'ja', { locale, geoCountry: 'US', nowMs });
    expect(overseas.pricing.premiumNote).toContain('$19.99');
    expect(JSON.stringify(overseas.pricing)).not.toContain('¥');
  });

  it('preserves explicit overrides even when geo is known', () => {
    const copy = getLandingCopy(true, { geoCountry: 'US', campaignAudience: 'domestic', nowMs });
    expect(copy.campaign?.title).toContain('¥500');
  });
});
