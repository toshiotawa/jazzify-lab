import React, { useState, useCallback, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  FaTimes,
  FaMusic,
  FaArrowRight,
  FaCheck,
  FaCalendarAlt,
  FaCrown,
  FaTag,
  FaUserTie,
} from 'react-icons/fa';
import { useAuthStore } from '@/stores/authStore';
import {
  BUNDLE_PRICING_JPY,
  BUNDLE_PRICING_USD,
  COACHING_PRICING_JPY,
  COACHING_PRICING_USD,
  PREMIUM_PRICING_JPY,
  PREMIUM_PRICING_USD,
  formatJpyAmount,
  formatUsdAmount,
} from '@/utils/premiumPricing';
import {
  resolveDisplayBillingCurrency,
  shouldUseStripePremiumWebCheckout,
} from '@/utils/billingCurrency';
import { isIOSWebView } from '@/utils/iosbridge';
import { useGeoStore } from '@/stores/geoStore';
import { trackEvent } from '@/utils/analytics/ga';
import { recordUserMilestoneFireAndForget } from '@/utils/analytics/milestones';
import { buildPaywallEventParams, type PaywallSource } from '@/utils/analytics/paywallSource';
import {
  resolveWebPaywallCopy,
  type WebPaywallSelectedPlan,
} from '@/utils/webPaywallCopy';
import { resolveAffiliateCheckoutUrl } from '@/utils/lemonAffiliateCheckout';
import {
  createStripeCheckoutSession,
  stripeCheckoutUserMessage,
} from '@/utils/stripeBillingClient';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';
import { fetchCoachingSlideCatalogAudience } from '@/platform/supabaseCoachingHub';
import { canShowCoachingMenu } from '@/utils/coachingAccess';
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
    priceBundle: `プレミアム＋コーチング 月額 ${formatJpyAmount(BUNDLE_PRICING_JPY.monthly)}`,
    priceBundleBreakdown: `プレミアム ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)} + コーチング ${formatJpyAmount(COACHING_PRICING_JPY.monthly)} / 月`,
    priceMonthly: `月額 ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)}`,
    priceYearly: `年額 ${formatJpyAmount(PREMIUM_PRICING_JPY.yearly)}（月あたり ${formatJpyAmount(PREMIUM_PRICING_JPY.yearlyPerMonth)}）`,
    priceSavingsAmount: `年額なら年間 ${formatJpyAmount(PREMIUM_PRICING_JPY.yearlySavings)} お得`,
    priceSavingsMonths: '約3ヶ月分お得',
    footnote: '次の画面でプランを確認できます。いつでも解約できます。',
    trialBadge: '同時申込で7日間無料',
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
    priceBundleBreakdown: `Premium ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)} + Coaching ${formatJpyAmount(COACHING_PRICING_JPY.monthly)} / month`,
    priceMonthly: `Monthly ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)}`,
    priceYearly: `Yearly ${formatJpyAmount(PREMIUM_PRICING_JPY.yearly)}`,
    priceYearlyPerMonth: `${formatJpyAmount(PREMIUM_PRICING_JPY.yearlyPerMonth)} per month`,
    priceSavingsAmount: `Save ${formatJpyAmount(PREMIUM_PRICING_JPY.yearlySavings)} a year vs monthly`,
    priceSavingsMonths: 'About 3 months free vs monthly',
    footnote: 'Review your plan on the next screen. Cancel anytime.',
    trialBadge: '7-day free trial with bundle',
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
    priceBundleBreakdown: `Premium ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)} + Coaching ${formatUsdAmount(COACHING_PRICING_USD.monthly)} / month`,
    priceMonthly: `Monthly ${formatUsdAmount(PREMIUM_PRICING_USD.monthly)}`,
    priceYearly: `Yearly ${formatUsdAmount(PREMIUM_PRICING_USD.yearly)}`,
    priceYearlyPerMonth: `${formatUsdAmount(PREMIUM_PRICING_USD.yearlyPerMonth)} per month`,
    priceSavingsAmount: `Save ${formatUsdAmount(PREMIUM_PRICING_USD.yearlySavings)} a year vs monthly`,
    priceSavingsMonths: 'About 3 months free vs monthly',
    footnote: 'Review your plan on the next screen. Cancel anytime.',
    trialBadge: '7-day free trial with bundle',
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

interface SavingsBadgeProps {
  label: string;
  tone?: 'amber' | 'green';
}

const SavingsBadge: React.FC<SavingsBadgeProps> = ({ label, tone = 'amber' }) => (
  <span
    className={
      tone === 'green'
        ? 'inline-flex rounded-full border border-emerald-500/45 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-200'
        : 'inline-flex rounded-full border border-amber-500/45 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-200'
    }
  >
    {label}
  </span>
);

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

const targetPlanForSelection = (selection: WebPaywallSelectedPlan): CampaignTargetPlan => {
  if (selection === 'bundle_monthly') return 'bundle_monthly';
  if (selection === 'yearly') return 'premium_yearly';
  return 'premium_monthly';
};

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
  const [error, setError] = useState<string | null>(null);
  const [coachingMenuVisible, setCoachingMenuVisible] = useState<boolean>(
    () => profile?.isAdmin === true,
  );
  const [campaigns, setCampaigns] = useState<ActiveBillingCampaign[]>([]);

  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? null,
    isEnglishCopy,
  });

  const { billingPayload } = useBillingAwareMembership(isEnglishCopy ? 'en' : 'ja');

  const trialUsed =
    profile?.lemon_trial_used === true ||
    profile?.stripe_trial_start != null ||
    billingPayload?.trial_used === true;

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
    (profile?.isAdmin === true || (coachingCheckoutFlagEnabled && coachingMenuVisible));

  const resolvedDefaultSelection: WebPaywallSelectedPlan =
    defaultSelection === 'bundle_monthly' && canOfferBundle
      ? 'bundle_monthly'
      : defaultSelection === 'yearly'
        ? 'yearly'
        : 'monthly';

  const [selectedStripePlan, setSelectedStripePlan] =
    useState<WebPaywallSelectedPlan>(resolvedDefaultSelection);

  useEffect(() => {
    if (!open) {
      setLoading(false);
      setRedirecting(false);
      setError(null);
      return;
    }

    setSelectedStripePlan(resolvedDefaultSelection);
  }, [open, resolvedDefaultSelection]);

  useEffect(() => {
    if (!open || !profile) {
      return;
    }

    trackEvent('paywall_view', buildPaywallEventParams(source));
    recordUserMilestoneFireAndForget(profile.id, 'free_tier_wall_view', source);

    let cancelled = false;
    void (async () => {
      const [audience, activeCampaigns] = await Promise.all([
        fetchCoachingSlideCatalogAudience(),
        fetchActiveBillingCampaigns(),
      ]);
      if (cancelled) return;
      const visible = canShowCoachingMenu({ isAdmin: profile.isAdmin, audience });
      setCoachingMenuVisible(visible);
      setCampaigns(activeCampaigns);
    })();

    return () => {
      cancelled = true;
    };
  }, [open, profile, source]);

  const effectiveSelection: WebPaywallSelectedPlan =
    selectedStripePlan === 'bundle_monthly' && !canOfferBundle ? 'monthly' : selectedStripePlan;

  const activeCampaign = useMemo(() => {
    if (!useStripeCheckout) return null;
    const willApplyTrial = effectiveSelection === 'bundle_monthly' && !trialUsed;
    return selectMatchingBillingCampaign(
      campaigns,
      targetPlanForSelection(effectiveSelection),
      billingCurrency,
      willApplyTrial,
    );
  }, [billingCurrency, campaigns, effectiveSelection, trialUsed, useStripeCheckout]);

  const activeCampaignTexts = useMemo(
    () => (activeCampaign ? campaignDisplayTexts(activeCampaign, isEnglishCopy) : null),
    [activeCampaign, isEnglishCopy],
  );

  const copy = resolveWebPaywallCopy(
    source,
    isEnglishCopy,
    trialUsed,
    billingCurrency,
    useStripeCheckout ? effectiveSelection : 'yearly',
  );

  const priceCopy = !isEnglishCopy
    ? PRICE_COPY.ja
    : billingCurrency === 'USD'
      ? PRICE_COPY.enUsd
      : PRICE_COPY.enJpy;

  const checkoutBusy = loading || redirecting;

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

    const isBundle = useStripeCheckout && effectiveSelection === 'bundle_monthly';
    const checkoutValue = useStripeCheckout
      ? isBundle
        ? billingCurrency === 'USD'
          ? BUNDLE_PRICING_USD.monthly
          : BUNDLE_PRICING_JPY.monthly
        : billingCurrency === 'USD'
          ? effectiveSelection === 'yearly'
            ? PREMIUM_PRICING_USD.yearly
            : PREMIUM_PRICING_USD.monthly
          : effectiveSelection === 'yearly'
            ? PREMIUM_PRICING_JPY.yearly
            : PREMIUM_PRICING_JPY.monthly
      : billingCurrency === 'USD'
        ? PREMIUM_PRICING_USD.yearly
        : PREMIUM_PRICING_JPY.yearly;

    const eventPlan = isBundle ? 'bundle' : 'premium';
    const eventInterval = useStripeCheckout
      ? isBundle
        ? 'monthly'
        : effectiveSelection
      : 'provider_choice';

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

    recordUserMilestoneFireAndForget(profile.id, 'checkout_click', source);

    setLoading(true);
    setError(null);

    try {
      if (useStripeCheckout) {
        const checkoutResult = isBundle
          ? await createStripeCheckoutSession('bundle', 'monthly')
          : await createStripeCheckoutSession(
              'premium',
              effectiveSelection === 'yearly' ? 'yearly' : 'monthly',
            );

        if (!checkoutResult.url) {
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

          <PriceRow
            icon={<FaCrown className="w-4 h-4 text-amber-400/90" aria-hidden="true" />}
            label={priceCopy.priceYearly}
            sublabel={'priceYearlyPerMonth' in priceCopy ? priceCopy.priceYearlyPerMonth : undefined}
          />

          <div className="flex flex-wrap gap-2 pl-7">
            {canOfferBundle && !trialUsed && (
              <SavingsBadge label={priceCopy.trialBadge} tone="green" />
            )}
            <SavingsBadge label={priceCopy.priceSavingsAmount} />
            <SavingsBadge label={priceCopy.priceSavingsMonths} />
          </div>

          {useStripeCheckout && (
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
                  disabled={checkoutBusy}
                >
                  <span>
                    {isEnglishCopy
                      ? 'Premium + Coaching (Monthly)'
                      : 'プレミアム＋個別コーチング（月額）'}
                  </span>
                  {!trialUsed && (
                    <span className="shrink-0 rounded-full bg-emerald-500/25 border border-emerald-400/50 px-2 py-0.5 text-[10px] text-emerald-200">
                      {isEnglishCopy ? '7-day free trial' : '7日間無料'}
                    </span>
                  )}
                </button>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    effectiveSelection === 'monthly'
                      ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                      : 'border-slate-600 bg-slate-900/40 text-gray-300 hover:border-slate-500'
                  }`}
                  onClick={() => setSelectedStripePlan('monthly')}
                  disabled={checkoutBusy}
                >
                  {isEnglishCopy ? 'Premium Monthly' : 'プレミアム月額'}
                </button>

                <button
                  type="button"
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    effectiveSelection === 'yearly'
                      ? 'border-amber-400 bg-amber-500/15 text-amber-100'
                      : 'border-slate-600 bg-slate-900/40 text-gray-300 hover:border-slate-500'
                  }`}
                  onClick={() => setSelectedStripePlan('yearly')}
                  disabled={checkoutBusy}
                >
                  {isEnglishCopy ? 'Premium Yearly' : 'プレミアム年額'}
                </button>
              </div>
            </div>
          )}
        </div>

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

        {error && (
          <p role="alert" className="text-red-400 text-xs text-center mb-3">
            {error}
          </p>
        )}

        {copy.trialUsedNotice ? (
          <p className="text-xs text-amber-200/90 text-center mb-3 leading-relaxed">
            {copy.trialUsedNotice}
          </p>
        ) : null}

        <button
          type="button"
          className="w-full py-3.5 rounded-xl font-bold text-base bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black transition-all duration-200 shadow-lg shadow-amber-900/30 hover:shadow-amber-500/25 disabled:opacity-60 flex items-center justify-center gap-2"
          onClick={() => void handleCheckout()}
          disabled={checkoutBusy}
        >
          <FaMusic className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span className="flex-1 text-center">
            {redirecting ? priceCopy.redirecting : loading ? priceCopy.processing : copy.ctaLabel}
          </span>
          {!checkoutBusy && <FaArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />}
        </button>

        <p className="text-[11px] text-gray-500 text-center mt-3 leading-relaxed">
          {copy.ctaFootnote ?? priceCopy.footnote}
        </p>

        {useStripeCheckout && !activeCampaignTexts && (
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
