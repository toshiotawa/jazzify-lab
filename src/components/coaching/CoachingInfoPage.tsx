import React, { useEffect, useMemo, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { FaTag } from 'react-icons/fa';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import { fetchActiveBillingCampaigns } from '@/platform/supabaseBillingCampaigns';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import {
  campaignDisplayTexts,
  selectMatchingBillingCampaign,
  type ActiveBillingCampaign,
} from '@/utils/billingCampaigns';
import {
  hasBillingRegionMismatch,
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
  shouldUseStripePremiumWebCheckout,
} from '@/utils/billingCurrency';
import {
  normalizeIsoCountryCode,
} from '@/utils/managedPaymentsCountries';
import { translate } from '@/i18n';
import { canAccessCoaching } from '@/utils/coachingAccess';
import { resolveAudienceLocale, shouldUseEnglishCopy } from '@/utils/globalAudience';
import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import {
  readCoachingCopyHostname,
  resolveCoachingCopyInJapan,
} from '@/utils/coachingRegionCopy';
import { isIOSWebView } from '@/utils/iosbridge';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  formatJpyAmount,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import { isGeoBillingContextPending } from '@/utils/geoBillingContext';
import { resolveSalesPlan, salesPlanCurrency } from '@/utils/salesPlan';
import {
  changeStripePlan,
  createStripeCheckoutSession,
  isRegionMismatchBlockCode,
  previewStripeCoachingUpgrade,
  stripeCheckoutUserMessage,
  syncBillingRegion,
  type StripeCheckoutRegionBlockCode,
  type StripeUpgradePreview,
} from '@/utils/stripeBillingClient';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { hasNonExpiredBillingProvider } from '@/utils/membershipDisplay';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

const CoachingInfoPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching-info', path: '/main/coaching-info' });
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const geoStatus = useGeoStore((s) => s.status);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [syncingRegion, setSyncingRegion] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [checkoutErrorCode, setCheckoutErrorCode] = useState<
    StripeCheckoutRegionBlockCode | undefined
  >(undefined);
  const [redirectChecked, setRedirectChecked] = useState(false);
  const [campaigns, setCampaigns] = useState<ActiveBillingCampaign[]>([]);
  const [upgradePreview, setUpgradePreview] = useState<StripeUpgradePreview | null>(null);
  const [upgradeSyncPending, setUpgradeSyncPending] = useState(false);

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const uiLocale: AppLocale = isEnglishCopy
    ? (audienceLocale === 'ja' ? 'en' : audienceLocale)
    : 'ja';
  const { t } = useTranslation(uiLocale, 'coaching');
  const coachingInJapan = resolveCoachingCopyInJapan(
    profile?.country,
    geoCountry,
    readCoachingCopyHostname(),
  );
  const { isPremiumMember, billingPayload, refetchBilling } =
    useBillingAwareMembership(uiLocale);
  const contractCurrency = profile?.billing_currency ?? billingPayload?.billing_currency ?? null;
  const salesPlan = resolveSalesPlan({
    country: profile?.country,
    geoCountry,
    billing_currency: profile?.billing_currency,
  });
  /** レッスンの新規申込は国内だけ。ライブラリ契約からの変更は円建ての契約だけ。 */
  const lessonAvailable = isPremiumMember ? contractCurrency !== 'USD' : salesPlan === 'lesson';
  const billingCurrency = salesPlanCurrency(salesPlan) ?? resolveDisplayBillingCurrency({
    profileBillingCurrency: contractCurrency,
    isEnglishCopy,
  });

  const normalizedGeoCountry = normalizeIsoCountryCode(geoCountry);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const expectedSyncCurrency = normalizedGeoCountry === 'JP' ? 'JPY' : 'USD';
  const showRegionSyncButton =
    !isTaxUnsupportedRegion &&
    !isPremiumMember &&
    normalizedGeoCountry !== null &&
    (isRegionMismatchBlockCode(checkoutErrorCode) ||
      hasBillingRegionMismatch({
        country: profile?.country ?? null,
        billing_currency: profile?.billing_currency ?? null,
        geoCountry,
      }));

  const inAppBrowserOnly = isIOSWebView();
  const showAppleBillingNotice = hasNonExpiredBillingProvider(billingPayload, 'apple');
  const isApplePaymentRetry =
    showAppleBillingNotice && billingPayload?.entitlement_state === 'payment_issue_no_access';
  const useStripeCheckout = shouldUseStripePremiumWebCheckout({
    country: profile?.country ?? null,
    geoCountry: geoCountry ?? null,
    billing_currency: profile?.billing_currency ?? null,
    preferred_locale: profile?.preferred_locale ?? null,
    isEnglishCopy,
    billingCurrency,
    isIOSWebView: inAppBrowserOnly,
  });

  const trialUsed =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    billingPayload?.trial_used === true;

  const hasCoachingPaymentIssue =
    billingPayload?.coaching_subscription?.entitlement_state === 'payment_issue_no_access';
  const canStartCoaching = billingPayload?.can_start_coaching === true;
  const canStartCoachingCheckout =
    (coachingCheckoutFlagEnabled || profile?.isAdmin === true) &&
    !inAppBrowserOnly &&
    !showAppleBillingNotice;
  const showWebCoachingAddonCheckout =
    canStartCoachingCheckout && canStartCoaching && lessonAvailable;
  const showWebBundleCheckout =
    canStartCoachingCheckout &&
    lessonAvailable &&
    !isPremiumMember &&
    useStripeCheckout &&
    billingPayload?.coaching_subscription == null;

  useEffect(() => {
    if (!open || !profile?.id) {
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [entitlement, activeCampaigns] = await Promise.all([
          fetchOwnCoachingEntitlementState(),
          fetchActiveBillingCampaigns().catch((): ActiveBillingCampaign[] => []),
        ]);
        if (cancelled) {
          return;
        }
        setCampaigns(activeCampaigns);
        const hasCoaching =
          !profile.isAdmin &&
          !entitlement.failed &&
          canAccessCoaching({
            isAdmin: false,
            rank: profile.rank,
            coachingEntitlementState: entitlement.entitlementState,
          });
        if (hasCoaching) {
          navigate('/main/coaching', { replace: true });
        }
      } catch {
        // Keep page available with empty campaigns if entitlement check fails.
      } finally {
        if (!cancelled) {
          setRedirectChecked(true);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, open, profile?.id, profile?.isAdmin, profile?.rank]);

  useEffect(() => {
    if (!open) {
      setRedirectChecked(false);
      setCheckoutError(null);
      setCheckoutErrorCode(undefined);
    }
  }, [open]);

  const matchedBundleCampaign = useMemo(() => {
    if (!showWebBundleCheckout) return null;
    return selectMatchingBillingCampaign(
      campaigns,
      'bundle_monthly',
      billingCurrency,
      !trialUsed,
    );
  }, [billingCurrency, campaigns, showWebBundleCheckout, trialUsed]);

  const bundleCampaignTexts = useMemo(
    () =>
      matchedBundleCampaign
        ? campaignDisplayTexts(matchedBundleCampaign, isEnglishCopy, audienceLocale)
        : null,
    [audienceLocale, isEnglishCopy, matchedBundleCampaign],
  );

  if (
    !open ||
    !redirectChecked ||
    isGeoBillingContextPending(geoCountry, profile?.country, geoStatus)
  ) {
    return null;
  }

  if (!lessonAvailable && billingPayload?.coaching_subscription == null) {
    return <Navigate to="/main/pricing" replace />;
  }

  const handleSyncRegion = async (): Promise<void> => {
    setSyncingRegion(true);
    setCheckoutError(null);
    try {
      const result = await syncBillingRegion();
      if (!result.ok) {
        setCheckoutError(
          (isEnglishCopy ? result.messageEn : result.messageJa) ??
            result.error ??
            t('info.syncRegionFailed'),
        );
        return;
      }
      setCheckoutErrorCode(undefined);
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
    } finally {
      setSyncingRegion(false);
    }
  };

  const handleApply = async (product: 'coaching_plan' | 'bundle'): Promise<void> => {
    if (isTaxUnsupportedRegion) {
      setCheckoutErrorCode('unsupported_region_tax');
      setCheckoutError(
        translate(uiLocale, 'billing', 'regionBlock.unsupported_region_tax'),
      );
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    setCheckoutErrorCode(undefined);
    try {
      const result = await createStripeCheckoutSession(product, 'monthly');
      if (!result.url) {
        setCheckoutErrorCode(result.errorCode);
        setCheckoutError(stripeCheckoutUserMessage(result, isEnglishCopy));
        return;
      }
      window.location.href = result.url;
    } finally {
      setCheckoutBusy(false);
    }
  };

  const formatPreviewMinor = (amountMinor: number | null, currency: 'JPY' | 'USD'): string => {
    if (amountMinor === null) return t('info.unavailable');
    if (currency === 'USD') return formatUsdAmount(Number((amountMinor / 100).toFixed(2)));
    return formatJpyAmount(amountMinor);
  };

  const handleLoadUpgradePreview = async (): Promise<void> => {
    if (isTaxUnsupportedRegion) {
      setCheckoutErrorCode('unsupported_region_tax');
      setCheckoutError(
        translate(uiLocale, 'billing', 'regionBlock.unsupported_region_tax'),
      );
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    setCheckoutErrorCode(undefined);
    setUpgradeSyncPending(false);
    try {
      const result = await previewStripeCoachingUpgrade();
      if (!result.ok || !result.preview) {
        setCheckoutError(result.error ?? t('info.upgradePreviewFailed'));
        return;
      }
      setUpgradePreview(result.preview);
    } finally {
      setCheckoutBusy(false);
    }
  };

  const handleUpgradeFromPremium = async (): Promise<void> => {
    if (!upgradePreview) {
      await handleLoadUpgradePreview();
      return;
    }
    setCheckoutBusy(true);
    setCheckoutError(null);
    setCheckoutErrorCode(undefined);
    try {
      const result = await changeStripePlan('coaching_monthly', {
        prorationDate: upgradePreview.prorationDate,
      });
      if (!result.ok) {
        if (result.errorCode === 'preview_expired') {
          setUpgradePreview(null);
        }
        setCheckoutError(
          result.errorCode === 'payment_failed'
            ? t('info.upgradePaymentFailed')
            : result.errorCode === 'preview_expired'
              ? t('info.upgradePreviewExpired')
              : (result.error ?? t('info.upgradeFailed')),
        );
        return;
      }
      if (result.pendingSync) {
        setUpgradeSyncPending(true);
        setUpgradePreview(null);
        await refetchBilling();
        return;
      }
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
      navigate('/main/coaching', { replace: true });
    } finally {
      setCheckoutBusy(false);
    }
  };

  const bundlePriceLabel =
    billingCurrency === 'USD'
      ? t('info.bundlePriceUsd', { price: formatUsdAmount(BUNDLE_PRICING_USD.monthly) })
      : t('info.bundlePriceJpy', { price: formatJpyAmount(BUNDLE_PRICING_JPY.monthly) });

  const priceHint = t('info.priceHintMonthly', { price: bundlePriceLabel });

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-6 pb-8">
          <header className="space-y-3">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-300">
              {t('info.eyebrow')}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold leading-snug">
              {t('info.title')}
            </h1>
            <p className="text-sm text-gray-300 leading-relaxed">
              {t('info.lead')}
            </p>
            <p className="text-sm text-gray-400">{priceHint}</p>
            <button type="button" className="text-emerald-300 font-semibold underline underline-offset-4"
              onClick={() => navigate('/main/coaching')}>
              {t('info.viewPreviewOrHistory')}
            </button>
          </header>

          <div className="grid gap-3 sm:grid-cols-2">
            {[
              { title: t('info.pillar1Title'), body: t('info.pillar1Body') },
              { title: t('info.pillar2Title'), body: t('info.pillar2Body') },
              { title: t('info.pillar3Title'), body: t('info.pillar3Body') },
              {
                title: coachingInJapan ? t('info.pillar4TitleJapan') : t('info.pillar4TitleGlobal'),
                body: coachingInJapan ? t('info.pillar4BodyJapan') : t('info.pillar4BodyGlobal'),
              },
            ].map((card) => (
              <div
                key={card.title}
                className="rounded-xl border border-slate-700/90 bg-slate-800/75 p-4 space-y-1.5"
              >
                <h2 className="text-sm font-bold text-white">{card.title}</h2>
                <p className="text-xs text-gray-300 leading-relaxed">{card.body}</p>
              </div>
            ))}
          </div>

          {showAppleBillingNotice ? (
            <div
              role="alert"
              className="rounded-xl border border-orange-500/45 bg-orange-950/35 p-4 space-y-2"
            >
              <p className="text-sm font-bold text-orange-200">
                {isApplePaymentRetry
                  ? t('info.applePaymentRetryTitle')
                  : t('info.appleSubscribedTitle')}
              </p>
              <p className="text-xs sm:text-sm text-orange-100/90 leading-relaxed">
                {isApplePaymentRetry
                  ? t('info.applePaymentRetryBody')
                  : t('info.appleSubscribedBody')}
              </p>
            </div>
          ) : null}

          {!coachingCheckoutFlagEnabled && !profile?.isAdmin ? (
            <p className="text-sm text-gray-400">
              {t('info.applicationsClosed')}
            </p>
          ) : null}

          {hasCoachingPaymentIssue && !showAppleBillingNotice ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 p-4 space-y-3">
              <p className="text-sm text-rose-100">
                {t('info.paymentIssueBody')}
              </p>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  navigate('/main/account');
                }}
              >
                {t('info.openAccountSettings')}
              </button>
            </div>
          ) : null}

          {!showAppleBillingNotice && !hasCoachingPaymentIssue && !isPremiumMember ? (
            showWebBundleCheckout ? (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-emerald-100">
                    {t('info.bundleTitle')}
                  </h2>
                  {!trialUsed ? (
                    <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                      {t('info.trialBadge')}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm text-slate-200">{bundlePriceLabel}</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {!trialUsed ? t('info.bundleTrialNote') : t('info.bundleNoTrialNote')}
                </p>

                {bundleCampaignTexts ? (
                  <div className="rounded-lg border border-amber-500/45 bg-amber-950/30 px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                      <FaTag className="w-3 h-3 shrink-0 text-amber-400" aria-hidden />
                      <span>
                        {bundleCampaignTexts.badge || t('info.campaignActive')}
                      </span>
                      {bundleCampaignTexts.discountedPriceLabel ? (
                        <span className="ml-auto text-amber-100">
                          {bundleCampaignTexts.discountedPriceLabel}
                        </span>
                      ) : null}
                    </div>
                    {bundleCampaignTexts.copy ? (
                      <p className="text-xs text-amber-100/90">{bundleCampaignTexts.copy}</p>
                    ) : null}
                    <p className="text-[11px] text-amber-300/80">
                      {t('info.campaignAutoApply')}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    {t('info.promoCodeHint')}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={checkoutBusy || syncingRegion || isTaxUnsupportedRegion}
                    onClick={() => void handleApply('coaching_plan')}
                  >
                    {checkoutBusy
                      ? '…'
                      : !trialUsed
                        ? t('info.ctaStartTrial')
                        : t('info.ctaSubscribe')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm self-center"
                    disabled={checkoutBusy || syncingRegion}
                    onClick={() => {
                      window.location.hash = '#pricing';
                    }}
                  >
                    {t('info.viewPlans')}
                  </button>
                </div>
                {isTaxUnsupportedRegion ? (
                  <p role="alert" className="text-xs text-amber-200 mt-1">
                    {t('info.taxUnsupported', {
                      region: effectiveBillingCountry ?? t('info.unsupportedRegionFallback'),
                      message: translate(uiLocale, 'billing', 'regionBlock.unsupported_region_tax'),
                    })}
                  </p>
                ) : null}
                {checkoutError && !isTaxUnsupportedRegion ? (
                  <p className="text-sm text-rose-300 mt-1">{checkoutError}</p>
                ) : null}
                {showRegionSyncButton ? (
                  <button
                    type="button"
                    className="btn btn-sm btn-outline mt-1"
                    disabled={checkoutBusy || syncingRegion}
                    onClick={() => void handleSyncRegion()}
                  >
                    {syncingRegion
                      ? t('info.syncingRegion')
                      : t('info.syncRegionButton', {
                          country: normalizedGeoCountry ?? '',
                          currency: expectedSyncCurrency,
                        })}
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-4 space-y-3">
                <p className="text-sm text-amber-100">
                  {t('info.requirePaidPlan')}
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    window.location.hash = '#pricing';
                  }}
                >
                  {t('info.viewPlans')}
                </button>
              </div>
            )
          ) : null}

          {!showAppleBillingNotice &&
          !hasCoachingPaymentIssue &&
          isPremiumMember &&
          billingPayload !== null &&
          !canStartCoaching ? (
            <p className="text-sm text-amber-200">
              {t('info.ineligiblePremium')}
            </p>
          ) : null}

          {inAppBrowserOnly || showAppleBillingNotice ? null : showWebCoachingAddonCheckout ? (
            <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/30 p-5 space-y-3">
              <h2 className="text-base font-bold text-emerald-100">
                {t('info.upgradeTitle')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                {t('info.upgradeBody', { price: bundlePriceLabel })}
              </p>
              {upgradeSyncPending ? (
                <div
                  role="status"
                  className="rounded-lg border border-sky-500/45 bg-sky-950/40 px-3.5 py-2.5 text-xs text-sky-100"
                >
                  {t('info.upgradeSyncPending')}
                </div>
              ) : null}
              {upgradePreview ? (
                <div className="rounded-lg border border-emerald-500/45 bg-slate-900/60 px-3.5 py-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between text-slate-200">
                    <span>{t('info.dueToday')}</span>
                    <span className="font-bold text-emerald-200">
                      {formatPreviewMinor(upgradePreview.amountDueMinor, upgradePreview.currency)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-300">
                    <span>
                      {t('info.nextBilling')}
                      {upgradePreview.nextBillingDate
                        ? ` (${new Date(upgradePreview.nextBillingDate).toLocaleDateString(uiLocale)})`
                        : ''}
                    </span>
                    <span>
                      {formatPreviewMinor(upgradePreview.nextBillingAmountMinor, upgradePreview.currency)}
                    </span>
                  </div>
                </div>
              ) : null}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={checkoutBusy || upgradeSyncPending || isTaxUnsupportedRegion}
                  onClick={() => void handleUpgradeFromPremium()}
                >
                  {checkoutBusy
                    ? '…'
                    : upgradePreview
                      ? t('info.confirmUpgrade')
                      : t('info.reviewUpgradeCost')}
                </button>
                {upgradePreview && !checkoutBusy ? (
                  <button
                    type="button"
                    className="btn btn-outline"
                    onClick={() => setUpgradePreview(null)}
                  >
                    {t('common.cancel')}
                  </button>
                ) : null}
              </div>
              {isTaxUnsupportedRegion ? (
                <p role="alert" className="text-xs text-amber-200 mt-2">
                  {t('info.taxUnsupported', {
                    region: effectiveBillingCountry ?? t('info.unsupportedRegionFallback'),
                    message: translate(uiLocale, 'billing', 'regionBlock.unsupported_region_tax'),
                  })}
                </p>
              ) : null}
              {checkoutError && !isTaxUnsupportedRegion ? (
                <p className="text-sm text-rose-300 mt-2">{checkoutError}</p>
              ) : null}
            </div>
          ) : isPremiumMember && !coachingCheckoutFlagEnabled && !profile?.isAdmin ? (
            <p className="text-sm text-gray-400">
              {t('info.applicationsClosedCheckBack')}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default CoachingInfoPage;
