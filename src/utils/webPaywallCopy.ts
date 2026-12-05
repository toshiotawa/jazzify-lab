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
}

export type WebPaywallSelectedPlan = 'bundle_monthly' | 'monthly' | 'yearly';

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
  if (selectedPlan === 'monthly') {
    if (currency === 'USD') {
      return isEnglishCopy
        ? `$${PREMIUM_PRICING_USD.monthly}/month`
        : `$${PREMIUM_PRICING_USD.monthly}/月`;
    }
    return isEnglishCopy
      ? `¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/month`
      : `月額¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('ja-JP')}`;
  }
  if (currency === 'USD') {
    return isEnglishCopy
      ? `$${PREMIUM_PRICING_USD.yearly}/year`
      : `$${PREMIUM_PRICING_USD.yearly}/年`;
  }
  return isEnglishCopy
    ? `¥${PREMIUM_PRICING_JPY.yearly.toLocaleString('en-US')}/year`
    : `年額¥${PREMIUM_PRICING_JPY.yearly.toLocaleString('ja-JP')}`;
};

const trialUsedNoticeFor = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
): string => {
  const price = planPricePhrase(currency, isEnglishCopy, selectedPlan);
  if (isEnglishCopy) {
    return `Your free trial has already been used. You will be charged ${price} at purchase.`;
  }
  return `無料トライアルは利用済みです。購入時に${price}が請求されます。`;
};

const trialCtaFootnoteFor = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
): string => {
  const price = planPricePhrase(currency, isEnglishCopy, selectedPlan);
  if (isEnglishCopy) {
    return `No charge today. ${price} after 7 days. Cancel anytime.`;
  }
  return `本日のお支払いはありません。7日後から${price}。いつでもキャンセルできます。`;
};

const paidCtaFootnoteFor = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
): string => {
  const price = planPricePhrase(currency, isEnglishCopy, selectedPlan);
  if (isEnglishCopy) {
    return `Billed at ${price}. Cancel anytime.`;
  }
  return `${price}（税込）。いつでも解約できます。`;
};

const COPY = {
  ja: {
    headline: 'ジャズの練習を、ここから先へ。',
    subheadline:
      'プレミアムで、フレーズディフェンス第2ブロック以降・クエスト・トレーニングを開放。',
    bundleHeadline: 'プレミアム＋個別コーチングで最短上達',
    bundleSubheadlineTrial:
      '同時申込なら初回7日間無料。Premium全機能と個別コーチングをまとめて始められます。',
    bundleSubheadlinePaid:
      'Premium全機能と個別コーチングをまとめて月額契約できます。',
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
      'Start both Premium and Personal Coaching with a 7-day free trial.',
    bundleSubheadlinePaid:
      'Bundle Premium and Personal Coaching into one monthly subscription.',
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
): WebPaywallResolvedCopy {
  const base = isEnglishCopy ? COPY.en : COPY.ja;

  if (selectedPlan === 'bundle_monthly') {
    return {
      headline: base.bundleHeadline,
      subheadline: trialUsed ? base.bundleSubheadlinePaid : base.bundleSubheadlineTrial,
      features: bundleFeatures(isEnglishCopy),
      ctaLabel: trialUsed ? base.ctaBundleSubscribe : base.ctaTrialGeneric,
      trialUsedNotice: trialUsed
        ? trialUsedNoticeFor(billingCurrency, isEnglishCopy, 'bundle_monthly')
        : undefined,
      ctaFootnote: trialUsed
        ? paidCtaFootnoteFor(billingCurrency, isEnglishCopy, 'bundle_monthly')
        : trialCtaFootnoteFor(billingCurrency, isEnglishCopy, 'bundle_monthly'),
    };
  }

  // Premium standalone plans (monthly / yearly) do not include a free trial on Web Stripe.
  const features = premiumFeatures(isEnglishCopy);
  const ctaFootnote = paidCtaFootnoteFor(billingCurrency, isEnglishCopy, selectedPlan);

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
