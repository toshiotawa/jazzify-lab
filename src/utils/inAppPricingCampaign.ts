import { translate } from '@/i18n';
import { getIntlLocale, type AppLocale } from '@/i18n/locales';
import type { ActiveBillingCampaign } from '@/utils/billingCampaigns';
import { campaignDisplayTexts } from '@/utils/billingCampaigns';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import {
  getMarketingCampaignDisplayCopy,
  isMarketingCampaignActive,
  type MarketingCampaignAudience,
} from '@/utils/marketingCampaign';

interface BundleCampaignCardDisplay {
  limitedBadge: string;
  discountedPriceLabel: string;
  afterPromoNote: string;
  deadlineNote: string | null;
  detailCopy: string | null;
}

interface InAppPricingCampaignHero {
  eyebrow: string;
  title: string;
  signupDeadlineLabel: string;
  highlight: string;
}

const formatCampaignDeadline = (
  endsAt: string | null,
  locale: AppLocale,
): string | null => {
  if (endsAt == null || endsAt.length === 0) return null;
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(endMs)) return null;
  const formatted = new Date(endMs).toLocaleDateString(
    getIntlLocale(locale),
    { year: 'numeric', month: 'short', day: 'numeric' },
  );
  return translate(locale, 'billing', 'pricing.campaignEndsOn', { date: formatted });
};

/**
 * Build scannable campaign copy for the Premium + Coaching plan card.
 * Returns null when there is no campaign price label to show.
 */
export function buildBundleCampaignCardDisplay(
  campaign: ActiveBillingCampaign,
  isEnglishCopy: boolean,
  regularPricePhrase: string,
  signupDeadlineOverride: string | null = null,
  audienceLocale?: AppLocale,
): BundleCampaignCardDisplay | null {
  const resolvedLocale = resolveFallbackAppLocale(isEnglishCopy, audienceLocale);
  const texts = campaignDisplayTexts(campaign, isEnglishCopy, resolvedLocale);
  const discountedPriceLabel = texts.discountedPriceLabel.trim();
  if (discountedPriceLabel.length === 0) return null;

  const deadlineNote =
    signupDeadlineOverride != null && signupDeadlineOverride.trim().length > 0
      ? signupDeadlineOverride.trim()
      : formatCampaignDeadline(campaign.ends_at, resolvedLocale);
  const afterPromoNote = translate(resolvedLocale, 'billing', 'pricing.campaignThenRegular', {
    price: regularPricePhrase,
  });

  return {
    limitedBadge: translate(resolvedLocale, 'billing', 'pricing.campaignLimitedTime'),
    discountedPriceLabel,
    afterPromoNote,
    deadlineNote,
    detailCopy: texts.copy.trim().length > 0 ? texts.copy.trim() : null,
  };
}

export function resolveInAppPricingCampaignAudience(
  billingCurrency: 'JPY' | 'USD',
): MarketingCampaignAudience {
  return billingCurrency === 'USD' ? 'overseas' : 'domestic';
}

/**
 * Hero-level campaign branding for the in-app pricing page.
 * Uses the shared MARKETING_CAMPAIGN copy when that promo window is still open.
 */
export function buildInAppPricingCampaignHero(
  audience: MarketingCampaignAudience,
  isEnglishCopy: boolean,
  nowMs: number = Date.now(),
  locale?: AppLocale,
): InAppPricingCampaignHero | null {
  if (!isMarketingCampaignActive(audience, nowMs)) {
    return null;
  }
  const copy = getMarketingCampaignDisplayCopy(audience, isEnglishCopy, locale);
  return {
    eyebrow: copy.bannerEyebrow,
    title: copy.heroTitle,
    signupDeadlineLabel: copy.signupDeadlineLabel,
    highlight: copy.pricingHighlight,
  };
}
