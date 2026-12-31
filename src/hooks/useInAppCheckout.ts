import { useCallback, useEffect, useMemo, useState } from 'react';
import { translate } from '@/i18n';
import { useAuthStore } from '@/stores/authStore';
import { resolveAudienceLocale } from '@/utils/globalAudience';
import { useGeoStore } from '@/stores/geoStore';
import { isGeoBillingContextPending } from '@/utils/geoBillingContext';
import {
  hasBillingRegionMismatch,
  isWebCheckoutBlockedByTaxRegion,
  resolveDisplayBillingCurrency,
  resolveEffectiveBillingCountry,
  shouldUseStripePremiumWebCheckout,
  type BillingCurrency,
} from '@/utils/billingCurrency';
import { normalizeIsoCountryCode } from '@/utils/managedPaymentsCountries';
import { resolveSalesPlan, salesPlanCurrency } from '@/utils/salesPlan';
import { isIOSWebView } from '@/utils/iosbridge';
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
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
} from '@/utils/premiumPricing';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

const targetPlanForSelection = (selection: WebPaywallSelectedPlan): CampaignTargetPlan =>
  selection === 'bundle_monthly' ? 'bundle_monthly' : 'premium_monthly';

interface UseInAppCheckoutOptions {
  isEnglishCopy: boolean;
  source: PaywallSource;
  selectedPlan: WebPaywallSelectedPlan;
  enabled?: boolean;
}

interface UseInAppCheckoutResult {
  billingCurrency: BillingCurrency;
  billingPayload: BillingStatusPayload | null;
  billingPending: boolean;
  billingUnavailable: boolean;
  isAppleManagedBilling: boolean;
  isApplePaymentRetry: boolean;
  isTaxUnsupportedRegion: boolean;
  effectiveBillingCountry: string | null;
  normalizedGeoCountry: string | null;
  expectedSyncCurrency: 'JPY' | 'USD';
  showRegionSyncButton: boolean;
  trialUsed: boolean;
  isAlreadyPaidMember: boolean;
  useStripeCheckout: boolean;
  canOfferBundle: boolean;
  isBundleUnavailableSelection: boolean;
  canShowTrial: boolean;
  activeCampaign: ActiveBillingCampaign | null;
  activeCampaignTexts: { badge: string; copy: string; discountedPriceLabel: string } | null;
  /** Campaign matched for Premium + Coaching card display (independent of current selection). */
  bundleCampaign: ActiveBillingCampaign | null;
  bundleCampaignTexts: { badge: string; copy: string; discountedPriceLabel: string } | null;
  copy: ReturnType<typeof resolveWebPaywallCopy>;
  trialNotice: string | undefined;
  loading: boolean;
  redirecting: boolean;
  syncingRegion: boolean;
  error: string | null;
  checkoutBusy: boolean;
  checkoutBlocked: boolean;
  handleSyncRegion: () => Promise<void>;
  handleCheckout: (planOverride?: WebPaywallSelectedPlan) => Promise<void>;
  retryBilling: () => void;
  trackPaywallView: () => void;
}

export function useInAppCheckout({
  isEnglishCopy,
  source,
  selectedPlan,
  enabled = true,
}: UseInAppCheckoutOptions): UseInAppCheckoutResult {
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const geoStatus = useGeoStore((s) => s.status);
  const geoBillingPending = isGeoBillingContextPending(geoCountry, profile?.country, geoStatus);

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
  const [viewTracked, setViewTracked] = useState(false);

  const audienceLocale = resolveAudienceLocale({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale ?? null,
  });

  const {
    billingPayload: hookBillingPayload,
    isPremiumMember,
    refetchBilling,
  } = useBillingAwareMembership(audienceLocale);

  const billingPayload = billingError ? null : (localBillingPayload ?? hookBillingPayload);

  const salesPlan = resolveSalesPlan({
    country: profile?.country,
    geoCountry,
    billing_currency: profile?.billing_currency,
  });
  const billingCurrency = salesPlanCurrency(salesPlan) ?? resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? billingPayload?.billing_currency ?? null,
    isEnglishCopy,
  });

  const billingPending =
    geoBillingPending
    || (Boolean(profile) && (billingLoading || (billingPayload == null && !billingError)));
  const billingUnavailable =
    Boolean(profile) && !billingLoading && (billingError || billingPayload == null);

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
  const expectedSyncCurrency: 'JPY' | 'USD' = normalizedGeoCountry === 'JP' ? 'JPY' : 'USD';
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
    salesPlan === 'lesson' &&
    useStripeCheckout &&
    !isIOSWebView() &&
    billingPayload?.coaching_subscription == null &&
    (profile?.isAdmin === true || coachingCheckoutFlagEnabled);

  useEffect(() => {
    if (!enabled || !profile) {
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
  }, [enabled, profile, billingReloadNonce]);

  useEffect(() => {
    if (!enabled || !profile) return;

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
  }, [enabled, profile]);

  const isBundleUnavailableSelection =
    selectedPlan === 'bundle_monthly' &&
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

  const canMatchBundleCampaign =
    useStripeCheckout &&
    !isAppleManagedBilling &&
    !billingPending &&
    !billingUnavailable &&
    canOfferBundle;

  const activeCampaign = useMemo(() => {
    if (!useStripeCheckout || isBundleUnavailableSelection) return null;
    const willApplyTrial = selectedPlan === 'bundle_monthly' && canShowTrial;
    return selectMatchingBillingCampaign(
      campaigns,
      targetPlanForSelection(selectedPlan),
      billingCurrency,
      willApplyTrial,
    );
  }, [
    billingCurrency,
    campaigns,
    canShowTrial,
    isBundleUnavailableSelection,
    selectedPlan,
    useStripeCheckout,
  ]);

  const activeCampaignTexts = useMemo(
    () => (activeCampaign ? campaignDisplayTexts(activeCampaign, isEnglishCopy, audienceLocale) : null),
    [activeCampaign, audienceLocale, isEnglishCopy],
  );

  const bundleCampaign = useMemo(() => {
    if (!canMatchBundleCampaign) return null;
    return selectMatchingBillingCampaign(
      campaigns,
      'bundle_monthly',
      billingCurrency,
      canShowTrial,
    );
  }, [billingCurrency, campaigns, canMatchBundleCampaign, canShowTrial]);

  const bundleCampaignTexts = useMemo(
    () => (bundleCampaign ? campaignDisplayTexts(bundleCampaign, isEnglishCopy, audienceLocale) : null),
    [audienceLocale, bundleCampaign, isEnglishCopy],
  );

  const campaignCopyContext = useMemo(() => {
    const label = activeCampaignTexts?.discountedPriceLabel.trim() ?? '';
    return label.length > 0 ? { discountedPriceLabel: label } : null;
  }, [activeCampaignTexts]);

  const copy = resolveWebPaywallCopy(
    source,
    isEnglishCopy,
    trialUsed || isAlreadyPaidMember,
    billingCurrency,
    selectedPlan,
    selectedPlan === 'bundle_monthly' ? campaignCopyContext : null,
    audienceLocale,
  );

  const trialNotice =
    !isBundleUnavailableSelection && !isAppleManagedBilling && !billingPending && !billingUnavailable
      ? selectedPlan === 'bundle_monthly' && trialUsed
        ? copy.trialUsedNotice
        : selectedPlan === 'bundle_monthly' && isAlreadyPaidMember
          ? translate(audienceLocale, 'billing', 'checkout.trialFreeOnly')
          : undefined
      : undefined;

  const checkoutBusy = loading || redirecting || syncingRegion;
  const checkoutBlocked =
    checkoutBusy ||
    isTaxUnsupportedRegion ||
    billingPending ||
    billingUnavailable ||
    isAppleManagedBilling ||
    isBundleUnavailableSelection;

  const loginRequired = translate(audienceLocale, 'billing', 'checkout.loginRequired');
  const checkoutFailed = translate(audienceLocale, 'billing', 'checkout.openFailed');
  const genericError = translate(audienceLocale, 'billing', 'checkout.genericError');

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
            genericError,
        );
        return;
      }
      setErrorCode(undefined);
      await Promise.all([
        useAuthStore.getState().fetchProfile({ forceRefresh: true }),
        refetchBilling(),
      ]);
    } catch {
      setError(genericError);
    } finally {
      setSyncingRegion(false);
    }
  }, [genericError, isEnglishCopy, redirecting, refetchBilling, syncingRegion]);

  const handleCheckout = useCallback(async (planOverride?: WebPaywallSelectedPlan) => {
    if (!profile || redirecting) {
      if (!profile) {
        setError(loginRequired);
      }
      return;
    }

    const planForCheckout = planOverride ?? selectedPlan;
    const bundleUnavailableForCheckout =
      planForCheckout === 'bundle_monthly' &&
      !billingPending &&
      !billingUnavailable &&
      !isAppleManagedBilling &&
      !canOfferBundle;

    if (
      billingPending ||
      billingUnavailable ||
      isAppleManagedBilling ||
      bundleUnavailableForCheckout
    ) {
      return;
    }

    const isBundle = useStripeCheckout && planForCheckout === 'bundle_monthly';
    if (salesPlan !== (isBundle ? 'lesson' : 'library')) {
      return;
    }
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
      setError(translate(audienceLocale, 'billing', 'regionBlock.unsupported_region_tax'));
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
            stripeCheckoutUserMessage(checkoutResult, isEnglishCopy) ?? checkoutFailed,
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
          setError(checkoutFailed);
          return;
        }

        setRedirecting(true);
        window.location.href = resolveAffiliateCheckoutUrl(url, billingCurrency);
        return;
      }

      const errBody = await response.json().catch(() => ({}));
      setError((errBody as { error?: string }).error ?? checkoutFailed);
    } catch {
      setError(genericError);
    } finally {
      setLoading(false);
    }
  }, [
    profile,
    redirecting,
    loginRequired,
    checkoutFailed,
    genericError,
    billingCurrency,
    useStripeCheckout,
    selectedPlan,
    source,
    isEnglishCopy,
    isTaxUnsupportedRegion,
    billingPending,
    billingUnavailable,
    isAppleManagedBilling,
    canOfferBundle,
    salesPlan,
  ]);

  const trackPaywallView = useCallback(() => {
    if (!enabled || !profile || viewTracked) return;
    trackEvent('paywall_view', buildPaywallEventParams(source));
    recordUserMilestoneFireAndForget(profile.id, 'free_tier_wall_view', source);
    setViewTracked(true);
  }, [enabled, profile, source, viewTracked]);

  useEffect(() => {
    if (enabled) {
      trackPaywallView();
    }
  }, [enabled, trackPaywallView]);

  return {
    billingCurrency,
    billingPayload,
    billingPending,
    billingUnavailable,
    isAppleManagedBilling,
    isApplePaymentRetry,
    isTaxUnsupportedRegion,
    effectiveBillingCountry,
    normalizedGeoCountry,
    expectedSyncCurrency,
    showRegionSyncButton,
    trialUsed,
    isAlreadyPaidMember,
    useStripeCheckout,
    canOfferBundle,
    isBundleUnavailableSelection,
    canShowTrial,
    activeCampaign,
    activeCampaignTexts,
    bundleCampaign,
    bundleCampaignTexts,
    copy,
    trialNotice,
    loading,
    redirecting,
    syncingRegion,
    error,
    checkoutBusy,
    checkoutBlocked,
    handleSyncRegion,
    handleCheckout,
    retryBilling: () => setBillingReloadNonce((n) => n + 1),
    trackPaywallView,
  };
}
