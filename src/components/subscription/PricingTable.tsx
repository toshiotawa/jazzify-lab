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
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
  shouldUseStripePremiumWebCheckout,
  type BillingCurrency,
} from '@/utils/billingCurrency';
import { UNSUPPORTED_WEB_CHECKOUT_REGION_COPY } from '@/utils/managedPaymentsCountries';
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
}

const buildPremiumPriceDisplay = (
  isEnglishCopy: boolean,
  billingCurrency: BillingCurrency,
): PremiumPriceDisplay => {
  if (billingCurrency === 'USD') {
    return {
      monthly: formatUsdAmount(PREMIUM_PRICING_USD.monthly),
      monthlySuffix: isEnglishCopy ? '/ month' : '/ 月',
    };
  }
  return {
    monthly: formatAmountForCurrency(PREMIUM_PRICING_JPY.monthly, 'JPY'),
    monthlySuffix: isEnglishCopy ? '/ month (tax incl.)' : '/月（税込）',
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
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);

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
          ? `Premium is billed at ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/month via Stripe. Billing currency is USD.`
          : `Premium is billed at ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/month via Lemon Squeezy. Billing currency is USD.`
        : useStripeCheckout
          ? `月額${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}が Stripe 経由で課金されます。`
          : `月額${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}が Lemon Squeezy 経由で課金されます。`
      : isEnglishCopy
        ? `Premium is billed at ¥3,980/month (tax included) via ${jpyProviderLabel}. Billing currency is JPY.`
        : `月額3,980円（税込）が ${jpyProviderLabel} 経由で課金されます。`;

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
              {renderFeatureList(premiumFeatures, 'premium')}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="btn btn-primary w-full mt-auto pt-6 rounded-full font-semibold disabled:opacity-50"
                  disabled={isTaxUnsupportedRegion}
                  onClick={() => handlePlanSelect()}
                >
                  {isTaxUnsupportedRegion
                    ? isEnglishCopy
                      ? 'Unavailable on Web in your region'
                      : 'お住まいの地域では Web 決済非対応'
                    : isEnglishCopy
                      ? 'Start Premium'
                      : 'プレミアムを始める'}
                </button>
              )}
            </article>
          </div>

          {isTaxUnsupportedRegion && (
            <div
              role="alert"
              className="mt-6 rounded-xl border border-amber-500/45 bg-amber-950/35 px-4 py-3 text-xs text-amber-100 max-w-2xl mx-auto text-center space-y-1"
            >
              <p className="font-semibold text-amber-200">
                {isEnglishCopy
                  ? `Web checkout unavailable (${effectiveBillingCountry ?? 'Unsupported region'})`
                  : `Web 決済対象外地域（${effectiveBillingCountry ?? '非対応地域'}）`}
              </p>
              <p>
                {isEnglishCopy
                  ? UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn
                  : UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa}
              </p>
            </div>
          )}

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