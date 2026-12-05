import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { FaTag } from 'react-icons/fa';
import GameHeader from '@/components/ui/GameHeader';
import { useAppRouteOpen } from '@/hooks/useAppRouteOpen';
import { fetchOwnCoachingEntitlementState } from '@/platform/supabaseCoaching';
import { fetchCoachingSlideCatalogAudience } from '@/platform/supabaseCoachingHub';
import { fetchActiveBillingCampaigns } from '@/platform/supabaseBillingCampaigns';
import { useAuthStore } from '@/stores/authStore';
import { useGeoStore } from '@/stores/geoStore';
import {
  campaignDisplayTexts,
  selectMatchingBillingCampaign,
  type ActiveBillingCampaign,
} from '@/utils/billingCampaigns';
import {
  resolveDisplayBillingCurrency,
  shouldUseStripePremiumWebCheckout,
} from '@/utils/billingCurrency';
import { canAccessCoaching, canShowCoachingMenu } from '@/utils/coachingAccess';
import { shouldUseEnglishCopy } from '@/utils/globalAudience';
import { isIOSWebView } from '@/utils/iosbridge';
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
  createStripeCheckoutSession,
  stripeCheckoutUserMessage,
} from '@/utils/stripeBillingClient';
import { useBillingAwareMembership } from '@/utils/useBillingAwareMembership';

const coachingCheckoutFlagEnabled =
  import.meta.env.VITE_ENABLE_STRIPE_COACHING_CHECKOUT === 'true';

const CoachingInfoPage: React.FC = () => {
  const open = useAppRouteOpen({ hash: '#coaching-info', path: '/main/coaching-info' });
  const navigate = useNavigate();
  const { profile } = useAuthStore();
  const geoCountry = useGeoStore((s) => s.country);
  const [menuVisible, setMenuVisible] = useState(false);
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [redirectChecked, setRedirectChecked] = useState(false);
  const [campaigns, setCampaigns] = useState<ActiveBillingCampaign[]>([]);

  const isEnglishCopy = shouldUseEnglishCopy({
    rank: profile?.rank,
    country: profile?.country ?? geoCountry,
    preferredLocale: profile?.preferred_locale,
  });
  const localeCode = isEnglishCopy ? 'en' : 'ja';
  const { isPremiumMember, billingPayload } = useBillingAwareMembership(localeCode);
  const billingCurrency = resolveDisplayBillingCurrency({
    profileBillingCurrency: profile?.billing_currency ?? billingPayload?.billing_currency ?? null,
    isEnglishCopy,
  });

  const inAppBrowserOnly = isIOSWebView();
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

  const canStartCoaching = billingPayload?.can_start_coaching === true;
  const canStartCoachingCheckout =
    (coachingCheckoutFlagEnabled || profile?.isAdmin === true) && menuVisible && !inAppBrowserOnly;
  const showWebCoachingAddonCheckout = canStartCoachingCheckout && canStartCoaching;
  const showWebBundleCheckout =
    canStartCoachingCheckout &&
    !isPremiumMember &&
    useStripeCheckout &&
    billingPayload?.coaching_subscription == null;

  useEffect(() => {
    if (!open || !profile?.id) {
      setMenuVisible(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const [audience, entitlement, activeCampaigns] = await Promise.all([
        fetchCoachingSlideCatalogAudience(),
        fetchOwnCoachingEntitlementState(),
        fetchActiveBillingCampaigns(),
      ]);
      if (cancelled) {
        return;
      }
      setMenuVisible(canShowCoachingMenu({ isAdmin: profile.isAdmin, audience }));
      setCampaigns(activeCampaigns);
      const hasCoaching = canAccessCoaching({
        isAdmin: profile.isAdmin,
        rank: profile.rank,
        coachingEntitlementState: entitlement.entitlementState,
      });
      if (hasCoaching) {
        navigate('/main/coaching', { replace: true });
      }
      setRedirectChecked(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [navigate, open, profile?.id, profile?.isAdmin, profile?.rank]);

  useEffect(() => {
    if (!open) {
      setRedirectChecked(false);
      setCheckoutError(null);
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

  const matchedAddonCampaign = useMemo(() => {
    if (!showWebCoachingAddonCheckout) return null;
    return selectMatchingBillingCampaign(campaigns, 'coaching_monthly', billingCurrency, false);
  }, [billingCurrency, campaigns, showWebCoachingAddonCheckout]);

  const bundleCampaignTexts = useMemo(
    () =>
      matchedBundleCampaign ? campaignDisplayTexts(matchedBundleCampaign, isEnglishCopy) : null,
    [isEnglishCopy, matchedBundleCampaign],
  );

  const addonCampaignTexts = useMemo(
    () =>
      matchedAddonCampaign ? campaignDisplayTexts(matchedAddonCampaign, isEnglishCopy) : null,
    [isEnglishCopy, matchedAddonCampaign],
  );

  if (!open || !redirectChecked) {
    return null;
  }

  const handleApply = async (product: 'coaching' | 'bundle'): Promise<void> => {
    setCheckoutBusy(true);
    setCheckoutError(null);
    try {
      const result = await createStripeCheckoutSession(product, 'monthly');
      if (!result.url) {
        setCheckoutError(stripeCheckoutUserMessage(result, isEnglishCopy));
        return;
      }
      window.location.href = result.url;
    } finally {
      setCheckoutBusy(false);
    }
  };

  const addonPriceLabel =
    billingCurrency === 'USD'
      ? `${formatUsdAmount(COACHING_PRICING_USD.monthly)}/month`
      : `月額${formatJpyAmount(COACHING_PRICING_JPY.monthly)}（税込）`;

  const bundlePriceLabel =
    billingCurrency === 'USD'
      ? `${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/month (${formatUsdAmount(PREMIUM_PRICING_USD.monthly)} + ${formatUsdAmount(COACHING_PRICING_USD.monthly)})`
      : `月額${formatJpyAmount(BUNDLE_PRICING_JPY.monthly)}（税込・Premium ${formatJpyAmount(PREMIUM_PRICING_JPY.monthly)} + コーチング ${formatJpyAmount(COACHING_PRICING_JPY.monthly)}）`;

  const priceHint = isEnglishCopy
    ? billingCurrency === 'USD'
      ? `Personal coaching is ${addonPriceLabel} via Stripe. Free members can bundle it with monthly Premium for ${bundlePriceLabel}.`
      : `Personal coaching is ¥${COACHING_PRICING_JPY.monthly.toLocaleString('en-US')}/month (tax incl.) via Stripe. Free members can bundle it with monthly Premium for ¥${BUNDLE_PRICING_JPY.monthly.toLocaleString('en-US')}/month.`
    : billingCurrency === 'USD'
      ? `コーチングは月額${formatUsdAmount(COACHING_PRICING_USD.monthly)}（Stripe 決済）。Free 会員の方は Premium 月額とまとめて ${formatUsdAmount(BUNDLE_PRICING_USD.monthly)}/月 でお申し込みいただけます。`
      : `コーチングは${addonPriceLabel}（Stripe 決済）。Free 会員の方は Premium 月額とまとめて ${bundlePriceLabel} でお申し込みいただけます。`;

  return (
    <div className="w-full h-full flex flex-col bg-gradient-game text-white">
      <GameHeader />
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-2xl mx-auto space-y-4">
          <h1 className="text-2xl font-bold">
            {isEnglishCopy ? 'Personal coaching' : '個別コーチング'}
          </h1>
          <p className="text-sm text-gray-300 leading-relaxed">
            {isEnglishCopy
              ? 'Coaching gives you a clear daily plan, slide lessons, and messaging with your coach.'
              : 'コーチングでは「今日やること」、スライド教材、コーチとのメッセージが使えます。'}
          </p>
          <p className="text-sm text-gray-400">{priceHint}</p>

          {!menuVisible ? (
            <p className="text-sm text-gray-400">
              {isEnglishCopy
                ? 'Coaching applications are not open yet.'
                : 'コーチングの申し込みは現在準備中です。'}
            </p>
          ) : null}

          {!isPremiumMember ? (
            showWebBundleCheckout ? (
              <div className="rounded-xl border border-emerald-500/45 bg-emerald-950/30 p-5 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-bold text-emerald-100">
                    {isEnglishCopy
                      ? 'Start Premium + Personal Coaching together'
                      : 'Premium＋個別コーチングをまとめて申し込む'}
                  </h2>
                  {!trialUsed ? (
                    <span className="rounded-full border border-emerald-400/50 bg-emerald-500/20 px-2.5 py-0.5 text-xs font-semibold text-emerald-200">
                      {isEnglishCopy ? '7-day free trial' : '初回7日間無料'}
                    </span>
                  ) : null}
                </div>
                <p className="text-sm text-slate-200">{bundlePriceLabel}</p>
                <p className="text-xs text-slate-300 leading-relaxed">
                  {!trialUsed
                    ? isEnglishCopy
                      ? 'No charge today. After 7 days, Premium and Personal Coaching are billed together once a month. You can cancel coaching alone or both anytime.'
                      : '本日のお支払いはありません。7日後からPremiumとコーチングをまとめて毎月1回ご請求します。コーチングのみの解約・全体の解約どちらもアプリ内からいつでも可能です。'
                    : isEnglishCopy
                      ? 'Premium and Personal Coaching are billed together once a month. You can cancel coaching alone or both anytime.'
                      : 'Premiumとコーチングをまとめて毎月1回ご請求します。コーチングのみの解約・全体の解約どちらもアプリ内からいつでも可能です。'}
                </p>

                {bundleCampaignTexts ? (
                  <div className="rounded-lg border border-amber-500/45 bg-amber-950/30 px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                      <FaTag className="w-3 h-3 shrink-0 text-amber-400" aria-hidden />
                      <span>
                        {bundleCampaignTexts.badge ||
                          (isEnglishCopy ? 'Campaign active' : 'キャンペーン適用中')}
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
                      {isEnglishCopy
                        ? 'Discount is applied automatically at checkout.'
                        : '割引は決済画面で自動適用されます。'}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">
                    {isEnglishCopy
                      ? 'Have a promo code? You can enter it on the Stripe checkout screen.'
                      : 'クーポンコードをお持ちの方は次の決済画面で入力できます。'}
                  </p>
                )}

                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={checkoutBusy}
                    onClick={() => void handleApply('bundle')}
                  >
                    {checkoutBusy
                      ? '…'
                      : !trialUsed
                        ? isEnglishCopy
                          ? 'Start 7-day free trial (Premium + Coaching)'
                          : '7日間無料で始める（Premium＋コーチング）'
                        : isEnglishCopy
                          ? 'Subscribe to Premium + Coaching'
                          : 'Premium＋コーチングを申し込む'}
                  </button>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm self-center"
                    disabled={checkoutBusy}
                    onClick={() => {
                      window.location.hash = '#pricing';
                    }}
                  >
                    {isEnglishCopy ? 'View Premium only' : 'Premium 単体を見る'}
                  </button>
                </div>
                {checkoutError ? (
                  <p className="text-sm text-rose-300 mt-1">{checkoutError}</p>
                ) : null}
              </div>
            ) : (
              <div className="rounded-lg border border-amber-500/40 bg-amber-950/30 p-4 space-y-3">
                <p className="text-sm text-amber-100">
                  {isEnglishCopy
                    ? 'Coaching requires an active paid Premium membership. Start or upgrade to Premium first.'
                    : 'コーチングのお申し込みには、有料 Premium 会員登録が必要です。'}
                </p>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    window.location.hash = '#pricing';
                  }}
                >
                  {isEnglishCopy ? 'Get Premium' : 'Premium を購入する'}
                </button>
              </div>
            )
          ) : null}

          {menuVisible && isPremiumMember && !canStartCoaching ? (
            <p className="text-sm text-amber-200">
              {isEnglishCopy
                ? 'Coaching is available after your paid Premium subscription starts, subject to eligibility.'
                : 'お申し込みには有料 Premium への移行と対象条件の確認が必要です。'}
            </p>
          ) : null}

          {inAppBrowserOnly ? null : showWebCoachingAddonCheckout ? (
            <div className="space-y-3">
              {addonCampaignTexts ? (
                <div className="rounded-lg border border-emerald-500/45 bg-emerald-950/30 px-3.5 py-2.5 space-y-1">
                  <div className="flex items-center gap-2 text-xs font-bold text-emerald-200">
                    <FaTag className="w-3 h-3 shrink-0 text-emerald-400" aria-hidden />
                    <span>
                      {addonCampaignTexts.badge ||
                        (isEnglishCopy ? 'Campaign active' : 'キャンペーン適用中')}
                    </span>
                    {addonCampaignTexts.discountedPriceLabel ? (
                      <span className="ml-auto text-emerald-100">
                        {addonCampaignTexts.discountedPriceLabel}
                      </span>
                    ) : null}
                  </div>
                  {addonCampaignTexts.copy ? (
                    <p className="text-xs text-emerald-100/90">{addonCampaignTexts.copy}</p>
                  ) : null}
                </div>
              ) : (
                <p className="text-xs text-slate-400">
                  {isEnglishCopy
                    ? 'Have a promo code? You can enter it on the Stripe checkout screen.'
                    : 'クーポンコードをお持ちの方は次の決済画面で入力できます。'}
                </p>
              )}
              <button
                type="button"
                className="btn btn-primary"
                disabled={checkoutBusy}
                onClick={() => void handleApply('coaching')}
              >
                {checkoutBusy
                  ? '…'
                  : isEnglishCopy
                    ? 'Apply for coaching'
                    : 'コーチングを申し込む'}
              </button>
              {checkoutError ? <p className="text-sm text-rose-300 mt-2">{checkoutError}</p> : null}
            </div>
          ) : menuVisible && isPremiumMember && !coachingCheckoutFlagEnabled && !profile?.isAdmin ? (
            <p className="text-sm text-gray-400">
              {isEnglishCopy
                ? 'Coaching applications are not open yet. Please check back soon.'
                : 'コーチングの申し込みは現在準備中です。'}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default CoachingInfoPage;
