import { describe, expect, it } from 'vitest';
import { getLandingCopy, resolveLandingInJapan } from '@/components/landing/landingCopy';

describe('landing coaching copy', () => {
  it('keeps Japanese coaching and introduces lick practice in English', () => {
    const afterDomestic = Date.parse('2027-02-01T00:00:00+09:00');
    const afterOverseas = Date.parse('2027-02-01T00:00:00-08:00');
    const ja = getLandingCopy(false, { inJapan: true, nowMs: afterDomestic });
    const en = getLandingCopy(true, { inJapan: false, nowMs: afterOverseas });
    expect(ja.hero.titleLines.join('')).toBe('独学にも、コーチがいていい。');
    expect(ja.hero.subtitle).toEqual(['毎日のジャズレッスンで、今日の課題がわかる。あなたの楽器でゲームに挑戦。つまずいたら、メッセージで相談できます。']);
    expect(ja.solution.highlights[1]?.paragraphs.join(' ')).toContain('実際のゲーム');
    expect(en.hero.titleLines.join(' ')).toBe('Play your instrument. Get real-time feedback.');
    expect(en.hero.subtitle.join(' ')).toContain('MIDI keyboard');
    expect(en.hero.subtitle.join(' ')).toContain('your mic');
    expect(en.solution.highlights[1]?.paragraphs.join(' ').toLowerCase()).toContain('playing the game');
    expect(ja.hero.videoAlt).toContain('バトル');
    expect(en.hero.videoAlt).toContain('Battle');
    expect(ja.modes.chordRunVideo?.heading).toContain('コードラン');
    expect(ja.courses.sixNoteScaleVideo?.heading).toContain('6音');
    expect(ja.pricing.paidPlan.price).toBe('¥5,980');
    expect(en.pricing.paidPlan.price).toBe('$12.99');
    expect(ja.pricing.notes).toEqual([]);
    expect(en.pricing.notes).toEqual(['Prices are charged in US dollars (USD).']);
    expect(ja.solution.highlights[2]?.paragraphs.join(' ')).toContain('サックス');
    expect(en.solution.highlights[2]?.paragraphs.join(' ')).toContain('saxophone');
    expect(ja.faq.items[0]?.answer.join(' ')).toContain('誤認識');
    expect(ja.faq.items[1]?.answer.join(' ')).toContain('オーディオインターフェース');
    expect(en.faq.items[0]?.answer.join(' ').toLowerCase()).toContain('play it back');
    expect(en.faq.items[2]?.answer.join(' ').toLowerCase()).toContain('midi keyboard');
  });

  it('explains when headphones are needed and links to wired EarPods in each language', () => {
    const ja = getLandingCopy(false).instrumentInput.audio;
    const en = getLandingCopy(true).instrumentInput.audio;
    expect(ja.accessory?.note).toContain('イヤホンが必要');
    expect(en.accessory?.note).toContain('require headphones');
    expect(ja.accessory?.url).toMatch(/^https:\/\/www\.apple\.com\/jp\/shop\/product\/.+earpods/);
    expect(en.accessory?.url).toMatch(/^https:\/\/www\.apple\.com\/shop\/product\/.+earpods/);
    expect(ja.imageAlt).toContain('有線イヤホン');
    expect(en.imageAlt).toContain('wired');
  });

  it('shows the optional direct input setup in both languages', () => {
    for (const english of [false, true]) {
      const copy = getLandingCopy(english);
      const guide = copy.instrumentInput.audio.audioInterface;
      expect(guide?.url).toContain(english ? 'zoomcorp.com/en/us/' : 'zoomcorp.com/ja/jp/');
      expect(guide?.setup).toContain('AMS-22');
      expect(guide?.setup).toContain(english ? 'without external power' : '外部電源なし');
      expect(guide?.setup).toContain(english ? 'may need' : '給電が必要');
      expect(guide?.setup).toContain('DC 5V');
      expect(guide?.setup).toContain('MIC/GUITAR');
      expect(guide?.setup).toMatch(/LOOPBACK.*off/i);
      expect(guide?.setup).toContain('3.5 mm');
      if (!english) expect(copy.faq.items[1]?.answer.join(' ')).toContain('ZOOM AMS-22');
      expect(copy.instrumentInput.midi.audioInterface).toBeUndefined();
    }
  });

  it('promises an instructor only for Japan, in both languages', () => {
    const jaJapan = getLandingCopy(false, { inJapan: true });
    const jaOverseas = getLandingCopy(false, { inJapan: false });
    const enJapan = getLandingCopy(true, { inJapan: true });
    const enOverseas = getLandingCopy(true, { inJapan: false });
    expect(jaJapan.seo.description).toContain('講師');
    expect(jaJapan.hero.subtitle.join(' ')).not.toContain('講師');
    expect(jaOverseas.seo.description).not.toContain('講師');
    expect(jaOverseas.hero.subtitle.join(' ')).not.toContain('講師');
    expect(jaOverseas.solution.highlights[0]?.paragraphs.join(' ')).not.toContain('講師');
    expect(enJapan.seo.description).toBe(enOverseas.seo.description);
    expect(enJapan.seo.description).toContain('333 jazz licks');
    expect(enJapan.solution.highlights[0]?.paragraphs.join(' ').toLowerCase()).toContain('instructor');
    expect(enOverseas.seo.description.toLowerCase()).not.toContain('instructor');
    expect(enOverseas.hero.subtitle.join(' ').toLowerCase()).not.toContain('instructor');
  });

  it('never advertises lessons overseas or dollar prices in Japan, in every language', () => {
    const lesson = /レッスン|Lesson|Lektionen|Leçons|Lecciones|Lezioni|레슨|課程|\$39\.99|\$4\.99|14/;
    for (const locale of ['ja', 'en', 'de', 'fr', 'es', 'it', 'ko', 'zh-Hant'] as const) {
      const nowMs = Date.parse('2027-01-10T12:00:00+09:00');
      const overseas = getLandingCopy(locale !== 'ja', { locale, inJapan: false, nowMs });
      const sales = JSON.stringify([
        overseas.seo, overseas.hero, overseas.solution, overseas.pricing, overseas.finalCta, overseas.community,
      ]);
      expect(sales, locale).not.toMatch(lesson);
      expect(overseas.campaign, locale).toBeNull();
      expect(overseas.pricing.paidPlan.price, locale).toBe('$12.99');

      const japan = getLandingCopy(locale !== 'ja', { locale, inJapan: true, nowMs });
      expect(japan.pricing.paidPlan.price, locale).toBe(locale === 'ja' ? '¥500' : '¥5,980');
      expect(JSON.stringify([japan.pricing.paidPlan, japan.pricing.notes, japan.campaign]), locale).not.toContain('$');
    }
  });

  it('uses residence when known and the public host only as a fallback', () => {
    expect(resolveLandingInJapan('JP', 'en.jazzify.jp')).toBe(true);
    expect(resolveLandingInJapan('US', 'jazzify.jp')).toBe(false);
    expect(resolveLandingInJapan(null, 'jazzify.jp')).toBe(true);
    expect(resolveLandingInJapan(null, 'www.jazzify.jp')).toBe(true);
    expect(resolveLandingInJapan(null, 'en.jazzify.jp')).toBe(false);
    expect(resolveLandingInJapan('', 'localhost')).toBe(false);
  });
});
