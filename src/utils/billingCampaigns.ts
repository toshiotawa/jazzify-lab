import type { BillingCurrency } from '@/utils/billingCurrency';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import {
  resolveLocalizedRecordField,
  type AppLocale,
  type LocalizedI18nMap,
} from '@/i18n/locales';

export type CampaignTargetPlan =
  | 'premium_monthly'
  | 'premium_yearly'
  | 'coaching_monthly'
  | 'bundle_monthly';

export type CampaignBillingCurrency = BillingCurrency | 'ANY';

export const CAMPAIGN_TARGET_PLANS: readonly CampaignTargetPlan[] = [
  'bundle_monthly',
  'premium_monthly',
  'coaching_monthly',
] as const;

export const CAMPAIGN_TARGET_PLAN_LABELS: Record<CampaignTargetPlan, string> = {
  bundle_monthly: 'Premium＋コーチング（月額）',
  premium_monthly: 'Premium 月額',
  premium_yearly: 'Premium 年額',
  coaching_monthly: 'コーチング単体（月額）',
};

export interface ActiveBillingCampaign {
  id: string;
  name: string;
  billing_currency: CampaignBillingCurrency;
  target_plans: CampaignTargetPlan[];
  starts_at: string;
  ends_at: string | null;
  priority: number;
  allow_with_trial: boolean;
  badge_text_ja: string;
  badge_text_en: string;
  copy_ja: string;
  copy_en: string;
  discounted_price_label_ja: string;
  discounted_price_label_en: string;
  i18n?: LocalizedI18nMap | null;
}

export interface BillingCampaignRecord extends ActiveBillingCampaign {
  stripe_coupon_id: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export type CampaignScheduleStatus = 'inactive' | 'scheduled' | 'active' | 'ended';

export const isCampaignTargetPlan = (value: unknown): value is CampaignTargetPlan =>
  value === 'premium_monthly' ||
  value === 'premium_yearly' ||
  value === 'coaching_monthly' ||
  value === 'bundle_monthly';

export const normalizeCampaignCurrency = (value: unknown): CampaignBillingCurrency => {
  if (value === 'JPY' || value === 'USD' || value === 'ANY') return value;
  return 'JPY';
};

export const resolveCampaignScheduleStatus = (
  campaign: Pick<BillingCampaignRecord, 'is_active' | 'starts_at' | 'ends_at'>,
  nowMs = Date.now(),
): CampaignScheduleStatus => {
  if (!campaign.is_active) return 'inactive';
  const startMs = Date.parse(campaign.starts_at);
  if (Number.isFinite(startMs) && startMs > nowMs) return 'scheduled';
  if (campaign.ends_at != null) {
    const endMs = Date.parse(campaign.ends_at);
    if (Number.isFinite(endMs) && endMs <= nowMs) return 'ended';
  }
  return 'active';
};

export const selectMatchingBillingCampaign = (
  campaigns: readonly ActiveBillingCampaign[],
  targetPlan: CampaignTargetPlan,
  currency: BillingCurrency,
  willApplyTrial: boolean,
  nowMs = Date.now(),
): ActiveBillingCampaign | null => {
  const matched = campaigns.filter((campaign) => {
    if (!campaign.target_plans.includes(targetPlan)) return false;
    if (campaign.billing_currency !== currency && campaign.billing_currency !== 'ANY') {
      return false;
    }
    if (willApplyTrial && !campaign.allow_with_trial) return false;

    const startMs = Date.parse(campaign.starts_at);
    if (Number.isFinite(startMs) && startMs > nowMs) return false;
    if (campaign.ends_at != null) {
      const endMs = Date.parse(campaign.ends_at);
      if (Number.isFinite(endMs) && endMs <= nowMs) return false;
    }
    return true;
  });

  if (matched.length === 0) return null;

  matched.sort((a, b) => {
    if (a.priority !== b.priority) return a.priority - b.priority;
    const aExact = a.billing_currency === currency ? 0 : 1;
    const bExact = b.billing_currency === currency ? 0 : 1;
    return aExact - bExact;
  });

  return matched[0] ?? null;
};

const resolveCampaignField = (
  campaign: ActiveBillingCampaign,
  field: 'badge_text' | 'copy' | 'discounted_price_label',
  jaValue: string,
  enValue: string,
  locale: AppLocale,
): string => resolveLocalizedRecordField(
  {
    [field]: locale === 'ja' ? jaValue : '',
    [`${field}_en`]: enValue,
    i18n: campaign.i18n,
  },
  field,
  locale,
).trim();

export const campaignDisplayTexts = (
  campaign: ActiveBillingCampaign,
  isEnglishCopy: boolean,
  locale?: AppLocale,
): { badge: string; copy: string; discountedPriceLabel: string } => {
  const resolvedLocale: AppLocale = resolveFallbackAppLocale(isEnglishCopy, locale);
  return {
    badge: resolveCampaignField(
      campaign,
      'badge_text',
      campaign.badge_text_ja,
      campaign.badge_text_en,
      resolvedLocale,
    ),
    copy: resolveCampaignField(
      campaign,
      'copy',
      campaign.copy_ja,
      campaign.copy_en,
      resolvedLocale,
    ),
    discountedPriceLabel: resolveCampaignField(
      campaign,
      'discounted_price_label',
      campaign.discounted_price_label_ja,
      campaign.discounted_price_label_en,
      resolvedLocale,
    ),
  };
};
