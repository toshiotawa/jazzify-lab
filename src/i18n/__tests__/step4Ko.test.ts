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

describe('Step 4 ko locale integration', () => {
  it('returns Korean landing copy when locale=ko while preserving English fallback for untranslated locales', () => {
    const ko = getLandingCopy(true, { locale: 'ko', inJapan: false });
    expect(ko.header.signup).toBe('가입하기');
    expect(ko.pricing.premiumNote).toContain('$19.99');
    expect(ko.seo.title).toContain('Jazzify');

    const itLocale = getLandingCopy(true, { locale: 'it', inJapan: false });
    expect(itLocale.header.signup).toBe('Registrati');
  });

  it('returns Korean auth SEO metadata when locale=ko', () => {
    expect(getAuthLandingSeo('signup', true, 'ko').title).toContain('가입');
    expect(getAuthLandingSeo('login', true, 'ko').title).toContain('로그인');
    expect(getAuthLandingSeo('signup', true, 'it').title).toMatch(/Registr/i);
  });

  it('returns Korean Tier 1 legal, help, opt-in, and paywall copy', () => {
    const termsKo = getTermsContent({ variant: 'web', locale: 'ko' });
    expect(termsKo.articles[0]?.paragraphs[0]).toMatch(/일본어|영어/i);
    expect(getTermsPageSeo('web', 'ko').title).toMatch(/이용약관/i);

    const privacyKo = getPrivacyPageCopy({ variant: 'ios', locale: 'ko' });
    expect(privacyKo.pageTitle).toMatch(/개인정보/i);
    expect(privacyKo.sections[0]?.paragraphs[0]).toMatch(/일본어|영어/i);
    expect(getPrivacyPageSeo('ios', 'ko').title).toMatch(/개인정보/i);

    const legalKo = getTokushohoPageCopy({ variant: 'web', locale: 'ko' });
    expect(legalKo.subtitle).toMatch(/일본어|영어|해석/i);
    expect(legalKo.entries.some((e) => e.label === '문의')).toBe(true);

    expect(buildAmazonSearchUrl('ko', 'USB-C 허브')).toContain('amazon.com/s');
    expect(getHelpIosMidiCopy('ko').pageTitle).toContain('MIDI');
    expect(getHelpMidiKeyboardChoiceCopy('ko').pageTitle).toContain('MIDI 키보드');

    expect(getMarketingEmailOptInCopy('ko').label).toMatch(/Jazzify/i);

    const paywallKo = resolveWebPaywallCopy('chapter_complete', true, false, 'USD', 'bundle_monthly', null, 'ko');
    expect(paywallKo.headline).toBe('Premium + 개인 코칭');
    expect(paywallKo.ctaLabel).toBe('7일 무료 체험 시작');
    expect(paywallKo.ctaFootnote).toContain('$39.99/월');
  });
});