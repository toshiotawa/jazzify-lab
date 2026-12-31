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

describe('Step 4 zh-Hant locale integration', () => {
  it('returns Traditional Chinese landing copy when locale=zh-Hant while preserving English fallback for untranslated locales', () => {
    const zhHant = getLandingCopy(true, { locale: 'zh-Hant', inJapan: false });
    expect(zhHant.header.signup).toBe('免費註冊');
    expect(zhHant.pricing.premiumNote).toContain('$12.99');
    expect(zhHant.seo.title).toContain('Jazzify');

    const enLocale = getLandingCopy(true, { locale: 'en', inJapan: false });
    expect(enLocale.header.signup).toBe('Sign up');
  });

  it('returns Traditional Chinese auth SEO metadata when locale=zh-Hant', () => {
    expect(getAuthLandingSeo('signup', true, 'zh-Hant').title).toContain('註冊');
    expect(getAuthLandingSeo('login', true, 'zh-Hant').title).toContain('登入');
    expect(getAuthLandingSeo('signup', true, 'en').title).toContain('Sign Up');
  });

  it('returns Traditional Chinese Tier 1 legal, help, opt-in, and paywall copy', () => {
    const termsZhHant = getTermsContent({ variant: 'web', locale: 'zh-Hant' });
    expect(termsZhHant.articles[0]?.paragraphs[0]).toMatch(/日文或英文/);
    expect(getTermsPageSeo('web', 'zh-Hant').title).toMatch(/服務條款/);

    const privacyZhHant = getPrivacyPageCopy({ variant: 'ios', locale: 'zh-Hant' });
    expect(privacyZhHant.pageTitle).toMatch(/隱私/);
    expect(privacyZhHant.sections[0]?.paragraphs[0]).toMatch(/日文或英文/);
    expect(getPrivacyPageSeo('ios', 'zh-Hant').title).toMatch(/隱私/);

    const legalZhHant = getTokushohoPageCopy({ variant: 'web', locale: 'zh-Hant' });
    expect(legalZhHant.subtitle).toMatch(/日文或英文/);
    expect(legalZhHant.entries.some((e) => e.label === '聯絡')).toBe(true);

    expect(buildAmazonSearchUrl('zh-Hant', 'USB-C 集線器')).toContain('amazon.com/s');
    expect(getHelpIosMidiCopy('zh-Hant').pageTitle).toContain('MIDI');
    expect(getHelpMidiKeyboardChoiceCopy('zh-Hant').pageTitle).toContain('MIDI');

    expect(getMarketingEmailOptInCopy('zh-Hant').label).toMatch(/Jazzify/i);

    const paywallZhHant = resolveWebPaywallCopy(
      'chapter_complete',
      true,
      false,
      'USD',
      'bundle_monthly',
      null,
      'zh-Hant',
    );
    expect(paywallZhHant.headline).toBe('Premium + 個人教練');
    expect(paywallZhHant.ctaLabel).toBe('開始 7 天免費試用');
    expect(paywallZhHant.ctaFootnote).toContain('$39.99/月');
  });
});