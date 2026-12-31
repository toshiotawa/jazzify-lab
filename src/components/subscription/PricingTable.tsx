import React, { useMemo } from 'react';
import { FaArrowLeft, FaCheck, FaTag } from 'react-icons/fa';
import { useLocation, useNavigate } from 'react-router-dom';

import { useAuthStore } from '@/stores/authStore';
import { translate } from '@/i18n';
import { useTranslation } from '@/i18n/useTranslation';
import { getIntlLocale, type AppLocale } from '@/i18n/locales';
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
import { rememberCheckoutReturn } from '@/utils/checkoutReturn';
import { resolveSalesPlan, salesPlanCurrency } from '@/utils/salesPlan';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatAmountForCurrency,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import { FREE_TIER_PHRASE_DEFENSE_LABEL } from '@/utils/webPaywallCopy';
import {
  getAppRouteSearchParams,
} from '@/utils/appPaths';
import {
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
  locale: AppLocale,
  billingCurrency: BillingCurrency,
): PlanPriceDisplay => {
  if (billingCurrency === 'USD') {
    return {
      monthly: formatUsdAmount(amountUsd),
      monthlySuffix: translate(locale, 'billing', 'pricing.perMonth'),
    };
  }
  return {
    monthly: formatAmountForCurrency(amountJpy, 'JPY'),
    monthlySuffix: translate(locale, 'billing', 'pricing.perMonthTaxIncl'),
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
  const queryReturn = parseInAppPricingReturnTo(query.get('return'));
  const querySourceRaw = query.get('source');
  const paywallSource: PaywallSource = isPaywallSource(querySourceRaw)
    ? querySourceRaw
    : 'pricing_table';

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

  const { t: tBilling } = useTranslation(audienceLocale, 'billing');
  const { t: tCommon } = useTranslation(audienceLocale, 'common');
  const { t: tAccount } = useTranslation(audienceLocale, 'account');
  const { billingPayload: membershipPayload } = useBillingAwareMembership(audienceLocale);

  const contractCurrency = profile?.billing_currency ?? membershipPayload?.billing_currency ?? null;
  const salesPlan = resolveSalesPlan({
    country: profile?.country,
    geoCountry,
    billing_currency: profile?.billing_currency,
  });
  const billingCurrencyPreview = salesPlanCurrency(salesPlan) ?? resolveDisplayBillingCurrency({
    profileBillingCurrency: contractCurrency,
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
  const canStartCoachingAddon =
    membershipPayload?.can_start_coaching === true && contractCurrency !== 'USD';
  // 契約中の人には契約中のプラン（国内のライブラリ会員には変更先のレッスン）を、それ以外の人には地域で販売中のプランを出す。
  const displayedPlan = hasActiveCoachingSub
    ? 'lesson'
    : isPaidPremiumOnly
      ? (contractCurrency === 'USD' ? 'library' : 'lesson')
      : salesPlan;
  const trialUsedPreview =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    membershipPayload?.trial_used === true;
  const canCheckoutCoaching = coachingCheckoutFlagEnabled || profile?.isAdmin === true;
  const canCheckoutBundle =
    salesPlan === 'lesson' &&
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
    selectedPlan: displayedPlan === 'library' ? 'monthly' : 'bundle_monthly',
    enabled: checkoutEnabled,
  });

  const billingCurrency = checkoutEnabled ? checkout.billingCurrency : billingCurrencyPreview;

  const premiumPrices = useMemo(
    () =>
      buildPriceDisplay(
        PREMIUM_PRICING_JPY.monthly,
        PREMIUM_PRICING_USD.monthly,
        audienceLocale,
        billingCurrency,
      ),
    [audienceLocale, billingCurrency],
  );

  const bundlePrices = useMemo(
    () =>
      buildPriceDisplay(
        BUNDLE_PRICING_JPY.monthly,
        BUNDLE_PRICING_USD.monthly,
        audienceLocale,
        billingCurrency,
      ),
    [audienceLocale, billingCurrency],
  );

  const freeFeatures = useMemo(
    () => displayedPlan === 'library'
      ? [tBilling('pricing.freePhrase')]
      : [
          resolveLocaleMapValue(FREE_TIER_PHRASE_DEFENSE_LABEL, audienceLocale),
          tBilling('pricing.freeCoachingPreview'),
        ],
    [audienceLocale, displayedPlan, tBilling],
  );

  const coachingInJapan = resolveCoachingCopyInJapan(
    profile?.country,
    geoCountry,
    readCoachingCopyHostname(),
  );
  const bundleFeatures = useMemo(
    () => [
      tBilling('pricing.bundleFeature1'),
      tBilling('pricing.bundleFeature2'),
      tBilling(coachingInJapan ? 'pricing.bundleFeature3Instructor' : 'pricing.bundleFeature3Practice'),
      tBilling('pricing.bundleFeature4'),
    ],
    [coachingInJapan, tBilling],
  );

  const libraryFeatures = useMemo(
    () => [
      tBilling('pricing.libraryFeature1'),
      tBilling('pricing.libraryFeature2'),
      tBilling('pricing.libraryFeature3'),
      tBilling('pricing.libraryFeature4'),
    ],
    [tBilling],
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

  const startLibraryFlow = (): void => {
    if (!profile) {
      alert(tAccount('mypage.loginRequired'));
      return;
    }
    rememberCheckoutReturn(queryReturn);
    void checkout.handleCheckout('monthly');
  };

  const startBundleFlow = (): void => {
    if (!profile) {
      alert(tAccount('mypage.loginRequired'));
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
      rememberCheckoutReturn(null);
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
            {tBilling('pricing.iosManageNote')}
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
              ? tBilling('pricing.appStoreRetryTitle')
              : tBilling('pricing.iosSubscribedTitle')}
          </div>
          <p className="text-gray-300 text-sm leading-relaxed">
            {isApplePaymentRetry
              ? tBilling('pricing.appStoreRetryBody')
              : displayedPlan === 'lesson'
                ? tBilling('pricing.iosSubscribedBody')
                : tBilling('pricing.iosManageNote')}
          </p>
        </div>
      </div>
    );
  }

  const pageTitle =
    mode === 'checkout'
      ? tBilling('pricing.choosePlan')
      : tBilling('pricing.planComparison');

  const leadCopy = tBilling(displayedPlan === 'library' ? 'pricing.libraryLead' : 'pricing.leadCopy');

  const bundlePriceDetail = canStartCoachingAddon
    ? tBilling('pricing.upgradeImmediateNote')
    : tBilling('pricing.bundleSubtitle');

  const campaignTexts = checkout.activeCampaignTexts;
  const campaignBody =
    checkout.copy.campaignBodyOverride ?? campaignTexts?.copy ?? null;

  const regularBundlePricePhrase =
    billingCurrency === 'USD'
      ? tBilling('pricing.pricePerMonthUsd', { amount: formatUsdAmount(BUNDLE_PRICING_USD.monthly) })
      : tBilling('pricing.pricePerMonthJpy', {
          amount: BUNDLE_PRICING_JPY.monthly.toLocaleString(getIntlLocale(audienceLocale)),
        });

  const campaignAudience = resolveInAppPricingCampaignAudience(billingCurrency);
  const campaignHero = displayedPlan === 'lesson'
    ? buildInAppPricingCampaignHero(
        campaignAudience,
        isEnglishCopy,
        Date.now(),
        audienceLocale,
      )
    : null;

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

  const libraryCtaDisabled =
    isPaidPremiumOnly ||
    isTaxUnsupportedRegion ||
    checkout.checkoutBusy ||
    (checkoutEnabled && (checkout.billingPending || checkout.billingUnavailable));
  const bundleCtaDisabled =
    hasActiveCoachingSub ||
    checkout.checkoutBusy ||
    (checkoutEnabled && (checkout.billingPending || checkout.billingUnavailable)) ||
    (!isPaidPremiumOnly && canCheckoutBundle && isTaxUnsupportedRegion);

  const bundleCtaLabel = hasActiveCoachingSub
    ? tBilling('pricing.currentPlan')
    : isPaidPremiumOnly
      ? canStartCoachingAddon && canCheckoutCoaching
        ? tBilling('pricing.upgradeToHigherPlan')
        : tBilling('pricing.viewCoaching')
      : canCheckoutBundle
        ? isTaxUnsupportedRegion
          ? tBilling('pricing.unavailableWebRegion')
          : checkout.redirecting
            ? tBilling('pricing.redirectingCheckout')
            : checkout.loading
              ? tCommon('common.processing')
              : !trialUsedPreview
                ? tBilling('pricing.startFreeTrial7')
                : tBilling('pricing.startBundle')
        : tBilling('pricing.viewCoaching');

  const libraryCtaLabel = isPaidPremiumOnly
    ? tBilling('pricing.currentPlan')
    : isTaxUnsupportedRegion
      ? tBilling('pricing.unavailableWebRegion')
      : checkout.redirecting
        ? tBilling('pricing.redirectingCheckout')
        : checkout.loading
          ? tCommon('common.processing')
          : tBilling('pricing.startPremium');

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
              {tCommon('common.back')}
            </button>
          </div>

          <div className="text-center mb-8 sm:mb-12">
            {showCampaignHero && campaignHero != null ? (
              <div className="iap-hero-campaign mb-8 sm:mb-10 text-left sm:text-center">
                <span className="iap-eyebrow mb-3 inline-block">{campaignHero.eyebrow}</span>
                <h1 className="iap-hero-title">
                  {campaignHero.title}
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
                {tBilling('pricing.plansHeading')}
              </span>
            )}
            {showCampaignHero ? (
              <h2 className="iap-display text-xl sm:text-2xl mb-3">{pageTitle}</h2>
            ) : (
              <h1 className="iap-display text-3xl sm:text-4xl mb-3">{pageTitle}</h1>
            )}
            {displayedPlan !== null ? (
              <>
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
                  {tBilling('pricing.freeIncludes', { features: freeFeatures.join(audienceLocale === 'ja' ? '・' : ' · ') })}
                </p>
              </>
            ) : null}
          </div>

          {displayedPlan === 'lesson' && !canCheckoutCoaching && !isPaidPremiumOnly && !hasActiveCoachingSub ? (
            <p
              role="status"
              className="mb-6 rounded-xl border border-amber-500/45 bg-amber-950/35 px-4 py-3 text-xs text-amber-100 max-w-2xl mx-auto text-center"
            >
              {tBilling('pricing.applicationsClosed')}
            </p>
          ) : null}

          {displayedPlan === null ? (
            <p role="status" className="max-w-xl mx-auto text-center text-sm" style={{ color: 'var(--lp-ink-muted)' }}>
              {tBilling(geoBillingPending ? 'pricing.checkingStatus' : 'pricing.salesRegionUnconfirmed')}
            </p>
          ) : null}

          {displayedPlan === 'library' ? (
            <article className="iap-card iap-card-recommended max-w-xl mx-auto p-6 sm:p-8 flex flex-col">
              <h2 className="text-lg font-bold" style={{ color: 'var(--lp-gold-deep)' }}>
                {tBilling('pricing.premiumName')}
              </h2>
              <p className="mt-3 iap-price text-4xl" style={{ color: 'var(--lp-ink)' }}>
                {premiumPrices.monthly}
                <span className="text-sm font-normal ml-1" style={{ color: 'var(--lp-ink-muted)' }}>
                  {premiumPrices.monthlySuffix}
                </span>
              </p>
              {renderFeatures(libraryFeatures)}
              {mode === 'checkout' && (
                <button
                  type="button"
                  className="iap-btn-gold mt-auto"
                  disabled={libraryCtaDisabled}
                  onClick={startLibraryFlow}
                >
                  {libraryCtaLabel}
                </button>
              )}
            </article>
          ) : null}

          {displayedPlan === 'lesson' ? (
          <div className="grid grid-cols-1 max-w-xl mx-auto gap-6 items-stretch">
            {/* Coaching bundle — recommended */}
            <article className="iap-card iap-card-recommended p-6 sm:p-8 flex flex-col relative">
              <div className="iap-pill-row">
                <span className="iap-pill">
                  {!hasActiveCoachingSub && !isPaidPremiumOnly && !trialUsedPreview
                    ? tBilling('pricing.recommendedTrial7')
                    : tBilling('pricing.recommended')}
                </span>
                {bundleCampaignCard != null ? (
                  <span className="iap-pill iap-pill-limited">
                    {bundleCampaignCard.limitedBadge}
                  </span>
                ) : null}
              </div>
              <h2 className="text-lg font-bold" style={{ color: 'var(--lp-gold-deep)' }}>
                {tBilling('pricing.bundleName')}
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
          ) : null}

          {mode === 'checkout' && checkoutEnabled && (
            <div className="mt-8 max-w-2xl mx-auto space-y-4">
              {campaignTexts && canCheckoutBundle && (
                <div className="iap-campaign px-5 py-3 space-y-1.5">
                  <p
                    className="inline-flex items-center gap-2 text-xs font-semibold iap-keep"
                    style={{ color: 'var(--lp-gold-deep)' }}
                  >
                    <FaTag className="w-3 h-3 shrink-0" aria-hidden />
                    {tBilling('pricing.discountAutoApplied')}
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
                  {tBilling('pricing.checkingStatus')}
                </p>
              )}

              {checkout.billingUnavailable && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-500/45 bg-rose-950/40 px-4 py-3 text-xs text-rose-100 space-y-2"
                >
                  <p>
                    {tBilling('pricing.verifyStatusFailed')}
                  </p>
                  <button
                    type="button"
                    className="iap-btn-outline text-xs py-2"
                    onClick={checkout.retryBilling}
                    disabled={checkout.checkoutBusy}
                  >
                    {tCommon('common.retry')}
                  </button>
                </div>
              )}

              {checkout.showRegionSyncButton && (
                <div className="rounded-xl border border-sky-500/40 bg-sky-950/35 px-4 py-3 space-y-2">
                  <p className="text-xs text-sky-100 leading-relaxed iap-keep">
                    {tBilling('pricing.regionMismatchNotice', { country: checkout.normalizedGeoCountry ?? '', currency: checkout.expectedSyncCurrency ?? '' })}
                  </p>
                  <button
                    type="button"
                    className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 transition-colors disabled:opacity-50"
                    disabled={checkout.checkoutBusy}
                    onClick={() => void checkout.handleSyncRegion()}
                  >
                    {checkout.syncingRegion
                      ? tBilling('pricing.syncingRegion')
                      : tBilling('pricing.syncRegionButton', { country: checkout.normalizedGeoCountry ?? '', currency: checkout.expectedSyncCurrency ?? '' })}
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

              {checkout.copy.ctaFootnote && canCheckoutBundle ? (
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
                {tBilling('pricing.webCheckoutUnavailableTitle', { region: effectiveBillingCountry ?? tBilling('pricing.unsupportedRegionFallback') })}
              </p>
              <p>
                {translate(audienceLocale, 'billing', 'regionBlock.unsupported_region_tax')}
              </p>
            </div>
          )}

          {displayedPlan !== null ? (
            <p
              className="text-xs text-center mt-6 max-w-3xl mx-auto leading-relaxed iap-keep"
              style={{ color: 'var(--lp-ink-muted)' }}
            >
              {tBilling(billingCurrency === 'USD' ? 'pricing.footerUsd' : 'pricing.footerJpy')}
            </p>
          ) : null}

          {mode === 'view' && (
            <div className="text-center mt-8">
              <button type="button" className="iap-btn-outline max-w-xs mx-auto" onClick={handleBack}>
                {tCommon('common.back')}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default PricingTable;
