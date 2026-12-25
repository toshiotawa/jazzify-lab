import React, { useEffect, useMemo, useState } from 'react';
import { FaArrowLeft, FaCheck, FaTag } from 'react-icons/fa';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuthStore } from '@/stores/authStore';
import { translate } from '@/i18n';
import type { AppLocale } from '@/i18n/locales';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { resolveLocaleMapValue } from '@/utils/localeMapCopy';
import {
  readCoachingCopyHostname,
  resolveCoachingCopyInJapan,
} from '@/utils/coachingRegionCopy';
import { useGeoStore } from '@/stores/geoStore';
import { isGeoBillingContextPending } from '@/utils/geoBillingContext';
import { isIOSWebView } from '@/utils/iosbridge';
import PaymentIssueBanner from '@/components/ui/PaymentIssueBanner';
import GameHeader from '@/components/ui/GameHeader';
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
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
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
import {
  getAppRouteSearchParams,
} from '@/utils/appPaths';
import {
  parseInAppPricingPlan,
  parseInAppPricingReturnTo,
} from '@/utils/inAppPricingPath';
import type { PaywallSource } from '@/utils/analytics/paywallSource';
import { useInAppCheckout } from '@/hooks/useInAppCheckout';
import {
  buildBundleCampaignCardDisplay,
  buildInAppPricingCampaignHero,
  resolveInAppPricingCampaignAudience,
} from '@/utils/inAppPricingCampaign';
import '@/components/subscription/inAppPricing.css';
import '@/zenKakuFontFaces.css';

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

const isPaywallSource = (value: string | null): value is PaywallSource =>
  value === 'account_modal' ||
  value === 'pricing_table' ||
  value === 'dashboard' ||
  value === 'lesson_list' ||
  value === 'main_quest' ||
  value === 'soft_landing' ||
  value === 'chapter_complete' ||
  value === 'resume_modal' ||
  value === 'training' ||
  value === 'survival' ||
  value === 'code_run' ||
  value === 'phrase_defense';

const PricingTable: React.FC<Props> = ({ mode = 'checkout' }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((state) => state.country);
  const geoStatus = useGeoStore((state) => state.status);
  const geoBillingPending = isGeoBillingContextPending(geoCountry, profile?.country, geoStatus);

  const query = useMemo(() => getAppRouteSearchParams(location), [location]);
  const queryPlan = parseInAppPricingPlan(query.get('plan'));
  const queryReturn = parseInAppPricingReturnTo(query.get('return'));
  const querySourceRaw = query.get('source');
  const paywallSource: PaywallSource = isPaywallSource(querySourceRaw)
    ? querySourceRaw
    : 'pricing_table';

  const [selectedPlan, setSelectedPlan] = useState<WebPaywallSelectedPlan>(
    queryPlan ?? 'bundle_monthly',
  );

  useEffect(() => {
    if (queryPlan != null) {
      setSelectedPlan(queryPlan);
    }
  }, [queryPlan]);

  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });
  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });

  const localeCode = isEnglishCopy ? 'en' : 'ja';
  const { billingPayload: membershipPayload } = useBillingAwareMembership(localeCode);

  const billingCurrencyPreview = resolveDisplayBillingCurrency({
    profileBillingCurrency:
      profile?.billing_currency ?? membershipPayload?.billing_currency ?? null,
    isEnglishCopy,
  });

  const isAppleManagedBilling = hasNonExpiredBillingProvider(membershipPayload, 'apple');
  const isApplePaymentRetry =
    isAppleManagedBilling && membershipPayload?.entitlement_state === 'payment_issue_no_access';
  const isIOS = isIOSWebView();
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);

  const useStripeCheckoutPreview = shouldUseStripePremiumWebCheckout({
    country: profile?.country ?? null,
    geoCountry: geoCountry ?? null,
    billing_currency: profile?.billing_currency ?? null,
    preferred_locale: profile?.preferred_locale ?? null,
    isEnglishCopy,
    billingCurrency: billingCurrencyPreview,
    isIOSWebView: isIOS,
  });

  const hasActiveCoachingSub =
    (membershipPayload?.coaching_subscription != null &&
      membershipPayload.coaching_subscription.entitlement_state !== 'expired') ||
    profile?.rank === 'coaching';
  const isPaidPremiumOnly =
    !hasActiveCoachingSub && isPremiumForDisplay(profile?.rank, membershipPayload);
  const canStartCoachingAddon = membershipPayload?.can_start_coaching === true;
  const trialUsedPreview =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    membershipPayload?.trial_used === true;
  const canCheckoutCoaching = coachingCheckoutFlagEnabled || profile?.isAdmin === true;
  const canCheckoutBundle =
    useStripeCheckoutPreview &&
    !isIOS &&
    membershipPayload?.coaching_subscription == null &&
    canCheckoutCoaching;

  const checkoutEnabled =
    mode === 'checkout' &&
    !isIOS &&
    !isAppleManagedBilling &&
    Boolean(profile) &&
    !geoBillingPending;

  const checkout = useInAppCheckout({
    isEnglishCopy,
    source: paywallSource,
    selectedPlan,
    enabled: checkoutEnabled,
  });

  const billingCurrency = checkoutEnabled ? checkout.billingCurrency : billingCurrencyPreview;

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
      resolveLocaleMapValue(FREE_TIER_PHRASE_DEFENSE_LABEL, audienceLocale),
      audienceLocale === 'de'
        ? 'Coaching-Vorschau & Probelektionen'
        : audienceLocale === 'fr'
          ? 'Aperçu coaching et leçons d’essai'
          : audienceLocale === 'ko'
            ? '코칭 미리보기 및 샘플 레슨'
            : audienceLocale === 'zh-Hant'
              ? '教練預覽與範例課程'
              : audienceLocale === 'it'
                ? 'Anteprima coaching e lezioni di prova'
                : audienceLocale === 'es'
                  ? 'Vista previa del coaching y lecciones de muestra'
            : isEnglishCopy
            ? 'Coaching preview & sample lessons'
            : 'コーチング体験版・サンプル教材',
    ],
    [audienceLocale, isEnglishCopy],
  );

  const premiumFeatures = useMemo(() => {
    const map = PREMIUM_BENEFIT_FEATURES as Record<AppLocale, readonly string[]>;
  return [...(map[audienceLocale] ?? (isEnglishCopy ? map.en : map.ja))];
  }, [audienceLocale, isEnglishCopy]);

  const coachingInJapan = resolveCoachingCopyInJapan(
    profile?.country,
    geoCountry,
    readCoachingCopyHostname(),
  );

  const bundleFeatures = useMemo(
    () =>
      audienceLocale === 'de'
        ? [
            'Alles aus Premium',
            'Persönlicher Übungsplan',
            coachingInJapan ? 'Nachrichten an den Lehrer' : 'Übungs-Nachrichten',
            'Alle Coaching-Folienlektionen',
          ]
        : audienceLocale === 'fr'
          ? [
              'Tout ce qui est inclus dans Premium',
              'Programme d’entraînement personnalisé',
              coachingInJapan ? 'Messages avec le professeur' : 'Messages de suivi',
              'Toutes les leçons en diapositives',
            ]
          : audienceLocale === 'ko'
            ? [
                'Premium의 모든 기능',
                '맞춤 연습 플랜',
                coachingInJapan ? '강사와 메시지' : '연습 메시지',
                '모든 코칭 슬라이드 레슨',
              ]
            : audienceLocale === 'zh-Hant'
              ? [
                  'Premium 全部功能',
                  '個人化練習計畫',
                  coachingInJapan ? '與教練訊息交流' : '練習訊息',
                  '所有教練投影片課程',
                ]
              : audienceLocale === 'it'
                ? [
                    'Tutto ciò che è incluso in Premium',
                    'Piano di pratica personalizzato',
                    coachingInJapan ? 'Messaggi con l’insegnante' : 'Messaggi di pratica',
                    'Tutte le lezioni slide del coaching',
                  ]
                : audienceLocale === 'es'
                  ? [
                      'Todo lo incluido en Premium',
                      'Plan de práctica personalizado',
                      coachingInJapan ? 'Mensajes con el profesor' : 'Mensajes de práctica',
                      'Todas las lecciones en diapositivas del coaching',
                    ]
            : isEnglishCopy
            ? [
                'Everything in Premium',
                'Personalized practice plan',
                coachingInJapan ? 'Instructor messaging' : 'Practice messaging',
                'All coaching slide lessons',
              ]
            : [
                'プレミアムの全機能',
                '自分専用の練習プラン作成',
                coachingInJapan ? '講師とのメッセージ相談' : 'メッセージ相談',
                'コーチング全スライド教材',
              ],
    [audienceLocale, isEnglishCopy, coachingInJapan],
  );

  const handleBack = (): void => {
    if (queryReturn != null) {
      navigate(queryReturn);
      return;
    }
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate('/main/account');
  };

  const startPremiumFlow = (): void => {
    if (!profile) {
      alert(isEnglishCopy ? 'You need to log in first.' : 'ログインが必要です');
      return;
    }
    if (profile.rank === 'free' && !isPaidPremiumOnly && !hasActiveCoachingSub) {
      setSelectedPlan('monthly');
      void checkout.handleCheckout('monthly');
      return;
    }
    navigate('/main/account');
  };

  const startBundleFlow = (): void => {
    if (!profile) {
      alert(isEnglishCopy ? 'You need to log in first.' : 'ログインが必要です');
      return;
    }
    if (hasActiveCoachingSub) {
      navigate('/main/account');
      return;
    }
    if (isPaidPremiumOnly) {
      if (canStartCoachingAddon && canCheckoutCoaching) {
        navigate('/main/coaching-info');
      } else {
        navigate('/main/coaching');
      }
      return;
    }
    if (canCheckoutBundle) {
      setSelectedPlan('bundle_monthly');
      void checkout.handleCheckout('bundle_monthly');
      return;
    }
    navigate('/main/coaching');
  };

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

  const pageTitle =
    mode === 'checkout'
      ? isEnglishCopy
        ? 'Choose your plan'
        : 'プランを選択'
      : isEnglishCopy
        ? 'Plan comparison'
        : 'プラン比較';

  const leadCopy = isEnglishCopy
    ? 'Unlock every game with Premium, or go further with Premium + Personal Coaching.'
    : 'プレミアムで全ゲームを開放。プレミアム＋個別コーチングなら、専属の練習プランと教材まで。';

  const bundlePriceDetail = canStartCoachingAddon
    ? isEnglishCopy
      ? 'Upgrade immediately from monthly Premium (prorated difference billed now)'
      : '月額プレミアムから即時アップグレード可（差額のみ日割り請求）'
    : isEnglishCopy
      ? 'All Premium features + Personal Coaching in one monthly plan'
      : 'Premium全機能＋個別コーチングを1つの上位プランで提供';

  const campaignTexts = checkout.activeCampaignTexts;
  const campaignBody =
    checkout.copy.campaignBodyOverride ?? campaignTexts?.copy ?? null;

  const regularBundlePricePhrase =
    billingCurrency === 'USD'
      ? isEnglishCopy
        ? `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/month`
        : `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/月`
      : isEnglishCopy
        ? `¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/month`
        : `月額¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('ja-JP')}`;

  const campaignAudience = resolveInAppPricingCampaignAudience(billingCurrency);
  const campaignHero = buildInAppPricingCampaignHero(
    campaignAudience,
    isEnglishCopy,
  );

  const bundleCampaignCard =
    checkout.bundleCampaign != null
      ? buildBundleCampaignCardDisplay(
          checkout.bundleCampaign,
          isEnglishCopy,
          regularBundlePricePhrase,
          campaignHero?.signupDeadlineLabel ?? null,
          audienceLocale,
        )
      : null;

  const showCampaignHero = campaignHero != null;

  const renderFeatures = (items: string[]) => (
    <ul className="space-y-3 mt-6 mb-6 flex-1">
      {items.map((item) => (
        <li key={item} className="flex items-start gap-3 text-sm">
          <FaCheck className="iap-check w-3.5 h-3.5" aria-hidden />
          <span className="iap-keep" style={{ color: 'var(--lp-ink)' }}>
            {item}
          </span>
        </li>
      ))}
    </ul>
  );

  const premiumCtaDisabled =
    isPaidPremiumOnly ||
    hasActiveCoachingSub ||
    isTaxUnsupportedRegion ||
    checkout.checkoutBusy ||
    (checkoutEnabled && (checkout.billingPending || checkout.billingUnavailable));
  const bundleCtaDisabled =
    hasActiveCoachingSub ||
    checkout.checkoutBusy ||
    (checkoutEnabled && (checkout.billingPending || checkout.billingUnavailable)) ||
    (!isPaidPremiumOnly && canCheckoutBundle && isTaxUnsupportedRegion);

  const premiumCtaLabel = isPaidPremiumOnly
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
          : 'プレミアムを始める';

  const bundleCtaLabel = hasActiveCoachingSub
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
          : checkout.redirecting
            ? isEnglishCopy
              ? 'Redirecting to checkout...'
              : 'チェックアウトへ移動中...'
            : checkout.loading
              ? isEnglishCopy
                ? 'Processing...'
                : '処理中...'
              : !trialUsedPreview
                ? isEnglishCopy
                  ? 'Start 7-day free trial'
                  : '7日間無料で始める'
                : isEnglishCopy
                  ? 'Start Premium + Coaching'
                  : 'プレミアム＋コーチングを始める'
        : isEnglishCopy
          ? 'View coaching'
          : 'コーチングを見る';

  return (
    <div className="w-full h-full flex flex-col overflow-hidden text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto iap-root">
        <PaymentIssueBanner />
        <div className="w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-10 pb-16">
          <div className="mb-6">
            <button
              type="button"
              className="inline-flex items-center gap-2 text-sm transition-colors"
              style={{ color: 'var(--lp-ink-muted)' }}
              onClick={handleBack}
            >
              <FaArrowLeft className="w-3 h-3" aria-hidden />
              {isEnglishCopy ? 'Back' : '戻る'}
            </button>
          </div>

          <div className="text-center mb-8 sm:mb-12">
            {showCampaignHero && campaignHero != null ? (
              <div className="iap-hero-campaign mb-8 sm:mb-10 text-left sm:text-center">
                <span className="iap-eyebrow mb-3 inline-block">{campaignHero.eyebrow}</span>
                <h1 className="iap-hero-title">
                  {isEnglishCopy ? (
                    campaignHero.title
                  ) : (
                    <>
                      2027年ジャズ始めよう
                      <wbr />
                      キャンペーン
                    </>
                  )}
                </h1>
                <p className="iap-hero-deadline iap-keep mt-4">
                  {campaignHero.signupDeadlineLabel}
                </p>
                <p
                  className="mt-3 text-sm sm:text-base leading-relaxed iap-keep max-w-2xl mx-auto"
                  style={{ color: 'var(--lp-ink-muted)' }}
                >
                  {campaignHero.highlight}
                </p>
              </div>
            ) : (
              <span className="iap-eyebrow mb-3 inline-block">
                {isEnglishCopy ? 'Plans' : 'プラン'}
              </span>
            )}
            {showCampaignHero ? (
              <h2 className="iap-display text-xl sm:text-2xl mb-3">{pageTitle}</h2>
            ) : (
              <h1 className="iap-display text-3xl sm:text-4xl mb-3">{pageTitle}</h1>
            )}
            <p
              className="text-sm sm:text-base max-w-2xl mx-auto leading-relaxed"
              style={{ color: 'var(--lp-ink-muted)' }}
            >
              {leadCopy}
            </p>
            <p
              className="mt-3 text-xs max-w-xl mx-auto"
              style={{ color: 'var(--lp-ink-muted)' }}
            >
              {isEnglishCopy
                ? `Free includes ${freeFeatures.join(' · ')}.`
                : `フリーには ${freeFeatures.join('・')} が含まれます。`}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 items-stretch">
            {/* Premium */}
            <article
              className={`iap-card p-6 sm:p-8 flex flex-col relative ${
                selectedPlan === 'monthly' && mode === 'checkout' ? 'ring-1 ring-white/20' : ''
              }`}
            >
              <div className="flex min-h-8 items-end justify-center pb-3">
                <span className="iap-pill iap-pill-muted">
                  {isEnglishCopy ? 'Standard' : 'スタンダード'}
                </span>
              </div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--lp-ink)' }}>
                {isEnglishCopy ? 'Premium' : 'プレミアム'}
              </h2>
              <p className="mt-3 iap-price text-4xl" style={{ color: 'var(--lp-ink)' }}>
                {premiumPrices.monthly}
                <span
                  className="text-sm font-normal ml-1"
                  style={{ color: 'var(--lp-ink-muted)' }}
                >
                  {premiumPrices.monthlySuffix}
                </span>
              </p>
              {renderFeatures(premiumFeatures)}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="iap-btn-outline mt-auto"
                  disabled={premiumCtaDisabled}
                  onClick={startPremiumFlow}
                >
                  {premiumCtaLabel}
                </button>
              )}
            </article>

            {/* Coaching bundle — recommended */}
            <article className="iap-card iap-card-recommended p-6 sm:p-8 flex flex-col relative">
              <div className="iap-pill-row">
                <span className="iap-pill">
                  {!hasActiveCoachingSub && !isPaidPremiumOnly && !trialUsedPreview
                    ? isEnglishCopy
                      ? 'Recommended · 7-day free trial'
                      : 'おすすめ · 7日間無料'
                    : isEnglishCopy
                      ? 'Recommended'
                      : 'おすすめ'}
                </span>
                {bundleCampaignCard != null ? (
                  <span className="iap-pill iap-pill-limited">
                    {bundleCampaignCard.limitedBadge}
                  </span>
                ) : null}
              </div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--lp-gold-deep)' }}>
                {isEnglishCopy ? 'Premium + Coaching' : 'プレミアム＋コーチング'}
              </h2>
              {bundleCampaignCard != null ? (
                <div className="mt-3">
                  <p className="iap-price-regular-struck">
                    {bundlePrices.monthly}
                    <span className="text-sm font-normal ml-1">
                      {bundlePrices.monthlySuffix}
                    </span>
                  </p>
                  <p className="iap-price-campaign mt-1">
                    {bundleCampaignCard.discountedPriceLabel}
                  </p>
                  <p className="iap-price-campaign-meta">
                    {bundleCampaignCard.afterPromoNote}
                  </p>
                  {bundleCampaignCard.deadlineNote ? (
                    <p className="iap-card-deadline iap-keep mt-2">
                      {bundleCampaignCard.deadlineNote}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-3 iap-price text-4xl" style={{ color: 'var(--lp-ink)' }}>
                  {bundlePrices.monthly}
                  <span
                    className="text-sm font-normal ml-1"
                    style={{ color: 'var(--lp-ink-muted)' }}
                  >
                    {bundlePrices.monthlySuffix}
                  </span>
                </p>
              )}
              <p
                className="mt-2 text-xs leading-relaxed iap-keep"
                style={{ color: 'var(--lp-ink-muted)' }}
              >
                {bundlePriceDetail}
              </p>
              {renderFeatures(bundleFeatures)}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="iap-btn-gold mt-auto"
                  disabled={bundleCtaDisabled}
                  onClick={startBundleFlow}
                >
                  {bundleCtaLabel}
                </button>
              )}
            </article>
          </div>

          {mode === 'checkout' && checkoutEnabled && (
            <div className="mt-8 max-w-2xl mx-auto space-y-4">
              {campaignTexts && selectedPlan === 'bundle_monthly' && canCheckoutBundle && (
                <div className="iap-campaign px-5 py-3 space-y-1.5">
                  <p
                    className="inline-flex items-center gap-2 text-xs font-semibold iap-keep"
                    style={{ color: 'var(--lp-gold-deep)' }}
                  >
                    <FaTag className="w-3 h-3 shrink-0" aria-hidden />
                    {isEnglishCopy
                      ? 'Discount applied automatically at checkout'
                      : '割引は決済画面で自動適用されます'}
                  </p>
                  {campaignBody ? (
                    <p
                      className="text-xs leading-relaxed iap-keep"
                      style={{ color: 'var(--lp-ink-muted)' }}
                    >
                      {campaignBody}
                    </p>
                  ) : null}
                </div>
              )}

              {checkout.billingPending && (
                <p role="status" className="text-center text-xs" style={{ color: 'var(--lp-ink-muted)' }}>
                  {isEnglishCopy
                    ? 'Checking your subscription status...'
                    : '契約状態を確認しています...'}
                </p>
              )}

              {checkout.billingUnavailable && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-4 py-3 text-xs text-rose-100 space-y-2"
                >
                  <p>
                    {isEnglishCopy
                      ? 'Could not verify your subscription status. Please reload and try again.'
                      : '契約状態を確認できませんでした。再読み込みしてお試しください。'}
                  </p>
                  <button
                    type="button"
                    className="iap-btn-outline text-xs py-2"
                    onClick={checkout.retryBilling}
                    disabled={checkout.checkoutBusy}
                  >
                    {isEnglishCopy ? 'Retry' : '再試行'}
                  </button>
                </div>
              )}

              {checkout.showRegionSyncButton && (
                <div className="rounded-xl border border-sky-500/40 bg-sky-950/35 px-4 py-3 space-y-2">
                  <p className="text-xs text-sky-100 leading-relaxed iap-keep">
                    {isEnglishCopy
                      ? `Your account region/currency does not match your current location (${checkout.normalizedGeoCountry} / ${checkout.expectedSyncCurrency}).`
                      : `アカウントの居住国・課金通貨が現在の接続地域（${checkout.normalizedGeoCountry} / ${checkout.expectedSyncCurrency}）と一致していません。`}
                  </p>
                  <button
                    type="button"
                    className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 transition-colors disabled:opacity-50"
                    disabled={checkout.checkoutBusy}
                    onClick={() => void checkout.handleSyncRegion()}
                  >
                    {checkout.syncingRegion
                      ? isEnglishCopy
                        ? 'Syncing region...'
                        : '地域設定を更新中...'
                      : isEnglishCopy
                        ? `Sync account to ${checkout.normalizedGeoCountry} (${checkout.expectedSyncCurrency})`
                        : `現在の地域（${checkout.normalizedGeoCountry} / ${checkout.expectedSyncCurrency}）に合わせる`}
                  </button>
                </div>
              )}

              {checkout.trialNotice ? (
                <p
                  className="text-sm text-center leading-relaxed iap-keep"
                  style={{ color: 'var(--lp-gold-deep)' }}
                >
                  {checkout.trialNotice}
                </p>
              ) : null}

              {checkout.error && !isTaxUnsupportedRegion ? (
                <p role="alert" className="text-rose-300 text-xs text-center">
                  {checkout.error}
                </p>
              ) : null}

              {checkout.copy.ctaFootnote && canCheckoutBundle && selectedPlan === 'bundle_monthly' ? (
                <p
                  className="text-xs text-center leading-relaxed iap-keep"
                  style={{ color: 'var(--lp-ink-muted)' }}
                >
                  {checkout.copy.ctaFootnote}
                </p>
              ) : null}
            </div>
          )}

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
                {translate(audienceLocale, 'billing', 'regionBlock.unsupported_region_tax')}
              </p>
            </div>
          )}

          <p
            className="text-xs text-center mt-10 max-w-3xl mx-auto leading-relaxed iap-keep"
            style={{ color: 'var(--lp-ink-muted)' }}
          >
            {billingCurrency === 'USD'
              ? isEnglishCopy
                ? `Prices shown in USD. Premium ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/mo · Premium + Coaching ${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/mo.`
                : `表示価格は USD です。プレミアム ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}/月 · プレミアム＋コーチング ${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/月。`
              : isEnglishCopy
                ? `Prices shown in JPY (tax incl.). Premium ¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('en-US')}/mo · Premium + Coaching ¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/mo.`
                : `表示価格は円（税込）です。プレミアム 月額¥${PREMIUM_PRICING_JPY.monthly.toLocaleString('ja-JP')} · プレミアム＋コーチング 月額¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('ja-JP')}。`}
          </p>

          {mode === 'view' && (
            <div className="text-center mt-8">
              <button type="button" className="iap-btn-outline max-w-xs mx-auto" onClick={handleBack}>
                {isEnglishCopy ? 'Back' : '戻る'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PricingTable;
