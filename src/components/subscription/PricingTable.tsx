import React, { useState, useMemo } from 'react';
import { FaCheck } from 'react-icons/fa';

import { useAuthStore } from '@/stores/authStore';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import {
  readCoachingCopyHostname,
  resolveCoachingCopyInJapan,
} from '@/utils/coachingRegionCopy';
import { useGeoStore } from '@/stores/geoStore';
import { isIOSWebView } from '@/utils/iosbridge';
import PaymentIssueBanner from '@/components/ui/PaymentIssueBanner';
import GameHeader from '@/components/ui/GameHeader';
import WebPaywallModal from '@/components/ui/WebPaywallModal';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import {
  hasNonExpiredBillingProvider,
  isPremiumForDisplay,
} from '@/utils/membershipDisplay';
import {
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
  shouldUseStripePremiumWebCheckout,
  type BillingCurrency,
} from '@/utils/billingCurrency';
import { UNSUPPORTED_WEB_CHECKOUT_REGION_COPY } from '@/utils/managedPaymentsCountries';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  COACHING_PRICING_JPY,
  COACHING_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatAmountForCurrency,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import {
  FREE_TIER_PHRASE_DEFENSE_LABEL,
  PREMIUM_BENEFIT_FEATURES,
  type WebPaywallSelectedPlan,
} from '@/utils/webPaywallCopy';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

interface Props {
  mode?: 'checkout' | 'view';
}

interface PlanPriceDisplay {
  monthly: string;
  monthlySuffix: string;
}

const buildPriceDisplay = (
  amountJpy: number,
  amountUsd: number,
  isEnglishCopy: boolean,
  billingCurrency: BillingCurrency,
): PlanPriceDisplay => {
  if (billingCurrency === 'USD') {
    return {
      monthly: formatUsdAmount(amountUsd),
      monthlySuffix: isEnglishCopy ? '/ month' : '/ 月',
    };
  }
  return {
    monthly: formatAmountForCurrency(amountJpy, 'JPY'),
    monthlySuffix: isEnglishCopy ? '/ month (tax incl.)' : '/月（税込）',
  };
};

const PricingTable: React.FC<Props> = ({ mode = 'checkout' }) => {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((state) => state.country);
  const [showPaywall, setShowPaywall] = useState(false);
  const [paywallDefaultSelection, setPaywallDefaultSelection] =
    useState<WebPaywallSelectedPlan>('monthly');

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

  const isAppleManagedBilling = hasNonExpiredBillingProvider(billingPayload, 'apple');
  const isApplePaymentRetry =
    isAppleManagedBilling && billingPayload?.entitlement_state === 'payment_issue_no_access';
  const isIOS = isIOSWebView();
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);

  const premiumPrices = useMemo(
    () =>
      buildPriceDisplay(
        PREMIUM_PRICING_JPY.monthly,
        PREMIUM_PRICING_USD.monthly,
        isEnglishCopy,
        billingCurrency,
      ),
    [isEnglishCopy, billingCurrency],
  );

  const bundlePrices = useMemo(
    () =>
      buildPriceDisplay(
        BUNDLE_PRICING_JPY.monthly,
        BUNDLE_PRICING_USD.monthly,
        isEnglishCopy,
        billingCurrency,
      ),
    [isEnglishCopy, billingCurrency],
  );

  const freeFeatures = useMemo(
    () => [
      isEnglishCopy ? FREE_TIER_PHRASE_DEFENSE_LABEL.en : FREE_TIER_PHRASE_DEFENSE_LABEL.ja,
      isEnglishCopy
        ? 'Coaching preview & sample lessons'
        : 'コーチング体験版・サンプル教材',
    ],
    [isEnglishCopy],
  );

  const premiumFeatures = useMemo(
    () => (isEnglishCopy ? [...PREMIUM_BENEFIT_FEATURES.en] : [...PREMIUM_BENEFIT_FEATURES.ja]),
    [isEnglishCopy],
  );

  // 講師とのメッセージ相談は日本向けのみ。海外向けは LP と同様に AI 表記に揃える。
  const coachingInJapan = resolveCoachingCopyInJapan(
    profile?.country,
    geoCountry,
    readCoachingCopyHostname(),
  );

  const bundleFeatures = useMemo(
    () =>
      isEnglishCopy
        ? [
            'Everything in Premium',
            'Personalized practice plan',
            coachingInJapan ? 'AI & instructor messaging' : 'AI practice messaging',
            'All coaching slide lessons',
          ]
        : [
            'プレミアムの全機能',
            '自分専用の練習プラン作成',
            coachingInJapan ? 'AI・講師とのメッセージ相談' : 'AIとのメッセージ相談',
            'コーチング全スライド教材',
          ],
    [isEnglishCopy, coachingInJapan],
  );

  if (isIOS) {
    return (
      <div className="w-full h-full flex items-center justify-center p-8">
        <div className="text-center text-gray-400">
          <p>
            {isEnglishCopy
              ? 'To manage or upgrade your subscription, use the iOS app or go to Settings → Apple ID → Subscriptions.'
              : 'サブスクリプションの確認・変更・解約は、iOS アプリ内または設定 → Apple ID → サブスクリプションから行えます。'}
          </p>
        </div>
      </div>
    );
  }

  if (isAppleManagedBilling) {
    return (
      <div className="w-full h-full flex items-center justify-center p-8">
        <div className="text-center max-w-md space-y-3">
          <div className="text-orange-400 text-lg font-bold">
            {isApplePaymentRetry
              ? isEnglishCopy
                ? 'App Store payment retry in progress'
                : 'App Store でお支払い再試行中'
              : isEnglishCopy
                ? 'Subscribed via iOS app'
                : 'iOS版アプリでサブスクリプション契約中'}
          </div>
          <p className="text-gray-300 text-sm leading-relaxed">
            {isApplePaymentRetry
              ? isEnglishCopy
                ? 'Your App Store subscription is currently retrying payment, so Web checkout is unavailable. Please review or update your payment method in Settings → Apple ID → Subscriptions.'
                : 'iOS版アプリ（App Store）でのお支払い再試行中のため、Web からは新規契約できません。端末の 設定 → Apple ID → サブスクリプション からお支払い方法を確認・更新してください。'
              : isEnglishCopy
                ? 'Your subscription is active through the iOS app. Please manage or upgrade to Premium + Coaching inside the iOS app, or via Settings → Apple ID → Subscriptions.'
                : 'iOS版アプリでサブスクリプション契約中のため、上位プラン（プレミアム＋コーチング）への変更や管理は iOS アプリ内、または端末の 設定 → Apple ID → サブスクリプション から行ってください。'}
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

  const hasActiveCoachingSub =
    (billingPayload?.coaching_subscription != null &&
      billingPayload.coaching_subscription.entitlement_state !== 'expired') ||
    profile?.rank === 'coaching';
  const isPaidPremiumOnly =
    !hasActiveCoachingSub && isPremiumForDisplay(profile?.rank, billingPayload);
  const canStartCoachingAddon = billingPayload?.can_start_coaching === true;
  const trialUsed =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    billingPayload?.trial_used === true;
  const canCheckoutCoaching = coachingCheckoutFlagEnabled || profile?.isAdmin === true;
  const canCheckoutBundle =
    useStripeCheckout &&
    !isIOS &&
    billingPayload?.coaching_subscription == null &&
    canCheckoutCoaching;

  const jpyProviderLabel =
    billingCurrency === 'JPY' && useStripeCheckout ? 'Stripe' : 'Lemon Squeezy';

  const billingDescription =
    billingCurrency === 'USD'
      ? isEnglishCopy
        ? useStripeCheckout
          ? `Premium is ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/month and Premium + Coaching is ${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/month via Stripe (USD). The 7-day free trial is only for first-time Premium + Coaching bundle signups from a Free account (existing Premium members adding coaching and accounts that have used a trial are excluded).`
          : `Premium is ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/month via Lemon Squeezy (USD).`
        : useStripeCheckout
          ? `プレミアムは月額${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}、プレミアム＋コーチングは月額${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}（Stripe・USD）。7日間無料トライアルは、Free会員からの「プレミアム＋コーチング」初回同時申込限定です（既存プレミアム会員の追加申込・過去に無料体験を利用済みの場合は対象外）。`
          : `プレミアムは月額${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}が Lemon Squeezy 経由で課金されます。`
      : isEnglishCopy
        ? `Premium is ¥3,980/month (tax incl.) and Premium + Coaching is ¥9,960/month (tax incl.) via ${jpyProviderLabel}. The 7-day free trial is only for first-time Premium + Coaching bundle signups from a Free account (existing Premium members adding coaching and accounts that have used a trial are excluded).`
        : `プレミアムは月額3,980円（税込）、プレミアム＋コーチングは月額9,960円（税込）が ${jpyProviderLabel} 経由で課金されます。7日間無料トライアルは、Free会員からの「プレミアム＋コーチング」初回同時申込限定です（既存プレミアム会員の追加申込・過去に無料体験を利用済みの場合は対象外）。`;

  const openPaywall = (selection: WebPaywallSelectedPlan): void => {
    if (!profile) {
      alert(isEnglishCopy ? 'You need to log in first.' : 'ログインが必要です');
      return;
    }
    setPaywallDefaultSelection(selection);
    setShowPaywall(true);
  };

  const handlePremiumSelect = (): void => {
    if (!profile) {
      alert(isEnglishCopy ? 'You need to log in first.' : 'ログインが必要です');
      return;
    }
    if (profile.rank === 'free' && !isPaidPremiumOnly && !hasActiveCoachingSub) {
      openPaywall('monthly');
      return;
    }
    window.location.href = '/main#account';
  };

  const handleBundleSelect = (): void => {
    if (!profile) {
      alert(isEnglishCopy ? 'You need to log in first.' : 'ログインが必要です');
      return;
    }
    if (hasActiveCoachingSub) {
      window.location.href = '/main#account';
      return;
    }
    if (isPaidPremiumOnly) {
      if (canStartCoachingAddon && canCheckoutCoaching) {
        window.location.href = '/main/coaching-info';
      } else {
        window.location.href = '/main/coaching';
      }
      return;
    }
    if (canCheckoutBundle) {
      openPaywall('bundle_monthly');
      return;
    }
    window.location.href = '/main/coaching';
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
    ? 'Start free, unlock every game with Premium, or add personalized coaching with Premium + Coaching.'
    : 'フリーはフレーズディフェンスの第1ブロックまで。プレミアムで全ゲーム解放、プレミアム＋コーチングで専属の練習プランと教材が使えます。';

  const renderFeatureList = (items: string[], accent: 'muted' | 'premium' | 'bundle') => (
    <ul className="space-y-3 mt-6 mb-6">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-sm">
          <FaCheck
            className={`mt-0.5 shrink-0 ${
              accent === 'bundle'
                ? 'text-emerald-400'
                : accent === 'premium'
                  ? 'text-amber-400'
                  : 'text-slate-500'
            }`}
            aria-hidden
          />
          <span
            className={
              accent === 'muted' ? 'text-slate-400' : 'text-slate-100'
            }
          >
            {item}
          </span>
        </li>
      ))}
    </ul>
  );

  const bundlePriceDetail = canStartCoachingAddon
    ? billingCurrency === 'USD'
      ? isEnglishCopy
        ? `Keep your Premium plan & upgrade for +${formatUsdAmount(COACHING_PRICING_USD.monthly)}/month`
        : `現在のプレミアムを維持して +${formatUsdAmount(COACHING_PRICING_USD.monthly)}/月 でアップグレード可能`
      : isEnglishCopy
        ? `Keep your Premium plan & upgrade for +${formatAmountForCurrency(COACHING_PRICING_JPY.monthly, 'JPY')}/month`
        : `現在のプレミアムを維持して +${formatAmountForCurrency(COACHING_PRICING_JPY.monthly, 'JPY')}/月 でアップグレード可能`
    : billingCurrency === 'USD'
      ? isEnglishCopy
        ? `Premium ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)} + Coaching ${formatUsdAmount(COACHING_PRICING_USD.monthly)}`
        : `プレミアム ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)} ＋ コーチング ${formatUsdAmount(COACHING_PRICING_USD.monthly)}`
      : isEnglishCopy
        ? `Premium ${formatAmountForCurrency(PREMIUM_PRICING_JPY.monthly, 'JPY')} + Coaching ${formatAmountForCurrency(COACHING_PRICING_JPY.monthly, 'JPY')}`
        : `プレミアム ${formatAmountForCurrency(PREMIUM_PRICING_JPY.monthly, 'JPY')} ＋ コーチング ${formatAmountForCurrency(COACHING_PRICING_JPY.monthly, 'JPY')}`;

  return (
    <div className="w-full h-full flex flex-col overflow-hidden bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto">
        <PaymentIssueBanner />
        <div className="w-full max-w-6xl mx-auto p-4 sm:p-8 pb-12">
          <div className="text-center mb-8 sm:mb-10">
            <span
              className="inline-block px-4 py-1 rounded-full text-xs font-medium mb-4 border border-amber-400/40 text-amber-100/95 tracking-wide"
              style={{ background: 'rgba(200,162,77,0.12)' }}
            >
              {isEnglishCopy ? 'Plans' : 'プラン'}
            </span>
            <h2 className="text-2xl sm:text-3xl font-bold mb-3 text-slate-50">{pageTitle}</h2>
            <p className="text-sm sm:text-base text-slate-300 max-w-2xl mx-auto">{leadCopy}</p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6 items-stretch">
            <article className="rounded-2xl border border-slate-700/80 bg-slate-900/40 p-6 sm:p-7 flex flex-col">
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
                  className="btn btn-outline btn-sm w-full mt-auto opacity-60 rounded-full"
                  disabled
                >
                  {!hasActiveCoachingSub && !isPaidPremiumOnly
                    ? isEnglishCopy
                      ? 'Current plan'
                      : '現在のプラン'
                    : isEnglishCopy
                      ? 'Included'
                      : '利用可能'}
                </button>
              )}
            </article>

            <article
              className="rounded-2xl border border-amber-500/45 p-6 sm:p-7 flex flex-col shadow-lg shadow-amber-900/20 relative"
              style={{ background: 'rgba(13,19,33,0.85)' }}
            >
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-xs font-semibold bg-primary-500 text-white whitespace-nowrap">
                {isEnglishCopy ? 'Standard' : 'スタンダード'}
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
                  className="btn btn-primary w-full mt-auto rounded-full font-semibold disabled:opacity-50"
                  disabled={
                    isPaidPremiumOnly ||
                    hasActiveCoachingSub ||
                    isTaxUnsupportedRegion
                  }
                  onClick={handlePremiumSelect}
                >
                  {isPaidPremiumOnly
                    ? isEnglishCopy
                      ? 'Current plan'
                      : '現在のプラン'
                    : hasActiveCoachingSub
                      ? isEnglishCopy
                        ? 'Included in your plan'
                        : '上位プランに含まれます'
                      : isTaxUnsupportedRegion
                        ? isEnglishCopy
                          ? 'Unavailable on Web in your region'
                          : 'お住まいの地域では Web 決済非対応'
                        : isEnglishCopy
                          ? 'Start Premium'
                          : 'プレミアムを始める'}
                </button>
              )}
            </article>

            <article
              className="rounded-2xl border border-emerald-500/55 p-6 sm:p-7 flex flex-col shadow-lg shadow-emerald-950/30 relative"
              style={{ background: 'rgba(9,25,28,0.88)' }}
            >
              <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full text-xs font-semibold bg-emerald-600 text-white whitespace-nowrap">
                {!hasActiveCoachingSub && !isPaidPremiumOnly && !trialUsed
                  ? isEnglishCopy
                    ? '7-day free trial'
                    : '7日間無料トライアル'
                  : isEnglishCopy
                    ? 'Top plan'
                    : '上位プラン'}
              </span>
              <h3 className="text-lg font-semibold text-emerald-100">
                {isEnglishCopy ? 'Premium + Coaching' : 'プレミアム＋コーチング'}
              </h3>
              <p className="mt-3 text-3xl font-bold text-white">
                {bundlePrices.monthly}
                <span className="text-sm font-normal text-slate-300 ml-1">
                  {bundlePrices.monthlySuffix}
                </span>
              </p>
              <p className="mt-2 text-xs text-emerald-200/90 leading-relaxed">
                {bundlePriceDetail}
              </p>
              {renderFeatureList(bundleFeatures, 'bundle')}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="btn w-full mt-auto rounded-full font-semibold bg-emerald-600 hover:bg-emerald-500 border-0 text-white disabled:opacity-50"
                  disabled={
                    hasActiveCoachingSub ||
                    (!isPaidPremiumOnly && canCheckoutBundle && isTaxUnsupportedRegion)
                  }
                  onClick={handleBundleSelect}
                >
                  {hasActiveCoachingSub
                    ? isEnglishCopy
                      ? 'Current plan'
                      : '現在のプラン'
                    : isPaidPremiumOnly
                      ? canStartCoachingAddon && canCheckoutCoaching
                        ? isEnglishCopy
                          ? 'Upgrade to Premium + Coaching'
                          : '上位プランへアップグレード'
                        : isEnglishCopy
                          ? 'View coaching'
                          : 'コーチングを見る'
                      : canCheckoutBundle
                        ? isTaxUnsupportedRegion
                          ? isEnglishCopy
                            ? 'Unavailable on Web in your region'
                            : 'お住まいの地域では Web 決済非対応'
                          : !trialUsed
                            ? isEnglishCopy
                              ? 'Start 7-day free trial'
                              : '7日間無料で始める'
                            : isEnglishCopy
                              ? 'Start Premium + Coaching'
                              : 'プレミアム＋コーチングを始める'
                        : isEnglishCopy
                          ? 'View coaching'
                          : 'コーチングを見る'}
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

          <p className="text-xs text-slate-500 text-center mt-8 max-w-3xl mx-auto">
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
        defaultSelection={paywallDefaultSelection}
      />
    </div>
  );
};

export default PricingTable;
