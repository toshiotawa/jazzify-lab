import type { PaywallSource } from '@/utils/analytics/paywallSource';
import type { BillingCurrency } from '@/utils/billingCurrency';
import { PREMIUM_PRICING_JPY, PREMIUM_PRICING_USD } from '@/utils/premiumPricing';

interface WebPaywallResolvedCopy {
  headline: string;
  subheadline: string;
  features: readonly string[];
  ctaLabel: string;
  trialUsedNotice?: string;
  ctaFootnote?: string;
}

type WebPaywallSelectedPlan = 'monthly' | 'yearly';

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

export const FREE_TIER_PHRASE_DEFENSE_LABEL = {
  ja: 'フレーズディフェンスの第1ブロック',
  en: 'Phrase Defense Block 1',
} as const;

const planPricePhrase = (
  currency: BillingCurrency,
  isEnglishCopy: boolean,
  selectedPlan: WebPaywallSelectedPlan,
): string => {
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

const COPY = {
  ja: {
    headline: 'ジャズの練習を、ここから先へ。',
    subheadline:
      'プレミアムで、フレーズディフェンス第2ブロック以降・クエスト・トレーニングを開放。',
    unlockHeadline: 'プレミアムで続きをプレイ',
    unlockSubheadlineTrial:
      '7日間無料で、フレーズディフェンス第2ブロック以降・クエスト・トレーニングが遊べます。',
    unlockSubheadlineSubscribe:
      'フレーズディフェンス第2ブロック以降・クエスト・トレーニングが遊べます。',
    softLandingHeadline: 'このコースの続きを開放',
    softLandingSubheadlineTrial:
      '第1ブロックをクリアしました。7日間無料で、残りのブロックもすべてプレイできます。',
    softLandingSubheadlineSubscribe:
      '第1ブロックをクリアしました。プレミアムで残りのブロックもすべてプレイできます。',
    ctaTrialGeneric: '7日間無料で始める',
    ctaTrialSoftLanding: '7日間無料ですべて開放する',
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
    unlockHeadline: 'Continue with Premium',
    unlockSubheadlineTrial:
      'Start a 7-day free trial to play Phrase Defense from Block 2, Quests, and Training.',
    unlockSubheadlineSubscribe:
      'Play Phrase Defense from Block 2, Quests, and Training.',
    softLandingHeadline: 'Unlock the rest of this course',
    softLandingSubheadlineTrial:
      'You cleared Block 1. Start a 7-day free trial to play every remaining block.',
    softLandingSubheadlineSubscribe:
      'You cleared Block 1. Go Premium to play every remaining block.',
    ctaTrialGeneric: 'Start 7-day free trial',
    ctaTrialSoftLanding: 'Unlock everything free for 7 days',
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

const unlockCopy = (
  base: (typeof COPY)['ja'] | (typeof COPY)['en'],
  trialUsed: boolean,
): Pick<WebPaywallResolvedCopy, 'headline' | 'subheadline'> => ({
  headline: base.unlockHeadline,
  subheadline: trialUsed ? base.unlockSubheadlineSubscribe : base.unlockSubheadlineTrial,
});

export function resolveWebPaywallCopy(
  source: PaywallSource,
  isEnglishCopy: boolean,
  trialUsed: boolean,
  billingCurrency: BillingCurrency = 'JPY',
  selectedPlan: WebPaywallSelectedPlan = 'yearly',
): WebPaywallResolvedCopy {
  const base = isEnglishCopy ? COPY.en : COPY.ja;
  const features = premiumFeatures(isEnglishCopy);
  const trialUsedNotice = trialUsed
    ? trialUsedNoticeFor(billingCurrency, isEnglishCopy, selectedPlan)
    : undefined;
  const trialCtaFootnote = trialUsed
    ? undefined
    : trialCtaFootnoteFor(billingCurrency, isEnglishCopy, selectedPlan);
  const ctaTrial = base.ctaTrialGeneric;
  const ctaSubscribe = base.ctaSubscribeGeneric;

  if (source === 'soft_landing') {
    return {
      headline: base.softLandingHeadline,
      subheadline: trialUsed
        ? base.softLandingSubheadlineSubscribe
        : base.softLandingSubheadlineTrial,
      features,
      ctaLabel: trialUsed ? base.ctaSubscribeSoftLanding : base.ctaTrialSoftLanding,
      trialUsedNotice,
      ctaFootnote: trialCtaFootnote,
    };
  }

  if (
    source === 'chapter_complete' ||
    source === 'resume_modal' ||
    source === 'main_quest'
  ) {
    const unlocked = unlockCopy(base, trialUsed);
    return {
      ...unlocked,
      features,
      ctaLabel: trialUsed ? ctaSubscribe : ctaTrial,
      trialUsedNotice,
      ctaFootnote: trialCtaFootnote,
    };
  }

  if (source === 'code_run') {
    return {
      headline: base.codeRunHeadline,
      subheadline: base.codeRunSubheadline,
      features,
      ctaLabel: trialUsed ? ctaSubscribe : ctaTrial,
      trialUsedNotice,
      ctaFootnote: trialCtaFootnote,
    };
  }

  if (source === 'phrase_defense') {
    return {
      headline: base.phraseDefenseHeadline,
      subheadline: base.phraseDefenseSubheadline,
      features,
      ctaLabel: trialUsed ? ctaSubscribe : ctaTrial,
      trialUsedNotice,
      ctaFootnote: trialCtaFootnote,
    };
  }

  return {
    headline: base.headline,
    subheadline: base.subheadline,
    features,
    ctaLabel: trialUsed ? ctaSubscribe : ctaTrial,
    trialUsedNotice,
    ctaFootnote: trialCtaFootnote,
  };
}