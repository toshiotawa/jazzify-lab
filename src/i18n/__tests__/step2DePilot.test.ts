import { describe, expect, it } from 'vitest';
import { getLandingCopy } from '@/components/landing/landingCopy';
import { resolveCoachingSlideImageCopy } from '@/utils/coachingSlideImage';
import { getAuthLandingSeo } from '@/components/auth/authSeo';
import { getTermsContent } from '@/components/legal/termsContent';
import { getTermsPageSeo } from '@/components/legal/termsSeo';
import { getPrivacyPageCopy } from '@/components/legal/privacyContent';
import { getPrivacyPageSeo } from '@/components/legal/privacySeo';
import { getTokushohoPageCopy } from '@/components/legal/tokushohoContent';
import {
  buildAmazonSearchUrl,
  getHelpIosMidiCopy,
  getHelpMidiKeyboardChoiceCopy,
} from '@/components/help/helpContent';
import { getMarketingEmailOptInCopy } from '@/utils/marketingEmailOptIn';
import { resolveWebPaywallCopy } from '@/utils/webPaywallCopy';

describe('Step 2 de pilot integration', () => {
  it('returns German landing copy when locale=de while preserving English fallback for other locales', () => {
    const de = getLandingCopy(true, { locale: 'de', inJapan: false });
    expect(de.header.signup).toBe('Registrieren');
    expect(de.pricing.monthly.price).toBe('$24.99');
    expect(de.seo.title).toContain('Jazzify');

    const fr = getLandingCopy(true, { locale: 'fr', inJapan: false });
    expect(fr.header.signup).toBe('Sign up');
  });

  it('keeps English slide images for all non-Japanese locales while localizing captions', () => {
    const block = {
      url: 'https://example.com/ja.png',
      url_en: 'https://example.com/en.png',
      caption: '日本語キャプション',
      caption_en: 'English caption',
      i18n: { de: { caption: 'Deutsche Bildunterschrift' } },
    };

    expect(resolveCoachingSlideImageCopy(block, false, 'ja')).toEqual({
      url: 'https://example.com/ja.png',
      caption: '日本語キャプション',
    });
    expect(resolveCoachingSlideImageCopy(block, true, 'de')).toEqual({
      url: 'https://example.com/en.png',
      caption: 'Deutsche Bildunterschrift',
    });
    expect(resolveCoachingSlideImageCopy(block, true, 'ko')).toEqual({
      url: 'https://example.com/en.png',
      caption: 'English caption',
    });
  });

  it('returns German auth SEO metadata when locale=de', () => {
    expect(getAuthLandingSeo('signup', true, 'de').title).toContain('Registrieren');
    expect(getAuthLandingSeo('login', true, 'de').title).toContain('Anmelden');
    expect(getAuthLandingSeo('signup', true, 'fr').title).toContain('Sign Up');
  });

  it('returns German Tier 1 legal, help, opt-in, and paywall copy with EN fallback for untranslated locales', () => {
    const termsDe = getTermsContent({ variant: 'web', locale: 'de' });
    expect(termsDe.articles[0]?.paragraphs[0]).toContain('japanische bzw. englische Originalfassung');
    expect(getTermsPageSeo('web', 'de').title).toContain('Nutzungsbedingungen');
    expect(getTermsPageSeo('web', 'fr').title).toContain('Terms of Service');

    const privacyDe = getPrivacyPageCopy({ variant: 'ios', locale: 'de' });
    expect(privacyDe.pageTitle).toContain('Datenschutzerklärung');
    expect(privacyDe.sections[0]?.paragraphs[0]).toContain('japanische bzw. englische Originalfassung');
    expect(getPrivacyPageSeo('ios', 'de').title).toContain('Datenschutzerklärung');

    const legalDe = getTokushohoPageCopy({ variant: 'web', locale: 'de' });
    expect(legalDe.subtitle).toContain('japanische bzw. englische Originalfassung');
    expect(legalDe.entries.some((e) => e.label === 'Kontakt')).toBe(true);

    expect(buildAmazonSearchUrl('de', 'USB-C Hub')).toContain('amazon.de/s');
    expect(buildAmazonSearchUrl('fr', 'USB-C Hub')).toContain('amazon.com/s');
    expect(getHelpIosMidiCopy('de').pageTitle).toContain('MIDI-Geräte');
    expect(getHelpMidiKeyboardChoiceCopy('de').pageTitle).toContain('MIDI-Keyboard');

    expect(getMarketingEmailOptInCopy('de').label).toContain('Jazzify-Anleitungen');
    expect(getMarketingEmailOptInCopy('fr').label).toContain('Get Jazzify guides');

    const paywallDe = resolveWebPaywallCopy('chapter_complete', true, false, 'USD', 'bundle_monthly', null, 'de');
    expect(paywallDe.headline).toBe('Premium + Persönliches Coaching');
    expect(paywallDe.ctaLabel).toBe('7 Tage kostenlos testen');
    expect(paywallDe.ctaFootnote).toContain('$59.99/Monat');
  });
});
