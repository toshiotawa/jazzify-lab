import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  FaTimes,
  FaMusic,
  FaArrowRight,
  FaCheck,
  FaCalendarAlt,
  FaTag,
  FaUserTie,
} from 'react-icons/fa';
import { useAuthStore } from '@/stores/authStore';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatJpyAmount,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import {
  hasBillingRegionMismatch,
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
  shouldUseStripePremiumWebCheckout,
} from '@/utils/billingCurrency';
import {
  normalizeIsoCountryCode,
  UNSUPPORTED_WEB_CHECKOUT_REGION_COPY,
} from '@/utils/managedPaymentsCountries';
import { isIOSWebView } from '@/utils/iosbridge';
import { useGeoStore } from '@/stores/geoStore';
import { trackEvent } from '@/utils/analytics/ga';
import { recordUserMilestoneFireAndForget } from '@/utils/analytics/milestones';
import { refreshAdAttributionIdsFireAndForget } from '@/utils/analytics/refreshAdAttribution';
import { trackMetaEvent } from '@/utils/analytics/metaPixel';
import { buildPaywallEventParams, type PaywallSource } from '@/utils/analytics/paywallSource';
import {
  resolveWebPaywallCopy,
  type WebPaywallSelectedPlan,
} from '@/utils/webPaywallCopy';
import { resolveAffiliateCheckoutUrl } from '@/utils/lemonAffiliateCheckout';
import {
  createStripeCheckoutSession,
  isRegionMismatchBlockCode,
  stripeCheckoutUserMessage,
  syncBillingRegion,
  type StripeCheckoutRegionBlockCode,
} from '@/utils/stripeBillingClient';
import {
  fetchBillingStatusPayload,
  getBillingFetchGeneration,
  refreshBillingStatusPayload,
  type BillingStatusPayload,
} from '@/utils/billingStatusClient';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { hasNonExpiredBillingProvider } from '@/utils/membershipDisplay';
import { fetchActiveBillingCampaigns } from '@/platform/supabaseBillingCampaigns';
import {
  campaignDisplayTexts,
  selectMatchingBillingCampaign,
  type ActiveBillingCampaign,
  type CampaignTargetPlan,
} from '@/utils/billingCampaigns';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

interface WebPaywallModalProps {
  open: boolean;
  onClose: () => void;
  isEnglishCopy: boolean;
  source: PaywallSource;
  onContinueFree?: () => void;
  defaultSelection?: WebPaywallSelectedPlan;
}

const PRICE_COPY = {
  ja: {
    priceBundle: `プレミアム＋コーチング 月額 ${formatJpyAmount(BUNDLE_PRICING_JPY.monthly)}（税込）`,
    priceBundleBreakdown: 'Premium全機能＋14日間個別練習プラン・専用スライド・コーチ連携',
    priceMonthly: `月額 ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)}（税込）`,
    footnote: '次の画面でプランを確認できます。いつでも解約できます。',
    trialBadge: 'Free初回限定・7日間無料',
    promoHint: 'クーポンコードをお持ちの方は次の決済画面で入力できます。',
    campaignAppliedHint: 'キャンペーン割引は決済画面で自動適用されます。',
    dismiss: 'あとで',
    continueFree: 'まずはコードランを無料で続ける',
    loginRequired: 'ログインが必要です',
    checkoutFailed: 'チェックアウトの起動に失敗しました',
    error: 'エラーが発生しました',
    processing: '処理中...',
    redirecting: 'チェックアウトへ移動中...',
    close: '閉じる',
  },
  enJpy: {
    priceBundle: `Premium + Coaching ${formatJpyAmount(BUNDLE_PRICING_JPY.monthly)} / mo`,
    priceBundleBreakdown: 'All Premium features + 14-day personal plan & dedicated slides',
    priceMonthly: `Monthly ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)}`,
    footnote: 'Review your plan on the next screen. Cancel anytime.',
    trialBadge: '7-day free trial · First-time signup from Free',
    promoHint: 'Have a promo code? You can enter it on the next checkout screen.',
    campaignAppliedHint: 'Campaign discount is applied automatically at checkout.',
    dismiss: 'Later',
    continueFree: 'Continue free with Chord Run',
    loginRequired: 'You need to log in first.',
    checkoutFailed: 'Failed to open checkout',
    error: 'An error occurred',
    processing: 'Processing...',
    redirecting: 'Redirecting to checkout...',
    close: 'Close',
  },
  enUsd: {
    priceBundle: `Premium + Coaching ${formatUsdAmount(BUNDLE_PRICING_USD.monthly)} / mo`,
    priceBundleBreakdown: 'All Premium features + 14-day personal plan & dedicated slides',
    priceMonthly: `Monthly ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}`,
    footnote: 'Review your plan on the next screen. Cancel anytime.',
    trialBadge: '7-day free trial · First-time signup from Free',
    promoHint: 'Have a promo code? You can enter it on the next checkout screen.',
    campaignAppliedHint: 'Campaign discount is applied automatically at checkout.',
    dismiss: 'Later',
    continueFree: 'Continue free with Chord Run',
    loginRequired: 'You need to log in first.',
    checkoutFailed: 'Failed to open checkout',
    error: 'An error occurred',
    processing: 'Processing...',
    redirecting: 'Redirecting to checkout...',
    close: 'Close',
  },
} as const;

interface PriceRowProps {
  icon: React.ReactNode;
  label: string;
  sublabel?: string;
}

const PriceRow: React.FC<PriceRowProps> = ({ icon, label, sublabel }) => (
  <div className="flex items-start gap-3">
    <span className="mt-0.5 shrink-0 text-gray-400">{icon}</span>
    <div>
      <p className="text-sm font-medium text-gray-100">{label}</p>
      {sublabel !== undefined && <p className="text-xs text-gray-400 mt-0.5">{sublabel}</p>}
    </div>
  </div>
);

const targetPlanForSelection = (selection: WebPaywallSelectedPlan): CampaignTargetPlan =>
  selection === 'bundle_monthly' ? 'bundle_monthly' : 'premium_monthly';

const WebPaywallModal: React.FC<WebPaywallModalProps> = ({
  open,
  onClose,
  isEnglishCopy,
  source,
  onContinueFree,
  defaultSelection,
}) => {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);

  const [loading, setLoading] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const [syncingRegion, setSyncingRegion] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<StripeCheckoutRegionBlockCode | undefined>(undefined);
  const [campaigns, setCampaigns] = useState<ActiveBillingCampaign[]>([]);
  const [localBillingPayload, setLocalBillingPayload] = useState<BillingStatusPayload | null>(null);
  const [billingLoading, setBillingLoading] = useState(false);
  const [billingError, setBillingError] = useState(false);
  const [billingReloadNonce, setBillingReloadNonce] = useState(0);

  const initialSelection: WebPaywallSelectedPlan =
    defaultSelection === 'bundle_monthly' ? 'bundle_monthly' : 'monthly';
  const [selectedStripePlan, setSelectedStripePlan] =
    useState<WebPaywallSelectedPlan>(initialSelection);

  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? null,
    isEnglishCopy,
  });

  const {
    billingPayload: hookBillingPayload,
    isPremiumMember,
    refetchBilling,
  } = useBillingAwareMembership(isEnglishCopy ? 'en' : 'ja');

  const billingPayload = billingError ? null : (localBillingPayload ?? hookBillingPayload);
  const billingPending = Boolean(profile) && (billingLoading || (billingPayload == null && !billingError));
  const billingUnavailable = Boolean(profile) && !billingLoading && (billingError || billingPayload == null);

  const isAppleManagedBilling = hasNonExpiredBillingProvider(billingPayload, 'apple');
  const isApplePaymentRetry =
    isAppleManagedBilling && billingPayload?.entitlement_state === 'payment_issue_no_access';

  const normalizedGeoCountry = normalizeIsoCountryCode(geoCountry);
  const effectiveBillingCountry = resolveEffectiveBillingCountry(geoCountry, profile?.country);
  const isTaxUnsupportedRegion = isWebCheckoutBlockedByTaxRegion(geoCountry, profile?.country);
  const regionMismatchDetected =
    !isTaxUnsupportedRegion &&
    hasBillingRegionMismatch({
      country: profile?.country ?? null,
      billing_currency: profile?.billing_currency ?? null,
      geoCountry,
    });
  const expectedSyncCurrency = normalizedGeoCountry === 'JP' ? 'JPY' : 'USD';
  const showRegionSyncButton =
    !isTaxUnsupportedRegion &&
    !isAppleManagedBilling &&
    normalizedGeoCountry !== null &&
    (regionMismatchDetected || isRegionMismatchBlockCode(errorCode));

  const trialUsed =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    billingPayload?.trial_used === true;

  const isAlreadyPaidMember =
    isPremiumMember ||
    (billingPayload != null &&
      billingPayload.provider !== 'none' &&
      billingPayload.entitlement_state !== 'expired');

  const useStripeCheckout = shouldUseStripePremiumWebCheckout({
    country: profile?.country ?? null,
    geoCountry: geoCountry ?? null,
    billing_currency: profile?.billing_currency ?? null,
    preferred_locale: profile?.preferred_locale ?? null,
    isEnglishCopy,
    billingCurrency,
    isIOSWebView: isIOSWebView(),
  });

  const canOfferBundle =
    useStripeCheckout &&
    !isIOSWebView() &&
    billingPayload?.coaching_subscription == null &&
    (profile?.isAdmin === true || coachingCheckoutFlagEnabled);

  useEffect(() => {
    if (!open) {
      setLoading(false);
      setRedirecting(false);
      setSyncingRegion(false);
      setError(null);
      setErrorCode(undefined);
      setLocalBillingPayload(null);
      setBillingLoading(false);
      setBillingError(false);
      setBillingReloadNonce(0);
      return;
    }

    setSelectedStripePlan(initialSelection);
  }, [open, initialSelection]);

  useEffect(() => {
    if (!open || !profile) {
      setBillingLoading(false);
      setBillingError(false);
      return;
    }

    const token = useAuthStore.getState().session?.access_token ?? null;
    if (!token) {
      setLocalBillingPayload(null);
      setBillingLoading(false);
      setBillingError(true);
      return;
    }

    let cancelled = false;
    setBillingLoading(true);
    setBillingError(false);

    void (async () => {
      try {
        const result =
          billingReloadNonce > 0
            ? await refreshBillingStatusPayload(token)
            : await fetchBillingStatusPayload(token, {
                force: false,
                generation: getBillingFetchGeneration(),
              });
        if (cancelled) return;
        if (!result) {
          setLocalBillingPayload(null);
          setBillingError(true);
        } else {
          setLocalBillingPayload(result);
          setBillingError(false);
        }
      } catch {
        if (cancelled) return;
        setLocalBillingPayload(null);
        setBillingError(true);
      } finally {
        if (!cancelled) {
          setBillingLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, profile, billingReloadNonce]);

  useEffect(() => {
    if (!open || !profile) {
      return;
    }

    trackEvent('paywall_view', buildPaywallEventParams(source));
    recordUserMilestoneFireAndForget(profile.id, 'free_tier_wall_view', source);

    let cancelled = false;
    void (async () => {
      try {
        const activeCampaigns = await fetchActiveBillingCampaigns();
        if (!cancelled) {
          setCampaigns(activeCampaigns);
        }
      } catch {
        if (!cancelled) {
          setCampaigns([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, profile, source]);

  // Never auto-fallback bundle_monthly to monthly.
  const effectiveSelection: WebPaywallSelectedPlan = selectedStripePlan;
  const isBundleUnavailableSelection =
    selectedStripePlan === 'bundle_monthly' &&
    !billingPending &&
    !billingUnavailable &&
    !isAppleManagedBilling &&
    !canOfferBundle;
  const canShowTrial =
    !trialUsed &&
    !isAlreadyPaidMember &&
    !isBundleUnavailableSelection &&
    !isAppleManagedBilling &&
    !billingPending &&
    !billingUnavailable;

  const activeCampaign = useMemo(() => {
    if (!useStripeCheckout || isBundleUnavailableSelection) return null;
    const willApplyTrial = effectiveSelection === 'bundle_monthly' && canShowTrial;
    return selectMatchingBillingCampaign(
      campaigns,
      targetPlanForSelection(effectiveSelection),
      billingCurrency,
      willApplyTrial,
    );
  }, [
    billingCurrency,
    campaigns,
    canShowTrial,
    effectiveSelection,
    isBundleUnavailableSelection,
    useStripeCheckout,
  ]);

  const activeCampaignTexts = useMemo(
    () => (activeCampaign ? campaignDisplayTexts(activeCampaign, isEnglishCopy) : null),
    [activeCampaign, isEnglishCopy],
  );

  const copy = resolveWebPaywallCopy(
    source,
    isEnglishCopy,
    trialUsed || isAlreadyPaidMember,
    billingCurrency,
    effectiveSelection,
  );

  const trialNotice =
    !isBundleUnavailableSelection && !isAppleManagedBilling && !billingPending && !billingUnavailable
      ? effectiveSelection === 'bundle_monthly' && trialUsed
        ? copy.trialUsedNotice
        : effectiveSelection === 'bundle_monthly' && isAlreadyPaidMember
          ? isEnglishCopy
            ? 'The 7-day free trial is only for first-time Premium + Coaching bundle signups from a Free account. Existing Premium members are not eligible.'
            : '7日間無料は、Free会員からの「プレミアム＋コーチング」初回同時申込限定です。既存プレミアム会員の方は対象外です。'
          : undefined
      : undefined;

  const priceCopy = !isEnglishCopy
    ? PRICE_COPY.ja
    : billingCurrency === 'USD'
      ? PRICE_COPY.enUsd
      : PRICE_COPY.enJpy;

  const checkoutBusy = loading || redirecting || syncingRegion;
  const checkoutBlocked =
    checkoutBusy ||
    isTaxUnsupportedRegion ||
    billingPending ||
    billingUnavailable ||
    isAppleManagedBilling ||
    isBundleUnavailableSelection;

  const handleSyncRegion = useCallback(async () => {
    if (syncingRegion || redirecting) return;
    setSyncingRegion(true);
    setError(null);
    try {
      const result = await syncBillingRegion();
      if (!result.ok) {
        setError(
          (isEnglishCopy ? result.messageEn : result.messageJa) ??
            result.error ??
            priceCopy.error,
        );
        return;
      }
      setErrorCode(undefined);
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
    } catch {
      setError(priceCopy.error);
    } finally {
      setSyncingRegion(false);
    }
  }, [isEnglishCopy, priceCopy.error, redirecting, refetchBilling, syncingRegion]);

  const handleDismiss = useCallback(() => {
    if (redirecting) {
      return;
    }

    trackEvent('paywall_dismiss', buildPaywallEventParams(source));
    onClose();
  }, [onClose, redirecting, source]);

  const handleCheckout = useCallback(async () => {
    if (!profile || redirecting) {
      if (!profile) {
        setError(priceCopy.loginRequired);
      }
      return;
    }

    if (
      billingPending ||
      billingUnavailable ||
      isAppleManagedBilling ||
      isBundleUnavailableSelection
    ) {
      return;
    }

    const isBundle = useStripeCheckout && effectiveSelection === 'bundle_monthly';
    const checkoutValue = isBundle
      ? billingCurrency === 'USD'
        ? BUNDLE_PRICING_USD.monthly
        : BUNDLE_PRICING_JPY.monthly
      : billingCurrency === 'USD'
        ? PREMIUM_PRICING_USD.monthly
        : PREMIUM_PRICING_JPY.monthly;

    const eventPlan = isBundle ? 'bundle' : 'premium';
    const eventInterval = useStripeCheckout ? 'monthly' : 'provider_choice';

    trackEvent(
      'paywall_click',
      buildPaywallEventParams(source, {
        currency: billingCurrency,
        value: checkoutValue,
        plan: eventPlan,
        interval: eventInterval,
      }),
    );

    trackEvent(
      'begin_checkout',
      buildPaywallEventParams(source, {
        currency: billingCurrency,
        value: checkoutValue,
        plan: eventPlan,
        interval: eventInterval,
      }),
    );
    trackMetaEvent('InitiateCheckout', {
      currency: billingCurrency,
      value: checkoutValue,
      content_name: eventPlan,
    });
    refreshAdAttributionIdsFireAndForget(profile.id);

    recordUserMilestoneFireAndForget(profile.id, 'checkout_click', source);

    if (isTaxUnsupportedRegion) {
      setErrorCode('unsupported_region_tax');
      setError(
        isEnglishCopy
          ? UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageEn
          : UNSUPPORTED_WEB_CHECKOUT_REGION_COPY.messageJa,
      );
      return;
    }

    setLoading(true);
    setError(null);
    setErrorCode(undefined);

    try {
      if (useStripeCheckout) {
        const checkoutResult = isBundle
          ? await createStripeCheckoutSession('coaching_plan', 'monthly')
          : await createStripeCheckoutSession('premium', 'monthly');

        if (!checkoutResult.url) {
          setErrorCode(checkoutResult.errorCode);
          setError(
            stripeCheckoutUserMessage(checkoutResult, isEnglishCopy) ?? priceCopy.checkoutFailed,
          );
          return;
        }

        setRedirecting(true);
        window.location.href = checkoutResult.url;
        return;
      }

      const response = await fetch('/.netlify/functions/lemonsqueezyResolveLink', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${useAuthStore.getState().session?.access_token || ''}`,
        },
      });

      if (response.ok) {
        const { url } = (await response.json()) as { url?: string };
        if (typeof url !== 'string' || url.length === 0) {
          setError(priceCopy.checkoutFailed);
          return;
        }

        setRedirecting(true);
        window.location.href = resolveAffiliateCheckoutUrl(url, billingCurrency);
        return;
      }

      const errBody = await response.json().catch(() => ({}));
      setError((errBody as { error?: string }).error ?? priceCopy.checkoutFailed);
    } catch {
      setError(priceCopy.error);
    } finally {
      setLoading(false);
    }
  }, [
    profile,
    redirecting,
    priceCopy.loginRequired,
    priceCopy.checkoutFailed,
    priceCopy.error,
    billingCurrency,
    useStripeCheckout,
    effectiveSelection,
    source,
    isEnglishCopy,
    isTaxUnsupportedRegion,
    billingPending,
    billingUnavailable,
    isAppleManagedBilling,
    isBundleUnavailableSelection,
  ]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center px-4 py-6 overflow-y-auto">
      <button
        type="button"
        aria-label={priceCopy.close}
        className="absolute inset-0 bg-black/75 backdrop-blur-sm"
        onClick={handleDismiss}
      />

      <div
        role="dialog"
        aria-modal="true"
        className="relative w-full max-w-md rounded-2xl border border-amber-500/35 bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 p-6 text-white shadow-2xl shadow-amber-950/25 my-auto"
      >
        <button
          type="button"
          aria-label={priceCopy.close}
          className="absolute top-3 right-3 p-1.5 rounded-full text-gray-500 hover:text-gray-300 hover:bg-slate-800/80 transition-colors"
          onClick={handleDismiss}
        >
          <FaTimes className="w-3.5 h-3.5" />
        </button>

        <div className="flex justify-center mb-4 pt-1">
          <div className="relative">
            <div className="flex items-center justify-center w-11 h-11 rounded-full bg-amber-500/15 border border-amber-500/35">
              <FaMusic className="text-amber-400 text-lg" aria-hidden="true" />
            </div>
            <span
              className="absolute -top-0.5 -right-0.5 w-1.5 h-1.5 rounded-full bg-amber-300/90"
              aria-hidden="true"
            />
            <span
              className="absolute top-0.5 -left-1 w-1 h-1 rounded-full bg-amber-200/70"
              aria-hidden="true"
            />
            <span
              className="absolute -bottom-0.5 right-0 w-1 h-1 rounded-full bg-orange-300/60"
              aria-hidden="true"
            />
          </div>
        </div>

        <div className="text-center mb-5">
          <h3 className="text-xl font-bold leading-snug">{copy.headline}</h3>
          <p className="text-sm text-gray-400 mt-2 leading-relaxed">{copy.subheadline}</p>
        </div>

        <ul className="space-y-3 mb-5">
          {copy.features.map((line) => (
            <li key={line} className="flex items-start gap-3 text-sm text-gray-200">
              <span className="mt-0.5 flex shrink-0 items-center justify-center w-5 h-5 rounded-full bg-amber-500/15 border border-amber-500/40">
                <FaCheck className="w-2.5 h-2.5 text-amber-400" aria-hidden="true" />
              </span>
              <span className="leading-relaxed">{line}</span>
            </li>
          ))}
        </ul>

        <div className="mb-4 rounded-xl border border-slate-600/80 bg-slate-800/40 px-4 py-3.5 space-y-3">
          {canOfferBundle && (
            <PriceRow
              icon={<FaUserTie className="w-4 h-4 text-emerald-400" aria-hidden="true" />}
              label={priceCopy.priceBundle}
              sublabel={priceCopy.priceBundleBreakdown}
            />
          )}

          <PriceRow
            icon={<FaCalendarAlt className="w-4 h-4" aria-hidden="true" />}
            label={priceCopy.priceMonthly}
          />

          {canOfferBundle && canShowTrial && (
            <div className="flex flex-wrap gap-2 pl-7">
              <span className="inline-flex rounded-full border border-emerald-500/45 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-200">
                {priceCopy.trialBadge}
              </span>
            </div>
          )}

          {isBundleUnavailableSelection && (
            <div
              role="alert"
              className="rounded-xl border border-amber-500/45 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed"
            >
              {isEnglishCopy
                ? 'Premium + Coaching is currently unavailable. If you would like the standalone Premium plan (monthly, no 7-day free trial), please select the Premium plan below.'
                : 'プレミアム＋コーチングは現在選択できません。通常プレミアムプラン（月額・7日間無料対象外）をご希望の場合は、下のプレミアムプランを選択してください。'}
            </div>
          )}

          {(canOfferBundle || isBundleUnavailableSelection) && (
            <div className="space-y-2 pt-2">
              {canOfferBundle && (
                <button
                  type="button"
                  className={`w-full rounded-lg border px-3 py-2.5 text-left text-xs font-semibold transition-colors flex items-center justify-between gap-2 ${
                    effectiveSelection === 'bundle_monthly'
                      ? 'border-emerald-400 bg-emerald-500/15 text-emerald-100'
                      : 'border-slate-600 bg-slate-900/40 text-gray-300 hover:border-slate-500'
                  }`}
                  onClick={() => setSelectedStripePlan('bundle_monthly')}
                  disabled={checkoutBusy || billingPending || billingUnavailable || isAppleManagedBilling}
                >
                  <span>
                    {isEnglishCopy
                      ? 'Premium + Coaching (Monthly)'
                      : 'プレミアム＋個別コーチング（月額）'}
                  </span>
                  {canShowTrial && (
                    <span className="shrink-0 rounded-full bg-emerald-500/25 border border-emerald-400/50 px-2 py-0.5 text-[10px] text-emerald-200">
                      {isEnglishCopy ? '7-day free trial' : '7日間無料'}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                className={`w-full rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                  effectiveSelection === 'monthly'
                    ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                    : 'border-slate-600 bg-slate-900/40 text-gray-300 hover:border-slate-500'
                }`}
                onClick={() => setSelectedStripePlan('monthly')}
                disabled={checkoutBusy || billingPending || billingUnavailable || isAppleManagedBilling}
              >
                {isEnglishCopy ? 'Premium Monthly' : 'プレミアム月額'}
              </button>
            </div>
          )}
        </div>

        {billingPending && (
          <p role="status" className="mb-3 text-center text-xs text-slate-300">
            {isEnglishCopy ? 'Checking your subscription status...' : '契約状態を確認しています...'}
          </p>
        )}

        {billingUnavailable && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-rose-500/45 bg-rose-950/40 px-3.5 py-2.5 text-xs text-rose-100 leading-relaxed space-y-2"
          >
            <p>
              {isEnglishCopy
                ? 'Could not verify your subscription status. Please reload and try again.'
                : '契約状態を確認できませんでした。再読み込みしてお試しください。'}
            </p>
            <button
              type="button"
              className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/50 text-rose-100 transition-colors"
              onClick={() => setBillingReloadNonce((n) => n + 1)}
              disabled={checkoutBusy}
            >
              {isEnglishCopy ? 'Retry' : '再試行'}
            </button>
          </div>
        )}

        {isAppleManagedBilling && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-orange-500/45 bg-orange-950/40 px-3.5 py-2.5 text-xs text-orange-100 leading-relaxed space-y-1"
          >
            <p className="font-semibold text-orange-200">
              {isApplePaymentRetry
                ? isEnglishCopy
                  ? 'App Store payment retry in progress'
                  : 'App Store でお支払い再試行中'
                : isEnglishCopy
                  ? 'Subscribed via iOS app'
                  : 'iOS版アプリでサブスクリプション契約中'}
            </p>
            <p>
              {isApplePaymentRetry
                ? isEnglishCopy
                  ? 'Your App Store subscription is currently retrying payment, so Web checkout is unavailable. Please manage your payment method in Settings → Apple ID → Subscriptions.'
                  : 'App Store でのお支払い再試行中のため、Web からは決済できません。端末の 設定 → Apple ID → サブスクリプション から管理してください。'
                : isEnglishCopy
                  ? 'Your subscription is managed through the App Store. Please manage or upgrade in the iOS app or via Settings → Apple ID → Subscriptions.'
                  : 'ご契約は App Store で管理されています。プラン変更や管理は iOS アプリ内、または端末の 設定 → Apple ID → サブスクリプション から行ってください。'}
            </p>
          </div>
        )}

        {activeCampaignTexts && (
          <div className="mb-4 rounded-xl border border-emerald-500/45 bg-emerald-950/40 px-3.5 py-2.5 space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-200">
              <FaTag className="w-3 h-3 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>
                {activeCampaignTexts.badge ||
                  (isEnglishCopy ? 'Campaign active' : 'キャンペーン適用中')}
              </span>
              {activeCampaignTexts.discountedPriceLabel && (
                <span className="ml-auto text-emerald-100">
                  {activeCampaignTexts.discountedPriceLabel}
                </span>
              )}
            </div>
            {activeCampaignTexts.copy && (
              <p className="text-xs text-emerald-100/90 leading-relaxed">
                {activeCampaignTexts.copy}
              </p>
            )}
            <p className="text-[11px] text-emerald-300/80">{priceCopy.campaignAppliedHint}</p>
          </div>
        )}

        {isTaxUnsupportedRegion && (
          <div
            role="alert"
            className="mb-3 rounded-xl border border-amber-500/45 bg-amber-950/40 px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed space-y-1"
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

        {error && !isTaxUnsupportedRegion && (
          <p role="alert" className="text-red-400 text-xs text-center mb-3">
            {error}
          </p>
        )}

        {showRegionSyncButton && (
          <div className="mb-3 rounded-xl border border-sky-500/40 bg-sky-950/35 px-3.5 py-2.5 space-y-2">
            <p className="text-xs text-sky-100 leading-relaxed">
              {isEnglishCopy
                ? `Your account region/currency does not match your current location (${normalizedGeoCountry} / ${expectedSyncCurrency}).`
                : `アカウントの居住国・課金通貨が現在の接続地域（${normalizedGeoCountry} / ${expectedSyncCurrency}）と一致していません。`}
            </p>
            <button
              type="button"
              className="w-full py-2 px-3 rounded-lg text-xs font-semibold bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/50 text-sky-100 transition-colors disabled:opacity-50"
              disabled={checkoutBusy}
              onClick={() => void handleSyncRegion()}
            >
              {syncingRegion
                ? isEnglishCopy
                  ? 'Syncing region...'
                  : '地域設定を更新中...'
                : isEnglishCopy
                  ? `Sync account to ${normalizedGeoCountry} (${expectedSyncCurrency})`
                  : `現在の地域（${normalizedGeoCountry} / ${expectedSyncCurrency}）に合わせる`}
            </button>
          </div>
        )}

        {trialNotice ? (
          <p className="text-xs text-amber-200/90 text-center mb-3 leading-relaxed">
            {trialNotice}
          </p>
        ) : null}

        <button
          type="button"
          className="w-full py-3.5 rounded-xl font-bold text-base bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black transition-all duration-200 shadow-lg shadow-amber-900/30 hover:shadow-amber-500/25 disabled:opacity-60 flex items-center justify-center gap-2"
          onClick={() => void handleCheckout()}
          disabled={checkoutBlocked}
        >
          <FaMusic className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-center">
            {redirecting
              ? priceCopy.redirecting
              : loading
                ? priceCopy.processing
                : isAppleManagedBilling
                  ? isEnglishCopy
                    ? 'Managed via App Store'
                    : 'App Store で管理中'
                  : isBundleUnavailableSelection
                    ? isEnglishCopy
                      ? 'Currently unavailable'
                      : '現在選択できません'
                    : copy.ctaLabel}
          </span>
          {!checkoutBlocked && <FaArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />}
        </button>

        {!isBundleUnavailableSelection && !isAppleManagedBilling && (
          <p className="text-[11px] text-gray-500 text-center mt-3 leading-relaxed">
            {copy.ctaFootnote ?? priceCopy.footnote}
          </p>
        )}

        {useStripeCheckout && billingCurrency === 'JPY' && !activeCampaignTexts && (
          <p className="text-[11px] text-slate-400 text-center mt-1">{priceCopy.promoHint}</p>
        )}

        <div className="text-center mt-3 space-y-2">
          {onContinueFree ? (
            <button
              type="button"
              className="block w-full text-sm text-emerald-400 hover:text-emerald-300 transition-colors disabled:opacity-50"
              onClick={onContinueFree}
              disabled={checkoutBusy}
            >
              {priceCopy.continueFree}
            </button>
          ) : null}

          <button
            type="button"
            className="text-xs text-gray-500 hover:text-gray-400 transition-colors disabled:opacity-50"
            onClick={handleDismiss}
            disabled={checkoutBusy}
          >
            {priceCopy.dismiss}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
};

export default WebPaywallModal;
