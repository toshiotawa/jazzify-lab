import type { PaywallSource } from '@/utils/analytics/paywallSource';
import type { BillingCurrency } from '@/utils/billingCurrency';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatUsdAmount,
} from '@/utils/premiumPricing';

interface WebPaywallResolvedCopy {
  headline: string;
  subheadline: string;
  features: readonly string[];
  ctaLabel: string;
  trialUsedNotice?: string;
  ctaFootnote?: string;
  /** Campaign body shown when trial is already used (avoids "7-day free then…" DB copy). */
  campaignBodyOverride?: string;
}

export type WebPaywallSelectedPlan = 'bundle_monthly' | 'monthly';

interface WebPaywallCampaignCopyContext {
  /** e.g. "¥2,027/月 (最初の2ヶ月)" or "$13/mo (first 2 months)" */
  discountedPriceLabel: string;
}

export const PREMIUM_BENEFIT_FEATURES = {
  ja: [
    'フレーズディフェンスの第2ブロック以降',
    'クエスト',
    'トレーニング',
  ],
  en: [
    'Phrase Defense from Block 2 on',
    'Quests',
    'Training',
  ],
} as const;

export const BUNDLE_COACHING_FEATURES = {
  ja: [
    'フレーズディフェンスの第2ブロック以降・クエスト・トレーニング',
    '14日間の個別練習プランとスライド教材',
    'コーチとの進捗共有・メッセージ',
  ],
  en: [
    'Phrase Defense from Block 2 on, Quests, and Training',
    '14-day personalized practice plan & slide lessons',
    'Progress review & messaging with your coach',
  ],
} as const;

export const FREE_TIER_PHRASE_DEFENSE_LABEL = {
  ja: 'フレーズディフェンスの第1ブロック',
  en: 'Phrase Defense Block 1',
} as const;

const planPricePhrase = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
): string => {
  if (selectedPlan === 'bundle_monthly') {
    if (currency === 'USD') {
      return isEnglishCopy
        ? `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/month`
        : `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/月`;
    }
    return isEnglishCopy
      ? `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/month`
      : `月額¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('ja-JP')}`;
  }
  if (currency === 'USD') {
    return isEnglishCopy
      ? `$${PREMIUM_PRICING_USD.monthly}/month`
      : `$${PREMIUM_PRICING_USD.monthly}/月`;
  }
  return isEnglishCopy
    ? `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/month`
    : `月額¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('ja-JP')}`;
};

const trialUsedNoticeFor = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
  campaign: WebPaywallCampaignCopyContext | null,
): string => {
  const regular = planPricePhrase(currency, isEnglishCopy, selectedPlan);
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';

  if (campaignLabel.length > 0 && selectedPlan === 'bundle_monthly') {
    if (isEnglishCopy) {
      return `Your free trial has already been used. The campaign rate (${campaignLabel}) applies for the promotional period starting today, then ${regular}.`;
    }
    return `無料トライアルは利用済みです。キャンペーン価格（${campaignLabel}）がプロモ期間中適用され、その後は${regular}です。`;
  }

  if (isEnglishCopy) {
    return `Your free trial has already been used. You will be charged ${regular} at purchase.`;
  }
  return `無料トライアルは利用済みです。購入時に${regular}が請求されます。`;
};

const trialCtaFootnoteFor = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
  campaign: WebPaywallCampaignCopyContext | null,
): string => {
  const regular = planPricePhrase(currency, isEnglishCopy, selectedPlan);
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';

  if (campaignLabel.length > 0 && selectedPlan === 'bundle_monthly') {
    if (isEnglishCopy) {
      return `No charge today. After 7 days, ${campaignLabel}, then ${regular}. Cancel anytime.`;
    }
    return `本日のお支払いはありません。7日後から${campaignLabel}、その後は${regular}。いつでもキャンセルできます。`;
  }

  if (isEnglishCopy) {
    return `No charge today. ${regular} after 7 days. Cancel anytime.`;
  }
  return `本日のお支払いはありません。7日後から${regular}。いつでもキャンセルできます。`;
};

const paidCtaFootnoteFor = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
  campaign: WebPaywallCampaignCopyContext | null,
): string => {
  const regular = planPricePhrase(currency, isEnglishCopy, selectedPlan);
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';

  if (campaignLabel.length > 0 && selectedPlan === 'bundle_monthly') {
    if (isEnglishCopy) {
      return `${campaignLabel} for the promo period, then ${regular}. Cancel anytime.`;
    }
    return `プロモ期間は${campaignLabel}、その後は${regular}（税込）。いつでも解約できます。`;
  }

  if (isEnglishCopy) {
    return `Billed at ${regular}. Cancel anytime.`;
  }
  return `${regular}（税込）。いつでも解約できます。`;
};

const campaignBodyOverrideFor = (
  isEnglishCopy: boolean,
  trialUsed: boolean,
  campaign: WebPaywallCampaignCopyContext | null,
  regularPrice: string,
): string | undefined => {
  const campaignLabel = campaign?.discountedPriceLabel.trim() ?? '';
  if (campaignLabel.length === 0) return undefined;
  if (!trialUsed) return undefined;

  if (isEnglishCopy) {
    return `Trial already used — ${campaignLabel} starts today for the promo period, then ${regularPrice}. For new Premium + Coaching (Monthly) sign-ups.`;
  }
  return `トライアル利用済みのため、本日からのお申し込みで${campaignLabel}がプロモ期間中適用され、その後は${regularPrice}です。プレミアム＋コーチング（月額）の新規申し込み向け。`;
};

const COPY = {
  ja: {
    headline: 'ジャズの練習を、ここから先へ。',
    subheadline:
      'プレミアムで、フレーズディフェンス第2ブロック以降・クエスト・トレーニングを開放。',
    bundleHeadline: 'プレミアム＋個別コーチングで最短上達',
    bundleSubheadlineTrial:
      'Free会員からの初回申込限定で7日間無料。Premium全機能と個別コーチングを1つの上位プランで始められます。',
    bundleSubheadlinePaid:
      'Premium全機能と個別コーチングを含む上位プランを月額でご利用いただけます。',
    unlockHeadline: 'プレミアムで続きをプレイ',
    unlockSubheadline:
      'フレーズディフェンス第2ブロック以降・クエスト・トレーニングが遊べます。',
    softLandingHeadline: 'このコースの続きを開放',
    softLandingSubheadline:
      '第1ブロックをクリアしました。プレミアムで残りのブロックもすべてプレイできます。',
    ctaTrialGeneric: '7日間無料で始める',
    ctaBundleSubscribe: 'プレミアム＋コーチングを始める',
    ctaSubscribeGeneric: 'プレミアムを始める',
    ctaSubscribeSoftLanding: 'コースの続きへ進む',
    codeRunHeadline: 'コードランの続きをプレイ',
    codeRunSubheadline: 'プレミアムで全ブロック・全ステージを開放できます。',
    phraseDefenseHeadline: 'フレーズディフェンスの続きをプレイ',
    phraseDefenseSubheadline: 'プレミアムで第2ブロック以降を開放できます。',
  },
  en: {
    headline: 'Take your jazz practice further.',
    subheadline:
      'Unlock Phrase Defense from Block 2, Quests, and Training with Premium.',
    bundleHeadline: 'Premium + Personal Coaching',
    bundleSubheadlineTrial:
      'Start the Premium + Coaching plan with a 7-day free trial (first-time signup from Free).',
    bundleSubheadlinePaid:
      'All Premium features plus Personal Coaching in one monthly plan.',
    unlockHeadline: 'Continue with Premium',
    unlockSubheadline:
      'Play Phrase Defense from Block 2, Quests, and Training.',
    softLandingHeadline: 'Unlock the rest of this course',
    softLandingSubheadline:
      'You cleared Block 1. Go Premium to play every remaining block.',
    ctaTrialGeneric: 'Start 7-day free trial',
    ctaBundleSubscribe: 'Start Premium + Coaching',
    ctaSubscribeGeneric: 'Start Premium',
    ctaSubscribeSoftLanding: 'Continue this course',
    codeRunHeadline: 'Continue Code Run',
    codeRunSubheadline: 'Unlock all blocks and stages with Premium.',
    phraseDefenseHeadline: 'Continue Phrase Defense',
    phraseDefenseSubheadline: 'Unlock from Block 2 on with Premium.',
  },
} as const;

const premiumFeatures = (isEnglishCopy: boolean): readonly string[] =>
  isEnglishCopy ? PREMIUM_BENEFIT_FEATURES.en : PREMIUM_BENEFIT_FEATURES.ja;

const bundleFeatures = (isEnglishCopy: boolean): readonly string[] =>
  isEnglishCopy ? BUNDLE_COACHING_FEATURES.en : BUNDLE_COACHING_FEATURES.ja;

export function resolveWebPaywallCopy(
  source: PaywallSource,
  isEnglishCopy: boolean,
  trialUsed: boolean,
  billingCurrency: BillingCurrency = 'JPY',
  selectedPlan: WebPaywallSelectedPlan = 'monthly',
  campaign: WebPaywallCampaignCopyContext | null = null,
): WebPaywallResolvedCopy {
  const base = isEnglishCopy ? COPY.en : COPY.ja;
  const campaignCtx =
    campaign != null && campaign.discountedPriceLabel.trim().length > 0 ? campaign : null;

  if (selectedPlan === 'bundle_monthly') {
    const regular = planPricePhrase(billingCurrency, isEnglishCopy, 'bundle_monthly');
    return {
      headline: base.bundleHeadline,
      subheadline: trialUsed ? base.bundleSubheadlinePaid : base.bundleSubheadlineTrial,
      features: bundleFeatures(isEnglishCopy),
      ctaLabel: trialUsed ? base.ctaBundleSubscribe : base.ctaTrialGeneric,
      trialUsedNotice: trialUsed
        ? trialUsedNoticeFor(billingCurrency, isEnglishCopy, 'bundle_monthly', campaignCtx)
        : undefined,
      ctaFootnote: trialUsed
        ? paidCtaFootnoteFor(billingCurrency, isEnglishCopy, 'bundle_monthly', campaignCtx)
        : trialCtaFootnoteFor(billingCurrency, isEnglishCopy, 'bundle_monthly', campaignCtx),
      campaignBodyOverride: campaignBodyOverrideFor(
        isEnglishCopy,
        trialUsed,
        campaignCtx,
        regular,
      ),
    };
  }

  // Premium standalone plans (monthly / yearly) do not include a free trial on Web Stripe.
  const features = premiumFeatures(isEnglishCopy);
  const ctaFootnote = paidCtaFootnoteFor(
    billingCurrency,
    isEnglishCopy,
    selectedPlan,
    null,
  );

  if (source === 'soft_landing') {
    return {
      headline: base.softLandingHeadline,
      subheadline: base.softLandingSubheadline,
      features,
      ctaLabel: base.ctaSubscribeSoftLanding,
      ctaFootnote,
    };
  }

  if (
    source === 'chapter_complete' ||
    source === 'resume_modal' ||
    source === 'main_quest'
  ) {
    return {
      headline: base.unlockHeadline,
      subheadline: base.unlockSubheadline,
      features,
      ctaLabel: base.ctaSubscribeGeneric,
      ctaFootnote,
    };
  }

  if (source === 'code_run') {
    return {
      headline: base.codeRunHeadline,
      subheadline: base.codeRunSubheadline,
      features,
      ctaLabel: base.ctaSubscribeGeneric,
      ctaFootnote,
    };
  }

  if (source === 'phrase_defense') {
    return {
      headline: base.phraseDefenseHeadline,
      subheadline: base.phraseDefenseSubheadline,
      features,
      ctaLabel: base.ctaSubscribeGeneric,
      ctaFootnote,
    };
  }

  return {
    headline: base.headline,
    subheadline: base.subheadline,
    features,
    ctaLabel: base.ctaSubscribeGeneric,
    ctaFootnote,
  };
}
