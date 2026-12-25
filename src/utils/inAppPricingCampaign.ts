import type { AppLocale } from '@/i18n/locales';
import type { ActiveBillingCampaign } from '@/utils/billingCampaigns';
import { campaignDisplayTexts } from '@/utils/billingCampaigns';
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
  isEnglishCopy: boolean,
): string | null => {
  if (endsAt == null || endsAt.length === 0) return null;
  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(endMs)) return null;
  const formatted = new Date(endMs).toLocaleDateString(
    isEnglishCopy ? 'en-US' : 'ja-JP',
    { year: 'numeric', month: 'short', day: 'numeric' },
  );
  return isEnglishCopy ? `Ends ${formatted}` : `${formatted}まで`;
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
  const texts = campaignDisplayTexts(campaign, isEnglishCopy, audienceLocale);
  const discountedPriceLabel = texts.discountedPriceLabel.trim();
  if (discountedPriceLabel.length === 0) return null;

  const deadlineNote =
    signupDeadlineOverride != null && signupDeadlineOverride.trim().length > 0
      ? signupDeadlineOverride.trim()
      : formatCampaignDeadline(campaign.ends_at, isEnglishCopy);
  const afterPromoNote = isEnglishCopy
    ? `Then ${regularPricePhrase}`
    : `その後は${regularPricePhrase}`;

  return {
    limitedBadge: isEnglishCopy ? 'Limited-time' : '期間限定',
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
): InAppPricingCampaignHero | null {
  if (!isMarketingCampaignActive(audience, nowMs)) {
    return null;
  }
  const copy = getMarketingCampaignDisplayCopy(audience, isEnglishCopy);
  return {
    eyebrow: copy.bannerEyebrow,
    title: copy.heroTitle,
    signupDeadlineLabel: copy.signupDeadlineLabel,
    highlight: copy.pricingHighlight,
  };
}
