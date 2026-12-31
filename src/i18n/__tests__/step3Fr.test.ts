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

describe('Step 3 fr locale integration', () => {
  it('returns French landing copy when locale=fr while preserving English fallback for untranslated locales', () => {
    const fr = getLandingCopy(true, { locale: 'fr', inJapan: false });
    expect(fr.header.signup).toBe('S’inscrire');
    expect(fr.pricing.premiumNote).toContain('$12.99');
    expect(fr.seo.title).toContain('Jazzify');

    const esLocale = getLandingCopy(true, { locale: 'es', inJapan: false });
    expect(esLocale.header.signup).toBe('Registrarse');
  });

  it('returns French auth SEO metadata when locale=fr', () => {
    expect(getAuthLandingSeo('signup', true, 'fr').title).toContain('Inscription');
    expect(getAuthLandingSeo('login', true, 'fr').title).toContain('Connexion');
    expect(getAuthLandingSeo('signup', true, 'es').title).toMatch(/Registr/i);
  });

  it('returns French Tier 1 legal, help, opt-in, and paywall copy', () => {
    const termsFr = getTermsContent({ variant: 'web', locale: 'fr' });
    expect(termsFr.articles[0]?.paragraphs[0]).toMatch(/japonaise|anglaise/i);
    expect(getTermsPageSeo('web', 'fr').title).toMatch(/Conditions|CGU/i);

    const privacyFr = getPrivacyPageCopy({ variant: 'ios', locale: 'fr' });
    expect(privacyFr.pageTitle).toMatch(/confidentialité/i);
    expect(privacyFr.sections[0]?.paragraphs[0]).toMatch(/japonaise|anglaise/i);
    expect(getPrivacyPageSeo('ios', 'fr').title).toMatch(/confidentialité/i);

    const legalFr = getTokushohoPageCopy({ variant: 'web', locale: 'fr' });
    expect(legalFr.subtitle).toMatch(/japonaise|anglaise/i);
    expect(legalFr.entries.some((e) => e.label === 'Contact')).toBe(true);

    expect(buildAmazonSearchUrl('fr', 'hub USB-C')).toContain('amazon.fr/s');
    expect(getHelpIosMidiCopy('fr').pageTitle).toContain('MIDI');
    expect(getHelpMidiKeyboardChoiceCopy('fr').pageTitle).toContain('clavier MIDI');

    expect(getMarketingEmailOptInCopy('fr').label).toMatch(/Jazzify/i);

    const paywallFr = resolveWebPaywallCopy('chapter_complete', true, false, 'USD', 'bundle_monthly', null, 'fr');
    expect(paywallFr.headline).toBe('Premium + Coaching personnel');
    expect(paywallFr.ctaLabel).toBe('Essayer 7 jours gratuitement');
    expect(paywallFr.ctaFootnote).toContain('$39.99/mois');
  });
});
