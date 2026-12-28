import { describe, expect, it } from 'vitest';
import { getLandingCopy } from '@/components/landing/landingCopy';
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

describe('Step 4 it locale integration', () => {
  it('returns Italian landing copy when locale=it', () => {
    const itLocale = getLandingCopy(true, { locale: 'it', inJapan: false });
    expect(itLocale.header.signup).toBe('Registrati');
    expect(itLocale.pricing.premiumNote).toContain('$24.99');
    expect(itLocale.seo.title).toContain('Jazzify');

    expect(getLandingCopy(true, { locale: 'en', inJapan: false }).header.signup).toBe('Sign up');
  });

  it('returns Italian auth SEO metadata when locale=it', () => {
    expect(getAuthLandingSeo('signup', true, 'it').title).toContain('Registrazione');
    expect(getAuthLandingSeo('login', true, 'it').title).toContain('Accedi');
    expect(getAuthLandingSeo('signup', true, 'en').title).toContain('Sign Up');
  });

  it('returns Italian Tier 1 legal, help, opt-in, and paywall copy', () => {
    const termsIt = getTermsContent({ variant: 'web', locale: 'it' });
    expect(termsIt.articles[0]?.paragraphs[0]).toMatch(/giapponese|inglese|japonais|anglais/i);
    expect(getTermsPageSeo('web', 'it').title).toMatch(/Termini/i);

    const privacyIt = getPrivacyPageCopy({ variant: 'ios', locale: 'it' });
    expect(privacyIt.pageTitle).toMatch(/privacy|confidentialité/i);
    expect(privacyIt.sections[0]?.paragraphs[0]).toMatch(/giapponese|inglese|japonais|anglais/i);
    expect(getPrivacyPageSeo('ios', 'it').title).toMatch(/privacy/i);

    const legalIt = getTokushohoPageCopy({ variant: 'web', locale: 'it' });
    expect(legalIt.subtitle).toMatch(/giapponese|inglese|japonais|anglais|interprétation/i);
    expect(legalIt.entries.some((e) => e.label === 'Contact' || e.label === 'Contatti')).toBe(true);

    expect(buildAmazonSearchUrl('it', 'hub USB-C')).toContain('amazon.it/s');
    expect(getHelpIosMidiCopy('it').pageTitle).toContain('MIDI');
    expect(getHelpMidiKeyboardChoiceCopy('it').pageTitle).toMatch(/MIDI|clavier|tastiera/i);

    expect(getMarketingEmailOptInCopy('it').label).toMatch(/Jazzify/i);

    const paywallIt = resolveWebPaywallCopy('chapter_complete', true, false, 'USD', 'bundle_monthly', null, 'it');
    expect(paywallIt.headline).toBe('Premium + Coaching personale');
    expect(paywallIt.ctaLabel).toBe('Prova 7 giorni gratis');
    expect(paywallIt.ctaFootnote).toContain('$59.99/mese');
  });
});