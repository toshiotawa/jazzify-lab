import type { ActiveBillingCampaign } from '@/utils/billingCampaigns';
import { campaignDisplayTexts } from '@/utils/billingCampaigns';

interface BundleCampaignCardDisplay {
  limitedBadge: string;
  discountedPriceLabel: string;
  afterPromoNote: string;
  deadlineNote: string | null;
  detailCopy: string | null;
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
): BundleCampaignCardDisplay | null {
  const texts = campaignDisplayTexts(campaign, isEnglishCopy);
  const discountedPriceLabel = texts.discountedPriceLabel.trim();
  if (discountedPriceLabel.length === 0) return null;

  const deadlineNote = formatCampaignDeadline(campaign.ends_at, isEnglishCopy);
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
