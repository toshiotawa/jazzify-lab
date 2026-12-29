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

describe('Step 4 es locale integration', () => {
  it('returns Spanish landing copy when locale=es while preserving English fallback for untranslated locales', () => {
    const es = getLandingCopy(true, { locale: 'es', inJapan: false });
    expect(es.header.signup).toBe('Registrarse');
    expect(es.pricing.premiumNote).toContain('$19.99');
    expect(es.seo.title).toContain('Jazzify');

    const itLocale = getLandingCopy(true, { locale: 'it', inJapan: false });
    expect(itLocale.header.signup).toBe('Registrati');
  });

  it('returns Spanish auth SEO metadata when locale=es', () => {
    expect(getAuthLandingSeo('signup', true, 'es').title).toContain('Registro');
    expect(getAuthLandingSeo('login', true, 'es').title).toContain('Iniciar sesión');
    expect(getAuthLandingSeo('signup', true, 'it').title).toContain('Registrazione');
  });

  it('returns Spanish Tier 1 legal, help, opt-in, and paywall copy', () => {
    const termsEs = getTermsContent({ variant: 'web', locale: 'es' });
    expect(termsEs.articles[0]?.paragraphs[0]).toMatch(/japonés|inglés/i);
    expect(getTermsPageSeo('web', 'es').title).toMatch(/Términos de servicio/i);

    const privacyEs = getPrivacyPageCopy({ variant: 'ios', locale: 'es' });
    expect(privacyEs.pageTitle).toMatch(/privacidad/i);
    expect(privacyEs.sections[0]?.paragraphs[0]).toMatch(/japonés|inglés/i);
    expect(getPrivacyPageSeo('ios', 'es').title).toMatch(/privacidad/i);

    const legalEs = getTokushohoPageCopy({ variant: 'web', locale: 'es' });
    expect(legalEs.subtitle).toMatch(/japonés|inglés/i);
    expect(legalEs.entries.some((e) => e.label === 'Contacto')).toBe(true);

    expect(buildAmazonSearchUrl('es', 'hub USB-C')).toContain('amazon.es/s');
    expect(getHelpIosMidiCopy('es').pageTitle).toContain('MIDI');
    expect(getHelpMidiKeyboardChoiceCopy('es').pageTitle).toContain('teclado MIDI');

    expect(getMarketingEmailOptInCopy('es').label).toMatch(/Jazzify/i);

    const paywallEs = resolveWebPaywallCopy('chapter_complete', true, false, 'USD', 'bundle_monthly', null, 'es');
    expect(paywallEs.headline).toBe('Premium + Coaching personal');
    expect(paywallEs.ctaLabel).toBe('Probar 7 días gratis');
    expect(paywallEs.ctaFootnote).toContain('$39.99/mes');
  });
});