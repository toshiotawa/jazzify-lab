import { describe, expect, it } from 'vitest';
import { getLandingCopy, resolveLandingInJapan } from '@/components/landing/landingCopy';

describe('landing coaching copy', () => {
  it('explains the fourteen-day plan and the separate Premium subscription in both languages', () => {
    const afterDomestic = Date.parse('2027-02-01T00:00:00+09:00');
    const afterOverseas = Date.parse('2027-02-01T00:00:00-08:00');
    const ja = getLandingCopy(false, { inJapan: true, nowMs: afterDomestic });
    const en = getLandingCopy(true, { inJapan: false, nowMs: afterOverseas });
    expect(ja.hero.titleLines.join('')).toBe('独学にも、コーチがいていい。');
    expect(ja.hero.subtitle).toEqual(['毎日のジャズコーチングで、今日の課題がわかる。あなたの楽器でゲームに挑戦。つまずいたら、メッセージで相談できます。']);
    expect(ja.solution.highlights[1]?.paragraphs.join(' ')).toContain('実際のゲーム');
    expect(en.hero.titleLines.join(' ')).toContain('Daily jazz coaching');
    expect(en.hero.subtitle.join(' ').toLowerCase()).toContain('your instrument');
    expect(en.solution.highlights[1]?.paragraphs.join(' ').toLowerCase()).toContain('playing the game');
    expect(ja.hero.videoAlt).toContain('サバイバル');
    expect(en.hero.videoAlt).toContain('Survival');
    expect(ja.modes.chordRunVideo?.heading).toContain('コードラン');
    expect(ja.courses.sixNoteScaleVideo?.heading).toContain('6音');
    expect(ja.pricing.coachingBundle.price).toBe('¥9,960');
    expect(en.pricing.coachingBundle.price).toBe('$59.99');
    expect(ja.pricing.notes.join(' ')).toContain('即時アップグレード');
    expect(en.pricing.notes.join(' ')).toContain('prorated');
    expect(ja.solution.highlights[2]?.paragraphs.join(' ')).toContain('サックス');
    expect(en.solution.highlights[2]?.paragraphs.join(' ')).toContain('saxophone');
    expect(ja.faq.items[0]?.answer.join(' ')).toContain('誤認識');
    expect(ja.faq.items[1]?.answer.join(' ')).toContain('オーディオインターフェース');
    expect(en.faq.items[0]?.answer.join(' ').toLowerCase()).toContain('unstable pitch');
    expect(en.faq.items[1]?.answer.join(' ').toLowerCase()).toContain('audio interface');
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
      expect(copy.faq.items[1]?.answer.join(' ')).toContain('ZOOM AMS-22');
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
    expect(enJapan.seo.description.toLowerCase()).toContain('instructor');
    expect(enJapan.solution.highlights[0]?.paragraphs.join(' ').toLowerCase()).toContain('instructor');
    expect(enOverseas.seo.description.toLowerCase()).not.toContain('instructor');
    expect(enOverseas.hero.subtitle.join(' ').toLowerCase()).not.toContain('instructor');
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