import React, { useState, useMemo } from 'react';
import { FaCheck } from 'react-icons/fa';

import { useAuthStore } from '@/stores/authStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';
import { isIOSWebView } from '@/utils/iosbridge';
import PaymentIssueBanner from '@/components/ui/PaymentIssueBanner';
import GameHeader from '@/components/ui/GameHeader';
import WebPaywallModal from '@/components/ui/WebPaywallModal';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { hasNonExpiredBillingProvider } from '@/utils/membershipDisplay';
import {
  resolveDisplayBillingCurrency,
  shouldUseStripePremiumWebCheckout,
  type BillingCurrency,
} from '@/utils/billingCurrency';
import {
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatAmountForCurrency,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import {
  FREE_TIER_PHRASE_DEFENSE_LABEL,
  PREMIUM_BENEFIT_FEATURES,
} from '@/utils/webPaywallCopy';

interface Props {
  mode?: 'checkout' | 'view';
}

interface PremiumPriceDisplay {
  monthly: string;
  monthlySuffix: string;
  yearlyNote: string;
  yearlyPerMonth: string;
}

const buildPremiumPriceDisplay = (
  isEnglishCopy: boolean,
  billingCurrency: BillingCurrency,
): PremiumPriceDisplay => {
  if (billingCurrency === 'USD') {
    return {
      monthly: formatUsdAmount(PREMIUM_PRICING_USD.monthly),
      monthlySuffix: isEnglishCopy ? '/ month' : '/ 月',
      yearlyNote: isEnglishCopy
        ? `${formatUsdAmount(PREMIUM_PRICING_USD.yearly)} / year`
        : `年額 ${formatUsdAmount(PREMIUM_PRICING_USD.yearly)}`,
      yearlyPerMonth: isEnglishCopy
        ? `${formatUsdAmount(PREMIUM_PRICING_USD.yearlyPerMonth)} / month billed yearly`
        : `月あたり ${formatUsdAmount(PREMIUM_PRICING_USD.yearlyPerMonth)}（年払い）`,
    };
  }
  return {
    monthly: formatAmountForCurrency(PREMIUM_PRICING_JPY.monthly, 'JPY'),
    monthlySuffix: isEnglishCopy ? '/ month (tax incl.)' : '/月（税込）',
    yearlyNote: isEnglishCopy
      ? `${formatAmountForCurrency(PREMIUM_PRICING_JPY.yearly, 'JPY')} / year (tax incl.)`
      : `年額 ${formatAmountForCurrency(PREMIUM_PRICING_JPY.yearly, 'JPY')}（税込）`,
    yearlyPerMonth: isEnglishCopy
      ? `¥${PREMIUM_PRICING_JPY.yearlyPerMonth.toLocaleString('en-US')} / month billed yearly`
      : `月あたり ¥${PREMIUM_PRICING_JPY.yearlyPerMonth.toLocaleString('ja-JP')}（年払い）`,
  };
};

const PricingTable: React.FC<Props> = ({ mode = 'checkout' }) => {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((state) => state.country);
  const [showPaywall, setShowPaywall] = useState(false);

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });

  const localeCode = isEnglishCopy ? 'en' : 'ja';
  const { billingPayload } = useBillingAwareMembership(localeCode);

  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? billingPayload?.billing_currency ?? null,
    isEnglishCopy,
  });

  const showAppleBillingNotice = hasNonExpiredBillingProvider(billingPayload, 'apple');
  const isIOS = isIOSWebView();

  const premiumPrices = useMemo(
    () => buildPremiumPriceDisplay(isEnglishCopy, billingCurrency),
    [isEnglishCopy, billingCurrency],
  );

  const freeFeatures = useMemo(
    () => [
      isEnglishCopy ? FREE_TIER_PHRASE_DEFENSE_LABEL.en : FREE_TIER_PHRASE_DEFENSE_LABEL.ja,
    ],
    [isEnglishCopy],
  );

  const premiumFeatures = useMemo(
    () => (isEnglishCopy ? [...PREMIUM_BENEFIT_FEATURES.en] : [...PREMIUM_BENEFIT_FEATURES.ja]),
    [isEnglishCopy],
  );

  if (isIOS) {
    return (
      <div className="w-full h-full flex items-center justify-center p-8">
        <div className="text-center text-gray-400">
          <p>
            {isEnglishCopy
              ? 'To view or cancel your subscription, go to Settings → Apple ID → Subscriptions.'
              : 'サブスクリプションの確認・解約は、設定 → Apple ID → サブスクリプションから行えます。'}
          </p>
        </div>
      </div>
    );
  }

  if (showAppleBillingNotice) {
    return (
      <div className="w-full h-full flex items-center justify-center p-8">
        <div className="text-center max-w-md">
          <div className="text-orange-400 text-lg font-bold mb-4">
            {isEnglishCopy ? 'Subscribed via iOS app' : 'iOS版で手続き済み'}
          </div>
          <p className="text-gray-400 mb-2">
            {isEnglishCopy
              ? 'Your subscription was purchased through the iOS app. Web billing is not available.'
              : 'iOS版でサブスクリプションの手続き済みのため、Web版での決済はご利用いただけません。'}
          </p>
          <p className="text-gray-500 text-sm">
            {isEnglishCopy
              ? 'To view or cancel your subscription, go to Settings → Apple ID → Subscriptions.'
              : 'サブスクリプションの確認・解約は、設定 → Apple ID → サブスクリプションから行えます。'}
          </p>
        </div>
      </div>
    );
  }

  const useStripeCheckout = shouldUseStripePremiumWebCheckout({
    country: profile?.country ?? null,
    geoCountry: geoCountry ?? null,
    billing_currency: profile?.billing_currency ?? null,
    preferred_locale: profile?.preferred_locale ?? null,
    isEnglishCopy,
    billingCurrency,
    isIOSWebView: isIOS,
  });

  const jpyProviderLabel =
    billingCurrency === 'JPY' && useStripeCheckout ? 'Stripe' : 'Lemon Squeezy';

  const billingDescription =
    billingCurrency === 'USD'
      ? isEnglishCopy
        ? useStripeCheckout
          ? `Eligible users get a 7-day free trial, then Premium is billed at ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/month or ${formatUsdAmount(PREMIUM_PRICING_USD.yearly)}/year via Stripe. Billing currency is USD.`
          : `Eligible users get a 7-day free trial, then Premium is billed at ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/month or ${formatUsdAmount(PREMIUM_PRICING_USD.yearly)}/year via Lemon Squeezy. Billing currency is USD.`
        : useStripeCheckout
          ? `初回は7日間の無料トライアルのあと、月額${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}または年額${formatUsdAmount(PREMIUM_PRICING_USD.yearly)}が Stripe 経由で課金されます。`
          : `初回は7日間の無料トライアルのあと、月額${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}または年額${formatUsdAmount(PREMIUM_PRICING_USD.yearly)}が Lemon Squeezy 経由で課金されます。`
      : isEnglishCopy
        ? `Eligible users get a 7-day free trial, then Premium is billed at ¥3,980/month or ¥34,800/year (tax included) via ${jpyProviderLabel}. Billing currency is JPY.`
        : `初回は7日間の無料トライアルのあと、月額3,980円（税込）または年額34,800円（税込）が ${jpyProviderLabel} 経由で課金されます。`;

  const handlePlanSelect = () => {
    if (!profile) {
      alert(isEnglishCopy ? 'You need to log in first.' : 'ログインが必要です');
      return;
    }

    if (profile.rank === 'free') {
      setShowPaywall(true);
      return;
    }

    window.location.href = '/main#account';
  };

  const pageTitle =
    mode === 'checkout'
      ? isEnglishCopy
        ? 'Choose your plan'
        : 'プランを選択'
      : isEnglishCopy
        ? 'Plan comparison'
        : 'プラン比較';

  const leadCopy = isEnglishCopy
    ? 'Free: Phrase Defense Block 1. Premium: Block 2 onward, Quests, and Training.'
    : 'フリーはフレーズディフェンスの第1ブロックまで。プレミアムで第2ブロック以降・クエスト・トレーニングが遊べます。';

  const renderFeatureList = (items: string[], accent: 'muted' | 'premium') => (
    <ul className="space-y-3 mt-6">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-sm">
          <FaCheck
            className={`mt-0.5 shrink-0 ${accent === 'premium' ? 'text-amber-400' : 'text-slate-500'}`}
            aria-hidden
          />
          <span className={accent === 'premium' ? 'text-slate-100' : 'text-slate-400'}>{item}</span>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto">
        <PaymentIssueBanner />
        <div className="w-full max-w-4xl mx-auto p-4 sm:p-8 pb-12">
          <div className="text-center mb-8 sm:mb-10">
            <span
              className="inline-block px-4 py-1 rounded-full text-xs font-medium mb-4 border border-amber-400/40 text-amber-100/95 tracking-wide"
              style={{ background: 'rgba(200,162,77,0.12)' }}
            >
              {isEnglishCopy ? 'Plans' : 'プラン'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mb-3 text-slate-50">{pageTitle}</h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-lg mx-auto">{leadCopy}</p>
          </div>

          <div className="flex flex-col-reverse sm:flex-row gap-5 sm:gap-6 items-stretch">
            <article className="flex-1 rounded-2xl border border-slate-700/80 bg-slate-900/40 p-6 sm:p-8 flex flex-col">
              <h3 className="text-lg font-semibold text-slate-200">
                {isEnglishCopy ? 'Free' : 'フリー'}
              </h3>
              <p className="mt-3 text-3xl font-bold text-white">
                {billingCurrency === 'USD' ? '$0' : '¥0'}
              </p>
              {renderFeatureList(freeFeatures, 'muted')}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="btn btn-outline btn-sm w-full mt-auto pt-6 opacity-60 rounded-full"
                  disabled
                >
                  {isEnglishCopy ? 'Current plan' : '現在のプラン'}
                </button>
              )}
            </article>

            <article
              className="flex-1 rounded-2xl border border-amber-500/45 p-6 sm:p-8 flex flex-col shadow-lg shadow-amber-900/20 relative"
              style={{ background: 'rgba(13,19,33,0.85)' }}
            >
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-xs font-semibold bg-primary-500 text-white">
                {isEnglishCopy ? 'Recommended' : 'おすすめ'}
              </span>
              <h3 className="text-lg font-semibold text-white">
                {isEnglishCopy ? 'Premium' : 'プレミアム'}
              </h3>
              <p className="mt-3 text-3xl font-bold text-white">
                {premiumPrices.monthly}
                <span className="text-sm font-normal text-slate-400 ml-1">
                  {premiumPrices.monthlySuffix}
                </span>
              </p>
              <p className="text-xs text-amber-200/90 mt-2">{premiumPrices.yearlyNote}</p>
              <p className="text-xs text-slate-400">{premiumPrices.yearlyPerMonth}</p>
              <p className="text-xs font-medium text-amber-300/95 mt-2">
                {isEnglishCopy ? '7-day free trial when eligible' : '初回7日間無料トライアル'}
              </p>
              {renderFeatureList(premiumFeatures, 'premium')}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="btn btn-primary w-full mt-auto pt-6 rounded-full font-semibold"
                  onClick={() => handlePlanSelect()}
                >
                  {isEnglishCopy ? 'Start Premium' : 'プレミアムを始める'}
                </button>
              )}
            </article>
          </div>

          <p className="text-xs text-slate-500 text-center mt-8 max-w-2xl mx-auto">
            {billingDescription}
          </p>

          {mode === 'view' && (
            <div className="text-center mt-8">
              <button
                type="button"
                className="btn btn-outline border-slate-500"
                onClick={() => {
                  window.history.back();
                }}
              >
                {isEnglishCopy ? 'Back' : '戻る'}
              </button>
            </div>
          )}
        </div>
      </div>

      <WebPaywallModal
        open={showPaywall}
        onClose={() => setShowPaywall(false)}
        isEnglishCopy={isEnglishCopy}
        source="pricing_table"
      />
    </div>
  );
};

export default PricingTable;